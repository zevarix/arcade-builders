import { normalizeDesign } from '../model.mjs';
import type { Design } from '../model.mjs';
import { showDialog, setDialogBusy, $, errorMessage, units } from './dom.mjs';
import {
  createEnclosure,
  readEnclosureJson,
  validateEnclosure,
  rebindEnclosure,
  serializeEnclosure,
  MAX_FILE,
} from './enclosure-model.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { deriveEnclosureGeometry } from './enclosure-geometry.mjs';
import { enclosureDraftStore } from './enclosure-storage.mjs';
import type { EnclosureDraftState } from './enclosure-storage.mjs';
import { createEnclosureFields } from './enclosure-fields.mjs';
import { createEnclosurePreview, describeEnclosure } from './enclosure-preview.mjs';

type Plan = EnclosureDocument | MeasuredEnclosure;
type V2 = typeof import('./enclosure-measurement-editor.mjs');

function baseOf(doc: Plan): EnclosureDocument {
  if (doc.schemaVersion === 1) return doc;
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
const HISTORY_LIMIT = 12;
const equal = (a: Plan, b: Plan): boolean => JSON.stringify(a) === JSON.stringify(b);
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
  let savedV1: EnclosureDraftState | null = null,
    savedV2: EnclosureDraftState<MeasuredEnclosure> | null = null;
  const errors = { 1: '', 2: '' };
  try {
    savedV1 = await enclosureDraftStore.read();
  } catch (error) {
    errors[1] = errorMessage(error);
  }
  const fresh = await newDraft(sourceDesign);
  if (document.querySelector('dialog[open]') || getDesign() !== source) return;
  let working: Plan = savedV1?.active ?? fresh,
    pending = false,
    editingLayers = false,
    busy = false;
  const past: Plan[] = [],
    future: Plan[] = [];
  let v2: V2 | undefined, layers: ReturnType<V2['createLayerEditor']> | undefined;
  const version = document.createElement('p');
  version.id = 'enclosure-version';
  version.className = 'group-hint';
  version.tabIndex = -1;
  const layerHost = document.createElement('div');
  async function loadV2(refresh = false) {
    if (!v2) {
      v2 = await import('./enclosure-measurement-editor.mjs');
      layers = v2.createLayerEditor(unit, () => {
        pending = true;
        editingLayers = true;
        message('Preview or revert the layer changes before editing the case.');
        sync();
      });
      layerHost.append(layers.root);
      refresh = true;
    }
    if (refresh) {
      try {
        savedV2 = await v2.measuredDraftStore.read();
        errors[2] = '';
      } catch (error) {
        savedV2 = null;
        errors[2] = errorMessage(error);
      }
    }
    return v2;
  }
  function currentDraft() {
    return working.schemaVersion === 1 ? savedV1 : savedV2;
  }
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
    '. The file stores inches. No automatic cuts or physical fit qualification.';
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
    pending = true;
    message(
      'Measurements changed. Preview or revert before saving, exporting or switching drafts.',
    );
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
    'Solid: body and panel face; long dash: slab bounds; short dash: measured usable interior; crosses: reference control centers. Top and underside keep X right and Y toward the player. Front and side keep Z up. Rounded contours and installed hardware are not shown.';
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
    return pending || !equal(working, currentDraft()?.active ?? fresh);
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
  function remember(next: Plan): void {
    if (!equal(next, working)) {
      past.push(working);
      if (past.length > HISTORY_LIMIT) past.shift();
      future.length = 0;
      working = next;
    }
    pending = false;
    render();
  }
  function moveHistory(from: Plan[], to: Plan[]): void {
    const next = from.pop();
    if (!next) return;
    to.push(working);
    working = next;
    pending = false;
    render();
    message('Session history updated. Save to persist.');
  }
  const sourceActions = actions();
  const freshButton = button(
    sourceActions,
    'new',
    'New from controller (v1)',
    () =>
      void run(async () => {
        remember(await newDraft(sourceDesign));
        message('New enclosure from the current controller. Existing saved data is unchanged.');
      }),
  );
  const rebindButton = button(
    sourceActions,
    'rebind',
    'Rebind to current controller',
    () =>
      void run(async () => {
        const next = await rebindEnclosure(baseOf(working), sourceDesign);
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
        if (!(await revise(next))) return;
        message('Controller snapshot rebound. Review the new projections before saving.');
      }),
  );
  const upgradeButton = button(
    sourceActions,
    'upgrade',
    'Preview v2',
    () =>
      void run(async () => {
        if (working.schemaVersion !== 1) return;
        const { after } = await (await loadV2()).previewEnclosureUpgrade(working);
        remember(after);
        version.textContent =
          'v1 → v2 preview · Same panel, case and placement. Layers, installation and service start unknown. ' +
          (savedV2?.active
            ? 'Saving replaces “' + savedV2.active.label + '” in v2 and keeps it in recovery.'
            : 'Your v1 draft stays separate.');
        version.focus();
        message('Preview only. Undo returns to v1. Save as v2 keeps a separate draft.');
      }),
  );
  const otherButton = button(
    sourceActions,
    'open-other',
    'Open saved v2',
    () =>
      void run(async () => {
        const target = working.schemaVersion === 1 ? 2 : 1;
        if (target === 2) await loadV2(true);
        else {
          savedV1 = await enclosureDraftStore.read();
          errors[1] = '';
        }
        const other = target === 1 ? savedV1 : savedV2;
        if (!other) throw Error(errors[target]);
        if (!other.active) {
          message('No saved v' + target + ' enclosure on this device.');
          return;
        }
        if (!allowDiscard()) return;
        remember(other.active);
        message('Opened saved v' + target + ' enclosure. Undo returns to the previous preview.');
      }),
  );
  async function revise(proposed: EnclosureDocument) {
    const next =
      working.schemaVersion === 1
        ? proposed
        : await (await loadV2()).reviewChange(working, proposed);
    if (!next) {
      message('Change cancelled. Existing measurement records are unchanged.');
      return false;
    }
    remember(next);
    return true;
  }
  const inputActions = actions();
  const finalActions = actions();
  const applyButton = button(
    finalActions,
    'preview',
    'Preview measurements',
    () =>
      void run(async () => {
        if (editingLayers && layers && working.schemaVersion === 2) {
          remember(await layers.preview(working));
          message('Layer preview updated. Save as v2 to keep the stack.');
          return;
        }
        if (!(await revise(await createEnclosure(fields.read(working.id), working.source.design))))
          return;
        message('Measurement preview updated. Save enclosure to persist.');
      }),
    true,
  );
  const revertButton = button(inputActions, 'revert', 'Revert fields', () => {
    pending = false;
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
  const restoreButton = button(recoveryActions, 'restore', 'Preview recovery', () => {
    const entry = currentDraft()?.recovery.find((r) => String(r.id) === recovery.value);
    if (entry) {
      remember(entry.document);
      message('Recovery preview loaded. Save to make it the current draft.');
    }
  });
  const discardButton = button(
    recoveryActions,
    'discard',
    'Discard recovery',
    () =>
      void run(async () => {
        const saved = currentDraft();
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
        if (working.schemaVersion === 1)
          savedV1 = await enclosureDraftStore.discard(saved.generation, entry.id);
        else
          savedV2 = await (await loadV2()).measuredDraftStore.discard(saved.generation, entry.id);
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
          if (working.schemaVersion === 1) savedV1 = await enclosureDraftStore.read();
          else savedV2 = await (await loadV2()).measuredDraftStore.read();
          errors[working.schemaVersion] = '';
        } catch (error) {
          if (working.schemaVersion === 1) savedV1 = null;
          else savedV2 = null;
          errors[working.schemaVersion] = errorMessage(error);
          renderRecovery();
          throw error;
        }
        const active = currentDraft()?.active;
        if (!active && working.schemaVersion === 2) {
          message('No saved v2 enclosure. Your preview is unchanged.');
          return;
        }
        working = active ?? fresh;
        past.length = future.length = 0;
        pending = false;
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
          const raw = readEnclosureJson(
            new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer()),
          );
          const imported =
            raw && typeof raw === 'object' && 'schemaVersion' in raw && raw.schemaVersion === 2
              ? await (await loadV2()).validateMeasuredEnclosure(raw)
              : await validateEnclosure(raw);
          remember(imported);
          message(
            'Imported enclosure preview. Save to replace the saved draft; prior saved data is retained in recovery.',
          );
        } finally {
          file.value = '';
        }
      }),
  );
  const fileActions = actions();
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
          working.schemaVersion === 1
            ? await serializeEnclosure(working)
            : await (await loadV2()).serializeMeasuredEnclosure(working),
          'application/json',
          working.id + (working.schemaVersion === 2 ? '.v2' : '') + '.enclosure.json',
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
        const saved = currentDraft();
        if (!saved) throw Error('Enclosure storage unavailable. Export JSON before closing.');
        if (working.schemaVersion === 1) {
          savedV1 = await enclosureDraftStore.save(saved.generation, working);
          message('Saved enclosure on this device.');
        } else {
          if (
            saved.active &&
            saved.active.id !== working.id &&
            !confirm(
              'Replace the saved v2 draft “' +
                saved.active.label +
                '”? It will remain in v2 recovery.',
            )
          )
            return;
          savedV2 = await (await loadV2()).measuredDraftStore.save(saved.generation, working);
          message('Saved v2 enclosure on this device. The v1 draft is unchanged.');
        }
        render();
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
    const saved = currentDraft();
    const selected =
      recovery.dataset['version'] === String(working.schemaVersion) ? recovery.value : '';
    recovery.dataset['version'] = String(working.schemaVersion);
    recoveryHeading.textContent = 'Saved draft and recovery · v' + working.schemaVersion;
    recovery.replaceChildren(new Option('Select a recovery snapshot', ''));
    for (const entry of saved?.recovery ?? [])
      recovery.add(
        new Option(entry.document.label + ' · saved generation ' + entry.id, String(entry.id)),
      );
    if (Array.from(recovery.options).some((option) => option.value === selected))
      recovery.value = selected;
  }
  function sync(): void {
    const saved = currentDraft();
    const storageError = errors[working.schemaVersion];
    fields.disable(busy || editingLayers);
    if (layers) layers.root.disabled = busy || (pending && !editingLayers);
    const locked = busy || pending;
    applyButton.disabled = busy || !pending;
    revertButton.disabled = busy || !pending;
    undoButton.disabled = locked || past.length === 0;
    redoButton.disabled = locked || future.length === 0;
    upgradeButton.hidden = working.schemaVersion === 2;
    upgradeButton.disabled = locked;
    otherButton.disabled = locked;
    otherButton.textContent = working.schemaVersion === 1 ? 'Open saved v2' : 'Open saved v1';
    saveButton.textContent = working.schemaVersion === 1 ? 'Save enclosure' : 'Save as v2';
    freshButton.disabled = locked;
    rebindButton.disabled = locked || working.source.sha256 === fresh.source.sha256;
    file.disabled = locked;
    exportButton.disabled = locked;
    saveButton.disabled = locked || saved === null;
    recovery.disabled = busy || !saved?.recovery.length;
    restoreButton.disabled = locked || !recovery.value;
    discardButton.disabled = locked || !saved || !recovery.value;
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
            saved.recovery.length +
            ' recovery snapshots.'
          : 'No saved enclosure yet.') +
      (pending ? ' Unpreviewed measurements.' : unsaved() ? ' Unsaved preview.' : '');
  }
  function render(): void {
    editingLayers = false;
    const base = baseOf(working);
    fields.render(base);
    layerHost.hidden = working.schemaVersion === 1;
    if (working.schemaVersion === 2) layers?.render(working, base);
    version.textContent =
      working.schemaVersion === 1
        ? 'Enclosure v1 · Preview v2 to add material layers in a separate draft.'
        : 'Enclosure v2 · The v1 draft and recovery stay separate. ' +
          (!savedV2
            ? 'Storage unavailable.'
            : savedV2.active
              ? 'Saved v2 · ' + savedV2.active.label + '.'
              : 'No saved v2 draft.');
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
    preview.render(g);
    checks.replaceChildren();
    for (const [name, value] of [
      ['Footprint', g.checks.footprint],
      ['Mounting plane', g.checks.mountingPlane],
      ['Supports', g.checks.supports],
      ['Service access', g.checks.serviceAccess],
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
  measurements.append(layerHost, fields.root, inputActions);
  const projections = document.createElement('div');
  projections.className = 'enclosure-projections';
  projections.append(summary, preview.root, legend, checks);
  const layout = document.createElement('div');
  layout.className = 'enclosure-layout';
  layout.append(measurements, projections);
  const content = document.createElement('div');
  content.className = 'dialog-body enclosure-scroll';
  content.append(
    heading,
    intro,
    sourceText,
    version,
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
    errors[1]
      ? 'Storage unavailable. Preview and export are available; saved records will not be overwritten.'
      : 'Preview dimensions before saving.',
    Boolean(errors[1]),
  );
  showDialog(dialog);
  heading.focus();
}
