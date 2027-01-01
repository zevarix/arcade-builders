import { number } from '../model.mjs';
import type { Shell } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { record, choice, list, property } from './enclosure-input.mjs';
import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';
import { validateMeasuredEnclosure, type MeasuredEnclosure } from './enclosure-measurements.mjs';
import { validateDock, type Dock, type Box } from './dock-model.mjs';

export type MountedSource = Dock | MeasuredEnclosure;
export interface StationPlan {
  service: 'installed' | 'removed' | 'unknown';
  lift: 'source' | 'vertical' | 'normal';
  distance: number | null;
}
export interface MountConfigurationPlan {
  slots: StationPlan[];
  support: 'unknown' | 'measured' | 'missing';
  restraint: 'unknown' | 'secured' | 'missing';
}
export interface Mount {
  source: MountedSource;
  digest: string;
  at: Point3;
  target: number | null;
  leftRail: number | null;
  rightRail: number | null;
  support: 'unknown' | 'measured' | 'missing';
  restraint: 'unknown' | 'secured' | 'missing';
  slots: StationPlan[];
  obstacles: { label: string; box: Box }[];
  configurationPlans?: Record<string, MountConfigurationPlan>;
}
async function revision(raw: unknown) {
  const source =
    property(raw, 'kind') === 'arcade-builders-dock'
      ? await validateDock(raw)
      : await validateMeasuredEnclosure(raw);
  if (source.kind === 'arcade-builders-dock') {
    if (!source.slots.length) throw Error('Save a receiver with at least one station first.');
  } else if (source.mountingMode !== 'cabinet-mounted')
    throw Error(
      'Save a cabinet-mounted enclosure for a fixed deck. Use a dock for removable cases.',
    );
  const digest = await enclosureDigest(canonicalJson(source));
  return { source, digest };
}
export async function mountSource(raw: unknown, shell: Shell): Promise<Mount> {
  const { source, digest } = await revision(raw);
  const dock = source.kind === 'arcade-builders-dock';
  const width = dock
    ? source.receiver.width
    : source.body.kind === 'rectangular'
      ? source.body.width
      : source.source.design.panel.width;
  const { width: w, left, right } = shell;
  const x =
    w !== null && width !== null && left !== null && right !== null
      ? (w + left - right - width) / 2
      : (left ?? 0);
  return {
    source,
    digest,
    at: { x, y: 0, z: 0 },
    target: null,
    leftRail: 0,
    rightRail: 0,
    support: 'unknown',
    restraint: 'unknown',
    slots: Array.from({ length: dock ? source.slots.length : 1 }, () => ({
      service: dock ? 'unknown' : 'installed',
      lift: 'source',
      distance: null,
    })),
    obstacles: [],
  };
}
const coordinate = (v: unknown) => number(v, -1000, 1000, 'position');
const span = (v: unknown) => number(v, 0.0001, 1000, 'length');
function position(r: Record<string, unknown>) {
  return { x: coordinate(r['x']), y: coordinate(r['y']), z: coordinate(r['z']) };
}
const rail = (v: unknown) => (v === null ? null : number(v, 0, 1000, 'intrusion'));
function readStationPlans(raw: unknown): StationPlan[] {
  return list(raw, 8).map((entry) => {
    const p = record(entry, ['service', 'lift', 'distance']);
    return {
      service: choice(p['service'], ['installed', 'removed', 'unknown']),
      lift: choice(p['lift'], ['source', 'vertical', 'normal']),
      distance: p['distance'] === null ? null : span(p['distance']),
    };
  });
}
export async function validateMount(raw: unknown): Promise<Mount> {
  const keys = [
    'source',
    'digest',
    'at',
    'target',
    'leftRail',
    'rightRail',
    'support',
    'restraint',
    'slots',
    'obstacles',
  ];
  if (
    raw &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    Object.hasOwn(raw, 'configurationPlans')
  )
    keys.push('configurationPlans');
  const r = record(raw, keys);
  const { source, digest } = await revision(r['source']);
  if (digest !== r['digest']) throw Error('Mounted revision mismatch.');
  const slots = readStationPlans(r['slots']);
  if (
    source.kind === 'arcade-builders-dock'
      ? slots.length !== source.slots.length
      : slots.length !== 1 ||
        slots[0]?.service !== 'installed' ||
        slots[0].lift !== 'source' ||
        slots[0].distance !== null
  )
    throw Error('Check the mounted stations.');
  let configurationPlans: Record<string, MountConfigurationPlan> | undefined;
  if (Object.hasOwn(r, 'configurationPlans')) {
    if (
      source.kind !== 'arcade-builders-dock' ||
      source.schemaVersion !== 2 ||
      !source.configurations
    )
      throw Error('Configuration mount plans require a multi-configuration dock.');
    const rawPlans = r['configurationPlans'];
    if (!rawPlans || typeof rawPlans !== 'object' || Array.isArray(rawPlans))
      throw Error('Invalid configuration mount plans.');
    const entries = Object.entries(rawPlans);
    if (entries.length > 8) throw Error('Too many configuration mount plans.');
    configurationPlans = {};
    for (const [cfgId, value] of entries) {
      if (cfgId === '__proto__' || cfgId === 'constructor' || cfgId === 'prototype')
        throw Error('Mount plan references an invalid dock configuration.');
      const cfg = source.configurations.find((c) => c.id === cfgId);
      if (!cfg) throw Error('Mount plan references an unknown dock configuration.');
      const plan = record(value, ['slots', 'support', 'restraint']);
      const planSlots = readStationPlans(plan['slots']);
      if (planSlots.length !== cfg.slots.length)
        throw Error('Configuration mount plan station count mismatch.');
      configurationPlans[cfgId] = {
        slots: planSlots,
        support: choice(plan['support'], ['unknown', 'measured', 'missing']),
        restraint: choice(plan['restraint'], ['unknown', 'secured', 'missing']),
      };
    }
  }
  const obstacles = list(r['obstacles'], 16).map((entry) => {
    const o = record(entry, ['label', 'box']),
      label = o['label'];
    if (typeof label !== 'string' || !label.trim() || label.length > 60 || /[\p{Cc}]/u.test(label))
      throw Error('Enter a short obstacle name.');
    const b = record(o['box'], ['x', 'y', 'z', 'width', 'depth', 'height']);
    return {
      label,
      box: {
        ...position(b),
        width: span(b['width']),
        depth: span(b['depth']),
        height: span(b['height']),
      },
    };
  });
  return {
    source,
    digest,
    at: position(record(r['at'], ['x', 'y', 'z'])),
    target: r['target'] === null ? null : number(r['target'], -89.9999, 89.9999, 'target angle'),
    leftRail: rail(r['leftRail']),
    rightRail: rail(r['rightRail']),
    support: choice(r['support'], ['unknown', 'measured', 'missing']),
    restraint: choice(r['restraint'], ['unknown', 'secured', 'missing']),
    slots,
    obstacles,
    ...(configurationPlans ? { configurationPlans } : {}),
  };
}
