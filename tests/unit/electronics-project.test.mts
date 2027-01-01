import assert from 'node:assert/strict';
import { required } from '../tooling-helpers.mts';
import { test } from 'node:test';
import {
  newCabinet,
  validateCabinet,
  cabinetCodec,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { template } from '../../.build/editor/editor/construction-model.mjs';
import { newModule, emptyEquipment } from '../../.build/editor/editor/equipment-model.mjs';
import { newAccessory } from '../../.build/editor/editor/accessory-model.mjs';
import { newVent, emptyReview } from '../../.build/editor/editor/review-model.mjs';
import { newEncoder, newLink, validateWiring } from '../../.build/editor/editor/wire-model.mjs';
import { cabinetPanels } from '../../.build/editor/editor/wire-targets.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import {
  emptyElectronics,
  newDevice,
  newLead,
  validateElectronics,
} from '../../.build/editor/editor/electronics-model.mjs';
import {
  connected,
  draftPlan,
  focusFor,
  inspectElectronics,
  references,
  removeRecord,
  replaceRecord,
  wireFor,
  withElectronics,
} from '../../.build/editor/editor/electronics-project.mjs';

void test('Adding and removing electronics preserves the exact earlier cabinet with or without construction data', async () => {
  const plain = await newCabinet(true);
  const built = await validateCabinet({
    ...plain,
    schemaVersion: 8,
    construction: { operations: [template('left', 'dado')], stock: { base: 0.625 } },
  });
  for (const before of [plain, built]) {
    const original = await cabinetCodec.serialize(before);
    const device = newDevice('supply');
    const inserted = replaceRecord(emptyElectronics(), device);
    const revised = replaceRecord(inserted, { ...device, label: 'Lighting supply', outputV: 5 });
    assert.equal(inserted.devices[0]?.label, 'Supply');
    assert.equal(revised.devices.length, 1);
    const withPlan = withElectronics(before, revised);
    assert.equal(withPlan.schemaVersion, 9);
    assert.deepEqual(withPlan.construction, before.construction);
    const saved = await cabinetCodec.parse(await cabinetCodec.serialize(withPlan));
    assert.deepEqual(saved, withPlan);
    assert.ok(Object.isFrozen(saved.electronics?.devices));
    await assert.rejects(validateCabinet({ ...withPlan, schemaVersion: before.schemaVersion }));
    await assert.rejects(validateCabinet({ ...before, schemaVersion: 9 }));
    const empty = removeRecord(revised, device.id);
    const after = withElectronics(saved, empty);
    assert.equal(await cabinetCodec.serialize(after), original);
    assert.equal(await cabinetCodec.serialize(before), original);
  }
});

void test('Electronics imports enforce exact bounded records, including endpoints and waypoint coordinates', () => {
  const lamp = newDevice('strip'),
    lead = newLead('lighting', '', lamp.id);
  const ok = { devices: [lamp], leads: [lead] };
  assert.deepEqual(validateElectronics(ok), ok);
  for (const bad of [
    { id: '' },
    { kind: 'constructor' },
    { evidence: 'approved' },
    { source: 'A\nB' },
    { quantity: 0 },
    { quantity: 1.2 },
    { channels: -1 },
    { limitA: Infinity },
    { amps: NaN },
    { inputV: '12' },
    { clearance: -1 },
    { part: 'a'.repeat(901) },
    { unknown: true },
    { x: 10001 },
    { label: '   ' },
  ])
    assert.throws(() => validateElectronics({ ...ok, devices: [{ ...lamp, ...bad }] }));
  const point = { x: null, y: 0, z: 1, label: 'Clip' };
  for (const bad of [
    { id: lamp.id },
    { from: lead.id },
    { to: 'deleted' },
    { kind: 'other' },
    { cut: -1 },
    { kind: 'air', link: 'wire-1' },
    { kind: 'air', cut: 20 },
    { slack: false },
    { points: [{ ...point, z: NaN }] },
    { points: [{ ...point, unit: 'feet' }] },
    { points: Array.from({ length: 25 }, () => point) },
  ])
    assert.throws(() => validateElectronics({ ...ok, leads: [{ ...lead, ...bad }] }));
  assert.throws(() => validateElectronics({ ...ok, devices: [lamp, lamp] }));
  assert.throws(() => validateElectronics({ ...ok, leads: [lead, lead] }));
  assert.throws(() =>
    validateElectronics({ ...ok, devices: Array.from({ length: 129 }, () => newDevice('load')) }),
  );
  assert.throws(() =>
    validateElectronics({ ...ok, leads: Array.from({ length: 257 }, () => newLead('air')) }),
  );
  assert.throws(() => validateElectronics({ ...ok, version: 1 }));
});

void test('Suggested wiring follows the installed equipment, handles long labels and leaves ratings unknown', async () => {
  const equipment = emptyEquipment();
  const computer = { ...newModule('computer'), label: 'Host '.repeat(24) };
  const supply = { ...newModule('power'), label: 'PSU'.repeat(40) };
  const strip = { ...newAccessory('strip'), stripLength: 12.5 };
  const vent = newVent('intake'),
    blocked = newVent('exclusion');
  const c = await validateCabinet({
    ...(await newCabinet(true)),
    schemaVersion: 6,
    equipment: { ...equipment, modules: [computer, supply] },
    review: { ...emptyReview(), vents: [vent, blocked] },
    accessories: [strip],
  });
  const plan = draftPlan(c);
  assert.equal(plan.devices.find((d) => d.kind === 'supply')?.part, 'module:' + supply.id);
  assert.equal(plan.devices.find((d) => d.kind === 'host')?.part, 'module:' + computer.id);
  assert.equal(plan.devices.find((d) => d.part === 'accessory:' + strip.id)?.length, 12.5);
  assert.deepEqual(
    plan.devices.filter((d) => d.kind === 'vent').map((d) => d.part),
    ['vent:' + vent.id],
  );
  assert.ok(
    plan.devices.every(
      (d) =>
        d.label.length <= 80 &&
        d.evidence === 'unknown' &&
        d.amps === null &&
        d.inputV === null &&
        d.limitW === null,
    ),
  );
  assert.ok(plan.leads.every((l) => !l.link && !l.fromPort && !l.toPort && l.cut === null));
  assert.equal(c.electronics, undefined);
});

void test('Each Legend retains its panel and shell when saving a suggested topology', async () => {
  for (const legend of legends) {
    const original = await buildLegend(legend);
    const plan = draftPlan(original);
    const result = await cabinetCodec.parse(
      await cabinetCodec.serialize(withElectronics(original, plan)),
    );
    assert.deepEqual(result.electronics, plan, legend.id);
    assert.deepEqual(result.shell, original.shell, legend.id);
    assert.deepEqual(cabinetPanels(result), cabinetPanels(original), legend.id);
    assert.deepEqual(
      withElectronics(result, emptyElectronics()),
      await validateCabinet(original),
      legend.id,
    );
  }
});

void test('Tracing a selected branch follows predecessors and descendants without crossing to siblings or looping', () => {
  const a = newDevice('host'),
    hub = newDevice('hub'),
    one = newDevice('plug'),
    two = newDevice('plug'),
    end = newDevice('encoder');
  const feed = newLead('usb', a.id, hub.id);
  const first = newLead('usb', hub.id, one.id),
    second = newLead('usb', hub.id, two.id),
    plug = newLead('usb', two.id, end.id);
  const plan = { devices: [a, hub, one, two, end], leads: [feed, first, second, plug] };
  const expected = new Set([feed.id, a.id, hub.id, second.id, two.id, plug.id, end.id]);
  assert.deepEqual(connected(plan, second.id), expected);
  assert.deepEqual(connected(plan, two.id), expected);
  assert.throws(() => removeRecord(plan, hub.id), /attached/);
  const pruned = removeRecord(removeRecord(plan, first.id), one.id);
  assert.equal(pruned.devices.length, 4);
  assert.equal(plan.leads.length, 4);
  const loop = newLead('usb', end.id, hub.id);
  const cyclic = replaceRecord(plan, loop);
  const traced = connected(cyclic, hub.id);
  assert.equal(traced.size, cyclic.devices.length + cyclic.leads.length);
});

void test('Detachable plugs never infer board assignments by order. Bidirectional tracing respects exact links and stale references.', async () => {
  const legend = legends.find((l) => l.id === 'dock-32');
  assert.ok(legend);
  const c = await buildLegend(legend);
  const boards = [newEncoder(), newEncoder()];
  const panels = cabinetPanels(c).filter((p) => p.id.startsWith('dock:'));
  assert.equal(panels.length, 2);
  const b = boards[0],
    target = panels[1]?.targets.find((t) => t.kind === 'signal'),
    pin = b?.terminals[0];
  assert.ok(b && target && pin);
  const link = {
    ...newLink(target),
    board: b.id,
    pin: pin.id,
    tag: 'P2 alternate',
    action: 'Test switch',
  };
  const wiring = validateWiring({ boards, links: [link] });
  const before = structuredClone(wiring);
  const plan = draftPlan(c, wiring);
  const plugs = plan.devices.filter((d) => d.kind === 'plug');
  assert.deepEqual(
    plugs.map((p) => p.part),
    panels.map((p) => 'panel:' + p.id),
  );
  const encoders = plan.devices.filter((d) => d.kind === 'encoder');
  assert.equal(encoders.length, 2);
  assert.ok(encoders.every((d) => !plan.leads.some((l) => l.from === d.id || l.to === d.id)));
  const encoder = encoders.find((d) => d.part === 'encoder:' + b.id);
  assert.ok(encoder);
  const button = { ...newDevice('button'), part: 'control:' + target.id };
  const signal = newLead('signal', encoder.id, button.id);
  plan.devices.push(button);
  plan.leads.push(signal);
  assert.deepEqual(wireFor(plan, signal.id), { target: target.id });
  signal.link = link.id;
  const refs = references(c, wiring);
  assert.ok(refs.parts.has(button.part));
  assert.match(refs.links.get(link.id) ?? '', /P2 alternate/);
  assert.deepEqual(wireFor(plan, signal.id), { link: link.id });
  assert.equal(focusFor(plan, { target: target.id, link: link.id, board: b.id }), signal.id);
  assert.equal(focusFor(plan, { board: b.id }), encoder.id);
  assert.equal(focusFor(plan, { target: target.id }), button.id);
  const findings = inspectElectronics(c, plan, wiring);
  assert.ok(
    !findings.some((f) => f.lead === signal.id && /differs|Verify the project/.test(f.message)),
  );
  const other = encoders.find((d) => d.id !== encoder.id);
  assert.ok(other);
  const duplicate = { ...newLead('signal', button.id, other.id), link: link.id };
  const issues = inspectElectronics(c, replaceRecord(plan, duplicate), wiring);
  assert.ok(issues.some((f) => f.lead === duplicate.id && f.message.includes('already assigned')));
  assert.ok(issues.some((f) => f.lead === duplicate.id && f.message.includes('differs')));
  assert.ok(
    inspectElectronics(c, plan).some(
      (f) =>
        f.lead === signal.id && f.level === 'unknown' && f.message.includes('Verify the project'),
    ),
  );
  assert.deepEqual(wiring, before);
});

void test('A common return resolves its final terminal and rejects a broken, cross-board or cyclic chain', async () => {
  const c = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const contacts = required(cabinetPanels(c)[0]).targets.filter((t) => t.kind === 'ground');
  const b = { ...newEncoder(), common: true },
    pin = required(b.terminals[1]);
  const direct = { ...newLink(required(contacts[0])), board: b.id, pin: pin.id };
  const chained = { ...newLink(required(contacts[1])), board: b.id, via: direct.id };
  const resolved = () =>
    references(c, { boards: [b], links: [direct, chained] }).resolved.has(chained.id);
  assert.equal(resolved(), true);
  direct.board = 'different';
  assert.equal(resolved(), false);
  direct.board = b.id;
  direct.pin = '';
  assert.equal(resolved(), false);
  direct.via = chained.id;
  assert.equal(resolved(), false);
});
