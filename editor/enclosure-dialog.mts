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
  previewEnclosureUpgrade,
} from './enclosure-measurements.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { createLayerEditor, reviewChange } from './enclosure-measurement-editor.mjs';
import { measuredDraftStore } from './enclosure-measurement-storage.mjs';
import { deriveEnclosureGeometry } from './enclosure-geometry.mjs';
import { enclosureDraftStore } from './enclosure-storage.mjs';
import type { EnclosureDraftState } from './enclosure-storage.mjs';
import { createEnclosureFields } from './enclosure-fields.mjs';
import { createEnclosurePreview, describeEnclosure } from './enclosure-preview.mjs';

const HISTORY_LIMIT = 12;
async function current(doc: EnclosureDocument | MeasuredEnclosure): Promise<MeasuredEnclosure> {
  return doc.schemaVersion === 1 ? (await previewEnclosureUpgrade(doc)).after : doc;
}

function reference(doc: MeasuredEnclosure): EnclosureDocument {
  const { kind, id, label, mountingMode, accessStrategy, datumLabel, body, pose, source } = doc;
  return {
    kind,
    id,
    label,
    mountingMode,
    accessStrategy,
    datumLabel,
    body,
    pose,
    source,
    schemaVersion: 1,
  };
}
const equal = (a: MeasuredEnclosure, b: MeasuredEnclosure): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
type Download = (content: Blob | BlobPart, type: string, name: string) => void;

function newDraft(source: Design): Promise<EnclosureDocument> {
  return createEnclosure(
    {
      id: crypto.randomUUID(),
      label: 'New enclosure',
      mountingMode: 'portable',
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
): Promise<void> {
  if (document.querySelector('dialog[open]')) return;
  const source = getDesign(),
    sourceDesign = normalizeDesign(source),
    unit = units();
  let saved: EnclosureDraftState<MeasuredEnclosure> | null = null,
    storageError = '';
  // The previous store is a read-only source. Every edit, save and export uses one format.
  const [draft, earlier] = await Promise.allSettled([
    measuredDraftStore.read(),
    enclosureDraftStore.read(),
  ]);
  if (draft.status === 'fulfilled') saved = draft.value;
  else storageError = errorMessage(draft.reason);
  const original = earlier.status === 'fulfilled' ? earlier.value : null;
  const fresh = await newDraft(sourceDesign);
  let working = saved?.active ?? (await current(original?.active ?? fresh)),
    baseline = working,
    busy = false;
  let pending: 'case' | 'layers' | 'clamp' | 'installation' | 'service' | null = null;
  if (document.querySelector('dialog[open]') || getDesign() !== source) return;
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
  heading.textContent = 'Enclosure planner';
  heading.tabIndex = -1;
  const intro = document.createElement('p');
  intro.className = 'group-hint';
  intro.textContent =
    'Plan a separate enclosure around a frozen controller snapshot. Enter measurements in ' +
    (unit === 'mm' ? 'millimeters' : 'inches') +
    '. The file stores inches. Set service access and placement before layers or hardware. No automatic cuts or physical fit qualification.';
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
  const fields = createEnclosureFields(unit, () => {
    pending = 'case';
    installation.stale();
    service.stale();
    message('Measurements changed. Preview or revert before saving or exporting.');
    sync();
  });
  const preview = createEnclosurePreview();
  const summary = document.createElement('p');
  summary.id = 'enclosure-summary';
  summary.className = 'group-hint';
  const checks = document.createElement('ul');
  checks.id = 'enclosure-checks';
  checks.className = 'enclosure-checks';
  const legend = document.createElement('p');
  legend.className = 'group-hint';
  legend.textContent =
    'Solid: body and panel face; long dash: slab bounds; short dash: measured usable interior; crosses: reference control centers. Top and underside keep X right and Y toward the player. Front and side keep Z up. Shaded boxes show occupied bounds and dotted boxes show space to keep clear. Rounded contours are omitted.';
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
  function remember(next: MeasuredEnclosure): void {
    if (!equal(next, working)) {
      past.push(working);
      if (past.length > HISTORY_LIMIT) past.shift();
      future.length = 0;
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
    message('Session history updated. Save to persist.');
  }
  const sourceActions = actions();
  const freshButton = button(
    sourceActions,
    'new',
    'New from controller',
    () =>
      void run(async () => {
        remember(await current(await newDraft(sourceDesign)));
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
          message('Layer preview updated. Save enclosure to keep the stack.');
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
        message('Measurement preview updated. Save enclosure to persist.');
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
    'Save enclosure',
    () =>
      void run(async () => {
        if (!saved) throw Error('Enclosure storage unavailable. Export JSON before closing.');
        saved = await measuredDraftStore.save(saved.generation, working);
        baseline = working;
        renderRecovery();
        message('Saved enclosure on this device.');
      }),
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
      $('plan-enclosure').focus();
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
    fields.disable(busy || (pending !== null && pending !== 'case'));
    service.root.disabled = busy || (pending !== null && pending !== 'service');
    installation.root.disabled = busy || (pending !== null && pending !== 'installation');
    layers.root.disabled = busy || (pending !== null && pending !== 'layers');
    clamps.root.disabled = busy || (pending !== null && pending !== 'clamp');
    const locked = busy || pending !== null;
    applyButton.disabled = busy || !pending;
    revertButton.disabled = busy || !pending;
    undoButton.disabled = locked || past.length === 0;
    redoButton.disabled = locked || future.length === 0;
    freshButton.disabled = locked;
    rebindButton.disabled = locked || working.source.sha256 === fresh.source.sha256;
    file.disabled = locked;
    planButton.disabled = exportButton.disabled = locked;
    saveButton.disabled = locked || saved === null;
    recovery.disabled = busy || recovery.options.length < 2;
    restoreButton.disabled = locked || !recovery.value;
    discardButton.disabled = locked || !saved || !recovery.value || originals.has(recovery.value);
    reloadButton.disabled = busy;
    setDialogBusy(dialog, busy);
    closeButton.disabled = busy;
    stateText.textContent =
      (saved === null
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
    fields.render(base);
    clamps.render(working, layers.render(working, base));
    const panel = working.source.design;
    const g = deriveEnclosureGeometry(base);
    sourceText.textContent =
      'Frozen controller: ' +
      (panel.title ?? 'Untitled layout') +
      ' · ' +
      panel.panel.width +
      ' × ' +
      panel.panel.depth +
      ' in · v' +
      working.source.version +
      ' · SHA-256 ' +
      working.source.sha256 +
      (working.source.sha256 !== fresh.source.sha256
        ? ' · Current studio controller differs. Rebind is explicit.'
        : '') +
      (panel.panelImage ? ' · Local artwork reference only; image bytes are not included.' : '');
    summary.textContent = describeEnclosure(base, g, unit);
    preview.render(g, installation.render(working, base));
    service.render(working, base, g);
    checks.replaceChildren();
    for (const [name, value] of [
      ['Footprint', g.checks.footprint],
      ['Mounting plane', g.checks.mountingPlane],
      ...(!working.measurements.installation?.supports.length
        ? [['Supports', g.checks.supports] as const]
        : []),
      ...(!working.measurements.service
        ? [['Service access', g.checks.serviceAccess] as const]
        : []),
    ] as const) {
      const li = document.createElement('li');
      li.textContent =
        name +
        ' — ' +
        (value.status === 'meets-modeled-condition'
          ? 'Modeled condition only'
          : value.status === 'conflict'
            ? 'Review conflict'
            : 'Unknown') +
        ': ' +
        value.message;
      checks.append(li);
    }
    const qualification = document.createElement('li');
    qualification.textContent =
      'Not qualified: no physical fit, hinge/latch, load or machining approval.';
    checks.append(qualification);
    renderRecovery();
    sync();
  }
  const measurements = document.createElement('div');
  measurements.className = 'enclosure-measurements';
  measurements.append(
    layers.root,
    clamps.root,
    fields.root,
    installation.root,
    service.root,
    inputActions,
  );
  const projections = document.createElement('div');
  projections.className = 'enclosure-projections';
  projections.append(summary, service.preview, preview.root, legend, checks);
  const layout = document.createElement('div');
  layout.className = 'enclosure-layout';
  layout.append(measurements, projections);
  const content = document.createElement('div');
  content.className = 'dialog-body enclosure-scroll';
  content.append(
    heading,
    intro,
    sourceText,
    sourceActions,
    layout,
    recoveryHeading,
    stateText,
    recoveryLabel,
    recoveryActions,
    files,
    fileActions,
  );
  const footer = document.createElement('div');
  footer.className = 'enclosure-footer';
  footer.append(status, finalActions);
  dialog.append(content, footer);
  $('workspace').append(dialog);
  render();
  message(
    storageError
      ? 'Storage unavailable. Preview and export are available; saved records will not be overwritten.'
      : !saved?.active && original?.active
        ? 'Opened your earlier case with the same panel and placement. Layers start unknown. Saving keeps the original in recovery.'
        : 'Preview dimensions before saving.',
    Boolean(storageError),
  );
  showDialog(dialog);
  heading.focus();
}
