import { parseEnclosure, serializeEnclosure } from './enclosure-model.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';

export interface EnclosureRecovery<Doc = EnclosureDocument> {
  readonly id: number;
  readonly document: Doc;
}
export interface EnclosureDraftState<Doc = EnclosureDocument> {
  readonly version: 1;
  readonly generation: number;
  readonly active: Doc | null;
  readonly recovery: readonly EnclosureRecovery<Doc>[];
}
export interface DraftBackend {
  read(): Promise<unknown>;
  // Resolve only after a durable compare-and-set transaction completes.
  commit(expected: string | undefined, next: string): Promise<void>;
}
export interface EnclosureDraftStore<Doc = EnclosureDocument> {
  read(): Promise<EnclosureDraftState<Doc>>;
  save(expected: number, document: Doc): Promise<EnclosureDraftState<Doc>>;
  restore(expected: number, id: number): Promise<EnclosureDraftState<Doc>>;
  discard(expected: number, id: number): Promise<EnclosureDraftState<Doc>>;
}

export const ENCLOSURE_RECOVERY_LIMIT = 12;
export const ENCLOSURE_STORAGE_LIMIT = 8 * 1024 * 1024;
const encoder = new TextEncoder();
const DB = 'arcade-builders-enclosure-drafts',
  STORE = 'drafts-v1';

interface WireRecovery {
  id: number;
  document: string;
}
interface WireState {
  version: 1;
  generation: number;
  active: string | null;
  recovery: WireRecovery[];
}
interface Current<Doc> {
  raw: string | undefined;
  wire: WireState;
  state: EnclosureDraftState<Doc>;
}

function corrupt(): never {
  throw Error('Enclosure draft storage is corrupt or unsupported. Existing data was not replaced.');
}
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return corrupt();
  const entries: Record<string, unknown> = Object.fromEntries(Object.entries(value));
  if (
    Object.keys(entries).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(entries, key))
  )
    return corrupt();
  return entries;
}
function generation(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return corrupt();
  return value;
}
function encode(wire: WireState, limit: number): string {
  if (wire.recovery.length > ENCLOSURE_RECOVERY_LIMIT)
    throw Error(
      'Enclosure recovery is full. Export or explicitly discard a recovery snapshot before replacing the saved draft.',
    );
  const raw = JSON.stringify(wire);
  if (raw.length > limit || encoder.encode(raw).length > limit)
    throw Error(
      'Enclosure draft storage exceeds ' +
        limit / (1024 * 1024) +
        ' MiB. Export or explicitly discard recovery snapshots before saving.',
    );
  return raw;
}
// The storage envelope has its own version. Each key accepts exactly one
// document version, including every recovery snapshot.
export function createDraftStore<Doc>(
  backend: DraftBackend,
  codec: {
    storageLimit?: number;
    parse: (text: string) => Promise<Doc>;
    serialize: (doc: Doc) => Promise<string>;
  },
): EnclosureDraftStore<Doc> {
  const limit = codec.storageLimit ?? ENCLOSURE_STORAGE_LIMIT;
  async function canonicalDocument(raw: string): Promise<Doc> {
    const document = await codec.parse(raw);
    if ((await codec.serialize(document)) !== raw) return corrupt();
    return document;
  }

  async function decode(raw: unknown): Promise<Current<Doc>> {
    if (raw === undefined) {
      return {
        raw: undefined,
        wire: { version: 1, generation: 0, active: null, recovery: [] },
        state: Object.freeze({
          version: 1,
          generation: 0,
          active: null,
          recovery: Object.freeze([]),
        }),
      };
    }
    if (typeof raw !== 'string' || raw.length > limit || encoder.encode(raw).length > limit)
      return corrupt();
    const parsed: unknown = JSON.parse(raw);
    const r = record(parsed, ['version', 'generation', 'active', 'recovery']);
    if (
      r['version'] !== 1 ||
      !Array.isArray(r['recovery']) ||
      r['recovery'].length > ENCLOSURE_RECOVERY_LIMIT
    )
      return corrupt();
    const g = generation(r['generation']),
      active = r['active'];
    if (g === 0 ? active !== null || r['recovery'].length !== 0 : typeof active !== 'string')
      return corrupt();
    if (active !== null && typeof active !== 'string') return corrupt();
    const rows: unknown[] = r['recovery'];
    const recovery: WireRecovery[] = [];
    const seen = new Set<string>();
    let previous = 0;
    for (const row of rows) {
      const item = record(row, ['id', 'document']);
      const id = generation(item['id']),
        document = item['document'];
      if (id <= previous || id >= g || typeof document !== 'string' || seen.has(document))
        return corrupt();
      previous = id;
      seen.add(document);
      recovery.push({ id, document });
    }
    const wire: WireState = { version: 1, generation: g, active, recovery };
    // Internal storage is canonical, not a public import format. Exact comparison
    // also rejects duplicate object keys discarded by JSON.parse.
    if (encode(wire, limit) !== raw) return corrupt();
    const state: EnclosureDraftState<Doc> = Object.freeze({
      version: 1,
      generation: g,
      active: active === null ? null : await canonicalDocument(active),
      recovery: Object.freeze(
        await Promise.all(
          recovery.map(async (item) =>
            Object.freeze({ id: item.id, document: await canonicalDocument(item.document) }),
          ),
        ),
      ),
    });
    return { raw, wire, state };
  }

  async function read(): Promise<Current<Doc>> {
    return decode(await backend.read());
  }
  async function current(expected: number): Promise<Current<Doc>> {
    const saved = await read();
    if (generation(expected) !== saved.wire.generation)
      throw Error('Enclosure draft changed in another tab. Reload before applying.');
    return saved;
  }
  function nextGeneration(saved: Current<Doc>): number {
    if (saved.wire.generation >= Number.MAX_SAFE_INTEGER)
      throw Error('Enclosure draft generation limit exceeded.');
    return saved.wire.generation + 1;
  }
  async function commit(saved: Current<Doc>, wire: WireState): Promise<EnclosureDraftState<Doc>> {
    const next = encode(wire, limit);
    // Verify the complete next record before opening a write transaction.
    // No asynchronous digest or normalization is allowed inside IndexedDB.
    const validated = await decode(next);
    await backend.commit(saved.raw, next);
    return validated.state;
  }
  async function replace(saved: Current<Doc>, document: string): Promise<EnclosureDraftState<Doc>> {
    const old = saved.wire;
    if (old.active === document) {
      // Even a no-op must check the exact record, not falsely acknowledge a
      // stale save while another tab has changed the durable draft.
      await backend.commit(saved.raw, encode(old, limit));
      return saved.state;
    }
    const recovery = [...old.recovery];
    if (old.active !== null && !recovery.some((item) => item.document === old.active)) {
      recovery.push({ id: old.generation, document: old.active });
    }
    return commit(saved, {
      version: 1,
      generation: nextGeneration(saved),
      active: document,
      recovery,
    });
  }
  function revision(saved: Current<Doc>, id: number): WireRecovery {
    const item = saved.wire.recovery.find((item) => item.id === generation(id));
    if (!item) throw Error('Enclosure recovery snapshot no longer exists.');
    return item;
  }
  return {
    async read() {
      return (await read()).state;
    },
    async save(expected, document) {
      // The codec captures and validates the draft before awaiting
      // the persisted state, retaining no mutable reference to the input.
      const serialized = await codec.serialize(document);
      return replace(await current(expected), serialized);
    },
    async restore(expected, id) {
      const saved = await current(expected);
      // Restore is a copy; the selected recovery record remains available.
      return replace(saved, revision(saved, id).document);
    },
    async discard(expected, id) {
      const saved = await current(expected);
      revision(saved, id);
      return commit(saved, {
        ...saved.wire,
        generation: nextGeneration(saved),
        recovery: saved.wire.recovery.filter((item) => item.id !== id),
      });
    },
  };
}

export function createEnclosureDraftStore(backend: DraftBackend): EnclosureDraftStore {
  return createDraftStore(backend, { parse: parseEnclosure, serialize: serializeEnclosure });
}
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open(DB, 1);
    request.onblocked = () => {
      blocked = true;
      reject(Error('Enclosure draft storage is blocked by another tab. Close it and retry.'));
    };
    request.onupgradeneeded = () => {
      if (blocked) request.transaction?.abort();
      else request.result.createObjectStore(STORE);
    };
    request.onerror = () => reject(Error('Enclosure draft storage unavailable.'));
    request.onsuccess = () => {
      if (blocked) {
        request.result.close();
        return;
      }
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}

type Complete<T> = (value: T) => void;
type Abort = (reason: unknown) => void;
async function transaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore, complete: Complete<T>, abort: Abort) => void,
): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let result: { value: T } | undefined, failure: unknown;
      tx.oncomplete = () =>
        result
          ? resolve(result.value)
          : reject(Error('Enclosure draft transaction returned no data.'));
      // Request errors abort by default; report only after rollback completes.
      tx.onabort = () =>
        reject(
          failure instanceof Error
            ? failure
            : Error('Enclosure draft storage failed or quota was exceeded.'),
        );
      const complete: Complete<T> = (value) => {
        result = { value };
      };
      const abort: Abort = (reason) => {
        failure = reason;
        tx.abort();
      };
      try {
        operation(tx.objectStore(STORE), complete, abort);
      } catch (error) {
        abort(error);
      }
    });
  } finally {
    db.close();
  }
}

function cursorValue(cursor: IDBCursorWithValue | null): unknown {
  if (!cursor) return undefined;
  const raw: unknown = cursor.value;
  // An existing key with undefined is corrupt, not an absent record.
  return raw === undefined ? null : raw;
}
export function indexedDraftBackend(
  key: 'state' | 'state-v2' | 'dock-v1' | 'cabinet-v1',
): DraftBackend {
  return {
    read() {
      return transaction('readonly', (store, complete) => {
        const request = store.openCursor(key);
        request.onsuccess = () => complete(cursorValue(request.result));
      });
    },
    commit(expected, next) {
      return transaction<void>('readwrite', (store, complete, abort) => {
        const request = store.openCursor(key);
        request.onsuccess = () => {
          try {
            const actual = cursorValue(request.result);
            if (actual !== expected)
              throw Error('Enclosure draft changed in another tab. Reload before applying.');
            if (actual === next) {
              complete(undefined);
              return;
            }
            store.put(next, key);
            const verify = store.get(key);
            verify.onsuccess = () => {
              try {
                const saved: unknown = verify.result;
                if (saved !== next) throw Error('Enclosure draft readback did not match.');
                complete(undefined);
              } catch (error) {
                abort(error);
              }
            };
          } catch (error) {
            abort(error);
          }
        };
      });
    },
  };
}
// The enclosure editor and the cabinet share a storage envelope with distinct keys.
export const enclosureDraftStore = createEnclosureDraftStore(indexedDraftBackend('state'));

// Display a small, read-only hint without opening a new database or loading
// cabinet geometry. Opening the draft still uses the complete codec.
export async function savedCabinetLabel() {
  if (indexedDB.databases && !(await indexedDB.databases()).some((db) => db.name === DB)) return;
  const raw = await indexedDraftBackend('cabinet-v1').read();
  if (typeof raw !== 'string' || raw.length > 64 * 1024 * 1024) return;
  const saved = record(JSON.parse(raw), ['version', 'generation', 'active', 'recovery']);
  const document = saved['active'];
  if (saved['version'] !== 1 || typeof document !== 'string') return;
  const active: unknown = JSON.parse(document);
  if (
    active &&
    typeof active === 'object' &&
    'label' in active &&
    typeof active.label === 'string' &&
    active.label.length <= 256
  )
    return { label: active.label, generation: generation(saved['generation']) };
  return undefined;
}
