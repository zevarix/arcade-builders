import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  imageCoverage,
  imagePpi,
  layerBounds,
  sizeImage,
} from '../../.build/editor/editor/art-fit.mjs';
import { facePrint } from '../../.build/editor/editor/art-print.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { artFaces, type ArtFace } from '../../.build/editor/editor/art-masks.mjs';
import {
  bounds,
  emptyArtwork,
  layerLimit,
  newLayer,
  placement,
  references,
  targets,
  unlink,
  validateLayer,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { renderArtwork, layerTransform } from '../../.build/editor/editor/art-render.mjs';
import { ArtState, fromController } from '../../.build/editor/editor/art-state.mjs';
import type { ArtSource } from '../../.build/editor/editor/art-sources.mjs';
import { required } from '../tooling-helpers.mts';

const source: ArtSource = {
  id: 'a'.repeat(64),
  pixelWidth: 1800,
  pixelHeight: 600,
  name: 'Sky.png',
  type: 'image/png',
};
const face = (rows: ArtFace[], id: string) => required(rows.find((f) => f.id === id));
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b);

void test('a linked illustration uses one continuous physical origin, independent of face order and print settings', async () => {
  const design = defaultDesign(),
    cabinet = await newCabinet(true);
  const faces = artFaces(design, cabinet);
  const left = face(faces, 'left'),
    front = face(faces, 'front');
  const art = emptyArtwork();
  const row = { ...newLayer('image', [left, front], source), x: -2, y: 7 };
  art.layers.push(row);
  const box = bounds(targets(row, faces));
  assert.equal(box.width, left.width + front.width);
  assert.equal(box.height, left.height);
  near(row.width / row.height, 3);
  near(row.height, box.height);
  const a = placement(row, left, faces),
    b = placement(row, front, [...faces].reverse());
  near(a.x, box.width / 2 - 2);
  near(a.y, box.height / 2 + 7);
  near(a.x - left.width, b.x);
  near(a.y + left.y, b.y + front.y);
  const body = renderArtwork(art, faces, design, cabinet);
  const urls = new Map([[source.id, 'blob:preview']]);
  const before = body(front, urls, 'front');
  art.print.mode = 'tile';
  art.print.width = 8.5;
  assert.equal(renderArtwork(art, faces, design, cabinet)(front, urls, 'front'), before);
  assert.throws(() => newLayer('pattern', []), /measured/);
});

void test('mirrored sides use the left anchor and reflect images while lettering remains readable', async () => {
  const faces = artFaces(defaultDesign(), await newCabinet(true));
  const left = face(faces, 'left'),
    right = face(faces, 'right');
  const row = {
    ...newLayer('image', [left], source),
    faces: ['right', 'left'],
    mirror: true,
    x: 3,
    y: -4,
    angle: 12,
  };
  assert.deepEqual(targets(row, faces), [left]);
  assert.deepEqual(placement(row, left, faces), { x: 17, y: 32, flip: false });
  assert.deepEqual(placement(row, right, faces), { x: 11, y: 32, flip: true });
  assert.match(layerTransform(row, right, faces), /scale\(-1 1\) rotate\(12\)/);
  const text = { ...newLayer('text', [left, right]), mirror: true, flipped: true, x: 3 };
  for (const target of [left, right]) assert.equal(placement(text, target, faces).flip, false);
  assert.equal(placement(text, right, faces).x, 11);
  assert.deepEqual(targets(row, [right]), [right]);
  assert.equal(placement(row, right, [right]).flip, false);
});

void test('unlinking any face leaves every placement and reflection intact, including a mirrored side plus front', async () => {
  const faces = artFaces(defaultDesign(), await newCabinet(true)).reverse();
  const left = face(faces, 'left'),
    right = face(faces, 'right'),
    front = face(faces, 'front');
  for (const linked of [
    [left, right],
    [left, right, front],
    [left, right, front, face(faces, 'marquee')],
  ]) {
    for (const selected of linked) {
      for (const mirror of [true, false]) {
        for (const kind of ['pattern', 'text'] as const) {
          const row = {
            ...newLayer(kind, linked),
            x: -3.2,
            y: 0.35,
            angle: 18,
            crop: 10,
            mirror,
            flipped: true,
          };
          const original = structuredClone(row);
          const split = unlink(row, selected, faces);
          assert.deepEqual(row, original);
          assert.equal(split[0]?.id, row.id);
          assert.deepEqual(split[1]?.faces, [selected.id]);
          assert.equal(split.length, mirror && selected === left && linked.length > 2 ? 3 : 2);
          assert.equal(new Set(split.map((l) => l.id)).size, split.length);
          for (const target of linked) {
            const group = split.filter((l) => l.faces.includes(target.id));
            assert.equal(group.length, 1);
            const copy = required(group[0]);
            const before = placement(row, target, faces),
              after = placement(copy, target, faces);
            near(before.x, after.x);
            near(before.y, after.y);
            assert.equal(before.flip, after.flip);
            assert.equal(copy.crop, row.crop);
            assert.equal(copy.angle, row.angle);
          }
        }
      }
    }
  }
  const pair = newLayer('pattern', [left, right]);
  assert.throws(() => unlink({ ...pair, locked: true }, right, faces), /unlocked/);
  assert.throws(() => unlink(pair, front, faces), /linked/);
  assert.throws(() => unlink(pair, left, [left]), /missing/);
});

void test('geometry updates re-center in inches without rewriting art or binding dormant faces to another surface', async () => {
  const design = defaultDesign();
  const state = new ArtState(fromController(design));
  const layer = { ...newLayer('color', state.faces), x: 2, y: 1 };
  state.insert([layer]);
  const resized = { ...design, panel: { ...design.panel, width: 26 } };
  state.geometry(resized);
  const panel = required(state.face);
  assert.equal(placement(layer, panel, state.faces).x, 15);
  assert.equal(state.layer?.width, 18);
  const cabinet = await newCabinet(true);
  state.geometry(resized, cabinet);
  assert.deepEqual(state.dormant, ['controller']);
  const sign = required(state.face);
  assert.equal(
    renderArtwork(state.art, state.faces, resized, cabinet)(sign, new Map(), 'sign'),
    '',
  );
  state.insert([newLayer('text', [sign])]);
  state.travel(true);
  assert.deepEqual(state.art.layers, [layer]);
  state.geometry(design);
  assert.deepEqual(state.dormant, []);
  assert.equal(placement(layer, required(state.face), state.faces).x, 11);
  state.travel(false);
  assert.deepEqual(state.dormant, ['marquee']);
});

void test('project validation enforces finite geometry, distinct layer IDs and consistent source metadata', async () => {
  const design = defaultDesign(),
    faces = artFaces(design);
  const a = newLayer('image', faces, source),
    b = newLayer('image', faces, source);
  const project: ArtProject = {
    version: 1,
    design,
    artwork: { ...emptyArtwork(), layers: [a, b] },
  };
  const checked = await validateProject(structuredClone(project));
  assert.deepEqual(checked.artwork.layers, [a, b]);
  assert.deepEqual(references(checked), [source]);
  for (const change of [
    { id: 'x" onload="x' },
    { color: 'url(#a)' },
    { accent: '#abc' },
    { kind: 'script' },
    { faces: [] },
    { faces: ['left', 'left'] },
    { faces: ['left>'] },
    { width: 0 },
    { height: Infinity },
    { x: NaN },
    { y: '0' },
    { opacity: 2 },
    { angle: -361 },
    { crop: 50 },
    { spacing: -2 },
    { hidden: 0 },
    { locked: '1' },
    { mirror: null },
    { flipped: 'true' },
    { text: 'a'.repeat(121) },
    { source: { ...source, type: 'image/svg+xml' } },
  ])
    assert.throws(() => validateLayer({ ...a, ...change }));
  const invalid = (changes: object) =>
    validateProject({ ...project, artwork: { ...project.artwork, ...changes } });
  await assert.rejects(invalid({ layers: [a, a] }), /Duplicate/);
  await assert.rejects(
    invalid({ layers: Array.from({ length: layerLimit + 1 }, () => a) }),
    /too many/,
  );
  await assert.rejects(
    invalid({ layers: [a, { ...b, source: { ...source, pixelWidth: 900 } }] }),
    /Conflicting/,
  );
  await assert.rejects(invalid({ imported: ['left:bogus'] }), /legacy/);
  await assert.rejects(invalid({ imported: ['x'.repeat(81) + ':' + source.id] }), /legacy/);
  await assert.rejects(validateProject({ ...project, version: 2 }), /version/);
});

void test('project imports check artwork metadata against controller images before migration', async () => {
  const matching = { ...source, pixelWidth: 100, pixelHeight: 100 };
  const design = {
    ...defaultDesign(),
    version: 10 as const,
    panelImage: {
      id: source.id,
      pixelWidth: 100,
      pixelHeight: 100,
      x: 0,
      y: 0,
      width: 10,
      angle: 0,
      opacity: 1,
    },
  };
  const layer = newLayer('image', artFaces(design), matching);
  const project: ArtProject = {
    version: 1,
    design,
    artwork: { ...emptyArtwork(), layers: [layer] },
  };
  assert.deepEqual(references(await validateProject(project)), [matching]);
  const cabinet = await newCabinet(true, design);
  for (const change of [{ pixelWidth: 200, pixelHeight: 200 }, { type: 'image/jpeg' }]) {
    const artwork = {
      ...project.artwork,
      layers: [{ ...layer, source: { ...matching, ...change } }],
    };
    await assert.rejects(validateProject({ ...project, artwork }), /Inconsistent dimensions/);
    await assert.rejects(
      validateProject({ ...project, design: defaultDesign(), cabinet, artwork }),
      /Inconsistent dimensions/,
    );
  }
});

void test('shared SVG escapes user lettering, rejects foreign image URLs and leaves hidden ink out of crops', () => {
  const design = defaultDesign(),
    faces = artFaces(design),
    panel = required(faces[0]);
  const text = {
    ...newLayer('text', faces),
    text: '</text><script>&"\u0001\ud800',
    crop: 10,
    width: 10,
    height: 2,
  };
  const hidden = { ...newLayer('text', faces), text: 'HIDDEN', hidden: true };
  const clear = { ...newLayer('text', faces), text: 'CLEAR', opacity: 0 };
  const image = newLayer('image', faces, source);
  const render = renderArtwork(
    { ...emptyArtwork(), layers: [text, hidden, clear, image] },
    faces,
    design,
  );
  const svg = render(panel, new Map([[source.id, 'blob:preview']]), 'panel');
  assert.match(svg, /&lt;\/text&gt;&lt;script&gt;&amp;&quot;\ufffd\ufffd/);
  assert.doesNotMatch(svg, /<script|HIDDEN|CLEAR/);
  assert.match(svg, /width="8" height="1\.6"/);
  assert.ok(svg.includes('clip-path="url(#panel-' + text.id + '-crop)"'));
  assert.ok(svg.indexOf('<text') < svg.indexOf('<image'));
  for (const url of [
    'https://example.com/test.png',
    'blob:test" onload="x',
    'data:image/svg+xml;base64,AAAA',
  ])
    assert.throws(() => render(panel, new Map([[source.id, url]]), 'panel'), /image source/);
});

void test('undoing an automatic image import survives a workspace change without losing redo', async () => {
  const design = defaultDesign();
  const state = new ArtState(fromController(design));
  state.insert([newLayer('text', state.faces)]);
  const panelImage = {
    id: source.id,
    pixelWidth: source.pixelWidth,
    pixelHeight: source.pixelHeight,
    x: 9,
    y: 6,
    width: 18,
    angle: 0,
    opacity: 1,
  };
  state.geometry({ ...design, panelImage });
  await state.migrate();
  assert.deepEqual(
    state.art.layers.map((l) => l.kind),
    ['image', 'text'],
  );
  state.travel(true);
  await state.migrate();
  assert.deepEqual(
    state.art.layers.map((l) => l.kind),
    ['text'],
  );
  assert.equal(state.redo.length, 1);
  state.travel(false);
  const second = 'b'.repeat(64);
  state.geometry({ ...design, panelImage: { ...panelImage, id: second } });
  await state.migrate();
  assert.deepEqual(
    state.art.layers.map((l) => l.source?.id),
    [source.id, second, undefined],
  );
});

void test('Fit and fill restore the source ratio, keep crop, angle and flip, and form a single undo step', () => {
  const design = defaultDesign();
  const state = new ArtState({ version: 1, design, artwork: emptyArtwork() });
  const {
    faces,
    art: { print },
  } = state;
  const image = {
    ...newLayer('image', faces, source),
    width: 20,
    height: 14,
    x: 1,
    y: -2,
    crop: 25,
    angle: 90,
    flipped: true,
  };
  state.insert([image]);
  const fit = sizeImage(image, faces, print, 'fit');
  near(fit.width, 24);
  near(fit.height, 8);
  near(imagePpi(source, fit), 75);
  assert.equal(fit.x, 0);
  assert.equal(fit.y, 0);
  assert.equal(fit.crop, 25);
  assert.equal(fit.angle, 90);
  assert.ok(fit.flipped);
  assert.equal(imageCoverage(fit, faces, print)[0]?.state, 'partial');
  const fill = sizeImage(image, faces, print, 'fill');
  near(fill.width, 108);
  near(fill.height, 36);
  assert.equal(imageCoverage(fill, faces, print)[0]?.state, 'short');
  const bleed = sizeImage(image, faces, print, 'bleed');
  near(bleed.width, 109.5);
  near(bleed.height, 36.5);
  assert.equal(imageCoverage(bleed, faces, print)[0]?.state, 'extended');
  state.edit(bleed);
  assert.deepEqual(state.layer, bleed);
  state.travel(true);
  assert.deepEqual(state.layer, image);
  state.travel(false);
  assert.deepEqual(state.layer, bleed);
  assert.equal(state.project.design, design);
  assert.equal(state.art.print, print);
});

void test('Quarter turns keep exact image density at the print threshold without hiding real shortfalls', () => {
  const faces = artFaces(defaultDesign());
  const { print } = emptyArtwork();
  for (const angle of [90, 180, 270, 360, -90]) {
    const portrait = angle % 180 !== 0;
    const pixels = {
      ...source,
      pixelWidth: portrait ? 1800 : 2700,
      pixelHeight: portrait ? 2700 : 1800,
    };
    const layer = sizeImage({ ...newLayer('image', faces, pixels), angle }, faces, print, 'fill');
    assert.equal(imagePpi(pixels, layer), 150);
    const larger = { ...layer, width: layer.width + 1e-10 };
    assert.equal(imagePpi(pixels, larger), pixels.pixelWidth / larger.width);
    assert.ok(imagePpi(pixels, larger) < print.ppi);
  }
});

void test('One rotated image fills linked and mirrored trim corners with independent bleed and wrap', async () => {
  const faces = artFaces(defaultDesign(), await newCabinet(true));
  const rows = ['left', 'front', 'right'].map((id) => face(faces, id));
  const { print } = emptyArtwork();
  print.faces['right'] = { ...facePrint(print, 'right'), bleed: 0.5, wrap: 1 };
  const original = { ...newLayer('image', rows, source), crop: 12.5, angle: -32, mirror: true };
  for (const mode of ['fill', 'bleed'] as const) {
    const sized = sizeImage(original, faces, print, mode);
    near(sized.width / sized.height, 3);
    const angle = (sized.angle * Math.PI) / 180;
    let tight = false;
    for (const f of rows) {
      const { x, y, flip } = placement(sized, f, faces);
      const side = facePrint(print, f.id);
      const pad = mode === 'bleed' ? side.wrap + side.bleed : 0;
      // Invert the SVG reflection then rotation at all four print corners.
      for (const px of [-pad, f.width + pad])
        for (const py of [-pad, f.height + pad]) {
          const dx = (px - x) * (flip ? -1 : 1),
            dy = py - y;
          const u = Math.cos(angle) * dx + Math.sin(angle) * dy;
          const v = Math.cos(angle) * dy - Math.sin(angle) * dx;
          const overlap = Math.min(
            sized.width * 0.375 - Math.abs(u),
            sized.height * 0.375 - Math.abs(v),
          );
          assert.ok(overlap >= -1e-8);
          if (overlap < 1e-8) tight = true;
        }
    }
    assert.ok(tight);
    if (mode === 'bleed')
      assert.ok(imageCoverage(sized, faces, print).every((row) => row.state === 'extended'));
  }
});

void test('Image sizing guards locks and missing faces, distinguishing gaps, clipped bounds and missing placements', () => {
  const faces = artFaces(defaultDesign());
  const { print } = emptyArtwork();
  const image = newLayer('image', faces, source);
  const missing = { ...image, faces: [...image.faces, 'left'] };
  for (const row of [
    missing,
    { ...image, locked: true },
    { ...image, hidden: true },
    { ...image, opacity: 0 },
    newLayer('text', faces),
  ]) {
    assert.throws(() => sizeImage(row, faces, print, 'fill'));
  }
  assert.equal(imageCoverage(missing, faces, print)[1]?.state, 'unavailable');
  const off = { ...image, x: 30 };
  assert.equal(imageCoverage(off, faces, print)[0]?.state, 'outside');
  assert.equal(imageCoverage({ ...image, crop: 1 }, faces, print)[0]?.state, 'partial');
  print.faces['controller'] = { ...facePrint(print, 'controller'), bleed: 0 };
  assert.equal(imageCoverage(image, faces, print)[0]?.state, 'trim');
  const rotated = { ...image, angle: 45, width: 6, height: 2, x: 12, y: 9 };
  assert.ok(layerBounds(rotated, required(faces[0]), faces).outside);
  assert.ok(!layerBounds({ ...rotated, x: 9, y: 6 }, required(faces[0]), faces).outside);
  assert.equal(imagePpi(source, { ...image, width: 6, height: 12 }), 50);
});

void test('Layer face labels follow mounted player names and keep missing IDs private', async () => {
  const cabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const state = new ArtState({ ...fromController(defaultDesign()), cabinet });
  const player = required(state.faces.find((f) => f.name === 'Controller · Player 1'));
  assert.match(player.id, /^controller-/);
  assert.equal(state.faceName(player.id), player.name);
  assert.equal(state.faceName('deck'), 'Control deck');
  assert.equal(state.faceName('underside'), 'Overhang');
  state.geometry(defaultDesign());
  assert.equal(state.faceName(player.id), 'Unavailable controller');
});
