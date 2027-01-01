import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cabinetCodec, inspectShell } from '../../.build/editor/editor/cabinet-model.mjs';
import {
  references,
  referenceCopy,
  sourceNote,
  scaleReading,
} from '../../.build/editor/editor/heritage-model.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import {
  emptyCheck,
  pdfSpans,
  readCheck,
} from '../../.build/editor/editor/reference-fit-model.mjs';
import { required } from '../tooling-helpers.mts';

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
      if (!r.manual) assert.equal(r.year, null);
    }
  }
});
void test('manufacturer dimensions keep model numbers and variants separate from drawings', () => {
  const cases = [
    ['pac-man-upright', 26.5, 34, 73, '00238-8012', 2],
    ['pac-man-mini', 19.5, 24, 58.5, '00238-8012', 2],
    ['space-duel', 25.25, 31.5, 71.75, 'TM-181', 12],
    ['nba-jam', 37, 42, 73, '16-40023-101-B', 7],
  ] as const;
  for (const [id, width, depth, height, revision, page] of cases) {
    const r = required(references.find((item) => item.id === id));
    const link = new URL(r.specification);
    assert.equal(link.hostname, 'arcarc.xmission.com');
    assert.equal(link.hash, '#page=' + page);
    assert.deepEqual([r.width, r.depth, r.height], [width, depth, height]);
    assert.ok(r.revision.includes(revision));
    assert.ok(sourceNote(r).includes(revision));
    assert.equal(r.plan, null);
    assert.equal(pdfSpans(r, 'in'), null);
  }
  const standard = required(references.find((r) => r.id === 'pac-man-upright')),
    compact = required(references.find((r) => r.id === 'pac-man-mini'));
  assert.match(standard.variant, /932/);
  assert.match(compact.variant, /934/);
  assert.equal(standard.specification, compact.specification);
  assert.notEqual(sourceNote(standard), sourceNote(compact));
  const json = JSON.stringify(emptyCheck(standard, 'mm'));
  assert.throws(() => readCheck(json, compact, 'mm'), /matching/);
});
void test('measured partial and complete copies preserve the published depth and unverified status', async () => {
  const r = required(references.find((entry) => entry.id === 'nba-jam'));
  const partial = await referenceCopy(r, 36, 72, { left: 0.75, base: 24, rearY: 0 });
  assert.equal(partial.shell.base, 24);
  assert.equal(partial.shell.rearY, 0);
  assert.equal(inspectShell(partial.shell).depth, null);
  assert.equal(inspectShell(partial.shell).inside, null);
  const measurements = {
    base: 24,
    left: 0.75,
    right: 1,
    rearY: 16,
    rear: 36,
    run: 12,
    front: 34.5,
    rakeY: 12,
    rakeZ: 62,
    crownY: 18,
    crownZ: 64,
  };
  const draft = await referenceCopy(r, 36, 72, measurements);
  measurements.base = 30;
  const saved = await cabinetCodec.parse(await cabinetCodec.serialize(draft));
  assert.deepEqual(saved.shell, draft.shell);
  assert.equal(saved.shell.base, 24);
  const inspected = inspectShell(saved.shell);
  assert.equal(inspected.inside, 34.25);
  assert.equal(inspected.depth, 28);
  assert.equal(inspected.profile.length, 8);
  assert.equal(saved.review?.source, sourceNote(r));
  assert.match(required(saved.review).source, /37 × 42 × 73.*unverified/);
  assert.ok(
    inspectReview(saved, null).findings.some((f) => f.id === 'v-meta' && f.status === 'unknown'),
  );
  assert.equal(inspectShell((await referenceCopy(r, 36, 72, measurements)).shell).depth, 30);
  await assert.rejects(referenceCopy(r, 36, 72, { left: 35, right: 1 }), /stock/);
  await assert.rejects(referenceCopy(r, 36, 72, { ...measurements, rakeZ: 64 }), /heights/);
  for (const base of [0, -1, 1001, Infinity, NaN])
    await assert.rejects(referenceCopy(r, 36, 72, { base }), /positive/);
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
