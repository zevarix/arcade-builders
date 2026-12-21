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

export interface Movement {
  enabled: () => boolean;
  start: (id: string) => ((dx: number, dy: number) => void) | undefined;
  finish: (commit: boolean) => void;
  settled: () => void;
}

export function controlPicking(svg: SVGSVGElement, selection: Selection, move?: Movement) {
  let tap:
    | { pointer: number; id: string; x: number; y: number; add: boolean; dragged: boolean }
    | undefined;
  let preview: ReturnType<Movement['start']>;
  function end(commit = false) {
    const pending = !!tap;
    tap = undefined;
    if (preview) {
      preview = undefined;
      move?.finish(commit);
    }
    if (pending) move?.settled();
  }
  const down = new Set<number>();
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    end();
    // WebKit can take over the drag after the first move. The controller
    // handles selection and focus explicitly, including in Navigate.
    if (move) e.preventDefault();
    down.add(e.pointerId);
    if (down.size !== 1 || !e.isPrimary || e.ctrlKey || e.metaKey || e.altKey) return;
    const shape = e.target instanceof Element ? e.target.closest(targets) : null;
    const id = shape && identity(shape);
    if (id)
      tap = {
        pointer: e.pointerId,
        id,
        x: e.clientX,
        y: e.clientY,
        add: e.shiftKey,
        dragged: false,
      };
  });
  const moved = (e: PointerEvent) => !tap || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 4;
  svg.addEventListener('pointermove', (e) => {
    // A lost release can leave a pointer tracked after mouse or pen moves away.
    if (e.pointerType !== 'touch' && !(e.buttons & 1)) {
      down.delete(e.pointerId);
      if (tap?.pointer === e.pointerId) end();
      return;
    }
    if (tap?.pointer !== e.pointerId) return;
    if (!tap.dragged) {
      if (!moved(e)) {
        e.stopImmediatePropagation();
        return;
      }
      tap.dragged = true;
      if (!tap.add && move?.enabled()) preview = move.start(tap.id);
      if (!preview) {
        end();
        return;
      }
    }
    preview?.(e.clientX - tap.x, e.clientY - tap.y);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    svg.addEventListener(name, (e) => {
      down.delete(e.pointerId);
      if (tap?.pointer !== e.pointerId) return;
      const chosen = tap,
        pick = name === 'pointerup' && !chosen.dragged && !moved(e);
      if (name === 'pointerup') preview?.(e.clientX - chosen.x, e.clientY - chosen.y);
      end(name === 'pointerup');
      if (pick) selection.pick(chosen.id, chosen.add);
    });
  function sync() {
    const ids = new Set(selection.ids());
    for (const shape of svg.querySelectorAll(targets))
      shape.toggleAttribute('data-picked', ids.has(identity(shape) ?? ''));
  }
  return Object.assign(sync, { cancel: () => end(), pending: () => !!tap });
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
