import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { artFaces } from '../../.build/editor/editor/art-masks.mjs';
import {
  emptyArtwork,
  layerLimit,
  newLayer,
  placement,
  references,
  separateAll,
  validateProject,
} from '../../.build/editor/editor/art-model.mjs';
import { ArtState } from '../../.build/editor/editor/art-state.mjs';
import { required } from '../tooling-helpers.mts';

void test('separating every face uses the original wrap, even when the reflected side comes first', async () => {
  const design = defaultDesign(),
    cabinet = await newCabinet(true);
  const faces = artFaces(design, cabinet);
  const selected = ['right', 'front', 'left', 'marquee'].map((id) =>
    required(faces.find((f) => f.id === id)),
  );
  const source = {
    id: 'a'.repeat(64),
    pixelWidth: 900,
    pixelHeight: 400,
    name: 'Horizon.png',
    type: 'image/png',
  } as const;
  for (const kind of ['image', 'pattern', 'text'] as const) {
    const layer = {
      ...newLayer(kind, selected, kind === 'image' ? source : undefined),
      mirror: true,
      x: -2.25,
      y: 5.125,
      angle: 15,
      crop: 4,
      opacity: 0.8,
    };
    const original = structuredClone(layer);
    const copies = separateAll(layer, faces);
    assert.deepEqual(layer, original);
    assert.equal(copies.length, selected.length);
    assert.equal(copies[0]?.id, layer.id);
    assert.equal(new Set(copies.map((c) => c.id)).size, selected.length);
    for (const [index, face] of selected.entries()) {
      const copy = required(copies[index]);
      const before = placement(layer, face, faces),
        after = placement(copy, face, faces);
      assert.ok(Math.abs(before.x - after.x) < 1e-8 && Math.abs(before.y - after.y) < 1e-8);
      assert.equal(after.flip, face.id === 'right' && kind !== 'text');
      assert.deepEqual(copy, {
        ...layer,
        faces: [face.id],
        mirror: false,
        flipped: before.flip,
        id: copy.id,
        x: copy.x,
        y: copy.y,
      });
    }
    const project = await validateProject({
      version: 1,
      design,
      cabinet,
      artwork: { ...emptyArtwork(), layers: copies },
    });
    assert.deepEqual(project.artwork.layers, copies);
    assert.deepEqual(references(project), kind === 'image' ? [source] : []);
  }
});

void test('a missing face, locked layer or full stack cannot leave a half-separated wrap', async () => {
  const state = new ArtState({
    version: 1,
    design: defaultDesign(),
    cabinet: await newCabinet(true),
    artwork: emptyArtwork(),
  });
  const faces = state.faces.slice(0, 3);
  const layer = newLayer('pattern', faces);
  assert.throws(() => separateAll({ ...layer, locked: true }, faces), /unlocked/);
  assert.throws(() => separateAll(layer, faces.slice(0, -1)), /missing/);
  assert.throws(() => separateAll(newLayer('text', faces.slice(0, 1)), faces), /linked/);
  const rows = Array.from({ length: layerLimit - 1 }, () => newLayer('text', faces.slice(0, 1)));
  state.insert([...rows, layer]);
  const before = structuredClone(state.art),
    history = state.undo.length;
  assert.throws(
    () => state.change({ ...state.art, layers: [...rows, ...separateAll(layer, faces)] }),
    /up to/,
  );
  assert.deepEqual(state.art, before);
  assert.equal(state.undo.length, history);
  assert.equal(state.layer?.id, layer.id);
});
