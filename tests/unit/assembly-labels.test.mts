import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { newAccessory } from '../../.build/editor/editor/accessory-model.mjs';
import { emptyArtwork } from '../../.build/editor/editor/art-model.mjs';
import { labelPlan, labelSheet } from '../../.build/editor/editor/assembly-labels-model.mjs';
import { usbLedger } from '../../.build/editor/editor/assembly-usb.mjs';
import { newDevice, newLead } from '../../.build/editor/editor/electronics-model.mjs';
import { autoElectronics } from '../../.build/editor/editor/auto-electronics.mjs';
import { proposeWiring, wireGroups } from '../../.build/editor/editor/auto-wire-model.mjs';
import { guideGroups, markLead } from '../../.build/editor/editor/controller-project.mjs';
import { draftPlan, withElectronics } from '../../.build/editor/editor/electronics-project.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { gpEncoder, validateWiring } from '../../.build/editor/editor/wire-model.mjs';
import { cabinetPanels } from '../../.build/editor/editor/wire-targets.mjs';
import { required } from '../tooling-helpers.mts';

async function project(id = 'dock-32') {
  const cabinet = await buildLegend(required(legends.find((l) => l.id === id)));
  const panels = cabinetPanels(cabinet),
    groups = wireGroups(panels);
  const boards = groups.map(() => gpEncoder());
  const choices = groups.map((g, i) => ({
    group: g.id,
    board: required(boards[i]).id,
    prefix: 'P' + (i + 1),
    chain: true,
  }));
  const wiring = validateWiring(proposeWiring({ boards, links: [] }, panels, choices).wiring);
  return { version: 1 as const, cabinet, wiring, design: defaultDesign(), artwork: emptyArtwork() };
}

void test('All 51 presets label real assignments only, including both cases on each of the three docks', async () => {
  assert.equal(legends.length, 51);
  let sticks = 0;
  for (const item of legends) {
    const p = await project(item.id),
      before = structuredClone(p);
    const { wiring, ...bare } = p;
    const empty = labelPlan(bare, 'in');
    assert.ok(
      empty.pairs.every((row) => row.kind === 'panel'),
      item.id,
    );
    assert.ok(empty.holds.length, item.id);
    const { pairs, groups } = labelPlan(p, 'mm');
    const wirePairs = pairs.filter((row) => row.kind === 'signal' || row.kind === 'return');
    assert.deepEqual(
      wirePairs.map((row) => row.title).sort(),
      wiring.links.map((l) => l.tag).sort(),
      item.id,
    );
    for (const [i, g] of groups.filter((g) => g.id.startsWith('dock:')).entries()) {
      sticks++;
      const rows = pairs.filter((row) => row.group === g.id);
      assert.equal(rows.filter((row) => row.kind === 'signal').length, 12);
      assert.equal(rows.filter((row) => row.kind === 'return').length, 9);
      const panel = required(rows.find((r) => r.kind === 'panel'));
      assert.equal(panel.a, i ? 'Panel M3' : 'Panel M1');
      assert.equal(panel.b, i ? 'Case M4' : 'Case M2');
      assert.equal(required(rows.find((r) => r.kind === 'plug')).title, 'P' + (i + 1));
      const prefix = 'P' + (i + 1);
      const first = required(rows.find((r) => r.title === prefix + '-S'));
      assert.match(first.a, /Joystick Up .* mm/);
      assert.ok(first.b.startsWith('E' + (i + 1) + ' · '));
      assert.match(first.b, /Pin 4 \/ GP2/);
      const junction = required(rows.find((r) => r.title === prefix + '-G-2'));
      assert.ok(junction.b.startsWith('Junction ' + prefix + '-G · Joystick'));
      assert.match(junction.detail, /Pin 3 \/ GND/);
    }
    assert.deepEqual(p, before);
  }
  assert.equal(sticks, 6);
});

void test('Stale work, missing contacts, ambiguous paths and disconnected leads stay off the cut lines', async () => {
  const p = await project();
  const g = required(guideGroups(p).find((g) => g.id.startsWith('dock:')));
  const first = required(g.leads[0]);
  p.wiring = markLead(p.wiring, g, first, true);
  required(p.wiring.links.find((l) => l.tag === 'P1-S')).action = 'Edited';
  required(p.wiring.links.find((l) => l.tag === 'P1-G')).via = 'missing';
  required(p.wiring.links.find((l) => l.tag === 'P1-S-2')).pin = required(
    p.wiring.links.find((l) => l.tag === 'P1-S-3'),
  ).pin;
  required(p.wiring.links.find((l) => l.tag === 'P1-S-4')).target = 'dock:removed:control:input';
  const plan = labelPlan(p, 'in');
  const held = plan.holds.map((h) => h.message).join(' ');
  for (const cause of [
    /changed installation/,
    /missing return|Broken return/,
    /Duplicate pin/,
    /Control or panel removed/,
    /Unconnected/,
  ])
    assert.match(held, cause);
  assert.ok(!plan.pairs.some((r) => /^P1(?:$|-G|-S(?:$|-[234]$))/.test(r.title)));
  assert.equal(plan.pairs.filter((r) => r.title.startsWith('P2-')).length, 21);
  const html = labelSheet(plan);
  assert.match(html, /Unresolved · no labels/);
  assert.match(html, /changed installation/);
  assert.doesNotMatch(html.split('class="review"')[0] ?? '', /P1-G/);
});

void test('USB labels follow the matching dock and actual end types, never swapped boards, duplicate ports or power-only cables', async () => {
  const p = await project();
  const { plan } = autoElectronics(p.cabinet, draftPlan(p.cabinet, p.wiring), p.wiring);
  const cables = plan.leads.filter((l) => l.kind === 'usb');
  assert.equal(cables.length, 5);
  const load = () => labelPlan({ ...p, cabinet: withElectronics(p.cabinet, plan) }, 'in');
  assert.equal(load().pairs.filter((r) => r.kind === 'cable').length, 0);
  for (const [i, l] of cables.entries()) {
    l.fromPort = String(i + 1);
    l.toPort = 'IN';
    l.connector = 'Stock ' + i;
    l.usb = {
      path: i === 0 ? 'hub' : 'detachable',
      fromEnd: 'aPlug',
      toEnd: 'microPlug',
      data: 'data',
      relief: 'both',
    };
  }
  const ready = load();
  const rows = ready.pairs.filter((r) => r.kind === 'cable');
  assert.equal(rows.length, 5);
  assert.match(required(rows[0]).title, /USB 1 · Hub upstream/);
  for (const g of ready.groups) {
    const local = rows.filter((r) => r.group === g.id);
    assert.equal(local.length, 2);
    assert.ok(local.every((r) => r.a.includes('USB-A plug') && r.b.includes('Micro-B plug')));
  }
  const outgoing = cables.filter((l) => plan.devices.find((d) => d.id === l.from)?.kind === 'plug');
  const one = required(outgoing[0]),
    two = required(outgoing[1]);
  [one.to, two.to] = [two.to, one.to];
  assert.equal(load().pairs.filter((r) => r.kind === 'cable').length, 3);
  [one.to, two.to] = [two.to, one.to];
  required(cables[0]?.usb).data = 'power';
  required(cables[1]).fromPort = '00' + required(cables[2]).fromPort;
  assert.equal(load().pairs.filter((r) => r.kind === 'cable').length, 2);
  required(cables[1]).fromPort = '5';
  one.to = '';
  assert.ok(load().holds.some((h) => h.message.includes('both devices')));
});

void test('Offline print sheets escape imported IDs and hold text, calibrate both axes and keep a pair together', async () => {
  const p = await project();
  required(p.wiring.links[0]).tag = '<script>wire&1</script>';
  required(p.wiring.links[1]).tag = '<img src=x>';
  required(p.wiring.links[1]).pin = '';
  const plan = labelPlan(p, 'in');
  const html = labelSheet(plan);
  assert.match(html, /width:2in;height:2in/);
  assert.match(html, /50.8 × 50.8 mm/);
  assert.match(html, /100%/);
  assert.match(html, /break-inside:avoid/);
  assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(html, /<script|<img/i);
  assert.match(html, /&lt;script&gt;wire&amp;1/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.equal((html.match(/<article class="pair">/g) ?? []).length, plan.pairs.length);
  assert.equal((html.match(/Other end · /g) ?? []).length, plan.pairs.length * 2);
});

void test('A second encoder inside one dock invalidates only that case, even if every pin exists', async () => {
  const p = await project();
  const board = gpEncoder();
  p.wiring.boards.push(board);
  const first = required(p.wiring.links[0]);
  first.board = board.id;
  first.pin = required(board.terminals[3]).id;
  const plan = labelPlan(p, 'in');
  assert.match(plan.holds.map((h) => h.message).join(' '), /split encoder/);
  assert.ok(!plan.pairs.some((r) => r.title.startsWith('P1-')));
  assert.equal(plan.pairs.filter((r) => r.title.startsWith('P2-')).length, 21);
});

void test('A cable and its Wiring lead must stay on the same removable case in either direction', async () => {
  const p = await project();
  const { plan } = autoElectronics(p.cabinet, draftPlan(p.cabinet, p.wiring), p.wiring);
  const plugs = plan.devices.filter((d) => d.kind === 'plug'),
    encoders = plan.devices.filter((d) => d.kind === 'encoder');
  for (const player of [0, 1]) {
    const signal = required(p.wiring.links.find((l) => l.tag === 'P' + (player + 1) + '-S'));
    const link = {
      ...newLead('signal', required(plugs[player]).id, required(encoders[player]).id),
      fromPort: 'P1',
      toPort: 'GP2',
      connector: 'S',
      link: signal.id,
    };
    const read = () =>
      labelPlan(
        { ...p, cabinet: withElectronics(p.cabinet, { ...plan, leads: [...plan.leads, link] }) },
        'in',
      );
    assert.ok(read().pairs.some((r) => r.kind === 'cable' && r.detail.includes(signal.tag)));
    for (const value of ['GP3', 'GPIO 03', 'Pin 5', '5 · Down']) {
      link.toPort = value;
      assert.ok(read().holds.some((h) => h.message.includes('encoder port disagrees')));
    }
    for (const value of ['Harness J1', 'GPIO 02', 'Pin 4', '4 · Up', 'GP2']) {
      link.toPort = value;
      assert.ok(read().pairs.some((r) => r.kind === 'cable' && r.detail.includes(signal.tag)));
    }
    const check = () => {
      const result = read();
      assert.ok(!result.pairs.some((r) => r.kind === 'cable'));
      assert.equal(
        required(result.holds.find((h) => h.message.includes('different panels'))).related?.length,
        2,
      );
    };
    link.from = required(plugs[1 - player]).id;
    check();
    // The board reference alone must not be needed to detect a foreign panel.
    link.to = required(plan.devices.find((d) => d.kind === 'load')).id;
    check();
  }
});

void test('A removed wire still claiming a plug blocks that plug, including on the selected case', async () => {
  const p = await project();
  const stale = required(p.wiring.links.find((l) => l.tag === 'P1-S'));
  stale.target = 'dock:removed:control:input';
  stale.plug = '  p1 ';
  const { pairs, holds, groups } = labelPlan(p, 'in');
  assert.deepEqual(
    pairs.filter((r) => r.kind === 'plug').map((r) => r.title),
    ['P2'],
  );
  assert.ok(holds.some((h) => h.group === groups[0]?.id && h.message.includes('still claims')));
});

void test('Airflow counts in the ledger without printing a cable', async () => {
  const p = await project();
  const source = newDevice('source'),
    amp = newDevice('amplifier');
  const lead = {
    ...newLead('audio', source.id, amp.id),
    label: 'Channel L',
    fromPort: 'L',
    toPort: 'LINE IN',
    connector: 'RCA',
  };
  const cabinet = withElectronics(p.cabinet, {
    devices: [source, amp],
    leads: [newLead('air'), lead],
  });
  const labels = labelPlan({ ...p, cabinet }, 'in').pairs.filter((r) => r.kind === 'cable');
  assert.equal(labels.length, 1);
  assert.equal(
    required(labels[0]).title,
    required(usbLedger(cabinet, 'in', p.wiring).other[1]).title,
  );
  assert.equal(required(labels[0]).title, 'Audio 2 · Channel L');
});

void test('An unplaced floor pedal cannot print or locate a phantom part on a dock', async () => {
  const p = await project();
  p.cabinet.accessories = [
    ...(p.cabinet.accessories ?? []),
    { ...newAccessory('pedal'), face: 'floor', x: 1, up: 1, width: 1, height: 1 },
  ];
  const plan = labelPlan(p, 'in');
  const group = required(plan.groups.find((g) => g.name.includes('Pedal')));
  assert.deepEqual(group.codes, []);
  assert.ok(!plan.pairs.some((r) => r.group === group.id));
  assert.ok(
    plan.holds.some((h) => h.group === group.id && h.message.includes('Panel location unresolved')),
  );
});
