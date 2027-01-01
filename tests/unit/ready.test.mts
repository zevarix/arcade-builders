import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import { examplePlayers } from '../../.build/editor/editor/station-model.mjs';
import { exampleMotion } from '../../.build/editor/editor/motion-model.mjs';
import { newDisplay, emptyEquipment } from '../../.build/editor/editor/equipment-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { stockSchedule } from '../../.build/editor/editor/construction-stock.mjs';
import { structuralMembers } from '../../.build/editor/editor/structure-geometry.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import {
  copyId,
  inspection,
  newWorkshop,
  progress,
  readWorkshop,
  replacePiece,
  revise,
  workshopDigest,
} from '../../.build/editor/editor/ready-record.mjs';
import {
  benchReport,
  preflight,
  reviewWorkshop,
} from '../../.build/editor/editor/ready-review.mjs';
import { layoutSummary } from '../../.build/editor/editor/blank-layout.mjs';

async function dock() {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
  );
  return { doc, digest, w: newWorkshop(doc, digest) };
}

void test('Pre-cut review carries panel, player and moving display conflicts through to the bench report', async () => {
  const c = await newCabinet(true);
  const display = newDisplay();
  display.body = { x: 10, y: 10, z: 49, tilt: 0, width: 20, height: 12, depth: 1 };
  const equipped = { ...c, equipment: { ...emptyEquipment(), display } };
  const { doc, digest } = await cabinetSnapshot({
    ...equipped,
    schemaVersion: 7,
    accessories: [
      { ...examplePart(c, 'replica'), label: 'Coin plate', x: 0.6, width: 1, clearance: 0 },
    ],
    players: { ...examplePlayers(c, 1), lift: 1, travel: 0 },
    motion: exampleMotion(equipped, 'rotation'),
  });
  const findings = await preflight(doc, 'in');
  const w = newWorkshop(doc, digest);
  const report = benchReport(doc, w, 'in', await workshopDigest(w), findings);
  for (const phrase of [
    'Coin plate · conflict · Footprint or clearance crosses the panel edge',
    'Player panel · conflict · Selected lift exceeds the available travel',
    'Display travel · conflict · Check side walls',
  ]) {
    assert.ok(
      findings.some((row) => row.includes(phrase)),
      phrase,
    );
    assert.ok(report.includes(phrase), phrase);
  }
});

void test('Dock review distinguishes insufficient extraction from missing or misaligned contact faces', async () => {
  const { doc } = await dock();
  const source = structuredClone(required(doc.mount).source);
  assert.ok(source.kind === 'arcade-builders-dock');
  const slot = required(source.slots[0]);
  slot.path = { face: 'front', distance: 1 };
  slot.support = {
    axis: 'z',
    dock: { plane: 0, u: 1, v: 2, width: 2, depth: 1 },
    part: { plane: 0.25, u: 0.5, v: 1, width: 2, depth: 1 },
  };
  const mount = await mountSource(source, doc.shell);
  const findings = await preflight({ ...doc, mount }, 'mm');
  assert.ok(
    findings.some((row) => row.includes('Player 1 · conflict · Removal · Clear of front edge')),
  );
  assert.ok(
    findings.some(
      (row) => row.includes('Player 1 · conflict · Support contact') && row.includes('6.35 mm'),
    ),
  );
  assert.ok(findings.some((row) => row.includes('Player 2 · unknown · Locator contact')));
});

void test('All 51 cabinet revisions retain their schedule, cues, review, material decisions and recovery', async () => {
  assert.equal(legends.length, 51);
  for (const l of legends) {
    const { doc, json, digest } = await cabinetSnapshot(await buildLegend(l));
    const w = newWorkshop(doc, digest);
    assert.ok(inspection(doc)[0]?.includes(l.workshop), l.id);
    const stock = stockSchedule(doc);
    assert.equal(w.pieces.length, stock.length + structuralMembers(doc).length);
    assert.equal(new Set(w.pieces.map((p) => p.id)).size, w.pieces.length);
    const before = await workshopDigest(w);
    const findings = await preflight(doc, 'in');
    const first = reviewWorkshop(doc, w, 'in');
    assert.deepEqual(
      first.labels.map((p) => p.id),
      w.pieces.map((p) => p.id),
    );
    const placed = first.layout.sheets.flatMap((s) => s.parts.map((p) => p.name));
    const summary = layoutSummary(first.layout);
    assert.ok(
      summary.includes(
        placed.length +
          ' of ' +
          stock.length +
          ' blanks placed · ' +
          first.layout.excluded.length +
          ' excluded',
      ),
      l.id,
    );
    assert.equal(placed.length + first.layout.excluded.length, stock.length, l.id);
    if (l.id === 'super-sprint')
      assert.match(summary, /Partial layout · 2 of 12 blanks placed · 10 excluded/);
    if (l.id === 'pinball') {
      for (const rotate of [false, true]) {
        const { layout } = reviewWorkshop(doc, { ...w, stock: { ...w.stock, rotate } }, 'in');
        const sides = layout.excluded.filter(({ name }) => /^P0[12] ·/.test(name));
        assert.deepEqual(
          sides.map(({ reason }) => reason),
          Array(2).fill('Too large in either orientation'),
        );
      }
    }
    assert.equal(
      new Set([...placed, ...first.layout.excluded.map((x) => x.name)]).size,
      stock.length,
    );
    for (const [i, s] of stock.entries()) {
      if (
        (s.key === 'deck' && (doc.mount || doc.players) && (!doc.players || s.separate)) ||
        (s.key === 'display' && doc.equipment?.display) ||
        (s.key === 'marquee' && doc.equipment?.marquee)
      ) {
        assert.equal(w.decisions[i], 'Hold');
        assert.ok(!placed.some((p) => p.startsWith(required(w.pieces[i]).id + ' · ')));
      }
    }
    w.decisions[0] = 'Replaced';
    w.stock.cross = 0.75;
    revise(w);
    const revision = await workshopDigest(w);
    assert.notEqual(before, revision);
    const copy = readWorkshop(JSON.stringify(w), doc, digest);
    assert.deepEqual(copy, w);
    const second = reviewWorkshop(doc, copy, 'mm');
    assert.ok(
      second.layout.excluded.some(
        (r) => r.name.startsWith('P01 · ') && r.reason.startsWith('Replaced'),
      ),
    );
    const report = benchReport(doc, w, 'in', revision, findings);
    assert.ok(
      report.includes(revision) && report.includes(digest) && report.includes('Replaced by insert'),
    );
    assert.equal((await cabinetSnapshot(doc)).json, json);
  }
});

void test('Progress can be corrected and rechecked. A replacement retires its marks and changes the handoff', async () => {
  const { doc, digest, w } = await dock();
  assert.equal(
    inspection(doc).filter((t) => t.includes('with all other positions occupied')).length,
    2,
  );
  const part = required(w.pieces[0]);
  const first = await workshopDigest(w);
  w.checks.fill(true);
  part.marks.fill('Skipped');
  assert.equal(progress(part), 'Skipped');
  part.marks[0] = 'Pending';
  assert.equal(progress(part), 'Next · Cut');
  part.marks[0] = 'Done';
  part.recorded = '23 × 47 × ¾';
  assert.equal(progress(part), 'Complete');
  assert.equal(first, await workshopDigest(w));
  w.stock.kerf = 0.1;
  revise(w);
  assert.equal(progress(part), 'Recheck');
  assert.ok(w.checks.every((v) => !v));
  const revised = await workshopDigest(w);
  assert.notEqual(first, revised);
  w.checks.fill(true);
  const reason = '<img src=x onerror=alert(1)>';
  assert.throws(() => replacePiece(w, 0, '2026-02-29', reason, revised, '24 × 48 × ¾'));
  replacePiece(w, 0, '2026-12-28', reason, revised, '24 × 48 × ¾');
  assert.equal(copyId(part), 'P01-R1');
  assert.equal(part.previous[0]?.marks[0], 'Done');
  assert.equal(part.previous[0]?.dimensions, '23 × 47 × ¾');
  assert.equal(part.recorded, null);
  assert.ok(part.marks.every((m) => m === 'Pending') && !part.recheck && !w.checks.some(Boolean));
  const next = await workshopDigest(w);
  assert.notEqual(next, revised);
  const report = benchReport(doc, w, 'mm', next, []);
  assert.ok(
    report.includes('P01 → P01-R1') && report.includes('&lt;img') && !report.includes(reason),
  );
  assert.deepEqual(readWorkshop(JSON.stringify(w), doc, digest), w);
});

void test('Imports reject a different cabinet, invalid settings, unrecognized parts and malformed records', async () => {
  const { doc, digest, w } = await dock();
  const source = JSON.stringify(w);
  assert.throws(() => readWorkshop(source, doc, 'other'), /matching cabinet/);
  assert.throws(
    () => readWorkshop(source, doc, '1'.repeat(64)),
    (e) =>
      e instanceof Error &&
      e.message.includes(digest.slice(0, 12)) &&
      e.message.includes('111111111111') &&
      e.message.includes('original cabinet file'),
  );
  for (const v of [
    source.slice(1),
    ' '.repeat(1024 * 1024) + source,
    source.replace('"P01"', '"P02"'),
    source.replace('"Pending"', '"x"'),
    source.replace('"Include"', 'null'),
    source.replace('"kerf":0.125', '"kerf":-1'),
    source.replace('"edge":0.25', '"edge":30'),
    JSON.stringify({ ...w, other: 0 }),
    JSON.stringify({ ...w, checks: [] }),
  ]) {
    assert.throws(() => readWorkshop(v, doc, digest));
  }
  assert.equal(JSON.stringify(w), source);
});
