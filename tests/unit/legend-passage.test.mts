import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import {
  legendPassage,
  validDoorway,
  withDoorway,
  type Doorway,
} from '../../.build/editor/editor/legend-passage.mjs';
import { fitMount } from '../../.build/editor/editor/mount-fit.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import { newContact, newPassage } from '../../.build/editor/editor/review-model.mjs';
import { required } from '../tooling-helpers.mts';

const opening: Doorway = { width: 36, height: 80, allowance: 1, orientation: 'upright' };
const turned: Doorway = { ...opening, orientation: 'rotated' };
const example = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));

void test('every example carries both doorway orientations into Review without altering the gallery', async () => {
  for (const l of legends) {
    const c = await buildLegend(l);
    const template = structuredClone(c);
    for (const d of [opening, turned]) {
      const shown = legendPassage(c, d);
      const applied = withDoorway(c, d);
      const p = required(applied.review?.passages[0]);
      assert.deepEqual(p, { ...d, label: 'Cabinet Legends doorway', id: p.id, stripped: false });
      assert.deepEqual(withDoorway(applied, d), applied);
      assert.equal(applied.review?.source, template.review?.source);
      assert.equal(applied.review?.tolerance, null);
      const fit = applied.mount ? fitMount(applied.shell, applied.mount, applied.equipment) : null;
      const check = inspectReview(applied, fit);
      const result = required(check.findings.find((f) => f.inspect?.id === p.id));
      assert.equal(shown.status, result.status, l.id);
      for (const axis of ['width', 'height', 'depth', 'minWidth', 'minHeight', 'minDepth'] as const)
        assert.equal(shown[axis], check.assembled[axis] ?? null, l.id);
      assert.deepEqual(await cabinetCodec.parse(await cabinetCodec.serialize(applied)), applied);
    }
    assert.deepEqual(c, template);
  }
});

void test('the assembled envelope counts rolling supports, overhang and tolerance separately from handling allowance', async () => {
  const c = await example('modern-32');
  assert.equal(c.shell.height, 68);
  assert.deepEqual(legendPassage(c, opening), {
    width: 38.5,
    depth: 28,
    height: 72,
    minWidth: 38.5,
    minDepth: 28,
    minHeight: 72,
    across: -4.5,
    above: 6,
    status: 'conflict',
  });
  assert.deepEqual(legendPassage(c, turned), {
    width: 38.5,
    depth: 28,
    height: 72,
    minWidth: 38.5,
    minDepth: 28,
    minHeight: 72,
    across: 6,
    above: 6,
    status: 'unknown',
  });
  const r = required(c.review);
  r.tolerance = 0.125;
  assert.equal(legendPassage(c, turned).status, 'within entered limits');
  assert.equal(legendPassage(c, { ...turned, width: 30 }).status, 'possible conflict');
  assert.equal(legendPassage(c, { ...turned, width: 30 - 1e-7 }).across, 0);
  assert.equal(legendPassage(c, { ...turned, width: 30 - 1e-5 }).status, 'conflict');
  const deck = required(c.players);
  deck.width = 42;
  assert.equal(legendPassage(c, opening).across, -8);
  assert.equal(legendPassage(c, turned).across, 6);
});

void test('known minima prove shortages without promising space around unknown wheels or supports', async () => {
  const wheel = await example('super-sprint');
  assert.deepEqual(legendPassage(wheel, opening), {
    width: null,
    height: null,
    depth: null,
    minWidth: 57,
    minDepth: 33,
    minHeight: 76,
    across: -23,
    above: null,
    status: 'conflict',
  });
  required(wheel.review).tolerance = 0;
  assert.equal(legendPassage(wheel, turned).status, 'unknown');
  assert.equal(legendPassage(wheel, turned).across, null);
  assert.equal(legendPassage(wheel, { ...turned, height: 77 }).above, -1);
  const rolling = await example('modern-32');
  required(rolling.review).contacts.push(newContact('foot'));
  const partial = legendPassage(rolling, { ...turned, height: 70 });
  assert.equal(partial.across, null);
  assert.equal(partial.above, -4);
  assert.equal(partial.status, 'conflict');
});

void test('incomplete or out-of-range measurements cannot supply a passage or apparent clearance', async () => {
  const c = await example('dock');
  for (const key of ['width', 'height', 'allowance'] as const) {
    for (const n of [null, -1, 1001, Infinity, NaN, ...(key === 'allowance' ? [] : [0])]) {
      const d = { ...opening, [key]: n };
      assert.equal(validDoorway(d), false);
      const result = legendPassage(c, d);
      assert.equal(result.across, null);
      assert.equal(result.above, null);
      assert.equal(result.status, 'unknown');
      assert.throws(() => withDoorway(c, d));
    }
  }
  const exact = { ...opening, width: 42, height: 72, allowance: 0 };
  assert.equal(validDoorway(exact), true);
  assert.equal(legendPassage(c, exact).across, 0);
  const r = required(c.review);
  r.passages.push({ ...newPassage(), ...exact, stripped: true });
  const copy = withDoorway(c, exact);
  assert.equal(copy.review?.passages.length, 2);
  assert.equal(r.passages.length, 1);
  assert.deepEqual(copy.review?.passages[0], r.passages[0]);
  r.passages = Array.from({ length: 8 }, () => newPassage());
  assert.throws(() => withDoorway(c, exact));
  assert.equal(r.passages.length, 8);
});
