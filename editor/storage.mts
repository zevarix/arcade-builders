import { normalizeDesign, starterFightStick } from '../model.mjs';
import type { Design } from '../model.mjs';

// Keep every existing save namespace and the highest-version-first read order.
const versions = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];
export const sessionKey = 'arcade-planner/project-tab-v1';
export const draftSession: {
  active?: {
    id: string;
    name: string;
    save: (design: Design) => Promise<void>;
    settle: () => Promise<void>;
    isCurrent: (id: string) => boolean;
    matches: (design: Design) => boolean;
  };
} = {};
export function resumeKey() {
  try {
    return sessionStorage.getItem(sessionKey);
  } catch {
    return null;
  }
}
const keys = versions.map((_, i) => 'arcade-planner/design-v' + (i + 1));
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
export function legacySlots() {
  const slots: { version: number; design: Design }[] = [];
  for (const [index, key] of keys.entries()) {
    const value = storage.get(key);
    if (!value) continue;
    try {
      const design = normalizeDesign(value);
      if (!index || design.version === index + 1) slots.push({ version: index + 1, design });
    } catch {
      /* Leave unreadable slots untouched. */
    }
  }
  return slots.reverse();
}
export function readDesign(): { design: Design; message: string; problem?: boolean } {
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
    return { design: starterFightStick(), message: 'New design - edits auto-save on this device' };
  } catch {
    return {
      design: starterFightStick(),
      problem: true,
      message: 'Saved design unavailable - use Save JSON to keep a backup',
    };
  }
}
