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
  const state = { yaw: 24, pitch: 36, zoom: 1, x: 0, y: 0 };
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
    state.x = state.y = 0;
    state.zoom = 1;
    update();
  }
  function shift(dx: number, dy: number) {
    const w = svg.clientWidth * 0.42 * state.zoom,
      h = svg.clientHeight * 0.42 * state.zoom;
    state.x = clamp(state.x + dx, -w, w);
    state.y = clamp(state.y + dy, -h, h);
  }
  function zoom(factor: number, x = 0, y = 0) {
    const prev = state.zoom;
    state.zoom = clamp(prev * factor, 0.5, 5);
    const delta = state.zoom / prev - 1;
    shift((state.x - x) * delta, (state.y - y) * delta);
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
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      zoom(
        2 ** (-clamp(e.deltaY * (e.deltaMode === 0 ? 1 : 16), -160, 160) / 360),
        e.clientX - rect.left - rect.width / 2,
        e.clientY - rect.top - rect.height / 2,
      );
    },
    { passive: false },
  );
  const points = new Map<number, { x: number; y: number }>();
  const point = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY });
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || points.size >= 2) return;
    svg.setPointerCapture(e.pointerId);
    points.set(e.pointerId, point(e));
    svg.focus({ preventScroll: true });
  });
  svg.addEventListener('pointermove', (e) => {
    const last = points.get(e.pointerId);
    if (!last) return;
    const next = point(e),
      dx = next.x - last.x,
      dy = next.y - last.y;
    const other = Array.from(points.values()).find((p) => p !== last);
    points.set(e.pointerId, next);
    if (!other) {
      if (!navigate()) return;
      if (e.shiftKey) turn(dx, dy, true);
      else turn(dx * 0.6, dy * 0.55, false);
      return;
    }
    const distance = (p: typeof next) => Math.hypot(p.x - other.x, p.y - other.y);
    const rect = svg.getBoundingClientRect();
    shift(dx / 2, dy / 2);
    zoom(
      Math.max(1, distance(next)) / Math.max(1, distance(last)),
      (next.x + other.x - rect.width) / 2 - rect.left,
      (next.y + other.y - rect.height) / 2 - rect.top,
    );
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    svg.addEventListener(name, (e) => points.delete(e.pointerId));
  update();
  return state;
}
