import assert from 'node:assert/strict';
import { newModule, emptyEquipment } from '../../.build/editor/editor/equipment-model.mjs';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import {
  emptyArtwork,
  type ArtProject,
  references,
  validateProject,
} from '../../.build/editor/editor/art-model.mjs';
import { buildArtArchive, openArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import {
  emptyBudget,
  estimate,
  updateLine,
  redactBudget,
} from '../../.build/editor/editor/cost-model.mjs';
import {
  newDevice,
  newLead,
  emptyElectronics,
} from '../../.build/editor/editor/electronics-model.mjs';
import {
  newLink,
  wirePanels,
  gpEncoder,
  type Link,
} from '../../.build/editor/editor/wire-model.mjs';
import { required } from '../tooling-helpers.mts';

async function cabinet() {
  const electronics = emptyElectronics();
  const c = { ...(await newCabinet(true)), schemaVersion: 9 as const, electronics };
  const p: ArtProject = {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet: c,
  };
  return { p, electronics };
}
function priced(p: ArtProject) {
  return estimate(p.budget ?? emptyBudget(), costItems(p, 'combined'), costRevision(p));
}
function line(p: ArtProject, id: string) {
  return required(
    priced(p).lines.find((row) => row.id === id),
    id,
  );
}

void test('Equipment roles reuse an owned accessory and a stable quote across project ZIP and quantity edits', async () => {
  const { p, electronics } = await cabinet();
  const c = required(p.cabinet);
  const supply = { ...examplePart(c, 'supply'), owned: true };
  c.accessories = [supply];
  const part = 'accessory:' + supply.id;
  p.budget = updateLine(emptyBudget(), line(p, part), { price: 27, notes: 'My receipt' });
  const light = { ...newDevice('strip'), label: 'Underside', quantity: 3, length: 18 };
  const speaker = { ...newDevice('speaker'), quantity: 2 };
  const amp = { ...newDevice('amplifier'), label: 'Cabinet audio' };
  electronics.devices.push(
    { ...newDevice('supply'), part },
    { ...newDevice('load'), part },
    newDevice('rail'),
    light,
    speaker,
    amp,
  );
  const audio = 'electronics:device:' + speaker.id;
  const total = line(p, part);
  assert.deepEqual(
    [total.quantity, total.owned, total.cash, total.value, total.stale],
    [1, 1, 0, 27, false],
  );
  assert.equal(line(p, 'electronics:device:' + light.id).quantity, 4.5);
  assert.equal(
    costItems(p, 'cabinet').filter((i) => i.id.startsWith('electronics:device:')).length,
    3,
  );
  assert.ok(!costItems(p, 'controller').some((i) => i.id.startsWith('electronics:device:')));
  p.budget = updateLine(p.budget, line(p, audio), { price: 11, owned: 1 });
  speaker.quantity = 3;
  speaker.label = 'Main speakers';
  electronics.devices.reverse();
  const zip = await buildArtArchive(p, references(p), new ArtSources());
  const restored = await openArtArchive(zip, validateProject, references, new ArtSources());
  assert.deepEqual(restored.cabinet?.electronics, electronics);
  assert.deepEqual(restored.budget, p.budget);
  const quoted = line(restored, audio);
  assert.deepEqual(
    [quoted.price, quoted.owned, quoted.quantity, quoted.cash, quoted.stale],
    [11, 1, 3, 22, true],
  );
  assert.equal(line(restored, part).notes, 'My receipt');
  assert.doesNotMatch(
    JSON.stringify(redactBudget(required(restored.budget))),
    /My receipt|"price":/,
  );
});

void test('One connector per named harness and cable family totals use measured cuts or routes with explicit slack', async () => {
  const { p, electronics } = await cabinet();
  const source = { ...newDevice('source'), x: 0, y: 0, z: 0 };
  const amp = { ...newDevice('amplifier'), x: 3, y: 4, z: 0 };
  const light = newDevice('strip');
  const speaker = newDevice('speaker');
  const other = newDevice('speaker');
  const route = {
    ...newLead('audio', source.id, amp.id),
    slack: 7,
    harness: 'Audio',
    connector: 'Mini',
  };
  const cut = {
    ...newLead('audio', amp.id, speaker.id),
    cut: 24,
    harness: 'Audio',
    connector: 'Mini',
  };
  const power = { ...newLead('power'), cut: 12, harness: 'Audio', connector: 'Mini' };
  const separate = {
    ...newLead('audio', amp.id, other.id),
    cut: 24,
    harness: 'Second',
    connector: 'Mini',
  };
  const air = { ...newLead('air'), cut: 200, connector: 'Ignored' };
  electronics.devices.push(source, amp, speaker, other, light);
  electronics.leads.push(route, cut, power, separate, air);
  const cable = 'electronics:cable:group:audio:Audio';
  assert.equal(line(p, cable).quantity, 3);
  assert.equal(line(p, 'electronics:cable:group:power:Audio').quantity, 1);
  assert.equal(line(p, 'electronics:connector:Mini').quantity, 2);
  assert.ok(!priced(p).lines.some((l) => l.name.includes('Ignored')));
  assert.equal(line(p, 'electronics:device:' + light.id).quantity, null);
  assert.equal(priced(p).lines.filter((l) => l.name === 'Speaker').length, 2);
  p.budget = updateLine(emptyBudget(), line(p, cable), { price: 6, owned: 1 });
  electronics.leads.reverse();
  assert.equal(line(p, cable).cash, 12);
  electronics.leads = electronics.leads.map((l) => (l === route ? { ...route, slack: null } : l));
  assert.equal(line(p, cable).quantity, null);
  assert.equal(line(p, cable).cash, null);
  assert.equal(line(p, cable).owned, 1);
  assert.equal(line(p, cable).price, 6);
});

void test('Electronics and Wiring share the same mapped lead and encoder without overwriting manual measurements', async () => {
  const { p, electronics } = await cabinet();
  const board = gpEncoder();
  const link: Link = {
    ...newLink(required(wirePanels(p)[0]?.targets[0])),
    board: board.id,
    pin: required(board.terminals[3]).id,
    plug: 'Detachable',
    length: 10,
    slack: 2,
  };
  p.wiring = { boards: [board], links: [link] };
  const quoted = updateLine(emptyBudget(), line(p, 'wiring:wire'), { price: 4, owned: 1 });
  const encoder = { ...newDevice('encoder'), part: 'encoder:' + board.id, x: 0, y: 0, z: 0 };
  const endpoint = { ...newDevice('button'), part: 'control:' + link.target, x: 3, y: 4, z: 0 };
  const lead = { ...newLead('signal', encoder.id, endpoint.id), link: link.id, slack: 1 };
  electronics.devices.push(encoder, endpoint);
  electronics.leads.push(lead);
  p.budget = quoted;
  const wire = () => line(p, 'wiring:wire');
  assert.deepEqual([wire().quantity, wire().price, wire().cash], [1, 4, 0]);
  assert.equal(priced(p).lines.filter((l) => l.id.startsWith('wiring:board:')).length, 1);
  assert.equal(priced(p).lines.filter((l) => l.id.startsWith('electronics:device:')).length, 1);
  assert.equal(line(p, 'electronics:connector:Detachable').quantity, 1);
  assert.ok(!priced(p).lines.some((l) => l.id.startsWith('electronics:cable:')));
  assert.ok(!costItems(p, 'cabinet').some((l) => l.id === 'electronics:connector:Detachable'));
  link.length = null;
  assert.equal(wire().quantity, 0.5);
  lead.cut = 24;
  assert.deepEqual(
    [wire().quantity, wire().owned, wire().price, wire().cash, wire().stale],
    [2, 1, 4, 4, true],
  );
  assert.deepEqual([link.length, link.slack], [null, 2]);
  electronics.leads.push({ ...lead, id: 'duplicate' });
  assert.equal(wire().quantity, null);
  assert.equal(line(p, 'electronics:connector:Detachable').quantity, 1);
});

void test('A host attached to a computer with individual PC parts keeps only the detailed rows', async () => {
  const { p, electronics } = await cabinet();
  const c = required(p.cabinet);
  const host = { ...newModule('computer'), label: 'Tower PC' };
  c.equipment = { ...emptyEquipment(), modules: [host] };
  c.accessories = [examplePart(c, 'board')];
  const role = { ...newDevice('host'), label: host.label, part: 'module:' + host.id };
  electronics.devices.push(role);
  const rows = costItems(p, 'combined');
  assert.ok(rows.some((r) => r.id === 'accessory:' + c.accessories?.[0]?.id));
  assert.equal(
    rows.some((r) => r.name === host.label || r.id === 'electronics:device:' + role.id),
    false,
  );
});
