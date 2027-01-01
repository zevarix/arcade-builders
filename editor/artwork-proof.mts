import type { ArtFace } from './art-masks.mjs';
import { placement, type ArtDocument, type ArtLayer } from './art-model.mjs';
import { facePrint, type PrintSettings } from './art-print.mjs';
import type { ArtSeamLink } from './artwork-develop.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { solveCorners, type CornerSolution } from './corner-solver.mjs';
import { escapeText } from './plan-document.mjs';

export interface ArtProofMark {
  digest: string;
}

export interface ArtFaceProofMetrics {
  width: number;
  height: number;
  stock: number | null;
  bleed: number;
  wrap: number;
  safe: number;
  verifiedOpenings: number;
  guideOpenings: number;
  cornerSignature: string;
}

export interface ArtFaceProofStatus {
  faceId: string;
  partId: string;
  name: string;
  currentDigest: string;
  recordedDigest: string | null;
  status: 'current' | 'needs-realignment' | 'unreviewed';
  reasons: string[];
  metrics: ArtFaceProofMetrics;
}

export interface ArtProofReport {
  faces: ArtFaceProofStatus[];
  stale: ArtFaceProofStatus[];
  currentCount: number;
  unreviewedCount: number;
  mirroredTextIssues: string[];
}

const n = (v: number) => String(Number(v.toFixed(6)));
const q = (v: number) => Number(v.toFixed(5));

function hash64(input: string): string {
  // Deterministic 64-bit FNV-1a pair for fast synchronous proof fingerprinting.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function cornerSignaturesForFace(
  face: ArtFace,
  cabinet?: Cabinet,
  cachedSolution?: CornerSolution,
): string {
  if (!cabinet || face.controller) return '';
  const partId = face.partId ?? face.id;
  if (partId === 'left' || partId === 'right') {
    // Side outlines already carry full cubic paths in face.path; include corner method summary too.
    const specs = (cabinet.geometry?.corners ?? [])
      .map((s) => s.id + ':' + s.signature + ':' + s.method)
      .sort();
    return specs.join('|');
  }
  const solution = cachedSolution ?? solveCorners(cabinet, 'in');
  const touching = solution.corners
    .filter(
      (c) =>
        c.geometry.id === partId ||
        c.geometry.prevPartId === partId ||
        c.geometry.nextPartId === partId ||
        c.blanks.some((b) => b.partId === partId),
    )
    .map(
      (c) =>
        c.geometry.id +
        ':' +
        c.geometry.signature +
        ':' +
        c.status +
        ':' +
        c.spec.method +
        ':' +
        String(c.spec.stock ?? '') +
        ':' +
        String(c.spec.setbackStart ?? '') +
        ':' +
        String(c.spec.setbackEnd ?? '') +
        ':' +
        String(c.spec.bent?.developedLength ?? '') +
        ':' +
        String(c.spec.bent?.bendAllowance ?? '') +
        ':' +
        String(c.spec.bent?.basis ?? '') +
        ':' +
        String(c.spec.segmented?.segments ?? '') +
        ':' +
        String(c.spec.segmented?.facetWidth ?? ''),
    )
    .sort();
  return touching.join('|');
}

export function faceProofSnapshot(
  face: ArtFace,
  print: PrintSettings,
  cabinet?: Cabinet,
  cachedSolution?: CornerSolution,
): { digest: string; metrics: ArtFaceProofMetrics } {
  const edges = facePrint(print, face.id);
  const cornerSignature = cornerSignaturesForFace(face, cabinet, cachedSolution);
  const openings = face.openings.map((o) => [o.name, o.verified, o.path]);
  const metrics: ArtFaceProofMetrics = {
    width: q(face.width),
    height: q(face.height),
    stock: face.stock !== undefined ? q(face.stock) : null,
    bleed: q(edges.bleed),
    wrap: q(edges.wrap),
    safe: q(edges.safe),
    verifiedOpenings: face.openings.filter((o) => o.verified).length,
    guideOpenings: face.openings.filter((o) => !o.verified).length,
    cornerSignature,
  };
  const payload = JSON.stringify({
    id: face.id,
    partId: face.partId ?? face.id,
    development: face.development ?? 'planar',
    width: metrics.width,
    height: metrics.height,
    radius: q(face.radius ?? 0),
    stock: metrics.stock,
    path: face.path,
    openings,
    edges: [metrics.bleed, metrics.wrap, metrics.safe, edges.cuts, edges.rotate],
    cornerSignature,
  });
  return { digest: 'pf-' + hash64(payload), metrics };
}

export function markProofsReviewed(
  faces: readonly ArtFace[],
  print: PrintSettings,
  cabinet?: Cabinet,
): Record<string, ArtProofMark> {
  const solution = cabinet ? solveCorners(cabinet, 'in') : undefined;
  const marks: Record<string, ArtProofMark> = {};
  for (const face of faces) {
    marks[face.id] = { digest: faceProofSnapshot(face, print, cabinet, solution).digest };
  }
  return marks;
}

export function verifyMirroredText(
  layers: readonly ArtLayer[],
  faces: readonly ArtFace[],
): string[] {
  const issues: string[] = [];
  const list = [...faces];
  for (const layer of layers) {
    if (layer.hidden || layer.kind !== 'text' || !layer.mirror) continue;
    for (const faceId of layer.faces) {
      const f = faces.find((item) => item.id === faceId);
      if (!f) continue;
      if (placement(layer, f, list).flip) {
        issues.push('Text "' + layer.text + '" on ' + f.name + ' would mirror backwards.');
      }
    }
  }
  return issues;
}

export function evaluateArtProofs(
  faces: readonly ArtFace[],
  artwork: ArtDocument,
  cabinet?: Cabinet,
): ArtProofReport {
  const solution = cabinet ? solveCorners(cabinet, 'in') : undefined;
  const recorded = artwork.proofs ?? {};
  const rows: ArtFaceProofStatus[] = [];
  const stale: ArtFaceProofStatus[] = [];
  let currentCount = 0;
  let unreviewedCount = 0;

  for (const face of faces) {
    const { digest, metrics } = faceProofSnapshot(face, artwork.print, cabinet, solution);
    const saved = Object.hasOwn(recorded, face.id) ? recorded[face.id] : undefined;
    const recordedDigest = saved?.digest ?? null;
    let status: ArtFaceProofStatus['status'];
    const reasons: string[] = [];
    if (!recordedDigest) {
      status = 'unreviewed';
      unreviewedCount++;
    } else if (recordedDigest === digest) {
      status = 'current';
      currentCount++;
    } else {
      status = 'needs-realignment';
      reasons.push(
        face.name +
          ' (' +
          (face.partId ?? face.id) +
          '): geometry, radius, stock, openings or margins changed since proof review; recheck trim and seam alignment.',
      );
    }
    const row: ArtFaceProofStatus = {
      faceId: face.id,
      partId: face.partId ?? face.id,
      name: face.name,
      currentDigest: digest,
      recordedDigest,
      status,
      reasons,
      metrics,
    };
    rows.push(row);
    if (status === 'needs-realignment') stale.push(row);
  }

  return {
    faces: rows,
    stale,
    currentCount,
    unreviewedCount,
    mirroredTextIssues: verifyMirroredText(artwork.layers, faces),
  };
}

// Compare two face snapshots directly (for tests, audits and live radius/stock diffs).
export function affectedProofFaces(
  beforeFaces: readonly ArtFace[],
  afterFaces: readonly ArtFace[],
  print: PrintSettings,
  beforeCabinet?: Cabinet,
  afterCabinet?: Cabinet,
): string[] {
  const marks = markProofsReviewed(beforeFaces, print, beforeCabinet);
  const afterSolution = afterCabinet ? solveCorners(afterCabinet, 'in') : undefined;
  const changed: string[] = [];
  for (const face of afterFaces) {
    const prev = marks[face.id]?.digest;
    const next = faceProofSnapshot(face, print, afterCabinet, afterSolution).digest;
    if (!prev || prev !== next) changed.push(face.id);
  }
  return changed;
}

// Crisp screen-space proof overlay (bleed, wrap, safe inset and seam alignment ticks)
// that remains razor-sharp at 500% zoom via vector-effect="non-scaling-stroke".
export function proofOverlaySvg(
  face: ArtFace,
  print: PrintSettings,
  seams: readonly ArtSeamLink[],
  stale = false,
): string {
  const edges = facePrint(print, face.id);
  const extra = edges.bleed + edges.wrap;
  const parts: string[] = ['<g class="art-proof-overlay" fill="none" pointer-events="none">'];
  if (face.profile) {
    // On shaped side profiles, follow the actual contour via evenodd clipping
    // instead of drawing misleading rectangular bounding boxes.
    const safeId = face.id.replace(/[^a-z0-9-]/gi, '');
    const outside = `M${n(-extra)} ${n(-extra)}h${n(face.width + 2 * extra)}v${n(face.height + 2 * extra)}h${n(-(face.width + 2 * extra))}Z `;
    const band = (cls: string, inside: boolean, extent: number, color: string, label: string) =>
      extent > 0
        ? `<defs><clipPath id="art-ov-${safeId}-${cls}"><path clip-rule="evenodd" d="${inside ? face.path : outside + face.path}"/></clipPath></defs>` +
          `<path class="art-proof-${cls}" d="${face.path}" clip-path="url(#art-ov-${safeId}-${cls})" stroke="${color}" stroke-width="${n(2 * extent)}" stroke-linejoin="round" opacity=".28"><title>${escapeText(label)}</title></path>`
        : '';
    parts.push(
      band('bleed', false, extra, '#d38607', `Bleed + wrap (${n(extra)} in)`),
      band('wrap', false, edges.wrap, '#3943ce', `Wrap edge (${n(edges.wrap)} in)`),
      band('safe', true, edges.safe, '#d6375a', `Safe inset (${n(edges.safe)} in)`),
    );
  } else {
    if (extra > 0) {
      parts.push(
        `<rect class="art-proof-bleed" x="${n(-extra)}" y="${n(-extra)}" width="${n(face.width + 2 * extra)}" height="${n(face.height + 2 * extra)}" stroke="#d38607" stroke-width="1.35" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"><title>Bleed + wrap (${n(extra)} in)</title></rect>`,
      );
    }
    if (edges.wrap > 0) {
      parts.push(
        `<rect class="art-proof-wrap" x="${n(-edges.wrap)}" y="${n(-edges.wrap)}" width="${n(face.width + 2 * edges.wrap)}" height="${n(face.height + 2 * edges.wrap)}" stroke="#3943ce" stroke-width="1.25" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"><title>Wrap edge (${n(edges.wrap)} in)</title></rect>`,
      );
    }
    if (edges.safe > 0 && edges.safe * 2 < Math.min(face.width, face.height)) {
      parts.push(
        `<rect class="art-proof-safe" x="${n(edges.safe)}" y="${n(edges.safe)}" width="${n(face.width - 2 * edges.safe)}" height="${n(face.height - 2 * edges.safe)}" stroke="#d6375a" stroke-width="1.2" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"><title>Safe inset (${n(edges.safe)} in)</title></rect>`,
      );
    }
  }
  const tick = Math.min(0.45, Math.max(0.15, Math.min(face.width, face.height) * 0.08));
  for (const seam of seams) {
    if (seam.fromId === face.id && seam.edge === 'bottom-to-top') {
      const color = seam.heldCornerId ? '#b85000' : '#007a6c';
      const dash = seam.heldCornerId ? ' stroke-dasharray="4 3"' : '';
      const midX = face.width / 2;
      parts.push(
        `<path class="art-proof-seam" d="M0 ${n(face.height)}H${n(face.width)} M${n(midX)} ${n(face.height - tick)}V${n(face.height)}" stroke="${color}" stroke-width="2"${dash} vector-effect="non-scaling-stroke"><title>${escapeText(seam.heldCornerId ? 'Held corner transition (' + seam.heldCornerId + ')' : 'Contiguous seam to ' + seam.toId)}</title></path>`,
      );
    } else if (seam.fromId === face.id && seam.edge === 'left-to-right') {
      const y0 = seam.seamY0 ?? 0;
      const y1 = seam.seamY1 ?? face.height;
      const midY = (y0 + y1) / 2;
      parts.push(
        `<path class="art-proof-seam" d="M${n(face.width)} ${n(y0)}V${n(y1)} M${n(face.width - tick)} ${n(midY)}H${n(face.width)}" stroke="#007a6c" stroke-width="2" vector-effect="non-scaling-stroke"><title>${escapeText('Contiguous seam to ' + seam.toId)}</title></path>`,
      );
    }
  }
  if (stale) {
    parts.push(
      `<path class="art-proof-stale" d="${face.path}" stroke="#c2410c" stroke-width="2.5" stroke-dasharray="8 4" vector-effect="non-scaling-stroke"><title>Proof needs realignment</title></path>`,
    );
  }
  parts.push('</g>');
  return parts.join('');
}

// Original, procedural calibration stripe SVG for 500% zoom seam inspection and
// print verification. Contains zero third-party artwork.
export function calibrationStripeSvg(widthIn: number, heightIn: number): string {
  const w = Math.max(1, widthIn);
  const h = Math.max(1, heightIn);
  const bandY = h * 0.42;
  const bandH = Math.max(0.5, Math.min(3, h * 0.16));
  const ticks: string[] = [];
  for (let x = 1; x < w; x += 1) {
    const major = x % 4 === 0;
    const len = major ? bandH * 0.45 : bandH * 0.22;
    ticks.push(`M${n(x)} ${n(bandY)}v${n(len)} M${n(x)} ${n(bandY + bandH)}v${n(-len)}`);
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}in" height="${n(h)}in" viewBox="0 0 ${n(w)} ${n(h)}">` +
    `<title>Arcade Builders original seam calibration graphic</title>` +
    `<rect width="${n(w)}" height="${n(h)}" fill="#162138"/>` +
    `<rect y="${n(bandY)}" width="${n(w)}" height="${n(bandH)}" fill="#f59e0b"/>` +
    `<rect y="${n(bandY + bandH * 0.35)}" width="${n(w)}" height="${n(bandH * 0.3)}" fill="#0f766e"/>` +
    `<path d="M0 ${n(bandY)}L${n(w)} ${n(bandY + bandH)}" stroke="#f8fafc" stroke-width="${n(Math.max(0.04, bandH * 0.06))}"/>` +
    `<path d="${ticks.join(' ')}" stroke="#0f172a" stroke-width="0.03"/>` +
    `<text x="${n(w * 0.12)}" y="${n(bandY + bandH * 0.65)}" font-family="Arial, sans-serif" font-weight="900" font-size="${n(bandH * 0.45)}" fill="#ffffff">L-CAL</text>` +
    `<text x="${n(w * 0.88)}" y="${n(bandY + bandH * 0.65)}" text-anchor="end" font-family="Arial, sans-serif" font-weight="900" font-size="${n(bandH * 0.45)}" fill="#ffffff">R-CAL</text>` +
    `</svg>`
  );
}
