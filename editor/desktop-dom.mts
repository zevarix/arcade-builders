import { el, factor, shown, readout } from './dom.mjs';
export function element(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw Error('Missing workspace element ' + id);
  return e;
}
export function button(id: string): HTMLButtonElement {
  const e = element(id);
  if (!(e instanceof HTMLButtonElement)) throw Error('Expected button ' + id);
  return e;
}
export function move(dest: string, ...items: HTMLElement[]) {
  element(dest).append(...items);
}
export function announce(target: HTMLElement, text: string | DocumentFragment, problem = false) {
  target.replaceChildren(text);
  target.classList.toggle('problem', problem);
}

export const studioIcons = {
  controller: 'M3 14H21V20H3ZM8 14V9M8 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6M14 11h1M18 11h1',
  cabinet: 'M5 21V3h11l2 4h-4l-1 5 6 1v3h-2v5zM5 7h9m-1 5H9',
  artwork:
    'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM3 17l6-6 5 5 3-3 4 4M15 7a1.5 1.5 0 1 0 .01 0',
  budget: 'M5 21V3h14v18l-3.5-2-3.5 2-3.5-2zM9 7h6m-6 4h3m3 0h.2M9 15h6',
  wiring:
    'M5 3a2.5 2.5 0 1 0 .01 0M19 16a2.5 2.5 0 1 0 .01 0M7.5 5.5H15a3.25 3.25 0 0 1 0 6.5H9a3.25 3.25 0 0 0 0 6.5h7.5',
  project:
    'M3 18V6q0-1.5 1.5-1.5H10l2.5 3H20q1.5 0 1.5 1.5v9q0 1.5-1.5 1.5H4.5Q3 19.5 3 18ZM3 10h18',
  encoders:
    'M5.5 5.5h13v13h-13zM9 9h6v6H9ZM9 2.5v3m6-3v3M9 18.5v3m6-3v3M2.5 9h3m-3 6h3m13-6h3m-3 6h3',
  costs:
    'M7 3h10q2 0 2 2v14q0 2-2 2H7q-2 0-2-2V5q0-2 2-2ZM8.5 8h7m-7 5h.2m3.2 0h.2m3.2 0h.2m-7 4h.2m3.2 0h.2m3.2 0h.2',
  workshop: 'M2.5 8h19v4h-19zM5 12v9m14-9v9M5 17h14M6 8V4h6v4M9 4V2.5M16 8V5h4v3',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
  measure: 'M2 15 15 2l7 7L9 22ZM6 11l3.5 3.5M9 8l2 2m1-5 3.5 3.5',
  undo: 'M9 6 3 12l6 6M3 12h10c5 0 8 2 8 7',
} as const;

export const destinations = {
  Controller: studioIcons.controller,
  Cabinet: studioIcons.cabinet,
  Artwork: studioIcons.artwork,
  Budget: studioIcons.budget,
  Wiring: studioIcons.wiring,
};
export function setSubject(el: HTMLButtonElement, name: keyof typeof destinations) {
  el.replaceChildren(glyph(destinations[name]), name);
}

const paths = {
  undo: studioIcons.undo,
  redo: 'm15 5 6 6-6 6 M20 11H10q-7 0-7 8',
  zoom: 'M10 3a7 7 0 1 0 .01 0M15 15l6 6M7 10h6M10 7v6',
  minus: 'M10 3a7 7 0 1 0 .01 0M15 15l6 6M7 10h6',
  fit: 'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M7 8h10v8H7z',
  alert: 'M12 3 2 20h20zM12 9v4m0 3h.1',
  info: 'M12 2a10 10 0 1 0 .01 0M12 8h.01M12 11v5',
};
export function icon(name: keyof typeof paths) {
  return glyph(paths[name]);
}
export function iconAction(control: HTMLButtonElement, name: keyof typeof paths, label: string) {
  control.replaceChildren(icon(name));
  control.title = label;
  control.setAttribute('aria-label', label);
}
export function glyph(d: string) {
  const svg = el('svg', { class: 'glyph', 'aria-hidden': 'true', viewBox: '0 0 24 24' });
  svg.append(el('path', { d }));
  return svg;
}

type Plane<T> = readonly [value: T, label: string];
export function viewSwitcher<T extends string>(
  bar: HTMLElement,
  label: string,
  planes: readonly [Plane<T>, ...Plane<T>[]],
  choose: (target: T | '3d') => void,
) {
  bar.classList.add('studio-views');
  bar.role = 'group';
  bar.setAttribute('aria-label', label);
  let planar = planes[0][0];
  function add(value: string, text: string, run: () => void) {
    const control = document.createElement('button');
    control.type = 'button';
    control.dataset['view'] = value;
    control.textContent = text;
    control.onclick = run;
    bar.append(control);
    return control;
  }
  const drawings = planes.map(([value, text]) => ({
    value,
    control: add(value, text, () => choose(value)),
  }));
  const flat = add('2d', '2D', () => choose(planar));
  const model = add('3d', '3D', () => choose('3d'));
  let previous: T | '3d' | undefined;
  // Only remember a drawing once the workspace has accepted the change.
  return (active: T | '3d') => {
    if (active === previous) return;
    previous = active;
    if (active !== '3d') planar = active;
    for (const { value, control } of drawings) control.ariaPressed = String(active === value);
    flat.ariaPressed = String(active !== '3d');
    model.ariaPressed = String(active === '3d');
  };
}

export function inspectorTabs<T>(
  keys: readonly T[],
  tabFor: (key: T) => HTMLButtonElement,
  panelFor: (key: T) => HTMLElement,
  activate: (key: T, expand: boolean) => void,
) {
  const items = keys.map((key) => ({ key, tab: tabFor(key), panel: panelFor(key) }));
  function show(key: T, expand = true) {
    for (const item of items) {
      const active = item.key === key;
      item.tab.ariaSelected = String(active);
      item.tab.tabIndex = active ? 0 : -1;
      item.panel.hidden = !active;
    }
    activate(key, expand);
  }
  for (const [i, { key, tab, panel }] of items.entries()) {
    tab.role = 'tab';
    tab.setAttribute('aria-controls', panel.id);
    panel.role = 'tabpanel';
    panel.setAttribute('aria-labelledby', tab.id);
    tab.onclick = () => show(key);
    tab.onkeydown = (e) => {
      const index = { Home: 0, End: -1, ArrowLeft: i - 1, ArrowRight: (i + 1) % items.length }[
        e.key
      ];
      if (index === undefined) return;
      const next = items.at(index);
      if (!next) return;
      e.preventDefault();
      show(next.key);
      next.tab.focus();
    };
  }
  return show;
}

export function fieldGrid(...items: HTMLElement[]) {
  const grid = document.createElement('div');
  grid.className = 'fields';
  grid.append(...items);
  return grid;
}

export function labeledField(
  title: string,
  control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
) {
  const label = document.createElement('label');
  label.textContent = title;
  label.append(control);
  return label;
}

export function decimalInput(input = document.createElement('input')) {
  input.type = 'number';
  input.step = 'any';
  input.inputMode = 'decimal';
  input.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing && !input.form) {
      // A change handler may open a confirmation and focus its first button.
      // Keep the Enter that committed the field from activating that button.
      event.preventDefault();
      input.blur();
    }
  };
  return input;
}

// A blank is distinct from a partial number. Keep the model's full precision
// when a builder retypes the rounded display, including trailing zeros.
export function readDecimal(
  input: HTMLInputElement,
  current: number | null,
  displayed = current === null ? '' : shown(current),
  scale = factor(),
) {
  if (input.validity.badInput) return undefined;
  if (input.value === '') return null;
  return displayed !== '' && input.valueAsNumber === Number(displayed)
    ? current
    : input.valueAsNumber / scale;
}

export function inspectorFields(
  save: () => void,
  invalid: (title: string) => void,
  compact = false,
) {
  function amount(
    title: string,
    value: number | null,
    change: (n: number | null) => void,
    raw = false,
  ) {
    const input = decimalInput();
    input.placeholder = 'Unknown';
    function display() {
      const measured = value === null ? null : value * (raw ? 1 : factor());
      input.value =
        value === null || measured === null
          ? ''
          : raw || compact
            ? readout(measured)
            : shown(value);
      if ((raw || compact) && measured !== null && input.valueAsNumber !== measured) {
        input.title = 'Stored value · ' + measured;
        input.setAttribute('aria-description', input.title);
      } else {
        input.removeAttribute('title');
        input.removeAttribute('aria-description');
      }
      return input.value;
    }
    let displayed = display();
    input.onchange = () => {
      const next = readDecimal(input, value, displayed, raw ? 1 : factor());
      if (next === undefined) return invalid(title);
      if (next === value) return;
      value = next;
      displayed = display();
      change(next);
      save();
    };
    return labeledField(title, input);
  }
  function note(
    title: string,
    value: string,
    change: (text: string) => void,
    max = 120,
    placeholder = 'Unknown',
    wrap = false,
  ) {
    const input = wrap ? document.createElement('textarea') : document.createElement('input');
    if (input instanceof HTMLTextAreaElement) input.rows = 4;
    input.maxLength = max;
    input.value = value;
    input.placeholder = placeholder;
    input.onchange = () => {
      const next = input.value.replace(/[\r\n]+/g, ' ').trim();
      input.value = next;
      if (next === value) return;
      value = next;
      change(next);
      save();
    };
    return labeledField(title, input);
  }
  return { amount, note };
}

export function choiceField<T extends string>(
  id: string,
  title: string,
  choices: readonly (readonly [T, string])[],
  value: T,
  change: (key: T) => void,
) {
  const select = document.createElement('select');
  select.id = id;
  for (const [key, text] of choices) select.add(new Option(text, key, false, key === value));
  select.onchange = () => {
    const choice = choices[select.selectedIndex];
    if (choice?.[0] === select.value) change(choice[0]);
  };
  return labeledField(title, select);
}
