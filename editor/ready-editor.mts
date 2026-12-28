import { $, errorMessage, loadStyles, showDialog, setDialogBusy } from './dom.mjs';
import { download } from './downloads.mjs';
import { node } from './legend-elements.mjs';
import { glyph, studioIcons } from './desktop-dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Unit } from './plan-document.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import { newWorkshop, readWorkshop, workshopDigest, fileLimit, revise } from './ready-record.mjs';
import { reviewWorkshop, preflight, benchReport } from './ready-review.mjs';
import {
  reviewPanel,
  stockPanel,
  progressPanel,
  readyButton,
  showFastener,
  showMeasures,
  type ReworkDrafts,
} from './ready-panels.mjs';
import { jointEditor } from './ready-joints.mjs';
import { sequenceView } from './ready-sequence.mjs';
import { readyTemplates } from './ready-templates.mjs';

let styled = false;
const pages = [
  ['review', 'Pre-cut review'],
  ['stock', 'Stock'],
  ['joints', 'Joints & screws'],
  ['templates', '1:1 patterns'],
  ['sequence', 'Cuts & labels'],
  ['progress', 'Progress'],
] as const;
type Page = (typeof pages)[number][0];

export async function openWorkshop(c: Cabinet, unit: Unit, trigger: HTMLButtonElement) {
  const { doc, digest } = await cabinetSnapshot(c);
  const findings = await preflight(doc, unit);
  if (!styled) {
    await loadStyles('./ready.css');
    styled = true;
  }
  if (!trigger.isConnected || document.getElementById('ready-dialog')) return;
  const dialog = node('dialog'),
    body = node('div', 'dialog-body'),
    title = node('h1', '', 'Workshop Ready');
  dialog.id = 'ready-dialog';
  title.id = 'ready-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const actions = node('div', 'wr-actions'),
    status = node('div', 'wr-status'),
    foot = node('div', 'wr-foot');
  const count = node('p', 'wr-count'),
    tools = node('div', 'wr-tabs'),
    content = node('div', 'wr-content');
  tools.role = 'group';
  tools.setAttribute('aria-label', 'Workshop sections');
  count.id = 'ready-count';
  status.id = 'ready-status';
  status.role = 'status';
  let w = newWorkshop(doc, digest),
    busy = false,
    dirty = false;
  const tabButtons = new Map<Page, HTMLButtonElement>();
  const drafts: ReworkDrafts = new Map();
  const draftCount = node('span', 'wr-drafts');
  draftCount.role = 'status';
  draftCount.id = 'ready-drafts';
  const position = { open: false, part: '', offset: 0 };
  let current: Page | undefined;
  const draftWarning = () =>
    drafts.size + ' unrecorded ' + (drafts.size === 1 ? 'draft' : 'drafts');
  const read = node('input');
  read.type = 'file';
  read.id = 'ready-file';
  read.accept = '.json,application/json';
  read.hidden = true;
  function summary() {
    draftCount.hidden = !drafts.size;
    draftCount.textContent = drafts.size ? draftWarning() + ' in Progress' : '';
    count.textContent =
      doc.label +
      ' · ' +
      w.pieces.length +
      ' parts · ' +
      unit +
      ' · Cabinet ' +
      digest.slice(0, 12) +
      (dirty ? ' · Unsaved' : '') +
      (drafts.size ? ' · ' + draftWarning() : '');
  }
  function edit() {
    dirty = true;
    summary();
    status.textContent = 'Keep a private JSON copy before leaving.';
  }
  function setup() {
    const checked = w.checks.some(Boolean);
    revise(w);
    edit();
    if (checked || w.pieces.some((p) => p.recheck))
      status.textContent = 'Settings changed. Recheck physical confirmations and earlier work.';
  }
  function confirmLoss() {
    return (
      (!dirty && !drafts.size) ||
      confirm(
        (drafts.size
          ? 'Discard ' + draftWarning() + ' in Progress? Drafts are excluded from downloads. '
          : '') +
          (dirty
            ? 'Leave these workshop changes? Download a private workshop JSON to keep them.'
            : ''),
      )
    );
  }
  async function task(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    const active = document.activeElement;
    body.inert = tools.inert = foot.inert = true;
    setDialogBusy(dialog, true);
    try {
      await fn();
    } catch (e) {
      status.textContent = errorMessage(e);
    } finally {
      body.inert = tools.inert = foot.inert = busy = false;
      setDialogBusy(dialog, false);
      if (active instanceof HTMLElement && active.isConnected && dialog.contains(active))
        active.focus({ preventScroll: true });
      else if (current) tabButtons.get(current)?.focus({ preventScroll: true });
    }
  }
  function valid() {
    // WebKit can keep :invalid on a cleared optional date even when its
    // validity flags are clear. Read the current flags before routing focus.
    const invalid = Array.from(content.querySelectorAll('input')).find(
      (field) => field.willValidate && !field.validity.valid,
    );
    if (invalid) {
      status.textContent =
        (invalid.labels?.[0]?.textContent ?? 'Check field') + ' · ' + invalid.validationMessage;
      invalid.reportValidity();
      invalid.focus({ preventScroll: true });
      invalid.scrollIntoView({ block: 'center' });
      return false;
    }
    try {
      readWorkshop(JSON.stringify(w), doc, digest);
      return true;
    } catch {
      status.textContent = 'Check field values and margins before leaving this section.';
      return false;
    }
  }
  async function open(page: Page) {
    if (current === 'review') position.offset = body.scrollTop;
    const revision = await workshopDigest(w);
    const plan = reviewWorkshop(doc, w, unit);
    const sheet = () => {
      const box = node('div');
      if (plan.issues.length || w.checks.some((x) => !x) || findings.length)
        box.append(
          node(
            'p',
            'wr-callout',
            'Planning copy · Review the outstanding checks before cutting. Replaced and held blanks are omitted.',
          ),
        );
      if (plan.layout.excluded.length) {
        const skipped = node('details');
        skipped.append(node('summary', '', 'Excluded blanks · ' + plan.layout.excluded.length));
        for (const x of plan.layout.excluded)
          skipped.append(node('p', '', x.name + ' · ' + x.reason));
        box.append(skipped);
      }
      const review = [...plan.issues];
      const left = w.checks.filter((v) => !v).length;
      if (findings.length || left)
        review.unshift(
          'Open the bench report · ' +
            findings.length +
            ' cabinet findings · ' +
            left +
            ' outstanding physical checks.',
        );
      box.append(sequenceView(plan.layout, unit, revision, plan.labels, review));
      return box;
    };
    const view =
      page === 'review'
        ? reviewPanel(doc, w, plan, findings, edit, position, visit)
        : page === 'stock'
          ? stockPanel(doc, w, unit, setup)
          : page === 'joints'
            ? jointEditor(doc, unit, w.joints, setup, showFastener, showMeasures)
            : page === 'templates'
              ? readyTemplates(doc, unit, digest)
              : page === 'sequence'
                ? sheet()
                : progressPanel(
                    w,
                    plan,
                    unit,
                    (apply) => void task(async () => apply(await workshopDigest(w))),
                    edit,
                    drafts,
                    summary,
                  );
    content.replaceChildren(view);
    for (const [key, b] of tabButtons) b.setAttribute('aria-pressed', String(key === page));
    current = page;
    body.scrollTop = page === 'review' ? position.offset : 0;
    summary();
    status.textContent =
      'Workshop ' + revision.slice(0, 12) + ' · Save separately from the cabinet file.';
  }
  function visit(id: Page) {
    if (valid()) void task(() => open(id));
  }
  for (const [id, label] of pages) {
    const b = readyButton(id, label, () => visit(id));
    tabButtons.set(id, b);
    tools.append(b);
  }
  const save = (print: boolean) => {
    if (!valid()) return;
    if (
      drafts.size &&
      !confirm(
        'Download the ' +
          (print ? 'bench report' : 'workshop JSON') +
          ' without ' +
          draftWarning() +
          '? Drafts stay in Progress until you record them, discard them or close this workshop.',
      )
    )
      return;
    void task(async () => {
      const revision = await workshopDigest(w);
      const data = print ? benchReport(doc, w, unit, revision, findings) : JSON.stringify(w);
      if (!print) readWorkshop(data, doc, digest);
      download(
        data,
        print ? 'text/html;charset=utf-8' : 'application/json',
        'workshop-' + revision.slice(0, 12) + (print ? '.html' : '.json'),
      );
      if (!print) {
        dirty = false;
        summary();
      }
      status.textContent = print
        ? 'Private report prepared. Open the HTML to print.'
        : 'Verify the downloaded JSON before leaving. Store with the original cabinet.';
    });
  };
  const saveFile = readyButton('save', 'Download workshop JSON', () => save(false));
  saveFile.prepend(glyph(studioIcons.download));
  saveFile.className = 'primary';
  const load = readyButton('open', 'Open JSON', () => read.click());
  read.onchange = () => {
    const file = read.files?.[0];
    read.value = '';
    if (!file) return;
    void task(async () => {
      if (file.size > fileLimit) throw Error('Use a workshop file up to 1 MiB.');
      const candidate = readWorkshop(
        new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
        doc,
        digest,
      );
      reviewWorkshop(doc, candidate, unit);
      if (!confirmLoss()) return;
      w = candidate;
      dirty = false;
      drafts.clear();
      current = undefined;
      position.part = '';
      position.open = false;
      position.offset = 0;
      await open('review');
      status.textContent = 'Loaded matching workshop record. Cabinet unchanged.';
      load.focus();
    });
  };
  const close = readyButton('close', 'Close workshop', () => {
    if (!busy && confirmLoss()) dialog.close();
  });
  const help = node('a', '', 'Workshop guide');
  help.href = './docs/cabinet/workshop/';
  help.target = '_blank';
  help.rel = 'noopener noreferrer';
  actions.append(
    saveFile,
    load,
    readyButton('report', 'Bench report', () => save(true)),
    close,
    read,
  );
  const header = node('div', 'wr-header');
  const precision = node('label', 'wr-check');
  const full = node('input');
  full.type = 'checkbox';
  full.id = 'ready-precision';
  precision.append(full, 'Show full precision');
  header.append(count, precision, help);
  body.append(header, content);
  const messages = node('div', 'wr-messages');
  messages.append(draftCount, status);
  foot.append(messages, actions);
  dialog.append(title, tools, body, foot);
  dialog.oncancel = (e) => {
    if (busy || !confirmLoss()) e.preventDefault();
  };
  const resize = new ResizeObserver(() => {
    content.querySelector('.wr-current')?.scrollIntoView({ block: 'center' });
  });
  dialog.onclose = () => {
    resize.disconnect();
    dialog.remove();
    trigger.focus();
  };
  await open('review');
  $('workspace').append(dialog);
  showDialog(dialog);
  resize.observe(body);
}
