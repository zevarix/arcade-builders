import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign } from './.build/editor/model.mjs';
import { newCabinet } from './.build/editor/editor/cabinet-model.mjs';
import { artFaces, type ArtFace } from './.build/editor/editor/art-masks.mjs';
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
} from './.build/editor/editor/art-model.mjs';
import { renderArtwork, layerTransform } from './.build/editor/editor/art-render.mjs';
import { ArtState, fromController } from './.build/editor/editor/art-state.mjs';
import type { ArtSource } from './.build/editor/editor/art-sources.mjs';
import { required } from './tests/tooling-helpers.mts';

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
