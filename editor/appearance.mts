import { palettes } from '../vendor/themes.mjs';
import { $ } from './dom.mjs';
import { storage, THEME_KEY } from './storage.mjs';

export function initializeAppearance(): void {
  const root = document.documentElement;
  const palette = $('theme-palette'),
    mode = $('theme-mode');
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
  const saved = storage.get(THEME_KEY);
  const appearance = saved !== null && typeof saved === 'object' ? saved : null;
  const savedPalette = appearance && 'palette' in appearance ? appearance.palette : undefined;
  const savedMode = appearance && 'mode' in appearance ? appearance.mode : undefined;
  palette.value =
    palettes.find((p) => p.key === savedPalette)?.key ?? 'gaming/consoles/nintendo/nessy';
  mode.value = savedMode === 'light' ? 'light' : 'dark';
  function apply(): void {
    root.dataset['palette'] = palette.value;
    root.dataset['theme'] = mode.value;
    storage.set(THEME_KEY, { palette: palette.value, mode: mode.value });
  }
  apply();
  palette.addEventListener('change', apply);
  mode.addEventListener('change', apply);
}
