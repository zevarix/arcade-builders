import {
  readDeviceRecord,
  restoredWorkshop,
  workshopKey,
  workshopRecord,
  useWorkshop,
} from './ready-presence.mjs';
export { localRecord, useWorkshop } from './ready-presence.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import { readWorkshop, newWorkshop, workshopDigest, type Workshop } from './ready-record.mjs';
import type { CostItem } from './cost-model.mjs';

export interface WorkshopLink {
  record: Workshop;
  revision: string;
  items: CostItem[];
}
export function currentWorkshop(c: Cabinet, digest: string) {
  const raw = workshopRecord(digest);
  return raw === null ? null : readWorkshop(raw, c, digest);
}
// Consent is local to a cabinet revision. It never travels with a private backup.
const autoKey = (digest: string) => 'arcade-planner/workshop-autosave/' + digest;
export function autosaves(digest: string) {
  try {
    return !restoredWorkshop(digest) && localStorage.getItem(autoKey(digest)) === 'on';
  } catch {
    return false;
  }
}
function updateDevice(digest: string, previous: string | null, write: () => void) {
  try {
    if (localStorage.getItem(workshopKey(digest)) !== previous) throw Error('conflict');
    write();
  } catch (e) {
    if (e instanceof Error && e.message === 'conflict')
      throw Error('Workshop changed in another tab. Download this JSON and reopen to compare.', {
        cause: e,
      });
    throw Error('Device storage is unavailable or full. Download workshop JSON instead.', {
      cause: e,
    });
  }
}
export function allowAutosave(digest: string, previous: string, enabled: boolean) {
  updateDevice(digest, previous, () => {
    if (enabled) localStorage.setItem(autoKey(digest), 'on');
    else localStorage.removeItem(autoKey(digest));
  });
}
export function clearWorkshop(digest: string, previous: string) {
  updateDevice(digest, previous, () => {
    localStorage.removeItem(autoKey(digest));
    localStorage.removeItem(workshopKey(digest));
  });
}
export function saveWorkshop(c: Cabinet, digest: string, w: Workshop, previous: string | null) {
  const json = JSON.stringify(w);
  readWorkshop(json, c, digest);
  updateDevice(digest, previous, () => localStorage.setItem(workshopKey(digest), json));
  useWorkshop();
  return json;
}
async function preview(c: Cabinet, workshop: Workshop) {
  const { reviewWorkshop } = await import('./ready-review.mjs');
  const { layout, rows } = reviewWorkshop(c, workshop, 'in');
  return { workshop, layout, rows, revision: await workshopDigest(workshop) };
}
export async function savedWorkshop(c: Cabinet) {
  const { doc, digest } = await cabinetSnapshot(c);
  const w = currentWorkshop(doc, digest);
  return w ? preview(doc, w) : null;
}
export async function initialWorkshop(c: Cabinet) {
  const { doc, digest } = await cabinetSnapshot(c);
  return preview(doc, newWorkshop(doc, digest));
}
// A read-only list must distinguish blocked storage from an absent job. A
// restored project still takes precedence over anything on this device.
export async function linkSnapshot(c: Cabinet, digest: string) {
  const raw = workshopRecord(digest, readDeviceRecord);
  return raw === null ? undefined : rebuild(c, readWorkshop(raw, c, digest));
}
export async function linkWorkshop(
  c: Cabinet,
  incoming?: unknown,
): Promise<WorkshopLink | undefined> {
  const { doc, digest } = await cabinetSnapshot(c);
  let record: Workshop | null;
  if (incoming === undefined) record = currentWorkshop(doc, digest);
  else {
    if (!incoming || typeof incoming !== 'object' || !('record' in incoming))
      throw Error('Invalid workshop backup.');
    record = readWorkshop(JSON.stringify(incoming.record), doc, digest);
  }
  if (!record) return;
  return rebuild(doc, record);
}
async function rebuild(doc: Cabinet, record: Workshop): Promise<WorkshopLink> {
  // Never trust an incoming list of prices or counts. Recreate the quantities.
  const revision = await workshopDigest(record);
  const { reviewWorkshop } = await import('./ready-review.mjs');
  const items = reviewWorkshop(doc, record, 'in').purchase.map((item) => ({
    ...item,
    source: 'Workshop ' + revision.slice(0, 12) + ' · ' + item.source,
  }));
  return { record, revision, items };
}
