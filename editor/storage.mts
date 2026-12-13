import { defaultDesign, normalizeDesign } from '../model.mjs';
import type { Design } from '../model.mjs';

// Keep the original storage namespace; changing it would strand saved designs.
export const DESIGN_KEY = 'arcade-planner/design-v1';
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
export function readDesign(): { design: Design; message: string } {
  try {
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
