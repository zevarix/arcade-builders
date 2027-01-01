import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as pdf from 'pdf-lib';
import { required } from '../tooling-helpers.mts';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { references, validateProject } from '../../.build/editor/editor/art-model.mjs';
import { fromController } from '../../.build/editor/editor/art-state.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import {
  stageArtArchive,
  buildArtArchive,
  readArtZip,
} from '../../.build/editor/editor/art-archive.mjs';
import { sharedProject, publicCopy } from '../../.build/editor/editor/build-privacy.mjs';
import { emptyBudget, estimate, removeLine } from '../../.build/editor/editor/cost-model.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import {
  newWorkshop,
  readWorkshop,
  workshopDigest,
} from '../../.build/editor/editor/ready-record.mjs';
import { cutSequence, sequenceReport } from '../../.build/editor/editor/ready-sequence-model.mjs';
import { shortKerfs } from '../../.build/editor/editor/blank-replay.mjs';
import { reviewWorkshop } from '../../.build/editor/editor/ready-review.mjs';
import { linkWorkshop } from '../../.build/editor/editor/ready-storage.mjs';
import { layoutPage } from '../../.build/editor/editor/blank-layout.mjs';
import { shopPacket } from '../../.build/editor/editor/ready-packet.mjs';

async function example(id = 'dock-32') {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === id))),
  );
  const w = newWorkshop(doc, digest);
  return { doc, digest, w };
}

void test('Both stepped returns have their own material, grain, thickness and evidence', async () => {
  let stepped = 0;
  for (const l of legends) {
    const { doc, w, digest } = await example(l.id);
    const original = reviewWorkshop(doc, w, 'in');
    assert.ok(!original.gates.materialReady && w.checks.some((x) => !x), l.id);
    assert.ok(original.issues.length, l.id);
    assert.deepEqual(
      w.parts.map((s) => s.id),
      w.pieces.map((s) => s.id),
    );
    if (original.rows.filter((r) => r.key === 'front').length !== 3) continue;
    stepped++;
    const a = required(w.parts[4]),
      b = required(w.parts[5]);
    const before = await workshopDigest(w);
    a.material = 'Baltic birch';
    a.thickness = 0.469;
    a.basis = 'Measured';
    a.source = 'Caliper A';
    a.grain = 'locked';
    b.material = 'Maple';
    b.thickness = 0.705;
    b.basis = 'Measured';
    b.source = 'Caliper B';
    b.grain = 'free';
    assert.notEqual(await workshopDigest(w), before);
    const saved = readWorkshop(JSON.stringify(w), doc, digest);
    const plan = reviewWorkshop(doc, saved, 'mm');
    assert.deepEqual(
      plan.rows.slice(4, 6).map((r) => [r.material, r.thickness, r.grain]),
      [
        ['Baltic birch', 0.469, 'locked'],
        ['Maple', 0.705, 'free'],
      ],
      l.id,
    );
    assert.deepEqual(saved.parts.slice(4, 6), [a, b]);
    assert.throws(() =>
      readWorkshop(JSON.stringify({ ...w, parts: [b, ...w.parts.slice(1)] }), doc, digest),
    );
  }
  assert.equal(stepped, 47);
});

void test('Legacy workshops keep original holds and progress, without implying measured stock', async () => {
  const { doc, w, digest } = await example();
  const old: Record<string, unknown> = { ...w, format: 'arcade-workshop-v1' };
  delete old['parts'];
  required(w.pieces[0]).marks[0] = 'Done';
  w.stock.cross = 0.5;
  const restored = readWorkshop(JSON.stringify(old), doc, digest);
  assert.equal(restored.format, 'arcade-workshop-v2');
  assert.deepEqual(restored.pieces, w.pieces);
  assert.deepEqual(restored.decisions, w.decisions);
  assert.ok(restored.parts.every((p) => p.basis === 'Unknown' && !p.material));
  assert.equal(required(restored.parts[4]).thickness, null);
  const plan = reviewWorkshop(doc, restored, 'in');
  assert.equal(required(plan.labels[4]).thickness, 0.5);
  assert.equal(plan.gates.materialReady, false);
});

void test('Dock compact 32 shares one revision with purchase lines and a private Project Studio archive', async () => {
  const { doc, w, digest } = await example();
  const i = w.decisions.indexOf('Hold', 7);
  assert.equal(i, 7);
  const pane = required(w.parts[i]);
  w.decisions[i] = 'Replaced';
  pane.material = 'Acrylic';
  pane.thickness = 0.125;
  const pending = reviewWorkshop(doc, w, 'in');
  assert.equal(pending.layout.resolved.length, 0);
  assert.equal(required(pending.purchase.find((r) => r.id === 'shop:insert:P08')).quantity, null);
  pane.source = 'Private glazing reference';
  pane.basis = 'Measured';
  const plan = reviewWorkshop(doc, w, 'in');
  assert.equal(plan.layout.resolved.length, 1);
  const drawing = layoutPage(plan.layout, 'in', doc.label, digest);
  assert.match(drawing, /Replaced by insert/);
  assert.ok(!drawing.includes(pane.source));
  assert.equal(plan.layout.excluded.length, 1);
  assert.equal(required(plan.purchase.find((r) => r.id === 'shop:insert:P08')).quantity, 1);
  assert.equal(plan.layout.sheets.flatMap((s) => s.parts).length, 10);
  const workshop = required(await linkWorkshop(doc, { record: w, items: [{ quantity: 9999 }] }));
  const project = { ...fromController(defaultDesign()), cabinet: doc, workshop };
  const copy = await sharedProject(project, publicCopy());
  assert.ok(!copy.workshop && !JSON.stringify(copy).includes(pane.source));
  const privateCopy = await sharedProject(project, {
    notes: true,
    costs: true,
    measurements: true,
  });
  const zip = await buildArtArchive(privateCopy, references(privateCopy), new ArtSources());
  const { project: restored } = await stageArtArchive(
    zip,
    validateProject,
    references,
    fromController,
  );
  assert.deepEqual(restored.workshop, workshop);
  assert.equal(workshop.revision, await workshopDigest(w));
  const items = costItems(restored, 'cabinet');
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  assert.equal(
    items
      .filter((i) => i.id.startsWith('shop:sheet:'))
      .reduce((n, i) => n + required(i.quantity), 0),
    plan.layout.sheets.length,
  );
  assert.ok(!items.some((i) => i.id.startsWith('stock:return-')));
  assert.deepEqual(
    items
      .filter((i) => i.id.startsWith('shop:'))
      .map((i) => i.id)
      .sort(),
    plan.purchase.map((i) => i.id).sort(),
  );
  w.decisions[i] = 'Opening';
  assert.ok(!reviewWorkshop(doc, w, 'in').purchase.some((r) => r.id === 'shop:insert:P08'));
  w.decisions[i] = 'Buy';
  assert.equal(reviewWorkshop(doc, w, 'in').layout.resolved.length, 1);
  w.decisions[i] = 'Include';
  w.decisions[6] = 'Include';
  Object.assign(required(w.parts[6]), { material: 'Birch', thickness: 0.75 });
  const all = reviewWorkshop(doc, w, 'in');
  assert.equal(all.layout.excluded.length, 0);
  assert.equal(all.gates.constructionReady, false);
  assert.ok(!all.gates.materialReady && w.checks.some((x) => !x));
});

void test('Shop packet ties both backup files, purchasing, labels, tile pages and proof to a single job', async () => {
  const { doc, w, digest } = await example();
  w.decisions[7] = 'Replaced';
  const revision = await workshopDigest(w);
  for (const unit of ['mm', 'in'] as const) {
    const packet = await shopPacket(doc, w, unit, pdf);
    const files = readArtZip(new Uint8Array(await packet.arrayBuffer()));
    const text = (name: string) => new TextDecoder().decode(required(files.get(name)));
    assert.equal(text('cabinet.json'), (await cabinetSnapshot(doc)).json);
    assert.deepEqual(readWorkshop(text('workshop.json'), doc, digest), w);
    for (const name of [
      'read-first.txt',
      '01-stock-and-assembly.html',
      '02-sheet-cuts.html',
      '03-labels.html',
      '04-fit-sheet.html',
      '05-machining.html',
    ]) {
      const body = text(name);
      assert.ok(body.includes(revision), name);
      assert.doesNotMatch(body, /<script|<iframe|NaN/);
    }
    assert.match(text('01-stock-and-assembly.html'), /Missing purchase specification/);
    assert.match(text('03-labels.html'), /Specify material, thickness and source/);
    const drawings = [...files].filter(([name]) => name.endsWith('.pdf'));
    assert.ok(files.has('proof.pdf') && drawings.length > 3);
    for (const [name, bytes] of drawings) {
      const drawing = await pdf.PDFDocument.load(bytes);
      assert.equal(
        drawing.catalog.getViewerPreferences()?.getPrintScaling(),
        pdf.PrintScaling.None,
      );
      if (name === 'proof.pdf') assert.equal(drawing.getPageCount(), 1);
      for (const page of drawing.getPages()) {
        const [width, height] = unit === 'mm' ? [595.28, 841.89] : [612, 792];
        assert.ok(
          Math.abs(page.getWidth() - required(width)) < 0.1 &&
            Math.abs(page.getHeight() - required(height)) < 0.1,
          name,
        );
      }
    }
  }
});

void test('Removing a material in Budget cannot remove the next sheet or framing group after replanning', async () => {
  const { doc, w } = await example();
  const back = required(w.parts[11]);
  back.material = 'Pine';
  const rail = required(w.parts[w.decisions.length]);
  rail.material = 'Oak';
  const initial = reviewWorkshop(doc, w, 'in').purchase;
  let budget = emptyBudget();
  for (const name of ['Pine', 'Oak']) {
    const line = required(
      estimate(budget, initial, 'before').lines.find((l) => l.name.includes(name)),
    );
    budget = removeLine(budget, line);
  }
  w.decisions[11] = 'Hold';
  rail.material = 'Timber';
  const updated = reviewWorkshop(doc, w, 'in').purchase;
  const result = estimate(budget, updated, 'after');
  const materials = result.lines.filter((l) => /^shop:(sheet|linear):/.test(l.id) && !l.orphan);
  assert.ok(materials.some((l) => l.name.includes('Plywood')));
  assert.ok(materials.some((l) => l.name.includes('Timber')));
  assert.ok(materials.every((l) => !l.removed));
});

void test('Metric measurements keep the same sheet group and shell fit at 19.05 mm', async () => {
  const { doc, w } = await example('mk2');
  const initial = reviewWorkshop(doc, w, 'in');
  const sheetIds = (plan: typeof initial) =>
    plan.purchase.map((r) => r.id).filter((id) => id.startsWith('shop:sheet:'));
  for (const i of [0, 1, 6]) required(w.parts[i]).thickness = 19.05 / 25.4;
  const mm = reviewWorkshop(doc, w, 'mm');
  const mismatch = /Side stock differs|Match the installed player panel/;
  assert.doesNotMatch(mm.issues.join(), mismatch);
  assert.deepEqual(sheetIds(mm), sheetIds(initial));
  required(w.parts[0]).thickness = 19 / 25.4;
  assert.match(reviewWorkshop(doc, w, 'mm').issues.join(), mismatch);
});

void test('Secondary sheets preserve grain, dimensions, replays and purchase quantities on all 51 cabinets', async () => {
  assert.equal(legends.length, 51);
  for (const preset of legends) {
    const { doc, digest, w } = await example(preset.id);
    const baseline = reviewWorkshop(doc, w, 'in');
    const original = JSON.stringify(w);
    const revision = await workshopDigest(w);
    assert.ok(!original.includes('"alternate"'));
    for (const alternate of ['48x120', '60x60', '60x96', '72x96'] as const) {
      w.stock.alternate = alternate;
      const restored = readWorkshop(JSON.stringify(w), doc, digest);
      assert.deepEqual(restored, w);
      assert.notEqual(await workshopDigest(w), revision);
      const { layout, rows, purchase } = reviewWorkshop(doc, restored, 'in');
      assert.ok(layout.excluded.length <= baseline.layout.excluded.length);
      const seen = new Set<number>();
      const replay = cutSequence(layout);
      for (const [i, sheet] of layout.sheets.entries()) {
        const size = required(sheet.size);
        assert.ok(['48x96', alternate].includes(size.width + 'x' + size.length));
        const cuts = required(replay[i]);
        assert.equal(cuts.blanks.size, sheet.parts.length);
        const start = required(cuts.cuts[0]).source;
        assert.deepEqual([start.w, start.h], [size.width, size.length]);
        for (const p of sheet.parts) {
          const row = required(rows[p.index - 1]);
          assert.ok(!seen.has(p.index) && cuts.blanks.has(p.index));
          seen.add(p.index);
          assert.equal(p.turned, false);
          assert.equal(row.material, sheet.material);
          assert.equal(row.thickness, sheet.thickness);
          assert.ok(p.x >= w.stock.edge && p.y >= w.stock.edge);
          assert.ok(p.x + p.w <= size.width - w.stock.edge + 1e-8);
          assert.ok(p.y + p.h <= size.length - w.stock.edge + 1e-8);
        }
      }
      assert.equal(seen.size + layout.excluded.length + layout.resolved.length, rows.length);
      assert.equal(
        shortKerfs(
          replay.flatMap((r) => r.cuts),
          w.stock.kerf,
        ).length,
        layout.shortCuts,
      );
      const sheets = purchase.filter((r) => r.id.startsWith('shop:sheet:'));
      assert.equal(
        sheets.reduce((n, r) => n + required(r.quantity), 0),
        layout.sheets.length,
      );
      assert.equal(new Set(sheets.map((r) => r.id)).size, sheets.length);
    }
    delete w.stock.alternate;
    assert.equal(JSON.stringify(w), original);
    assert.deepEqual(reviewWorkshop(doc, w, 'in').layout, baseline.layout);
  }
});

void test('Gravity lane mixes wide sides with smaller stock, keeping size-specific quotes and validating imports', async () => {
  const { doc, digest, w } = await example('pinball');
  const base = reviewWorkshop(doc, w, 'in');
  const original = required(base.purchase.find((r) => r.id.startsWith('shop:sheet:')));
  w.stock.alternate = '60x96';
  const { layout, labels } = reviewWorkshop(doc, w, 'in');
  const report = sequenceReport(layout, 'in', labels);
  assert.equal(layout.excluded.length, base.layout.excluded.length - 2);
  for (const width of [48, 60]) {
    const sheet = required(report.sheets.find((s) => s.title.includes(width + ' in × 96 in')));
    assert.ok(sheet.svg.includes('viewBox="0 0 ' + width + ' 96"'));
  }
  const workshop = required(await linkWorkshop(doc, { record: w }));
  const project = { ...fromController(defaultDesign()), cabinet: doc, workshop };
  const restored = await validateProject(project);
  assert.deepEqual(restored.workshop, workshop);
  const items = costItems(project, 'cabinet');
  const sheets = items.filter((r) => r.id.startsWith('shop:sheet:'));
  assert.equal(sheets.length, 2);
  assert.equal(sheets.find((r) => r.id === original.id)?.quantity, 1);
  const wide = required(sheets.find((r) => r.name.includes('60 in × 96 in')));
  assert.equal(wide.quantity, 3);
  assert.notEqual(wide.id, original.id);
  assert.ok(items.some((r) => r.id === 'shop:excluded' && r.quantity === null));
  const bad = (stock: object) => readWorkshop(JSON.stringify({ ...w, stock }), doc, digest);
  for (const alternate of ['48x96', 5, null, ['60x96'], '__proto__'])
    assert.throws(() => bad({ ...w.stock, alternate }), /Invalid workshop/);
  assert.throws(() => bad({ ...w.stock, width: 90, length: 90, edge: 30 }), /Invalid workshop/);
});
