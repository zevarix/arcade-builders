import { test } from 'node:test';
import assert from 'node:assert/strict';
import { required } from '../tooling-helpers.mts';
import { autoElectronics } from '../../.build/editor/editor/auto-electronics.mjs';
import { newCabinet, cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import {
  newDevice,
  newLead,
  type Device,
  type DeviceKind,
  type Electronics,
} from '../../.build/editor/editor/electronics-model.mjs';
import {
  draftPlan,
  withElectronics,
  wireFor,
} from '../../.build/editor/editor/electronics-project.mjs';
import { routeInfo } from '../../.build/editor/editor/electronics-routes.mjs';
import { electronicsChecks } from '../../.build/editor/editor/electronics-checks.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { cabinetPanels } from '../../.build/editor/editor/wire-targets.mjs';
import { gpEncoder, newLink } from '../../.build/editor/editor/wire-model.mjs';

function device(kind: DeviceKind, fields: Partial<Device> = {}): Device {
  return { ...newDevice(kind), source: 'Test fixture', evidence: 'measured', ...fields };
}

void test('The two detachable plugs follow resolved slot signals, including boards added after the draft', async () => {
  const c = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const dock = cabinetPanels(c).filter((p) => p.id.startsWith('dock:'));
  assert.equal(dock.length, 2);
  const boards = dock.map(() => gpEncoder());
  const links = dock.map((p, i) => {
    const board = required(boards[i]);
    const target = required(p.targets.find((t) => t.kind === 'signal'));
    return {
      ...newLink(target),
      tag: 'P' + (i + 1),
      board: board.id,
      pin: required(board.terminals[8]).id,
    };
  });
  const wiring = { boards: [...boards].reverse(), links };
  const initial = draftPlan(c);
  const before = structuredClone(initial);
  const { plan, added } = autoElectronics(c, initial, wiring, 2);
  assert.deepEqual(initial, before);
  assert.equal(added.length, 2);
  assert.equal(autoElectronics(c, draftPlan(c, wiring), wiring).added.length, 2);
  for (const [i, p] of dock.entries()) {
    const plug = required(plan.devices.find((d) => d.part === 'panel:' + p.id));
    const lead = required(added.find((l) => l.from === plug.id));
    assert.deepEqual(wireFor(plan, lead.id), { board: required(boards[i]).id });
    assert.equal(lead.kind, 'usb');
    assert.equal(lead.cut, null);
    assert.equal(lead.slack, null);
    assert.equal(lead.fromPort, '');
  }
  const loaded = await cabinetCodec.parse(await cabinetCodec.serialize(withElectronics(c, plan)));
  assert.deepEqual(loaded.electronics, plan);
  assert.deepEqual(autoElectronics(loaded, plan, wiring, 2).plan, plan);
  const cross = { ...wiring, links: links.map((l) => ({ ...l, board: required(boards[0]).id })) };
  assert.equal(autoElectronics(c, initial, cross).added.length, 0);
  assert.equal(autoElectronics(c, initial, { ...wiring, links: [] }).added.length, 0);
  const altered = {
    ...wiring,
    links: links.map((l, i) => ({
      ...l,
      board: required(boards[1 - i]).id,
      pin: required(boards[1 - i]?.terminals[8]).id,
    })),
  };
  const conflict = autoElectronics(c, plan, altered);
  assert.deepEqual(conflict.plan, plan);
  assert.match(conflict.held.join(' '), /existing USB assignment/);

  // Known positions allow routing, but only while the plug still belongs
  // to the same encoder in the current Wiring project.
  const positioned = {
    devices: plan.devices
      .filter((d) => d.kind === 'plug' || d.kind === 'encoder')
      .map((d, i) => ({ ...d, x: 6, y: 4 + i, z: 10 })),
    leads: added,
  };
  assert.equal(autoElectronics(c, positioned, wiring, 2).routed.length, 2);
  const stale = autoElectronics(c, positioned, altered, 2);
  assert.deepEqual(stale.routed, []);
  assert.deepEqual(stale.plan, positioned);
  assert.match(stale.held.join(' '), /existing USB assignment/);
});

void test('Documented light and audio spans reserve contiguous channels, respect named outputs and stay independent of power', async () => {
  const c = await newCabinet(true);
  const driver = device('driver', { channels: 7 });
  const strip = device('strip', { channels: 3, quantity: 2 });
  const button = device('button', { channels: 1 });
  const marquee = device('marquee', { channels: 1 });
  const source = device('source', { channels: 2 });
  const volume = device('volume', { channels: 2 });
  const amplifier = device('amplifier', { channels: 2 });
  const left = device('speaker', { channels: 1 });
  const sub = device('sub', { channels: 1 });
  const devices = [driver, strip, button, marquee, source, volume, amplifier, left, sub];
  const result = autoElectronics(c, { devices, leads: [] });
  assert.deepEqual(
    result.added.map((l) => [l.from, l.to, l.fromPort]),
    [
      [driver.id, strip.id, '1'],
      [driver.id, button.id, '7'],
      [source.id, volume.id, '1'],
      [volume.id, amplifier.id, '1'],
      [amplifier.id, left.id, '1'],
      [amplifier.id, sub.id, '2'],
    ],
  );
  assert.ok(!electronicsChecks(result.plan).some((f) => f.level === 'conflict'));
  assert.match(result.held.join(' '), /free numeric output/);
  const fixed = { ...newLead('lighting', driver.id, strip.id), fromPort: 'RGB' };
  assert.deepEqual(
    autoElectronics(c, { devices: [driver, strip, button], leads: [fixed] }).plan.leads,
    [fixed],
  );
  assert.equal(
    autoElectronics(c, { devices: [driver, { ...button, evidence: 'unknown' }], leads: [] }).added
      .length,
    0,
  );
});

void test('Power proposals compare documented voltages and all load limits without adding mains branches', async () => {
  const c = await newCabinet(true);
  const supply = device('supply', { outputV: 12, limitA: 2, limitW: 12 });
  const rail = device('rail', { inputV: 12, outputV: 12, limitA: 2 });
  const fan = device('fan', { inputV: 12, amps: 0.5, watts: 6 });
  const light = device('button', { inputV: 12, quantity: 2, amps: 0.25, watts: 3 });
  const branch = newLead('power', supply.id, rail.id);
  const plan = {
    devices: [
      supply,
      rail,
      fan,
      light,
      { ...fan, id: 'over' },
      device('protection'),
      device('inlet'),
    ],
    leads: [branch],
  };
  const result = autoElectronics(c, plan);
  assert.deepEqual(
    result.added.map((l) => [l.kind, l.from, l.to]),
    [
      ['power', rail.id, fan.id],
      ['power', rail.id, light.id],
    ],
  );
  assert.match(result.held.join(' '), /limits/);
  assert.deepEqual(autoElectronics(c, result.plan).plan, result.plan);
  for (const change of [{ inputV: 5 }, { watts: null }, { source: '' }, { amps: 4 }]) {
    assert.equal(
      autoElectronics(c, { devices: [supply, { ...fan, ...change }], leads: [] }).added.length,
      0,
    );
  }
  assert.equal(
    autoElectronics(c, {
      devices: [
        { ...supply, outputV: 120 },
        { ...fan, inputV: 120 },
      ],
      leads: [],
    }).added.length,
    0,
  );
  assert.equal(
    autoElectronics(c, { devices: [supply, { ...supply, id: 'other' }, fan], leads: [] }).added
      .length,
    0,
  );
});

void test('A gap before overlapping channels cannot be assigned until the overlap is resolved', async () => {
  const c = await newCabinet(true);
  const source = device('source', { channels: 12 });
  const first = device('volume', { channels: 2 });
  const second = device('volume', { channels: 2 });
  const third = device('volume', { channels: 1 });
  const devices = [source, first, second, third];
  const leads = [
    { ...newLead('audio', source.id, first.id), fromPort: '5' },
    { ...newLead('audio', source.id, second.id), fromPort: '6' },
  ];
  const held = autoElectronics(c, { devices, leads });
  assert.equal(held.added.length, 0);
  assert.match(held.held.join(' '), /free numeric output/);
  required(leads[1]).fromPort = '7';
  const repaired = autoElectronics(c, { devices, leads });
  assert.deepEqual(
    repaired.added.map((l) => [l.to, l.fromPort]),
    [[third.id, '1']],
  );
});

void test('A rail needs a resolved supply before adding loads or estimating a branch cable', async () => {
  const c = await newCabinet(true);
  const supply = device('supply', { outputV: 12, limitA: 10, part: 'accessory:missing' });
  const rail = device('rail', { outputV: 12, limitA: 2, x: 6, y: 5, z: 12 });
  const fan = device('fan', { inputV: 12, amps: 0.5, x: 6, y: 9, z: 12 });
  const feed = newLead('power', supply.id, rail.id);
  for (const plan of [
    { devices: [rail, fan], leads: [] },
    { devices: [supply, rail, fan], leads: [feed] },
  ]) {
    const check = autoElectronics(c, plan, undefined, 2);
    assert.deepEqual(check.added, []);
    assert.match(check.held.join(' '), /supply/);
    const existing = { ...plan, leads: [...plan.leads, newLead('power', rail.id, fan.id)] };
    assert.deepEqual(autoElectronics(c, existing, undefined, 2).routed, []);
  }
  supply.part = '';
  const ready = autoElectronics(c, { devices: [supply, rail, fan], leads: [feed] }, undefined, 2);
  assert.equal(ready.added[0]?.slack, 2);
});

void test('Routing detours around a cross rail and preserves every measured cut, waypoint and explicit zero loop', async () => {
  const c = {
    ...(await newCabinet(true)),
    rails: [{ label: 'Brace', y: 8, z: 9, depth: 2, height: 2 }],
  };
  const host = device('host', { x: 6, y: 2, z: 10 });
  const hub = device('hub', { x: 6, y: 16, z: 10 });
  const connection = newLead('usb', host.id, hub.id);
  const initial = { devices: [host, hub], leads: [connection] };
  assert.equal(routeInfo(c, initial, connection).hits.size, 1);
  const result = autoElectronics(c, initial, undefined, 2);
  const route = required(result.routed[0]);
  const r = routeInfo(c, result.plan, route);
  assert.equal(r.hits.size, 0);
  assert.equal(route.points.length, 2);
  assert.ok(required(r.distance) > 14);
  assert.equal(r.estimate, required(r.distance) + 2);
  assert.equal(route.cut, null);
  assert.deepEqual(autoElectronics(c, result.plan, undefined, 5).plan, result.plan);
  assert.deepEqual(initial.leads[0]?.points, []);
  for (const change of [
    { cut: 4 },
    { slack: 0 },
    { points: [{ label: 'Clip', x: 6, y: 3, z: 5 }] },
  ]) {
    const fixed = { ...initial, leads: [{ ...connection, ...change }] };
    assert.deepEqual(autoElectronics(c, fixed, undefined, 5).plan, fixed);
  }
  const stuck = { ...initial, devices: [host, { ...hub, y: 9 }] };
  const blocked = autoElectronics(c, stuck, undefined, 2);
  assert.deepEqual(blocked.plan, stuck);
  assert.match(blocked.held.join(' '), /Brace/);
  assert.throws(() => autoElectronics(c, initial, undefined, -1), /service loop/);
  assert.throws(() => autoElectronics(c, initial, undefined, NaN), /service loop/);
});

void test('Every preset retains its draft, accepts a proposed USB peripheral once and round-trips without guessed measurements', async () => {
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const c = await buildLegend(legend);
    const plan: Electronics = draftPlan(c);
    const peripheral = device('usb');
    plan.devices.push(peripheral);
    const before = structuredClone(plan);
    const trial = autoElectronics(c, plan, undefined, 2);
    assert.deepEqual(plan, before, legend.id);
    const usb = required(
      trial.added.find((l) => l.to === peripheral.id),
      legend.id,
    );
    assert.equal(usb.kind, 'usb');
    assert.equal(usb.cut, null);
    assert.equal(usb.slack, null);
    assert.equal(routeInfo(c, trial.plan, usb).estimate, null);
    assert.deepEqual(trial.plan.leads.slice(0, before.leads.length), before.leads, legend.id);
    const loaded = await cabinetCodec.parse(
      await cabinetCodec.serialize(withElectronics(c, trial.plan)),
    );
    assert.deepEqual(loaded.electronics, trial.plan, legend.id);
    assert.deepEqual(autoElectronics(loaded, trial.plan, undefined, 2).plan, trial.plan, legend.id);
  }
});

void test('Proposals hold blocked paths, open outputs and cycles instead of introducing conflicts', async () => {
  const c = {
    ...(await newCabinet(true)),
    rails: [{ label: 'Brace', y: 8, z: 9, depth: 2, height: 2 }],
  };
  const host = device('host', { x: 6, y: 2, z: 10 });
  const hub = device('hub', { x: 6, y: 9, z: 10 });
  const blocked = autoElectronics(c, { devices: [host, hub], leads: [] }, undefined, 2);
  assert.equal(blocked.added.length, 0);
  assert.match(blocked.held.join(' '), /Brace/);
  const partial = autoElectronics(c, {
    devices: [host, { ...hub, y: 4 }],
    leads: [newLead('usb', host.id)],
  });
  assert.equal(partial.added.length, 0);
  assert.match(partial.held.join(' '), /open connection/);
  const amplifier = device('amplifier', { channels: 2 });
  const volume = device('volume', { channels: 2 });
  const manual = newLead('audio', amplifier.id, volume.id);
  const feedback = autoElectronics(c, { devices: [amplifier, volume], leads: [manual] });
  assert.equal(feedback.added.length, 0);
  assert.match(feedback.held.join(' '), /cycle/);
});
