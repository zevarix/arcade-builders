// Keep platform alternatives, chord separators and pointer gestures off the key faces.
const primary = ['Ctrl', '/', 'Command'] as const;
const combinations = {
  save: [...primary, 'S'],
  undo: [...primary, 'Z'],
  redo: [...primary, 'Shift', 'Z'],
  redoY: ['Ctrl', 'Y'],
  select: ['V'],
  measure: ['M'],
  edit: ['F2'],
  duplicate: ['D'],
  remove: ['Delete', '/', 'Backspace'],
  choose: ['Enter', '/', 'Space'],
  toggle: ['Shift', 'Space'],
  shiftClick: ['Shift', 'click'],
  nudge: ['arrows'],
  larger: ['Shift', 'arrows'],
  escape: ['Esc'],
} as const;

export type Shortcut = keyof typeof combinations;

function keycap(label: string): HTMLElement {
  const key = document.createElement('kbd');
  if (label === 'Command') {
    const symbol = document.createElement('span');
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = '⌘';
    key.append(symbol, ' ');
  }
  key.append(label);
  return key;
}

function arrows() {
  const group = document.createElement('span');
  group.className = 'arrow-keys';
  const name = document.createElement('span');
  name.className = 'sr-only';
  name.textContent = 'Arrow keys';
  group.append(name);
  for (const arrow of ['←', '↑', '↓', '→']) {
    const key = keycap(arrow);
    key.setAttribute('aria-hidden', 'true');
    group.append(key);
  }
  return group;
}

export function shortcut(name: Shortcut): HTMLElement {
  const result = document.createElement('span');
  result.className = 'key-combo';
  const parts = combinations[name];
  for (const [i, part] of parts.entries()) {
    if (part === '/') {
      result.append(' / ');
      continue;
    }
    if (i && parts[i - 1] !== '/') result.append(' + ');
    result.append(part === 'arrows' ? arrows() : part === 'click' ? part : keycap(part));
  }
  return result;
}
