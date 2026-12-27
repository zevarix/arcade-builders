import type { Cabinet } from './cabinet-model.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import type { TrialPlan } from './trial-model.mjs';

export async function cabinetTrial(c: Cabinet, unit: TrialPlan['unit']): Promise<TrialPlan> {
  const { doc, digest } = await cabinetSnapshot(c);
  const positions = (doc.players?.stations ?? []).map(
    (s) => 'Player reach and clearance · ' + s.label + ' (' + s.id + ')',
  );
  const source = doc.mount?.source;
  if (source?.kind === 'arcade-builders-dock') {
    for (const slot of source.slots)
      positions.push(
        'Seat and release · ' +
          slot.label +
          ' (' +
          slot.id +
          ')' +
          (source.slots.length > 1 ? ' with neighbors seated' : ''),
      );
  } else if (source) positions.push('Mounted enclosure · retention and service access');
  return { kind: 'cabinet', digest, unit, positions };
}
