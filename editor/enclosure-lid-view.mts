import { panelSurface } from './panel-surface.mjs';
import { el } from './dom.mjs';
import { scene } from './assembly-scene.mjs';
import type { Assembly } from './assembly-scene.mjs';
export function createLidView(unit: 'mm' | 'in') {
  const root = document.createElement('section');
  root.className = 'lid-view';
  const title = document.createElement('h2');
  title.textContent = '3D enclosure';
  title.tabIndex = -1;
  const svg = el('svg', {
    viewBox: '0 0 480 288',
    role: 'img',
    'aria-label': 'Rotatable controller and enclosure preview',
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
  const technical = document.createElement('input');
  technical.type = 'checkbox';
  technical.id = 'enclosure-internals';
  technical.onchange = () => {
    clearSelection();
    draw();
  };
  const option = document.createElement('label');
  option.append(technical, 'Show internals');
  const bar = document.createElement('div');
  bar.className = 'box-heading';
  bar.append(title, option);
  const qualification = document.createElement('span');
  qualification.className = 'box-notice';
  qualification.textContent =
    'Planning preview · Referenced or illustrative dimensions · Fit unverified';
  const camera = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'View controls';
  camera.append(summary, settings);
  root.append(bar, svg, qualification, hint, selection, camera, readout, actions);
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
  const setup = button('setup', 'Set up lid', () => {
    const input = document.getElementById('enclosure-' + target);
    const group = input?.closest('details');
    if (group) group.open = true;
    input?.focus();
    input?.scrollIntoView({ block: 'center' });
  });
  let surface: ReturnType<typeof panelSurface> | undefined;
  const top = el('g', { 'data-surface': 'top' });
  const bottom = el('g', {});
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
    const art = surface;
    const illustrated = art && !technical.checked && !highlight.size;
    svg.classList.toggle('assembled', Boolean(illustrated));
    current.draw(
      svg,
      orbit.valueAsNumber,
      tilt.valueAsNumber,
      t,
      highlight,
      illustrated
        ? {
            width: 480,
            height: 288,
            zoom: 1,
            top,
            bottom,
            decorate(project, scale) {
              const { raised, face } = art.project(project, scale);
              top.replaceChildren();
              if (face) top.append(face.defs, face.finish);
              return raised;
            },
          }
        : undefined,
    );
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
    render(assembly: Assembly) {
      const { doc, report } = assembly;
      clearSelection();
      target =
        doc.accessStrategy !== 'hinged-top' && doc.accessStrategy !== 'removable-top'
          ? 'access'
          : !doc.pose
            ? 'pose-kind'
            : report?.plan.motion?.kind === 'hinge'
              ? 'service-stopDegrees'
              : 'service-motion';
      const finish = Math.max(0, ...assembly.layers.map((layer) => -layer.topBelow));
      surface = panelSurface(doc.source.design, finish, 'enclosure-');
      svg.style.setProperty('--edge', doc.source.design.panel.trim);
      current = scene(doc.source.design, assembly, surface.bounds);
      setup.hidden = !!current.motion;
      hint.textContent =
        !doc.pose && doc.body.kind === 'unknown'
          ? 'Drag to rotate. Enter the height under Box to see your enclosure.'
          : current.hint;
      if (current.motion) camera.open = true;
      root.classList.toggle('has-motion', !!current.motion);
      position.value = '0';
      position.disabled = close.disabled = open.disabled = !current.motion;
      draw();
    },
  };
}
