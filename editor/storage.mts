import { defaultDesign, normalizeDesign } from '../model.mjs';
import type { Design } from '../model.mjs';

// Keep every existing save namespace and the highest-version-first read order.
const keys = [
  'arcade-planner/design-v1',
  'arcade-planner/design-v2',
  'arcade-planner/design-v3',
  'arcade-planner/design-v4',
  'arcade-planner/design-v5',
  'arcade-planner/design-v6',
  'arcade-planner/design-v7',
  'arcade-planner/design-v8',
  'arcade-planner/design-v9',
  'arcade-planner/design-v10',
];
const versions = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const THEME_KEY = 'arcade-planner/appearance-v1';
export const storage = {
  get(key: string): unknown {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? null : (JSON.parse(saved) as unknown);
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown): boolean {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
};
export function saveDesign(design: Design): boolean {
  const key = keys[design.version - 1];
  if (!key || !storage.set(key, design)) return false;
  // Write the intended active version before retiring higher-version slots.
  try {
    for (const newer of keys.slice(design.version).reverse()) localStorage.removeItem(newer);
    return true;
  } catch {
    return false;
  }
}
export function readDesign(): { design: Design; message: string } {
  try {
    for (const [index, key] of Array.from(keys.entries()).reverse()) {
      const saved = localStorage.getItem(key);
      if (saved === null) continue;
      const design = normalizeDesign(JSON.parse(saved) as unknown);
      if (index && design.version !== index + 1) throw Error('Unexpected design version');
      return {
        design,
        message: index
          ? 'Saved version-' + versions[index] + ' design locally on this device'
          : 'Saved locally on this device',
      };
    }
    return { design: defaultDesign(), message: 'New design - edits auto-save on this device' };
  } catch {
    return {
      design: defaultDesign(),
      message: 'Saved design unavailable - use Save JSON to keep a backup',
    };
  }
}
