import {
  createBox,
  inspector,
  reviewGeometry,
  describeSource,
  drawingKey,
} from './enclosure-inspector.mjs';
import { createServiceEditor } from './enclosure-service-editor.mjs';
import { createInstallationEditor } from './enclosure-installation-editor.mjs';
import { createClampEditor } from './enclosure-clamps.mjs';
import { normalizeDesign } from '../model.mjs';
import type { Design } from '../model.mjs';
import { showDialog, setDialogBusy, $, errorMessage, units } from './dom.mjs';
import { createEnclosure, MAX_FILE, rebindEnclosure } from './enclosure-model.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';
import {
  parseEnclosureFile,
  serializeMeasuredEnclosure,
  current,
  reference,
} from './enclosure-measurements.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { createLayerEditor, reviewChange } from './enclosure-measurement-editor.mjs';
import { measuredDraftStore } from './enclosure-measurement-storage.mjs';
import { deriveEnclosureGeometry } from './enclosure-geometry.mjs';
import { enclosureDraftStore } from './enclosure-storage.mjs';
import type { EnclosureDraftState } from './enclosure-storage.mjs';
import { createEnclosureFields } from './enclosure-fields.mjs';
import { createEnclosurePreview, describeEnclosure } from './enclosure-preview.mjs';

import { modularKey, modularMaterials } from './modular-model.mjs';

const HISTORY_LIMIT = 12;
const equal = (a: MeasuredEnclosure, b: MeasuredEnclosure): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
type Download = (content: Blob | BlobPart, type: string, name: string) => void;

function newDraft(source: Design, cabinet: boolean): Promise<EnclosureDocument> {
  return createEnclosure(
    {
      id: crypto.randomUUID(),
      label: 'New enclosure',
      mountingMode: cabinet ? 'cabinet-mounted' : 'portable',
      accessStrategy: 'unknown',
      datumLabel: 'Rigid bottom or support datum',
      body: { kind: 'unknown' },
      pose: null,
    },
    source,
  );
}

export async function openEnclosureDialog(
  getDesign: () => Design,
  download: Download,
  mount?: (deck: MeasuredEnclosure) => void,
  copy?: {
    parent?: HTMLDialogElement;
    trigger: HTMLButtonElement;
    slot: string;
    initial: MeasuredEnclosure;
    apply: (next: MeasuredEnclosure) => Promise<boolean>;
  },
): Promise<void> {
  const blocked = () =>
    copy?.parent?.open === false ||
    Array.from(document.querySelectorAll('dialog[open]')).some((d) => d !== copy?.parent);
  if (blocked()) return;
  const mountedCopy = copy && !copy.parent;
  const cabinet = !!mount;
  const returnTo = copy?.trigger ?? document.activeElement;
  const source = getDesign(),
    sourceDesign = normalizeDesign(source),
    unit = units();
  let saved: EnclosureDraftState<MeasuredEnclosure> | null = null,
    storageError = '';
  // The previous store is a read-only source. Every edit, save and export uses one format.
  const [draft, earlier] = await Promise.allSettled([
    copy ? null : measuredDraftStore.read(),
    copy ? null : enclosureDraftStore.read(),
  ]);
  if (draft.status === 'fulfilled') saved = draft.value;
  else storageError = errorMessage(draft.reason);
  const original = earlier.status === 'fulfilled' ? earlier.value : null;
  const fresh = await newDraft(sourceDesign, cabinet);
  let working = copy?.initial ?? saved?.active ?? (await current(original?.active ?? fresh)),
    baseline = working,
    busy = false;
  let pending: 'box' | 'case' | 'layers' | 'clamp' | 'installation' | 'service' | null = null;
  if (blocked() || getDesign() !== source) return;
  const past: MeasuredEnclosure[] = [],
    future: MeasuredEnclosure[] = [];
  const service = createServiceEditor(
    unit,
    () => {
      pending = 'service';
      message('Preview or revert the lid measurements before saving.');
      sync();
    },
    () =>
      void run(async () => {
        if (
          !confirm(
            'Clear motion, item assignments and service checks? Hardware measurements stay in place. You can undo this preview.',
          )
        )
          return;
        remember(await service.apply(working, true));
        message('Lid measurements cleared. Undo restores them.');
      }),
  );
  const installation = createInstallationEditor(
    unit,
    () => {
      pending = 'installation';
      service.stale();
      message('Preview or revert the installation changes before switching items.');
      sync();
    },
    () =>
      void run(async () => {
        remember(await installation.preview(working, true));
        message('Installation item removed. Undo restores it.');
      }),
  );
  const clamps = createClampEditor(
    unit,
    () => {
      pending = 'clamp';
      message('Preview or revert the mounting changes before switching controls.');
      sync();
    },
    (text) => message(text),
  );
  const layers = createLayerEditor(unit, () => {
    pending = 'layers';
    clamps.stale();
    message('Preview or revert the layer changes before editing the case.');
    sync();
  });
  const dialog = document.createElement('dialog');
  dialog.id = 'enclosure-planner';
  dialog.setAttribute('aria-labelledby', 'enclosure-heading');
  const heading = document.createElement('h1');
  heading.id = 'enclosure-heading';
  heading.textContent = copy ? 'Edit enclosure copy' : 'Enclosure planner';
  heading.tabIndex = -1;
  const intro = document.createElement('p');
  intro.className = 'group-hint';
  const warning = document.createElement('p');
  warning.className = 'box-warning';
  const sourceText = document.createElement('p');
  sourceText.id = 'enclosure-source';
  sourceText.className = 'enclosure-source group-hint';
  const stateText = document.createElement('p');
  stateText.id = 'enclosure-state';
  stateText.className = 'group-hint';
  stateText.setAttribute('aria-live', 'polite');
  const status = document.createElement('p');
  status.id = 'enclosure-status';
  status.className = 'layout-feedback';
  status.setAttribute('role', 'status');
  let customPending = false,
    revision = 0,
    typing = false;
  const fields = createEnclosureFields(unit, (custom) => {
    if (!custom && !customPending && (pending === 'box' || box.hasHeight())) {
      void showBox();
      return;
    }
    customPending ||= custom;
    pending = 'case';
    installation.stale();
    service.stale();
    message('Measurements changed. Preview or revert before saving or exporting.');
    sync();
  });
  const box = createBox(fields, () => void showBox());
  box.height.onblur = () => {
    typing = false;
  };
  async function showBox() {
    const ticket = ++revision;
    pending = 'box';
    sync();
    try {
      const next = await box.preview(working);
      if (ticket !== revision) return;
      if (!equal(next, working)) {
        if (!typing) pushHistory();
        working = next;
        typing = document.activeElement === box.height;
      }
      pending = null;
      fields.geometry(reference(working));
      display(reference(working));
      message(
        copy
          ? 'Box preview ready. Apply to update this copy.'
          : 'Box preview ready. Save to keep it.',
      );
    } catch (error) {
      if (ticket !== revision) return;
      box.invalid();
      message(errorMessage(error), true);
    }
    sync();
  }
  const preview = createEnclosurePreview();
  const summary = document.createElement('p');
  summary.id = 'enclosure-summary';
  summary.className = 'group-hint';
  const checks = document.createElement('ul');
  checks.id = 'enclosure-checks';
  checks.className = 'enclosure-checks';
  function actions(): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'actions layout-dialog-actions';
    return row;
  }
  function button(
    row: HTMLElement,
    id: string,
    label: string,
    fn: () => void,
    primary = false,
  ): HTMLButtonElement {
    const b = document.createElement('button');
    b.id = 'enclosure-' + id;
    b.type = 'button';
    b.textContent = label;
    if (primary) b.className = 'primary';
    b.addEventListener('click', fn);
    row.append(b);
    return b;
  }
  function message(text: string, problem = false): void {
    status.textContent = text;
    status.classList.toggle('problem', problem);
  }
  function unsaved(): boolean {
    return pending !== null || !equal(working, baseline);
  }
  function allowDiscard(): boolean {
    return (
      !unsaved() ||
      confirm(
        'Discard unsaved enclosure edits? Your saved enclosure and recovery snapshots will remain unchanged.',
      )
    );
  }
  async function run(fn: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    sync();
    try {
      await fn();
    } catch (error) {
      message(errorMessage(error), true);
    } finally {
      busy = false;
      sync();
    }
  }
  function pushHistory() {
    past.push(working);
    if (past.length > HISTORY_LIMIT) past.shift();
    future.length = 0;
  }
  function remember(next: MeasuredEnclosure): void {
    if (!equal(next, working)) {
      pushHistory();
      working = next;
    }
    pending = null;
    render();
  }
  function moveHistory(from: MeasuredEnclosure[], to: MeasuredEnclosure[]): void {
    const next = from.pop();
    if (!next) return;
    to.push(working);
    working = next;
    pending = null;
    render();
    message(copy ? 'Copy history updated.' : 'Session history updated. Save to persist.');
  }
  const hardwareCounts = document.createElement('p');
  hardwareCounts.id = 'enclosure-hardware-counts';
  hardwareCounts.className = 'group-hint';
  const modularActions = actions();
  const modularButton = button(modularActions, 'modular', 'Modular case…', () => {
    void run(async () => {
      const { chooseModular } = await import('./modular-editor.mjs');
      const next = await chooseModular(working, unit);
      if (!next) return;
      remember(next);
      message('Custom modular plan. Review panel fit, hardware and lid clearance before saving.');
    }).finally(() => modularButton.focus());
  });
  const postActions = actions();
  const addPost = button(postActions, 'add-post', 'Add M4 post', () => {
    void run(async () => {
      const { addModularPost } = await import('./modular-copy.mjs');
      const { next, id } = await addModularPost(working);
      remember(next);
      const picker = installation.root.querySelector<HTMLSelectElement>('#enclosure-install-item');
      if (picker) {
        picker.value = id;
        picker.dispatchEvent(new Event('change'));
      }
      message(
        'Added a post and two face bolts. Enter the measured post bounds to check clearance.',
      );
    });
  });
  const sourceActions = actions();
  const freshButton = button(
    sourceActions,
    'new',
    'New from controller',
    () =>
      void run(async () => {
        remember(await current(await newDraft(sourceDesign, cabinet)));
        message('New enclosure from the current controller. Existing saved data is unchanged.');
      }),
  );
  const rebindButton = button(
    sourceActions,
    'rebind',
    'Rebind to current controller',
    () =>
      void run(async () => {
        const next = await rebindEnclosure(reference(working), sourceDesign);
        const old = working.source.design.panel,
          n = next.source.design.panel;
        if (
          !confirm(
            'Replace the frozen panel snapshot? ' +
              old.width +
              ' × ' +
              old.depth +
              ' in → ' +
              n.width +
              ' × ' +
              n.depth +
              ' in. Case and pose remain unchanged; review the new checks.',
          )
        )
          return;
        const rebound = await reviewChange(working, next);
        if (!rebound) {
          message('Change cancelled. Measurements are unchanged.');
          return;
        }
        remember(rebound);
        message('Controller snapshot rebound. Review the new projections before saving.');
      }),
  );
  const inputActions = actions();
  inputActions.classList.add('box-history');
  const finalActions = actions();
  const applyButton = button(
    finalActions,
    'preview',
    'Preview measurements',
    () =>
      void run(async () => {
        if (pending === 'service') {
          remember(await service.apply(working));
          message('Lid preview updated. ' + service.summary());
          return;
        }
        if (pending === 'installation') {
          remember(await installation.preview(working));
          message('Installation preview updated. ' + installation.summary());
          return;
        }
        if (pending === 'clamp') {
          remember(await clamps.preview(working));
          message('Mounting preview updated. ' + clamps.summary());
          return;
        }
        if (pending === 'layers') {
          remember(await layers.preview(working));
          message(
            copy
              ? 'Layer preview updated. Apply to update this copy.'
              : 'Layer preview updated. Save enclosure to keep the stack.',
          );
          return;
        }
        const next = await reviewChange(
          working,
          await createEnclosure(fields.read(working.id), working.source.design),
        );
        if (!next) {
          message('Change cancelled. Measurements are unchanged.');
          return;
        }
        remember(next);
        message(
          copy
            ? 'Review your changes before applying this copy.'
            : 'Measurement preview updated. Save enclosure to persist.',
        );
      }),
    true,
  );
  const revertButton = button(inputActions, 'revert', 'Revert fields', () => {
    pending = null;
    render();
    message('Unpreviewed measurements reverted.');
    sync();
  });
  const undoButton = button(inputActions, 'undo', 'Undo', () => moveHistory(past, future));
  const redoButton = button(inputActions, 'redo', 'Redo', () => moveHistory(future, past));
  const recoveryHeading = document.createElement('h2');
  recoveryHeading.textContent = 'Saved draft and recovery';
  const recoveryLabel = document.createElement('label');
  recoveryLabel.className = 'layout-field';
  const recovery = document.createElement('select');
  recovery.id = 'enclosure-recovery';
  recoveryLabel.append('Previous saved enclosure', recovery);
  recovery.addEventListener('change', sync);
  const recoveryActions = actions();
  const originals = new Map<string, EnclosureDocument>();
  if (original?.active) originals.set('original', original.active);
  for (const entry of original?.recovery ?? [])
    originals.set('original-' + entry.id, entry.document);
  const restoreButton = button(
    recoveryActions,
    'restore',
    'Preview recovery',
    () =>
      void run(async () => {
        const entry =
          originals.get(recovery.value) ??
          saved?.recovery.find((r) => String(r.id) === recovery.value)?.document;
        if (entry) {
          remember(await current(entry));
          message('Recovery preview loaded. Save enclosure to make it the saved draft.');
        }
      }),
  );
  const discardButton = button(
    recoveryActions,
    'discard',
    'Discard recovery',
    () =>
      void run(async () => {
        const entry = saved?.recovery.find((r) => String(r.id) === recovery.value);
        if (
          !saved ||
          !entry ||
          !confirm(
            'Permanently discard this recovery snapshot: ' +
              entry.document.label +
              '? Export it first if needed.',
          )
        )
          return;
        saved = await measuredDraftStore.discard(saved.generation, entry.id);
        renderRecovery();
        message('Selected recovery snapshot discarded.');
      }),
  );
  const reloadButton = button(
    recoveryActions,
    'reload',
    'Reload saved enclosure',
    () =>
      void run(async () => {
        if (!allowDiscard()) return;
        try {
          saved = await measuredDraftStore.read();
          storageError = '';
        } catch (error) {
          saved = null;
          storageError = errorMessage(error);
          throw error;
        }
        working = saved.active ?? (await current(original?.active ?? fresh));
        baseline = working;
        past.length = future.length = 0;
        pending = null;
        render();
        message('Reloaded the saved enclosure.');
      }),
  );
  const files = document.createElement('label');
  files.className = 'layout-field';
  const file = document.createElement('input');
  file.type = 'file';
  file.id = 'enclosure-import';
  file.accept = '.json,application/json';
  files.append('Import enclosure JSON (preview only)', file);
  file.addEventListener(
    'change',
    () =>
      void run(async () => {
        const selected = file.files?.[0];
        if (!selected) return;
        try {
          if (selected.size > MAX_FILE) throw Error('Enclosure JSON exceeds the 2 MiB limit.');
          const imported = await parseEnclosureFile(
            new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer()),
          );
          remember(await current(imported));
          message(
            'Imported enclosure preview. Save to replace the saved draft; prior saved data is retained in recovery.',
          );
        } finally {
          file.value = '';
        }
      }),
  );
  const fileActions = actions();
  const planButton = button(
    fileActions,
    'plan',
    'Preview plan',
    () =>
      void run(async () => {
        const { previewPlan } = await import('./plan-preview.mjs');
        await previewPlan(working, unit, download, planButton);
      }),
  );
  const exportButton = button(
    fileActions,
    'export',
    'Export enclosure JSON',
    () =>
      void run(async () => {
        if (
          working.source.design.panelImage &&
          !confirm(
            'Export reference-only assembly JSON? Local artwork bytes are not included. Keep the controller ZIP for a complete artwork backup.',
          )
        )
          return;
        download(
          await serializeMeasuredEnclosure(working),
          'application/json',
          working.id + '.enclosure.json',
        );
        message('Enclosure JSON exported. The controller file is unchanged.');
      }),
  );
  const saveButton = button(
    finalActions,
    'save',
    mountedCopy ? 'Apply to cabinet' : copy ? 'Apply to stick' : 'Save enclosure',
    () =>
      void run(async () => {
        if (copy) {
          if (await copy.apply(working)) dialog.close('apply');
          else message('Replacement cancelled. Your copy is still open.');
          return;
        }
        if (!saved) throw Error('Enclosure storage unavailable. Export JSON before closing.');
        saved = await measuredDraftStore.save(saved.generation, working);
        baseline = working;
        renderRecovery();
        message(
          'Saved enclosure on this device.' +
            (cabinet && working.mountingMode === 'cabinet-mounted'
              ? ' Choose Use saved deck to preview the mount.'
              : ''),
        );
      }),
    true,
  );
  const useDeck = button(
    finalActions,
    'use-deck',
    'Use saved deck',
    () => dialog.close('mount'),
    true,
  );
  function close(): void {
    if (!busy && allowDiscard()) dialog.close();
  }
  const closeButton = button(finalActions, 'close', 'Close', close);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      if (returnTo instanceof HTMLElement && returnTo.isConnected) returnTo.focus();
      else if (copy) document.getElementById(copy.trigger.id)?.focus();
      else $('plan-enclosure').focus();
      if (dialog.returnValue === 'mount') mount?.(working);
    },
    { once: true },
  );

  function renderRecovery(): void {
    const selected = recovery.value;
    recovery.replaceChildren(new Option('Select a recovery snapshot', ''));
    for (const entry of saved?.recovery ?? [])
      recovery.add(
        new Option(entry.document.label + ' · saved generation ' + entry.id, String(entry.id)),
      );
    for (const [key, doc] of originals) {
      if (key === 'original' && !saved?.active) continue;
      recovery.add(
        new Option(
          doc.label +
            ' · ' +
            (key === 'original'
              ? 'original draft'
              : 'earlier snapshot ' + key.slice('original-'.length)),
          key,
        ),
      );
    }
    if (Array.from(recovery.options).some((option) => option.value === selected))
      recovery.value = selected;
  }
  function sync(): void {
    fields.disable(
      busy || (pending !== null && pending !== 'case' && pending !== 'box'),
      pending === 'box',
    );
    box.height.disabled =
      busy || (pending !== null && pending !== 'box' && pending !== 'case') || customPending;

    service.root.disabled = busy || (pending !== null && pending !== 'service');
    installation.root.disabled = busy || (pending !== null && pending !== 'installation');
    layers.root.disabled = busy || (pending !== null && pending !== 'layers');
    clamps.root.disabled = busy || (pending !== null && pending !== 'clamp');
    const locked = busy || pending !== null;
    applyButton.disabled = busy || !pending || pending === 'box';
    applyButton.classList.toggle('primary', !!pending && pending !== 'box');
    revertButton.disabled = busy || !pending;
    undoButton.disabled = locked || past.length === 0;
    redoButton.disabled = locked || future.length === 0;
    modularButton.disabled = locked;
    postActions.hidden = !modularKey(working);
    addPost.disabled = locked || !!working.measurements.service;
    freshButton.disabled = locked;
    rebindButton.disabled = locked || working.source.sha256 === fresh.source.sha256;
    file.disabled = locked;
    planButton.disabled = exportButton.disabled = locked;
    saveButton.disabled = locked || (copy ? !unsaved() : saved === null);
    useDeck.hidden =
      !cabinet ||
      !saved?.active ||
      working.mountingMode !== 'cabinet-mounted' ||
      unsaved() ||
      !equal(saved.active, working);
    useDeck.disabled = busy;
    saveButton.classList.toggle('primary', useDeck.hidden && !saveButton.disabled);
    sourceActions.classList.toggle(
      'box-secondary',
      working.source.sha256 === fresh.source.sha256 && !saved?.active,
    );
    rebindButton.classList.toggle('box-secondary', working.source.sha256 === fresh.source.sha256);
    recovery.disabled = busy || recovery.options.length < 2;
    restoreButton.disabled = locked || !recovery.value;
    discardButton.disabled = locked || !saved || !recovery.value || originals.has(recovery.value);
    reloadButton.disabled = busy || pending === 'box';
    setDialogBusy(dialog, busy);
    closeButton.disabled = busy;
    stateText.textContent =
      (copy
        ? 'Private preview. The saved enclosure stays unchanged.'
        : saved === null
          ? 'Local storage unavailable: ' + storageError + ' Export JSON to preserve edits.'
          : saved.active
            ? 'Saved draft available · generation ' +
              saved.generation +
              ' · ' +
              (recovery.options.length - 1) +
              ' recovery snapshots.'
            : original?.active
              ? 'The original draft is preserved. Save to keep changes.'
              : 'No saved enclosure yet.') +
      (earlier.status === 'rejected' ? ' Earlier recovery records unavailable.' : '') +
      (pending ? ' Unpreviewed measurements.' : unsaved() ? ' Unsaved preview.' : '');
  }
  function render(): void {
    const base = reference(working);
    customPending = false;
    ++revision;
    typing = false;
    fields.render(base);
    box.render(working);
    describeSource(working, fresh.source.sha256, cabinet, warning, intro, sourceText);
    if (copy) {
      intro.textContent =
        copy.slot +
        (mountedCopy
          ? ' · Only this cabinet changes. Save the cabinet to keep edits.'
          : ' · Changes apply only to this stick. Save the dock to keep them.');
      warning.textContent =
        'This copy uses a different controller. Rebind only to replace its panel snapshot.';
    }
    display(base);
    renderRecovery();
    sync();
  }
  function display(base: EnclosureDocument) {
    const counts = modularMaterials(working).map((part) => part.name + ' × ' + part.quantity);
    const boards = working.measurements.installation?.boards?.length;
    if (boards) counts.push('Installed PCBs × ' + boards);
    hardwareCounts.hidden = !counts.length;
    hardwareCounts.textContent = counts.join(' · ');
    clamps.render(working, layers.render(working, base));
    const g = deriveEnclosureGeometry(base);
    summary.textContent = describeEnclosure(base, g, unit);
    preview.render(g, installation.render(working, base));
    service.render(working, base, g);
    reviewGeometry(checks, working, g);
  }
  if (copy) freshButton.remove();
  const content = inspector(service.view.root, heading, intro, [
    ['Box', warning, box.root, hardwareCounts, modularActions, sourceActions],
    ['Custom measurements', fields.root],
    ['Lid & access', fields.lid, service.root, service.preview],
    ['Panel layers & mounting', layers.root, clamps.root],
    ['Hardware & clearances', postActions, installation.root],
    ['Review & drawings', summary, checks, preview.root, drawingKey()],
    [
      copy ? 'Files' : 'Files & recovery',
      sourceText,
      fileActions,
      stateText,
      ...(copy ? [] : [files, recoveryHeading, recoveryLabel, recoveryActions]),
    ],
  ]);
  const footer = document.createElement('div');
  footer.className = 'enclosure-footer';
  footer.append(status, inputActions, finalActions);
  dialog.append(content, footer);
  $('workspace').append(dialog);
  render();
  message(
    copy
      ? 'Preview your changes before applying the copy.'
      : storageError
        ? 'Storage unavailable. Preview and export are available; saved records will not be overwritten.'
        : !saved?.active && original?.active
          ? 'Opened your earlier case with the same panel and placement. Layers start unknown. Saving keeps the original in recovery.'
          : saved?.active
            ? 'Opened your saved enclosure.'
            : 'Enter a height to see your box.',
    Boolean(storageError),
  );
  showDialog(dialog);
  heading.focus();
}
