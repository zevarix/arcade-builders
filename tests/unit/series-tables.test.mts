import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { accessoryChecks } from '../../.build/editor/editor/accessory-checks.mjs';
import {
  cabinetCodec,
  inspectShell,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { inspectEquipment } from '../../.build/editor/editor/equipment-checks.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import { tableChecks, tableLegends } from '../../.build/editor/editor/series-tables.mjs';
import { playingWindow, shoulderWidth } from '../../.build/editor/editor/series-window.mjs';
import { stationChecks, stationScene } from '../../.build/editor/editor/station-geometry.mjs';
import { structuralMembers } from '../../.build/editor/editor/structure-geometry.mjs';
import { required } from '../tooling-helpers.mts';

const table = (id: string) => buildLegend(required(tableLegends.find((l) => l.id === id)));
const restore = async (c: Cabinet) => cabinetCodec.parse(await cabinetCodec.serialize(c));

void test('opposing seats reserve independent side approaches, knees, toes and sightlines', async () => {
  const c = await table('opposed');
  const scene = required(stationScene(c));
  const [a, b] = scene.people;
  assert.ok(a && b);
  assert.deepEqual(
    scene.people.map(({ p }) => [p.posture, p.angle]),
    [
      ['seated', 90],
      ['seated', -90],
    ],
  );
  assert.deepEqual(
    [a.eye, b.eye],
    [
      { x: -22, y: 15.75, z: 46 },
      { x: 46, y: 15.75, z: 46 },
    ],
  );
  assert.deepEqual(
    shoulderWidth(a.p, required(a.shoulder)).map(({ x }) => x),
    [-22, -22],
  );
  assert.deepEqual(
    scene.people.map((person) => person.areas.map(({ box }) => [box.min.x, box.max.x])),
    [
      [
        [-38, -14],
        [-14, -5],
        [-14, -2],
      ],
      [
        [38, 62],
        [29, 38],
        [26, 38],
      ],
    ],
  );
  assert.equal(c.equipment?.display?.body.tilt, 90);
  assert.ok(tableChecks(c, 'mm').some((s) => s.includes('355.6 mm')));
  const other = structuredClone(b.p);
  a.p.x = 23;
  assert.ok(
    stationChecks(c).some(
      (q) => q.id === a.p.id && q.message.includes('overlaps the display window'),
    ),
  );
  a.p.x = 5;
  a.p.seated.toeDepth = 18;
  required(a.p.controls[0]).label = 'Tournament grip';
  const edited = await restore(c);
  assert.deepEqual(edited.players?.stations[1], other);
  assert.deepEqual(
    stationChecks(edited)
      .filter((q) => q.level === 'conflict')
      .map((q) => q.id),
    [a.p.id],
  );
  assert.match(tableChecks(edited).join(' '), /Toe -4 in/);
  const parlor = await buildLegend(required(legends.find((l) => l.id === 'cocktail')));
  assert.deepEqual(
    parlor.players?.stations.map((p) => p.angle),
    [0, 0],
  );
  assert.deepEqual(tableChecks(parlor), []);
});

void test('table displays align with the removable panels and leave rear service surrounds clear', async () => {
  for (const l of tableLegends) {
    const c = structuredClone(await restore(await buildLegend(l)));
    assert.equal(c.players?.mode, 'removable');
    const eq = required(c.equipment);
    assert.deepEqual(
      stationChecks(c).filter((q) => q.level !== 'note'),
      [],
    );
    assert.deepEqual(
      inspectEquipment(c.shell, eq).filter((q) => q.status === 'conflict'),
      [],
    );
    assert.deepEqual(
      accessoryChecks(c).filter((q) => q.level === 'conflict'),
      [],
    );
    const members = structuralMembers(c);
    assert.deepEqual(
      members.flatMap((q) => q.issues),
      [],
    );
    assert.equal(
      members.filter((q) => q.label.startsWith('Rear electronics access surround')).length,
      4,
    );
    const lift = required(c.review?.removals.find((q) => q.target === 'display'));
    assert.equal(lift.direction, 'top');
    assert.match(lift.connector, /Remove the player panel/);
    // The panel stays in the assembled review. Do not bypass the service conflict.
    assert.ok(
      inspectReview(c, null).findings.some(
        (q) => q.status === 'conflict' && q.pair.endsWith('/ Shared panel'),
      ),
    );
    assert.equal(playingWindow(c).length, 4);
    const display = required(eq.display);
    const cover = required(display.cover);
    display.cover = null;
    assert.equal(
      stationChecks(c).filter((q) =>
        q.message.includes('Sightline crosses the envelope of Shared panel'),
      ).length,
      l.players,
    );
    display.cover = cover;
    const opening = cover.opening;
    opening.width = 0.5;
    opening.height = 0.5;
    assert.equal(
      stationChecks(c).filter((q) => q.message.startsWith('Sightline crosses')).length,
      l.players,
    );
    opening.width = 80;
    assert.deepEqual(playingWindow(c), []);
    assert.match(tableChecks(c).join(' '), /window is unresolved/);
  }
});

void test('portrait playfield, backbox, both control banks and launch stay individually editable', async () => {
  const c = await table('pinball');
  const display = required(c.equipment?.display);
  const backbox = required(c.equipment?.marquee);
  assert.equal(backbox.mode, 'screen');
  assert.equal(backbox.screen.pull, 9);
  assert.equal(c.review?.removals.find((r) => r.target === 'marquee')?.direction, 'front');
  assert.equal(required(display.body.tilt) + required(inspectShell(c.shell).pitch), 90);
  assert.ok(required(display.active.height) > required(display.active.width));
  assert.deepEqual(
    c.players?.stations[0]?.controls.map((q) => q.assignment),
    ['Start', 'Credit'],
  );
  const buttons = required(c.accessories).filter((q) => q.kind !== 'panel');
  assert.deepEqual(
    buttons.map((q) => [q.kind, q.face]),
    [
      ['flipper', 'left'],
      ['flipper', 'right'],
      ['nudge', 'left'],
      ['nudge', 'right'],
      ['launch', 'front'],
    ],
  );
  assert.equal(new Set(buttons.map((q) => q.connector)).size, 5);
  required(buttons[0]).up = 31;
  display.body.tilt = 80;
  backbox.screen.width = 20;
  const edited = await restore(c);
  assert.equal(edited.accessories?.find((q) => q.kind === 'flipper' && q.face === 'right')?.up, 32);
  assert.equal(edited.equipment?.marquee?.screen.width, 20);
  assert.match(tableChecks(edited).join(' '), /Check playfield tilt/);
});

void test('a selected controller keeps its source instead of acquiring a table station', async () => {
  for (const l of tableLegends) {
    const c = await restore(await buildLegend(l, defaultDesign()));
    assert.ok(c.source);
    assert.match(tableChecks(c).join(' '), /selected controller/);
    assert.equal(c.players, undefined);
    assert.equal(c.mount, undefined);
    assert.deepEqual(
      structuralMembers(c).flatMap((q) => q.issues),
      [],
    );
  }
});
