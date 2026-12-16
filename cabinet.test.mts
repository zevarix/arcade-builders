import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign } from './.build/editor/model.mjs';
import {
  newCabinet,
  cabinetCodec,
  inspectShell,
  setPitch,
  spansAt,
  validateCabinet,
  pitchForLength,
} from './.build/editor/editor/cabinet-model.mjs';
import { createDraftStore } from './.build/editor/editor/enclosure-storage.mjs';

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
