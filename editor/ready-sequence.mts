import type { Layout } from './blank-layout.mjs';
import type { Unit } from './plan-document.mjs';
import { download } from './downloads.mjs';
import { showMeasures } from './ready-panels.mjs';
import {
  sequenceHolds,
  sequenceReport,
  sequencePage,
  sequenceNote,
  labelNote,
  type ReadyLabel,
} from './ready-sequence-model.mjs';

export { sequenceHolds, type ReadyLabel } from './ready-sequence-model.mjs';

function text<K extends keyof HTMLElementTagNameMap>(tag: K, value: string) {
  const element = document.createElement(tag);
  showMeasures(element, value);
  return element;
}
function list(title: string, rows: string[][]) {
  const block = document.createElement('details');
  block.append(text('summary', title + ' · ' + rows.length));
  const items = document.createElement('ul');
  for (const row of rows) items.append(text('li', row.join(' · ')));
  block.append(items);
  return block;
}
export function sequenceView(
  layout: Layout,
  unit: Unit,
  digest: string,
  labels: ReadyLabel[],
  review: string[],
): HTMLElement {
  const plan = sequenceReport(layout, unit, labels, review);
  const view = document.createElement('div');
  view.id = 'ready-cut-view';
  view.style.overflowWrap = 'anywhere';
  const save = (tags: boolean) => {
    const button = text('button', tags ? 'Save part labels' : 'Save cut sequence');
    button.type = 'button';
    const kind = tags ? 'labels' : 'sequence';
    button.id = 'ready-save-' + kind;
    button.disabled = !(tags ? plan.pieces.length : plan.sheets.length);
    button.onclick = () =>
      download(
        sequencePage(plan, digest, tags),
        'text/html;charset=utf-8',
        'workshop-' + kind + '-' + digest.slice(0, 12) + '.html',
      );
    return button;
  };
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(save(false), save(true));
  view.append(actions, text('p', plan.settings), text('p', sequenceNote));
  const issues = sequenceHolds(layout);
  if (issues.length) {
    const warning = list(
      'Check saw cuts',
      issues.map((h) => [h]),
    );
    warning.open = true;
    view.append(warning);
  }
  for (const [i, sheet] of plan.sheets.entries()) {
    const panel = document.createElement('details');
    panel.open = i === 0;
    panel.append(text('summary', sheet.title));
    const svg = new DOMParser().parseFromString(sheet.svg, 'image/svg+xml').documentElement;
    const frame = text('div', '');
    frame.className = 'wr-cut';
    const diagram = text('div', '');
    diagram.className = 'wr-diagram';
    // Keep tiny rectangles to scale. Use the keyed list below for labels
    // that won't fit at a readable size in the smallest cut view.
    const { width, length } = layout.sheets[i]?.size ?? layout.stock;
    const size = Math.max(width, length) / 13;
    for (const label of svg.querySelectorAll('text')) {
      const box = label.previousElementSibling;
      if (
        Number(box?.getAttribute('width')) < size * (label.textContent?.length ?? 0) * 0.7 ||
        Number(box?.getAttribute('height')) < size * 1.2
      )
        label.remove();
      else label.setAttribute('font-size', String(size));
    }
    svg.setAttribute(
      'aria-label',
      'Sheet ' +
        (i + 1) +
        '. See blank and offcut keys for positions. The red line marks the selected cut.',
    );
    diagram.append(svg);
    frame.append(diagram);
    const legend = text(
      'p',
      sheet.blanks
        .map(([number, , name]) => number + ' ' + name?.replace(/ · (0|90)°$/, ''))
        .join(' · '),
    );
    legend.className = 'wr-cut-key';
    panel.append(legend, frame);
    if (sheet.steps.length) {
      const picker = document.createElement('select');
      picker.id = 'ready-cut-' + (i + 1);
      picker.setAttribute('aria-label', 'Select a cut on sheet ' + (i + 1));
      for (const step of sheet.steps) picker.add(new Option(step.title));
      const controls = text('div', '');
      controls.className = 'wr-cut-controls';
      const nav = document.createElement('div');
      nav.className = 'actions';
      const before = text('button', 'Previous cut');
      const after = text('button', 'Next cut');
      before.type = after.type = 'button';
      nav.append(before, after);
      const output = document.createElement('div');
      output.setAttribute('aria-live', 'polite');
      output.setAttribute('aria-atomic', 'true');
      const instructions = text('div', '');
      instructions.className = 'wr-instructions';
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      line.setAttribute('stroke', '#a3261e');
      line.setAttribute('stroke-width', '3');
      line.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.append(line);
      const display = (anchor = true) => {
        const step = sheet.steps[picker.selectedIndex];
        if (!step) return;
        const { source, keep, from } = step.cut;
        const x = from === 'right' ? keep.x : keep.x + keep.w;
        const y = from === 'bottom' ? keep.y : keep.y + keep.h;
        line.setAttribute(
          'd',
          from === 'left' || from === 'right'
            ? 'M' + x + ' ' + source.y + 'v' + source.h
            : 'M' + source.x + ' ' + y + 'h' + source.w,
        );
        before.disabled = picker.selectedIndex === 0;
        after.disabled = picker.selectedIndex === sheet.steps.length - 1;
        output.replaceChildren(text('strong', step.title), text('div', 'Retain · ' + step.row[1]));
        instructions.replaceChildren();
        step.row.forEach((v, k) => {
          if (k !== 1)
            instructions.append(text('p', ['Source', '', 'Keep', 'Other'][k] + ' · ' + v));
        });
        if (anchor) {
          view.querySelector('.wr-current')?.classList.remove('wr-current');
          frame.classList.add('wr-current');
          frame.scrollIntoView({ block: 'center' });
        }
      };
      picker.onchange = () => display();
      before.onclick = () => {
        picker.selectedIndex--;
        display();
      };
      after.onclick = () => {
        picker.selectedIndex++;
        display();
      };
      display(false);
      controls.append(picker, output, nav);
      frame.append(controls);
      panel.append(instructions);
    } else panel.append(text('p', 'No split. Use the full blank.'));
    panel.append(text('p', sheet.yield), list('Blank key · S' + (i + 1), sheet.blanks));
    if (sheet.remainders.length)
      panel.append(list('Possible offcuts · S' + (i + 1), sheet.remainders));
    view.append(panel);
  }
  view.append(text('p', labelNote), list('Part labels', plan.pieces));
  return view;
}
