import { floorLevel } from './accessory-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { choice, record } from './enclosure-input.mjs';
import { boxPoints, frame } from './equipment-geometry.mjs';
import type { Measurement } from './equipment-model.mjs';

export type DisplayStandArrangement = 'floor' | 'attached';
export type DisplayStandSourceKind = 'example' | 'purchased' | 'custom';

export interface DisplayStand {
  arrangement: DisplayStandArrangement;
  kind: DisplayStandSourceKind;
  source: string;
  setback: Measurement;
  offsetX: Measurement;
  postCount: 1 | 2;
  postSpacing: Measurement;
  postWidth: Measurement;
  postDepth: Measurement;
  postHeight: Measurement;
  baseWidth: Measurement;
  baseDepth: Measurement;
  baseHeight: Measurement;
  baseFrontOffset: Measurement;
  bracketWidth: Measurement;
  bracketHeight: Measurement;
  bracketDepth: Measurement;
  attachWidth: Measurement;
  attachHeight: Measurement;
  attachDepth: Measurement;
  attachBottom: Measurement;
  attachFasteners: string;
  coverWidth: Measurement;
  coverHeight: Measurement;
  coverDepth: Measurement;
  channelWidth: Measurement;
  channelDepth: Measurement;
  cableBend: Measurement;
  rearService: Measurement;
  vesaWidth: Measurement;
  vesaHeight: Measurement;
  fasteners: string;
  loadRatingKg: Measurement;
  standMassKg: Measurement;
  stabilityNote: string;
}

const MAX_MEASURE = 1000;
const MAX_NOTE = 120;
const NON_NEGATIVE = new Set(['setback', 'attachBottom', 'cableBend', 'rearService']);
const SIGNED = new Set(['offsetX', 'baseFrontOffset']);
const NOTE_KEYS = ['source', 'attachFasteners', 'fasteners', 'stabilityNote'] as const;
const META_KEYS = new Set<string>(['arrangement', 'kind', 'postCount', ...NOTE_KEYS]);

const clean = (n: number) => (n === 0 ? 0 : n);
const ceilQ = (n: number) => clean(Math.ceil(n * 4) / 4);
const floorQ = (n: number) => clean(Math.floor(n * 4) / 4);
const roundQ = (n: number) => clean(Math.round(n * 4) / 4);

export function blankDisplayStand(arrangement: DisplayStandArrangement = 'floor'): DisplayStand {
  return {
    arrangement,
    kind: 'custom',
    source: '',
    setback: null,
    offsetX: null,
    postCount: 1,
    postSpacing: null,
    postWidth: null,
    postDepth: null,
    postHeight: null,
    baseWidth: null,
    baseDepth: null,
    baseHeight: null,
    baseFrontOffset: null,
    bracketWidth: null,
    bracketHeight: null,
    bracketDepth: null,
    attachWidth: null,
    attachHeight: null,
    attachDepth: null,
    attachBottom: null,
    attachFasteners: '',
    coverWidth: null,
    coverHeight: null,
    coverDepth: null,
    channelWidth: null,
    channelDepth: null,
    cableBend: null,
    rearService: null,
    vesaWidth: null,
    vesaHeight: null,
    fasteners: '',
    loadRatingKg: null,
    standMassKg: null,
    stabilityNote: '',
  };
}

const STAND_KEYS = Object.keys(blankDisplayStand('floor'));
type MeasureKey = {
  [K in keyof DisplayStand]: [Measurement] extends [DisplayStand[K]] ? K : never;
}[keyof DisplayStand];
const MEASURE_KEYS = STAND_KEYS.filter((k): k is MeasureKey => !META_KEYS.has(k));

const EXAMPLE_SOURCE: Record<DisplayStandArrangement, string> = {
  floor: 'Illustrative floor stand · replace with your measurements',
  attached: 'Illustrative attached upright · replace with your measurements',
};

// Worked examples leave all measured mounting, load and stability evidence blank.
function exampleStand(c: Cabinet, arrangement: DisplayStandArrangement): DisplayStand {
  const d = c.equipment?.display;
  const shellW = c.shell.width ?? 42;
  const shellH = c.shell.height ?? 38.5;
  const displayW = d?.body.width ?? 36;
  const displayH = d?.body.height ?? 20;
  const bracketWidth = roundQ(Math.min(22, Math.max(10, displayW * 0.55)));
  const bracketHeight = roundQ(Math.min(14, Math.max(8, displayH * 0.5)));
  const bracketDepth = 1.75;

  const pts = d ? boxPoints(d.body) : null;
  const map = d ? frame(d.body) : null;
  let rearLimit = 0;
  const displayBottomZ = pts ? Math.min(...pts.map((p) => p.z)) : null;
  const displayTopZ = pts ? Math.max(...pts.map((p) => p.z)) : null;
  let mountZ = d?.body.z ?? shellH + 14.5;

  if (pts) rearLimit = Math.min(rearLimit, ...pts.map((p) => p.y));
  if (map && d && d.body.depth !== null) {
    const dx = d.datum.x ?? 0,
      dup = d.datum.up ?? 0,
      back = d.body.depth + bracketDepth;
    mountZ = map(dx, dup, d.body.depth).z;
    for (const sx of [-bracketWidth / 2, bracketWidth / 2])
      for (const su of [-bracketHeight / 2, bracketHeight / 2])
        rearLimit = Math.min(rearLimit, map(dx + sx, dup + su, back).y);
  }

  const setback = Math.min(MAX_MEASURE, ceilQ(Math.max(2, -rearLimit + 0.25)));
  const desiredTopZ = mountZ + bracketHeight / 2;
  const postTopZ =
    displayTopZ !== null
      ? Math.max(mountZ + 2, Math.min(desiredTopZ, displayTopZ - 0.5))
      : desiredTopZ;
  const shared = {
    ...blankDisplayStand(arrangement),
    kind: 'example' as const,
    source: EXAMPLE_SOURCE[arrangement],
    setback,
    offsetX: 0,
    bracketWidth,
    bracketHeight,
    bracketDepth,
    channelWidth: 2,
    channelDepth: 1.5,
    cableBend: 2,
    rearService: 6,
  };

  if (arrangement === 'floor') {
    const floorZ = clean(-floorLevel(c).lift - (c.form?.supportHeight ?? 0));
    const baseHeight = 0.75,
      baseDepth = 18,
      postDepth = 2.5;
    const coverBottom = Math.max(0, floorZ + baseHeight);
    const coverMaxTop = Math.min(shellH, displayBottomZ !== null ? displayBottomZ - 1 : shellH);
    const coverSpan = floorQ(Math.min(24, coverMaxTop - coverBottom));
    return {
      ...shared,
      postCount: 1,
      postSpacing: null,
      postWidth: 4,
      postDepth,
      postHeight: Math.min(MAX_MEASURE, ceilQ(Math.max(24, postTopZ - floorZ))),
      baseWidth: roundQ(Math.min(32, Math.max(20, displayW * 0.7))),
      baseDepth,
      baseHeight,
      // Keep the floor base behind Y = 0 and under the post even at large setbacks.
      baseFrontOffset: floorQ(Math.min(Math.max(0, setback - 0.5), baseDepth - postDepth - 4)),
      ...(coverSpan >= 2 ? { coverWidth: 4, coverHeight: coverSpan, coverDepth: setback } : {}),
    };
  }

  const attachWidth = Math.max(
    0.25,
    roundQ(Math.min(shellW, Math.max(8, Math.min(22, shellW - 4)))),
  );
  const attachHeight = Math.max(
    0.25,
    floorQ(Math.min(shellH, Math.min(18, Math.max(4, shellH * 0.5)))),
  );
  const attachBottom = floorQ(Math.max(0, Math.min(12, shellH - attachHeight - 4)));
  const paired = attachWidth >= 14;
  const coverMaxTop = Math.min(
    attachBottom,
    shellH,
    displayBottomZ !== null ? displayBottomZ - 1 : shellH,
  );
  const coverSpan = floorQ(Math.min(10, coverMaxTop));
  return {
    ...shared,
    postCount: paired ? 2 : 1,
    postSpacing: paired ? floorQ(Math.min(16, attachWidth - 4)) : null,
    postWidth: paired ? 2 : roundQ(Math.min(3, Math.max(1, attachWidth / 3))),
    postDepth: 2,
    postHeight: Math.min(MAX_MEASURE, ceilQ(Math.max(18, postTopZ - attachBottom))),
    attachWidth,
    attachHeight,
    attachDepth: setback,
    attachBottom,
    ...(coverSpan >= 2 ? { coverWidth: 4, coverHeight: coverSpan, coverDepth: setback } : {}),
  };
}

export function exampleFloorStand(c: Cabinet): DisplayStand {
  return exampleStand(c, 'floor');
}

export function exampleAttachedStand(c: Cabinet): DisplayStand {
  return exampleStand(c, 'attached');
}

export function switchStandArrangement(
  stand: DisplayStand,
  arrangement: DisplayStandArrangement,
): DisplayStand {
  if (stand.arrangement === arrangement) return { ...stand };
  const source = stand.kind === 'example' ? EXAMPLE_SOURCE[arrangement] : stand.source;
  return arrangement === 'attached'
    ? {
        ...stand,
        arrangement,
        source,
        baseWidth: null,
        baseDepth: null,
        baseHeight: null,
        baseFrontOffset: null,
      }
    : {
        ...stand,
        arrangement,
        source,
        attachWidth: null,
        attachHeight: null,
        attachDepth: null,
        attachBottom: null,
        attachFasteners: '',
      };
}

function standMeasure(raw: unknown, field: string): Measurement {
  if (raw === null) return null;
  const signed = SIGNED.has(field);
  const positive = !signed && !NON_NEGATIVE.has(field);
  if (
    typeof raw !== 'number' ||
    !Number.isFinite(raw) ||
    Math.abs(raw) > MAX_MEASURE ||
    (!signed && raw < 0) ||
    (positive && raw === 0)
  )
    throw Error('Check display stand ' + field + '.');
  return clean(raw);
}

function standNote(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > MAX_NOTE || /[\p{Cc}]/u.test(raw))
    throw Error('Invalid display stand note or reference.');
  return raw;
}

export function validateDisplayStand(raw: unknown): DisplayStand {
  const r = record(raw, STAND_KEYS);
  const arrangement = choice(r['arrangement'], ['floor', 'attached'] as const);
  const kind = choice(r['kind'], ['example', 'purchased', 'custom'] as const);
  const postCount = r['postCount'];
  if (postCount !== 1 && postCount !== 2) throw Error('Display stand post count must be 1 or 2.');

  const out = blankDisplayStand(arrangement);
  out.kind = kind;
  out.postCount = postCount;
  for (const key of MEASURE_KEYS) out[key] = standMeasure(r[key], key);
  for (const key of NOTE_KEYS) out[key] = standNote(r[key]);

  if (postCount === 1 && out.postSpacing !== null)
    throw Error('Post spacing applies only to paired posts.');
  if (
    postCount === 2 &&
    out.postSpacing !== null &&
    out.postWidth !== null &&
    out.postSpacing <= out.postWidth
  )
    throw Error('Post spacing must exceed post width.');

  if (arrangement === 'attached') {
    if (
      out.baseWidth !== null ||
      out.baseDepth !== null ||
      out.baseHeight !== null ||
      out.baseFrontOffset !== null
    )
      throw Error('Floor base fields must be blank on an attached stand.');
  } else if (
    out.attachWidth !== null ||
    out.attachHeight !== null ||
    out.attachDepth !== null ||
    out.attachBottom !== null ||
    out.attachFasteners !== ''
  )
    throw Error('Shell attachment fields must be blank on a floor stand.');

  return out;
}

export function standEvidenceMissing(stand: DisplayStand): string[] {
  const missing: string[] = [];
  if (stand.kind === 'example') missing.push('Measured stand dimensions (example only)');
  else if (!stand.source.trim()) missing.push('Stand measurement source');
  if (stand.vesaWidth === null || stand.vesaHeight === null) missing.push('VESA mounting pattern');
  if (!stand.fasteners.trim()) missing.push('VESA fasteners');
  if (stand.loadRatingKg === null) missing.push('Stand load rating');
  if (stand.standMassKg === null) missing.push('Stand mass');
  if (!stand.stabilityNote.trim()) missing.push('Physical stability verification');
  if (stand.arrangement === 'attached' && !stand.attachFasteners.trim())
    missing.push('Shell attachment fasteners');
  return missing;
}
