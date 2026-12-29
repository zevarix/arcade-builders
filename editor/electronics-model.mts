import { record, list, choice } from './enclosure-input.mjs';
import { readCable, readHarness, type UsbCable, type SwitchHarness } from './electronics-usb.mjs';
export const deviceKinds = {
  inlet: 'Equipment inlet',
  protection: 'Protected branch',
  supply: 'Supply',
  rail: 'DC rail',
  load: 'Device',
  driver: 'Light controller',
  strip: 'LED strip',
  button: 'Lit button',
  marquee: 'Lit marquee',
  source: 'Audio source',
  amplifier: 'Amplifier',
  volume: 'Volume control',
  speaker: 'Speaker',
  sub: 'Subwoofer',
  host: 'USB host',
  hub: 'USB hub',
  encoder: 'Encoder',
  plug: 'Detachable plug',
  usb: 'USB device',
  fan: 'Fan',
  vent: 'Vent',
  filter: 'Filter',
} as const;
export const leadKinds = {
  power: 'Power',
  lighting: 'Lighting',
  audio: 'Audio',
  usb: 'USB',
  air: 'Airflow',
  signal: 'Signal',
} as const;
export type DeviceKind = keyof typeof deviceKinds;
export type LeadKind = keyof typeof leadKinds;
export type Value = number | null;
export interface Location {
  x: Value;
  y: Value;
  z: Value;
}
export interface Device extends Location {
  id: string;
  kind: DeviceKind;
  label: string;
  part: string;
  evidence: 'unknown' | 'published' | 'measured';
  source: string;
  inputV: Value;
  amps: Value;
  watts: Value;
  outputV: Value;
  limitA: Value;
  limitW: Value;
  channels: Value;
  quantity: number;
  length: Value;
  clearance: Value;
}
export interface Waypoint extends Location {
  label: string;
}
export interface Lead {
  id: string;
  kind: LeadKind;
  usb?: UsbCable;
  switchHarness?: SwitchHarness;
  label: string;
  from: string;
  to: string;
  fromPort: string;
  toPort: string;
  harness: string;
  connector: string;
  link: string;
  points: Waypoint[];
  slack: Value;
  cut: Value;
}
export interface Electronics {
  devices: Device[];
  leads: Lead[];
}
export interface Finding {
  level: 'conflict' | 'unknown' | 'note';
  message: string;
  device?: string;
  lead?: string;
}
export interface Attachment extends Location {
  id: string;
  label: string;
}

export function emptyElectronics(): Electronics {
  return { devices: [], leads: [] };
}
export function newDevice(kind: DeviceKind): Device {
  return {
    id: crypto.randomUUID(),
    kind,
    label: deviceKinds[kind],
    part: '',
    source: '',
    evidence: 'unknown',
    inputV: null,
    amps: null,
    watts: null,
    outputV: null,
    limitA: null,
    limitW: null,
    channels: null,
    quantity: 1,
    length: null,
    clearance: null,
    x: null,
    y: null,
    z: null,
  };
}
export function newLead(kind: LeadKind, from = '', to = ''): Lead {
  return {
    id: crypto.randomUUID(),
    kind,
    label: leadKinds[kind],
    from,
    to,
    fromPort: '',
    toPort: '',
    harness: '',
    connector: '',
    link: '',
    points: [],
    slack: null,
    cut: null,
  };
}
export function isDevice(key: string): key is DeviceKind {
  return Object.hasOwn(deviceKinds, key);
}
export function isLead(key: string): key is LeadKind {
  return Object.hasOwn(leadKinds, key);
}
function text(v: unknown, max = 80, required = false) {
  if (typeof v !== 'string' || v.length > max || /[\p{Cc}]/u.test(v) || (required && !v.trim()))
    throw Error('Check the electronics label or reference.');
  return v;
}
function number(v: unknown, min = 0, max = 100000) {
  if (v === null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    throw Error('Check the electronics values and dimensions.');
  return v;
}
function count(v: unknown) {
  const n = number(v, 1, 10000);
  if (n === null || !Number.isInteger(n)) throw Error('Use a whole number from 1 to 10,000.');
  return n;
}
function location(r: Record<string, unknown>) {
  return {
    x: number(r['x'], -10000, 10000),
    y: number(r['y'], -10000, 10000),
    z: number(r['z'], -10000, 10000),
  };
}
export function validateElectronics(raw: unknown): Electronics {
  const p = record(raw, ['devices', 'leads']);
  const ids = new Set<string>();
  function unique(v: unknown) {
    const id = text(v);
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || ids.has(id))
      throw Error('Invalid or duplicate electronics ID.');
    ids.add(id);
    return id;
  }
  const devices = list(p['devices'], 128).map((v): Device => {
    const r = record(v, [
      'id',
      'kind',
      'label',
      'part',
      'evidence',
      'source',
      'inputV',
      'amps',
      'watts',
      'outputV',
      'limitA',
      'limitW',
      'channels',
      'quantity',
      'length',
      'clearance',
      'x',
      'y',
      'z',
    ]);
    const kind = text(r['kind']);
    if (!isDevice(kind)) throw Error('Unknown device kind.');
    return {
      id: unique(r['id']),
      kind,
      label: text(r['label'], 80, true),
      part: text(r['part'], 900),
      evidence: choice(r['evidence'], ['unknown', 'published', 'measured']),
      source: text(r['source'], 500),
      inputV: number(r['inputV']),
      amps: number(r['amps']),
      watts: number(r['watts']),
      outputV: number(r['outputV']),
      limitA: number(r['limitA']),
      limitW: number(r['limitW']),
      quantity: count(r['quantity']),
      channels: r['channels'] === null ? null : count(r['channels']),
      length: number(r['length']),
      clearance: number(r['clearance']),
      ...location(r),
    };
  });
  const endpoints = new Set(ids);
  function endpoint(v: unknown) {
    const id = text(v);
    if (id && !endpoints.has(id))
      throw Error('Select an existing device or leave the endpoint open.');
    return id;
  }
  const leads = list(p['leads'], 256).map((v): Lead => {
    const usb = !!v && typeof v === 'object' && Object.hasOwn(v, 'usb');
    const harness = !!v && typeof v === 'object' && Object.hasOwn(v, 'switchHarness');
    const r = record(v, [
      'id',
      'kind',
      'label',
      'from',
      'to',
      'fromPort',
      'toPort',
      'harness',
      'connector',
      'link',
      'points',
      'slack',
      'cut',
      ...(usb ? ['usb'] : []),
      ...(harness ? ['switchHarness'] : []),
    ]);
    const kind = text(r['kind']);
    if (!isLead(kind)) throw Error('Unknown connection kind.');
    if ((usb && kind !== 'usb') || (harness && kind !== 'signal'))
      throw Error('Use USB cable details on USB and switch harnesses on Signal.');
    if (
      kind === 'air' &&
      (r['cut'] !== null ||
        r['slack'] !== null ||
        ['link', 'connector', 'harness', 'fromPort', 'toPort'].some((key) => r[key] !== ''))
    )
      throw Error('Airflow paths cannot have wiring or cable details.');
    return {
      id: unique(r['id']),
      kind,
      label: text(r['label'], 80, true),
      from: endpoint(r['from']),
      to: endpoint(r['to']),
      fromPort: text(r['fromPort']),
      toPort: text(r['toPort']),
      harness: text(r['harness']),
      connector: text(r['connector']),
      link: text(r['link'], 900),
      slack: number(r['slack']),
      cut: number(r['cut']),
      ...(usb ? { usb: readCable(r['usb']) } : {}),
      ...(harness ? { switchHarness: readHarness(r['switchHarness']) } : {}),
      points: list(r['points'], 24).map((value) => {
        const q = record(value, ['label', 'x', 'y', 'z']);
        return { label: text(q['label']), ...location(q) };
      }),
    };
  });
  return { devices, leads };
}
