import { accessoryGeometry, activeScreen, floorLevel } from './accessory-geometry.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { el } from './dom.mjs';
import { rectangle, toAssembly, type Point3 } from './enclosure-geometry.mjs';
import { boxPoints } from './equipment-geometry.mjs';
import { previewOffset } from './equipment-model.mjs';
import { fitMount, transform } from './mount-fit.mjs';
import { prism } from './mount-view.mjs';
import { panelSurface } from './panel-surface.mjs';
import { stationScene } from './station-geometry.mjs';
import type { Face } from './surface-model.mjs';
import type { Design } from '../model.mjs';

type Project = (point: Point3) => Point3;
type Frame = (x: number, y: number, height: number) => Point3;
const dark = '#10141c';
const steel = '#a5b2bf';
const radians = Math.PI / 180;

// The gallery can host dozens of instances, including two of the same cabinet.
let sequence = 0;
function lighting(svg: SVGSVGElement, prefix: string) {
  const defs = el('defs');
  svg.append(defs);
  function wash(name: string, start: string, end: string, peak: string) {
    const id = prefix + name;
    const g = el('linearGradient', { id, x2: 0.4, y2: 1 });
    for (const [offset, color] of [
      [0, start],
      [0.43, peak],
      [1, end],
    ] as const) {
      g.append(el('stop', { offset, 'stop-color': color }));
    }
    defs.append(g);
    return 'url(#' + id + ')';
  }
  return {
    lacquer: wash('finish', '#ffffff40', '#000a1e80', '#ffffff03'),
    glass: wash('glass', '#466177', '#111929', '#192d41'),
    sign: wash('sign', '#00061a50', '#00061a45', '#ffffff52'),
  };
}

function polygon(points: Point3[], fill: string, stroke = 'none', weight = 0.12) {
  return el('polygon', {
    points: points.map(({ x, y }) => x + ',' + y).join(' '),
    fill,
    stroke,
    'stroke-width': weight,
    'stroke-linejoin': 'round',
  });
}

// A face's local horizontal and vertical axes are the first and last edges.
function faceMatrix(quad: Point3[]) {
  const [p, x, , y] = quad;
  if (!p || !x || !y) return;
  return 'matrix(' + [x.x - p.x, x.y - p.y, y.x - p.x, y.y - p.y, p.x, p.y].join(' ') + ')';
}

function door(c: Cabinet, layer: SVGGElement, project: Project, compact: boolean) {
  for (const part of c.accessories ?? []) {
    if (part.kind !== 'coin' && part.kind !== 'replica') continue;
    const geom = accessoryGeometry(c, part);
    if (!geom) continue;
    const face = (geom.outside.length ? geom.outside.slice(0, 4) : geom.footprint).map(project);
    const matrix = faceMatrix(face);
    if (!matrix) continue;
    const g = el('g', { transform: matrix, 'data-legend-part': part.kind });
    g.append(
      el('rect', {
        width: 1,
        height: 1,
        rx: 0.055,
        fill: dark,
        stroke: '#818791',
        'stroke-width': 0.014,
      }),
      el('rect', { x: 0.06, y: 0.05, width: 0.88, height: 0.9, rx: 0.035, fill: part.color }),
      el('rect', { x: 0.09, y: 0.52, width: 0.82, height: 0.39, rx: 0.02, fill: '#171a22' }),
    );
    const count = part.mechanisms ?? 0;
    for (let i = 0; i < count; i++) {
      const x = (i + 1) / (count + 1);
      g.append(
        el('rect', { x: x - 0.092, y: 0.113, width: 0.184, height: 0.3, rx: 0.027, fill: dark }),
        el('rect', { x: x - 0.066, y: 0.147, width: 0.132, height: 0.093, fill: '#ff6242' }),
      );
      if (!compact)
        g.append(
          el('path', { d: 'M' + (x - 0.037) + ' 0.34h0.074', stroke: steel, 'stroke-width': 0.02 }),
        );
    }
    if (!compact) g.append(el('circle', { cx: 0.5, cy: 0.63, r: 0.034, fill: steel }));
    layer.append(g);
  }
}

// Paint the wheels before the body so the far axle cannot show through a closed side.
function wheels(c: Cabinet, project: Project, svg: SVGSVGElement) {
  const items = (c.accessories ?? []).flatMap((p) => {
    if (p.kind !== 'caster' || !p.projection || !p.width) return [];
    const g = accessoryGeometry(c, p);
    if (!g) return [];
    const radius = Math.min(p.width * 0.46, p.projection * 0.37);
    return [
      {
        p,
        radius,
        hub: project(g.point(0, 0, p.projection - radius)),
        plate: project(g.point(0, 0)),
      },
    ];
  });
  for (const { p, radius: r, hub, plate } of items.sort((a, b) => a.hub.z - b.hub.z)) {
    const wheel = el('g', { 'data-legend-part': 'caster', 'data-brake': p.brake ?? 'unknown' });
    wheel.append(
      el('circle', { cx: hub.x, cy: hub.y, r, fill: dark }),
      el('line', {
        x1: plate.x,
        y1: plate.y,
        x2: hub.x,
        y2: hub.y,
        stroke: steel,
        'stroke-width': r,
        'stroke-linecap': 'round',
      }),
      el('circle', { cx: hub.x, cy: hub.y, r: r * 0.23, fill: '#363945' }),
    );
    if (p.brake === 'total')
      wheel.append(
        el('rect', {
          x: hub.x - r,
          y: hub.y - r * 0.85,
          width: r,
          height: r * 0.29,
          fill: '#e57d47',
        }),
      );
    svg.append(wheel);
  }
}

function stations(c: Cabinet, project: Project, layer: SVGGElement, compact: boolean) {
  const deck = stationScene(c);
  if (!deck) return;
  const finish = c.surfaces?.faces.deck.color ?? dark;
  const top = deck.top.map(project);
  if (c.players?.mode === 'removable') {
    const base = deck.bottom.map(project);
    layer.append(prism([...top, ...base], 'Removable deck', 'deck', 'deck', finish).group);
  }
  layer.append(polygon(top, finish, '#ffffff42'));
  const controls = deck.controls.map(({ control, at }) => ({
    q: control,
    p: project(at(0, 0)),
    at,
  }));
  for (const { q, p, at } of controls.sort((a, b) => a.p.z - b.p.z)) {
    if (!q.diameter) continue;
    const g = el('g', { 'data-legend-control': q.kind });
    const r = q.diameter * 0.5,
      h = q.height ?? 0;
    const angle = project(at(0, 0, 1)).z - p.z;
    const base = { cx: p.x, cy: p.y, rx: r, ry: r * Math.abs(angle) };
    g.append(el('ellipse', { ...base, fill: dark, stroke: '#ffffff66', 'stroke-width': 0.085 }));
    if (q.kind === 'stick' || q.kind === 'trackball') {
      const size = q.kind === 'stick' ? Math.min(r, 0.69) : r * 0.91;
      const center = project(at(0, 0, Math.max(0, h - size)));
      if (q.kind === 'stick')
        g.append(
          el('line', {
            x1: p.x,
            y1: p.y,
            x2: center.x,
            y2: center.y,
            stroke: steel,
            'stroke-width': 0.37,
          }),
        );
      g.append(
        el('circle', {
          cx: center.x,
          cy: center.y,
          r: size,
          fill: q.color,
          stroke: dark,
          'stroke-width': 0.1,
        }),
        el('circle', {
          cx: center.x - size * 0.29,
          cy: center.y - size * 0.39,
          r: size * 0.23,
          fill: '#ffffffb0',
        }),
      );
    } else {
      const cap = project(at(0, 0, h));
      g.append(el('ellipse', { ...base, cx: cap.x, cy: cap.y, rx: r * 0.88, fill: q.color }));
      if (!compact)
        g.append(
          el('ellipse', {
            cx: cap.x,
            cy: cap.y - r * 0.15,
            rx: r * 0.64,
            ry: 0.07,
            fill: '#ffffff7a',
          }),
        );
    }
    layer.append(g);
  }
}

// Use the editor's panel, artwork and raised controls for a substituted controller or dock.
// Its fixed-size lighting strokes use ten drawing units per inch.
function panels(c: Cabinet, project: Project, layer: SVGGElement, prefix: string, pitch: number) {
  const panel = (design: Design, map: Frame, finish: number, id: string) => {
    const { width, depth, thickness, trim } = design.panel;
    const slab = [finish, finish - thickness].flatMap((z) =>
      rectangle(width, depth).map(({ x, y }) => project(map(x, y, z))),
    );
    const g = el('g', { transform: 'scale(0.1)', 'data-legend-panel': id });
    const edge = prism(slab, 'Control panel', 'panel', id, design.panel.color).group;
    edge.setAttribute('fill', trim);
    layer.append(edge);
    panelSurface(design, finish, prefix + id + '-').paint(
      g,
      (x, y, h) => {
        const p = project(map(x, y, h));
        return { x: p.x * 10, y: p.y * 10, z: p.z * 10 };
      },
      10,
    );
    layer.append(g);
  };
  const { width, left, right, rearY, rear } = c.shell;
  if (c.mount) {
    const fit = fitMount(c.shell, c.mount, c.equipment);
    if (!fit) return;
    const items = fit.items.map((item, i) => ({ item, i, z: project(item.origin).z }));
    for (const { item, i } of items.sort((a, b) => a.z - b.z)) {
      const frame = item.assembly.geometry.frame;
      if (!frame) continue;
      const design = item.e.source.design;
      for (const solid of item.solids)
        if (solid.kind === 'case')
          layer.append(
            prism(solid.points.map(project), solid.label, solid.kind, solid.id, '#353b47').group,
          );
      panel(
        design,
        (x, y, h) => transform(item.origin, fit.angle, toAssembly(frame, { x, y, belowTop: -h })),
        item.finish,
        'dock-' + i,
      );
    }
  } else if (
    c.source &&
    width &&
    left !== null &&
    right !== null &&
    rearY !== null &&
    rear !== null
  ) {
    const design = c.source.design;
    const origin = {
      x: previewOffset(c, width, left, right, design.panel.width),
      y: rearY,
      z: rear,
    };
    panel(
      design,
      (x, y, z) => transform(origin, pitch, { x, y, z }),
      design.panel.thickness,
      'controller',
    );
  }
}

function screen(c: Cabinet, layer: SVGElement, project: Project, glass: string, forward: boolean) {
  const d = c.equipment?.display;
  const housing = d && boxPoints(d.body);
  const active = activeScreen(c);
  if (!housing || !active) return;
  const box = prism(housing.map(project), 'Display', 'display', 'display', '#0d1117').group;
  box.setAttribute('fill', '#292e37');
  layer.append(box);
  if (!forward) return;
  const points = active.corners(0).map(project);
  const matrix = faceMatrix(points);
  if (!matrix) return;
  layer.append(
    polygon(points, glass, '#82919b', 0.12),
    el('path', { transform: matrix, d: 'M0 0H.61L0 .85Z M.68 0H.72L0 1V.95Z', fill: '#d2f2ff1a' }),
  );
}

// Orthographic orbit around the shell, with the same +Y player edge as the editor.
// Only the near side is opaque over the deck. Within the front, paint the lower
// door, recessed glass, ledge and projecting marquee in physical overlap order.
export function legendPreview(c: Cabinet, yaw: number, compact = false): SVGSVGElement {
  const { width, height, depth, profile, pitch } = inspectShell(c.shell);
  const svg = el('svg', {
    width: '100%',
    height: '100%',
    'aria-hidden': true,
    focusable: false,
    'data-yaw': yaw,
  });
  if (!width || !height || !depth || pitch === null) return svg;
  const prefix = 'legend-' + ++sequence + '-';
  const wash = lighting(svg, prefix);
  const a = yaw * radians,
    b = 19 * radians;
  const ca = Math.cos(a),
    sa = Math.sin(a),
    cb = Math.cos(b),
    sb = Math.sin(b);
  const project: Project = ({ x, y, z }) => {
    const d = x * sa + y * ca;
    return { x: x * ca - y * sa, y: d * sb - z * cb, z: d * cb + z * sb };
  };
  const side = (x: number) => profile.map((p) => project({ x, ...p }));
  const left = side(0),
    right = side(width);
  const { lift } = floorLevel(c);
  const floor = rectangle(width, c.shell.base ?? depth).map((p) => project({ ...p, z: -lift }));
  const display = c.equipment?.display;
  const housing = display ? boxPoints(display.body) : null;
  const detached = (display?.body.z ?? 0) > height;
  const bounds = [...left, ...right, ...floor, ...(housing ?? []).map(project)];
  if (c.source && !c.mount) {
    const { panel } = c.source.design;
    const y = c.shell.rearY ?? 0,
      z = c.shell.rear ?? 0;
    const x = previewOffset(c, width, c.shell.left ?? 0, c.shell.right ?? 0, panel.width);
    for (const u of [0, panel.width])
      for (const v of [0, panel.depth])
        bounds.push(project(transform({ x, y, z }, pitch, { x: u, y: v, z: panel.thickness })));
  }
  const xs = bounds.map((p) => p.x),
    ys = bounds.map((p) => p.y);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const pad = compact ? 1.5 : 2;
  svg.setAttribute(
    'viewBox',
    [
      minX - pad,
      minY - pad,
      Math.max(...xs) - minX + 2 * pad,
      Math.max(...ys) - minY + 2 * pad,
    ].join(' '),
  );

  // Contact patch follows the footprint even if the control ledge projects.
  svg.append(polygon(floor, '#07112545', '#07112510', 1.5));
  wheels(c, project, svg);
  if (detached) screen(c, svg, project, wash.glass, ca > 0);

  const color = (key: Face) =>
    c.surfaces?.faces[key].color ?? (key === 'marquee' ? '#20c7bc' : '#303642');
  const accent = color('marquee');
  const spans =
    ca >= 0 &&
    (c.source?.design.panel.width ?? 0) > width - (c.shell.left ?? 0) - (c.shell.right ?? 0);
  const face = (key: Face, j: number) => {
    const u = left[j],
      v = right[j],
      w = right.at(j - 1),
      t = left.at(j - 1);
    if (!u || !v || !w || !t) return;
    const area = (v.x - u.x) * (t.y - u.y) - (v.y - u.y) * (t.x - u.x);
    if (area <= 1e-7) return;
    const quad = [u, v, w, t];
    const g = el('g', { 'data-legend-face': key, fill: dark });
    const fill = key === 'front' && j > 2 ? color('deck') : color(key);
    g.append(
      polygon(quad, fill, dark),
      polygon(quad, key === 'marquee' ? wash.sign : wash.lacquer),
    );
    if (key === 'front' && j === 2) door(c, g, project, compact);
    if (key === 'display' && !detached) screen(c, g, project, wash.glass, true);
    if (key === 'deck') {
      stations(c, project, g, compact);
      if (!spans) panels(c, project, g, prefix, pitch);
    }
    const matrix = faceMatrix(quad);
    if (key === 'marquee' && matrix) {
      g.append(
        el('path', { transform: matrix, d: 'M0 0H1V.09H0ZM0 1H1V.91H0Z', fill: dark }),
        el('path', {
          transform: matrix,
          d: 'M0 .1H.42L.27 .9H0ZM.48 .1H.53L.38 .9H.33Z',
          fill: '#ffffff30',
        }),
      );
    }
    if (matrix) {
      // Project both stock edges onto the actual face instead of a fixed screen-space rim.
      const l = (c.shell.left ?? 0) / width;
      const r = (c.shell.right ?? 0) / width;
      g.append(
        el('path', {
          transform: matrix,
          d: 'M0 0h' + l + 'V1H0Z M1 0h-' + r + 'V1H1Z',
          fill: accent,
          opacity: 0.78,
        }),
      );
    }
    svg.append(g);
  };
  const deck = profile.length - 5;
  for (let j = 2; j < deck; j++) face('front', j);
  face('display', deck + 1);
  face('deck', deck);
  face('underside', deck + 2);
  face('marquee', deck + 3);
  face('back', 0);
  face('top', deck + 4);

  if (Math.abs(sa) > 1e-7) {
    const key = sa > 0 ? 'right' : 'left',
      sheet = sa > 0 ? right : left;
    const g = el('g', { 'data-legend-face': key });
    g.append(polygon(sheet, color(key), dark, 0.45), polygon(sheet, wash.lacquer, accent, 0.19));
    svg.append(g);
  }
  if (spans) {
    const cover = el('g');
    panels(c, project, cover, prefix, pitch);
    svg.append(cover);
  }
  return svg;
}
