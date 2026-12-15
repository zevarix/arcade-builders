import { el } from './dom.mjs';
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
const paths = {
  undo: 'M9 5 3 11l6 6 M4 11h10q7 0 7 8',
  redo: 'm15 5 6 6-6 6 M20 11H10q-7 0-7 8',
  zoom: 'M10 3a7 7 0 1 0 .01 0M15 15l6 6M7 10h6M10 7v6',
  minus: 'M10 3a7 7 0 1 0 .01 0M15 15l6 6M7 10h6',
  fit: 'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M7 8h10v8H7z',
  alert: 'M12 3 2 20h20zM12 9v4m0 3h.1',
  info: 'M12 2a10 10 0 1 0 .01 0M12 8h.01M12 11v5',
};
export function icon(name: keyof typeof paths) {
  const svg = el('svg', { class: 'glyph', 'aria-hidden': 'true', viewBox: '0 0 24 24' });
  svg.append(el('path', { d: paths[name] }));
  return svg;
}
