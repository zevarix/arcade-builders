import type { Cabinet } from './cabinet-model.mjs';
import { canonicalJson } from './enclosure-model.mjs';

interface Entry {
  doc: Cabinet;
  label: string;
}

function describe(before: Cabinet, after: Cabinet) {
  if (before.id !== after.id) return 'Open ' + after.label;
  if (before.label !== after.label) return 'Rename to ' + after.label;
  for (const key of [
    'shell',
    'players',
    'source',
    'mount',
    'surfaces',
    'form',
    'accessories',
    'woodworking',
    'construction',
    'rails',
    'trim',
    'equipment',
    'electronics',
    'motion',
    'installation',
    'review',
    'geometry',
  ] as const) {
    if (
      before[key] !== after[key] &&
      // Surface images have their own 16 MiB allowance and must never
      // pass through the smaller structural JSON limit just to label a step.
      (key === 'surfaces' ||
        canonicalJson(before[key] ?? null) !== canonicalJson(after[key] ?? null))
    ) {
      if (key === 'shell') {
        const changes = Object.keys({ ...before.shell, ...after.shell }).filter(
          (k) => Reflect.get(before.shell, k) !== Reflect.get(after.shell, k),
        );
        if (changes.length === 1) return 'Edit shell ' + changes[0];
      }
      return 'Edit ' + key;
    }
  }
  return 'Update cabinet';
}

// Snapshots are immutable cabinet documents. Keep a single cursor so a jump
// cannot eat intervening redo steps. Only a new edit discards the future.
export class CabinetHistory {
  entries: Entry[] = [];
  index = -1;
  get canUndo() {
    return this.index > 0;
  }
  get canRedo() {
    return this.index < this.entries.length - 1;
  }
  record(doc: Cabinet, label?: string) {
    const previous = this.entries[this.index]?.doc;
    this.entries.splice(this.index + 1, Infinity, {
      doc,
      label: label ?? (previous ? describe(previous, doc) : 'Open ' + doc.label),
    });
    if (this.entries.length > 61) this.entries.shift();
    this.index = this.entries.length - 1;
  }
  clear() {
    this.entries = [];
    this.index = -1;
  }
}
