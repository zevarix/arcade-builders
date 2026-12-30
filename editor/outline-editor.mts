import type { Cabinet } from './cabinet-model.mjs';
import { geometryLayers, type CabinetGeometry } from './cabinet-geometry.mjs';
import { iconAction, studioIcons } from './desktop-dom.mjs';
import { $, el, errorMessage, showDialog } from './dom.mjs';
import { download } from './downloads.mjs';
import { node } from './legend-elements.mjs';
import { Geo } from './outline-math.mjs';
import { layers, point, type Layer } from './outline-ui-model.mjs';
import { OutlineScene, size } from './outline-ui-scene.mjs';
import { OutlineSession, modes, type Mode } from './outline-ui-session.mjs';
import { bindGestures } from './outline-ui-gesture.mjs';
import { action, outlinePanel, row } from './outline-ui-panel.mjs';

function exportSvg(session: OutlineSession) {
  const ps = session.points,
    b = Geo.bounds(ps),
    side = session.state.layer === 'side';
  const svg = el('svg', {
    width: b.w + 'in',
    height: b.h + 'in',
    viewBox: '0 0 ' + b.w + ' ' + b.h,
  });
  const transform = side
    ? 'translate(' + -b.x + ' ' + (b.y + b.h) + ') scale(1 -1)'
    : 'translate(' + -b.x + ' ' + -b.y + ')';
  svg.append(
    el('title', {}, layers[session.state.layer]),
    el('desc', {}, 'Nominal perimeter only. Verify both axes, clearances and supports before use.'),
    el('path', { transform, d: Geo.path(ps), fill: 'none', stroke: '#222', 'stroke-width': 0.01 }),
  );
  download(
    new XMLSerializer().serializeToString(svg),
    'image/svg+xml',
    'arcade-' + session.state.layer + '-outline.svg',
  );
  session.show('Exported the outline only. Check both axes before cutting.');
}
function captionButton(id: string, title: string, run: () => void, d: string) {
  const b = action(id, '', run, d);
  b.title = title;
  b.setAttribute('aria-label', title);
  b.append(node('span', 'ol-button-text', title));
  return b;
}

export function openOutlineEditor(
  c: Cabinet,
  geometry: CabinetGeometry,
  layer: Layer,
  unit: 'in' | 'mm',
  apply: (g: CabinetGeometry, description: string) => void,
): void {
  if (document.getElementById('outline-editor')) return;
  const previous = document.activeElement,
    scene = new OutlineScene(c);
  const s = new OutlineSession(scene, geometry, layer);
  const dialog = node('dialog'),
    header = node('div', 'dialog-titlebar'),
    title = node('h1', '', 'Geometry Studio');
  title.id = 'outline-title';
  dialog.id = 'outline-editor';
  dialog.setAttribute('aria-labelledby', title.id);
  const toolbar = node('div', 'ol-head'),
    tabs = node('div', 'ol-tabs'),
    selector = node('select');
  selector.id = 'outline-layer';
  selector.setAttribute('aria-label', 'Active outline');
  tabs.role = 'group';
  tabs.setAttribute('aria-label', 'Active outline');
  const choices = new Map<Layer, HTMLButtonElement>();
  const area = node('div', 'dialog-body ol-body'),
    work = node('div', 'ol-work'),
    viewport = node('div', 'ol-drawing'),
    rail = node('div', 'ol-rail');
  const status = node('div', 'ol-status');
  status.role = 'status';
  status.id = 'outline-status';
  const footer = node('div', 'ol-foot'),
    note = node('div', 'ol-footnote');
  const tools = new Map<Mode, HTMLButtonElement>();
  const { root: panel, update } = outlinePanel(s, c);
  const log = node('div', 'ol-panel ol-log'),
    timeline = node('div', 'ol-timeline');
  log.id = 'outline-timeline';
  const summary = node(
    'p',
    'ol-hint',
    'Jump to a step or return to the opening state. A new edit replaces later steps. Applying keeps one change in Cabinet history.',
  );
  log.append(node('h2', '', 'Outline history'), summary, timeline);
  const inspector = node('div', 'ol-inspector');
  inspector.append(panel, log);
  const small = matchMedia('(max-width: 820px)');
  let logOpen = false;
  let expanded = false;
  const abort = bindGestures(s, dialog);
  function pane(history: boolean, show: boolean) {
    const restore = !show && inspector.contains(document.activeElement);
    logOpen = history && show;
    expanded = show;
    s.show();
    if (restore) scene.svg.focus({ preventScroll: true });
    if (show && !history) panel.scrollTop = 0;
  }
  const undo = action('undo', '', () => s.travel(-1));
  iconAction(undo, 'undo', 'Undo geometry edit');
  const redo = action('redo', '', () => s.travel(1));
  iconAction(redo, 'redo', 'Redo geometry edit');
  const history = captionButton(
    'history',
    'History',
    () => pane(true, !logOpen),
    'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
  );
  history.setAttribute('aria-controls', log.id);
  const properties = captionButton(
    'inspect',
    'Inspector',
    () => pane(false, !expanded || logOpen),
    'M3 4h18v16H3zM14 4v16',
  );
  properties.setAttribute('aria-controls', panel.id);
  const exportButton = captionButton('svg', 'Export SVG', () => exportSvg(s), studioIcons.download);
  const plus = action('zoom-in', '', () => {
    scene.magnify(1.25);
    s.show();
  });
  const minus = action('zoom-out', '', () => {
    scene.magnify(0.8);
    s.show();
  });
  const fit = action('fit', '', () => {
    scene.fit(s.state);
    s.show();
  });
  iconAction(plus, 'zoom', 'Zoom in');
  iconAction(minus, 'minus', 'Zoom out');
  iconAction(fit, 'fit', 'Fit outline');
  const zoom = node('span', 'ol-zoom'),
    camera = row(minus, zoom, plus, fit);
  camera.classList.add('ol-camera');
  const label = node('span', 'ol-size');
  const closePath = action('close-path', 'Close path', () => {
    pane(false, false);
    scene.svg.focus({ preventScroll: true });
    s.close();
  });
  const abandon = action('abandon', 'Cancel stroke', () => {
    pane(false, false);
    scene.svg.focus({ preventScroll: true });
    s.abandon();
  });
  const cancel = action('cancel', 'Cancel', () => {
    if (confirmExit()) dialog.close();
  });
  const applyButton = action('apply', 'Apply to cabinet', () => {
    if (s.dragging || s.state.draft || !s.changed) return;
    try {
      const changed = geometryLayers.filter(
        (k) =>
          JSON.stringify(geometry[k]) !== JSON.stringify(s.state.geometry[k]) ||
          (k === 'top' && geometry.thickness !== s.state.geometry.thickness) ||
          (k === 'box' && geometry.height !== s.state.geometry.height),
      );
      apply(
        structuredClone(s.state.geometry),
        'Geometry · ' + changed.map((k) => layers[k]).join(', '),
      );
      dialog.close();
    } catch (err) {
      s.show(errorMessage(err), true);
    }
  });
  applyButton.className = closePath.className = 'primary';
  function confirmExit() {
    return (
      !s.dirty ||
      confirm('Discard the outline edits in Geometry Studio? Your cabinet will stay unchanged.')
    );
  }
  function changeLayer(k: Layer) {
    pane(false, false);
    s.target(k);
  }
  for (const k of geometryLayers) {
    const b = action('layer-' + k, layers[k], () => changeLayer(k));
    choices.set(k, b);
    selector.add(new Option(layers[k], k));
    tabs.append(b);
  }
  selector.onchange = () => changeLayer(point(geometryLayers, selector.selectedIndex));
  rail.role = 'group';
  rail.setAttribute('aria-label', 'Outline tools');
  for (const k of Object.keys(modes) as Mode[]) {
    const [name, key, description, d] = modes[k];
    const b = action(k, name, () => s.tool(k), d);
    b.title = name + ' (' + key + ') · ' + description;
    tools.set(k, b);
    rail.append(b);
  }
  const headActions = row(undo, redo, history);
  headActions.classList.add('ol-history-buttons');
  header.append(title, headActions);
  toolbar.append(tabs, selector, label, properties, exportButton);
  viewport.append(scene.svg, camera);
  work.append(rail, viewport);
  area.append(work, inspector);
  const buttons = row(cancel, applyButton, abandon, closePath);
  footer.append(note, buttons);
  dialog.append(header, toolbar, area, status, footer);
  let latestStep: object | undefined;
  let cursor = -1;
  const resolveLog = () => {
    if (!logOpen) return;
    const { index, entries } = s.history;
    if (latestStep !== entries.at(-1) || cursor !== index) {
      latestStep = entries.at(-1);
      cursor = index;
      const hadFocus = timeline.contains(document.activeElement);
      timeline.replaceChildren();
      entries.forEach(({ name, state }, i) => {
        const b = action('step-' + i, '', () => {
          if (s.dragging) return;
          s.jump(i);
          if (small.matches) pane(false, false);
        });
        b.setAttribute('aria-current', index === i ? 'step' : 'false');
        b.append(
          node('span', 'ol-number', String(i)),
          node('span', '', name + ' · ' + layers[state.layer]),
        );
        timeline.append(b);
      });
      const step = timeline.querySelector<HTMLButtonElement>('[aria-current="step"]');
      if (step) {
        if (hadFocus) step.focus({ preventScroll: true });
        if (
          step.offsetTop + step.offsetHeight > log.scrollTop + log.clientHeight ||
          step.offsetTop < log.scrollTop
        )
          step.scrollIntoView({ block: 'nearest' });
      }
    }
  };
  s.refresh = () => {
    const stroke = !!s.state.draft,
      active = s.state.layer;
    const b = Geo.bounds(s.points);
    const compact = small.matches;
    const floating = compact && expanded;
    work.inert = floating;
    inspector.hidden = compact && !expanded;
    work.classList.toggle('ol-occluded', floating);
    panel.hidden = logOpen;
    log.hidden = !logOpen;
    history.ariaPressed = String(logOpen);
    history.setAttribute('aria-expanded', String(logOpen));
    properties.ariaPressed = String(!logOpen && expanded);
    properties.setAttribute('aria-expanded', String(!logOpen && expanded));
    selector.disabled = stroke;
    selector.value = active;
    for (const [k, b] of choices) {
      b.disabled = stroke;
      b.ariaPressed = String(k === active);
    }
    for (const [k, b] of tools) {
      b.ariaPressed = String(k === s.mode);
      b.disabled = stroke && k !== 'pen' && k !== 'pan';
    }
    scene.svg.dataset['tool'] = s.mode;
    label.textContent = size(b.w) + ' × ' + size(b.h);
    zoom.textContent = scene.zoom + '%';
    const msg = s.problem || s.message ? s.message : s.hint;
    if (status.textContent !== msg) status.textContent = msg;
    status.classList.toggle('ol-error', s.problem);
    note.textContent = stroke
      ? 'Pen draft · ' + unit
      : s.changed
        ? 'Preview · Recheck contacts, support and cuts after applying.'
        : 'Original cabinet · ' + unit;
    undo.disabled = s.history.index === 0 || s.dragging;
    redo.disabled = s.history.index >= s.history.entries.length - 1 || s.dragging;
    cancel.hidden = applyButton.hidden = stroke;
    applyButton.disabled = !s.changed || s.dragging;
    exportButton.disabled = stroke || s.dragging;
    closePath.hidden = abandon.hidden = !stroke;
    closePath.disabled = (s.state.draft?.points.length ?? 0) < 3 || s.dragging;
    update();
    resolveLog();
  };
  function adapt() {
    // Hiding a focused measurement would fire change and commit the draft.
    const focused = document.activeElement;
    expanded = small.matches && (logOpen || inspector.contains(focused));
    s.show(s.message, s.problem);
    if (focused && inspector.contains(focused)) focused.scrollIntoView({ block: 'nearest' });
  }
  small.addEventListener('change', adapt);
  const observer = new ResizeObserver(() => {
    if (!s.dragging && dialog.open) {
      scene.fit(s.state);
      s.show(s.message, s.problem);
    }
  });
  dialog.addEventListener('cancel', (e) => {
    if (s.dragging) {
      e.preventDefault();
      abort();
      return;
    }
    if (logOpen || (small.matches && expanded)) {
      e.preventDefault();
      pane(false, false);
      return;
    }
    if (!confirmExit()) e.preventDefault();
  });
  dialog.addEventListener(
    'close',
    () => {
      observer.disconnect();
      small.removeEventListener('change', adapt);
      dialog.remove();
      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        !document.querySelector('dialog[open]')
      )
        previous.focus({ preventScroll: true });
    },
    { once: true },
  );
  panel.querySelector('#outline-draw')?.addEventListener('click', () => {
    if (small.matches) pane(false, false);
    scene.svg.focus({ preventScroll: true });
  });
  panel.querySelector('#outline-operation')?.addEventListener('change', () => {
    if (small.matches) pane(false, false);
  });
  $('workspace').append(dialog);
  showDialog(dialog);
  scene.fit(s.state);
  s.show();
  observer.observe(scene.svg);
  scene.svg.focus({ preventScroll: true });
}
