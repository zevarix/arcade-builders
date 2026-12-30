import { discrepancyCount } from './first-discrepancies.mjs';
import { firstLog } from './first-log.mjs';
import { plannedHardware } from './ready-hardware.mjs';
import { node, button } from './legend-elements.mjs';
import { errorMessage } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Unit } from './plan-document.mjs';
import { buildSteps, journey } from './ready-journey.mjs';
import { compareWorkshop, fromFiles, carrySelected, type Origin } from './ready-carry.mjs';
import type { Workshop } from './ready-record.mjs';
import { reviewWorkshop } from './ready-review.mjs';
import { confirmWorkshop, readyButton } from './ready-panels.mjs';

type Route =
  | 'stock'
  | 'hardware'
  | 'samples'
  | 'review'
  | 'sequence'
  | 'progress'
  | 'dock'
  | 'joints'
  | 'qualify'
  | 'packet'
  | 'report';
interface Actions {
  edit: () => void;
  compatibility: () => Promise<HTMLElement>;
  leave: (target: 'Budget' | 'Wiring') => Promise<void>;
  go: (page: Route) => void;
  apply: (w: Workshop) => void;
}

function carryPanel(c: Cabinet, w: Workshop, unit: Unit, apply: Actions['apply']) {
  const details = node('details', 'wr-carry');
  details.id = 'ready-carry';
  const label = node(
    'label',
    'wr-field',
    'Earlier Shop packet ZIP or cabinet and workshop JSON together',
  );
  const pick = node('input');
  pick.type = 'file';
  pick.id = 'ready-previous';
  pick.multiple = true;
  pick.accept = '.zip,.json';
  label.append(pick);
  const result = node('div');
  const message = node('p', 'group-hint');
  message.role = 'status';
  details.append(
    node('summary', '', 'Compare an earlier revision'),
    node(
      'p',
      '',
      'Reuse measured stock only where the part still matches. The previous files stay unchanged. Current measurements are protected.',
    ),
    label,
    message,
    result,
  );
  function show(source: Origin) {
    const rows = compareWorkshop(source, c, w, unit);
    const selectable = rows.filter((row) => !row.reason);
    message.textContent =
      'Cabinet ' +
      source.work.cabinet.slice(0, 12) +
      ' → ' +
      w.cabinet.slice(0, 12) +
      ' · ' +
      selectable.length +
      ' available. Earlier values appear first.';
    const chosen = new Set<string>();
    const blocked = node('details');
    blocked.append(node('summary', '', 'Excluded · ' + (rows.length - selectable.length)));
    const submit = readyButton('carry-apply', 'Carry selected measurements', async () => {
      if (!chosen.size) return;
      try {
        const candidate = carrySelected(source, c, w, chosen);
        if (
          await confirmWorkshop(
            'Bring over ' +
              chosen.size +
              ' selected records? Recheck earlier work. All physical confirmations reset. Earlier observations are history only.',
            'Carry and recheck',
          )
        )
          apply(candidate);
      } catch (e) {
        message.textContent = errorMessage(e);
      }
    });
    submit.disabled = true;
    for (const row of rows) {
      if (row.reason) {
        blocked.append(node('p', '', row.label + ' · ' + row.reason + ' · ' + row.detail));
        continue;
      }
      const field = node('label', 'wr-check');
      const check = node('input');
      check.type = 'checkbox';
      check.value = row.id;
      check.onchange = () => {
        if (check.checked) chosen.add(row.id);
        else chosen.delete(row.id);
        submit.disabled = !chosen.size;
        submit.textContent = 'Carry selected records · ' + chosen.size;
      };
      field.append(check, node('span', '', row.label + ' · ' + row.detail));
      result.append(field);
    }
    result.append(blocked);
    if (selectable.length) result.append(submit);
  }
  pick.onchange = async () => {
    result.replaceChildren();
    message.textContent = 'Checking both revisions…';
    pick.disabled = true;
    try {
      show(await fromFiles(Array.from(pick.files ?? [])));
    } catch (e) {
      message.textContent = errorMessage(e);
    } finally {
      pick.value = '';
      pick.disabled = false;
    }
  };
  return details;
}
export function firstBuild(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  plan: ReturnType<typeof reviewWorkshop>,
  revision: string,
  findings: string[],
  actions: Actions,
) {
  const view = node('div', 'wr-first');
  const j = journey(w, revision);
  const update = () => {
    w.journey = j;
    actions.edit();
  };
  const heading = node('h2');
  const steps = buildSteps(w, plan, revision, findings);
  const refresh = () => {
    const i = j.reviewed.indexOf(false);
    heading.textContent =
      i < 0 ? 'All six steps reviewed' : 'Next · ' + (i + 1) + ' of 6 · ' + steps[i]?.name;
  };
  refresh();
  view.append(
    heading,
    node(
      'p',
      'group-hint',
      'Mark each step as you review it. This checklist never clears a hold or confirms a physical check.',
    ),
    carryPanel(c, w, unit, actions.apply),
  );
  const links: [string, Route][][] = [
    [
      ['Stock', 'stock'],
      ['Hardware', 'hardware'],
    ],
    [
      ['Build qualification', 'qualify'],
      ['Scrap samples', 'samples'],
    ],
    [
      ['Pre-cut review', 'review'],
      ['Joints & screws', 'joints'],
      ['Cuts & labels', 'sequence'],
    ],
    [['Progress', 'progress']],
    [['Installed hardware', 'hardware']],
    [
      ['Build qualification', 'qualify'],
      ['Bench report', 'report'],
    ],
  ];
  if (plan.fabrication.rows.length) {
    links[1]?.push(['Compare case prototypes', 'dock']);
    links[3]?.push(['Dock', 'dock']);
  }
  const fit = node('details', 'wr-carry');
  fit.id = 'ready-fit';
  const result = node('div');
  fit.append(node('summary', '', 'Hardware compatibility · Mounts and wiring'), result);
  fit.ontoggle = async () => {
    if (!fit.open || result.firstChild) return;
    result.textContent = 'Checking cabinet hardware…';
    try {
      result.replaceChildren(await actions.compatibility());
    } catch (e) {
      result.textContent = errorMessage(e);
    }
  };
  const statuses: HTMLElement[] = [];
  let open = plan.openDiscrepancies;
  view.append(
    fit,
    firstLog(c, w, plan, revision, () => {
      actions.edit();
      // Refresh counts only when a hold opens or closes. Keep the active
      // input and focus intact during edits.
      const next = discrepancyCount(w, revision);
      if (open === next) return;
      open = next;
      const summary = buildSteps(w, reviewWorkshop(c, w, unit, revision), revision, findings);
      statuses.forEach((line, i) => {
        line.textContent = summary[i]?.status ?? '';
      });
    }),
  );
  const list = node('ol');
  for (const [i, step] of steps.entries()) {
    const item = node('li');
    const prompt = node('label', 'wr-check');
    const mark = node('input');
    mark.type = 'checkbox';
    mark.checked = j.reviewed[i] ?? false;
    mark.id = 'ready-step-' + i;
    mark.onchange = () => {
      j.reviewed[i] = mark.checked;
      refresh();
      update();
    };
    prompt.append(mark, node('span', '', step.name));
    const nav = node('div', 'actions');
    for (const [title, target] of links[i] ?? [])
      nav.append(button(title, () => actions.go(target)));
    if (i === 0) {
      const shop = button('Shopping list', () => void actions.leave('Budget'));
      shop.id = 'ready-shopping';
      nav.append(shop, node('span', 'group-hint', 'Save on device first. Budget reads that copy.'));
    }
    if (i === 4) {
      const wire = button('Open Wiring', () => void actions.leave('Wiring'));
      wire.id = 'ready-wiring';
      nav.append(wire, node('span', 'group-hint', 'Controller Studio → Live tester → Batocera'));
      const link = node('a', '', 'Wiring guide');
      link.href = './docs/studio/wiring/';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      nav.append(link);
    }
    const status = node('p', 'group-hint', step.status);
    statuses.push(status);
    item.append(prompt, node('p', '', step.action), status, nav);
    list.append(item);
  }
  const label = node('label', 'wr-field', 'Private handoff note');
  const note = node('input');
  note.id = 'ready-handoff';
  note.autocomplete = 'off';
  note.maxLength = 360;
  note.value = j.handoff;
  note.placeholder = 'What should the next builder check?';
  note.oninput = () => {
    j.handoff = note.value.trim();
    update();
  };
  label.append(note);
  view.append(
    list,
    label,
    node(
      'p',
      'group-hint',
      'The packet includes this note, drawings and both JSON files. Keep it private. Open cabinet.json first, then workshop.json in Workshop Ready.',
    ),
    button('Prepare Shop packet ZIP', () => actions.go('packet')),
  );
  return view;
}

export function precutReview(
  p: ReturnType<typeof reviewWorkshop>,
  visit: (page: 'first' | 'hardware' | 'dock' | 'samples') => void,
  group: (label: string, rows: string[]) => HTMLElement,
  showMeasures: (el: HTMLElement, text: string) => void,
) {
  const followUp = document.createDocumentFragment();
  const routes = node('div', 'actions wr-next');
  routes.append(
    button('Start or resume first build', () => visit('first')),
    button('Check hardware', () => visit('hardware')),
  );
  if (p.fabrication.rows.length) routes.append(button('Review dock', () => visit('dock')));
  followUp.append(routes);
  if (p.openDiscrepancies)
    followUp.prepend(
      node('p', 'wr-callout', p.openDiscrepancies + ' open discrepancies. Review First build.'),
    );
  const machining = node('details');
  machining.id = 'ready-machining';
  machining.append(
    node(
      'summary',
      '',
      'Machining & hardware · ' +
        p.hardware.holds.length +
        ' holds · ' +
        p.hardware.measured +
        ' of ' +
        p.hardware.total +
        ' measured',
    ),
  );
  for (const g of p.hardware.groups) {
    const control = node('details');
    control.append(node('summary', '', g.label + ' · ' + g.rows.length + ' parts'));
    for (const note of [...g.issues, ...g.notes]) {
      const item = node('p');
      showMeasures(item, note);
      control.append(item);
    }
    for (const row of g.rows) {
      const item = node('p');
      showMeasures(
        item,
        [row.label, ...plannedHardware(row, p.manifest.unit), ...row.warnings].join(' · '),
      );
      control.append(item);
    }
    machining.append(control);
  }
  if (p.hardware.holds.length) machining.append(group('Resolve before cutting', p.hardware.holds));
  machining.append(
    button('Review hardware and measurements', () => visit('hardware')),
    button('Test on scrap', () => visit('samples')),
  );
  if (p.fabrication.holds.length)
    followUp.append(group('Case and receiver holds', p.fabrication.holds));
  return { machining, followUp };
}

export function workshopHeader(
  unit: Unit,
  count: HTMLElement,
  help: HTMLElement,
  ...controls: HTMLElement[]
) {
  const header = node('div', 'wr-header');
  const precision = node('label', 'wr-check');
  const full = node('input');
  full.type = 'checkbox';
  full.id = 'ready-precision';
  precision.append(full, 'Full precision');
  const quick = node('div', 'wr-files');
  quick.append(...controls);
  const scope = node(
    'p',
    'group-hint wr-scope',
    'Private ZIP · Cabinet, workshop and ' + (unit === 'mm' ? 'A4' : 'US Letter') + ' patterns.',
  );
  if (matchMedia('(max-width: 520px), (max-height: 500px)').matches) {
    const files = node('details', 'wr-tools');
    files.append(node('summary', '', 'Save options'), quick, scope);
    header.append(count, files, precision, help);
  } else {
    header.append(count, quick, precision, help, scope);
  }
  return header;
}
