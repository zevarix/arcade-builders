import { precutReview } from './ready-first-build.mjs';
import { annotate } from './qualification-checks.mjs';
import { alternate, narrowest, secondSheet } from './blank-sizes.mjs';
import { showConfirmation } from './confirmation.mjs';
import { stockOptions } from './ready-options.mjs';
import { partFields, purchasePanel } from './ready-part-fields.mjs';
import { manifestPanel } from './ready-assemblies.mjs';
import { accessPanel } from './ready-access.mjs';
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
import { errorMessage, readout } from './dom.mjs';
import { layoutSummary } from './blank-layout.mjs';
import { glyph, icon } from './desktop-dom.mjs';
import type { fastenerReview } from './ready-fasteners.mjs';
// Only mark up displayed measures. Keep the original planning strings for
// printed cuts, workshop history and the full precision switch.
export function showMeasures(element: HTMLElement, value: string) {
  element.replaceChildren();
  let start = 0;
  for (const match of value.matchAll(/-?\d+\.\d+ (?:in|mm)\b²?/gu)) {
    const raw = match[0];
    const area = raw.endsWith('²');
    const compact = readout(parseFloat(raw), area ? 2 : 3) + raw.slice(raw.indexOf(' '));
    if (raw === compact) continue;
    const approx = node('span', 'wr-rounded', '≈' + compact);
    approx.title = raw;
    element.append(value.slice(start, match.index), approx, node('span', 'wr-exact', raw));
    start = match.index + raw.length;
  }
  element.append(value.slice(start));
}

export function showFastener(
  feedback: HTMLElement,
  report: ReturnType<typeof fastenerReview>[number],
) {
  const { verdict, label, issues, details } = report;
  const title = node('strong', 'wr-verdict', verdict);
  title.prepend(
    verdict === 'Unknown measurements'
      ? icon('info')
      : verdict === 'Short pilot'
        ? glyph('M4 4h16M4 20h16M8 4v8m-3-3 3 3 3-3M16 4v12l-2-2m2 2 2-2')
        : verdict === 'Tip and pilot within stock'
          ? glyph('M4 4h16M4 20h16M12 4v11m-4-4 4 4 4-4')
          : icon('alert'),
  );
  const reasons = node('div');
  showMeasures(reasons, issues.join(' ') || 'Check seating and actual clearance on scrap.');
  const values = node('div', 'group-hint');
  showMeasures(values, details);
  feedback.classList.toggle('wr-alert', !!issues.length);
  feedback.replaceChildren(title, node('div', '', label), reasons, values);
}

export function confirmWorkshop(message: string, label: string): Promise<boolean> {
  // WebKit queues the close event. A second action can arrive while the
  // previous, already closed question still owns the same control IDs.
  const prior = document.querySelector<HTMLDialogElement>('#ready-confirmation');
  if (prior?.open) return Promise.resolve(false);
  prior?.remove();
  const dialog = node('dialog', 'cab-dialog');
  dialog.id = 'ready-confirmation';
  dialog.setAttribute('aria-label', label);
  const body = node('p', '', message);
  body.id = 'ready-question';
  dialog.setAttribute('aria-describedby', body.id);
  dialog.append(node('h1', '', label), body);
  const workshop = document.getElementById('ready-dialog');
  if (!workshop?.parentElement) return Promise.resolve(false);
  workshop.parentElement.append(dialog);
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(false), { once: true });
    showConfirmation(dialog, {
      label,
      confirmId: 'ready-confirm',
      cancelId: 'ready-cancel',
      apply: () => resolve(true),
      fallback: () => workshop.querySelector('button[aria-pressed=true]') ?? workshop,
    });
  });
}
export function readyButton(id: string, title: string, run: () => void | Promise<void>) {
  const b = button(title, () => void run());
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
  for (const text of rows) {
    const item = node('li');
    showMeasures(item, text);
    notes.append(item);
  }
  section.append(notes);
  return section;
}
export interface ReviewPosition {
  open: boolean;
  part: string;
}
function missingMeasurements(rows: string[], position: ReviewPosition) {
  const sections = new Map<string, string[]>();
  for (const row of rows) {
    const split = row.indexOf(' · ');
    const name = split < 1 ? 'Other checks' : row.slice(0, split);
    const list = sections.get(name) ?? [];
    list.push(split < 1 ? row : row.slice(split + 3));
    sections.set(name, list);
  }
  const details = node('details', 'wr-missing');
  const choose = node('select');
  choose.id = 'ready-missing-part';
  choose.add(new Option('All parts · ' + rows.length, ''));
  const filter = field('Show missing measurements for', choose);
  filter.classList.add('wr-jump');
  details.append(node('summary', '', 'Missing measurements · ' + rows.length), filter);
  const groups = new Map<string, HTMLElement>();
  for (const [name, notes] of sections) {
    choose.add(new Option(name + ' · ' + notes.length, name));
    const part = node('div');
    const list = node('ul');
    for (const note of notes) {
      const item = node('li');
      showMeasures(item, note);
      list.append(item);
    }
    part.append(node('h3', '', name), list);
    groups.set(name, part);
    details.append(part);
  }
  choose.value = position.part;
  const show = () => {
    position.part = choose.value;
    for (const [name, part] of groups) part.hidden = !!choose.value && choose.value !== name;
  };
  choose.onchange = () => {
    show();
    details.scrollIntoView({ block: 'start' });
  };
  details.open = position.open;
  details.ontoggle = () => {
    position.open = details.open;
  };
  show();
  return details;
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
  position: ReviewPosition,
  visit: (page: 'stock' | 'joints' | 'hardware' | 'dock' | 'first' | 'samples') => void,
  revision: string,
) {
  const view = node('div');
  const first = node('div', 'wr-metrics');
  const pending = node('strong');
  const remaining = () => {
    pending.textContent = String(w.checks.filter((x) => !x).length);
  };
  remaining();
  for (const [title, value] of [
    ['Stock to confirm', node('strong', '', String(p.gates.missing.length))],
    ['Build checks', node('strong', '', String(p.issues.length))],

    ['Shop checks left', pending],
  ] as const) {
    const item = node('div');
    item.append(value, node('span', '', title));
    first.append(item);
  }
  const conflicts = findings.filter((x) => /conflict/i.test(x));
  const unknown = findings.filter((x) => !/conflict/i.test(x) && /unknown/i.test(x));
  const other = findings.filter((x) => !/conflict|unknown/i.test(x));
  const warning = node(
    'div',
    'wr-callout wr-before wr-findings' + (p.layout.excluded.length ? ' wr-alert' : ''),
    layoutSummary(p.layout) +
      ' · ' +
      conflicts.length +
      (conflicts.length === 1 ? ' design conflict' : ' design conflicts'),
  );
  if (other.length) warning.append(' · ' + other.length + ' other checks');
  if (!unknown.length) warning.append(' · 0 missing measurements');
  const links = node('div', 'wr-row');
  if (p.layout.excluded.length)
    links.append(readyButton('review-stock', 'Review exclusions', () => visit('stock')));
  warning.append(links);
  const { machining, followUp } = precutReview(p, visit, group, showMeasures);
  view.append(first, warning, machining);
  const checklist = node('fieldset', 'wr-list');
  checklist.append(node('legend', '', 'Before the first cut'));
  for (const [i, t] of inspection(c).entries()) {
    const label = check('check-' + i, t, !!w.checks[i], (on) => {
      w.checks[i] = on;
      remaining();
      changed();
    });
    annotate(label, w, i, revision);
    checklist.append(label);
  }
  view.append(
    checklist,
    node(
      'p',
      'group-hint',
      'Cabinet → Review covers design checks. Confirm only what you observed here. A check mark cannot establish fit or load capacity.',
    ),
    followUp,
  );
  if (p.gates.missing.length) view.append(group('Material evidence to confirm', p.gates.missing));
  view.append(manifestPanel(p.manifest, showMeasures), accessPanel(findings, showMeasures));
  if (p.stockIssues.length) {
    const unresolved = group('Stock and joints to resolve', p.stockIssues, true);
    const actions = node('div', 'actions');
    actions.append(
      button('Review panel stock', () => visit('stock')),
      button('Review joints & screws', () => visit('joints')),
    );
    unresolved.querySelector('summary')?.after(actions);
    view.append(unresolved);
  }
  if (findings.length) {
    if (conflicts.length) view.append(group('Possible conflicts', conflicts, true));
    if (unknown.length) {
      const missing = missingMeasurements(unknown, position);
      const find = readyButton(
        'find-missing',
        unknown.length + (unknown.length === 1 ? ' missing measurement' : ' missing measurements'),
        () => {
          missing.open = true;
          missing.querySelector('select')?.focus({ preventScroll: true });
          missing.scrollIntoView({ block: 'start' });
        },
      );
      find.title = 'Find missing measurements';
      links.append(find);
      view.append(missing);
    }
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
  preview.id = 'ready-placement';
  preview.role = 'status';
  const excluded = node('details');
  const problem = node('p');
  problem.id = 'ready-stock-error';
  problem.role = 'status';
  const inputs = new Map<string, HTMLInputElement>();
  const entries = node('div', 'wr-list');
  const comparisons = node('div');
  const rotation = check('rotate', 'Allow 90° turns across the grain', w.stock.rotate, (on) => {
    w.stock.rotate = on;
    refresh();
  });
  function refresh() {
    try {
      update();
    } catch {
      preview.textContent = 'Correct sheet measurements first.';
      comparisons.replaceChildren();
    }
    changed();
  }
  const numbers: HTMLElement[] = [];
  function update() {
    comparisons.replaceChildren();
    const edge = inputs.get('edge');
    if (!edge) return;
    edge.setCustomValidity('');
    const half = narrowest(w.stock) / 2;
    if (half > 0 && w.stock.edge >= half)
      edge.setCustomValidity(
        'Margin per edge must be less than ' +
          Number((half * scale).toPrecision(12)) +
          ' ' +
          unit +
          ' to leave usable stock on both axes.',
      );
    for (const input of inputs.values())
      input.setAttribute('aria-invalid', String(!input.validity.valid));
    const invalid = [...inputs.values(), ...entries.querySelectorAll('input')].find(
      (input) => !input.validity.valid,
    );
    problem.textContent = invalid?.validationMessage ?? '';
    problem.hidden = !invalid;
    if (invalid) {
      preview.textContent = 'Layout paused. Correct the marked stock measurement.';
      excluded.hidden = true;
      for (const line of numbers) line.textContent = '';
      return;
    }
    const report = reviewWorkshop(c, w, unit);
    const { layout } = report;
    comparisons.append(
      stockOptions(layout, unit, (stock) => {
        for (const key of ['width', 'length'] as const) {
          const f = inputs.get(key);
          if (f) f.value = String(Number((stock[key] * scale).toPrecision(12)));
        }
        const box = rotation.querySelector('input');
        if (box) box.checked = stock.rotate;
        w.stock = { ...stock };
        extra.value = stock.alternate ?? '';
        refresh();
        preview.tabIndex = -1;
        preview.focus();
      }),
      purchasePanel(report.purchase, unit),
    );
    const required =
      layout.excluded.length + layout.sheets.reduce((n, sheet) => n + sheet.parts.length, 0);
    preview.classList.toggle('wr-alert', !!layout.excluded.length);
    preview.textContent = layout.excluded.length
      ? (layout.sheets.length
          ? 'At least ' +
            layout.sheets.length +
            (layout.sheets.length === 1 ? ' sheet' : ' sheets') +
            ' · '
          : '') +
        layout.excluded.length +
        ' of ' +
        required +
        (required === 1 ? ' blank' : ' blanks') +
        ' unplaced. Review exclusions before buying.' +
        (layout.resolved.length ? ' ' + layout.resolved.length + ' accounted for separately.' : '')
      : layoutSummary(layout) + '.';
    excluded.hidden = !layout.excluded.length;
    excluded.open = !excluded.hidden;
    excluded.replaceChildren(
      node('summary', '', 'Review excluded panels · ' + layout.excluded.length),
    );
    for (const { name, reason } of layout.excluded) {
      const index = report.labels.findIndex((row) => row.id + ' · ' + row.name === name);
      const link = button(name + ' · ' + reason, () => {
        const target = entries.querySelector<HTMLSelectElement>('#ready-decision-' + index);
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: 'center' });
      });
      excluded.append(link);
    }
    for (const [i, line] of numbers.entries()) {
      const label = report.labels[i];
      if (label) showMeasures(line, dimensions(label, unit) + ' · ' + label.status);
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
    inputs.set(key, input);
    input.setAttribute('aria-describedby', 'ready-stock-error');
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
      refresh();
    };
    fields.append(field(title + ' (' + unit + ')', input));
  }
  const extra = secondSheet('ready-alternate', w.stock, unit);
  extra.onchange = () => {
    if (extra.value) w.stock.alternate = alternate(extra.value);
    else delete w.stock.alternate;
    refresh();
  };
  fields.append(field('Optional second sheet size', extra));
  for (const [i, row] of reviewWorkshop(c, w, unit).labels.slice(0, w.decisions.length).entries()) {
    const item = node('div', 'wr-row'),
      select = node('select'),
      title = node('div'),
      sizes = node('small');
    select.id = 'ready-decision-' + i;
    for (const d of decisions)
      select.add(
        new Option(
          {
            Include: 'Make · Include',
            Hold: 'Hold',
            Replaced: 'Separate insert',
            Buy: 'Buy',
            Opening: 'Opening',
          }[d],
          d,
        ),
      );
    select.value = w.decisions[i] ?? 'Hold';
    const label = node('label', '', row.id + ' · ' + row.name);
    label.htmlFor = select.id;
    sizes.id = 'ready-size-' + i;
    select.setAttribute('aria-describedby', sizes.id);
    numbers.push(sizes);
    title.append(label, sizes);
    item.append(title, select, partFields(w, i, unit, refresh, select));
    entries.append(item);
  }
  const frames = node('details');
  frames.append(
    node('summary', '', 'Framing materials · ' + (w.parts.length - w.decisions.length)),
  );
  const info = reviewWorkshop(c, w, unit);
  for (const [i, label] of info.labels.entries()) {
    if (i < w.decisions.length) continue;
    frames.append(node('p', '', label.id + ' · ' + label.name), partFields(w, i, unit, refresh));
  }
  view.append(
    node('h2', '', 'Sheet stock'),
    preview,
    excluded,
    node(
      'p',
      'group-hint',
      'Examples are for layout. Measure each piece before marking it Measured. Clearing a thickness uses cabinet stock first. The fallback only previews unknown cross-panels and cannot qualify a joint.',
    ),
    fields,
    problem,
    rotation,
    comparisons,
    node('h2', '', 'Panel decisions'),
    node(
      'p',
      'group-hint',
      'Use Make for a sheet blank. For Buy or Separate insert, add material, thickness and source. An opening needs a specification. Hold keeps it unresolved. Leave backing as its own part. Expand a material line to edit it.',
    ),
    entries,
    frames,
  );
  update();
  return view;
}

export type ReworkDrafts = Map<number, { date: string; reason: string }>;

export function progressPanel(
  w: Workshop,
  p: Panel,
  unit: Unit,
  run: (apply: (revision: string) => void) => void,
  changed: () => void,
  drafts: ReworkDrafts,
  updateDrafts: () => void,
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
      const omit = p.layout.resolved.some((r) => r.name.startsWith(copyId(part) + ' · '));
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
    const unavailable = /^(Held|Replaced|Opening|Buy)/.test(info.status);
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
      showMeasures(
        warning,
        dimensions(info, unit) +
          ' · ' +
          info.face +
          ' · ' +
          info.step +
          (part.recheck
            ? ' · Verify earlier work. Recorded size · ' + (part.recorded ?? 'Unknown')
            : ''),
      );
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
    const draft = drafts.get(i);
    if (draft) {
      date.value = draft.date;
      note.value = draft.reason;
      item.open = true;
    }
    const more = node('details');
    more.open = !!draft;
    date.oninvalid = () => {
      // A partial native date can still block navigation after its row was
      // filtered out. Reveal the original control without losing its input.
      if (item.hidden) {
        search.value = '';
        filter.checked = false;
        refresh();
      }
      item.open = more.open = true;
    };
    const hint = node('p', 'group-hint');
    const discard = readyButton('discard-' + i, 'Discard draft', async () => {
      if (
        !(await confirmWorkshop(
          'Discard the unrecorded date and reason for ' + copyId(part) + '?',
          'Discard draft',
        ))
      )
        return;
      clearDraft();
      status.textContent = 'Draft discarded. History unchanged.';
      more.querySelector('summary')?.focus();
    });
    function displayDraft() {
      const active = drafts.has(i);
      hint.hidden = discard.hidden = !active;
      hint.textContent =
        'Unrecorded draft · kept here until this workshop closes. Record the replacement to include it in downloads.' +
        (unavailable ? ' Resolve the held or replaced panel in Stock before recording.' : '');
    }
    function clearDraft() {
      date.value = note.value = '';
      drafts.delete(i);
      displayDraft();
      updateDrafts();
    }
    date.oninput = note.oninput = () => {
      if (date.value || note.value || date.validity.badInput)
        drafts.set(i, { date: date.value, reason: note.value });
      else drafts.delete(i);
      status.textContent = '';
      displayDraft();
      updateDrafts();
    };
    const swap = readyButton('replace-' + i, 'Record replacement', async () => {
      if (!date.value || !note.value.trim()) {
        status.textContent = 'Enter the date and reason for the replacement.';
        (!date.value ? date : note).focus();
        return;
      }
      if (
        !(await confirmWorkshop(
          'Replace ' +
            copyId(part) +
            '? Its measurements and marks stay in history. The replacement starts over and physical confirmations clear.',
          'Record replacement',
        ))
      )
        return;
      const chosen = date.value,
        reason = note.value;
      run((digest) => {
        try {
          replacePiece(w, i, chosen, reason, digest, dimensions(info, unit));
          clearDraft();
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
    swap.disabled = unavailable;
    displayDraft();
    more.append(
      node('summary', '', 'Damaged part or rework'),
      hint,
      field('Replacement date', date),
      field('Reason', note),
      swap,
      discard,
      status,
    );
    item.append(title, warning, review, controls, retired);
    if (!unavailable || draft) item.append(more);
    sync();
    list.append(item);
    items.push(item);
  }
  search.oninput = filter.onchange = refresh;
  refresh();
  return view;
}
