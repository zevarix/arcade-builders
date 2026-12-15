import { el, factor, units } from './dom.mjs';
import type { Design } from '../model.mjs';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Ticks and labels occupy the gap from the panel edge to its dimension line.
// Limit tick density in screen space without rounding the underlying model.
export function drawRulers(svg: SVGSVGElement, panel: Design['panel'], view: Box, fit: Box): void {
  const { width, depth } = panel;
  const px = 1 / Math.max(svg.getScreenCTM()?.a ?? 1, 0.01);
  const gap = -fit.x / 2;
  const font = Math.min(11 * px, gap * 0.44);
  const layer = el('g', {
    'data-viewport-guides': 'true',
    'aria-hidden': 'true',
    'pointer-events': 'none',
    fill: 'var(--ink-2)',
    'font-size': font,
  });
  layer.append(
    el('title', {}, 'Rulers in ' + units()),
    el('path', {
      d: 'M' + width / 2 + ' 0V' + depth + 'M0 ' + depth / 2 + 'H' + width,
      stroke: 'var(--detail)',
      'stroke-width': 1,
      'vector-effect': 'non-scaling-stroke',
      'stroke-dasharray': '6 4',
      fill: 'none',
    }),
  );
  const conversion = factor();
  const base = units() === 'mm' ? 10 : 1;
  const minStep = px * (units() === 'mm' ? 33 : 21) * conversion;
  const major = base * Math.max(1, Math.ceil(minStep / base));
  const minor = major / conversion / px >= 26 ? major / 2 : major;
  function axis(vertical: boolean, length: number, origin: number, span: number, edge: number) {
    const ticks = el('g', { 'data-axis': vertical ? 'y' : 'x' });
    const first = Math.ceil((Math.max(0, origin) * conversion) / minor);
    const last = Math.floor((Math.min(length, origin + span) * conversion + 1e-8) / minor);
    const baseline = edge - Math.min(3 * px, gap * 0.11);
    for (let i = first; i <= last; i++) {
      const value = i * minor,
        point = value / conversion;
      const large = value % major === 0;
      const size = Math.min(11 * px, gap * 0.27) * (large ? 1 : 0.5);
      ticks.append(
        el('path', {
          d: vertical
            ? 'M' + baseline + ' ' + point + 'h-' + size
            : 'M' + point + ' ' + baseline + 'v-' + size,
          stroke: 'var(--ink-3)',
          'stroke-width': 1,
          'vector-effect': 'non-scaling-stroke',
        }),
      );
      if (!large) continue;
      const offset = edge - gap * 0.65;
      const rotate = vertical && String(value).length > 2;
      const attrs = vertical
        ? { transform: 'translate(' + offset + ' ' + point + ')' + (rotate ? ' rotate(-90)' : '') }
        : { transform: 'translate(' + point + ' ' + offset + ')' };
      ticks.append(
        el('text', { ...attrs, 'text-anchor': 'middle', dy: font * 0.32 }, String(value)),
      );
    }
    layer.append(ticks);
  }
  // Keep the scale reachable when the edge has panned out of the zoomed view.
  axis(false, width, view.x, view.width, Math.max(0, view.y + gap));
  axis(true, depth, view.y, view.height, Math.max(0, view.x + gap));
  svg.append(layer);
}
