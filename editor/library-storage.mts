import { validateLibrary, changeLibrary } from './library-model.mjs';
import type { Library, LibraryChange } from './library-model.mjs';

const DB = 'arcade-planner-project-library',
  STORE = 'snapshots-v1',
  KEY = 'library';
export const workKey = (id: string) => 'draft:' + id;
export function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onblocked = () => {
      blocked = true;
      reject(Error('Project library is blocked by another tab. Close it and retry.'));
    };
    request.onerror = () => reject(Error('Local project library unavailable.'));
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
async function transaction(expected?: number, change?: LibraryChange): Promise<Library> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, change ? 'readwrite' : 'readonly'),
        store = tx.objectStore(STORE);
      let value: Library | undefined, failure: unknown;
      tx.oncomplete = () =>
        value ? resolve(value) : reject(Error('Library transaction returned no data.'));
      tx.onabort = tx.onerror = () =>
        reject(
          failure instanceof Error
            ? failure
            : Error('Project library storage failed or quota was exceeded.'),
        );
      const request = store.get(KEY);
      request.onsuccess = () => {
        try {
          const current = validateLibrary(request.result as unknown);
          if (!change) {
            value = current;
            return;
          }
          if (current.generation !== expected)
            throw Error('Library changed in another tab. Refresh before applying.');
          const next = changeLibrary(current, change);
          if (change.kind === 'deleteProject') {
            const read = store.get(workKey(change.projectId));
            read.onsuccess = () => {
              const row: unknown = read.result;
              if (
                (row !== undefined &&
                  (!row ||
                    typeof row !== 'object' ||
                    !('id' in row) ||
                    typeof row.id !== 'string' ||
                    row.id !== change.draftId)) ||
                (row === undefined && change.draftId !== undefined)
              ) {
                failure = Error('Project draft changed in another tab. Refresh before deleting.');
                tx.abort();
                return;
              }
              store.delete(workKey(change.projectId));
            };
          }
          store.put(next, KEY);
          const verify = store.get(KEY);
          verify.onsuccess = () => {
            try {
              const saved = validateLibrary(verify.result as unknown);
              if (JSON.stringify(saved) !== JSON.stringify(next))
                throw Error('Library readback did not match.');
              value = saved;
            } catch (error) {
              failure = error;
              tx.abort();
            }
          };
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    });
  } finally {
    db.close();
  }
}
export function readLibrary(): Promise<Library> {
  return transaction();
}
export function writeLibrary(expected: number, change: LibraryChange): Promise<Library> {
  return transaction(expected, change);
}
