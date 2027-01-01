import { isButtonControl, type Design, type MeasurementUnits } from '../model.mjs';
import { $, showDialog, errorMessage, loadStyles, setDialogBusy, readout } from './dom.mjs';
import { button, node } from './legend-elements.mjs';
import { showConfirmation } from './confirmation.mjs';
import {
  machiningLevers,
  machiningButtons,
  machiningDeck,
  machiningPlan,
} from './machining-model.mjs';
import { featureEditor, inputLabel, selectField } from './machining-features.mjs';
import { machiningDrawing, sectionDrawing } from './machining-drawing.mjs';

interface Actions {
  design: Design;
  unit: MeasurementUnits;
  name: string;
  partId?: string;
  print: (
    d: Design,
    preview: boolean,
    unit: MeasurementUnits,
    references: ReadonlyMap<string, string>,
  ) => void | Promise<void>;
  save?: (d: Design) => Promise<void>;
}
let styled = false;
function control(id: string, title: string, run: () => void) {
  const b = button(title, run);
  b.id = 'machining-' + id;
  return b;
}
function details(label: string, entries: string[], expanded = false) {
  const list = node('details', 'mc-details');
  const lines = node('ul');
  for (const text of entries) lines.append(node('li', '', text));
  list.append(node('summary', '', label + ' · ' + entries.length), lines);
  list.open = expanded && entries.length > 0;
  list.hidden = !entries.length;
  return list;
}
function svg(markup: string) {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  if (!(doc.documentElement instanceof SVGSVGElement)) throw Error('Drawing unavailable.');
  return doc.documentElement;
}

export async function openMachining(actions: Actions): Promise<Design | undefined> {
  if (!styled) {
    await loadStyles('./machining.css');
    styled = true;
  }
  if (document.getElementById('machining-dialog')) return;
  const { design: d } = actions;
  const dialog = node('dialog', 'mc-dialog');
  dialog.id = 'machining-dialog';
  const heading = node('h1', '', 'Hardware machining');
  heading.id = 'machining-title';
  dialog.setAttribute('aria-labelledby', heading.id);
  const body = node('div', 'dialog-body');
  const target = node('div', 'mc-target', actions.name);
  const part = selectField(
    'part',
    d.parts.map((p, i) => [p.id, i + 1 + ' · ' + p.label]),
  );
  if (actions.partId && d.parts.some((p) => p.id === actions.partId)) part.value = actions.partId;
  const units = selectField('unit', [
    ['in', 'in'],
    ['mm', 'mm'],
  ]);
  let unit = actions.unit;
  units.value = unit;
  const op = selectField('operation', []);
  if (d.parts.length) {
    for (const [value, title] of [
      ['recess', 'Round recess'],
      ['opening', 'Through opening'],
      ['plate', 'Mounting plate'],
      ['mounts', 'Fasteners & slots'],
    ] as const)
      op.add(new Option(title, value));
  }
  op.add(new Option('New panel pocket', 'new-panel'));
  for (const pocket of d.pockets ?? [])
    op.add(new Option('Pocket · ' + pocket.label, 'panel:' + pocket.id));
  const pickers = node('div', 'mc-pick');
  if (d.parts.length) pickers.append(inputLabel('Control', part));
  pickers.append(inputLabel('Operation', op), inputLabel('Units', units));
  const work = node('div', 'mc-work');
  const inputs = node('div', 'mc-inputs');
  const stage = node('div', 'mc-stage');
  const drawing = node('div', 'mc-plan');
  drawing.id = 'machining-preview';
  const caption = node(
    'p',
    'group-hint',
    'Top view · X right, Y toward player from rear left. Amber pocket · Blue dashed plate · Violet blind fastener · White through cut · Dashed opening unknown.',
  );
  const section = node('div', 'mc-section');
  section.id = 'machining-section';
  const summary = node('div', 'mc-summary');
  const web = node('strong');
  web.id = 'machining-web';
  const spec = node('div', 'mc-spec');
  const review = node('div', 'mc-review');
  const ref = selectField('reference', []);
  const refWrap = inputLabel('Compare hardware', ref);
  const refNote = node(
    'p',
    'group-hint',
    'Comparisons appear on this report only. They never set your dimensions.',
  );
  const form = node('div');
  const edits = node('div', 'mc-row');
  const status = node('p', 'mc-status');
  status.id = 'machining-status';
  status.role = 'status';
  status.tabIndex = 0;
  const foot = node('div', 'mc-foot');
  const feedback = node('div', 'mc-feedback');
  const checks = control('checks', '', () => {
    const list = spec.querySelector('details');
    if (!list) return;
    list.open = true;
    spec.scrollIntoView({ block: 'start' });
    list.querySelector('summary')?.focus();
  });
  const buttons = node('div', 'mc-row');
  let editor: ReturnType<typeof featureEditor>;
  const refs = new Map<string, string>();
  let removed = false;
  let candidate: Design | undefined;
  let result: Design | undefined;
  let busy = false;
  const dirty = () => removed || editor.dirty();
  const selected = () => d.parts.find((p) => p.id === part.value);
  const measure = (inches: number) => readout(inches * (unit === 'mm' ? 25.4 : 1), 4) + ' ' + unit;
  const cancel = control('cancel', 'Cancel', close);
  const reset = control('reset', 'Reset draft', () => {
    load();
    op.focus();
  });
  const remove = control('remove', 'Remove operation', () => {
    removed = true;
    refresh();
    reset.focus();
  });
  const print = control(
    'print',
    'Print report',
    () =>
      void task(async (next) => {
        await actions.print(next, dirty(), unit, new Map(refs));
        status.textContent = dirty()
          ? 'Preview report prepared. Apply to keep your changes.'
          : 'Report prepared. Verify against your own hardware.';
      }),
  );
  const apply = control(
    'apply',
    'Apply',
    () =>
      void task(async (next) => {
        await actions.save?.(next);
        result = next;
        dialog.close();
      }),
  );
  apply.className = 'primary';
  async function task(run: (next: Design) => Promise<void>) {
    if (busy || !candidate) return;
    const focus = document.activeElement;
    busy = body.inert = buttons.inert = checks.inert = true;
    setDialogBusy(dialog, true);
    try {
      await run(candidate);
    } catch (e) {
      status.textContent = errorMessage(e);
      status.classList.add('mc-alert');
    } finally {
      busy = body.inert = buttons.inert = checks.inert = false;
      setDialogBusy(dialog, false);
      if (dialog.open && focus instanceof HTMLElement && dialog.contains(focus))
        focus.focus({ preventScroll: true });
    }
  }
  function close() {
    if (busy) return;
    if (!dirty()) {
      dialog.close();
      return;
    }
    const ask = node('dialog', 'cab-dialog');
    ask.setAttribute('aria-label', 'Discard machining draft');
    ask.append(
      node('h1', '', 'Discard machining draft?'),
      node('p', '', 'This change has not been applied to ' + actions.name + '.'),
    );
    $('workspace').append(ask);
    showConfirmation(ask, {
      confirmId: 'machining-discard',
      cancelId: 'machining-keep',
      label: 'Discard draft',
      apply: () => dialog.close(),
      fallback: () => cancel,
    });
  }
  // Compare under the same units and temporary references. An edit can
  // affect a different control while the part selector is locked.
  let original: ReturnType<typeof machiningPlan> | undefined;
  function preview(next: Design) {
    const report = machiningPlan(next, unit, refs);
    const row = report.parts.find((r) => r.id === part.value);
    const p = next.parts.find((r) => r.id === part.value);
    const { width, depth, thickness } = next.panel;
    const affected: string[] = [];
    const other: string[] = [];
    if (next !== d) original ??= machiningPlan(d, unit, refs);
    for (const [i, control] of report.parts.entries()) {
      if (control === row) continue;
      for (const warning of control.warnings) {
        const changed = next !== d && !original?.parts[i]?.warnings.includes(warning);
        (changed ? affected : other).push(i + 1 + ' · ' + control.label + ' · ' + warning);
      }
    }
    const conflict = report.panelIssues + affected.length;
    const title = p
      ? part.selectedIndex + 1 + ' · ' + p.label + ' · X ' + measure(p.x) + ' / Y ' + measure(p.y)
      : 'Panel';
    const id = node('strong', '', title);
    summary.replaceChildren(
      id,
      node(
        'div',
        'group-hint',
        measure(width) + ' × ' + measure(depth) + ' · Stock ' + measure(thickness),
      ),
    );
    if (row) {
      web.textContent =
        'Local material ' + (row.thickness === null ? 'withheld' : measure(row.thickness));
      summary.append(
        node(
          'div',
          '',
          'Through opening ' + (row.opening === null ? 'unknown' : 'Ø ' + measure(row.opening)),
        ),
        web,
      );
    }
    spec.replaceChildren();
    spec.hidden = !row;
    checks.hidden = !row?.warnings.length;
    if (row) {
      spec.append(node('strong', '', row.reference), node('p', '', row.limits));
      if (row.warnings.length) {
        const n = row.warnings.length;
        checks.textContent = n + (n === 1 ? ' check' : ' checks');
        checks.setAttribute('aria-label', checks.textContent + ' for ' + row.label + ' hardware');
        spec.append(details('Hardware checks', row.warnings, true));
      }
    }
    drawing.replaceChildren(svg(machiningDrawing(next, p?.id)));
    section.replaceChildren();
    try {
      const y = removed || !candidate ? (p?.y ?? depth / 2) : editor.section();
      section.append(
        node('strong', '', 'Section · Y ' + measure(y)),
        svg(sectionDrawing(next, y)),
        node(
          'p',
          'group-hint',
          'From the player edge · Thickness exaggerated. Blue stock, amber underside cuts, white through cuts. Unknown openings omitted.',
        ),
      );
    } catch (e) {
      section.append(node('p', 'mc-alert', 'Section withheld · ' + errorMessage(e)));
    }
    review.replaceChildren(
      details('New checks on other controls', affected, true),
      details('Selected operations', row?.operations ?? [], true),
      details('Panel pockets', report.pockets),
      details('Panel checks', report.warnings, report.panelIssues > 0),
      details('Other hardware checks', other),
    );
    return conflict;
  }
  function refresh() {
    const changed = dirty();
    candidate = undefined;
    op.disabled = changed;
    part.disabled = changed;
    units.disabled = editor.badInput();
    form.hidden = removed;
    remove.hidden = !editor.removable() || removed;
    remove.disabled = editor.dirty();
    reset.disabled = !changed;
    status.classList.remove('mc-alert');
    try {
      candidate = removed ? editor.remove() : changed ? editor.apply() : d;
      if (!candidate) throw Error('Select an operation to remove.');
      const conflicts = preview(candidate);
      if (conflicts) {
        status.classList.add('mc-alert');
        status.textContent =
          'Machining on hold · Review panel and hardware checks.' +
          (changed ? ' Applying saves this design for correction.' : '');
      } else {
        status.textContent = removed
          ? 'Removal staged. Apply to confirm or reset to keep the operation.'
          : changed
            ? 'Preview · Apply or reset before changing the operation.'
            : 'Planning only · Verify cutter access, retention and strength on a sample.';
      }
    } catch (e) {
      candidate = undefined;
      preview(d);
      status.textContent = errorMessage(e) + ' Showing original panel.';
      status.classList.add('mc-alert');
    }
    apply.disabled = !candidate || !changed || JSON.stringify(candidate) === JSON.stringify(d);
    print.disabled = !candidate;
    print.textContent = changed ? 'Print preview' : 'Print report';
  }
  function load() {
    const p = selected();
    const profiles = !p
      ? []
      : p.kind === 'stick'
        ? machiningLevers
        : isButtonControl(p.kind)
          ? machiningButtons
          : machiningDeck(p.kind);
    ref.replaceChildren(
      new Option(
        p?.hardwareProfileId || p?.deckReference ? 'Saved reference' : 'Manual measurements',
        '',
      ),
    );
    for (const option of profiles) ref.add(new Option(option.label, option.id));
    ref.value = p ? (refs.get(p.id) ?? '') : '';
    refWrap.hidden = refNote.hidden = !p;
    removed = false;
    editor = featureEditor(d, p, op.value, unit, refresh);
    form.replaceChildren(editor.root);
    refresh();
  }
  part.onchange = op.onchange = load;
  units.onchange = () => {
    unit = units.value === 'mm' ? 'mm' : 'in';
    original = undefined;
    editor.convert(unit);
    refresh();
  };
  ref.onchange = () => {
    original = undefined;
    if (ref.value) refs.set(part.value, ref.value);
    else refs.delete(part.value);
    refresh();
  };
  edits.append(reset, remove);
  buttons.append(print, cancel, apply);
  inputs.append(form, edits, refWrap, refNote, spec);
  stage.append(summary, drawing, caption, section, review);
  work.append(inputs, stage);
  body.append(target, pickers, work);
  feedback.append(status, checks);
  foot.append(feedback, buttons);
  dialog.append(heading, body, foot);
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  load();
  $('workspace').append(dialog);
  return new Promise((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(result);
    };
    showDialog(dialog);
  });
}
