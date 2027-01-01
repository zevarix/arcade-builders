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

export interface ArtFaceProofStatus {
  faceId: string;
  partId: string;
  name: string;
  status: 'current' | 'needs-realignment' | 'unreviewed';
}

export interface ArtProofReport {
  faces: ArtFaceProofStatus[];
  stale: ArtFaceProofStatus[];
  currentCount: number;
  unreviewedCount: number;
}

const n = (v: number) => String(Number(v.toFixed(6)));
const q = (v: number) => Number(v.toFixed(5));
const NS = 'vector-effect="non-scaling-stroke"';

function hash64(input: string): string {
  let h1 = 0x811c9dc5,
    h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + ((i & 0xff) << 1)), 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function cornerSig(face: ArtFace, cabinet?: Cabinet, cached?: CornerSolution): string {
  if (!cabinet || face.controller) return '';
  const id = face.partId ?? face.id;
  if (id === 'left' || id === 'right')
    return (cabinet.geometry?.corners ?? [])
      .map((s) => `${s.id}:${s.signature}:${s.method}`)
      .sort()
      .join('|');
  return (cached ?? solveCorners(cabinet, 'in')).corners
    .filter(
      ({ geometry: g, blanks }) =>
        g.id === id ||
        g.prevPartId === id ||
        g.nextPartId === id ||
        blanks.some((b) => b.partId === id),
    )
    .map(({ geometry: g, status, spec: s }) =>
      [
        g.id,
        g.signature,
        status,
        s.method,
        s.stock ?? '',
        s.setbackStart ?? '',
        s.setbackEnd ?? '',
        s.bent?.developedLength ?? '',
        s.bent?.bendAllowance ?? '',
        s.bent?.basis ?? '',
        s.segmented?.segments ?? '',
        s.segmented?.facetWidth ?? '',
      ].join(':'),
    )
    .sort()
    .join('|');
}

export function faceProofSnapshot(
  face: ArtFace,
  print: PrintSettings,
  cabinet?: Cabinet,
  cached?: CornerSolution,
  allFaces?: readonly ArtFace[],
  layers?: readonly ArtLayer[],
): { digest: string } {
  const e = facePrint(print, face.id);
  const list = allFaces ? [...allFaces] : [face];
  const linked = (layers ?? [])
    .filter((l) => !l.hidden && l.faces.length > 1 && l.faces.includes(face.id))
    .map((l) => {
      const p = placement(l, face, list);
      return [l.id, q(p.x), q(p.y), p.flip];
    });
  return {
    digest:
      'pf-' +
      hash64(
        JSON.stringify([
          face.id,
          face.partId ?? face.id,
          face.development ?? 'planar',
          q(face.width),
          q(face.height),
          q(face.radius ?? 0),
          face.stock !== undefined ? q(face.stock) : null,
          face.path,
          face.openings.map((o) => [o.name, o.verified, o.path]),
          [q(e.bleed), q(e.wrap), q(e.safe), e.cuts, e.rotate],
          cornerSig(face, cabinet, cached),
          linked,
        ]),
      ),
  };
}

export function markProofsReviewed(
  faces: readonly ArtFace[],
  print: PrintSettings,
  cabinet?: Cabinet,
  layers?: readonly ArtLayer[],
): Record<string, ArtProofMark> {
  const sol = cabinet ? solveCorners(cabinet, 'in') : undefined;
  const marks: Record<string, ArtProofMark> = {};
  for (const f of faces) marks[f.id] = faceProofSnapshot(f, print, cabinet, sol, faces, layers);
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
      if (f && placement(layer, f, list).flip)
        issues.push(`Text "${layer.text}" on ${f.name} would mirror backwards.`);
    }
  }
  return issues;
}

export function evaluateArtProofs(
  faces: readonly ArtFace[],
  artwork: ArtDocument,
  cabinet?: Cabinet,
): ArtProofReport {
  const sol = cabinet ? solveCorners(cabinet, 'in') : undefined;
  const rec = artwork.proofs ?? {};
  const rows: ArtFaceProofStatus[] = [];
  const stale: ArtFaceProofStatus[] = [];
  let currentCount = 0,
    unreviewedCount = 0;
  for (const f of faces) {
    const { digest } = faceProofSnapshot(f, artwork.print, cabinet, sol, faces, artwork.layers);
    const prev = Object.hasOwn(rec, f.id) ? rec[f.id]?.digest : undefined;
    const status: ArtFaceProofStatus['status'] = !prev
      ? (unreviewedCount++, 'unreviewed')
      : prev === digest
        ? (currentCount++, 'current')
        : 'needs-realignment';
    const row: ArtFaceProofStatus = {
      faceId: f.id,
      partId: f.partId ?? f.id,
      name: f.name,
      status,
    };
    rows.push(row);
    if (status === 'needs-realignment') stale.push(row);
  }
  return { faces: rows, stale, currentCount, unreviewedCount };
}

export function bandSvg(
  clipId: string,
  clipPath: string,
  strokePath: string,
  ext: number,
  color: string,
  opacity: string,
  attr: string,
  title = '',
) {
  return ext > 0
    ? `<defs><clipPath id="${clipId}"><path clip-rule="evenodd" d="${clipPath}"/></clipPath></defs>` +
        `<path ${attr} d="${strokePath}" clip-path="url(#${clipId})" stroke="${color}" stroke-width="${n(2 * ext)}" stroke-linejoin="round" opacity="${opacity}">${title ? `<title>${title}</title>` : ''}</path>`
    : '';
}

export function proofOverlaySvg(
  face: ArtFace,
  print: PrintSettings,
  seams: readonly ArtSeamLink[],
  stale = false,
): string {
  const e = facePrint(print, face.id),
    extra = e.bleed + e.wrap,
    bl = `Bleed + wrap (${n(extra)} in)`,
    wl = `Wrap (${n(e.wrap)} in)`,
    sl = `Safe (${n(e.safe)} in)`,
    p = ['<g class="art-proof-overlay" fill="none" pointer-events="none">'],
    pathEl = (cls: string, d: string, color: string, sw: string, dash: string, title: string) =>
      `<path class="art-proof-${cls}" d="${d}" stroke="${color}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''} ${NS}><title>${escapeText(title)}</title></path>`;
  if (face.profile) {
    const sid = face.id.replace(/[^a-z0-9-]/gi, ''),
      out = `M${n(-extra)} ${n(-extra)}h${n(face.width + 2 * extra)}v${n(face.height + 2 * extra)}h${n(-(face.width + 2 * extra))}Z ${face.path}`,
      add = (cls: string, inside: boolean, ext: number, color: string, lbl: string) =>
        bandSvg(
          `art-ov-${sid}-${cls}`,
          inside ? face.path : out,
          face.path,
          ext,
          color,
          '.28',
          `class="art-proof-${cls}"`,
          lbl,
        );
    p.push(
      add('bleed', false, extra, '#d38607', bl),
      add('wrap', false, e.wrap, '#3943ce', wl),
      add('safe', true, e.safe, '#d6375a', sl),
    );
  } else {
    const box = (cls: string, ins: number, color: string, sw: string, dash: string, lbl: string) =>
      `<rect class="art-proof-${cls}" x="${n(ins)}" y="${n(ins)}" width="${n(face.width - 2 * ins)}" height="${n(face.height - 2 * ins)}" stroke="${color}" stroke-width="${sw}" stroke-dasharray="${dash}" ${NS}><title>${lbl}</title></rect>`;
    if (extra > 0) p.push(box('bleed', -extra, '#d38607', '1.35', '6 4', bl));
    if (e.wrap > 0) p.push(box('wrap', -e.wrap, '#3943ce', '1.25', '4 3', wl));
    if (e.safe > 0 && e.safe * 2 < Math.min(face.width, face.height))
      p.push(box('safe', e.safe, '#d6375a', '1.2', '3 3', sl));
  }
  const tick = Math.min(0.45, Math.max(0.15, Math.min(face.width, face.height) * 0.08));
  const seg = (
    [x0, y0, x1, y1]: readonly [number, number, number, number],
    color: string,
    dash: string,
    title: string,
    sign: number,
  ) => {
    const dx = x1 - x0,
      dy = y1 - y0,
      len = Math.hypot(dx, dy);
    if (len <= 1e-6) return '';
    const mx = (x0 + x1) / 2,
      my = (y0 + y1) / 2;
    return pathEl(
      'seam',
      `M${n(x0)} ${n(y0)}L${n(x1)} ${n(y1)} M${n(mx)} ${n(my)}L${n(mx + (-dy / len) * tick * sign)} ${n(my + (dx / len) * tick * sign)}`,
      color,
      '2',
      dash,
      title,
    );
  };
  for (const s of seams) {
    if (s.fromId === face.id && s.edge === 'bottom-to-top') {
      p.push(
        pathEl(
          'seam',
          `M0 ${n(face.height)}H${n(face.width)} M${n(face.width / 2)} ${n(face.height - tick)}V${n(face.height)}`,
          s.heldCornerId ? '#b85000' : '#007a6c',
          '2',
          s.heldCornerId ? '4 3' : '',
          s.heldCornerId ? 'Held corner (' + s.heldCornerId + ')' : 'Seam to ' + s.toId,
        ),
      );
    } else if (s.edge === 'left-to-right') {
      const turn = s.gap > 1e-4,
        color = turn ? '#b85000' : '#007a6c',
        dash = turn ? '4 3' : '';
      if (s.fromId === face.id && s.fromSeg)
        p.push(seg(s.fromSeg, color, dash, (turn ? 'Turn to ' : 'Seam to ') + s.toId, 1));
      else if (s.toId === face.id && face.id === 'right' && s.toSeg)
        p.push(seg(s.toSeg, color, dash, (turn ? 'Turn from ' : 'Seam from ') + s.fromId, -1));
    }
  }
  if (stale) p.push(pathEl('stale', face.path, '#c2410c', '2.5', '8 4', 'Proof needs realignment'));
  return p.join('') + '</g>';
}
