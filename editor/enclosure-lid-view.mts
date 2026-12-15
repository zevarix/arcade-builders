import { el } from './dom.mjs';
import { bodyPoints, rectangle, toAssembly } from './enclosure-geometry.mjs';
import type { EnclosureGeometry, Point3 } from './enclosure-geometry.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';
import { volumeCorners } from './enclosure-installed.mjs';
import type { InstalledPlan } from './enclosure-installed.mjs';
import { positioned } from './enclosure-service.mjs';
import type { ServiceReport } from './enclosure-service.mjs';

interface Solid {
  id: string;
  label: string;
  points: Point3[];
  kind: 'panel' | 'case' | 'occupied' | 'required-empty';
  moving: boolean;
}
const faces = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];
function vertex(points: Point3[], index: number) {
  const p = points[index];
  if (!p) throw Error('Missing enclosure corner.');
  return p;
}
function scene(
  doc: EnclosureDocument,
  g: EnclosureGeometry,
  installation: InstalledPlan | null,
  report: ServiceReport | null,
) {
  const { panel, parts } = doc.source.design;
  const { frame, slab } = g;
  const motion = slab ? report?.effective : null;
  const local = (x: number, y: number, belowTop: number) =>
    frame ? toAssembly(frame, { x, y, belowTop }) : { x, y, z: -belowTop };
  const points = slab
    ? [...slab.top, ...slab.underside]
    : [0, panel.thickness].flatMap((z) =>
        rectangle(panel.width, panel.depth).map((p) => local(p.x, p.y, z)),
      );
  const solids: Solid[] = [
    { id: '@panel', label: 'Reference slab', points, kind: 'panel', moving: true },
  ];
  if (frame && doc.body.kind === 'rectangular')
    solids.push({
      id: '@case',
      label: 'Case exterior',
      points: bodyPoints(doc.body),
      kind: 'case',
      moving: false,
    });
  const moving = new Set(report?.paths.map((p) => p.id));
  let missing = 0;
  for (const v of installation?.volumes ?? []) {
    if (v.state === 'absent') continue;
    const corners = frame && v.state === 'measured' ? volumeCorners(v.geometry, frame) : null;
    if (!corners) {
      missing++;
      continue;
    }
    // volumeCorners iterates X, Y and Z. Join each Z face in perimeter order.
    solids.push({
      id: v.id,
      label: v.label,
      moving: moving.has(v.id),
      kind: v.purpose,
      points: [0, 4, 6, 2, 1, 5, 7, 3].map((i) => vertex(corners, i)),
    });
  }
  const controls = parts.map((part) => {
    const radius = (part.hole ?? 0) / 2;
    return {
      center: local(part.x, part.y, 0),
      ring: radius
        ? Array.from({ length: 24 }, (_, i) => {
            const angle = (i * Math.PI) / 12;
            return local(part.x + Math.cos(angle) * radius, part.y + Math.sin(angle) * radius, 0);
          })
        : [],
    };
  });
  // Fit the entire continuous path once. Opening the lid never moves the camera.
  const limits = solids.flatMap((s) => s.points);
  if (motion)
    for (const path of report?.paths ?? [])
      if (path.swept) limits.push(path.swept.min, path.swept.max);
  function range(axis: keyof Point3) {
    const values = limits.map((p) => p[axis]);
    return [Math.min(...values), Math.max(...values)];
  }
  const corners = range('x').flatMap((x) =>
    range('y').flatMap((y) => range('z').map((z) => ({ x, y, z }))),
  );
  function draw(
    svg: SVGSVGElement,
    yaw: number,
    pitch: number,
    t: number,
    highlight: ReadonlySet<string>,
  ) {
    const a = (yaw * Math.PI) / 180,
      b = (pitch * Math.PI) / 180;
    const sin = Math.sin(a),
      cos = Math.cos(a),
      up = Math.sin(b),
      front = Math.cos(b);
    function project(p: Point3, move = false) {
      const { x, y, z } = motion && move ? positioned(p, motion, t) : p;
      const d = x * sin + y * cos;
      return { x: x * cos - y * sin, y: d * up - z * front, z: d * front + z * up };
    }
    const bounds = corners.map((p) => project(p));
    const xs = bounds.map((p) => p.x),
      ys = bounds.map((p) => p.y);
    const left = Math.min(...xs),
      top = Math.min(...ys);
    const w = Math.max(...xs) - left,
      h = Math.max(...ys) - top;
    const scale = Math.min(446 / Math.max(w, 0.001), 252 / Math.max(h, 0.001));
    const px = (p: Point3) => 240 + (p.x - left - w / 2) * scale,
      py = (p: Point3) => 144 + (p.y - top - h / 2) * scale;
    const path = (vertices: Point3[]) =>
      'M' + vertices.map((p) => px(p).toFixed(3) + ' ' + py(p).toFixed(3)).join(' L') + ' Z';
    const layers = solids.flatMap((solid) => {
      const vertices = solid.points.map((p) => project(p, solid.moving));
      return faces.map((indices, side) => {
        const pts = indices.map((i) => vertex(vertices, i));
        return { solid, side, pts, depth: pts.reduce((sum, p) => sum + p.z, 0) / 4 };
      });
    });
    const fragment = document.createDocumentFragment();
    for (const { solid, side, pts } of layers.sort((l, r) => l.depth - r.depth)) {
      const face = el('path', {
        d: path(pts),
        'data-lid-solid': solid.id,
        'data-kind': solid.kind,
        'data-face': side === 0 ? 'top' : side === 1 ? 'bottom' : 'side',
      });
      face.append(el('title', {}, solid.label));
      fragment.append(face);
      if (solid.kind === 'panel' && side === 0) {
        for (const { center, ring } of controls) {
          const p = project(center, true);
          if (ring.length)
            fragment.append(
              el('path', { d: path(ring.map((v) => project(v, true))), class: 'lid-ring' }),
            );
          fragment.append(el('circle', { cx: px(p), cy: py(p), r: 1.7, fill: 'var(--ink)' }));
        }
      }
    }
    if (motion?.kind === 'hinge' && frame) {
      const start = project({ x: frame.origin.x, y: motion.pivotY, z: motion.pivotZ });
      const end = project({ x: frame.origin.x + panel.width, y: motion.pivotY, z: motion.pivotZ });
      fragment.append(
        el('line', {
          x1: px(start),
          y1: py(start),
          x2: px(end),
          y2: py(end),
          stroke: 'var(--ink)',
          'stroke-width': 2,
          'stroke-dasharray': '6 4',
        }),
      );
    }
    // Keep the selected pair visible through the slab from any camera angle.
    for (const { solid, pts } of layers) {
      if (highlight.has(solid.id))
        fragment.append(
          el('path', { d: path(pts), class: 'lid-highlight', 'data-lid-highlight': solid.id }),
        );
    }
    svg.replaceChildren(fragment);
  }
  let hint = 'Drag to rotate or use the sliders. Dashed boxes mark clearance space.';
  if (!frame)
    hint =
      'Panel only. Drag to rotate. Choose top access and measure panel placement to see lid travel.';
  else if (!report?.plan.motion) hint += ' Enter lid travel to move the top.';
  else if (!motion) hint += ' Measure the stop and keep the opening within its limit.';
  if (missing) hint += ' Items without a projected position · ' + missing + '.';
  return { draw, motion, hint };
}

export function createLidView(unit: 'mm' | 'in') {
  const root = document.createElement('section');
  root.className = 'enclosure-fields lid-view';
  const title = document.createElement('h2');
  title.textContent = '3D enclosure';
  title.tabIndex = -1;
  const svg = el('svg', {
    viewBox: '0 0 480 288',
    role: 'img',
    'aria-label': 'Rotatable enclosure reference with control centers',
    id: 'enclosure-lid-model',
  });
  const hint = document.createElement('p');
  hint.className = 'group-hint';
  const highlight = new Set<string>();
  const selection = document.createElement('p');
  selection.className = 'group-hint lid-selection';
  function clearSelection() {
    highlight.clear();
    selection.textContent = '';
    selection.hidden = true;
  }
  const settings = document.createElement('div');
  settings.className = 'fields';
  const actions = document.createElement('div');
  actions.className = 'actions';
  const readout = document.createElement('strong');
  readout.id = 'enclosure-lid-readout';
  root.append(title, svg, hint, selection, settings, readout, actions);
  function slider(key: string, name: string, minimum: number, maximum: number, initial: number) {
    const label = document.createElement('label'),
      input = document.createElement('input');
    input.type = 'range';
    input.id = 'enclosure-lid-' + key;
    input.min = String(minimum);
    input.max = String(maximum);
    input.value = String(initial);
    input.addEventListener('input', () => {
      if (key === 'position') clearSelection();
      draw();
    });
    if (key === 'position') label.className = 'wide';
    label.append(name, input);
    settings.append(label);
    return input;
  }
  const orbit = slider('orbit', 'Rotate', -180, 180, 28);
  const tilt = slider('tilt', 'Tilt', -85, 85, 28);
  const position = slider('position', 'Lid travel', 0, 100, 0);
  function button(key: string, label: string, action: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'enclosure-lid-' + key;
    b.textContent = label;
    b.addEventListener('click', () => {
      clearSelection();
      action();
      draw();
    });
    actions.append(b);
    return b;
  }
  const close = button('close', 'Close lid', () => {
    position.value = '0';
  });
  const open = button('open', 'Open lid', () => {
    position.value = '100';
  });
  button('reset', 'Reset view', () => {
    orbit.value = '28';
    tilt.value = '28';
  });
  let target = 'access';
  const setup = button('setup', 'Set up lid', () =>
    document.getElementById('enclosure-' + target)?.focus(),
  );
  let current: ReturnType<typeof scene> | null = null;
  function draw() {
    if (!current) return;
    const { motion } = current;
    const t = position.valueAsNumber / 100;
    const angle = (n: number) => Number(n.toPrecision(6)) + '°';
    const distance = (n: number) =>
      Number((n * t * (unit === 'mm' ? 25.4 : 1)).toPrecision(6)) + ' ' + unit;
    orbit.setAttribute('aria-valuetext', angle(orbit.valueAsNumber));
    tilt.setAttribute('aria-valuetext', angle(tilt.valueAsNumber));
    readout.textContent = !motion
      ? 'Closed reference'
      : motion.kind === 'hinge'
        ? 'Lid · ' + angle(motion.openDegrees * t) + ' of ' + angle(motion.openDegrees)
        : 'Removal · X ' +
          distance(motion.dx) +
          ' · Y ' +
          distance(motion.dy) +
          ' · Z ' +
          distance(motion.dz);
    position.setAttribute('aria-valuetext', readout.textContent);
    current.draw(svg, orbit.valueAsNumber, tilt.valueAsNumber, t, highlight);
  }
  let drag: { id: number; x: number; y: number; yaw: number; pitch: number } | null = null;
  svg.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    svg.setPointerCapture(e.pointerId);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      yaw: orbit.valueAsNumber,
      pitch: tilt.valueAsNumber,
    };
  });
  svg.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag?.id) return;
    const yaw = drag.yaw + Math.round((drag.x - e.clientX) * 0.8);
    orbit.value = String((((yaw % 360) + 540) % 360) - 180);
    tilt.value = String(drag.pitch + Math.round((e.clientY - drag.y) * 0.6));
    draw();
  });
  svg.addEventListener('lostpointercapture', () => {
    drag = null;
  });
  function focus() {
    title.focus();
    root.scrollIntoView({ block: 'start' });
  }
  return {
    root,
    focus,
    inspect(first: string, second: string, at: number, label: string) {
      if (!current?.motion) return;
      clearSelection();
      highlight.add(first);
      highlight.add(second);
      selection.textContent = 'Highlighted · ' + label;
      selection.hidden = false;
      position.value = String(Math.round(at * 100));
      draw();
      focus();
    },
    render(
      doc: EnclosureDocument,
      g: EnclosureGeometry,
      installation: InstalledPlan | null,
      report: ServiceReport | null,
    ) {
      clearSelection();
      target =
        doc.accessStrategy !== 'hinged-top' && doc.accessStrategy !== 'removable-top'
          ? 'access'
          : !doc.pose
            ? 'pose-kind'
            : report?.plan.motion?.kind === 'hinge'
              ? 'service-stopDegrees'
              : 'service-motion';
      current = scene(doc, g, installation, report);
      setup.hidden = !!current.motion;
      hint.textContent = current.hint;
      position.value = '0';
      position.disabled = close.disabled = open.disabled = !current.motion;
      draw();
    },
  };
}
