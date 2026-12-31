import { cabinetSpans, spanLength } from './shell-spans.mjs';
import { inspectShell, profileNames, type Cabinet } from './cabinet-model.mjs';
import { previewOffset } from './equipment-model.mjs';
import { fitMount, transform } from './mount-fit.mjs';
import { sourceOf } from './dock-model.mjs';
import { toAssembly, type Point3 } from './enclosure-geometry.mjs';
import type { Panel } from '../model.mjs';
import type { TrimRun } from './trim-model.mjs';

type Project = (x: number, y: number) => Point3;
export interface Edge {
  id: string;
  name: string;
  straight: number | null;
  radius: number;
  stock: number | null;
  point?: (distance: number) => Point3;
  customLength?: number;
  customBreaks?: number[];
  customCorner?: boolean;
}
// Each return owns the segment from that point to the next station. When a
// point is inserted, existing runs stay with their starts. Removing a point
// also removes that segment. The caller updates the shell in the same edit.
export function adjustReturnTrim(c: Cabinet, index: number, delta: 1 | -1): Cabinet {
  if (!c.trim?.length) return c;
  const trim = c.trim.flatMap((run) => {
    const match = /^(left|right):return-(\d+)$/.exec(run.edge);
    if (!match) return [run];
    const start = Number(match[2]) - 1;
    if (start < index) return [run];
    if (start === index && delta === -1) return [];
    return [{ ...run, edge: match[1] + ':return-' + (start + 1 + delta) }];
  });
  return { ...c, trim };
}

export function edges(c: Cabinet): Edge[] {
  const shell = c.shell;
  const { width, left, right, rearY, rear } = shell;
  const { profile, pitch, length, inside } = inspectShell(shell);
  const result: Edge[] = [];
  const spans = cabinetSpans(c);
  const custom = c.geometry?.custom.includes('side');
  const names = profileNames(shell),
    count = shell.returns?.length ?? 0;
  for (const side of ['left', 'right'] as const) {
    for (const [i, name] of names.entries()) {
      const key = i < 2 ? i : i < 2 + count ? 'return-' + (i - 1) : i - count;
      const x = side === 'left' ? 0 : width;
      const segment = spans?.[i];
      const a = segment?.start ?? profile[i],
        j = (i + 1) % names.length,
        b = segment?.end ?? profile[j];
      const straight = a && b ? Math.hypot(b.y - a.y, b.z - a.z) : null;
      const points = a && b ? [a, b, ...(segment?.transition.slice(1) ?? [])] : [];
      const breaks = [0];
      for (const [i, p] of points.entries()) {
        const q = points[i + 1];
        if (q) breaks.push((breaks.at(-1) ?? 0) + spanLength(p, q));
      }
      const length = breaks.at(-1) ?? 0;
      const changed = !!custom && !!segment?.changed;
      result.push({
        id: side + ':' + key,
        name: (side === 'left' ? 'Left' : 'Right') + ' · ' + name + ' → ' + names[j],
        straight: custom && !spans ? null : straight,
        radius: 0,
        ...(changed ? { customLength: length, customBreaks: breaks, customCorner: true } : {}),
        stock: shell[side],
        ...(!a || !b || !straight || x === null || (custom && !spans)
          ? {}
          : {
              point: (distance: number) => {
                if (distance >= length) return { x, ...(points.at(-1) ?? b) };
                const i = breaks.findIndex((at, i) => i > 0 && at >= distance);
                const j = i < 0 ? points.length - 1 : i;
                const p = points[j - 1] ?? a,
                  q = points[j] ?? b;
                const start = breaks[j - 1] ?? 0;
                const t = Math.min(1, Math.max(0, (distance - start) / spanLength(p, q)));
                return { x, y: p.y + t * (q.y - p.y), z: p.z + t * (q.z - p.z) };
              },
            }),
      });
    }
  }
  // Clockwise, beginning at the rear left tangent. Each edge owns its trailing arc.
  function panel(
    id: string,
    label: string,
    w: number | null,
    d: number | null,
    r: number,
    stock: number | null,
    project: Project | null,
  ) {
    for (const [i, edge] of ['Rear', 'Right', 'Front', 'Left'].entries()) {
      const span = i % 2 ? d : w;
      const straight = span === null ? null : Math.max(0, span - 2 * r);
      const item: Edge = {
        id: id + ':' + i,
        name: label + ' · ' + edge,
        radius: r,
        stock,
        straight,
      };
      if (project && w !== null && d !== null && straight !== null) {
        const angle = (i * Math.PI) / 2,
          u = Math.cos(angle),
          v = Math.sin(angle);
        const x = i === 0 ? r : i === 1 ? w : i === 2 ? w - r : 0,
          y = i === 0 ? 0 : i === 1 ? r : i === 2 ? d : d - r;
        item.point = (at) => {
          const t = r ? Math.max(0, at - straight) / r : 0;
          const along = Math.min(at, straight) + r * Math.sin(t),
            inward = r * (1 - Math.cos(t));
          return project(x + u * along - v * inward, y + v * along + u * inward);
        };
      }
      result.push(item);
    }
  }
  const seat =
    rearY === null || rear === null || pitch === null
      ? null
      : (x: number, y: number, z: number) =>
          transform({ x: 0, y: rearY, z: rear }, pitch, { x, y, z });
  panel(
    'deck',
    'Ledge',
    inside,
    length,
    0,
    null,
    seat && left !== null ? (x, y) => seat(x + left, y, 0) : null,
  );
  function controller(id: string, label: string, p: Panel, project: Project | null) {
    panel(id, label, p.width, p.depth, p.radius, p.thickness, project);
  }
  if (c.mount) {
    const s = c.mount.source;
    const fit = fitMount(shell, c.mount, c.equipment);
    const panels =
      s.kind === 'arcade-builders-dock'
        ? s.slots.map((slot) => ({
            id: 'controller-' + slot.id,
            label: slot.label,
            p: sourceOf(s, slot).source.design.panel,
          }))
        : [{ id: 'controller', label: 'Mounted deck', p: s.source.design.panel }];
    for (const [i, row] of panels.entries()) {
      const item = fit?.items[i],
        frame = item?.assembly.geometry.frame;
      controller(
        row.id,
        row.label,
        row.p,
        fit && item && frame
          ? (x, y) =>
              transform(item.origin, fit.angle, toAssembly(frame, { x, y, belowTop: -item.finish }))
          : null,
      );
    }
  } else if (c.source) {
    const p = c.source.design.panel;
    const offset =
      width === null || left === null || right === null
        ? null
        : previewOffset(c, width, left, right, p.width);
    controller(
      'controller',
      'Controller',
      p,
      seat && offset !== null && c.surfaces?.preview
        ? (x, y) => seat(offset + x, y, p.thickness)
        : null,
    );
  }
  return result;
}
export function measureTrim(run: TrimRun, edge?: Edge) {
  const issues: string[] = [];
  const {
    piece,
    allowance,
    gapStart: start,
    gapLength: gap,
    stock,
    offset,
    slotWidth,
    slotDepth,
    waste,
    width,
  } = run;
  const bare = run.finish === 'bare';
  const path =
    !edge || edge.straight === null
      ? null
      : (edge.customLength ?? edge.straight + (Math.PI * edge.radius) / 2);
  const spans: { from: number; to: number }[] = [];
  if (!bare) {
    if (path === null || !path)
      issues.push('Path length unknown. Check the shell or controller source.');
    else if (start === null && gap === null) spans.push({ from: 0, to: path });
    else if (start === null || gap === null || gap <= 0 || start + gap > path || gap === path)
      issues.push('Give a gap start and positive length within the edge.');
    else {
      if (start) spans.push({ from: 0, to: start });
      if (start + gap < path) spans.push({ from: start + gap, to: path });
    }
    if (!edge?.point) issues.push('Position unknown or controller preview hidden.');
    if (!stock || !width) issues.push('Enter stock thickness and trim width.');
    if (width && stock && Math.abs(width - stock) > 1e-6)
      issues.push('Trim width differs from stock.');
  }
  const mismatch = !!(stock && edge?.stock && Math.abs(stock - edge.stock) > 1e-6);
  if (!bare && mismatch) issues.push('Stock differs from panel thickness.');
  const resolved = bare || spans.length > 0;
  const net = spans.reduce((sum, s) => sum + s.to - s.from, 0);
  const straight = spans.reduce(
    (sum, s) => sum + Math.max(0, Math.min(s.to, edge?.straight ?? 0) - s.from),
    0,
  );
  const arc = Math.max(0, net - straight);
  if (arc > 1e-7) {
    if (edge?.customCorner)
      issues.push('Custom corner · verify the bend radius on the finished side.');
    else if (!run.radius) issues.push('Minimum bend radius unknown.');
    else if (edge && edge.radius < run.radius)
      issues.push('Corner tighter than the specified bend radius.');
  }
  const groove = !!(
    run.groove &&
    !edge?.customCorner &&
    run.finish === 'molding' &&
    resolved &&
    stock &&
    !mismatch &&
    offset &&
    slotWidth &&
    slotDepth &&
    offset > slotWidth / 2 &&
    offset + slotWidth / 2 < stock
  );
  if (run.finish === 'molding' && !groove)
    issues.push(
      run.groove
        ? 'Check slot width, depth and center within measured stock. Groove unresolved.'
        : 'No groove requested. Verify the slot on scrap.',
    );
  const validStock = !piece || allowance === null || piece > allowance;
  if (!bare && !validStock) issues.push('Stock length must exceed the join allowance.');
  const joins =
    piece && validStock && resolved && allowance !== null
      ? spans.reduce(
          (n, s) =>
            n + Math.max(0, Math.ceil((s.to - s.from - piece) / (piece - allowance) - 1e-10)),
          0,
        )
      : null;
  const extra = joins === null ? 0 : joins * (allowance ?? 0);
  if (!bare && (!piece || allowance === null))
    issues.push('Confirm stock length and allowance for joins. Continuous length shown.');
  if (!bare && waste === null) issues.push('Waste allowance unknown.');
  const required = bare
    ? 0
    : !resolved || waste === null || !validStock || (!!piece && allowance === null)
      ? null
      : (net + extra) * (1 + waste / 100);
  const count = piece && required !== null ? Math.ceil(required / piece - 1e-10) : null;
  const purchase = piece && count !== null ? piece * count : required;
  return {
    run,
    name: edge?.name ?? run.edge + ' · detached',
    edge,
    path,
    spans,
    groove,
    issues,
    straight: resolved ? straight : null,
    arc: resolved ? arc : null,
    net: resolved ? net : null,
    joins,
    count,
    required,
    purchase,
  };
}
export function trimSchedule(c: Cabinet) {
  if (!c.trim?.length) return [];
  const paths = new Map(edges(c).map((e) => [e.id, e]));
  return c.trim.map((run) => measureTrim(run, paths.get(run.edge)));
}
