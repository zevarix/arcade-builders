import type { Point3 } from './enclosure-geometry.mjs';
import type { Guide, Piece } from './exploded-model.mjs';
import { documentHtml, escapeText, paragraph, section, table } from './plan-document.mjs';

export const guideNote =
  'Numbers follow Sheet layout. Letters identify fitted parts and review items within this revision. Dashed faces are references. Separation illustrates relationships only. Verify real access, travel and joint details separately.';

function range(points: Point3[], axis: keyof Point3) {
  let min = Infinity,
    max = -Infinity;
  for (const p of points) {
    min = Math.min(min, p[axis]);
    max = Math.max(max, p[axis]);
  }
  return { span: max - min, mid: (min + max) / 2 };
}
const center = (points: Point3[]) => ({
  x: range(points, 'x').mid,
  y: range(points, 'y').mid,
  z: range(points, 'z').mid,
});
const n = (v: number) => Number(v.toFixed(2));

// Group labels on two separate rails, ordered by screen position. Keep
// cabinet geometry in model coordinates and type sizes in view coordinates.
function badges(pins: { x: number; y: number; code: string }[]) {
  let text = '';
  for (const right of [false, true]) {
    const list = pins.filter((p) => p.x >= 300 === right).sort((a, b) => a.y - b.y);
    const x = right ? 564 : 36,
      edge = x + (right ? -24 : 24);
    let prev = 0;
    for (const [i, p] of list.entries()) {
      const y = Math.round(Math.min(470 - 37 * (list.length - i - 1), Math.max(p.y, prev + 37)));
      prev = y;
      const line =
        'M' +
        edge +
        ' ' +
        y +
        'L' +
        (edge + (right ? -12 : 12)) +
        ' ' +
        y +
        'L' +
        n(p.x) +
        ' ' +
        n(p.y);
      text +=
        '<path d="' +
        line +
        '" stroke="#fff" stroke-width="5" fill="none"/><path d="' +
        line +
        '" stroke="#173749" stroke-width="2" fill="none"/><circle cx="' +
        n(p.x) +
        '" cy="' +
        n(p.y) +
        '" r="5" stroke="#fff" stroke-width="2" fill="#173749"/><rect x="' +
        (x - 28) +
        '" y="' +
        (y - 16) +
        '" width="56" height="32" rx="7" fill="#173749"/><text x="' +
        x +
        '" y="' +
        (y + 7) +
        '" fill="#fff" text-anchor="middle" font-family="sans-serif" font-size="20" font-weight="700">' +
        escapeText(p.code) +
        '</text>';
    }
  }
  return '<g pointer-events="none">' + text + '</g>';
}
function tones(p: Piece, active: boolean) {
  if (active) return ['#ffd691', '#efaa58', '#bf6d29'];
  if (p.code.startsWith('E') || p.code.startsWith('A')) return ['#94aab9', '#7a94a6', '#627d8e'];
  if (/^\d+$/.test(p.code)) return ['#d8e9e3', '#bedbd5', '#90b8b5'];
  return ['#a3d4d5', '#78b6b9', '#549193'];
}

export function diagram(g: Guide, separation: number, yaw: number, codes: string[], only = false) {
  const visible = g.parts.filter((p) => p.faces.length && (!only || codes.includes(p.code)));
  const points = visible.flatMap((p) => p.faces.flat());
  const start =
    '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Assembly view · ' +
    escapeText(codes.join(', ')) +
    '" viewBox="0 0 600 500"><rect width="600" height="500" rx="10" fill="#f4f7f8"/>';
  if (!points.length)
    return (
      start +
      '<text x="300" y="250" text-anchor="middle" font-family="sans-serif" font-size="23" fill="#173749">No positioned parts to draw</text></svg>'
    );
  const extent = Math.max(
    ...(['x', 'y', 'z'] as const).map((key) => range(points, key).span),
    0.01,
  );
  const d = (extent * separation) / 500;
  const a = (yaw * Math.PI) / 180,
    b = (19 * Math.PI) / 180;
  function project(p: Point3, offset: Piece['direction'] = [0, 0, 0]) {
    const x = p.x + d * offset[0],
      y = p.y + d * offset[1],
      z = p.z + d * offset[2];
    const front = x * Math.sin(a) + y * Math.cos(a);
    return {
      x: x * Math.cos(a) - y * Math.sin(a),
      y: front * Math.sin(b) - z * Math.cos(b),
      z: front * Math.cos(b) + z * Math.sin(b),
    };
  }
  const parts = visible.map((p) => {
    const home = center(p.faces.flat());
    return {
      p,
      active: codes.includes(p.code),
      home: project(home),
      at: project(home, p.direction),
      faces: p.faces.map((row) => row.map((q) => project(q, p.direction))),
    };
  });
  const projected = parts.flatMap((v) => v.faces.flat());
  const x = range(projected, 'x'),
    y = range(projected, 'y');
  const scale = Math.min(438 / Math.max(x.span, 0.01), 452 / Math.max(y.span, 0.01));
  const screen = (p: Point3) => ({
    x: n(300 + (p.x - x.mid) * scale),
    y: n(250 + (p.y - y.mid) * scale),
  });
  const coord = (p: Point3) => {
    const t = screen(p);
    return t.x + ' ' + t.y;
  };
  const layers = parts.flatMap(({ p, active, faces }) =>
    faces.map((face, i) => {
      const colors = tones(p, active);
      const tint = colors[i < 2 ? 0 : i % 2 ? 1 : 2];
      const depth = face.reduce((v, q) => v + q.z, 0) / face.length;
      const id = escapeText(p.code);
      return {
        active,
        depth,
        path:
          '<path data-piece="' +
          id +
          '" d="M' +
          face.map(coord).join('L') +
          'Z" fill="' +
          tint +
          '" fill-opacity="' +
          (p.reference ? 0.38 : active ? 0.94 : 0.78) +
          '" stroke="' +
          (active ? '#763508' : '#385465') +
          '" stroke-width="' +
          (active ? 2.6 : 1.4) +
          '"' +
          (p.reference ? ' stroke-dasharray="6 4"' : '') +
          '><title>' +
          id +
          ' · ' +
          escapeText(p.name) +
          '</title></path>',
      };
    }),
  );
  // Paint the highlighted set last so the selected part remains visible through the shell.
  layers.sort((l, r) => Number(l.active) - Number(r.active) || l.depth - r.depth);
  const selected = parts.filter((row) => row.active);
  const lines =
    !only && separation
      ? selected
          .map(
            ({ home, at }) =>
              '<path d="M' +
              coord(home) +
              'L' +
              coord(at) +
              '" stroke="#82430e" stroke-width="2" stroke-dasharray="5 5" pointer-events="none"/>',
          )
          .join('')
      : '';
  return (
    start +
    '<g stroke-linejoin="round">' +
    layers.map((r) => r.path).join('') +
    '</g>' +
    lines +
    badges(selected.map((v) => ({ ...screen(v.at), code: v.p.code }))) +
    '</svg>'
  );
}
export function guidePage(g: Guide, label: string, digest: string) {
  // Keep each printed drawing local to its key. Repeating every device and
  // controller on every page would grow quadratically with a full dock.
  const shell = g.parts.filter((p) => /^\d+$/.test(p.code));
  const content =
    paragraph('Shell W × D × H · ' + g.outside) +
    paragraph(guideNote + ' Each drawing shows the listed parts against the shell.') +
    g.steps
      .map((s, i) => {
        let pages = '';
        // Limit callouts per drawing. A dense player panel can need multiple keys.
        for (let j = 0; j < Math.max(1, s.parts.length); j += 10) {
          const batch = s.parts.slice(j, j + 10);
          const ids = batch.map((p) => p.code);
          const parts = [...shell, ...batch.filter((p) => !shell.includes(p))];
          pages +=
            '<article>' +
            section(i + 1 + ' · ' + s.title + (j ? ' (continued)' : '')) +
            paragraph(s.action) +
            diagram({ ...g, parts }, 86, i === g.steps.length - 1 ? 145 : 32, ids) +
            table(
              'Parts for step ' + (i + 1),
              ['ID · component', 'Check against the assembly'],
              batch.map((p) => [p.code + ' · ' + p.name, p.detail]),
            ) +
            (j === 0 ? s.checks.map(paragraph).join('') : '') +
            '</article>';
        }
        return pages;
      })
      .join('') +
    section('Service and reassembly') +
    g.service.map(paragraph).join('');
  return documentHtml(
    'cabinet',
    label + ' · Assembly guide',
    digest,
    g.unit,
    content,
    false,
    'article svg{height:auto;max-width:32rem;margin:auto} @media print{article+article{break-before:page}article svg{width:100%;height:31vh;break-inside:avoid}}',
  );
}
