import test from 'node:test';
import assert from 'node:assert/strict';
import { required } from '../tooling-helpers.mts';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  emptyArtwork,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { assemblyTraces } from '../../.build/editor/editor/assembly-trace-model.mjs';
import { autoElectronics } from '../../.build/editor/editor/auto-electronics.mjs';
import { draftPlan, withElectronics } from '../../.build/editor/editor/electronics-project.mjs';
import { blankCable } from '../../.build/editor/editor/electronics-usb.mjs';
import { controllerGroups } from '../../.build/editor/editor/controller-project.mjs';
import {
  blankHost,
  hostPlan,
  hostHtml,
  hostLimit,
  readHost,
  identified,
  type HostPlan,
} from '../../.build/editor/editor/controller-host-model.mjs';

async function project() {
  const cabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  return {
    version: 1 as const,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet,
    wiring: assemblyTraces(cabinet).wiring,
  };
}
const sticks = (p: ArtProject) => controllerGroups(p).filter((g) => g.id.startsWith('dock:'));

function fixture(plan: HostPlan) {
  const data = blankHost(plan);
  data.host = 'Bench <test> & game';
  data.devices = ['Twin USB · red', 'Twin USB · blue'];
  data.notes = 'Observed\n<script>log()</script>';
  data.results[required(plan.checks.find((c) => c.startsWith('P1 · Reconnect')))] = 'Passed';
  data.results[required(plan.checks.find((c) => c.startsWith('P2 · Reconnect')))] = 'Failed';
  data.results[required(plan.checks.find((c) => c.startsWith('Restart')))] = 'Skipped';
  return data;
}
void test('Batocera · two planned sticks remain independent of a standalone controller and browser input', async () => {
  const p = await project();
  const groups = sticks(p);
  const plan = await hostPlan(groups);
  assert.deepEqual(
    plan.players.map((p) => p.name),
    ['P1 · Dock · Player 1', 'P2 · Dock · Player 2'],
  );
  assert.deepEqual(
    plan.players.map((p) => p.signals.length),
    [12, 12],
  );
  assert.ok(plan.players.every((p) => p.signals.some((s) => s.includes('GP17'))));
  assert.ok(plan.checks.some((c) => c.includes('simultaneously')));
  assert.ok(plan.checks.some((c) => c.includes('reassign')));
  assert.ok(Object.values(blankHost(plan).results).every((value) => value === 'Untested'));
  const solo = await hostPlan([required(controllerGroups(p).find((g) => g.id === 'controller'))]);
  assert.doesNotMatch(solo.checks.join(' '), /P2|simultaneously|other stick/);
  assert.ok(solo.players.every((p) => p.signals.every((s) => s.includes('Unassigned'))));
  const first = required(groups[0]);
  await assert.rejects(hostPlan([]), /different panels/);
  await assert.rejects(hostPlan([first, first]), /different panels/);
  const data = fixture(plan);
  const text = JSON.stringify(data);
  const restored = await validateProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(readHost(text, await hostPlan(sticks(restored))), data);
  assert.doesNotMatch(JSON.stringify(p), /Twin USB|Bench/);
  const html = hostHtml(plan, data);
  assert.match(html, /default-src &apos;none&apos;/);
  assert.match(html, /Manual observations/);
  assert.match(html, /&lt;script&gt;log/);
  assert.doesNotMatch(html, /<script|<test>|https?:/i);
  for (const value of [
    'Passed',
    'Failed',
    'Skipped',
    'Untested',
    'Twin USB · red',
    'Twin USB · blue',
    plan.revision,
  ])
    assert.ok(html.includes(value));
});
void test('Batocera · reject stale assignments and preserve the revision when only installation progress changes', async () => {
  const p = await project();
  const groups = sticks(p);
  const plan = await hostPlan(groups);
  const text = JSON.stringify(fixture(plan));
  const first = required(groups[0]);
  for (const panels of [[first], [...groups].reverse()]) {
    const changed = await hostPlan(panels);
    assert.throws(() => readHost(text, changed), /Different panel/);
  }
  for (const change of ['pin', 'return', 'board', 'layout', 'action'] as const) {
    const copy = structuredClone(groups);
    const dock = required(copy[1]);
    const lead = required(dock.leads.find((l) => l.target.kind === 'signal'));
    if (change === 'board') required(lead.board).firmware = 'Updated firmware';
    if (change === 'pin') required(lead.link).pin = 'Changed';
    if (change === 'action') required(lead.link).action = 'New function';
    if (change === 'layout') lead.target.x = 123;
    if (change === 'return')
      required(dock.leads.find((l) => l.target.kind === 'ground')?.link).plug = 'Other return';
    const changed = await hostPlan(copy);
    assert.throws(() => readHost(text, changed), /Different panel/, change);
  }
  required(first.leads[0]?.link).installed = '12121212';
  assert.equal((await hostPlan(groups)).revision, plan.revision);
});
void test('Batocera · exact private records require known outcomes and distinct device labels', async () => {
  const plan = await hostPlan(sticks(await project()));
  const data = fixture(plan);
  assert.deepEqual(readHost(JSON.stringify(blankHost(plan)), plan), blankHost(plan));
  assert.equal(identified('test', [' usb1', 'USB1 ']), false);
  for (const patch of [
    { format: 'newer' },
    { devices: ['one'] },
    { devices: ['a', 'A '] },
    { host: ' ' },
    { notes: 'x'.repeat(601) },
    { notes: 'bad\rvalue' },
    { extra: 1 },
    { results: {} },
    { results: { ...data.results, [required(plan.checks[0])]: 'Verified' } },
    { results: { ...data.results, other: 'Passed' } },
  ])
    assert.throws(() => readHost(JSON.stringify({ ...data, ...patch }), plan), /Invalid Batocera/);
  for (const bad of [
    'oops',
    ' '.repeat(hostLimit + 1),
    // Duplicate the top-level notes key while preserving the nested results object.
    '{"notes":"ignored",' + JSON.stringify(data).slice(1),
  ])
    assert.throws(() => readHost(bad, plan), /Invalid Batocera/);
});
void test('Batocera · all 51 presets start untested and all six dock sticks round-trip alone and paired', async () => {
  assert.equal(legends.length, 51);
  let detachable = 0;
  for (const item of legends) {
    const cabinet = await buildLegend(item);
    const p: ArtProject = {
      version: 1,
      design: defaultDesign(),
      artwork: emptyArtwork(),
      cabinet,
      wiring: assemblyTraces(cabinet).wiring,
    };
    const groups = controllerGroups(p);
    const playerPanels = groups.filter(
      (g) => g.id.startsWith('dock:') || g.id.startsWith('players:'),
    );
    const pair = await hostPlan(
      playerPanels.length
        ? playerPanels.slice(0, 2)
        : [required(groups.find((g) => g.id === 'controller'))],
    );
    assert.ok(
      Object.values(blankHost(pair).results).every((result) => result === 'Untested'),
      item.id,
    );
    if (cabinet.mount?.source.kind !== 'arcade-builders-dock') continue;
    assert.equal(playerPanels.length, 2, item.id);
    const restored = sticks(await validateProject(JSON.parse(JSON.stringify(p))));
    assert.equal(restored.length, 2, item.id);
    const check = fixture(pair);
    assert.deepEqual(readHost(JSON.stringify(check), await hostPlan(restored)), check, item.id);
    for (const [i, stick] of playerPanels.entries()) {
      const single = await hostPlan([stick]);
      const record = blankHost(single);
      record.host = 'Fixture';
      record.devices = ['Bench ' + (i + 1)];
      record.results[required(single.checks[0])] = 'Failed';
      const source = JSON.stringify(record);
      assert.equal(required(single.players[0]).signals.length, 12, item.id);
      assert.deepEqual(readHost(source, await hostPlan([required(restored[i])])), record);
      const other = await hostPlan([required(restored[1 - i])]);
      assert.throws(() => readHost(source, other), /Different panel/);
      assert.throws(() => readHost(source, pair), /Different panel/);
      detachable++;
    }
  }
  assert.equal(detachable, 6);
});

void test('Batocera · shared USB data and host port changes invalidate both records, a branch edit stays local', async () => {
  const p = await project();
  const { plan } = autoElectronics(p.cabinet, draftPlan(p.cabinet), p.wiring);
  const upstream = required(plan.leads.find((l) => l.label === 'Hub upstream'));
  upstream.usb = { ...blankCable, data: 'data', path: 'hub' };
  upstream.fromPort = '1';
  const panels = () => sticks({ ...p, cabinet: withElectronics(p.cabinet, plan) });
  const pair = await hostPlan(panels());
  const record = fixture(pair);
  record.results[required(pair.checks.find((c) => c.startsWith('P2 · Reconnect')))] = 'Passed';
  const saved = JSON.stringify(record);
  const single = async (index: number) => (await hostPlan([required(panels()[index])])).revision;
  const first = await single(0),
    second = await single(1);
  upstream.usb.data = 'power';
  const power = await hostPlan(panels());
  assert.throws(() => readHost(saved, power), /Different panel/);
  assert.notEqual(await single(0), first);
  assert.notEqual(await single(1), second);
  upstream.usb.data = 'data';
  upstream.fromPort = '2';
  const moved = await hostPlan(panels());
  assert.throws(() => readHost(saved, moved), /Different panel/);
  upstream.fromPort = '1';
  const restored = await validateProject(
    JSON.parse(JSON.stringify({ ...p, cabinet: withElectronics(p.cabinet, plan) })),
  );
  assert.deepEqual(readHost(saved, await hostPlan(sticks(restored))), record);
  const plug = required(
    plan.devices.find((d) => d.part === 'panel:' + required(panels()[0]).panel.id),
  );
  required(plan.leads.find((l) => l.from === plug.id && l.kind === 'usb')).connector = 'Adapter';
  assert.notEqual(await single(0), first);
  assert.equal(await single(1), second);
  const changed = await hostPlan(panels());
  assert.throws(() => readHost(saved, changed), /Different panel/);
});
