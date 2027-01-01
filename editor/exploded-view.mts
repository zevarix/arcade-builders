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
interface Pin {
  x: number;
  y: number;
  code: string;
  selected?: boolean;
}
// Guided plates prioritize the active step. In an exploded view include
// representatives of each layer, then fill spare places with nearby parts.
function keyPins(
  rows: { p: Piece; at: Point3; active: boolean; prior: boolean }[],
  screen: (q: Point3) => { x: number; y: number },
  guided: boolean,
) {
  // A paired dock can have arbitrary extra layers in either case. Prefer
  // both marked tops to repeated hardware, regardless of their M codes.
  const rank = (p: Piece) => (p.symbols ? 0 : p.code === 'D' ? 1 : 2);
  const candidates = rows.filter((row) => !row.prior).sort((a, b) => rank(a.p) - rank(b.p));
  const layers = new Set<AssemblyLayer>();
  const pins: Pin[] = [];
  for (const pass of [0, 1, 2]) {
    for (const row of candidates) {
      const { p, active } = row;
      const layer = assemblyLayer(p);
      if (pass === 0 && !active) continue;
      if (pass === 1 && ((!p.symbols && layers.has(layer)) || guided)) continue;
      if (!guided && pass === 2 && layer !== 'Shell') continue;
      if (pins.some((pin) => pin.code === p.code)) continue;
      const { x, y } = screen(row.at);
      if (x < 0 || x > 600 || y < 0 || y > 500) continue;
      // Two anchors almost on top of one another would be ambiguous.
      if (!guided && pins.some((pin) => Math.hypot(pin.x - x, pin.y - y) < 26)) continue;
      pins.push({ x, y, code: p.code, selected: active });
      layers.add(layer);
      if (pins.length === 10) return pins;
    }
  }
  return pins;
}

function badges(pins: Pin[], interactive = false) {
  let text = '';
  const ordered = [...pins].sort((a, b) => a.x - b.x);
  const split =
    interactive && pins.length >= 4
      ? Math.ceil(pins.length / 2)
      : ordered.filter((p) => p.x < 300).length;
  for (const right of [false, true]) {
    const list = (right ? ordered.slice(split) : ordered.slice(0, split)).sort((a, b) => a.y - b.y);
    const x = right ? 564 : 36,
      edge = x + (right ? -24 : 24);
    let prev = 0;
    for (const [i, p] of list.entries()) {
      const aim = interactive && list.length > 2 ? 60 + (i * 380) / (list.length - 1) : p.y;
      const y = Math.round(Math.min(470 - 37 * (list.length - i - 1), Math.max(aim, prev + 37)));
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
      const ink = p.selected ? '#713700' : interactive ? 'var(--ink)' : '#173749';
      const paper = interactive ? 'var(--card)' : '#fff';
      const fill = p.selected ? '#ffcf75' : ink;
      const label = p.selected ? '#352100' : paper;
      const target = interactive
        ? ' data-callout="' + escapeText(p.code) + '" pointer-events="all"'
        : '';
      const size = Math.min(21, Math.floor(84 / p.code.length));
      text += `<path d="${line}" stroke="${paper}" stroke-opacity=".78" stroke-width="4" fill="none"/>
        <path d="${line}" stroke="${ink}" stroke-width="${p.selected ? 2.6 : 1.4}" fill="none"/>
        <circle cx="${n(p.x)}" cy="${n(p.y)}" r="4" stroke="${paper}" stroke-width="2" fill="${ink}"/>
        <g${target}><rect x="${x - 29}" y="${y - 16}" width="58" height="32" rx="6" fill="${fill}" stroke="${ink}"/>
        <text x="${x}" y="${y + size * 0.34}" fill="${label}" text-anchor="middle" font-family="monospace" font-size="${size}" font-weight="700">${escapeText(p.code)}</text></g>`;
    }
  }
  return '<g pointer-events="none">' + text + '</g>';
}
// These colors are a drawing key, independent of the cabinet finish.
export const assemblyPalette = {
  Shell: ['#7fb5ca', '#5792ad', '#40748c'],
  Framing: ['#dcad75', '#b88a56', '#91623b'],
  Hardware: ['#a4adbf', '#78869c', '#60728c'],
  Electronics: ['#73c6af', '#56a291', '#367e72'],
  Controllers: ['#ecc05f', '#cc963d', '#995b21'],
  References: ['#adbdcd', '#90a6bb', '#6b8196'],
};
export type AssemblyLayer = keyof typeof assemblyPalette;
export function assemblyLayer(p: Piece): AssemblyLayer {
  if (p.reference) return 'References';
  if (/^(?:\d+|GC\d+(?:-\d+)?)$/.test(p.code)) return 'Shell';
  if (/^[RKW]/.test(p.code)) return 'Framing';
  if (p.code.startsWith('E')) return 'Electronics';
  if (/^[PMCG]/.test(p.code)) return 'Controllers';
  return 'Hardware';
}
function tones(p: Piece, active: boolean, interactive: boolean) {
  if (active) return ['#ffd691', '#efaa58', '#bf6d29'];
  if (interactive) return assemblyPalette[assemblyLayer(p)];
  if (p.code.startsWith('E') || p.code.startsWith('A') || p.code.startsWith('T'))
    return ['#94aab9', '#7a94a6', '#627d8e'];
  if (/^(?:\d+|GC\d+(?:-\d+)?)$/.test(p.code)) return ['#d8e9e3', '#bedbd5', '#90b8b5'];
  return ['#a3d4d5', '#78b6b9', '#549193'];
}

export interface AssemblyView {
  /** Omit the phase to inspect the entire assembly. */
  phase?: number;
  hidden?: ReadonlySet<AssemblyLayer>;
  tilt?: number;
  zoom?: number;
  callouts?: boolean;
  /** A seated overlay uses the very same camera and viewport as the cabinet. */
  overlay?: {
    points: Point3[];
    project: (screen: (p: Point3) => { x: number; y: number }) => void;
  };
}

export function assemblyScene(g: Guide, codes: string[], only: boolean, view?: AssemblyView) {
  const phase = view?.phase;
  const visible =
    phase === undefined ? g.parts : g.steps.slice(0, phase + 1).flatMap((step) => step.parts);
  const current = phase === undefined ? null : new Set(g.steps[phase]?.parts.map((p) => p.code));
  return visible
    .filter(
      (p) =>
        p.faces.length && (!only || codes.includes(p.code)) && !view?.hidden?.has(assemblyLayer(p)),
    )
    .map((p) => ({
      p,
      active: codes.includes(p.code),
      prior: current !== null && !current.has(p.code),
    }));
}

export function diagram(
  g: Guide,
  separation: number,
  yaw: number,
  codes: string[],
  only = false,
  view?: AssemblyView,
) {
  const visible = assemblyScene(g, codes, only, view);
  const points = visible.flatMap(({ p }) => p.faces.flat());
  const overlay = view?.overlay;
  if (overlay) points.push(...overlay.points);
  const title =
    'Assembly view · ' +
    (codes.join(', ') || 'check measurements') +
    (view ? ' · ' + visible.length + ' visible' : '');
  const start =
    '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' +
    escapeText(title) +
    '" viewBox="0 0 600 500">' +
    (view ? '' : '<rect width="600" height="500" rx="10" fill="#f4f7f8"/>');
  if (!points.length)
    return (
      start +
      '<text x="300" y="250" text-anchor="middle" font-family="sans-serif" font-size="23" fill="' +
      (view ? 'var(--ink)' : '#173749') +
      '">' +
      (view?.hidden?.size ? 'No visible parts · check the layers' : 'No positioned parts to draw') +
      '</text></svg>'
    );
  const extent = Math.max(
    ...(['x', 'y', 'z'] as const).map((key) => range(points, key).span),
    0.01,
  );
  const d = (extent * separation) / 500;
  const a = (yaw * Math.PI) / 180,
    b = ((view?.tilt ?? 19) * Math.PI) / 180;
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
  const parts = visible.map(({ p, active, prior }) => {
    const offset = prior ? undefined : p.direction;
    const home = center(p.faces.flat());
    return {
      p,
      active,
      prior,
      home: project(home),
      at: project(home, offset),
      faces: p.faces.map((row) => row.map((q) => project(q, offset))),
    };
  });
  const projected = parts.flatMap((v) => v.faces.flat());
  const anchors = overlay?.points.map((p) => project(p));
  if (anchors) projected.push(...anchors);
  const x = range(projected, 'x'),
    y = range(projected, 'y');
  const scale = Math.min(438 / Math.max(x.span, 0.01), 452 / Math.max(y.span, 0.01));
  const zoom = view?.zoom ?? 1;
  const focus = anchors?.length ? center(anchors) : parts.find((row) => row.active)?.at;
  // On a route, pan to the center of the anchors as the camera zooms in.
  const pan = Math.max(0, zoom - 1) + (anchors?.length ? Math.min(1, Math.max(0, zoom - 1)) : 0);
  const screen = (p: Point3) => ({
    x: n(300 + ((p.x - x.mid) * zoom - ((focus?.x ?? x.mid) - x.mid) * pan) * scale),
    y: n(250 + ((p.y - y.mid) * zoom - ((focus?.y ?? y.mid) - y.mid) * pan) * scale),
  });
  overlay?.project((p) => screen(project(p)));
  const coord = (p: Point3) => {
    const t = screen(p);
    return t.x + ' ' + t.y;
  };
  const layers = parts.flatMap(({ p, active, prior, faces }) =>
    faces.map((face, i) => {
      const colors = tones(p, active, !!view);
      const ring = view && i >= faces.length - (p.symbols ?? 0);
      const edge = ring ? '#10293b' : active ? '#763508' : view ? 'var(--ink)' : '#385465';
      const tint = ring ? '#1e384c' : colors[i < 2 ? 0 : i % 2 ? 1 : 2];
      // The symbols share the outer face. A rear control's center alone
      // could sort behind its own slab when the camera is tilted.
      const plane = ring ? (faces[0] ?? face) : face;
      const depth = plane.reduce((v, q) => v + q.z, 0) / plane.length;
      const id = escapeText(p.code);
      return {
        active,
        depth,
        path:
          '<path data-piece="' +
          id +
          (ring ? '" data-symbol="control' : '') +
          (view ? '" data-state="' + (active ? 'selected' : prior ? 'seated' : 'visible') : '') +
          '" d="M' +
          face.map(coord).join('L') +
          'Z" fill="' +
          tint +
          '" fill-opacity="' +
          (prior ? 0.19 : ring ? 0.98 : p.reference ? 0.38 : active ? 0.94 : 0.78) +
          '" stroke-opacity="' +
          (prior ? 0.42 : 1) +
          '" stroke="' +
          edge +
          '" stroke-width="' +
          (ring ? 0.7 : active ? 2.6 : view ? 1 : 1.4) +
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
  // Lift highlighted parts in the assembly guide. A seated route instead
  // preserves the depth order, even when the far side sheet is selected.
  layers.sort((l, r) => (overlay ? 0 : Number(l.active) - Number(r.active)) || l.depth - r.depth);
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
    (view?.callouts === false
      ? ''
      : lines +
        badges(
          view
            ? keyPins(parts, screen, view.phase !== undefined)
            : selected.map((v) => ({ ...screen(v.at), code: v.p.code })),
          !!view,
        )) +
    '</svg>'
  );
}
export function guidePage(g: Guide, label: string, digest: string, notes?: readonly string[][]) {
  // Keep each printed drawing local to its key. Repeating every device and
  // controller on every page would grow quadratically with a full dock.
  const shell = g.parts.filter((p) => /^(?:\d+|GC\d+(?:-\d+)?)$/.test(p.code));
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
            (j === 0 ? (notes?.[i] ?? []).map(paragraph).join('') : '') +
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
