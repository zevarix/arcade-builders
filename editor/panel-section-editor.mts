import { at } from '../model.mjs';
import type { DxfPackage } from './dxf-model.mjs';
import { panelSection, sectionCenter, type Axis } from './panel-section-model.mjs';
import { $, el, showDialog, errorMessage } from './dom.mjs';

type Shape = DxfPackage['schedule']['files'][number]['operations'][number]['geometry'];
function make<K extends keyof HTMLElementTagNameMap>(tag: K, content = '') {
  const n = document.createElement(tag);
  n.textContent = content;
  return n;
}
function fmt(n: number) {
  return String(Number(n.toFixed(9)));
}

export function openSection(
  { schedule: s }: DxfPackage,
  trigger: HTMLButtonElement,
  contour: (shape: Shape) => SVGElement,
  download: (raw: string, type: string, name: string) => void,
) {
  if (!trigger.closest('dialog')?.open || document.getElementById('panel-section')) return;
  const dialog = make('dialog'),
    title = make('h1', 'Panel cross section');
  dialog.id = 'panel-section';
  title.id = 'section-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const p = s.panel,
    unit = s.units;
  const choices = s.files.flatMap((f) => f.operations.map((op) => ({ op, file: f.name })));
  const controls = make('div'),
    direction = make('select'),
    feature = make('select'),
    position = make('input'),
    distance = make('span');
  controls.className = 'fields layout-spacing';
  const field = (
    name: string | HTMLSpanElement,
    control: HTMLSelectElement | HTMLInputElement,
    id: string,
  ) => {
    const label = make('label');
    control.id = 'section-' + id;
    control.style.cssText = 'width:100%;min-width:0';
    label.append(name, control);
    controls.append(label);
    return label;
  };
  direction.add(new Option('Left to right (X)', 'x'));
  direction.add(new Option('Front to rear (Y)', 'y'));
  field('Read section', direction, 'axis');
  position.type = 'number';
  position.step = 'any';
  field(distance, position, 'offset');
  for (const [i, { op, file }] of choices.entries())
    feature.add(new Option(op.label + ' · ' + file + ' / ' + op.handle, String(i)));
  feature.add(new Option('Custom position', 'custom'));
  field('Line through center of', feature, 'target').style.gridColumn = '1 / -1';
  const feedback = make('p'),
    report = make('div'),
    actions = make('div');
  report.style.overflowWrap = 'anywhere';
  feedback.setAttribute('role', 'status');
  feedback.className = 'layout-feedback';
  const close = make('button', 'Back to DXF'),
    save = make('button', 'Save section HTML');
  save.id = 'section-save';
  save.className = 'primary';
  close.type = save.type = 'button';
  actions.className = 'actions layout-dialog-actions';
  actions.append(close, save);
  const axis = (): Axis => (direction.value === 'x' ? 'x' : 'y');
  function render() {
    report.replaceChildren();
    save.disabled = true;
    const a = axis(),
      across = a === 'x',
      offset = position.valueAsNumber;
    distance.textContent = (across ? 'Y from front' : 'X from left') + ' (' + unit + ')';
    try {
      const result = panelSection(s, a, offset);
      const caption =
        (across ? 'Left to right at Y = ' : 'Front to rear at X = ') +
        fmt(offset) +
        ' ' +
        unit +
        (across ? ' from front' : ' from left');
      const blind = result.bands.filter((b) => b.remaining > 0 && b.remaining < p.thickness);
      const least = blind.length ? Math.min(...blind.map((b) => b.remaining)) : undefined;
      feedback.textContent =
        result.cuts.length +
        ' intersected contours. ' +
        (least === undefined
          ? 'No blind stock on this line.'
          : 'Thinnest remaining stock at blind cuts on this line is ' +
            fmt(least) +
            ' ' +
            unit +
            '.');
      const sketch = make('div');
      sketch.className = 'layout-preview';
      const pad = Math.max(p.width, p.depth) * 0.035;
      const top = el('svg', {
        role: 'img',
        'aria-label': 'Top view with section line. Front edge at bottom.',
        viewBox: [-pad, -pad, p.width + 2 * pad, p.depth + 2 * pad].join(' '),
      });
      const geometry = el('g', {
        transform: 'translate(0 ' + p.depth + ') scale(1 -1)',
        stroke: 'currentColor',
        fill: 'none',
        'stroke-width': 1.2,
      });
      for (const { op } of choices) {
        const path = contour(op.geometry);
        path.setAttribute('vector-effect', 'non-scaling-stroke');
        if (op.source.kind === 'panel') path.setAttribute('fill', 'var(--panel, #f4f6f8)');
        else if (op.layer.startsWith('BLIND')) path.setAttribute('stroke-dasharray', '4 2');
        geometry.append(path);
      }
      geometry.append(
        el('line', {
          x1: across ? -pad : offset,
          x2: across ? p.width + pad : offset,
          y1: across ? offset : -pad,
          y2: across ? offset : p.depth + pad,
          stroke: 'var(--ink, currentColor)',
          'stroke-width': 2.5,
          'vector-effect': 'non-scaling-stroke',
        }),
      );
      top.append(geometry);
      sketch.append(top);
      const length = across ? p.width : p.depth,
        height = length / 8,
        side = el('svg', {
          role: 'img',
          'aria-label':
            'Material left below the top face. Gaps pass through. Thickness exaggerated.',
          viewBox: [-pad, -height * 0.15, length + 2 * pad, height * 1.3].join(' '),
        });
      const { start, end } = result.outline;
      side.append(
        el('rect', {
          x: start,
          y: 0,
          width: end - start,
          height,
          stroke: 'currentColor',
          'stroke-dasharray': '3 3',
          'vector-effect': 'non-scaling-stroke',
          fill: 'none',
        }),
      );
      for (const b of result.bands) {
        if (!b.remaining) continue;
        side.append(
          el('rect', {
            x: b.start,
            y: 0,
            width: b.end - b.start,
            height: (height * b.remaining) / p.thickness,
            fill: 'currentColor',
            'fill-opacity': b.remaining === p.thickness ? 0.75 : 0.46,
            stroke: 'currentColor',
            'stroke-width': 1,
            'vector-effect': 'non-scaling-stroke',
          }),
        );
      }
      sketch.append(side);
      report.append(
        make('h2', caption),
        sketch,
        make(
          'p',
          'Front edge at bottom in plan. Dashed contours mark blind operations. Below the plan, shading shows remaining stock from the top face. Gaps pass through. Thickness exaggerated.',
        ),
      );
      const spans = make('ul');
      spans.id = 'section-spans';
      for (const band of result.bands) {
        const detail =
          band.remaining === 0
            ? 'Through opening'
            : fmt(band.remaining) +
              ' ' +
              unit +
              (band.remaining === p.thickness ? ' full stock' : ' remaining');
        spans.append(
          make('li', fmt(band.start) + '–' + fmt(band.end) + ' ' + unit + ' · ' + detail),
        );
      }
      report.append(
        make('h3', 'Material along ' + a.toUpperCase() + (across ? ' from left' : ' from front')),
        spans,
      );
      if (result.cuts.length) {
        const list = make('ul');
        for (const c of result.cuts)
          list.append(
            make(
              'li',
              c.label +
                ' · ' +
                c.file +
                ' / ' +
                c.handle +
                ' · ' +
                fmt(c.start) +
                '–' +
                fmt(c.end) +
                ' ' +
                unit +
                ' · ' +
                (c.depth === null ? 'through' : fmt(c.depth) + ' ' + unit + ' deep from underside'),
            ),
          );
        report.append(make('h3', 'Intersected contours'), list);
      }
      const omitted = s.omittedOpenings;
      report.append(
        make(
          'p',
          omitted.length
            ? 'Unknown openings omitted · ' + omitted.map((o) => o.label).join(', ')
            : 'No unknown openings omitted.',
        ),
      );
      report.append(
        make(
          'p',
          'Nominal geometry only. The line must enter a contour to count. Check the complete DXF schedule, warnings, hardware and material on a sample before cutting.',
        ),
      );
      save.disabled = false;
    } catch (error) {
      feedback.textContent = errorMessage(error);
    }
  }
  function align() {
    if (feature.value !== 'custom')
      position.value = String(
        sectionCenter(at(choices, Number(feature.value)).op.geometry, axis()),
      );
    render();
  }
  feature.addEventListener('change', align);
  direction.addEventListener('change', align);
  position.addEventListener('input', () => {
    feature.value = 'custom';
    render();
  });
  close.addEventListener('click', () => dialog.close());
  save.addEventListener('click', () => {
    if (save.disabled) return;
    // The report is constructed from safe DOM nodes. It has no controls or linked assets.
    const html =
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Panel cross section</title><style>body{font:100%/1.5 system-ui;max-width:48rem;margin:auto;padding:1rem;color:#172d37}svg{width:100%;max-height:26rem;display:block}.layout-preview{break-inside:avoid}</style><h1>Panel cross section</h1>' +
      report.outerHTML +
      '</html>';
    download(html, 'text/html;charset=utf-8', 'panel-section-' + axis() + '-' + unit + '.html');
  });
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      trigger.focus();
    },
    { once: true },
  );
  dialog.append(title, controls, feedback, report, actions);
  $('workspace').append(dialog);
  feature.selectedIndex = choices.length > 1 ? 1 : 0;
  align();
  showDialog(dialog);
}
