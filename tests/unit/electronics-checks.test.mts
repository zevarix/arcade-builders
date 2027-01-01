import { test } from 'node:test';
import assert from 'node:assert/strict';
import { electronicsChecks, powerSummary } from '../../.build/editor/editor/electronics-checks.mjs';
import {
  newDevice,
  newLead,
  validateElectronics,
  type Device,
  type DeviceKind,
  type Electronics,
  type LeadKind,
} from '../../.build/editor/editor/electronics-model.mjs';

// The values here exercise recorded evidence fields, not specifications for real parts.
function part(kind: DeviceKind, fields: Partial<Device> = {}): Device {
  return { ...newDevice(kind), evidence: 'measured', source: 'Trial sheet', ...fields };
}
function lead(kind: LeadKind, a: Device, b: Device, fromPort = '1') {
  return { ...newLead(kind, a.id, b.id), fromPort, toPort: 'In', connector: 'Pair' };
}
function supplyPlan() {
  const inlet = part('inlet'),
    branch = part('protection'),
    supply = part('supply', { outputV: 5, limitA: 1, limitW: 5 });
  const plan: Electronics = {
    devices: [inlet, branch, supply],
    leads: [lead('power', inlet, branch), lead('power', branch, supply)],
  };
  return { plan, inlet, branch, supply };
}
function summary(p: Electronics, d: Device) {
  const row = powerSummary(p).find((r) => r.device.id === d.id);
  assert.ok(row);
  return row;
}
const messages = (p: Electronics) =>
  electronicsChecks(p)
    .map((f) => f.message)
    .join('\n');

void test('Lighting quantities multiply per-unit demand. Current and watts are independent recorded values', () => {
  const { plan, supply } = supplyPlan();
  const strip = part('strip', { inputV: 5, amps: 0.1, watts: 0.5, quantity: 10, length: 8 });
  plan.devices.push(strip);
  plan.leads.push(lead('power', supply, strip));
  assert.deepEqual(electronicsChecks(validateElectronics(plan)), []);
  assert.deepEqual(summary(plan, supply), {
    device: supply,
    loads: [strip],
    amps: 1,
    watts: 5,
    partialA: false,
    partialW: false,
  });
  strip.amps = null;
  assert.equal(summary(plan, supply).amps, null);
  assert.equal(summary(plan, supply).partialW, false);
  assert.match(messages(plan), /Incomplete A comparison/);
  strip.amps = 0;
  strip.watts = null;
  assert.equal(summary(plan, supply).amps, 0);
  assert.equal(summary(plan, supply).watts, null);
  assert.match(messages(plan), /Incomplete W comparison/);
});

void test('A known lower bound can exceed a limit, but missing sources, incompatible inputs and ambiguous feeds do not enter totals', () => {
  const { plan, supply } = supplyPlan();
  const a = part('load', { inputV: 5, amps: 2, watts: 10 });
  const b = part('load', { inputV: 5, amps: 3, watts: 15, evidence: 'unknown' });
  plan.devices.push(a, b);
  plan.leads.push(lead('power', supply, a), lead('power', supply, b));
  assert.equal(summary(plan, supply).amps, 2);
  assert.match(messages(plan), /At least 2 A exceeds/);
  assert.match(messages(plan), /At least 10 W exceeds/);
  b.evidence = 'published';
  b.source = ' ';
  assert.equal(summary(plan, supply).amps, 2);
  b.source = 'Item record';
  b.inputV = 12;
  assert.equal(summary(plan, supply).amps, 2);
  assert.match(messages(plan), /5 V.*12 V/);
  b.inputV = 5;
  assert.equal(summary(plan, supply).amps, 5);
  plan.leads.push(lead('power', supply, b));
  assert.equal(summary(plan, supply).amps, 2);
  assert.match(messages(plan), /Duplicate Power connection/);
  assert.match(messages(plan), /Multiple Power inputs/);
  supply.quantity = 2;
  assert.equal(summary(plan, supply).amps, null);
  assert.match(messages(plan), /Limits cannot be combined/);
});

void test('Independent rails share only the applicable limits. Do not count ratings, add amperes across voltages or infer converter inputs', () => {
  const { plan, supply } = supplyPlan();
  supply.outputV = null;
  const a = part('rail', { outputV: 5, limitW: 8 }),
    b = part('rail', { outputV: 12, limitA: 2 });
  const low = part('load', { inputV: 5, amps: 1, watts: 5 }),
    high = part('load', { inputV: 12, amps: 1, watts: 12 });
  plan.devices.push(a, b, low, high);
  plan.leads.push(
    lead('power', supply, a),
    lead('power', supply, b),
    lead('power', b, high),
    lead('power', a, low),
  );
  assert.equal(summary(plan, supply).watts, 17);
  assert.equal(summary(plan, supply).amps, null);
  assert.equal(summary(plan, b).amps, 1);
  assert.equal(summary(plan, a).watts, 5);
  assert.match(messages(plan), /17 W exceeds/);
  assert.match(messages(plan), /Incomplete A comparison/);
  supply.outputV = b.outputV = high.inputV = 5;
  assert.equal(summary(plan, supply).amps, 2);
  low.kind = 'supply';
  low.outputV = 10;
  const converted = part('load', { inputV: 10, amps: 0.2, watts: 2 });
  plan.devices.push(converted);
  plan.leads.push(lead('power', low, converted));
  assert.equal(summary(plan, low).watts, 2);
  assert.equal(summary(plan, supply).watts, 17);
  a.inputV = 12;
  assert.equal(summary(plan, supply).watts, 12);
  assert.equal(summary(plan, supply).partialW, true);
});

void test('Missing protection, open endpoints and cycles cannot establish an inlet path', () => {
  const { plan, inlet, supply } = supplyPlan();
  const relay = part('supply');
  plan.devices.push(relay);
  plan.leads = [
    lead('power', inlet, supply),
    lead('power', supply, relay),
    lead('power', relay, supply),
    newLead('power', supply.id),
  ];
  const checks = messages(validateElectronics(plan));
  assert.match(checks, /Unsupported Power path/);
  assert.match(checks, /Missing path from an equipment inlet through a protected branch/);
  assert.match(checks, /Missing endpoint/);
  assert.match(checks, /Power cycle/);
});

void test('One-based channel ranges include all strip segments and stay local to each controller', () => {
  const driver = part('driver', { channels: 8 }),
    spare = part('driver', { channels: 8 });
  const strip = part('strip', { quantity: 2, channels: 3 }),
    button = part('button', { channels: 1 }),
    marquee = part('marquee', { channels: 1 });
  const end = lead('lighting', driver, button, '7');
  const p = {
    devices: [driver, spare, strip, button, marquee],
    leads: [lead('lighting', driver, strip), end, lead('lighting', spare, marquee)],
  };
  assert.doesNotMatch(messages(p), /overlap|exceeds|Duplicate/);
  assert.match(messages(p), /length of each strip segment/);
  end.fromPort = '6';
  assert.match(messages(p), /range overlaps/);
  end.fromPort = '9';
  assert.match(messages(p), /Channel 9 exceeds/);
  end.fromPort = '0';
  assert.match(messages(p), /one-based/);
  end.fromPort = 'aux';
  end.connector = '';
  assert.match(messages(p), /Named output/);
  assert.match(messages(p), /Identify both ports/);
  end.from = '';
  assert.match(messages(p), /Missing path from a light controller/);
});

void test('Check audio channels from source through volume to amplifier, speakers and optional subwoofer', () => {
  const source = part('source', { channels: 2 }),
    volume = part('volume', { channels: 2 }),
    amp = part('amplifier', { channels: 2 });
  const left = part('speaker', { channels: 1 }),
    right = part('speaker', { channels: 1 }),
    sub = part('sub', { channels: 1 });
  const p = {
    devices: [source, volume, amp, left, right],
    leads: [
      lead('audio', source, volume),
      lead('audio', volume, amp),
      lead('audio', amp, left),
      lead('audio', amp, right, '2'),
    ],
  };
  assert.deepEqual(
    electronicsChecks(p).map((f) => f.device),
    [amp.id],
  ); // only the amp lacks power
  p.devices.push(sub);
  p.leads.push(lead('audio', amp, sub, '3'));
  assert.match(messages(p), /require at least 3 channels/);
  p.leads = [lead('audio', source, sub)];
  assert.match(messages(p), /No amplifier/);
  assert.match(messages(p), /Missing path from an audio source/);
});

void test('USB paths distinguish two identically named encoders and detachable plugs, including repeated port names on separate devices', () => {
  const host = part('host'),
    hub = part('hub');
  const a = part('encoder', { part: 'encoder:A' }),
    b = part('encoder', { part: 'encoder:B' });
  const pa = part('plug', { part: 'panel:left' }),
    pb = part('plug', { part: 'panel:right' });
  const second = lead('usb', hub, pb, 'Right');
  const p = {
    devices: [host, hub, a, b, pa, pb],
    leads: [
      lead('usb', hub, pa, 'Left'),
      lead('usb', pa, a),
      lead('usb', pb, b),
      second,
      lead('usb', host, hub),
    ],
  };
  assert.deepEqual(electronicsChecks(validateElectronics(p)), []);
  second.fromPort = ' LEFT ';
  b.part = a.part;
  assert.match(messages(p), /Duplicate USB output LEFT/);
  assert.match(messages(p), /USB attachment is also assigned/);
  second.fromPort = 'Right';
  second.to = '';
  assert.match(messages(p), /Missing path from a USB host/);
  p.leads.push(lead('usb', a, b));
  assert.match(messages(p), /Unsupported USB path/);
});

void test('Bounded reachability finds cycles in a full untrusted hub network independent of insertion order', () => {
  const devices = Array.from({ length: 128 }, () => part('hub'));
  const leads = devices.flatMap((d, i) =>
    [1, 2].map((step) => newLead('usb', d.id, devices[(i + step) % devices.length]?.id)),
  );
  const p = validateElectronics({ devices, leads });
  const before = structuredClone(p);
  assert.match(messages(p), /USB cycle/);
  assert.deepEqual(p, before);
  p.leads.reverse();
  assert.match(messages(p), /USB cycle/);
});

void test('A direct branch load still needs documented input and consumption without inventing branch ratings', () => {
  const inlet = part('inlet');
  const branch = part('protection');
  const display = part('load', { part: 'display' });
  const feed = lead('power', branch, display);
  const p = { devices: [inlet, branch, display], leads: [lead('power', inlet, branch), feed] };
  const notes = () =>
    electronicsChecks(p)
      .filter((f) => f.device === display.id && f.lead === feed.id && f.level === 'unknown')
      .map((f) => f.message)
      .join('\n');
  assert.match(notes(), /input voltage/i);
  assert.match(notes(), /current or power/i);
  display.watts = 0;
  assert.doesNotMatch(notes(), /current or power/i);
  display.inputV = 5;
  assert.doesNotMatch(notes(), /Record the input voltage/);
  assert.equal(powerSummary(p).length, 0);
  assert.equal(branch.outputV, null);
});

void test('Labeled USB ports do not make a display into an encoder or prove a mounted board has an assignment', () => {
  const host = part('host');
  const encoder = part('encoder', { part: 'display' });
  const p = { devices: [host, encoder], leads: [lead('usb', host, encoder)] };
  assert.ok(
    electronicsChecks(p).some(
      (f) =>
        f.device === encoder.id && f.level === 'conflict' && f.message.includes('Wiring encoder'),
    ),
  );
  encoder.part = 'board:physical';
  assert.ok(
    electronicsChecks(p).some(
      (f) =>
        f.device === encoder.id && f.level === 'unknown' && f.message.includes('Wiring encoder'),
    ),
  );
  encoder.part = 'encoder:wiring';
  assert.deepEqual(electronicsChecks(p), []);
});
