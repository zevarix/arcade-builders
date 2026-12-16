import { inspectShell, type Cabinet, type Shell } from './cabinet-model.mjs';
import type { Equipment, Measurement } from './equipment-model.mjs';
import {
  geometry,
  margins,
  physical,
  profileContains,
  section,
  separation,
  type Part,
} from './equipment-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { inspectPath, type Fit } from './mount-fit.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
const eps = 1e-8;
export interface Result {
  label: string;
  status: 'within entered limits' | 'conflict' | 'possible conflict' | 'unknown';
  gap?: number;
  worst?: number;
  limit?: number;
  fraction?: number;
  owner?: string;
  station?: number;
  action?: 'seated' | 'lid' | 'remove';
}
export function stockConflicts(c: Cabinet, s: Shell) {
  const { inside } = inspectShell(s);
  if (inside === null) return [];
  const candidates: [string, Measurement][] = [
    ['Controller', c.surfaces?.preview && c.source ? c.source.design.panel.width : null],
    ['Display', c.equipment?.display?.body.width ?? null],
    ['Marquee bay', c.equipment?.marquee?.body.width ?? null],
  ];
  const result: { name: string; short: number }[] = [];
  for (const [name, w] of candidates)
    if (w !== null && w > inside + eps) result.push({ name, short: w - inside });
  return result;
}
export function inspectEquipment(shell: Shell, e: Equipment, fit: Fit | null = null): Result[] {
  const result: Result[] = [];
  const unknown = (label: string) => result.push({ label, status: 'unknown' });
  const conflict = (label: string) => result.push({ label, status: 'conflict' });
  const { parts, missing } = geometry(e);
  const measured = parts.filter(physical);
  const { profile, width } = inspectShell(shell),
    { left, right } = shell;
  const { gap, tolerance } = e;
  function clearance(label: string, n: Measurement, limit: Measurement = gap) {
    if (n === null) {
      unknown(label);
      return;
    }
    const worst = tolerance === null ? null : n - 2 * tolerance;
    const status =
      n < (limit ?? 0) - eps
        ? 'conflict'
        : limit === null || worst === null
          ? 'unknown'
          : worst < limit - eps
            ? 'possible conflict'
            : 'within entered limits';
    result.push({
      label,
      status,
      gap: n,
      ...(worst === null ? {} : { worst }),
      ...(limit === null ? {} : { limit }),
    });
  }
  for (const name of missing) unknown(name + ' · measurements');
  if (!e.source) unknown('Measurement source');
  if (gap === null || tolerance === null) unknown('Required gap or per-face tolerance');
  const d = e.display;
  if (d) {
    for (const [field, value] of [
      ['Display model', d.model],
      ['Bracket compatibility', d.compatibility],
      ['Rated orientation', d.orientation],
      ['Attachment evidence', d.attachment],
      ['Display mass', d.mass],
    ] as const)
      if (!value) unknown(field);
    const active = margins({ ...d.body, x: 0, up: 0 }, d.active);
    clearance('Active image / housing', active ? Math.min(...active) : null, 0);
    if (d.cover) {
      const { opening, size, retention, pull } = d.cover;
      const rail = margins(size, opening),
        image = margins(opening, d.active);
      if (rail && Math.min(...rail) <= eps) conflict('Opening outside bezel or missing edge');
      if (image)
        for (const [j, label] of ['left', 'right', 'bottom', 'top'].entries())
          clearance('Opening / image · ' + label, image[j] ?? null, 0);
      else unknown('Opening / active image');
      if (!retention) unknown('Cover retention');
      if (pull === null) unknown('Cover removal distance');
    }
  }
  const m = e.marquee;
  if (m) {
    const i = m[m.mode];
    for (const k of ['width', 'height', 'depth'] as const) {
      const available = m.body[k],
        needed = i[k];
      clearance(
        'Bay ' + k + ' / insert',
        available === null || needed === null
          ? null
          : (available - needed) / (k === 'depth' ? 1 : 2),
      );
    }
    if (i.depth !== null && m.body.depth !== null) {
      const spare = m.body.depth - i.depth;
      clearance('Bay / power space', i.power === null ? null : spare - i.power, 0);
      clearance('Bay / air space', i.air === null ? null : spare - i.air, 0);
    }
    if (!i.retention) unknown('Marquee retention');
    if (i.pull === null) unknown('Insert removal distance');
    else if (i.depth !== null) clearance('Insert exit', i.pull - i.depth, 0);
  }
  for (const p of parts) {
    if (p.role === 'image') continue;
    const b = bounds(p.points);
    clearance(p.label + ' / left stock', left === null ? null : b.min.x - left);
    clearance(
      p.label + ' / right stock',
      width === null || right === null ? null : width - right - b.max.x,
    );
    if (!profile.length) unknown(p.label + ' / side profile');
    else if (!profileContains(profile, section(p.points)))
      conflict(p.label + ' outside side profile');
  }
  for (const [i, a] of measured.entries())
    for (const b of measured.slice(i + 1)) {
      if (a.role === 'space' && b.role === 'space') continue;
      if (a.owner === b.owner && (a.owner === 'cover' || a.role === 'space' || b.role === 'space'))
        continue;
      const n = separation(a, b);
      const same = a.owner === b.owner;
      const need = same ? 0 : gap;
      if (n < (need ?? 0) + 2 * (tolerance ?? 0) - eps)
        clearance(a.label + ' / ' + b.label, n, need);
    }
  const obstacles = [...(fit?.blocks ?? [])];
  for (const [index, item] of (fit?.items ?? []).entries()) {
    for (const hit of item.hits)
      if (hit.target.startsWith('Equipment · '))
        result.push({
          label: item.label + ' · ' + hit.part + ' / ' + hit.target.slice('Equipment · '.length),
          status: 'possible conflict',
          station: index,
          action: hit.action,
          fraction: hit.fraction,
        });
    if (item.envelope.length) obstacles.push({ label: item.label, points: item.envelope });
    for (const solid of item.solids)
      if (solid.kind !== 'footprint')
        obstacles.push({ label: item.label + ' · ' + solid.label, points: solid.points });
    obstacles.push(...item.zones);
  }
  function probe(p: Part, target: { label: string; points: Point3[] }, moving: boolean) {
    const box = bounds(target.points);
    const test = (b: ReturnType<typeof bounds>) =>
      (['x', 'y', 'z'] as const).every(
        (k) => box.min[k] < b.max[k] - eps && box.max[k] > b.min[k] + eps,
      );
    const fraction =
      moving && p.travel
        ? inspectPath(p.points, p.travel, test)
        : test(bounds(p.points))
          ? 0
          : null;
    if (fraction === null) return;
    const label = moving
      ? (p.owner === 'cover' ? 'Cover removal' : 'Insert removal') + ' / ' + target.label
      : p.label + ' / ' + target.label;
    const prior = result.find((r) => r.label === label && r.owner === p.owner);
    if (prior) {
      if (fraction < (prior.fraction ?? 1)) prior.fraction = fraction;
      return;
    }
    result.push({
      label,
      status: 'possible conflict',
      owner: p.owner,
      ...(moving ? { fraction } : {}),
    });
  }
  for (const p of measured) {
    for (const obstacle of fit?.blocks ?? []) probe(p, obstacle, false);
    if (!p.travel) continue;
    for (const other of measured)
      if (other.owner !== p.owner && !(p.owner === 'cover' && other.role === 'body'))
        probe(p, other, true);
    for (const obstacle of obstacles) probe(p, obstacle, true);
  }
  if (!fit) unknown('Controller travel · add a measured mount');
  else
    for (const item of fit.items) {
      if (!item.lid) unknown(item.label + ' / lid motion');
      if (item.slot && !item.remove) unknown(item.label + ' / extraction');
    }
  return result;
}
