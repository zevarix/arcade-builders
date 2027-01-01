import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { stepKits, kitNotes } from '../../.build/editor/editor/assembly-kit.mjs';
import { assemblyStock, purchaseStatus } from '../../.build/editor/editor/assembly-stock.mjs';
import { catalog } from '../../.build/editor/editor/build-parts.mjs';
import { emptyRecords } from '../../.build/editor/editor/build-records.mjs';
import { template } from '../../.build/editor/editor/construction-model.mjs';
import { emptyBudget } from '../../.build/editor/editor/cost-model.mjs';
import { guidePage } from '../../.build/editor/editor/exploded-view.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { reviewWorkshop } from '../../.build/editor/editor/ready-review.mjs';
import { useWorkshop } from '../../.build/editor/editor/ready-storage.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { required } from '../tooling-helpers.mts';

async function dock() {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
  );
  const project: ArtProject = {
    version: 1,
    cabinet: doc,
    design: defaultDesign(),
    artwork: emptyArtwork(),
  };
  const { drawing, parts } = catalog(project);
  return { doc, digest, project, drawing, parts };
}
void test('Tools follow the actual layout, holds, shared orders, controller cases and service targets', async () => {
  const { doc, digest, project, drawing, parts } = await dock();
  const w = newWorkshop(doc, digest);
  required(w.parts[0]).source = 'Private stock record';
  useWorkshop(w);
  try {
    const stock = required(await assemblyStock(project, doc, digest, 'in', parts));
    const { layout } = reviewWorkshop(doc, w, 'in');
    const kits = stepKits(doc, drawing, stock);
    const placed = layout.sheets.flatMap((s, i) => s.parts.map((p) => [p.index, i + 1] as const));
    assert.equal(placed.length, 10);
    for (const [index, n] of placed) {
      const piece = required(stock.list[index - 1]);
      assert.ok(piece.status.startsWith('Sheet ' + n + ' · '), piece.id);
      assert.ok(
        kits.steps.some(
          (k) =>
            k.materials.includes(piece) &&
            k.orders.some(
              (o) =>
                o.line.id.startsWith('shop:sheet:') &&
                o.line.source.split(' · ').at(-1)?.split(', ').includes(piece.id),
            ),
        ),
      );
    }
    const frame = required(kits.steps.find((k) => k.title === 'Dry-fit the shell'));
    assert.ok(frame.orders.some((o) => o.line.id === 'shop:excluded' && o.line.needed === null));
    for (const id of ['P07', 'P08'])
      assert.match(required(frame.materials.find((m) => m.id === id)).status, /^Held/);
    assert.deepEqual(
      kits.steps
        .filter((k) => k.orders.some((o) => o.line.id === 'shop:excluded'))
        .map((k) => k.title),
      [frame.title],
    );
    const sticks = required(kits.steps.find((k) => k.title === 'Seat the controls'));
    assert.equal(sticks.materials.length, 15);
    assert.deepEqual(
      sticks.parts.map((p) => p.code),
      ['D', 'M1', 'M2', 'M3', 'M4'],
    );
    assert.ok(kits.service.some((k) => k.materials.length === 15));
    assert.ok(
      kits.steps.some(
        (k) =>
          k.fittings.some((f) => f.id === 'R1') &&
          k.orders.some((o) => o.line.id === 'shop:fitting:R1'),
      ),
    );
    assert.deepEqual(
      kits.service.map((k) => k.action),
      drawing.service,
    );
    const print = guidePage(drawing, doc.label, digest, kitNotes(kits));
    assert.doesNotMatch(print, /Private stock record/);
    assert.match(print, /Suggested tools/);
    assert.equal(print.match(/Suggested tools/g)?.length, drawing.steps.length);
  } finally {
    useWorkshop();
  }
});
void test('Group totals follow partial and stale purchase records and never mix loose controllers with cabinet scope', async () => {
  const { doc, digest, project, drawing, parts } = await dock();
  const before = required(await assemblyStock(project, doc, digest, 'in', parts));
  const buttons = required(before.purchases.rows.find((o) => o.line.id === 'control:button'));
  const id = buttons.line.id;
  assert.equal(buttons.line.packs, 12);
  const order = {
    id,
    revision: buttons.revision,
    supplier: '',
    status: 'received' as const,
    packs: 5,
  };
  project.records = { ...emptyRecords(), purchases: [order] };
  const kit = async () =>
    stepKits(doc, drawing, await assemblyStock(project, doc, digest, 'in', parts));
  const purchase = async () =>
    required((await kit()).steps.flatMap((k) => k.orders).find((o) => o.line.id === id));
  assert.match(purchaseStatus(await purchase()), /Received · 12 each · 7 packs still needed/);
  order.revision = 'old';
  assert.match(purchaseStatus(await purchase()), /Review · 12 each · 12 packs still needed/);
  project.budget = { ...emptyBudget(), scope: 'controller' };
  assert.equal((await kit()).steps.flatMap((k) => k.orders).length, 0);
  const blocked = stepKits(doc, drawing, null);
  assert.ok(blocked.steps.every((k) => k.tools.length && !k.orders.length && !k.materials.length));
});
void test('An integral shaped controller top follows the same part, pilot and fitting in Budget', async () => {
  const c = structuredClone(await buildLegend(required(legends.find((l) => l.id === 'pedestal'))));
  required(c.geometry).custom = ['top', 'box'];
  c.construction = { stock: {}, operations: [template('deck', 'screw')] };
  const { doc, digest } = await cabinetSnapshot(c);
  const project: ArtProject = {
    version: 1,
    cabinet: doc,
    design: defaultDesign(),
    artwork: emptyArtwork(),
  };
  const { drawing, parts } = catalog(project);
  useWorkshop(newWorkshop(doc, digest));
  try {
    const stock = required(await assemblyStock(project, doc, digest, 'in', parts));
    const kits = stepKits(doc, drawing, stock);
    const controls = required(kits.steps.find((k) => k.title === 'Seat the controls'));
    assert.ok(controls.materials.some((m) => m.code === 'P1'));
    assert.ok(controls.materials.some((m) => m.code === 'GB'));
    assert.ok(controls.fittings.some((f) => f.id === 'Pilot 1'));
    assert.ok(controls.orders.some((o) => o.line.id === 'shop:fitting:Pilot 1'));
    assert.equal(kits.steps.filter((k) => k.fittings.some((f) => f.id === 'Pilot 1')).length, 1);
  } finally {
    useWorkshop();
  }
});
