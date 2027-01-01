import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { emptyArtwork } from '../../.build/editor/editor/art-model.mjs';
import { cabinetCodec, type Cabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { inputLegends, inputChecks } from '../../.build/editor/editor/series-inputs.mjs';
import { cabinetPanels } from '../../.build/editor/editor/wire-targets.mjs';
import { required } from '../tooling-helpers.mts';

const example = (id: string) => buildLegend(required(inputLegends.find((l) => l.id === id)));
const restore = async (c: Cabinet) => cabinetCodec.parse(await cabinetCodec.serialize(c));
const notes = (c: Cabinet) => inputChecks(c).join('\n');

void test('Optical players have separate exits, holsters and editable auxiliary controls. Unknown system measurements survive reload.', async () => {
  const c = structuredClone(await restore(await example('light-aim')));
  c.label = 'Custom pair';
  const parts = required(c.accessories);
  const holsters = parts.filter((p) => p.kind === 'holster');
  assert.deepEqual(
    holsters.map((p) => p.face),
    ['left', 'right'],
  );
  const sockets = parts.filter((p) => p.kind === 'usb');
  assert.equal(sockets.length, 2);
  assert.notEqual(sockets[0]?.x, sockets[1]?.x);
  const stations = required(c.players).stations;
  assert.equal(stations.length, 2);
  for (const p of stations)
    assert.deepEqual(
      p.controls.map((v) => v.assignment),
      ['Select', 'Confirm', 'Start'],
    );
  assert.match(notes(c), /Non-projectile/);
  assert.match(notes(c), /required screen border/);
  assert.match(notes(c), /minimum screen distance/);
  const bar = required(parts.find((p) => p.kind === 'bar'));
  const players = parts.filter((p) => p.kind === 'player');
  assert.equal(players.length, 2);
  bar.border = 0;
  for (const player of players) player.playerDistance = 10;
  assert.doesNotMatch(notes(c), /required screen border|minimum screen distance|too little/);
  bar.border = 0.25;
  required(c.equipment?.display?.cover).opening.x = 0.7;
  required(players[1]).playerDistance = 80;
  required(sockets[0]).x = 6;
  required(holsters[0]).up = 26;
  required(stations[0]?.controls[0]).assignment = 'Menu';
  assert.deepEqual(await restore(c), c);
  assert.match(notes(c), /too little tracking border/);
  assert.match(notes(c), /Player 2 optical position .*Player distance/);
  c.accessories = parts.filter((p) => p !== bar && p !== sockets[1]);
  assert.match(notes(c), /sensor or tracking bar/);
  assert.match(notes(c), /holster and cable exit/);
});

void test('Trackball plate and forward hand sweep rotate with the player and test buttons and edges independently', async () => {
  const c = await example('ball-deck');
  const r = required(c.installation);
  assert.ok(r.kind === 'roller');
  const station = required(c.players?.stations[0]);
  assert.match(inputChecks(c, 'mm').join(' '), /Hand edge margin 38.1 mm/);
  assert.doesNotMatch(notes(c), /extends|overlaps|reaches/);
  r.travel = 6.5;
  assert.doesNotMatch(notes(c), /extends/);
  r.travel = 7;
  assert.match(notes(c), /Hand path extends/);
  assert.doesNotMatch(notes(c), /Plate extends/);
  station.angle = 90;
  assert.doesNotMatch(notes(c), /Hand path extends/);
  const action = required(station.controls[1]);
  action.x = 0;
  action.up = -5;
  assert.match(notes(c), /Hand path reaches Player 1 .*Action 1/);
  assert.doesNotMatch(notes(c), /Plate overlaps/);
  r.plateDepth = 12;
  assert.match(notes(c), /Plate overlaps Player 1 .*Action 1/);
  station.x = 5;
  assert.match(notes(c), /Plate extends/);
  assert.deepEqual(await restore(c), c);
  required(station.controls[0]).depth = null;
  assert.match(notes(c), /installed depth/);
  station.angle = null;
  assert.match(notes(c), /Complete all control centers/);
  assert.match(notes(c), /No positioned trackball/);
});

void test('Each spinner has a separate assignment, stable wiring interface, cost row and hand area', async () => {
  const c = await example('dial-deck');
  const stations = required(c.players).stations;
  const dials = stations.map((p) => required(p.controls.find((q) => q.kind === 'spinner')));
  assert.equal(dials.length, 2);
  assert.equal(new Set(dials.map((v) => v.assignment)).size, 2);
  const interfaces = (cabinet: Cabinet) =>
    cabinetPanels(cabinet).flatMap((p) =>
      p.targets.filter((q) => q.kind === 'signal' && q.label === 'Interface'),
    );
  const wires = interfaces(c);
  assert.deepEqual(
    wires.map((q) => q.part),
    dials.map((q) => q.id),
  );
  assert.notEqual(wires[0]?.id, wires[1]?.id);
  const rows = costItems(
    { version: 1, cabinet: c, design: defaultDesign(), artwork: emptyArtwork() },
    'cabinet',
  );
  for (const d of dials) assert.equal(rows.filter((v) => v.id === 'station:' + d.id).length, 1);
  assert.doesNotMatch(notes(c), /overlap|reaches|distinct assignment/);
  const second = required(dials[1]);
  second.label = 'Right dial';
  second.assignment = required(dials[0]).assignment;
  required(stations[1]).x = required(stations[0]?.x) + 2.5;
  const edited = await restore(c);
  assert.deepEqual(
    interfaces(edited).map((q) => q.id),
    wires.map((q) => q.id),
  );
  assert.match(notes(edited), /distinct assignment/);
  assert.match(notes(edited), /Hand paths overlap/);
  assert.match(notes(edited), /Plate overlaps Player 1 .*Spinner/);
});

void test('Substituting a controller keeps the chosen design without a second deck or phantom roller checks', async () => {
  for (const l of inputLegends) {
    const c = await restore(await buildLegend(l, defaultDesign()));
    assert.ok(c.source);
    assert.equal(c.players, undefined);
    assert.equal(c.mount, undefined);
    assert.equal(c.installation, undefined);
    assert.doesNotMatch(notes(c), /Plate edge margin|No positioned/);
  }
});
