import { test } from 'node:test';
import assert from 'node:assert/strict';
import { required } from './tests/tooling-helpers.mts';
import { layOutBlanks, type Layout } from './.build/editor/editor/blank-layout.mjs';
import {
  cutSequence,
  sequenceReport,
  sequenceHolds,
  sequencePage,
  type ReadyLabel,
} from './.build/editor/editor/ready-sequence-model.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { stockSchedule } from './.build/editor/editor/construction-stock.mjs';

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
