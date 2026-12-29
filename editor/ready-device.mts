import {
  allowAutosave,
  autosaves,
  clearWorkshop,
  localRecord,
  saveWorkshop,
} from './ready-storage.mjs';
import { errorMessage } from './dom.mjs';
import { node } from './legend-elements.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { workshopDigest, type Workshop } from './ready-record.mjs';
import { confirmWorkshop, readyButton, type ReworkDrafts } from './ready-panels.mjs';

interface DeviceActions {
  current: () => Workshop;
  saved: boolean;
  status: HTMLElement;
  valid: (reveal?: boolean) => boolean;
  task: (run: () => Promise<void>) => Promise<void>;
  drafts: ReworkDrafts;
  changed: (dirty: boolean) => void;
}

export function deviceControls(doc: Cabinet, digest: string, actions: DeviceActions) {
  const { current, saved, status, valid, task, drafts, changed } = actions;
  let previous = localRecord(digest);
  const automatic = node('input');
  automatic.type = 'checkbox';
  automatic.id = 'ready-autosave';
  automatic.checked = saved && previous !== null && autosaves(digest);
  function edit() {
    let dirty = true;
    status.textContent = 'Save on device or download workshop JSON before leaving.';
    if (automatic.checked && previous !== null) {
      // A partial number can serialize as null, which is a valid unknown
      // measurement. Keep the last saved copy until the whole form is valid.
      if (!valid(false)) {
        status.textContent = 'Autosave paused. Finish the incomplete or invalid measurement.';
        changed(true);
        return;
      }
      try {
        if (!autosaves(digest))
          throw Error('Autosave stopped. Check the saved workshop before replacing it.');
        previous = saveWorkshop(doc, digest, current(), previous);
        dirty = false;
        status.textContent = 'Saved on device. Unrecorded drafts stay outside this copy.';
      } catch (error) {
        status.textContent = 'Not saved · ' + errorMessage(error);
      }
    }
    changed(dirty);
  }
  async function saveLocal(enable: boolean) {
    const w = current();
    if (!valid()) return;
    if (drafts.size) {
      status.textContent = 'Record or discard the drafts in Progress before saving.';
      return;
    }
    if (
      previous !== null &&
      previous !== JSON.stringify(w) &&
      !(await confirmWorkshop(
        'Replace the workshop saved for this cabinet revision? Download a copy first if you need both.',
        'Replace saved workshop',
      ))
    )
      return;
    await task(async () => {
      const revision = await workshopDigest(w);
      previous = saveWorkshop(doc, digest, w, previous);
      clear.hidden = false;
      changed(false);
      allowAutosave(digest, previous, enable);
      automatic.checked = enable;
      status.textContent =
        'Workshop ' +
        revision.slice(0, 12) +
        ' saved on device. Keep the matching cabinet. Sheet layout and Budget use this copy.';
    });
  }
  const local = readyButton('local', 'Save on device', () => void saveLocal(automatic.checked));
  const autoLabel = node('label', 'wr-check');
  autoLabel.append(automatic, 'Autosave on device');
  automatic.onchange = () => {
    if (automatic.checked) {
      // Keep the control off if validation, replacement or saving is cancelled.
      automatic.checked = false;
      void saveLocal(true);
    } else if (previous !== null) {
      try {
        allowAutosave(digest, previous, false);
        status.textContent = 'Autosave off. The last device copy is unchanged.';
      } catch (error) {
        status.textContent = errorMessage(error);
      }
    }
  };
  const clear = readyButton('clear', 'Clear device copy', async () => {
    if (
      previous === null ||
      !(await confirmWorkshop(
        'Remove the private workshop for this cabinet revision and stop autosave? Keep a JSON backup if needed. The open record stays here until you close it.',
        'Clear device copy',
      ))
    )
      return;
    try {
      clearWorkshop(digest, previous);
      previous = null;
      automatic.checked = false;
      clear.hidden = true;
      local.focus();
      changed(true);
      status.textContent = 'Device copy cleared. Save again to keep the open record.';
    } catch (error) {
      status.textContent = errorMessage(error);
    }
  });
  clear.hidden = previous === null;
  return { automatic, local, autoLabel, clear, edit };
}
