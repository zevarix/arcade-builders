import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { inspectShell } from '../../.build/editor/editor/cabinet-model.mjs';
import { cabinetGeometry, geometryChange } from '../../.build/editor/editor/cabinet-geometry.mjs';
import { guide } from '../../.build/editor/editor/exploded-model.mjs';
import { transform } from '../../.build/editor/editor/mount-fit.mjs';
import { outlineSolids } from '../../.build/editor/editor/outline-solids.mjs';
import { cabinetSpans } from '../../.build/editor/editor/shell-spans.mjs';
import { stockSchedule } from '../../.build/editor/editor/construction-stock.mjs';
import { inspectPanel } from '../../.build/editor/editor/construction-geometry.mjs';
import { packagePanel, panelDxf } from '../../.build/editor/editor/construction-output.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { effective, newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { layOutBlanks } from '../../.build/editor/editor/blank-layout.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { cabinetMachining } from '../../.build/editor/editor/machining-guide.mjs';
import { shapeCorners, symmetric } from '../../.build/editor/editor/outline-ui-model.mjs';
import { artArea, artFaces } from '../../.build/editor/editor/art-masks.mjs';
import { edges } from '../../.build/editor/editor/trim-geometry.mjs';
import { machiningTargets } from '../../.build/editor/editor/machining-cabinet.mjs';
import { cabinetCodec } from '../../.build/editor/editor/cabinet-model.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { Geo, cutCorner } from '../../.build/editor/editor/outline-math.mjs';
import { newDisplay, emptyEquipment } from '../../.build/editor/editor/equipment-model.mjs';
import { motionChecks } from '../../.build/editor/editor/motion-geometry.mjs';
import { exampleMotion } from '../../.build/editor/editor/motion-model.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import { newDoor, newVent } from '../../.build/editor/editor/review-model.mjs';
import { reviewGeometry } from '../../.build/editor/editor/review-geometry.mjs';
import { stationScene, stationChecks } from '../../.build/editor/editor/station-geometry.mjs';
import { setupEnvelope } from '../../.build/editor/editor/form-geometry.mjs';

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

void test('Edited box and standalone top reserve space for service, ventilation and display travel', async () => {
  for (const key of ['box', 'top'] as const) {
    const c = structuredClone(await preset('mk2'));
    if (key === 'top') delete c.players;
    const g = required(cabinetGeometry(c));
    if (key === 'box') g.height = 10;
    else g.thickness = 2;
    for (const point of g[key]) point.x = Math.sign(point.x) * 23;
    const body = {
      x: 15,
      y: 25,
      z: key === 'box' ? 27 : 34.8,
      width: 2,
      depth: 0.7,
      height: 3,
      tilt: 0,
    };
    const review = required(c.review);
    review.doors = [{ ...newDoor(), face: 'front', body, swing: 80, tool: 1, support: 'stay' }];
    review.vents = [
      { ...newVent('intake'), face: 'front', body: { ...body, x: 20 }, path: 4, clearance: 0.25 },
    ];
    const sweep = 'Service door sweep';
    assert.ok(
      inspectReview(c, null).findings.some(
        (f) => f.pair === sweep && f.status === 'within entered limits',
      ),
    );
    const edited = geometryChange(c, g);
    const envelope = 'Controller ' + key + ' envelope';
    const { findings } = inspectReview(edited, null);
    for (const path of [sweep, 'Intake opening air path']) {
      assert.ok(
        findings.some(
          (f) => f.pair === path + ' / ' + envelope && f.status === 'possible conflict',
        ),
      );
      assert.ok(!findings.some((f) => f.pair === path && f.status === 'within entered limits'));
    }
    const display = newDisplay();
    display.body = { x: 16, y: 25, z: 46, tilt: 0, width: 12, height: 6, depth: 1 };
    display.active = { width: 11, height: 5, x: 0, up: 0 };
    edited.equipment = { ...emptyEquipment(), display };
    edited.motion = { ...exampleMotion(edited, 'lift'), travel: 18 };
    const hit = key === 'box' ? 'stowed' : 'between stops';
    assert.ok(
      motionChecks(edited).some((f) =>
        f.message.includes('Frame / ' + envelope + ' · envelopes overlap ' + hit),
      ),
    );
    if (edited.players) {
      edited.players.lift = null;
      const pending = inspectReview(edited, null).findings;
      assert.ok(!pending.some((f) => f.pair === sweep && f.status === 'within entered limits'));
      for (const area of ['access', 'ventilation'])
        assert.ok(
          pending.some(
            (f) => f.area === area && f.pair === 'Controller outline' && f.status === 'unknown',
          ),
        );
      assert.ok(
        motionChecks(edited).some(
          (f) => f.level === 'unknown' && f.message.includes('outline placement'),
        ),
      );
    }
  }
});

void test('Rounded side corners propagate through both sheets, stock, mask, trim and assembly for all 51 presets', async () => {
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const c = await buildLegend(legend);
    const g = required(cabinetGeometry(c));
    const before = required(cabinetSpans(c));
    g.side = cutCorner(g.side, 0, 'round', 0.25);
    const changed = geometryChange(c, g);
    const spans = required(cabinetSpans(changed));
    const base = required(spans[0]),
      back = required(spans.at(-1));
    assert.ok(Math.abs(base.start.y - 0.25) < 1e-8, legend.id);
    assert.ok(Math.abs(back.end.z - 0.25) < 1e-8, legend.id);
    assert.ok(back.transition.length > 2, legend.id);
    assert.deepEqual(back.transition.at(-1), base.start, legend.id);
    assert.deepEqual(changed.shell, c.shell, legend.id);
    assert.deepEqual(changed.mount, c.mount, legend.id);
    assert.deepEqual(machiningTargets(changed), machiningTargets(c), legend.id);
    const stock = stockSchedule(changed);
    const baseStock = required(stock.find((r) => r.key === 'base'));
    const backStock = required(stock.find((r) => r.key === 'back'));
    assert.equal(baseStock.span, required(c.shell.base) - 0.25, legend.id);
    assert.equal(backStock.span, required(c.shell.height) - 0.25, legend.id);
    assert.equal(baseStock.disposition, 'unresolved');
    assert.equal(backStock.disposition, 'unresolved');
    const check = inspectPanel(changed, 'base');
    assert.equal(check.h, baseStock.span);
    assert.ok(!check.ready);
    assert.throws(() => panelDxf(check, 'in'));
    const masks = artFaces(defaultDesign(), changed);
    assert.equal(masks.find((f) => f.id === 'base')?.height, baseStock.span);
    assert.equal(masks.find((f) => f.id === 'back')?.height, backStock.span);
    const trim = edges(changed);
    const l = required(trim.find((e) => e.id === 'left:7'));
    const r = required(trim.find((e) => e.id === 'right:7'));
    assert.equal(l.breaks?.at(-1), r.breaks?.at(-1));
    assert.ok(required(l.breaks?.at(-1)) > required(l.straight));
    assert.deepEqual(l.point?.(required(l.breaks?.at(-1))), { x: 0, ...base.start });
    assert.deepEqual(r.point?.(required(r.breaks?.at(-1))), {
      x: c.shell.width,
      ...base.start,
    });
    const assembly = guide(changed, 'in');
    const piece = required(assembly.parts.find((p) => p.code === '3'));
    assert.ok(piece.reference);
    assert.ok(piece.faces[0]?.some((p) => p.y === base.start.y && p.z === base.start.z));
    assert.ok(assembly.parts.some((p) => p.code.startsWith('GC') && p.reference));
    assert.deepEqual(
      cabinetSpans(await cabinetCodec.parse(await cabinetCodec.serialize(changed))),
      spans,
    );
    assert.deepEqual(
      cabinetSpans(
        geometryChange(c, {
          ...g,
          side: g.side
            .slice()
            .reverse()
            .map(({ x, y, i, o }) => ({ x, y, ...(i ? { o: i } : {}), ...(o ? { i: o } : {}) })),
        }),
      ),
      spans,
    );
    assert.deepEqual(required(cabinetSpans(c)), before);
  }
});

// Sheet placement can change when the neighboring strip is shorter.
function controllerMasks(c: Awaited<ReturnType<typeof preset>>) {
  return artFaces(defaultDesign(), c)
    .filter((f) => f.controller)
    .map(({ id, path, openings, pose }) => ({ id, path, openings, pose }));
}
const docks = ['dock', 'dock-32', 'dock-43'];

void test('Twin dock stepped receiver returns round and chamfer independently of both removable cases', async () => {
  for (const id of docks) {
    const c = await preset(id);
    const g = required(cabinetGeometry(c));
    g.side = cutCorner(g.side, 3, 'round', 0.5);
    g.side = cutCorner(g.side, 2, 'chamfer', 0.25);
    const changed = geometryChange(c, g);
    const before = required(cabinetSpans(c));
    const after = required(cabinetSpans(changed));
    assert.ok(required(after[2]).transition.length > 2);
    assert.equal(required(after[1]).transition.length, 2);
    assert.ok(required(after[2]).start.y > required(before[2]).start.y);
    assert.ok(required(after[2]).end.y < required(before[2]).end.y);
    assert.deepEqual(machiningTargets(changed), machiningTargets(c));
    assert.equal(machiningTargets(changed).length, 2);
    assert.deepEqual(changed.mount, c.mount);
    const front = inspectPanel(changed, 'front');
    assert.ok(!front.ready);
    assert.throws(() => panelDxf(front, 'in'));
    const assembly = guide(changed, 'in');
    assert.ok(assembly.parts.some((p) => p.code === 'GC5' && p.reference));
  }
});

void test('Twin dock ledge and step share trim endpoints, masks and held stock across all three sizes', async () => {
  for (const id of docks) {
    const c = await preset(id);
    const g = required(cabinetGeometry(c));
    for (const i of [5, 4, 3, 2]) g.side = cutCorner(g.side, i, 'round', 0.5);
    const changed = geometryChange(c, g);
    const spans = required(cabinetSpans(changed));
    const ledge = required(spans[4]);
    const stock = stockSchedule(changed);
    const length = required(stock.find((r) => r.key === 'deck')?.span);
    assert.equal(stock[4]?.span, id === 'dock' ? 6 : 5);
    assert.ok(length < 14);
    const trim = edges(changed);
    for (const side of [1, 3]) {
      const run = required(trim.find((e) => e.id === 'deck:' + side));
      assert.equal(run.straight, length);
      for (const [at, point] of [
        [0, ledge.end],
        [length, ledge.start],
      ] as const) {
        const p = required(run.point?.(side === 1 ? at : length - at));
        assert.ok(Math.hypot(p.y - point.y, p.z - point.z) < 1e-8);
      }
    }
    const faces = artFaces(defaultDesign(), changed);
    for (const [key, index] of [
      ['front', 1],
      ['deck', 4],
    ] as const) {
      const mask = required(faces.find((f) => f.id === key));
      assert.equal(mask.height, stock[2 + index]?.span);
      assert.deepEqual(mask.pose?.origin, { x: c.shell.left, ...required(spans[index]).end });
    }
    const assembly = guide(changed, 'in');
    for (const i of [1, 2, 3, 4]) {
      const code = String(3 + i);
      const span = required(spans[i]);
      const part = required(assembly.parts.find((p) => p.code === code));
      assert.ok(part.reference);
      assert.deepEqual(part.faces[0]?.[0], { x: c.shell.left, ...span.start });
      assert.deepEqual(part.faces[0]?.[3], { x: c.shell.left, ...span.end });
      const closure = required(assembly.parts.find((p) => p.code === 'GC' + code));
      assert.deepEqual(closure.faces.at(-1)?.[3], {
        x: c.shell.left,
        ...required(spans[i + 1]).start,
      });
    }
    const { doc, digest } = await cabinetSnapshot(changed);
    const w = newWorkshop(doc, digest);
    assert.equal(w.decisions[4], 'Hold');
    w.decisions[4] = 'Include';
    const rows = effective(doc, w);
    assert.equal(rows[4]?.disposition, 'unresolved');
    assert.ok(
      layOutBlanks(rows, w.stock).excluded.some(
        (e) => e.name === rows[4]?.label && e.reason.includes('Custom side'),
      ),
    );
    assert.match(inspectPanel(doc, 'deck').issues.join(' '), /Custom side/);
    await assert.rejects(packagePanel(doc, 'deck', 'in'), /before DXF export/);
    const old = await cabinetSnapshot(c);
    const articles = (s: Pick<typeof old, 'doc' | 'digest'>) =>
      cabinetMachining(s.doc, 'in', s.digest).split('<article>').slice(1);
    assert.equal(articles(old).length, 2);
    assert.deepEqual(articles({ doc, digest }), articles(old));
    const controllers = controllerMasks(c);
    assert.equal(controllers.length, 2);
    assert.deepEqual(controllerMasks(changed), controllers);
    for (const [i, t] of machiningTargets(doc).entries()) {
      for (const unit of ['in', 'mm'] as const) {
        const pkg = buildDxfPackage(t.design, unit);
        assert.deepEqual(pkg, buildDxfPackage(required(machiningTargets(c)[i]).design, unit));
        assert.equal(
          required(pkg.schedule.files[0]).operations.filter((op) => op.layer === 'PRIMARY_OPENINGS')
            .length,
          9,
        );
      }
    }
  }
});

void test('Mirrored box and top rounds stay independent of both docked sticks', async () => {
  for (const id of docks) {
    const c = await preset(id);
    for (const layer of ['box', 'top'] as const) {
      for (const mirror of [true, false]) {
        const g = required(cabinetGeometry(c));
        shapeCorners({ geometry: g, layer, draft: null, selected: [2] }, mirror, 'round', 0.5);
        assert.equal(symmetric(g[layer]), mirror);
        assert.equal(g[layer].length, mirror ? 6 : 5);
        const changed = geometryChange(c, g);
        const part = required(
          guide(changed, 'in').parts.find((p) => p.code === (layer === 'top' ? 'GT' : 'GB')),
        );
        assert.deepEqual(part.faces[0], required(outlineSolids(changed)[layer]).top);
        assert.deepEqual(controllerMasks(changed), controllerMasks(c));
        assert.deepEqual(machiningTargets(changed), machiningTargets(c));
        const deck = required(artFaces(defaultDesign(), changed).find((f) => f.id === 'deck'));
        if (layer === 'top') assert.ok(Math.abs(artArea(deck) - Geo.area(g.top)) < 1e-7);
        else
          assert.equal(deck.path, artFaces(defaultDesign(), c).find((f) => f.id === 'deck')?.path);
      }
    }
  }
});

void test('Split and reindexed bases retain their corner match and trim without width', async () => {
  const c = await preset('dock');
  const g = required(cabinetGeometry(c));
  g.side = cutCorner(g.side, 3, 'round', 0.5);
  const expected = cabinetSpans(geometryChange(c, g));
  const split = Geo.split(g.side, 0);
  g.side = split.slice(1).concat(split.slice(0, 1));
  const changed = geometryChange(c, g);
  assert.deepEqual(cabinetSpans(changed), expected);
  changed.shell.width = null;
  const trim = edges(changed);
  const right = required(trim.find((e) => e.id === 'right:return-1'));
  assert.equal(right.point, undefined);
  assert.ok(required(right.breaks).length > 2);
  assert.deepEqual(right.breaks, trim.find((e) => e.id === 'left:return-1')?.breaks);
});
