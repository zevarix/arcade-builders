import type { Layout } from './blank-layout.mjs';
import type { Unit } from './plan-document.mjs';
import { download } from './downloads.mjs';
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
  element.textContent = value;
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
    svg.setAttribute('style', 'display:block;width:100%;height:15rem');
    panel.append(svg);
    if (sheet.steps.length) {
      const label = text('label', 'Select a cut');
      const picker = document.createElement('select');
      picker.id = 'ready-cut-' + (i + 1);
      picker.style.cssText = 'display:block;max-width:100%;width:100%';
      for (const step of sheet.steps) picker.add(new Option(step.title));
      label.append(picker);
      const nav = document.createElement('div');
      nav.className = 'actions';
      const before = text('button', 'Previous cut');
      const after = text('button', 'Next cut');
      before.type = after.type = 'button';
      nav.append(before, after);
      const output = document.createElement('div');
      output.setAttribute('aria-live', 'polite');
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      line.setAttribute('stroke', '#a3261e');
      line.setAttribute('stroke-width', '3');
      line.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.append(line);
      const display = () => {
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
        output.replaceChildren(text('strong', step.title));
        step.row.forEach((v, k) =>
          output.append(text('p', ['Source', 'Retain', 'Keep', 'Other'][k] + ' · ' + v)),
        );
      };
      picker.onchange = display;
      before.onclick = () => {
        picker.selectedIndex--;
        display();
      };
      after.onclick = () => {
        picker.selectedIndex++;
        display();
      };
      display();
      panel.append(label, nav, output);
    } else panel.append(text('p', 'No split. Use the full blank.'));
    panel.append(text('p', sheet.yield), list('Blank key', sheet.blanks));
    if (sheet.remainders.length) panel.append(list('Possible offcuts', sheet.remainders));
    view.append(panel);
  }
  view.append(text('p', labelNote), list('Part labels', plan.pieces));
  return view;
}
