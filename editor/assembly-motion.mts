import { assemblyFasteners } from './assembly-fasteners.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Fastener } from './ready-fasteners.mjs';
import type { CatalogPart } from './build-parts.mjs';
import type { Guide, Piece } from './exploded-model.mjs';
import { assemblyLayer, assemblyPalette, diagram, type AssemblyLayer } from './exploded-view.mjs';
import { button, node } from './legend-elements.mjs';

export interface AssemblyLinks {
  cabinet?: Cabinet;
  screws?: Fastener[] | undefined;
  onStep?: (index: number, guided: boolean) => void;
  parts: readonly CatalogPart[];
  guided: () => void;
  wire?: (code: string) => void;
  stock?: (code: string) => void;
  hasWire?: (code: string) => boolean;
  hasStock?: (code: string) => boolean;
  stockNote?: (code: string) => string | undefined;
}

function control(label: string, input: HTMLInputElement | HTMLSelectElement) {
  const field = node('label', 'am-control', label);
  field.append(input);
  return field;
}

function slider(label: string, min: number, max: number, value: number, suffix: string) {
  const input = node('input'),
    display = node('span');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.valueAsNumber = value;
  display.setAttribute('aria-hidden', 'true');
  const field = control(label, input);
  field.append(display);
  function sync() {
    display.textContent = input.value + suffix;
    input.setAttribute('aria-valuetext', display.textContent);
  }
  return { input, field, sync };
}

function swatch(layer: AssemblyLayer) {
  const dot = node('span', 'am-dot');
  dot.style.backgroundColor = assemblyPalette[layer][0] ?? '';
  return dot;
}

function components(
  g: Guide,
  layers: AssemblyLayer[],
  select: (code: string) => void,
  move: (index: number) => void,
) {
  const panel = node('section', 'am-browser'),
    title = node('h2'),
    count = node('span', 'am-meta');
  const header = node('div', 'am-header'),
    search = node('input'),
    stack = node('div', 'am-stack');
  header.append(title, count);
  search.type = 'search';
  search.placeholder = 'Find a part or ID';
  search.setAttribute('aria-label', 'Filter components');
  const list = node('div', 'am-tree'),
    sequence = node('div', 'am-sequence');
  const steps = g.steps.map((s, i) => {
    const b = button('', () => move(i), 'am-row');
    b.dataset['step'] = String(i);
    b.append(node('span', 'am-code', String(i + 1).padStart(2, '0')), node('span', '', s.title));
    sequence.append(b);
    return b;
  });
  const groups = layers.map((layer) => {
    const heading = node('h3', 'am-group');
    heading.append(swatch(layer), layer);
    list.append(heading);
    const rows = g.parts
      .filter((p) => assemblyLayer(p) === layer)
      .map((p) => {
        const b = button('', () => select(p.code), 'am-row');
        b.dataset['part'] = p.code;
        b.append(node('span', 'am-code', p.code), node('span', '', p.name));
        if (!p.faces.length || p.reference)
          b.append(node('small', '', !p.faces.length ? 'No pose' : 'Ref'));
        list.append(b);
        return { p, b, match: [p.code, p.name, layer].join(' ').toLowerCase() };
      });
    return { heading, rows };
  });
  const empty = node('p', 'am-info', 'No matching parts.');
  const scope = node('h3', 'am-group', 'Parts in this step');
  list.append(empty);
  stack.append(sequence, scope, list);
  panel.append(header, search, stack);
  function update(guided: boolean, index: number, code: string, reveal = false) {
    title.textContent = guided ? 'Assembly sequence' : 'Components';
    search.placeholder = guided ? 'Find a part in this step' : 'Find a part or ID';
    sequence.hidden = scope.hidden = !guided;
    for (const [i, b] of steps.entries())
      b.setAttribute('aria-current', i === index ? 'step' : 'false');
    const query = search.value.toLowerCase().trim();
    const current = new Set(g.steps[index]?.parts.map((p) => p.code));
    let total = 0;
    let selected: HTMLButtonElement | undefined;
    for (const { heading, rows } of groups) {
      const start = total;
      for (const { p, b, match } of rows) {
        const chosen = code === p.code;
        b.setAttribute('aria-pressed', String(chosen));
        b.hidden = !match.includes(query) || (guided && !current.has(p.code));
        if (b.hidden) continue;
        total++;
        if (chosen) selected = b;
      }
      heading.hidden = guided || start === total;
    }
    empty.hidden = total > 0;
    const matchCount = total + ' ' + (total === 1 ? 'part' : 'parts');
    count.textContent = guided ? g.steps.length + ' steps' : matchCount;
    scope.textContent = 'Parts in this step · ' + total;
    if (selected && reveal && !stack.contains(document.activeElement)) {
      // Keep the inspector in sync without scrolling the surrounding dialog.
      const row = selected.getBoundingClientRect(),
        frame = stack.getBoundingClientRect();
      if (row.top < frame.top) stack.scrollTop += row.top - frame.top;
      else if (row.bottom > frame.bottom) stack.scrollTop += row.bottom - frame.bottom;
    }
  }
  return { panel, search, update };
}

function inspector(p: Piece | undefined, links?: AssemblyLinks) {
  const content = node('div', 'am-selected');

  if (!p) {
    content.textContent = 'This step has checks only. Review the missing measurements.';
    return content;
  }
  const item = links?.parts.find((row) => row.code === p.code);
  const key = node('div', 'am-group');
  key.append(swatch(assemblyLayer(p)), assemblyLayer(p) + ' · ' + p.code);
  const note = links?.stockNote?.(p.code);
  const kind = !p.faces.length
    ? 'Position unknown'
    : p.reference
      ? 'Reference only'
      : p.faces.length === 1
        ? 'Flat face'
        : 'Model geometry';
  const faces = p.faces.length - (p.symbols ?? 0);
  content.append(
    key,
    node('h3', 'am-name', p.name),
    node('p', '', p.detail),
    node('div', 'am-meta', kind + ' · ' + faces + ' ' + (faces === 1 ? 'face' : 'faces')),
  );
  if (p.symbols)
    content.append(
      node(
        'p',
        'am-info',
        'Control symbols show visible sizes. Check actual cutouts in Machining.',
      ),
    );
  if (item) {
    const revision = node('p', 'am-id', 'Part revision · ' + item.revision);
    revision.title = 'Part ID · ' + item.part;
    revision.append(node('span', 'sr-only', ' · ' + revision.title));
    content.append(revision);
  }
  if (note) content.append(node('p', 'am-notice', 'Stock · ' + note));
  const warning = p.reference
    ? 'Dashed geometry shows a reference. Resolve the actual part before cutting.'
    : 'Verify stock, clearance and fastening on the physical build.';
  content.append(node('p', 'am-info', warning));
  return content;
}

// Capture the pointer on the stable container. Replacing the projection must
// not interrupt an orbit or turn the end of a drag into a part selection.
export function gestures(
  canvas: HTMLElement,
  yaw: HTMLInputElement,
  tilt: HTMLInputElement,
  zoom: HTMLInputElement,
  redraw: () => void,
  select: (code: string) => void,
) {
  let drag:
    | {
        pointer: number;
        x: number;
        y: number;
        yaw: number;
        tilt: number;
        code: string | null;
        turned: boolean;
      }
    | undefined;
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const hit =
      e.target instanceof Element ? e.target.closest('[data-piece],[data-callout]') : null;
    drag = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      yaw: yaw.valueAsNumber,
      tilt: tilt.valueAsNumber,
      code: hit?.getAttribute('data-piece') ?? hit?.getAttribute('data-callout') ?? null,
      turned: false,
    };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (e.pointerId !== drag?.pointer) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.turned && Math.hypot(dx, dy) < 5) return;
    drag.turned = true;
    const angle = Math.round(drag.yaw + dx / 2);
    yaw.valueAsNumber = ((((angle + 180) % 360) + 360) % 360) - 180;
    tilt.valueAsNumber = Math.round(drag.tilt + dy / 3);
    redraw();
  };
  canvas.onpointerup = (e) => {
    if (e.pointerId !== drag?.pointer) return;
    if (!drag.turned && drag.code && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5)
      select(drag.code);
    drag = undefined;
  };
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
    if (e.pointerId === drag?.pointer) drag = undefined;
  };
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!e.altKey) return;
      e.preventDefault();
      zoom.valueAsNumber -= Math.sign(e.deltaY) * 10;
      redraw();
    },
    { passive: false },
  );
}

export function assemblyMotion(
  g: Guide,
  root: HTMLElement,
  onSelect: (code: string) => void,
  links?: AssemblyLinks,
) {
  let guided = false;
  const layers = [...new Set(g.parts.map(assemblyLayer))];
  const hidden = new Set<AssemblyLayer>();
  const grid = node('div', 'am-grid'),
    stage = node('section', 'am-stage'),
    side = node('section', 'am-inspector');
  const canvas = node('div'),
    title = node('h2'),
    header = node('div', 'am-header'),
    cameras = node('div', 'am-tools am-cameras'),
    tools = node('div', 'am-tools');
  canvas.id = 'assembly-view';
  header.append(title, node('span', 'am-meta', 'Orthographic'));
  const pick = node('select'),
    step = node('select'),
    check = node('input');
  pick.id = 'assembly-part';
  step.id = 'assembly-step';
  check.type = 'checkbox';
  const isolate = node('label', 'am-only');
  isolate.append(check, 'Show selected part only');
  const gap = slider('Separation', 0, 100, 86, '%'),
    yaw = slider('Orbit', -180, 180, 32, '°');
  const tilt = slider('Tilt', -90, 90, 19, '°'),
    zoom = slider('Zoom', 50, 250, 100, '%');
  const phase = slider('Step position', 1, g.steps.length, 1, ' / ' + g.steps.length);
  const ranges = node('div', 'am-ranges');
  const controls = [gap, yaw, tilt, zoom];
  for (const s of controls) {
    s.input.oninput = draw;
    ranges.append(s.field);
  }
  const presets = [
    ['Isometric', 45, 35],
    ['Front', 0, 0],
    ['Side', 90, 0],
    ['Rear', 180, 0],
    ['Top', 0, 90],
  ] as const;
  const camera = node('select');
  camera.setAttribute('aria-label', 'Camera preset');
  const custom = new Option('Custom', '');
  custom.disabled = true;
  camera.add(custom);
  cameras.append(camera);
  const camerasByAngle = presets.map(([label, a, b]) => {
    camera.add(new Option(label, label));
    const control = button(label, () => {
      yaw.input.valueAsNumber = a;
      tilt.input.valueAsNumber = b;
      draw();
    });
    control.className = 'am-angle';
    cameras.append(control);
    return { control, a, b };
  });
  camera.onchange = () => camerasByAngle[camera.selectedIndex - 1]?.control.click();
  let callouts = true;
  const labels = button('Callouts', () => {
    callouts = !callouts;
    draw();
  });
  const filters = node('div', 'am-tools am-layers');
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Visible layers');
  const toggles = layers.map((layer) => {
    const b = button(layer, () => {
      if (hidden.has(layer)) hidden.delete(layer);
      else hidden.add(layer);
      draw();
    });
    b.prepend(swatch(layer));
    b.dataset['layer'] = layer;
    filters.append(b);
    return { b, layer };
  });
  const reset = button('Reset view', () => {
    yaw.input.value = '32';
    tilt.input.value = '19';
    zoom.input.value = '100';
    gap.input.value = '86';
    hidden.clear();
    callouts = true;
    check.checked = false;
    draw();
  });
  const setGap = (n: number) => {
    gap.input.valueAsNumber = n;
    draw();
  };
  cameras.append(labels, reset);
  tools.append(
    button('Assembled', () => setGap(0)),
    button('Explode', () => setGap(100)),
    isolate,
  );
  const help = node('p', 'am-info');
  const active = node('p', 'am-current');
  const prev = button('Previous', () => move(step.selectedIndex - 1));
  const next = button('Next', () => move(step.selectedIndex + 1), 'primary');
  const nav = node('div', 'am-nav'),
    counter = node('span', 'am-meta');
  nav.append(prev, counter, next);
  const progress = node('progress');
  progress.max = g.steps.length;
  progress.setAttribute('aria-label', 'Viewing position');
  const action = node('p'),
    checks = node('ul');
  const details = node('div', 'am-details'),
    linksBar = node('div', 'am-tools');
  details.setAttribute('role', 'status');
  const sequence = node('div', 'am-sequence-controls');
  const browser = components(g, layers, choose, (i) => move(i));
  for (const [i, s] of g.steps.entries()) {
    const name = i + 1 + ' · ' + s.title;
    step.add(new Option(name, String(i)));
    const group = node('optgroup');
    group.label = name;
    for (const p of s.parts) group.append(new Option(p.code + ' · ' + p.name, p.code));
    if (s.parts.length) pick.append(group);
  }

  function draw() {
    for (const s of controls) s.sync();
    camera.selectedIndex = 0;
    for (const [i, { control, a, b }] of camerasByAngle.entries()) {
      const selected = yaw.input.valueAsNumber === a && tilt.input.valueAsNumber === b;
      control.setAttribute('aria-pressed', String(selected));
      if (selected) camera.selectedIndex = i + 1;
    }
    for (const { b, layer } of toggles) b.setAttribute('aria-pressed', String(!hidden.has(layer)));
    labels.setAttribute('aria-pressed', String(callouts));
    const p = g.parts.find((p) => p.code === pick.value);
    const filtered = p && hidden.has(assemblyLayer(p));
    help.textContent = filtered
      ? 'Selected part hidden. Turn on ' + assemblyLayer(p) + ' to see it.'
      : 'Drag to orbit or select a part. Separation is illustrative.' +
        (guided ? ' Earlier steps appear seated.' : '');
    const svg = diagram(
      g,
      gap.input.valueAsNumber,
      yaw.input.valueAsNumber,
      pick.value ? [pick.value] : [],
      check.checked,
      {
        hidden,
        callouts,
        tilt: tilt.input.valueAsNumber,
        zoom: zoom.input.valueAsNumber / 100,
        ...(guided ? { phase: step.selectedIndex } : {}),
      },
    );
    canvas.replaceChildren(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement);
  }

  const fasteners = links?.cabinet
    ? assemblyFasteners(links.cabinet, g, links.screws, choose)
    : undefined;

  function refresh() {
    const i = step.selectedIndex,
      s = g.steps[i];
    if (!s) return;
    const p = s.parts.find((p) => p.code === pick.value);
    prev.disabled = i === 0;
    next.disabled = i === g.steps.length - 1;
    counter.textContent = 'Step ' + (i + 1) + ' of ' + g.steps.length;
    progress.value = i + 1;
    phase.field.hidden = progress.hidden = !guided;
    phase.input.valueAsNumber = i + 1;
    phase.sync();
    phase.input.setAttribute('aria-valuetext', counter.textContent + ' · ' + s.title);
    title.textContent = guided ? i + 1 + ' · ' + s.title : 'Exploded assembly';
    action.textContent = s.action;
    active.textContent = p ? p.code + ' · ' + p.name : 'Review the step checks.';
    checks.replaceChildren(...s.checks.map((text) => node('li', '', text)));
    checks.hidden = !s.checks.length;
    check.disabled = !p?.faces.length;
    if (check.disabled) check.checked = false;
    details.replaceChildren(inspector(p, links));
    linksBar.replaceChildren();
    if (links) {
      if (!guided) linksBar.append(button('Go to assembly step', links.guided));
      if (p && links.wire && links.hasWire?.(p.code))
        linksBar.append(button('Trace stick wiring', () => links.wire?.(p.code)));
      if (p && links.stock && links.hasStock?.(p.code))
        linksBar.append(button('Show stock row', () => links.stock?.(p.code)));
    }
    fasteners?.select(p);
    links?.onStep?.(i, guided);
    browser.update(guided, i, pick.value, true);
    draw();
  }

  function move(i: number, code?: string, notify = true) {
    const s = g.steps[i];
    if (!s) return;
    step.selectedIndex = i;
    pick.value = code ?? s.parts[0]?.code ?? '';
    const p = s.parts.find((p) => p.code === pick.value);
    if (p) hidden.delete(assemblyLayer(p));
    if (!code) check.checked = false;
    refresh();
    if (notify) onSelect(pick.value);
  }
  function choose(code: string, notify = true) {
    move(
      g.steps.findIndex((s) => s.parts.some((p) => p.code === code)),
      code,
      notify,
    );
  }
  function mode(value: boolean) {
    guided = value;
    grid.classList.toggle('am-guided', guided);
    if (guided) {
      canvas.after(nav, phase.field);
      side.prepend(sequence);
    } else {
      progress.before(nav, phase.field);
      side.append(sequence);
    }
    refresh();
  }
  browser.search.oninput = () => browser.update(guided, step.selectedIndex, pick.value);
  pick.onchange = () => choose(pick.value);
  step.onchange = () => move(step.selectedIndex);
  phase.input.oninput = () => move(phase.input.valueAsNumber - 1);
  check.onchange = () => {
    const selected = g.parts.find((p) => p.code === pick.value);
    if (check.checked && selected) hidden.delete(assemblyLayer(selected));
    draw();
  };
  gestures(canvas, yaw.input, tilt.input, zoom.input, draw, choose);
  sequence.append(
    control('Assembly step', step),
    nav,
    progress,
    phase.field,
    action,
    checks,
    node('p', 'am-info', 'Viewing a step does not confirm a physical check.'),
  );
  stage.append(header, cameras, canvas, active, help, ranges, tools, filters);
  if (fasteners) stage.append(fasteners.root);
  const info = node('div', 'am-part');
  info.append(control('Inspect part', pick), details, linksBar);
  side.append(node('h2', '', 'Part inspector'), info, sequence);
  grid.append(stage, side, browser.panel);
  root.classList.add('assembly-motion');
  root.replaceChildren(grid);
  move(0, undefined, false);
  return {
    mode,
    step: (index: number) => move(index),
    select: (code: string) => choose(code, false),
    selected: () => pick.value,
    pause: () => fasteners?.pause(),
    dispose: () => fasteners?.dispose(),
  };
}
