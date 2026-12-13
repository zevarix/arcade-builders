import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { hardwareCatalog, validateCatalog, assessPanelThickness } from './hardware/catalog.mts';
import type { HardwareCatalog, ButtonProfile, LeverProfile } from './hardware/catalog.mts';
import { renderHardwareReference } from './scripts/hardware-reference.mts';
import { required } from './tests/tooling-helpers.mts';

const get = (id: string) => required(hardwareCatalog.profiles.find((p) => p.id === id));
const button = (id: string): ButtonProfile => {
  const p = get(id);
  assert.equal(p.kind, 'button');
  if (p.kind !== 'button') throw Error('Expected button');
  return p;
};
const lever = (id: string): LeverProfile => {
  const p = get(id);
  assert.equal(p.kind, 'lever');
  if (p.kind !== 'lever') throw Error('Expected lever');
  return p;
};

void test('manufacturer catalog retains source identity and explicit unknowns', () => {
  validateCatalog(hardwareCatalog);
  assert.equal(hardwareCatalog.profiles.length, 13);
  assert.ok(
    hardwareCatalog.profiles.every(
      (p) =>
        p.physicalFit === 'not-tested' &&
        p.connectorEnvelopeMm === null &&
        p.fullUnderPanelEnvelopeMm === null,
    ),
  );
  assert.deepEqual(
    hardwareCatalog.profiles.map((p) => p.id),
    [
      'seimitsu-ps-14-d',
      'seimitsu-ps-14-g',
      'seimitsu-ps-14-dn',
      'seimitsu-ps-14-gn',
      'seimitsu-ls-32-se',
      'seimitsu-ls-32-01-ss',
      'sanwa-obsf-24',
      'sanwa-obsf-30',
      'sanwa-obsn-24',
      'sanwa-obsn-30',
      'il-a0201',
      'il-a0211',
      'il-a0213',
    ],
  );
});
void test('snap-in thickness ranges do not imply suitability for 3/4 inch wood', () => {
  for (const id of ['seimitsu-ps-14-d', 'seimitsu-ps-14-g']) {
    const p = button(id);
    assert.deepEqual(p.panelThicknessMm, { min: 1.2, max: 3 });
    assert.equal(assessPanelThickness(p, 1.2), 'within-documented-range');
    assert.equal(assessPanelThickness(p, 3), 'within-documented-range');
    assert.equal(assessPanelThickness(p, 19.05), 'outside-documented-range');
    assert.equal(assessPanelThickness(p, 1.19), 'outside-documented-range');
    assert.throws(() => assessPanelThickness(p, NaN));
  }
  for (const id of ['seimitsu-ps-14-dn', 'seimitsu-ps-14-gn'])
    assert.equal(assessPanelThickness(button(id), 19.05), 'not-documented');
});
void test('button flange, nominal hole and nut are distinct dimensions', () => {
  const g = button('seimitsu-ps-14-g'),
    gn = button('seimitsu-ps-14-gn'),
    dn = button('seimitsu-ps-14-dn');
  assert.deepEqual(
    [g.holeDiameterMm, g.flangeDiameterMm, g.flangeSeatToTerminalTipMm],
    [30, 34.5, 33.2],
  );
  assert.deepEqual(
    [gn.holeDiameterMm, gn.flangeDiameterMm, gn.retainerOutsideRadiusMm, gn.retainerThicknessMm],
    [30, 33, 17.5, 6],
  );
  assert.deepEqual(
    [dn.holeDiameterMm, dn.flangeDiameterMm, dn.retainerOutsideRadiusMm],
    [24, 26.7, 14.2],
  );
});
void test('SE and SS plate profiles retain their own dimensions and vertical references', () => {
  const se = lever('seimitsu-ls-32-se'),
    ss = lever('seimitsu-ls-32-01-ss');
  assert.deepEqual(
    [se.plateWidthMm, se.plateDepthMm, se.roundMountHoleDiameterMm, se.upperShaftReference],
    [97, 65, 5, 'thread-tip'],
  );
  assert.deepEqual(
    [ss.plateWidthMm, ss.plateDepthMm, ss.roundMountHoleDiameterMm, ss.upperShaftReference],
    [91.6, 59, 4.9, 'shaft-shoulder'],
  );
  assert.equal(se.completeMountPattern, null);
  assert.equal(ss.installedDepthMm, null);
});
void test('catalog validation rejects contradictory geometry and invalid provenance', () => {
  const p = button('seimitsu-ps-14-g');
  const withProfile = (profile: ButtonProfile): HardwareCatalog => ({
    version: 2,
    units: 'mm',
    profiles: [profile],
  });
  assert.throws(() => validateCatalog({ ...hardwareCatalog, profiles: [p, p] }), /duplicate/);
  assert.throws(() => validateCatalog(withProfile({ ...p, holeDiameterMm: NaN })));
  assert.throws(() => validateCatalog(withProfile({ ...p, flangeDiameterMm: 20 })));
  assert.throws(() => validateCatalog(withProfile({ ...p, panelThicknessMm: { min: 5, max: 1 } })));
  assert.throws(() =>
    validateCatalog(
      withProfile({ ...p, source: { ...p.source, url: 'https://example.com/drawing.pdf' } }),
    ),
  );
  assert.throws(() => validateCatalog(withProfile({ ...p, source: { ...p.source, page: 0 } })));
});
void test('handbook table is generated from the exact typed source catalog', async () => {
  assert.equal(
    await readFile(
      new URL('./handbook/src/content/docs/reference/hardware-profiles.md', import.meta.url),
      'utf8',
    ),
    renderHardwareReference(),
  );
});

void test('Sanwa maximum-only specifications preserve unknown lower bound and envelope', () => {
  for (const [id, hole, max] of [
    ['sanwa-obsf-24', 24, 3.9],
    ['sanwa-obsf-30', 30, 3.9],
    ['sanwa-obsn-24', 24, 5],
    ['sanwa-obsn-30', 30, 5],
  ] as const) {
    const p = button(id);
    assert.equal(p.evidence, 'manufacturer-specification');
    assert.equal(p.source.page, null);
    assert.equal(p.holeDiameterMm, hole);
    assert.equal(p.holeToleranceMm, 0.1);
    assert.equal(p.flangeDiameterMm, null);
    assert.equal(p.retainerOutsideRadiusMm, null);
    assert.deepEqual(p.panelThicknessMm, { min: null, max });
    assert.equal(assessPanelThickness(p, max), 'not-above-documented-maximum');
    assert.equal(assessPanelThickness(p, max + 0.01), 'outside-documented-range');
    assert.equal(assessPanelThickness(p, 19.05), 'outside-documented-range');
  }
});
void test('iL technical sheets distinguish M28 thread, hole and illustrated assembly length', () => {
  for (const [id, maximum, length, cap] of [
    ['il-a0201', 20, 65, 22],
    ['il-a0211', 25, 70, 22.4],
    ['il-a0213', 25, 68, 22.3],
  ] as const) {
    const p = button(id);
    assert.equal(p.source.page, 2);
    assert.equal(p.source.revision, '2.0.0');
    assert.equal(p.evidence, 'manufacturer-drawing');
    assert.equal(p.bodyThread, 'M28');
    assert.equal(p.holeDiameterMm, 28.5);
    assert.equal(p.flangeDiameterMm, 33.5);
    assert.equal(p.capDiameterMm, cap);
    assert.equal(p.overallLengthMm, length);
    assert.equal(p.flangeSeatToTerminalTipMm, null);
    assert.equal(p.retainerOutsideRadiusMm, null);
    assert.deepEqual(p.panelThicknessMm, { min: 1, max: maximum });
    assert.equal(assessPanelThickness(p, 19.05), 'within-documented-range');
    assert.equal(assessPanelThickness(p, maximum + 0.01), 'outside-documented-range');
  }
});
void test('catalog evidence distinguishes product listings from technical drawings', () => {
  const p = button('sanwa-obsf-30');
  const q = button('il-a0201');
  const one = (profile: ButtonProfile): HardwareCatalog => ({
    version: 2,
    units: 'mm',
    profiles: [profile],
  });
  assert.throws(() => validateCatalog(one({ ...p, evidence: 'manufacturer-drawing' })));
  assert.throws(() => validateCatalog(one({ ...p, source: { ...p.source, page: 1 } })));
  assert.throws(() =>
    validateCatalog(
      one({ ...q, source: { ...q.source, url: q.source.url + '&redirect=https://example.com' } }),
    ),
  );
  assert.throws(() => validateCatalog(one({ ...q, source: { ...q.source, revision: null } })));
  assert.throws(() => validateCatalog(one({ ...q, overallLengthMm: 1 })));
  assert.throws(() => validateCatalog(one({ ...p, holeToleranceMm: 31 })));
});
