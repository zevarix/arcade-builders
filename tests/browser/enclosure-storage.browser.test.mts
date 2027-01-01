import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import type { Server } from 'node:http';
import type { Browser, BrowserContext, Page } from 'playwright';
import { browserEngine } from '../browser-engine.mts';
import { captureFailure } from '../browser-diagnostics.mts';
import { serve } from '../../scripts/serve.mts';
import { defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import type { EnclosureDocument } from '../../.build/editor/editor/enclosure-model.mjs';
import type { EnclosureDraftState } from '../../.build/editor/editor/enclosure-storage.mjs';

let browser: Browser, server: Server, origin: string;
before(async () => {
  server = await serve();
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  origin = 'http://127.0.0.1:' + address.port;
  browser = await browserEngine.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
});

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

async function openPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto(origin + '/tests/enclosure-storage.html');
  return page;
}
async function contextForTest(): Promise<BrowserContext> {
  const context = await browser.newContext();
  // A blank same-origin test document loads the actual compiled modules from
  // the studio server. No mocked storage and no editor UI timing dependency.
  await context.route(origin + '/tests/enclosure-storage.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html lang="en"><title>Enclosure storage test</title><body>Enclosure draft storage</body></html>',
    }),
  );
  return context;
}
type Action =
  | { kind: 'read' }
  | { kind: 'save'; expected: number; document: EnclosureDocument }
  | { kind: 'restore' | 'discard'; expected: number; id: number };

function run(page: Page, action: Action): Promise<EnclosureDraftState> {
  return page.evaluate(async (action) => {
    const url = new URL('/editor/enclosure-storage.mjs', location.href).href;
    const module = (await import(
      url
    )) as typeof import('../../.build/editor/editor/enclosure-storage.mjs');
    const store = module.enclosureDraftStore;
    switch (action.kind) {
      case 'read':
        return store.read();
      case 'save':
        return store.save(action.expected, action.document);
      case 'restore':
        return store.restore(action.expected, action.id);
      case 'discard':
        return store.discard(action.expected, action.id);
    }
  }, action);
}

void test('IndexedDB persists the enclosure independently and serializes competing tabs', async () => {
  const context = await contextForTest();
  const first = await openPage(context),
    second = await openPage(context);
  const errors: string[] = [];
  for (const page of [first, second]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    const a = await fixture('Saved A'),
      b = await fixture('Tab B'),
      c = await fixture('Tab C');
    const legacy = await first.evaluate(async (design) => {
      const panel = (await import(
        new URL('/editor/storage.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/storage.mjs');
      const library = (await import(
        new URL('/editor/library-storage.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/library-storage.mjs');
      if (!panel.saveDesign(design)) throw Error('Legacy panel seed failed');
      localStorage.setItem('arcade-planner/appearance-v1', '{"theme":"light"}');
      const project = await library.writeLibrary(0, {
        kind: 'create',
        name: 'Existing project',
        revision: 'Original',
        design,
      });
      return {
        panel: localStorage.getItem('arcade-planner/design-v1'),
        appearance: localStorage.getItem('arcade-planner/appearance-v1'),
        project,
      };
    }, a.source.design);
    assert.equal((await run(first, { kind: 'read' })).generation, 0);
    assert.equal((await run(first, { kind: 'save', expected: 0, document: a })).generation, 1);
    assert.equal((await run(second, { kind: 'read' })).generation, 1);
    const race = await Promise.allSettled([
      run(first, { kind: 'save', expected: 1, document: b }),
      run(second, { kind: 'save', expected: 1, document: c }),
    ]);
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(race.filter((r) => r.status === 'rejected').length, 1);
    const saved = await run(first, { kind: 'read' });
    assert.equal(saved.generation, 2);
    assert.ok(saved.active?.label === 'Tab B' || saved.active?.label === 'Tab C');
    assert.deepEqual(saved.recovery, [{ id: 1, document: a }]);
    await assert.rejects(
      run(second, { kind: 'save', expected: 1, document: a }),
      /changed in another tab/,
    );
    await second.reload();
    assert.deepEqual(await run(second, { kind: 'read' }), saved);
    const restored = await run(second, { kind: 'restore', expected: 2, id: 1 });
    assert.equal(restored.generation, 3);
    assert.deepEqual(restored.active, a);
    assert.deepEqual(restored.recovery, [
      { id: 1, document: a },
      { id: 2, document: saved.active },
    ]);
    const discarded = await run(first, { kind: 'discard', expected: 3, id: 2 });
    assert.equal(discarded.generation, 4);
    assert.deepEqual(discarded.active, a);
    assert.deepEqual(discarded.recovery, [{ id: 1, document: a }]);
    await first.reload();
    assert.deepEqual(await run(first, { kind: 'read' }), discarded);
    const after = await first.evaluate(async () => {
      const library = (await import(
        new URL('/editor/library-storage.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/library-storage.mjs');
      return {
        panel: localStorage.getItem('arcade-planner/design-v1'),
        appearance: localStorage.getItem('arcade-planner/appearance-v1'),
        project: await library.readLibrary(),
      };
    });
    assert.deepEqual(after, legacy);
    assert.deepEqual(errors, []);
  } catch (error) {
    await captureFailure([first, second]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('IndexedDB aborts a failed write or readback and refuses corrupt records without replacement', async () => {
  const context = await contextForTest(),
    page = await openPage(context);
  try {
    const a = await fixture('Original'),
      b = await fixture('Candidate');
    const original = await run(page, { kind: 'save', expected: 0, document: a });
    const faultResults = await page.evaluate(async (document) => {
      const module = (await import(
        new URL('/editor/enclosure-storage.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-storage.mjs');
      const store = module.enclosureDraftStore;
      const putDescriptor = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put'),
        getDescriptor = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'get');
      if (
        !putDescriptor ||
        !getDescriptor ||
        typeof putDescriptor.value !== 'function' ||
        typeof getDescriptor.value !== 'function'
      )
        throw Error('Missing IndexedDB method descriptors');
      const put = putDescriptor.value as IDBObjectStore['put'],
        get = getDescriptor.value as IDBObjectStore['get'];
      const results: string[] = [];
      const attempt = async () => {
        try {
          await store.save(1, document);
          results.push('unexpected success');
        } catch (error) {
          results.push(error instanceof Error ? error.message : String(error));
        }
      };
      try {
        IDBObjectStore.prototype.put = function (
          this: IDBObjectStore,
          ...args: Parameters<IDBObjectStore['put']>
        ) {
          if (this.name === 'drafts-v1')
            throw new DOMException('Injected quota failure', 'QuotaExceededError');
          return put.apply(this, args);
        };
        await attempt();
      } finally {
        Object.defineProperty(IDBObjectStore.prototype, 'put', putDescriptor);
      }
      const afterQuota = await store.read();
      try {
        // The real put runs; only its verification is redirected to a missing
        // key. The transaction must abort and roll the write back.
        IDBObjectStore.prototype.get = function (
          this: IDBObjectStore,
          key: IDBValidKey | IDBKeyRange,
        ) {
          return get.call(
            this,
            this.name === 'drafts-v1' && key === 'state' ? 'missing-verification' : key,
          );
        };
        await attempt();
      } finally {
        Object.defineProperty(IDBObjectStore.prototype, 'get', getDescriptor);
      }
      return { results, afterQuota, afterReadback: await store.read() };
    }, b);
    assert.match(faultResults.results[0] ?? '', /quota/i);
    assert.match(faultResults.results[1] ?? '', /readback did not match/i);
    assert.deepEqual(faultResults.afterQuota, original);
    assert.deepEqual(faultResults.afterReadback, original);
    // Corrupt a synthetic test database record through the actual IDB API.
    // Existing-key undefined is intentionally different from an absent key.
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('arcade-builders-enclosure-drafts', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(Error(request.error?.message ?? 'IndexedDB request failed'));
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('drafts-v1', 'readwrite');
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(Error(tx.error?.message ?? 'IndexedDB transaction aborted'));
          tx.objectStore('drafts-v1').put(undefined, 'state');
        });
      } finally {
        db.close();
      }
    });
    await assert.rejects(run(page, { kind: 'read' }), /corrupt|unsupported/i);
    await assert.rejects(
      run(page, { kind: 'save', expected: 0, document: b }),
      /corrupt|unsupported/i,
    );
    const stillCorrupt = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('arcade-builders-enclosure-drafts', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(Error(request.error?.message ?? 'IndexedDB request failed'));
      });
      try {
        return await new Promise<boolean>((resolve, reject) => {
          const request = db
            .transaction('drafts-v1', 'readonly')
            .objectStore('drafts-v1')
            .openCursor('state');
          request.onsuccess = () =>
            resolve(request.result !== null && request.result.value === undefined);
          request.onerror = () =>
            reject(Error(request.error?.message ?? 'IndexedDB request failed'));
        });
      } finally {
        db.close();
      }
    });
    assert.equal(stillCorrupt, true);
  } catch (error) {
    await captureFailure([page]);
    throw error;
  } finally {
    await context.close();
  }
});

void test('v2 preview, cross-tab save and recovery leave v1 and its recovery records unchanged', async () => {
  const context = await contextForTest();
  try {
    const first = await openPage(context),
      second = await openPage(context);
    const older = await fixture('Original'),
      latest = await fixture('Existing v1');
    await run(first, { kind: 'save', expected: 0, document: older });
    const oldState = await run(first, { kind: 'save', expected: 1, document: latest });
    const preview = await first.evaluate(async () => {
      const legacy = (await import(
        new URL('/editor/enclosure-storage.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-storage.mjs');
      const model = (await import(
        new URL('/editor/enclosure-measurements.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-measurements.mjs');
      const newer = (await import(
        new URL('/editor/enclosure-measurement-storage.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-measurement-storage.mjs');
      const original = (await legacy.enclosureDraftStore.read()).active;
      if (!original) throw Error('Missing original');
      const review = await model.previewEnclosureUpgrade(original);
      const empty = await newer.measuredDraftStore.read();
      const saved = await newer.measuredDraftStore.save(0, review.after);
      return { review, empty, saved };
    });
    assert.deepEqual(preview.review.before, latest);
    assert.equal(preview.empty.active, null);
    assert.equal(preview.empty.generation, 0);
    assert.equal(preview.saved.generation, 1);
    assert.deepEqual(preview.saved.active, preview.review.after);
    const compete = (page: Page, label: string) =>
      page.evaluate(
        async ({ document, label }) => {
          const { measuredDraftStore } = (await import(
            new URL('/editor/enclosure-measurement-storage.mjs', location.href).href
          )) as typeof import('../../.build/editor/editor/enclosure-measurement-storage.mjs');
          return measuredDraftStore.save(1, { ...document, label });
        },
        { document: preview.review.after, label },
      );
    const race = await Promise.allSettled([compete(first, 'A'), compete(second, 'B')]);
    assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1);
    const loser = race.find((x) => x.status === 'rejected');
    assert.match(String(loser?.reason), /another tab/);
    await second.reload();
    const result = await second.evaluate(async () => {
      const { measuredDraftStore: store } = (await import(
        new URL('/editor/enclosure-measurement-storage.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-measurement-storage.mjs');
      const model = (await import(
        new URL('/editor/enclosure-measurements.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-measurements.mjs');
      const current = await store.read();
      const restored = await store.restore(2, 1);
      if (!restored.active) throw Error('Missing v2 after recovery');
      const portable = await model.parseEnclosureFile(
        await model.serializeMeasuredEnclosure(restored.active),
      );
      return { current, restored, portable };
    });
    assert.equal(result.current.generation, 2);
    assert.equal(result.restored.generation, 3);
    assert.deepEqual(result.restored.active, preview.review.after);
    assert.deepEqual(result.restored.recovery[1]?.document, result.current.active);
    assert.deepEqual(result.portable, preview.review.after);
    assert.deepEqual(await run(second, { kind: 'read' }), oldState);
    await run(second, { kind: 'restore', expected: 2, id: 1 });
    await first.reload();
    const afterV1Restore = await first.evaluate(async () => {
      const { measuredDraftStore } = (await import(
        new URL('/editor/enclosure-measurement-storage.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-measurement-storage.mjs');
      return measuredDraftStore.read();
    });
    assert.deepEqual(afterV1Restore, result.restored);
  } finally {
    await context.close();
  }
});
