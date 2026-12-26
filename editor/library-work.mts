import type { Design } from '../model.mjs';
import type { Revision } from './library-model.mjs';
import { checkedDesign, validateLibrary } from './library-model.mjs';
import { openDatabase, workKey } from './library-storage.mjs';
import { draftSession, sessionKey } from './storage.mjs';

export class DamagedDraft extends Error {
  constructor(readonly original: string) {
    super('The project autosave is damaged. Named revisions are independent.');
  }
}
function workRecord(raw: unknown): Revision | undefined {
  if (raw === undefined) return;
  if (
    typeof raw !== 'object' ||
    !raw ||
    !('design' in raw) ||
    !('created' in raw) ||
    !('id' in raw) ||
    typeof raw.created !== 'number' ||
    !Number.isSafeInteger(raw.created) ||
    raw.created < 0 ||
    typeof raw.id !== 'string' ||
    !/^[0-9a-f-]{36}$/.test(raw.id)
  )
    throw Error('Damaged project draft. Open a named revision or backup.');
  const design = checkedDesign(raw.design);
  if (JSON.stringify(design) !== JSON.stringify(raw.design))
    throw Error('Invalid project draft geometry.');
  return { id: raw.id, created: raw.created, name: 'Working draft', design };
}

// Separate rows leave v1 snapshots readable and avoid rewriting every project
// per edit. Only a first write checks the project and the selected revision.
// Subsequent writes must hold the prior token and cannot revive a deleted row.
export async function workingCopy(
  id: string,
  change?: { expected: string; design: Design },
  discard?: DamagedDraft,
): Promise<Revision | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('snapshots-v1', change || discard ? 'readwrite' : 'readonly'),
        store = tx.objectStore('snapshots-v1');
      const key = workKey(id);
      let result: Revision | undefined, failure: unknown;
      function abort(e: unknown) {
        failure = e;
        tx.abort();
      }
      tx.onabort = tx.onerror = () =>
        reject(
          failure instanceof Error
            ? failure
            : Error('Project draft storage failed. Check space or download a ZIP.'),
        );
      tx.oncomplete = () => resolve(result);
      function put(design: Design) {
        const next = {
          id: crypto.randomUUID(),
          created: Date.now(),
          name: 'Working draft',
          design: checkedDesign(design),
        };
        store.put(next, key);
        const verify = store.get(key);
        verify.onsuccess = () => {
          try {
            result = workRecord(verify.result as unknown);
            if (
              result?.id !== next.id ||
              JSON.stringify(result.design) !== JSON.stringify(next.design)
            )
              throw Error('Project draft readback failed.');
          } catch (e) {
            abort(e);
          }
        };
      }
      const get = store.get(key);
      get.onsuccess = () => {
        try {
          const raw: unknown = get.result;
          try {
            result = workRecord(raw);
          } catch (error) {
            if (change) throw error;
            const observed = JSON.stringify(raw);
            if (!discard) throw new DamagedDraft(observed);
            if (observed !== discard.original)
              throw Error('Draft changed in another tab. Refresh before discarding.', {
                cause: error,
              });
            store.delete(key);
            return;
          }
          if (discard) throw Error('Draft changed in another tab. Refresh before discarding.');
          if (!change) return;
          if (result) {
            if (result.id !== change.expected)
              throw Error(
                'Project draft changed in another tab. Save a copy or ZIP before switching.',
              );
            put(change.design);
            return;
          }
          const parent = store.get('library');
          parent.onsuccess = () => {
            try {
              const lib = validateLibrary(parent.result as unknown);
              const project = lib.projects.find((p) => p.id === id);
              const revision = project?.revisions.find((r) => r.id === change.expected);
              if (!revision || JSON.stringify(revision.design) !== JSON.stringify(change.design))
                throw Error('Project changed in another tab. Refresh before applying.');
              put(revision.design);
            } catch (e) {
              abort(e);
            }
          };
        } catch (e) {
          abort(e);
        }
      };
    });
  } finally {
    db.close();
  }
}

export function bindDraft(id: string, name: string, initial: Revision) {
  let current = initial;
  let pending = Promise.resolve();
  const queue = (design: Design) => {
    const run = pending.then(async () => {
      const stored = await workingCopy(id, { expected: current.id, design });
      if (!stored) throw Error('Project draft was not stored.');
      current = stored;
    });
    pending = run.catch(() => undefined);
    return run;
  };
  draftSession.active = {
    id,
    name,
    save: queue,
    settle: () => pending,
    isCurrent: (id) => current.id === id,
    matches: (design) => JSON.stringify(design) === JSON.stringify(current.design),
  };
  try {
    sessionStorage.setItem(sessionKey, id);
  } catch {
    /* A manual resume remains available. */
  }
}

export function releaseDraft() {
  delete draftSession.active;
  try {
    sessionStorage.removeItem(sessionKey);
  } catch {
    /* Session storage can be disabled. */
  }
}

export async function restoreDraft(id: string) {
  const { readLibrary } = await import('./library-storage.mjs');
  const p = (await readLibrary()).projects.find((p) => p.id === id);
  const r = p && (await workingCopy(id));
  if (!r || !p) throw Error('Missing project draft.');
  bindDraft(p.id, p.name, r);
  return { design: r.design, message: 'Project draft · ' + p.name, problem: false };
}
