import { PART_TYPES } from '../model.mjs';
import { invalid, list, record } from './enclosure-input.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import {
  plainRecord,
  validateControlMachining,
  validateDeckPockets,
  type ControlMachining,
  type DeckPocket,
} from './machining-deck-schema.mjs';

type N = number | null;
export type ControlKind = 'stick' | 'button' | 'aux' | 'trackball' | 'spinner' | 'wheel';
export const controlKinds = {
  stick: 'Joystick',
  button: 'Button',
  aux: 'Auxiliary button',
  trackball: 'Trackball',
  spinner: 'Spinner',
  wheel: 'Steering wheel',
} as const;
export interface StationControl {
  id: string;
  kind: ControlKind;
  label: string;
  assignment: string;
  color: string;
  x: N;
  up: N;
  diameter: N;
  height: N;
  depth: N;
  machining?: ControlMachining;
}
export const postures = {
  standing: 'Standing',
  seated: 'Seated',
  wheelchair: 'Wheelchair',
} as const;
export type Posture = keyof typeof postures;
export interface PlayerMeasures {
  offset: N;
  distance: N;
  eye: N;
  shoulder: N;
  span: N;
  reach: N;
  width: N;
  approach: N;
  kneeHeight: N;
  kneeDepth: N;
  toeHeight: N;
  toeDepth: N;
}
export interface PlayerStation {
  id: string;
  label: string;
  color: string;
  artwork: string;
  posture: Posture;
  x: N;
  up: N;
  angle: N;
  standing: PlayerMeasures;
  seated: PlayerMeasures;
  wheelchair: PlayerMeasures;
  controls: StationControl[];
}
export interface PlayerLayout {
  mode: 'integrated' | 'removable';
  width: N;
  depth: N;
  thickness: N;
  rise: N;
  lift: N;
  travel: N;
  stations: PlayerStation[];
  pockets?: DeckPocket[];
}
export const playerLimit = 8;
export const controlLimit = 20;

const own = Object.hasOwn;
const keys = (s: string) => s.split(' ');
const common = 'id label color x up ';
const layoutKeys = keys('mode width depth thickness rise lift travel stations');
const controlKeys = keys(common + 'kind assignment diameter height depth');
const stationKeys = keys(common + 'artwork posture angle standing seated wheelchair controls');
const isKind = (v: unknown): v is ControlKind => typeof v === 'string' && own(controlKinds, v);
const isPosture = (v: unknown): v is Posture => typeof v === 'string' && own(postures, v);
const isMeasure = (k: string, m: PlayerMeasures): k is keyof PlayerMeasures => own(m, k);

function amount(v: unknown, low = 0, high = 500): N {
  if (v === null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < low || v > high)
    throw Error('Enter a measurement between ' + low + ' and ' + high + ' or leave it blank.');
  return v;
}
const signed = (v: unknown) => amount(v, -500);
const pos = (v: unknown) => amount(v, 0.01);
function text(v: unknown, optional = false) {
  if (typeof v !== 'string' || v.length > 80 || (!optional && !v.trim()) || /\p{Cc}/u.test(v))
    throw Error('Use a short, single-line label.');
  return v;
}
function color(v: unknown) {
  return typeof v === 'string' && /^#[\da-f]{6}$/i.test(v) ? v : invalid();
}
function measures(raw: unknown): PlayerMeasures {
  const out = exampleMeasures('standing');
  const ks = Object.keys(out);
  const row = record(raw, ks);
  for (const k of ks)
    if (isMeasure(k, out)) out[k] = amount(row[k], k === 'offset' || k === 'distance' ? -500 : 0);
  return out;
}
export function validatePlayers(raw: unknown): PlayerLayout {
  const r = plainRecord(raw, layoutKeys, ['pockets']);
  const ids = new Set<string>();
  function identity(v: unknown) {
    if (typeof v !== 'string' || !/^[\w-]{1,80}$/.test(v) || ids.has(v)) return invalid();
    ids.add(v);
    return v;
  }
  const base = (p: Record<string, unknown>) => ({
    id: identity(p['id']),
    label: text(p['label']),
    color: color(p['color']),
    x: signed(p['x']),
    up: signed(p['up']),
  });
  const control = (data: unknown): StationControl => {
    const p = plainRecord(data, controlKeys, ['machining']);
    const kind = isKind(p['kind']) ? p['kind'] : invalid();
    const machining = validateControlMachining(p['machining'], kind);
    return {
      ...base(p),
      kind,
      assignment: text(p['assignment'], true),
      diameter: pos(p['diameter']),
      height: amount(p['height']),
      depth: amount(p['depth']),
      ...(machining ? { machining } : {}),
    };
  };
  const stations = list(r['stations'], playerLimit).map((entry): PlayerStation => {
    const p = record(entry, stationKeys);
    return {
      ...base(p),
      artwork: text(p['artwork'], true),
      posture: isPosture(p['posture']) ? p['posture'] : invalid(),
      angle: amount(p['angle'], -180, 180),
      standing: measures(p['standing']),
      seated: measures(p['seated']),
      wheelchair: measures(p['wheelchair']),
      controls: list(p['controls'], controlLimit).map(control),
    };
  });
  const mode = r['mode'];
  if (mode !== 'integrated' && mode !== 'removable') return invalid();
  const width = pos(r['width']);
  const depth = pos(r['depth']);
  const pockets = validateDeckPockets(r['pockets'], width, depth);
  if (pockets?.some((p) => ids.has(p.id))) return invalid();
  return {
    mode,
    width,
    depth,
    thickness: pos(r['thickness']),
    rise: amount(r['rise']),
    lift: amount(r['lift']),
    travel: amount(r['travel']),
    stations,
    ...(pockets ? { pockets } : {}),
  };
}

export function newControl(kind: ControlKind): StationControl {
  // Rim clearance is separate from the shaft opening. Only the former is modeled.
  const type =
    kind === 'wheel'
      ? { label: controlKinds.wheel, color: '#454b57', diameter: 10 }
      : PART_TYPES[kind === 'aux' ? 'auxiliary' : kind];
  return {
    id: crypto.randomUUID(),
    kind,
    label: type.label,
    assignment: '',
    color: type.color,
    x: 0,
    up: 0,
    diameter: type.diameter,
    height: null,
    depth: null,
  };
}
function exampleMeasures(mode: Posture): PlayerMeasures {
  const tall = mode === 'standing',
    wheel = mode === 'wheelchair';
  return {
    offset: 0,
    distance: tall ? 8 : 11,
    eye: tall ? 62 : wheel ? 45 : 46,
    shoulder: tall ? 52 : 36,
    span: 17,
    reach: 26,
    width: wheel ? 30 : 18,
    approach: wheel ? 44 : 24,
    kneeHeight: tall ? 0 : 26,
    kneeDepth: tall ? 0 : 9,
    toeHeight: wheel ? 9 : 5,
    toeDepth: tall ? 3 : 15,
  };
}
const colors = ['#1d82c4', '#dc5a42', '#bf861b', '#1a9574'] as const;
export function newStation(index: number, x: N, up: N, buttons = 6): PlayerStation {
  const color = colors[(index - 1) % 4] ?? colors[0];
  const controls: StationControl[] = [
    { ...newControl('stick'), x: -3.15, up: 0, assignment: 'Direction', height: 2.6, depth: 1.8 },
  ];
  const columns = buttons / 2;
  for (let i = 0; i < buttons; i++) {
    const col = i % columns;
    controls.push({
      ...newControl('button'),
      label: 'Action ' + (i + 1),
      assignment: 'B' + (i + 1),
      x: 0.1 + col * 1.52,
      up: (i < columns ? -0.78 : 0.78) + (col === 0 ? 0.28 : 0),
      color,
      height: 0.35,
      depth: 1.6,
    });
  }
  return {
    id: crypto.randomUUID(),
    label: 'Player ' + index,
    color,
    artwork: 'P' + index,
    posture: 'standing',
    x,
    up,
    angle: 0,
    standing: exampleMeasures('standing'),
    seated: exampleMeasures('seated'),
    wheelchair: exampleMeasures('wheelchair'),
    controls,
  };
}
export function examplePlayers(c: Cabinet, count: 1 | 2 | 3 | 4, accessible = false): PlayerLayout {
  const { inside, length } = inspectShell(c.shell);
  const stations = Array.from({ length: count }, (_, i) => {
    const p = newStation(
      i + 1,
      inside === null ? null : (inside * (i + 0.5)) / count,
      length === null ? null : length * 0.55,
      c.form?.kind === 'case' ? 4 : count === 1 ? 8 : 6,
    );
    if (count === 4) p.angle = i === 0 ? 12 : i === 3 ? -12 : 0;
    if (accessible) p.posture = i === 0 ? 'wheelchair' : 'standing';
    return p;
  });
  return {
    mode: 'integrated',
    width: inside,
    depth: length,
    thickness: 0.75,
    rise: 0,
    lift: 0,
    travel: accessible ? 8 : 0,
    stations,
  };
}
