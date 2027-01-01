import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { required } from '../tooling-helpers.mts';
import { newCabinet, type Cabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { template, type Operation } from '../../.build/editor/editor/construction-model.mjs';
import { jointReview, newJoints, readJoints } from '../../.build/editor/editor/ready-joints.mjs';
import { stockSchedule } from '../../.build/editor/editor/construction-stock.mjs';
import { layOutBlanks } from '../../.build/editor/editor/blank-layout.mjs';
import { inspectPanel } from '../../.build/editor/editor/construction-geometry.mjs';

import { effective, newWorkshop, readWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { reviewWorkshop } from '../../.build/editor/editor/ready-review.mjs';
import { finishCuts, newCorners } from '../../.build/editor/editor/ready-cuts.mjs';
import { manifestTables } from '../../.build/editor/editor/ready-assemblies.mjs';
import { structuralMembers } from '../../.build/editor/editor/structure-geometry.mjs';
import { equipmentExample } from '../../.build/editor/editor/equipment-model.mjs';
import { blankTrim } from '../../.build/editor/editor/trim-model.mjs';
import { sequencePage, sequenceReport } from '../../.build/editor/editor/ready-sequence-model.mjs';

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

void test('Back and base cannot occupy the same corner. Rebate engagement, trim and rough stock reach labels and nesting', async () => {
  const c = await build();
  const w = newWorkshop(c, 'b'.repeat(64));
  const rows = effective(c, w);
  const ends = newCorners(rows);
  w.joints.ends = ends;
  const corner = required(ends[0]);
  const check = () => finishCuts(c, rows, ends, 'in');
  assert.match(required(check().connections[0]), /Full spans meet/);
  corner.fit = 'open';
  assert.deepEqual(check().blocked.sort(), [2, 9]);
  corner.fit = 'previous';
  assert.equal(check().rows[2]?.span, 27.25);
  assert.equal(check().rows.at(-1)?.span, 72);
  corner.fit = 'next';
  assert.equal(check().rows[2]?.span, 28);
  assert.equal(check().rows.at(-1)?.span, 71.25);
  corner.fit = 'miter';
  assert.match(
    required(check().panels[0]).text,
    /outer 28 in · inner 27.25 in · bevel from square, start \/ end 45°/,
  );
  assert.equal(check().rows[2]?.span, 28);
  corner.fit = 'previous';
  corner.depth = 0.25;
  assert.match(required(check().connections[0]), /Measure the end gap/);
  corner.gap = 0.25;
  assert.match(required(check().connections[0]), /positive engagement/);
  corner.gap = 0.0625;
  assert.equal(check().rows[2]?.span, 27.4375);
  corner.trim = 0.125;
  corner.allowance = 0.25;
  assert.equal(check().panels[0]?.outer, 27.3125);
  assert.equal(check().rows[2]?.span, 27.5625);
  const metric = reviewWorkshop(c, w, 'mm');
  assert.equal(metric.labels[2]?.span, 27.5625);
  const placed = metric.layout.sheets.flatMap((r) => r.parts).find((p) => p.index === 3);
  assert.equal(placed?.h, 27.5625);
  assert.deepEqual(readWorkshop(JSON.stringify(w), c, w.cabinet).joints, w.joints);
  assert.equal(rows[2]?.span, 28);
  corner.trim = 29;
  assert.equal(check().panels[0]?.raw, null);
  assert.match(required(reviewWorkshop(c, w, 'in').labels[2]).status, /Held/);
  corner.trim = null;
  corner.depth = 0.75;
  assert.match(required(check().connections[0]), /leaves no stock/);
  corner.depth = 0;
  assert.match(required(check().connections[0]), /gap needs/);
  corner.gap = null;
  required(rows.at(-1)).thickness = null;
  assert.match(required(check().connections[0]), /Measure both/);
  for (const patch of [
    { fit: 'magic' },
    { fit: 'review', depth: 0.25 },
    { index: 3 },
    { trim: -1 },
    { gap: '0' },
    { allowance: NaN },
    { extra: 0 },
  ]) {
    assert.throws(() =>
      readJoints({ ...w.joints, ends: [{ ...corner, ...patch }, ...ends.slice(1)] }, c, rows),
    );
  }
  assert.throws(() => readJoints({ ...w.joints, ends: ends.slice(1) }, c, rows));
});
void test('Sloped faces use the actual side stations. Reentrant miters extend beyond the nominal profile', async () => {
  const c = await build();
  const rows = stockSchedule(c);
  for (const row of rows) row.thickness = 0.75;
  const ends = newCorners(rows);
  const a = required(ends[2]),
    b = required(ends[3]);
  a.fit = 'miter';
  b.fit = 'miter';
  const result = finishCuts(c, rows, ends, 'in');
  const panel = required(result.panels[2]);
  const angle = Math.atan2(12, 1.5);
  assert.ok(Math.abs(panel.start.inside - 0.75 * Math.tan(angle / 2)) < 1e-7);
  assert.ok(panel.end.inside < 0);
  assert.ok(required(panel.raw) > Math.hypot(12, 1.5));
  assert.match(panel.text, /End fit/);
  a.fit = 'next';
  a.depth = 0.125;
  a.gap = 0;
  const held = finishCuts(c, rows, ends, 'in');
  assert.match(required(held.connections[2]), /Angled or inside recess/);
  assert.equal(held.panels[2]?.raw, null);
  a.depth = null;
  a.gap = null;
  required(rows[4]).disposition = 'resolved';
  assert.match(required(finishCuts(c, rows, ends, 'in').connections[2]), /Resolve both/);
});

void test('Separate user-verified pilot plans still require measured stock, penetration and a safe modeled tip', async () => {
  const c = await build();
  c.rails = [
    {
      label: 'Front bearer',
      y: 6,
      z: 8,
      depth: 1,
      height: 2,
      attachment: { method: 'screws', quantity: 4, note: '' },
    },
  ];
  const w = newWorkshop(c, 'b'.repeat(64));
  const drive = required(w.joints.screws[0]);
  const part = required(w.parts.at(-1));
  part.material = '<b>maple</b>';
  part.basis = 'Measured';
  const inspect = () => reviewWorkshop(c, w, 'in');
  const initial = inspect();
  assert.match(required(initial.labels.at(-1)).status, /Held · verify attachment/);
  assert.match(required(initial.manifest.fittings[0]).label, /Left and right inside faces/);
  assert.doesNotMatch(manifestTables(initial.manifest), /<b>maple/);
  assert.match(manifestTables(initial.manifest), /&lt;b&gt;maple/);
  Object.assign(drive, { entry: 0.5, stock: 0.75, diameter: 0.15, pilot: 0.25, length: 0.75 });
  assert.match(required(inspect().manifest.fittings[0]).note, /Record pilot locations/);
  drive.proof = 'See fixture drawing A, holes 1–4. Checked spacing, edges and clearance.';
  assert.deepEqual(readWorkshop(JSON.stringify(w), c, w.cabinet).joints, w.joints);
  const checked = inspect();
  assert.equal(checked.manifest.frameStatus.has(drive.code), false);
  assert.match(required(checked.manifest.fittings[0]).note, /fixture drawing A/);
  drive.length = 2;
  assert.match(required(inspect().labels.at(-1)).status, /Held/);
  assert.match(required(inspect().manifest.fittings[0]).note, /Tip projects/);
  for (const text of [' ', 'a'.repeat(201), 'bad\ntext']) {
    drive.proof = text;
    assert.throws(() => readJoints(w.joints, c));
  }
  const doc = await build(template('left', 'screw'));
  const j = newJoints(doc);
  required(j.screws[0]).proof = 'Cannot override a placed pilot';
  assert.throws(() => readJoints(j, doc));
});

void test('51 preset manifests reconcile each deck, each physical case, all framing and all illustrative attachments without repeated purchases', async () => {
  let matching = 0,
    separate = 0,
    cases = 0,
    members = 0,
    groups = 0,
    screws = 0;
  assert.equal(legends.length, 51);
  for (const l of legends) {
    const c = await buildLegend(l);
    const w = newWorkshop(c, 'c'.repeat(64));
    const snapshot = JSON.stringify(c);
    const { manifest: m, labels, purchase } = reviewWorkshop(c, w, 'in');
    const find = (id: string) => required(m.parts.find((x) => x.id === id));
    assert.equal(m.parts.length, new Set(m.parts.map((x) => x.id)).size, l.id);
    for (const part of m.parts)
      assert.equal(
        purchase.filter((x) => x.id === 'shop:part:' + part.id).length,
        part.kind === 'reference' ? 0 : 1,
        l.id,
      );
    const deck = find('D1');
    assert.equal(deck.kind, 'reference');
    const q = c.players;
    if (q) {
      if (q.width === deck.width && q.depth === deck.span) matching++;
      if (q.mode === 'removable') {
        separate++;
        const p = find('D2');
        assert.equal(p.kind, 'component');
        assert.deepEqual([p.width, p.span, p.thickness], [q.width, q.depth, q.thickness], l.id);
        if (l.id === 'opposed') assert.deepEqual([p.width, p.span, deck.width], [52, 25, 22.5]);
        assert.ok(find('D3'));
      } else assert.ok(m.parts.every((x) => x.id !== 'D2'));
    } else {
      assert.ok(['dock', 'dock-32', 'dock-43'].includes(l.id), l.id);
      assert.equal(find('RX').count, 1);
      assert.equal(find('RX').width, 38);
      for (const slot of ['C1', 'C2']) {
        cases++;
        assert.deepEqual([find(slot + '-T').width, find(slot + '-T').span], [18, 12]);
        assert.equal(find(slot + '-S').count, 2);
        for (const suffix of ['-F', '-R', '-B', '-H']) assert.equal(find(slot + suffix).count, 1);
        assert.ok(m.holds.some((x) => x.startsWith(slot)));
      }
    }
    assert.ok(find('V1'));
    if (l.id === 'pedestal') {
      assert.match(find('V1').label, /Freestanding/);
      assert.equal(find('V2').kind, 'hardware');
    } else assert.ok(find('V3'));
    if (l.id === 'split-pedestal') assert.equal(find('A1').thickness, 28.5);
    if (l.id === 'pinball') assert.equal(find('M2').kind, 'reference');
    assert.ok(find('M1'));
    const frame = structuralMembers(c);
    assert.deepEqual(
      m.cuts.map((x) => x.id),
      frame.map((x) => x.code),
      l.id,
    );
    assert.deepEqual(m.linear.flatMap((g) => g.ids).sort(), frame.map((x) => x.code).sort(), l.id);
    assert.equal(purchase.filter((x) => x.id.startsWith('shop:linear:')).length, m.linear.length);
    for (const g of m.linear) {
      const items = frame.filter((x) => g.ids.includes(x.code));
      const total = items.reduce((sum, v) => sum + required(v.length), 0);
      assert.equal(g.length, total);
      assert.equal(g.total, total + items.length * w.stock.kerf);
      assert.equal(g.material, 'Timber');
    }
    for (const group of m.fittings) {
      assert.equal(
        purchase.find((x) => x.id === 'shop:fitting:' + group.id)?.quantity,
        group.count,
      );
      assert.match(group.note, /missing dimensions/);
      assert.match(required(labels.find((x) => x.id === group.id)).status, /Held/, l.id);
      screws += group.count;
    }
    groups += m.fittings.length;
    members += m.cuts.length;
    assert.equal(JSON.stringify(c), snapshot, l.id);
  }
  assert.deepEqual(
    { matching, separate, cases, members, groups, screws },
    { matching: 47, separate: 4, cases: 6, members: 656, groups: 406, screws: 1232 },
  );
});
void test('Custom box bottom and shaped top use their own stock once. Identical dock sources still require two cases', async () => {
  const legend = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));
  for (const id of ['opposed', 'dock-32', 'pedestal']) {
    const c = structuredClone(await legend(id));
    const g = required(c.geometry);
    g.custom = ['top', 'box', 'side'];
    g.top = g.top.map((p) => ({ ...p, x: Math.sign(p.x) * 28 }));
    const d = c.mount?.source;
    if (d?.kind === 'arcade-builders-dock')
      required(d.slots[1]).digest = required(d.slots[0]).digest;
    const w = newWorkshop(c, 'a'.repeat(64));
    const rows = effective(c, w);
    const data = required(w.parts[rows.length]);
    data.material = 'Ash';
    const { manifest: m, purchase } = reviewWorkshop(c, w, 'in');
    assert.equal(m.linear.find((x) => x.material === 'Ash')?.ids.length, 1);
    assert.equal(rows.filter((x) => x.outline === 'top').length, 1);
    const top = required(m.parts.find((x) => x.id === (id === 'pedestal' ? 'D1' : 'D2')));
    assert.equal(top.width, 56);
    assert.equal(top.kind, 'reference');
    assert.ok(purchase.every((x) => x.id !== 'shop:part:D2' && x.id !== 'shop:part:B1'));
    assert.equal(purchase.filter((x) => x.id === 'shop:part:B2').length, 1);
    assert.ok(m.holds.some((x) => x.startsWith('B2')));
    if (id === 'dock-32') assert.equal(m.parts.filter((x) => x.id.endsWith('-T')).length, 2);
    const ends = newCorners(rows);
    required(ends[0]).fit = 'previous';
    // Unchanged traced sharp corner stays cuttable under #731
    assert.match(required(finishCuts(c, rows, ends, 'in').connections[0]), /owns the corner/);
    // Ambiguous custom side without unique span correspondence still holds with /changed side/
    const amb = structuredClone(c);
    const ag = required(amb.geometry);
    ag.side[0] = { x: required(ag.side[0]).x + 2, y: required(ag.side[0]).y + 1.5 };
    assert.match(
      required(
        finishCuts(amb, effective(amb, newWorkshop(amb, 'a'.repeat(64))), ends, 'in')
          .connections[0],
      ),
      /changed side|unique/,
    );
  }
});

void test('The bezel and print are distinct from backing sheets. A specified purchased insert replaces each layer once', async () => {
  const c = await build();
  c.equipment = equipmentExample();
  c.trim = [{ ...blankTrim('deck:0'), finish: 'band', allowance: 0.25 }];
  const w = newWorkshop(c, 'b'.repeat(64));
  const rows = effective(c, w);
  const cover = required(c.equipment.display?.cover);
  const marquee = required(c.equipment.marquee);
  marquee.mode = 'printed';
  const ids = ['display', 'marquee'].map((k) => rows.findIndex((r) => r.key === k));
  const review = () => reviewWorkshop(c, w, 'in');
  const extras = () =>
    review().purchase.filter((x) => ['shop:part:V3', 'shop:part:M2'].includes(x.id));
  for (const i of ids) w.decisions[i] = 'Include';
  assert.equal(extras().length, 2);
  assert.match(review().issues.join(' '), /installed end trim/);
  assert.match(review().manifest.notes.join(' '), /join allowance 0.25 in/);
  w.joints.ends = newCorners(rows);
  required(w.joints.ends.find((x) => rows[x.index]?.key === 'deck')).trim = 0;
  assert.doesNotMatch(review().issues.join(' '), /installed end trim/);
  for (const i of ids) {
    w.decisions[i] = 'Replaced';
    const p = required(w.parts[i]);
    p.thickness = 0.5;
    p.basis = 'Measured';
    p.material = 'Glass';
    p.source = 'Supplier specification';
  }
  assert.equal(extras().length, 0);
  assert.equal(review().purchase.filter((x) => x.id.startsWith('shop:insert:')).length, 2);
  assert.match(review().issues.join(' '), /Reconcile the sourced insert thickness/);
  cover.opening.width = cover.size.width;
  assert.match(review().issues.join(' '), /no bezel/);
  const corner = required(w.joints.ends.find((x) => x.index === ids[0]));
  corner.fit = 'open';
  const displayEdge = finishCuts(c, effective(c, w), w.joints.ends, 'in');
  assert.match(required(displayEdge.connections[corner.index - 2]), /Separate supply/);
  assert.ok(!displayEdge.blocked.includes(corner.index));
});

void test('A changed integrated footprint or unmeasured removable panel is never treated as a resolved match', async () => {
  const c = structuredClone(await buildLegend(required(legends.find((x) => x.id === 'pedestal'))));
  const q = required(c.players);
  q.depth = required(q.depth) + 1;
  const inspect = () => reviewWorkshop(c, newWorkshop(c, 'a'.repeat(64)), 'in').manifest;
  assert.match(inspect().holds.join(' '), /integrated player footprint/);
  q.mode = 'removable';
  q.width = required(c.shell.width) + 4;
  q.thickness = null;
  const m = inspect();
  assert.match(required(m.parts.find((x) => x.id === 'D2')).note, /overhang beyond each side 2 in/);
  assert.match(m.holds.join(' '), /independent player panel/);
});
