import { defaultDesign, normalizeDesign } from '../model.mjs';
import type { Design } from '../model.mjs';

// Keep the original storage namespace; changing it would strand saved designs.
export const DESIGN_KEY = 'arcade-planner/design-v1';
// Older applications never access this slot. Preserve their legacy snapshot.
export const DECK_DESIGN_KEY = 'arcade-planner/design-v2';
export const MOUNT_DESIGN_KEY = 'arcade-planner/design-v3';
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
  if (design.version === 3) return storage.set(MOUNT_DESIGN_KEY, design);
  if (!storage.set(design.version === 2 ? DECK_DESIGN_KEY : DESIGN_KEY, design)) return false;
  // Write the intended active version before retiring higher-version slots.
  try {
    localStorage.removeItem(MOUNT_DESIGN_KEY);
    if (design.version === 1) localStorage.removeItem(DECK_DESIGN_KEY);
    return true;
  } catch {
    return false;
  }
}
export function readDesign(): { design: Design; message: string } {
  try {
    const mounting = localStorage.getItem(MOUNT_DESIGN_KEY);
    if (mounting !== null) {
      const design = normalizeDesign(JSON.parse(mounting) as unknown);
      if (design.version !== 3) throw Error('Unexpected mounting design version');
      return { design, message: 'Saved version-three design locally on this device' };
    }
    const advanced = localStorage.getItem(DECK_DESIGN_KEY);
    if (advanced !== null) {
      const design = normalizeDesign(JSON.parse(advanced) as unknown);
      if (design.version !== 2) throw Error('Unexpected extended design version');
      return { design, message: 'Saved version-two design locally on this device' };
    }
    const saved = localStorage.getItem(DESIGN_KEY);
    if (saved !== null)
      return {
        design: normalizeDesign(JSON.parse(saved) as unknown),
        message: 'Saved locally on this device',
      };
    return { design: defaultDesign(), message: 'New design - edits auto-save on this device' };
  } catch {
    return {
      design: defaultDesign(),
      message: 'Saved design unavailable - use Save JSON to keep a backup',
    };
  }
}
