import { inspectShell, type Cabinet, type Station } from './cabinet-model.mjs';
import {
  cornerSegmentId,
  cornerWrapId,
  panelStockFor,
  perimeterPartIds,
  type CornerMethod,
} from './corner-model.mjs';
import {
  solveCorners,
  type CornerResolutionStatus,
  type CornerSolution,
  type SolvedCorner,
} from './corner-solver.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { cabinetSpans, spanLength, type ShellSpan } from './shell-spans.mjs';
import type { ArtFace } from './art-masks.mjs';

export type ArtDevelopmentKind =
  'planar' | 'segmented' | 'bent-wrap' | 'controller' | 'bezel' | 'marquee';

export interface ArtHeldFace {
  id: string;
  partId: string;
  code: string;
  name: string;
  method: CornerMethod | 'ambiguous';
  status: CornerResolutionStatus;
  prevPartId: string;
  nextPartId: string;
  chordLength: number;
  arcLength: number;
  reason: string;
  missing: string[];
}

export interface ArtSeamLink {
  fromId: string;
  toId: string;
  edge: 'bottom-to-top' | 'left-to-right';
  gap: number;
  heldCornerId?: string;
  seamY0?: number;
  seamY1?: number;
}

export interface DevelopedReturnSet {
  // Ordered top-to-bottom along the front spine: return-N ... return-1.
  faces: ArtFace[];
  // Resolved corner closures keyed by the vertex connecting prevPartId -> nextPartId.
  closures: {
    cornerId: string;
    vertexKey: string;
    prevPartId: string;
    nextPartId: string;
    code: string;
    faces: ArtFace[];
  }[];
  held: ArtHeldFace[];
  solution: CornerSolution;
}

const EPS = 1e-7;
const EAST: Point3 = { x: 1, y: 0, z: 0 };

function rectanglePath(width: number, height: number): string {
  return `M0 0h${width}v${height}H0Z`;
}

function samplePolyline(pts: readonly Station[], count: number): Station[] {
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last || pts.length < 2 || count < 1) return [...pts];
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a && b) total += spanLength(a, b);
    cum.push(total);
  }
  if (total <= EPS) return [first, last];
  const out: Station[] = [first];
  for (let k = 1; k < count; k++) {
    const target = (total * k) / count;
    let j = 1;
    while (j < cum.length - 1 && (cum[j] ?? 0) < target) j++;
    const a = pts[j - 1];
    const b = pts[j];
    const lo = cum[j - 1] ?? 0;
    const hi = cum[j] ?? total;
    const t = hi > lo + EPS ? Math.max(0, Math.min(1, (target - lo) / (hi - lo))) : 0;
    if (a && b) out.push({ y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z) });
  }
  out.push(last);
  return out;
}

function trimPoint(from: Station, toward: Station, dist: number): Station {
  const len = spanLength(from, toward);
  if (dist <= EPS || len <= dist + EPS) return from;
  const t = dist / len;
  return { y: from.y + (toward.y - from.y) * t, z: from.z + (toward.z - from.z) * t };
}

function returnDescriptor(index: number, top: Station, bottom: Station) {
  const dy = Math.abs(top.y - bottom.y);
  const dz = Math.abs(top.z - bottom.z);
  if (dz <= 1e-4 && dy > 1e-4) {
    const underside = top.y > bottom.y;
    return {
      name: 'Return ' + index + (underside ? ' · underside' : ' · step'),
      orientation: underside
        ? 'Player edge at top · kick edge at bottom'
        : 'Rear at top · player at bottom',
    };
  }
  if (dy <= 1e-4 && dz > 1e-4) {
    return {
      name: 'Return ' + index + ' · front face',
      orientation: 'Front · top edge up',
    };
  }
  return {
    name: 'Return ' + index + ' · angled front',
    orientation: 'Front · top edge up',
  };
}

function makePose(leftX: number, top: Station, bottom: Station, reverseX = false) {
  const len = spanLength(top, bottom);
  if (len <= EPS) return undefined;
  return {
    origin: { x: leftX, y: top.y, z: top.z },
    right: reverseX ? { x: -1, y: 0, z: 0 } : EAST,
    down: { x: 0, y: (bottom.y - top.y) / len, z: (bottom.z - top.z) / len },
  };
}

function heldReason(solved: SolvedCorner): string {
  if (solved.spec.method === 'purchased') {
    const profile = solved.spec.purchased?.profile.trim();
    return (
      solved.geometry.code +
      ' (' +
      solved.geometry.prevLabel +
      ' → ' +
      solved.geometry.nextLabel +
      '): purchased molding' +
      (profile ? ' (' + profile + ')' : '') +
      ' is excluded from flat print masks; finish separately.'
    );
  }
  return (
    solved.holds[0] ??
    solved.missing[0] ??
    solved.geometry.code +
      ' (' +
      solved.geometry.prevLabel +
      ' → ' +
      solved.geometry.nextLabel +
      '): corner closure withheld from flat artwork output until construction data is confirmed.'
  );
}

// Develop selectable planar stepped returns (return-1..N) and confirmed #731
// corner closures using canonical part IDs shared with Assembly Studio, Workshop
// and Budget. Unsupported, unmeasured, stale or ambiguous curved wraps are
// returned in `held` and never silently stretched across a gap.
export function developCabinetSurfaces(c: Cabinet): DevelopedReturnSet {
  const s = c.shell;
  const { profile, inside } = inspectShell(s);
  const solution = solveCorners(c, 'in');
  const spans: ShellSpan[] | null = solution.inspection.spans ?? cabinetSpans(c);
  const faces: ArtFace[] = [];
  const closures: DevelopedReturnSet['closures'] = [];
  const held: ArtHeldFace[] = [];

  if (solution.inspection.ambiguousMessage && !solution.corners.length) {
    held.push({
      id: 'corner-ambiguous-side',
      partId: 'corner-ambiguous-side',
      code: 'GC?',
      name: 'Custom side transitions',
      method: 'ambiguous',
      status: 'ambiguous',
      prevPartId: 'front',
      nextPartId: 'deck',
      chordLength: 0,
      arcLength: 0,
      reason: solution.inspection.ambiguousMessage,
      missing: ['Restore traceable side spans before developing curved artwork masks.'],
    });
  }

  const leftX =
    inside !== null && s.left !== null && s.right !== null && s.width !== null && profile.length > 0
      ? s.left
      : null;
  const returns = s.returns ?? [];
  const player =
    s.rearY !== null && s.run !== null && s.front !== null
      ? { y: s.rearY + s.run, z: s.front }
      : null;

  if (leftX !== null && inside !== null && returns.length && player) {
    const partIds = perimeterPartIds(c);
    // Iterate top-to-bottom along the front spine: return-N down to return-1.
    for (let k = returns.length; k >= 1; k--) {
      const spanIndex = 1 + k;
      const partId = partIds[spanIndex] ?? 'return-' + k;
      const nominalBottom = returns[k - 1];
      const nominalTop = k === returns.length ? player : returns[k];
      if (!nominalBottom || !nominalTop) continue;
      const seg = spans?.[spanIndex];
      let bottom = seg?.start ?? nominalBottom;
      let top = seg?.end ?? nominalTop;
      const bottomCorner = solution.byVertexIndex.get(spanIndex);
      const topCorner = solution.byVertexIndex.get(spanIndex + 1);
      if (bottomCorner?.status === 'resolved' && bottomCorner.endAdjustment.extraSetback > EPS) {
        bottom = trimPoint(bottom, top, bottomCorner.endAdjustment.extraSetback);
      }
      if (topCorner?.status === 'resolved' && topCorner.startAdjustment.extraSetback > EPS) {
        top = trimPoint(top, bottom, topCorner.startAdjustment.extraSetback);
      }
      const length = spanLength(top, bottom);
      if (length <= EPS) continue;
      const { name, orientation } = returnDescriptor(k, top, bottom);
      const stock = panelStockFor(c, partId);
      const warnings: string[] = [];
      if (c.geometry?.custom.includes('side') && (!spans || seg?.changed)) {
        const unresolvedEnds = [bottomCorner, topCorner].filter(
          (corner): corner is SolvedCorner => corner !== undefined && corner.status !== 'resolved',
        );
        if (unresolvedEnds.length) {
          warnings.push(
            'Adjacent corner ' +
              unresolvedEnds.map((u) => u.geometry.code).join(', ') +
              ' is held; this mask covers only the surviving planar return.',
          );
        }
      }
      const pose = makePose(leftX, top, bottom);
      faces.push({
        id: partId,
        partId,
        development: 'planar',
        name,
        orientation,
        width: inside,
        height: length,
        x: 0,
        y: 0,
        path: rectanglePath(inside, length),
        openings: [],
        warnings,
        ...(pose ? { pose } : {}),
        ...(stock !== null ? { stock } : {}),
      });
    }
  }

  const rightX = leftX !== null && s.width !== null && s.right !== null ? s.width - s.right : null;
  for (const solved of solution.corners) {
    const geom = solved.geometry;
    const prevSpan =
      spans && profile.length
        ? spans[(geom.vertexIndex - 1 + profile.length) % profile.length]
        : undefined;
    const nextSpan = spans?.[geom.vertexIndex];
    const adjStart =
      prevSpan && solved.startAdjustment.extraSetback > EPS
        ? trimPoint(geom.start, prevSpan.start, solved.startAdjustment.extraSetback)
        : geom.start;
    const adjEnd =
      nextSpan && solved.endAdjustment.extraSetback > EPS
        ? trimPoint(geom.end, nextSpan.end, solved.endAdjustment.extraSetback)
        : geom.end;
    const rearDown = adjEnd.z < adjStart.z - EPS;
    const poseOriginX = rearDown ? (rightX ?? leftX) : leftX;
    const orientationLabel = rearDown
      ? geom.prevLabel + ' at top · ' + geom.nextLabel + ' at bottom'
      : geom.nextLabel + ' at top · ' + geom.prevLabel + ' at bottom';
    if (
      leftX !== null &&
      poseOriginX !== null &&
      solved.status === 'resolved' &&
      solved.spec.method === 'segmented' &&
      solved.blanks.length > 0
    ) {
      const count = solved.blanks.length;
      const basePts = geom.transition.length >= 2 ? [...geom.transition] : [geom.start, geom.end];
      if (spanLength(adjStart, geom.start) > EPS) basePts.unshift(adjStart);
      if (spanLength(adjEnd, geom.end) > EPS) basePts.push(adjEnd);
      const sampled = samplePolyline(basePts, count);
      const closureFaces: ArtFace[] = [];
      // Order top-to-bottom along the local vertical spine so seams stay contiguous.
      for (let step = 0; step < count; step++) {
        const idx = rearDown ? step : count - 1 - step;
        const blank = solved.blanks[idx];
        if (!blank) continue;
        const k = idx + 1;
        const ptTop = rearDown ? (sampled[idx] ?? adjStart) : (sampled[idx + 1] ?? adjEnd);
        const ptBot = rearDown ? (sampled[idx + 1] ?? adjEnd) : (sampled[idx] ?? adjStart);
        const pose = makePose(poseOriginX, ptTop, ptBot, rearDown);
        closureFaces.push({
          id: cornerSegmentId(geom.vertexKey, k),
          partId: blank.partId,
          code: blank.code,
          development: 'segmented',
          name:
            blank.code +
            ' · ' +
            geom.prevLabel +
            ' → ' +
            geom.nextLabel +
            ' seg ' +
            k +
            '/' +
            count,
          orientation: orientationLabel,
          width: blank.width,
          height: blank.span,
          x: 0,
          y: 0,
          path: rectanglePath(blank.width, blank.span),
          openings: [],
          warnings: [
            'Segmented corner stave (' +
              blank.code +
              ') · verify miter bevels and seam grain across adjoining panels before printing.',
          ],
          ...(pose ? { pose } : {}),
          stock: blank.thickness,
        });
      }
      closures.push({
        cornerId: geom.id,
        vertexKey: geom.vertexKey,
        prevPartId: geom.prevPartId,
        nextPartId: geom.nextPartId,
        code: geom.code,
        faces: closureFaces,
      });
    } else if (
      leftX !== null &&
      poseOriginX !== null &&
      solved.status === 'resolved' &&
      solved.spec.method === 'bent' &&
      solved.spec.bent &&
      solved.spec.bent.developedLength !== null &&
      solved.spec.bent.bendAllowance !== null &&
      solved.spec.bent.basis !== 'unknown' &&
      solved.blanks.length === 1
    ) {
      const blank = solved.blanks[0];
      if (blank) {
        const pose = makePose(
          poseOriginX,
          rearDown ? adjStart : adjEnd,
          rearDown ? adjEnd : adjStart,
          rearDown,
        );
        const wrapFace: ArtFace = {
          id: cornerWrapId(geom.vertexKey),
          partId: blank.partId,
          code: blank.code,
          development: 'bent-wrap',
          name: blank.code + ' · Bent wrap (' + geom.prevLabel + ' → ' + geom.nextLabel + ')',
          orientation: orientationLabel,
          width: blank.width,
          height: blank.span,
          x: 0,
          y: 0,
          path: rectanglePath(blank.width, blank.span),
          openings: [],
          warnings: [
            'Developed wrap length (' +
              Number(blank.span.toFixed(4)) +
              ' in) uses builder-supplied ' +
              solved.spec.bent.basis +
              ' bend data (allowance ' +
              Number(solved.spec.bent.bendAllowance.toFixed(4)) +
              ' in); verify forming and graphic stretch on a test coupon.',
          ],
          ...(pose ? { pose } : {}),
          stock: blank.thickness,
        };
        closures.push({
          cornerId: geom.id,
          vertexKey: geom.vertexKey,
          prevPartId: geom.prevPartId,
          nextPartId: geom.nextPartId,
          code: geom.code,
          faces: [wrapFace],
        });
      }
    } else {
      held.push({
        id: geom.id,
        partId: geom.id,
        code: geom.code,
        name: geom.code + ' · ' + geom.prevLabel + ' → ' + geom.nextLabel,
        method: solved.spec.method,
        status: solved.status,
        prevPartId: geom.prevPartId,
        nextPartId: geom.nextPartId,
        chordLength: geom.chordLength,
        arcLength: geom.arcLength,
        reason: heldReason(solved),
        missing: [...solved.missing],
      });
    }
  }

  return { faces, closures, held, solution };
}

export function artHeldFaces(cabinet?: Cabinet): ArtHeldFace[] {
  return cabinet ? developCabinetSurfaces(cabinet).held : [];
}

// Identify physically adjacent seams on the developed 2D overview sheet.
export function artSeamLinks(
  faces: readonly ArtFace[],
  held: readonly ArtHeldFace[],
): ArtSeamLink[] {
  const links: ArtSeamLink[] = [];
  const byId = new Map(faces.map((f) => [f.id, f]));
  const left = byId.get('left');
  const front = byId.get('front');
  const right = byId.get('right');
  if (left && front && Math.abs(left.x + left.width - front.x) < 1e-4) {
    const y0 = Math.max(0, front.y - left.y);
    const y1 = Math.min(left.height, front.y + front.height - left.y);
    links.push({
      fromId: left.id,
      toId: front.id,
      edge: 'left-to-right',
      gap: 0,
      ...(y1 > y0 + 1e-4 ? { seamY0: Number(y0.toFixed(4)), seamY1: Number(y1.toFixed(4)) } : {}),
    });
  }
  if (front && right && Math.abs(front.x + front.width - right.x) < 1e-4) {
    const y0 = Math.max(0, right.y - front.y);
    const y1 = Math.min(front.height, right.y + right.height - front.y);
    links.push({
      fromId: front.id,
      toId: right.id,
      edge: 'left-to-right',
      gap: 0,
      ...(y1 > y0 + 1e-4 ? { seamY0: Number(y0.toFixed(4)), seamY1: Number(y1.toFixed(4)) } : {}),
    });
  }

  // Sort center-column faces top-to-bottom where X spans match within tolerance.
  const centerX = front?.x ?? (left ? left.x + left.width : undefined);
  const centerW = front?.width;
  if (centerX !== undefined && centerW !== undefined) {
    const spine = faces
      .filter(
        (f) =>
          f.id !== 'left' &&
          f.id !== 'right' &&
          !f.controller &&
          Math.abs(f.x - centerX) < 1e-4 &&
          Math.abs(f.width - centerW) < 1e-4,
      )
      .sort((a, b) => a.y - b.y);
    for (let i = 0; i < spine.length - 1; i++) {
      const upper = spine[i];
      const lower = spine[i + 1];
      if (!upper || !lower) continue;
      const gap = Math.max(0, lower.y - (upper.y + upper.height));
      const uPart = upper.partId ?? upper.id;
      const lPart = lower.partId ?? lower.id;
      const blocked = held.find(
        (h) =>
          (h.prevPartId === lPart && h.nextPartId === uPart) ||
          (h.prevPartId === uPart && h.nextPartId === lPart),
      );
      if (gap < 1e-4 || blocked) {
        links.push({
          fromId: upper.id,
          toId: lower.id,
          edge: 'bottom-to-top',
          gap: Number(gap.toFixed(4)),
          ...(blocked ? { heldCornerId: blocked.id } : {}),
        });
      }
    }
  }
  return links;
}
