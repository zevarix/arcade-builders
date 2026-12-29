import { at, type Point } from '../model.mjs';
import { artNormal, type ArtFace } from './art-masks.mjs';
import { signedArea } from './outline-math.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { escapeText } from './plan-document.mjs';

// The printed surface uses its true vector contour. Only the stock edge needs
// a tessellated return around the rounded controller corners.
function perimeter(f: ArtFace): Point[] {
  if (f.profile) {
    const reverse = f.outline ? signedArea(f.outline) < 0 : f.id === 'left';
    return reverse ? [...f.profile].reverse() : f.profile;
  }
  const { width: w, height: h, radius: r = 0 } = f;
  if (!r)
    return [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ];
  const centers: Point[] = [
    [r, r],
    [w - r, r],
    [w - r, h - r],
    [r, h - r],
  ];
  return centers.flatMap(([x, y], i) =>
    Array.from({ length: 13 }, (_, j): Point => {
      const a = ((i - 2 + j / 12) * Math.PI) / 2;
      return [x + r * Math.cos(a), y + r * Math.sin(a)];
    }),
  );
}

// Angles and physical axes match the cabinet viewport. SVG transforms map
// developed inches directly to the same pose as the measured shell or mount.
export function artPreview(
  faces: ArtFace[],
  render: (face: ArtFace) => string,
  yaw = -32,
  pitch = 20,
) {
  const a = (yaw * Math.PI) / 180,
    b = (pitch * Math.PI) / 180;
  function project({ x, y, z }: Point3) {
    const d = x * Math.sin(a) + y * Math.cos(a);
    return {
      x: x * Math.cos(a) - y * Math.sin(a),
      y: d * Math.sin(b) - z * Math.cos(b),
      z: d * Math.cos(b) + z * Math.sin(b),
    };
  }
  const rows: { tier: number; depth: number; svg: string }[] = [];
  const points: Point[] = [];
  const left = faces.find((f) => f.id === 'left');
  const right = faces.find((f) => f.id === 'right');
  for (const f of faces) {
    const pose = f.pose;
    if (!pose) continue;
    const origin = project(pose.origin),
      u = project(pose.right),
      v = project(pose.down);
    const det = u.x * v.y - u.y * v.x;
    const visible = det > 1e-8;
    const side = f === left || f === right;
    const panel = !!f.controller || f.id === 'deck';
    const spans =
      panel &&
      ((left?.stock !== undefined && pose.origin.x < left.stock) ||
        (right?.stock !== undefined &&
          right.pose &&
          pose.origin.x + f.width > right.pose.origin.x - right.stock));
    const tier = side ? (visible ? 2 : 0) : spans && visible ? 3 : 1;
    const depth = origin.z + (f.width * u.z + f.height * v.z) / 2;
    const top = perimeter(f).map(([x, y]): Point => [
      origin.x + x * u.x + y * v.x,
      origin.y + x * u.y + y * v.y,
    ]);
    points.push(...top);
    const group = `<g data-face="${escapeText(f.id)}"><title>${escapeText(f.name)}</title>`;
    const matrix = [u.x, u.y, v.x, v.y, origin.x, origin.y];
    const outline = `<path d="${f.path}" fill="none" stroke="#8593a8" stroke-width=".85" vector-effect="non-scaling-stroke"/>`;
    const content: string[] = [];
    if (f.stock) {
      // Extrude inwards along the surface normal, never the screen vertical.
      const n = artNormal(pose);
      const shift = project({ x: -n.x * f.stock, y: -n.y * f.stock, z: -n.z * f.stock });
      const bottom = top.map(([x, y]): Point => [x + shift.x, y + shift.y]);
      points.push(...bottom);
      const strips = top
        .flatMap(([x, y], i) => {
          const j = (i + 1) % top.length,
            [x2, y2] = at(top, j);
          if ((x2 - x) * shift.y - (y2 - y) * shift.x >= -1e-9) return [];
          return `M${x} ${y}L${x2} ${y2}L${at(bottom, j).join(' ')}L${at(bottom, i).join(' ')}Z`;
        })
        .join('');
      if (strips)
        content.push(
          `<path d="${strips}" fill="#67768a" stroke="#4f5b70" stroke-linejoin="round" stroke-width=".025"/>`,
        );
      if (!visible && panel && det < -1e-8) {
        const below = [...matrix.slice(0, 4), origin.x + shift.x, origin.y + shift.y];
        content.push(`<path transform="matrix(${below.join(' ')})" d="${f.path}" fill="#354154"/>`);
      }
    }
    if (visible)
      content.push(`<g transform="matrix(${matrix.join(' ')})">${render(f)}${outline}</g>`);
    if (content.length) rows.push({ tier, depth, svg: group + content.join('') + '</g>' });
  }
  const open =
    '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Assembled artwork preview"';
  if (!rows.length)
    return (
      open +
      ' viewBox="0 0 320 120"><text x="160" y="60" text-anchor="middle" font-size="12" fill="currentColor">No visible face. Rotate or finish positioning.</text></svg>'
    );
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    width = Math.max(...xs) - x,
    height = Math.max(...ys) - y;
  const pad = Math.max(width, height, 0.1) * 0.04;
  rows.sort((l, r) => l.tier - r.tier || l.depth - r.depth);
  return (
    open +
    ` viewBox="${x - pad} ${y - pad} ${width + 2 * pad} ${height + 2 * pad}">${rows.map((row) => row.svg).join('')}</svg>`
  );
}
