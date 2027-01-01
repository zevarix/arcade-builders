import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import {
  createEnclosure,
  serializeEnclosure,
} from '../../.build/editor/editor/enclosure-model.mjs';
import { createEnclosureDraftStore } from '../../.build/editor/editor/enclosure-storage.mjs';
import type { DraftBackend } from '../../.build/editor/editor/enclosure-storage.mjs';

const fixture = (label: string) =>
  createEnclosure(
    {
      id: 'draft-1',
      label,
      mountingMode: 'portable',
      accessStrategy: 'hinged-top',
      datumLabel: 'Rigid base',
      body: { kind: 'unknown' },
      pose: null,
    },
    normalizeDesign(defaultDesign()),
  );

function memory() {
  let raw: unknown;
  let fail = false;
  const backend: DraftBackend = {
    read: () => Promise.resolve(raw),
    commit: (expected, next) => {
      if (raw !== expected) return Promise.reject(Error('Draft changed in another tab.'));
      if (fail) return Promise.reject(Error('Storage quota exceeded.'));
      raw = next;
      return Promise.resolve();
    },
  };
  return {
    backend,
    store: createEnclosureDraftStore(backend),
    raw: () => raw,
    corrupt: (value: unknown) => {
      raw = value;
    },
    fail: () => {
      fail = true;
    },
  };
}

void test('explicit saves roundtrip frozen active drafts and preserve the outgoing saved snapshot', async () => {
  const f = memory(),
    a = await fixture('A'),
    b = await fixture('B');
  assert.deepEqual(await f.store.read(), { version: 1, generation: 0, active: null, recovery: [] });
  const first = await f.store.save(0, a);
  assert.equal(first.generation, 1);
  assert.deepEqual(first.active, a);
  assert.deepEqual(first.recovery, []);
  const second = await f.store.save(1, b);
  assert.equal(second.generation, 2);
  assert.deepEqual(second.active, b);
  assert.deepEqual(second.recovery, [{ id: 1, document: a }]);
  assert.deepEqual(await f.store.read(), second);
  assert.ok(Object.isFrozen(second));
  assert.ok(Object.isFrozen(second.recovery));
  assert.ok(Object.isFrozen(second.recovery[0]?.document.source.design.panel));
});

void test('identical explicit save is a no-op and recovery never silently removes existing snapshots', async () => {
  const f = memory(),
    a = await fixture('A'),
    b = await fixture('B'),
    c = await fixture('C');
  await f.store.save(0, a);
  const raw = f.raw();
  assert.equal((await f.store.save(1, a)).generation, 1);
  assert.equal(f.raw(), raw);
  await f.store.save(1, b);
  const restored = await f.store.restore(2, 1);
  assert.equal(restored.generation, 3);
  assert.deepEqual(restored.active, a);
  assert.deepEqual(restored.recovery, [
    { id: 1, document: a },
    { id: 2, document: b },
  ]);
  const changed = await f.store.save(3, c);
  assert.deepEqual(changed.recovery, restored.recovery);
  assert.deepEqual(changed.active, c);
  assert.equal(changed.generation, 4);
  const discarded = await f.store.discard(4, 2);
  assert.equal(discarded.generation, 5);
  assert.deepEqual(discarded.recovery, [{ id: 1, document: a }]);
  assert.deepEqual(discarded.active, c);
  await assert.rejects(f.store.discard(5, 2));
  await assert.rejects(f.store.restore(5, 999));
  assert.deepEqual(await f.store.read(), discarded);
});

void test('stale generations and racing commits cannot replace a newer draft', async () => {
  const f = memory(),
    a = await fixture('A'),
    b = await fixture('B'),
    c = await fixture('C');
  const secondStore = createEnclosureDraftStore(f.backend);
  await f.store.save(0, a);
  const race = await Promise.allSettled([f.store.save(1, b), secondStore.save(1, c)]);
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(race.filter((r) => r.status === 'rejected').length, 1);
  const winner = await f.store.read();
  assert.equal(winner.generation, 2);
  assert.ok(winner.active?.label === 'B' || winner.active?.label === 'C');
  assert.deepEqual(winner.recovery, [{ id: 1, document: a }]);
  const raw = f.raw();
  await assert.rejects(secondStore.save(1, a), /changed|stale/i);
  await assert.rejects(secondStore.restore(1, 1), /changed|stale/i);
  await assert.rejects(secondStore.discard(1, 1), /changed|stale/i);
  assert.equal(f.raw(), raw);
  assert.deepEqual(await secondStore.read(), winner);
});

void test('storage failure leaves the prior committed record and recovery untouched', async () => {
  const f = memory(),
    a = await fixture('A'),
    b = await fixture('B');
  await f.store.save(0, a);
  const before = f.raw();
  f.fail();
  await assert.rejects(f.store.save(1, b), /quota/);
  assert.equal(f.raw(), before);
  assert.deepEqual((await f.store.read()).active, a);
});

void test('recovery capacity fails closed until one named recovery record is explicitly discarded', async () => {
  const f = memory();
  for (let i = 0; i <= 12; i++) await f.store.save(i, await fixture('Draft ' + i));
  const before = await f.store.read(),
    raw = f.raw();
  assert.equal(before.generation, 13);
  assert.equal(before.recovery.length, 12);
  await assert.rejects(f.store.save(13, await fixture('Overflow')), /recovery|limit/i);
  await assert.rejects(f.store.restore(13, 1), /recovery|limit/i);
  assert.equal(f.raw(), raw);
  const discarded = await f.store.discard(13, 1);
  assert.equal(discarded.recovery.length, 11);
  const next = await f.store.save(14, await fixture('After discard'));
  assert.equal(next.generation, 15);
  assert.equal(next.recovery.length, 12);
  assert.equal(
    next.recovery.some((r) => r.id === 1),
    false,
  );
  assert.equal(next.recovery.at(-1)?.document.label, 'Draft 12');
});

void test('invalid or corrupt saved records fail closed instead of being replaced by a new draft', async () => {
  const f = memory(),
    a = await fixture('A'),
    b = await fixture('B');
  const serialized = await serializeEnclosure(a);
  const valid = { version: 1, generation: 2, active: serialized, recovery: [] };
  const bad: unknown[] = [
    null,
    {},
    '{',
    JSON.stringify({ ...valid, version: 2 }),
    JSON.stringify({ ...valid, generation: -1 }),
    JSON.stringify({ ...valid, active: null }),
    JSON.stringify({ ...valid, active: serialized.replace(a.source.sha256, '0'.repeat(64)) }),
    JSON.stringify({ ...valid, extra: true }),
    JSON.stringify({ ...valid, recovery: [{ id: 2, document: serialized }] }),
    JSON.stringify({
      ...valid,
      generation: 3,
      recovery: [
        { id: 1, document: serialized },
        { id: 1, document: serialized },
      ],
    }),
    JSON.stringify({
      ...valid,
      generation: 3,
      recovery: [
        { id: 1, document: serialized },
        { id: 2, document: serialized },
      ],
    }),
    JSON.stringify(valid).replace('"version":1', '"version":2,"version":1'),
    ' '.repeat(8 * 1024 * 1024 + 1),
  ];
  for (const value of bad) {
    f.corrupt(value);
    await assert.rejects(f.store.read());
    await assert.rejects(f.store.save(2, b));
    assert.equal(f.raw(), value);
  }
});
