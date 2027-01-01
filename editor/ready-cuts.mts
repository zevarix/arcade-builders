import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import type { Blank } from './construction-stock.mjs';
import { cornerCutDecision } from './corner-plan.mjs';
import { solveCorners } from './corner-solver.mjs';
import { choice, list, record } from './enclosure-input.mjs';
import { measurements, type Unit } from './plan-document.mjs';

const fits = ['review', 'previous', 'next', 'miter', 'open'] as const;
export interface Corner {
  index: number;
  fit: (typeof fits)[number];
  depth: number | null;
  gap: number | null;
  trim: number | null;
  allowance: number | null;
}

// Corner i joins the end of perimeter edge i-1 to the beginning of i.
// Trim and roughing allowances belong to panel i. The two side sheets
// and any separate case parts are outside this loop.
export function newCorners(rows: Blank[]): Corner[] {
  return rows
    .slice(2)
    .filter((r) => !r.separate)
    .map((_, i) => ({
      index: i + 2,
      fit: 'review',
      depth: null,
      gap: null,
      trim: null,
      allowance: null,
    }));
}
export function readCorners(raw: unknown, rows: Blank[]) {
  const defaults = newCorners(rows);
  const values = list(raw, defaults.length);
  if (values.length !== defaults.length) throw Error('Check the corner count.');
  for (const [i, corner] of defaults.entries()) {
    const value = record(values[i], Object.keys(corner));
    if (value['index'] !== corner.index) throw Error('Match each joint to its starting panel.');
    corner.fit = choice(value['fit'], fits);
    for (const key of ['depth', 'gap', 'trim', 'allowance'] as const) {
      const n = value[key];
      if (n !== null && (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1000))
        throw Error('Check the corner measurements.');
      corner[key] = n;
    }
    if (
      corner.fit !== 'previous' &&
      corner.fit !== 'next' &&
      (corner.depth !== null || corner.gap !== null)
    )
      throw Error('Set the owning panel before adding a recess.');
  }
  return defaults;
}

export interface Setback {
  outside: number;
  inside: number;
}
const square = (): Setback => ({ outside: 0, inside: 0 });
const eps = 1e-7;
const degrees = (r: number) => Number(((r * 180) / Math.PI).toFixed(3)) + '°';
const indexName = (i: number) => 'P' + String(i + 1).padStart(2, '0');
export function finishCuts(c: Cabinet, source: Blank[], input: Corner[] | undefined, unit: Unit) {
  const m = measurements(unit).length;
  const rows = source.map((r) => ({ ...r }));
  const { profile } = inspectShell(c.shell);
  const corners = input ?? newCorners(rows);
  const cornerSolution = solveCorners(c, unit);
  const holds: string[] = [],
    notes: string[] = [];
  const blocked = new Set<number>();
  const edges = rows.map(() => ({ start: square(), end: square() }));
  const connections = corners.map((choice, i) => {
    const b = choice.index,
      a = i ? b - 1 : corners.length + 1;
    const before = rows[a],
      after = rows[b],
      end = edges[a],
      start = edges[b];
    if (!before || !after || !start || !end) throw Error('Missing perimeter panel.');
    const name = indexName(a) + ' ' + before.label + ' → ' + indexName(b) + ' ' + after.label;
    const p = profile.at(i - 1),
      q = profile[i],
      r = profile[(i + 1) % profile.length];
    const ay = p && q ? q.y - p.y : 0,
      az = p && q ? q.z - p.z : 0;
    const by = r && q ? r.y - q.y : 0,
      bz = r && q ? r.z - q.z : 0;
    const turn =
      Math.hypot(ay, az) > eps && Math.hypot(by, bz) > eps
        ? Math.atan2(ay * bz - az * by, ay * by + az * bz)
        : null;
    const title = name + (turn === null ? '' : ' · turn ' + degrees(turn));
    const issue = (reason: string, stop = false) => {
      const message = title + ' · ' + reason;
      holds.push(message);
      if (stop) {
        blocked.add(a);
        blocked.add(b);
      }
      return message;
    };
    const separate = [before, after].some((panel) => panel.disposition === 'resolved');
    const decision = cornerCutDecision(
      c,
      cornerSolution,
      i,
      before.thickness,
      after.thickness,
      unit,
    );
    if (decision.kind === 'hold') {
      if (cornerSolution.byVertexIndex.has(i)) return issue(decision.reason, decision.stop);
      if (choice.fit !== 'review' && choice.fit !== 'open')
        return issue(decision.reason, decision.stop);
    }
    if (decision.kind === 'resolved') {
      if (separate) return issue('Verify the separate insert or opening at this edge.');
      if (before.outline || after.outline)
        return issue(
          'A custom outline replaces this edge. Measure its ends on the actual profile.',
          true,
        );
      end.end = decision.prevEnd;
      start.start = decision.nextStart;
      const message = title + ' · ' + decision.note;
      notes.push(message);
      return message;
    }
    if (choice.fit === 'review') {
      if (separate) return issue('Verify the separate insert or opening at this edge.');
      return issue(
        'Full spans meet. Choose which panel owns the corner before treating either length as finished.',
      );
    }
    if (choice.fit === 'open') {
      if (separate) {
        const message =
          title +
          ' · Separate supply. Check the documented opening, support and installation clearance.';
        notes.push(message);
        return message;
      }
      if (turn !== null && turn > eps)
        return issue('Both full spans overlap. Check a real opening or choose an owner.', true);
      return issue('Separate ends. Measure support, installation clearance and the edge finish.');
    }
    if (separate || before.disposition === 'unresolved' || after.disposition === 'unresolved')
      return issue('Resolve both adjoining pieces before using a corner cut.', true);
    if (before.outline || after.outline)
      return issue(
        'A custom outline replaces this edge. Measure its ends on the actual profile.',
        true,
      );
    const ta = before.thickness,
      tb = after.thickness;
    if (ta === null || tb === null) return issue('Measure both mating thicknesses.', true);
    if (turn === null || Math.abs(Math.sin(turn)) < eps)
      return issue('Missing or collinear edges. Check separate end support.', true);
    const sin = Math.sin(turn),
      cos = Math.cos(turn);
    // Intersect the two inside lines, offset perpendicular to the profile by
    // each panel thickness. Positive setbacks shorten a span. A re-entrant
    // corner instead extends the inside intersection past the named vertex.
    const ia = (tb - ta * cos) / sin,
      ib = (ta - tb * cos) / sin;
    let method = 'Miter';
    if (choice.fit === 'miter') {
      end.end = { outside: 0, inside: ia };
      start.start = { outside: 0, inside: ib };
    } else {
      const previous = choice.fit === 'previous';
      const owner = previous ? ta : tb;
      const { depth, gap } = choice;
      if (depth !== null && depth >= owner - eps)
        return issue('Recess depth leaves no stock on the owning panel.', true);
      if (depth && (turn < 0 || Math.abs(cos) > eps))
        return issue(
          'Angled or inside recess. A separate measured shoulder drawing is required.',
          true,
        );
      if (depth && (gap === null || gap >= depth - eps))
        return issue('Measure the end gap. It must leave positive engagement.', true);
      if (!depth && gap) return issue('A gap needs a measured recess.', true);
      const engagement = (depth ?? 0) - (gap ?? 0);
      const convex = turn > 0;
      if (previous === convex) {
        end.end = { outside: 0, inside: (-ta * cos) / sin };
        start.start = { outside: (ta - engagement) / sin, inside: ib - engagement / sin };
      } else {
        end.end = { outside: (tb - engagement) / sin, inside: ia - engagement / sin };
        start.start = { outside: 0, inside: (-tb * cos) / sin };
      }
      method =
        indexName(previous ? a : b) +
        ' owns the corner' +
        (depth
          ? ' · recess ' + m(depth) + ' · gap ' + m(gap) + ' · engagement ' + m(engagement)
          : ' · butt');
    }
    const message = title + ' · ' + method;
    notes.push(message);
    return message;
  });
  const panels = corners.map(({ index, trim, allowance }) => {
    const piece = rows[index],
      edge = edges[index];
    if (!piece || !edge) throw Error('Missing corner dimensions.');
    const name = indexName(index) + ' ' + piece.label;
    const { start, end } = edge;
    const bevel = (s: Setback) =>
      piece.thickness === null
        ? 'Unknown'
        : degrees(Math.atan2(s.inside - s.outside, piece.thickness));
    const span = piece.span,
      adjustment = trim ?? 0;
    if (
      piece.key === 'deck' &&
      c.trim?.some((run) => run.finish !== 'bare' && /^deck:[02]$/.test(run.edge)) &&
      trim === null
    )
      holds.push(
        name +
          ' · Measure the installed end trim. Enter zero only when it does not shorten the deck.',
      );
    const outer = span === null ? null : span - start.outside - end.outside - adjustment;
    const inner = span === null ? null : span - start.inside - end.inside - adjustment;
    const length =
      span === null
        ? null
        : span -
          Math.min(start.outside, start.inside) -
          Math.min(end.outside, end.inside) -
          adjustment;
    const raw = length === null ? null : length + (allowance ?? 0);
    const invalid =
      inner === null ||
      outer === null ||
      inner <= eps ||
      outer <= eps ||
      raw === null ||
      !Number.isFinite(raw) ||
      raw > 1000;
    if (invalid) {
      holds.push(name + ' · End cuts or trim leave an invalid or unknown length.');
      blocked.add(index);
    }
    if ((trim || allowance) && (piece.outline || piece.disposition === 'resolved')) {
      holds.push(name + ' · Check trim and allowances on the separate part or custom outline.');
      blocked.add(index);
    }
    const next = corners[(index - 1) % corners.length];
    const startResolved = cornerSolution.byVertexIndex.get(index - 2)?.status === 'resolved';
    const endResolved =
      cornerSolution.byVertexIndex.get((index - 1) % corners.length)?.status === 'resolved';
    const open =
      blocked.has(index) ||
      !next ||
      (!startResolved &&
        (corners[index - 2]?.fit === 'review' || corners[index - 2]?.fit === 'open')) ||
      (!endResolved && (next.fit === 'review' || next.fit === 'open'));
    const active = [trim, allowance, start.inside, end.inside, start.outside, end.outside].some(
      Boolean,
    );
    if (!blocked.has(index) && active) piece.span = raw;
    const text = blocked.has(index)
      ? name + ' · Hold. Resolve the joint before cutting.'
      : name +
        ' · ' +
        (open ? 'Provisional' : 'End fit') +
        ' · nominal ' +
        m(span) +
        ' · outer ' +
        m(outer) +
        ' · inner ' +
        m(inner) +
        ' · bevel from square, start / end ' +
        bevel(start) +
        ' / ' +
        bevel(end) +
        ' · trim deduction ' +
        m(trim) +
        ' · extra stock ' +
        m(allowance) +
        ' · blank ' +
        m(raw);
    if (active || input) notes.push(text);
    return { index, start, end, outer, inner, raw: blocked.has(index) ? null : raw, text };
  });
  if (input || holds.length)
    notes.push(
      'Size the blank from the longer point at each end. Positive bevel shortens the inside face. A blank allowance or trim field left empty makes no adjustment. Verify saw setup and support on scrap.',
    );
  return { rows, holds, notes, blocked: [...blocked], panels, connections };
}
