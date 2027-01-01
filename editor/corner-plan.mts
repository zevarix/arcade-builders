import { customLayer } from './cabinet-geometry.mjs';
import { inspectShell, type Cabinet, type Station } from './cabinet-model.mjs';
import type { Blank } from './construction-stock.mjs';
import {
  cornerMethodLabel,
  solveCorners,
  type CornerEndAdjustment,
  type CornerSolution,
  type SolvedCorner,
} from './corner-solver.mjs';
import type { CornerOrientation } from './corner-geometry.mjs';
import {
  CORNER_ID_PATTERN,
  cornerPartId,
  panelStockFor,
  perimeterPartIds,
  shellVertexKeys,
} from './corner-model.mjs';
import type { CostItem } from './cost-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { list, record } from './enclosure-input.mjs';
import { measurements, table, type Unit } from './plan-document.mjs';
import type { ReadyLabel } from './ready-sequence-model.mjs';
import { cabinetSpans, spanLength, type ShellSpan } from './shell-spans.mjs';
import { names, type Face } from './surface-model.mjs';

export interface WorkshopCornerRecord {
  id: string;
  signature: string;
  verified: boolean;
  note: string;
}

export interface CornerAssemblyPiece {
  code: string;
  name: string;
  detail: string;
  direction: [number, number, number];
  faces: Point3[][];
  reference: boolean;
}

export type CornerCutDecision =
  | { kind: 'sharp' }
  | { kind: 'hold'; reason: string; stop: boolean }
  | {
      kind: 'resolved';
      prevEnd: { outside: number; inside: number };
      nextStart: { outside: number; inside: number };
      note: string;
    };

const EPS = 1e-7;
const dimIn = (n: number) => String(Number(n.toFixed(4)));
const sqFt = (sqIn: number) => sqIn / 144;

function statusText(solved: SolvedCorner): string {
  switch (solved.status) {
    case 'resolved':
      return 'Resolved';
    case 'reference':
      return 'Reference only';
    case 'stale':
      return 'Stale — reconfirm';
    case 'ambiguous':
      return 'Ambiguous outline';
    case 'held':
      return 'Held — missing inputs';
  }
}

// Determine whether perimeter span `spanIndex` remains unresolved due to a custom side.
// Once every active endpoint corner on this span is resolved, the span clears to 'make'.
export function spanCornerDisposition(
  c: Cabinet,
  solution: CornerSolution,
  spanIndex: number,
  segment: ShellSpan | undefined,
  perimeterCount: number,
): { disposition?: 'unresolved'; explanation?: string } {
  if (!customLayer(c, 'side')) return {};
  if (!solution.inspection.matched || !segment) {
    return {
      disposition: 'unresolved',
      explanation:
        'Custom side · no unique span correspondence; confirm mating ends and corner closure before cutting.',
    };
  }
  const startCorner = solution.byVertexIndex.get(spanIndex);
  const endCorner = solution.byVertexIndex.get((spanIndex + 1) % perimeterCount);
  const unresolved: SolvedCorner[] = [];
  if (startCorner && startCorner.status !== 'resolved') unresolved.push(startCorner);
  if (endCorner && endCorner.status !== 'resolved') unresolved.push(endCorner);
  if (unresolved.length) {
    const names = unresolved.map((u) => u.geometry.code + ' (' + statusText(u) + ')').join(', ');
    return {
      disposition: 'unresolved',
      explanation:
        'Custom side · ' + names + ' · confirm mating ends and corner closure before cutting.',
    };
  }
  if (segment.changed && !startCorner && !endCorner) {
    return {
      disposition: 'unresolved',
      explanation: 'Custom side · confirm mating ends and corner closure before cutting.',
    };
  }
  const resolved = [startCorner, endCorner].filter(
    (x): x is SolvedCorner => x?.status === 'resolved',
  );
  if (resolved.length) {
    return {
      explanation:
        'Resolved corner ends · ' +
        resolved
          .map((r) => r.geometry.code + ' (' + cornerMethodLabel(r.spec.method) + ')')
          .join(', '),
    };
  }
  return {};
}

function adjustmentSetback(
  adj: CornerEndAdjustment,
  thickness: number | null,
  orientation: CornerOrientation,
): { outside: number; inside: number } {
  const base = adj.extraSetback - adj.engagement;
  if (adj.joint === 'miter' && adj.bevelDeg !== null && thickness !== null) {
    const delta = thickness * Math.tan((adj.bevelDeg * Math.PI) / 180);
    const sign = orientation === 'inside' ? -1 : 1;
    return { outside: base, inside: base + sign * delta };
  }
  return { outside: base, inside: base };
}

// Evaluate vertex `vertexIndex` in finishCuts (#741 single-application setbacks & joints).
export function cornerCutDecision(
  c: Cabinet,
  solution: CornerSolution,
  vertexIndex: number,
  prevThickness: number | null,
  nextThickness: number | null,
  unit: Unit,
): CornerCutDecision {
  const solved = solution.byVertexIndex.get(vertexIndex);
  if (solved) {
    if (solved.status !== 'resolved') {
      const reason =
        solved.holds[0] ??
        solved.missing[0] ??
        solved.geometry.code + ' · Resolve corner construction before cutting.';
      return { kind: 'hold', reason, stop: true };
    }
    const m = measurements(unit).length;
    const ori = solved.geometry.orientation;
    const prevEnd = adjustmentSetback(solved.startAdjustment, prevThickness, ori);
    const nextStart = adjustmentSetback(solved.endAdjustment, nextThickness, ori);
    const detail = [
      solved.geometry.code + ' · ' + cornerMethodLabel(solved.spec.method),
      'start ' +
        solved.startAdjustment.joint +
        (solved.startAdjustment.engagement
          ? ' (eng ' + m(solved.startAdjustment.engagement) + ')'
          : ''),
      'end ' +
        solved.endAdjustment.joint +
        (solved.endAdjustment.engagement
          ? ' (eng ' + m(solved.endAdjustment.engagement) + ')'
          : ''),
    ].join(' · ');
    return { kind: 'resolved', prevEnd, nextStart, note: detail };
  }
  if (c.geometry?.custom.includes('side') && !solution.inspection.matched) {
    return {
      kind: 'hold',
      reason:
        'Recheck the changed side against the original shell stations before fitting these ends.',
      stop: true,
    };
  }
  return { kind: 'sharp' };
}

function samplePolyline(pts: readonly Station[], count: number): Station[] {
  const first = pts[0],
    last = pts[pts.length - 1];
  if (!first || !last || pts.length < 2 || count < 1) return [...pts];
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    if (a && b) total += spanLength(a, b);
    cum.push(total);
  }
  if (total <= EPS) return [first, last];
  const out: Station[] = [first];
  for (let k = 1; k < count; k++) {
    const target = (total * k) / count;
    let j = 1;
    while (j < cum.length - 1 && (cum[j] ?? 0) < target) j++;
    const a = pts[j - 1],
      b = pts[j];
    const lo = cum[j - 1] ?? 0,
      hi = cum[j] ?? total;
    const t = hi > lo + EPS ? Math.max(0, Math.min(1, (target - lo) / (hi - lo))) : 0;
    if (a && b) out.push({ y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z) });
  }
  out.push(last);
  return out;
}

function extrudeFacet(
  a: Station,
  b: Station,
  left: number,
  rightX: number,
  thickness: number | null,
): { faces: Point3[][]; direction: [number, number, number] } {
  const len = spanLength(a, b);
  const d: [number, number, number] =
    len > EPS ? [0, (b.z - a.z) / len, (a.y - b.y) / len] : [0, 1, 0];
  const front: Point3[] = [
    { x: left, y: a.y, z: a.z },
    { x: rightX, y: a.y, z: a.z },
    { x: rightX, y: b.y, z: b.z },
    { x: left, y: b.y, z: b.z },
  ];
  if (thickness === null || thickness <= EPS) return { faces: [front], direction: d };
  const back: Point3[] = front.map((p) => ({
    x: p.x,
    y: p.y - d[1] * thickness,
    z: p.z - d[2] * thickness,
  }));
  const faces: Point3[][] = [front, back];
  for (let i = 0; i < 4; i++) {
    const p = front[i],
      q = front[(i + 3) % 4],
      r = back[(i + 3) % 4],
      s = back[i];
    if (p && q && r && s) faces.push([p, q, r, s]);
  }
  return { faces, direction: d };
}

// Build 3D Assembly Studio pieces for the corner transition after perimeter span `prevSpanIndex`.
export function cornerAssemblyPieces(
  solution: CornerSolution,
  prevSpanIndex: number,
  face: ShellSpan | undefined,
  fallbackDirection: [number, number, number],
  width: number | null,
  left: number | null,
  right: number | null,
  unit: Unit,
): { pieces: CornerAssemblyPiece[]; checks: string[] } {
  const checks: string[] = [];
  if (!face?.transition.length || width === null || left === null || right === null)
    return { pieces: [], checks };
  const r = width - right;
  const solved = solution.corners.find((x) => x.geometry.prevSpanIndex === prevSpanIndex);
  const m = measurements(unit).length;

  const flatFacets = face.transition.flatMap((a, j) => {
    const b = face.transition[j + 1];
    return b
      ? [
          [
            { x: left, ...a },
            { x: r, ...a },
            { x: r, ...b },
            { x: left, ...b },
          ],
        ]
      : [];
  });

  if (solved?.status !== 'resolved') {
    const code = solved?.geometry.code ?? 'GC' + (prevSpanIndex + 3);
    const label = solved ? 'Corner closure · ' + solved.geometry.prevLabel : 'Corner closure';
    const detail = solved
      ? statusText(solved) +
        ' · ' +
        (solved.missing[0] ?? solved.holds[0] ?? 'Specify material, construction and joints.')
      : 'Reference only · specify material, bent or segmented construction and joints.';
    if (solved && solved.status !== 'reference') {
      for (const h of solved.holds) checks.push(h);
    }
    return {
      pieces: [
        {
          code,
          name: label,
          detail,
          direction: fallbackDirection,
          faces: flatFacets,
          reference: true,
        },
      ],
      checks,
    };
  }

  for (const note of solved.notes) checks.push(note);

  if (solved.spec.method === 'segmented' && solved.blanks.length) {
    const pts = samplePolyline(face.transition, solved.blanks.length);
    const pieces: CornerAssemblyPiece[] = [];
    for (let k = 0; k < solved.blanks.length; k++) {
      const blank = solved.blanks[k];
      const a = pts[k],
        b = pts[k + 1];
      if (!blank || !a || !b) continue;
      const solid = extrudeFacet(a, b, left, r, blank.thickness);
      pieces.push({
        code: blank.code,
        name: blank.label,
        detail:
          m(blank.width) +
          ' × ' +
          m(blank.span) +
          ' × ' +
          m(blank.thickness) +
          ' · ' +
          blank.material +
          (blank.miterDeg !== undefined ? ' · bevel ' + blank.miterDeg + '°' : ''),
        direction: solid.direction,
        faces: solid.faces,
        reference: false,
      });
    }
    return { pieces, checks };
  }

  if (solved.spec.method === 'purchased' && solved.purchased) {
    const t = solved.spec.stock ?? 0.25;
    const faces = face.transition.flatMap((a, j) => {
      const b = face.transition[j + 1];
      return b ? extrudeFacet(a, b, left, r, t).faces : [];
    });
    return {
      pieces: [
        {
          code: solved.purchased.code,
          name: solved.purchased.label,
          detail:
            solved.purchased.profile +
            ' · length ' +
            m(solved.purchased.length) +
            ' · ' +
            solved.purchased.source,
          direction: fallbackDirection,
          faces: faces.length ? faces : flatFacets,
          reference: false,
        },
      ],
      checks,
    };
  }

  // Resolved bent skin with builder-supplied bend data.
  const blank = solved.blanks[0];
  const faces = face.transition.flatMap((a, j) => {
    const b = face.transition[j + 1];
    return b ? extrudeFacet(a, b, left, r, blank?.thickness ?? null).faces : [];
  });
  return {
    pieces: [
      {
        code: solved.geometry.code,
        name: blank?.label ?? 'Bent skin · ' + solved.geometry.prevLabel,
        detail: blank
          ? m(blank.width) +
            ' × ' +
            m(blank.span) +
            ' × ' +
            m(blank.thickness) +
            ' · ' +
            blank.material +
            ' · ' +
            (solved.spec.bent?.basis ?? 'measured') +
            ' bend data'
          : 'Bent skin',
        direction: fallbackDirection,
        faces: faces.length ? faces : flatFacets,
        reference: false,
      },
    ],
    checks,
  };
}

// Propagated ledge and return lengths for Budget without double-counting setbacks.
export function deckPropagatedSpan(c: Cabinet): number | null {
  const { length } = inspectShell(c.shell);
  const spans = cabinetSpans(c);
  if (!spans) return length;
  const deckIdx = perimeterPartIds(c).indexOf('deck');
  const seg = deckIdx >= 0 ? spans[deckIdx] : undefined;
  return seg ? spanLength(seg.start, seg.end) : length;
}

export function returnPropagatedSpan(c: Cabinet, returnIndex: number): number | null {
  const { profile } = inspectShell(c.shell);
  const spans = cabinetSpans(c);
  const spanIdx = 2 + returnIndex;
  const seg = spans?.[spanIdx];
  if (seg) return spanLength(seg.start, seg.end);
  const a = profile[spanIdx],
    b = profile[spanIdx + 1];
  return a && b ? spanLength(a, b) : null;
}

// Budget items for resolved corner constructions only (zero charges for reference/held corners).
export function cornerBudgetRows(c: Cabinet): { rows: CostItem[]; finishSqIn: number } {
  const solution = solveCorners(c, 'in');
  const rows: CostItem[] = [];
  let finishSqIn = 0;
  for (const solved of solution.corners) {
    if (solved.status !== 'resolved') continue;
    if (solved.purchased) {
      const p = solved.purchased;
      rows.push({
        id: p.id,
        name: p.code + ' · ' + p.label,
        category: 'stock',
        unit: 'each',
        quantity: p.quantity,
        source: p.profile + ' · ' + dimIn(p.length) + ' in · ' + p.source,
        hint: 'Purchased corner profile counted once. Confirm adhesive, cleats and end trim.',
      });
      continue;
    }
    const first = solved.blanks[0];
    if (first) {
      const areaSqIn = solved.blanks.reduce((sum, b) => sum + b.width * b.span, 0);
      finishSqIn += areaSqIn;
      const size =
        solved.blanks.length +
        ' × ' +
        [first.width, first.span, first.thickness].map(dimIn).join(' × ') +
        ' in';
      rows.push({
        id: 'corner:stock:' + solved.geometry.id,
        name:
          solved.geometry.code +
          ' · ' +
          cornerMethodLabel(solved.spec.method) +
          ' (' +
          solved.geometry.prevLabel +
          ' → ' +
          solved.geometry.nextLabel +
          ')',
        category: 'stock',
        unit: 'ft²',
        quantity: sqFt(areaSqIn),
        source: [first.material, size, first.source].filter(Boolean).join(' · '),
        hint: 'Derived corner blank area only. Adjoining straight spans are already shortened to their tangent ends.',
      });
    }
  }
  return { rows, finishSqIn };
}

// Workshop Ready integration: sheet blanks for resolved segmented/bent corners,
// single purchase items for resolved purchased profiles, and explicit holds for unresolved corners.
export function workshopCornerPlan(
  c: Cabinet,
  baseRowCount: number,
  framingCount: number,
  unit: Unit,
): {
  solution: CornerSolution;
  blanks: Blank[];
  labels: ReadyLabel[];
  holds: string[];
  notes: string[];
  purchase: CostItem[];
  reportHtml: string;
} {
  const solution = solveCorners(c, unit);
  const blanks: Blank[] = [];
  const labels: ReadyLabel[] = [];
  const holds = [...solution.holds];
  const notes: string[] = [];
  const purchase: CostItem[] = [];
  const m = measurements(unit).length;

  for (const solved of solution.corners) {
    notes.push(...solved.notes);
    if (solved.status === 'resolved' && solved.blanks.length) {
      for (const b of solved.blanks) {
        const index = baseRowCount + framingCount + labels.length + 1;
        blanks.push({
          key: 'front',
          label: b.code + ' · ' + b.label,
          width: b.width,
          span: b.span,
          thickness: b.thickness,
          material: b.material,
          disposition: 'make',
          explanation: cornerMethodLabel(solved.spec.method),
          index,
        });
        labels.push({
          id: b.code,
          name: b.label,
          width: b.width,
          span: b.span,
          thickness: b.thickness,
          face:
            solved.geometry.prevLabel +
            ' → ' +
            solved.geometry.nextLabel +
            (b.miterDeg !== undefined ? ' · bevel ' + b.miterDeg + '°' : ''),
          step: '2 · Corner closure',
          status:
            'Corner · ' +
            cornerMethodLabel(solved.spec.method) +
            (b.miterDeg !== undefined ? ' · ' + b.miterDeg + '°' : ''),
        });
      }
      continue;
    }
    if (solved.status === 'resolved' && solved.purchased) {
      const p = solved.purchased;
      labels.push({
        id: p.code,
        name: p.label,
        width: p.length,
        span: solved.geometry.chordLength,
        thickness: solved.spec.stock,
        face: solved.geometry.prevLabel + ' → ' + solved.geometry.nextLabel,
        step: '2 · Purchased corner',
        status: 'Purchased profile · ' + p.profile,
        sheet: false,
      });
      purchase.push({
        id: 'shop:' + p.id,
        name: p.code + ' · ' + p.label,
        category: 'stock',
        unit: 'each',
        quantity: p.quantity,
        source: p.profile + ' · ' + dimIn(p.length) + ' in · ' + p.source,
      });
      continue;
    }
    // Reference, held, stale, or ambiguous: NEVER emit a sheet blank or purchase quantity.
    labels.push({
      id: solved.geometry.code,
      name: 'Corner closure · ' + solved.geometry.prevLabel + ' → ' + solved.geometry.nextLabel,
      width: null,
      span: solved.geometry.arcLength || null,
      thickness: solved.spec.stock,
      face: solved.geometry.prevLabel + ' → ' + solved.geometry.nextLabel,
      step: '2 · Corner closure',
      status: 'Held · ' + statusText(solved),
      sheet: false,
    });
  }

  const reportHtml = solution.corners.length
    ? table(
        'Corner construction and closures',
        ['Code · corner', 'Method & state', 'Tangent / joints', 'Output or remaining inputs'],
        solution.corners.map((s) => [
          s.geometry.code + ' · ' + s.geometry.prevLabel + ' → ' + s.geometry.nextLabel,
          cornerMethodLabel(s.spec.method) + ' · ' + statusText(s),
          'Setbacks ' +
            m(s.geometry.tangentSetbackStart) +
            ' / ' +
            m(s.geometry.tangentSetbackEnd) +
            ' · joints ' +
            s.startAdjustment.joint +
            ' / ' +
            s.endAdjustment.joint,
          s.status === 'resolved'
            ? s.purchased
              ? 'Purchased · ' + s.purchased.profile + ' (' + m(s.purchased.length) + ')'
              : s.blanks.length +
                ' sheet ' +
                (s.blanks.length === 1 ? 'blank' : 'blanks') +
                ' · ' +
                m(s.blanks[0]?.width ?? null) +
                ' × ' +
                m(s.blanks[0]?.span ?? null) +
                ' × ' +
                m(s.blanks[0]?.thickness ?? null)
            : [...s.missing, ...s.holds].slice(0, 2).join(' ') || 'Reference only',
        ]),
      )
    : '';

  return { solution, blanks, labels, holds, notes, purchase, reportHtml };
}

// Private Workshop.corners validation and revision helpers.
export function readWorkshopCorners(raw: unknown): WorkshopCornerRecord[] {
  const items = list(raw, 24).map((entry) => {
    const r = record(entry, ['id', 'signature', 'verified', 'note']);
    const id = r['id'],
      signature = r['signature'],
      verified = r['verified'],
      note = r['note'];
    if (
      typeof id !== 'string' ||
      !CORNER_ID_PATTERN.test(id) ||
      typeof signature !== 'string' ||
      !signature.trim() ||
      signature.length > 120 ||
      /[\p{Cc}]/u.test(signature) ||
      typeof verified !== 'boolean' ||
      typeof note !== 'string' ||
      note.length > 240 ||
      /[\p{Cc}]/u.test(note)
    )
      throw Error('Invalid workshop corner evidence record.');
    return { id, signature, verified, note };
  });
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) throw Error('Duplicate workshop corner record.');
    seen.add(item.id);
  }
  return items;
}

export function resetWorkshopCorners(records: WorkshopCornerRecord[] | undefined): void {
  for (const item of records ?? []) item.verified = false;
}

// Narrow signature for Workshop carry-forward so editing one return or corner
// invalidates only the affected panels and never invalidates unrelated panels or controllers.
export function panelCornerSignature(c: Cabinet, spanIndex: number): unknown {
  const partIds = perimeterPartIds(c);
  const vKeys = shellVertexKeys(c);
  const partId = partIds[spanIndex];
  const n = vKeys.length;
  const startKey = vKeys[spanIndex];
  const endKey = vKeys[(spanIndex + 1) % n];
  const startId = startKey ? cornerPartId(startKey) : '';
  const endId = endKey ? cornerPartId(endKey) : '';
  const touching = (c.geometry?.corners ?? [])
    .filter((spec) => spec.id === startId || spec.id === endId)
    .sort((a, b) => a.id.localeCompare(b.id));
  return {
    stock: partId ? panelStockFor(c, partId) : null,
    corners: touching,
  };
}

export function perimeterScheduleRows(c: Cabinet, profile: Station[], inside: number | null) {
  const spans = cabinetSpans(c);
  const corners = customLayer(c, 'side') ? solveCorners(c) : null;
  const partIds = perimeterPartIds(c);
  const perimeter: Face[] = [
    'base',
    'front',
    ...(c.shell.returns ?? []).map((): Face => 'front'),
    'deck',
    'display',
    'underside',
    'marquee',
    'top',
    'back',
  ];
  return perimeter.map((key, i) => {
    const seg = spans?.[i];
    const a = seg?.start ?? profile[i],
      b = seg?.end ?? profile[(i + 1) % perimeter.length];
    return {
      key,
      label: key === 'front' && i > 1 ? 'Front return ' + (i - 1) : names[key],
      width: inside,
      span: a && b ? spanLength(a, b) : null,
      ...(corners ? spanCornerDisposition(c, corners, i, seg, perimeter.length) : {}),
      thickness: panelStockFor(c, partIds[i] ?? key),
    };
  });
}

interface SeamSink {
  push(item: { kind: 'ledge' | 'seam'; points: [number, number][] }): unknown;
}

export function appendShellSeams(
  c: Cabinet,
  profile: Station[],
  playerIndex: number,
  height: number,
  left: number | null,
  right: number | null,
  width: number,
  front: SeamSink,
  plan: SeamSink,
) {
  const spans = cabinetSpans(c);
  if (left !== null && right !== null) {
    const xr = width - right;
    const seen = new Set<string>();
    const add = (list: SeamSink, t: string, kind: 'ledge' | 'seam', v: number) => {
      const k = t + kind + v.toFixed(5);
      if (!seen.has(k)) {
        seen.add(k);
        list.push({
          kind,
          points: [
            [left, v],
            [xr, v],
          ],
        });
      }
    };
    const mark = (kind: 'ledge' | 'seam', p: Station) => {
      add(front, 'f', kind, height - p.z);
      add(plan, 'p', kind, p.y);
    };
    for (const [i, p] of profile.entries()) {
      const seg = spans?.[i];
      const deck = i === playerIndex;
      if (seg) {
        mark(deck ? 'ledge' : 'seam', seg.start);
        if (deck || seg.changed) mark(deck ? 'ledge' : 'seam', seg.end);
      } else mark(deck || i === playerIndex + 1 ? 'ledge' : 'seam', p);
    }
  }
  return spans?.[playerIndex];
}

export function applyWorkshopCorners(
  c: Cabinet,
  baseRowCount: number,
  framingCount: number,
  labels: ReadyLabel[],
  issues: string[],
  unit: Unit,
) {
  const corners = workshopCornerPlan(c, baseRowCount, framingCount, unit);
  labels.push(...corners.labels);
  issues.push(...corners.holds);
  return corners;
}

export function markExcludedBlanks(
  excluded: readonly { name: string; reason: string }[],
  labels: ReadyLabel[],
  issues: string[],
) {
  for (const blocked of excluded) {
    const held = labels.find((l) => l.id + ' · ' + l.name === blocked.name);
    if (held && !held.status.startsWith('Replaced'))
      held.status = blocked.reason.startsWith('Held') ? blocked.reason : 'Held · ' + blocked.reason;
    issues.push(blocked.name + ' · ' + blocked.reason);
  }
}
