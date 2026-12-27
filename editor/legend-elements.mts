export function node<K extends keyof HTMLElementTagNameMap>(tag: K, name = '', text = '') {
  const e = document.createElement(tag);
  if (name) e.className = name;
  if (text) e.textContent = text;
  return e;
}
export function button(text: string, click: (() => void) | null, name = '') {
  const b = node('button', name, text);
  b.type = 'button';
  b.onclick = click;
  return b;
}
