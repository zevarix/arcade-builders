import { firstBuild } from './ready-first-build.mjs';
import { hardwarePanel } from './ready-hardware-view.mjs';
import { fabricationPanel } from './ready-fabrication.mjs';
import { readySamples } from './ready-samples.mjs';
import { confirmed } from './qualification-checks.mjs';
import { currentWorkshop } from './ready-storage.mjs';
import { deviceControls } from './ready-device.mjs';
import { $, errorMessage, loadStyles, showDialog, setDialogBusy } from './dom.mjs';
import { download } from './downloads.mjs';
import { node } from './legend-elements.mjs';
import { glyph, studioIcons } from './desktop-dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Unit } from './plan-document.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import {
  effective,
  newWorkshop,
  readWorkshop,
  workshopDigest,
  fileLimit,
  revise,
} from './ready-record.mjs';
import { reviewWorkshop, preflight, benchReport } from './ready-review.mjs';
import {
  confirmWorkshop,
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
  ['first', 'First build'],
  ['stock', 'Stock'],
  ['dock', 'Dock'],
  ['hardware', 'Hardware'],
  ['joints', 'Joints & screws'],
  ['samples', 'Scrap samples'],
  ['templates', '1:1 patterns'],
  ['sequence', 'Cuts & labels'],
  ['progress', 'Progress'],
] as const;
type Page = (typeof pages)[number][0];

export async function openWorkshop(c: Cabinet, unit: Unit, trigger: HTMLButtonElement) {
  const { doc, digest } = await cabinetSnapshot(c);
  const findings = await preflight(doc, unit);
  if (!styled) {
    await Promise.all([loadStyles('./ready.css'), loadStyles('./ready-first.css')]);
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
  let saved: ReturnType<typeof currentWorkshop> = null;
  let unreadable = false;
  try {
    saved = currentWorkshop(doc, digest);
  } catch {
    unreadable = true;
  }
  let w = saved ?? newWorkshop(doc, digest),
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
  const { automatic, local, autoLabel, clear, edit } = deviceControls(doc, digest, {
    current: () => w,
    saved: !!saved,
    status,
    valid,
    task,
    drafts,
    changed(next) {
      dirty = next;
      summary();
    },
  });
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
  function setup(hardwareEdit = false) {
    const checked = w.checks.some(Boolean);
    revise(w, hardwareEdit);
    edit();
    if (checked || w.pieces.some((p) => p.recheck))
      status.textContent += ' Recheck physical confirmations and earlier work.';
  }
  async function confirmLoss() {
    return (
      (!dirty && !drafts.size) ||
      confirmWorkshop(
        (drafts.size
          ? 'Discard ' + draftWarning() + ' in Progress? Drafts are excluded from downloads. '
          : '') +
          (dirty
            ? 'Leave these workshop changes? Download a private workshop JSON to keep them.'
            : ''),
        'Discard changes',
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
  function describeError(field: HTMLInputElement) {
    field.setAttribute('aria-invalid', 'true');
    if (!field.hasAttribute('aria-describedby')) field.setAttribute('aria-describedby', status.id);
    status.textContent =
      (field.labels?.[0]?.textContent ?? 'Check field') + ' · ' + field.validationMessage;
  }
  content.addEventListener('input', ({ target }) => {
    if (!(target instanceof HTMLInputElement) || !target.hasAttribute('aria-invalid')) return;
    if (!target.validity.valid) describeError(target);
    else {
      target.setAttribute('aria-invalid', 'false');
      if (target.getAttribute('aria-describedby') === status.id)
        target.removeAttribute('aria-describedby');
    }
  });
  function valid(reveal = true) {
    // WebKit can keep :invalid on a cleared optional date even when its
    // validity flags are clear. Read the current flags before routing focus.
    const invalid = Array.from(content.querySelectorAll('input')).find(
      (field) => field.willValidate && !field.validity.valid,
    );
    // Automatic saves validate the record in saveWorkshop. Never move
    // focus or run validation handlers in the middle of typing.
    if (!reveal) return !invalid;
    if (invalid) {
      // Run field handlers to reveal filtered parts without the browser popover.
      invalid.checkValidity();
      for (const section of content.querySelectorAll('details'))
        if (section.contains(invalid)) section.open = true;
      describeError(invalid);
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
    if (w.trials) w.checks = w.checks.map((_, i) => confirmed(w, i, revision));
    const plan = reviewWorkshop(doc, w, unit);
    const sheet = () => {
      const box = node('div');
      const review = [...plan.issues, ...plan.gates.missing];
      const left = w.checks.filter((v) => !v).length;
      if (review.length || left || findings.length)
        box.append(
          node(
            'p',
            'wr-callout',
            'Planning copy · Resolve checks before cutting. Replaced and held blanks are omitted.',
          ),
        );
      if (plan.layout.excluded.length) {
        const skipped = node('details');
        skipped.append(node('summary', '', 'Excluded blanks · ' + plan.layout.excluded.length));
        for (const x of plan.layout.excluded)
          skipped.append(node('p', '', x.name + ' · ' + x.reason));
        box.append(skipped);
      }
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
    const sections: Record<Page, () => HTMLElement> = {
      review: () => reviewPanel(doc, w, plan, findings, edit, position, visit, revision),
      first: () =>
        firstBuild(doc, w, unit, plan, revision, findings, {
          edit,
          go(id) {
            if (id === 'qualify' || id === 'packet' || id === 'report')
              document.getElementById('ready-' + id)?.click();
            else visit(id);
          },
          apply(candidate) {
            if (drafts.size) {
              status.textContent =
                'Record or discard drafts in Progress before carrying measurements.';
              return;
            }
            void task(async () => {
              w = candidate;
              position.offset = 0;
              edit();
              const result = status.textContent;
              await open('review');
              status.textContent = 'Measurements carried. Recheck physical findings. ' + result;
            });
          },
        }),
      hardware: () => hardwarePanel(doc, w, unit, edit, () => setup(true)),
      dock: () => fabricationPanel(doc, w, unit, setup, edit),
      samples: () => readySamples(doc, w, unit, revision, edit),
      stock: () => stockPanel(doc, w, unit, setup),
      joints: () =>
        jointEditor(doc, unit, w.joints, setup, showFastener, showMeasures, effective(doc, w)),
      templates: () => readyTemplates(doc, unit, revision),
      sequence: sheet,
      progress: () =>
        progressPanel(
          w,
          plan,
          unit,
          (apply) => void task(async () => apply(await workshopDigest(w))),
          edit,
          drafts,
          summary,
        ),
    };
    content.replaceChildren(sections[page]());
    for (const [key, b] of tabButtons) b.setAttribute('aria-pressed', String(key === page));
    current = page;
    tabButtons.get(page)?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    body.scrollTop = page === 'review' ? position.offset : 0;
    summary();
    status.textContent =
      'Workshop ' +
      revision.slice(0, 12) +
      (automatic.checked ? ' · Autosave on device' : ' · Save separately from the cabinet file.');
  }
  function visit(id: Page) {
    if (valid()) void task(() => open(id));
  }
  for (const [id, label] of pages) {
    if (id === 'dock' && doc.mount?.source.kind !== 'arcade-builders-dock') continue;
    const b = readyButton(id, label, () => visit(id));
    tabButtons.set(id, b);
    tools.append(b);
  }
  const save = async (print: boolean) => {
    if (!valid()) return;
    if (
      drafts.size &&
      !(await confirmWorkshop(
        'Download the ' +
          (print ? 'bench report' : 'workshop JSON') +
          ' without ' +
          draftWarning() +
          '? Drafts stay in Progress until you record them, discard them or close this workshop.',
        'Download without drafts',
      ))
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
      if (!(await confirmLoss())) return;
      w = candidate;
      automatic.checked = false;
      dirty = false;
      drafts.clear();
      current = undefined;
      position.part = '';
      position.open = false;
      position.offset = 0;
      await open('review');
      status.textContent =
        'Loaded matching workshop record. Save on device to update Sheet layout and Budget.';
      load.focus();
    });
  };
  const close = readyButton('close', 'Close workshop', async () => {
    if (!busy && (await confirmLoss())) dialog.close();
  });
  const help = node('a', '', 'Guide');
  help.ariaLabel = 'Workshop guide';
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
  precision.append(full, 'Full precision');
  const quick = node('div', 'wr-files');
  const packet = readyButton('packet', 'Shop packet ZIP', () => {
    if (!valid()) return;
    if (drafts.size) {
      status.textContent =
        'Record or discard the drafts in Progress before making the shop packet.';
      return;
    }
    void task(async () => {
      status.textContent = 'Preparing private packet and 1:1 paper patterns…';
      const { shopPacket } = await import('./ready-packet.mjs');
      const { loadPdfLib } = await import('./export-workflow.mjs');
      const revision = await workshopDigest(w);
      const zip = await shopPacket(doc, w, unit, await loadPdfLib());
      download(zip, 'application/zip', 'shop-' + revision.slice(0, 12) + '.zip');
      status.textContent =
        'Private packet prepared. Read read-first.txt and verify the scale of proof.pdf.';
    });
  });
  quick.append(local, packet, autoLabel, clear);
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
  body.append(header, content);
  const messages = node('div', 'wr-messages');
  messages.append(draftCount, status);
  foot.append(messages, actions);
  dialog.append(title, tools, body, foot);
  dialog.oncancel = (e) => {
    e.preventDefault();
    if (!busy) close.click();
  };
  const resize = new ResizeObserver(() => {
    content.querySelector('.wr-current')?.scrollIntoView({ block: 'center' });
  });
  dialog.onclose = () => {
    resize.disconnect();
    dialog.remove();
    if (document.activeElement === document.body) trigger.focus();
  };
  await open('review');
  if (unreadable)
    status.textContent =
      'Cannot read the saved workshop. Starting a fresh preview. Saving on this device will ask before replacing it.';
  else if (saved)
    status.textContent =
      'Restored matching workshop · ' +
      (await workshopDigest(w)).slice(0, 12) +
      (automatic.checked ? ' · Autosave on device' : '');
  $('workspace').append(dialog);
  showDialog(dialog);
  const entry = readyButton('qualify', '', () => {
    if (!valid()) return;
    if (drafts.size) {
      status.textContent = 'Record or discard drafts in Progress first.';
      return;
    }
    void task(async () => {
      const { qualify } = await import('./qualification-view.mjs');
      const result = await qualify(doc, w, unit, findings);
      if (!result) return;
      position.offset = 0;
      current = undefined;
      if (typeof result === 'string') return open(result);
      w = result.workshop;
      if (result.stock) setup();
      else edit();
      const message = status.textContent;
      await open('review');
      status.textContent = message;
    });
  });
  entry.title = 'Build qualification';
  entry.replaceChildren(node('span', '', 'Build qualification'), node('span', '', 'Qualify'));
  dialog.querySelector('.dialog-close')?.before(entry);
  resize.observe(body);
}
