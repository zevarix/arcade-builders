import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  emptyArtwork,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import {
  catalog,
  missingCsv,
  procurement,
  partIdentity,
} from '../../.build/editor/editor/build-parts.mjs';
import {
  emptyRecords,
  shareRecords,
  validateRecords,
  recordCounts,
  type BuildRecords,
} from '../../.build/editor/editor/build-records.mjs';
import { previewRevision } from '../../.build/editor/editor/build-impact.mjs';
import { sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import { diagram } from '../../.build/editor/editor/exploded-view.mjs';
import {
  addItem,
  emptyBudget,
  emptyPrint,
  estimate,
  updateLine,
  type CostItem,
} from '../../.build/editor/editor/cost-model.mjs';
import { costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { required } from '../tooling-helpers.mts';

const project = (): ArtProject => ({
  version: 1,
  design: defaultDesign(),
  artwork: emptyArtwork(),
});
const fit = (id: string) => buildLegend(required(legends.find((v) => v.id === id)));
function recorded() {
  const p = project();
  const q = partIdentity(required(catalog(p).parts[1]));
  const records: BuildRecords = {
    parts: [{ ...q, note: 'Retain the old bracket' }],
    service: [
      {
        ...q,
        id: 'srv1',
        date: '2024-02-29',
        symptoms: 'Intermittent',
        replacement: 'New switch',
        checks: 'Continuity',
      },
    ],
    purchases: [
      {
        id: 'custom-fastener',
        revision: q.revision,
        supplier: 'Shop in town',
        status: 'ordered',
        packs: 2,
      },
    ],
  };
  return { ...p, records };
}

void test('drawing codes map to distinct components across every Legend, including paired docked controls', async () => {
  for (const l of legends) {
    const p = { ...project(), cabinet: await buildLegend(l) };
    const { parts, drawing } = catalog(p);
    assert.deepEqual(
      parts.map((v) => v.code),
      drawing.parts.map((v) => v.code),
      l.id,
    );
    assert.equal(new Set(parts.map((v) => v.part)).size, parts.length, l.id);
    assert.ok(
      parts.every((v) => v.mount && v.name && v.step && v.quantity === 1),
      l.id,
    );
    assert.deepEqual(
      parts.map((v) => v.revision),
      catalog(p, 'mm').parts.map((v) => v.revision),
      l.id,
    );
    if (l.id === 'dock-32') {
      const selected = required(parts.find((v) => v.code.startsWith('M')));
      assert.ok(
        diagram(drawing, 83, 30, [selected.code], true).includes(
          'data-piece="' + selected.code + '"',
        ),
      );
    }
  }
});
void test('replacing the second docked panel keeps the first stick’s replacement notes current', async () => {
  const p = { ...project(), cabinet: await fit('dock-43'), records: emptyRecords() };
  const dock = required(p.cabinet.mount).source;
  assert.equal(dock.kind, 'arcade-builders-dock');
  const right = required(dock.slots[1]);
  const next = structuredClone(sourceOf(dock, right).source.design);
  required(next.parts[0]).label = 'Updated button';
  const panels = catalog(p).parts.filter(
    (v) => v.code.startsWith('M') && v.mount.endsWith(' · panel'),
  );
  assert.equal(panels.length, 2);
  const left = required(panels[0]);
  p.records.parts.push({ ...partIdentity(left), note: 'Left connector' });
  const change = await previewRevision(p, 'player:' + right.id, JSON.stringify(next));
  const after = catalog(await change.apply(p)).parts;
  assert.equal(after.find((v) => v.part === left.part)?.note, 'Left connector');
  const second = required(panels[1]);
  assert.notEqual(required(after.find((v) => v.part === second.part)).revision, second.revision);
});
void test('accessory notes follow a part through renumbering, but a replacement never inherits its history', async () => {
  const cabinet = await fit('driver-seat');
  const p = { ...project(), cabinet, records: emptyRecords() };
  const before = required(catalog(p).parts.find((v) => v.name === 'Brake pedal'));
  p.records.parts.push({ ...partIdentity(before), note: 'Match the original connector' });
  const a = required(cabinet.accessories);
  a.push(required(a.shift()));
  const after = required(catalog(p).parts.find((v) => v.part === before.part));
  assert.notEqual(after.code, before.code);
  assert.equal(after.note, 'Match the original connector');
  const pedal = required(a.find((v) => v.label === 'Brake pedal'));
  pedal.width = 9;
  assert.equal(required(catalog(p).parts.find((v) => v.part === before.part)).note, '');
  pedal.id = crypto.randomUUID();
  assert.ok(!catalog(p).parts.some((v) => v.part === before.part));
});
void test('controller part revisions follow the geometry, are independent of workshop edits and survive reopen', async () => {
  const p = recorded(),
    before = required(catalog(p).parts[1]);
  assert.equal(before.note, 'Retain the old bracket');
  const restored = await validateProject(p);
  assert.deepEqual(restored.records, p.records);
  assert.deepEqual(catalog(restored).parts, catalog(p).parts);
  required(p.design.parts[0]).x += 0.125;
  const after = required(catalog(p).parts[1]);
  assert.equal(after.part, before.part);
  assert.notEqual(after.revision, before.revision);
  assert.equal(after.note, '');
  assert.equal(p.records.service[0]?.revision, before.revision);
});
void test('workshop sharing omits hidden rows including dates and order metadata, without changing the original', () => {
  const r = recorded().records;
  const options = { notes: false, costs: false, measurements: true };
  assert.deepEqual(shareRecords(r, options), emptyRecords());
  assert.deepEqual(shareRecords(r, { ...options, notes: true }), { ...r, purchases: [] });
  assert.deepEqual(shareRecords(r, { ...options, costs: true }), { ...r, parts: [], service: [] });
  assert.deepEqual(recordCounts(r), { parts: 1, service: 1, purchases: 1 });
});
void test('workshop data rejects impossible dates, ambiguous IDs, bad quantities and untrusted getters', () => {
  const r = recorded().records,
    item = required(r.service[0]),
    order = required(r.purchases[0]);
  for (const service of [
    [item, item],
    [{ ...item, date: '2025-02-29' }],
    [{ ...item, date: '2026-04-31' }],
    [{ ...item, id: '' }],
    [{ ...item, extra: 1 }],
    [{ ...item, revision: 'bad' }],
    [{ ...item, symptoms: '', replacement: '', checks: '' }],
  ]) {
    assert.throws(() => validateRecords({ ...r, service }));
  }
  for (const packs of [-1, 0, 1.5, Infinity, NaN])
    assert.throws(() => validateRecords({ ...r, purchases: [{ ...order, packs }] }));
  for (const status of ['planned', 'cancelled', 'missing'])
    assert.throws(() => validateRecords({ ...r, purchases: [{ ...order, status }] }));
  assert.throws(() => validateRecords({ ...r, parts: [...r.parts, ...r.parts] }));
  let touched = false;
  const bad = Object.defineProperty({ ...item }, 'date', {
    enumerable: true,
    get() {
      touched = true;
      return item.date;
    },
  });
  assert.throws(() => validateRecords({ ...r, service: [bad] }));
  assert.equal(touched, false);
});

void test('missing purchases use Budget scope, whole packs, existing stock, supplier and currency', () => {
  const p = project();
  p.budget = addItem(
    { ...emptyBudget(), currency: 'NOK' },
    {
      id: 'custom-plate',
      name: '=Plate',
      unit: 'each',
      quantity: 11,
      category: 'hardware',
      source: 'Custom',
    },
    costRevision(p),
    { pack: 4, owned: 2, price: 159.75, vendor: 'Example vendor' },
  );
  const before = structuredClone(p.budget);
  const find = () => required(procurement(p).rows.find((v) => v.line.id === 'custom-plate'));
  const line = find();
  assert.equal(line.supplier, 'Example vendor');
  assert.equal(line.missing, 3);
  assert.equal(line.line.cash, 479.25);
  const order = {
    id: line.line.id,
    revision: line.revision,
    supplier: '＋Supplier',
    status: 'ordered' as const,
    packs: 2,
  };
  p.records = { ...emptyRecords(), purchases: [order] };
  assert.equal(find().state, 'Ordered');
  assert.equal(find().missing, 1);
  assert.match(missingCsv(p), /"'=Plate","each","4","1","4"/);
  assert.doesNotMatch(missingCsv(p), /Supplier|159.75|NOK|Ordered/);
  assert.match(missingCsv(p, true), /"Ordered","Custom","'＋Supplier","NOK","159.75"/);
  p.records.purchases = [{ ...order, status: 'received', packs: 3 }];
  assert.doesNotMatch(missingCsv(p), /Plate/);
  assert.deepEqual(p.budget, before);
  p.budget = updateLine(p.budget, find().line, { quantity: 15 });
  assert.equal(find().state, 'Review');
  assert.equal(find().missing, 4);
  assert.match(missingCsv(p), /Plate/);
});

function recordOrder(p: ArtProject, id: string) {
  const find = () => required(procurement(p).rows.find((v) => v.line.id === id));
  const { revision, missing } = find();
  p.records = {
    ...emptyRecords(),
    purchases: [{ id, revision, supplier: 'Store', status: 'ordered', packs: required(missing) }],
  };
  assert.equal(find().missing, 0);
  return find;
}

void test('an order without a Budget override follows the stock dimensions and display model', async () => {
  const p = project();
  const stock = recordOrder(p, 'stock:controller');
  p.design.panel.thickness += 0.125;
  assert.equal(stock().line.stale, false);
  assert.equal(stock().state, 'Review');
  assert.equal(stock().missing, 2);
  assert.match(missingCsv(p), /Controller panel stock/);

  p.cabinet = await fit('dock-43');
  const display = recordOrder(p, 'display:main');
  // An unrelated change in the same project must leave the display order intact.
  p.design.panel.width += 1;
  assert.equal(display().missing, 0);
  required(p.cabinet.equipment?.display).model = 'Updated display';
  assert.equal(display().line.stale, false);
  assert.equal(display().state, 'Review');
  assert.equal(display().missing, 1);
  assert.match(missingCsv(p), /Main display/);
});

void test('the missing list distinguishes the two dock panels and withholds private custom sources', async () => {
  const p = { ...project(), cabinet: await fit('dock-43') };
  p.budget = addItem(
    emptyBudget(),
    {
      id: 'custom-feet',
      name: 'Feet',
      unit: 'each',
      quantity: 4,
      category: 'hardware',
      source: 'Private source',
    },
    costRevision(p),
  );
  const rows = missingCsv(p)
    .split('\r\n')
    .filter((row) => row.includes('Controller panel stock'));
  assert.equal(rows.length, 2);
  for (const name of ['Dock · Player 1', 'Dock · Player 2']) {
    assert.equal(rows.filter((row) => row.includes(name)).length, 1);
  }
  assert.doesNotMatch(missingCsv(p), /Private source/);
  assert.match(missingCsv(p, true), /Private source/);
});

void test('an unchecked member of a shared spool holds the entire order for review', () => {
  const p = project();
  const print = { ...emptyPrint(), group: 'shared', material: 'PLA', grams: 100 };
  const item: CostItem = {
    id: 'custom-lid',
    name: 'Lid',
    unit: 'parts',
    quantity: 1,
    category: 'printing',
    source: 'Custom',
  };
  const first = addItem(emptyBudget(), item, costRevision(p), { print });
  p.budget = addItem(first, { ...item, id: 'custom-tray', name: 'Tray' }, costRevision(p), {
    print,
  });
  const spool = recordOrder(p, item.id);
  assert.ok(!procurement(p).rows.some((v) => v.line.id === 'custom-tray'));
  p.design.panel.thickness += 0.125;
  p.budget = updateLine(p.budget, spool().line, {});
  assert.equal(spool().line.stale, false);
  assert.equal(spool().state, 'Review');
  assert.equal(spool().missing, 1);
  const tray = required(
    estimate(p.budget, [], costRevision(p)).lines.find((v) => v.id === 'custom-tray'),
  );
  assert.equal(tray.stale, true);
  p.budget = updateLine(p.budget, tray, {});
  assert.equal(spool().missing, 0);
  p.budget = updateLine(p.budget, tray, { print: { ...print, grams: 250 } });
  assert.equal(spool().state, 'Review');
  assert.equal(spool().missing, 1);
});
