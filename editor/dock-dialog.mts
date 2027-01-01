import { icon } from './desktop-dom.mjs';
import type { Design } from '../model.mjs';
import { $, errorMessage, setDialogBusy, showDialog, shown, units } from './dom.mjs';
import { button, section, note, createDockFields } from './dock-fields.mjs';
import {
  bindSlot,
  dockStore,
  newDock,
  newSlot,
  nextName,
  parseDock,
  pinEnclosure,
  prune,
  serializeDock,
  sourceOf,
  syncActiveConfiguration,
  validateDock,
} from './dock-model.mjs';
import type { Dock, Source } from './dock-model.mjs';
import { inspectDock } from './dock-checks.mjs';
import { createDockPreview } from './dock-preview.mjs';
import { measuredDraftStore } from './enclosure-measurement-storage.mjs';
import { parseEnclosureFile, previewEnclosureUpgrade } from './enclosure-measurements.mjs';
import { MAX_FILE } from './enclosure-model.mjs';

type Download = (content: Blob | BlobPart, type: string, name: string) => void;
interface Snapshot {
  doc: Dock;
  id: string;
}
export async function openDockDialog(download: Download, getDesign: () => Design) {
  if (document.querySelector('dialog[open]')) return;
  let saved: Awaited<ReturnType<typeof dockStore.read>> | null = null;
  function failure(e: unknown) {
    return errorMessage(e)
      .replaceAll('Enclosure draft', 'Dock draft')
      .replaceAll('Enclosure recovery', 'Dock recovery');
  }
  let storageError = '',
    focusPreview = false;
  try {
    saved = await dockStore.read();
  } catch (e) {
    storageError = failure(e);
  }
  const initial = saved?.active ?? (await validateDock(newDock()));
  if (document.querySelector('dialog[open]')) return;
  let doc = initial,
    baseline = doc,
    selected = doc.slots[0]?.id ?? '',
    pending = false,
    busy = false;
  const past: Snapshot[] = [],
    future: Snapshot[] = [];
  const unit = units();
  const dialog = document.createElement('dialog');
  dialog.id = 'dock-planner';
  dialog.setAttribute('aria-labelledby', 'dock-heading');
  const heading = document.createElement('h1');
  heading.id = 'dock-heading';
  heading.textContent = 'Dock planner';
  heading.tabIndex = -1;
  const content = document.createElement('div');
  content.className = 'dialog-body enclosure-scroll';
  content.append(heading);
  note(
    content,
    'Place up to eight front-facing sticks on one shelf. Measure finished dimensions in ' +
      unit +
      ' from the rear left. X runs right, Y toward the player and Z up. Blank limits stay unknown.',
  );
  const guide = document.createElement('details');
  const title = document.createElement('summary');
  title.textContent = 'Build two removable fight sticks';
  const steps = document.createElement('ol');
  for (const instruction of [
    'Design and save each player’s controls in Controller.',
    'Use Plan enclosure for each stick. Measure the finished case and connector clearance.',
    'Load each enclosure below into its own slot and check removal travel.',
    'Install the dock in Cabinet. In Electronics Studio, draft the connections and assign a separate encoder to each player.',
  ]) {
    const item = document.createElement('li');
    item.textContent = instruction;
    steps.append(item);
  }
  guide.append(title, steps);
  content.append(guide);
  const actions = (parent: HTMLElement) => {
    const row = document.createElement('div');
    row.className = 'actions layout-dialog-actions';
    parent.append(row);
    return row;
  };
  function selector(parent: HTMLElement, id: string, title: string) {
    const label = document.createElement('label');
    label.className = 'layout-field';
    const field = document.createElement('select');
    field.id = 'dock-' + id;
    label.append(title, field);
    parent.append(label);
    return field;
  }
  const configs = section(content, 'Play configurations');
  note(
    configs,
    'Save multiple play arrangements (fighting, Move/Fire twin sticks, or gated wheel & pedal setups) against this same receiver without altering master cases.',
  );
  const configPicker = selector(configs, 'config', 'Configuration');
  const configActions = actions(configs);
  const swapConfig = button(
    configActions,
    'swap-preview',
    'Preview swap',
    () =>
      void run(async () => {
        const targetId = configPicker.value;
        const { activeConfiguration } = await import('./dock-config-model.mjs');
        const { previewConfigurationSwap } = await import('./dock-swap-checks.mjs');
        const { openSwapPreviewDialog } = await import('./dock-swap-dialog.mjs');
        if (targetId === activeConfiguration(doc).id) {
          message('Choose another saved configuration to preview a swap.');
          return;
        }
        const previewSwap = await previewConfigurationSwap(doc, targetId);
        const applied = await openSwapPreviewDialog({
          preview: previewSwap,
          unit,
          trigger: swapConfig,
          onApply: () => {
            remember(previewSwap.candidateDock, previewSwap.candidateDock.slots[0]?.id ?? '');
          },
        });
        message(
          applied
            ? 'Switched to ' + previewSwap.toLabel + '. Other configurations stayed intact.'
            : 'Swap canceled. Active hardware and sibling sticks stayed unchanged.',
        );
      }),
  );
  const addTwin = button(
    configActions,
    'add-twin',
    'Add twin-stick config',
    () =>
      void run(async () => {
        const { addDockConfiguration } = await import('./dock-config-model.mjs');
        const { dock: next, configuration } = await addDockConfiguration(doc, {
          kind: 'twin-stick',
        });
        remember(next, selected);
        configPicker.value = configuration.id;
        message(
          'Saved ' +
            configuration.label +
            ' alongside the active setup. Master cases stayed unchanged. Choose Preview swap to test fit before switching.',
        );
      }),
  );
  const addFight = button(
    configActions,
    'add-fight',
    'Add fight config',
    () =>
      void run(async () => {
        const { addDockConfiguration } = await import('./dock-config-model.mjs');
        const { dock: next, configuration } = await addDockConfiguration(doc, { kind: 'fight' });
        remember(next, selected);
        configPicker.value = configuration.id;
        message('Saved ' + configuration.label + '. Choose Preview swap to switch.');
      }),
  );
  const removeConfig = button(
    configActions,
    'remove-config',
    'Remove config',
    () =>
      void run(async () => {
        const { removeConfiguration } = await import('./dock-config-model.mjs');
        const next = await removeConfiguration(doc, configPicker.value);
        remember(next, next.slots[0]?.id ?? '');
        message('Removed configuration from preview. Undo restores it.');
      }),
  );
  const sources = section(content, 'Controller enclosures');
  const action = selector(sources, 'source-action', 'Placement');
  action.add(new Option('Add a stick', 'add'));
  action.add(new Option('Replace selected enclosure', 'replace'));
  const sourceActions = actions(sources);
  button(
    sourceActions,
    'add-saved',
    'Use saved enclosure',
    () =>
      void run(async () => {
        const source = (await measuredDraftStore.read()).active;
        if (!source)
          throw Error('Save a measured case in Plan enclosure or load an enclosure JSON file.');
        await place(await pinEnclosure(source));
      }),
  );
  function file(
    parent: HTMLElement,
    id: string,
    title: string,
    read: (raw: string) => Promise<void>,
  ) {
    const field = document.createElement('input');
    field.hidden = true;
    field.type = 'file';
    field.accept = '.json,application/json';
    field.id = 'dock-' + id;
    field.addEventListener('change', () => {
      const item = field.files?.[0];
      field.value = '';
      if (item)
        void run(async () => {
          if (item.size > MAX_FILE) throw Error('Choose a JSON file up to 2 MiB.');
          await read(await item.text());
        });
    });
    button(parent, id + '-choose', title, () => field.click());
    parent.append(field);
  }
  file(sources, 'source-file', 'Load enclosure JSON', async (text) => {
    const parsed = await parseEnclosureFile(text);
    await place(
      await pinEnclosure(
        parsed.schemaVersion === 1 ? (await previewEnclosureUpgrade(parsed)).after : parsed,
      ),
    );
  });
  const picker = selector(sources, 'slot', 'Selected stick');
  picker.addEventListener('change', () => {
    selected = picker.value;
    render();
    message('Review this stick with its neighbors seated.');
  });
  const slotActions = actions(sources);
  const edit = button(
    slotActions,
    'edit-copy',
    'Edit enclosure copy',
    () =>
      void run(async () => {
        const slot = doc.slots.find((s) => s.id === selected);
        if (!slot) return;
        const { openEnclosureDialog } = await import('./enclosure-dialog.mjs');
        await openEnclosureDialog(getDesign, download, undefined, {
          parent: dialog,
          trigger: edit,
          slot: slot.label,
          initial: sourceOf(doc, slot),
          apply: async (enclosure) => {
            if (!dialog.open || selected !== slot.id || !doc.slots.includes(slot))
              throw Error('The selected stick changed. Reopen the copy.');
            return place(await pinEnclosure(enclosure), true);
          },
        });
      }),
  );
  const duplicate = button(
    slotActions,
    'duplicate',
    'Duplicate stick',
    () =>
      void run(async () => {
        const slot = doc.slots.find((s) => s.id === selected);
        if (!slot) return;
        const copy = {
          ...newSlot(nextName(doc, 'Stick'), slot.digest),
          growth: slot.growth,
          at: slot.at,
        };
        remember(
          await validateDock(syncActiveConfiguration({ ...doc, slots: [...doc.slots, copy] })),
          copy.id,
        );
        message('Same enclosure at the same origin. Set its new position and removal path.');
      }),
  );
  const remove = button(
    slotActions,
    'remove',
    'Remove stick',
    () =>
      void run(async () => {
        const slots = doc.slots.filter((s) => s.id !== selected);
        remember(await validateDock(prune({ ...doc, slots })), slots[0]?.id ?? '');
        message('Removed from the preview. Undo restores this stick.');
      }),
  );
  const tools = actions(content);
  const undo = button(tools, 'undo', 'Undo', () => move(past, future));
  const redo = button(tools, 'redo', 'Redo', () => move(future, past));
  undo.prepend(icon('undo'));
  redo.prepend(icon('redo'));
  const revert = button(tools, 'revert', 'Revert fields', () => {
    pending = false;
    render();
    message('Fields reverted.');
  });
  const fresh = button(
    tools,
    'new',
    'New dock',
    () =>
      void run(async () => {
        if (!allowDiscard()) return;
        remember(await validateDock(newDock()), '');
        message('Empty dock preview. The saved dock is unchanged.');
      }),
  );
  const fields = createDockFields(unit, () => {
    pending = true;
    preview.root.hidden = true;
    message('Preview measurements before saving or switching sticks.');
    sync();
  });
  const preview = createDockPreview(unit);
  const layout = document.createElement('div');
  layout.className = 'enclosure-layout';
  layout.append(fields.root, preview.root);
  content.append(layout);
  const files = section(content, 'Dock files and recovery');
  note(
    files,
    'Dock JSON includes frozen enclosures and their panel data. Artwork references do not include image files. The report is a separate read-only download.',
  );
  file(files, 'import', 'Open dock JSON as a preview', async (text) => {
    const next = await parseDock(text);
    if (!allowDiscard()) return;
    remember(next, next.slots[0]?.id ?? '');
    message('Imported dock preview. Save dock to keep it.');
  });
  const downloads = actions(files);
  button(
    downloads,
    'export',
    'Export dock JSON',
    () =>
      void run(async () => {
        download(await serializeDock(doc), 'application/json', 'arcade.dock.json');
        message('Exported dock measurements and frozen enclosures.');
      }),
  );
  const planButton = button(
    downloads,
    'plan',
    'Preview plan',
    () =>
      void run(async () => {
        const { previewPlan } = await import('./plan-preview.mjs');
        await previewPlan(doc, unit, download, planButton);
      }),
  );
  button(downloads, 'report-file', 'Report JSON', () => {
    download(
      JSON.stringify(inspectDock(doc), null, 2) + '\n',
      'application/json',
      'arcade.dock-report.json',
    );
    message('Exported the current comparisons in inches.');
  });
  const recovery = selector(files, 'recovery', 'Previous saves');
  const history = actions(files);
  button(history, 'restore', 'Preview save', () => {
    const entry = saved?.recovery.find((s) => s.id === Number(recovery.value));
    if (!entry) {
      message('Select a previous save.');
      return;
    }
    if (!allowDiscard()) return;
    remember(entry.document, entry.document.slots[0]?.id ?? '');
    message('Recovery preview loaded. Save dock to restore it.');
  });
  button(
    history,
    'discard',
    'Discard save',
    () =>
      void run(async () => {
        if (!saved || !recovery.value || !confirm('Permanently discard this previous dock save?'))
          return;
        saved = await dockStore.discard(saved.generation, Number(recovery.value));
        render();
        message('Removed the selected recovery snapshot.');
      }),
  );
  button(
    history,
    'reload',
    'Reload dock',
    () =>
      void run(async () => {
        if (!allowDiscard()) return;
        const latest = await dockStore.read();
        saved = latest;
        doc = latest.active ?? (await validateDock(newDock()));
        baseline = doc;
        selected = doc.slots[0]?.id ?? '';
        past.length = 0;
        future.length = 0;
        render();
        message('Reloaded the saved dock.');
      }),
  );
  const footer = document.createElement('div');
  footer.className = 'enclosure-footer';
  const status = note(footer, '');
  status.className = 'layout-feedback';
  status.id = 'dock-status';
  status.setAttribute('role', 'status');
  const row = actions(footer);
  const apply = button(
    row,
    'preview',
    'Preview measurements',
    () =>
      void run(async () => {
        remember(await validateDock(fields.read()), selected);
        const s = inspectDock(doc).slots.find((s) => s.id === selected);
        focusPreview = !!s;
        message(
          s
            ? 'Dock preview updated. Review seated and removal checks separately.'
            : 'Receiver preview updated. Add an enclosure.',
        );
      }),
  );
  apply.className = 'primary';
  const save = button(
    row,
    'save',
    'Save dock',
    () =>
      void run(async () => {
        if (!saved) return;
        saved = await dockStore.save(saved.generation, doc);
        baseline = doc;
        render();
        message('Saved dock on this device.');
      }),
  );
  const close = button(row, 'close', 'Close', requestClose);

  function message(text: string) {
    status.textContent = text + (pending ? '' : doc !== baseline ? ' · Unsaved preview' : '');
  }
  function allowDiscard() {
    return (
      (!pending && doc === baseline) ||
      confirm('Leave unsaved dock changes? The saved dock will stay unchanged.')
    );
  }
  function requestClose() {
    if (!busy && allowDiscard()) dialog.close();
  }
  function sync() {
    content.inert = busy;
    configs.disabled = sources.disabled = files.disabled = busy || pending;
    const cfgList =
      doc.schemaVersion === 2 && doc.configurations?.length
        ? doc.configurations
        : [{ id: 'default', label: 'Fighting', kind: 'fight' as const, slots: doc.slots }];
    const hasSlots = doc.slots.length > 0;
    addTwin.disabled = addFight.disabled = !hasSlots || cfgList.length >= 8;
    swapConfig.disabled = removeConfig.disabled = cfgList.length < 2;
    picker.disabled = edit.disabled = duplicate.disabled = remove.disabled = !selected;
    action.disabled = !selected;
    undo.disabled = busy || pending || !past.length;
    redo.disabled = busy || pending || !future.length;
    revert.disabled = busy || !pending;
    fresh.disabled = busy || pending;
    apply.disabled = busy || !pending;
    save.disabled = busy || pending || !saved;
    close.disabled = busy;
    setDialogBusy(dialog, busy);
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    sync();
    try {
      await fn();
    } catch (e) {
      message(failure(e));
    } finally {
      busy = false;
      sync();
      if (focusPreview) {
        focusPreview = false;
        preview.focus();
      }
    }
  }
  function render() {
    const previousCfg = configPicker.value;
    configPicker.replaceChildren();
    const cfgList =
      doc.schemaVersion === 2 && doc.configurations?.length
        ? doc.configurations
        : [{ id: 'default', label: 'Fighting', kind: 'fight' as const, slots: doc.slots }];
    const activeCfgId =
      doc.schemaVersion === 2 && doc.activeConfigurationId ? doc.activeConfigurationId : 'default';
    for (const cfg of cfgList) {
      const mark = cfg.id === activeCfgId ? ' (active)' : '';
      configPicker.add(new Option(cfg.label + mark + ' · ' + cfg.slots.length + ' slots', cfg.id));
    }
    configPicker.value = cfgList.some((c) => c.id === previousCfg) ? previousCfg : activeCfgId;
    picker.replaceChildren();
    action.value = 'add';
    for (const [i, s] of doc.slots.entries()) picker.add(new Option(i + 1 + ' · ' + s.label, s.id));
    picker.value = selected;
    recovery.replaceChildren(new Option('Choose a previous save', ''));
    for (const entry of saved?.recovery ?? [])
      recovery.add(new Option(entry.id + ' · ' + entry.document.label, String(entry.id)));
    fields.render(doc, selected);
    preview.render(inspectDock(doc), selected);
    preview.root.hidden = false;
    sync();
  }
  function remember(next: Dock, id: string) {
    if (JSON.stringify(next) !== JSON.stringify(doc)) {
      past.push({ doc, id: selected });
      if (past.length > 12) past.shift();
      future.length = 0;
      doc = next;
    }
    selected = id;
    pending = false;
    render();
  }
  function move(from: Snapshot[], to: Snapshot[]) {
    const next = from.pop();
    if (!next) return;
    to.push({ doc, id: selected });
    doc = next.doc;
    selected = next.id;
    render();
    message('Dock preview updated.');
  }
  async function place(source: Source, replace = action.value === 'replace') {
    const next = await bindSlot(doc, source, replace ? selected : undefined);
    if (replace) {
      const prior = doc.slots.find((s) => s.id === selected);
      if (!prior) return false;
      if (prior.digest === source.digest) {
        message('This slot already uses that revision.');
        return false;
      }
      const describe = (d: Dock) => {
        const s = d.slots.find((entry) => entry.id === selected);
        if (!s) return '';
        const report = inspectDock(d).slots.find((entry) => entry.id === selected);
        if (!report) throw Error('Missing slot comparison.');
        const { min, max } = report.nominal;
        const dims = [max.x - min.x, max.y - min.y, max.z - min.z].map(shown).join(' × ');
        const conflicts = [...Object.values(report.sides), ...report.seated].filter(
          (c) => c.status === 'conflict',
        );
        return [
          report.source,
          s.digest.slice(0, 12),
          dims + ' ' + unit,
          conflicts.length ? 'Seated conflict: ' + conflicts.map((c) => c.name).join(', ') : '',
        ]
          .filter(Boolean)
          .join(' · ');
      };
      if (
        !confirm(
          'Replace ' +
            prior.label +
            '?\nFrom ' +
            describe(doc) +
            '\nTo ' +
            describe(next) +
            '\nKeep the slot name and origin. Reset its tolerances, contacts, latch, cable, path and access measurements to unknown. Other sticks stay unchanged.',
        )
      )
        return false;
    }
    remember(next, replace ? selected : (next.slots.at(-1)?.id ?? ''));
    message(
      replace
        ? 'Replacement preview loaded. Review the slot before saving.'
        : 'Enclosure placed at the origin. Set its position and removal path.',
    );
    return true;
  }
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    requestClose();
  });
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      $('plan-dock').focus();
    },
    { once: true },
  );
  dialog.append(content, footer);
  $('workspace').append(dialog);
  render();
  message(
    storageError || 'Preview the receiver and both positions. Comparisons do not certify fit.',
  );
  showDialog(dialog);
  heading.focus();
}
