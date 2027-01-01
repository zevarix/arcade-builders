import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { edges, measureTrim, trimSchedule } from '../../.build/editor/editor/trim-geometry.mjs';
import { blankTrim, validateTrim, type TrimRun } from '../../.build/editor/editor/trim-model.mjs';
import {
  cabinetCodec,
  newCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { fromController } from '../../.build/editor/editor/art-state.mjs';
import { partsPlan } from '../../.build/editor/editor/accessory-plan.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { required } from '../tooling-helpers.mts';
const side: TrimRun = {
  ...blankTrim('left:1'),
  finish: 'molding',
  width: 0.75,
  stock: 0.75,
  slotWidth: 0.0625,
  slotDepth: 0.5,
  offset: 0.375,
};
void test('edge finishes have no implicit slots, including interrupted and bare runs', async () => {
  const shell = await newCabinet(true);
  const edge = required(edges(shell).find((e) => e.id === side.edge));
  assert.equal(measureTrim(side, edge).groove, false);
  assert.equal(measureTrim({ ...side, groove: true }, edge).groove, true);
  const run = { ...side, groove: true, gapStart: 5, gapLength: 2, piece: 12, allowance: 1 };
  const q = measureTrim(run, edge);
  assert.equal(q.net, 32.5);
  assert.equal(q.joins, 2);
  assert.equal(q.count, 4);
  assert.equal(q.purchase, 48);
  assert.deepEqual(q.spans, [
    { from: 0, to: 5 },
    { from: 7, to: 34.5 },
  ]);
  for (const bad of [
    { offset: null },
    { offset: 0.01 },
    { slotDepth: null },
    { stock: 0.25 },
    { gapStart: 35 },
  ]) {
    const item = measureTrim({ ...run, ...bad }, edge);
    assert.equal(item.groove, false);
    assert.ok(item.issues.length > 0);
  }
  assert.equal(measureTrim({ ...run, gapStart: null }, edge).purchase, null);
  assert.equal(measureTrim({ ...run, piece: 0.5 }, edge).purchase, null);
  assert.equal(measureTrim(blankTrim(side.edge), edge).purchase, 0);
  assert.equal(measureTrim(run).purchase, null);
  assert.throws(() => validateTrim([run, run]));
  assert.throws(() => validateTrim([{ ...run, finish: 'band' }]));
  assert.throws(() => validateTrim([{ ...run, edge: 'left:8' }]));
  assert.throws(() => validateTrim([{ ...run, waste: -1 }]));
});
void test('analytic arcs join at the tangents and partial gaps exclude only covered length', async () => {
  const design = defaultDesign();
  const c = await newCabinet(true, design);
  const paths = edges(c).filter((e) => e.id.startsWith('controller:'));
  assert.equal(paths.length, 4);
  const p = design.panel;
  const measures = paths.map((e) => measureTrim({ ...side, edge: e.id, radius: p.radius + 1 }, e));
  assert.ok(
    Math.abs(
      measures.reduce((s, m) => s + required(m.net), 0) -
        (2 * (p.width + p.depth) - (8 - 2 * Math.PI) * p.radius),
    ) < 1e-8,
  );
  const edge = required(paths[0]);
  const run = {
    ...side,
    edge: edge.id,
    radius: p.radius + 1,
    gapStart: required(edge.straight),
    gapLength: p.radius,
  };
  const item = measureTrim(run, edge);
  assert.equal(item.straight, edge.straight);
  assert.ok(Math.abs(required(item.arc) - (Math.PI / 2 - 1) * p.radius) < 1e-9);
  assert.ok(item.issues.some((issue) => issue.includes('tighter')));
});
void test('cabinet version six restores edits and edge quantities instead of doubling a perimeter', async () => {
  const design = defaultDesign();
  const c: Cabinet = {
    ...(await newCabinet(true, design)),
    schemaVersion: 6,
    trim: [{ ...side, groove: true }, blankTrim('controller:1')],
  };
  const doc = await cabinetCodec.parse(await cabinetCodec.serialize(c));
  assert.deepEqual(doc.trim, c.trim);
  const items = costItems({ ...fromController(design), cabinet: doc }, 'combined');
  assert.ok(!items.some((row) => row.id === 'trim:sides' || row.id === 'trim:controller'));
  assert.equal(
    items.find((row) => row.id === 'edge:left:1')?.quantity,
    required(trimSchedule(c)[0]?.purchase) / 12,
  );
  assert.match(await partsPlan(doc, 'in'), /Requested slots/);
  assert.doesNotMatch(await partsPlan({ ...doc, trim: [side] }, 'mm'), /Requested slots/);
});
