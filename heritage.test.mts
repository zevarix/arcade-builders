import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cabinetCodec, inspectShell } from './.build/editor/editor/cabinet-model.mjs';
import {
  references,
  referenceCopy,
  sourceNote,
  scaleReading,
} from './.build/editor/editor/heritage-model.mjs';
import { inspectReview } from './.build/editor/editor/review-checks.mjs';
import { required } from './tests/tooling-helpers.mts';

void test('shared drawings preserve independent source revisions, warnings and build reports', () => {
  const find = (id: string) => required(references.find((r) => r.id === id));
  assert.ok(Object.isFrozen(references));
  assert.equal(new Set(references.map((r) => r.id)).size, references.length);
  const a = find('asteroids'),
    l = find('lunar-lander'),
    c = find('centipede');
  assert.equal(a.family, l.family);
  assert.notEqual(a.plan, l.plan);
  assert.notEqual(a.revision, l.revision);
  assert.match(a.report, /cut/);
  assert.match(l.report, /no cut/);
  assert.match(l.caution, /front door/);
  assert.match(c.caution, /Tempest/);
  assert.equal(c.variant, 'Cabaret');
  assert.equal(a.estimate, 94);
  assert.equal(c.estimate, 92);
  assert.deepEqual(a.side, l.side);
  assert.equal(a.side?.dxfHeight, 72.125);
  assert.equal(a.side?.pdfDepth, 19201 / 600);
  assert.equal(c.side?.dxfDepth, 30.895813161);
  assert.equal(c.side?.pdfHeight, 35993 / 600);
  for (const { side, height, plan } of references) {
    if (!plan) {
      assert.equal(side, undefined);
      continue;
    }
    assert.ok(side && Object.isFrozen(side));
    assert.notEqual(side.dxfHeight, height);
    assert.ok(side.pdfDepth < side.dxfDepth && side.pdfHeight < side.dxfHeight);
  }
  for (const r of references) {
    assert.ok(Object.isFrozen(r));
    assert.equal(r.unit, 'in');
    assert.equal(new URL(r.specification).protocol, 'https:');
    if (r.plan) assert.equal(new URL(r.plan).hostname, 'www.classicarcadecabinets.com');
    else {
      assert.equal(r.estimate, null);
      assert.equal(r.year, null);
    }
  }
});
void test('editable cabinet copies keep source measurements apart from the unknown shell profile', async () => {
  for (const r of references) {
    const copy = await referenceCopy(r, r.width + 1, r.height - 1);
    assert.equal(copy.shell.width, r.width + 1);
    assert.equal(copy.shell.height, r.height - 1);
    assert.equal(copy.shell.base, null);
    assert.equal(copy.shell.left, null);
    assert.equal(copy.shell.right, null);
    assert.equal(inspectShell(copy.shell).depth, null);
    assert.equal(copy.form?.kind ?? 'upright', r.form);
    assert.equal(copy.equipment, undefined);
    assert.equal(copy.players, undefined);
    assert.equal(copy.review?.source, sourceNote(r));
    assert.match(sourceNote(r), /unverified/);
    assert.ok(sourceNote(r).includes([r.width, r.depth, r.height].join(' × ')));
    const json = await cabinetCodec.serialize(copy);
    const restored = await cabinetCodec.parse(json);
    assert.equal(await cabinetCodec.serialize(restored), json);
    assert.deepEqual(restored.review, copy.review);
  }
  const first = required(references[0]);
  for (const bad of [0, -1, Infinity, NaN, 1001])
    await assert.rejects(referenceCopy(first, bad, first.height));
});
void test('published cabinet sizes remain unverified until the builder replaces the measurement source', async () => {
  for (const r of references) {
    const copy = await referenceCopy(r, r.width, r.height);
    required(copy.review).tolerance = 0.125;
    const saved = await cabinetCodec.parse(await cabinetCodec.serialize(copy));
    const before = inspectReview(saved, null);
    assert.ok(before.findings.some((f) => f.id === 'v-meta' && f.status === 'unknown'));
    assert.ok(before.findings.every((f) => f.source === 'Unspecified'));
    assert.equal(saved.review?.source, sourceNote(r));

    const measured = 'Steel rule, finished panel';
    const after = inspectReview(
      { ...saved, review: { ...required(saved.review), source: measured } },
      null,
    );
    assert.ok(!after.findings.some((f) => f.id === 'v-meta'));
    assert.ok(after.findings.some((f) => f.source === measured));
  }
});
void test('scale checks retain errors on either axis and reject missing readings', () => {
  assert.deepEqual(scaleReading(100, 98), { percent: 98, equal: false });
  assert.deepEqual(scaleReading(40, 40), { percent: 100, equal: true });
  assert.deepEqual(scaleReading(50, 51), { percent: 102, equal: false });
  for (const bad of [0, -1, Infinity, NaN]) {
    assert.equal(scaleReading(100, bad), null);
    assert.equal(scaleReading(bad, 100), null);
  }
});
