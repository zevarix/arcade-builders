import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { inspectCorners, type CornerGeometry, type CornerInspection } from './corner-geometry.mjs';
import {
  cornerSegmentId,
  cornerWrapId,
  defaultCornerConstruction,
  panelStockFor,
  type CornerConstruction,
  type CornerEndJoint,
  type CornerMethod,
} from './corner-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { spanLength } from './shell-spans.mjs';

export type CornerResolutionStatus = 'resolved' | 'held' | 'reference' | 'stale' | 'ambiguous';

export interface CornerDerivedBlank {
  partId: string;
  code: string;
  label: string;
  width: number;
  span: number;
  thickness: number;
  material: string;
  source: string;
  miterDeg?: number;
}

export interface CornerPurchasedItem {
  id: string;
  partId: string;
  code: string;
  label: string;
  profile: string;
  length: number;
  quantity: number;
  material: string;
  source: string;
}

export interface CornerEndAdjustment {
  joint: CornerEndJoint;
  // Additional setback applied ONCE beyond the surviving tangent endpoint.
  extraSetback: number;
  // Positive engagement added into a rabbet/dado on the mating closure or panel.
  engagement: number;
  // Net change to the adjoining surviving straight span length (negative shortens, positive lengthens).
  spanDelta: number;
  bevelDeg: number | null;
}

export interface SolvedCorner {
  geometry: CornerGeometry;
  spec: CornerConstruction;
  status: CornerResolutionStatus;
  stale: boolean;
  missing: string[];
  holds: string[];
  notes: string[];
  startAdjustment: CornerEndAdjustment;
  endAdjustment: CornerEndAdjustment;
  blanks: CornerDerivedBlank[];
  purchased: CornerPurchasedItem | null;
  // Edge trim along BOTH sides for this corner transition ONLY (never double-counts straight spans).
  trimLengthEachSide: number;
  trimLengthTotal: number;
}

export interface CornerSolution {
  inspection: CornerInspection;
  corners: SolvedCorner[];
  byId: ReadonlyMap<string, SolvedCorner>;
  byVertexIndex: ReadonlyMap<number, SolvedCorner>;
  resolvedCount: number;
  heldCount: number;
  allBlanks: CornerDerivedBlank[];
  allPurchased: CornerPurchasedItem[];
  holds: string[];
}

const EPS = 1e-7;
const clean = (n: number) => (n === 0 ? 0 : n);

function evalEndJoint(
  joint: CornerEndJoint,
  extraSetback: number | null,
  depth: number | null,
  gap: number | null,
  cornerStock: number | null,
  adjoiningStock: number | null,
  halfTurnDeg: number | null,
  endLabel: string,
  missing: string[],
  holds: string[],
): CornerEndAdjustment {
  const setback = extraSetback ?? 0;
  const negSetback = clean(-setback);
  if (joint === 'review') {
    missing.push('Choose ' + endLabel + ' end joint.');
    return { joint, extraSetback: setback, engagement: 0, spanDelta: negSetback, bevelDeg: null };
  }
  if (joint === 'open') {
    return { joint, extraSetback: setback, engagement: 0, spanDelta: negSetback, bevelDeg: null };
  }
  if (joint === 'butt') {
    return { joint, extraSetback: setback, engagement: 0, spanDelta: negSetback, bevelDeg: null };
  }
  if (joint === 'miter') {
    if (halfTurnDeg === null) {
      holds.push(
        endLabel +
          ' miter applies to segmented staves or flat chamfers; use butt, rabbet or dado on a tangent round.',
      );
      return { joint, extraSetback: setback, engagement: 0, spanDelta: negSetback, bevelDeg: null };
    }
    if (adjoiningStock === null) {
      missing.push('Measure ' + endLabel + ' panel stock thickness for mitered end.');
      return { joint, extraSetback: setback, engagement: 0, spanDelta: negSetback, bevelDeg: null };
    }
    return {
      joint,
      extraSetback: setback,
      engagement: 0,
      spanDelta: negSetback,
      bevelDeg: Math.round(halfTurnDeg * 1000) / 1000,
    };
  }
  // Rabbet or dado (#602 engagement applied once: engagement = depth - gap).
  if (depth === null) {
    missing.push('Measure ' + endLabel + ' ' + joint + ' depth.');
    return { joint, extraSetback: setback, engagement: 0, spanDelta: negSetback, bevelDeg: null };
  }
  if (gap === null) {
    missing.push('Measure ' + endLabel + ' ' + joint + ' end gap (enter 0 only for full seating).');
    return { joint, extraSetback: setback, engagement: 0, spanDelta: negSetback, bevelDeg: null };
  }
  if (cornerStock === null) {
    missing.push('Measure corner stock thickness for ' + endLabel + ' ' + joint + '.');
    return { joint, extraSetback: setback, engagement: 0, spanDelta: negSetback, bevelDeg: null };
  }
  if (depth >= cornerStock - EPS) {
    holds.push(endLabel + ' ' + joint + ' depth leaves no remaining stock.');
    return { joint, extraSetback: setback, engagement: 0, spanDelta: negSetback, bevelDeg: null };
  }
  if (gap >= depth - EPS) {
    holds.push(endLabel + ' ' + joint + ' gap leaves no positive engagement.');
    return { joint, extraSetback: setback, engagement: 0, spanDelta: negSetback, bevelDeg: null };
  }
  const engagement = depth - gap;
  return {
    joint,
    extraSetback: setback,
    engagement,
    spanDelta: clean(-setback + engagement),
    bevelDeg: null,
  };
}

function solveOne(
  c: Cabinet,
  geom: CornerGeometry,
  saved: CornerConstruction | undefined,
  inside: number | null,
  unit: Unit,
): SolvedCorner {
  const m = measurements(unit).length;
  const spec = saved ?? defaultCornerConstruction(geom.id, geom.signature, 'reference');
  const stale = saved !== undefined && saved.signature !== geom.signature;
  const missing: string[] = [];
  const holds: string[] = [];
  const notes: string[] = [];
  const zeroAdj: CornerEndAdjustment = {
    joint: spec.startJoint,
    extraSetback: spec.setbackStart ?? 0,
    engagement: 0,
    spanDelta: clean(-(spec.setbackStart ?? 0)),
    bevelDeg: null,
  };
  const zeroEndAdj: CornerEndAdjustment = {
    joint: spec.endJoint,
    extraSetback: spec.setbackEnd ?? 0,
    engagement: 0,
    spanDelta: clean(-(spec.setbackEnd ?? 0)),
    bevelDeg: null,
  };

  if (geom.ambiguous) {
    holds.push(
      geom.code +
        ' (' +
        geom.prevLabel +
        ' → ' +
        geom.nextLabel +
        '): side outline lacks unique shell correspondence; construction stays held.',
    );
    return {
      geometry: geom,
      spec,
      status: 'ambiguous',
      stale: false,
      missing: ['Restore traceable side spans before specifying corner construction.'],
      holds,
      notes,
      startAdjustment: zeroAdj,
      endAdjustment: zeroEndAdj,
      blanks: [],
      purchased: null,
      trimLengthEachSide: 0,
      trimLengthTotal: 0,
    };
  }

  if (spec.method === 'reference') {
    notes.push(
      geom.code +
        ' · Reference-only closure (' +
        geom.kind +
        ', ' +
        geom.orientation +
        '). Excluded from cutting and purchasing outputs.',
    );
    return {
      geometry: geom,
      spec,
      status: 'reference',
      stale,
      missing: [
        'Select purchased, segmented or bent construction to include this corner in cut output.',
      ],
      holds: [
        geom.code +
          ' (' +
          geom.prevLabel +
          ' → ' +
          geom.nextLabel +
          ') is reference-only and withheld from cutting output.',
      ],
      notes,
      startAdjustment: zeroAdj,
      endAdjustment: zeroEndAdj,
      blanks: [],
      purchased: null,
      trimLengthEachSide: geom.arcLength,
      trimLengthTotal: geom.arcLength * 2,
    };
  }

  if (stale) {
    holds.push(
      geom.code +
        ' (' +
        geom.prevLabel +
        ' → ' +
        geom.nextLabel +
        '): corner geometry changed since construction was specified; reconfirm stock, setbacks and joints.',
    );
  }

  if (inside === null) missing.push('Measure cabinet width and both side thicknesses.');
  const prevStock = panelStockFor(c, geom.prevPartId);
  const nextStock = panelStockFor(c, geom.nextPartId);

  const absTurnDeg = geom.turn !== null ? (Math.abs(geom.turn) * 180) / Math.PI : null;
  const endBevelDeg =
    absTurnDeg !== null
      ? spec.method === 'segmented' && spec.segmented && spec.segmented.segments >= 2
        ? absTurnDeg / (4 * spec.segmented.segments)
        : geom.kind === 'chamfer'
          ? absTurnDeg / 4
          : null
      : null;

  const startAdjustment = evalEndJoint(
    spec.startJoint,
    spec.setbackStart,
    spec.startDepth,
    spec.startGap,
    spec.stock,
    prevStock,
    endBevelDeg,
    geom.prevLabel + ' start',
    missing,
    holds,
  );
  const endAdjustment = evalEndJoint(
    spec.endJoint,
    spec.setbackEnd,
    spec.endDepth,
    spec.endGap,
    spec.stock,
    nextStock,
    endBevelDeg,
    geom.nextLabel + ' end',
    missing,
    holds,
  );

  if (spec.fastenerAccess === 'unknown')
    missing.push('Confirm fastener and tool access for this corner.');
  else if (spec.fastenerAccess === 'blocked')
    holds.push(geom.code + ': fastener access is blocked; redesign support before cutting.');

  const blanks: CornerDerivedBlank[] = [];
  let purchased: CornerPurchasedItem | null = null;
  let trimLengthEachSide = geom.arcLength;

  if (spec.method === 'purchased') {
    const p = spec.purchased;
    if (!p?.profile.trim()) missing.push('Enter purchased corner profile or molding description.');
    if (!spec.source.trim()) missing.push('Record supplier or part source for purchased profile.');
    const len = p?.length ?? inside;
    if (len === null || len <= EPS) missing.push('Measure purchased profile length.');
    else if (inside !== null && len + 1e-4 < inside)
      holds.push(
        geom.code +
          ': purchased length ' +
          m(len) +
          ' is shorter than interior width ' +
          m(inside) +
          '.',
      );
    if (!spec.support.trim())
      notes.push(geom.code + ': document cleats, ribs or adhesive support for purchased profile.');
    if (!stale && !missing.length && !holds.length && p && len !== null) {
      purchased = {
        id: 'corner:purchased:' + geom.id,
        partId: geom.id,
        code: geom.code,
        label: 'Corner profile · ' + geom.prevLabel + ' → ' + geom.nextLabel,
        profile: p.profile.trim(),
        length: len,
        quantity: 1,
        material: spec.material.trim() || 'Purchased profile',
        source: spec.source.trim(),
      };
      notes.push(
        geom.code +
          ': purchased profile counted once in purchasing and excluded from sheet blanks.',
      );
    }
  } else if (spec.method === 'segmented') {
    const s = spec.segmented;
    if (!spec.material.trim()) missing.push('Enter material for segmented corner staves.');
    if (spec.stock === null) missing.push('Measure stave stock thickness.');
    if (!s || s.segments < 2) missing.push('Enter segment count (2–32).');
    if (!s?.facetWidth) missing.push('Enter measured facet width per segment.');
    if (
      spec.stock !== null &&
      geom.geometricRadius !== null &&
      geom.orientation === 'outside' &&
      spec.stock >= geom.geometricRadius - EPS
    )
      holds.push(
        geom.code +
          ': stave thickness (' +
          m(spec.stock) +
          ') meets or exceeds outside radius (' +
          m(geom.geometricRadius) +
          '); inner faces self-intersect.',
      );
    if (s?.facetWidth && s.segments >= 2) {
      const totalSpan = s.segments * s.facetWidth;
      const requiredSpan = geom.chordLength + (spec.setbackStart ?? 0) + (spec.setbackEnd ?? 0);
      if (totalSpan + 1e-4 < requiredSpan)
        holds.push(
          geom.code +
            ': ' +
            s.segments +
            ' × ' +
            m(s.facetWidth) +
            ' (' +
            m(totalSpan) +
            ') is shorter than the required chord span ' +
            m(requiredSpan) +
            '.',
        );
      if (
        geom.orientation === 'inside' &&
        geom.geometricRadius !== null &&
        spec.stock !== null &&
        absTurnDeg !== null
      ) {
        const halfRad = (absTurnDeg * Math.PI) / (360 * s.segments);
        const minBack = 2 * (geom.geometricRadius + spec.stock) * Math.sin(halfRad);
        if (s.facetWidth + 1e-4 < minBack)
          holds.push(
            geom.code +
              ': inside-corner stave width ' +
              m(s.facetWidth) +
              ' is narrower than the back-face width ' +
              m(minBack) +
              ' required for ' +
              m(spec.stock) +
              ' stock.',
          );
      }
      trimLengthEachSide = totalSpan;
      if (!s.backing.trim())
        notes.push(geom.code + ': record internal spline, kerf backing or blocking cleats.');
      if (!stale && !missing.length && !holds.length && inside !== null && spec.stock !== null) {
        const miterDeg =
          absTurnDeg !== null
            ? Math.round((absTurnDeg / (2 * s.segments)) * 1000) / 1000
            : undefined;
        for (let k = 1; k <= s.segments; k++) {
          blanks.push({
            partId: cornerSegmentId(geom.vertexKey, k),
            code: geom.code + '-' + k,
            label: geom.prevLabel + ' → ' + geom.nextLabel + ' segment ' + k + '/' + s.segments,
            width: inside,
            span: s.facetWidth,
            thickness: spec.stock,
            material: spec.material.trim(),
            source: spec.source.trim(),
            ...(miterDeg !== undefined ? { miterDeg } : {}),
          });
        }
      }
    }
  } else {
    // Bent skin: NEVER infer bend allowance, developed length or minimum radius from curve geometry!
    const b = spec.bent;
    if (!spec.material.trim()) missing.push('Enter bent skin material.');
    if (spec.stock === null) missing.push('Measure bent skin thickness.');
    if (!spec.source.trim()) missing.push('Record material source or datasheet.');
    if (!b || b.developedLength === null)
      missing.push(
        'Supply measured or documented developed blank length (never inferred from radius).',
      );
    if (!b || b.bendAllowance === null)
      missing.push('Supply bend allowance or test-coupon offset (never inferred from radius).');
    if (!b || b.basis === 'unknown')
      missing.push('Confirm bend data basis (measured coupon or manufacturer specification).');
    if (
      b?.minRadius !== null &&
      b?.minRadius !== undefined &&
      geom.geometricRadius !== null &&
      geom.geometricRadius + 1e-6 < b.minRadius
    )
      holds.push(
        geom.code +
          ': curve geometric radius ' +
          m(geom.geometricRadius) +
          ' is tighter than supplied minimum bend radius ' +
          m(b.minRadius) +
          '.',
      );
    if (b?.developedLength) {
      const minBridge = geom.chordLength + (spec.setbackStart ?? 0) + (spec.setbackEnd ?? 0);
      if (b.developedLength + 1e-4 < minBridge)
        holds.push(
          geom.code +
            ': supplied developed length ' +
            m(b.developedLength) +
            ' cannot bridge chord span ' +
            m(minBridge) +
            '.',
        );
      trimLengthEachSide = b.developedLength;
    }
    if (
      !stale &&
      !missing.length &&
      !holds.length &&
      inside !== null &&
      spec.stock !== null &&
      b?.developedLength
    ) {
      blanks.push({
        partId: cornerWrapId(geom.vertexKey),
        code: geom.code,
        label: 'Bent skin · ' + geom.prevLabel + ' → ' + geom.nextLabel,
        width: inside,
        span: b.developedLength,
        thickness: spec.stock,
        material: spec.material.trim(),
        source: spec.source.trim(),
      });
      notes.push(
        geom.code +
          ': developed length uses builder-supplied ' +
          b.basis +
          ' bend data; verify springback and forming setup on scrap.',
      );
    }
  }

  const status: CornerResolutionStatus = stale
    ? 'stale'
    : missing.length || holds.length
      ? 'held'
      : 'resolved';

  if (status === 'held' && !holds.length && missing.length)
    holds.push(geom.code + ' (' + geom.prevLabel + ' → ' + geom.nextLabel + '): ' + missing[0]);

  return {
    geometry: geom,
    spec,
    status,
    stale,
    missing,
    holds,
    notes,
    startAdjustment,
    endAdjustment,
    blanks,
    purchased,
    trimLengthEachSide,
    trimLengthTotal: trimLengthEachSide * 2,
  };
}

export function solveCorners(
  c: Cabinet,
  unit: Unit = 'in',
  overrideSpecs?: readonly CornerConstruction[],
): CornerSolution {
  const inspection = inspectCorners(c);
  const { inside } = inspectShell(c.shell);
  const specList = overrideSpecs ?? c.geometry?.corners ?? [];
  const specById = new Map(specList.map((s) => [s.id, s]));

  const corners: SolvedCorner[] = [];
  const byId = new Map<string, SolvedCorner>();
  const byVertexIndex = new Map<number, SolvedCorner>();
  const allBlanks: CornerDerivedBlank[] = [];
  const allPurchased: CornerPurchasedItem[] = [];
  const holds: string[] = [];

  if (inspection.ambiguousMessage) holds.push(inspection.ambiguousMessage);

  for (const geom of inspection.activeCorners) {
    const solved = solveOne(c, geom, specById.get(geom.id), inside, unit);
    corners.push(solved);
    byId.set(geom.id, solved);
    byVertexIndex.set(geom.vertexIndex, solved);
  }

  // Guard every surviving perimeter span against overlapping corner setbacks or negative net length.
  const spans = inspection.spans;
  if (spans) {
    const m = measurements(unit).length;
    const n = spans.length;
    for (let i = 0; i < n; i++) {
      const seg = spans[i];
      if (!seg) continue;
      const startCorner = byVertexIndex.get(i);
      const endCorner = byVertexIndex.get((i + 1) % n);
      if (!startCorner && !endCorner) continue;
      const activeStart =
        startCorner && startCorner.status !== 'reference' && startCorner.status !== 'ambiguous'
          ? startCorner
          : undefined;
      const activeEnd =
        endCorner && endCorner.status !== 'reference' && endCorner.status !== 'ambiguous'
          ? endCorner
          : undefined;
      if (!activeStart && !activeEnd) continue;
      const surviving = spanLength(seg.start, seg.end);
      const extraTotal =
        (activeStart?.endAdjustment.extraSetback ?? 0) +
        (activeEnd?.startAdjustment.extraSetback ?? 0);
      const netLength =
        surviving +
        (activeStart?.endAdjustment.spanDelta ?? 0) +
        (activeEnd?.startAdjustment.spanDelta ?? 0);
      if (extraTotal >= surviving - EPS || netLength <= EPS) {
        const label = activeStart?.geometry.nextLabel ?? activeEnd?.geometry.prevLabel ?? 'Span';
        const reason =
          label +
          ': combined corner setbacks exceed the surviving straight span (' +
          m(surviving) +
          '); reduce extra setbacks before cutting.';
        for (const involved of [activeStart, activeEnd]) {
          if (!involved) continue;
          involved.holds.push(reason);
          if (involved.status === 'resolved') {
            involved.status = 'held';
            involved.blanks = [];
            involved.purchased = null;
          }
        }
      }
    }
  }

  for (const solved of corners) {
    if (solved.status === 'resolved') {
      allBlanks.push(...solved.blanks);
      if (solved.purchased) allPurchased.push(solved.purchased);
    }
    holds.push(...solved.holds);
  }

  // Flag orphaned specs whose corner became sharp or disappeared after a shell/outline edit.
  const activeIds = new Set(inspection.activeCorners.map((g) => g.id));
  for (const s of specList) {
    if (!activeIds.has(s.id) && s.method !== 'reference')
      holds.push(
        s.id +
          ': saved corner specification no longer matches an active curved or chamfered corner.',
      );
  }

  const resolvedCount = corners.filter((x) => x.status === 'resolved').length;
  const heldCount = corners.length - resolvedCount;

  return {
    inspection,
    corners,
    byId,
    byVertexIndex,
    resolvedCount,
    heldCount,
    allBlanks,
    allPurchased,
    holds,
  };
}

export function cornerMethodLabel(method: CornerMethod): string {
  switch (method) {
    case 'reference':
      return 'Reference only';
    case 'purchased':
      return 'Purchased profile';
    case 'segmented':
      return 'Segmented assembly';
    case 'bent':
      return 'Bent skin';
  }
}
