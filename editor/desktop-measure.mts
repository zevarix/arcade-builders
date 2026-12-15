import { $, componentTarget, el, shown, units } from './dom.mjs';
import { element } from './desktop-dom.mjs';
import type { Design } from '../model.mjs';

interface Mark {
  x: number;
  y: number;
  id?: string;
}

export function createMeasure(getDesign: () => Design) {
  const svg = $('layout'),
    output = element('readout');
  let marks: Mark[] = [],
    enabled = false;
  let source = getDesign();

  function render() {
    svg.querySelector('[data-measure]')?.remove();
    output.hidden = !enabled;
    if (!enabled) return;
    if (source !== getDesign()) {
      marks = [];
      source = getDesign();
    }
    const scale = svg.getScreenCTM()?.a;
    if (!scale) return;
    const layer = el('g', {
      'data-measure': 'true',
      'aria-hidden': 'true',
      'pointer-events': 'none',
    });
    const [a, b] = marks;
    output.textContent = a
      ? 'Pick the second point'
      : 'Choose two points · Controls snap to center';
    if (a && b) {
      for (const [color, width] of [
        ['white', 4],
        ['#593cc7', 2],
      ] as const) {
        layer.append(
          el('line', {
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            stroke: color,
            'stroke-width': width / scale,
          }),
        );
      }
      const x = Math.abs(b.x - a.x),
        y = Math.abs(b.y - a.y);
      output.textContent = [
        a.id && b.id ? 'Center to center' : 'Distance',
        shown(Math.hypot(x, y)) + ' ' + units(),
        '·  ΔX ' + shown(x),
        'ΔY ' + shown(y),
      ].join('   ');
    }
    for (const mark of marks)
      layer.append(
        el('circle', {
          cx: mark.x,
          cy: mark.y,
          r: 5 / scale,
          fill: '#6744d7',
          stroke: 'white',
          'stroke-width': 2 / scale,
        }),
      );
    svg.append(layer);
  }
  function add(event: PointerEvent | KeyboardEvent) {
    const id = componentTarget(event)?.dataset['id'];
    const part = getDesign().parts.find((p) => p.id === id);
    let mark: Mark | undefined = part;
    if (!mark && event instanceof PointerEvent) {
      const matrix = svg.getScreenCTM();
      if (matrix)
        mark = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    }
    if (!mark) return;
    if (marks.length >= 2) marks = [];
    marks.push(mark);
    render();
  }
  function set(value: boolean) {
    enabled = value;
    marks = [];
    source = getDesign();
    render();
  }
  new ResizeObserver(render).observe(svg);
  return {
    get active() {
      return enabled;
    },
    set,
    render,
    add,
  };
}
