// Pointer capture belongs to the camera. Remember the actual painted target
// before capture, and discard a pending tap as soon as it becomes a gesture.
export interface Selection {
  ids: () => readonly string[];
  pick: (id: string, add: boolean) => void;
}
const targets = '[data-raised],[data-control],[data-under]';
const identity = (node: Element) =>
  node.getAttribute('data-raised') ??
  node.getAttribute('data-control') ??
  node.getAttribute('data-under');

export function controlPicking(svg: SVGSVGElement, selection: Selection) {
  let tap: { pointer: number; id: string; x: number; y: number; add: boolean } | undefined;
  const down = new Set<number>();
  svg.addEventListener('pointerdown', (e) => {
    tap = undefined;
    if (e.button !== 0) return;
    down.add(e.pointerId);
    if (down.size !== 1 || !e.isPrimary || e.ctrlKey || e.metaKey || e.altKey) return;
    const shape = e.target instanceof Element ? e.target.closest(targets) : null;
    const id = shape && identity(shape);
    if (id) tap = { pointer: e.pointerId, id, x: e.clientX, y: e.clientY, add: e.shiftKey };
  });
  const moved = (e: PointerEvent) => !tap || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 4;
  svg.addEventListener('pointermove', (e) => {
    if (tap?.pointer !== e.pointerId) return;
    if (moved(e)) tap = undefined;
    else e.stopImmediatePropagation();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    svg.addEventListener(name, (e) => {
      down.delete(e.pointerId);
      if (tap?.pointer !== e.pointerId) return;
      const chosen = tap,
        pick = name === 'pointerup' && !moved(e);
      tap = undefined;
      if (pick) selection.pick(chosen.id, chosen.add);
    });
  return () => {
    const ids = new Set(selection.ids());
    for (const shape of svg.querySelectorAll(targets))
      shape.toggleAttribute('data-picked', ids.has(identity(shape) ?? ''));
  };
}

export function modelOption(bar: HTMLElement, id: string, label: string, checked = false) {
  const input = document.createElement('input');
  input.id = id;
  input.type = 'checkbox';
  input.checked = checked;
  const option = document.createElement('label');
  option.className = 'model-option';
  option.append(input, label);
  bar.append(option);
  return input;
}
