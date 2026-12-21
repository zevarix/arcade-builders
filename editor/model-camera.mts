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
  const face = document.createElement('button');
  face.type = 'button';
  face.id = prefix + 'face';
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
  const level = document.createElement('span');
  level.id = prefix + 'zoom';
  const fin = Number.isFinite,
    cw = () => svg.clientWidth,
    fit = (v: number, n: number) => {
      const l = n * 0.42 * state.zoom;
      return l > 0 ? clamp(v, -l, l) : v;
    },
    ratio = (r = svg.getBoundingClientRect()) => (r.width && cw() ? r.width / cw() : 1);
  let x = 0,
    y = 0;
  const state = {
    yaw: 24,
    pitch: 36,
    zoom: 1,
    get x() {
      return (x = fit(x, cw()));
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
  function look(name: string) {
    const pair = angles.get(name);
    if (!pair) return;
    current(name);
    [state.yaw, state.pitch] = pair;
    x = y = 0;
    state.zoom = 1;
    update();
  }
  function shift(dx: number, dy: number) {
    x = fit(state.x + dx, cw());
    y = fit(state.y + dy, svg.clientHeight);
  }
  function zoom(factor: number, ax = 0, ay = 0, force = false) {
    if (!fin(factor) || factor <= 0) return;
    const prev = state.zoom,
      next = clamp(prev * factor, 0.5, 5);
    if (next === prev && !force) return;
    const d = next / prev - 1,
      ox = state.x,
      oy = state.y;
    state.zoom = next;
    x = fit(ox + (ox - ax) * d, cw());
    y = fit(oy + (oy - ay) * d, svg.clientHeight);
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
  function button(label: string, caption: string, fn: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.textContent = caption;
    b.onclick = fn;
    return b;
  }
  const reset = button('Reset 3D view', 'Reset', () => look('Orbit'));
  reset.id = prefix + 'reset';
  const minus = button('Zoom out in 3D', '−', () => zoom(1 / 1.25)),
    plus = button('Zoom in 3D', '+', () => zoom(1.25));
  minus.id = prefix + 'out';
  plus.id = prefix + 'in';
  bar.append(face, minus, level, plus, reset);
  svg.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    switch (e.key) {
      case 'ArrowLeft':
        turn(-10, 0, e.shiftKey);
        break;
      case 'ArrowRight':
        turn(10, 0, e.shiftKey);
        break;
      case 'ArrowUp':
        turn(0, -10, e.shiftKey);
        break;
      case 'ArrowDown':
        turn(0, 10, e.shiftKey);
        break;
      case '+':
      case '=':
        zoom(1.25);
        break;
      case '-':
        zoom(1 / 1.25);
        break;
      case 'Home':
        look('Orbit');
        break;
      default:
        return;
    }
    e.preventDefault();
  });
  svg.addEventListener(
    'wheel',
    (e) => {
      if (!e.deltaY) return;
      e.preventDefault();
      const r = svg.getBoundingClientRect(),
        k = ratio(r);
      zoom(
        2 ** (-clamp(e.deltaY * (e.deltaMode === 0 ? 1 : 16), -160, 160) / 360),
        (e.clientX - r.left - r.width / 2) / k,
        (e.clientY - r.top - r.height / 2) / k,
      );
    },
    { passive: false },
  );
  const points = new Map<number, { x: number; y: number }>();
  let multi = false;
  const drop = (id: number) => {
    points.delete(id);
    if (!points.size) multi = false;
  };
  const point = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY });
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || points.size >= 2) return;
    // Prevent WebKit from taking over drags on stages without control picking (e.g. cabinet).
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    points.set(e.pointerId, point(e));
    if (points.size > 1) multi = true;
    svg.focus({ preventScroll: true });
  });
  svg.addEventListener('pointermove', (e) => {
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
        const k = ratio();
        turn(dx / k, dy / k, true);
      } else turn(dx * 0.6, dy * 0.55, false);
      return;
    }
    const distance = (p: typeof next) => Math.hypot(p.x - other.x, p.y - other.y);
    const r = svg.getBoundingClientRect(),
      k = ratio(r);
    shift(dx / 2 / k, dy / 2 / k);
    zoom(
      Math.max(1, distance(next)) / Math.max(1, distance(last)),
      ((next.x + other.x - r.width) / 2 - r.left) / k,
      ((next.y + other.y - r.height) / 2 - r.top) / k,
      true,
    );
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    svg.addEventListener(name, (e) => drop(e.pointerId));
  update();
  return state;
}
