import type { Design, MeasurementUnits } from '../model.mjs';
import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';
import { readOutline, checkContact } from './retainer-model.mjs';

export const pocketRecordLimit = 16 * 1024;
const format = 'arcade-builders/pocket-check/1';
const withSpacer = 'arcade-builders/pocket-check/2';
export const spacerKeys = ['bore', 'outside', 'thickness'] as const;
type Optional = number | null;
export type Spacer = Record<(typeof spacerKeys)[number], Optional>;
export interface Bearing {
  bore: Optional;
  outside: Optional;
}

export function compareSpacer(
  spacer: Spacer,
  contact: Bearing,
  hole: Optional,
  seat: Optional,
  depth: number,
) {
  const { bore, outside, thickness } = spacer;
  if (bore === null && outside === null && thickness === null) return null;
  const conflict = (message: string) => ({ message, thickness: null, clearance: null, area: null });
  if (
    bore === null ||
    outside === null ||
    thickness === null ||
    !Number.isFinite(bore + outside + thickness) ||
    bore <= 0 ||
    outside <= bore ||
    thickness <= 0
  )
    return conflict('Measure the spacer bore, outside diameter and thickness.');
  if (hole === null || seat === null || contact.bore === null || contact.outside === null)
    return conflict(
      'Spacer comparison needs the opening, a clear pocket and a measured flat ring or face.',
    );
  const epsilon = 1e-7;
  if (thickness >= depth - epsilon)
    return conflict(
      'Spacer reaches or projects below the pocket mouth. Check the full clamp path separately.',
    );
  if (bore < hole - epsilon) return conflict('Spacer overhangs the panel opening.');
  if (outside >= seat - epsilon) return conflict('Spacer touches or crosses the pocket wall.');
  if (bore > contact.bore + epsilon || outside < contact.outside - epsilon)
    return conflict('Spacer does not cover the entire retainer face.');
  return {
    message: '',
    thickness,
    clearance: (seat - outside) / 2,
    area: (Math.PI * (outside * outside - bore * bore)) / 4,
  };
}

type Operation = 'recess' | 'panel';

// The editor supplies a normalized geometry preview. Bind the check to all
// machining inputs, but keep artwork, labels and project text out of the file.
// Editing one panel pocket can move it to the end of the array.
export async function pocketTarget(design: Design, operation: Operation, id: string) {
  const { width, depth, radius, thickness } = design.panel;
  const part = design.parts.find((p) => p.id === id);
  const pocket = design.pockets?.find((p) => p.id === id);
  function cut() {
    if (operation === 'recess' && part?.recess) {
      const { diameter, depth, offset } = part.recess;
      return { diameter, depth, offsetX: offset?.x ?? 0, offsetY: offset?.y ?? 0 };
    }
    if (operation === 'panel' && pocket) {
      const { x, y, width, height, radius, depth } = pocket;
      return { x, y, width, height, radius, depth };
    }
    throw Error('Choose a pocket with complete geometry.');
  }
  const cutInches = cut();
  const parts = design.parts.map((p) => [
    p.id,
    p.kind,
    p.x,
    p.y,
    p.diameter,
    p.hole,
    p.hardwareProfileId,
    p.deckReference,
    p.underside,
    p.mounts,
    p.plate,
    p.recess,
  ]);
  const pockets = (design.pockets ?? [])
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((p) => [p.id, p.groupId, p.x, p.y, p.width, p.height, p.radius, p.depth]);
  const groups = design.groups.map((g) => [g.id, g.members]);
  const geometry = JSON.stringify([
    width,
    depth,
    radius,
    thickness,
    parts,
    pockets,
    groups,
    design.boardReference,
  ]);
  return { operation, id, cutInches, geometrySha256: await enclosureDigest(geometry) };
}
type Target = Awaited<ReturnType<typeof pocketTarget>>;

export const tools = ['diameter', 'reach', 'tip'] as const;
export const contacts = [
  'retainer',
  'inner',
  'outer',
  'width',
  'height',
  'flats',
  'relief',
  'rotation',
  'layers',
] as const;
type Contact = (typeof contacts)[number];
const shapes = ['round', 'ring', 'rectangle', 'hex', 'custom'] as const;
type Shape = (typeof shapes)[number];
const angular = ['relief', 'rotation', 'layers'] as const;
const active: Record<Shape, readonly Contact[]> = {
  round: ['retainer', 'layers'],
  ring: ['retainer', 'inner', 'outer', 'layers'],
  rectangle: ['width', 'height', ...angular],
  hex: ['flats', ...angular],
  custom: angular,
};
export function contactFields(shape: string) {
  const match = shapes.find((s) => s === shape);
  if (!match) throw Error('Unknown retainer shape.');
  return active[match];
}
function exact(raw: unknown, keys: readonly string[]): raw is Record<string, unknown> {
  return (
    !!raw &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    Object.keys(raw).length === keys.length &&
    keys.every((k) => Object.hasOwn(raw, k))
  );
}
function numbers<K extends string>(raw: unknown, fields: readonly K[], unit: MeasurementUnits) {
  if (!exact(raw, fields)) throw Error('Missing or unexpected measurements.');
  const values: Partial<Record<K, number | null>> = {};
  for (const key of fields) {
    const n = raw[key];
    if (n !== null) {
      if (typeof n !== 'number' || !Number.isFinite(n))
        throw Error('Use numbers or leave measurements blank.');
      if (key === 'rotation') {
        if (Math.abs(n) > 360) throw Error('Use an angle from −360 to 360 degrees.');
      } else {
        const inches = n / (unit === 'mm' ? 25.4 : 1);
        if (inches < 0 || (inches === 0 && key !== 'tip') || inches > 120)
          throw Error(
            'Use positive measurements up to 120 in or equivalent. A flat tip may be zero.',
          );
      }
    }
    values[key] = n;
  }
  return values;
}

function contact(raw: unknown, unit: MeasurementUnits) {
  const keys = ['shape', 'dimensions', 'corners', 'spansLayers'];
  if (!exact(raw, keys) && !exact(raw, [...keys, 'spacer'])) throw Error('Invalid retainer check.');
  let spacer: Spacer | undefined;
  if (Object.hasOwn(raw, 'spacer')) {
    const values = numbers(raw['spacer'], spacerKeys, unit);
    if (values.bore && values.outside && values.bore >= values.outside)
      throw Error('Check the spacer diameters.');
    if (spacerKeys.some((k) => values[k] !== null))
      spacer = {
        bore: values.bore ?? null,
        outside: values.outside ?? null,
        thickness: values.thickness ?? null,
      };
  }
  const shape = raw['shape'],
    corners = raw['corners'],
    spansLayers = raw['spansLayers'];
  if (
    typeof shape !== 'string' ||
    typeof spansLayers !== 'boolean' ||
    typeof corners !== 'string' ||
    corners.length > 1536 ||
    (shape !== 'custom' && corners !== '')
  )
    throw Error('Invalid retainer data.');
  const dimensions = numbers(raw['dimensions'], contactFields(shape), unit);
  const { inner, outer, retainer, rotation } = dimensions;
  if (
    (inner && outer && inner >= outer) ||
    (outer && retainer && outer > retainer) ||
    (inner && retainer && inner >= retainer)
  )
    throw Error('Check the ring and retainer diameters.');
  if (corners) {
    if (!/^[.0-9+ \t\n-]+$/.test(corners)) throw Error('Use decimal corner pairs.');
    const outline = readOutline(corners, unit === 'mm' ? 25.4 : 1);
    // Validate the polygon only. Current seat, opening and wall clearances
    // are always recomputed by the dialog, never imported from the file.
    checkContact(outline, rotation ?? 0, { x: 0, y: 0, diameter: 0 }, null);
  }
  return { shape, dimensions, corners, spansLayers, ...(spacer ? { spacer } : {}) };
}
export function checkedRecord(
  target: Target,
  unit: MeasurementUnits,
  cutter: unknown,
  face: unknown,
) {
  const tool = numbers(cutter, tools, unit);
  if (target.operation === 'panel' && face !== null)
    throw Error('A panel pocket takes cutter measurements only.');
  const measured = target.operation === 'recess' ? contact(face, unit) : null;
  return {
    format: measured?.spacer ? withSpacer : format,
    unit,
    target,
    cutter: tool,
    face: measured,
  };
}
export function readPocketRecord(json: string, target: Target, unit: MeasurementUnits) {
  if (new TextEncoder().encode(json).length > pocketRecordLimit)
    throw Error('Pocket check exceeds 16 KiB.');
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw Error('Choose valid pocket check JSON.');
  }
  if (
    !exact(raw, ['format', 'unit', 'target', 'cutter', 'face']) ||
    (raw['format'] !== format && raw['format'] !== withSpacer)
  )
    throw Error('Choose a pocket check JSON file.');
  if (raw['unit'] !== unit) throw Error('Reopen this check in its original studio units.');
  let matches = false;
  try {
    matches =
      canonicalJson(raw['target'], pocketRecordLimit) === canonicalJson(target, pocketRecordLimit);
  } catch {
    // Treat a malformed target and a changed design alike. Never print private input.
  }
  if (!matches)
    throw Error('Open the matching control or panel pocket with the same geometry and hardware.');
  const result = checkedRecord(target, unit, raw['cutter'], raw['face']);
  const hasSpacer =
    !!raw['face'] && typeof raw['face'] === 'object' && Object.hasOwn(raw['face'], 'spacer');
  if (result.format !== raw['format'] || hasSpacer !== !!result.face?.spacer)
    throw Error('Spacer data does not match this pocket check version.');
  return result;
}
