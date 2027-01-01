import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { createPart, defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import {
  artFaces,
  artArea,
  artContains,
  artWarnings,
  type ArtFace,
} from '../../.build/editor/editor/art-masks.mjs';
import { artPreview } from '../../.build/editor/editor/art-preview.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { cabinetGeometry, geometryChange } from '../../.build/editor/editor/cabinet-geometry.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { Geo } from '../../.build/editor/editor/outline-math.mjs';
import { outlineSolids } from '../../.build/editor/editor/outline-solids.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { current } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { equipmentExample, newModule } from '../../.build/editor/editor/equipment-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { newDock, newSlot, pinEnclosure } from '../../.build/editor/editor/dock-model.mjs';
import { fitMount } from '../../.build/editor/editor/mount-fit.mjs';
import { DesignHistory } from '../../.build/editor/editor/history.mjs';
import { required } from '../tooling-helpers.mts';

const face = (rows: ArtFace[], id: string) => required(rows.find((f) => f.id === id));
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b);

void test('handed art uses exact cubic extents, area and world position after a side edit', async () => {
  const d = defaultDesign(),
    c = await newCabinet(true);
  const g = required(cabinetGeometry(c));
  g.side = [
    { x: -2, y: 5 },
    { x: 20, y: 5, o: [8, 0] },
    { x: 20, y: 65, i: [8, 0] },
    { x: -2, y: 65 },
  ];
  const faces = artFaces(d, geometryChange(c, g));
  const left = face(faces, 'left'),
    right = face(faces, 'right');
  assert.deepEqual(required(left.pose).origin, { x: 0, y: -2, z: 65 });
  assert.deepEqual(required(right.pose).origin, { x: 38.5, y: 26, z: 65 });
  for (const side of [left, right]) {
    near(side.width, 28);
    near(side.height, 60);
    near(artArea(side), 1608);
    assert.match(side.path, / C/);
    assert.ok(artContains(side, 26, 30));
  }
  assert.ok(!artContains(left, 26, 1));
  assert.ok(artContains(right, 26, 1));
  assert.ok(!artContains(right, 2, 1));
  assert.ok(artPreview(faces, () => '').includes(left.path));
  assert.ok(artPreview(faces, () => '', 32).includes(right.path));
});

void test('every preset keeps its artwork IDs and controller panels when a wider deck and offset sides are fitted', async () => {
  const d = defaultDesign();
  for (const legend of legends) {
    const c = await buildLegend(legend);
    const before = artFaces(d, c);
    if (legend.id === 'opposed') {
      near(face(before, 'deck').width, 52);
      near(face(before, 'deck').height, 25);
      near(required(face(before, 'deck').pose).origin.x, -14);
    }
    const g = required(cabinetGeometry(c));
    g.side = g.side.map((p) => ({ ...p, x: p.x + 1 }));
    g.top = g.top.map((p) => ({ ...p, x: p.x * 1.25 + 1 }));
    const cabinet = geometryChange(c, g);
    const faces = artFaces(d, cabinet);
    assert.deepEqual(
      faces.map((f) => f.id),
      before.map((f) => f.id),
      legend.id,
    );
    const top = face(faces, 'deck'),
      pose = required(top.pose);
    const corners = required(outlineSolids(cabinet).top).face;
    assert.deepEqual(pose.origin, corners.origin);
    near(pose.origin.x + top.width * pose.right.x, corners.right.x);
    near(pose.origin.y + top.height * pose.down.y, corners.down.y);
    near(pose.origin.z + top.height * pose.down.z, corners.down.z);
    near(artArea(top), Geo.area(g.top));
    near(artArea(face(faces, 'left')), Geo.area(g.side));
    near(artArea(face(faces, 'right')), Geo.area(g.side));
    for (const f of faces.filter((f) => f.controller)) {
      const original = face(before, f.id);
      assert.equal(f.path, original.path);
      assert.deepEqual(f.openings, original.openings);
      assert.deepEqual(f.pose, original.pose);
    }
    assert.doesNotMatch(
      artPreview(faces, () => ''),
      /NaN|Infinity/,
      legend.id,
    );
  }
});

void test('art masks use the stated through diameters and slots, never the visible ball or blind holes', () => {
  const part = createPart('button', 'b', 3, 4);
  part.hole = 1;
  part.mounts = [
    { kind: 'through', diameter: 0.25, offsetX: 2, offsetY: 0, slot: { length: 1, angle: 90 } },
    { kind: 'blind', diameter: 0.25, offsetX: -1, offsetY: 0, depth: 0.125 },
  ];
  const trackball = createPart('trackball', 't', 11, 7);
  const design = normalizeDesign({
    ...defaultDesign(),
    version: 12,
    parts: [part, { ...trackball, hole: null }],
  });
  const snapshot = structuredClone(design);
  const first = face(artFaces(design), 'controller');
  assert.equal(first.openings.filter((o) => o.verified).length, 2);
  assert.equal(first.openings.filter((o) => !o.verified).length, 1);
  assert.match(first.warnings.join(' '), /opening unknown/);
  assert.equal(artContains(first, 11, 7), true);
  assert.equal(artContains(first, 2, 4), true);
  assert.equal(artContains(first, 3, 4), false);
  assert.equal(artContains(first, 5, 4.4), false);
  assert.equal(artContains(first, 5.4, 4), true);
  assert.equal(artContains(first, 0.01, 0.01), false);
  assert.match(first.path, /A0\.25/);
  near(
    artArea(first),
    18 * 12 - (4 - Math.PI) * 0.25 ** 2 - Math.PI * (0.5 ** 2 + 0.125 ** 2) - 0.75 * 0.25,
  );
  const history = new DesignHistory();
  history.remember(design);
  const next = normalizeDesign({
    ...design,
    panel: { ...design.panel, width: 19 },
    parts: [
      { ...part, x: 6 },
      { ...trackball, hole: 1.5 },
    ],
  });
  const edited = face(artFaces(next), 'controller');
  assert.equal(artContains(edited, 3, 4), true);
  assert.equal(artContains(edited, 6, 4), false);
  assert.equal(artContains(edited, 11, 7), false);
  assert.deepEqual(artFaces(required(history.undo(next))), [first]);
  assert.deepEqual(design, snapshot);
});

void test('art masks exclude conflicting or edge-breaking bores from the cut paths', () => {
  const parts = [
    createPart('button', 'a', 5, 5),
    createPart('button', 'b', 5.2, 5),
    createPart('button', 'c', 0.1, 3),
  ];
  const f = face(artFaces({ ...defaultDesign(), parts }), 'controller');
  assert.ok(f.openings.every((o) => !o.verified));
  assert.equal(f.warnings.length, 3);
  assert.equal(artContains(f, 5, 5), true);
});

void test('artwork develops both handed profiles and pitched strips in inches with an unbroken upright front seam', async () => {
  const d = defaultDesign(),
    c = await newCabinet(true);
  const shell = { ...c.shell, left: 0.5, right: 1.25 };
  const faces = artFaces(d, { ...c, shell });
  const left = face(faces, 'left'),
    right = face(faces, 'right'),
    front = face(faces, 'front');
  assert.notEqual(left.path, right.path);
  assert.equal(artContains(left, 23, 20), false);
  assert.equal(artContains(right, 23, 20), true);
  near(artArea(left), 1537);
  near(artArea(left), artArea(right));
  near(front.width, 38.5 - 0.5 - 1.25);
  near(front.x, left.x + left.width);
  near(front.x + front.width, right.x);
  near(left.y + left.height, front.y + front.height);
  near(required(front.pose).origin.x, 0.5);
  near(face(faces, 'deck').height, Math.hypot(12, 1.5));
  near(face(faces, 'display').height, Math.hypot(26, 4));
  near(face(faces, 'marquee').height, 8);
  near(face(faces, 'base').height, 28);
  assert.ok(!faces.some((f) => f.id === 'controller'));
  const changed = artFaces(d, { ...c, shell: { ...shell, base: 26, crownZ: 65 } });
  near(face(changed, 'front').height, Math.hypot(34.5, 2));
  near(face(changed, 'marquee').height, 7);
  assert.match(face(changed, 'left').warnings.join(' '), /seam/);
  for (const a of changed)
    for (const b of changed)
      if (a !== b) {
        assert.ok(
          a.x + a.width <= b.x + 1e-8 ||
            b.x + b.width <= a.x + 1e-8 ||
            a.y + a.height <= b.y + 1e-8 ||
            b.y + b.height <= a.y + 1e-8,
          a.id + ' overlaps ' + b.id,
        );
      }
});

void test('only known faces survive incomplete measurements and only measured apertures remove pixels', async () => {
  const d = defaultDesign(),
    blank = await newCabinet(false);
  assert.deepEqual(artFaces(d, blank), []);
  assert.ok(artWarnings(blank).length);
  const c = await newCabinet(true);
  const sideOnly = { ...c, shell: { ...c.shell, left: null } };
  assert.deepEqual(
    artFaces(d, sideOnly).map((f) => f.id),
    ['left', 'right'],
  );
  const equipment = equipmentExample();
  const display = required(equipment.display),
    cover = required(display.cover);
  cover.size.x = 0.25;
  cover.opening.x = 1;
  cover.opening.up = 0.5;
  const speaker = newModule('audio');
  speaker.body = { x: 20, y: 29, z: 24, width: 4, height: 3, depth: 2, tilt: 0 };
  equipment.modules.push(speaker);
  const rows = artFaces(d, { ...c, equipment });
  const bezel = face(rows, 'display');
  near(bezel.width, 36);
  near(bezel.height, 23);
  near(artArea(bezel), 36 * 23 - 31.5 * 18);
  near(required(bezel.pose).origin.x, 1.5);
  assert.equal(artContains(bezel, 18, 12), false);
  assert.equal(artContains(bezel, 2, 12), true);
  assert.deepEqual(required(bezel.openings[0]).window, { x: 3, y: 2, width: 31.5, height: 18 });
  near(face(rows, 'marquee').width, 35);
  near(face(rows, 'marquee').height, 6.5);
  const guide = required(face(rows, 'front').openings[0]);
  assert.ok(!guide.verified);
  assert.match(guide.name, /envelope/);
  cover.opening.width = null;
  required(equipment.marquee).mode = 'screen';
  const incomplete = artFaces(d, { ...c, equipment });
  assert.ok(!incomplete.some((f) => f.id === 'marquee'));
  assert.ok(!face(incomplete, 'display').openings.some((o) => o.verified));
  assert.match(artWarnings({ ...c, equipment }).join(' '), /Digital marquee/);
  display.cover = null;
  speaker.body = { x: 2.75, y: 18, z: 20, width: 4, height: 3, depth: 2, tilt: 0 };
  const projected = artFaces(d, { ...c, equipment });
  assert.deepEqual(
    face(projected, 'display').openings.map((o) => o.verified),
    [false],
  );
  assert.deepEqual(
    face(projected, 'left').openings.map((o) => o.verified),
    [false],
  );
  assert.deepEqual(face(projected, 'right').openings, []);
});

void test('artwork projects a pinned controller or measured mount without adopting edits from a different controller', async () => {
  const d = defaultDesign(),
    c = await newCabinet(true, d);
  const edited = { ...d, panel: { ...d.panel, width: 25 } };
  const f = face(artFaces(edited, c), 'controller');
  near(f.width, 18);
  near(required(f.pose).origin.x, (38.5 - 18) / 2);
  const enclosure = await current(
    await createEnclosure(
      {
        id: 'fixed',
        label: 'Deck',
        datumLabel: 'Rear corner',
        mountingMode: 'cabinet-mounted',
        accessStrategy: 'hinged-top',
        body: { kind: 'cabinet-provided' },
        pose: { x: 0, y: 0, zRear: 3.75, zFront: 3 },
      },
      edited,
    ),
  );
  const mount = await mountSource(enclosure, c.shell);
  const actual = face(artFaces(d, { ...c, mount }), 'controller');
  const fit = required(required(fitMount(c.shell, mount)).items[0]);
  near(actual.width, 25);
  const { origin, down } = required(actual.pose);
  near(origin.z, required(fit.rear));
  near(origin.z + actual.height * down.z, required(fit.front));
});

void test('reordering two dock stations leaves artwork on the original physical panel', async () => {
  const d = defaultDesign(),
    c = await newCabinet(true);
  const enclosure = await current(
    await createEnclosure(
      {
        id: 'portable',
        label: 'Shared case',
        datumLabel: 'Rear corner',
        mountingMode: 'dockable',
        accessStrategy: 'hinged-top',
        body: {
          kind: 'rectangular',
          width: 18,
          depth: 12,
          rearTop: 3,
          frontTop: 3,
          wallThickness: null,
          baseThickness: null,
          usableInterior: null,
        },
        pose: { x: 0, y: 0, zRear: 3.75, zFront: 3.75 },
      },
      d,
    ),
  );
  const source = await pinEnclosure(enclosure);
  const a = newSlot('First', source.digest),
    b = newSlot('Second <&>', source.digest);
  b.at.x = 18.5;
  async function rows(slots: (typeof a)[]) {
    const dock = { ...newDock(), sources: [source], slots };
    const mount = await mountSource(dock, c.shell);
    return artFaces(d, { ...c, mount });
  }
  const first = await rows([a, b]),
    second = await rows([b, a]);
  const id = 'controller-' + b.id;
  near(
    required(face(first, id).pose).origin.x,
    required(face(first, 'controller-' + a.id).pose).origin.x + 18.5,
  );
  assert.deepEqual(face(first, id).pose, face(second, id).pose);
  assert.match(
    artPreview(second, () => ''),
    /Second &lt;&amp;&gt;/,
  );
});

void test('assembled artwork projects the same control centers and shows the correct handed surfaces', async () => {
  const d = defaultDesign(),
    c = await newCabinet(true);
  const render = (f: ArtFace) =>
    '<path fill="#257ffa" fill-rule="evenodd" d="' +
    f.path +
    f.openings
      .filter((o) => o.verified)
      .map((o) => o.path)
      .join('') +
    '"/>';
  const faces = artFaces(d, c);
  const left = artPreview(faces, render, -32, 20);
  assert.ok(left.includes(face(faces, 'left').path));
  assert.ok(left.includes(face(faces, 'marquee').path));
  assert.ok(!left.includes(face(faces, 'right').path));
  assert.ok(artPreview(faces, render, 32, 20).includes(face(faces, 'right').path));
  assert.doesNotMatch(left, /NaN|Infinity/);
  const top = artPreview(artFaces(d), render, 0, 90);
  // 18 × 12 in plus 4% of the longest edge on each side. Render at 20 px/in.
  const bytes = await sharp(Buffer.from(top))
    .resize(389, 269, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer();
  const alpha = (x: number, y: number) =>
    bytes[(Math.round((y + 0.72) * 20) * 389 + Math.round((x + 0.72) * 20)) * 4 + 3];
  assert.equal(alpha(3, 6), 255);
  for (const p of d.parts) assert.equal(alpha(p.x, p.y), 0, p.label);
});
