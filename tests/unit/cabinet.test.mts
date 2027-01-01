import sharp from 'sharp';
import {
  initialSurfaces,
  faces,
  ART_LIMIT,
  artworkBytes,
} from '../../.build/editor/editor/surface-model.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  newCabinet,
  cabinetCodec,
  cabinetStructure,
  inspectShell,
  setPitch,
  spansAt,
  validateCabinet,
  pitchForLength,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { createDraftStore } from '../../.build/editor/editor/enclosure-storage.mjs';

void test('surface finishes are portable visual plans and require an explicit snapshot for placement', async () => {
  const c = await newCabinet(true, defaultDesign());
  const surfaces = initialSurfaces();
  assert.equal(surfaces.faces.left.visible, true);
  assert.equal(surfaces.faces.front.visible, false);
  assert.equal(surfaces.faces.left.texture, 'plain');
  surfaces.preview = true;
  surfaces.faces.front = { visible: true, texture: 'walnut', color: '#ae6331', art: null };
  const design = { ...c, schemaVersion: 3 as const, surfaces };
  const parsed = await cabinetCodec.parse(await cabinetCodec.serialize(design));
  assert.deepEqual(parsed, design);
  assert.deepEqual(inspectShell(parsed.shell), inspectShell(c.shell));
  assert.ok(Object.isFrozen(parsed.surfaces?.faces.front));
  for (const patch of [
    { schemaVersion: 1 },
    { source: null },
    { surfaces: {} },
    { surfaces: { ...surfaces, preview: 1 } },
  ])
    await assert.rejects(validateCabinet({ ...design, ...patch }));
  for (const bad of [
    { visible: false },
    { visible: 0 },
    { color: 'url(#foo)' },
    { art: 'https://example.com/' },
    { art: 'data:image/png;base64,SGVsbG8=' },
    { art: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { texture: 'glass' },
    { extra: 42 },
  ])
    await assert.rejects(
      validateCabinet({
        ...design,
        surfaces: {
          ...surfaces,
          faces: { ...surfaces.faces, left: { ...surfaces.faces.left, ...bad } },
        },
      }),
    );
});
void test('upright profile and pitched ledge use finished dimensions', async () => {
  const { shell } = await newCabinet(true);
  const model = inspectShell(shell);
  assert.deepEqual([model.width, model.depth, model.height, model.inside], [38.5, 28, 72, 37]);
  assert.equal(model.inside && model.inside * 25.4, 939.8);
  assert.equal(model.run, 12);
  assert.equal(model.drop, 1.5);
  assert.equal(model.length, Math.hypot(12, 1.5));
  assert.deepEqual(model.profile[2], { y: 28, z: 34.5 });
  assert.deepEqual(spansAt(model.profile, 35), [[0, 24]]);
  assert.deepEqual(spansAt(model.profile, 36), [[0, 16]]);
  assert.deepEqual(spansAt(model.profile, 63), [[0, 15]]);
  assert.deepEqual(spansAt(model.profile, 73), []);
  assert.equal(inspectShell({ ...shell, left: null }).inside, null);
  const concave = inspectShell({ ...shell, front: 40 });
  assert.equal(spansAt(concave.profile, 38).length, 2);
  assert.equal(inspectShell({ ...shell, front: null }).pitch, null);
  assert.equal(inspectShell(setPitch(shell, 0)).front, 36);
  assert.ok(
    Math.abs((setPitch(shell, (Math.atan(1 / 8) * 180) / Math.PI).front ?? 0) - 34.5) < 1e-8,
  );
  assert.ok(Math.abs(pitchForLength(Math.hypot(12, 1.5), 1.5).run - 12) < 1e-8);
  assert.throws(() => pitchForLength(12, -12));
  assert.throws(() => setPitch(shell, 90));
  assert.throws(() => inspectShell({ ...shell, run: 0 }));
});
void test('unknowns, profile conflicts and hostile imports remain distinct', async () => {
  const blank = await newCabinet(false);
  assert.equal(inspectShell(blank.shell).profile.length, 0);
  const doc = await newCabinet(true);
  for (const patch of [
    { width: 1 },
    { rear: -1 },
    { front: 0 },
    { rakeY: 28, rakeZ: 10 },
    { base: 2, front: 65, rakeY: 50 },
    { crownY: 0 },
    { rakeY: 16, rakeZ: 36 },
    { height: 63 },
    { run: Infinity },
  ]) {
    await assert.rejects(validateCabinet({ ...doc, shell: { ...doc.shell, ...patch } }));
  }
  for (const patch of [
    { kind: 'panel' },
    { schemaVersion: 9 },
    { units: 'mm' },
    { shell: { ...doc.shell, unsupported: 3 } },
    { extra: true },
    { source: {} },
  ])
    await assert.rejects(validateCabinet({ ...doc, ...patch }));
  await assert.rejects(cabinetCodec.parse(' '.repeat(2097153)));
});
void test('cabinet snapshots and revision recovery survive failures without mutating the controller', async () => {
  const controller = defaultDesign(),
    doc = await newCabinet(true, controller);
  const json = await cabinetCodec.serialize(doc);
  assert.deepEqual(await cabinetCodec.parse(json), doc);
  assert.ok(doc.source);
  await assert.rejects(validateCabinet({ ...doc, source: { ...doc.source, sha256: 'changed' } }));
  assert.deepEqual(controller, defaultDesign());
  let raw: string | undefined,
    full = false;
  const store = createDraftStore(
    {
      read() {
        return Promise.resolve(raw);
      },
      commit(expected, next) {
        assert.equal(raw, expected);
        if (full) return Promise.reject(Error('Quota'));
        raw = next;
        return Promise.resolve();
      },
    },
    cabinetCodec,
  );
  await store.save(0, doc);
  const other = await newCabinet(false);
  full = true;
  await assert.rejects(store.save(1, other), /Quota/);
  assert.deepEqual((await store.read()).active, doc);
  full = false;
  await store.save(1, other);
  await assert.rejects(store.save(1, doc), /another tab/);
  assert.deepEqual((await store.restore(2, 1)).active, doc);
});

void test('large cabinet artwork remains portable and recoverable within its separate budget', async () => {
  const original = await newCabinet(true);
  const surfaces = initialSurfaces();
  const doc = { ...original, schemaVersion: 3 as const, surfaces };
  const png = await sharp('brand/banner-original.png')
    .resize(1024, 1024)
    .ensureAlpha()
    .png()
    .toBuffer();
  const image = 'data:image/png;base64,' + png.toString('base64');
  for (const key of faces.slice(0, 4)) surfaces.faces[key].art = image;
  assert.ok(artworkBytes(surfaces) > 8 * 1024 * 1024);
  const raw = await cabinetCodec.serialize(doc);
  assert.ok((await cabinetCodec.parse(raw)).surfaces?.faces.left.art === image);
  let wire: string | undefined;
  const store = createDraftStore(
    {
      read: () => Promise.resolve(wire),
      commit(expected, value) {
        assert.equal(expected === wire, true);
        wire = value;
        return Promise.resolve();
      },
    },
    cabinetCodec,
  );
  await store.save(0, doc);
  await store.save(1, original);
  const restored = await store.restore(2, 1);
  assert.ok(restored.active?.surfaces?.faces.right.art === image);
  for (const key of faces) surfaces.faces[key].art = image;
  assert.ok(artworkBytes(surfaces) > ART_LIMIT);
  assert.throws(() => cabinetStructure(doc), /artwork exceeds/);
  await assert.rejects(cabinetCodec.serialize(doc));
  assert.ok((await store.read()).active?.surfaces?.faces.left.art === image);
});
