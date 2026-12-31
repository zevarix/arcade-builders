import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { standRouteAccess } from './display-stand-checks.mjs';
import type { Electronics, Finding, Lead } from './electronics-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { profileContains } from './equipment-geometry.mjs';
import {
  attachments,
  crosses,
  names,
  obstacles,
  placementChecks,
  routePoints,
  type Obstacle,
} from './electronics-geometry.mjs';
import { escapeText } from './plan-document.mjs';
export { attachments } from './electronics-geometry.mjs';

// Follow directed air leads to measured Review endpoints. A cabinet may
// have several independent paths and can branch before or after a filter.
export function deviceChecks(c: Cabinet, plan: Electronics): Finding[] {
  const findings = placementChecks(c, plan);
  const paths = plan.leads.filter((l) => l.kind === 'air');
  const cooling = plan.devices.filter(
    (d) =>
      ['fan', 'filter', 'vent'].includes(d.kind) ||
      paths.some((l) => l.from === d.id || l.to === d.id),
  );
  if (!cooling.length) return findings;
  const vents = new Map((c.review?.vents ?? []).map((v) => ['vent:' + v.id, v]));
  function connected(kind: 'intake' | 'exhaust') {
    const seen = new Set(cooling.filter((d) => vents.get(d.part)?.kind === kind).map((d) => d.id));
    const queue = [...seen];
    const links = kind === 'intake' ? paths : paths.map((l) => ({ from: l.to, to: l.from }));
    for (const id of queue)
      for (const l of links) {
        if (l.from !== id || seen.has(l.to) || !l.to || !cooling.some((d) => d.id === l.to))
          continue;
        seen.add(l.to);
        queue.push(l.to);
      }
    return seen;
  }
  const source = connected('intake'),
    sink = connected('exhaust');
  const pairs = new Set<string>();
  for (const l of paths) {
    const key = JSON.stringify([l.from, l.to, l.points.map((p) => [p.x, p.y, p.z])]);
    if (pairs.has(key))
      findings.push({
        level: 'conflict',
        lead: l.id,
        message: l.label + ' · Duplicate airflow path.',
      });
    pairs.add(key);
  }
  for (const d of cooling) {
    const vent = vents.get(d.part);
    const warn = (level: Finding['level'], msg: string) =>
      findings.push({ device: d.id, level, message: d.label + ' · ' + msg });
    if (vent && (vent.path === null || vent.clearance === null))
      warn('unknown', 'Measure vent path and clearance in Review.');
    if (vent?.kind === 'intake' && paths.some((l) => l.to === d.id))
      warn('conflict', 'Air path ends at an intake. Check direction.');
    if (vent?.kind === 'exhaust' && paths.some((l) => l.from === d.id))
      warn('conflict', 'Air path starts at an exhaust. Check direction.');
    if (!source.has(d.id) || !sink.has(d.id))
      warn('unknown', 'Complete the airflow path from a Review intake to a Review exhaust.');
  }
  findings.push({
    level: 'note',
    message:
      'Air paths show centerlines. Check vent openings, actual flow, operating temperatures and hardware limits separately.',
  });
  return findings;
}

export function routeScene(c: Cabinet) {
  return { refs: attachments(c), shell: inspectShell(c.shell), ...obstacles(c) };
}

export function routeInfo(c: Cabinet, plan: Electronics, lead: Lead, scene = routeScene(c)) {
  const { points, distance, estimate, from, to, source, target } = routePoints(
    scene.refs,
    plan,
    lead,
  );
  const air = lead.kind === 'air';
  const remaining = estimate !== null && lead.cut !== null ? lead.cut - estimate : null;
  const findings: Finding[] = [];
  const warn = (level: Finding['level'], message: string) =>
    findings.push({ level, lead: lead.id, message: lead.label + ' · ' + message });
  if (!from || !to) warn('unknown', 'Choose both endpoints.');
  else if (from.id === to.id) warn('conflict', 'Both ends refer to the same device.');
  if (source?.stale || target?.stale)
    warn('unknown', 'Linked hardware is missing. Relink before measuring.');
  else if ((source && !source.at) || (target && !target.at))
    warn('unknown', 'Measure both endpoint positions.');
  const unknown = lead.points.flatMap((p, i) => (points[i + 1] ? [] : [p.label || String(i + 1)]));
  if (unknown.length) warn('unknown', 'Complete waypoint coordinates for ' + names(unknown) + '.');
  if (!air) {
    if (lead.slack === null)
      warn('unknown', 'Enter service slack or confirm zero to estimate a cut.');
    if (lead.cut === null) warn('unknown', 'Measured cut not recorded.');
    else if (distance !== null && lead.cut + 1e-8 < (estimate ?? distance))
      warn(
        'conflict',
        'Measured cut is shorter than the route' +
          (lead.slack === null ? '.' : ' with service slack.'),
      );
  }
  if (distance === 0) warn('unknown', 'Coincident endpoints. Measure the path separately.');
  const { shell, bodies, missing } = scene;
  const standRoute = air ? null : standRouteAccess(c);
  const hits = new Set<Obstacle>();
  let outside = false,
    standPath = false;
  for (const [i, b] of points.entries()) {
    const a = points[i - 1];
    if (!a || !b) continue;
    if (
      (shell.profile.length && !profileContains(shell.profile, [a, b])) ||
      Math.min(a.x, b.x) < 0 ||
      (shell.width !== null && Math.max(a.x, b.x) > shell.width)
    ) {
      if (standRoute?.isStandExterior(a, b, from?.part, to?.part, i, points.length))
        standPath = true;
      else outside = true;
    }
    for (const body of bodies) {
      if (
        (i === 1 && body.owner === from?.part) ||
        (i === points.length - 1 && body.owner === to?.part) ||
        standRoute?.allowHit(a, b, body.owner, from?.part, to?.part, i, points.length)
      )
        continue;
      const f = body.local;
      if (f ? crosses(f.map(a), f.map(b), f.box) : crosses(a, b, body.box)) hits.add(body);
    }
  }
  if (outside) warn('note', 'Path leaves the shell. Check the planned opening.');
  else if (standPath)
    warn(
      'note',
      'Path follows the display stand cable route into the pedestal rear. Check opening, bend radius and strain relief.',
    );
  if (!shell.profile.length || shell.width === null) warn('unknown', 'Incomplete shell outline.');
  if (hits.size)
    warn(
      'conflict',
      'Centerline meets the envelope of ' +
        names([...hits].map((p) => p.label)) +
        '. Check actual clearance.',
    );
  if (missing.length) warn('unknown', 'Unchecked or partial envelopes · ' + names(missing) + '.');
  return { distance, estimate, remaining, points, hits, findings };
}

const n = (v: number) => Number(v.toFixed(2));
const dark = '#173749',
  blocked = '#9e351f';
export function routeSvg(c: Cabinet, plan: Electronics, lead: Lead, scene = routeScene(c)) {
  const { points, hits } = routeInfo(c, plan, lead, scene);
  const { bodies, shell } = scene;
  const from = plan.devices.find((d) => d.id === lead.from),
    to = plan.devices.find((d) => d.id === lead.to);
  const labels = [
    from?.label ?? 'Unassigned source',
    ...lead.points.map((p, i) => p.label || 'Waypoint ' + (i + 1)),
    to?.label ?? 'Unassigned destination',
  ];
  const ink = lead.kind === 'air' ? '#026756' : '#253dae';
  const known = points.filter((p) => p !== null);
  const pathText = labels
    .map((name, i) => name + (points[i] ? '' : ' (position unknown)'))
    .join(' → ');
  const summary =
    lead.label +
    ' · ' +
    pathText +
    (hits.size ? '. Check ' + names([...hits].map((h) => h.label)) : '');
  const start =
    '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' +
    escapeText(summary) +
    '" viewBox="0 0 360 320" font-family="sans-serif" font-size="17" text-anchor="middle" fill="' +
    dark +
    '"><rect width="360" height="320" rx="9" fill="#f4f7fa"/>';
  if (!known.length)
    return start + '<text x="180" y="160">Add positions to see this route</text></svg>';
  const vertices = [...known, ...bodies.flatMap((b) => [b.box.min, b.box.max])];
  const low = Math.min(0, ...vertices.map((p) => p.z)),
    high = Math.max(0, shell.height ?? 0, ...vertices.map((p) => p.z));
  function view(axis: 'x' | 'y', cx: number, title: string) {
    const width = axis === 'x' ? shell.width : shell.depth;
    const left = Math.min(0, ...vertices.map((p) => p[axis])),
      right = Math.max(0, width ?? 0, ...vertices.map((p) => p[axis]));
    const scale = Math.min(144 / Math.max(right - left, 1), 225 / Math.max(high - low, 1));
    const X = (u: number) => n(cx + (u - (left + right) / 2) * scale);
    const Z = (z: number) => n(151 + ((low + high) / 2 - z) * scale);
    const at = (p: Point3) => X(p[axis]) + ' ' + Z(p.z);
    function rect(x: number, y: number, w: number, h: number) {
      return (
        '<rect x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        Math.max(1, n(w)) +
        '" height="' +
        Math.max(1, n(h)) +
        '"'
      );
    }
    let svg = '<text x="' + cx + '" y="23" font-weight="bold">' + title + '</text>';
    if (axis === 'y' && shell.profile.length)
      svg +=
        '<polygon points="' +
        shell.profile.map((p) => X(p.y) + ' ' + Z(p.z)).join(' ') +
        '" fill="#fff" stroke="' +
        dark +
        '" stroke-width="2"/>';
    if (axis === 'x' && shell.width !== null && shell.height !== null)
      svg +=
        rect(X(0), Z(shell.height), shell.width * scale, shell.height * scale) +
        ' fill="#fff" stroke="' +
        dark +
        '" stroke-width="2"/>';
    for (const body of [...bodies].sort((a, b) => Number(hits.has(a)) - Number(hits.has(b)))) {
      const { min, max } = body.box;
      const hit = hits.has(body),
        endpoint = body.owner === from?.part || body.owner === to?.part;
      svg +=
        rect(X(min[axis]), Z(max.z), (max[axis] - min[axis]) * scale, (max.z - min.z) * scale) +
        (hit
          ? ' stroke="' + blocked + '" fill="#ffd8a1" stroke-width="2.5" stroke-dasharray="5 2"'
          : endpoint
            ? ' stroke="' + ink + '" fill="#c6e5f5" stroke-width="2"'
            : ' stroke="#718692" fill="#dbe4e9"') +
        ' fill-opacity="0.7"><title>' +
        escapeText(body.label) +
        '</title></rect>';
    }
    for (const [i, p] of points.entries()) {
      const prev = points[i - 1];
      if (!p || !prev) continue;
      const line = '<path d="M' + at(prev) + ' L' + at(p) + '" fill="none"';
      svg +=
        line +
        ' stroke="#fff" stroke-width="6"/>' +
        line +
        ' stroke="' +
        ink +
        '" stroke-width="3.5"/>';
      const dx = p[axis] - prev[axis],
        dy = prev.z - p.z;
      if (Math.hypot(dx, dy) * scale >= 26) {
        svg +=
          '<path d="M-4 -5 L3 0 L-4 5" fill="none" stroke="' +
          ink +
          '" stroke-width="3" transform="translate(' +
          X((p[axis] + prev[axis]) / 2) +
          ' ' +
          Z((p.z + prev.z) / 2) +
          ') rotate(' +
          n((Math.atan2(dy, dx) * 180) / Math.PI) +
          ')"/>';
      }
    }
    for (const [i, p] of points.entries()) {
      if (!p) continue;
      const tag =
        i === points.length - 1
          ? rect(X(p[axis]) - 5, Z(p.z) - 5, 10, 10)
          : '<circle cx="' + X(p[axis]) + '" cy="' + Z(p.z) + '" r="' + (i ? 3.5 : 5.5) + '"';
      svg +=
        tag +
        ' fill="' +
        (i === 0 ? 'white' : ink) +
        '" stroke="' +
        (i === 0 ? ink : '#fff') +
        '" stroke-width="2"><title>' +
        escapeText(labels[i] ?? '') +
        '</title>' +
        (i === points.length - 1 ? '</rect>' : '</circle>');
    }
    return svg;
  }
  return (
    start +
    view('y', 90, 'Side') +
    view('x', 270, 'Front') +
    '<text x="180" y="286">○ Start · ■ End</text><text x="180" y="308">' +
    (hits.size
      ? 'Dashed boxes need review'
      : known.length < points.length
        ? 'Missing positions'
        : 'Centerline preview') +
    '</text></svg>'
  );
}
