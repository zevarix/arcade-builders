import test from 'node:test';
import assert from 'node:assert/strict';
import { readDesign, saveDesign } from './.build/editor/editor/storage.mjs';
import { defaultDesign, normalizeDesign } from './.build/editor/model.mjs';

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
      design: base,
      message: 'New design - edits auto-save on this device',
    });
    for (const version of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const) {
      const d = normalizeDesign({ ...base, version });
      assert.equal(saveDesign(d), true);
      assert.deepEqual(readDesign().design, d);
      assert.equal(values.size, version);
      assert.equal(values.get(key(version)), JSON.stringify(d));
    }
    assert.equal(readDesign().message, 'Saved version-eleven design locally on this device');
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
      ...[11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((v) => 'remove:' + key(v)),
    ]);
    assert.equal(values.size, 1);
    assert.deepEqual(readDesign(), { design: base, message: 'Saved locally on this device' });
    const v2 = normalizeDesign({ ...base, version: 2 });
    const v3 = normalizeDesign({ ...base, version: 3 });
    assert.equal(saveDesign(v2), true);
    assert.equal(saveDesign(v3), true);
    values.set(key(7), '{');
    const corrupt = new Map(values);
    assert.match(readDesign().message, /Saved design unavailable/);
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
