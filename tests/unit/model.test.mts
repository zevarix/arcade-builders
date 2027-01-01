import { duplicateGroup, playerNumber } from '../../.build/editor/group-copy-model.mjs';
import {
  applyGroupLayout,
  groupLayoutSlots,
  groupImpact,
  layoutDefaultSpacing,
  supportsGroupLayout,
  GROUP_LAYOUTS,
} from '../../.build/editor/layout-model.mjs';
import { artworkSvg } from '../../.build/editor/exports.mjs';
import { diagonalBands } from '../../.build/editor/editor/panel-pattern-presets.mjs';
import {
  planConnection,
  connectionSources,
} from '../../.build/editor/editor/pocket-connection.mjs';
import test from 'node:test';
import { exportSvg } from '../../.build/editor/exports.mjs';
import { gzipSync } from 'node:zlib';
import { recessAdvisories } from '../../.build/editor/hardware/recess-advice.mjs';
import {
  encodeShare,
  decodeShare,
  MAX_SHARE_TOKEN,
} from '../../.build/editor/editor/share-codec.mjs';
import assert from 'node:assert/strict';
import {
  applyButtonProfile,
  clearButtonReference,
  createCompactAuxiliary,
  hardwareReferenceWarnings,
  getButtonProfile,
  referenceNotes,
  thicknessNote,
} from '../../.build/editor/hardware/button-profiles.mjs';
import {
  deckOptions,
  getDeckOption,
  applyDeckReference,
  clearDeckReference,
  deckThicknessNote,
  deckReferenceNotes,
  deckReferenceName,
  deckReferenceWarnings,
} from '../../.build/editor/hardware/deck-profiles.mjs';
import type { Point, MountingHole, PanelPocket } from '../../.build/editor/model.mjs';
import { required, component } from '../tooling-helpers.mts';
import {
  defaultDesign,
  starterFightStick,
  normalizeDesign,
  resizePanel,
  movePart,
  inspectDesign,
  createPart,
  createGroup,
  groupForPart,
  setGroupMember,
  removeGroup,
  deletePart,
  deckPlanningWarnings,
  faceScale,
  setButtonLegend,
  legendColor,
  legendArtwork,
  legendDescription,
  legendSymbols,
  setUndersideEnvelope,
  setRecessPocket,
  setMountingPlate,
  plateProjection,
  recessCenter,
  mountingProjection,
  projectedMounts,
  mountingCapsule,
  mountingPath,
  panelPocketProjection,
  panelPocketFits,
  recessProjection,
  mountingThickness,
  undersideProjection,
  undersideCoverage,
  setDesignTitle,
  designFileStem,
  panelPatternTile,
} from '../../.build/editor/model.mjs';
import {
  setMountingHoles,
  setPanelPockets,
  setPanelPattern,
} from '../../.build/editor/edit-model.mjs';
import { svgDocument } from '../../.build/editor/svg-model.mjs';
void test('starter fight stick has editable artwork and preserves the original layout and cuts', async () => {
  const starter = starterFightStick();
  const base = defaultDesign();
  assert.deepEqual(inspectDesign(starter), []);
  assert.deepEqual(await decodeShare(await encodeShare(starter)), starter);
  assert.deepEqual(starter.groups, []);
  assert.deepEqual(
    starter.parts.map((part) =>
      part.legend?.kind === 'text' ? part.legend.text : part.legend?.id,
    ),
    [undefined, 'LP', 'MP', 'HP', 'LK', 'MK', 'HK', 'coin', 'player-one'],
  );
  assert.match(svgDocument(starter), /data-panel-artwork="bands"/);
  const plain = setPanelPattern(starter, undefined);
  assert.doesNotMatch(svgDocument(plain), /data-panel-artwork/);
  assert.deepEqual(plain.parts, starter.parts);
  assert.equal(
    svgDocument(starter, 'drill'),
    svgDocument({ ...base, version: starter.version }, 'drill'),
  );
});

void test('preserves the dockable layout and editable panel dimensions', () => {
  const design = defaultDesign();
  assert.equal(design.parts.length, 9);
  assert.equal(design.panel.width, 18);
  assert.equal(design.panel.depth, 12);
  assert.equal(component(design, 'b1').x, 9.4);
  const resized = resizePanel(design, 20, 14);
  assert.equal(resized.panel.width, 20);
  assert.deepEqual(resized.parts, design.parts);
});
void test('movement preserves dimensions, snaps, and clamps the selected part', () => {
  const d = defaultDesign();
  const m = movePart(d, 'stick', 100, -4, 0.125);
  assert.equal(required(m.parts[0]).x, 16.9);
  assert.equal(required(m.parts[0]).y, 1.1);
  assert.deepEqual(m.parts.slice(1), d.parts.slice(1));
});
void test('warnings flag visible overlaps and components outside resized panel', () => {
  const d = defaultDesign();
  const m = movePart(d, 'b1', required(d.parts[0]).x, required(d.parts[0]).y);
  assert.ok(inspectDesign(m).some((w) => w.includes('overlap')));
  assert.ok(inspectDesign(resizePanel(d, 8, 6)).some((w) => w.includes('edge')));
});
void test('validates file imports and rejects malformed geometry and colors', () => {
  const d = defaultDesign();
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d)) as unknown), d);
  assert.throws(() => normalizeDesign({ ...d, panel: { ...d.panel, width: NaN } }));
  assert.throws(() => normalizeDesign({ ...d, parts: [{ ...d.parts[0], color: '"><script>' }] }));
  assert.throws(() => normalizeDesign({ ...d, parts: [d.parts[0], d.parts[0]] }));
});
void test('creates independent parts and exports true-scale SVG with escaped names', () => {
  const d = defaultDesign();
  const part = createPart('button', 'new', 4, 4);
  assert.equal(part.kind, 'button');
  d.parts.push({ ...part, label: 'A&B <test>' });
  const svg = svgDocument(d);
  assert.match(svg, /width="18in" height="12in"/);
  assert.match(svg, /A&amp;B &lt;test&gt;/);
  assert.match(svgDocument(d, 'drill'), /data-part="new"/);
  assert.doesNotMatch(svgDocument(d, 'drill'), /fill="#b04b2c"/);
});

void test('groups preserve relative geometry and only move members', () => {
  const d = defaultDesign();
  const g = createGroup(d, 'actions', 'Action buttons', ['b1', 'b2', 'b3']);
  assert.deepEqual(g.parts, d.parts);
  const moved = movePart(g, 'b2', 13.2, 6.25, 0.125);
  const old = component(g, 'b2'),
    anchor = component(moved, 'b2');
  assert.equal(anchor.x, 13.25);
  assert.equal(anchor.y, 6.25);
  for (const p of g.parts) {
    const q = component(moved, p.id);
    if (['b1', 'b2', 'b3'].includes(p.id)) {
      assert.ok(Math.abs(q.x - p.x - (anchor.x - old.x)) < 1e-9);
      assert.ok(Math.abs(q.y - p.y - (anchor.y - old.y)) < 1e-9);
    } else assert.deepEqual(q, p);
  }
  const edge = movePart(g, 'b2', 999, 999, 0.125);
  const b1 = component(edge, 'b1'),
    b3 = component(edge, 'b3');
  assert.ok(Math.abs(b3.x + b3.diameter / 2 - g.panel.width) < 1e-9);
  assert.ok(Math.abs(b3.x - b1.x - 3.4) < 1e-9);
  assert.ok(
    edge.parts.every(
      (p) =>
        p.x + p.diameter / 2 <= g.panel.width + 1e-9 &&
        p.y + p.diameter / 2 <= g.panel.depth + 1e-9,
    ),
  );
});
void test('membership edits, transfer, ungroup and deletion preserve surviving geometry', () => {
  const d = defaultDesign(),
    g = createGroup(d, 'a', 'Action', ['b1', 'b2']);
  const h = createGroup(g, 'b', 'Other', ['coin']);
  const added = setGroupMember(h, 'a', 'b3', true);
  const removed = setGroupMember(added, 'a', 'b2', false);
  const transferred = setGroupMember(removed, 'b', 'b1', true);
  assert.deepEqual(transferred.parts, d.parts);
  assert.deepEqual(
    transferred.groups.map((g) => g.members),
    [['b3'], ['coin', 'b1']],
  );
  assert.equal(required(groupForPart(transferred, 'b1')).id, 'b');
  const deleted = deletePart(transferred, 'coin');
  assert.deepEqual(required(deleted.groups[1]).members, ['b1']);
  assert.deepEqual(
    deleted.parts,
    d.parts.filter((p) => p.id !== 'coin'),
  );
  const ungrouped = removeGroup(deleted, 'b');
  assert.deepEqual(ungrouped.parts, deleted.parts);
  assert.equal(groupForPart(ungrouped, 'b1'), undefined);
});
void test('group metadata round trips, old projects load, malformed membership fails closed', () => {
  const d = defaultDesign();
  const legacy = { version: d.version, panel: d.panel, parts: d.parts };
  assert.deepEqual(normalizeDesign(legacy), d);
  const g = createGroup(d, 'actions', 'Action buttons', ['b1', 'b2']);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(g)) as unknown), g);
  assert.throws(() =>
    normalizeDesign({ ...g, groups: [{ id: 'g', label: 'Invalid', members: ['missing'] }] }),
  );
  assert.throws(() =>
    normalizeDesign({ ...g, groups: [{ id: 'g', label: 'Invalid', members: ['b1', 'b1'] }] }),
  );
  assert.throws(() =>
    normalizeDesign({
      ...g,
      groups: [...g.groups, { id: 'h', label: 'Invalid', members: ['b1'] }],
    }),
  );
  assert.equal(svgDocument(g), svgDocument(d));
});
void test('oversized groups keep relative spacing after shrinking the panel', () => {
  const d = createGroup(defaultDesign(), 'wide', 'Wide', ['stick', 'b3']);
  const small = resizePanel(d, 5, 12);
  const moved = movePart(small, 'stick', 2, 7);
  const a = component(moved, 'stick'),
    b = component(moved, 'b3');
  assert.equal(a.x, component(small, 'stick').x);
  assert.equal(b.x, component(small, 'b3').x);
  assert.ok(Math.abs(a.y - 7) < 1e-9);
  assert.ok(Math.abs(b.y - component(small, 'b3').y - (7 - 6.1)) < 1e-9);
});

void test('Mortal Kombat five and six button presets preserve dice-five geometry with optional Run', () => {
  for (const count of [5, 6]) {
    const original = defaultDesign();
    const ids = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'].slice(0, count);
    const d = createGroup(original, 'mk', 'MK', [...ids, 'stick', 'coin']);
    const result = applyGroupLayout(d, 'mk', 'mortal-kombat', 2, 2);
    const hp = component(result, 'b1'),
      hk = component(result, 'b2'),
      block = component(result, 'b3'),
      lp = component(result, 'b4'),
      lk = component(result, 'b5');
    const run = count === 6 ? component(result, 'b6') : undefined;
    const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8);
    near(hp.x, lp.x);
    near(hk.x, lk.x);
    near(hp.y, hk.y);
    near(lp.y, lk.y);
    near(hk.x - hp.x, 2);
    near(lp.y - hp.y, 2);
    near(block.x, (hp.x + hk.x) / 2);
    near(block.y, (hp.y + lp.y) / 2);
    if (run) {
      assert.ok(run.x < lp.x);
      assert.ok(run.y > lp.y);
    }
    for (const part of original.parts) {
      const moved = component(result, part.id);
      if (ids.includes(part.id)) assert.deepEqual({ ...moved, x: part.x, y: part.y }, part);
      else assert.deepEqual(moved, part);
    }
    assert.deepEqual(result.groups, d.groups);
    assert.equal(result.parts.length, original.parts.length);
  }
});
void test('straight, curved, and Street Fighter layouts support appropriate counts', () => {
  const d = createGroup(defaultDesign(), 'actions', 'Actions', [
    'b1',
    'b2',
    'b3',
    'b4',
    'b5',
    'b6',
  ]);
  for (const preset of ['straight', 'curved', 'staggered', 'street-fighter']) {
    const p = applyGroupLayout(d, 'actions', preset, 1.7, 1.65);
    const a = p.parts.filter((b) => b.kind === 'button');
    for (let c = 0; c < 3; c++)
      assert.ok(Math.abs(required(a[c + 3]).y - required(a[c]).y - 1.65) < 1e-8);
    if (preset === 'straight' || preset === 'street-fighter')
      assert.equal(required(a[0]).y, required(a[1]).y);
    else assert.notEqual(required(a[0]).y, required(a[1]).y);
    assert.deepEqual(
      p.parts.filter((b) => b.kind !== 'button'),
      d.parts.filter((b) => b.kind !== 'button'),
    );
    assert.deepEqual(applyGroupLayout(p, 'actions', preset, 1.7, 1.65), p);
  }
  const four = createGroup(defaultDesign(), 'four', 'Four', ['b1', 'b2', 'b3', 'b4']);
  assert.throws(() => applyGroupLayout(four, 'four', 'mortal-kombat', 2, 2), /five or six/);
  assert.throws(() => applyGroupLayout(four, 'four', 'street-fighter', 2, 2), /six/);
  assert.equal(applyGroupLayout(four, 'four', 'straight', 2, 2).parts.length, 9);
});
void test('layout application rejects invalid spacing, unsupported presets and impossible panel fit', () => {
  const d = createGroup(defaultDesign(), 'actions', 'Actions', [
    'b1',
    'b2',
    'b3',
    'b4',
    'b5',
    'b6',
  ]);
  const before = JSON.stringify(d);
  assert.throws(() => applyGroupLayout(d, 'actions', 'straight', 0.5, 1.5), /overlap/);
  assert.throws(() => applyGroupLayout(d, 'actions', 'straight', 2, 0), /spacing/);
  assert.throws(() => applyGroupLayout(d, 'actions', 'bogus', 2, 2), /Unknown/);
  assert.throws(() => applyGroupLayout(resizePanel(d, 4, 4), 'actions', 'straight', 3, 3), /fit/);
  assert.equal(JSON.stringify(d), before);
});

void test('Slagcoin reference defaults reproduce the published center measurements', () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8);
  const inMM = ([x, y]: Point): Point => [x * 25.4, y * 25.4];
  const expected = {
    'street-fighter': [
      [0, 0],
      [38.1, 0],
      [76.2, 0],
      [0, 34.925],
      [38.1, 34.925],
      [76.2, 34.925],
    ],
    'sega-p1': [
      [7, 14],
      [40, 0],
      [75.5, 6],
      [109.5, 21],
      [0, 52.5],
      [33, 38.5],
      [69, 44.5],
      [103, 59.5],
    ],
    'sega-p2': [
      [0, 20],
      [30.5, 0],
      [66.5, 0],
      [102, 9],
      [0, 59],
      [30.5, 39],
      [66.5, 39],
      [102, 48],
    ],
    'hori-transition': [
      [0, 27],
      [31.25, 9],
      [66.25, 0],
      [102.25, 0],
      [0, 63],
      [31.25, 45],
      [66.25, 36],
      [102.25, 36],
    ],
    noir: [
      [0, 18],
      [31.25, 0],
      [66.25, 9],
      [101.25, 18],
      [0, 54],
      [31.25, 36],
      [66.25, 45],
      [101.25, 54],
    ],
    vewlix: [
      [7, 14],
      [40, 0],
      [76, 0],
      [112, 0],
      [0, 52],
      [33, 39],
      [69, 39],
      [105, 39],
    ],
  };
  for (const [id, points] of Object.entries(expected)) {
    const spacing = layoutDefaultSpacing(id, 1.32);
    const slots = groupLayoutSlots(id, points.length, ...spacing).map(inMM);
    assert.equal(slots.length, points.length);
    slots.forEach((point, i) => point.forEach((v, j) => near(v, required(required(points[i])[j]))));
    assert.ok(
      required(required(GROUP_LAYOUTS[id]).reference).url.startsWith(
        'https://www.slagcoin.com/joystick/layout/',
      ),
    );
    const six = groupLayoutSlots(id, 6, ...spacing).map(inMM);
    const subset = points.length === 6 ? points : [...points.slice(0, 3), ...points.slice(4, 7)];
    six.forEach((point, i) => point.forEach((v, j) => near(v, required(required(subset[i])[j]))));
    const d = defaultDesign();
    if (points.length === 8)
      d.parts.push(createPart('button', 'b7', 13.8, 5.25), createPart('button', 'b8', 13.8, 6.9));
    const members = d.parts.filter((p) => p.kind === 'button').map((p) => p.id);
    const grouped = createGroup(d, 'ref', 'Reference', members);
    const applied = applyGroupLayout(grouped, 'ref', id, ...spacing);
    assert.deepEqual(applied.groups, grouped.groups);
    assert.deepEqual(
      applied.parts.filter((p) => p.kind !== 'button'),
      d.parts.filter((p) => p.kind !== 'button'),
    );
    assert.equal(applied.parts.length, d.parts.length);
  }
  const pitch = layoutDefaultSpacing('vewlix', 1.32);
  assert.equal(groupLayoutSlots('vewlix', 7, ...pitch).length, 7);
  assert.equal(supportsGroupLayout('sega-p1', 7), false);
  assert.equal(supportsGroupLayout('vewlix', 7), true);
  assert.throws(() => groupLayoutSlots('hori-transition', 5, ...pitch), /6 or 8/);
  const p = groupLayoutSlots('sega-p2', 8, ...layoutDefaultSpacing('sega-p2', 1.32));
  const scaled = groupLayoutSlots('sega-p2', 8, (2 * 36) / 25.4, 39 / 25.4);
  scaled.forEach(([x, y], i) => {
    near(x, required(p[i])[0] * 2);
    near(y, required(p[i])[1]);
  });
});

void test('typed model boundary rejects invalid nested data and keeps v1 defaults', () => {
  const d = defaultDesign();
  for (const raw of [
    null,
    undefined,
    42,
    [],
    { ...d, panel: [] },
    { ...d, parts: [null] },
    { ...d, parts: [{ ...d.parts[0], kind: '__proto__' }] },
    { ...d, groups: [{ id: 'g', label: 'Group', members: [9] }] },
  ]) {
    assert.throws(() => normalizeDesign(raw));
  }
  const legacy = { version: d.version, panel: d.panel, parts: d.parts };
  assert.deepEqual(normalizeDesign(legacy), d);
  assert.equal(supportsGroupLayout('constructor', 6), false);
  assert.throws(() => layoutDefaultSpacing('constructor', 1.32), /Unknown layout preset/);
});

void test('opening intervals retain saved openings and compare effective local thickness', () => {
  const initial = defaultDesign();
  const id = 'b1';
  const chosen = applyButtonProfile(initial, id, 'qanba-gravity-ks-30');
  assert.deepEqual(component(chosen, id), {
    ...component(initial, id),
    diameter: 33.6 / 25.4,
    hardwareProfileId: 'qanba-gravity-ks-30',
  });
  assert.match(exportSvg(chosen, 'drill'), /data-part="b1"[^]*?<circle[^>]*r="0.5625"/);
  assert.match(
    hardwareReferenceWarnings(chosen).join(' '),
    /outside the documented 30–30.5 mm opening range/,
  );
  assert.match(hardwareReferenceWarnings(chosen).join(' '), /outside the documented 1 mm to 5 mm/);
  for (const mm of [30, 30.5]) {
    const design = normalizeDesign({
      ...chosen,
      parts: chosen.parts.map((p) => (p.id === id ? { ...p, hole: mm / 25.4 } : p)),
    });
    const notes = referenceNotes(component(design, id), design.panel.thickness, 5 / 25.4).join(' ');
    assert.match(notes, /within the documented 30–30.5 mm opening range/);
    assert.match(notes, /Planned local material thickness 5 mm is within/);
    assert.doesNotMatch(notes, /Saved dimensions differ/);
    assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(design)) as unknown), design);
    assert.deepEqual(
      component(applyButtonProfile(design, id, 'qanba-gravity-ks-30'), id),
      component(design, id),
    );
  }
  const local = setRecessPocket(chosen, id, {
    diameter: 1.4,
    depth: chosen.panel.thickness - 5 / 25.4,
  });
  assert.match(
    hardwareReferenceWarnings(local).join(' '),
    /Planned local material thickness 5 mm is within/,
  );
  assert.deepEqual(recessAdvisories(local), []);
  const tooThin = setRecessPocket(chosen, id, {
    diameter: 1.4,
    depth: chosen.panel.thickness - 0.5 / 25.4,
  });
  assert.equal(required(recessAdvisories(tooThin)[0]).marker, '!');
  const profile = required(getButtonProfile('qanba-gravity-ks-30'));
  assert.match(
    thicknessNote({ ...profile, panelThicknessMm: { min: 1, max: null } }, 1 / 25.4),
    /maximum thickness is unknown/,
  );
});

void test('documented button geometry is explicit, exact, isolated and backward-compatible', () => {
  const initial = createGroup(defaultDesign(), 'g', 'Grouped buttons', ['b1', 'b2']);
  const original = component(initial, 'b1');
  const chosen = applyButtonProfile(initial, 'b1', 'il-a0201');
  const actual = component(chosen, 'b1');
  assert.deepEqual(actual, {
    ...original,
    diameter: 33.5 / 25.4,
    hole: 28.5 / 25.4,
    hardwareProfileId: 'il-a0201',
  });
  assert.deepEqual(
    chosen.parts.filter((p) => p.id !== 'b1'),
    initial.parts.filter((p) => p.id !== 'b1'),
  );
  assert.deepEqual(chosen.groups, initial.groups);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(chosen)) as unknown), chosen);
  assert.match(hardwareReferenceWarnings(chosen).join(' '), /within the documented range/);
  assert.match(hardwareReferenceWarnings(chosen).join(' '), /Physical fit is not tested/);
  const cleared = clearButtonReference(chosen, 'b1');
  assert.deepEqual(component(cleared, 'b1'), {
    ...original,
    diameter: 33.5 / 25.4,
    hole: 28.5 / 25.4,
  });
  assert.deepEqual(cleared.groups, initial.groups);
  const sanwa = applyButtonProfile(initial, 'b1', 'sanwa-obsf-30');
  assert.equal(component(sanwa, 'b1').diameter, original.diameter);
  assert.equal(component(sanwa, 'b1').hole, 30 / 25.4);
  assert.match(hardwareReferenceWarnings(sanwa).join(' '), /outside the documented maximum 3.9 mm/);
  assert.match(hardwareReferenceWarnings(sanwa).join(' '), /flange diameter is unknown/);
  const thin = required(getButtonProfile('sanwa-obsf-30'));
  assert.match(thicknessNote(thin, 3.5 / 25.4), /minimum thickness is unknown/);
  const small = normalizeDesign({
    ...initial,
    parts: initial.parts.map((p) => (p.id === 'b1' ? { ...p, diameter: 1.1, hole: 1 } : p)),
  });
  assert.throws(() => applyButtonProfile(small, 'b1', 'sanwa-obsf-30'), /larger than/);
  assert.throws(() => applyButtonProfile(initial, 'stick', 'il-a0201'), /button or auxiliary/);
  assert.throws(() => applyButtonProfile(initial, 'b1', 'unknown-model'), /button or auxiliary/);
  assert.equal(
    component(applyButtonProfile(initial, 'coin', 'il-a0201'), 'coin').hardwareProfileId,
    'il-a0201',
  );
  const edited = normalizeDesign({
    ...chosen,
    parts: chosen.parts.map((p) => (p.id === 'b1' ? { ...p, hole: 1 } : p)),
  });
  assert.match(
    referenceNotes(component(edited, 'b1'), edited.panel.thickness).join(' '),
    /Saved dimensions differ/,
  );
  const unknown = normalizeDesign({
    ...initial,
    parts: initial.parts.map((p) =>
      p.id === 'b1' ? { ...p, hardwareProfileId: 'future-model' } : p,
    ),
  });
  assert.deepEqual(component(unknown, 'b1'), { ...original, hardwareProfileId: 'future-model' });
  assert.match(hardwareReferenceWarnings(unknown).join(' '), /not in the current catalog/);
  assert.deepEqual(clearButtonReference(unknown, 'b1'), initial);
  for (const invalid of [
    null,
    42,
    '',
    'https://invalid.example',
    '<svg>',
    'x'.repeat(65),
    'bad--id',
  ]) {
    assert.throws(
      () =>
        normalizeDesign({
          ...initial,
          parts: [{ ...original, hardwareProfileId: invalid }],
          groups: [],
        }),
      /Invalid button hardware reference/,
    );
  }
  assert.throws(
    () =>
      normalizeDesign({
        ...initial,
        parts: [{ ...component(initial, 'stick'), hardwareProfileId: 'il-a0201' }],
        groups: [],
      }),
    /Invalid button hardware reference/,
  );
  assert.equal(component(normalizeDesign(defaultDesign()), 'b1').hardwareProfileId, undefined);
  assert.equal(component(normalizeDesign(defaultDesign()), 'b1').catalogVariantId, undefined);
  const withVariant = normalizeDesign({
    ...initial,
    parts: initial.parts.map((p) =>
      p.id === 'b1'
        ? { ...p, hardwareProfileId: 'il-a0211', catalogVariantId: 'il-psl-l-bare' }
        : p,
    ),
  });
  assert.equal(component(withVariant, 'b1').catalogVariantId, 'il-psl-l-bare');
  assert.equal(
    component(clearButtonReference(withVariant, 'b1'), 'b1').catalogVariantId,
    undefined,
  );
  assert.equal(
    component(applyButtonProfile(withVariant, 'b1', 'sanwa-obsf-30'), 'b1').catalogVariantId,
    undefined,
  );
  for (const invalid of [
    null,
    42,
    '',
    'https://invalid.example',
    '<svg>',
    'x'.repeat(65),
    'bad--id',
  ]) {
    assert.throws(
      () =>
        normalizeDesign({
          ...initial,
          parts: [{ ...original, hardwareProfileId: 'il-a0211', catalogVariantId: invalid }],
          groups: [],
        }),
      /Invalid catalog variant reference/,
    );
  }
  assert.throws(
    () =>
      normalizeDesign({
        ...initial,
        parts: [{ ...original, catalogVariantId: 'il-psl-l-bare' }],
        groups: [],
      }),
    /Invalid catalog variant reference/,
  );
  assert.throws(
    () =>
      normalizeDesign({
        ...initial,
        parts: [{ ...component(initial, 'stick'), catalogVariantId: 'il-psl-l-bare' }],
        groups: [],
      }),
    /Invalid catalog variant reference/,
  );
});

void test('extended controls preserve version-one designs and require explicit version two', () => {
  const legacy = defaultDesign();
  const ball = createPart('trackball', 'ball', 4, 9);
  const spinner = createPart('spinner', 'dial', 12, 9);
  assert.equal(ball.hole, null);
  assert.equal(spinner.hole, null);
  assert.equal(faceScale('trackball'), 1);
  assert.equal(faceScale('spinner'), 1);
  assert.deepEqual(normalizeDesign(legacy), legacy);
  assert.throws(() => normalizeDesign({ ...legacy, parts: [...legacy.parts, ball] }), /version 2/);
  const deck = normalizeDesign({ ...legacy, version: 2, parts: [...legacy.parts, ball, spinner] });
  assert.equal(deck.version, 2);
  assert.deepEqual(deck.parts.slice(0, legacy.parts.length), legacy.parts);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(deck)) as unknown), deck);
  assert.throws(() => normalizeDesign({ ...deck, version: 13 }));
  for (const invalid of [
    { ...ball, hole: 0 },
    { ...ball, hole: -1 },
    { ...ball, hole: NaN },
    { ...ball, hole: 9 },
    { ...ball, hole: undefined },
    { ...ball, hardwareProfileId: 'sanwa-obsf-30' },
    { ...required(legacy.parts[0]), hole: null },
  ])
    assert.throws(() => normalizeDesign({ ...deck, parts: [invalid] }));
  assert.throws(() => applyButtonProfile(deck, 'ball', 'sanwa-obsf-30'));
  assert.throws(() => applyButtonProfile(deck, 'dial', 'sanwa-obsf-30'));
  const measured = normalizeDesign({ ...deck, parts: [{ ...ball, hole: 3.25 }, spinner] });
  assert.equal(component(measured, 'ball').hole, 3.25);
  assert.equal(component(measured, 'ball').diameter, 3);
  const edge = movePart(measured, 'ball', 100, 100);
  assert.equal(component(edge, 'ball').x, measured.panel.width - 1.625);
  assert.equal(component(edge, 'ball').y, measured.panel.depth - 1.625);
  const grouped = createGroup(measured, 'deck', 'Deck controls', ['ball', 'dial']);
  const moved = movePart(grouped, 'ball', 5, 8);
  assert.equal(component(moved, 'dial').x - component(moved, 'ball').x, 8);
  assert.equal(component(moved, 'dial').y - component(moved, 'ball').y, 0);
  assert.equal(deletePart(moved, 'ball').version, 2);
  assert.equal(resizePanel(deck, 20, 14).version, 2);
});

void test('extended opening geometry stays independent and unknown openings are never exported as cuts', () => {
  const legacy = defaultDesign();
  const ball = { ...createPart('trackball', 'ball', 1.6, 4), hole: 3.5 };
  const spinner = createPart('spinner', 'dial', 10, 4);
  const design = normalizeDesign({ ...legacy, version: 2, parts: [ball, spinner] });
  assert.ok(inspectDesign(design).some((w) => w.includes('edge')));
  const close = normalizeDesign({ ...design, parts: [ball, { ...spinner, x: 4, y: 4 }] });
  assert.ok(inspectDesign(close).some((w) => w.includes('overlap')));
  const warnings = deckPlanningWarnings(design);
  assert.match(warnings[0] ?? '', /User-entered circular opening is provisional/);
  assert.match(warnings[1] ?? '', /opening unknown; omitted/);
  assert.deepEqual(deckPlanningWarnings(legacy), []);
  const layout = svgDocument(design, 'layout');
  assert.match(layout, /data-part="ball"/);
  assert.match(layout, /data-part="dial"/);
  assert.match(layout, /ellipse/);
  const drill = svgDocument(design, 'drill');
  assert.match(drill, /data-part="ball"/);
  assert.match(drill, /r="1.75"/);
  assert.doesNotMatch(drill, /data-part="dial"/);
  assert.match(drill, /Unknown openings omitted/);
  assert.doesNotMatch(svgDocument(legacy, 'drill'), /Unknown openings omitted/);
});

void test('button-face legends preserve geometry, validate safe artwork and leave drilling output unchanged', () => {
  const original = defaultDesign();
  const withSymbol = setButtonLegend(original, 'b1', { kind: 'icon', id: 'play', ink: 'auto' });
  const b = component(withSymbol, 'b1');
  assert.equal(legendSymbols().length, 32);
  assert.equal(withSymbol.version, 1);
  assert.deepEqual(
    withSymbol.parts.filter((p) => p.id !== 'b1'),
    original.parts.filter((p) => p.id !== 'b1'),
  );
  assert.deepEqual(setButtonLegend(withSymbol, 'b1', undefined), original);
  assert.equal(legendColor(b), '#ffffff');
  assert.equal(legendColor({ ...b, color: '#ffffff' }), '#000000');
  assert.equal(
    legendColor({ ...b, legend: { kind: 'icon', id: 'play', ink: 'black' } }),
    '#000000',
  );
  assert.equal(legendArtwork(b)?.kind, 'path');
  assert.equal(legendDescription(b), 'Start / play');
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(withSymbol)) as unknown), withSymbol);
  assert.match(svgDocument(withSymbol), /data-legend="true"/);
  assert.equal(svgDocument(withSymbol, 'drill'), svgDocument(original, 'drill'));
  let glyph: string | undefined;
  for (const [i, id] of ['player-one', 'player-two', 'player-three', 'player-four'].entries()) {
    const players = setButtonLegend(original, 'b1', { kind: 'icon', id, ink: 'white' });
    const art = legendArtwork(component(players, 'b1'));
    assert.ok(art?.kind === 'path' && art.filled);
    const figures = art.path.split('M').slice(1);
    assert.equal(figures.length, i + 1);
    for (const [j, figure] of figures.entries()) {
      const match = /^(-?\d+) (-?\d+(?:\.\d+)?)(a.*)$/.exec(figure);
      assert.ok(match);
      assert.equal(Number(required(match[1])), (j - i / 2) * 6, 'Centered horizontal spacing');
      assert.equal(
        Number(required(match[2])),
        -4.5,
        'All figures share the same vertical position',
      );
      const shape = required(match[3]);
      glyph ??= shape;
      assert.equal(shape, glyph, 'Player icons must repeat exactly the same glyph');
    }

    assert.ok(svgDocument(players).includes('d="' + art.path + '" fill="#ffffff"'));
    assert.equal(svgDocument(players, 'drill'), svgDocument(original, 'drill'));
    assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(players)) as unknown), players);
  }
  const shapes = new Set<string>();
  for (const id of [
    'square',
    'triangle',
    'circle',
    'cross',
    'capture',
    'touchpad',
    'create',
    'mute',
  ]) {
    const design = setButtonLegend(original, 'b1', { kind: 'icon', id, ink: 'white' });
    const part = component(design, 'b1');
    const art = legendArtwork(part);
    assert.ok(art?.kind === 'path' && !art.filled);
    shapes.add(art.path);
    assert.equal(legendDescription(part), legendSymbols().find((item) => item.id === id)?.label);
    assert.ok(svgDocument(design).includes('d="' + art.path + '" fill="none" stroke="#ffffff"'));
    assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(design)) as unknown), design);
    assert.equal(svgDocument(design, 'drill'), svgDocument(original, 'drill'));
  }
  assert.equal(shapes.size, 8);
  const numeral = setButtonLegend(original, 'b1', { kind: 'text', text: '2', ink: 'auto' });
  assert.equal(legendArtwork(component(numeral, 'b1'))?.kind, 'text');
  const text = setButtonLegend(withSymbol, 'b1', { kind: 'text', text: '<&>!', ink: 'white' });
  assert.match(svgDocument(text), /&lt;&amp;&gt;!/);
  assert.equal(legendArtwork(component(text, 'b1'))?.kind, 'text');
  assert.equal(svgDocument(text, 'drill'), svgDocument(original, 'drill'));
  const future = setButtonLegend(original, 'b1', { kind: 'icon', id: 'future-safe', ink: 'auto' });
  assert.equal(legendArtwork(component(future, 'b1')), undefined);
  assert.equal(legendDescription(component(future, 'b1')), 'Unknown symbol (future-safe)');
  assert.doesNotMatch(svgDocument(future), /data-legend/);
  assert.deepEqual(normalizeDesign(future), future);
  assert.throws(() =>
    setButtonLegend(original, 'stick', { kind: 'icon', id: 'play', ink: 'auto' }),
  );
  for (const legend of [
    { kind: 'icon', id: '__proto__', ink: 'auto' },
    { kind: 'icon', id: '<svg>', ink: 'auto' },
    { kind: 'icon', id: 'play', ink: 'red' },
    { kind: 'text', text: '123456789', ink: 'auto' },
    { kind: 'text', text: '  ', ink: 'auto' },
    { kind: 'text', text: 'a\nb', ink: 'auto' },
    { kind: 'text', text: 'é', ink: 'auto' },
    { kind: 'html', text: '<b>', ink: 'auto' },
    null,
  ])
    assert.throws(() =>
      normalizeDesign({ ...original, parts: [{ ...component(original, 'b1'), legend }] }),
    );
  const v2 = normalizeDesign({
    ...original,
    version: 2,
    parts: [...original.parts, createPart('spinner', 'dial', 3, 9)],
  });
  assert.equal(setButtonLegend(v2, 'b1', { kind: 'icon', id: 'coin', ink: 'auto' }).version, 2);
  assert.throws(() => setButtonLegend(v2, 'dial', { kind: 'icon', id: 'coin', ink: 'auto' }));
});

void test('control-deck references apply explicit measurement bases and preserve measured openings', () => {
  const base = defaultDesign();
  const ball = createPart('trackball', 'ball', 4, 9);
  const spinner = createPart('spinner', 'dial', 14, 9);
  const source = normalizeDesign({ ...base, version: 2, parts: [...base.parts, ball, spinner] });
  const grouped = createGroup(source, 'deck', 'Deck controls', ['ball', 'dial']);
  assert.equal(deckOptions('trackball').length, 6);
  assert.equal(deckOptions('spinner').length, 3);
  assert.deepEqual(deckOptions('button'), []);
  const mm = applyDeckReference(grouped, 'ball', 'ultimarc-u-trak', 'without-trim-mm');
  const inch = applyDeckReference(grouped, 'ball', 'ultimarc-u-trak', 'without-trim-in');
  assert.equal(component(mm, 'ball').diameter, 3);
  assert.equal(component(mm, 'ball').hole, 82 / 25.4);
  assert.equal(component(inch, 'ball').hole, 3.25);
  assert.notEqual(component(mm, 'ball').hole, component(inch, 'ball').hole);
  const trim = applyDeckReference(mm, 'ball', 'ultimarc-u-trak', 'with-trim-mm');
  assert.equal(component(trim, 'ball').hole, 86 / 25.4);
  const trimIn = applyDeckReference(mm, 'ball', 'ultimarc-u-trak', 'with-trim-in');
  assert.equal(component(trimIn, 'ball').hole, 3.375);
  const alternate = applyDeckReference(trim, 'ball', 'ultimarc-u-trak', 'with-trim-alternate-mm');
  assert.equal(component(alternate, 'ball').hole, 90 / 25.4);
  const alternateIn = applyDeckReference(trim, 'ball', 'ultimarc-u-trak', 'with-trim-alternate-in');
  assert.equal(component(alternateIn, 'ball').hole, 3.5);
  assert.notEqual(component(alternateIn, 'ball').hole, component(alternate, 'ball').hole);
  assert.deepEqual(alternateIn.groups, grouped.groups);
  assert.deepEqual(alternate.groups, grouped.groups);
  assert.deepEqual(
    alternate.parts.filter((p) => p.id !== 'ball'),
    grouped.parts.filter((p) => p.id !== 'ball'),
  );
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(alternate)) as unknown), alternate);
  const opt = required(getDeckOption(component(trim, 'ball')));
  assert.match(deckThicknessNote(opt, 0.75), /Published unit limits disagree/);
  assert.match(deckThicknessNote(opt, 0.7), /Not above either/);
  assert.match(deckThicknessNote(opt, 1), /Above both/);
  assert.match(
    deckReferenceNotes(component(trim, 'ball'), 0.75).join(' '),
    /Preferred trim thickness/,
  );
  assert.match(deckReferenceWarnings(trim).join(' '), /blind depth unknown/);
  assert.match(
    deckReferenceNotes({ ...component(trim, 'ball'), hole: 3.5 }, 0.75).join(' '),
    /Saved dimensions differ/,
  );
  const cleared = clearDeckReference(alternate, 'ball');
  assert.equal(component(cleared, 'ball').hole, 90 / 25.4);
  assert.equal(component(cleared, 'ball').deckReference, undefined);
  assert.equal(deckReferenceName(component(cleared, 'ball')), undefined);
  assert.deepEqual(deckReferenceNotes(component(cleared, 'ball'), 0.75), []);
  const unknownBore = applyDeckReference(grouped, 'dial', 'ultimarc-spintrak', 'large');
  assert.equal(component(unknownBore, 'dial').hole, null);
  assert.equal(component(unknownBore, 'dial').diameter, 42 / 25.4);
  assert.doesNotMatch(svgDocument(unknownBore, 'drill'), /data-part="dial"/);
  const measured = normalizeDesign({
    ...unknownBore,
    parts: unknownBore.parts.map((p) => (p.id === 'dial' ? { ...p, hole: 1.125 } : p)),
  });
  const wheel = applyDeckReference(measured, 'dial', 'ultimarc-spintrak', 'mini-wheel');
  assert.equal(component(wheel, 'dial').hole, 1.125);
  assert.equal(component(wheel, 'dial').diameter, 160 / 25.4);
  assert.match(deckReferenceName(component(wheel, 'dial')) ?? '', /circular envelope only/);
  assert.match(deckReferenceWarnings(wheel).join(' '), /mounting bore is undocumented/);
  assert.throws(() => applyDeckReference(grouped, 'b1', 'ultimarc-u-trak', 'without-trim-mm'));
  assert.throws(() => applyDeckReference(grouped, 'ball', 'ultimarc-spintrak', 'large'));
  assert.throws(() => applyDeckReference(grouped, 'ball', 'ultimarc-u-trak', 'unknown'));
  const unknown = normalizeDesign({
    ...grouped,
    parts: [{ ...ball, deckReference: { profileId: 'future-trackball', optionId: 'safe-option' } }],
    groups: [],
  });
  assert.match(
    deckReferenceName(component(unknown, 'ball')) ?? '',
    /Unknown control-deck reference/,
  );
  assert.match(deckReferenceWarnings(unknown).join(' '), /saved dimensions unchanged/);
  assert.deepEqual(normalizeDesign(unknown), unknown);
  for (const bad of [
    null,
    {},
    { profileId: '<svg>', optionId: 'safe' },
    { profileId: 'safe', optionId: '__proto__' },
  ])
    assert.throws(() =>
      normalizeDesign({ ...grouped, parts: [{ ...ball, deckReference: bad }], groups: [] }),
    );
  assert.throws(() =>
    normalizeDesign({
      ...base,
      parts: [{ ...component(base, 'b1'), deckReference: { profileId: 'safe', optionId: 'safe' } }],
    }),
  );
});

void test('measured underside rectangles are independent of cuts and require design version two', () => {
  const base = defaultDesign();
  const envelope = { width: 3, depth: 2, offsetX: 0.25, offsetY: -0.5, height: null };
  const d = setUndersideEnvelope(base, 'b1', envelope);
  assert.equal(d.version, 2);
  assert.deepEqual(component(d, 'b1').underside, envelope);
  assert.equal(component(base, 'b1').underside, undefined);
  assert.equal(component(d, 'b1').diameter, component(base, 'b1').diameter);
  assert.equal(component(d, 'b1').hole, component(base, 'b1').hole);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d)) as unknown), d);
  const p = undersideProjection(d);
  assert.equal(p.missing, 8);
  assert.equal(p.unknownHeight, 1);
  const rect = required(p.rectangles[0]);
  assert.equal(rect.x, component(d, 'b1').x + 0.25 - 1.5);
  assert.equal(rect.y, component(d, 'b1').y - 0.5 - 1);
  assert.equal(rect.conflict, false);
  assert.match(undersideCoverage(d), /1 of 9 controls/);
  assert.match(undersideCoverage(d), /8 footprint\(s\) unknown/);
  const grouped = createGroup(d, 'test', 'Test group', ['b1', 'b2']);
  const moved = movePart(grouped, 'b1', component(d, 'b1').x + 1, component(d, 'b1').y + 1);
  assert.deepEqual(component(moved, 'b1').underside, envelope);
  assert.equal(required(undersideProjection(moved).rectangles[0]).x, rect.x + 1);
  assert.equal(required(undersideProjection(moved).rectangles[0]).y, rect.y + 1);
  const layout = svgDocument(d, 'layout'),
    drill = svgDocument(d, 'drill'),
    clearance = svgDocument(d, 'clearance');
  assert.doesNotMatch(layout, /data-underside/);
  assert.doesNotMatch(drill, /data-underside/);
  assert.match(clearance, /UNDERSIDE PROJECTION/);
  assert.match(clearance, /data-underside="b1"/);
  assert.doesNotMatch(clearance, /data-part=/);
  const cleared = setUndersideEnvelope(d, 'b1', undefined);
  assert.equal(cleared.version, 2);
  assert.equal(component(cleared, 'b1').underside, undefined);
  assert.equal(undersideProjection(cleared).missing, 9);
  assert.equal(setUndersideEnvelope(base, 'b1', undefined).version, 1);
  assert.throws(() => setUndersideEnvelope(base, 'missing', envelope));
  assert.throws(() => normalizeDesign({ ...d, version: 1 }));
  for (const invalid of [
    null,
    { ...envelope, width: 0 },
    { ...envelope, depth: Infinity },
    { ...envelope, offsetX: 61 },
    { ...envelope, offsetY: -61 },
    { ...envelope, height: 0 },
    { ...envelope, height: undefined },
  ])
    assert.throws(() =>
      normalizeDesign({ ...d, parts: [{ ...component(d, 'b1'), underside: invalid }] }),
    );
});

void test('projected underside conflicts include contact and rounded panel corners, never infer absent footprints', () => {
  const base = normalizeDesign({
    ...defaultDesign(),
    version: 2,
    panel: { ...defaultDesign().panel, radius: 1 },
    parts: [
      createPart('button', 'a', 3, 3, 'A'),
      createPart('button', 'b', 5, 3, 'B'),
      createPart('trackball', 'c', 0.6, 0.6, 'C'),
      createPart('spinner', 'unknown', 3, 3, 'Unknown'),
    ],
  });
  const envelope = { width: 2, depth: 2, offsetX: 0, offsetY: 0, height: 1 };
  let d = setUndersideEnvelope(base, 'a', envelope);
  d = setUndersideEnvelope(d, 'b', { ...envelope, height: 4 });
  d = setUndersideEnvelope(d, 'c', { ...envelope, width: 1, depth: 1, height: null });
  const result = undersideProjection(d);
  assert.equal(result.missing, 1);
  assert.equal(result.unknownHeight, 1);
  assert.deepEqual(
    result.rectangles.map((r) => r.conflict),
    [true, true, true],
  );
  assert.ok(result.warnings.some((w) => w.includes('A / B') && w.includes('overlap or touch')));
  assert.ok(result.warnings.some((w) => w.includes('C underside envelope extends')));
  assert.ok(!result.warnings.some((w) => w.includes('Unknown')));
  const separated = movePart(d, 'b', 7, 3);
  assert.ok(!undersideProjection(separated).warnings.some((w) => w.includes('A / B')));
  assert.match(svgDocument(d, 'clearance'), /#b91c1c/);
  assert.match(svgDocument(separated, 'clearance'), /#1d4ed8/);
  assert.match(svgDocument(defaultDesign(), 'clearance'), /0 known \/ 9 unknown/);
});

void test('Mortal Kombat row and hybrid variants retain separate counts, roles and spacing', () => {
  const six = 'mortal-kombat-six-row',
    seven = 'mortal-kombat-seven-hybrid';
  assert.equal(supportsGroupLayout(six, 6), true);
  assert.equal(supportsGroupLayout(six, 5), false);
  assert.equal(supportsGroupLayout(six, 7), false);
  assert.equal(supportsGroupLayout(seven, 6), false);
  assert.equal(supportsGroupLayout(seven, 7), true);
  assert.equal(supportsGroupLayout('mortal-kombat', 7), false);
  assert.deepEqual(groupLayoutSlots(six, 6, 2, 1.5), [
    [0, 0],
    [2, 0],
    [4, 0],
    [0, 1.5],
    [2, 1.5],
    [4, 1.5],
  ]);
  assert.deepEqual(groupLayoutSlots(seven, 7, 2, 1.5), [
    [0, 0],
    [2, 0],
    [4, 0],
    [0, 1.5],
    [2, 1.5],
    [4, 1.5],
    [-2, 2.625],
  ]);
  assert.throws(() => groupLayoutSlots(seven, 6, 2, 1.5), /7 action buttons/);
  assert.throws(() => groupLayoutSlots(six, 7, 2, 1.5), /6 action buttons/);
  assert.deepEqual(required(GROUP_LAYOUTS[six]).previewRoles, [
    'HP',
    'BL',
    'HK',
    'LP',
    'RUN',
    'LK',
  ]);
  assert.deepEqual(required(GROUP_LAYOUTS[seven]).previewRoles, [
    'HP',
    'BL',
    'HK',
    'LP',
    'BL',
    'LK',
    'RUN',
  ]);
  const base = defaultDesign();
  const buttons = base.parts.filter((p) => p.kind === 'button').map((p) => p.id);
  const source = normalizeDesign({
    ...base,
    parts: [...base.parts, createPart('button', 'b7', 10, 9)],
    groups: [],
  });
  const grouped = createGroup(source, 'mk', 'MK', [...buttons, 'b7', 'stick', 'coin']);
  const result = applyGroupLayout(grouped, 'mk', seven, 2, 1.5);
  const b = (id: string) => component(result, id);
  assert.ok(Math.abs(b('b7').x - b('b1').x + 2) < 1e-8);
  assert.ok(Math.abs(b('b7').y - b('b4').y - 1.125) < 1e-8);
  assert.deepEqual(result.groups, grouped.groups);
  for (const p of grouped.parts) {
    const next = component(result, p.id);
    if (p.kind === 'button') assert.deepEqual({ ...next, x: p.x, y: p.y }, p);
    else assert.deepEqual(next, p);
  }
  assert.deepEqual(applyGroupLayout(result, 'mk', seven, 2, 1.5), result);
  assert.throws(() => applyGroupLayout(grouped, 'mk', seven, 0.5, 0.5), /overlap/);
});

void test('optional layout titles preserve measured geometry and produce safe filenames', () => {
  const base = defaultDesign();
  assert.equal(designFileStem(base), 'arcade-controller');
  for (const version of [1, 2] as const) {
    const source = normalizeDesign({ ...base, version });
    const titled = setDesignTitle(source, '  Café / CON: <test>  ');
    assert.equal(titled.title, 'Café / CON: <test>');
    assert.equal(titled.version, version);
    assert.deepEqual(titled.parts, source.parts);
    assert.deepEqual(titled.groups, source.groups);
    assert.deepEqual(titled.panel, source.panel);
    assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(titled)) as unknown), titled);
    assert.equal(designFileStem(titled), 'arcade-cafe-con-test');
    for (const mode of ['layout', 'drill', 'clearance'] as const) {
      const svg = svgDocument(titled, mode);
      assert.match(svg, /<title>Café \/ CON: &lt;test&gt; \| Arcade Builders/);
      assert.equal(
        svg.replace('Café / CON: &lt;test&gt; | Arcade Builders', 'Arcade Builders'),
        svgDocument(source, mode),
      );
    }
    assert.equal(resizePanel(titled, 20, 12).title, titled.title);
    assert.equal(movePart(titled, 'b1', 10, 5).title, titled.title);
    assert.deepEqual(setDesignTitle(titled, ' '), source);
    for (const invalid of [null, 123, '', ' ', 'x'.repeat(101), 'bad\nname', 'bad\u007f'])
      assert.throws(() => normalizeDesign({ ...source, title: invalid }), /Invalid layout title/);
    assert.throws(() => setDesignTitle(source, '\n'), /Invalid layout title/);
  }
  assert.equal(designFileStem(setDesignTitle(base, '日本語')), 'arcade-controller');
  assert.equal(designFileStem(setDesignTitle(base, 'NUL')), 'arcade-nul');
  assert.equal(designFileStem(setDesignTitle(base, 'x'.repeat(100))).length, 87);
});

void test('compressed share tokens round-trip full designs and reject invalid or excessive input', async () => {
  const base = setDesignTitle(defaultDesign(), 'Café 日本語');
  const v2 = setUndersideEnvelope(
    setButtonLegend(base, 'b1', { kind: 'text', text: 'TEST', ink: 'auto' }),
    'b1',
    { width: 2, depth: 2, offsetX: 0.1, offsetY: -0.3, height: null },
  );
  for (const d of [base, v2]) {
    const token = await encodeShare(d);
    assert.match(token, /^v1\.[A-Za-z0-9_-]+$/);
    assert.ok(token.length < MAX_SHARE_TOKEN);
    assert.deepEqual(await decodeShare(token), d);
  }
  for (const invalid of [
    'v2.abc',
    'v1.',
    'v1.abc=',
    'v1.abc/def',
    'v1.' + 'a'.repeat(MAX_SHARE_TOKEN),
    'v1.bad',
  ]) {
    await assert.rejects(() => decodeShare(invalid));
  }
  const zip = (data: Buffer) => 'v1.' + gzipSync(data).toString('base64url');
  await assert.rejects(
    () => decodeShare(zip(Buffer.from('{"version":999}'))),
    /Unsupported design/,
  );
  await assert.rejects(() => decodeShare(zip(Buffer.from([0xff, 0xfe]))));
  const bomb = zip(Buffer.alloc(1024 * 1024 + 1, 65));
  assert.ok(bomb.length < MAX_SHARE_TOKEN);
  await assert.rejects(() => decodeShare(bomb), /size limit/);
});

void test('compact auxiliary uses the documented 24 mm hole and preserves the original default', () => {
  const compact = createCompactAuxiliary('small', 3, 3);
  assert.equal(compact.kind, 'auxiliary');
  assert.equal(compact.diameter, 26.7 / 25.4);
  assert.equal(compact.hole, 24 / 25.4);
  assert.equal(compact.hardwareProfileId, 'seimitsu-ps-14-dn');
  const base = defaultDesign();
  assert.equal(component(base, 'coin').diameter, 1.32);
  const d = normalizeDesign({ ...base, parts: [...base.parts, compact] });
  assert.match(
    hardwareReferenceWarnings(d).join(' '),
    /allowable mounting thickness is not documented/,
  );
  for (const id of ['guide', 'share', 'view', 'select', 'menu']) {
    const next = setButtonLegend(d, 'small', { kind: 'icon', id, ink: 'auto' });
    const part = component(next, 'small');
    assert.equal(legendArtwork(part)?.kind, 'path');
    assert.equal(part.hole, compact.hole);
    assert.equal(part.diameter, compact.diameter);
    assert.equal(svgDocument(next, 'drill'), svgDocument(d, 'drill'));
  }
});

void test('group duplication preserves complete metadata and rigid positions without resizing', () => {
  const original = setUndersideEnvelope(
    setButtonLegend(defaultDesign(), 'b1', { kind: 'icon', id: 'guide', ink: 'auto' }),
    'b1',
    { width: 2, depth: 3, offsetX: 0.1, offsetY: -0.2, height: 1 },
  );
  const source = createGroup(resizePanel(original, 36, 12), 'p1', 'Player 1', [
    'stick',
    'b1',
    'b2',
    'coin',
  ]);
  const ids = ['copy-stick', 'copy-b1', 'copy-b2', 'copy-coin'];
  const copy = duplicateGroup(source, 'p1', 'p2', 'Player 2', ids, 18, 0);
  assert.deepEqual(copy.panel, source.panel);
  assert.equal(copy.version, 2);
  assert.deepEqual(copy.parts.slice(0, source.parts.length), source.parts);
  assert.deepEqual(copy.groups[1], { id: 'p2', label: 'Player 2', members: ids });
  for (const [i, id] of ids.entries()) {
    const old = component(source, required(source.groups[0]?.members[i]));
    const next = component(copy, id);
    assert.deepEqual(next, { ...old, id, x: old.x + 18, y: old.y });
  }
  const moved = movePart(
    copy,
    'copy-stick',
    component(copy, 'copy-stick').x - 1,
    component(copy, 'copy-stick').y,
  );
  assert.deepEqual(moved.parts.slice(0, source.parts.length), source.parts);
  assert.equal(component(moved, 'copy-b1').x, component(copy, 'copy-b1').x - 1);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(copy)) as unknown), copy);
  assert.throws(() => duplicateGroup(source, 'p1', 'p2', 'Player 2', ids, 50, 0), /does not fit/);
  assert.throws(() => duplicateGroup(source, 'p1', 'p2', 'Player 2', ids, NaN, 0));
  assert.throws(
    () => duplicateGroup(source, 'p1', 'p2', 'Player 2', ['stick', 'x', 'y', 'z'], 18, 0),
    /Duplicate part ID/,
  );
  assert.throws(() => duplicateGroup(source, 'p1', 'p2', 'Player 2', [], 18, 0));
  assert.throws(() => duplicateGroup(source, 'missing', 'p2', 'Player 2', ids, 18, 0));
});

void test('recess advisories derive documented excess without inventing pocket geometry', () => {
  const base = defaultDesign();
  assert.deepEqual(recessAdvisories(base), []);
  const thick = applyButtonProfile(base, 'b1', 'sanwa-obsf-30');
  const original = JSON.stringify(thick);
  const advice = required(recessAdvisories(thick)[0]);
  assert.equal(advice.partId, 'b1');
  assert.equal(advice.marker, 'R 15.15 mm');
  assert.match(advice.message, /documented maximum 3.9 mm/);
  assert.match(advice.message, /Minimum local reduction by arithmetic: 15.15 mm/);
  assert.match(advice.message, /Forstner bit/);
  assert.match(advice.message, /no cut generated/);
  assert.equal(JSON.stringify(thick), original);
  assert.deepEqual(
    recessAdvisories(
      normalizeDesign({ ...thick, panel: { ...thick.panel, thickness: 3.9 / 25.4 } }),
    ),
    [],
  );
  const manual = normalizeDesign({
    ...thick,
    parts: thick.parts.map((p) => (p.id === 'b1' ? { ...p, hole: 1 } : p)),
  });
  assert.match(required(recessAdvisories(manual)[0]).message, /Saved geometry differs/);
  const compact = normalizeDesign({ ...base, parts: [createCompactAuxiliary('small', 3, 3)] });
  assert.equal(required(recessAdvisories(compact)[0]).marker, '?');
  assert.match(required(recessAdvisories(compact)[0]).message, /No numeric recess/);
  const unknown = normalizeDesign({
    ...base,
    parts: [{ ...component(base, 'b1'), hardwareProfileId: 'unknown-safe' }],
  });
  assert.match(required(recessAdvisories(unknown)[0]).message, /Unknown reference/);
  const deck = normalizeDesign({
    ...base,
    version: 2,
    parts: [createPart('trackball', 'ball', 4, 4)],
  });
  const ball = applyDeckReference(deck, 'ball', 'ultimarc-u-trak', 'with-trim-mm');
  const ambiguous = required(recessAdvisories(ball)[0]);
  assert.equal(ambiguous.marker, '?');
  assert.match(ambiguous.message, /metric basis 0.05 mm; inch basis 0 mm/);
  assert.match(ambiguous.message, /Confirm actual stack and trim/);
  const thin = normalizeDesign({ ...ball, panel: { ...ball.panel, thickness: 0.5 } });
  assert.deepEqual(recessAdvisories(thin), []);
});

void test('player group duplication renames only matching explicit player prefixes', () => {
  const base = defaultDesign();
  const labels = [
    'p1: a',
    'P1: Guide',
    'Player 1: Start',
    'P10: X',
    'Button 1',
    'P2: B',
    '  PLAYER  1 - Y',
    'P1ABC',
    'p1: ' + 'x'.repeat(56),
  ];
  const source = normalizeDesign({
    ...base,
    panel: { ...base.panel, width: 36 },
    parts: base.parts.map((p, i) => ({ ...p, label: required(labels[i]) })),
    groups: [{ id: 'p1', label: 'player 1', members: base.parts.map((p) => p.id) }],
  });
  const ids = source.parts.map((p) => 'copy-' + p.id);
  const copy = (destination: string, rename = true) =>
    duplicateGroup(source, 'p1', 'new-group', destination, ids, 18, 0, rename);
  const renamed = copy('Player 2');
  assert.deepEqual(
    renamed.parts.slice(source.parts.length).map((p) => p.label),
    [
      'p2: a',
      'P2: Guide',
      'Player 2: Start',
      'P10: X',
      'Button 1',
      'P2: B',
      '  PLAYER  2 - Y',
      'P1ABC',
      'p2: ' + 'x'.repeat(56),
    ],
  );
  assert.deepEqual(renamed.parts.slice(0, source.parts.length), source.parts);
  assert.deepEqual(
    copy('Player 2', false)
      .parts.slice(source.parts.length)
      .map((p) => p.label),
    labels,
  );
  assert.deepEqual(
    copy('Side B')
      .parts.slice(source.parts.length)
      .map((p) => p.label),
    labels,
  );
  assert.deepEqual(
    copy('P1')
      .parts.slice(source.parts.length)
      .map((p) => p.label),
    labels,
  );
  assert.equal(required(copy('P10').parts.at(-1)).label, labels.at(-1));
  assert.equal(required(copy('P10').parts[source.parts.length]).label, 'p10: a');
  for (const [input, expected] of [
    [' P2 ', 2],
    ['player  3', 3],
    ['P10', 10],
    ['P01', null],
    ['Player 0', null],
    ['Player 1000', null],
    ['Team 1', null],
    ['Player 1 copy', null],
  ] as const)
    assert.equal(playerNumber(input), expected);
  const unnumbered = normalizeDesign({
    ...source,
    groups: [{ ...required(source.groups[0]), label: 'Left side' }],
  });
  assert.deepEqual(
    duplicateGroup(unnumbered, 'p1', 'new-group', 'Player 2', ids, 18, 0)
      .parts.slice(source.parts.length)
      .map((p) => p.label),
    labels,
  );
});

void test('measured recess preserves through-opening, local material and design compatibility', async () => {
  const original = applyButtonProfile(defaultDesign(), 'b1', 'sanwa-obsf-30');
  const d = setRecessPocket(original, 'b1', { diameter: 1.5, depth: 0.625 });
  const part = component(d, 'b1');
  assert.equal(d.version, 2);
  assert.equal(part.hole, component(original, 'b1').hole);
  assert.equal(d.panel.thickness, 0.75);
  assert.equal(mountingThickness(d, part), 0.125);
  assert.deepEqual(recessProjection(d).warnings, []);
  assert.match(
    hardwareReferenceWarnings(d).join(' '),
    /Planned local material thickness 3.175 mm is not above/,
  );
  assert.deepEqual(recessAdvisories(d), []);
  assert.deepEqual(await decodeShare(await encodeShare(d)), d);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d)) as unknown), d);
  assert.deepEqual(component(setRecessPocket(d, 'b1', undefined), 'b1'), component(original, 'b1'));
  assert.throws(() => normalizeDesign({ ...d, version: 1 }));
  assert.throws(
    () => normalizeDesign({ ...d, panel: { ...d.panel, thickness: 0.625 } }),
    /depth must be less/,
  );
  for (const invalid of [
    { diameter: 1, depth: 0.5 },
    { diameter: 1.5, depth: 0.75 },
    { diameter: 1.5, depth: 0 },
    { diameter: 1.5, depth: NaN },
  ])
    assert.throws(() => setRecessPocket(original, 'b1', invalid));
  const unknown = normalizeDesign({
    ...original,
    version: 2,
    parts: [createPart('spinner', 's', 4, 4)],
  });
  assert.throws(
    () => setRecessPocket(unknown, 's', { diameter: 1.5, depth: 0.5 }),
    /known through-opening/,
  );
  const overlap = setRecessPocket(d, 'b2', { diameter: 2, depth: 0.5 });
  const projection = recessProjection(overlap);
  assert.ok(projection.affected.has('b1') && projection.affected.has('b2'));
  assert.ok(
    projection.warnings.some((w) => w.includes('recess /') && w.includes('overlap or touch')),
  );
  assert.equal(mountingThickness(overlap, component(overlap, 'b1')), null);
  assert.match(hardwareReferenceWarnings(overlap).join(' '), /not assessed/);
  assert.equal(required(recessAdvisories(overlap)[0]).marker, '?');
  const edge = movePart(d, 'b1', 0, 5);
  assert.ok(recessProjection(edge).warnings.some((w) => w.includes('panel outline')));
  assert.match(exportSvg(d, 'clearance'), /data-recess-pocket="b1"/);
  // Blind work changes the omission count and leaves every through mark intact.
  assert.equal(
    exportSvg(d, 'drill'),
    svgDocument({ ...original, version: 2 }, 'drill').replace('0 blind cuts', '1 blind cut'),
  );
  const group = createGroup(resizePanel(d, 36, 12), 'p1', 'Player 1', ['b1']);
  const copied = duplicateGroup(group, 'p1', 'p2', 'Player 2', ['copy'], 18, 0);
  assert.deepEqual(component(copied, 'copy').recess, part.recess);
  assert.deepEqual(component(movePart(copied, 'copy', 28, 5), 'copy').recess, part.recess);
});

void test('version-three mounting holes preserve measured offsets, separation, history-compatible data and legacy geometry', async () => {
  const base = defaultDesign();
  const mounts: MountingHole[] = [
    { kind: 'through', diameter: 0.125, offsetX: -1.5, offsetY: -1.5 },
    { kind: 'blind', diameter: 0.2, offsetX: 1.5, offsetY: 1.5, depth: 0.25 },
  ];
  const d = setMountingHoles(base, 'stick', mounts);
  assert.equal(d.version, 3);
  assert.deepEqual(component(d, 'stick').mounts, mounts);
  assert.equal(component(d, 'stick').hole, component(base, 'stick').hole);
  assert.deepEqual(mountingProjection(d).warnings, []);
  const projected = projectedMounts(d);
  assert.equal(required(projected[0]).x, component(base, 'stick').x - 1.5);
  assert.equal(required(projected[1]).y, component(base, 'stick').y + 1.5);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d)) as unknown), d);
  assert.deepEqual(await decodeShare(await encodeShare(d)), d);
  assert.throws(() => normalizeDesign({ ...d, version: 2 }), /version 3/);
  assert.throws(() => normalizeDesign({ ...d, version: 1 }), /version 3/);
  assert.equal(setMountingHoles(d, 'stick', []).version, 3);
  assert.equal(component(setMountingHoles(d, 'stick', []), 'stick').mounts, undefined);
  assert.deepEqual(setMountingHoles(base, 'stick', []), base);
  assert.equal(setRecessPocket(d, 'b1', { diameter: 1.5, depth: 0.25 }).version, 3);
  assert.equal(
    setUndersideEnvelope(d, 'b1', { width: 2, depth: 2, offsetX: 0, offsetY: 0, height: null })
      .version,
    3,
  );
  assert.throws(
    () => normalizeDesign({ ...d, panel: { ...d.panel, thickness: 0.25 } }),
    /Blind hole depth/,
  );
  for (const invalid of [
    { kind: 'blind', diameter: 0.125, offsetX: 1, offsetY: 1, depth: 0.75 },
    { kind: 'through', diameter: 0.125, offsetX: 1, offsetY: 1, depth: 0.2 },
    { kind: 'slot', diameter: 0.125, offsetX: 1, offsetY: 1 },
    { kind: 'through', diameter: 0, offsetX: 1, offsetY: 1 },
    { kind: 'through', diameter: 0.125, offsetX: 61, offsetY: 1 },
  ])
    assert.throws(() =>
      normalizeDesign({ ...d, parts: [{ ...component(d, 'stick'), mounts: [invalid] }] }),
    );
  assert.throws(() =>
    setMountingHoles(
      d,
      'stick',
      Array.from({ length: 17 }, () => required(mounts[0])),
    ),
  );
  const crowded = setMountingHoles(d, 'stick', [
    { ...required(mounts[0]), offsetX: 0, offsetY: 0 },
  ]);
  assert.match(mountingProjection(crowded).warnings.join(' '), /overlap or touch/);
  assert.equal(mountingThickness(crowded, component(crowded, 'stick')), null);
  const edge = setMountingHoles(d, 'stick', [{ ...required(mounts[0]), offsetX: -10 }]);
  assert.match(mountingProjection(edge).warnings.join(' '), /panel outline/);
  assert.match(svgDocument(d, 'drill'), /data-mount="stick:0"/);
  assert.doesNotMatch(svgDocument(d, 'drill'), /data-mount="stick:1"/);
  assert.match(svgDocument(d, 'clearance'), /data-mount="stick:1"/);
  assert.doesNotMatch(svgDocument(d, 'clearance'), /data-mount="stick:0"/);
  assert.doesNotMatch(svgDocument(d, 'layout'), /data-mount=/);
  const copy = duplicateGroup(
    createGroup(resizePanel(d, 36, 12), 'p1', 'Player 1', ['stick']),
    'p1',
    'p2',
    'Player 2',
    ['copy'],
    18,
    0,
  );
  assert.deepEqual(component(copy, 'copy').mounts, mounts);
  assert.equal(
    required(projectedMounts(copy).find((m) => m.partId === 'copy' && m.index === 0)).x,
    required(projected[0]).x + 18,
  );
});

void test('round-ended slots retain width, total length, orientation and exact projected separation', async () => {
  const base = normalizeDesign({
    ...defaultDesign(),
    parts: [createPart('stick', 'stick', 8, 6)],
    groups: [],
  });
  const slot: MountingHole = {
    kind: 'through',
    diameter: 0.2,
    offsetX: -3,
    offsetY: -3,
    slot: { length: 2, angle: 0 },
  };
  const blind: MountingHole = {
    kind: 'blind',
    diameter: 0.2,
    offsetX: 3,
    offsetY: 3,
    depth: 0.25,
    slot: { length: 1, angle: 90 },
  };
  const d = setMountingHoles(base, 'stick', [slot, blind]);
  assert.equal(d.version, 3);
  assert.deepEqual(component(d, 'stick').mounts, [slot, blind]);
  assert.deepEqual(mountingProjection(d).warnings, []);
  const [horizontal, vertical] = projectedMounts(d);
  const cap = mountingCapsule(required(horizontal));
  assert.deepEqual(cap, { a: [4.1, 3], b: [5.9, 3], radius: 0.1 });
  const v = mountingCapsule(required(vertical));
  assert.ok(Math.abs(v.a[0] - 11) < 1e-9 && Math.abs(v.a[1] - 8.6) < 1e-9);
  assert.match(
    required(mountingPath(required(horizontal))),
    /^M 4\.1000000000 3\.1000000000 L 5\.9000000000 3\.1000000000 A 0\.1000000000/,
  );
  assert.equal(
    mountingPath({
      ...required(horizontal),
      hole: { kind: 'through', diameter: 0.2, offsetX: -3, offsetY: -3 },
    }),
    undefined,
  );
  assert.deepEqual(await decodeShare(await encodeShare(d)), d);
  const conflict = (next: MountingHole) =>
    mountingProjection(setMountingHoles(base, 'stick', [slot, next])).warnings.join(' ');
  assert.match(conflict({ ...slot, slot: { length: 2, angle: 90 } }), /overlap or touch/);
  assert.match(conflict({ ...slot, offsetY: -2.8 }), /overlap or touch/);
  assert.equal(conflict({ ...slot, offsetY: -2.79 }), '');
  assert.match(conflict({ ...slot, offsetX: -1, offsetY: -3 }), /overlap or touch/);
  assert.match(
    conflict({ kind: 'through', diameter: 0.2, offsetX: -2, offsetY: -3 }),
    /overlap or touch/,
  );
  const nearOpening = setMountingHoles(base, 'stick', [
    { ...slot, offsetX: -2.5, offsetY: 0, slot: { length: 4.5, angle: 0 } },
  ]);
  assert.match(mountingProjection(nearOpening).warnings.join(' '), /opening.*overlap/);
  assert.equal(mountingThickness(nearOpening, component(nearOpening, 'stick')), null);
  const edge = setMountingHoles(base, 'stick', [{ ...slot, offsetX: -7, offsetY: 0 }]);
  assert.match(mountingProjection(edge).warnings.join(' '), /panel outline/);
  for (const bad of [
    { length: 0.2, angle: 0 },
    { length: 13, angle: 0 },
    { length: 2, angle: 180 },
    { length: 2, angle: -1 },
    { length: 2, angle: NaN },
    { length: 2, angle: 0, extra: true },
    null,
  ])
    assert.throws(() =>
      normalizeDesign({
        ...d,
        parts: [{ ...component(d, 'stick'), mounts: [{ ...slot, slot: bad }] }],
      }),
    );
  const drill = svgDocument(d, 'drill'),
    underside = svgDocument(d, 'clearance');
  assert.match(drill, /data-mount="stick:0".*?<path d="M /);
  assert.doesNotMatch(drill, /data-mount="stick:1"/);
  assert.match(underside, /data-mount="stick:1".*?<path d="M /);
  assert.doesNotMatch(underside, /data-mount="stick:0"/);
  const copy = duplicateGroup(
    createGroup(resizePanel(d, 36, 12), 'p1', 'Player 1', ['stick']),
    'p1',
    'p2',
    'Player 2',
    ['copy'],
    18,
    0,
  );
  assert.deepEqual(component(copy, 'copy').mounts, [slot, blind]);
  assert.equal(
    required(projectedMounts(copy).find((m) => m.partId === 'copy' && m.index === 0)).x,
    required(horizontal).x + 18,
  );
});

void test('shared and manual rounded pockets preserve coverage, ownership and material thickness', async () => {
  const base = normalizeDesign({
    ...defaultDesign(),
    panel: { ...defaultDesign().panel, width: 36 },
    parts: [
      createPart('button', 'a', 6, 4),
      createPart('button', 'b', 8, 4),
      createPart('stick', 'stick', 3, 4),
      createPart('button', 'manual', 25, 8),
    ],
    groups: [{ id: 'p1', label: 'Player 1', members: ['a', 'b', 'stick'] }],
  });
  const p: PanelPocket = {
    id: 'p1-pocket',
    label: 'Player 1 pocket',
    groupId: 'p1',
    x: 7,
    y: 4,
    width: 4,
    height: 2,
    radius: 0.5,
    depth: 0.5,
  };
  const manual: PanelPocket = {
    id: 'manual-pocket',
    label: 'Manual round pocket',
    x: 25,
    y: 8,
    width: 2,
    height: 2,
    radius: 1,
    depth: 0.25,
  };
  const design = setPanelPockets(base, [p, manual]),
    report = panelPocketProjection(design);
  assert.equal(design.version, 4);
  assert.deepEqual(report.warnings, []);
  assert.deepEqual([...report.coverage.keys()], ['a', 'b', 'manual']);
  assert.equal(mountingThickness(design, component(design, 'a')), 0.25);
  assert.equal(mountingThickness(design, component(design, 'stick')), 0.75);
  assert.equal(mountingThickness(design, component(design, 'manual')), 0.5);
  assert.deepEqual(await decodeShare(await encodeShare(design)), design);
  assert.throws(() => normalizeDesign({ ...design, version: 3 }), /version 4/);
  assert.throws(() => setPanelPockets(base, [{ ...p, radius: 1.1 }]), /corner radius/);
  assert.throws(() => setPanelPockets(base, [{ ...p, depth: 0.75 }]), /depth must be less/);
  assert.throws(() => setPanelPockets(base, [{ ...p, groupId: 'missing' }]), /pocket group/);
  assert.throws(() => setPanelPockets(base, [p, { ...p, id: 'other' }]), /pocket group/);
  assert.throws(() => removeGroup(design, 'p1'), /Clear or detach/);
  const moved = movePart(design, 'a', 7, 5);
  assert.equal(required(moved.pockets?.[0]).x, 8);
  assert.equal(required(moved.pockets?.[0]).y, 5);
  assert.deepEqual(moved.pockets?.[1], manual);
  const copy = duplicateGroup(design, 'p1', 'p2', 'Player 2', ['a2', 'b2', 'stick2'], 12, 0);
  assert.equal(copy.pockets?.length, 3);
  assert.deepEqual(required(copy.pockets?.[2]), {
    ...p,
    id: 'p2-pocket',
    label: 'Player 2 pocket',
    groupId: 'p2',
    x: 19,
  });
  assert.equal(mountingThickness(copy, component(copy, 'b2')), 0.25);
  assert.equal(setPanelPockets(design, []).version, 4);
  assert.equal(setPanelPockets(design, []).pockets, undefined);
  assert.equal(
    setMountingHoles(design, 'stick', [
      { kind: 'blind', diameter: 0.125, offsetX: 0, offsetY: 2, depth: 0.25 },
    ]).version,
    4,
  );
  assert.equal(setRecessPocket(design, 'stick', { diameter: 2, depth: 0.25 }).version, 4);
  assert.match(svgDocument(design, 'clearance'), /data-panel-pocket="p1-pocket"/);
  assert.doesNotMatch(svgDocument(design, 'drill'), /data-panel-pocket/);
});
void test('rounded pockets reject positive thickness conclusions for partial coverage and interference', () => {
  const base = normalizeDesign({
    ...defaultDesign(),
    parts: [
      createPart('button', 'a', 6, 4),
      createPart('button', 'b', 8, 4),
      createPart('stick', 'stick', 3, 4),
    ],
    groups: [{ id: 'p1', label: 'Player 1', members: ['a', 'b'] }],
  });
  const p: PanelPocket = {
    id: 'pocket',
    label: 'Pocket',
    groupId: 'p1',
    x: 7,
    y: 4,
    width: 4,
    height: 2,
    radius: 0.5,
    depth: 0.5,
  };
  const withPocket = (pocket: PanelPocket) => setPanelPockets(base, [pocket]);
  const narrow = withPocket({ ...p, width: 2.5 });
  assert.match(panelPocketProjection(narrow).warnings.join(' '), /opening not fully contained/);
  assert.equal(mountingThickness(narrow, component(narrow, 'a')), null);
  const wrong = withPocket({ ...p, x: 4, width: 4 });
  assert.match(panelPocketProjection(wrong).warnings.join(' '), /not a group member/);
  const edge = withPocket({ ...p, x: 1, width: 4 });
  assert.equal(panelPocketFits(required(edge.pockets?.[0]), edge.panel), false);
  assert.match(panelPocketProjection(edge).warnings.join(' '), /panel outline/);
  const double = setPanelPockets(
    base,
    [p, { ...p, id: 'manual', x: 9, groupId: undefined }].map(({ groupId, ...rest }) => ({
      ...rest,
      ...(groupId === undefined ? {} : { groupId }),
    })),
  );
  assert.match(panelPocketProjection(double).warnings.join(' '), /pockets overlap or touch/);
  assert.equal(mountingThickness(double, component(double, 'a')), null);
  const recess = setRecessPocket(withPocket(p), 'a', { diameter: 1.5, depth: 0.25 });
  assert.match(panelPocketProjection(recess).warnings.join(' '), /individual recess overlap/);
  const mounts = setMountingHoles(withPocket(p), 'stick', [
    { kind: 'through', diameter: 0.125, offsetX: 1, offsetY: 0, slot: { length: 3, angle: 0 } },
  ]);
  assert.match(panelPocketProjection(mounts).warnings.join(' '), /mounting slot/);
  assert.equal(mountingThickness(mounts, component(mounts, 'a')), null);
});

void test('connection previews preserve selected contours, exact common depth, ownership and unselected data', async () => {
  const base = normalizeDesign({
    ...defaultDesign(),
    panel: { ...defaultDesign().panel, width: 36 },
    parts: [
      createPart('button', 'a', 6, 4),
      createPart('button', 'b', 12, 4),
      createPart('button', 'c', 25, 8),
    ],
    groups: [{ id: 'p1', label: 'Player 1', members: ['a', 'b'] }],
  });
  const individual = setRecessPocket(setRecessPocket(base, 'a', { diameter: 2, depth: 0.5 }), 'b', {
    diameter: 2,
    depth: 0.5,
  });
  const manual: PanelPocket = {
    id: 'manual',
    label: 'Manual',
    x: 25,
    y: 8,
    width: 2,
    height: 2,
    radius: 1,
    depth: 0.25,
  };
  const source = setPanelPockets(individual, [manual]);
  assert.deepEqual(
    connectionSources(source).map((s) => s.key),
    ['part:a', 'part:b', 'panel:manual'],
  );
  const keys = ['part:a', 'part:b'],
    plan = planConnection(source, keys, 'combined');
  assert.deepEqual(plan.issues, []);
  assert.deepEqual(plan.proposed, {
    id: 'combined',
    label: 'Connected group pocket',
    x: 9,
    y: 4,
    width: 8,
    height: 2,
    radius: 1,
    depth: 0.5,
    groupId: 'p1',
  });
  assert.ok(Math.abs(plan.addedArea - (12 - Math.PI)) < 1e-9);
  assert.ok(Math.abs(plan.grossVolume - (12 - Math.PI) / 2) < 1e-9);
  assert.deepEqual(plan.next.pockets, [manual, plan.proposed]);
  assert.equal(component(plan.next, 'a').recess, undefined);
  assert.equal(component(source, 'a').recess?.diameter, 2);
  assert.deepEqual(component(plan.next, 'c'), component(source, 'c'));
  assert.equal(mountingThickness(plan.next, component(plan.next, 'a')), 0.25);
  assert.deepEqual(await decodeShare(await encodeShare(plan.next)), plan.next);
  assert.throws(() => planConnection(source, ['part:a'], 'combined'), /two distinct/);
  assert.throws(() => planConnection(source, ['part:a', 'part:a'], 'combined'), /two distinct/);
  assert.throws(
    () => planConnection(source, ['part:a', 'missing'], 'combined'),
    /no longer exists/,
  );
  assert.throws(() => planConnection(source, keys, 'manual'), /identity/);
  assert.throws(
    () => planConnection(source, ['part:a', 'panel:manual'], 'combined'),
    /matching measured depths/,
  );
  assert.throws(() => planConnection(source, keys, 'combined', 1.1), /valid corner radius/);
  const ungrouped = normalizeDesign({ ...source, groups: [] });
  assert.equal(planConnection(ungrouped, keys, 'combined').proposed.groupId, undefined);
  const ownerMismatch = normalizeDesign({
    ...source,
    groups: [{ id: 'p1', label: 'Player 1', members: ['a'] }],
  });
  assert.throws(() => planConnection(ownerMismatch, keys, 'combined'), /same ownership/);
  const narrower = planConnection(source, keys, 'combined', 0.25);
  assert.ok(narrower.addedArea > plan.addedArea);
  const touching = normalizeDesign({
    ...source,
    parts: source.parts.map((p) => (p.id === 'b' ? { ...p, x: 8 } : p)),
  });
  assert.throws(() => planConnection(touching, keys, 'combined'), /overlap or touch/);
  const conflicts = normalizeDesign({
    ...source,
    parts: [...source.parts, createPart('button', 'extra', 9, 4)],
    groups: [{ id: 'p1', label: 'Player 1', members: ['a', 'b', 'extra'] }],
  });
  assert.match(planConnection(conflicts, keys, 'combined').issues.join(' '), /unselected opening/);
  const fastener = setMountingHoles(source, 'c', [
    { kind: 'blind', diameter: 0.25, offsetX: -16, offsetY: -4, depth: 0.25 },
  ]);
  const blocked = planConnection(fastener, keys, 'combined');
  assert.match(blocked.issues.join(' '), /mounting hole/);
  assert.deepEqual(component(blocked.next, 'c').mounts, component(fastener, 'c').mounts);
});
void test('manual connection keeps existing independent pockets and rejects clipped rounded corners', () => {
  const empty = normalizeDesign({ ...defaultDesign(), parts: [], groups: [] });
  const p: PanelPocket = {
    id: 'a',
    label: 'A',
    x: 4,
    y: 3,
    width: 2,
    height: 2,
    radius: 0,
    depth: 0.25,
  };
  const source = setPanelPockets(empty, [
    p,
    { ...p, id: 'b', x: 8, y: 7 },
    { ...p, id: 'c', x: 15 },
  ]);
  const plan = planConnection(source, ['panel:a', 'panel:b'], 'joined', 0);
  assert.deepEqual(plan.issues, []);
  assert.equal(plan.addedArea, 28);
  assert.equal(plan.grossVolume, 7);
  assert.equal(plan.next.pockets?.[0]?.id, 'c');
  assert.throws(
    () => planConnection(source, ['panel:a', 'panel:b'], 'joined', 1),
    /clip an original/,
  );
  const bad = setPanelPockets(empty, [
    { ...p, x: 0.5 },
    { ...p, id: 'b', x: 8, y: 7 },
  ]);
  assert.throws(() => planConnection(bad, ['panel:a', 'panel:b'], 'joined'), /Resolve conflicts/);
});

void test('offset recesses follow their controls and preserve exact containment and conflicts', async () => {
  const base = normalizeDesign({
    ...defaultDesign(),
    panel: { ...defaultDesign().panel, width: 36 },
    parts: [createPart('button', 'a', 6, 4), createPart('button', 'b', 12, 4)],
    groups: [{ id: 'p1', label: 'Player 1', members: ['a', 'b'] }],
  });
  const pocket = { diameter: 2.5, depth: 0.5, offset: { x: 0.375, y: -0.125 } };
  const d = setRecessPocket(base, 'a', pocket);
  assert.equal(d.version, 5);
  assert.deepEqual(recessCenter(component(d, 'a')), { x: 6.375, y: 3.875 });
  assert.deepEqual(component(d, 'a').recess, pocket);
  assert.deepEqual(recessProjection(d).warnings, []);
  assert.equal(mountingThickness(d, component(d, 'a')), 0.25);
  assert.deepEqual(await decodeShare(await encodeShare(d)), d);
  assert.throws(() => normalizeDesign({ ...d, version: 4 }), /version 5/);
  assert.throws(
    () => setRecessPocket(base, 'a', { ...pocket, offset: { x: 1, y: 0 } }),
    /fully contain/,
  );
  assert.throws(() => setRecessPocket(base, 'a', { ...pocket, offset: { x: 0, y: NaN } }));
  assert.throws(() =>
    normalizeDesign({
      ...d,
      parts: [{ ...component(d, 'a'), recess: { ...pocket, offset: { x: 0.1 } } }],
    }),
  );
  assert.throws(() =>
    normalizeDesign({
      ...d,
      parts: [
        { ...component(d, 'a'), recess: { ...pocket, offset: { x: 0.1, y: 0, extra: true } } },
      ],
    }),
  );
  assert.throws(() =>
    normalizeDesign({
      ...d,
      parts: [{ ...component(d, 'a'), recess: { ...pocket, extra: true } }],
    }),
  );
  const concentric = setRecessPocket(d, 'a', { diameter: 2.5, depth: 0.5, offset: { x: 0, y: 0 } });
  assert.deepEqual(component(concentric, 'a').recess, { diameter: 2.5, depth: 0.5 });
  assert.equal(concentric.version, 5);
  assert.equal(setRecessPocket(d, 'a', undefined).version, 5);
  const changed = normalizeDesign({
    ...d,
    parts: d.parts.map((p) => (p.id === 'b' ? { ...p, x: 8, y: 4 } : p)),
  });
  assert.match(recessProjection(changed).warnings.join(' '), /overlap or touch/);
  assert.equal(mountingThickness(changed, component(changed, 'a')), null);
  assert.deepEqual(
    recessProjection(setRecessPocket(changed, 'a', { diameter: 2.5, depth: 0.5 })).warnings,
    [],
  );
  const edge = normalizeDesign({
    ...d,
    parts: d.parts.map((p) => (p.id === 'a' ? { ...p, x: 35, y: 4 } : p)),
  });
  assert.match(recessProjection(edge).warnings.join(' '), /panel outline/);
  const mount = setMountingHoles(d, 'a', [
    { kind: 'through', diameter: 0.125, offsetX: 1.5, offsetY: 0 },
  ]);
  assert.match(mountingProjection(mount).warnings.join(' '), /recess.*overlap/);
  assert.equal(mount.version, 5);
  const panel = setPanelPockets(d, [
    {
      id: 'manual',
      label: 'Manual',
      x: 7.75,
      y: 3.875,
      width: 0.5,
      height: 0.5,
      radius: 0.25,
      depth: 0.25,
    },
  ]);
  assert.equal(panel.version, 5);
  assert.match(panelPocketProjection(panel).warnings.join(' '), /individual recess overlap/);
  assert.equal(
    setUndersideEnvelope(d, 'a', { width: 2, depth: 2, offsetX: 0, offsetY: 0, height: null })
      .version,
    5,
  );
  const moved = movePart(d, 'a', 7, 5);
  assert.deepEqual(recessCenter(component(moved, 'a')), { x: 7.375, y: 4.875 });
  const copy = duplicateGroup(d, 'p1', 'p2', 'Player 2', ['a2', 'b2'], 16, 0);
  assert.deepEqual(recessCenter(component(copy, 'a2')), { x: 22.375, y: 3.875 });
  assert.deepEqual(component(copy, 'a2').recess, pocket);
  assert.match(
    svgDocument(d, 'clearance'),
    /data-recess-pocket="a".*?<circle cx="6\.375" cy="3\.875"/,
  );
  assert.doesNotMatch(svgDocument(d, 'drill'), /data-recess-pocket/);
  const pair = setRecessPocket(d, 'b', {
    diameter: 2.5,
    depth: 0.5,
    offset: { x: -0.375, y: -0.125 },
  });
  assert.equal(required(connectionSources(pair)[0]).pocket.x, 6.375);
  const connected = planConnection(pair, ['part:a', 'part:b'], 'joined');
  assert.deepEqual(connected.issues, []);
  assert.equal(connected.next.version, 5);
  assert.equal(connected.proposed.x, 9);
});

void test('measured oriented plates remain independent hardware geometry', async () => {
  const base = normalizeDesign({
    ...defaultDesign(),
    panel: { ...defaultDesign().panel, width: 36 },
    parts: [createPart('stick', 'stick', 6, 6), createPart('button', 'b', 13, 6)],
    groups: [{ id: 'p1', label: 'Player 1', members: ['stick'] }],
  });
  const plate = { width: 4, depth: 2, offsetX: 0.25, offsetY: -0.5, angle: 90, thickness: null };
  const d = setMountingPlate(base, 'stick', plate);
  assert.equal(d.version, 6);
  assert.deepEqual(component(d, 'stick').plate, plate);
  assert.equal(component(d, 'stick').hole, component(base, 'stick').hole);
  const report = plateProjection(d),
    p = required(report.plates[0]);
  assert.equal(p.x, 6.25);
  assert.equal(p.y, 5.5);
  assert.ok(Math.abs(Math.max(...p.points.map((v) => v[0])) - 7.25) < 1e-9);
  assert.ok(Math.abs(Math.min(...p.points.map((v) => v[1])) - 3.5) < 1e-9);
  assert.deepEqual(report.warnings, []);
  assert.equal(mountingThickness(d, component(d, 'stick')), 0.75);
  assert.deepEqual(await decodeShare(await encodeShare(d)), d);
  assert.equal(setMountingPlate(d, 'stick', undefined).version, 6);
  assert.equal(component(setMountingPlate(d, 'stick', undefined), 'stick').plate, undefined);
  assert.throws(() => normalizeDesign({ ...d, version: 5 }), /version 6/);
  for (const invalid of [
    { ...plate, width: 0 },
    { ...plate, angle: 180 },
    { ...plate, offsetX: NaN },
    { ...plate, thickness: 0 },
    { ...plate, angle: -1 },
  ])
    assert.throws(() => setMountingPlate(base, 'stick', invalid));
  assert.throws(() =>
    normalizeDesign({
      ...d,
      parts: [{ ...component(d, 'stick'), plate: { ...plate, extra: true } }],
    }),
  );
  const own = setUndersideEnvelope(d, 'stick', {
    width: 3,
    depth: 3,
    offsetX: 0,
    offsetY: 0,
    height: null,
  });
  assert.deepEqual(plateProjection(own).warnings, []);
  const other = setMountingPlate(d, 'b', { ...plate, offsetX: -6.75, offsetY: -0.5 });
  assert.match(plateProjection(other).warnings.join(' '), /mounting plates overlap or touch/);
  const opening = normalizeDesign({
    ...d,
    parts: d.parts.map((p) => (p.id === 'b' ? { ...p, x: 7.5, y: 5.5 } : p)),
  });
  assert.match(plateProjection(opening).warnings.join(' '), /opening overlap or touch/);
  const envelope = setUndersideEnvelope(d, 'b', {
    width: 2,
    depth: 2,
    offsetX: -6,
    offsetY: 0,
    height: null,
  });
  assert.match(plateProjection(envelope).warnings.join(' '), /underside envelope overlap/);
  const edge = setMountingPlate(d, 'stick', { ...plate, offsetX: -5.5, angle: 45 });
  assert.match(plateProjection(edge).warnings.join(' '), /panel outline/);
  const copied = duplicateGroup(d, 'p1', 'p2', 'Player 2', ['copy'], 18, 0);
  assert.deepEqual(component(copied, 'copy').plate, plate);
  assert.equal(required(plateProjection(copied).plates[1]).x, 24.25);
  assert.equal(required(plateProjection(movePart(d, 'stick', 7, 7)).plates[0]).x, 7.25);
  assert.equal(
    setRecessPocket(d, 'b', { diameter: 2, depth: 0.25, offset: { x: 0.125, y: 0 } }).version,
    6,
  );
  assert.match(svgDocument(d, 'clearance'), /data-plate="stick".*?<polygon/);
  assert.doesNotMatch(svgDocument(d, 'drill'), /data-plate/);
  assert.doesNotMatch(svgDocument(d, 'layout'), /data-plate/);
});

void test('procedural bands preserve measured geometry, version boundaries and portable appearance', async () => {
  const original = defaultDesign();
  const preset = diagonalBands();
  const decorated = setPanelPattern(original, preset);
  assert.equal(decorated.version, 7);
  assert.deepEqual(decorated.panel, original.panel);
  assert.deepEqual(decorated.parts, original.parts);
  assert.deepEqual(decorated.groups, original.groups);
  assert.equal(original.panelPattern, undefined);
  assert.deepEqual(decorated.panelPattern, preset);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(decorated)) as unknown), decorated);
  const tile = required(panelPatternTile(decorated));
  assert.ok(Math.abs(tile.width - 20.6) < 1e-9);
  assert.deepEqual(
    tile.rects.map((r) => r.x),
    [0, 0, 3.1, 7.1],
  );
  assert.equal(tile.rects[0]?.color, '#2cba4f');
  assert.equal(tile.transform, 'rotate(41) translate(3.5 0)');
  const { background: initialBackground, ...withoutBackground } = preset;
  assert.equal(initialBackground, '#2cba4f');
  const wood = setPanelPattern(original, withoutBackground);
  assert.equal(required(panelPatternTile(wood)).rects[0]?.color, original.panel.color);
  assert.equal(wood.panelPattern?.background, undefined);
  assert.equal(
    setPanelPattern(original, { ...preset, background: '#ABCDEF' }).panelPattern?.background,
    '#abcdef',
  );
  const plain = setPanelPattern(decorated, undefined);
  assert.equal(plain.version, 7);
  assert.equal(plain.panelPattern, undefined);
  assert.equal(panelPatternTile(plain), undefined);
  assert.throws(() => artworkSvg(plain), /No panel artwork/);
  assert.equal(svgDocument(decorated, 'drill'), svgDocument(plain, 'drill'));
  assert.equal(svgDocument(decorated, 'clearance'), svgDocument(plain, 'clearance'));
  const layout = svgDocument(decorated),
    art = artworkSvg(decorated);
  assert.match(layout, /data-panel-artwork="bands"/);
  assert.match(art, /width="18in" height="12in"/);
  assert.match(art, /patternTransform="rotate\(41\) translate\(3\.5 0\)"/);
  assert.doesNotMatch(art, /data-part=|data-mount=|data-recess=/);
  assert.ok(layout.includes(required(/<defs>.*?<\/defs>/.exec(art)?.[0])));
  assert.deepEqual(await decodeShare(await encodeShare(decorated)), decorated);
  assert.deepEqual(resizePanel(decorated, 24, 14).panelPattern, preset);
  assert.deepEqual(movePart(decorated, 'b1', 12, 8).panelPattern, preset);
  const withPlate = setMountingPlate(decorated, 'stick', {
    width: 2,
    depth: 2,
    offsetX: 0,
    offsetY: 0,
    angle: 20,
    thickness: null,
  });
  assert.equal(withPlate.version, 7);
  assert.deepEqual(withPlate.panelPattern, preset);
  assert.ok(component(withPlate, 'stick').plate);
  for (const version of [1, 2, 3, 4, 5, 6])
    assert.throws(() => normalizeDesign({ ...decorated, version }), /version 7/);
  const first = required(preset.bands[0]);
  for (const value of [
    null,
    {},
    { ...preset, kind: 'remote' },
    { ...preset, extra: 'x' },
    { ...preset, background: 'url(https://example.com/)' },
    { ...preset, background: null },
    { ...preset, angle: 180 },
    { ...preset, offset: 61 },
    { ...preset, bands: [] },
    { ...preset, bands: Array(7).fill(first) },
    { ...preset, bands: [null] },
    { ...preset, bands: [{ ...first, extra: true }] },
    { ...preset, bands: [{ ...first, color: 'url(https://example.com/)' }] },
    { ...preset, bands: [{ ...first, width: 0 }] },
    { ...preset, bands: [{ ...first, gap: -1 }] },
    { ...preset, bands: [{ ...first, opacity: 1.01 }] },
    { ...preset, bands: [{ ...first, width: Infinity }] },
  ])
    assert.throws(() => normalizeDesign({ ...decorated, panelPattern: value }));
  const varied = setPanelPattern(decorated, {
    ...preset,
    angle: 0,
    offset: -5,
    bands: [{ color: '#ABCDEF', width: 0.125, gap: 0, opacity: 0 }],
  });
  assert.deepEqual(varied.panelPattern, {
    kind: 'bands',
    background: '#2cba4f',
    angle: 0,
    offset: -5,
    bands: [{ color: '#abcdef', width: 0.125, gap: 0, opacity: 0 }],
  });
});

void test('measured version-eight panel decals survive editing and portable rendering without modifying cuts', async () => {
  const base = normalizeDesign({ ...defaultDesign(), version: 8 });
  const decals = [
    {
      id: 'name',
      kind: 'text',
      text: 'Player One',
      align: 'center',
      x: 9,
      y: 10.5,
      size: 0.7,
      angle: 0,
      color: '#f2f0e9',
      opacity: 1,
    },
    {
      id: 'star',
      kind: 'shape',
      shape: 'star',
      x: 3,
      y: 3,
      size: 2,
      angle: 30,
      color: '#123abc',
      opacity: 0.5,
    },
  ];
  const design = normalizeDesign({ ...base, decals });
  assert.deepEqual(design, { ...base, decals });
  const layout = svgDocument(design);
  assert.match(layout, /data-panel-decals/);
  assert.match(layout, /clip-path="url\(#panel-decal-clip\)"/);
  assert.match(layout, /translate\(9 10.5\) rotate\(0\)/);
  assert.match(layout, /fill="#123abc" opacity="0.5"/);
  assert.doesNotMatch(layout, /<text[^>]*>Player One<\/text>/);
  assert.ok(layout.indexOf('data-panel-decals') < layout.indexOf('data-part='));
  const print = artworkSvg(design);
  assert.match(print, /width="18in" height="12in"/);
  assert.match(print, /data-panel-decals/);
  assert.doesNotMatch(print, /data-part=/);
  assert.equal(svgDocument(design, 'drill'), svgDocument(base, 'drill'));
  assert.equal(svgDocument(design, 'clearance'), svgDocument(base, 'clearance'));
  assert.deepEqual(resizePanel(design, 20, 14), {
    ...design,
    panel: { ...design.panel, width: 20, depth: 14 },
  });
  const patterned = setPanelPattern(design, diagonalBands());
  assert.equal(patterned.version, 8);
  assert.deepEqual(patterned.decals, decals);
  assert.deepEqual(await decodeShare(await encodeShare(patterned)), patterned);
  assert.ok(
    svgDocument(patterned).indexOf('data-panel-artwork') <
      svgDocument(patterned).indexOf('data-panel-decals'),
  );
  assert.deepEqual(normalizeDesign({ ...base, decals: [] }), base);
});

void test('panel decals fail closed on unsupported versions, glyphs, bounds, duplicate IDs and markup', () => {
  const base = normalizeDesign({ ...defaultDesign(), version: 8 });
  const text = {
    id: 'label',
    kind: 'text',
    text: 'A & B',
    align: 'left',
    x: 9,
    y: 10,
    size: 0.7,
    angle: 0,
    color: '#abcdef',
    opacity: 1,
  };
  const shape = {
    id: 'shape',
    kind: 'shape',
    shape: 'circle',
    x: 3,
    y: 3,
    size: 1,
    angle: 0,
    color: '#123456',
    opacity: 1,
  };
  assert.ok(normalizeDesign({ ...base, decals: [text, shape] }).decals);
  for (const version of [1, 2, 3, 4, 5, 6, 7])
    assert.throws(() => normalizeDesign({ ...base, version, decals: [text] }), /version 8/);
  for (const decals of [
    null,
    {},
    [null],
    [text, text],
    Array(13).fill(shape),
    [{ ...text, text: '' }],
    [{ ...text, text: ' ' }],
    [{ ...text, text: 'x'.repeat(33) }],
    [{ ...text, text: '😀' }],
    [{ ...text, text: '\u0000' }],
    [{ ...text, text: '<script>' }],
    [{ ...text, align: 'justify' }],
    [{ ...text, color: 'url(https://example.com/)' }],
    [{ ...text, x: Infinity }],
    [{ ...text, y: 101 }],
    [{ ...text, size: 0 }],
    [{ ...text, angle: 181 }],
    [{ ...text, opacity: -1 }],
    [{ ...text, svg: '<svg/>' }],
    [{ ...shape, shape: 'external' }],
    [{ ...shape, text: 'A' }],
  ])
    assert.throws(() => normalizeDesign({ ...base, decals }));
});

void test('decal glyph set and shape paths match the documented v8 schema and alignment', async () => {
  const { DECAL_SHAPES, DECAL_TEXT_CHARACTERS, decalPrimitive } =
    await import('../../.build/editor/decal-model.mjs');
  const { setPanelDecals } = await import('../../.build/editor/edit-model.mjs');
  const { readFile } = await import('node:fs/promises');
  const { record, array } = await import('../tooling-helpers.mts');
  const schema = record(
    JSON.parse(await readFile('public/design-v8.schema.json', 'utf8')) as unknown,
  );
  const schemaDecals = record(record(schema['properties'])['decals']);
  const choices = array(record(schemaDecals['items'])['oneOf']);
  const textSchema = record(record(record(choices[0])['properties'])['text']);
  const pattern = new RegExp(String(textSchema['pattern']));
  const base = defaultDesign();
  const common = {
    id: 'art',
    x: 9,
    y: 10,
    size: 0.7,
    angle: 0,
    color: '#abcdef',
    opacity: 1,
  } as const;
  assert.equal(DECAL_TEXT_CHARACTERS.length, 76);
  for (let code = 32; code < 127; code++) {
    const character = String.fromCharCode(code);
    const supported = DECAL_TEXT_CHARACTERS.includes(character);
    assert.equal(pattern.test('A' + character), supported, 'schema character ' + character);
    if (!supported) continue;
    const d = setPanelDecals(base, [
      { ...common, kind: 'text', text: 'A' + character, align: 'center' },
    ]);
    const art = decalPrimitive(required(d.decals?.[0]));
    assert.ok('path' in art && art.path.length > 0);
  }
  assert.equal(pattern.test('A\n'), false);
  assert.equal(pattern.test('   '), false);
  assert.equal(pattern.test('Player One😀'), false);
  const text = { ...common, kind: 'text', text: 'Ab', align: 'left' } as const;
  assert.match(decalPrimitive(text).transform, /translate\(0 -3\.5\)$/);
  assert.match(decalPrimitive({ ...text, align: 'right' }).transform, /translate\(-11 -3\.5\)$/);
  const upper = decalPrimitive({ ...text, text: 'A' }),
    lower = decalPrimitive({ ...text, text: 'a' });
  assert.ok('path' in upper && 'path' in lower);
  assert.notEqual(upper.path, lower.path);
  const shapePaths = new Set<string>();
  for (const shape of ['circle', 'square', 'heart', 'star', 'smile'] as const) {
    const d = setPanelDecals(base, [{ ...common, kind: 'shape', shape }]);
    const primitive = decalPrimitive(required(d.decals?.[0]));
    assert.ok('path' in primitive);
    shapePaths.add(primitive.path);
    assert.equal(setPanelDecals(d, []).version, 8);
    assert.equal(setPanelDecals(d, []).decals, undefined);
  }
  assert.equal(shapePaths.size, 5);
  assert.deepEqual(DECAL_SHAPES, ['circle', 'square', 'heart', 'star', 'smile']);
  assert.deepEqual(setPanelDecals(base, []), base);
});

void test('native emoji decals preserve complete sequences without changing deterministic art or machining', async () => {
  const { setPanelDecals } = await import('../../.build/editor/edit-model.mjs');
  const base = normalizeDesign({ ...defaultDesign(), version: 9 });
  const samples = [
    '😀',
    '❤️',
    '👩🏽‍💻',
    '🇺🇸',
    '1️⃣',
    '🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}',
  ];
  const decals = samples.map((emoji, i) => ({
    id: 'emoji-' + i,
    kind: 'emoji',
    emoji,
    x: 2 + i * 2,
    y: 10,
    size: 1,
    angle: 30,
    opacity: 0.6,
  }));
  const design = normalizeDesign({ ...base, decals });
  assert.deepEqual(design.decals, decals);
  const svg = svgDocument(design),
    print = artworkSvg(design);
  for (const emoji of samples) {
    assert.ok(svg.includes('>' + emoji + '</text>'));
    assert.ok(print.includes('>' + emoji + '</text>'));
  }
  assert.match(svg, /font-family="[^"]*Emoji/);
  assert.match(svg, /translate\(2 10\) rotate\(30\)/);
  assert.equal(svgDocument(design, 'drill'), svgDocument(base, 'drill'));
  assert.equal(svgDocument(design, 'clearance'), svgDocument(base, 'clearance'));
  assert.deepEqual(await decodeShare(await encodeShare(design)), design);
  assert.equal(setPanelDecals(defaultDesign(), required(design.decals)).version, 9);
  assert.equal(setPanelDecals(design, []).version, 9);
  assert.equal(setPanelPattern(design, diagonalBands()).version, 9);
  for (const version of [1, 2, 3, 4, 5, 6, 7, 8])
    assert.throws(
      () => normalizeDesign({ ...base, version, decals: [decals[0]] }),
      /version (8|9)/,
    );
  const one = required(decals[0]);
  for (const emoji of [
    '',
    'abc',
    '<svg/>',
    '😀\n',
    '😀😀',
    '1',
    '\u200d',
    '😀\u200d',
    '\uD800',
    '😀' + '\u200d😀'.repeat(20),
  ])
    assert.throws(() => normalizeDesign({ ...base, decals: [{ ...one, emoji }] }), /emoji/i);
  assert.throws(
    () => normalizeDesign({ ...base, decals: [{ ...one, color: '#ffffff' }] }),
    /decal field/i,
  );
});

void test('Unicode 17 picker catalog is complete, unique and compatible with the v9 emoji schema', async () => {
  const { isEmoji } = await import('../../.build/editor/decal-model.mjs');
  const { readFile } = await import('node:fs/promises');
  const { record, array } = await import('../tooling-helpers.mts');
  const catalog = record(JSON.parse(await readFile('vendor/emoji-17.0.json', 'utf8')) as unknown);
  assert.equal(catalog['version'], '17.0');
  const groups = array(catalog['groups']);
  assert.equal(groups.length, 9);
  const schema = record(
    JSON.parse(await readFile('public/design-v9.schema.json', 'utf8')) as unknown,
  );
  const variants = array(record(record(record(schema['properties'])['decals'])['items'])['oneOf']);
  const emoji = record(record(record(variants[2])['properties'])['emoji']);
  const syntax = new RegExp(String(emoji['pattern']), 'u');
  const values = new Set<string>();
  for (const raw of groups) {
    const group = record(raw);
    assert.equal(typeof group['name'], 'string');
    for (const item of array(group['entries'])) {
      const [value, name] = array(item);
      assert.ok(isEmoji(value));
      assert.equal(typeof name, 'string');
      assert.ok(syntax.test(value));
      assert.ok(!values.has(value), 'duplicate emoji sequence');
      values.add(value);
    }
  }
  assert.equal(values.size, 3944);
  for (const sample of ['🎮', '❤️', '👩🏽‍💻', '🇺🇸', '1️⃣']) assert.ok(values.has(sample));
});

void test('local artwork reference is bounded and portable without image bytes or machining changes', async () => {
  const base = normalizeDesign({ ...defaultDesign(), version: 10 });
  const panelImage = {
    id: 'a'.repeat(64),
    pixelWidth: 2400,
    pixelHeight: 1200,
    x: 9,
    y: 6,
    width: 18,
    angle: 10,
    opacity: 0.75,
  };
  const design = normalizeDesign({ ...base, panelImage });
  assert.deepEqual(design.panelImage, panelImage);
  assert.deepEqual(await decodeShare(await encodeShare(design)), design);
  assert.deepEqual(resizePanel(design, 20, 14).panelImage, panelImage);
  assert.equal(setPanelPattern(design, diagonalBands()).version, 10);
  const { setPanelDecals } = await import('../../.build/editor/edit-model.mjs');
  assert.equal(
    setPanelDecals(design, [
      { id: 'emoji', kind: 'emoji', emoji: '🎮', x: 1, y: 1, size: 1, angle: 0, opacity: 1 },
    ]).version,
    10,
  );
  assert.equal(svgDocument(design, 'drill'), svgDocument(base, 'drill'));
  assert.equal(svgDocument(design, 'clearance'), svgDocument(base, 'clearance'));
  assert.match(svgDocument(design), /data-panel-image-missing/);
  for (const version of [1, 2, 3, 4, 5, 6, 7, 8, 9])
    assert.throws(() => normalizeDesign({ ...base, version, panelImage }), /version 10/);
  for (const invalid of [
    null,
    {},
    { ...panelImage, id: 'url' },
    { ...panelImage, pixelWidth: 9000 },
    { ...panelImage, pixelHeight: 0 },
    { ...panelImage, pixelWidth: 4000, pixelHeight: 4000 },
    { ...panelImage, width: 0 },
    { ...panelImage, opacity: 2 },
    { ...panelImage, angle: 181 },
    { ...panelImage, x: Infinity },
    { ...panelImage, href: 'https://example.com/image.png' },
    { ...panelImage, bytes: 'abc' },
  ])
    assert.throws(() => normalizeDesign({ ...base, panelImage: invalid }));
});

void test('local still image headers reject malformed, animated and over-budget payloads', async () => {
  const { imageHeader } = await import('../../.build/editor/editor/image-assets.mjs');
  const { default: sharp } = await import('sharp');
  const original = () =>
    sharp({ create: { width: 80, height: 40, channels: 4, background: '#116633' } });
  const png = await original().png().toBuffer();
  const jpg = await original().jpeg().toBuffer();
  const webp = await original().webp().toBuffer();
  const lossless = await original().webp({ lossless: true }).toBuffer();
  for (const [bytes, type] of [
    [png, 'image/png'],
    [jpg, 'image/jpeg'],
    [webp, 'image/webp'],
    [lossless, 'image/webp'],
  ] as const)
    assert.deepEqual(imageHeader(bytes), { type, width: 80, height: 40 });
  const big = Buffer.from(png);
  big.writeUInt32BE(5000, 16);
  assert.throws(() => imageHeader(big), /4096/);
  const huge = Buffer.from(png);
  huge.writeUInt32BE(4000, 16);
  huge.writeUInt32BE(4000, 20);
  assert.throws(() => imageHeader(huge), /12 million/);
  const animated = Buffer.concat([
    png.subarray(0, 33),
    Buffer.from('000000086163544c000000020000000000000000', 'hex'),
    png.subarray(33),
  ]);
  assert.throws(() => imageHeader(animated));
  for (const bytes of [
    Buffer.from('<svg/>'),
    png.subarray(0, 30),
    jpg.subarray(0, 10),
    webp.subarray(0, 12),
    Buffer.concat([png, Buffer.from('extra')]),
  ])
    assert.throws(() => imageHeader(bytes));
  assert.throws(() => imageHeader(jpg, true));
  const metadata = Buffer.concat([
    png.subarray(0, 33),
    Buffer.from('00000004744558746100626300000000', 'hex'),
    png.subarray(33),
  ]);
  assert.throws(() => imageHeader(metadata, true), /metadata/);
});

void test('stored project ZIP reader checks CRC, bounds, manifest and exact editable design', async () => {
  const { storeZip } = await import('../../.build/editor/editor/archive.mjs');
  const { readStoredArchive, openProjectArchive } =
    await import('../../.build/editor/editor/archive-import.mjs');
  const encoder = new TextEncoder();
  const base = defaultDesign();
  const name = 'arcade-controller.json';
  const files = [{ name, role: 'Editable design' }];
  const entries = [
    { name, data: encoder.encode(JSON.stringify(base)) },
    {
      name: 'manifest.json',
      data: encoder.encode(JSON.stringify({ archiveVersion: 1, designVersion: 1, files })),
    },
  ];
  const zip = storeZip(entries),
    bytes = new Uint8Array(await zip.arrayBuffer());
  assert.deepEqual(await openProjectArchive(zip), base);
  assert.equal(readStoredArchive(bytes).size, 2);
  const tampered = bytes.slice();
  const i = 31 + name.length;
  tampered[i] = required(tampered[i]) ^ 1;
  assert.throws(() => readStoredArchive(tampered), /ZIP/);
  assert.throws(() => readStoredArchive(bytes.subarray(0, -1)), /ZIP/);
  const wrong = storeZip([
    required(entries[0]),
    {
      name: 'manifest.json',
      data: encoder.encode(JSON.stringify({ archiveVersion: 1, designVersion: 2, files })),
    },
  ]);
  await assert.rejects(() => openProjectArchive(wrong), /identity mismatch/);
  const hidden = storeZip([...entries, { name: 'extra.png', data: new Uint8Array([1]) }]);
  await assert.rejects(() => openProjectArchive(hidden), /unlisted/);
  const ref = {
    id: 'a'.repeat(64),
    pixelWidth: 80,
    pixelHeight: 40,
    x: 9,
    y: 6,
    width: 12,
    angle: 0,
    opacity: 1,
  };
  const d = normalizeDesign({ ...base, version: 10, panelImage: ref });
  const incomplete = storeZip([
    { name, data: encoder.encode(JSON.stringify(d)) },
    {
      name: 'manifest.json',
      data: encoder.encode(JSON.stringify({ archiveVersion: 1, designVersion: 10, files })),
    },
  ]);
  await assert.rejects(() => openProjectArchive(incomplete), /complete version-two/);
});

void test('console starters reuse measured stations and independently select artwork, legends and colors', async () => {
  const { createConsoleStarter, CONSOLE_ARRANGEMENTS } =
    await import('../../.build/editor/editor/console-presets.mjs');
  const cases = [
    ['xbox', 15, ['X', 'Y', 'RB', 'LB', 'A', 'B', 'RT', 'LT']],
    ['ps5', 16, ['Square', 'Triangle', 'R1', 'L1', 'Cross', 'Circle', 'R2', 'L2']],
    ['switch2', 18, ['Y', 'X', 'R', 'L', 'B', 'A', 'ZR', 'ZL']],
  ] as const;
  const arrangements = ['showcase', ...CONSOLE_ARRANGEMENTS.map((p) => p.id)];
  assert.deepEqual(arrangements, [
    'showcase',
    'straight',
    'curved',
    'six-plus-two',
    'sega-p1',
    'sega-p2',
    'hori-transition',
    'noir',
    'vewlix',
  ]);
  for (const [platform, count, roles] of cases) {
    for (const players of [1, 2] as const) {
      for (const arrangement of arrangements) {
        const options = {
          platform,
          players,
          arrangement,
          legends: true,
          colors: true,
          artwork: true,
        };
        const d = createConsoleStarter(options);
        assert.equal(d.panel.width, 17.5 * players);
        assert.equal(d.panel.depth, 11);
        assert.equal(d.parts.length, count * players);
        assert.equal(d.groups.length, players);
        assert.deepEqual(inspectDesign(d), []);
        assert.deepEqual(
          d.parts.filter((p) => p.kind === 'button').map((p) => p.label),
          Array.from({ length: players }, (_, i) =>
            roles.map((role) => 'P' + (i + 1) + ': ' + role),
          ).flat(),
        );
        const plain = createConsoleStarter({
          ...options,
          artwork: false,
          legends: false,
          colors: false,
        });
        assert.equal(plain.version, 1);
        assert.equal(plain.panelPattern, undefined);
        assert.ok(plain.parts.every((p) => p.legend === undefined));
        assert.deepEqual(
          plain.parts.map((p) => [p.id, p.x, p.y, p.diameter, p.hole]),
          d.parts.map((p) => [p.id, p.x, p.y, p.diameter, p.hole]),
        );
        assert.deepEqual(plain.groups, d.groups);
      }
    }
  }
  const options = {
    platform: 'xbox',
    players: 1,
    arrangement: 'showcase',
    legends: true,
    colors: true,
    artwork: false,
  } as const;
  const d = createConsoleStarter(options);
  assert.equal(component(d, 'p1-x').color, '#287cc6');
  assert.equal(component(d, 'p1-stick').x, 3.7352);
  assert.equal(component(d, 'p1-x').y, 6.7658);
  const geometryOnly = createConsoleStarter({ ...options, legends: false });
  assert.equal(component(geometryOnly, 'p1-x').color, '#287cc6');
  assert.equal(component(geometryOnly, 'p1-x').legend, undefined);
  assert.equal(component(geometryOnly, 'p1-x').label, 'Player 1: Action 1');
  const labelsOnly = createConsoleStarter({ ...options, colors: false });
  assert.equal(component(labelsOnly, 'p1-x').color, '#bd252b');
  assert.deepEqual(component(labelsOnly, 'p1-x').legend, { kind: 'text', text: 'X', ink: 'auto' });
  assert.throws(() => createConsoleStarter({ ...options, arrangement: 'mortal-kombat' }));
});

void test('mapping console action legends and colors preserves existing custom design identity, artwork and hardware', async () => {
  const { createConsoleStarter, applyConsoleGroup } =
    await import('../../.build/editor/editor/console-presets.mjs');
  const source = normalizeDesign({
    ...createConsoleStarter({
      platform: 'switch2',
      players: 2,
      arrangement: 'showcase',
      legends: true,
      colors: true,
      artwork: true,
    }),
    version: 10,
    panelImage: {
      id: 'a'.repeat(64),
      pixelWidth: 800,
      pixelHeight: 400,
      x: 17.5,
      y: 5.5,
      width: 35,
      angle: 0,
      opacity: 0.8,
    },
  });
  const options = {
    platform: 'ps5',
    arrangement: 'current',
    legends: true,
    colors: false,
  } as const;
  const mapped = applyConsoleGroup(source, 'p1', options);
  assert.deepEqual(groupImpact(source, mapped, 'p1'), { positions: 0, legends: 8, colors: 0 });
  assert.deepEqual(groupImpact(source, mapped, 'p2'), { positions: 0, legends: 0, colors: 0 });
  assert.deepEqual(component(mapped, 'p1-y').legend, { kind: 'icon', id: 'square', ink: 'auto' });
  assert.equal(component(mapped, 'p1-y').label, 'P1: Y');
  for (const p of source.parts) {
    const next = component(mapped, p.id);
    assert.deepEqual({ ...next, legend: p.legend }, { ...p, legend: p.legend });
    if (!p.id.startsWith('p1-') || p.kind !== 'button') assert.deepEqual(next, p);
  }
  assert.deepEqual({ ...mapped, parts: source.parts }, source);
  assert.deepEqual(applyConsoleGroup(source, 'p1', { ...options, legends: false }), source);
  const recolored = applyConsoleGroup(source, 'p1', { ...options, legends: false, colors: true });
  assert.equal(component(recolored, 'p1-y').color, '#f2f0e9');
  assert.deepEqual(component(recolored, 'p1-y').legend, component(source, 'p1-y').legend);
  const arranged = applyConsoleGroup(source, 'p1', {
    ...options,
    arrangement: 'straight',
    legends: false,
  });
  assert.equal(component(arranged, 'p1-y').y, component(arranged, 'p1-x').y);
  assert.deepEqual(component(arranged, 'p2-y'), component(source, 'p2-y'));
  assert.deepEqual(component(arranged, 'p1-stick'), component(source, 'p1-stick'));
  assert.deepEqual({ ...arranged, parts: source.parts }, source);
  assert.throws(() => applyConsoleGroup(defaultDesign(), 'missing', options), /Unknown group/);
  const short = createGroup(defaultDesign(), 'actions', 'Actions', ['b1', 'b2']);
  assert.throws(() => applyConsoleGroup(short, 'actions', options), /eight action/);
});

void test('precise numeric movement retains unchanged axes and entered measurements', () => {
  const d = normalizeDesign({
    ...defaultDesign(),
    parts: defaultDesign().parts.map((p) =>
      p.id === 'coin' ? { ...p, x: 7.951234, y: 2.234567 } : p,
    ),
  });
  const moved = movePart(d, 'coin', 8.123456, 2.234567, 0, true);
  assert.equal(component(moved, 'coin').x, 8.123456);
  assert.equal(component(moved, 'coin').y, 2.234567);
  const constrained = movePart(d, 'coin', 0.2, 2.234567, 0, true);
  assert.equal(component(constrained, 'coin').x, 0.66);
  assert.equal(component(constrained, 'coin').y, 2.234567);
  assert.deepEqual(
    constrained.parts.filter((p) => p.id !== 'coin'),
    d.parts.filter((p) => p.id !== 'coin'),
  );
});

void test('planning allowances are opt-in, versioned and never alter physical geometry', async () => {
  const base = defaultDesign();
  const clearances = { surfaceGap: 0.125, surfaceEdge: null, undersideGap: 0, undersideEdge: 0.25 };
  const d = normalizeDesign({ ...base, version: 11, clearances });
  assert.deepEqual(d.clearances, clearances);
  assert.deepEqual(d.parts, base.parts);
  assert.deepEqual(d.panel, base.panel);
  assert.throws(() => normalizeDesign({ ...base, clearances }), /version 11/);
  for (const v of [
    null,
    [],
    {},
    { ...clearances, surfaceGap: -1 },
    { ...clearances, surfaceGap: Infinity },
    { ...clearances, undersideGap: '1' },
    { ...clearances, extra: 1 },
  ])
    assert.throws(() => normalizeDesign({ ...base, version: 11, clearances: v }));
  assert.equal(
    normalizeDesign({
      ...base,
      version: 11,
      clearances: { surfaceGap: null, surfaceEdge: null, undersideGap: null, undersideEdge: null },
    }).clearances,
    undefined,
  );
  const { setPlanningClearances } =
    await import('../../.build/editor/hardware/planning-clearances.mjs');
  assert.deepEqual(setPlanningClearances(base, clearances), d);
  const removed = setPlanningClearances(d, undefined);
  assert.deepEqual(removed, { ...base, version: 11 });
  const { encodeShare, decodeShare } = await import('../../.build/editor/editor/share-codec.mjs');
  assert.deepEqual(await decodeShare(await encodeShare(d)), d);
  const image = {
    id: 'a'.repeat(64),
    pixelWidth: 80,
    pixelHeight: 40,
    x: 9,
    y: 6,
    width: 12,
    angle: 0,
    opacity: 1,
  };
  const { setPanelImage } = await import('../../.build/editor/edit-model.mjs');
  assert.equal(setPanelImage(d, image).version, 11);
  assert.deepEqual(setPanelImage(d, image).clearances, clearances);
});

void test('clearance checks use measured separation, rounded edges and explicit unknowns', async () => {
  const { clearanceReport } = await import('../../.build/editor/hardware/planning-clearances.mjs');
  const base = defaultDesign();
  const a = {
    ...createPart('button', 'a', 1.2, 1.2, 'Alpha'),
    underside: { width: 1, depth: 1, offsetX: 0, offsetY: 0, height: null },
  };
  const b = {
    ...createPart('button', 'b', 2.6, 1.2, 'Beta'),
    underside: { width: 1, depth: 1, offsetX: 0, offsetY: 0, height: 1 },
  };
  const d = normalizeDesign({
    ...base,
    version: 11,
    panel: { ...base.panel, radius: 2 },
    parts: [a, b],
    groups: [{ id: 'g', label: 'Group', members: ['a', 'b'] }],
    clearances: { surfaceGap: 0.1, surfaceEdge: 0.25, undersideGap: 0.5, undersideEdge: null },
  });
  assert.deepEqual(inspectDesign(d), []);
  const report = clearanceReport(d, 'in');
  assert.equal(report.count, 3);
  assert.match(report.warnings.join(' '), /Alpha \/ Beta surface gap: 0\.08 in/);
  assert.match(report.warnings.join(' '), /Alpha surface edge: 0\.2086 in/);
  assert.match(
    report.warnings.join(' '),
    /Alpha footprint \/ Beta footprint underside gap: 0\.4 in/,
  );
  assert.match(report.summary, /1 footprint height unknown/);
  assert.match(clearanceReport(d, 'mm').warnings.join(' '), /2\.032 mm/);
  const touch = normalizeDesign({
    ...d,
    parts: [
      { ...a, x: 4, y: 4 },
      { ...b, x: 5.32, y: 4 },
    ],
    clearances: { surfaceGap: 0, surfaceEdge: null, undersideGap: null, undersideEdge: null },
  });
  assert.equal(clearanceReport(touch).count, 1);
  assert.equal(
    clearanceReport({
      ...touch,
      parts: [
        { ...a, x: 4, y: 4 },
        { ...b, x: 5.33, y: 4 },
      ],
    }).count,
    0,
  );
  assert.equal(
    clearanceReport({
      ...touch,
      parts: [
        { ...a, x: 4, y: 4 },
        { ...b, x: 5.1, y: 4 },
      ],
    }).count,
    1,
  );
  assert.equal(clearanceReport(base).count, 0);
  const spinner = createPart('spinner', 's', 8, 5, 'Spinner');
  const missing = clearanceReport({ ...d, parts: [spinner], groups: [] });
  assert.match(missing.summary, /1 opening unknown/);
  assert.match(missing.summary, /1 footprint unknown/);
  assert.deepEqual(d.parts, [a, b]);
});

void test('measured rotated plate clearance uses actual polygons and skips same-control overlap', async () => {
  const { clearanceReport } = await import('../../.build/editor/hardware/planning-clearances.mjs');
  const base = defaultDesign();
  const a = {
    ...createPart('button', 'a', 2, 4, 'Alpha'),
    plate: { width: 2, depth: 2, offsetX: 0, offsetY: 0, angle: 45, thickness: null },
    underside: { width: 1, depth: 1, offsetX: 0, offsetY: 0, height: 1 },
  };
  const b = {
    ...createPart('button', 'b', 4.2, 4, 'Beta'),
    underside: { width: 1, depth: 1, offsetX: 0, offsetY: 0, height: 1 },
  };
  const d = normalizeDesign({
    ...base,
    version: 11,
    parts: [a, b],
    clearances: { surfaceGap: null, surfaceEdge: null, undersideGap: 0.3, undersideEdge: null },
  });
  const report = clearanceReport(d);
  assert.equal(report.count, 1);
  assert.match(
    report.warnings.join(' '),
    /Alpha plate \/ Beta footprint underside gap: 0\.2858 in/,
  );
  assert.equal(
    clearanceReport({ ...d, clearances: { ...required(d.clearances), undersideGap: 0.28 } }).count,
    0,
  );
  assert.equal(clearanceReport({ ...d, parts: [a] }).count, 0);
  const contained = { ...b, x: 2, y: 4 };
  assert.equal(clearanceReport({ ...d, parts: [a, contained] }).count, 2);
});

void test('Noir direct-slant reference supports six and eight measured action positions', () => {
  const spacing = layoutDefaultSpacing('noir', 1.32);
  const expected = [
    [0, 18],
    [31.25, 0],
    [66.25, 9],
    [101.25, 18],
    [0, 54],
    [31.25, 36],
    [66.25, 45],
    [101.25, 54],
  ];
  const points = groupLayoutSlots('noir', 8, ...spacing);
  for (const [i, p] of points.entries())
    for (const [axis, v] of p.entries())
      assert.ok(Math.abs(v * 25.4 - required(required(expected[i])[axis])) < 1e-8);
  assert.equal(groupLayoutSlots('noir', 6, ...spacing).length, 6);
  assert.equal(supportsGroupLayout('noir', 7), false);
  assert.throws(() => groupLayoutSlots('noir', 7, ...spacing), /6 or 8/);
  assert.equal(
    required(required(GROUP_LAYOUTS['noir']).reference).url,
    'https://www.slagcoin.com/joystick/layout/slant36_m.png',
  );
});

void test('leverless starters keep directions independent of six or eight action positions and console remapping', async () => {
  const { createLeverlessStarter, leverlessArrangements, applyConsoleGroup } =
    await import('../../.build/editor/editor/console-presets.mjs');
  for (const players of [1, 2] as const)
    for (const count of [6, 8] as const) {
      const choices = leverlessArrangements(count);
      assert.ok(choices.some((c) => c.id === 'noir'));
      assert.ok(choices.some((c) => c.id === 'curved'));
      for (const arrangement of ['compact', ...choices.map((c) => c.id)]) {
        const d = createLeverlessStarter({ players, count, arrangement });
        assert.equal(d.panel.width, 16 * players);
        assert.equal(d.panel.depth, 9);
        assert.equal(d.parts.length, players * (count + 6));
        assert.equal(d.groups.length, players * 2);
        assert.deepEqual(inspectDesign(d), [], players + ' ' + count + ' ' + arrangement);
        assert.ok(d.parts.every((p) => p.kind !== 'stick'));
        for (let n = 1; n <= players; n++) {
          const prefix = 'p' + n;
          const directionGroup = required(d.groups.find((g) => g.id === prefix + '-directions'));
          assert.deepEqual(
            directionGroup.members,
            ['left', 'down', 'right', 'up'].map((r) => prefix + '-' + r),
          );
          const [left, down, right, up] = ['left', 'down', 'right', 'up'].map((r) =>
            component(d, prefix + '-' + r),
          );
          assert.ok(required(left).x < required(down).x && required(down).x < required(right).x);
          assert.ok(required(up).y > required(right).y);
          for (const role of ['left', 'down', 'right', 'up']) {
            const p = component(d, prefix + '-' + role);
            assert.deepEqual(p.legend, { kind: 'icon', id: role, ink: 'auto' });
            assert.ok(Math.abs(required(p.hole) * 25.4 - (role === 'up' ? 30 : 24)) < 1e-8);
          }
          const group = required(d.groups.find((g) => g.id === prefix + '-actions'));
          assert.equal(group.members.length, count);
          if (count === 8) {
            const mapped = applyConsoleGroup(d, group.id, {
              platform: 'ps5',
              arrangement: 'current',
              legends: true,
              colors: false,
            });
            for (const p of d.parts.filter((p) => !group.members.includes(p.id)))
              assert.deepEqual(component(mapped, p.id), p);
            assert.deepEqual(mapped.groups, d.groups);
            assert.deepEqual(component(mapped, prefix + '-action-1').legend, {
              kind: 'icon',
              id: 'square',
              ink: 'auto',
            });
          }
        }
        assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d)) as unknown), d);
        assert.deepEqual(await decodeShare(await encodeShare(d)), d);
      }
    }
  assert.throws(() =>
    createLeverlessStarter({ players: 1, count: 8, arrangement: 'street-fighter' }),
  );
});

void test('selection translation and explicit membership transfer preserve complete measured groups', async () => {
  const { moveSelection } = await import('../../.build/editor/model.mjs');
  const { groupSelection } = await import('../../.build/editor/edit-model.mjs');
  const base = defaultDesign();
  const d = normalizeDesign({
    ...base,
    version: 4,
    groups: [
      { id: 'a', label: 'First', members: ['b1', 'b2'] },
      { id: 'b', label: 'Second', members: ['coin'] },
    ],
    pockets: [
      {
        id: 'p',
        label: 'Pocket',
        groupId: 'a',
        x: 10.2,
        y: 5.3,
        width: 3.3,
        height: 1.8,
        radius: 0.1,
        depth: 0.2,
      },
    ],
  });
  const before = structuredClone(d);
  assert.throws(() => moveSelection(d, ['b1', 'coin'], 'b1', 12, 5), /whole named group/);
  assert.throws(() => moveSelection(d, ['missing'], 'missing', 12, 5), /Invalid selection/);
  assert.throws(() => moveSelection(d, ['b1', 'b2'], 'b1', Infinity, 5), /Invalid position/);
  const next = moveSelection(d, ['b1', 'b2', 'coin'], 'b1', 60, 5.45);
  const dx = component(next, 'b1').x - component(d, 'b1').x;
  assert.ok(dx > 0 && dx < 60);
  for (const id of ['b2', 'coin'])
    assert.ok(Math.abs(component(next, id).x - component(d, id).x - dx) < 1e-8);
  assert.ok(Math.abs(required(next.pockets?.[0]).x - required(d.pockets?.[0]).x - dx) < 1e-8);
  assert.deepEqual(next.groups, d.groups);
  assert.deepEqual(component(next, 'b3'), component(d, 'b3'));
  assert.throws(() => groupSelection(d, ['b1', 'b2'], 'b', '', false), /Confirm/);
  assert.throws(() => groupSelection(d, ['missing'], 'b', '', true), /Invalid selection/);
  assert.throws(() => groupSelection(d, ['b1', 'b1'], 'b', '', true), /Invalid selection/);
  const transferred = groupSelection(d, ['b1', 'b2'], 'b', '', true);
  assert.deepEqual(transferred.groups, [
    { id: 'a', label: 'First', members: [] },
    { id: 'b', label: 'Second', members: ['coin', 'b1', 'b2'] },
  ]);
  assert.deepEqual(transferred.pockets, d.pockets);
  assert.deepEqual(transferred.parts, d.parts);
  const created = groupSelection(d, ['b3', 'b4'], 'new', 'Pair', false);
  assert.deepEqual(created.groups.at(-1), { id: 'new', label: 'Pair', members: ['b3', 'b4'] });
  assert.deepEqual(d, before);
});

void test('quarter turn rotates asymmetric measured features and owned pocket centers exactly', async () => {
  const { transformSelection, transformBlockers } =
    await import('../../.build/editor/editor/transform-model.mjs');
  const a = {
    ...createPart('button', 'a', 6, 5, 'Alpha'),
    legend: { kind: 'text', text: 'L', ink: 'auto' } as const,
    underside: { width: 2, depth: 1, offsetX: 0.25, offsetY: -0.5, height: null },
    recess: { diameter: 2, depth: 0.2, offset: { x: 0.25, y: 0 } },
    mounts: [
      {
        kind: 'through',
        diameter: 0.2,
        offsetX: -1.5,
        offsetY: 0.5,
        slot: { length: 0.5, angle: 30 },
      },
    ] as const,
    plate: { width: 2.5, depth: 1.5, offsetX: 0.5, offsetY: -0.25, angle: 35, thickness: 0.1 },
  };
  const b = createPart('button', 'b', 10, 7, 'Beta');
  const d = normalizeDesign({
    ...defaultDesign(),
    version: 6,
    panel: { ...defaultDesign().panel, width: 24, depth: 20 },
    parts: [a, b, createPart('button', 'c', 18, 5)],
    groups: [
      { id: 'a-group', label: 'First', members: ['a'] },
      { id: 'b-group', label: 'Second', members: ['b'] },
    ],
    pockets: [
      {
        id: 'p',
        label: 'Beta pocket',
        groupId: 'b-group',
        x: 10.25,
        y: 7,
        width: 3,
        height: 2,
        radius: 0.25,
        depth: 0.2,
      },
    ],
  });
  const before = structuredClone(d);
  const next = transformSelection(d, ['a', 'b'], 'rotate90');
  assert.equal(component(next, 'a').x, 9);
  assert.equal(component(next, 'a').y, 4);
  assert.deepEqual(component(next, 'a').underside, {
    width: 1,
    depth: 2,
    offsetX: 0.5,
    offsetY: 0.25,
    height: null,
  });
  assert.deepEqual(component(next, 'a').recess, {
    diameter: 2,
    depth: 0.2,
    offset: { x: 0, y: 0.25 },
  });
  assert.deepEqual(component(next, 'a').mounts, [
    {
      kind: 'through',
      diameter: 0.2,
      offsetX: -0.5,
      offsetY: -1.5,
      slot: { length: 0.5, angle: 120 },
    },
  ]);
  assert.deepEqual(component(next, 'a').plate, {
    width: 2.5,
    depth: 1.5,
    offsetX: 0.25,
    offsetY: 0.5,
    angle: 125,
    thickness: 0.1,
  });
  assert.deepEqual(component(next, 'a').legend, a.legend);
  assert.deepEqual(component(next, 'b'), { ...b, x: 7, y: 8 });
  assert.deepEqual(next.pockets, [
    {
      id: 'p',
      label: 'Beta pocket',
      groupId: 'b-group',
      x: 7,
      y: 8.25,
      width: 2,
      height: 3,
      radius: 0.25,
      depth: 0.2,
    },
  ]);
  assert.deepEqual(component(next, 'c'), component(d, 'c'));
  assert.deepEqual(next.groups, d.groups);
  assert.deepEqual(transformBlockers(d, next), []);
  const mount = required(projectedMounts(next)[0]);
  assert.equal(mount.x, 8.5);
  assert.equal(mount.y, 2.5);
  assert.match(svgDocument(next, 'drill'), /data-part="a"[^]*?<circle cx="9" cy="4"/);
  assert.ok(svgDocument(next, 'drill').includes(required(mountingPath(mount))));
  assert.deepEqual(
    transformSelection(transformSelection(d, ['a', 'b'], 'rotate180'), ['a', 'b'], 'rotate180'),
    d,
  );
  const mirroredY = transformSelection(d, ['a', 'b'], 'mirrorY');
  assert.equal(component(mirroredY, 'a').y, 7);
  assert.equal(component(mirroredY, 'a').mounts?.[0]?.slot?.angle, 150);
  assert.deepEqual(transformSelection(mirroredY, ['a', 'b'], 'mirrorY'), d);

  assert.deepEqual(d, before);
  const mirrored = transformSelection(d, ['a', 'b'], 'mirrorX');
  assert.equal(component(mirrored, 'a').x, 10);
  assert.deepEqual(component(mirrored, 'a').mounts, [
    {
      kind: 'through',
      diameter: 0.2,
      offsetX: 1.5,
      offsetY: 0.5,
      slot: { length: 0.5, angle: 150 },
    },
  ]);
  assert.equal(component(mirrored, 'a').plate?.angle, 145);
  assert.deepEqual(component(mirrored, 'a').legend, a.legend);
  assert.deepEqual(transformSelection(next, ['a', 'b'], 'rotate270'), d);
  assert.deepEqual(transformSelection(mirrored, ['a', 'b'], 'mirrorX'), d);
  assert.throws(
    () =>
      transformSelection(
        {
          ...d,
          groups: [
            { id: 'a-group', label: 'First', members: ['a', 'b'] },
            { id: 'b-group', label: 'Second', members: [] },
          ],
        },
        ['a'],
        'rotate90',
      ),
    /whole named group/,
  );
});

void test('alignment and distribution translate complete groups as rigid units and report unsafe proposals', async () => {
  const { transformSelection, transformBlockers } =
    await import('../../.build/editor/editor/transform-model.mjs');
  const d = normalizeDesign({
    ...defaultDesign(),
    version: 4,
    panel: { ...defaultDesign().panel, width: 30, depth: 20 },
    parts: [
      createPart('button', 'a', 4, 4),
      createPart('button', 'b', 6, 6),
      createPart('button', 'c', 12, 10),
      createPart('button', 'd', 24, 13),
    ],
    groups: [{ id: 'g', label: 'Pair', members: ['a', 'b'] }],
    pockets: [
      {
        id: 'p',
        label: 'Pair pocket',
        groupId: 'g',
        x: 5,
        y: 5,
        width: 4,
        height: 4,
        radius: 0.25,
        depth: 0.2,
      },
    ],
  });
  const ids = ['a', 'b', 'c', 'd'];
  const aligned = transformSelection(d, ids, 'alignY');
  assert.equal(component(aligned, 'a').y, 8);
  assert.equal(component(aligned, 'b').y, 10);
  assert.equal(component(aligned, 'c').y, 9);
  assert.equal(component(aligned, 'd').y, 9);
  assert.equal(aligned.pockets?.[0]?.y, 9);
  const spaced = transformSelection(d, ids, 'distributeX');
  assert.equal(component(spaced, 'a').x, 4);
  assert.equal(component(spaced, 'b').x, 6);
  assert.equal(component(spaced, 'c').x, 14.5);
  assert.equal(component(spaced, 'd').x, 24);
  assert.deepEqual(transformBlockers(d, spaced), []);
  const alignedX = transformSelection(d, ids, 'alignX');
  assert.equal(component(alignedX, 'a').x, 13.5);
  assert.equal(component(alignedX, 'b').x, 15.5);
  assert.equal(component(alignedX, 'c').x, 14.5);
  assert.equal(component(alignedX, 'd').x, 14.5);
  const spacedY = transformSelection(d, ids, 'distributeY');
  assert.equal(component(spacedY, 'c').y, 9);
  assert.equal(component(spacedY, 'a').y, 4);
  assert.equal(component(spacedY, 'd').y, 13);
  assert.deepEqual(transformBlockers(d, spacedY), []);
  assert.throws(() => transformSelection(d, [], 'rotate90'), /Invalid selection/);
  assert.throws(() => transformSelection(d, ['missing'], 'rotate90'), /Invalid selection/);

  assert.throws(() => transformSelection(d, ['a', 'c'], 'alignY'), /whole named group/);
  assert.throws(() => transformSelection(d, ['a', 'b', 'c'], 'distributeX'), /three/);
  const bad = transformSelection(d, ['a', 'b', 'd'], 'rotate90');
  assert.ok(transformBlockers(d, bad).some((w) => /panel edge|outline/.test(w)));
  const detached = normalizeDesign({
    ...d,
    pockets: [{ ...required(d.pockets?.[0]), groupId: undefined }],
  });
  assert.throws(() => transformSelection(detached, ids, 'alignY'), /unowned pocket/);
});

void test('Rectangular X keeps independent spans, centered Block and an optional editable Run', () => {
  const id = 'rectangular-x';
  const corners = [
    [0, 0],
    [3, 0],
    [1.5, 1.25],
    [0, 2.5],
    [3, 2.5],
  ];
  assert.deepEqual(layoutDefaultSpacing(id, 1.3), [3, 2.5]);
  assert.deepEqual(groupLayoutSlots(id, 5, 3, 2.5), corners);
  assert.deepEqual(groupLayoutSlots(id, 6, 3, 2.5), [...corners, [-1.5, 3.75]]);
  assert.throws(() => groupLayoutSlots(id, 7, 3, 2.5), /5 or 6/);
  const source = createGroup(defaultDesign(), 'x', 'X', [
    'b1',
    'b2',
    'b3',
    'b4',
    'b5',
    'b6',
    'coin',
    'stick',
  ]);
  const before = structuredClone(source);
  const a = applyGroupLayout(source, 'x', id, 3, 2.5, { run: [-2, 4] });
  const b = applyGroupLayout(source, 'x', id, 3, 3, { run: [-2, 4] });
  assert.deepEqual(
    a.parts.map((p) => p.x),
    b.parts.map((p) => p.x),
  );
  for (const d of [a, b]) {
    const first = component(d, 'b1'),
      run = component(d, 'b6');
    assert.ok(Math.abs(run.x - first.x + 2) < 1e-8);
    assert.ok(Math.abs(run.y - first.y - 4) < 1e-8);
    assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d)) as unknown), d);
    for (const p of d.parts) {
      const old = component(source, p.id);
      assert.deepEqual(p.kind === 'button' ? { ...p, x: old.x, y: old.y } : p, old);
    }
  }
  assert.throws(() => applyGroupLayout(source, 'x', id, 3, 2.5, { run: [0, 0] }), /overlap/);
  assert.throws(() => applyGroupLayout(source, 'x', id, 3, 2.5, { run: [-24, 4] }), /does not fit/);
  assert.throws(() => applyGroupLayout(source, 'x', id, 3, 2.5, { run: [NaN, 4] }), /Run X/);
  assert.throws(() => applyGroupLayout(source, 'x', id, 3, 2.5, { run: [0, Infinity] }), /Run Y/);
  assert.deepEqual(source, before);
});

void test('Four-button row keeps the first gap and drop independent of the trailing pitch', () => {
  const id = 'four-row';
  assert.deepEqual(layoutDefaultSpacing(id, 1.32), [1.5, 1.25]);
  const slots = [
    [0, 1],
    [1.125, 0],
    [2.625, 0],
    [4.125, 0],
  ];
  assert.deepEqual(groupLayoutSlots(id, 4, 1.5, 1, { firstGap: 1.125 }), slots);
  assert.deepEqual(groupLayoutSlots(id, 4, 1.5, 0), [
    [0, 0],
    [1.5, 0],
    [3, 0],
    [4.5, 0],
  ]);
  assert.deepEqual(groupLayoutSlots('straight', 4, 1.5, 1), [
    [0, 0],
    [1.5, 0],
    [0, 1],
    [1.5, 1],
  ]);
  assert.throws(() => groupLayoutSlots('straight', 4, 1.5, 0), /vertical/);
  assert.throws(() => groupLayoutSlots(id, 5, 1.5, 1), /4 action/);
  assert.throws(() => groupLayoutSlots(id, 4, 1.5, -1), /vertical/);
  assert.throws(() => groupLayoutSlots(id, 4, 1.5, 1, { firstGap: NaN }), /first gap/);
  const design = createGroup(defaultDesign(), 'row', 'Row', [
    'b4',
    'b2',
    'b3',
    'b1',
    'stick',
    'coin',
    'start',
  ]);
  const before = structuredClone(design);
  const result = applyGroupLayout(design, 'row', id, 1.5, 1, { firstGap: 1.125 });
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(result)) as unknown), result);
  assert.deepEqual(result.groups, design.groups);
  const first = component(result, 'b1'),
    second = component(result, 'b2');
  for (const [i, slot] of slots.entries()) {
    const p = component(result, 'b' + (i + 1));
    assert.ok(Math.abs(p.x - first.x - required(slot[0])) < 1e-8);
    assert.ok(Math.abs(p.y - second.y - required(slot[1])) < 1e-8);
    assert.deepEqual({ ...component(design, p.id), x: p.x, y: p.y }, p);
  }
  for (const other of ['stick', 'coin', 'start', 'b5', 'b6'])
    assert.deepEqual(component(result, other), component(design, other));
  assert.throws(() => applyGroupLayout(design, 'row', id, 1.5, 0, { firstGap: 1.125 }), /overlap/);
  assert.throws(() => applyGroupLayout(design, 'row', id, 12, 1), /does not fit/);
  assert.deepEqual(design, before);
});

void test('Six plus two reuses a straight core and places outer and thumb centers independently', async () => {
  const id = 'six-plus-two';
  const slots = groupLayoutSlots(id, 8, 1.5, 1.5);
  assert.deepEqual(slots, [
    [0, 0],
    [1.5, 0],
    [3, 0],
    [0, 1.5],
    [1.5, 1.5],
    [3, 1.5],
    [4.5, 0.75],
    [-0.5, 3],
  ]);
  assert.deepEqual(groupLayoutSlots(id, 8, 1.5, 1.5, { outer: [5, 1] }), [
    ...slots.slice(0, 6),
    [5, 1],
    slots[7],
  ]);
  assert.deepEqual(groupLayoutSlots(id, 8, 1.5, 1.5, { thumb: [-1, 3.25] }), [
    ...slots.slice(0, 7),
    [-1, 3.25],
  ]);
  assert.throws(() => groupLayoutSlots(id, 7, 1.5, 1.5), /8 action/);
  assert.throws(() => groupLayoutSlots(id, 8, 1.5, 1.5, { thumb: [0, NaN] }), /extra Y/);
  const { createConsoleStarter, createLeverlessStarter } =
    await import('../../.build/editor/editor/console-presets.mjs');
  for (const original of [
    createConsoleStarter({
      platform: 'xbox',
      players: 1,
      arrangement: 'straight',
      legends: true,
      colors: true,
      artwork: false,
    }),
    createLeverlessStarter({ players: 1, count: 8, arrangement: 'straight' }),
  ]) {
    const group = required(
      original.groups.find(
        (g) => g.members.filter((k) => component(original, k).kind === 'button').length === 8,
      ),
    );
    const buttons = original.parts.filter(
      (b) => group.members.includes(b.id) && b.kind === 'button',
    );
    required(buttons[6]).diameter = 1.45;
    required(buttons[7]).diameter = 1.55;
    const before = structuredClone(original);
    const d = applyGroupLayout(original, group.id, id, 1.5, 1.5);
    const first = component(d, required(buttons[0]).id);
    for (const [i, b] of buttons.entries()) {
      const placed = component(d, b.id),
        [x, y] = required(slots[i]);
      assert.ok(Math.abs(placed.x - first.x - x) < 1e-7);
      assert.ok(Math.abs(placed.y - first.y - y) < 1e-7);
      assert.deepEqual({ ...placed, x: b.x, y: b.y }, b);
    }
    for (const b of original.parts.filter((b) => !buttons.includes(b)))
      assert.deepEqual(component(d, b.id), b);
    assert.deepEqual(d.groups, original.groups);
    assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d)) as unknown), d);
    assert.throws(
      () => applyGroupLayout(original, group.id, id, 1.5, 1.5, { outer: [3, 0] }),
      /overlap/,
    );
    assert.throws(
      () => applyGroupLayout(original, group.id, id, 1.5, 1.5, { thumb: [-25, 3] }),
      /does not fit/,
    );
    assert.deepEqual(original, before);
  }
});

void test('every group preset leaves independent, editable controls after ungroup and JSON reload', () => {
  for (const id of Object.keys(GROUP_LAYOUTS)) {
    const counts = Array.from({ length: 11 }, (_, i) => i + 2).filter((n) =>
      supportsGroupLayout(id, n),
    );
    assert.ok(counts.length, id);
    for (const count of counts) {
      const base = defaultDesign();
      base.panel.width = 36;
      base.parts = Array.from({ length: count }, (_, i) =>
        createPart('button', 'a' + i, 7 + i * 2, 6),
      );
      const source = createGroup(
        base,
        'actions',
        'Actions',
        base.parts.map((p) => p.id),
      );
      const design = applyGroupLayout(source, 'actions', id, ...layoutDefaultSpacing(id, 1.32));
      const expected = design.parts.filter(
        (p, i) => p.x !== source.parts[i]?.x || p.y !== source.parts[i]?.y,
      ).length;
      assert.deepEqual(
        groupImpact(source, design, 'actions'),
        { positions: expected, legends: 0, colors: 0 },
        id,
      );
      const first = component(design, 'a0');
      const custom = movePart(removeGroup(design, 'actions'), 'a0', first.x + 0.125, first.y);
      const reopened = normalizeDesign(JSON.parse(JSON.stringify(custom)));
      assert.deepEqual(reopened, custom, id);
      assert.notEqual(component(reopened, 'a0').x, first.x, id);
      assert.deepEqual(reopened.parts.slice(1), design.parts.slice(1), id);
      assert.deepEqual(reopened.groups, [], id);
      assert.throws(
        () => groupImpact(source, deletePart(design, 'a0'), 'actions'),
        /cannot remove/,
      );
    }
  }
});
