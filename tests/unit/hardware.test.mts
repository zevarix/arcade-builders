import test from 'node:test';
import {
  applyButtonProfile,
  buttonProfiles,
  pocketSeatDiameter,
  hardwareReferenceWarnings,
  raisedButtonDimensions,
  referenceNotes,
  retainerConflictWarnings,
  thicknessNote,
} from '../../.build/editor/hardware/button-profiles.mjs';
import {
  applyDeckReference,
  deckOptions,
  deckReferenceNotes,
} from '../../.build/editor/hardware/deck-profiles.mjs';
import { recessAdvisories } from '../../.build/editor/hardware/recess-advice.mjs';
import { svgDocument } from '../../.build/editor/svg-model.mjs';
import {
  createPart,
  defaultDesign,
  setUndersideEnvelope,
  machiningProjection,
  mountingThickness,
  setRecessPocket,
  normalizeDesign,
  movePart,
} from '../../.build/editor/model.mjs';
import { buildPlan, hardwarePartsSummary } from '../../.build/editor/exports.mjs';
import * as pdf from 'pdf-lib';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  hardwareCatalog,
  validateCatalog,
  assessPanelThickness,
  assessButtonHole,
} from '../../hardware/catalog.mts';
import type {
  HardwareCatalog,
  HardwareProfile,
  ButtonProfile,
  LeverProfile,
} from '../../hardware/catalog.mts';
import { renderHardwareReference } from '../../scripts/hardware-reference.mts';
import { component, parseDesign, required } from '../tooling-helpers.mts';
import { controlDeckCatalog, validateControlDeckCatalog } from '../../hardware/deck-catalog.mts';
import type {
  ControlDeckCatalog,
  TrackballProfile,
  SpinnerProfile,
} from '../../hardware/deck-catalog.mts';

const get = (id: string): HardwareProfile =>
  required(hardwareCatalog.profiles.find((p) => p.id === id));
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

void test('service switches keep one-sided openings, mounting limits and terminal depths separate', () => {
  for (const [id, min, flange, cap, depth, thread] of [
    ['e-switch-pv0h240ss', 12, 14, 9, 18, 'M12 × 0.75'],
    ['e-switch-pv2f240ss', 16, 18, 12, 17, 'M16 × 1.0'],
    ['e-switch-pv2f640ss', 16, 18, 12, null, 'M16 × 1.0'],
    ['e-switch-pv2h240ss', 16, 18, 12, 17, 'M16 × 1.0'],
    ['e-switch-pv2h640ss', 16, 18, 12, null, 'M16 × 1.0'],
    ['e-switch-pv2s240ss', 16, 18, 12, 17, 'M16 × 1.0'],
    ['e-switch-pv2s640ss', 16, 18, 12, null, 'M16 × 1.0'],
    ['e-switch-pv4f2b0ss', 19, 22, null, 35, 'M19 × 1.0'],
  ] as const) {
    const p = button(id);
    assert.equal(p.holeDiameterMm, null);
    assert.equal(p.holeToleranceMm, null);
    assert.deepEqual(p.holeRangeMm, { min, max: min + 0.2 });
    assert.equal(p.flangeDiameterMm, flange);
    assert.equal(p.capDiameterMm, cap);
    assert.equal(p.flangeSeatToTerminalTipMm, depth);
    assert.equal(p.bodyThread, thread);
    const limit = min === 19 ? 11 : 6;
    assert.equal(assessPanelThickness(p, limit), 'within-documented-range');
    assert.equal(assessPanelThickness(p, limit + 0.01), 'outside-documented-range');
    if (min === 16)
      assert.equal(p.aboveFlangeSeatMm, id.includes('pv2h') ? 3.1 : id.includes('pv2s') ? 3 : 1.5);
    assert.equal(p.retainerOutsideRadiusMm, null);
    assert.equal(p.retainerThicknessMm, null);
    assert.equal(assessButtonHole(p, min - 0.01), 'outside');
    assert.equal(assessButtonHole(p, min), 'within');
    assert.equal(assessButtonHole(p, min + 0.2), 'within');
    assert.equal(assessButtonHole(p, min + 0.21), 'outside');
    assert.equal(assessPanelThickness(p, 0.9), 'outside-documented-range');
    assert.equal(assessPanelThickness(p, 1), 'within-documented-range');
    assert.equal(assessPanelThickness(p, 6), 'within-documented-range');
    assert.equal(assessPanelThickness(p, 19.05), 'outside-documented-range');
    for (const bad of [
      { source: { ...p.source, url: p.source.url + '?other' } },
      { source: { ...p.source, page: 3 } },
      { model: 'Different variant' },
      { aboveFlangeSeatMm: 42 },
      { flangeSeatToBodyEndMm: 48 },
      { holeRangeMm: { min: min - 0.2, max: min + 0.2 } },
      { retainerOutsideRadiusMm: flange },
      { panelThicknessMm: { min: 1, max: 20 } },
    ]) {
      assert.throws(
        () => validateCatalog({ ...hardwareCatalog, profiles: [{ ...p, ...bad }] }),
        /evidence/,
      );
    }
  }
});

void test('measured service openings preserve legend and layout and never invent a bore', () => {
  const auxiliary = createPart('auxiliary', 'service', 5, 4);
  const source = normalizeDesign({
    ...defaultDesign(),
    parts: [{ ...auxiliary, legend: { kind: 'icon', id: 'guide', ink: 'auto' } }],
    groups: [],
  });
  const original = JSON.stringify(source);
  for (const [id, min, flange] of [
    ['e-switch-pv0h240ss', 12, 14],
    ['e-switch-pv2f240ss', 16, 18],
    ['e-switch-pv2f640ss', 16, 18],
    ['e-switch-pv2h240ss', 16, 18],
    ['e-switch-pv2h640ss', 16, 18],
    ['e-switch-pv2s240ss', 16, 18],
    ['e-switch-pv2s640ss', 16, 18],
    ['e-switch-pv4f2b0ss', 19, 22],
  ] as const) {
    assert.throws(
      () => applyButtonProfile(source, 'service', id),
      /larger than the documented flange/,
    );
    for (const bad of [NaN, Infinity, -1, 0, min - 0.01, min + 0.21])
      assert.throws(() => applyButtonProfile(source, 'service', id, bad), /documented range/);
    const measured = applyButtonProfile(source, 'service', id, min + 0.1);
    assert.deepEqual(component(measured, 'service'), {
      ...component(source, 'service'),
      hardwareProfileId: id,
      hole: (min + 0.1) / 25.4,
      diameter: flange / 25.4,
    });
    assert.equal(measured.version, source.version);
    assert.deepEqual(applyButtonProfile(measured, 'service', id), measured);
    assert.deepEqual(parseDesign(JSON.stringify(measured)), measured);
    assert.match(svgDocument(measured), /data-legend="true"/);
    assert.match(svgDocument(measured, 'drill'), /data-part="service"/);
    const unknown = normalizeDesign({
      ...source,
      version: 12,
      parts: [{ ...component(source, 'service'), hole: null }],
    });
    const retained = applyButtonProfile(unknown, 'service', id);
    assert.equal(component(retained, 'service').hole, null);
    assert.doesNotMatch(svgDocument(retained, 'drill'), /data-part="service"/);
    const local = setRecessPocket(measured, 'service', { diameter: 1, depth: 0.625 });
    assert.equal(local.panel.thickness, source.panel.thickness);
    assert.match(
      hardwareReferenceWarnings(local).join(' '),
      /Planned local material thickness 3.175 mm/,
    );
  }
  assert.throws(
    () => applyButtonProfile(source, 'service', 'sanwa-obsf-24', 24),
    /documented range/,
  );
  assert.equal(JSON.stringify(source), original);
});

void test('offset and rounded pocket walls constrain a centered retainer separately from web thickness', () => {
  const knob = { ...createPart('auxiliary', 'aux', 5, 4), hole: 24 / 25.4 };
  const base = normalizeDesign({ ...defaultDesign(), groups: [], parts: [knob] });
  const source = applyButtonProfile(base, 'aux', 'osc-osbmx-v2-24');
  const seat = (d: typeof source) =>
    pocketSeatDiameter(component(d, 'aux'), machiningProjection(d));
  assert.equal(seat(source), null);
  const round = setRecessPocket(source, 'aux', { diameter: 1.5, depth: 0.5 });
  assert.equal(seat(round), 1.5);
  assert.deepEqual(retainerConflictWarnings(round), []);
  for (const sign of [1, -1]) {
    const shifted = setRecessPocket(source, 'aux', {
      diameter: 1.5,
      depth: 0.5,
      offset: { x: 0.12 * sign, y: -0.16 * sign },
    });
    assert.ok(Math.abs(required(seat(shifted)) - 1.1) < 1e-8);
    assert.match(retainerConflictWarnings(shifted).join(' '), /29.56 mm.*pocket wall/);
    assert.match(
      recessAdvisories(shifted)
        .map((a) => a.message)
        .join(' '),
      /pocket wall/,
    );
    assert.equal(mountingThickness(shifted, component(shifted, 'aux')), 0.25);
    assert.equal(component(shifted, 'aux').hole, knob.hole);
  }
  const pocket = {
    id: 'p1',
    label: 'Shared',
    x: 4.35,
    y: 3.35,
    width: 2.5,
    height: 2.5,
    radius: 0.75,
    depth: 0.5,
  };
  const shared = normalizeDesign({ ...source, version: 4, pockets: [pocket] });
  assert.ok(Math.abs(required(seat(shared)) - (1.5 - 2 * Math.hypot(0.15, 0.15))) < 1e-8);
  assert.match(hardwareReferenceWarnings(shared).join(' '), /pocket wall/);
  const conflict = normalizeDesign({ ...shared, pockets: [{ ...pocket, x: 4 }] });
  assert.equal(seat(conflict), null);
  assert.equal(mountingThickness(conflict, component(conflict, 'aux')), null);
  assert.deepEqual(retainerConflictWarnings(conflict), []);
});

void test('every deck configuration preserves independent underside and grouped geometry across export', () => {
  for (const kind of ['trackball', 'spinner'] as const) {
    const part = createPart(kind, 'deck', 5, 4);
    const source = normalizeDesign({
      ...defaultDesign(),
      version: 2,
      parts: [
        { ...part, underside: { width: 4, depth: 3, offsetX: 0.125, offsetY: -0.25, height: 2 } },
        createPart('auxiliary', 'aux', 12, 4),
      ],
      groups: [{ id: 'player', label: 'Player', members: ['deck', 'aux'] }],
    });
    assert.throws(() => normalizeDesign({ ...source, version: 1 }), /version 2/);
    const options = deckOptions(kind);
    assert.ok(options.length > 1);
    for (const option of options) {
      const chosen = applyDeckReference(source, part.id, option.profile.id, option.id);
      const placed = component(chosen, part.id);
      assert.equal(placed.hole, option.hole ?? null);
      assert.equal(placed.diameter, option.diameter);
      assert.equal(placed.mounts, undefined);
      assert.equal(placed.plate, undefined);
      assert.deepEqual(placed.underside, component(source, part.id).underside);
      assert.deepEqual(parseDesign(JSON.stringify(chosen)), chosen);
      const moved = movePart(chosen, part.id, 5.5, 4);
      assert.equal(component(moved, 'aux').x, 12.5);
      assert.deepEqual(moved.groups, source.groups);
      assert.equal(svgDocument(moved, 'drill').includes('data-part="deck"'), kind === 'trackball');
      assert.match(svgDocument(moved, 'clearance'), /data-underside="deck"/);
      assert.match(
        deckReferenceNotes(placed, source.panel.thickness).join(' '),
        /Physical fit not tested/,
      );
    }
    assert.equal(component(source, part.id).hole, null);
  }
});

void test('manufacturer catalog retains source identity and explicit unknowns', () => {
  validateCatalog(hardwareCatalog);
  assert.equal(hardwareCatalog.profiles.length, 96);
  assert.deepEqual(
    buttonProfiles,
    hardwareCatalog.profiles.filter((p) => p.kind === 'button'),
  );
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
      'sanwa-obsfe-24',
      'sanwa-obsfe-30',
      'sanwa-obsf-30rg',
      'sanwa-obsc-30',
      'sanwa-obsj-30',
      'il-a0201',
      'il-a0211',
      'il-a0213',
      'il-a0212',
      'il-a0201c4tt000',
      'il-a0204',
      'qanba-gravity-ks-24',
      'qanba-gravity-ks-30',
      'qanba-gravity-lx-clear-30',
      'qanba-gravity-clear-30',
      'qanba-gravity-kt-30',
      'gamerfinger-hbfs-24-g3-buckle-black',
      'gamerfinger-hbfs-24-g3-screw-black',
      'gamerfinger-hbfs-30-g3-buckle-black',
      'gamerfinger-hbfs-30-g3-screw-black',
      'e-switch-pv0h240ss',
      'e-switch-pv2f240ss',
      'e-switch-pv2f640ss',
      'e-switch-pv2h240ss',
      'e-switch-pv2h640ss',
      'e-switch-pv2s240ss',
      'e-switch-pv2s640ss',
      'e-switch-pv4f2b0ss',

      'seimitsu-ls-32-sc-se',
      'seimitsu-ls-40-se',
      'seimitsu-ls-56-vf',
      'seimitsu-ls-56-01-vf',
      'seimitsu-ls-58-01-ss',
      'il-a03442',
      'il-a03551',
      'sanwa-jlf-tp-8y',
      'sanwa-jlf-tp-8y-sk',
      'sanwa-jlf-tp-8yt',
      'sanwa-jlf-tp-8yt-sk',
      'sanwa-jlx2-tp-8yt-sk',
      'ultimarc-classic',
      'ultimarc-ultralux',
      'ultimarc-goldleaf',
      'ultimarc-ultrastik-360-oval',
      'ultimarc-ultrastik-360-ball',
      'ultimarc-ultrastik-360-flight',
      'ultimarc-servostik',
      'ultimarc-mag-stik-plus',
      'baolian-round-locking-iii-click',
      'baolian-round-locking-iii-no-click',
      'baolian-round-locking-short-travel',
      'baolian-strengthened-round-24-click',
      'baolian-round-convexity-28-click',
      'baolian-bl-iron-base',
      'baolian-hall-35-unlit-no-connector',
      'baolian-hall-43-unlit-no-connector',
      'baolian-hall-43-lit-connector',
      'ist-alpha-45r',
      'ist-alpha-47c',
      'ist-alpha-49s',
      'ist-alpha-n',
      'crown-cwb-203-a',
      'crown-cwb-203-c',
      'crown-sdb-203-30',
      'crown-sdb-203c-30',
      'crown-309mj',
      'crown-309fj',
      'crown-309mj-dx',
      'crown-309fj-dx',
      'crown-303fj',
      'crown-303fj-dx',
      'crown-309fj-plus',
      'osc-osbmx-v2-24',
      'osc-osbmx-v2-24-thin',
      'osc-osbmx-v2-30',
      'osc-osbmx-v2-30-thin',
      'osc-osblp-v2-24',
      'osc-osblp-v2-24-thin',
      'osc-osblp-v2-30',
      'osc-osblp-v2-30-thin',
      'osc-osbhe-v2-24',
      'osc-osbhe-v2-24-thin',
      'osc-osbhe-v2-30',
      'osc-osbhe-v2-30-thin',
      'osc-osblp-v2-sitong-24',
      'osc-osblp-v2-sitong-30',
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
void test('KS opening intervals are independent of the button body and flange', () => {
  for (const size of [24, 30]) {
    const p = button('qanba-gravity-ks-' + size);
    assert.equal(p.holeDiameterMm, null);
    assert.equal(p.holeToleranceMm, null);
    assert.deepEqual(p.holeRangeMm, { min: size, max: size + 0.5 });
    assert.equal(p.bodyCalloutDiameterMm, size === 24 ? 23.7 : 28.9);
    assert.equal(p.flangeDiameterMm, size === 24 ? 27.2 : 33.6);
    assert.equal(p.capDiameterMm, size === 24 ? 20.7 : 25.5);
    assert.equal(p.aboveFlangeSeatMm, 5.6);
    assert.equal(p.flangeSeatToTerminalTipMm, size === 24 ? 26.5 : 28.3);
    for (const value of [size, size + 0.5])
      assert.equal(assessButtonHole(p, (value / 25.4) * 25.4), 'within');
    for (const value of [size - 0.01, size + 0.51])
      assert.equal(assessButtonHole(p, value), 'outside');
    assert.equal(assessButtonHole(p, null), 'not-measured');
    for (const value of [1, 5])
      assert.equal(assessPanelThickness(p, (value / 25.4) * 25.4), 'within-documented-range');
    assert.equal(assessPanelThickness(p, 0.99), 'outside-documented-range');
    assert.equal(assessPanelThickness(p, 5.01), 'outside-documented-range');
  }
});

void test('Qanba threaded figures and KT callouts preserve separate mounting evidence', () => {
  const lx = button('qanba-gravity-lx-clear-30');
  const clear = button('qanba-gravity-clear-30');
  assert.notEqual(lx.source.url, clear.source.url);
  assert.match(lx.source.url, /pushbutton-9$/);
  assert.match(clear.source.url, /pushbutton$/);
  for (const p of [lx, clear]) {
    assert.equal(p.mounting, 'threaded');
    assert.equal(p.holeDiameterMm, null);
    assert.deepEqual(p.holeRangeMm, { min: 30, max: 32 });
    assert.deepEqual(p.panelThicknessMm, { min: 1, max: 13 });
    assert.equal(p.flangeDiameterMm, 33.6);
    assert.equal(p.capDiameterMm, 24.48);
    assert.equal(p.aboveFlangeSeatMm, 6.5);
    assert.equal(p.flangeSeatToBodyEndMm, 19.7);
    assert.equal(p.flangeSeatToTerminalTipMm, null);
    assert.equal(p.retainerThicknessMm, 5.97);
    assert.equal(p.retainerOutsideRadiusMm, null);
    assert.equal(p.bodyThread, null);
    for (const hole of [30, 32]) assert.equal(assessButtonHole(p, hole), 'within');
    for (const hole of [29.99, 32.01]) assert.equal(assessButtonHole(p, hole), 'outside');
    for (const t of [1, 13]) assert.equal(assessPanelThickness(p, t), 'within-documented-range');
    for (const t of [0.99, 13.01])
      assert.equal(assessPanelThickness(p, t), 'outside-documented-range');
  }
  const kt = button('qanba-gravity-kt-30');
  assert.equal(kt.mounting, 'snap-in');
  assert.equal(kt.bodyCalloutDiameterMm, 28.9);
  assert.equal(kt.flangeDiameterMm, 33.6);
  assert.equal(kt.capDiameterMm, 25.51);
  assert.equal(kt.aboveFlangeSeatMm, 6.14);
  assert.equal(kt.flangeSeatToTerminalTipMm, 28.25);
  assert.equal(kt.holeDiameterMm, null);
  assert.equal(kt.holeRangeMm ?? null, null);
  assert.equal(kt.panelThicknessMm, null);
  for (const hole of [28.9, 30, 32]) assert.equal(assessButtonHole(kt, hole), 'not-documented');
  assert.equal(assessPanelThickness(kt, 3), 'not-documented');
});

void test('GamerFinger Black G3 references do not inherit thickness or geometry from related models', () => {
  for (const [size, fixing, range, sku] of [
    [24, 'buckle', null, 'HBFS-B24K'],
    [24, 'screw', { min: 1, max: 10 }, 'HBFS-S24K'],
    [30, 'buckle', { min: 2, max: 4 }, 'HBFS-B30K'],
    [30, 'screw', null, 'HBFS-S30K'],
  ] as const) {
    const p = button('gamerfinger-hbfs-' + size + '-g3-' + fixing + '-black');
    assert.equal(p.mounting, fixing === 'screw' ? 'threaded' : 'snap-in');
    assert.ok(p.source.title.includes(sku));
    assert.equal(p.source.reviewedOn, '2026-12-19');
    assert.equal(p.source.revision, null);
    assert.equal(p.holeDiameterMm, size);
    assert.equal(p.holeToleranceMm, null);
    assert.equal(p.flangeDiameterMm, null);
    assert.equal(p.capDiameterMm, null);
    assert.equal(p.flangeSeatToTerminalTipMm, null);
    assert.equal(p.retainerOutsideRadiusMm, null);
    assert.deepEqual(p.panelThicknessMm, range);
    assert.equal(assessButtonHole(p, size), 'within');
    assert.equal(assessButtonHole(p, size + 0.1), 'outside');
    if (range) {
      for (const t of [range.min, range.max])
        assert.equal(assessPanelThickness(p, t), 'within-documented-range');
      for (const t of [range.min - 0.01, range.max + 0.01])
        assert.equal(assessPanelThickness(p, t), 'outside-documented-range');
    } else {
      assert.equal(assessPanelThickness(p, 3), 'not-documented');
      assert.equal(assessPanelThickness(p, 19.05), 'not-documented');
    }
    assert.throws(() =>
      validateCatalog({
        version: 3,
        units: 'mm',
        profiles: [
          { ...p, source: { ...p.source, url: 'https://shop.gamerfinger.com/product/other/' } },
        ],
      }),
    );
  }
});

void test('catalog v3 validates intervals, unknown openings and one-sided limits while preserving v2', () => {
  const ks = button('qanba-gravity-ks-30');
  const one = (p: ButtonProfile, version: 2 | 3 = 3): HardwareCatalog => ({
    version,
    units: 'mm',
    profiles: [p],
  });
  assert.throws(() => validateCatalog(one(ks, 2)));
  const old = button('sanwa-obsf-30');
  validateCatalog(one(old, 2));
  validateCatalog(one(old));
  assert.equal(assessButtonHole(old, 29.9), 'within');
  assert.equal(assessButtonHole(old, 30.1), 'within');
  assert.equal(assessButtonHole(old, 30.101), 'outside');
  assert.equal(assessButtonHole(old, null), 'not-measured');
  assert.throws(() => assessButtonHole(ks, NaN));
  const partial: ButtonProfile = {
    ...ks,
    holeRangeMm: null,
    flangeDiameterMm: null,
    panelThicknessMm: { min: 1, max: null },
  };
  validateCatalog(one(partial));
  assert.equal(assessButtonHole(partial, 30), 'not-documented');
  assert.equal(assessPanelThickness(partial, 1), 'not-below-documented-minimum');
  assert.equal(assessPanelThickness(partial, 0.99), 'outside-documented-range');
  assert.equal(assessPanelThickness({ ...partial, panelThicknessMm: null }, 1), 'not-documented');
  for (const p of [
    { ...ks, holeRangeMm: { min: 30.5, max: 30 } },
    { ...ks, holeRangeMm: { min: 30, max: 30 } },
    { ...ks, holeRangeMm: { min: NaN, max: 30 } },
    { ...ks, holeDiameterMm: 30 },
    { ...ks, holeToleranceMm: 0.1 },
    { ...ks, flangeDiameterMm: 30.1 },
    { ...ks, panelThicknessMm: { min: null, max: null } },
    { ...ks, panelThicknessMm: { min: 1, max: 0 } },
  ])
    assert.throws(() => validateCatalog(one(p)));
});

void test('raised buttons use exact named visible endpoints, with conservative fallback', () => {
  for (const [id, flange, cap, rim, rise] of [
    ['qanba-gravity-ks-24', 27.2, 20.7, 2.8, 5.6],
    ['qanba-gravity-ks-30', 33.6, 25.5, 2.8, 5.6],
    ['qanba-gravity-lx-clear-30', 33.6, 24.48, 3, 6.5],
    ['qanba-gravity-clear-30', 33.6, 24.48, 3.8, 6.5],
    ['qanba-gravity-kt-30', 33.6, 25.51, 2.88, 6.14],
  ] as const) {
    const part = Object.freeze({
      ...createPart('button', 'b', 1, 2, 'B'),
      diameter: flange / 25.4,
      hardwareProfileId: id,
    });
    assert.equal(button(id).flangeSeatToRimTopMm, rim);
    const expected = {
      cap: cap / 50.8,
      base: rim / 25.4,
      rise: rise / 25.4,
      evidence: 'documented',
    };
    assert.deepEqual(raisedButtonDimensions(part), expected);
    assert.deepEqual(
      raisedButtonDimensions({ ...part, diameter: Number(part.diameter.toFixed(4)) }),
      expected,
    );
    // The clearance warning and visible geometry are independent.
    assert.deepEqual(raisedButtonDimensions({ ...part, hole: 0.5 }), expected);
    const custom = { ...part, diameter: part.diameter + 0.1 };
    assert.deepEqual(
      raisedButtonDimensions(custom),
      raisedButtonDimensions({ ...custom, hardwareProfileId: 'unknown' }),
    );
  }
  const generic = createPart('button', 'b', 1, 2, 'B');
  assert.deepEqual(
    raisedButtonDimensions({
      ...generic,
      hardwareProfileId: 'gamerfinger-hbfs-30-g3-buckle-black',
    }),
    raisedButtonDimensions(generic),
  );
  const partial = raisedButtonDimensions({
    ...generic,
    diameter: 34.5 / 25.4,
    hardwareProfileId: 'seimitsu-ps-14-g',
  });
  assert.deepEqual(partial, {
    cap: 26.2 / 50.8,
    rise: 5.2 / 25.4,
    base: (5.2 / 25.4) * (0.16 / 0.35),
    evidence: 'partial',
  });
  const ks = button('qanba-gravity-ks-30');
  for (const invalid of [-1, 0, NaN, 5.6, 6]) {
    assert.throws(() =>
      validateCatalog({
        version: 3,
        units: 'mm',
        profiles: [{ ...ks, flangeSeatToRimTopMm: invalid }],
      }),
    );
  }
});

void test('Ultimarc buttons preserve distinct body, opening and moving-part evidence', () => {
  const classic = button('ultimarc-classic');
  assert.equal(classic.bodyThread, 'M28 x 2');
  assert.equal(classic.holeDiameterMm, null);
  assert.equal(classic.flangeDiameterMm, 33.5);
  assert.equal(classic.overallLengthMm, 64.25);
  assert.equal(classic.flangeSeatToTerminalTipMm, null);
  assert.deepEqual(classic.panelThicknessMm, { min: 1, max: 20 });
  const ultra = button('ultimarc-ultralux');
  assert.deepEqual(ultra.holeRangeMm, { min: 28, max: 30 });
  assert.equal(ultra.holeDiameterMm, null);
  assert.equal(ultra.bodyCalloutDiameterMm, 28);
  assert.equal(ultra.flangeSeatToRimTopMm, 3.8);
  assert.equal(ultra.aboveFlangeSeatMm, 6.5);
  assert.deepEqual(ultra.panelThicknessMm, { min: 1, max: 25 });
  const gold = button('ultimarc-goldleaf');
  assert.deepEqual(gold.panelThicknessMm, { min: null, max: 19 });
  for (const p of [gold, classic]) assert.equal(p.holeDiameterMm, null);
  for (const n of [
    gold.flangeDiameterMm,
    gold.aboveFlangeSeatMm,
    gold.overallLengthMm,
    gold.flangeSeatToBodyEndMm,
    gold.flangeSeatToTerminalTipMm,
  ])
    assert.equal(n, null);
  assert.equal(gold.source.page, null);
  assert.equal(classic.source.page, null);
  assert.equal(classic.evidence, 'manufacturer-drawing');
  assert.throws(
    () =>
      validateCatalog({
        version: 3,
        units: 'mm',
        profiles: [{ ...classic, source: { ...classic.source, page: 1 } }],
      }),
    /evidence/,
  );
  assert.throws(
    () =>
      validateCatalog({
        version: 3,
        units: 'mm',
        profiles: [{ ...gold, evidence: 'manufacturer-drawing' }],
      }),
    /evidence/,
  );
});

void test('Ultimarc lever models keep partial plan and accessory measurements separate', () => {
  const oval = lever('ultimarc-ultrastik-360-oval');
  const ball = lever('ultimarc-ultrastik-360-ball');
  const flight = lever('ultimarc-ultrastik-360-flight');
  const servo = lever('ultimarc-servostik');
  const mag = lever('ultimarc-mag-stik-plus');
  assert.deepEqual(
    [
      oval.upperShaftReferenceHeightMm,
      ball.upperShaftReferenceHeightMm,
      flight.upperShaftReferenceHeightMm,
    ],
    [78, 69, 130],
  );
  assert.deepEqual(
    [oval.plateWidthMm, oval.plateDepthMm, flight.plateWidthMm, flight.plateDepthMm],
    [91, 80, 97, 64],
  );
  assert.deepEqual(oval.mountingSpacingsMm, { feature: 'round-holes', x: 76, y: 66 });
  assert.deepEqual(flight.mountingSpacingsMm, { feature: 'slotted-features', x: 81.6, y: 44 });
  assert.equal(flight.roundMountHoleDiameterMm, null);
  assert.deepEqual([servo.plateWidthMm, servo.plateDepthMm], [78, 95]);
  assert.deepEqual(servo.illustratedPlanSpanMm, {
    width: 105,
    depth: 104,
    includes: 'servo-motor',
  });
  assert.equal(mag.plateTopToBottomMm, null);
  for (const p of [oval, ball, flight, servo, mag]) {
    assert.equal(p.shaftOpeningDiameterMm, null);
    assert.equal(p.installedDepthMm, null);
    assert.equal(p.completeMountPattern, null);
  }
  for (const invalid of [
    { ...oval, mountingSpacingsMm: { feature: 'round-holes' as const, x: 92, y: 66 } },
    {
      ...servo,
      illustratedPlanSpanMm: { width: 77, depth: 104, includes: 'servo-motor' as const },
    },
    { ...flight, shaftOpeningDiameterMm: 32 },
  ])
    assert.throws(() => validateCatalog({ version: 3, units: 'mm', profiles: [invalid] }));
});

void test('handbook table is generated from the exact typed source catalog', async () => {
  assert.equal(
    await readFile(
      new URL('../../handbook/src/content/docs/reference/hardware-profiles.md', import.meta.url),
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

void test('reviewed Sanwa variants retain exact model-specific limits and evidence', () => {
  for (const [id, hole, maximum, listing, switchName] of [
    ['sanwa-obsfe-24', 24, 3.9, '000000000112', 'SW-68'],
    ['sanwa-obsfe-30', 30, 3.9, '000000000111', 'SW-68'],
    ['sanwa-obsf-30rg', 30, 3.7, '000000000180', 'RG-SG'],
    ['sanwa-obsc-30', 30, 3.9, '000000000177', 'SW-68'],
    ['sanwa-obsj-30', 30, 3.9, '000000000174', 'SW-68'],
  ] as const) {
    const p = button(id);
    assert.equal(p.holeDiameterMm, hole);
    assert.equal(p.holeToleranceMm, 0.1);
    assert.equal(p.flangeDiameterMm, null);
    assert.equal(p.mounting, 'snap-in');
    assert.deepEqual(p.panelThicknessMm, { min: null, max: maximum });
    assert.equal(p.source.url, 'https://www.sanwa-d.shop/shopdetail/' + listing + '/');
    assert.ok(p.switchDescription?.startsWith(switchName));
    assert.equal(assessPanelThickness(p, maximum), 'not-above-documented-maximum');
    assert.equal(assessPanelThickness(p, maximum + 0.01), 'outside-documented-range');
  }
  assert.ok(!hardwareCatalog.profiles.some((p) => p.id === 'sanwa-obsc-24'));
});

void test('iL convex and RGB variants retain their own bodies, mounting ranges and terminal limits', () => {
  for (const [id, attachment, page, revision, flange, cap, top, body, overall] of [
    ['il-a0212', 990, 2, '2.0.0', 33.4, 22.2, 7.8, 30.2, 64.2],
    ['il-a0201c4tt000', 996, 1, '1.0.0', 33.5, null, 7.6, 31.2, 65.1],
  ] as const) {
    const p = button(id);
    assert.ok(p.source.url.endsWith('id_attachment=' + attachment));
    assert.deepEqual(
      [p.source.page, p.source.revision, p.source.reviewedOn],
      [page, revision, '2026-12-28'],
    );
    assert.deepEqual(
      [
        p.flangeDiameterMm,
        p.capDiameterMm,
        p.aboveFlangeSeatMm,
        p.flangeSeatToBodyEndMm,
        p.overallLengthMm,
      ],
      [flange, cap, top, body, overall],
    );
    assert.equal(p.bodyThread, 'M28');
    assert.equal(p.holeDiameterMm, 28.5);
    assert.equal(p.holeToleranceMm, null);
    assert.deepEqual(p.panelThicknessMm, { min: 1, max: 20 });
    assert.equal(assessPanelThickness(p, 20.01), 'outside-documented-range');
    assert.equal(p.flangeSeatToTerminalTipMm, null);
    assert.equal(p.connectorEnvelopeMm, null);
  }
  assert.match(button('il-a0201c4tt000').switchDescription ?? '', /CH3T-4,75.*200 mm/);
  assert.equal(assessPanelThickness(button('il-a0213'), 20.01), 'within-documented-range');
});

void test('iL internal-switch PSL-MI retains the distinct revision and overall dimensions', () => {
  const p = button('il-a0204');
  assert.equal(p.source.revision, '3.0.0');
  assert.equal(p.source.page, 2);
  assert.equal(
    p.source.url,
    'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=998',
  );
  assert.equal(p.mounting, 'threaded');
  assert.deepEqual(
    [
      p.holeDiameterMm,
      p.flangeDiameterMm,
      p.capDiameterMm,
      p.bodyCalloutDiameterMm,
      p.aboveFlangeSeatMm,
      p.overallLengthMm,
    ],
    [28.5, 34, 21.5, 28, 6.3, 42.7],
  );
  assert.equal(p.bodyThread, null);
  assert.equal(p.flangeSeatToBodyEndMm, null);
  assert.equal(p.connectorEnvelopeMm, null);
  assert.deepEqual(p.panelThicknessMm, { min: 1, max: 20 });
  assert.equal(assessPanelThickness(p, 19.05), 'within-documented-range');
  assert.equal(assessPanelThickness(p, 20.01), 'outside-documented-range');
});

void test('new Seimitsu lever drawings distinguish plate, height reference and partial mounting callouts', () => {
  for (const [id, plate, width, depth, hole, reference, upper, lower, thread, x, y, span] of [
    [
      'seimitsu-ls-32-sc-se',
      'SE',
      97,
      65,
      5,
      'shaft-shoulder',
      27.54,
      39.66,
      'M6 x 1.0',
      42.5,
      10,
      88.4,
    ],
    ['seimitsu-ls-40-se', 'SE', 97, 65, 5, 'thread-tip', 39.93, 40.57, 'M6 x 1.0', 42.5, 10, 88.4],
    [
      'seimitsu-ls-56-vf',
      'VF',
      75,
      65,
      4.5,
      'shaft-shoulder',
      32.15,
      38.1,
      'M6 x 1.0',
      32.5,
      0,
      67.3,
    ],
    [
      'seimitsu-ls-56-01-vf',
      'VF',
      75,
      65,
      4.5,
      'shaft-shoulder',
      32.15,
      38.1,
      'M6 x 1.0',
      32.5,
      0,
      64,
    ],
    ['seimitsu-ls-58-01-ss', 'SS', 91.6, 59, 4.9, 'ball-underside', 32.15, 38.1, null, 40, 0, 64],
  ] as const) {
    const p = lever(id);
    assert.deepEqual(
      [
        p.plate,
        p.plateWidthMm,
        p.plateDepthMm,
        p.roundMountHoleDiameterMm,
        p.upperShaftReference,
        p.upperShaftReferenceHeightMm,
        p.plateTopToBottomMm,
        p.shaftThread,
      ],
      [plate, width, depth, hole, reference, upper, lower, thread],
    );
    assert.deepEqual(p.mountingCallouts, {
      roundHoleAbsXmm: x,
      roundHoleAbsYmm: y,
      sideViewSpanMm: span,
    });
    assert.equal(p.plateThicknessMm, 1.6);
    assert.equal(p.source.page, 1);
    assert.equal(p.source.revision, null);
    assert.equal(p.source.reviewedOn, '2026-12-13');
    assert.equal(p.completeMountPattern, null);
    assert.equal(p.shaftOpeningDiameterMm, null);
    assert.equal(p.installedDepthMm, null);
    assert.ok(p.source.url.includes(id === 'seimitsu-ls-58-01-ss' ? '/2024/05/' : '/2023/11/'));
  }
});

void test('partial lever callouts cannot exceed plate bounds or imply complete templates', () => {
  const p = lever('seimitsu-ls-56-vf');
  const callouts = required(p.mountingCallouts);
  const withLever = (profile: LeverProfile): HardwareCatalog => ({
    version: 2,
    units: 'mm',
    profiles: [profile],
  });
  for (const bad of [
    { ...callouts, roundHoleAbsXmm: 40 },
    { ...callouts, roundHoleAbsYmm: -1 },
    { ...callouts, roundHoleAbsYmm: Infinity },
    { ...callouts, sideViewSpanMm: 0 },
  ])
    assert.throws(() => validateCatalog(withLever({ ...p, mountingCallouts: bad })));
});

void test('iL lever drawings preserve different mounting feature shapes and variant heights', () => {
  const euro = lever('il-a03442');
  const magnetic = lever('il-a03551');
  assert.deepEqual([euro.plateWidthMm, euro.plateDepthMm, euro.plateThicknessMm], [91, 79, 8.8]);
  assert.deepEqual(
    [magnetic.plateWidthMm, magnetic.plateDepthMm, magnetic.plateThicknessMm],
    [95.4, 63.3, 2],
  );
  assert.equal(euro.source.revision, '2.0.0');
  assert.equal(magnetic.source.revision, '3.0.0');
  assert.equal(euro.panelMountingCallouts?.page, 2);
  assert.equal(magnetic.panelMountingCallouts?.page, 3);
  assert.deepEqual(euro.panelMountingCallouts?.groups, [
    {
      shape: 'round',
      diameterMm: 5.9,
      flatWidthMm: null,
      flatAxis: null,
      columns: 2,
      rows: 2,
      spacingXmm: 75.9,
      spacingYmm: 65.6,
    },
    {
      shape: 'flattened-round',
      diameterMm: 9.9,
      flatWidthMm: 7.4,
      flatAxis: 'x',
      columns: 2,
      rows: 2,
      spacingXmm: 77.4,
      spacingYmm: 46.3,
    },
  ]);
  assert.deepEqual(magnetic.panelMountingCallouts?.groups, [
    {
      shape: 'flattened-round',
      diameterMm: 9,
      flatWidthMm: 7,
      flatAxis: 'x',
      columns: 2,
      rows: 2,
      spacingXmm: 76,
      spacingYmm: 46.5,
    },
    {
      shape: 'flattened-round',
      diameterMm: 8,
      flatWidthMm: 5.3,
      flatAxis: 'y',
      columns: 2,
      rows: 1,
      spacingXmm: 74.4,
      spacingYmm: null,
    },
  ]);
  assert.equal(euro.illustratedOverallLengthMm, 146.5);
  assert.equal(euro.upperShaftReferenceHeightMm, 86.95);
  assert.equal(euro.upperShaftReference, 'handle-top');
  assert.equal(magnetic.illustratedOverallLengthMm, 126);
  assert.equal(magnetic.roundMountHoleDiameterMm, null);
  assert.deepEqual(magnetic.handleHeightOptions, [
    { dustCoverLengthMm: 24, handleTopAbovePlateMm: 70 },
    { dustCoverLengthMm: 34, handleTopAbovePlateMm: 80 },
    { dustCoverLengthMm: 41, handleTopAbovePlateMm: 87 },
  ]);
  for (const p of [euro, magnetic]) {
    assert.equal(p.shaftOpeningDiameterMm, 35);
    assert.equal(p.plateTopToBottomMm, null);
    assert.equal(p.completeMountPattern, null);
    assert.equal(p.installedDepthMm, null);
    assert.equal(p.connectorEnvelopeMm, null);
  }
});
void test('panel mounting callouts reject invalid shapes, widths and spans', () => {
  const p = lever('il-a03442');
  const panel = required(p.panelMountingCallouts);
  const round = required(panel.groups[0]);
  const flat = required(panel.groups[1]);
  const withLever = (profile: LeverProfile): HardwareCatalog => ({
    version: 2,
    units: 'mm',
    profiles: [profile],
  });
  for (const groups of [
    [{ ...round, flatWidthMm: 3 }],
    [{ ...flat, flatWidthMm: 10 }, round],
    [{ ...flat, flatAxis: null }, round],
    [{ ...flat, spacingXmm: 100 }, round],
    [{ ...flat, spacingYmm: null }, round],
  ])
    assert.throws(() =>
      validateCatalog(withLever({ ...p, panelMountingCallouts: { ...panel, groups } })),
    );
  assert.throws(() => validateCatalog(withLever({ ...p, shaftOpeningDiameterMm: 100 })));
  assert.throws(() => validateCatalog(withLever({ ...p, roundMountHoleDiameterMm: 8 })));
  assert.throws(() => validateCatalog(withLever({ ...p, upperShaftReferenceHeightMm: null })));
});

void test('Sanwa lever specifications preserve mounting size separately from unknown drilling geometry', () => {
  for (const [model, listing, plate, cover, span, cross] of [
    ['jlf-tp-8y', '000000000101', false, false, 65, null],
    ['jlf-tp-8y-sk', '000000000102', false, true, 65, null],
    ['jlf-tp-8yt', '000000000100', true, false, 85, 40],
    ['jlf-tp-8yt-sk', '000000000097', true, true, 85, 40],
    ['jlx2-tp-8yt-sk', '000000000105', true, true, 85, 40],
  ] as const) {
    const p = lever('sanwa-' + model);
    assert.equal(p.evidence, 'manufacturer-specification');
    assert.equal(p.source.page, null);
    assert.equal(p.source.revision, null);
    assert.equal(p.source.url, 'https://www.sanwa-d.shop/shopdetail/' + listing + '/');
    assert.deepEqual(p.mountingSpecification, {
      spanMm: span,
      crossSpanMm: cross,
      flatPlateIncluded: plate,
      shaftCoverIncluded: cover,
      tiltAngleDeg: 8.5,
      modes: [4, 8],
      ballIncluded: false,
    });
    for (const v of [
      p.plateWidthMm,
      p.plateDepthMm,
      p.plateThicknessMm,
      p.roundMountHoleDiameterMm,
      p.shaftOpeningDiameterMm,
      p.upperShaftReferenceHeightMm,
      p.plateTopToBottomMm,
      p.shaftThread,
      p.completeMountPattern,
      p.installedDepthMm,
    ])
      assert.equal(v, null);
  }
});

void test('listing-only levers cannot invent a plate or a qualified mounting template', () => {
  const p = lever('sanwa-jlf-tp-8y');
  const spec = required(p.mountingSpecification);
  const one = (profile: LeverProfile): HardwareCatalog => ({
    version: 2,
    units: 'mm',
    profiles: [profile],
  });
  for (const bad of [
    { ...p, plateWidthMm: 85 },
    { ...p, shaftOpeningDiameterMm: 24 },
    { ...p, mountingSpecification: { ...spec, spanMm: 0 } },
    { ...p, mountingSpecification: { ...spec, crossSpanMm: 40 } },
    { ...p, mountingSpecification: { ...spec, tiltAngleDeg: 90 } },
  ])
    assert.throws(() => validateCatalog(one(bad)));
});

void test('trackball mounting alternatives retain mixed-unit callouts and blind fasteners', () => {
  validateControlDeckCatalog(controlDeckCatalog);
  const p: TrackballProfile = required(
    controlDeckCatalog.profiles.find((p) => p.kind === 'trackball'),
  );
  assert.equal(p.nominalBallDiameterIn, 3);
  assert.deepEqual(
    p.variants.map((v) => v.opening),
    [
      { mm: 82, inches: 3.25, approximate: false },
      { mm: 86, inches: 3.375, approximate: true },
    ],
  );
  assert.deepEqual(
    p.variants.map((v) => v.alternateOpeningMm),
    [null, 90],
  );
  assert.deepEqual(p.variants[1]?.preferredThickness, {
    mm: 17,
    inches: 0.625,
    approximate: false,
  });
  assert.equal(p.mounting.method, 'blind-inserts');
  assert.equal(p.mounting.housingHoleDiameterMm, 5);
  assert.deepEqual(p.mounting.insertBore, { mm: 6, inches: 0.25, approximate: false });
  assert.deepEqual(p.mounting.spacingMm, { x: 81.32, y: 81.32 });
  assert.deepEqual(p.illustratedHousingHeight, { mm: 53, inches: 2, approximate: false });
  assert.equal(p.mounting.signedPositions, null);
  assert.equal(p.mounting.blindDepthMm, null);
});
void test('spinner accessory diameter does not establish bore or flyweight dimensions', () => {
  const p: SpinnerProfile = required(controlDeckCatalog.profiles.find((p) => p.kind === 'spinner'));
  assert.equal(p.pulsesPerRevolution, 1200);
  assert.deepEqual(
    p.attachments.map((a) => a.diameterMm),
    [38, 42, 160],
  );
  assert.equal(p.openingDiameterMm, null);
  assert.equal(p.dimensionalIllustration.reviewed, true);
  assert.equal(p.panelThicknessMm, null);
  assert.match(p.unresolved.join(' '), /34 and 44 without units/);
  assert.throws(() =>
    validateControlDeckCatalog({
      version: 1,
      profiles: [
        { ...p, dimensionalIllustration: { ...p.dimensionalIllustration, reviewed: false } },
      ],
    }),
  );
  assert.ok(p.flyweights.every((f) => f.diameterMm === null));
  for (const profile of controlDeckCatalog.profiles) {
    assert.equal(profile.completeMountPattern, null);
    assert.equal(profile.installedDepthMm, null);
    assert.equal(profile.connectorEnvelopeMm, null);
    assert.equal(profile.physicalFit, 'not-tested');
  }
});
void test('accessory listings identify each size and preserve both U-Trak hole choices', () => {
  const ball: TrackballProfile = required(
    controlDeckCatalog.profiles.find((p) => p.kind === 'trackball'),
  );
  const dial: SpinnerProfile = required(
    controlDeckCatalog.profiles.find((p) => p.kind === 'spinner'),
  );
  const original = required(ball.variants.find((v) => !v.trim));
  const trim = required(ball.variants.find((v) => v.trim));
  const guide = renderHardwareReference();
  const root = 'https://www.ultimarc.com/trackballs-and-spinners/';
  const knobs = root + 'spinner-accessories/';
  assert.deepEqual(ball.trimListing, {
    sku: 'CTUB01',
    url: root + 'trackball-accessories/optional-trim-bezel-for-u-trak/',
  });
  assert.deepEqual(
    dial.attachments.map((a) => [a.id, a.listing.sku, a.diameterMm, a.listing.url]),
    [
      [
        'medium-sculptured',
        'CSKSMSIL',
        38,
        knobs + 'knobs-for-spintrak-medium-sculptured-top/?variation_id=69',
      ],
      ['large', 'CSKLGBLK', 42, knobs + 'knobs-for-spintrak-large/?variation_id=68'],
      ['mini-wheel', 'CSWHL1', 160, knobs + 'mini-steering-wheel-for-spintrak/'],
    ],
  );
  for (const listing of [ball.trimListing, ...dial.attachments.map((a) => a.listing)])
    assert.ok(guide.includes('[' + listing.sku + '](' + listing.url + ')'));
  const check = (p: TrackballProfile | SpinnerProfile) =>
    validateControlDeckCatalog({ version: 1, profiles: [p] });
  assert.throws(
    () => check({ ...ball, trimListing: required(dial.attachments[0]).listing }),
    /trim evidence/,
  );
  for (const change of [
    { alternateOpeningInches: null },
    { alternateOpeningMm: 88.9 },
    { alternateOpeningInches: 90 / 25.4 },
  ])
    assert.throws(
      () => check({ ...ball, variants: [original, { ...trim, ...change }] }),
      /both published/,
    );
  const medium = required(dial.attachments.find((a) => a.id === 'medium-sculptured'));
  const large = required(dial.attachments.find((a) => a.id === 'large'));
  const wheel = required(dial.attachments.find((a) => a.id === 'mini-wheel'));
  for (const change of [
    { listing: large.listing },
    { diameterMm: 34 },
    { listing: { ...medium.listing, url: large.listing.url } },
  ])
    assert.throws(
      () => check({ ...dial, attachments: [{ ...medium, ...change }, large, wheel] }),
      /mismatched spinner/i,
    );
});
void test('deck validation rejects inconsistent geometry and unsupported provenance', () => {
  const p: TrackballProfile = required(
    controlDeckCatalog.profiles.find((p) => p.kind === 'trackball'),
  );
  const s: SpinnerProfile = required(controlDeckCatalog.profiles.find((p) => p.kind === 'spinner'));
  const one = (profile: TrackballProfile | SpinnerProfile): ControlDeckCatalog => ({
    version: 1,
    profiles: [profile],
  });
  const variant = required(p.variants[0]);
  assert.throws(
    () =>
      validateControlDeckCatalog(
        one({
          ...p,
          variants: [{ ...variant, alternateOpeningInches: 3.5 }, required(p.variants[1])],
        }),
      ),
    /alternate inch/,
  );
  assert.throws(() => validateControlDeckCatalog({ version: 1, profiles: [p, p] }), /duplicate/);
  assert.throws(() =>
    validateControlDeckCatalog(one({ ...p, source: { ...p.source, url: 'https://example.com/' } })),
  );
  assert.throws(() => validateControlDeckCatalog(one({ ...p, nominalBallDiameterIn: NaN })));
  assert.throws(() =>
    validateControlDeckCatalog(
      one({
        ...p,
        variants: [
          { ...variant, opening: { mm: 10, inches: 0.5, approximate: false } },
          required(p.variants[1]),
        ],
      }),
    ),
  );
  assert.throws(() =>
    validateControlDeckCatalog(one({ ...p, mounting: { ...p.mounting, fastenerCount: 3 } })),
  );
  assert.throws(() =>
    validateControlDeckCatalog(
      one({
        ...s,
        attachments: [{ ...required(s.attachments[0]), diameterMm: 0 }, ...s.attachments.slice(1)],
      }),
    ),
  );
});

void test('Baolian profiles bind exact order groups to printed revisions and drawing pages', () => {
  const cases = [
    [
      'round-locking-iii-click',
      '1.1',
      '2021-10-13',
      4,
      ['10113900', '10113901', '10113902', '10113903', '10113904', '10113905', '10113906'],
    ],
    [
      'round-locking-iii-no-click',
      '1.1',
      '2021-10-13',
      4,
      ['10113907', '10113908', '10113909', '10113910', '10113911', '10113912', '10113913'],
    ],
    [
      'round-locking-short-travel',
      '1.1',
      '2019-01-19',
      4,
      ['10123030', '10123031', '10123032', '10123033', '10123034', '10123035'],
    ],
    [
      'strengthened-round-24-click',
      '1.0',
      '2018-08-28',
      4,
      ['10109006', '10109007', '10109008', '10109009'],
    ],
    [
      'round-convexity-28-click',
      '1.0',
      '2018-08-28',
      4,
      ['10103010', '10103011', '10103012', '10103013'],
    ],
    ['bl-iron-base', '1.0', '2015-08-21', 3, ['10612010', '10612044']],
    [
      'hall-35-unlit-no-connector',
      '1.0',
      '2021-06-03',
      7,
      ['10111305', '10111302', '10111303', '10111304', '10111309', '10111301'],
    ],
    ['hall-43-unlit-no-connector', '1.0', '2021-06-03', 8, ['10111300']],
    ['hall-43-lit-connector', '1.0', '2021-06-03', 10, ['10111200']],
  ] as const;
  const baolian = hardwareCatalog.profiles.filter((p) => p.manufacturer === 'Baolian');
  assert.equal(baolian.length, cases.length);
  const seen = new Set<string>();
  for (const [id, rev, date, page, skus] of cases) {
    const profile = get('baolian-' + id);
    assert.equal(profile.source.revision, rev);
    assert.equal(profile.source.documentDate, date);
    assert.equal(profile.source.page, page);
    assert.equal(profile.source.printedPage, page - 1);
    const order = required(profile.ordering);
    assert.equal(order.page, 2);
    assert.equal(order.printedPage, 1);
    assert.deepEqual(
      order.variants.map((v) => v.sku),
      skus,
    );
    for (const v of order.variants) {
      assert.ok(v.color);
      assert.ok(!seen.has(v.sku));
      seen.add(v.sku);
    }
    assert.equal(profile.physicalFit, 'not-tested');
  }
  assert.equal(seen.size, 38);
  assert.ok(!seen.has('10123036'));
  assert.ok(!baolian.some((p) => /ac1/i.test(p.id) || p.id.includes('hall-35-lit')));
  const p = button('baolian-round-locking-iii-click');
  const order = required(p.ordering);
  assert.throws(
    () =>
      validateCatalog({
        ...hardwareCatalog,
        profiles: [
          {
            ...p,
            ordering: {
              ...order,
              variants: [required(order.variants[0]), required(order.variants[0])],
            },
          },
        ],
      }),
    /duplicate Baolian order code/,
  );
  assert.throws(
    () =>
      validateCatalog({
        ...hardwareCatalog,
        profiles: [{ ...p, source: { ...p.source, printedPage: 2 } }],
      }),
    /revision and ordering/,
  );
  assert.throws(
    () =>
      validateCatalog({
        ...hardwareCatalog,
        profiles: [
          {
            ...p,
            source: {
              ...p.source,
              url: 'https://www.bao-lian.com/wp-content/uploads/2026/06/unreviewed.pdf',
            },
          },
        ],
      }),
    /Invalid hardware evidence/,
  );
});

void test('Baolian body, thread, rim and terminal measurements never supply undocumented openings', () => {
  const cases = [
    ['round-locking-iii-click', 32.8, 24.9, 3.5, 7.42, 26.4, null, null, 33.82],
    ['round-locking-iii-no-click', 32.8, 24.9, 3.5, 7.42, 26.4, null, null, 33.82],
    ['round-locking-short-travel', 32.8, 24.7, 3.5, 7.2, null, null, 17, null],
    ['strengthened-round-24-click', 27.6, 19.6, 3, null, null, 'M24 x 2', 26, null],
    ['round-convexity-28-click', 34.2, 22.7, 4.7, null, null, 'M28 x 1.5', 33.3, null],
  ] as const;
  for (const [id, flange, cap, rim, rise, terminal, thread, end, overall] of cases) {
    const p = button('baolian-' + id);
    assert.deepEqual(
      [
        p.flangeDiameterMm,
        p.capDiameterMm,
        p.flangeSeatToRimTopMm,
        p.aboveFlangeSeatMm,
        p.flangeSeatToTerminalTipMm,
        p.bodyThread,
        p.flangeSeatToBodyEndMm,
        p.overallLengthMm,
      ],
      [flange, cap, rim, rise, terminal, thread, end, overall],
    );
    assert.equal(p.holeDiameterMm, null);
    assert.equal(p.holeRangeMm, null);
    assert.equal(p.panelThicknessMm, null);
    assert.equal(p.retainerOutsideRadiusMm, null);
    assert.equal(p.retainerThicknessMm, null);
    assert.equal(assessButtonHole(p, 29), 'not-documented');
    assert.equal(assessPanelThickness(p, 19.05), 'not-documented');
    assert.throws(
      () => validateCatalog({ ...hardwareCatalog, profiles: [{ ...p, holeDiameterMm: 24 }] }),
      /do not specify panel openings/,
    );
    const actual = raisedButtonDimensions({
      ...createPart('button', 'b', 1, 2, 'B'),
      diameter: flange / 25.4,
      hardwareProfileId: p.id,
    });
    assert.equal(actual.cap, cap / (2 * 25.4));
    assert.equal(actual.base, rim / 25.4);
    if (rise === null) {
      assert.equal(actual.evidence, 'partial');
      assert.ok(actual.rise > actual.base);
    } else {
      assert.equal(actual.evidence, 'documented');
      assert.equal(actual.rise, rise / 25.4);
    }
  }
});

void test('Baolian lever bottom spans preserve both top and underside reference planes', () => {
  const iron = lever('baolian-bl-iron-base');
  assert.deepEqual(
    [
      iron.plateWidthMm,
      iron.plateDepthMm,
      iron.plateThicknessMm,
      iron.ballDiameterMm,
      iron.ballUndersideAbovePlateMm,
      iron.upperShaftReferenceHeightMm,
      iron.plateTopToBottomMm,
      iron.plateUndersideToBottomMm,
    ],
    [95, 66, null, 35, 44, 78.2, 40.7, undefined],
  );
  for (const [id, ball, top, underside, bottom] of [
    ['hall-35-unlit-no-connector', 34.8, 69.74, 55.9, 57.9],
    ['hall-43-unlit-no-connector', 43, 77.71, 55.9, 57.9],
    ['hall-43-lit-connector', 43, 77.71, 57.7, 59.7],
  ] as const) {
    const p = lever('baolian-' + id);
    assert.deepEqual(
      [
        p.plateWidthMm,
        p.plateDepthMm,
        p.plateThicknessMm,
        p.ballDiameterMm,
        p.ballUndersideAbovePlateMm,
        p.upperShaftReferenceHeightMm,
        p.plateUndersideToBottomMm,
        p.plateTopToBottomMm,
      ],
      [78, 95, 2, ball, 35.95, top, underside, bottom],
    );
    assert.ok(
      Math.abs(
        required(p.plateUndersideToBottomMm) +
          required(p.plateThicknessMm) -
          required(p.plateTopToBottomMm),
      ) < 1e-9,
    );
    assert.equal(p.shaftOpeningDiameterMm, null);
    assert.equal(p.installedDepthMm, null);
    assert.equal(p.completeMountPattern, null);
    assert.equal(p.connectorEnvelopeMm, null);
    assert.throws(
      () =>
        validateCatalog({
          ...hardwareCatalog,
          profiles: [{ ...p, plateTopToBottomMm: underside }],
        }),
      /underside reference planes/,
    );
  }
});

void test('IST Alpha specifications keep switch identity, panel minimum and body references separate', () => {
  for (const [name, code, pid, switchDescription, excludes] of [
    ['45R', 'ISL-45R Alpha', 478, 'Omron 3A5', 'grip, shaft and collar'],
    ['47C', 'ISL-47C-B Alpha', 154, 'Geoseong GSM-V1623A3', 'grip, shaft and collar'],
    ['49S', 'ISL-49S-CAlpha', 234, 'Kailh MI2715', 'grip and neck'],
    ['N', 'ISL-N Alpha', 425, 'Kailh MI2715', 'grip and neck'],
  ] as const) {
    const p = lever('ist-alpha-' + name.toLowerCase());
    assert.equal(p.model, 'Alpha ' + name + ' (' + code + ')');
    assert.equal(
      p.source.url,
      'https://www.us.istmall.co.kr/Mobile/Product/Detail/view/pid/' + pid + '/cid/131',
    );
    assert.equal(p.source.revision, null);
    assert.deepEqual(p.alphaSpecification, {
      minimumPanelOpeningMm: 35,
      plateBoreMm: 35,
      bodyHeightMm: 37,
      excludes,
      switchDescription,
      connectorPins: 8,
    });
    assert.deepEqual([p.plateWidthMm, p.plateDepthMm, p.plateThicknessMm], [95, 65, null]);
    assert.deepEqual(
      [p.shaftOpeningDiameterMm, p.plateTopToBottomMm, p.completeMountPattern, p.installedDepthMm],
      [null, null, null, null],
    );
  }
});

void test('IST Alpha rejects mismatched product evidence and inferred installation dimensions', () => {
  const p = lever('ist-alpha-49s');
  const other = lever('ist-alpha-47c');
  const spec = required(p.alphaSpecification);
  for (const invalid of [
    { ...p, source: other.source },
    { ...p, source: { ...p.source, url: p.source.url + '?variant=47C' } },
    { ...p, alphaSpecification: required(other.alphaSpecification) },
    { ...p, alphaSpecification: { ...spec, minimumPanelOpeningMm: 30 } },
    { ...p, shaftOpeningDiameterMm: 35 },
    { ...p, plateTopToBottomMm: 37 },
    { ...p, plateUndersideToBottomMm: 37 },
    { ...lever('seimitsu-ls-32-se'), alphaSpecification: spec },
  ])
    assert.throws(() => validateCatalog({ ...hardwareCatalog, profiles: [invalid] }));
});

void test('Crown 203 profiles separate cutouts, retainers and conflicting thickness limits', () => {
  for (const [id, entry, sheet, hole, flange, mount] of [
    ['cwb-203-a', 114, 410, null, 32, 'snap-in'],
    ['cwb-203-c', 115, 409, 27.5, 32, 'threaded'],
    ['sdb-203-30', 421, 540, 30, 33, 'threaded'],
    ['sdb-203c-30', 422, 541, 30, 33, 'threaded'],
  ] as const) {
    const p = button('crown-' + id);
    assert.equal(
      p.source.title,
      'Samducksa source notes · entry ' + entry + ' · PD_1_' + sheet + '.jpg',
    );
    assert.deepEqual([p.holeDiameterMm, p.flangeDiameterMm, p.mounting], [hole, flange, mount]);
    assert.equal(
      assessButtonHole(p, 27.5),
      hole === null ? 'not-documented' : hole === 27.5 ? 'within' : 'outside',
    );
    for (const mm of [10, 12, 16]) assert.equal(assessPanelThickness(p, mm), 'not-documented');
    assert.equal(p.flangeSeatToTerminalTipMm, null);
    if (id.startsWith('sdb')) {
      assert.equal(p.alsoSnapIn, true);
      assert.deepEqual(
        [p.flangeSeatToRimTopMm, p.aboveFlangeSeatMm, p.flangeSeatToBodyEndMm, p.overallLengthMm],
        [3, 7, 25, null],
      );
      assert.match(p.unresolved.join(' '), /10 mm.*16 mm/);
    } else assert.equal(p.overallLengthMm, 40);
  }
  const a = button('crown-cwb-203-a'),
    c = button('crown-cwb-203-c'),
    cherry = button('crown-sdb-203-30');
  for (const invalid of [
    { ...a, source: c.source },
    { ...a, holeDiameterMm: 27.5 },
    { ...c, holeDiameterMm: 30 },
    { ...cherry, panelThicknessMm: { min: null, max: 10 } },
    { ...cherry, source: { ...cherry.source, url: cherry.source.url + '-extra' } },
  ])
    assert.throws(() => validateCatalog({ ...hardwareCatalog, profiles: [invalid] }));
});

void test('Crown 303 and 309 drawings establish partial slot references and bare assembly depth', () => {
  for (const [suffix, entry, sheet] of [
    ['309mj', 397, 485],
    ['309fj', 396, 484],
    ['309mj-dx', 386, 472],
    ['309fj-dx', 378, 487],
    ['303fj', 395, 483],
    ['303fj-dx', 390, 477],
    ['309fj-plus', 384, 470],
  ] as const) {
    const p = lever('crown-' + suffix);
    assert.ok(p.source.title.endsWith('entry ' + entry + ', PD_1_' + sheet + '.jpg'));
    assert.deepEqual([p.plateWidthMm, p.plateDepthMm, p.plateTopToBottomMm], [97, 65, 39.08]);
    assert.deepEqual(p.mountingSpacingsMm, { feature: 'slotted-features', x: 85, y: 40 });
    assert.deepEqual(
      [
        p.shaftOpeningDiameterMm,
        p.plateThicknessMm,
        p.installedDepthMm,
        p.completeMountPattern,
        p.connectorEnvelopeMm,
      ],
      [null, null, null, null, null],
    );
    assert.equal(p.physicalFit, 'not-tested');
  }
  const p = lever('crown-309mj');
  for (const invalid of [
    { ...p, source: lever('crown-309fj').source },
    { ...p, plateTopToBottomMm: 40 },
    { ...p, shaftOpeningDiameterMm: 35 },
    { ...p, mountingSpacingsMm: { feature: 'slotted-features', x: 85, y: 41 } as const },
    { ...p, plateThicknessMm: 2 },
  ])
    assert.throws(() => validateCatalog({ ...hardwareCatalog, profiles: [invalid] }));
});

void test('Crown FJ profiles reject mismatched family links and cross-model sheets', () => {
  const fj = lever('crown-303fj');
  const plus = lever('crown-309fj-plus');
  assert.equal(fj.model, 'CWL-303FJ');
  assert.equal(lever('crown-303fj-dx').model, 'CWL-303FJ-DX');
  assert.equal(plus.model, 'CWL-309FJ-Plus Ver. Helpme');
  assert.ok(fj.source.url.endsWith('#crown-303-lever-drawings'));
  assert.ok(plus.source.url.endsWith('#crown-309-lever-drawings'));
  for (const invalid of [
    { ...fj, source: { ...fj.source, url: plus.source.url } },
    { ...fj, source: lever('crown-303fj-dx').source },
    { ...plus, model: 'CWL-309MJ-Plus' },
  ])
    assert.throws(() => validateCatalog({ ...hardwareCatalog, profiles: [invalid] }));
});

void test('OpenStickCommunity OSB v2 profiles enforce CAD provenance, unknowns and validation', () => {
  const oscIds = hardwareCatalog.profiles
    .filter((p) => p.manufacturer === 'OpenStickCommunity')
    .map((p) => p.id);
  assert.equal(oscIds.length, 14);
  assert.ok(!oscIds.some((id) => id.includes('osbmx-v2-sitong') || id.includes('v1')));

  const mx24 = button('osc-osbmx-v2-24');
  const mx24Thin = button('osc-osbmx-v2-24-thin');
  const he30 = button('osc-osbhe-v2-30');
  const sitong24 = button('osc-osblp-v2-sitong-24');
  assert.equal(mx24.evidence, 'community-cad');
  assert.equal(mx24.holeDiameterMm, null);
  assert.equal(mx24.panelThicknessMm, null);
  assert.equal(mx24.geometricMaxPanelMm, 6);
  assert.equal(mx24.flangeDiameterMm, 28);
  assert.equal(mx24.capDiameterMm, 19);
  assert.equal(mx24.flangeSeatToBodyEndMm, 12.2);
  assert.equal(mx24.retainerOutsideRadiusMm, 14.78);
  assert.equal(mx24Thin.retainerOutsideRadiusMm, 14);
  assert.equal(he30.flangeDiameterMm, 34.01);
  assert.equal(he30.flangeSeatToBodyEndMm, 16.2);
  assert.equal(he30.retainerOutsideRadiusMm, 17.34);
  assert.equal(sitong24.capDiameterMm, null);
  assert.equal(sitong24.aboveFlangeSeatMm, null);
  assert.equal(sitong24.flangeSeatToRimTopMm, 2.3);
  assert.equal(
    mx24.billOfMaterials?.printedParts.reduce((s, i) => s + i.qty, 0),
    4,
  );
  assert.equal(
    sitong24.billOfMaterials?.printedParts.reduce((s, i) => s + i.qty, 0),
    3,
  );

  for (const invalid of [
    { ...mx24, holeDiameterMm: 24 },
    { ...mx24, panelThicknessMm: { min: 1, max: 6 } },
    { ...mx24, flangeSeatToTerminalTipMm: 18 },
    { ...mx24, evidence: 'manufacturer-drawing' as const },
    {
      ...mx24,
      source: {
        ...mx24.source,
        url: 'https://github.com/OpenStickCommunity/Hardware/blob/main/3D%20Prints/OSBMX%20v2/README.md',
      },
    },
    {
      ...mx24,
      billOfMaterials: {
        printedParts: [{ name: 'Main Body', qty: 0 }],
        purchasedParts: [{ name: 'Switch', qty: 1 }],
      },
    },
  ])
    assert.throws(() => validateCatalog({ version: 3, units: 'mm', profiles: [invalid] }));
});

void test('OSC retainer nut conflict detects 28.5 mm Standard Nut overlap and clears with Thin Nut', () => {
  const base = {
    ...defaultDesign(),
    parts: [
      { ...createPart('button', 'b1', 2, 2, 'B1'), hole: 24 / 25.4, diameter: 28 / 25.4 },
      {
        ...createPart('button', 'b2', 2 + 28.5 / 25.4, 2, 'B2'),
        hole: 24 / 25.4,
        diameter: 28 / 25.4,
      },
    ],
  };
  const std = applyButtonProfile(
    applyButtonProfile(base, 'b1', 'osc-osbmx-v2-24'),
    'b2',
    'osc-osbmx-v2-24',
  );
  const stdConflicts = retainerConflictWarnings(std);
  assert.equal(stdConflicts.length, 1);
  assert.match(stdConflicts[0] ?? '', /retainer nut conflict.*28\.5 mm.*29\.56 mm/);
  assert.match(stdConflicts[0] ?? '', /Thin Nut/);
  assert.ok(hardwareReferenceWarnings(std).some((w) => w.includes('retainer nut conflict')));

  const thin = applyButtonProfile(
    applyButtonProfile(base, 'b1', 'osc-osbmx-v2-24-thin'),
    'b2',
    'osc-osbmx-v2-24-thin',
  );
  assert.deepEqual(retainerConflictWarnings(thin), []);
});

void test('OSC thickness ceiling, underside depth conflict, SiTong cap and custom dimensions', () => {
  const mx24 = button('osc-osbmx-v2-24');
  assert.match(thicknessNote(mx24, 5 / 25.4), /allowable mounting thickness is not documented\.$/);
  assert.match(
    thicknessNote(mx24, 8 / 25.4),
    /allowable mounting thickness is not documented, and thickness exceeds the CAD thread-engagement ceiling \(~6 mm\)/,
  );

  const design0 = defaultDesign();
  design0.parts = design0.parts.map((p) => (p.id === 'b1' ? { ...p, hole: 24 / 25.4 } : p));
  const base = applyButtonProfile(
    applyButtonProfile(design0, 'b1', 'osc-osbmx-v2-24'),
    'b2',
    'osc-osbhe-v2-30',
  );
  const shallow = setUndersideEnvelope(
    setUndersideEnvelope(base, 'b1', {
      width: 1.2,
      depth: 1.2,
      offsetX: 0,
      offsetY: 0,
      height: 10 / 25.4,
    }),
    'b2',
    { width: 1.4, depth: 1.4, offsetX: 0, offsetY: 0, height: 14 / 25.4 },
  );
  const b1 = required(shallow.parts.find((p) => p.id === 'b1'));
  const b2 = required(shallow.parts.find((p) => p.id === 'b2'));
  assert.ok(
    referenceNotes(b1, shallow.panel.thickness).some((n) =>
      n.includes('shallower than the CAD body depth (12.2 mm)'),
    ),
  );
  assert.ok(
    referenceNotes(b2, shallow.panel.thickness).some((n) =>
      n.includes('shallower than the CAD body depth (16.2 mm)'),
    ),
  );

  // SiTong unknown cap keeps illustrative cap above documented 2.3 mm rim.
  const sitongPart = {
    ...createPart('button', 's1', 2, 2, 'S1'),
    diameter: 28 / 25.4,
    hardwareProfileId: 'osc-osblp-v2-sitong-24',
  };
  const raised = raisedButtonDimensions(sitongPart);
  assert.equal(raised.evidence, 'partial');
  assert.equal(raised.base, 2.3 / 25.4);
  assert.ok(raised.rise > raised.base);

  // Custom dimensions are flagged without mutating source profile.
  const beforeFlange = mx24.flangeDiameterMm;
  const modified = { ...b1, diameter: 1.5 };
  assert.ok(
    referenceNotes(modified, shallow.panel.thickness).some((n) =>
      n.includes('Saved dimensions differ from the current reference'),
    ),
  );
  assert.equal(button('osc-osbmx-v2-24').flangeDiameterMm, beforeFlange);
});

void test('hardwarePartsSummary and PDF buildPlan aggregate OSC printable button BOM counts', async () => {
  const base = {
    ...defaultDesign(),
    parts: [
      { ...createPart('button', 'b1', 2, 2, 'B1'), hole: 24 / 25.4, diameter: 28 / 25.4 },
      { ...createPart('button', 'b2', 4, 2, 'B2'), hole: 24 / 25.4, diameter: 28 / 25.4 },
      { ...createPart('button', 'b3', 6, 2, 'B3'), hole: 30 / 25.4, diameter: 34 / 25.4 },
    ],
  };
  const design = applyButtonProfile(
    applyButtonProfile(applyButtonProfile(base, 'b1', 'osc-osbmx-v2-24'), 'b2', 'osc-osbmx-v2-24'),
    'b3',
    'osc-osblp-v2-sitong-30',
  );
  const summary = hardwarePartsSummary(design);
  assert.equal(summary.buttons, 3);
  assert.deepEqual(Object.fromEntries(summary.printed.map((p) => [p.name, p.qty])), {
    'Main Body': 3,
    Plunger: 2,
    Ring: 3,
    Nut: 3,
  });
  assert.ok(summary.purchased.some((p) => p.name === 'SiTong non-art cap' && p.qty === 1));
  assert.ok(
    summary.purchased.some(
      (p) => p.name === 'OSBMX v2 PCB (Ø22 mm)' && p.qty === 2 && p.optional === true,
    ),
  );

  const doc = await pdf.PDFDocument.load(await buildPlan(design, pdf, 'mm'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects) {
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
    }
  }
  const text = contents.join(' ');
  assert.match(text, /Printable button parts summary \(planning counts for 3 button\(s\)\)/);
  assert.match(text, /3x Main Body/);
  assert.match(text, /2x Plunger/);
  assert.match(text, /1x SiTong non-art cap/);
});
