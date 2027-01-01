import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { fromController } from '../../.build/editor/editor/art-state.mjs';
import { costCsv, costHtml } from '../../.build/editor/editor/cost-output.mjs';
import { emptyBudget, estimate } from '../../.build/editor/editor/cost-model.mjs';
import { sharedProject, publicCopy } from '../../.build/editor/editor/build-privacy.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import {
  newWorkshop,
  readWorkshop,
  revise,
  workshopDigest,
} from '../../.build/editor/editor/ready-record.mjs';
import { reviewWorkshop } from '../../.build/editor/editor/ready-review.mjs';
import { linkWorkshop } from '../../.build/editor/editor/ready-storage.mjs';
import {
  newFabrication,
  readFabrication,
  carryFabrication,
  fabricationPlan,
  fabricationReport,
  type Fabrication,
} from '../../.build/editor/editor/ready-fabrication.mjs';

async function example() {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
  );
  const w = newWorkshop(doc, digest);
  const f = newFabrication(doc);
  w.fabrication = f;
  const plan = () => fabricationPlan(doc, w, 'in');
  const row = (id: string) => required(plan().rows.find((r) => r.id === id));
  return { doc, digest, w, f, plan, row, a: required(f.cases[0]), b: required(f.cases[1]) };
}

const stock = (thickness: number) => ({ thickness, material: 'Birch', source: 'Caliper <A>' });
function measured(a: Fabrication['cases'][number]) {
  a.top = stock(0.75);
  a.walls = stock(0.5);
  a.base = stock(0.25);
  a.joint = 'Sides through';
  a.floor = 'Inset';
}

void test('All 51 presets distinguish the six detachable cases, three receivers and their supports from cabinet stock', async () => {
  let count = 0;
  assert.equal(legends.length, 51);
  for (const l of legends) {
    const c = await buildLegend(l);
    const w = newWorkshop(c, 'a'.repeat(64));
    const p = fabricationPlan(c, w, 'in');
    if (c.mount?.source.kind !== 'arcade-builders-dock') {
      assert.deepEqual(p, { rows: [], holds: [], missing: [], purchase: [] });
      assert.equal(fabricationReport(c, w, 'in'), '');
      assert.throws(() => readFabrication({ cases: [] }, c));
      continue;
    }
    count++;
    assert.equal(p.rows.length, 15);
    assert.equal(new Set(p.rows.map((r) => r.id)).size, 15);
    assert.equal(p.rows.filter((r) => r.id === 'RX').length, 1);
    assert.equal(p.rows.filter((r) => r.id.startsWith('RX-')).length, 2);
    assert.ok(p.rows.every((r) => !r.id.startsWith('P')));
    for (const id of ['C1', 'C2']) {
      const rows = p.rows.filter((r) => r.id.startsWith(id));
      assert.equal(rows.length, 6);
      assert.equal(required(rows[0]).width, 18);
      assert.ok(rows.slice(1).every((r) => r.width === null));
      assert.ok(p.missing.some((h) => h.startsWith(id)));
    }
    assert.match(p.holds.join(' '), /Clearance unknown/);
    assert.equal(w.fabrication, undefined);
  }
  assert.equal(count, 3);
});

void test('Through walls and floor seating use independent stock on both sides of the same dock', async () => {
  const { a, b, doc, w, row, plan } = await example();
  measured(a);
  assert.equal(row('C1-T').width, 18);
  assert.equal(row('C1-L').width, 12);
  assert.equal(row('C1-Rt').width, 12);
  assert.equal(row('C1-F').width, 17);
  assert.equal(row('C1-R').span, 3);
  assert.deepEqual([row('C1-B').width, row('C1-B').span], [17, 11]);
  assert.equal(row('C2-R').width, null);
  measured(b);
  b.joint = 'Ends through';
  b.floor = 'Under walls';
  b.walls.thickness = 0.625;
  assert.deepEqual([row('C2-B').width, row('C2-B').span], [18, 12]);
  assert.equal(row('C2-L').width, 10.75);
  assert.equal(row('C2-Rt').span, 2.75);
  assert.equal(row('C2-F').width, 18);
  assert.equal(row('C1-F').width, 17);
  const html = fabricationReport(doc, w, 'mm');
  assert.match(html, /431\.8 mm/);
  assert.match(html, /Caliper &lt;A&gt;/);
  assert.doesNotMatch(html, /<A>|NaN/);
  b.walls.thickness = 6;
  assert.equal(row('C2-F').width, null);
  assert.match(plan().holds.join(' '), /no internal clearance/);
  b.walls.thickness = 0.5;
  b.top.thickness = 0.25;
  assert.match(plan().holds.join(' '), /differs from the pinned case/);
  assert.equal(plan().purchase.find((p) => p.id === 'shop:case:C2-T')?.quantity, null);
});

void test('A private dock revision rejects malformed, reordered or substituted measurements and never carries progress', async () => {
  const { doc, digest, w, f, a, b } = await example();
  const initial = await workshopDigest(newWorkshop(doc, digest));
  a.marks[4] = 'Prepared';
  assert.equal(await workshopDigest(w), initial);
  measured(a);
  measured(b);
  const rev = await workshopDigest(w);
  a.marks[1] = 'Dry-fitted';
  b.marks[5] = 'Installed';
  f.receiver.mark = 'Prepared';
  assert.equal(await workshopDigest(w), rev);
  const backup = readWorkshop(JSON.stringify(w), doc, digest);
  assert.deepEqual(backup, w);
  assert.equal(await workshopDigest(backup), rev);
  for (const bad of [
    { ...f, cases: [b, a] },
    { ...f, cases: [a, a] },
    { ...f, cases: [a] },
    { ...f, cases: [{ ...a, digest: b.digest }, b] },
    { ...f, cases: [{ ...a, marks: ['Passed'] }, b] },
    { ...f, cases: [{ ...a, top: stock(-1) }, b] },
    { ...f, receiver: { ...f.receiver, width: Infinity } },
    { ...f, receiver: { ...f.receiver, hardware: 'bad\nfield' } },
    { ...f, extra: true },
  ])
    assert.throws(() => readFabrication(bad, doc));
  const to = newWorkshop(doc, digest);
  carryFabrication(w, to, doc, [a.slot]);
  const carried = required(to.fabrication);
  assert.deepEqual(carried.cases[0]?.top, a.top);
  assert.equal(carried.cases[1]?.top.thickness, null);
  assert.ok(carried.cases.every((x) => x.marks.every((m) => m === 'Pending')));
  assert.equal(carried.receiver.mark, 'Pending');
  assert.ok(to.checks.every((x) => !x));
  a.walls.thickness = 0.4;
  assert.notEqual(await workshopDigest(w), rev);
  assert.equal(carried.cases[0]?.walls.thickness, 0.5);
  revise(w);
  assert.equal(a.marks[1], 'Recheck');
  assert.equal(f.receiver.mark, 'Recheck');
});

void test('One shared receiver, two support routes, a single ledge and no duplicated case stock in Budget', async () => {
  const { doc, w, f, a, b, row, plan } = await example();
  const project = async () => ({
    ...fromController(defaultDesign()),
    cabinet: doc,
    workshop: required(await linkWorkshop(doc, { record: w })),
  });
  const original = reviewWorkshop(doc, w, 'in');
  const first = costItems(await project(), 'combined');
  assert.equal(first.filter((r) => r.id.startsWith('walls:controller-')).length, 2);
  measured(a);
  const partial = costItems(await project(), 'combined');
  assert.equal(partial.filter((r) => r.id === 'walls:controller-' + b.slot).length, 1);
  assert.equal(partial.filter((r) => r.id === 'walls:controller-' + a.slot).length, 0);
  assert.equal(partial.filter((r) => r.id.startsWith('shop:case:')).length, 6);
  measured(b);
  Object.assign(f.receiver, {
    mode: 'Separate base',
    stock: stock(0.5),
    width: 38,
    span: 14,
    hardware: 'Receiver kit',
  });
  Object.assign(a.support, {
    mode: 'Cut pair',
    stock: stock(0.75),
    width: 1,
    span: 10,
    hardware: 'Arm bolts',
  });
  Object.assign(b.support, { mode: 'Buy set', hardware: 'Second support kit' });
  const linked = await project();
  const combined = costItems(linked, 'combined');
  const budget = emptyBudget();
  const report = estimate(budget, combined, linked.workshop.revision);
  const secret = /Caliper|Second support kit|Receiver kit|Arm bolts/;
  assert.match(costCsv(budget, report, true), /Caliper/);
  assert.match(costHtml(budget, report, true), /Second support kit/);
  assert.doesNotMatch(costCsv(budget, report), secret);
  assert.doesNotMatch(costHtml(budget, report), secret);
  const shared = await sharedProject(linked, publicCopy());
  assert.equal(shared.workshop, undefined);
  assert.doesNotMatch(JSON.stringify(shared), secret);
  assert.equal(new Set(combined.map((r) => r.id)).size, combined.length);
  assert.equal(combined.filter((r) => r.id.startsWith('shop:case:')).length, 12);
  assert.ok(!combined.some((r) => /^(walls|base|stock):controller-|^dock:receiver$/.test(r.id)));
  assert.equal(combined.find((r) => r.id === 'shop:receiver:RX')?.quantity, 1);
  assert.equal(combined.find((r) => r.id === 'shop:receiver:RX-1')?.quantity, 2);
  assert.equal(combined.find((r) => r.id === 'shop:receiver:RX-2')?.quantity, 1);
  assert.equal(costItems(linked, 'cabinet').filter((r) => r.id.startsWith('shop:case:')).length, 0);
  assert.ok(costItems(linked, 'controller').some((r) => r.id === 'stock:controller'));
  assert.equal(row('RX').width, 38);
  f.receiver.width = 40;
  a.support.span = 15;
  assert.match(plan().holds.join(' '), /exceeds the cabinet ledge/);
  assert.match(fabricationReport(doc, w, 'in'), /support pair exceeds/);
  assert.match(fabricationReport(doc, w, 'in'), /Clearance unknown/);
  f.receiver.mode = 'Use cabinet ledge';
  assert.equal(row('RX').width, null);
  assert.ok(!plan().purchase.some((r) => r.id === 'shop:receiver:RX'));
  assert.match(plan().holds.join(' '), /Resolve the supporting ledge/);
  assert.deepEqual(reviewWorkshop(doc, w, 'in').layout, original.layout);
  b.support.mode = 'Included in receiver';
  assert.match(plan().holds.join(' '), /bundled support/);
  f.receiver.mode = 'Buy receiver';
  assert.doesNotMatch(plan().holds.join(' '), /bundled support/);
  assert.ok(!plan().purchase.some((r) => r.id === 'shop:receiver:RX-2'));
});
void test('Sharing a pinned case does not share measurements or enable cuts for a sloping body', async () => {
  const { doc, digest } = await example();
  const c = structuredClone(doc);
  const dock = c.mount?.source;
  assert.ok(dock?.kind === 'arcade-builders-dock');
  const first = required(dock.slots[0]);
  required(dock.slots[1]).digest = first.digest;
  const w = newWorkshop(c, digest);
  const f = newFabrication(c);
  w.fabrication = f;
  const a = required(f.cases[0]),
    b = required(f.cases[1]);
  measured(a);
  const plan = () => fabricationPlan(c, w, 'in');
  assert.equal(plan().rows.find((r) => r.id === 'C1-F')?.width, 17);
  assert.equal(plan().rows.find((r) => r.id === 'C2-F')?.width, null);
  assert.equal(b.walls.material, '');
  const body = required(dock.sources.find((s) => s.digest === first.digest)).enclosure.body;
  assert.ok(body.kind === 'rectangular');
  body.frontTop = 2;
  assert.equal(plan().rows.find((r) => r.id === 'C1-F')?.width, null);
  assert.match(plan().holds.join(' '), /Sloping body/);
  dock.receiver.height = null;
  assert.match(plan().holds.join(' '), /Measure the finished receiver envelope/);
});
