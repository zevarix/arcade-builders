import { readEnclosureJson } from './enclosure-model.mjs';
import {
  serializeMeasuredEnclosure,
  validateMeasuredEnclosure,
} from './enclosure-measurements.mjs';
import { createDraftStore, indexedDraftBackend } from './enclosure-storage.mjs';
import type { DraftBackend } from './enclosure-storage.mjs';

export function createMeasuredDraftStore(backend: DraftBackend) {
  return createDraftStore(backend, {
    parse: async (text) => validateMeasuredEnclosure(readEnclosureJson(text)),
    serialize: serializeMeasuredEnclosure,
  });
}
export const measuredDraftStore = createMeasuredDraftStore(indexedDraftBackend('state-v2'));
