import { $, el, shown, units } from './dom.mjs';
import type { Design } from '../model.mjs';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
function box(svg: SVGSVGElement): Box {
  const [x, y, width, height] = (svg.getAttribute('viewBox') ?? '').split(/\s+/).map(Number);
  if (
    x === undefined ||
    y === undefined ||
    width === undefined ||
    height === undefined ||
    ![x, y, width, height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0
  )
    throw Error('Invalid viewport.');
  return { x, y, width, height };
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export function initializeViewport(
  getDesign: () => Design,
  busy: () => boolean,
  changed: () => void,
) {
  const svg = $('layout'),
    trigger = $('viewport-tools');
  let fit = box(svg),
    zoom = 1,
    cx = fit.x + fit.width / 2,
    cy = fit.y + fit.height / 2;
  let pan = false;
  let gesture:
    { id: number; x: number; y: number; cx: number; cy: number; scale: number } | undefined;
  const controls = document.createElement('div');
  controls.id = 'viewport-controls';
  controls.className = 'actions';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Drawing viewport');
  const level = document.createElement('span');
  level.id = 'zoom-level';
  level.setAttribute('role', 'status');
  const button = (id: string, label: string, action: () => void) => {
    const b = document.createElement('button');
    b.id = id;
    b.type = 'button';
    b.textContent = label;
    b.style.minHeight = '44px';
    b.style.touchAction = 'manipulation';
    b.addEventListener('click', () => {
      if (busy()) return;
      endGesture();
      action();
    });
    return b;
  };
  const minus = button('zoom-out', 'Zoom −', () => {
    zoom = Math.max(1, zoom / 2);
    render();
  });
  const plus = button('zoom-in', 'Zoom +', () => {
    zoom = Math.min(4, zoom * 2);
    render();
  });
  const reset = button('fit-view', 'Fit view', () => {
    zoom = 1;
    render();
  });
  const panButton = button('pan-mode', 'Pan mode', () => {
    pan = !pan;
    render();
  });
  panButton.title = 'Drag with a mouse or pen. On touch, use the Pan direction buttons.';
  const directions = [
    ['pan-left', 'Pan left', -1, 0],
    ['pan-right', 'Pan right', 1, 0],
    ['pan-up', 'Pan up', 0, -1],
    ['pan-down', 'Pan down', 0, 1],
  ] as const;
  const arrows = directions.map(([id, label, dx, dy]) => {
    const b = button(id, label, () => {
      cx += (dx * fit.width) / zoom / 4;
      cy += (dy * fit.height) / zoom / 4;
      render();
    });
    return b;
  });
  const rulerLabel = document.createElement('label'),
    ruler = document.createElement('input');
  ruler.id = 'viewport-guides';
  ruler.type = 'checkbox';
  ruler.style.touchAction = 'manipulation';
  rulerLabel.className = 'check';
  rulerLabel.append(ruler, ' Rulers & center guides');
  ruler.addEventListener('change', render);
  controls.append(minus, level, plus, reset, panButton, ...arrows, rulerLabel);
  trigger.after(controls);
  trigger.hidden = true;
  // The viewport uses an unchanged aspect ratio and clips only the editor's
  // drawing; the exported SVG is produced independently from physical data.
  svg.style.overflow = 'hidden';
  function guides(v: Box): void {
    svg.querySelector('[data-viewport-guides]')?.remove();
    if (!ruler.checked) return;
    const scale = svg.getScreenCTM()?.a ?? 1;
    const fs = 12 / Math.max(scale, 0.01),
      step = units() === 'mm' ? 25 / 25.4 : 1;
    // Use larger integral ruler increments when labels would crowd.
    const pitch = step * Math.max(1, Math.ceil((fs * 3) / step));
    const layer = el('g', {
      'data-viewport-guides': 'true',
      'aria-hidden': 'true',
      'pointer-events': 'none',
    });
    const ink = 'var(--ink)',
      background = 'var(--panel)',
      h = fs * 2.5;
    const { width, depth } = getDesign().panel;
    layer.append(
      el('path', {
        d: 'M' + width / 2 + ' 0V' + depth + 'M0 ' + depth / 2 + 'H' + width,
        stroke: ink,
        'stroke-width': 1,
        'vector-effect': 'non-scaling-stroke',
        'stroke-dasharray': '6 4',
        fill: 'none',
      }),
    );
    layer.append(
      el('rect', {
        x: v.x,
        y: v.y,
        width: v.width,
        height: h,
        fill: background,
        'fill-opacity': 0.94,
      }),
      el('rect', {
        x: v.x,
        y: v.y,
        width: h,
        height: v.height,
        fill: background,
        'fill-opacity': 0.94,
      }),
    );
    const tick = (x: number, y: number, vertical: boolean) => {
      layer.append(
        el('path', {
          d: 'M' + x + ' ' + y + (vertical ? 'h' : 'v') + fs * 0.35,
          stroke: ink,
          'stroke-width': 1,
          'vector-effect': 'non-scaling-stroke',
        }),
      );
    };
    for (let n = Math.ceil((v.x + h) / pitch); n * pitch < v.x + v.width; n++) {
      const x = n * pitch;
      tick(x, v.y + h - fs * 0.35, false);
      layer.append(
        el(
          'text',
          { x, y: v.y + fs * 1.15, 'font-size': fs, fill: ink, 'text-anchor': 'middle' },
          shown(x),
        ),
      );
    }
    for (let n = Math.ceil((v.y + h) / pitch); n * pitch < v.y + v.height; n++) {
      const y = n * pitch;
      tick(v.x + h - fs * 0.35, y, true);
      layer.append(
        el('text', { x: v.x + fs * 0.25, y: y + fs * 0.35, 'font-size': fs, fill: ink }, shown(y)),
      );
    }
    layer.append(
      el('text', { x: v.x + fs * 0.25, y: v.y + fs * 1.15, 'font-size': fs, fill: ink }, units()),
    );
    svg.append(layer);
  }
  function render(): void {
    const width = fit.width / zoom,
      height = fit.height / zoom;
    cx = clamp(cx, fit.x + width / 2, fit.x + fit.width - width / 2);
    cy = clamp(cy, fit.y + height / 2, fit.y + fit.height - height / 2);
    const v = zoom === 1 ? fit : { x: cx - width / 2, y: cy - height / 2, width, height };
    svg.setAttribute('viewBox', [v.x, v.y, v.width, v.height].join(' '));
    level.textContent = zoom * 100 + '%';
    minus.disabled = reset.disabled = zoom === 1;
    plus.disabled = zoom === 4;
    panButton.disabled = zoom === 1;
    if (zoom === 1) pan = false;
    panButton.setAttribute('aria-pressed', String(pan));
    panButton.style.boxShadow = pan ? 'inset 0 0 0 2px var(--ink)' : '';
    svg.style.cursor = pan ? 'grab' : '';
    for (const b of arrows) b.disabled = zoom === 1;
    guides(v);
    changed();
  }
  // The normal drawing render supplies the fit rectangle. Persist the
  // camera across edits and unit/view changes; a changed panel fits anew.
  function endGesture(): void {
    if (!gesture) return;
    const id = gesture.id;
    gesture = undefined;
    if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id);
  }
  function refresh(): void {
    endGesture();
    const next = box(svg);
    if (
      next.x !== fit.x ||
      next.y !== fit.y ||
      next.width !== fit.width ||
      next.height !== fit.height
    ) {
      fit = next;
      zoom = 1;
      gesture = undefined;
      pan = false;
    }
    render();
  }
  svg.addEventListener(
    'pointerdown',
    (e) => {
      if (gesture) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (
        !pan ||
        busy() ||
        !e.isPrimary ||
        e.button !== 0 ||
        e.shiftKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      // Leave native touch scrolling alone. Direction buttons provide the
      // qualified touch navigation path; prevent accidental component edits
      // while the explicit mouse/pen pan mode is active.
      if (e.pointerType === 'touch') {
        e.stopImmediatePropagation();
        return;
      }
      const scale = svg.getScreenCTM()?.a;
      if (!scale) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, cx, cy, scale };
      svg.setPointerCapture(e.pointerId);
    },
    true,
  );
  svg.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId !== gesture?.id) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      cx = gesture.cx - (e.clientX - gesture.x) / gesture.scale;
      cy = gesture.cy - (e.clientY - gesture.y) / gesture.scale;
      render();
    },
    true,
  );
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    svg.addEventListener(
      type,
      (e) => {
        if (e.pointerId !== gesture?.id) return;
        if (type === 'pointercancel') {
          cx = gesture.cx;
          cy = gesture.cy;
          render();
        }
        gesture = undefined;
        e.stopImmediatePropagation();
      },
      true,
    );
  // Keyboard navigation can tab to an off-screen component. Reveal it
  // without changing the selected control or its actual position.
  svg.addEventListener('focusin', (e) => {
    if (zoom === 1 || busy() || gesture || !(e.target instanceof Element)) return;
    const id = e.target.closest('.component')?.getAttribute('data-id');
    const p = getDesign().parts.find((p) => p.id === id);
    if (!p) return;
    const v = box(svg),
      r = p.diameter / 2;
    if (p.x - r < v.x || p.x + r > v.x + v.width || p.y - r < v.y || p.y + r > v.y + v.height) {
      cx = p.x;
      cy = p.y;
      render();
    }
  });
  new ResizeObserver(() => guides(box(svg))).observe(svg);
  render();
  plus.focus();
  return {
    refresh,
    get panMode() {
      return pan;
    },
    get panning() {
      return gesture !== undefined;
    },
  };
}
