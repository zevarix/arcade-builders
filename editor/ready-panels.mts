import { node, button } from './legend-elements.mjs';
import { type Unit } from './plan-document.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import {
  copyId,
  inspection,
  states,
  steps,
  progress,
  decisions,
  replacePiece,
  type Workshop,
} from './ready-record.mjs';
import { reviewWorkshop, dimensions } from './ready-review.mjs';
import { errorMessage } from './dom.mjs';

export function readyButton(id: string, title: string, run: () => void) {
  const b = button(title, run);
  b.id = 'ready-' + id;
  return b;
}
function field(name: string, control: HTMLElement) {
  const label = node('label', 'wr-field', name);
  label.append(control);
  return label;
}
function group(title: string, rows: string[], open = false) {
  const section = node('details');
  section.append(node('summary', '', title + ' · ' + rows.length));
  section.open = open;
  const notes = node('ul');
  for (const text of rows) notes.append(node('li', '', text));
  section.append(notes);
  return section;
}
function check(id: string, title: string, value: boolean, run: (on: boolean) => void) {
  const label = node('label', 'wr-check');
  const input = node('input');
  input.type = 'checkbox';
  input.id = 'ready-' + id;
  input.checked = value;
  input.onchange = () => run(input.checked);
  label.append(input, node('span', '', title));
  return label;
}
type Panel = ReturnType<typeof reviewWorkshop>;
export function reviewPanel(
  c: Cabinet,
  w: Workshop,
  p: Panel,
  findings: string[],
  changed: () => void,
) {
  const view = node('div');
  const first = node('div', 'wr-metrics');
  const pending = node('strong');
  const remaining = () => {
    pending.textContent = String(w.checks.filter((x) => !x).length);
  };
  remaining();
  for (const [title, value] of [
    ['Stock and joint checks', node('strong', '', String(p.issues.length))],
    ['Cabinet findings', node('strong', '', String(findings.length))],
    ['Physical checks left', pending],
  ] as const) {
    const item = node('div');
    item.append(value, node('span', '', title));
    first.append(item);
  }
  view.append(
    first,
    node(
      'p',
      'group-hint',
      'Review the measurements before cutting. Confirm only what you observed. A check mark cannot establish fit or load capacity.',
    ),
  );
  const checklist = node('fieldset', 'wr-list');
  checklist.append(node('legend', '', 'Before the first cut'));
  for (const [i, t] of inspection(c).entries())
    checklist.append(
      check('check-' + i, t, !!w.checks[i], (on) => {
        w.checks[i] = on;
        remaining();
        changed();
      }),
    );
  view.append(checklist);
  if (p.issues.length) view.append(group('Stock and joints to resolve', p.issues, true));
  if (findings.length) {
    const conflicts = findings.filter((x) => /conflict/i.test(x));
    const unknown = findings.filter((x) => !/conflict/i.test(x) && /unknown/i.test(x));
    const other = findings.filter((x) => !/conflict|unknown/i.test(x));
    if (conflicts.length) view.append(group('Possible conflicts', conflicts, true));
    if (unknown.length) view.append(group('Missing measurements', unknown));
    if (other.length) view.append(group('Cabinet, hardware and access', other));
  }
  if (p.notes.length) view.append(group('Joint and fastener calculations', p.notes));
  return view;
}

export function stockPanel(c: Cabinet, w: Workshop, unit: Unit, changed: () => void) {
  const view = node('div');
  const fields = node('div', 'wr-fields');
  const scale = unit === 'mm' ? 25.4 : 1;
  const preview = node('p', 'wr-callout');
  const entries = node('div', 'wr-list');
  const numbers: HTMLElement[] = [];
  function update() {
    const report = reviewWorkshop(c, w, unit);
    const { layout } = report;
    preview.textContent =
      layout.sheets.length +
      ' sheets · ' +
      layout.sheets.reduce((n, s) => n + s.parts.length, 0) +
      ' nested blanks · ' +
      layout.excluded.length +
      ' excluded. Rectangular side blanks include their profile offcuts.';
    for (const [i, line] of numbers.entries()) {
      const label = report.labels[i];
      if (label) line.textContent = dimensions(label, unit) + ' · ' + label.status;
    }
  }
  for (const [key, title] of [
    ['width', 'Sheet width'],
    ['length', 'Sheet length'],
    ['edge', 'Margin per edge'],
    ['kerf', 'Saw kerf'],
    ['cross', 'Unspecified cross-panel stock'],
  ] as const) {
    const input = node('input');
    input.id = 'ready-' + key;
    input.type = 'number';
    input.step = 'any';
    input.inputMode = 'decimal';
    input.placeholder = 'Unknown';
    input.required = key !== 'cross';
    input.min = key === 'edge' || key === 'kerf' ? '0' : '0.000001';
    input.max = String(scale * 1000);
    const initial = w.stock[key];
    if (initial !== null) input.value = String(Number((initial * scale).toPrecision(12)));
    input.oninput = () => {
      const size = input.valueAsNumber / scale;
      if (key === 'cross' && !input.value && !input.validity.badInput) w.stock.cross = null;
      else w.stock[key] = size;
      changed();
      try {
        update();
      } catch {
        preview.textContent = 'Check the sheet size, margins, stock and kerf.';
      }
    };
    fields.append(field(title + ' (' + unit + ')', input));
  }
  for (const [i, row] of reviewWorkshop(c, w, unit).labels.slice(0, w.decisions.length).entries()) {
    const item = node('div', 'wr-row'),
      select = node('select'),
      title = node('div'),
      sizes = node('small');
    select.id = 'ready-decision-' + i;
    for (const d of decisions) select.add(new Option(d, d));
    select.value = w.decisions[i] ?? 'Hold';
    const label = node('label', '', row.id + ' · ' + row.name);
    label.htmlFor = select.id;
    select.onchange = () => {
      w.decisions[i] = decisions[select.selectedIndex] ?? 'Hold';
      changed();
      if (!view.querySelector(':invalid')) {
        try {
          update();
        } catch {
          preview.textContent = 'Correct sheet measurements first.';
        }
      }
    };
    numbers.push(sizes);
    title.append(label, sizes);
    item.append(title, select);
    entries.append(item);
  }
  view.append(
    node('h2', '', 'Sheet stock'),
    node(
      'p',
      'group-hint',
      'Replace example sizes with measured values. The stock fallback fills unknown cross-panels only. Enter joint stock in Shell → Joinery & cuts.',
    ),
    fields,
    check('rotate', 'Allow 90° turns across the grain', w.stock.rotate, (on) => {
      w.stock.rotate = on;
      changed();
      try {
        update();
      } catch {
        preview.textContent = 'Correct sheet measurements first.';
      }
    }),
    preview,
    node('h2', '', 'Panel decisions'),
    node(
      'p',
      'group-hint',
      'Hold an undecided face or choose Replaced for an insert. Neither consumes sheet stock. Include any backing separately. Dimensions are blank width × span × thickness. Framing is listed separately under Progress.',
    ),
    entries,
  );
  update();
  return view;
}

export function progressPanel(
  w: Workshop,
  p: Panel,
  unit: Unit,
  run: (apply: (revision: string) => void) => void,
  changed: () => void,
) {
  const view = node('div');
  const search = node('input'),
    filter = node('input'),
    list = node('div', 'wr-list'),
    headline = node('p', 'wr-callout');
  search.type = 'search';
  search.id = 'ready-search';
  search.placeholder = 'Part code or name';
  filter.type = 'checkbox';
  filter.id = 'ready-incomplete';
  const show = node('label', 'wr-check');
  show.append(filter, 'Only unfinished parts');
  view.append(field('Find a part', search), show, headline, list);
  const items: HTMLElement[] = [];
  function refresh() {
    let complete = 0,
      total = 0,
      shown = 0,
      extra = 0;
    for (const [i, part] of w.pieces.entries()) {
      const row = p.labels[i],
        item = items[i];
      if (!row || !item) continue;
      const omit = w.decisions[i] === 'Replaced';
      const done =
        !row.status.startsWith('Held') && !part.recheck && part.marks.every((m) => m !== 'Pending');
      if (!omit) {
        total++;
        if (done) complete++;
      }
      extra += part.previous.length;
      item.hidden =
        (filter.checked && (done || omit)) ||
        !(copyId(part) + ' ' + row.name).toLowerCase().includes(search.value.toLowerCase().trim());
      if (!item.hidden) shown++;
    }
    headline.textContent =
      complete +
      ' of ' +
      total +
      ' accounted for · ' +
      extra +
      ' replacements · ' +
      shown +
      ' shown';
  }
  for (const [i, part] of w.pieces.entries()) {
    const info = p.labels[i];
    if (!info) throw Error('Missing workshop part.');
    const item = node('details'),
      title = node('summary'),
      controls = node('div', 'wr-fields'),
      warning = node('p', 'group-hint');
    const status = node('p');
    status.setAttribute('role', 'status');
    const retired = node('div');
    const fields: HTMLSelectElement[] = [];
    const unavailable = /^(Held|Replaced)/.test(info.status);
    const review = readyButton('verify-' + i, 'I checked the earlier work', () => {
      part.recheck = false;
      part.recorded = dimensions(info, unit);
      changed();
      sync();
      refresh();
    });
    const sync = () => {
      title.textContent =
        copyId(part) + ' · ' + info.name + ' · ' + (unavailable ? info.status : progress(part));
      warning.textContent =
        dimensions(info, unit) +
        ' · ' +
        info.face +
        ' · ' +
        info.step +
        (part.recheck
          ? ' · Verify earlier work. Recorded size · ' + (part.recorded ?? 'Unknown')
          : '');
      review.hidden = !part.recheck || unavailable;
      for (const [k, field] of fields.entries()) field.value = part.marks[k] ?? 'Pending';
      retired.replaceChildren();
      for (const [j, x] of part.previous.entries())
        retired.append(
          node(
            'p',
            '',
            copyId(part, j) +
              ' → ' +
              copyId(part, j + 1) +
              ' · ' +
              x.date +
              ' · ' +
              x.dimensions +
              ' · ' +
              x.reason +
              ' · ' +
              x.marks.join(' / ') +
              ' · ' +
              x.revision.slice(0, 12),
          ),
        );
    };
    for (const [k, name] of steps.entries()) {
      const control = node('select');
      control.id = 'ready-stage-' + i + '-' + k;
      for (const mark of states) control.add(new Option(mark, mark));
      control.onchange = () => {
        part.marks[k] = states[control.selectedIndex] ?? 'Pending';
        if (part.marks.every((v) => v === 'Pending')) {
          part.recheck = false;
          part.recorded = null;
        } else if (!part.recheck) part.recorded = dimensions(info, unit);
        changed();
        sync();
        refresh();
      };
      control.disabled = unavailable;
      controls.append(field(name, control));
      fields.push(control);
    }
    const date = node('input'),
      note = node('input');
    date.type = 'date';
    date.id = 'ready-date-' + i;
    note.maxLength = 240;
    note.id = 'ready-reason-' + i;
    const swap = readyButton('replace-' + i, 'Record replacement', () => {
      if (!date.value || !note.value.trim()) {
        status.textContent = 'Enter the date and reason for the replacement.';
        return;
      }
      if (
        !confirm(
          'Replace ' +
            copyId(part) +
            '? Its measurements and marks stay in history. The replacement starts over and physical confirmations clear.',
        )
      )
        return;
      const chosen = date.value,
        reason = note.value;
      run((digest) => {
        try {
          replacePiece(w, i, chosen, reason, digest, dimensions(info, unit));
          date.value = note.value = '';
          changed();
          sync();
          refresh();
          status.textContent =
            'Replacement recorded. Allow additional stock for the discarded part.';
        } catch (e) {
          status.textContent = errorMessage(e);
        }
      });
    });
    const more = node('details');
    more.append(
      node('summary', '', 'Damaged part or rework'),
      field('Replacement date', date),
      field('Reason', note),
      swap,
      status,
    );
    item.append(title, warning, review, controls, retired);
    if (!unavailable) item.append(more);
    sync();
    list.append(item);
    items.push(item);
  }
  search.oninput = filter.onchange = refresh;
  refresh();
  return view;
}
