import type { Workshop } from './ready-record.mjs';
// Project import and project history are session-only. Loading a ZIP must
// never replace another private workshop on this device.
let session: Workshop | undefined;
export function useWorkshop(record?: Workshop) {
  session = record;
}
export const workshopKey = (digest: string) => 'arcade-planner/workshop/' + digest;
export function readDeviceRecord(digest: string) {
  return globalThis.localStorage?.getItem(workshopKey(digest)) ?? null;
}
export function localRecord(digest: string): string | null {
  try {
    return readDeviceRecord(digest);
  } catch {
    return null;
  }
}
export function restoredWorkshop(digest: string) {
  return session?.cabinet === digest;
}
export function workshopRecord(digest: string, read = localRecord) {
  return session?.cabinet === digest ? JSON.stringify(session) : read(digest);
}

export const shopRoute =
  'For stock, cut order and labels, open the matching cabinet in Arcade Builders. Choose Cabinet → Workshop Ready → Shop packet ZIP. Check the cabinet and workshop revisions in read-first.txt.';

// A shared drawing must never consult the device's private record. A stored
// job, even when unreadable, prevents a second nominal shopping list.
export function drawingMode(digest: string, editable: boolean) {
  const referenceOnly = !editable || workshopRecord(digest) !== null;
  const note = referenceOnly
    ? 'Drawing dimensions are nominal. Use the matching private workshop for stock decisions. '
    : 'Nominal design estimates only. ';
  return { referenceOnly, notice: note + shopRoute };
}
export function drawingSizes(rows: string[][]) {
  return rows.map(([label = '', , span = '']) => [label, span]);
}
