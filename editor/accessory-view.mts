import { el, shown, units } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { accessoryCuts, accessoryFaces, virtualPart, type Accessory } from './accessory-model.mjs';
import {
  casterSweep,
  accessoryGeometry,
  activeScreen,
  type AccessoryGeometry,
} from './accessory-geometry.mjs';

export interface AccessoryView {
  selected: () => string;
  spaces: () => boolean;
  pick: (id: string) => void;
  active: () => boolean;
}

// The camera captures the pointer and replaces the SVG contents during an orbit.
// Track a tap by ID, cancel on a second pointer, and leave drags to the camera.
export function accessoryPicker(svg: SVGSVGElement, view: AccessoryView) {
  let tap: { part: string; pointer: number; x: number; y: number } | undefined;
  function cancel() {
    tap = undefined;
  }
  svg.addEventListener('pointerdown', (e) => {
    cancel();
    if (!view.active() || e.button !== 0 || !e.isPrimary || !(e.target instanceof Element)) return;
    const part = e.target.closest('[data-accessory]')?.getAttribute('data-accessory');
    if (!part) return;
    tap = { part, pointer: e.pointerId, x: e.clientX, y: e.clientY };
    svg.setPointerCapture(e.pointerId);
  });
  function moved(e: PointerEvent) {
    if (
      tap &&
      (tap.pointer !== e.pointerId || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 4)
    )
      cancel();
  }
  svg.addEventListener('pointermove', moved);
  svg.addEventListener('pointercancel', cancel);
  svg.addEventListener('lostpointercapture', cancel);
  svg.addEventListener('pointerup', (e) => {
    moved(e);
    if (tap && view.active()) view.pick(tap.part);
    cancel();
  });
}

const metal = 'url(#cab-part-metal)';
const lens = 'url(#cab-part-lens)';
const enamel = 'currentColor';
const dark = '#121822';
const black = '#050912';
const pale = '#dce8fa';

function materials() {
  const defs = el('defs');
  function gradient(id: string, colors: string[], radial = false) {
    const node = radial
      ? el('radialGradient', { id, cx: '.35', cy: '.28', r: '.72' })
      : el('linearGradient', { id, x1: 0, y1: 0, x2: '.76', y2: 1 });
    for (const [i, color] of colors.entries())
      node.append(el('stop', { offset: i / (colors.length - 1), 'stop-color': color }));
    defs.append(node);
  }
  gradient('cab-part-metal', ['#69717b', '#edf8ff', '#969da7', '#555d6a', '#adbed0']);
  gradient('cab-part-lens', ['#fff8', '#fff1', '#ffffff06', '#0003', '#000b'], true);
  gradient('cab-part-glaze', ['#fff4', '#fff1', '#0001', '#0005']);
  gradient('cab-part-glass', ['#0c2032', '#234568', '#152942', '#091323']);
  return defs;
}

// Face illustrations use a 100 × 100 local square, never the machining layer.
function rect(x: number, y: number, width: number, height: number, fill: string, rx = 0) {
  return el('rect', { x, y, width, height, fill, rx });
}
function disk(cx: number, cy: number, r: number, fill: string) {
  return el('circle', { cx, cy, r, fill });
}
function ink(d: string, stroke: string, width: number, fill = 'none') {
  return el('path', {
    d,
    fill,
    stroke,
    'stroke-width': width,
    'stroke-linejoin': 'round',
    'stroke-linecap': 'round',
  });
}
function keyhole(g: SVGGElement, x: number, y: number, r: number) {
  g.append(disk(x, y, r, metal), rect(x - r / 7, y - 0.6 * r, r / 3.5, 1.2 * r, black));
}
function door(g: SVGGElement, p: Accessory) {
  g.append(
    rect(5, 4, 90, 92, black, 5),
    rect(7, 6, 86, 88, enamel, 4),
    rect(7, 6, 86, 88, '#0006', 4),
  );
  if (p.kind !== 'replica') {
    g.append(rect(3, 17, 6, 14, metal, 2), rect(3, 71, 6, 14, metal, 2));
    keyhole(g, 86, 50, 5);
  }
  if (p.kind === 'panel') return;
  const slots = p.kind === 'coin' ? p.mechanisms : 2;
  for (const x of slots === 2 ? [32, 65] : slots === 1 ? [49] : []) {
    g.append(
      rect(x - 12, 15, 24, 32, black, 3),
      rect(x - 9, 18, 18, 16, p.lighting === 'off' ? '#bc5034' : '#ffa359', 2),
      rect(x - 6, 20, 12, 1.8, '#fff9'),
      rect(x - 7, 38, 14, 3, metal, 1),
      rect(x - 11, 60, 22, 21, black, 4),
      rect(x - 8, 62, 16, 12, '#404959', 2),
      rect(x - 7, 71, 14, 2, '#8795a7'),
    );
  }
  if (p.kind === 'coin') g.append(ink('M9 54H90', black, 2));
}
function fan(g: SVGGElement, x: number, r: number) {
  const rotor = el('g', { transform: 'translate(' + x + ' 50) scale(' + r / 50 + ')' });
  rotor.append(disk(0, 0, 50, black));
  for (let a = 0; a < 360; a += 60)
    rotor.append(
      el('path', {
        d: 'M0 0Q-26-18-11-44Q4-48 15-41Q-1-29 0 0',
        fill: metal,
        transform: 'rotate(' + a + ')',
      }),
    );
  rotor.append(disk(0, 0, 13, dark), disk(0, 0, 9, enamel));
  g.append(rotor);
}
function lighting(g: SVGGElement, p: Accessory) {
  // All previews are static. Addressing is indicated by segments rather than a chase.
  const lit = p.lighting !== 'off';
  const face = lit ? enamel : '#243141';
  if (p.kind === 'led') {
    // Leave the center clear for the controller cap and its existing legend.
    const ring = (r: number, width: number, stroke: string) =>
      el('circle', { cx: 50, cy: 50, r, fill: 'none', stroke, 'stroke-width': width });
    g.append(ring(44, 12, dark), ring(44, 10, face));
    if (lit) g.append(ring(44, 3, '#fffa'));
    if (p.lighting === 'addressed')
      g.append(
        el('circle', {
          cx: 50,
          cy: 50,
          r: 44,
          fill: 'none',
          stroke: dark,
          'stroke-width': 12,
          'stroke-dasharray': '2 21.04',
        }),
      );
    return;
  }
  const strip = el('g');
  if ((p.height ?? 0) > (p.width ?? 0)) strip.setAttribute('transform', 'rotate(90 50 50)');
  strip.append(
    rect(0, 0, 100, 100, dark),
    rect(1, 9, 98, 82, face),
    rect(1, 28, 98, 34, lit ? '#fffa' : '#fff2'),
  );
  if (p.lighting === 'addressed')
    for (let x = 10; x < 100; x += 10) strip.append(rect(x - 0.6, 8, 1.2, 84, dark));
  g.append(strip);
}

const circular = new Set([
  'flipper',
  'nudge',
  'launch',
  'fourWay',
  'spinner',
  'trackball',
  'aux',
  'speaker',
  'grille',
  'volume',
  'lock',
  'foot',
  'headphone',
  'cup',
  'led',
]);

function faceArt(p: Accessory) {
  const g = el('g', { 'data-part-role': 'face', 'aria-hidden': true });
  const kind = p.kind;
  if (kind === 'led' || kind === 'strip') {
    lighting(g, p);
    return g;
  }
  const outline = (color: string) =>
    circular.has(kind) ? disk(50, 50, 50, color) : rect(0, 0, 100, 100, color, 4);
  g.append(outline(enamel));
  if (virtualPart(kind)) {
    g.setAttribute('class', 'part-aid');
    const mark =
      kind === 'player'
        ? 'M33 61q-11-34 0-34t4 34m0 8v5m30-13q11-34 0-34t-4 34m0 8v5'
        : kind === 'approach'
          ? 'M43 32l4 21h20l7 17h6M45 42h16M35 44a19 19 0 1 0 24 25'
          : 'M50 22v56M36 36l14-14 14 14M36 64l14 14 14-14';
    g.append(ink(mark, 'var(--ink)', 6));
    if (kind === 'approach') g.append(disk(41, 22, 6, 'var(--ink)'));
    return g;
  }
  g.append(outline('url(#cab-part-glaze)'));
  switch (kind) {
    case 'coin':
    case 'replica':
    case 'hatch':
    case 'panel':
      door(g, p);
      break;
    case 'speaker':
    case 'sub':
    case 'grille':
      g.append(disk(50, 50, 46, black), disk(50, 50, 40, '#465060'), disk(50, 50, 40, lens));
      if (kind === 'grille') {
        for (let y = -36; y <= 36; y += 9) {
          const x = Math.sqrt(42 ** 2 - y ** 2);
          g.append(rect(50 - x, 48 + y, x * 2, 4, black, 2));
        }
      } else g.append(disk(50, 50, 30, dark), disk(50, 50, 18, black), disk(50, 50, 17, lens));
      break;
    case 'flipper':
    case 'nudge':
    case 'launch':
    case 'aux':
    case 'fourWay':
    case 'trackball':
    case 'volume':
    case 'spinner':
      g.append(disk(50, 50, 48, dark), disk(50, 50, 40, enamel), disk(50, 50, 40, lens));
      if (kind === 'spinner' || kind === 'volume') g.append(ink('M50 16V36', pale, 5));
      if (kind === 'launch') g.append(ink('M38 34L65 50 38 66Z', pale, 3, pale));
      break;
    case 'kick':
    case 'lightbox':
    case 'graphic': {
      if (kind === 'kick') g.append(rect(2, 2, 96, 96, black, 3));
      const image = el('g');
      if (p.activeWidth && p.activeHeight && p.width && p.height) {
        if (p.activeWidth > p.width || p.activeHeight > p.height) break;
        const w = p.activeWidth / p.width,
          h = p.activeHeight / p.height;
        image.setAttribute(
          'transform',
          'translate(' + 50 * (1 - w) + ' ' + 50 * (1 - h) + ') scale(' + w + ' ' + h + ')',
        );
        image.setAttribute('data-active-image', 'true');
      } else if (kind === 'kick') break;
      if (kind === 'kick') image.append(rect(0, 0, 100, 100, 'url(#cab-part-glass)'));
      else {
        image.append(
          ink('M3 77L35 40 61 68 81 47 97 66V94H3Z', dark, 1, dark),
          disk(62, 29, 12, pale),
          ink('M12 92L35 63 62 92M71 88L82 75 91 88', enamel, 4),
        );
        if (kind === 'lightbox' && p.lighting !== 'off')
          image.append(rect(0, 0, 100, 100, '#fff4'));
      }
      g.append(image);
      break;
    }
    case 'holster':
    case 'stand':
      g.append(
        ink(
          kind === 'holster' ? 'M11 14H89L70 88H30Z' : 'M16 29V49L50 80 84 49V29',
          metal,
          9,
          kind === 'holster' ? dark : 'none',
        ),
      );
      break;
    case 'pedal':
      g.append(rect(17, 8, 66, 79, black, 9));
      for (let y = 19; y < 80; y += 12) g.append(rect(24, y, 52, 4, metal, 2));
      break;
    case 'sensor':
    case 'bar':
      g.append(rect(3, 9, 94, 82, dark, 8));
      for (const x of kind === 'sensor' ? [50] : [9, 91])
        g.append(
          el('ellipse', { cx: x, cy: 50, rx: kind === 'sensor' ? 32 : 4, ry: 32, fill: lens }),
        );
      break;
    case 'gpu':
    case 'cooler':
    case 'psu':
    case 'supply':
      if (kind === 'gpu') {
        fan(g, 27, 22);
        fan(g, 73, 22);
      } else fan(g, 50, 42);
      break;
    case 'board':
    case 'driver':
      g.append(
        rect(18, 14, 34, 34, metal, 3),
        rect(21, 17, 28, 28, dark, 2),
        rect(12, 65, 61, 6, black),
        rect(12, 79, 44, 6, black),
      );
      for (const x of [65, 73, 81]) g.append(rect(x, 12, 5, 37, '#d9b169'));
      break;
    case 'tray':
    case 'drive':
    case 'amp':
      g.append(rect(8, 11, 84, 78, dark, 4));
      if (kind === 'drive') g.append(rect(15, 21, 70, 41, pale), rect(17, 80, 25, 6, '#d9b169'));
      if (kind === 'amp') for (let x = 16; x <= 84; x += 8) g.append(rect(x, 18, 4, 64, metal, 1));
      break;
    case 'handle':
      g.append(rect(5, 10, 90, 80, dark, 6), ink('M14 65V38H86V65', metal, 12));
      break;
    case 'hinge':
      g.append(rect(39, 0, 22, 100, metal), rect(38, 32, 24, 4, black), rect(38, 64, 24, 4, black));
      break;
    case 'lock':
      keyhole(g, 50, 50, 45);
      break;
    case 'latch':
      g.append(rect(31, 15, 38, 70, metal, 5), rect(35, 40, 30, 8, black));
      break;
    case 'foot':
      g.append(disk(50, 50, 42, dark), disk(50, 50, 26, black));
      break;
    case 'caster':
      g.append(
        rect(19, 28, 62, 44, metal),
        rect(28, 3, 44, 94, black, 9),
        rect(41, 4, 18, 92, '#323948', 4),
      );
      break;
    case 'usb':
      g.append(
        rect(13, 26, 74, 48, metal, 4),
        rect(17, 32, 66, 36, black, 3),
        rect(23, 38, 54, 12, '#3a95d8'),
      );
      break;
    case 'power':
      g.append(ink('M19 42L34 24H66L81 42V78H19Z', metal, 4, black));
      for (const x of [32, 50, 68]) g.append(rect(x - 3, x === 50 ? 35 : 49, 6, 17, metal));
      break;
    case 'cup':
    case 'headphone':
      g.append(disk(50, 50, 46, metal), disk(50, 50, kind === 'cup' ? 41 : 29, black));
      break;
  }
  if (p.lighting !== 'off') {
    const edge = circular.has(kind) ? disk(50, 50, 46, 'none') : rect(3, 3, 94, 94, 'none', 4);
    edge.setAttribute('stroke', enamel);
    edge.setAttribute('stroke-width', '5');
    if (p.lighting === 'addressed') edge.setAttribute('stroke-dasharray', '10 6');
    g.append(edge);
  }
  return g;
}

type Project = (p: Point3) => Point3;
type Cut = ReturnType<typeof accessoryCuts>[number];
const xy = (p: Point3) => p.x + ',' + p.y;
const points = (ps: Point3[]) => ps.map(xy).join(' ');
const mid = (a: Point3, b: Point3) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
  z: (a.z + b.z) / 2,
});

// The cabinet camera is orthographic. Project three corners to preserve the
// orientation of a face, including the slope of a deck and display rake.
function plane(corners: Point3[]) {
  const [a, b, , d] = corners;
  if (!a || !b || !d) return;
  const xx = b.x - a.x,
    xy = b.y - a.y,
    yx = d.x - a.x,
    yy = d.y - a.y;
  if (Math.abs(xx * yy - xy * yx) < 1e-7) return;
  return 'matrix(' + [xx / 100, xy / 100, yx / 100, yy / 100, a.x, a.y].join(' ') + ')';
}

function wire(ps: Point3[]) {
  const [a, b, c, d, e, f, g, h] = ps;
  if (!a || !b || !c || !d || !e || !f || !g || !h) return el('path');
  return el('path', {
    d:
      'M' +
      points([a, b, c, d]) +
      'Z M' +
      points([e, f, g, h]) +
      'Z M' +
      points([a, e]) +
      ' M' +
      points([b, f]) +
      ' M' +
      points([c, g]) +
      ' M' +
      points([d, h]),
  });
}

function walls(group: SVGGElement, ps: Point3[], round: boolean) {
  const [a, b, c, d, e, f, g, h] = ps;
  if (!a || !b || !c || !d || !e || !f || !g || !h) return;
  if (round) {
    // The same two supporting tangents bound each projected cylinder.
    const dx = a.x - e.x,
      dy = a.y - e.y;
    if (Math.hypot(dx, dy) < 1e-7) return;
    const u = ((b.x - a.x) * dy - (b.y - a.y) * dx) / 2;
    const v = ((d.x - a.x) * dy - (d.y - a.y) * dx) / 2;
    const length = Math.hypot(u, v);
    if (!length) return;
    const x = ((b.x - a.x) * u + (d.x - a.x) * v) / (2 * length);
    const y = ((b.y - a.y) * u + (d.y - a.y) * v) / (2 * length);
    const center = mid(a, c);
    const wall = el('polygon', {
      points: [
        center.x - x,
        center.y - y,
        center.x + x,
        center.y + y,
        center.x + x - dx,
        center.y + y - dy,
        center.x - x - dx,
        center.y - y - dy,
      ].join(' '),
    });
    const back = plane([e, f, g, h]);
    if (back) group.append(el('circle', { cx: 50, cy: 50, r: 50, transform: back }));
    group.append(wall);
    return;
  }
  const z = (a.z + g.z) / 2;
  for (const side of [
    [a, b, f, e],
    [b, c, g, f],
    [c, d, h, g],
    [d, a, e, h],
  ]) {
    if (side.reduce((n, p) => n + p.z, 0) > 4 * z + 1e-7)
      group.append(el('polygon', { points: points(side) }));
  }
}

function illustrate(p: Accessory, ps: Point3[]) {
  const transform = plane(ps);
  if (!transform)
    return el('polyline', {
      points: points(ps),
      'data-part-role': 'face',
      stroke: p.color,
      'stroke-width': 1.5,
    });
  const face = faceArt(p);
  face.setAttribute('transform', transform);
  return face;
}

// Small features (shafts, wheel tread and stand rails) illustrate the given
// envelope. Only the supplied geometry determines clearances or cuts.
function silhouette(p: Accessory, geo: AccessoryGeometry, project: Project) {
  const { width, height, projection, kind } = p;
  if (!width || !height || !projection) return;
  const at = (x: number, y: number, z: number) =>
    project(geo.point(x * width, y * height, z * projection));
  const a = at(0, 0, 0);
  const x = project(geo.point(1, 0)),
    y = project(geo.point(0, 1)),
    z = project(geo.point(0, 0, 1));
  const scale = Math.hypot(x.z - a.z, y.z - a.z, z.z - a.z);
  const size = Math.min(width, height) * scale;
  const g = el('g', { 'data-part-role': 'outside' });
  const rod = (path: Point3[], w: number, stroke = '#adbacc') => {
    const d = 'M' + points(path);
    g.append(ink(d, black, w + 1), ink(d, stroke, w));
  };
  if (kind === 'stand') {
    rod([at(-0.45, 0.45, 0), at(0, -0.45, 0), at(0.45, 0.45, 0)], size * 0.06);
    rod([at(0, -0.45, 0), at(0, -0.45, 0.95)], size * 0.04, p.color);
    for (const s of [-1, 1]) {
      rod([at(s * 0.3, 0.38, 0.2), at(s * 0.3, -0.45, 0.2), at(0, -0.45, 0.2)], size * 0.05);
      rod(
        [at(0, -0.45, 0.95), at(s * 0.16, -0.45, 0.95), at(s * 0.16, -0.2, 0.95)],
        size * 0.05,
        p.color,
      );
    }
  } else if (kind === 'fourWay') {
    const radius = Math.min(size * 0.4, projection * scale * 0.45);
    const center = project(geo.point(0, 0, projection - radius / scale));
    const base = plane(geo.footprint.map(project));
    if (base) g.append(el('circle', { cx: 50, cy: 50, r: 50, fill: dark, transform: base }));
    rod([a, center], size * 0.17, '#c6d2db');
    g.append(disk(center.x, center.y, radius, enamel), disk(center.x, center.y, radius, lens));
  } else if (kind === 'caster' || kind === 'foot') {
    const axle = at(0, 0, 0.5);
    rod([a, axle], Math.min(projection * scale * 0.35, size * 0.36), '#b7c1cc');
    if (kind === 'caster') {
      const radius = Math.min(size * 0.47, projection * scale * 0.42);
      const center = project(geo.point(0, 0, projection - radius / scale));
      // At phone scale only a short arc clears the base. Keep it legible on a dark canvas.
      const rim = disk(center.x, center.y, radius, lens);
      rim.setAttribute('stroke', '#91a2bd');
      rim.setAttribute('stroke-width', '0.8');
      g.append(
        disk(center.x, center.y, radius, dark),
        rim,
        disk(center.x, center.y, radius * 0.36, metal),
        disk(center.x, center.y, radius * 0.14, dark),
      );
    } else {
      const pad = [1, 0.55].flatMap((h) => [
        at(-0.5, 0.5, h),
        at(0.5, 0.5, h),
        at(0.5, -0.5, h),
        at(-0.5, -0.5, h),
      ]);
      const end = plane(pad);
      walls(g, pad, true);
      if (end) g.append(el('circle', { cx: 50, cy: 50, r: 50, transform: end, fill: dark }));
    }
  } else if (kind === 'handle') {
    rod(
      [at(-0.4, 0, 0), at(-0.4, 0, 0.8), at(0.4, 0, 0.8), at(0.4, 0, 0)],
      Math.min(width * scale * 0.2, size * 0.75, projection * scale * 0.4),
      p.color,
    );
  } else return;
  return g;
}

function solid(p: Accessory, geo: AccessoryGeometry, project: Project) {
  const { kind, face } = p;
  const base = geo.footprint.map(project);
  if (virtualPart(kind)) {
    const g = el('g', { 'data-part-role': 'outside' });
    if (geo.outside.length) g.append(wire(geo.outside.map(project)));
    g.append(illustrate(p, base.reverse()));
    return g;
  }
  const special = silhouette(p, geo, project);
  if (special) return special;
  const internal = face === 'inside';
  const ps = (internal ? geo.inside : geo.outside).map(project);
  const g = el('g');
  // Seat the trim ring on the panel plane, behind the projecting button
  // or cable socket. Its shape follows the true mounting footprint.
  if (['flipper', 'nudge', 'launch', 'usb'].includes(kind)) {
    const transform = plane(base);
    if (transform)
      g.append(
        el('circle', {
          transform,
          cx: 50,
          cy: 50,
          r: 47,
          fill: dark,
          stroke: metal,
          'stroke-width': 6,
          'data-panel-seat': kind,
        }),
      );
  }
  let quad = base;
  if (ps.length) {
    const body = el('g', { 'data-part-role': internal ? 'chassis' : 'outside' });
    if (kind !== 'led') walls(body, ps, circular.has(kind));
    g.append(body);
    quad = ps.slice(0, 4);
    if (internal) {
      const [a, b, , , e, f] = ps;
      if (a && b && e && f && ['board', 'drive', 'tray'].includes(kind) && plane([a, b, f, e]))
        quad = [a, b, f, e];
      else if (a && e && e.z > a.z) quad = ps.slice(4);
    }
  }
  if (['deck', 'floor', 'top', 'base'].includes(face)) quad.reverse();
  g.append(illustrate(p, quad));
  return g;
}

function cutCorners(geo: AccessoryGeometry, cut: Cut) {
  const { x, y, width, height } = cut;
  const a = width / 2,
    b = height / 2;
  return [
    geo.point(x - a, y + b),
    geo.point(x + a, y + b),
    geo.point(x + a, y - b),
    geo.point(x - a, y - b),
  ];
}

function machined(cut: Cut, ps: Point3[]) {
  const group = el('g', { 'data-part-cut': cut.kind });
  const transform = plane(ps);
  const shape =
    cut.kind === 'opening' || !transform
      ? el('polygon', { points: points(ps) })
      : el('circle', { cx: 50, cy: 50, r: 50, transform });
  group.append(shape);
  const [a, , c] = ps;
  if (cut.kind === 'fastener' && a && c) {
    const { x, y } = mid(a, c);
    group.append(el('path', { d: 'M' + (x - 3) + ' ' + y + 'h6M' + x + ' ' + (y - 3) + 'v6' }));
  }
  return group;
}

function caption(p: Accessory) {
  const dimension = (n: number | null) => (n === null ? 'unknown' : shown(n) + ' ' + units());
  return [
    p.label,
    accessoryFaces[p.face],
    dimension(p.width) + ' × ' + dimension(p.height),
    'Projection ' + dimension(p.projection),
    'Depth ' + dimension(p.depth),
  ].join(' · ');
}

export function accessoryView(
  doc: Cabinet | undefined,
  view: AccessoryView,
  measured: boolean,
  inside: boolean,
) {
  if (!doc?.accessories?.length) return;
  const active = view.active(),
    selected = active ? view.selected() : '';
  const inspect = measured || active || inside;
  const spaces = active && view.spaces();
  const screen = spaces ? activeScreen(doc)?.center : undefined;
  const box: Point3[] = [];
  const items = doc.accessories.flatMap((p) => {
    const geo = accessoryGeometry(doc, p);
    if (!geo || (!active && !inside && virtualPart(p.kind)) || (!inspect && p.face === 'inside'))
      return [];
    const cuts =
      active || measured
        ? accessoryCuts(p).map((cut) => ({ cut, corners: cutCorners(geo, cut) }))
        : [];
    const zones = geo.spaces.filter((s) => (s.role === 'box' ? inspect : spaces));
    const eye =
      spaces && p.face === 'floor' && p.kind === 'player' && p.eyeHeight !== null
        ? geo.point(0, 0, p.eyeHeight)
        : null;
    const anchor = geo.point(0, 0);
    box.push(anchor, ...geo.footprint, ...geo.outside);
    if (inspect) box.push(...geo.inside);
    for (const row of cuts) box.push(...row.corners);
    for (const zone of zones) box.push(...zone.points);
    if (eye) {
      box.push(eye);
      if (screen) box.push(screen);
    }
    const rings: { role: string; path: Point3[] }[] = [];
    if (spaces && p.kind === 'caster' && p.face === 'base' && p.projection) {
      const { pivot, wheel, pedal, access } = casterSweep(p);
      const d = p.projection / 2;
      if (pivot)
        for (const [role, r] of [
          ['wheel', wheel],
          ['brake', pedal],
          ['access', access],
        ] as const) {
          if (!r) continue;
          const path = Array.from({ length: 48 }, (_, i) => {
            const a = (i * Math.PI) / 24;
            return geo.point(pivot.x + Math.cos(a) * r, pivot.y + Math.sin(a) * r, d);
          });
          box.push(...path);
          rings.push({ role, path });
        }
    }
    return [{ p, geo, anchor, cuts, zones, eye, rings }];
  });
  if (!items.length) return;
  function draw(
    project: Project,
    behindShell?: DocumentFragment,
    behindDeck?: DocumentFragment,
    solidShell?: DocumentFragment,
  ) {
    const layer = el('g', { 'data-accessories': active ? 'edit' : 'view' });
    // From above, an installed bottom panel occludes the rear wheels.
    // Keep the inspection and Parts overlays available for selecting hardware.
    const under = behindShell && !inspect ? el('g', { 'data-accessories': 'view' }) : undefined;
    // The projecting deck covers the front panel, and the driver seat covers floor pedals.
    // Keep Parts and interior inspection in the foreground.
    const front =
      behindDeck && !active && !inside ? el('g', { 'data-accessories': 'view' }) : undefined;
    layer.append(materials());
    const rows = items.map((row) => ({ ...row, origin: project(row.anchor) }));
    for (const { p, geo, origin, cuts, zones, eye, rings } of rows.sort(
      (a, b) => a.origin.z - b.origin.z,
    )) {
      const chosen = p.id === selected;
      const side = p.face === 'left' || p.face === 'right';
      const reverse =
        p.face !== 'floor' && project(geo.point(0, 0, 1)).z < origin.z + (side ? 1e-7 : -1e-7);
      // The back face is opaque in solid views. Parts and Cutaway keep
      // hidden hardware inspectable regardless of the camera direction.
      if (!active && !inside && reverse && (p.face === 'back' || p.face === 'front')) continue;
      const title = caption(p);
      const g = el('g', {
        'data-accessory': p.id,
        'data-kind': p.kind,
        'data-face': p.face,
        'data-lighting': p.lighting,
        'data-selected': chosen,
        'data-reverse': reverse || p.face === 'inside' || (p.kind === 'pedal' && !!behindShell),
        'aria-label': title,
        role: 'group',
        color: p.color,
      });
      g.append(el('title', {}, title));
      for (const zone of zones) {
        const outline = wire(zone.points.map(project));
        outline.setAttribute('data-part-space', zone.role);
        g.append(outline);
      }
      if (eye) {
        const pt = project(eye);
        const sight = el('g', { 'data-part-space': 'sightline' });
        if (screen)
          sight.append(
            el('line', { x1: pt.x, y1: pt.y, x2: project(screen).x, y2: project(screen).y }),
          );
        sight.append(el('circle', { cx: pt.x, cy: pt.y, r: 3 }));
        g.append(sight);
      }
      if (geo.footprint.length) {
        g.append(solid(p, geo, project));
        if (inspect && geo.inside.length) {
          const body = wire(geo.inside.map(project));
          body.setAttribute('data-part-role', 'inside');
          g.append(body);
        }
        const corners = geo.footprint.map(project);
        const boundary = el('polygon', { 'data-part-role': 'footprint', points: points(corners) });
        g.append(boundary);
        if (chosen) {
          const marks = el('g', { 'data-part-role': 'selection' });
          for (const { x, y } of corners) marks.append(rect(x - 2, y - 2, 4, 4, 'var(--ink)', 0.6));
          g.append(marks);
        }
      } else {
        const anchor = el('g', {
          'data-part-role': 'anchor',
          transform: 'translate(' + origin.x + ' ' + origin.y + ')',
        });
        anchor.append(el('path', { d: 'M0-6L6 0 0 6-6 0Z' }));
        g.append(anchor);
      }
      for (const { role, path } of rings)
        g.append(el('polygon', { 'data-part-space': role, points: points(path.map(project)) }));
      for (const { cut, corners } of cuts) g.append(machined(cut, corners.map(project)));
      if (active)
        g.append(
          el('circle', {
            'data-part-role': 'hit',
            cx: origin.x,
            cy: origin.y,
            r: 7,
            fill: 'transparent',
          }),
        );
      // Floor pedals and far-side fittings can project beyond the cabinet.
      // Place them behind its opaque panels instead of dropping them entirely.
      if (solidShell && ((p.kind === 'pedal' && (under || !front)) || (reverse && side)))
        solidShell.prepend(g);
      else if (solidShell && p.face === 'display') {
        const display = solidShell.querySelector('[data-cab-face="display"],[data-equipment]');
        if (reverse || !display) solidShell.prepend(g);
        else display.after(g);
      } else if (under && p.face === 'base' && (p.kind === 'caster' || p.kind === 'foot'))
        under.append(g);
      else if (front && (p.face === 'front' || p.kind === 'pedal')) front.append(g);
      else layer.append(g);
    }
    if (under?.childElementCount) behindShell?.prepend(under);
    if (front?.childElementCount && behindDeck) {
      // Attach the solid door to its own lower front panel. A projecting
      // fascia, side sheet or deck drawn after that panel can occlude it.
      const panel = behindDeck.querySelector('[data-cab-face="front"]:not([data-front-return])');
      if (panel) panel.after(front);
      else behindDeck.append(front);
    }
    return layer;
  }
  return { box, draw };
}
