import type { Component } from '../model.mjs';
import { inspectDock } from './dock-checks.mjs';
import {
  pinEnclosure,
  prune,
  sourceOf,
  validateDock,
  type Dock,
  type DockConfiguration,
  type DockConfigurationKind,
  type RacingMountSpec,
  type Receiver,
  type Slot,
  type Source,
} from './dock-model.mjs';
import {
  previewEnclosureUpgrade,
  reference,
  type MeasuredEnclosure,
} from './enclosure-measurements.mjs';
import { snapshot } from './enclosure-model.mjs';

export interface RacingRequirementCheck {
  id: string;
  label: string;
  side: string;
  status: 'meets' | 'conflict' | 'unknown';
  detail: string;
  available: number | null;
  required: number | null;
}
export interface RacingCompatibility {
  permitted: boolean;
  status: 'permitted' | 'blocked-conflict' | 'incomplete-unknown';
  checks: RacingRequirementCheck[];
  conflicts: RacingRequirementCheck[];
  unknowns: RacingRequirementCheck[];
}

export const maxRacingPitchDegrees = 25;

export function dockConfigurations(dock: Dock): DockConfiguration[] {
  if (dock.schemaVersion === 2 && dock.configurations?.length) return dock.configurations;
  return [{ id: 'default', label: 'Fighting', kind: 'fight', slots: dock.slots }];
}

export function activeConfiguration(dock: Dock): DockConfiguration {
  const list = dockConfigurations(dock);
  const found = list.find((c) => c.id === dock.activeConfigurationId) ?? list[0];
  if (!found) throw Error('Dock configuration list is empty.');
  return found;
}

export function allDockSlots(dock: Dock): Slot[] {
  return dockConfigurations(dock).flatMap((c) => c.slots);
}

export function inactiveDockSlots(dock: Dock): Slot[] {
  const active = activeConfiguration(dock);
  return dockConfigurations(dock)
    .filter((c) => c.id !== active.id)
    .flatMap((c) => c.slots);
}

/**
 * Promote a legacy v1 single-configuration dock to v2 multi-configuration without
 * mutating the input dock, its master enclosure snapshots, or slot IDs.
 */
export async function ensureConfigurations(
  dock: Dock,
  initialLabel = 'Fighting',
  initialKind: DockConfigurationKind = 'fight',
): Promise<Dock> {
  if (dock.schemaVersion === 2 && dock.configurations?.length && dock.activeConfigurationId)
    return validateDock(dock);
  const firstId = 'cfg-fight-1';
  return validateDock({
    ...dock,
    schemaVersion: 2,
    activeConfigurationId: firstId,
    configurations: [{ id: firstId, label: initialLabel, kind: initialKind, slots: dock.slots }],
  });
}

function nextConfigId(dock: Dock, prefix: string) {
  const used = new Set(dockConfigurations(dock).map((c) => c.id));
  let i = 1;
  while (used.has('cfg-' + prefix + '-' + i)) i++;
  return 'cfg-' + prefix + '-' + i;
}

function nextConfigLabel(dock: Dock, base: string) {
  const used = new Set(dockConfigurations(dock).map((c) => c.label.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  let i = 2;
  while (used.has((base + ' ' + i).toLowerCase())) i++;
  return base + ' ' + i;
}

function uniqueSlotId(used: Set<string>, base: string) {
  let i = 1;
  while (used.has(base + '-' + i)) i++;
  const id = base + '-' + i;
  used.add(id);
  return id;
}

/**
 * Build a Move/Fire twin-stick copy of an enclosure without mutating the source
 * master enclosure. Keeps the exact physical case body, tolerances, pose and
 * service geometry while replacing the panel controls with distinct Move and
 * Fire sticks plus Start so #732 Auto Wiring II maps them cleanly.
 */
export async function deriveTwinStickEnclosure(
  base: MeasuredEnclosure,
  label?: string,
): Promise<Source> {
  const panel = base.source.design.panel;
  const cx = panel.width / 2;
  const cy = panel.depth / 2;
  const halfSpan = Math.min(3.5, Math.max(2.1, panel.width * 0.24));
  const moveStick: Component = {
    id: 'twin-move',
    kind: 'stick',
    label: 'Move',
    x: Number(Math.max(2, cx - halfSpan).toFixed(4)),
    y: Number(cy.toFixed(4)),
    diameter: 1.5,
    hole: 0.945,
    color: '#0d7668',
    rim: '#183646',
  };
  const fireStick: Component = {
    id: 'twin-fire',
    kind: 'stick',
    label: 'Fire',
    x: Number(Math.min(panel.width - 2, cx + halfSpan).toFixed(4)),
    y: Number(cy.toFixed(4)),
    diameter: 1.5,
    hole: 0.945,
    color: '#b83c24',
    rim: '#183646',
  };
  const startBtn: Component = {
    id: 'twin-start',
    kind: 'button',
    label: 'Start',
    x: Number(cx.toFixed(4)),
    y: Number(Math.max(1.25, Math.min(panel.depth - 1.25, 1.5)).toFixed(4)),
    diameter: 0.945,
    hole: 0.945,
    color: '#f2c14e',
    rim: '#183646',
  };
  const nextLabel = label ?? base.label + ' · Twin-stick';
  const nextSource = await snapshot({
    ...base.source.design,
    title: nextLabel,
    parts: [moveStick, fireStick, startBtn],
    groups: [],
  });
  const upgraded = await previewEnclosureUpgrade({
    ...reference(base),
    id: crypto.randomUUID(),
    label: nextLabel,
    source: nextSource,
  });
  return pinEnclosure(upgraded.after);
}

/**
 * Add a named Fight or Move/Fire Twin-stick configuration on the same receiver.
 * Existing configurations, their slot IDs, and master enclosure snapshots stay untouched.
 */
export async function addDockConfiguration(
  dock: Dock,
  options: {
    label?: string;
    kind: 'fight' | 'twin-stick' | 'custom';
    sources?: Source[];
    slots?: Slot[];
  },
): Promise<{ dock: Dock; configuration: DockConfiguration }> {
  const base = await ensureConfigurations(dock);
  const existing = dockConfigurations(base);
  const usedIds = new Set([
    ...allDockSlots(base).map((s) => s.id),
    ...base.obstacles.map((o) => o.id),
  ]);
  const addedSources: Source[] = [];
  let slots: Slot[];
  if (options.slots) {
    slots = options.slots.map((s) => ({
      ...structuredClone(s),
      id: usedIds.has(s.id) ? uniqueSlotId(usedIds, options.kind) : (usedIds.add(s.id), s.id),
    }));
    if (options.sources) addedSources.push(...options.sources);
  } else if (options.kind === 'twin-stick') {
    const template = activeConfiguration(base).slots;
    if (!template.length) throw Error('Add at least one seated stick before creating twin-sticks.');
    slots = [];
    for (const [i, slot] of template.entries()) {
      const twin = await deriveTwinStickEnclosure(sourceOf(base, slot), 'Twin-stick ' + (i + 1));
      addedSources.push(twin);
      slots.push({
        ...structuredClone(slot),
        id: uniqueSlotId(usedIds, 'twin'),
        label: 'Twin ' + (i + 1),
        digest: twin.digest,
      });
    }
  } else {
    const template = activeConfiguration(base).slots;
    slots = template.map((slot, i) => ({
      ...structuredClone(slot),
      id: uniqueSlotId(usedIds, options.kind === 'fight' ? 'fight' : 'mod'),
      label: (options.kind === 'fight' ? 'Fight ' : 'Module ') + (i + 1),
    }));
    if (options.sources) addedSources.push(...options.sources);
  }
  const id = nextConfigId(base, options.kind);
  const trimmedLabel = options.label?.trim();
  const label = nextConfigLabel(
    base,
    trimmedLabel && trimmedLabel.length > 0
      ? trimmedLabel
      : options.kind === 'twin-stick'
        ? 'Twin sticks'
        : options.kind === 'fight'
          ? 'Fighting'
          : 'Custom',
  );
  const configuration: DockConfiguration = { id, label, kind: options.kind, slots };
  const mergedSources = new Map<string, Source>(base.sources.map((s) => [s.digest, s]));
  for (const s of addedSources) mergedSources.set(s.digest, s);
  const next = await validateDock(
    prune({
      ...base,
      sources: [...mergedSources.values()],
      configurations: [...existing, configuration],
    }),
  );
  return { dock: next, configuration };
}

/**
 * Gate a wheel and pedal module strictly against measured receiver geometry,
 * floor-bay dimensions, clamp thickness, rigid support, restraint and deck pitch.
 * Unknown dimensions never pass silently.
 */
export function evaluateRacingCompatibility(
  receiver: Receiver,
  racing: RacingMountSpec,
): RacingCompatibility {
  const checks: RacingRequirementCheck[] = [];
  const checkSpan = (
    id: string,
    label: string,
    side: string,
    avail: number | null,
    req: number | null,
    lossLo: number | null,
    lossHi: number | null,
    gapLo: number | null,
    gapHi: number | null,
  ) => {
    if (avail === null || req === null) {
      checks.push({
        id,
        label,
        side,
        status: 'unknown',
        detail:
          avail === null
            ? label + ' available space is unknown.'
            : label + ' module dimension is unknown.',
        available: avail,
        required: req,
      });
      return;
    }
    const usable = avail - (lossLo ?? 0) - (lossHi ?? 0) - (gapLo ?? 0) - (gapHi ?? 0);
    const knownLoss = lossLo !== null && lossHi !== null && gapLo !== null && gapHi !== null;
    if (usable + 1e-9 < req) {
      checks.push({
        id,
        label,
        side,
        status: 'conflict',
        detail:
          label +
          ' needs ' +
          req.toFixed(2) +
          ' in but usable opening is ' +
          usable.toFixed(2) +
          ' in (short by ' +
          (req - usable).toFixed(2) +
          ' in).',
        available: usable,
        required: req,
      });
    } else if (!knownLoss) {
      checks.push({
        id,
        label,
        side,
        status: 'unknown',
        detail: label + ' receiver tolerances or gaps are unknown.',
        available: usable,
        required: req,
      });
    } else {
      checks.push({
        id,
        label,
        side,
        status: 'meets',
        detail: label + ' clears with ' + (usable - req).toFixed(2) + ' in spare.',
        available: usable,
        required: req,
      });
    }
  };

  checkSpan(
    'wheel-width',
    'Wheel base width',
    'Width (left/right)',
    receiver.width,
    racing.wheelWidth,
    receiver.loss.left,
    receiver.loss.right,
    receiver.gap.left,
    receiver.gap.right,
  );
  checkSpan(
    'wheel-depth',
    'Wheel base depth',
    'Depth (rear/front)',
    receiver.depth,
    racing.wheelDepth,
    receiver.loss.rear,
    receiver.loss.front,
    receiver.gap.rear,
    receiver.gap.front,
  );
  checkSpan(
    'wheel-height',
    'Wheel headroom',
    'Height (top/bottom)',
    receiver.height,
    racing.wheelHeight,
    receiver.loss.bottom,
    receiver.loss.top,
    receiver.gap.bottom,
    receiver.gap.top,
  );
  if (racing.wheelClampThickness === null) {
    checks.push({
      id: 'wheel-clamp',
      label: 'Wheel clamp jaw / bolt plate',
      side: 'Deck thickness',
      status: 'unknown',
      detail: 'Measured wheel clamp or hard-mount plate thickness is unknown.',
      available: null,
      required: null,
    });
  } else if (racing.wheelClampThickness < 0.25 || racing.wheelClampThickness > 4) {
    checks.push({
      id: 'wheel-clamp',
      label: 'Wheel clamp jaw / bolt plate',
      side: 'Deck thickness',
      status: 'conflict',
      detail:
        'Clamp / bolt plate thickness (' +
        racing.wheelClampThickness.toFixed(2) +
        ' in) is outside practical wheel clamp deck range (0.25–4.00 in).',
      available: racing.wheelClampThickness,
      required: 0.75,
    });
  } else {
    checks.push({
      id: 'wheel-clamp',
      label: 'Wheel clamp jaw / bolt plate',
      side: 'Deck thickness',
      status: 'meets',
      detail:
        'Clamp / plate thickness recorded (' + racing.wheelClampThickness.toFixed(2) + ' in).',
      available: racing.wheelClampThickness,
      required: racing.wheelClampThickness,
    });
  }
  const checkBay = (
    id: string,
    label: string,
    side: string,
    avail: number | null,
    req: number | null,
  ) => {
    if (avail === null || req === null) {
      checks.push({
        id,
        label,
        side,
        status: 'unknown',
        detail:
          avail === null
            ? label + ' floor bay measurement is unknown.'
            : label + ' pedal size is unknown.',
        available: avail,
        required: req,
      });
    } else if (avail + 1e-9 < req) {
      checks.push({
        id,
        label,
        side,
        status: 'conflict',
        detail:
          label +
          ' pedal needs ' +
          req.toFixed(2) +
          ' in but floor bay is ' +
          avail.toFixed(2) +
          ' in (short by ' +
          (req - avail).toFixed(2) +
          ' in).',
        available: avail,
        required: req,
      });
    } else {
      checks.push({
        id,
        label,
        side,
        status: 'meets',
        detail: label + ' clears floor bay with ' + (avail - req).toFixed(2) + ' in spare.',
        available: avail,
        required: req,
      });
    }
  };
  checkBay(
    'pedal-width',
    'Pedal floor bay width',
    'Floor bay width',
    racing.floorBayWidth,
    racing.pedalWidth,
  );
  checkBay(
    'pedal-depth',
    'Pedal floor bay depth',
    'Floor bay depth',
    racing.floorBayDepth,
    racing.pedalDepth,
  );
  checkBay(
    'pedal-height',
    'Pedal toe headroom',
    'Floor bay height',
    racing.floorBayHeight,
    racing.pedalHeight,
  );

  checks.push({
    id: 'rigid-support',
    label: 'Rigid steering support',
    side: 'Support',
    status:
      racing.rigidSupport === 'measured'
        ? 'meets'
        : racing.rigidSupport === 'missing'
          ? 'conflict'
          : 'unknown',
    detail:
      racing.rigidSupport === 'measured'
        ? 'Rigid load-bearing deck support recorded.'
        : racing.rigidSupport === 'missing'
          ? 'Steering wheel mount lacks rigid structural support.'
          : 'Rigid support under steering torque is unmeasured.',
    available: null,
    required: null,
  });
  checks.push({
    id: 'restraint',
    label: 'Positive module restraint',
    side: 'Restraint',
    status:
      racing.restraint === 'secured'
        ? 'meets'
        : racing.restraint === 'missing'
          ? 'conflict'
          : 'unknown',
    detail:
      racing.restraint === 'secured'
        ? 'Positive tie-down / latch restraint recorded.'
        : racing.restraint === 'missing'
          ? 'Steering module lacks positive restraint against lift and twist.'
          : 'Positive module restraint is unverified.',
    available: null,
    required: null,
  });
  if (racing.pitchDegrees === null) {
    checks.push({
      id: 'pitch',
      label: 'Wheel deck pitch',
      side: 'Pitch',
      status: 'unknown',
      detail: 'Mounted wheel deck pitch angle is unknown.',
      available: null,
      required: maxRacingPitchDegrees,
    });
  } else if (Math.abs(racing.pitchDegrees) > maxRacingPitchDegrees + 1e-9) {
    checks.push({
      id: 'pitch',
      label: 'Wheel deck pitch',
      side: 'Pitch',
      status: 'conflict',
      detail:
        'Deck pitch (' +
        racing.pitchDegrees.toFixed(1) +
        '°) exceeds ' +
        maxRacingPitchDegrees +
        '° wheel mounting limit.',
      available: racing.pitchDegrees,
      required: maxRacingPitchDegrees,
    });
  } else {
    checks.push({
      id: 'pitch',
      label: 'Wheel deck pitch',
      side: 'Pitch',
      status: 'meets',
      detail:
        'Deck pitch (' + racing.pitchDegrees.toFixed(1) + '°) is within wheel mounting range.',
      available: racing.pitchDegrees,
      required: maxRacingPitchDegrees,
    });
  }

  const conflicts = checks.filter((c) => c.status === 'conflict');
  const unknowns = checks.filter((c) => c.status === 'unknown');
  const permitted = conflicts.length === 0 && unknowns.length === 0;
  return {
    permitted,
    status: conflicts.length
      ? 'blocked-conflict'
      : unknowns.length
        ? 'incomplete-unknown'
        : 'permitted',
    checks,
    conflicts,
    unknowns,
  };
}

/**
 * Add a wheel + pedal racing configuration ONLY when measured receiver, floor bay,
 * rigid support, positive restraint, deck pitch and wheel enclosure bounds permit it.
 */
export async function addRacingConfiguration(
  dock: Dock,
  racing: RacingMountSpec,
  wheelEnclosure: Source,
  slotTemplate: Omit<Slot, 'id' | 'digest'>,
  label = 'Racing wheel & pedals',
): Promise<
  | { ok: true; dock: Dock; configuration: DockConfiguration; compatibility: RacingCompatibility }
  | { ok: false; compatibility: RacingCompatibility }
> {
  const compatibility = evaluateRacingCompatibility(dock.receiver, racing);
  if (!compatibility.permitted) return { ok: false, compatibility };
  const base = await ensureConfigurations(dock);
  const existing = dockConfigurations(base);
  const usedIds = new Set([
    ...allDockSlots(base).map((s) => s.id),
    ...base.obstacles.map((o) => o.id),
  ]);
  const slot: Slot = {
    ...structuredClone(slotTemplate),
    id: uniqueSlotId(usedIds, 'race'),
    digest: wheelEnclosure.digest,
  };
  const configuration: DockConfiguration = {
    id: nextConfigId(base, 'racing'),
    label: nextConfigLabel(base, label),
    kind: 'racing',
    slots: [slot],
    racing: structuredClone(racing),
  };
  const mergedSources = new Map<string, Source>(base.sources.map((s) => [s.digest, s]));
  mergedSources.set(wheelEnclosure.digest, wheelEnclosure);
  const probe = await validateDock(
    prune({
      ...base,
      slots: [slot],
      activeConfigurationId: configuration.id,
      sources: [...mergedSources.values()],
      configurations: [...existing, configuration],
    }),
  );
  const probeSlot = inspectDock(probe).slots[0];
  const fitConflicts: RacingRequirementCheck[] = (probeSlot ? Object.values(probeSlot.sides) : [])
    .filter((e) => e.status === 'conflict')
    .map((e) => ({
      id: 'enclosure-' + e.name.toLowerCase(),
      label: 'Wheel enclosure fit (' + e.name + ')',
      side: e.name,
      status: 'conflict' as const,
      detail:
        'Wheel enclosure exceeds receiver ' +
        e.name.toLowerCase() +
        ' boundary' +
        (e.gap !== null ? ' by ' + Math.abs(e.gap).toFixed(2) + ' in.' : '.'),
      available: e.gap,
      required: e.required,
    }));
  if (fitConflicts.length) {
    const checks = [...compatibility.checks, ...fitConflicts];
    return {
      ok: false,
      compatibility: {
        permitted: false,
        status: 'blocked-conflict',
        checks,
        conflicts: [...compatibility.conflicts, ...fitConflicts],
        unknowns: compatibility.unknowns,
      },
    };
  }
  const next = await validateDock(
    prune({
      ...base,
      sources: [...mergedSources.values()],
      configurations: [...existing, configuration],
    }),
  );
  return { ok: true, dock: next, configuration, compatibility };
}

/**
 * Switch the active configuration on a v2 dock without mutating inactive
 * configurations or pinned master enclosures.
 */
export async function selectConfiguration(dock: Dock, configId: string): Promise<Dock> {
  const list = dockConfigurations(dock);
  const target = list.find((c) => c.id === configId);
  if (!target) throw Error('Selected dock configuration was not found.');
  if (dock.schemaVersion === 1) return validateDock(dock);
  return validateDock({
    ...dock,
    activeConfigurationId: target.id,
    slots: target.slots,
  });
}

export async function removeConfiguration(dock: Dock, configId: string): Promise<Dock> {
  if (dock.schemaVersion !== 2 || !dock.configurations)
    throw Error('Cannot remove the only dock configuration.');
  const remaining = dock.configurations.filter((c) => c.id !== configId);
  const first = remaining[0];
  if (!first) throw Error('Keep at least one dock configuration.');
  const active =
    dock.activeConfigurationId === configId
      ? first
      : (remaining.find((c) => c.id === dock.activeConfigurationId) ?? first);
  return validateDock(
    prune({
      ...dock,
      activeConfigurationId: active.id,
      slots: active.slots,
      configurations: remaining,
    }),
  );
}
