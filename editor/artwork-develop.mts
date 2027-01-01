import { inspectShell, type Cabinet, type Station } from './cabinet-model.mjs';
import { cornerSegmentId, cornerWrapId, panelStockFor, perimeterPartIds } from './corner-model.mjs';
import { solveCorners, type CornerSolution, type SolvedCorner } from './corner-solver.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { Geo, signedArea } from './outline-math.mjs';
import { cabinetSpans, shellSpans, spanLength, type ShellSpan } from './shell-spans.mjs';
import type { ArtFace } from './art-masks.mjs';

export type ArtDevelopmentKind =
  'planar' | 'segmented' | 'bent-wrap' | 'controller' | 'bezel' | 'marquee';

export interface SideSeam {
  u: number;
  vTop: number;
  vBot: number;
}

export interface ArtHeldFace {
  id: string;
  partId: string;
  code: string;
  name: string;
  prevPartId: string;
  nextPartId: string;
  reason: string;
}

export interface ArtSeamLink {
  fromId: string;
  toId: string;
  edge: 'bottom-to-top' | 'left-to-right';
  gap: number;
  heldCornerId?: string;
  fromSeg?: readonly [number, number, number, number];
  toSeg?: readonly [number, number, number, number];
}

export interface DevelopedReturnSet {
  faces: ArtFace[];
  closures: { id: string; prev: string; next: string; faces: ArtFace[] }[];
  held: ArtHeldFace[];
  solution: CornerSolution;
  spans: ShellSpan[] | null;
  traceable: boolean;
}

const EPS = 1e-7;
const EAST: Point3 = { x: 1, y: 0, z: 0 };
const q = (v: number) => Number(v.toFixed(4));

function flatFace(
  id: string,
  development: ArtDevelopmentKind,
  name: string,
  orientation: string,
  width: number,
  height: number,
  warnings: string[],
  stock: number | null,
  pose?: ArtFace['pose'],
  partId = id,
  code?: string,
): ArtFace {
  return {
    id,
    partId,
    development,
    name,
    orientation,
    width,
    height,
    x: 0,
    y: 0,
    path: `M0 0h${width}v${height}H0Z`,
    openings: [],
    warnings,
    ...(code ? { code } : {}),
    ...(pose ? { pose } : {}),
    ...(stock !== null ? { stock } : {}),
  };
}

export function trimPoint(from: Station, toward: Station, dist: number): Station {
  const len = spanLength(from, toward);
  if (dist <= EPS || len <= dist + EPS) return from;
  const t = dist / len;
  return { y: from.y + (toward.y - from.y) * t, z: from.z + (toward.z - from.z) * t };
}

function samplePolyline(pts: readonly Station[], count: number): Station[] {
  const first = pts[0],
    last = pts[pts.length - 1];
  if (!first || !last || pts.length < 2 || count < 1) return [...pts];
  const cum = [0];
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
      b = pts[j],
      lo = cum[j - 1] ?? 0,
      hi = cum[j] ?? total,
      t = hi > lo + EPS ? Math.max(0, Math.min(1, (target - lo) / (hi - lo))) : 0;
    if (a && b) out.push({ y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z) });
  }
  out.push(last);
  return out;
}

export function makePose(leftX: number, top: Station, bot: Station, rev = false) {
  const len = spanLength(top, bot);
  if (len <= EPS) return undefined;
  return {
    origin: { x: leftX, y: top.y, z: top.z },
    right: rev ? { x: -1, y: 0, z: 0 } : EAST,
    down: { x: 0, y: (bot.y - top.y) / len, z: (bot.z - top.z) / len },
  };
}

export function trimSpanEnds(
  p0: Station,
  p1: Station,
  startCorner: SolvedCorner | undefined,
  endCorner: SolvedCorner | undefined,
) {
  let a = p0,
    b = p1,
    trimmed = false;
  if (startCorner?.status === 'resolved' && startCorner.endAdjustment.extraSetback > EPS) {
    a = trimPoint(a, b, startCorner.endAdjustment.extraSetback);
    trimmed = true;
  }
  if (endCorner?.status === 'resolved' && endCorner.startAdjustment.extraSetback > EPS) {
    b = trimPoint(b, a, endCorner.startAdjustment.extraSetback);
    trimmed = true;
  }
  return { start: a, end: b, trimmed };
}

export function verticalSideSeam(f: ArtFace, left: ArtFace | undefined): SideSeam | undefined {
  if (!f.pose || !left?.pose) return undefined;
  const u0 = f.pose.origin.y - left.pose.origin.y,
    v0 = left.pose.origin.z - f.pose.origin.z,
    u1 = u0 + f.pose.down.y * f.height,
    v1 = v0 - f.pose.down.z * f.height;
  return Math.abs(u0 - u1) > 1e-4 ||
    v1 <= v0 + 1e-4 ||
    Math.abs(v1 - v0 - f.height) > 1e-3 ||
    u0 < -1e-4 ||
    u0 > left.width + 1e-4
    ? undefined
    : { u: q(u0), vTop: q(v0), vBot: q(v1) };
}

function translatedSpans(c: Cabinet, profile: Station[]): ShellSpan[] | null {
  const path = c.geometry?.custom.includes('side') ? c.geometry.side : undefined;
  if (!path || !profile.length) return null;
  const flat = Geo.flatten(path, 0.008).map(({ x, y }) => ({ y: x, z: y })),
    pts = signedArea(path) < 0 ? flat.reverse() : flat,
    dy = Math.min(...pts.map((p) => p.y)) - Math.min(...profile.map((p) => p.y)),
    dz = Math.min(...pts.map((p) => p.z)) - Math.min(...profile.map((p) => p.z));
  if (Math.abs(dy) < EPS && Math.abs(dz) < EPS) return null;
  const raw = shellSpans(
    profile,
    pts.map((p) => ({ y: p.y - dy, z: p.z - dz })),
  );
  if (!raw) return null;
  const sh = (p: Station): Station => ({ y: p.y + dy, z: p.z + dz });
  return raw.map((g) => ({
    start: sh(g.start),
    end: sh(g.end),
    transition: g.transition.map(sh),
    changed: g.changed,
  }));
}

export function developCabinetSurfaces(c: Cabinet): DevelopedReturnSet {
  const s = c.shell,
    { profile, inside } = inspectShell(s),
    solution = solveCorners(c, 'in'),
    spans = solution.inspection.spans ?? cabinetSpans(c) ?? translatedSpans(c, profile),
    customSide = !!c.geometry?.custom.includes('side'),
    faces: ArtFace[] = [],
    closures: DevelopedReturnSet['closures'] = [],
    held: ArtHeldFace[] = [],
    hold = (
      id: string,
      code: string,
      name: string,
      prevPartId: string,
      nextPartId: string,
      reason: string,
    ) => held.push({ id, partId: id, code, name, prevPartId, nextPartId, reason });

  if (solution.inspection.ambiguousMessage && !solution.corners.length)
    hold(
      'corner-ambiguous-side',
      'GC?',
      'Custom side transitions',
      'front',
      'deck',
      solution.inspection.ambiguousMessage,
    );

  const leftX =
      inside !== null && s.left !== null && s.right !== null && s.width !== null && profile.length
        ? s.left
        : null,
    returns = s.returns ?? [],
    player =
      s.rearY !== null && s.run !== null && s.front !== null
        ? { y: s.rearY + s.run, z: s.front }
        : null;

  if (leftX !== null && inside !== null && returns.length && player) {
    const partIds = perimeterPartIds(c);
    for (let k = returns.length; k >= 1; k--) {
      const idx = 1 + k,
        partId = partIds[idx] ?? 'return-' + k,
        nomBot = returns[k - 1],
        nomTop = k === returns.length ? player : returns[k];
      if (!nomBot || !nomTop) continue;
      const seg = spans?.[idx];
      if (customSide && !seg) {
        hold(
          partId,
          'RET' + k,
          'Return ' + k,
          partIds[idx - 1] ?? (k === 1 ? 'front' : 'return-' + (k - 1)),
          partIds[idx + 1] ?? 'deck',
          `Custom side cannot trace ${partId}; return withheld.`,
        );
        continue;
      }
      const botC = solution.byVertexIndex.get(idx),
        topC = solution.byVertexIndex.get(idx + 1),
        { start: bot, end: top } = trimSpanEnds(
          seg?.start ?? nomBot,
          seg?.end ?? nomTop,
          botC,
          topC,
        ),
        len = spanLength(top, bot);
      if (len <= EPS) continue;
      const flat = Math.abs(top.z - bot.z) <= 1e-4 && Math.abs(top.y - bot.y) > 1e-4,
        under = flat && top.y > bot.y,
        warnings: string[] = [];
      if (customSide && seg?.changed) {
        const unres = [botC, topC].filter((u): u is SolvedCorner => !!u && u.status !== 'resolved');
        if (unres.length)
          warnings.push(`Adjacent corner ${unres.map((u) => u.geometry.code).join(', ')} held.`);
      }
      faces.push(
        flatFace(
          partId,
          'planar',
          `Return ${k} · ${flat ? (under ? 'underside' : 'step') : Math.abs(top.y - bot.y) <= 1e-4 ? 'front face' : 'angled front'}`,
          flat
            ? under
              ? 'Player edge at top · kick edge at bottom'
              : 'Rear at top · player at bottom'
            : 'Front · top edge up',
          inside,
          len,
          warnings,
          panelStockFor(c, partId),
          makePose(leftX, top, bot),
        ),
      );
    }
  }

  const rightX = leftX !== null && s.width !== null && s.right !== null ? s.width - s.right : null;
  for (const solved of solution.corners) {
    const g = solved.geometry,
      prevSpan =
        spans && profile.length
          ? spans[(g.vertexIndex - 1 + profile.length) % profile.length]
          : undefined,
      nextSpan = spans?.[g.vertexIndex],
      adjStart =
        prevSpan && solved.startAdjustment.extraSetback > EPS
          ? trimPoint(g.start, prevSpan.start, solved.startAdjustment.extraSetback)
          : g.start,
      adjEnd =
        nextSpan && solved.endAdjustment.extraSetback > EPS
          ? trimPoint(g.end, nextSpan.end, solved.endAdjustment.extraSetback)
          : g.end,
      rearDown = adjEnd.z < adjStart.z - EPS,
      originX = rearDown ? (rightX ?? leftX) : leftX,
      orient = rearDown
        ? `${g.prevLabel} at top · ${g.nextLabel} at bottom`
        : `${g.nextLabel} at top · ${g.prevLabel} at bottom`,
      pairLabel = `${g.prevLabel} → ${g.nextLabel}`,
      { method, bent, purchased } = solved.spec;
    if (
      leftX !== null &&
      originX !== null &&
      solved.status === 'resolved' &&
      method === 'segmented' &&
      solved.blanks.length
    ) {
      const count = solved.blanks.length,
        pts = g.transition.length >= 2 ? [...g.transition] : [g.start, g.end];
      if (spanLength(adjStart, g.start) > EPS) pts.unshift(adjStart);
      if (spanLength(adjEnd, g.end) > EPS) pts.push(adjEnd);
      const sampled = samplePolyline(pts, count),
        cFaces: ArtFace[] = [];
      for (let step = 0; step < count; step++) {
        const idx = rearDown ? step : count - 1 - step,
          b = solved.blanks[idx];
        if (!b) continue;
        const ptTop = rearDown ? (sampled[idx] ?? adjStart) : (sampled[idx + 1] ?? adjEnd),
          ptBot = rearDown ? (sampled[idx + 1] ?? adjEnd) : (sampled[idx] ?? adjStart),
          pose =
            Math.abs(spanLength(ptTop, ptBot) - b.span) <= 1e-3
              ? makePose(originX, ptTop, ptBot, rearDown)
              : undefined;
        cFaces.push(
          flatFace(
            cornerSegmentId(g.vertexKey, idx + 1),
            'segmented',
            `${b.code} · ${pairLabel} seg ${idx + 1}/${count}`,
            orient,
            b.width,
            b.span,
            [`Stave ${b.code} · check bevels/grain.${pose ? '' : ' 3D omitted.'}`],
            b.thickness,
            pose,
            b.partId,
            b.code,
          ),
        );
      }
      closures.push({ id: g.id, prev: g.prevPartId, next: g.nextPartId, faces: cFaces });
    } else if (
      leftX !== null &&
      solved.status === 'resolved' &&
      method === 'bent' &&
      bent &&
      bent.developedLength !== null &&
      bent.bendAllowance !== null &&
      bent.basis !== 'unknown' &&
      solved.blanks.length === 1 &&
      solved.blanks[0]
    ) {
      const b = solved.blanks[0];
      closures.push({
        id: g.id,
        prev: g.prevPartId,
        next: g.nextPartId,
        faces: [
          flatFace(
            cornerWrapId(g.vertexKey),
            'bent-wrap',
            `${b.code} · Bent wrap (${pairLabel})`,
            orient,
            b.width,
            b.span,
            [
              `Wrap (${q(b.span)} in, ${bent.basis}, allow ${q(bent.bendAllowance)} in); verify stretch on coupon. 3D omitted.`,
            ],
            b.thickness,
            undefined,
            b.partId,
            b.code,
          ),
        ],
      });
    } else {
      const p = purchased?.profile.trim();
      hold(
        g.id,
        g.code,
        `${g.code} · ${pairLabel}`,
        g.prevPartId,
        g.nextPartId,
        method === 'purchased'
          ? `${g.code} (${pairLabel}): purchased molding${p ? ` (${p})` : ''} excluded.`
          : (solved.holds[0] ?? solved.missing[0] ?? `${g.code} (${pairLabel}): closure withheld.`),
      );
    }
  }

  return { faces, closures, held, solution, spans, traceable: !customSide || !!spans };
}

export function artHeldFaces(cabinet?: Cabinet): ArtHeldFace[] {
  return cabinet ? developCabinetSurfaces(cabinet).held : [];
}

export function artSeamLinks(
  faces: readonly ArtFace[],
  held: readonly ArtHeldFace[],
  traceableSides = true,
): ArtSeamLink[] {
  const links: ArtSeamLink[] = [],
    byId = new Map(faces.map((f) => [f.id, f])),
    left = byId.get('left'),
    right = byId.get('right'),
    front = byId.get('front');
  if (traceableSides && left?.pose) {
    const { y: sy, z: sz } = left.pose.origin;
    for (const f of faces) {
      if ((f.id !== 'front' && !f.id.startsWith('return-')) || !f.pose) continue;
      const u0 = q(f.pose.origin.y - sy),
        v0 = q(sz - f.pose.origin.z),
        u1 = q(u0 + f.pose.down.y * f.height),
        v1 = q(v0 - f.pose.down.z * f.height),
        gap = f.sideSeam ? 0 : q(Math.abs(u1 - u0));
      links.push({
        fromId: left.id,
        toId: f.id,
        edge: 'left-to-right',
        gap,
        fromSeg: [u0, v0, u1, v1],
        toSeg: [0, 0, 0, q(f.height)],
      });
      if (right?.pose)
        links.push({
          fromId: f.id,
          toId: right.id,
          edge: 'left-to-right',
          gap,
          fromSeg: [q(f.width), 0, q(f.width), q(f.height)],
          toSeg: [q(right.width - u0), v0, q(right.width - u1), v1],
        });
    }
  }
  const cx = front?.x ?? (left ? left.x + left.width : undefined),
    cw = front?.width;
  if (cx !== undefined && cw !== undefined) {
    const spine = faces
      .filter(
        (f) =>
          f.id !== 'left' &&
          f.id !== 'right' &&
          !f.controller &&
          Math.abs(f.x - cx) < 1e-4 &&
          Math.abs(f.width - cw) < 1e-4,
      )
      .sort((a, b) => a.y - b.y);
    for (let i = 0; i < spine.length - 1; i++) {
      const u = spine[i],
        l = spine[i + 1];
      if (!u || !l) continue;
      const gap = Math.max(0, l.y - (u.y + u.height)),
        up = u.partId ?? u.id,
        lp = l.partId ?? l.id,
        blocked = held.find(
          (h) =>
            (h.prevPartId === lp && h.nextPartId === up) ||
            (h.prevPartId === up && h.nextPartId === lp),
        );
      if (gap < 1e-4 || blocked)
        links.push({
          fromId: u.id,
          toId: l.id,
          edge: 'bottom-to-top',
          gap: q(gap),
          ...(blocked ? { heldCornerId: blocked.id } : {}),
        });
    }
  }
  return links;
}
