import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { required } from './tests/tooling-helpers.mts';
import { newCabinet, type Cabinet } from './.build/editor/editor/cabinet-model.mjs';
import { template, type Operation } from './.build/editor/editor/construction-model.mjs';
import { jointReview, newJoints, readJoints } from './.build/editor/editor/ready-joints.mjs';
import { stockSchedule } from './.build/editor/editor/construction-stock.mjs';
import { layOutBlanks } from './.build/editor/editor/blank-layout.mjs';
import { inspectPanel } from './.build/editor/editor/construction-geometry.mjs';

import { newWorkshop } from './.build/editor/editor/ready-record.mjs';
import { reviewWorkshop } from './.build/editor/editor/ready-review.mjs';
import { sequencePage, sequenceReport } from './.build/editor/editor/ready-sequence-model.mjs';

async function build(...operations: Operation[]): Promise<Cabinet> {
  const c = await newCabinet(true);
  return {
    ...c,
    schemaVersion: 8,
    shell: { ...c.shell, width: 31.5 },
    construction: { stock: { base: 0.75, back: 0.75 }, operations },
  };
}
function recess(panel: 'left' | 'right', kind: 'dado' | 'groove' | 'rabbet' = 'dado') {
  return { ...template(panel, kind), length: 28, x: 0, y: 0, width: 0.75 };
}
function paired(c: Cabinet) {
  const data = newJoints(c);
  for (const p of data.pairs) {
    p.target = 2;
    p.gap = 0;
  }
  return data;
}
void test('Net width includes only explicitly assigned ends and flows into the actual layout in canonical inches', async () => {
  const c = await build(recess('left'), recess('right', 'rabbet'));
  const initial = JSON.stringify(c);
  const original = stockSchedule(c);
  const unknown = jointReview(c, newJoints(c));
  assert.ok(unknown.holds.some((s) => s.includes('Choose the mating blank')));
  assert.deepEqual(unknown.rows, original);
  const data = paired(c);
  const result = jointReview(c, data);
  assert.equal(result.rows[2]?.width, 30.5);
  assert.equal(result.rows[2]?.span, 28);
  assert.deepEqual(result.holds, []);
  assert.equal(result.rows[0]?.width, original[0]?.width);
  const metric = jointReview(c, data, 'mm');
  assert.deepEqual(metric.rows, result.rows);
  assert.match(metric.notes.join(' '), /774.7 mm/);
  const layout = layOutBlanks(result.rows, {
    width: 48,
    length: 96,
    edge: 0.5,
    kerf: 0.125,
    cross: null,
    rotate: false,
  });
  assert.equal(layout.sheets.flatMap((s) => s.parts).find((r) => r.index === 3)?.w, 30.5);
  required(data.pairs[0]).gap = 0.03125;
  assert.equal(jointReview(c, data).rows[2]?.width, 30.46875);
  required(data.pairs[1]).target = -1;
  required(data.pairs[1]).gap = null;
  assert.equal(jointReview(c, data).rows[2]?.width, 30.21875);
  assert.equal(JSON.stringify(c), initial);
});
void test('Different recess depths are independent. Detect invalid widths, short shoulders, bad directions, duplicates, depth and offsets', async () => {
  const left = recess('left', 'groove');
  const right = { ...recess('right'), depth: 0.375 };
  const c = await build(left, right);
  const pair = paired(c);
  assert.equal(jointReview(c, pair).rows[2]?.width, 30.625);
  const short = await build({ ...left, length: 8 });
  assert.match(jointReview(short, paired(short)).holds.join(' '), /shoulder/);
  for (const other of [
    { ...right, x: 1, length: 26 },
    { ...right, width: 0.25 },
    { ...right, depth: 0.75 },
    { ...right, direction: 'along' as const },
    left,
  ]) {
    const next = await build(left, other);
    const report = jointReview(next, paired(next));
    assert.deepEqual(report.blocked, [2]);
    assert.equal(report.rows[2]?.width, 30);
  }
  for (const gap of [null, 0.25, 0.5]) {
    required(pair.pairs[0]).gap = gap;
    assert.deepEqual(jointReview(c, pair).blocked, [2]);
  }
  const blank = await build(left);
  const target = required(blank.construction);
  delete target.stock.base;
  assert.deepEqual(jointReview(blank, paired(blank)).blocked, [2]);
});
void test('Fastener review maps pilot positions and shank envelopes without changing the source drawing', async () => {
  const screw = { ...template('left', 'screw'), x: 4, y: 6 };
  const c = await build(screw);
  const data = newJoints(c),
    drive = required(data.screws[0]);
  assert.match(jointReview(c, data).holds.join(' '), /missing dimensions/);
  Object.assign(drive, { entry: 0.5, length: 0.75, diameter: 0.1875 });
  const report = jointReview(c, data);
  assert.deepEqual(report.holds, []);
  assert.match(
    report.notes.join(' '),
    /Wood beyond tip 0.5 in.*First X\/Y 4 in \/ 6 in.*Last X\/Y 6 in \/ 6 in/,
  );
  drive.entry = 0;
  drive.length = 0.75;
  drive.pilot = 0.875;
  assert.match(jointReview(c, data).holds.join(' '), /Tip reaches.*Pilot reaches.*differs/);
  drive.length = 0.125;
  drive.entry = 0.125;
  assert.match(jointReview(c, data).holds.join(' '), /does not enter/);
  const other = await build(screw, { ...screw, y: 6.2 });
  const second = newJoints(other);
  assert.doesNotMatch(jointReview(other, second).holds.join(' '), /overlap/);
  for (const item of second.screws) item.diameter = 0.25;
  assert.match(jointReview(other, second).holds.join(' '), /overlap/);
  assert.equal(screw.diameter, 0.125);
});
void test('Joint files require exact operation and attachment identities, bounded dimensions, and a cross-panel', async () => {
  const doc = await build(recess('left'), template('right', 'bracket'));
  doc.rails = [
    {
      label: 'Cross rail',
      y: 6,
      z: 8,
      depth: 1,
      height: 2,
      attachment: { method: 'screws', quantity: 4, note: '' },
    },
  ];
  const data = paired(doc);
  assert.equal(data.screws.length, 2);
  assert.deepEqual(readJoints(data, doc), data);
  assert.match(jointReview(doc, data).holds.join(' '), /Member attachment/);
  const pair = required(data.pairs[0]);
  for (const patch of [
    { operation: 2 },
    { gap: -1 },
    { gap: Infinity },
    { target: 0 },
    { target: 2.5 },
    { target: 99 },
    { target: null },
    { target: -1 },
    { extra: 1 },
  ])
    assert.throws(() => readJoints({ ...data, pairs: [{ ...pair, ...patch }] }, doc));
  const screw = required(data.screws[0]);
  for (const patch of [
    { length: 0 },
    { entry: -0.5 },
    { stock: '3' },
    { pilot: NaN },
    { diameter: 1001 },
    { code: 'bad' },
  ])
    assert.throws(() =>
      readJoints({ ...data, screws: [{ ...screw, ...patch }, data.screws[1]] }, doc),
    );
  assert.throws(() => readJoints({ ...data, screws: [] }, doc));
});

void test('Every cabinet preset keeps its own labelled fasteners through a metric workshop check', async () => {
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const c = await buildLegend(legend);
    const before = JSON.stringify(c);
    const sample = readJoints(JSON.parse(JSON.stringify(newJoints(c))), c);
    const groups = sample.screws;
    assert.ok(groups.length, legend.id);
    assert.equal(new Set(groups.map((row) => row.code)).size, groups.length, legend.id);
    for (const row of groups)
      Object.assign(row, { length: 0.75, entry: 0.5, stock: 0.75, pilot: 0.25, diameter: 0.15 });
    const report = jointReview(c, sample, 'mm');
    assert.deepEqual(report.rows, stockSchedule(c), legend.id);
    const checks = report.notes.filter((note) => note.includes('Penetration 6.35 mm'));
    assert.equal(checks.length, groups.length, legend.id);
    for (const row of groups)
      assert.ok(
        checks.some((note) => note.startsWith(row.code + ' · ')),
        legend.id,
      );
    assert.equal(JSON.stringify(c), before, legend.id);
  }
});

void test('An unpaired right recess stays visible on both the printed sequence and the labels', async () => {
  const c = await build(recess('left'), recess('right'));
  const w = newWorkshop(c, 'a'.repeat(64));
  const left = required(w.joints.pairs[0]);
  left.target = 2;
  left.gap = 0;
  const p = reviewWorkshop(c, w, 'in');
  assert.equal(p.labels[2]?.width, 30.25);
  const report = sequenceReport(p.layout, 'in', p.labels, p.issues);
  for (const tags of [false, true]) {
    const html = sequencePage(report, w.cabinet, tags);
    assert.match(html, /Planning copy/);
    assert.match(html, /Choose the mating blank/);
  }
});

void test('Every preset can seat a base over its flush supports while retaining the dry-fit and drawing checks', async () => {
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const source = await buildLegend(legend);
    const construction = required(source.construction);
    const base = required(stockSchedule(source)[2]);
    const cuts = (['left', 'right'] as const).map((side) => ({
      ...recess(side, 'rabbet'),
      width: required(base.thickness),
      length: required(source.shell.base),
    }));
    const c = {
      ...source,
      construction: { ...construction, operations: [...construction.operations, ...cuts] },
    };
    const w = newWorkshop(c, 'a'.repeat(64));
    w.stock.width = required(base.width) + 2;
    w.joints = paired(c);
    const report = reviewWorkshop(c, w, 'in');
    const size = required(base.width) + 0.5;
    assert.equal(report.labels[2]?.width, size, legend.id);
    assert.equal(
      report.layout.sheets.flatMap((s) => s.parts).find((p) => p.index === 3)?.w,
      size,
      legend.id,
    );
    assert.ok(
      report.issues.some((s) => s.includes('member edge')),
      legend.id,
    );
    assert.equal(inspectPanel(c, 'left').ready, false, legend.id);
    if (c.shell.returns?.length) {
      for (let i = 0; i < c.shell.returns.length; i++) {
        required(w.joints.pairs[0]).target = 4 + i;
        assert.throws(() => readJoints(w.joints, c));
      }
    }
  }
});

void test('A support that intrudes into a recess or a pilot touching it still blocks the blank', async () => {
  const cut = recess('left', 'rabbet');
  const ledger = { ...template('left', 'cleat'), x: 4, y: 0.75 };
  const flush = await build(ledger, cut);
  assert.equal(jointReview(flush, paired(flush)).rows[2]?.width, 30.25);
  for (const obstacle of [
    { ...ledger, y: 0.74 },
    { ...template('left', 'screw'), x: 4, y: 0.8125 },
  ]) {
    const c = await build(cut, obstacle);
    const report = jointReview(c, paired(c));
    assert.deepEqual(report.blocked, [2]);
    assert.match(report.holds.join(' '), /overlap/);
  }
});
