import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newCabinet, cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import {
  emptyEquipment,
  newModule,
  equipmentExample,
} from '../../.build/editor/editor/equipment-model.mjs';
import { newAccessory } from '../../.build/editor/editor/accessory-model.mjs';
import { emptyReview, newVent } from '../../.build/editor/editor/review-model.mjs';
import { newDevice, newLead, type Finding } from '../../.build/editor/editor/electronics-model.mjs';
import { routeLength, crosses } from '../../.build/editor/editor/electronics-geometry.mjs';
import {
  attachments,
  routeInfo,
  routeSvg,
  deviceChecks,
} from '../../.build/editor/editor/electronics-routes.mjs';

const point = (x: number, y: number, z: number) => ({ x, y, z });
const body = (x: number, y: number, z: number) => ({
  ...point(x, y, z),
  width: 2,
  height: 2,
  depth: 1,
  tilt: 0,
});
const messages = (items: Finding[]) => items.map((f) => f.message).join(' ');

void test('Cable runs follow three-dimensional anchors without changing the measured cut or Wiring record', async () => {
  const c = structuredClone(await newCabinet(true));
  const board = { ...newModule('computer'), body: body(1, 2, 3) };
  c.equipment = { ...emptyEquipment(), modules: [board] };
  const port = newAccessory('usb');
  Object.assign(port, {
    face: 'back',
    x: 4,
    up: 15,
    inset: 6,
    width: 1,
    height: 1,
    depth: 1,
    projection: 0,
  });
  c.accessories = [port];
  const host = { ...newDevice('host'), part: 'module:' + board.id },
    plug = { ...newDevice('plug'), part: 'accessory:' + port.id };
  const lead = {
    ...newLead('usb', host.id, plug.id),
    points: [{ label: 'Clip A', ...point(4, 6, 3) }],
    harness: 'Player 1',
    slack: 2,
    cut: 18,
    link: 'manual',
  };
  const plan = { devices: [host, plug], leads: [lead] };
  const before = structuredClone(plan);
  const r = routeInfo(c, plan, lead);
  assert.deepEqual(r.points, [point(1, 2, 3), point(4, 6, 3), point(4, 6, 15)]);
  assert.equal(r.distance, 17);
  assert.equal(r.estimate, 19);
  assert.equal(routeLength(c, plan, lead), 19);
  assert.equal(r.remaining, -1);
  assert.match(messages(r.findings), /shorter/);
  board.body.x = 4;
  assert.equal(routeInfo(c, plan, lead).remaining, 0);
  assert.deepEqual(plan, before);
  const saved = await cabinetCodec.serialize({ ...c, schemaVersion: 9, electronics: plan });
  const loaded = await cabinetCodec.parse(saved);
  assert.deepEqual(loaded.electronics, plan);
  assert.equal(routeLength(loaded, plan, lead), 18);
});

void test('An incomplete point, missing housing or partial override never interpolates a route', async () => {
  const c = structuredClone(await newCabinet(true));
  c.equipment = equipmentExample();
  const a = { ...newDevice('load'), part: 'display' },
    b = { ...newDevice('load'), part: 'marquee' };
  const lead = {
    ...newLead('signal', a.id, b.id),
    cut: 1,
    points: [{ label: 'Top clip', x: 19, y: 15, z: null }],
  };
  const plan = { devices: [a, b], leads: [lead] };
  const r = routeInfo(c, plan, lead);
  assert.equal(r.distance, null);
  assert.equal(r.estimate, null);
  assert.match(messages(r.findings), /Top clip/);
  assert.match(routeSvg(c, plan, lead), /Missing positions/);
  lead.points = [];
  const info = routeInfo(c, plan, lead);
  assert.ok(info.distance && info.distance > 10);
  assert.equal(info.estimate, null);
  assert.match(messages(info.findings), /shorter/);
  a.x = 8;
  assert.equal(routeInfo(c, plan, lead).distance, null);
  Object.assign(a, point(8, 10, 49));
  assert.deepEqual(routeInfo(c, plan, lead).points[0], point(8, 10, 49));
  c.equipment.display = null;
  assert.equal(routeInfo(c, plan, lead).distance, null);
  assert.match(messages(deviceChecks(c, plan)), /part is missing/);
  for (const part of ['encoder:a', 'panel:b', 'control:c']) {
    a.part = part;
    assert.deepEqual(routeInfo(c, plan, lead).points[0], point(8, 10, 49));
    assert.doesNotMatch(messages(deviceChecks(c, plan)), /part is missing/);
  }
});

void test('A directed cooling path links a Review pair through actual fan and filter hardware', async () => {
  const c = structuredClone(await newCabinet(true));
  const intake = { ...newVent('intake'), body: body(3, 1, 4), path: 1, clearance: 1 };
  const exhaust = { ...newVent('exhaust'), body: body(3, 21, 4), path: 1, clearance: 1 };
  const fan = { ...newModule('fan'), body: body(3, 5, 4) },
    filter = { ...newModule('filter'), body: body(3, 15, 4) };
  const computer = { ...newModule('computer'), label: 'PC </title><ScRiPt>', body: body(3, 10, 4) };
  c.review = { ...emptyReview(), vents: [intake, exhaust] };
  c.equipment = { ...emptyEquipment(), modules: [fan, filter, computer] };
  assert.equal(attachments(c).length, 5);
  const input = { ...newDevice('vent'), part: 'vent:' + intake.id };
  const output = { ...newDevice('vent'), part: 'vent:' + exhaust.id };
  const blower = { ...newDevice('fan'), part: 'module:' + fan.id };
  const screen = { ...newDevice('filter'), part: 'module:' + filter.id };
  const run = { ...newLead('air', blower.id, screen.id), label: 'Fan & filter', cut: 1, slack: 1 };
  const plan = {
    devices: [input, output, blower, screen],
    leads: [newLead('air', input.id, blower.id), run, newLead('air', screen.id, output.id)],
  };
  const r = routeInfo(c, plan, run);
  assert.equal(r.distance, 10);
  assert.equal(r.estimate, null);
  assert.equal(r.remaining, null);
  assert.equal(routeLength(c, plan, run), null);
  assert.equal(r.hits.size, 1);
  assert.match(messages(r.findings), /PC/);
  assert.doesNotMatch(messages(r.findings), /cut/);
  assert.ok(deviceChecks(c, plan).every((f) => f.level === 'note'));
  const svg = routeSvg(c, plan, run);
  assert.match(svg, /role="img"/);
  assert.match(svg, /Fan &amp; filter/);
  assert.match(svg, /PC &lt;\/title&gt;&lt;ScRiPt&gt;/);
  assert.match(svg, /Dashed boxes/);
  assert.doesNotMatch(svg, /<script\b/i);
  assert.doesNotMatch(svg, /NaN|Infinity/);
  computer.body.x = 10;
  assert.equal(routeInfo(c, plan, run).hits.size, 0);
  const gap = { ...plan, leads: [run] };
  assert.match(messages(deviceChecks(c, gap)), /intake to a Review exhaust/);
  const cycle = {
    ...plan,
    leads: [
      ...plan.leads,
      newLead('air', output.id, input.id),
      newLead('air', blower.id, screen.id),
    ],
  };
  const notes = messages(deviceChecks(c, cycle));
  assert.match(notes, /ends at an intake/);
  assert.match(notes, /starts at an exhaust/);
  assert.match(notes, /Duplicate airflow/);
});

void test('Centerlines check simultaneous X, Y and Z intervals, including grazing contacts', () => {
  const box = { min: point(1, 1, 1), max: point(2, 2, 2) };
  assert.ok(crosses(point(0, 1, 1), point(2, 1, 1), box));
  assert.ok(crosses(point(2, 1, 1), point(0, 1, 1), box));
  assert.ok(crosses(point(1, 1, 1), point(1, 1, 1), box));
  assert.ok(!crosses(point(0, 0, 0), point(7, 1, 1), box));
  assert.ok(!crosses(point(0, 0, 0), point(0, 1, 1), box));
});

void test('Housing clearance stays distinct from a signal route and unknown hardware never passes silently', async () => {
  const c = structuredClone(await newCabinet(true));
  const amp = { ...newModule('audio'), body: body(5, 9, 8) };
  const adj = { ...newModule('power'), body: body(8, 9, 8) };
  c.equipment = { ...emptyEquipment(), modules: [amp, adj] };
  const a = { ...newDevice('amplifier'), part: 'module:' + amp.id, clearance: 1.1 };
  const plan = { devices: [a], leads: [] };
  assert.match(messages(deviceChecks(c, plan)), /clearance overlaps/);
  a.clearance = 1;
  assert.doesNotMatch(messages(deviceChecks(c, plan)), /clearance overlaps/);
  c.equipment.modules.push(newModule('other'));
  assert.match(messages(deviceChecks(c, plan)), /Incomplete cabinet envelopes/);
  const dangling = newLead('audio');
  const free = { devices: [], leads: [dangling] };
  assert.match(messages(routeInfo(c, free, dangling).findings), /Unchecked or partial/);
  assert.match(routeSvg(c, free, dangling), /Add positions/);
});
