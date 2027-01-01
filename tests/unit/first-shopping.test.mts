import { test } from 'node:test';
import assert from 'node:assert/strict';
import { required } from '../tooling-helpers.mts';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { fromController } from '../../.build/editor/editor/art-state.mjs';
import type { ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { emptyRecords } from '../../.build/editor/editor/build-records.mjs';
import { procurement } from '../../.build/editor/editor/build-parts.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import {
  addItem,
  emptyBudget,
  emptyPrint,
  updateLine,
  type CostItem,
} from '../../.build/editor/editor/cost-model.mjs';
import { shoppingPlan, shoppingSheet } from '../../.build/editor/editor/first-shopping.mjs';
import { kitCatalog } from '../../.build/editor/editor/kit-catalog.mjs';
import { kitFrom, setKit, suggestedCoverage } from '../../.build/editor/editor/kit-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { linkRecord } from '../../.build/editor/editor/ready-storage.mjs';
import { newFabrication } from '../../.build/editor/editor/ready-fabrication-model.mjs';
import { blankHardware } from '../../.build/editor/editor/ready-hardware.mjs';
import { hardwarePlan } from '../../.build/editor/editor/ready-hardware-plan.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';

const project = () => fromController(defaultDesign());
const find = (p: ArtProject, id: string) =>
  required(
    shoppingPlan(p).rows.find((r) => r.line.id === id),
    id,
  );

void test('All 51 shopping lists follow active purchases, including both players and one shared receiver on each dock', async () => {
  assert.equal(legends.length, 51);
  let docks = 0;
  for (const preset of legends) {
    const cabinet = await buildLegend(preset);
    const p = { ...project(), cabinet };
    const before = structuredClone(p);
    const { rows, hardware, scope } = shoppingPlan(p);
    assert.equal(scope, 'combined');
    assert.ok(rows.length, preset.id);
    assert.deepEqual(
      rows.map((r) => r.line.id).sort(),
      procurement(p)
        .rows.map((r) => r.line.id)
        .sort(),
    );
    assert.equal(new Set(rows.map((r) => r.line.id)).size, rows.length);
    assert.deepEqual(p, before);
    if (cabinet.mount?.source.kind !== 'arcade-builders-dock') continue;
    docks++;
    const sticks = required(rows.find((r) => r.line.id === 'control:stick'));
    assert.equal(sticks.needed, 2);
    assert.equal(required(rows.find((r) => r.line.id === 'dock:receiver')).needed, 1);
    for (const slot of cabinet.mount.source.slots) {
      assert.ok(sticks.source.includes(slot.label));
      assert.equal(
        hardware.filter((h) => h.group.includes(slot.label) && h.decision === 'Select model')
          .length,
        9,
      );
      for (const part of ['walls', 'base', 'stock']) {
        assert.ok(
          rows.some(
            (r) => r.line.id === part + ':controller-' + slot.id && r.source.includes(slot.label),
          ),
        );
      }
    }
  }
  assert.equal(docks, 3);
});

void test('A saved Workshop replaces gross allowances and keeps model selection independent of order quantities', async () => {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
  );
  const w = newWorkshop(doc, digest);
  w.fabrication = newFabrication(doc);
  w.fabrication.receiver.mode = 'Buy receiver';
  w.fabrication.receiver.hardware = 'Receiver fixture';
  for (const c of w.fabrication.cases)
    c.top = { thickness: 0.75, material: 'Birch', source: 'Caliper' };
  const key = required(hardwarePlan(doc, digest, 'in')[0]?.rows[0]).key;
  w.hardware = [{ ...blankHardware(key, digest), supply: 'As planned', model: 'Candidate' }];
  const p = { ...project(), cabinet: doc, workshop: await linkRecord(doc, w) };
  const plan = shoppingPlan(p);
  const { rows, hardware } = plan;
  assert.equal(
    rows.some((r) => r.line.id === 'dock:receiver' || r.line.id.startsWith('stock:controller-')),
    false,
  );
  for (const id of ['shop:receiver:RX', 'shop:case:C1-T', 'shop:case:C2-T'])
    assert.equal(find(p, id).missing, 1);
  assert.equal(find(p, 'shop:excluded').state, 'select');
  assert.ok(plan.notes.some((s) => s.includes('Partial sheet')));
  assert.ok(plan.notes.some((s) => s.includes('P07, P08')));
  assert.equal(required(rows.find((r) => r.line.id.startsWith('shop:sheet:'))).state, 'review');
  assert.equal(hardware.filter((h) => h.decision === 'As planned').length, 1);
  assert.equal(
    hardware.filter((h) => h.group.includes('Player 2') && h.decision === 'Select model').length,
    9,
  );
  const stick = find(p, 'control:stick');
  assert.equal(stick.missing, 2);
  required(w.hardware[0]).supply = 'Substitute';
  w.fabrication.receiver.mode = 'Use cabinet ledge';
  p.workshop = await linkRecord(doc, w);
  const next = shoppingPlan(p);
  assert.notEqual(next.snapshot, plan.snapshot);
  assert.equal(
    next.rows.some((r) => ['dock:receiver', 'shop:receiver:RX'].includes(r.line.id)),
    false,
  );
  assert.ok(next.notes.some((s) => s.includes('shared receiver')));
  assert.equal(next.hardware.filter((h) => h.decision === 'Review substitute').length, 1);
  const cabinet = shoppingPlan({ ...p, budget: { ...emptyBudget(), scope: 'cabinet' } });
  assert.equal(
    cabinet.rows.some((r) => r.line.id.startsWith('shop:case:')),
    false,
  );
  assert.deepEqual(cabinet.hardware, []);
});

void test('On hand, whole packs and partial orders reconcile once, excluding stale or inactive records and keeping private quotes out of print', () => {
  const p = project();
  const id = 'custom-plates';
  p.budget = addItem(
    emptyBudget(),
    {
      id,
      name: 'Plate <script>',
      category: 'hardware',
      quantity: 11,
      unit: 'each',
      source: 'Hidden quote',
    },
    costRevision(p),
    { pack: 4, owned: 2, price: 10.99, notes: 'Private note', vendor: 'Private shop' },
  );
  const first = find(p, id);
  assert.equal(first.state, 'buy');
  assert.equal(first.missing, 3);
  const { revision } = required(procurement(p).rows.find((r) => r.line.id === id));
  const order = {
    id,
    revision,
    supplier: 'Private supplier',
    status: 'ordered' as const,
    packs: 2,
  };
  p.records = { ...emptyRecords(), purchases: [order] };
  const partial = shoppingPlan(p);
  const row = find(p, id);
  assert.equal(row.state, 'buy');
  assert.equal(row.missing, 1);
  assert.match(row.amounts, /Ordered · 2 packs/);
  const html = shoppingSheet(partial);
  assert.match(html, /Plate &lt;script&gt;/);
  assert.match(html, /1 pack left/);
  assert.doesNotMatch(html, /<script\b|Private (?:note|shop|supplier)|Hidden quote|10\.99/i);
  for (const status of ['planned', 'cancelled', 'received', 'ordered'] as const) {
    const credit = status === 'received' || status === 'ordered';
    p.records.purchases = [{ ...order, status, packs: credit ? 3 : 0 }];
    assert.equal(find(p, id).missing, credit ? 0 : 3);
    assert.equal(find(p, id).state, credit ? (status === 'ordered' ? 'ordered' : 'owned') : 'buy');
  }
  assert.notEqual(partial.snapshot, shoppingPlan(p).snapshot);
  p.budget = updateLine(p.budget, first.line, { quantity: 13 });
  const stale = find(p, id);
  assert.equal(stale.state, 'review');
  assert.equal(stale.missing, 3);
  assert.match(stale.amounts, /no credit/);
  p.budget = updateLine(p.budget, stale.line, { removed: true });
  const excluded = shoppingPlan(p);
  assert.equal(
    excluded.rows.some((r) => r.line.id === id),
    false,
  );
  assert.ok(excluded.notes.some((s) => s.includes('No credit')));
});

void test('A kit delegates matched buttons once, keeps unknown supply open and shows only the uncovered remainder', () => {
  const p = project();
  const happ = required(kitCatalog.find((c) => c.id === 'happ'));
  p.budget = suggestedCoverage(setKit(emptyBudget(), kitFrom(happ)), costItems(p, 'controller'));
  const buttons = find(p, 'control:button');
  assert.equal(buttons.state, 'kit');
  assert.equal(find(p, 'kit:button').state, 'kit');
  assert.equal(find(p, 'kit:bundle').missing, 1);
  p.budget = updateLine(p.budget, buttons.line, { quantity: 15, owned: 1 });
  assert.equal(find(p, 'control:button').missing, 2);
  p.budget = updateLine(p.budget, find(p, 'control:button').line, { owned: 3 });
  assert.equal(find(p, 'control:button').state, 'kit');
  const kit = required(p.budget.kit);
  const cord = required(kit.parts.find((r) => r.id === 'cord'));
  cord.status = 'unknown';
  assert.equal(find(p, 'kit:cord').state, 'select');
  assert.equal(find(p, 'kit:cord').missing, null);
});

void test('Shared spools count all demand once and reveal the correct missing part', () => {
  const p = project();
  const print = { ...emptyPrint(), group: 'blue', material: 'PLA', grams: 110 };
  const lid: CostItem = {
    id: 'custom-lid',
    name: 'Lid',
    category: 'printing',
    quantity: 2,
    unit: 'parts',
    source: 'Custom',
  };
  const tray = { ...lid, id: 'custom-tray', name: 'Tray' };
  const b = addItem(emptyBudget(), lid, costRevision(p), { print, pack: 500, owned: 35 });
  p.budget = addItem(b, tray, costRevision(p), { print: { ...print, grams: 160 } });
  const purchase = () => required(procurement(p).rows.find((r) => r.line.id === lid.id));
  const row = find(p, lid.id);
  assert.match(row.source, /Lid, Tray/);
  assert.equal(row.needed, 540);
  assert.equal(purchase().needed, 540);
  assert.equal(purchase().line.needed, 220);
  assert.equal(row.missing, 2);
  assert.ok(!shoppingPlan(p).rows.some((r) => r.line.id === tray.id));
  p.budget = addItem(b, tray, costRevision(p), { print: { ...print, grams: null } });
  assert.equal(find(p, lid.id).item, tray.id);
  assert.equal(find(p, lid.id).state, 'select');
  assert.equal(find(p, lid.id).needed, null);
  assert.equal(purchase().needed, null);
});

void test('An unknown order stays open, existing stock requires no price and zero demand is not ownership', () => {
  const p = project();
  const id = 'electronics:controller';
  const { revision } = required(procurement(p).rows.find((r) => r.line.id === id));
  p.records = {
    ...emptyRecords(),
    purchases: [{ id, revision, status: 'received', packs: 4, supplier: '' }],
  };
  const unknown = find(p, id);
  assert.equal(unknown.missing, null);
  assert.equal(unknown.state, 'select');
  assert.match(unknown.amounts, /Quantity unknown.*Received · 4 packs/);
  const part = find(p, 'control:button').line;
  p.budget = updateLine(emptyBudget(), part, { owned: required(part.needed) });
  const stocked = find(p, part.id);
  assert.equal(stocked.state, 'owned');
  assert.equal(stocked.missing, 0);
  assert.equal(stocked.line.price, null);
  p.budget = updateLine(p.budget, stocked.line, { quantity: 0 });
  assert.equal(find(p, part.id).state, 'none');
});
