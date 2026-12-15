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
export function drawRulers(
  svg: SVGSVGElement,
  panel: Design['panel'],
  fit: Box,
  scale: number,
): void {
  const { width, depth } = panel;
  const px = 1 / Math.max(scale, 0.01);
  const border =
    Number(svg.querySelector('[data-panel-edge]')?.getAttribute('stroke-width') ?? 0) / 2;
  // Stay clear of the painted panel outline and keep numbers near their ticks at high zoom.
  const gap = Math.min(-fit.x / 2 - border, 42 * px);
  const font = Math.min(11 * px, gap * 0.4);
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
  function axis(vertical: boolean, length: number) {
    const ticks = el('g', { 'data-axis': vertical ? 'y' : 'x' });
    const last = Math.floor((length * conversion + 1e-8) / minor);
    const baseline = -border - Math.min(2 * px, gap * 0.065);
    const offset = -border - gap * 0.65;
    for (let i = 0; i <= last; i++) {
      const value = i * minor,
        point = value / conversion;
      const large = value % major === 0;
      const size = Math.min(11 * px, gap * 0.22) * (large ? 1 : 0.5);
      // Center a one-pixel tick on its coordinate with an exact end at the baseline.
      ticks.append(
        el('rect', {
          x: vertical ? baseline - size : point - px / 2,
          y: vertical ? point - px / 2 : baseline - size,
          width: vertical ? size : px,
          height: vertical ? px : size,
          fill: 'var(--ink-3)',
        }),
      );
      if (!large) continue;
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
  // Let the SVG clip each complete ruler along with its physical edge.
  axis(false, width);
  axis(true, depth);
  svg.append(layer);
}
