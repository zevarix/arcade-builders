import { el, readout, shown, units } from './dom.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { sourceOf } from './dock-model.mjs';
import { createPanelFrame } from './enclosure-geometry.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { outlineOrigin } from './outline-solids.mjs';
import { stationScene } from './station-geometry.mjs';
import { Geo, type Anchor } from './outline-math.mjs';
import { active, distance, primary, tip, type Point, type Snapshot } from './outline-ui-model.mjs';

export interface Guide {
  x?: number;
  y?: number;
}
export interface Overlay {
  guides: boolean;
  controls: boolean;
  hover: Point | null;
  alignment: Guide;
  measure: Point[];
}
interface View {
  scale: number;
  fit: number;
  tx: number;
  ty: number;
  sign: number;
}
const line = (a: Point, b: Point, cls: string) =>
  el('line', { x1: a.x, x2: b.x, y1: a.y, y2: b.y, class: cls });
const circle = (p: Point, r: number, cls: string) =>
  el('circle', { cx: p.x, cy: p.y, r, class: cls });
const outline = (ps: Anchor[], cls: string) =>
  el('path', { d: Geo.path(ps), class: cls, 'vector-effect': 'non-scaling-stroke' });
export const size = (n: number) => shown(n) + ' ' + units();
function grid(w: number, h: number, v: View) {
  const plot = el('g', { 'pointer-events': 'none' });
  const s = v.scale * (units() === 'mm' ? 1 / 25.4 : 1);
  let step = 1;
  while (s * step < 11) step *= 2;
  while (s * step > 27) step /= 2;
  const dots = s * step;
  const pat = el('pattern', {
    id: 'outline-grid',
    x: v.tx,
    y: v.ty,
    width: dots,
    height: dots,
    patternUnits: 'userSpaceOnUse',
  });
  pat.append(el('circle', { cx: 1, cy: 1, r: 0.85, fill: 'var(--line-2)' }));
  const defs = el('defs');
  defs.append(pat);
  plot.append(
    defs,
    el('rect', { width: w, height: h, fill: 'url(#outline-grid)' }),
    line({ x: v.tx, y: 0 }, { x: v.tx, y: h }, 'ol-axis'),
    line({ x: 0, y: v.ty }, { x: w, y: v.ty }, 'ol-axis'),
  );
  return plot;
}
function draftPath(points: Anchor[]) {
  let d = '';
  for (const [i, p] of points.entries()) {
    const prev = points[i - 1];
    if (!prev) d += 'M';
    else if (prev.o || p.i) {
      const a = tip(prev, 'o'),
        b = tip(p, 'i');
      d += 'C' + a.x + ' ' + a.y + ' ' + b.x + ' ' + b.y + ' ';
    } else d += 'L';
    d += p.x + ' ' + p.y;
  }
  return d;
}
function hardware(c: Cabinet) {
  const drawing = el('g', { class: 'ol-hardware' });
  const mount = c.mount;
  function component(x: number, y: number, d: number, color: string, cosine = 1) {
    drawing.append(
      el('ellipse', {
        cx: x,
        cy: y,
        rx: d / 2,
        ry: (d * cosine) / 2,
        fill: color,
        stroke: 'var(--ink)',
        'stroke-width': 0.07,
      }),
    );
  }
  function casePlan(e: MeasuredEnclosure, x: number, y: number) {
    const { body, pose, source } = e;
    if (body.kind === 'rectangular')
      drawing.append(el('rect', { x, y, width: body.width, height: body.depth, class: 'ol-case' }));
    if (!pose) return;
    const { design } = source,
      { panel } = design;
    const f = createPanelFrame(panel.depth, pose);
    const group = el('g', {
      transform: 'translate(' + (x + pose.x) + ' ' + (y + pose.y) + ') scale(1 ' + f.cosine + ')',
    });
    group.append(
      el('rect', {
        width: panel.width,
        height: panel.depth,
        rx: panel.radius,
        fill: panel.color,
        stroke: panel.trim,
        'stroke-width': 0.1,
      }),
    );
    drawing.append(group);
    for (const p of design.parts)
      component(x + pose.x + p.x, y + pose.y + p.y * f.cosine, p.diameter, p.color, f.cosine);
  }
  const origin = outlineOrigin(c);
  if (mount && origin) {
    const src = mount.source,
      x = mount.at.x - origin.x,
      y = mount.at.y - origin.y;
    if (src.kind === 'arcade-builders-dock') {
      const r = src.receiver;
      if (r.width && r.depth)
        drawing.append(el('rect', { x, y, width: r.width, height: r.depth, class: 'ol-case' }));
      for (const slot of src.slots) casePlan(sourceOf(src, slot), x + slot.at.x, y + slot.at.y);
    } else casePlan(src, x, y);
  }
  if (!mount && c.source && c.surfaces?.preview) {
    const panel = c.source.design.panel;
    for (const p of c.source.design.parts)
      component(p.x - panel.width / 2, p.y, p.diameter, p.color);
  }
  const width = c.players?.width;
  if (!mount && width && c.shell.width && origin)
    for (const q of stationScene(c)?.controls ?? []) {
      const d = q.control.diameter;
      if (d)
        component(
          q.x - width / 2 + c.shell.width / 2 - origin.x,
          q.u - origin.y,
          d,
          q.control.color,
        );
    }
  return drawing;
}
const dim = (span: number, title: string) => {
  const group = el('g', { class: 'ol-dimension' });
  const h = span / 2;
  group.append(
    line({ x: -h, y: 0 }, { x: h, y: 0 }, 'ol-line'),
    el('text', { x: 0, y: -7 }, title),
  );
  for (const x of [-h, h]) group.append(line({ x, y: -4 }, { x, y: 4 }, 'ol-line'));
  return group;
};
function anchors(
  out: SVGGElement,
  points: Anchor[],
  ids: number[],
  draft: boolean,
  small: boolean,
) {
  const selected = ids.at(-1) ?? 0,
    p = points[selected];
  if (p)
    for (const arm of ['i', 'o'] as const) {
      const dot = tip(p, arm);
      if (distance(p, dot) < 0.001) continue;
      const h = circle(dot, small ? 12 : 9, 'ol-hit');
      h.setAttribute('data-arm', arm);
      out.append(line(p, dot, 'ol-arm'), circle(dot, 5, 'ol-tangent'), h);
    }
  const order = points.map((_, i) => i).filter((i) => i !== selected);
  if (p) order.push(selected);
  for (const index of order) {
    const q = points[index];
    if (!q) continue;
    const chosen = ids.includes(index),
      first = draft && index === 0;
    const g = el('g', { 'data-anchor': index, class: chosen ? 'ol-anchor chosen' : 'ol-anchor' });
    g.append(el('title', {}, 'Anchor ' + (index + 1)));
    if (first || index === selected) g.append(circle(q, 10, 'ol-ring'));
    g.append(
      el('rect', { x: q.x - 4.5, y: q.y - 4.5, width: 9, height: 9, rx: 1.4 }),
      circle(q, small ? 13 : 9, 'ol-hit'),
    );
    out.append(g);
  }
}
export class OutlineScene {
  readonly svg = el('svg', {
    id: 'outline-stage',
    tabindex: 0,
    role: 'img',
    'aria-label':
      'Editable outline. Select points in the inspector or on the drawing. Arrow keys move selected points.',
  });
  private view: View = { scale: 1, fit: 1, tx: 0, ty: 0, sign: 1 };
  private readonly references: Anchor[];
  private readonly hardware: SVGGElement;
  constructor(private readonly cabinet: Cabinet) {
    this.references = inspectShell(cabinet.shell).profile.map((p) => ({ x: p.y, y: p.z }));
    this.hardware = hardware(cabinet);
  }
  get scale() {
    return this.view.scale;
  }
  get zoom() {
    return Math.round((100 * this.view.scale) / this.view.fit);
  }
  screen = (p: Anchor): Anchor => {
    const v = this.view;
    const result: Anchor = { x: p.x * v.scale + v.tx, y: p.y * v.scale * v.sign + v.ty };
    for (const h of ['i', 'o'] as const)
      if (p[h]) result[h] = [p[h][0] * v.scale, p[h][1] * v.sign * v.scale];
    return result;
  };
  world = (p: Point): Point => {
    const v = this.view;
    return { x: (p.x - v.tx) / v.scale, y: ((p.y - v.ty) / v.scale) * v.sign };
  };
  local(e: MouseEvent): Point {
    const r = this.svg.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  pan(dx: number, dy: number) {
    this.view.tx += dx;
    this.view.ty += dy;
  }
  magnify(
    factor: number,
    point: Point = { x: this.svg.clientWidth / 2, y: this.svg.clientHeight / 2 },
  ) {
    const v = this.view;
    const s = Math.max(v.fit / 3, Math.min(v.fit * 20, v.scale * factor));
    v.tx = point.x + ((v.tx - point.x) * s) / v.scale;
    v.ty = point.y + ((v.ty - point.y) * s) / v.scale;
    v.scale = s;
  }
  fit(s: Snapshot) {
    const w = this.svg.clientWidth,
      h = this.svg.clientHeight;
    if (w < 1 || h < 1) return;
    const b = Geo.bounds(active(s)),
      sign = s.layer === 'side' ? -1 : 1;
    const scale = Math.min(
      Math.max(50, w - (w < 500 ? 80 : 144)) / Math.max(b.w, 0.1),
      Math.max(50, h - (h < 300 ? 86 : 124)) / Math.max(b.h, 0.1),
    );
    this.view = {
      scale,
      fit: scale,
      tx: w / 2 - (b.x + b.w / 2) * scale - 10,
      ty: h / 2 - (b.y + b.h / 2) * scale * sign + 5,
      sign,
    };
  }
  paint(s: Snapshot, { guides, controls, hover, measure, alignment }: Overlay) {
    const w = this.svg.clientWidth,
      h = this.svg.clientHeight,
      v = this.view;
    const ps = active(s),
      side = s.layer === 'side',
      b = Geo.bounds(ps);
    const overlay = grid(w, h, v),
      path = el('g', {
        transform:
          'translate(' + v.tx + ' ' + v.ty + ') scale(' + v.scale + ' ' + v.scale * v.sign + ')',
        'pointer-events': 'none',
      });
    const colored = outline(ps, 'ol-fill');
    path.append(colored);
    if (controls && !side) path.append(this.hardware);
    if (guides) {
      const ref = side ? this.references : s.geometry[s.layer === 'box' ? 'top' : 'box'];
      path.append(outline(ref, 'ol-reference'));
      const width = this.cabinet.shell.width;
      const origin = outlineOrigin(this.cabinet);
      if (!side && width && origin)
        for (const x of [-origin.x, width - origin.x]) {
          const px = this.screen({ x, y: 0 }).x;
          overlay.append(line({ x: px, y: 0 }, { x: px, y: h }, 'ol-shell'));
        }
    }
    const linework = el('g', { 'pointer-events': 'none' });
    if (alignment.x !== undefined) {
      const x = this.screen({ x: alignment.x, y: 0 }).x;
      linework.append(line({ x, y: 0 }, { x, y: h }, 'ol-guide'));
    }
    if (alignment.y !== undefined) {
      const y = this.screen({ x: 0, y: alignment.y }).y;
      linework.append(line({ x: 0, y }, { x: w, y }, 'ol-guide'));
    }
    path.append(outline(ps, s.draft ? 'ol-reference' : 'ol-perimeter'));
    const draft = s.draft;
    if (draft) {
      const d = draft.points;
      if (hover && d.length)
        path.append(
          el('path', {
            d: draftPath(d.slice(-1).concat(hover)),
            class: 'ol-guide',
            'vector-effect': 'non-scaling-stroke',
          }),
        );
      path.append(
        el('path', {
          d: draftPath(d),
          class: 'ol-perimeter',
          'vector-effect': 'non-scaling-stroke',
        }),
      );
    } else {
      const corner = this.screen({ x: b.x, y: side ? b.y + b.h : b.y }),
        width = b.w * v.scale,
        height = b.h * v.scale;
      const across = dim(width, size(b.w)),
        vertical = dim(height, size(b.h));
      across.setAttribute(
        'transform',
        'translate(' + (corner.x + width / 2) + ' ' + (corner.y - 15) + ')',
      );
      vertical.setAttribute(
        'transform',
        'translate(' +
          (corner.x + width + (w < 500 ? 13 : 24)) +
          ' ' +
          (corner.y + height / 2) +
          ') rotate(90)',
      );
      linework.append(across, vertical);
      if (!side)
        linework.append(
          el(
            'text',
            { x: corner.x + width / 2, y: corner.y + height + 25, class: 'ol-caption' },
            'PLAYER EDGE',
          ),
        );
    }
    const group = el('g');
    anchors(
      group,
      (draft?.points ?? ps).map(this.screen),
      draft ? [draft.points.length - 1] : s.selected,
      !!draft,
      w < 600,
    );
    if (hover && !draft) linework.append(circle(this.screen(hover), 7, 'ol-tangent'));
    const [start, end] = measure;
    if (start) {
      const a = this.screen(start);
      linework.append(circle(a, 4, 'ol-tangent'));
      if (end) {
        const z = this.screen(end);
        linework.append(
          line(a, z, 'ol-arm'),
          circle(z, 4, 'ol-tangent'),
          el(
            'text',
            { x: (z.x + a.x) / 2, y: (z.y + a.y) / 2 - 10, class: 'ol-caption' },
            size(distance(start, end)),
          ),
        );
      }
    }
    this.svg.replaceChildren(overlay, path, linework, group);
    this.svg.setAttribute(
      'aria-label',
      (side ? 'Cabinet side' : s.layer === 'box' ? 'Box footprint' : 'Top panel') +
        ' · ' +
        readout(ps.length) +
        ' anchors · ' +
        size(b.w) +
        ' × ' +
        size(b.h) +
        ' · Point ' +
        (primary(s) + 1) +
        ' selected. Arrow keys move the selection.',
    );
  }
}
