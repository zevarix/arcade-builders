import type { Cabinet, Shell } from './cabinet-model.mjs';
import {
  cornerSupport,
  supportRecord,
  workedBase,
  workedFeet,
  type SupportFollow,
} from './support-follow.mjs';
import type { Body, Measurement } from './equipment-model.mjs';
import { choice, list, record } from './enclosure-input.mjs';
import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';

export type VentKind = 'intake' | 'exhaust' | 'fan' | 'grille' | 'exclusion';
export type FaceSide = 'rear' | 'front' | 'left' | 'right' | 'top' | 'bottom' | 'interior';
export type DoorFace = 'rear' | 'front' | 'left' | 'right' | 'top';
export type DoorOpening = 'hinged' | 'removable' | 'sliding';
export type HingeEdge = 'left' | 'right' | 'top' | 'bottom';
export type ExtractDir = 'front' | 'rear' | 'left' | 'right' | 'top';
export type ContactKind = 'foot' | 'caster' | 'base' | 'pad' | 'anchor';
export type Orientation = 'upright' | 'rotated' | 'tilted' | 'flat';
export type EvidenceCategory =
  'support' | 'restraint' | 'stability' | 'service' | 'cooling' | 'transport';

export const ventKinds: Record<VentKind, string> = {
  intake: 'Intake opening',
  exhaust: 'Exhaust opening',
  fan: 'Cooling fan',
  grille: 'Grille / filter',
  exclusion: 'Airflow exclusion',
};
export const doorOpenings: Record<DoorOpening, string> = {
  hinged: 'Hinged door',
  removable: 'Removable panel',
  sliding: 'Sliding panel',
};
export const contactKinds: Record<ContactKind, string> = {
  foot: 'Leveling foot',
  caster: 'Caster',
  base: 'Base plinth',
  pad: 'Support pad',
  anchor: 'Wall/floor anchor',
};
export const orientations: Record<Orientation, string> = {
  upright: 'Upright (width × height)',
  rotated: 'Turned sideways (depth × height)',
  tilted: 'Tilted / pitched (angle unmeasured)',
  flat: 'Laid on back (width × depth)',
};
export const evidenceCategories: Record<EvidenceCategory, string> = {
  support: 'Support',
  restraint: 'Restraint',
  stability: 'Loaded stability',
  service: 'Service access',
  cooling: 'Cooling / thermal',
  transport: 'Transport route',
};

export interface VentItem {
  id: string;
  label: string;
  kind: VentKind;
  face: FaceSide;
  body: Body;
  clearance: Measurement;
  path: Measurement;
  manual: string;
}
export interface ServiceDoor {
  id: string;
  label: string;
  face: DoorFace;
  body: Body;
  opening: DoorOpening;
  hinge: HingeEdge;
  swing: Measurement;
  pull: Measurement;
  tool: Measurement;
  support: string;
}
export interface RemovalPlan {
  id: string;
  target: string;
  label: string;
  direction: ExtractDir;
  distance: Measurement;
  connector: string;
}
export interface ContactPoint {
  follow?: SupportFollow;
  id: string;
  label: string;
  kind: ContactKind;
  x: Measurement;
  y: Measurement;
  width: Measurement;
  depth: Measurement;
  height: Measurement;
  locking: boolean;
}
export interface RestraintPlan {
  method: string;
  location: string;
  ratedLoad: Measurement;
  play: boolean;
  removal: boolean;
  service: boolean;
}
export interface MassRecord {
  cabinet: Measurement;
  controller: Measurement;
  other: Measurement;
}
export interface StripEnvelope {
  width: Measurement;
  depth: Measurement;
  height: Measurement;
  removed: string;
}
export interface Passage {
  id: string;
  label: string;
  width: Measurement;
  height: Measurement;
  allowance: Measurement;
  orientation: Orientation;
  stripped: boolean;
}
export interface Observation {
  id: string;
  category: EvidenceCategory;
  summary: string;
  source: string;
  revision: string;
}
export interface CabinetReview {
  vents: VentItem[];
  doors: ServiceDoor[];
  removals: RemovalPlan[];
  contacts: ContactPoint[];
  restraint: RestraintPlan;
  masses: MassRecord;
  strip: StripEnvelope;
  passages: Passage[];
  evidence: Observation[];
  tolerance: Measurement;
  source: string;
}

const MAX = { vents: 12, doors: 8, removals: 16, contacts: 12, passages: 8, evidence: 24 };
const faces = ['rear', 'front', 'left', 'right', 'top', 'bottom', 'interior'] as const;
const dFaces = ['rear', 'front', 'left', 'right', 'top'] as const;
const edges = ['left', 'right', 'top', 'bottom'] as const;
const dirs = ['front', 'rear', 'left', 'right', 'top'] as const;
const bodyK = ['width', 'height', 'depth', 'x', 'y', 'z', 'tilt'] as const;
const ventK = ['id', 'label', 'kind', 'face', 'body', 'clearance', 'path', 'manual'] as const;
const doorK = [
  'id',
  'label',
  'face',
  'body',
  'opening',
  'hinge',
  'swing',
  'pull',
  'tool',
  'support',
] as const;
const remK = ['id', 'target', 'label', 'direction', 'distance', 'connector'] as const;
const conK = ['id', 'label', 'kind', 'x', 'y', 'width', 'depth', 'height', 'locking'] as const;
const resK = ['method', 'location', 'ratedLoad', 'play', 'removal', 'service'] as const;
const pasK = ['id', 'label', 'width', 'height', 'allowance', 'orientation', 'stripped'] as const;
const eviK = ['id', 'category', 'summary', 'source', 'revision'] as const;
const revK = [
  'vents',
  'doors',
  'removals',
  'contacts',
  'restraint',
  'masses',
  'strip',
  'passages',
  'evidence',
  'tolerance',
  'source',
] as const;

const blankBody = (): Body => ({
  width: null,
  height: null,
  depth: null,
  x: null,
  y: null,
  z: null,
  tilt: null,
});

export const emptyReview = (): CabinetReview => ({
  vents: [],
  doors: [],
  removals: [],
  contacts: [],
  restraint: {
    method: '',
    location: '',
    ratedLoad: null,
    play: false,
    removal: false,
    service: false,
  },
  masses: { cabinet: null, controller: null, other: null },
  strip: { width: null, depth: null, height: null, removed: '' },
  passages: [],
  evidence: [],
  tolerance: null,
  source: '',
});

export const newVent = (kind: VentKind): VentItem => ({
  id: crypto.randomUUID(),
  label: ventKinds[kind],
  kind,
  face: kind === 'exclusion' ? 'interior' : 'rear',
  body: blankBody(),
  clearance: null,
  path: null,
  manual: '',
});
export const newDoor = (): ServiceDoor => ({
  id: crypto.randomUUID(),
  label: 'Service door',
  face: 'rear',
  body: blankBody(),
  opening: 'hinged',
  hinge: 'left',
  swing: null,
  pull: null,
  tool: null,
  support: '',
});
export const newRemoval = (target = 'display', label = 'Component removal'): RemovalPlan => ({
  id: crypto.randomUUID(),
  target,
  label,
  direction: 'front',
  distance: null,
  connector: '',
});
export const newContact = (kind: ContactKind): ContactPoint => ({
  id: crypto.randomUUID(),
  label: contactKinds[kind],
  kind,
  x: null,
  y: null,
  width: null,
  depth: null,
  height: null,
  locking: kind !== 'caster',
});
export const newPassage = (): Passage => ({
  id: crypto.randomUUID(),
  label: 'Doorway / passage',
  width: null,
  height: null,
  allowance: null,
  orientation: 'upright',
  stripped: false,
});

// Opt-in, editable planning starter for the worked 38.5×28×72 shell.
export function reviewExample(shell: Pick<Shell, 'width' | 'base'> = workedBase): CabinetReview {
  const mkV = (
    id: string,
    label: string,
    kind: VentKind,
    face: FaceSide,
    b: [number, number, number, number, number, number],
    clearance: Measurement,
    path: Measurement,
    manual: string,
  ): VentItem => ({
    id,
    label,
    kind,
    face,
    body: { width: b[0], height: b[1], depth: b[2], x: b[3], y: b[4], z: b[5], tilt: 0 },
    clearance,
    path,
    manual,
  });
  return {
    vents: [
      mkV(
        'ex-intake',
        'Lower rear intake',
        'intake',
        'rear',
        [12, 4, 0.75, 19.25, 0.75, 10],
        2,
        6,
        'Confirm filter spec',
      ),
      mkV(
        'ex-exhaust',
        'Upper rear exhaust',
        'exhaust',
        'rear',
        [10, 4, 0.75, 19.25, 0.75, 60],
        3,
        6,
        'Verify heat rise',
      ),
      mkV(
        'ex-fan',
        '120 mm fan (planning example)',
        'fan',
        'rear',
        [4.7244, 4.7244, 0.9843, 19.25, 0.9843, 54],
        2,
        4,
        'Editable 120×120×25 mm example; confirm mount holes',
      ),
      mkV(
        'ex-grille',
        'Intake filter grille',
        'grille',
        'rear',
        [12, 4, 0.25, 19.25, 0.25, 10],
        1,
        2,
        'Cleanable screen',
      ),
      mkV(
        'ex-excl',
        'PSU / wiring exclusion',
        'exclusion',
        'interior',
        [8, 6, 4, 10, 12, 24],
        2,
        null,
        'Keep-clear zone',
      ),
    ],
    doors: [
      {
        id: 'ex-door',
        label: 'Rear service door',
        face: 'rear',
        body: { width: 28, height: 30, depth: 0.75, x: 19.25, y: 0.75, z: 28, tilt: 0 },
        opening: 'hinged',
        hinge: 'left',
        swing: 95,
        pull: null,
        tool: 4,
        support: '',
      },
    ],
    removals: [
      {
        id: 'ex-rm-display',
        target: 'display',
        label: 'Display removal',
        direction: 'front',
        distance: 12,
        connector: '',
      },
      {
        id: 'ex-rm-marquee',
        target: 'marquee',
        label: 'Marquee removal',
        direction: 'front',
        distance: 8,
        connector: 'Disconnect power & LED',
      },
    ],
    contacts: workedFeet.map(([id, label, corner]) => ({
      id,
      label,
      kind: 'foot' as const,
      ...cornerSupport(shell, corner, 2.5),
      width: 2,
      depth: 2,
      height: 0.5,
      locking: true,
    })),
    restraint: {
      method: '',
      location: '',
      ratedLoad: null,
      play: false,
      removal: false,
      service: false,
    },
    masses: { cabinet: null, controller: null, other: null },
    strip: { width: 38.5, depth: 24, height: 72, removed: 'Controller deck detached' },
    passages: [
      {
        id: 'ex-door32',
        label: '32 in interior doorway',
        width: 32,
        height: 80,
        allowance: 1,
        orientation: 'upright',
        stripped: false,
      },
    ],
    evidence: [],
    tolerance: 0.125,
    source: 'Worked example · replace with measured values',
  };
}

function num(v: unknown, m: 0 | 1 | 2 | 3 | 4): Measurement {
  // 0=pos, 1=non-neg, 2=signed, 3=tilt(±90), 4=swing(0..180)
  if (v === null) return null;
  const max = m === 3 ? 90 : m === 4 ? 180 : 1000;
  if (
    typeof v !== 'number' ||
    !Number.isFinite(v) ||
    Math.abs(v) > max ||
    ((m < 2 || m === 4) && v < 0) ||
    (m === 0 && v === 0)
  )
    throw Error('Invalid review measurement.');
  return v;
}
function txt(v: unknown, max = 120, req = false): string {
  if (typeof v !== 'string' || v.length > max || /[\p{Cc}]/u.test(v) || (req && !v.trim()))
    throw Error('Invalid review text.');
  return v;
}
function bool(v: unknown): boolean {
  if (typeof v !== 'boolean') throw Error('Invalid review flag.');
  return v;
}
const idRe = /^[a-zA-Z0-9_-]{1,60}$/;
function uid(v: unknown, seen: Set<string>): string {
  if (typeof v !== 'string' || !idRe.test(v) || seen.has(v))
    throw Error('Invalid or duplicate review ID.');
  seen.add(v);
  return v;
}
function body(v: unknown): Body {
  const r = record(v, bodyK);
  return {
    width: num(r['width'], 0),
    height: num(r['height'], 0),
    depth: num(r['depth'], 0),
    x: num(r['x'], 2),
    y: num(r['y'], 2),
    z: num(r['z'], 2),
    tilt: num(r['tilt'], 3),
  };
}
const keysOf = <T extends string>(o: Record<T, string>) => Object.keys(o) as T[];

export function validateReview(raw: unknown): CabinetReview {
  const r = record(raw, revK);
  const seen = new Set<string>();
  const rs = record(r['restraint'], resK);
  const ms = record(r['masses'], ['cabinet', 'controller', 'other']);
  const st = record(r['strip'], ['width', 'depth', 'height', 'removed']);
  return {
    vents: list(r['vents'], MAX.vents).map((v) => {
      const o = record(v, ventK);
      return {
        id: uid(o['id'], seen),
        label: txt(o['label'], 80, true),
        kind: choice(o['kind'], keysOf(ventKinds)),
        face: choice(o['face'], faces),
        body: body(o['body']),
        clearance: num(o['clearance'], 1),
        path: num(o['path'], 1),
        manual: txt(o['manual']),
      };
    }),
    doors: list(r['doors'], MAX.doors).map((v) => {
      const o = record(v, doorK);
      return {
        id: uid(o['id'], seen),
        label: txt(o['label'], 80, true),
        face: choice(o['face'], dFaces),
        body: body(o['body']),
        opening: choice(o['opening'], keysOf(doorOpenings)),
        hinge: choice(o['hinge'], edges),
        swing: num(o['swing'], 4),
        pull: num(o['pull'], 1),
        tool: num(o['tool'], 1),
        support: txt(o['support']),
      };
    }),
    removals: list(r['removals'], MAX.removals).map((v) => {
      const o = record(v, remK);
      const t = o['target'];
      if (typeof t !== 'string' || !idRe.test(t)) throw Error('Invalid removal target.');
      return {
        id: uid(o['id'], seen),
        target: t,
        label: txt(o['label'], 80, true),
        direction: choice(o['direction'], dirs),
        distance: num(o['distance'], 1),
        connector: txt(o['connector']),
      };
    }),
    contacts: list(r['contacts'], MAX.contacts).map((v) => {
      const { row: o, follow } = supportRecord(v, conK);
      return {
        ...(follow ? { follow } : {}),
        id: uid(o['id'], seen),
        label: txt(o['label'], 80, true),
        kind: choice(o['kind'], keysOf(contactKinds)),
        x: num(o['x'], 2),
        y: num(o['y'], 2),
        width: num(o['width'], 0),
        depth: num(o['depth'], 0),
        height: num(o['height'], 1),
        locking: bool(o['locking']),
      };
    }),
    restraint: {
      method: txt(rs['method']),
      location: txt(rs['location']),
      ratedLoad: num(rs['ratedLoad'], 1),
      play: bool(rs['play']),
      removal: bool(rs['removal']),
      service: bool(rs['service']),
    },
    masses: {
      cabinet: num(ms['cabinet'], 1),
      controller: num(ms['controller'], 1),
      other: num(ms['other'], 1),
    },
    strip: {
      width: num(st['width'], 0),
      depth: num(st['depth'], 0),
      height: num(st['height'], 0),
      removed: txt(st['removed']),
    },
    passages: list(r['passages'], MAX.passages).map((v) => {
      const o = record(v, pasK);
      return {
        id: uid(o['id'], seen),
        label: txt(o['label'], 80, true),
        width: num(o['width'], 0),
        height: num(o['height'], 0),
        allowance: num(o['allowance'], 1),
        orientation: choice(o['orientation'], keysOf(orientations)),
        stripped: bool(o['stripped']),
      };
    }),
    evidence: list(r['evidence'], MAX.evidence).map((v) => {
      const o = record(v, eviK);
      const rev = o['revision'];
      if (typeof rev !== 'string' || !/^[a-f0-9]{64}$/.test(rev))
        throw Error('Invalid review revision hash.');
      return {
        id: uid(o['id'], seen),
        category: choice(o['category'], keysOf(evidenceCategories)),
        summary: txt(o['summary'], 160, true),
        source: txt(o['source']),
        revision: rev,
      };
    }),
    tolerance: num(r['tolerance'], 1),
    source: txt(r['source']),
  };
}

export function reviewRevision(doc: Cabinet): Promise<string> {
  const { shell, mount, equipment, surfaces, source, review } = doc;
  return enclosureDigest(
    canonicalJson({
      shell,
      mount: mount ? { ...mount, source: mount.digest } : null,
      ...(doc.geometry?.custom.length ? { geometry: doc.geometry } : {}),
      ...(doc.form ? { form: doc.form } : {}),
      ...(doc.motion ? { motion: doc.motion } : {}),
      ...(doc.players ? { players: doc.players } : {}),
      ...(doc.accessories ? { accessories: doc.accessories } : {}),
      ...(doc.installation ? { installation: doc.installation } : {}),
      ...(doc.woodworking ? { woodworking: doc.woodworking } : {}),
      ...(doc.rails ? { rails: doc.rails } : {}),
      ...(doc.construction ? { construction: doc.construction } : {}),
      ...(doc.trim ? { trim: doc.trim } : {}),
      equipment: equipment ? { ...equipment, review: null } : null,
      preview: surfaces?.preview ? (source?.sha256 ?? null) : null,
      review: review ? { ...review, evidence: [] } : null,
    }),
  );
}
