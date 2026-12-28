import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from './tests/tooling-helpers.mts';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { inspectShell } from './.build/editor/editor/cabinet-model.mjs';
import { cabinetGeometry, geometryChange } from './.build/editor/editor/cabinet-geometry.mjs';
import { guide } from './.build/editor/editor/exploded-model.mjs';
import { transform } from './.build/editor/editor/mount-fit.mjs';
import { outlineSolids } from './.build/editor/editor/outline-solids.mjs';
import { Geo } from './.build/editor/editor/outline-math.mjs';
import { reviewGeometry } from './.build/editor/editor/review-geometry.mjs';
import { stationScene, stationChecks } from './.build/editor/editor/station-geometry.mjs';
import { setupEnvelope } from './.build/editor/editor/form-geometry.mjs';

const preset = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));
void test('Every preset preserves its default drawing and accepts independent outlines with measured overhang', async () => {
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const c = await buildLegend(legend);
    assert.deepEqual(
      outlineSolids(c),
      { side: null, sideExtents: null, box: null, top: null },
      legend.id,
    );
    const g = required(cabinetGeometry(c));
    const width = required(c.shell.width);
    g.top = [
      { x: -width, y: 0 },
      { x: width, y: 0 },
      { x: width - 1, y: 9 },
      { x: 0, y: 13 },
      { x: -width + 1, y: 9 },
    ];
    g.box = [
      { x: -width / 2, y: 0 },
      { x: width / 2, y: 0 },
      { x: width / 2, y: 8 },
      { x: -width / 2, y: 8 },
    ];
    g.side = g.side.map((p) => ({ ...p, x: p.x - 3 })).reverse();
    const changed = geometryChange(c, g);
    const solids = outlineSolids(changed);
    assert.equal(required(solids.sideExtents).min.y, -3, legend.id);
    assert.equal(required(solids.top).face.width, width * 2, legend.id);
    assert.equal(required(solids.box).face.width, width, legend.id);
    const { assembled } = reviewGeometry(changed, null);
    assert.ok(required(assembled.minWidth) >= width * 2 - 1e-6, legend.id);
    const play = required(setupEnvelope(changed).playing);
    assert.ok(play.max.x - play.min.x >= width * 2 - 1e-6, legend.id);
  }
});

void test('Curved tops retain exact extrema, winding, thickness, and independent player coordinates', async () => {
  const c = await preset('modern-32');
  const g = required(cabinetGeometry(c));
  g.top = [
    { x: -30, y: 0 },
    { x: 19, y: 0, o: [4, 0] },
    { x: 19, y: 12, i: [4, 0] },
    { x: -30, y: 12 },
  ];
  g.thickness = 1;
  g.height = 6;
  const edited = geometryChange(c, g);
  const { top, box } = outlineSolids(edited);
  assert.ok(top && box);
  assert.ok(top.top.length > 4);
  assert.equal(top.face.width, 52);
  assert.equal(top.extents.max.x, required(c.shell.width) / 2 + 22);
  assert.equal(
    reviewGeometry(edited, null).assembled.overhangRight,
    22 - required(c.shell.width) / 2,
  );
  const p = required(top.top[0]),
    q = required(top.bottom[0]);
  assert.ok(Math.abs(Math.hypot(p.y - q.y, p.z - q.z) - 1) < 1e-6);
  const control = (doc: typeof c) => required(stationScene(doc)?.controls[0]).at(0, 0);
  assert.deepEqual(control(c), control(edited));
  const parts = guide(edited, 'in').parts;
  assert.deepEqual(parts.find((p) => p.code === 'P1')?.faces[0], top.top);
  assert.deepEqual(parts.find((p) => p.code === 'GB')?.faces[0], box.top);
  const narrow = geometryChange(c, {
    ...g,
    top: [
      { x: -1, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 2 },
      { x: -1, y: 2 },
    ].reverse(),
  });
  assert.ok(stationChecks(narrow).some((p) => p.message.includes('extends past a panel edge')));
  assert.equal(required(outlineSolids(narrow).top).face.width, 2);
});

void test('Dock surrounds track the receiver center in the pitched plane without moving the cases', async () => {
  const c = await preset('dock-32');
  const mount = required(c.mount);
  assert.ok(mount.source.kind === 'arcade-builders-dock');
  const g = required(cabinetGeometry(c));
  const width = required(mount.source.receiver.width);
  g.top = g.top.map((p) => ({ ...p, x: p.x - 2 }));
  const shifted = geometryChange(c, g);
  assert.deepEqual(shifted.mount?.slots, mount.slots);
  const pitch = required(inspectShell(c.shell).pitch);
  const expected = transform(
    { x: 0, y: required(c.shell.rearY), z: required(c.shell.rear) },
    pitch,
    { ...mount.at, x: mount.at.x + width / 2 + Geo.bounds(g.top).x },
  );
  assert.deepEqual(required(outlineSolids(shifted).top).face.origin, expected);
});

void test('Exploded drawings keep support ledges only for mounted surrounds and removable tops', async () => {
  for (const id of ['modern-32', 'opposed', 'dock-32']) {
    const c = await preset(id);
    const g = required(cabinetGeometry(c));
    g.top = g.top.map((p) => ({ ...p, x: p.x * 1.2 }));
    const changed = geometryChange(c, g);
    const parts = guide(changed, 'in').parts;
    assert.equal(
      parts.some((p) => p.name === 'Control deck'),
      !!c.mount || c.players?.mode === 'removable',
      id,
    );
    const solid = required(outlineSolids(changed).top);
    assert.deepEqual(
      parts.find((p) => p.code === (c.mount ? 'GT' : 'P1'))?.faces[0],
      solid.top,
      id,
    );
  }
});
