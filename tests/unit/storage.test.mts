import test from 'node:test';
import assert from 'node:assert/strict';
import { readDesign, saveDesign } from '../../.build/editor/editor/storage.mjs';
import { defaultDesign, normalizeDesign, starterFightStick } from '../../.build/editor/model.mjs';

void test('versioned storage preserves snapshots, precedence and write-before-retire behavior', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  const operations: string[] = [];
  let failWrite = false;
  let failRemove = false;
  const key = (v: number) => 'arcade-planner/design-v' + v;
  const fake: Storage = {
    get length() {
      return values.size;
    },
    key: (index) => Array.from(values.keys())[index] ?? null,
    getItem: (name) => values.get(name) ?? null,
    setItem(name, value) {
      operations.push('set:' + name);
      if (failWrite) throw Error('storage full');
      values.set(name, value);
    },
    removeItem(name) {
      operations.push('remove:' + name);
      if (failRemove) throw Error('storage blocked');
      values.delete(name);
    },
    clear: () => values.clear(),
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: fake });
  try {
    const base = defaultDesign();
    assert.deepEqual(readDesign(), {
      design: starterFightStick(),
      message: 'New design - edits auto-save on this device',
    });
    for (const version of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const) {
      const d = normalizeDesign({ ...base, version });
      assert.equal(saveDesign(d), true);
      assert.deepEqual(readDesign().design, d);
      assert.equal(values.size, version);
      assert.equal(values.get(key(version)), JSON.stringify(d));
    }
    assert.equal(readDesign().message, 'Saved version-twelve design locally on this device');
    const before = new Map(values);
    operations.length = 0;
    failWrite = true;
    assert.equal(saveDesign(base), false);
    assert.deepEqual(values, before);
    assert.deepEqual(operations, ['set:' + key(1)]);
    failWrite = false;
    failRemove = true;
    assert.equal(saveDesign(base), false);
    assert.deepEqual(values, before);
    failRemove = false;
    operations.length = 0;
    assert.equal(saveDesign(base), true);
    assert.deepEqual(operations, [
      'set:' + key(1),
      ...[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((v) => 'remove:' + key(v)),
    ]);
    assert.equal(values.size, 1);
    assert.deepEqual(readDesign(), { design: base, message: 'Saved locally on this device' });
    const v2 = normalizeDesign({ ...base, version: 2 });
    const v3 = normalizeDesign({ ...base, version: 3 });
    assert.equal(saveDesign(v2), true);
    assert.equal(saveDesign(v3), true);
    values.set(key(7), '{');
    const corrupt = new Map(values);
    const unavailable = readDesign();
    assert.equal(unavailable.problem, true);
    assert.match(unavailable.message, /Saved design unavailable/);
    assert.deepEqual(values, corrupt);
    values.set(key(7), JSON.stringify(v3));
    assert.match(readDesign().message, /Saved design unavailable/);
    values.delete(key(7));
    assert.deepEqual(readDesign().design, v3);
    assert.equal(saveDesign(v2), true);
    assert.deepEqual(readDesign().design, v2);
    assert.equal(values.get(key(3)), undefined);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

void test('library snapshots preserve legacy design versions and reject stale mutation or automatic pruning', async () => {
  const { emptyLibrary, changeLibrary, validateLibrary, findRevision } =
    await import('../../.build/editor/editor/library-model.mjs');
  const base = defaultDesign();
  const snapshot = {
    ...base,
    version: 11 as const,
    clearances: { surfaceGap: 0.5, surfaceEdge: null, undersideGap: null, undersideEdge: null },
  };
  const first = changeLibrary(emptyLibrary(), {
    kind: 'create',
    name: 'First cabinet',
    revision: 'Original',
    design: snapshot,
  });
  assert.equal(first.generation, 1);
  const p = first.projects[0],
    r = p?.revisions[0];
  assert.ok(p && r);
  assert.deepEqual(r.design, snapshot);
  const second = changeLibrary(first, {
    kind: 'append',
    projectId: p.id,
    revision: 'Revised',
    design: { ...snapshot, panel: { ...snapshot.panel, width: 35 } },
  });
  assert.equal(second.projects[0]?.revisions.length, 2);
  assert.deepEqual(second.projects[0]?.revisions[0], r);
  const copy = changeLibrary(second, { kind: 'duplicate', revisionId: r.id, name: 'Copy' });
  assert.equal(copy.projects.length, 2);
  assert.notEqual(copy.projects[1]?.id, p.id);
  assert.deepEqual(copy.projects[1]?.revisions[0]?.design, snapshot);
  const recovered = changeLibrary(copy, { kind: 'recover', revisionId: r.id, draft: base });
  assert.equal(recovered.recovery.length, 1);
  assert.deepEqual(recovered.recovery[0]?.design, base);
  assert.deepEqual(findRevision(recovered, r.id)?.design, snapshot);
  const again = changeLibrary(recovered, { kind: 'recover', revisionId: r.id, draft: base });
  assert.equal(again.recovery.length, 1);
  assert.throws(
    () => changeLibrary(again, { kind: 'recover', revisionId: 'missing', draft: base }),
    /Revision/,
  );
  assert.throws(
    () => changeLibrary(again, { kind: 'create', name: ' ', revision: 'Original', design: base }),
    /name/i,
  );
  let many = first;
  for (let n = 1; n < 16; n++)
    many = changeLibrary(many, {
      kind: 'append',
      projectId: p.id,
      revision: 'R' + n,
      design: base,
    });
  assert.equal(many.projects[0]?.revisions.length, 16);
  assert.throws(
    () =>
      changeLibrary(many, { kind: 'append', projectId: p.id, revision: 'Overflow', design: base }),
    /16 revisions/,
  );
  assert.equal(many.projects[0]?.revisions.length, 16);
  assert.throws(() => validateLibrary({ ...many, version: 2 }), /library/i);
  assert.throws(() => validateLibrary({ ...many, projects: [p, p] }), /identity/i);
  const deleted = changeLibrary(again, { kind: 'deleteRevision', revisionId: r.id });
  assert.equal(findRevision(deleted, r.id), undefined);
  assert.equal(deleted.projects[0]?.revisions.length, 1);
  const removed = changeLibrary(deleted, { kind: 'deleteProject', projectId: p.id });
  assert.equal(removed.projects.length, 1);
  assert.deepEqual(removed.recovery, deleted.recovery);
  assert.deepEqual(validateLibrary(JSON.parse(JSON.stringify(removed)) as unknown), removed);
  let full = first;
  for (let i = 0; i < 12; i++)
    full = changeLibrary(full, {
      kind: 'recover',
      revisionId: r.id,
      draft: { ...base, panel: { ...base.panel, width: 20 + i } },
    });
  assert.equal(full.recovery.length, 12);
  assert.throws(
    () =>
      changeLibrary(full, {
        kind: 'recover',
        revisionId: r.id,
        draft: { ...base, panel: { ...base.panel, width: 40 } },
      }),
    /Recovery is full/,
  );
  const invalid = structuredClone(first);
  Object.assign(invalid.projects[0]?.revisions[0]?.design ?? {}, { unexpected: true });
  assert.throws(() => validateLibrary(invalid), /Invalid saved revision geometry/);
});
