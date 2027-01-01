import { test } from 'node:test';
import assert from 'node:assert/strict';
import { required } from '../tooling-helpers.mts';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  emptyArtwork,
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { buildArtArchive, openArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { autoElectronics } from '../../.build/editor/editor/auto-electronics.mjs';
import { assemblyTraces } from '../../.build/editor/editor/assembly-trace-model.mjs';
import { usbLedger } from '../../.build/editor/editor/assembly-usb.mjs';
import { cabinetCodec, newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { electronicsChecks } from '../../.build/editor/editor/electronics-checks.mjs';
import { electronicsGuide } from '../../.build/editor/editor/electronics-guide.mjs';
import {
  newDevice,
  newLead,
  validateElectronics,
} from '../../.build/editor/editor/electronics-model.mjs';
import {
  draftPlan,
  inspectElectronics,
  withElectronics,
} from '../../.build/editor/editor/electronics-project.mjs';
import {
  blankCable,
  blankHarness,
  type UsbCable,
} from '../../.build/editor/editor/electronics-usb.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { cabinetPanels } from '../../.build/editor/editor/wire-targets.mjs';
import { gpEncoder, newLink, validateWiring } from '../../.build/editor/editor/wire-model.mjs';

const usb: UsbCable = {
  path: 'direct',
  fromEnd: 'aPlug',
  toEnd: 'cPlug',
  data: 'data',
  relief: 'both',
};

void test('Legacy leads retain exact serialized bytes. Cable details round-trip independently without changing stock or port labels', async () => {
  const c = await newCabinet(true);
  const lead = {
    ...newLead('usb'),
    fromPort: 'Panel 1',
    toPort: 'Host input',
    harness: 'Cable stock',
    connector: '<USB & carrier>',
    slack: 2,
    cut: 7,
  };
  const signal = newLead('signal');
  const before = withElectronics(c, { devices: [], leads: [lead, signal] });
  const json = await cabinetCodec.serialize(before);
  assert.doesNotMatch(json, /"usb"\s*:|switchHarness/);
  const old = await cabinetCodec.parse(json);
  assert.equal(await cabinetCodec.serialize(old), json);
  signal.switchHarness = { style: 'joystick', returns: 'common' };
  const typed = withElectronics(c, { devices: [], leads: [{ ...lead, usb }, signal] });
  const loaded = await cabinetCodec.parse(await cabinetCodec.serialize(typed));
  assert.deepEqual(loaded, typed);
  const project: ArtProject = {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet: loaded,
  };
  const zip = await buildArtArchive(project, references(project), new ArtSources());
  const opened = await openArtArchive(zip, validateProject, references, new ArtSources());
  assert.deepEqual(opened.cabinet?.electronics, typed.electronics);
  const guide = electronicsGuide(loaded, 'mm', 'fixture');
  for (const value of [
    'Cable stock',
    'Panel 1',
    'Host input',
    '&lt;USB &amp; carrier&gt;',
    'USB-A plug → USB-C plug',
    'Data capable',
    'Strain relief · Both ends',
    '5-pin joystick plug',
    'Shared return',
    '50.8 mm',
  ])
    assert.ok(guide.includes(value), value);
  assert.equal(await cabinetCodec.serialize(old), json);
});

void test('Closed cable records reject unknown, cross-kind, inherited and accessor fields', () => {
  const read = (details: unknown) => validateElectronics({ devices: [], leads: [details] });
  const lead = newLead('usb');
  const signal = newLead('signal');
  for (const bad of [
    { ...lead, usb: undefined },
    { ...lead, usb: null },
    { ...lead, usb: {} },
    { ...lead, usb: { ...usb, plug: 'aPlug' } },
    ...Object.keys(usb).map((k) => ({ ...lead, usb: { ...usb, [k]: '__proto__' } })),
    { ...lead, switchHarness: blankHarness },
    { ...signal, usb },
    { ...newLead('air'), usb },
    { ...signal, switchHarness: { style: 'loom', returns: 'auto' } },
    { ...signal, switchHarness: { style: 'constructor', returns: 'unknown' } },
    { ...signal, switchHarness: { style: 'loom' } },
  ])
    assert.throws(() => read(bad));
  let called = false;
  const get = () => {
    called = true;
    return 'unknown';
  };
  assert.throws(() => read(Object.defineProperty({ ...lead }, 'usb', { get, enumerable: true })));
  assert.throws(() =>
    read({ ...lead, usb: Object.defineProperty({ ...usb }, 'path', { get, enumerable: true }) }),
  );
  const inherited = { ...usb };
  Object.setPrototypeOf(inherited, { path: 'unknown' });
  assert.throws(() => read({ ...lead, usb: inherited }));
  assert.equal(called, false);
});

void test('USB role conflicts, unknown data and incompatible returns stay visible even on an open lead', async () => {
  const c = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const host = newDevice('host'),
    hub = newDevice('hub');
  const lead = { ...newLead('usb', host.id, hub.id), usb: { ...usb } };
  const plan = { devices: [host, hub], leads: [lead] };
  const messages = () =>
    electronicsChecks(plan)
      .map((f) => f.message)
      .join(' ');
  assert.match(messages(), /path differs/);
  lead.usb.path = 'hub';
  assert.doesNotMatch(messages(), /path differs/);
  lead.usb.path = 'panel';
  assert.match(messages(), /path differs/);
  lead.usb = { ...blankCable };
  assert.match(messages(), /data capability/);
  assert.match(messages(), /strain relief/);
  lead.to = '';
  lead.usb.data = 'power';
  lead.link = 'switch';
  assert.match(messages(), /Power only/);
  assert.match(messages(), /Wiring terminal/);
  const signal = newLead('signal');
  signal.switchHarness = { style: 'pair', returns: 'chain' };
  signal.link = 'switch';
  const board = { ...gpEncoder(), common: false };
  const target = required(
    cabinetPanels(c)
      .flatMap((p) => p.targets)
      .find((t) => t.kind === 'signal'),
  );
  const wire = { ...newLink(target), id: 'switch', board: board.id };
  const checks = () =>
    inspectElectronics(c, { devices: [], leads: [signal] }, { boards: [board], links: [wire] })
      .map((f) => f.message)
      .join(' ');
  assert.match(checks(), /Return arrangement differs/);
  signal.switchHarness.returns = 'individual';
  assert.doesNotMatch(checks(), /Return arrangement differs/);
  assert.match(checks(), /matching ground return/);
});

void test('Switch harnesses check the matching ground on each detachable controller, including both ends of a chain', async () => {
  const c = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const wiring = validateWiring(assemblyTraces(c).wiring);
  const groups = assemblyTraces(c, wiring).groups.filter((g) => g.panel.id.startsWith('dock:'));
  assert.equal(groups.length, 2);
  for (const group of groups) {
    const button = required(group.leads.find((l) => l.target.label === 'Signal'));
    const signal = required(button.link);
    const ground = required(
      group.leads.find((l) => l.target.part === button.target.part && l.target.kind === 'ground')
        ?.link,
    );
    const root = required(wiring.links.find((l) => l.id === ground.via));
    assert.equal(signal.via, '');
    assert.equal(root.via, '');
    const encoder = {
      ...newDevice('encoder'),
      part: 'encoder:' + signal.board,
      x: 10,
      y: 6,
      z: 20,
    };
    const control = {
      ...newDevice('button'),
      part: 'control:' + signal.target,
      x: 10,
      y: 6,
      z: 21,
    };
    const lead = newLead('signal', encoder.id, control.id);
    lead.connector = 'Button';
    lead.cut = 4;
    lead.slack = 2;
    lead.link = signal.id;
    lead.switchHarness = { style: 'pair', returns: 'individual' };
    const checks = (links = wiring.links) => {
      const cabinet = withElectronics(c, { devices: [encoder, control], leads: [lead] });
      const ledger = usbLedger(cabinet, 'in', { boards: wiring.boards, links });
      return required(ledger.switches[0]).checks.join(' ');
    };
    assert.match(checks(), /Return arrangement differs/);
    assert.match(checks([signal]), /matching ground return/);
    const direct = { ...ground, via: '', pin: root.pin };
    assert.equal(checks([signal, direct]), '');
    lead.switchHarness.returns = 'chain';
    assert.equal(checks(), '');
    assert.match(checks([signal, direct]), /Return arrangement differs/);
    assert.match(checks([signal, ground]), /matching ground return/);
    const otherStick = required(groups.find((g) => g !== group));
    const otherGround = required(otherStick.leads.find((l) => l.target.kind === 'ground')?.link);
    const foreign = { ...otherGround, board: root.board, pin: root.pin };
    // Sharing the board does not make the other case a usable return path.
    assert.match(
      checks([signal, { ...ground, via: foreign.id }, foreign]),
      /matching ground return/,
    );
    const incoming = { ...foreign, pin: '', via: direct.id };
    assert.match(checks([signal, direct, incoming]), /Return arrangement differs/);
    assert.match(
      checks([signal, direct, { ...incoming, target: 'removed:ground' }]),
      /Return arrangement differs/,
    );
    assert.match(
      checks([signal, direct, { ...incoming, target: direct.target }]),
      /matching ground return/,
    );
    lead.switchHarness.returns = 'common';
    assert.equal(checks(), '');
    assert.equal(checks([signal, direct, root]), '');
    const other = required(wiring.boards.find((b) => b.id !== signal.board));
    assert.match(checks([signal, { ...direct, board: other.id }]), /Return arrangement differs/);
    const stick = required(group.leads.find((l) => l.target.label === 'Up'));
    lead.link = required(stick.link).id;
    control.part = 'control:' + stick.target.id;
    lead.switchHarness = { style: 'joystick', returns: 'individual' };
    assert.match(checks(), /Return arrangement differs/);
    lead.switchHarness.returns = 'chain';
    assert.equal(checks(), '');
  }
});

void test('Paired cases trace current signal assignments through their own hub branch, preserving missing measurements and power-only warnings', async () => {
  const c = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const panels = cabinetPanels(c).filter((p) => p.id.startsWith('dock:'));
  const boards = panels.map(() => gpEncoder());
  const links = panels.map((panel, i) => {
    const board = required(boards[i]);
    return {
      ...newLink(required(panel.targets.find((t) => t.kind === 'signal'))),
      board: board.id,
      pin: required(board.terminals[8]).id,
      plug: 'Inside ' + (i + 1),
    };
  });
  const wiring = { boards: [...boards].reverse(), links };
  const { plan } = autoElectronics(c, draftPlan(c), wiring);
  const cables = plan.leads.filter((l) => l.kind === 'usb');
  assert.equal(cables.length, 5);
  for (const l of cables) l.usb = { ...usb, path: 'adapter' };
  const first = required(plan.devices.find((d) => d.part === 'encoder:' + boards[0]?.id));
  first.amps = 0.125;
  first.evidence = 'measured';
  first.source = 'Fixture reading';
  const lead = required(cables.find((l) => l.to === first.id));
  lead.usb = { ...usb, path: 'detachable', data: 'power' };
  lead.slack = 3;
  const signal = newLead('signal');
  signal.link = required(links[0]).id;
  signal.switchHarness = { style: 'loom', returns: 'individual' };
  plan.leads.push(signal);
  const cabinet = withElectronics(c, plan);
  const prev = structuredClone({ cabinet, wiring });
  const ledger = usbLedger(cabinet, 'mm', wiring);
  assert.equal(ledger.panels.length, 2);
  assert.equal(ledger.cables.length, 5);
  assert.equal(ledger.devices.length, plan.devices.length);
  assert.ok(ledger.devices.some((d) => d.lines.includes('Position unknown')));
  assert.match(required(ledger.switches[0]).lines.join(' '), /Inside 1/);
  assert.match(required(ledger.switches[0]).lines.join(' '), /Multi-pin loom/);
  assert.match(ledger.cables.flatMap((e) => e.lines).join(' '), /Loop 76.2 mm/);
  const [a, b] = ledger.panels;
  assert.ok(a && b);
  assert.match(a.lines.join(' '), /0.125 A/);
  assert.doesNotMatch(b.lines.join(' '), /0.125 A/);
  assert.match(a.checks.join(' '), /Power only/);
  assert.doesNotMatch(b.checks.join(' '), /Power only/);
  assert.deepEqual({ cabinet, wiring }, prev);
  assert.ok(
    usbLedger(cabinet, 'in').panels.every((p) =>
      p.checks.join(' ').includes('independent encoder'),
    ),
  );
  const swapped = {
    ...wiring,
    links: links.map((l, i) => ({
      ...l,
      board: required(links[1 - i]).board,
      pin: required(links[1 - i]).pin,
    })),
  };
  assert.ok(
    usbLedger(cabinet, 'in', swapped).panels.every((p) =>
      p.checks.join(' ').includes('detachable plug'),
    ),
  );
  const hub = required(plan.devices.find((d) => d.kind === 'hub'));
  const upstream = required(cables.find((l) => l.to === hub.id));
  upstream.from = hub.id;
  assert.ok(
    usbLedger(withElectronics(c, plan), 'in', wiring).panels.every((p) =>
      p.checks.join(' ').includes('cycle'),
    ),
  );
});

void test('An untouched preset never manufactures assigned devices or terminals', async () => {
  assert.equal(legends.length, 51);
  for (const item of legends) {
    const c = await buildLegend(item);
    const ledger = usbLedger(c, 'in');
    assert.equal(ledger.devices.length, c.electronics?.devices.length ?? 0, item.id);
    assert.equal(
      ledger.cables.length,
      c.electronics?.leads.filter((l) => l.kind === 'usb').length ?? 0,
      item.id,
    );
    assert.ok(
      ledger.panels.every((p) => p.checks.join(' ').includes('independent encoder')),
      item.id,
    );
  }
});
