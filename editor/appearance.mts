import { palettes } from '../vendor/themes.mjs';
import { $ } from './dom.mjs';
import { storage, THEME_KEY } from './storage.mjs';

type ThemeMode = 'light' | 'dark';

function parseMode(value: unknown): ThemeMode | null {
  return value === 'light' || value === 'dark' ? value : null;
}

function readAppearance(): { palette: string; mode: ThemeMode | null } {
  const saved = storage.get(THEME_KEY);
  const appearance = saved !== null && typeof saved === 'object' ? saved : null;
  const savedPalette = appearance && 'palette' in appearance ? appearance.palette : undefined;
  const savedMode = appearance && 'mode' in appearance ? appearance.mode : undefined;
  // Older snapshots stored collection paths with the palette ID as the last segment.
  // IDs are globally unique; the path is not part of the selection identity.
  const id =
    typeof savedPalette === 'string' && /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(savedPalette)
      ? savedPalette.split('/').at(-1)
      : undefined;
  return {
    palette:
      palettes.find((p) => p.key === id)?.key ??
      (document.documentElement.classList.contains('desktop') ? 'studio-slate' : 'nessy'),
    mode: parseMode(savedMode),
  };
}

function paletteRow(p: (typeof palettes)[number]) {
  const row = document.createElement('span');
  row.className = 'palette-row';
  const name = document.createElement('span');
  name.textContent = p.name;
  row.append(name);
  for (const color of p.pop) {
    const square = document.createElement('i');
    square.style.backgroundColor = color.hex;
    row.append(square);
  }
  return row;
}

export function initializeAppearance(): void {
  const root = document.documentElement;
  const palette = $('theme-palette');
  const control = $('theme-mode');
  const buttons = control.querySelectorAll<HTMLButtonElement>('button[data-mode]');
  const system = matchMedia('(prefers-color-scheme: dark)');
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const p of palettes) {
    let group = groups.get(p.collection);
    if (!group) {
      group = document.createElement('optgroup');
      group.label = p.group;
      groups.set(p.collection, group);
    }
    group.append(new Option(p.name, p.key));
  }
  palette.replaceChildren(...groups.values());

  // The original select remains the fallback and the only source of change events.
  const trigger = document.createElement('button');
  const list = document.createElement('div');
  if ('showPopover' in list) {
    const label = palette.labels.item(0);
    trigger.id = 'palette-button';
    trigger.type = 'button';
    trigger.ariaExpanded = 'false';
    trigger.setAttribute('aria-haspopup', 'listbox');
    list.id = 'palette-list';
    list.popover = 'auto';
    list.role = 'listbox';
    list.ariaLabel = 'Interface palette';
    trigger.popoverTargetElement = list;
    trigger.setAttribute('aria-controls', list.id);
    palette.after(trigger, list);
    palette.hidden = true;
    if (label) label.htmlFor = trigger.id;
    // Buffer type-ahead while the lazy picker and stylesheet load.
    const keys: string[] = [];
    trigger.onkeydown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || (event.key === ' ' && !keys.length))
        return;
      if (event.key.length === 1 || ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        keys.push(event.key);
        if (!list.matches(':popover-open')) trigger.click();
      }
    };
    list.onbeforetoggle = (event) => {
      trigger.ariaExpanded = String(event.newState === 'open');
      if (event.newState !== 'open') keys.length = 0;
    };
    // A cached import can resolve during beforetoggle, before :popover-open matches.
    list.ontoggle = (event) => {
      if (event.newState !== 'open') return;
      void import('./palette-picker.mjs').then(
        ({ openPaletteList }) => {
          if (list.matches(':popover-open') && !list.firstChild)
            openPaletteList(list, trigger, palette, paletteRow, keys.splice(0));
        },
        () => {
          list.hidePopover();
          trigger.remove();
          palette.hidden = false;
          if (label) label.htmlFor = palette.id;
          palette.focus();
        },
      );
    };
  }
  const saved = readAppearance();
  palette.value = saved.palette;
  let preference = saved.mode;
  function render(): void {
    const mode = preference ?? (system.matches ? 'dark' : 'light');
    const current = palettes.find((p) => p.key === palette.value);
    if (current && trigger.isConnected && trigger.value !== current.key) {
      trigger.value = current.key;
      trigger.replaceChildren(paletteRow(current));
      trigger.ariaLabel = 'Interface palette, ' + current.name;
      trigger.title = current.name;
      if (list.matches(':popover-open')) list.hidePopover();
    }
    root.dataset['palette'] = palette.value;
    root.dataset['theme'] = mode;
    for (const button of buttons)
      button.setAttribute('aria-pressed', String(button.dataset['mode'] === mode));
  }
  function persist(): void {
    // Changing only the palette must not turn the system default into an
    // explicit mode preference. Keep the original storage key/shape.
    storage.set(THEME_KEY, {
      palette: palette.value,
      ...(preference === null ? {} : { mode: preference }),
    });
  }
  render();
  control.dataset['ready'] = 'true';
  palette.addEventListener('change', () => {
    render();
    persist();
  });
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const mode = parseMode(button.dataset['mode']);
      if (!mode) return;
      preference = mode;
      render();
      persist();
    });
  }
  system.addEventListener('change', () => {
    if (preference === null) render();
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== THEME_KEY && event.key !== null) return;
    const next = readAppearance();
    palette.value = next.palette;
    preference = next.mode;
    render();
  });
}
