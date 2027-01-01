import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPart,
  defaultDesign,
  normalizeDesign,
  projectedMounts,
  undersideProjection,
} from '../../.build/editor/model.mjs';
import { svgDocument } from '../../.build/editor/svg-model.mjs';
import {
  applyDeckReference,
  deckReferenceNotes,
  clearDeckReference,
} from '../../.build/editor/hardware/deck-profiles.mjs';
import { measureDeck } from '../../.build/editor/editor/deck-measurements.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { dxfExample } from '../dxf-fixture.mts';
import { required } from '../tooling-helpers.mts';

function fixture() {
  const design = defaultDesign();
  return normalizeDesign({
    ...design,
    version: 2,
    parts: [createPart('trackball', 'ball', 5, 6), createPart('spinner', 'dial', 13, 6)],
    groups: [{ id: 'pair', label: 'Pair', members: ['ball', 'dial'] }],
  });
}
const option = () => applyDeckReference(fixture(), 'ball', 'ultimarc-u-trak', 'without-trim-mm');
// Independent test coordinates, deliberately offset from the control center.
const inserts = {
  diameter: 6.35,
  depth: 8,
  centers: [
    { x: -2, y: -58 },
    { x: 57, y: 1 },
    { x: 1, y: 59 },
    { x: -58, y: 2 },
  ],
};
const envelope = { width: 141, depth: 139, height: 72, offsetX: -3, offsetY: 4 };

void test('Measured inserts are four independent blind operations and never come from unsigned pitch', () => {
  const original = option(),
    snapshot = JSON.stringify(original);
  assert.equal(projectedMounts(original).length, 0);
  const { design, notes } = measureDeck(original, 'ball', { inserts, envelope });
  assert.equal(design.version, 3);
  assert.deepEqual(design.groups, original.groups);
  const part = required(design.parts[0]);
  assert.deepEqual(
    projectedMounts(design).map((x) => x.hole.kind),
    Array(4).fill('blind'),
  );
  assert.equal(required(part.mounts?.[0]).diameter, 0.25);
  assert.equal(required(part.mounts?.[1]).offsetY, 1 / 25.4);
  assert.equal(part.underside?.offsetX, -3 / 25.4);
  assert.match(notes.join(' '), /81\.32 mm/);
  assert.match(deckReferenceNotes(part, 0.75).join(' '), /4 planned mounts are custom/);
  assert.equal(undersideProjection(design).unknownHeight, 0);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(design)) as unknown), design);
  assert.deepEqual(measureDeck(design, 'ball', {}).design, design);
  assert.deepEqual(clearDeckReference(design, 'ball').parts[0]?.mounts, part.mounts);
  assert.equal(JSON.stringify(original), snapshot);
  const drill = svgDocument(design, 'drill');
  assert.doesNotMatch(drill, /data-mount=/);
  const underside = svgDocument(design, 'clearance');
  assert.equal(underside.match(/data-mount=/g)?.length, 4);
  assert.equal(underside.match(/Blind depth/g)?.length, 4);
});
void test('Measured deck patterns reject incomplete, conflicting or through-depth proposals without promotion', () => {
  const original = option();
  for (const fields of [
    { depth: 0 },
    { depth: 19.05 },
    { diameter: NaN },
    { centers: inserts.centers.slice(1) },
    { centers: [...inserts.centers.slice(1), { x: 1, y: 59 }] },
    { centers: [...inserts.centers.slice(1), { x: 0, y: 0 }] },
    { centers: [...inserts.centers.slice(1), { x: 700, y: 0 }] },
  ]) {
    assert.throws(() => measureDeck(original, 'ball', { inserts: { ...inserts, ...fields } }));
  }
  assert.throws(() => measureDeck(original, 'ball', { opening: 28 }));
  assert.throws(() => measureDeck(original, 'ball', { envelope: { ...envelope, height: NaN } }));
  assert.equal(original.version, 2);
  assert.equal(projectedMounts(original).length, 0);
});
void test('Measured spinner bore and cable space stay independent of the knob and reference choice', () => {
  const dial = applyDeckReference(fixture(), 'dial', 'ultimarc-spintrak', 'large');
  assert.equal(dial.parts[1]?.hole, null);
  assert.throws(() => measureDeck(dial, 'dial', { inserts }));
  const { design } = measureDeck(dial, 'dial', { opening: 28, envelope });
  assert.equal(design.parts[1]?.hole, 28 / 25.4);
  assert.equal(design.parts[1]?.diameter, 42 / 25.4);
  assert.equal(design.version, 2);
  const small = applyDeckReference(design, 'dial', 'ultimarc-spintrak', 'medium-sculptured');
  assert.equal(small.parts[1]?.hole, 28 / 25.4);
  assert.deepEqual(small.parts[1]?.underside, design.parts[1]?.underside);
  assert.match(svgDocument(small, 'drill'), /data-part="dial"/);
});

void test('Near-through insert depths cannot leave only floating-point residue', () => {
  const original = option();
  const panel = normalizeDesign({ ...original, panel: { ...original.panel, thickness: 0.68 } });
  assert.throws(
    () => measureDeck(panel, 'ball', { inserts: { ...inserts, depth: 17.272 } }),
    /remaining material/i,
  );
  assert.doesNotThrow(() => measureDeck(panel, 'ball', { inserts: { ...inserts, depth: 17 } }));
});

void test('Measured spinner footprints show mounting plate conflicts in the reference preview', () => {
  const original = normalizeDesign({
    ...defaultDesign(),
    version: 6,
    groups: [],
    parts: [
      createPart('spinner', 'dial', 6, 6),
      {
        ...createPart('stick', 'stick', 9, 6),
        plate: { width: 4, depth: 4, offsetX: 0, offsetY: 0, angle: 0, thickness: null },
      },
    ],
  });
  const dial = applyDeckReference(original, 'dial', 'ultimarc-spintrak', 'large');
  const sample = { width: 60, depth: 60, height: 66, offsetX: 0, offsetY: 0 };
  const proposed = measureDeck(dial, 'dial', { envelope: sample });
  assert.deepEqual(undersideProjection(proposed.design).warnings, []);
  assert.match(proposed.notes.join(' '), /mounting plate .* underside envelope overlap/);
  assert.doesNotMatch(
    measureDeck(dial, 'dial', { envelope: { ...sample, width: 48 } }).notes.join(' '),
    /mounting plate/,
  );
});

void test('Measured spinner openings must clear the rounded panel and every known opening', () => {
  const dial = (x: number, y = 6) =>
    applyDeckReference(
      normalizeDesign({
        ...defaultDesign(),
        version: 2,
        groups: [],
        parts: [
          createPart('spinner', 'dial', x, y),
          { ...createPart('spinner', 'second', 8, 6), hole: 1 },
        ],
      }),
      'dial',
      'ultimarc-spintrak',
      'medium-sculptured',
    );
  assert.throws(() => measureDeck(dial(0.75), 'dial', { opening: 38.1 }), /panel outline/);
  assert.throws(() => measureDeck(dial(0.1, 0.1), 'dial', { opening: 4 }), /panel outline/);
  assert.throws(() => measureDeck(dial(6.75), 'dial', { opening: 38.1 }), /overlap or touch/);
  assert.doesNotThrow(() => measureDeck(dial(6.75), 'dial', { opening: 38 }));
  assert.doesNotThrow(() => measureDeck(dial(0.75), 'dial', { opening: 38 }));
});

void test('drill captions count unknown primary openings separately from blind mounts, recesses and pockets', () => {
  const sample = dxfExample();
  const schedule = buildDxfPackage(sample, 'in').schedule;
  const blind = schedule.files
    .filter((file) => file.depthFromUnderside !== null)
    .flatMap((file) => file.operations);
  assert.deepEqual(blind.map((row) => row.layer).sort(), [
    'BLIND_MOUNTS',
    'BLIND_POCKETS',
    'BLIND_RECESSES',
  ]);
  assert.equal(schedule.omittedOpenings.length, 1);
  const svg = svgDocument(sample, 'drill');
  assert.match(svg, /Omitted 1 unknown opening, 3 blind cuts<\/text>/);
  assert.equal(svg.match(/data-mount=/g)?.length, 2);
  assert.doesNotMatch(svgDocument(sample, 'layout'), /Omitted 1 unknown opening/);
  const known = applyDeckReference(option(), 'dial', 'ultimarc-spintrak', 'large');
  const measured = measureDeck(known, 'dial', { opening: 28 }).design;
  assert.match(svgDocument(measured, 'drill'), /Omitted 0 unknown openings, 0 blind cuts<\/text>/);
  assert.doesNotMatch(svgDocument(defaultDesign(), 'drill'), /Omitted 0 unknown openings/);
});

void test('crowded drill views keep counts in SVG metadata without printing across a slot', () => {
  const design = normalizeDesign({
    ...defaultDesign(),
    version: 3,
    groups: [],
    panel: { ...defaultDesign().panel, width: 4, depth: 4, radius: 0 },
    parts: [
      {
        ...createPart('button', 'button', 1, 2, 'Button'),
        mounts: [
          {
            kind: 'through',
            diameter: 0.1,
            offsetX: 1.8,
            offsetY: 0,
            slot: { length: 3.8, angle: 90 },
          },
        ],
      },
    ],
  });
  const svg = svgDocument(design, 'drill');
  assert.doesNotMatch(svg, /<text /);
  assert.match(svg, /data-mount="button:0"/);
  assert.match(svg, /Omitted 0 unknown openings, 0 blind cuts<\/desc>/);
});
