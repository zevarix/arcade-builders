import { palettes } from '../vendor/themes.mjs';
import { loadStyles } from './dom.mjs';

await loadStyles('./palette-picker.css');

function position(list: HTMLElement, trigger: HTMLElement) {
  const box = trigger.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const width = Math.min(Math.max(292, box.width), clientWidth - 16);
  const above = box.top - 12,
    below = clientHeight - box.bottom - 12;
  const up = below < 360 && above > below;
  const left = box.left > clientWidth / 2 ? box.right - width : box.left;
  list.style.width = width + 'px';
  list.style.left = Math.max(8, Math.min(left, clientWidth - width - 8)) + 'px';
  list.style.maxHeight = Math.min(420, up ? above : below) + 'px';
  list.style.bottom = up ? clientHeight - box.top + 4 + 'px' : 'auto';
  list.style.top = up ? 'auto' : box.bottom + 4 + 'px';
}

export function openPaletteList(
  list: HTMLElement,
  trigger: HTMLButtonElement,
  select: HTMLSelectElement,
  row: (palette: (typeof palettes)[number]) => HTMLElement,
  keys: string[],
): void {
  const groups = new Map<string, HTMLElement>();
  const active = palettes.findIndex((p) => p.key === select.value);
  const choices = palettes.map((palette, index) => {
    let group = groups.get(palette.collection);
    if (!group) {
      group = document.createElement('div');
      group.role = 'group';
      group.ariaLabel = palette.group;
      const heading = document.createElement('strong');
      heading.textContent = palette.group;
      heading.ariaHidden = 'true';
      group.append(heading);
      groups.set(palette.collection, group);
    }
    const option = row(palette);
    option.role = 'option';
    option.ariaSelected = String(index === active);
    option.tabIndex = -1;
    option.onclick = () => {
      list.hidePopover();
      trigger.focus({ preventScroll: true });
      if (select.value === palette.key) return;
      select.value = palette.key;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    group.append(option);
    return option;
  });
  list.replaceChildren(...groups.values());
  position(list, trigger);
  const lifetime = new AbortController();
  list.addEventListener(
    'beforetoggle',
    () => {
      lifetime.abort();
      list.onkeydown = null;
      list.replaceChildren();
    },
    { once: true },
  );
  const reposition = (e: Event) => {
    if (e.target === list) return;
    const rect = trigger.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= innerHeight || !rect.width) list.hidePopover();
    else position(list, trigger);
  };
  window.addEventListener('resize', reposition, { signal: lifetime.signal });
  document.addEventListener('scroll', reposition, { capture: true, signal: lifetime.signal });

  let cursor = active,
    prefix = '',
    last = 0;
  function navigate(key: string) {
    if (key.length > 1) prefix = '';
    switch (key) {
      case 'ArrowUp':
        cursor--;
        break;
      case 'ArrowDown':
        cursor++;
        break;
      case 'Home':
        cursor = 0;
        break;
      case 'End':
        cursor = choices.length - 1;
        break;
      case 'PageUp':
      case 'PageDown': {
        const rows = Math.max(
          1,
          Math.floor(list.clientHeight / (choices[cursor]?.offsetHeight ?? 34)) - 1,
        );
        cursor += key === 'PageUp' ? -rows : rows;
        break;
      }
      default: {
        if (key.length !== 1) return false;
        const time = performance.now();
        prefix = (time - last < 800 ? prefix : '') + key.toLowerCase();
        last = time;
        const match = () => palettes.findIndex((p) => p.name.toLowerCase().startsWith(prefix));
        let index = match();
        if (index < 0) {
          prefix = key.toLowerCase();
          index = match();
        }
        if (index >= 0) cursor = index;
      }
    }
    cursor = Math.min(choices.length - 1, Math.max(0, cursor));
    return true;
  }
  function focus(center = false) {
    const option = choices[cursor];
    if (!option) return;
    option.focus({ preventScroll: true });
    const offset = option.offsetTop;
    if (cursor === 0) list.scrollTop = 0;
    else if (center) list.scrollTop = offset - (list.clientHeight - option.offsetHeight) / 2;
    else if (offset < list.scrollTop) list.scrollTop = offset;
    else if (offset + option.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = offset + option.offsetHeight - list.clientHeight;
  }
  list.onkeydown = (event) => {
    event.stopPropagation();
    if (event.key === 'Tab' || event.key === 'Escape') {
      if (event.key === 'Escape') event.preventDefault();
      list.hidePopover();
      trigger.focus({ preventScroll: true });
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    const wordBreak = prefix && performance.now() - last < 800;
    if (event.key === 'Enter' || (event.key === ' ' && !wordBreak)) {
      event.preventDefault();
      choices[cursor]?.click();
    } else if (navigate(event.key)) {
      event.preventDefault();
      focus();
    }
  };
  for (const key of keys) navigate(key);
  focus(true);
}
