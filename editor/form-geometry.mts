import { outlineBounds } from './outline-solids.mjs';
import { wallMounted } from './series-model.mjs';
import { installationGeometry, pedals, checkBearing } from './series-geometry.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { floorLevel, attachedHardware } from './accessory-geometry.mjs';
import { knownDeckSides, stationSolids } from './station-geometry.mjs';
import { motionLayout } from './motion-path.mjs';
import { fitMount, transform } from './mount-fit.mjs';
import { cabinetEquipment } from './display-stand-geometry.mjs';
import { boxPoints, physical } from './equipment-geometry.mjs';
import { previewOffset } from './equipment-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';

export interface FormCheck {
  level: 'conflict' | 'unknown' | 'note';
  message: string;
}
export function counter(c: Cabinet) {
  const f = c.form;
  const { width, base } = c.shell;
  if (
    !f ||
    wallMounted(c) ||
    width === null ||
    base === null ||
    f.overhang === null ||
    f.supportWidth === null ||
    f.supportDepth === null
  )
    return [];
  const l = (width - f.supportWidth) / 2,
    r = l + f.supportWidth;
  const front = base - f.overhang,
    rear = front - f.supportDepth,
    z = -floorLevel(c).lift;
  return [
    { x: l, y: rear, z },
    { x: r, y: rear, z },
    { x: r, y: front, z },
    { x: l, y: front, z },
  ];
}

// Minimum measured bounds. A missing dimension is reported separately and
// cannot make the remaining known projections smaller.
export function setupEnvelope(c: Cabinet) {
  const info = inspectShell(c.shell);
  const floor = floorLevel(c);
  const points: Point3[] = [];
  let wall: Point3[] = [];
  const incomplete = new Set<string>();
  if (c.installation) {
    const assembly = installationGeometry(c);
    points.push(...assembly.points);
    wall = assembly.wall;
    if (assembly.incomplete) incomplete.add('installation');
    if (c.installation.kind === 'driver')
      for (const p of pedals(c)) {
        points.push(...p.points);
        if (!p.box) incomplete.add('pedals');
      }
  }
  if (floor.incomplete) incomplete.add('support lift');
  if (info.width !== null && info.height !== null && info.depth !== null)
    points.push({ x: 0, y: 0, z: -floor.lift }, { x: info.width, y: info.depth, z: info.height });
  else {
    incomplete.add('shell');
    const s = c.shell;
    if (s.returns || Object.values(s).some((x) => typeof x === 'number')) {
      for (const corner of s.returns ?? []) points.push({ x: 0, ...corner });
      const y = Math.max(s.base ?? 0, (s.rearY ?? 0) + (s.run ?? 0), s.crownY ?? 0, s.rakeY ?? 0);
      const z = Math.max(s.height ?? 0, s.crownZ ?? 0, s.rakeZ ?? 0, s.rear ?? 0, s.front ?? 0);
      points.push({ x: 0, y: 0, z: -floor.lift }, { x: s.width ?? 0, y, z });
    }
  }
  for (const b of outlineBounds(c)) points.push(b.min, b.max);
  for (const x of knownDeckSides(c)) points.push({ x, y: 0, z: 0 });
  // Contacts project below the shell. Service paths and empty air are not transport solids.
  if (c.review) {
    for (const p of c.review.contacts) {
      if ([p.x, p.y, p.width, p.depth, p.height].includes(null))
        incomplete.add('support footprints');
      for (const sign of [-1, 1]) {
        const x = p.x === null ? 0 : p.x + (sign * (p.width ?? 0)) / 2;
        const y = p.y === null ? 0 : p.y + (sign * (p.depth ?? 0)) / 2;
        points.push({ x, y, z: -(p.height ?? 0) });
      }
    }
    for (const piece of [
      ...c.review.doors,
      ...c.review.vents.filter((v) => v.kind !== 'exclusion'),
    ]) {
      const box = boxPoints(piece.body);
      if (box) points.push(...box);
      else incomplete.add('doors or vents');
    }
  }
  const path = c.motion ? motionLayout(c) : null;
  const parts = attachedHardware(c);
  if (parts.incomplete) incomplete.add('hardware');
  for (const p of parts.bodies) points.push(p.box.min, p.box.max);
  if (c.equipment) {
    const g = cabinetEquipment(c);
    for (const p of g.allParts) {
      if (!physical(p) || p.role === 'space' || (path && p.owner === 'display')) continue;
      points.push(...p.points);
    }
    if (g.missing.length) incomplete.add('equipment');
    if (g.stand.incomplete) incomplete.add('display stand');
  }
  if (c.players)
    for (const s of stationSolids(c)) {
      if (s.unknown) incomplete.add('deck or controls');
      points.push(...s.points);
    }
  if (c.mount) {
    const fit = fitMount(c.shell, c.mount, c.equipment, c);
    if (!fit) incomplete.add('mount');
    for (const b of fit?.blocks ?? []) points.push(...b.points);
    for (const i of fit?.items ?? []) {
      points.push(...i.envelope);
      for (const s of i.solids)
        if (s.kind !== 'footprint' && s.kind !== 'required-empty') points.push(...s.points);
      if (i.unknown.length) incomplete.add('mount');
    }
  } else if (c.source && c.surfaces?.preview) {
    const { width, left, right, rearY, rear } = c.shell;
    const { pitch } = info,
      p = c.source.design.panel;
    if (
      width !== null &&
      left !== null &&
      right !== null &&
      rearY !== null &&
      rear !== null &&
      pitch !== null
    ) {
      const origin = { x: previewOffset(c, width, left, right, p.width), y: rearY, z: rear };
      for (const x of [0, p.width])
        for (const y of [0, p.depth])
          for (const z of [0, p.thickness]) points.push(transform(origin, pitch, { x, y, z }));
    }
    incomplete.add('preview controls');
  }

  if (c.motion && (!path?.drive.length || c.motion.rim === null || c.motion.backing === null))
    incomplete.add('motion');
  if (path) points.push(...path.drive);
  function extend(b?: Bounds3, extra: Point3[] = []) {
    const set = [...points, ...extra];
    if (b) set.push(b.min, b.max);
    return set.length ? bounds(set) : null;
  }
  return {
    // Wall spacing changes installed depth, not hardware clearance or packed size.
    playing: extend(path?.play, wall),
    packed: c.motion && path ? extend(path.stowed) : null,
    sweep: extend(path?.swept),
    incomplete: [...incomplete],
  };
}
export function footprint(b: Bounds3 | null, unit: Unit) {
  if (!b) return 'Unknown';
  const { length } = measurements(unit);
  return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map(length).join(' × ');
}
export function formReview(c: Cabinet, unit: Unit = 'in') {
  const checks: FormCheck[] = [];
  const push = (level: FormCheck['level']) => (message: string) => checks.push({ level, message });
  const note = push('note'),
    unknown = push('unknown'),
    conflict = push('conflict');
  const { length: m } = measurements(unit);
  const f = c.form;
  const { playing, packed, sweep, incomplete } = setupEnvelope(c);
  const { front } = c.shell;
  const floor = floorLevel(c);
  const height = f ? f.supportHeight : 0;
  const datum = height === null || floor.incomplete ? null : height + floor.lift;
  let rearSpace = 0;
  if (wallMounted(c) && c.equipment)
    for (const p of cabinetEquipment(c).parts)
      if (p.role === 'space') for (const pt of p.points) rearSpace = Math.max(rearSpace, -pt.y);
  const requiredRear = Math.max(
    rearSpace,
    f?.cord ?? 0,
    f?.vent ?? 0,
    f?.service ?? 0,
    sweep ? Math.max(0, -sweep.min.y) : 0,
  );
  if (c.motion) note('Stowed minimum · ' + footprint(packed, unit));
  const wall =
    c.installation?.kind === 'wall' ? ' · Behind shell ' + m(c.installation.standoff) : '';
  note('Playing minimum · ' + footprint(playing, unit) + wall);
  if (incomplete.length)
    unknown('Complete ' + incomplete.join(', ') + '. Bounds include known geometry only.');
  if (f) {
    checkBearing(c, sweep, m, { unknown, conflict, note });
    if (f.cord === null || f.vent === null || f.service === null)
      unknown('Confirm cord bend, ventilation and rear service allowances.');
    note('Known rear requirement · ' + m(requiredRear) + ' from the shell back.');
    if (f.backClearance === null) unknown('Measure clear space behind the shell.');
    else if (f.backClearance < requiredRear)
      conflict('Rear clearance is short by ' + m(requiredRear - f.backClearance) + '.');
    if (f.kind === 'case' && c.motion?.kind !== 'case')
      unknown('Set a portable lid in Motion to compare closed and playing sizes.');
    if (!c.equipment?.display)
      unknown('Add the measured housing, image and bezel under Equipment.');
    if (!c.players && !c.mount && !c.surfaces?.preview)
      unknown('Add control stations or a measured mount.');
  }
  if (c.players && (c.mount || c.surfaces?.preview))
    conflict(
      'A station deck and a controller share this ledge. Check overlap or remove one arrangement.',
    );
  if (c.players?.mode === 'removable')
    unknown(
      'Check fasteners, connector slack and withdrawal. Use Mount for a measured lid and docking path.',
    );
  if (c.mount) {
    const fit = fitMount(c.shell, c.mount, c.equipment, c);
    if (!fit) unknown('Complete mount placement.');
    for (const i of fit?.items ?? []) {
      if (i.hits.length)
        conflict(i.label + ' · Check the seated, lid or removal conflict under Mount.');
      if (i.unknown.length)
        unknown(i.label + ' · Measure attachment and remaining clearance under Mount.');
    }
  }
  return {
    checks,
    playing,
    packed,
    sweep,
    requiredRear,
    frontHeight: datum === null || front === null ? null : datum + front,
  };
}
