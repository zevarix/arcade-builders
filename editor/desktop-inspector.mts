import { $, units } from './dom.mjs';
import { element, button, move } from './desktop-dom.mjs';
import { storage } from './storage.mjs';
import { shortcut } from './keycaps.mjs';
import type { Component, Design, PanelPattern } from '../model.mjs';

export interface WorkspaceState {
  design: Design;
  part: Component | undefined;
  group: string | undefined;
  temporary: string[] | null;
}
const panels = ['panel', 'controls', 'groups', 'selected', 'artwork'] as const;
export type Panel = (typeof panels)[number];

function resizeInspector() {
  const key = 'arcade-planner/desktop-inspector-width';
  const grip = element('grip');
  const saved = storage.get(key);
  let preferred = typeof saved === 'number' && Number.isFinite(saved) ? saved : 348;
  function render() {
    const max = Math.max(310, Math.min(560, Math.floor(innerWidth * 0.45)));
    const width = Math.max(310, Math.min(max, preferred));
    element('desk').style.setProperty('--inspector', width + 'px');
    grip.setAttribute('aria-valuemax', String(max));
    grip.setAttribute('aria-valuenow', String(width));
  }
  function set(value: number) {
    preferred = Math.round(value);
    render();
    preferred = Number(grip.getAttribute('aria-valuenow'));
  }
  grip.onpointerdown = (e) => {
    if (e.button === 0) {
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
    }
  };
  grip.onpointermove = (e) => {
    if (grip.hasPointerCapture(e.pointerId)) set(innerWidth - e.clientX);
  };
  grip.onlostpointercapture = () => storage.set(key, preferred);
  grip.ondblclick = () => {
    set(348);
    storage.set(key, preferred);
  };
  grip.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      set(element('dock').offsetWidth + (e.key === 'ArrowLeft' ? 16 : -16));
      storage.set(key, preferred);
    }
  };
  window.addEventListener('resize', render);
  render();
}

function prepareControls() {
  const list = $('part-list');
  list.size = 11;
  const query = document.createElement('input');
  query.type = 'search';
  query.placeholder = 'Find a control…';
  query.setAttribute('aria-label', 'Find a control');
  list.before(query);
  function filter() {
    const term = query.value.trim().toLowerCase();
    for (const option of list.options)
      option.hidden = !option.textContent.toLowerCase().includes(term);
  }
  query.oninput = filter;
  query.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    const first = Array.from(list.options).find((o) => !o.hidden && o.value);
    if (first) {
      e.preventDefault();
      list.value = first.value;
      list.dispatchEvent(new Event('change'));
    }
  };
  return filter;
}

function artworkEditor(update: (pattern: PanelPattern) => void) {
  let current: PanelPattern | undefined;
  return (pattern: PanelPattern | undefined) => {
    if (pattern === current) return;
    current = pattern;
    const fields = element('liveart');
    fields.replaceChildren();
    if (!pattern) return;
    fields.className = 'fields colors';
    function field(
      name: string,
      type: 'color' | 'number',
      value: string,
      apply: (input: HTMLInputElement) => PanelPattern,
    ) {
      const label = document.createElement('label');
      label.textContent = name;
      const input = document.createElement('input');
      input.type = type;
      input.value = value;
      input.onchange = () => {
        current = undefined;
        update(apply(input));
      };
      label.append(input);
      fields.append(label);
    }
    if (pattern.background)
      field('Background', 'color', pattern.background, (i) => ({
        ...pattern,
        background: i.value,
      }));
    field('Angle (°)', 'number', String(pattern.angle), (i) => ({
      ...pattern,
      angle: i.valueAsNumber,
    }));
    pattern.bands.forEach((band, index) =>
      field('Band ' + (index + 1), 'color', band.color, (i) => ({
        ...pattern,
        bands: pattern.bands.map((item, n) => (n === index ? { ...item, color: i.value } : item)),
      })),
    );
  };
}

export function initializeDock(update: (pattern: PanelPattern) => void) {
  const desk = element('desk');
  function toggle(visible: boolean) {
    desk.classList.toggle('closed', !visible);
    button('d-inspector').setAttribute('aria-pressed', String(visible));
  }
  function show(name: Panel, expand = true) {
    if (expand) toggle(true);
    for (const key of panels) {
      const tab = button('tab-' + key);
      tab.setAttribute('aria-selected', String(key === name));
      tab.tabIndex = key === name ? 0 : -1;
      element('pane-' + key).hidden = key !== name;
    }
  }
  function selected(expand = true) {
    show('selected', expand);
    element('pane-selected').scrollTop = 0;
  }
  for (const [i, key] of panels.entries()) {
    const tab = button('tab-' + key);
    tab.onclick = () => show(key);
    tab.onkeydown = (e) => {
      const offset = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      const target =
        e.key === 'Home'
          ? panels[0]
          : e.key === 'End'
            ? panels.at(-1)
            : offset
              ? panels.at((i + offset) % panels.length)
              : undefined;
      if (!target) return;
      e.preventDefault();
      show(target);
      button('tab-' + target).focus();
    };
  }
  button('d-inspector').onclick = () => toggle(desk.classList.contains('closed'));
  for (const [slot, section] of [
    ['panel-slot', $('enclosure-inspector')],
    ['controls-slot', $('components-inspector')],
    ['groups-slot', $('arrangement-inspector')],
    ['selected-slot', $('part-inspector')],
  ] as const) {
    move(slot, section);
  }
  const geometry = $('part-x').closest('.fields');
  const body = $('part-inspector').querySelector('.inspector-body');
  if (!body || !geometry) throw Error('Missing component inspector');
  const heading = document.createElement('h3');
  heading.className = 'sub';
  heading.textContent = 'Appearance';
  body.prepend(geometry, $('part-group'), heading);
  body.append($('inspector-focus-canvas'));
  move(
    'panelOptions',
    $('plan-enclosure'),
    $('plan-dock'),
    $('panel-pockets'),
    $('connect-pockets'),
  );
  move('panelExtra', element('palette-picker'), $('theme-mode'));
  move('artoptions', $('panel-artwork'), $('panel-decals'), $('panel-image'));
  const filter = prepareControls();
  const art = artworkEditor(update);
  $('part-list').addEventListener('change', () => {
    selected();
    $('part-name').focus();
  });
  resizeInspector();
  show('selected');
  function refresh({ design, part, group, temporary }: WorkspaceState, multi: boolean) {
    filter();
    art(design.panelPattern);
    const single = !!part && !temporary;
    element('selhead').hidden = !single;
    element('pickinfo').hidden = single;
    element('selectionName').textContent = part?.label ?? '';
    element('selectionType').textContent = [
      group,
      part?.kind === 'stick' ? 'Joystick' : part?.kind,
      part?.hardwareProfileId,
    ]
      .filter(Boolean)
      .join(' · ');
    element('size-title').textContent = 'Position & size · ' + units();
    if (!single) {
      element('picked-count').textContent = temporary
        ? temporary.length + ' selected'
        : 'No selection';
      const help = element('pick-help');
      if (temporary && !multi)
        help.replaceChildren(shortcut('shiftClick'), ' to adjust the selection.');
      else
        help.textContent = temporary
          ? 'Click controls to adjust the selection.'
          : 'Add a part from Controls to get started.';
      element('pickactions').hidden = !temporary;
      element('pickednames').replaceChildren(
        ...design.parts
          .filter((p) => temporary?.includes(p.id))
          .map((p) => {
            const n = document.createElement('div');
            n.textContent = p.label;
            return n;
          }),
      );
      button('d-group').disabled = !temporary?.length;
      button('d-motion').disabled = !temporary?.length;
    }
  }
  return { show, selected, refresh };
}
