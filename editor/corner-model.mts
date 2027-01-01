import type { Cabinet } from './cabinet-model.mjs';
import { choice, invalid, list, record } from './enclosure-input.mjs';
import { isFace, side } from './surface-model.mjs';

export const cornerMethods = ['reference', 'purchased', 'segmented', 'bent'] as const;
export type CornerMethod = (typeof cornerMethods)[number];

export const cornerEndJoints = ['review', 'butt', 'miter', 'rabbet', 'dado', 'open'] as const;
export type CornerEndJoint = (typeof cornerEndJoints)[number];

export const cornerFastenerStates = ['unknown', 'verified', 'blocked'] as const;
export type CornerFastenerAccess = (typeof cornerFastenerStates)[number];

export const cornerBentBases = ['unknown', 'measured', 'manufacturer'] as const;
export type CornerBentBasis = (typeof cornerBentBases)[number];

export interface CornerPurchasedSpec {
  profile: string;
  length: number | null;
  unitBasis: 'in' | 'mm';
  overlap: number | null;
}

export interface CornerSegmentedSpec {
  segments: number;
  facetWidth: number | null;
  kerf: number | null;
  backing: string;
}

export interface CornerBentSpec {
  // Builder-supplied or manufacturer-documented only. Never inferred from radius.
  developedLength: number | null;
  bendAllowance: number | null;
  kFactor: number | null;
  minRadius: number | null;
  basis: CornerBentBasis;
  note: string;
}

export interface CornerConstruction {
  id: string;
  signature: string;
  method: CornerMethod;
  material: string;
  stock: number | null;
  source: string;
  setbackStart: number | null;
  setbackEnd: number | null;
  startJoint: CornerEndJoint;
  endJoint: CornerEndJoint;
  startDepth: number | null;
  startGap: number | null;
  endDepth: number | null;
  endGap: number | null;
  support: string;
  fastenerAccess: CornerFastenerAccess;
  purchased?: CornerPurchasedSpec;
  segmented?: CornerSegmentedSpec;
  bent?: CornerBentSpec;
}

export const CORNER_ID_PATTERN = /^corner-[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const RETURN_ID_PATTERN = /^return-(?:[1-9]|1[0-2])$/;
const MAX_CORNERS = 24;
const MAX_TEXT = 120;

// Canonical planar shell and stepped return IDs shared by construction,
// Assembly Studio, Workshop, Budget and Artwork Studio II (#734).
export function perimeterPartIds(c: Cabinet): string[] {
  const returns = c.shell.returns ?? [];
  return [
    'base',
    'front',
    ...returns.map((_, i) => 'return-' + (i + 1)),
    'deck',
    'display',
    'underside',
    'marquee',
    'top',
    'back',
  ];
}

// Canonical winding-invariant vertex keys aligned with inspectShell(c.shell).profile.
export function shellVertexKeys(c: Cabinet): string[] {
  const returns = c.shell.returns ?? [];
  return [
    'rear-floor',
    'front-floor',
    ...returns.map((_, i) => 'return-' + (i + 1)),
    'player-edge',
    'rear-ledge',
    'display-top',
    'marquee-base',
    'front-cap',
    'rear-cap',
  ];
}

export function cornerPartId(vertexKey: string): string {
  return 'corner-' + vertexKey;
}

export function cornerSegmentId(vertexKey: string, segmentIndex: number): string {
  return 'corner-' + vertexKey + '-seg-' + segmentIndex;
}

export function cornerFaceId(vertexKey: string): string {
  return 'corner-' + vertexKey + '-face';
}

export function cornerWrapId(vertexKey: string): string {
  return 'corner-' + vertexKey + '-wrap';
}

// Matches existing exploded-model.mts GC* part codes (GC4..GC7 on Twin dock).
export function cornerCode(prevSpanIndex: number): string {
  return 'GC' + (prevSpanIndex + 3);
}

export function panelStockFor(c: Cabinet, partId: string): number | null {
  if (RETURN_ID_PATTERN.test(partId)) return c.construction?.returnStock?.[partId] ?? null;
  if (isFace(partId) && !side(partId)) return c.construction?.stock[partId] ?? null;
  return null;
}

export function defaultCornerConstruction(
  id: string,
  signature: string,
  method: CornerMethod = 'reference',
): CornerConstruction {
  return {
    id,
    signature,
    method,
    material: '',
    stock: null,
    source: '',
    setbackStart: null,
    setbackEnd: null,
    startJoint: 'review',
    endJoint: 'review',
    startDepth: null,
    startGap: null,
    endDepth: null,
    endGap: null,
    support: '',
    fastenerAccess: 'unknown',
    ...(method === 'purchased'
      ? { purchased: { profile: '', length: null, unitBasis: 'in' as const, overlap: null } }
      : {}),
    ...(method === 'segmented'
      ? { segmented: { segments: 3, facetWidth: null, kerf: null, backing: '' } }
      : {}),
    ...(method === 'bent'
      ? {
          bent: {
            developedLength: null,
            bendAllowance: null,
            kFactor: null,
            minRadius: null,
            basis: 'unknown' as const,
            note: '',
          },
        }
      : {}),
  };
}

function cleanText(raw: unknown, max = MAX_TEXT): string {
  if (typeof raw !== 'string' || raw.length > max || /[\p{Cc}]/u.test(raw)) return invalid();
  return raw;
}

function optionalMeasure(raw: unknown, min = 0, max = 1000): number | null {
  if (raw === null) return null;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min || raw > max) return invalid();
  return raw === 0 ? 0 : raw;
}

function positiveMeasure(raw: unknown, max = 1000): number | null {
  if (raw === null) return null;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0 || raw > max) return invalid();
  return raw;
}

const CORNER_REQUIRED = [
  'id',
  'signature',
  'method',
  'material',
  'stock',
  'source',
  'setbackStart',
  'setbackEnd',
  'startJoint',
  'endJoint',
  'startDepth',
  'startGap',
  'endDepth',
  'endGap',
  'support',
  'fastenerAccess',
] as const;

const CORNER_OPTIONAL = ['purchased', 'segmented', 'bent'] as const;

function plainCornerRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  const keys = Object.keys(raw);
  const allowed = new Set<string>([...CORNER_REQUIRED, ...CORNER_OPTIONAL]);
  if (keys.some((k) => !allowed.has(k))) return invalid();
  return record(raw, [
    ...CORNER_REQUIRED,
    ...keys.filter((k) => !CORNER_REQUIRED.includes(k as never)),
  ]);
}

function validateRecessPair(joint: CornerEndJoint, depth: number | null, gap: number | null) {
  const recessed = joint === 'rabbet' || joint === 'dado';
  if (!recessed && (depth !== null || gap !== null))
    throw Error('Choose rabbet or dado before entering a corner recess depth or gap.');
  if (depth === null && gap !== null)
    throw Error('Enter a recess depth before entering an end gap.');
  if (depth !== null && gap !== null && gap >= depth - 1e-7)
    throw Error('Corner end gap must leave positive engagement in the recess.');
}

export function validateCornerConstruction(raw: unknown): CornerConstruction {
  const r = plainCornerRecord(raw);
  const id = cleanText(r['id'], 64);
  if (!CORNER_ID_PATTERN.test(id)) throw Error('Invalid corner construction identifier.');
  const signature = cleanText(r['signature'], 120);
  if (!signature.trim()) throw Error('Corner construction requires a geometry signature.');
  const method = choice(r['method'], cornerMethods);
  const startJoint = choice(r['startJoint'], cornerEndJoints);
  const endJoint = choice(r['endJoint'], cornerEndJoints);
  const startDepth = positiveMeasure(r['startDepth'], 24);
  const startGap = optionalMeasure(r['startGap'], 0, 24);
  const endDepth = positiveMeasure(r['endDepth'], 24);
  const endGap = optionalMeasure(r['endGap'], 0, 24);
  validateRecessPair(startJoint, startDepth, startGap);
  validateRecessPair(endJoint, endDepth, endGap);

  let purchased: CornerPurchasedSpec | undefined;
  if (r['purchased'] !== undefined) {
    const p = record(r['purchased'], ['profile', 'length', 'unitBasis', 'overlap']);
    purchased = {
      profile: cleanText(p['profile']),
      length: positiveMeasure(p['length']),
      unitBasis: choice(p['unitBasis'], ['in', 'mm'] as const),
      overlap: optionalMeasure(p['overlap'], 0, 24),
    };
  }

  let segmented: CornerSegmentedSpec | undefined;
  if (r['segmented'] !== undefined) {
    const s = record(r['segmented'], ['segments', 'facetWidth', 'kerf', 'backing']);
    const segs = s['segments'];
    if (typeof segs !== 'number' || !Number.isInteger(segs) || segs < 2 || segs > 32)
      throw Error('Segmented corners require between 2 and 32 segments.');
    segmented = {
      segments: segs,
      facetWidth: positiveMeasure(s['facetWidth'], 120),
      kerf: optionalMeasure(s['kerf'], 0, 2),
      backing: cleanText(s['backing']),
    };
  }

  let bent: CornerBentSpec | undefined;
  if (r['bent'] !== undefined) {
    const b = record(r['bent'], [
      'developedLength',
      'bendAllowance',
      'kFactor',
      'minRadius',
      'basis',
      'note',
    ]);
    const kFactor = optionalMeasure(b['kFactor'], 0, 1);
    bent = {
      developedLength: positiveMeasure(b['developedLength'], 240),
      bendAllowance: optionalMeasure(b['bendAllowance'], -24, 24),
      kFactor,
      minRadius: positiveMeasure(b['minRadius'], 120),
      basis: choice(b['basis'], cornerBentBases),
      note: cleanText(b['note']),
    };
  }

  return {
    id,
    signature,
    method,
    material: cleanText(r['material']),
    stock: positiveMeasure(r['stock'], 24),
    source: cleanText(r['source']),
    setbackStart: optionalMeasure(r['setbackStart'], 0, 120),
    setbackEnd: optionalMeasure(r['setbackEnd'], 0, 120),
    startJoint,
    endJoint,
    startDepth,
    startGap,
    endDepth,
    endGap,
    support: cleanText(r['support']),
    fastenerAccess: choice(r['fastenerAccess'], cornerFastenerStates),
    ...(purchased ? { purchased } : {}),
    ...(segmented ? { segmented } : {}),
    ...(bent ? { bent } : {}),
  };
}

export function validateCornerConstructions(raw: unknown): CornerConstruction[] {
  const items = list(raw, MAX_CORNERS).map(validateCornerConstruction);
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) throw Error('Duplicate corner construction identifier: ' + item.id);
    seen.add(item.id);
  }
  return items;
}

export function validateReturnStock(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  const obj = record(raw, Object.keys(raw));
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (!RETURN_ID_PATTERN.test(key)) return invalid();
    const n = positiveMeasure(val, 24);
    if (n === null) return invalid();
    out[key] = n;
  }
  return out;
}
