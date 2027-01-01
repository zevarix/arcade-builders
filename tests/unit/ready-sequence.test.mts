import { test } from 'node:test';
import assert from 'node:assert/strict';
import { required } from '../tooling-helpers.mts';
import { compareStocks } from '../../.build/editor/editor/ready-options.mjs';
import { geometryChange, cabinetGeometry } from '../../.build/editor/editor/cabinet-geometry.mjs';
import {
  layOutBlanks,
  layoutPage,
  comparison,
  type Layout,
} from '../../.build/editor/editor/blank-layout.mjs';
import {
  cutSequence,
  sequenceReport,
  sequenceHolds,
  sequencePage,
  type ReadyLabel,
} from '../../.build/editor/editor/ready-sequence-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { stockSchedule } from '../../.build/editor/editor/construction-stock.mjs';

const sheet = { width: 20.625, length: 10.5, edge: 0.25, kerf: 0.125, cross: null, rotate: false };
const blank = { key: 'left', label: 'Side', width: 10, span: 10, thickness: 0.75 } as const;
const label: ReadyLabel = {
  id: 'P01',
  name: 'Side',
  width: 10,
  span: 10,
  thickness: 0.75,
  step: 'Fit sides',
  face: 'Left',
  status: 'Planned',
};
interface Rectangle {
  x: number;
  y: number;
  w: number;
  h: number;
}
function same(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-8, a + ' differs from ' + b);
}
function replay(layout: Layout) {
  const { width, length, kerf } = layout.stock;
  for (const [i, sequence] of cutSequence(layout).entries()) {
    const s = required(layout.sheets[i]);
    const active = new Map<string, Rectangle>([[sequence.id, { x: 0, y: 0, w: width, h: length }]]);
    for (const [n, step] of sequence.cuts.entries()) {
      assert.equal(step.number, n + 1);
      const r = required(active.get(step.source.id));
      active.delete(step.source.id);
      const { x, y, w, h } = r;
      same(x, step.source.x);
      same(y, step.source.y);
      same(w, step.source.w);
      same(h, step.source.h);
      const vertical = step.from === 'left' || step.from === 'right';
      const residual = (vertical ? w : h) - step.size;
      assert.ok(residual > 0);
      same(step.loss, Math.min(residual, kerf));
      const keep = {
        x: step.from === 'right' ? x + residual : x,
        y: step.from === 'bottom' ? y + residual : y,
        w: vertical ? step.size : w,
        h: vertical ? h : step.size,
      };
      assert.ok(!active.has(step.keep.id));
      active.set(step.keep.id, keep);
      if (residual > kerf + 1e-8) {
        const other = required(step.other);
        const shape = {
          x: step.from === 'left' ? x + step.size + kerf : x,
          y: step.from === 'top' ? y + step.size + kerf : y,
          w: vertical ? residual - kerf : w,
          h: vertical ? h : residual - kerf,
        };
        same(shape.x, other.x);
        same(shape.y, other.y);
        same(shape.w, other.w);
        same(shape.h, other.h);
        assert.ok(!active.has(other.id));
        if (!step.trim) active.set(other.id, shape);
      } else assert.equal(step.other, null);
    }
    assert.equal(sequence.blanks.size, s.parts.length);
    assert.equal(sequence.remainders.length, s.free.length);
    for (const part of s.parts) {
      const b = required(sequence.blanks.get(part.index));
      const piece = required(active.get(b.cut ? b.id : sequence.id));
      same(piece.x, part.x);
      same(piece.y, part.y);
      same(piece.w, part.w);
      same(piece.h, part.h);
      active.delete(b.cut ? b.id : sequence.id);
    }
    for (const [k, offcut] of s.free.entries()) {
      const piece = required(active.get(sequence.id + '-R' + (k + 1)));
      same(piece.x, offcut.x);
      same(piece.y, offcut.y);
      same(piece.w, offcut.w);
      same(piece.h, offcut.h);
      active.delete(sequence.id + '-R' + (k + 1));
    }
    assert.equal(active.size, 0);
  }
}
void test('Two blanks share one separating cut after four margin trims with no phantom remnant', () => {
  const layout = layOutBlanks([blank, blank], sheet);
  replay(layout);
  const plan = required(cutSequence(layout)[0]);
  assert.deepEqual(
    plan.cuts.map((c) => [c.from, c.size]),
    [
      ['right', 20.375],
      ['left', 20.125],
      ['bottom', 10.25],
      ['top', 10],
      ['left', 10],
    ],
  );
  assert.equal(plan.blanks.get(2)?.cut, 5);
  assert.deepEqual(sequenceHolds(layout), []);
  assert.match(sequenceHolds(layOutBlanks([blank], { ...sheet, kerf: 0 })).join(), /Zero kerf/);
  assert.match(
    sequenceHolds(layOutBlanks([blank], { ...sheet, width: 10.55 })).join(),
    /full kerf/,
  );
  const whole = layOutBlanks([blank], { ...sheet, width: 10, length: 10, edge: 0 });
  replay(whole);
  assert.equal(cutSequence(whole)[0]?.cuts.length, 0);
  assert.match(sequenceReport(whole, 'in', [label]).pieces.flat().join(), /Whole sheet/);
});
void test('Replay the selected sheet, respecting orientation, distinct stock, retained edges and each possible offcut', () => {
  for (const rotate of [true, false]) {
    for (const edge of [0, 0.1, 0.25, 3 / 25.4]) {
      for (const kerf of [0, 0.125, 3 / 25.4]) {
        const rows = [
          blank,
          { ...blank, width: 6, span: 8 },
          { ...blank, width: 5, span: 12 },
          { ...blank, width: 4, span: 2 },
          { ...blank, width: 8, span: 4, thickness: 0.5 },
        ];
        const plan = layOutBlanks(rows, { ...sheet, width: 18, length: 16, edge, kerf, rotate });
        replay(plan);
        assert.deepEqual(
          cutSequence(plan),
          cutSequence(layOutBlanks(rows, { ...sheet, width: 18, length: 16, edge, kerf, rotate })),
        );
      }
    }
  }
});
void test('All 51 cabinet presets can replay cuts against placed stock in both grain modes', async () => {
  assert.equal(legends.length, 51);
  for (const preset of legends) {
    const rows = stockSchedule(await buildLegend(preset));
    for (const rotate of [true, false]) {
      const layout = layOutBlanks(rows, { ...sheet, width: 48, length: 96, cross: 0.75, rotate });
      replay(layout);
      const report = sequenceReport(
        layout,
        'in',
        rows.map((r, i) => ({ ...label, id: 'P' + i, name: r.label })),
      );
      assert.equal(report.pieces.length + layout.excluded.length, rows.length, preset.id);
      assert.equal(report.remnants.length, layout.sheets.flatMap((s) => s.free).length, preset.id);
    }
  }
});
void test('Print current identity, shop dimensions and status with no tags for held, excluded or replaced blanks', () => {
  const layout = layOutBlanks(
    [
      { ...blank, label: '<script>', width: 7, span: 18 },
      { ...blank, width: 100 },
    ],
    { ...sheet, rotate: true },
  );
  const report = sequenceReport(layout, 'mm', [
    { ...label, id: '<img>', name: 'P1 & P2', width: 7, span: 18 },
    { ...label, name: 'Too big' },
    { ...label, id: 'F01', name: 'Rear rail', sheet: false },
    { ...label, id: 'F02', name: 'Discard me', status: 'Replaced', sheet: false },
    { ...label, id: 'F03', name: 'Skip me', status: 'Held', sheet: false },
  ]);
  assert.equal(report.pieces.length, 2);
  const hash = 'a'.repeat(64);
  const tags = sequencePage(report, hash, true);
  const plan = sequencePage(report, hash);
  for (const html of [tags, plan]) {
    assert.ok(html.includes(hash));
    assert.doesNotMatch(html, /<script|<img|Discard me|Skip me/);
    assert.match(html, /&lt;img&gt;/);
    assert.match(html, /Too large/);
    assert.match(html, /S1-R1/);
  }
  assert.match(tags, /177.8 mm × 457.2 mm/);
  assert.match(tags, /P1 &amp; P2/);
  assert.match(tags, /90° on sheet/);
  assert.match(tags, /Rear rail/);
  assert.match(plan, /Cut 1/);
  assert.match(plan, /457.2 mm × 177.8 mm/);
});

void test('Prefer a replayable cut to a shorter bill that leaves less than one kerf', () => {
  const stock = { ...sheet, width: 20.68 };
  const result = layOutBlanks([blank, blank], stock);
  assert.equal(result.baseline, 1);
  assert.equal(result.baselineShort, 1);
  assert.equal(result.shortCuts, 0);
  assert.equal(result.sheets.length, 2);
  assert.match(comparison(result), /1 extra sheet/);
  replay(result);
  const narrow = layOutBlanks([blank], { ...stock, edge: 0.1 });
  assert.equal(narrow.shortCuts, 4);
  assert.match(sequenceHolds(narrow).join(), /cut 1, 2, 3, 4/);
  assert.equal(narrow.stock.kerf, 0.125);
});

void test('Keep material lots, part grain, held blanks and supplied inserts distinct', () => {
  const tall = { ...blank, span: 18 };
  const locked = layOutBlanks([{ ...tall, grain: 'locked' }], { ...sheet, rotate: true });
  assert.ok(
    compareStocks(locked).every((l) => l.sheets.every((s) => s.parts.every((p) => !p.turned))),
  );
  assert.equal(locked.excluded[0]?.reason, 'Too large with grain locked');
  const materials = layOutBlanks(
    [
      { ...blank, material: '<wood>' },
      { ...blank, material: 'MDF' },
      { ...blank, material: 'MDF' },
      { ...tall, grain: 'free', material: '<wood>' },
      { ...tall, thickness: null, disposition: 'unresolved', explanation: 'Check joinery' },
      {
        ...tall,
        thickness: null,
        external: true,
        disposition: 'unresolved',
        explanation: 'Opening source missing',
      },
      { ...blank, disposition: 'resolved', explanation: 'Glazing & trim' },
    ],
    sheet,
  );
  replay(materials);
  assert.equal(materials.sheets.length, 3);
  assert.equal(materials.sheets.find((s) => s.material === 'MDF')?.parts.length, 2);
  assert.equal(materials.sheets.flatMap((s) => s.parts).find((p) => p.index === 4)?.turned, true);
  assert.equal(materials.resolved.length, 1);
  assert.equal(materials.excluded.length, 2);
  assert.equal(
    materials.excluded.find((f) => f.reason.includes('Opening'))?.reason,
    'Opening source missing',
  );
  assert.match(
    materials.excluded.map((e) => e.reason).join(),
    /Check joinery · Supply stock thickness · Too large with grain locked/,
  );
  const html = layoutPage(materials, 'in', 'Parts', 'b'.repeat(64));
  assert.match(html, /Glazing &amp; trim/);
  assert.match(html, /&lt;wood&gt;/);
  assert.doesNotMatch(html, /<wood>/);
  const sequence = sequencePage(
    sequenceReport(materials, 'in', Array<ReadyLabel>(7).fill(label)),
    'b'.repeat(64),
  );
  assert.match(sequence, /&lt;wood&gt;/);
  assert.doesNotMatch(sequence, /<wood>/);
});

void test('Compare stock and replay all 51 measured-size studies without silently rotating or splitting', async () => {
  const expected = new Map([
    ['tempest', 4],
    ['championship-sprint', 4],
    ['opposed', 2],
  ]);
  const tooWide: string[] = [];
  const residual: string[] = [];
  const wideBacks: string[] = [];
  for (const preset of legends) {
    const doc = await buildLegend(preset);
    const rows = stockSchedule(doc);
    const stock = { ...sheet, width: 48, length: 96, cross: required(rows[0]).thickness };
    const base = layOutBlanks(rows, stock);
    const before = structuredClone(base);
    const options = compareStocks(base);
    assert.deepEqual(before, base);
    if (expected.has(preset.id))
      assert.equal(base.sheets.length, expected.get(preset.id), preset.id);
    if (base.excluded.length) tooWide.push(preset.id);
    const sixty = required(options.find((l) => l.stock.width === 60 && !l.stock.rotate));
    if (sixty.excluded.length) residual.push(preset.id);
    for (const option of options) {
      if (
        (preset.id === 'tempest' && option.stock.width === 60) ||
        (preset.id === 'pinball' && option.stock.width === 48 && option.stock.rotate)
      )
        assert.equal(option.sheets.length, 2);
      assert.equal(option.stock.kerf, stock.kerf);
      assert.equal(option.stock.edge, stock.edge);
      if (!option.stock.rotate)
        assert.ok(option.sheets.every((s) => s.parts.every((p) => !p.turned)));
      replay(option);
      const placed = option.sheets.flatMap((s) => s.parts.map((p) => p.index));
      assert.equal(new Set(placed).size, placed.length);
      assert.equal(placed.length + option.excluded.length, rows.length, preset.id);
      assert.deepEqual(sequenceHolds(option), [], preset.id);
    }
    if (preset.id === 'pinball') {
      assert.equal(base.excluded.length, 2);
      assert.equal(sixty.excluded.length, 0);
      assert.ok(base.excluded.every((e) => e.reason === 'Too large in either orientation'));
    }
    if (base.excluded.some((e) => e.name === 'Back')) {
      // A box-only edit cannot make an oversize back fit or replace its supports.
      const shape = structuredClone(required(cabinetGeometry(doc)));
      shape.box = shape.box.map((p) => ({ ...p, x: p.x * 1.2 }));
      const edited = stockSchedule(geometryChange(doc, shape));
      const turned = layOutBlanks(edited, { ...stock, rotate: true });
      assert.ok(
        turned.excluded.some(
          (e) => e.name === 'Back' && e.reason === 'Too large in either orientation',
        ),
      );
      wideBacks.push(preset.id);
    }
    if (preset.id === 'off-road' || preset.id === 'xmen') {
      const gross = preset.id === 'off-road' ? 60.5 : 87;
      const all = required(options.find((l) => l.stock.width === gross && !l.stock.rotate));
      assert.equal(all.excluded.length, 0);
      const reduced = layOutBlanks(rows, { ...stock, width: gross - 0.001 });
      assert.ok(reduced.excluded.some((e) => e.name === 'Back'));
    }
  }
  assert.equal(legends.length, 51);
  assert.equal(wideBacks.length, 8);
  assert.equal(tooWide.length, 9);
  assert.deepEqual(residual.sort(), ['off-road', 'xmen']);
});

void test('A decimal remainder of exactly one blade width is feasible in both units, a genuine shortfall stays visible', () => {
  for (const [width, length, edge, kerf, size] of [
    [48, 96, 0.25, 0.12, 47.38],
    [1220 / 25.4, 2440 / 25.4, 5 / 25.4, 3.2 / 25.4, 1206.8 / 25.4],
  ] as const) {
    const stock = { ...sheet, width, length, edge, kerf };
    const stockPlan = (w: number) =>
      layOutBlanks([{ ...blank, width: w, span: 600 / 25.4 }], stock);
    const plan = stockPlan(size);
    assert.equal(plan.shortCuts, 0);
    assert.deepEqual(sequenceHolds(plan), []);
    replay(plan);
    const tooClose = stockPlan(size + 0.00001);
    assert.equal(tooClose.shortCuts, 1);
    assert.match(sequenceHolds(tooClose).join(), /full kerf/);
  }
});
