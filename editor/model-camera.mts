import { bindChoice } from './desktop-menu.mjs';
// Screen-space interaction is transient. No camera state belongs in the design.
const angles = new Map<string, [number, number]>([
  ['Orbit', [24, 36]],
  ['Top', [0, 90]],
  ['Front', [0, 0]],
  ['Right', [90, 0]],
  ['Back', [180, 0]],
  ['Left', [-90, 0]],
  ['Bottom', [0, -90]],
]);
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));

export function modelCamera(
  svg: SVGSVGElement,
  bar: HTMLElement,
  draw: () => void,
  prefix = 'model-',
  navigate = () => true,
) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, id: string) => {
    const node = document.createElement(tag);
    node.id = prefix + id;
    return node;
  };
  const on = svg.addEventListener.bind(svg);
  const face = make('button', 'face');
  face.type = 'button';
  face.title = 'Camera view';
  function current(name: string) {
    face.textContent = name;
    face.setAttribute('aria-label', 'Camera view · ' + name);
  }
  current('Orbit');
  bindChoice(face, () =>
    Array.from(angles.keys(), (label) => ({
      label,
      checked: label === face.textContent,
      run: () => look(label),
    })),
  );
  const level = make('span', 'zoom');
  const fin = Number.isFinite,
    fit = (v: number, n: number) => {
      const l = n * 0.42 * state.zoom;
      return l > 0 ? clamp(v, -l, l) : v;
    },
    set = (nx: number, ny: number) => {
      x = fit(nx, svg.clientWidth);
      y = fit(ny, svg.clientHeight);
    },
    ratio = () => {
      const r = svg.getBoundingClientRect(),
        w = svg.clientWidth;
      return [r, w && r.width ? r.width / w : 1] as const;
    },
    at = (cx: number, cy: number, r: DOMRect, k: number) =>
      [(cx - r.left - r.width / 2) / k, (cy - r.top - r.height / 2) / k] as const;
  let x = 0,
    y = 0;
  const state = {
    yaw: 24,
    pitch: 36,
    zoom: 1,
    get x() {
      return (x = fit(x, svg.clientWidth));
    },
    get y() {
      return (y = fit(y, svg.clientHeight));
    },
  };
  function update() {
    level.textContent = Math.round(state.zoom * 100) + '%';
    svg.setAttribute(
      'aria-label',
      (prefix === 'model-' ? '3D controller' : '3D cabinet') +
        ' · rotation ' +
        Math.round(state.yaw) +
        '°, tilt ' +
        Math.round(state.pitch) +
        '°, zoom ' +
        level.textContent,
    );
    draw();
  }
  function pose(yaw: number, pitch: number, zoom: number, px: number, py: number, name: string) {
    [state.yaw, state.pitch, state.zoom, x, y] = [yaw, pitch, zoom, px, py];
    current(name);
    update();
  }
  function look(name: string) {
    const pair = angles.get(name);
    if (pair) pose(pair[0], pair[1], 1, 0, 0, name);
  }
  const shift = (dx: number, dy: number) => set(state.x + dx, state.y + dy);
  function zoom(factor: number, ax = 0, ay = 0, force = false) {
    if (!fin(factor) || factor <= 0) return;
    const prev = state.zoom,
      next = clamp(prev * factor, 0.5, 5);
    if (next === prev && !force) return;
    const d = next / prev - 1,
      ox = state.x,
      oy = state.y;
    state.zoom = next;
    set(ox + (ox - ax) * d, oy + (oy - ay) * d);
    update();
  }
  function turn(dx: number, dy: number, pan: boolean) {
    if (pan) shift(dx, dy);
    else {
      current('Orbit');
      state.yaw = ((((state.yaw - dx) % 360) + 540) % 360) - 180;
      state.pitch = clamp(state.pitch + dy, -90, 90);
    }
    update();
  }
  function button(id: string, label: string, caption: string, fn: () => void) {
    const b = make('button', id);
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.textContent = caption;
    b.onclick = fn;
    return b;
  }
  const reset = button('reset', 'Reset 3D view', 'Reset', () => look('Orbit'));
  const minus = button('out', 'Zoom out in 3D', '−', () => zoom(1 / 1.25)),
    plus = button('in', 'Zoom in 3D', '+', () => zoom(1.25));
  bar.append(face, minus, level, plus, reset);
  const dirs = new Map<string, [number, number]>([
    ['ArrowLeft', [-10, 0]],
    ['ArrowRight', [10, 0]],
    ['ArrowUp', [0, -10]],
    ['ArrowDown', [0, 10]],
  ]);
  on('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key,
      d = dirs.get(k);
    if (d) {
      if (!navigate()) return;
      turn(d[0], d[1], e.shiftKey);
    } else if (k === '+' || k === '=') zoom(1.25);
    else if (k === '-') zoom(1 / 1.25);
    else if (k === 'Home') look('Orbit');
    else if (k === 'Escape' && origin) {
      const o = origin;
      points.forEach((_, id) => drop(id));
      pose(...o);
      e.stopPropagation();
    } else return;
    e.preventDefault();
  });
  on(
    'wheel',
    (e) => {
      if (!e.deltaY) return;
      e.preventDefault();
      const [r, k] = ratio();
      zoom(
        2 ** (-clamp(e.deltaY * (e.deltaMode === 0 ? 1 : 16), -160, 160) / 360),
        ...at(e.clientX, e.clientY, r, k),
      );
    },
    { passive: false },
  );
  const points = new Map<number, { x: number; y: number }>();
  let multi = false;
  let origin: [number, number, number, number, number, string] | undefined;
  const drop = (id: number) => {
    points.delete(id);
    if (!points.size) {
      multi = false;
      origin = undefined;
    }
    if (svg.hasPointerCapture?.(id)) svg.releasePointerCapture(id);
  };
  const point = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY });
  on('pointerdown', (e) => {
    if (e.button !== 0 || points.size >= 2) return;
    // Prevent WebKit from taking over drags on stages without control picking (e.g. cabinet).
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    if (!points.size)
      origin = [state.yaw, state.pitch, state.zoom, state.x, state.y, face.textContent];
    points.set(e.pointerId, point(e));
    if (points.size > 1) multi = true;
    svg.focus({ preventScroll: true });
  });
  on('pointermove', (e) => {
    const last = points.get(e.pointerId);
    if (!last) return;
    // Drop stale mouse/pen capture if the browser lost the release event.
    if (e.pointerType !== 'touch' && !(e.buttons & 1)) return drop(e.pointerId);
    const next = point(e),
      dx = next.x - last.x,
      dy = next.y - last.y;
    if (!fin(dx + dy)) return;
    const other = Array.from(points.values()).find((p) => p !== last);
    points.set(e.pointerId, next);
    if (!other) {
      if (multi || !navigate()) return;
      if (e.shiftKey) {
        const k = ratio()[1];
        turn(dx / k, dy / k, true);
      } else turn(dx * 0.6, dy * 0.55, false);
      return;
    }
    const distance = (p: typeof next) => Math.hypot(p.x - other.x, p.y - other.y);
    const [r, k] = ratio();
    shift(dx / 2 / k, dy / 2 / k);
    zoom(
      Math.max(1, distance(next)) / Math.max(1, distance(last)),
      ...at((next.x + other.x) / 2, (next.y + other.y) / 2, r, k),
      true,
    );
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    on(name, (e) => drop(e.pointerId));
  update();
  return state;
}
