import { $ } from './dom.mjs';
import type { Design } from '../model.mjs';

import { drawRulers, type Box } from './rulers.mjs';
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
  const svg = $('layout');
  let fit = box(svg),
    zoom = 1,
    cx = fit.x + fit.width / 2,
    cy = fit.y + fit.height / 2;
  let pan = false;
  let gesture:
    { id: number; x: number; y: number; cx: number; cy: number; scale: number } | undefined;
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
  panButton.title = 'Drag or swipe the drawing, or use the pan directions in View.';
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
  let showGuides = false;
  // The viewport uses an unchanged aspect ratio and clips only the editor's
  // drawing; the exported SVG is produced independently from physical data.
  svg.style.overflow = 'hidden';
  let guideScale: number | undefined;
  function guides(): void {
    const layer = svg.querySelector('[data-viewport-guides]');
    if (!showGuides) {
      layer?.remove();
      return;
    }
    if (svg.parentElement?.inert || !svg.clientWidth || !svg.clientHeight) return;
    // Panning translates the entire SVG. Only a redraw or scale change needs new ticks.
    const scale = svg.getScreenCTM()?.a ?? 1;
    if (layer && scale === guideScale) return;
    layer?.remove();
    drawRulers(svg, getDesign().panel, fit, scale);
    guideScale = scale;
  }
  function render(): void {
    const width = fit.width / zoom,
      height = fit.height / zoom;
    cx = clamp(cx, fit.x + width / 2, fit.x + fit.width - width / 2);
    cy = clamp(cy, fit.y + height / 2, fit.y + fit.height - height / 2);
    const v = zoom === 1 ? fit : { x: cx - width / 2, y: cy - height / 2, width, height };
    svg.setAttribute('viewBox', [v.x, v.y, v.width, v.height].join(' '));
    level.textContent = Math.round(zoom * 100) + '%';
    minus.disabled = reset.disabled = zoom === 1;
    plus.disabled = zoom === 4;
    panButton.disabled = zoom === 1;
    if (zoom === 1) pan = false;
    if (panButton.getAttribute('aria-pressed') !== String(pan)) {
      if (pan) svg.addEventListener('touchmove', consumeSwipe, { passive: false });
      else svg.removeEventListener('touchmove', consumeSwipe);
      panButton.setAttribute('aria-pressed', String(pan));
    }
    panButton.style.boxShadow = pan ? 'inset 0 0 0 2px var(--ink)' : '';
    svg.style.cursor = pan ? 'grab' : '';
    for (const b of arrows) b.disabled = zoom === 1;
    guides();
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
      // Hand a second contact back to the browser for native pinch zoom.
      if (pan && e.pointerType === 'touch' && !e.isPrimary) {
        cancelGesture();
        e.stopImmediatePropagation();
        return;
      }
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
      const scale = svg.getScreenCTM()?.a;
      if (!scale || !Number.isFinite(scale)) return;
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
      if (e.pointerType !== 'touch' && !(e.buttons & 1)) {
        endGesture();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      cx = gesture.cx - (e.clientX - gesture.x) / gesture.scale;
      cy = gesture.cy - (e.clientY - gesture.y) / gesture.scale;
      render();
    },
    true,
  );
  // In Chromium, a native swipe over an already panned view can swallow
  // the next button tap. Consume only our active one-finger movement.
  // Let the browser handle additional fingers and all non-pan gestures.
  function consumeSwipe(e: TouchEvent): void {
    if (gesture && e.touches.length === 1 && e.cancelable) e.preventDefault();
  }
  function cancelGesture(): void {
    if (!gesture) return;
    cx = gesture.cx;
    cy = gesture.cy;
    endGesture();
    render();
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    svg.addEventListener(
      type,
      (e) => {
        if (e.pointerId !== gesture?.id) return;
        if (type === 'pointerup') endGesture();
        else cancelGesture();
        e.stopImmediatePropagation();
      },
      true,
    );
  window.addEventListener('blur', endGesture);
  document.addEventListener('visibilitychange', endGesture);
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !gesture) return;
      e.preventDefault();
      e.stopPropagation();
      cancelGesture();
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
  let guideFrame = 0;
  new ResizeObserver(() => {
    if (!showGuides || guideFrame || svg.parentElement?.inert) return;
    guideFrame = requestAnimationFrame(() => {
      guideFrame = 0;
      guides();
    });
  }).observe(svg);
  svg.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey || event.metaKey || busy() || gesture || !event.deltaY) return;
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 0 ? 1 : 30);
      const next = clamp(zoom * 2 ** (-clamp(delta, -150, 150) / 320), 1, 4);
      cx = point.x - ((point.x - cx) * zoom) / next;
      cy = point.y - ((point.y - cy) * zoom) / next;
      zoom = next;
      render();
    },
    { passive: false },
  );
  return {
    refresh,
    plus,
    minus,
    reset,
    level,
    panButton,
    get guidesVisible() {
      return showGuides;
    },
    toggleGuides() {
      showGuides = !showGuides;
      render();
    },
    arrows,
    get panMode() {
      return pan;
    },
    get panning() {
      return gesture !== undefined;
    },
  };
}
