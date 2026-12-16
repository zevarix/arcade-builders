import { el } from './dom.mjs';
import { note } from './dock-fields.mjs';
import { extent, shift } from './dock-checks.mjs';
import type { Check, DockReport, Result } from './dock-checks.mjs';
import type { Bounds3 } from './enclosure-geometry.mjs';

const names: Record<Result, string> = {
  unknown: 'Unknown',
  meets: 'Meets',
  conflict: 'Conflict',
  recorded: 'Recorded',
  'not applicable': 'N/A',
};
type Entry = DockReport['slots'][number];
function draw(svg: SVGSVGElement, r: DockReport, selected: Entry, t: number, front: boolean) {
  const { width, depth, height } = r.receiver;
  const axis = front ? 'z' : 'y',
    size = front ? height : depth;
  svg.replaceChildren();
  const items = [...r.slots.map((s) => s.box), ...r.obstacles.map((o) => extent(o.box))];
  if (selected.swept) items.push(selected.swept);
  const left = Math.min(0, ...items.map((b) => b.min.x)),
    right = Math.max(width ?? 0, ...items.map((b) => b.max.x));
  const low = Math.min(0, ...items.map((b) => b.min[axis])),
    high = Math.max(size ?? 0, ...items.map((b) => b.max[axis]));
  const scale = Math.min(464 / (right - left), (front ? 135 : 218) / (high - low));
  const h = Math.max(56, (high - low) * scale + 24);
  svg.setAttribute('viewBox', '0 0 492 ' + h);
  function rect(b: Bounds3, kind: string, title: string, number?: number) {
    const x = 246 + (b.min.x - (left + right) / 2) * scale;
    const y = h / 2 + (front ? -1 : 1) * ((front ? b.max : b.min)[axis] - (low + high) / 2) * scale;
    const w = (b.max.x - b.min.x) * scale,
      d = (b.max[axis] - b.min[axis]) * scale;
    const shape = el('rect', {
      x,
      y,
      width: w,
      height: d,
      'data-dock-shape': kind,
      'vector-effect': 'non-scaling-stroke',
    });
    shape.append(el('title', {}, title));
    svg.append(shape);
    if (number !== undefined && w > 16 && d > 14)
      svg.append(
        el(
          'text',
          {
            x: x + w / 2,
            y: y + d / 2,
            'text-anchor': 'middle',
            'dominant-baseline': 'central',
            'font-size': Math.min(19, d * 0.8),
            fill: 'var(--ink)',
          },
          String(number),
        ),
      );
  }
  if (width !== null && size !== null)
    rect(
      { min: { x: 0, y: 0, z: 0 }, max: { x: width, y: depth ?? 0, z: height ?? 0 } },
      'receiver',
      'Usable receiver',
    );
  if (selected.swept) rect(selected.swept, 'path', 'Full removal path');
  for (const [i, s] of r.slots.entries()) {
    const moved = s.id === selected.id;
    const pos = moved
      ? shift(s.box, { x: s.offset.x * t, y: s.offset.y * t, z: s.offset.z * t })
      : s.box;
    rect(pos, moved ? 'selected' : 'stick', s.label, i + 1);
  }
  for (const o of r.obstacles) rect(extent(o.box), 'obstacle', o.label);
}
export function createDockPreview(unit: 'in' | 'mm') {
  const root = document.createElement('div');
  root.className = 'enclosure-projections dock-preview';
  const empty = note(
    root,
    'Place a saved enclosure or load its JSON to see the dock. Measure the finished case first in Plan enclosure.',
  );
  const stage = document.createElement('div');
  root.append(stage);
  const heading = document.createElement('h2');
  heading.tabIndex = -1;
  const legend = note(stage, '');
  stage.prepend(heading);
  function drawing(id: string, title: string) {
    const figure = document.createElement('figure'),
      caption = document.createElement('figcaption');
    figure.className = 'layout-preview';
    caption.textContent = title;
    const svg = el('svg', { role: 'img', 'aria-label': title, 'data-dock-view': id });
    figure.append(caption, svg);
    stage.append(figure);
    return svg;
  }
  const top = drawing('top', 'Top · front toward player'),
    front = drawing('front', 'Front · height above shelf');
  const label = document.createElement('label'),
    caption = document.createElement('span'),
    slider = document.createElement('input');
  slider.type = 'range';
  slider.id = 'dock-travel';
  slider.min = '0';
  slider.max = '100';
  label.className = 'layout-field';
  label.append(caption, slider);
  const result = document.createElement('div');
  result.id = 'dock-report';
  stage.append(label);
  note(
    stage,
    'Bold outline marks the selected stick. Dashes show its entire path. Solid blocks are fixed obstacles. A missing dimension leaves the receiver outline open.',
  );
  stage.append(result);
  const measure = (x: number, area = false) =>
    Number((x * (unit === 'mm' ? (area ? 25.4 ** 2 : 25.4) : 1)).toPrecision(6)) +
    ' ' +
    unit +
    (area ? '²' : '');
  function group(key: string, name: string, checks: Check[], open = false) {
    const panel = document.createElement('details');
    panel.id = 'dock-' + key;
    const title = document.createElement('summary');
    const count = checks.filter((c) => c.status === 'conflict').length;
    const unknown = checks.filter((c) => c.status === 'unknown').length;
    title.textContent =
      name +
      ' · ' +
      (count
        ? count + ' conflict' + (count === 1 ? '' : 's')
        : !checks.length
          ? 'No comparisons'
          : unknown
            ? 'Unknown'
            : 'Reviewed') +
      (unknown && count ? ' · ' + unknown + ' unknown' : '');
    panel.open = open || !!count;
    if (count) panel.className = 'dock-warning';
    panel.append(title);
    result.append(panel);
    const list = document.createElement('ul');
    list.className = 'enclosure-checks';
    let limit = 0;
    const sorted = [...checks].sort(
      (a, b) => Number(b.status === 'conflict') - Number(a.status === 'conflict'),
    );
    function more() {
      for (const item of sorted.slice(limit, limit + 12)) {
        const row = document.createElement('li');
        const name = document.createElement('strong');
        name.textContent = item.name + ' · ' + names[item.status];
        row.append(name);
        if (item.gap !== null)
          row.append(
            ' · ' +
              item.axis.toUpperCase() +
              ' gap ' +
              measure(item.gap) +
              (item.required === null ? ' · target unknown' : ' · need ' + measure(item.required)),
          );
        list.append(row);
      }
      limit += 12;
      next.hidden = limit >= sorted.length;
    }
    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = 'Show more checks';
    next.addEventListener('click', more);
    panel.append(list, next);
    more();
  }
  function report(s: Entry) {
    result.replaceChildren();
    note(
      result,
      'Bounds with entered tolerances · X ' +
        measure(s.box.min.x) +
        ' to ' +
        measure(s.box.max.x) +
        ' · Y ' +
        measure(s.box.min.y) +
        ' to ' +
        measure(s.box.max.y) +
        ' · Z ' +
        measure(s.box.min.z) +
        ' to ' +
        measure(s.box.max.z),
    );
    if (s.missing.length) note(result, 'Missing or incomplete · ' + s.missing.join(', '));
    group('seated', 'Seated', [...Object.values(s.sides), ...s.seated], true);
    group('path', 'Insertion and removal', [s.exit, ...s.path]);
    const contact = (name: string, c: Entry['support']): Check => ({
      name:
        name +
        (c.area === null ? '' : ' · overlap ' + measure(c.area, true)) +
        (c.gap === null ? '' : ' · plane difference ' + measure(c.gap)),
      gap: null,
      axis: 'plane',
      required: null,
      status: c.status,
    });
    group('access-review', 'Contacts and access', [
      contact('Support', s.support),
      contact('Locator', s.locator),
      ...s.access,
    ]);
    group('service-review', 'Lid and service', s.service);
    note(
      result,
      'Checks apply only to the measured bounds. Negative gaps indicate overlap or overhang. A nominal contact needs matching planes and positive area. Verify retention, strength and service access on a prototype.',
    );
  }
  function render(r: DockReport, id: string) {
    const current = r.slots.find((s) => s.id === id);
    stage.hidden = !current;
    empty.hidden = !!current;
    slider.oninput = null;
    if (!current) return;
    heading.textContent = 'Dock preview · ' + current.label;
    legend.textContent = r.slots.map((s, i) => i + 1 + ' · ' + s.label).join(' / ');
    slider.value = '0';
    slider.disabled = !current.swept;
    function update(s: Entry) {
      const t = slider.valueAsNumber / 100;
      caption.textContent = s.swept
        ? 'Removal · ' +
          slider.value +
          '% · ' +
          measure(t * Math.hypot(s.offset.x, s.offset.y, s.offset.z))
        : 'Removal path unknown';
      draw(top, r, s, t, false);
      draw(front, r, s, t, true);
    }
    slider.oninput = () => update(current);
    update(current);
    report(current);
  }
  return {
    root,
    render,
    focus() {
      heading.focus();
      heading.scrollIntoView({ block: 'start' });
    },
  };
}
