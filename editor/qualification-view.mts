import { $, errorMessage, loadStyles, showDialog } from './dom.mjs';
import { download } from './downloads.mjs';
import { node, button } from './legend-elements.mjs';
import { layoutSummary } from './blank-layout.mjs';
import type { Unit } from './plan-document.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { readWorkshop, workshopDigest, type Workshop } from './ready-record.mjs';
import { reviewWorkshop } from './ready-review.mjs';
import { confirmWorkshop } from './ready-panels.mjs';
import { stockDesk } from './qualification-stock.mjs';
import { trialDesk } from './qualification-trials.mjs';
import { fitSheet } from './qualification-guide.mjs';
import { outstanding } from './qualification-checks.mjs';
import { trialBlocks } from './qualification-record.mjs';

type Destination = 'stock' | 'joints' | 'review' | 'sequence';
type Result = Destination | { workshop: Workshop; stock: boolean } | undefined;
let styled = false;
export async function qualify(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  findings: string[],
): Promise<Result> {
  if (!styled) {
    await loadStyles('./qualification.css');
    styled = true;
  }
  const revision = await workshopDigest(w);
  const plan = reviewWorkshop(c, w, unit, revision);
  const dialog = node('dialog');
  dialog.id = 'qualification-dialog';
  const title = node('h1', '', 'Build qualification');
  title.id = 'qualification-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const body = node('div', 'dialog-body');
  const home = node('div', 'bq-home');
  const feedback = node('p', 'group-hint');
  feedback.role = 'status';
  const summary = node('p', 'bq-id', c.label + ' · Workshop ' + revision.slice(0, 12));
  let result: Result;
  let dirty = false;
  const close = (value?: Result) => {
    result = value;
    dialog.close();
  };
  function open(stock: boolean) {
    const back = () => {
      dirty = false;
      title.textContent = 'Build qualification';
      body.replaceChildren(home);
      home.querySelector<HTMLButtonElement>(stock ? '#bq-stock' : '#bq-trials')?.focus();
    };
    const apply = (candidate: Workshop) => {
      const workshop = readWorkshop(JSON.stringify(candidate), c, w.cabinet);
      if (stock && w.checks.some(Boolean)) {
        void confirmWorkshop(
          'This stock change clears your physical confirmations. Previous observations stay in the history.',
          'Apply and recheck',
        ).then((ok) => {
          if (ok) close({ workshop, stock });
        });
      } else close({ workshop, stock });
    };
    const desk = stock
      ? stockDesk(c, w, unit, apply, back)
      : trialDesk(c, w, unit, revision, apply, back);
    desk.addEventListener('input', ({ target }) => {
      if (target instanceof HTMLElement && target.id !== 'bq-part' && target.id !== 'trial-check')
        dirty = true;
    });
    desk.addEventListener('click', ({ target }) => {
      if (target instanceof HTMLElement && target.closest('#bq-best')) dirty = true;
      if (target instanceof HTMLElement && target.closest('#trial-reset')) dirty = false;
    });
    title.textContent = stock ? 'Panels & sheets' : 'Shop observations';
    body.replaceChildren(desk);
    desk.querySelector('select')?.focus({ preventScroll: true });
    body.scrollTop = 0;
  }
  const action = (id: string, label: string, fn: () => void) => {
    const b = button(label, fn);
    b.id = 'bq-' + id;
    return b;
  };
  function row(name: string, detail: string, ...actions: HTMLButtonElement[]) {
    const section = node('section');
    const description = node('div');
    description.append(node('h2', '', name), node('p', '', detail));
    const links = node('div', 'bq-links');
    links.append(...actions);
    section.append(description, links);
    home.append(section);
    return section;
  }
  home.append(summary);
  const panels = action('stock', 'Panels & sheets', () => open(true));
  if (plan.layout.excluded.length) panels.className = 'primary';
  const layout = row('Panel layout', layoutSummary(plan.layout), panels);
  if (plan.layout.excluded.length) {
    const reasons = node('details');
    reasons.append(node('summary', '', 'Why blanks are missing'));
    for (const x of plan.layout.excluded) reasons.append(node('p', '', x.name + ' · ' + x.reason));
    layout.append(reasons);
  }
  row(
    'Material evidence',
    plan.gates.materials,
    action('evidence', 'Review stock', () => close('stock')),
  );
  row(
    'Construction & cuts',
    plan.gates.construction,
    action('joints', 'Joints & screws', () => close('joints')),
    action('cuts', 'Cut sequence', () => close('sequence')),
  );
  const retests = w.checks.filter((_, i) => trialBlocks(w, i, revision)).length;
  row(
    'Dry fit',
    outstanding(w, revision) +
      ' of ' +
      w.checks.length +
      ' physical checks open · ' +
      retests +
      ' to retest · ' +
      findings.length +
      ' design findings. Verify fit and support in the shop.',
    action('trials', 'Record observation', () => open(false)),
    action('checks', 'Pre-cut review', () => close('review')),
  );
  const sheet = action('sheet', 'Download fit sheet', () => {
    try {
      download(
        fitSheet(c, w, unit, revision),
        'text/html;charset=utf-8',
        'fit-sheet-' + revision.slice(0, 12) + '.html',
      );
      feedback.textContent = 'Open the HTML to print. Record observations here after the dry fit.';
    } catch (e) {
      feedback.textContent = errorMessage(e);
    }
  });
  const paper = node('div', 'bq-paper');
  paper.append(
    sheet,
    node('span', 'group-hint', 'Printable worksheet · Leave unverified measurements blank.'),
  );
  home.append(paper, feedback);
  body.append(home);
  dialog.append(title, body);
  dialog.oncancel = (e) => {
    if (!dirty) return;
    e.preventDefault();
    void confirmWorkshop(
      'Leave without applying this preview or recording the observation?',
      'Discard draft',
    ).then((ok) => {
      if (ok) close();
    });
  };
  $('workspace').append(dialog);
  return new Promise<Result>((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(result);
    };
    showDialog(dialog);
  });
}
