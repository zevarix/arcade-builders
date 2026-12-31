import { normalizeDesign, type Design } from '../model.mjs';
import { applyControls, controlTargets } from './cabinet-controls.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { sourceOf } from './dock-model.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import { stationScene } from './station-geometry.mjs';
import { controlKinds } from './station-model.mjs';

export interface MachiningTarget {
  id: string;
  label: string;
  slot: number | null;
  revision: string;
  design: Design;
}

// Even the enclosure ID and digest can legitimately repeat. A slot belongs
// to its dock and cabinet, and the revision names the actual controller.
export function machiningTargets(c: Cabinet): MachiningTarget[] {
  const result: MachiningTarget[] = [];
  const source = c.mount?.source;
  if (source?.kind === 'arcade-builders-dock') {
    for (const [slot, position] of source.slots.entries()) {
      const panel = sourceOf(source, position).source;
      result.push({
        id: [c.id, 'dock', source.id, position.id, position.digest].join(':'),
        label: 'Dock ' + (slot + 1) + ' · ' + position.label,
        slot,
        revision: panel.sha256,
        design: structuredClone(panel.design),
      });
    }
  } else if (source)
    result.push({
      id: [c.id, 'fixed', source.id, c.mount?.digest].join(':'),
      label: source.label,
      slot: 0,
      revision: source.source.sha256,
      design: structuredClone(source.source.design),
    });
  if (c.source)
    result.push({
      id: c.id + ':snapshot',
      label: 'Controller snapshot',
      slot: null,
      revision: c.source.sha256,
      design: structuredClone(c.source.design),
    });
  return result;
}

// Station diameters describe the visible controls, never the openings. Use
// the same center coordinates as the cabinet drawing, including the station
// rotation. X right, Y toward the player along the deck, from its rear left.
export function stationSchedule(c: Cabinet) {
  const placed = new Map(stationScene(c)?.controls.map((p) => [p.control.id, p]));
  return (c.players?.stations ?? []).map((station) => ({
    label: station.label,
    controls: station.controls.map((control) => {
      const center = placed.get(control.id);
      return {
        label: control.label,
        kind: controlKinds[control.kind],
        x: center?.x ?? null,
        y: center?.u ?? null,
        diameter: control.diameter,
      };
    }),
  }));
}

// Limit this path to actual machining fields. No panel swaps, part
// repositioning, hardware substitutions or layout migrations in a preview.
function retained(design: Design) {
  const copy = structuredClone(design);
  delete copy.pockets;
  for (const part of copy.parts) {
    delete part.recess;
    delete part.plate;
    delete part.mounts;
    part.hole = null;
  }
  return canonicalJson(copy);
}

export async function applyMachining(c: Cabinet, target: MachiningTarget, draft: Design) {
  const current = machiningTargets(c).find((t) => t.id === target.id);
  if (
    current?.slot !== target.slot ||
    current.revision !== target.revision ||
    canonicalJson(current.design) !== canonicalJson(target.design)
  )
    throw Error('Controller changed. Reopen machining on the current panel.');
  const design = normalizeDesign(draft);
  const original = { ...current.design, version: design.version };
  if (
    design.version < current.design.version ||
    canonicalJson(draft) !== canonicalJson(design) ||
    retained(original) !== retained(design)
  )
    throw Error('Only machining operations on the selected panel can change.');
  // Adding and then deleting a first pocket may bump the file version.
  // Do not invalidate fit records for a version-only change.
  if (canonicalJson(original) === canonicalJson(design)) return c;
  const targets = controlTargets(c);
  const changed = targets.find(
    (t) =>
      (t.kind === 'snapshot' && current.slot === null) ||
      (t.kind === 'mounted' && t.slot === current.slot),
  );
  if (!changed || changed.kind === 'player') throw Error('Select a pinned controller.');
  changed.design = design;
  return applyControls(c, targets);
}

export {
  applyDeckMachiningDraft as applyDeckMachining,
  deckMachiningTarget,
  type DeckMachiningDraft,
  type DeckMachiningTarget,
} from './machining-deck-model.mjs';
