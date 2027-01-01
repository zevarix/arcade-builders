import type { Cabinet } from './cabinet-model.mjs';
import { readWorkshopCorners, resetWorkshopCorners } from './corner-plan.mjs';
import type { Workshop } from './ready-record.mjs';
import { readDiscrepancies } from './first-discrepancies.mjs';
import { readJourney, unreview } from './ready-journey.mjs';
import { readSamples } from './ready-sample-model.mjs';
import { readHardware, resetHardware, hardwareKey } from './ready-hardware.mjs';
import {
  readFabrication,
  resetFabrication,
  fabricationRevision,
} from './ready-fabrication-model.mjs';

// Keep previous workshop identifiers stable when only progress or observations change.
export function planInputs(w: Workshop) {
  return [
    ...fabricationRevision(w),
    ...(w.hardware?.length ? [hardwareKey(w)] : []),
    ...(w.corners?.length ? [w.corners.map((c) => [c.id, c.signature])] : []),
  ];
}
export function reopenChecks(w: Workshop, hardwareEdit = false) {
  unreview(w);
  for (const entry of w.discrepancies ?? []) {
    entry.closed = false;
    entry.evidenceRevision = null;
  }
  resetFabrication(w);
  if (!hardwareEdit) resetHardware(w);
  resetWorkshopCorners(w.corners);
  w.checks.fill(false);
}
export function restoreEvidence(root: Record<string, unknown>, c: Cabinet, w: Workshop) {
  if (Object.hasOwn(root, 'fabrication')) w.fabrication = readFabrication(root['fabrication'], c);
  if (Object.hasOwn(root, 'hardware')) w.hardware = readHardware(root['hardware'], c, w.cabinet);
  if (Object.hasOwn(root, 'journey')) w.journey = readJourney(root['journey']);
  if (Object.hasOwn(root, 'discrepancies'))
    w.discrepancies = readDiscrepancies(root['discrepancies']);
  if (Object.hasOwn(root, 'samples')) w.samples = readSamples(root['samples'], c, w);
  if (Object.hasOwn(root, 'corners')) w.corners = readWorkshopCorners(root['corners']);
}
