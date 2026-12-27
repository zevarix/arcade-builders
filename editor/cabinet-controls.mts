import { movePart, normalizeDesign, type Design } from '../model.mjs';
import { validateCabinet, type Cabinet } from './cabinet-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from './dock-model.mjs';
import { canonicalJson, rebindEnclosure, snapshot } from './enclosure-model.mjs';
import { previewMeasurementChange, reference } from './enclosure-measurements.mjs';
import { mountSource } from './mount-model.mjs';
import { validatePlayers, type PlayerStation } from './station-model.mjs';

export type ControlTarget =
  | { kind: 'player'; station: PlayerStation; label: string }
  | { kind: 'mounted'; slot: number; design: Design; label: string }
  | { kind: 'snapshot'; design: Design; label: string };

// A part ID only identifies a control within its own panel. Even two identical
// dock slots may reference the same enclosure digest before they are edited.
export function controlTargets(c: Cabinet): ControlTarget[] {
  const targets: ControlTarget[] = [];
  for (const station of c.players?.stations ?? [])
    targets.push({ kind: 'player', label: station.label, station });
  const source = c.mount?.source;
  if (source?.kind === 'arcade-builders-dock') {
    for (const [slot, item] of source.slots.entries()) {
      const { design } = sourceOf(source, item).source;
      targets.push({ kind: 'mounted', slot, label: item.label + ' · dock', design });
    }
  } else if (source)
    targets.push({ kind: 'mounted', slot: 0, label: source.label, design: source.source.design });
  if (c.source)
    targets.push({ kind: 'snapshot', label: 'Controller snapshot', design: c.source.design });
  return targets;
}

export const targetControls = (t: ControlTarget) =>
  t.kind === 'player' ? t.station.controls : t.design.parts;

export function playerDeck(c: Cabinet, targets: ControlTarget[]) {
  if (!c.players) throw Error('Missing player deck.');
  const stations = targets.flatMap((t) => (t.kind === 'player' ? [t.station] : []));
  return validatePlayers({ ...c.players, stations });
}

export function controlDelta(t: ControlTarget, dx: number, dy: number) {
  const degrees = t.kind === 'player' ? t.station.angle : 0;
  if (degrees === null) throw Error('Enter the station angle in Shell → Players.');
  const angle = degrees * (Math.PI / 180);
  return {
    x: dx * Math.cos(angle) + dy * Math.sin(angle),
    y: dy * Math.cos(angle) - dx * Math.sin(angle),
  };
}

interface Edit {
  label: string;
  color: string;
  x: number | null;
  y: number | null;
  diameter: number | null;
  assignment: string;
  hole: number | null;
}

export function editControl(t: ControlTarget, id: string, edit: Edit): ControlTarget {
  const { label, color, x, y, diameter, assignment, hole } = edit;
  if (!label.trim()) throw Error('Name this control.');
  if (t.kind === 'player') {
    if (!t.station.controls.some((q) => q.id === id))
      throw Error('Choose a control for this player.');
    const controls = t.station.controls.map((q) =>
      q.id === id ? { ...q, label, color, diameter, x, up: y, assignment } : q,
    );
    return { ...t, station: { ...t.station, controls } };
  }
  if (x === null || y === null || diameter === null)
    throw Error('Enter both center coordinates and a diameter.');
  const prior = t.design.parts.find((q) => q.id === id);
  if (!prior) throw Error('Choose a control on this panel.');
  let design = normalizeDesign({
    ...t.design,
    parts: t.design.parts.map((q) => (q.id === id ? { ...q, label, color, diameter, hole } : q)),
  });
  if (x !== prior.x || y !== prior.y) {
    // Use the same rigid-group and owned-pocket movement as Controller.
    design = movePart(design, id, x, y, 0, true);
    const moved = design.parts.find((q) => q.id === id);
    if (!moved || Math.abs(moved.x - x) > 1e-7 || Math.abs(moved.y - y) > 1e-7)
      throw Error('Keep this control and its group inside the panel.');
  }
  return { ...t, design: normalizeDesign(design) };
}

export function changedTargets(c: Cabinet, targets: ControlTarget[]) {
  const initial = controlTargets(c);
  if (initial.length !== targets.length) throw Error('Reopen cabinet controls.');
  return targets.filter((target, i) => {
    const before = initial[i];
    if (target.kind !== before?.kind) throw Error('Reopen cabinet controls.');
    if (target.kind === 'player' && before.kind === 'player') {
      if (target.station.id !== before.station.id) throw Error('Reopen cabinet controls.');
      return (
        target.station !== before.station &&
        canonicalJson(target.station) !== canonicalJson(before.station)
      );
    }
    if (target.kind === 'mounted' && before.kind === 'mounted' && target.slot !== before.slot)
      throw Error('Reopen cabinet controls.');
    if (target.kind === 'player' || before.kind === 'player') throw Error('Choose a panel.');
    return (
      target.design !== before.design &&
      canonicalJson(target.design) !== canonicalJson(before.design)
    );
  });
}

export async function applyControls(c: Cabinet, targets: ControlTarget[]) {
  const changed = changedTargets(c, targets);
  if (!changed.length) return c;
  const next = { ...c };
  if (changed.some((t) => t.kind === 'player')) next.players = playerDeck(c, targets);
  for (const target of changed) {
    if (target.kind === 'player') continue;
    if (target.kind === 'snapshot') {
      next.source = await snapshot(target.design);
      continue;
    }
    const mount = next.mount;
    if (!mount) throw Error('Reopen the mounted copy.');
    const src = mount.source;
    const slot = src.kind === 'arcade-builders-dock' ? src.slots[target.slot] : undefined;
    const old = src.kind === 'arcade-builders-enclosure' ? src : slot && sourceOf(src, slot);
    if (!old) throw Error('Choose a mounted panel.');
    const proposed = await rebindEnclosure(reference(old), target.design);
    const { after } = await previewMeasurementChange(old, proposed);
    const source =
      src.kind === 'arcade-builders-dock' && slot
        ? await bindSlot(src, await pinEnclosure(after), slot.id)
        : after;
    const fresh = await mountSource(source, c.shell);
    // A new revision invalidates evidence for this station only. Retain the
    // receiver, slot positions, cabinet obstacles and all other station plans.
    next.mount = {
      ...mount,
      source: fresh.source,
      digest: fresh.digest,
      support: 'unknown',
      restraint: 'unknown',
      slots: fresh.slots.map((s, i) => (i === target.slot ? s : (mount.slots[i] ?? s))),
    };
  }
  return validateCabinet(next);
}
