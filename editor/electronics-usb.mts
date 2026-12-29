import { record } from './enclosure-input.mjs';
import type { Device, Finding, Lead } from './electronics-model.mjs';

export const paths = {
  unknown: 'Unknown path',
  direct: 'Direct host to device',
  hub: 'Hub connection',
  detachable: 'Detachable plug',
  panel: 'Panel passthrough',
  adapter: 'Adapter',
  extension: 'Extension',
};
export const ends = {
  unknown: 'Unknown end',
  aPlug: 'USB-A plug',
  aSocket: 'USB-A socket',
  bPlug: 'USB-B plug',
  bSocket: 'USB-B socket',
  miniPlug: 'Mini-B plug',
  miniSocket: 'Mini-B socket',
  microPlug: 'Micro-B plug',
  microSocket: 'Micro-B socket',
  cPlug: 'USB-C plug',
  cSocket: 'USB-C socket',
  fixed: 'Captive cable',
  other: 'Other · see Connector',
};
export const dataModes = {
  unknown: 'Data unknown',
  data: 'Data capable',
  power: 'Power only',
};
export const relief = {
  unknown: 'Unknown',
  both: 'Both ends',
  from: 'From end only',
  to: 'To end only',
  none: 'None',
};
export const harnesses = {
  unknown: 'Unknown harness',
  individual: 'Individual switch leads',
  pair: '2-pin switch plug',
  joystick: '5-pin joystick plug',
  loom: 'Multi-pin loom',
  other: 'Other · see Connector',
};
export const returns = {
  unknown: 'Returns unknown',
  individual: 'Individual returns',
  common: 'Shared return',
  chain: 'Daisy-chain return',
};
export interface UsbCable {
  path: keyof typeof paths;
  fromEnd: keyof typeof ends;
  toEnd: keyof typeof ends;
  data: keyof typeof dataModes;
  relief: keyof typeof relief;
}
export interface SwitchHarness {
  style: keyof typeof harnesses;
  returns: keyof typeof returns;
}
export const blankCable: UsbCable = {
  path: 'unknown',
  fromEnd: 'unknown',
  toEnd: 'unknown',
  data: 'unknown',
  relief: 'unknown',
};
export const blankHarness: SwitchHarness = { style: 'unknown', returns: 'unknown' };
export function option<K extends string>(choices: Record<K, string>, value: unknown): K {
  if (typeof value === 'string' && hasKey(choices, value)) return value;
  throw Error('Unknown USB cable or switch harness option.');
}
function hasKey<K extends string>(choices: Record<K, string>, value: string): value is K {
  return Object.hasOwn(choices, value);
}
export function readCable(value: unknown): UsbCable {
  const r = record(value, Object.keys(blankCable));
  return {
    path: option(paths, r['path']),
    fromEnd: option(ends, r['fromEnd']),
    toEnd: option(ends, r['toEnd']),
    data: option(dataModes, r['data']),
    relief: option(relief, r['relief']),
  };
}
export function readHarness(value: unknown): SwitchHarness {
  const r = record(value, Object.keys(blankHarness));
  return { style: option(harnesses, r['style']), returns: option(returns, r['returns']) };
}
export function cableText(l: Lead) {
  if (l.kind === 'usb') {
    if (!l.usb) return 'USB path, ends, data and strain relief unknown';
    const u = l.usb;
    return [
      paths[u.path],
      ends[u.fromEnd] + ' → ' + ends[u.toEnd],
      dataModes[u.data],
      'Strain relief · ' + relief[u.relief],
    ].join(' · ');
  }
  if (l.kind === 'signal') {
    const h = l.switchHarness ?? blankHarness;
    return 'Switch harness · ' + harnesses[h.style] + ' · ' + returns[h.returns];
  }
  return '';
}
export function cableChecks(l: Lead, a?: Device, b?: Device): Finding[] {
  const findings: Finding[] = [];
  const flag = (level: Finding['level'], message: string) =>
    findings.push({
      level,
      lead: l.id,
      ...(b ? { device: b.id } : {}),
      message: l.label + ' · ' + message,
    });
  if (l.kind === 'usb') {
    const u = l.usb ?? blankCable;
    if (l.link)
      flag(
        'conflict',
        'A USB cable cannot also be a Wiring terminal lead. Use a separate Signal connection.',
      );
    if (u.data === 'power')
      flag('conflict', 'Power only cannot carry USB data. Check the cable before connecting.');
    if (
      u.data === 'unknown' ||
      u.path === 'unknown' ||
      u.fromEnd === 'unknown' ||
      u.toEnd === 'unknown'
    )
      flag('unknown', 'Identify the USB path, both cable ends and data capability.');
    if (u.relief !== 'both')
      flag('unknown', 'Check strain relief at both ends, including during removal.');
    const roles = [a?.kind, b?.kind];
    if (
      a &&
      b &&
      ((u.path === 'direct' && (a.kind !== 'host' || (b.kind !== 'encoder' && b.kind !== 'usb'))) ||
        (u.path === 'hub' && !roles.includes('hub')) ||
        ((u.path === 'panel' || u.path === 'detachable') && !roles.includes('plug')))
    )
      flag(
        'conflict',
        'USB path differs from the selected devices. Use a separate connection for each hop.',
      );
  }
  if (l.switchHarness) {
    const h = l.switchHarness;
    if (h.style === 'unknown' || h.returns === 'unknown' || !l.connector.trim())
      flag('unknown', 'Record the switch harness, return arrangement and connector.');
    if ([a?.kind, b?.kind].some((k) => k === 'host' || k === 'hub' || k === 'usb'))
      flag(
        'conflict',
        'Check the switch harness endpoints. Record external USB cables separately.',
      );
  }
  return findings;
}
