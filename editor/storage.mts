import { defaultDesign, normalizeDesign } from '../model.mjs';
import type { Design } from '../model.mjs';

// Keep the original storage namespace; changing it would strand saved designs.
export const DESIGN_KEY = 'arcade-planner/design-v1';
// Older applications never access this slot. Preserve their legacy snapshot.
export const DECK_DESIGN_KEY = 'arcade-planner/design-v2';
export const MOUNT_DESIGN_KEY = 'arcade-planner/design-v3';
export const POCKET_DESIGN_KEY = 'arcade-planner/design-v4';
export const OFFSET_DESIGN_KEY = 'arcade-planner/design-v5';
export const PLATE_DESIGN_KEY = 'arcade-planner/design-v6';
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
  if (design.version === 6) return storage.set(PLATE_DESIGN_KEY, design);
  if (
    !storage.set(
      design.version === 5
        ? OFFSET_DESIGN_KEY
        : design.version === 4
          ? POCKET_DESIGN_KEY
          : design.version === 3
            ? MOUNT_DESIGN_KEY
            : design.version === 2
              ? DECK_DESIGN_KEY
              : DESIGN_KEY,
      design,
    )
  )
    return false;
  // Write the intended active version before retiring higher-version slots.
  try {
    localStorage.removeItem(PLATE_DESIGN_KEY);
    if (design.version < 5) localStorage.removeItem(OFFSET_DESIGN_KEY);
    if (design.version < 4) localStorage.removeItem(POCKET_DESIGN_KEY);
    if (design.version < 3) localStorage.removeItem(MOUNT_DESIGN_KEY);
    if (design.version === 1) localStorage.removeItem(DECK_DESIGN_KEY);
    return true;
  } catch {
    return false;
  }
}
export function readDesign(): { design: Design; message: string } {
  try {
    const plate = localStorage.getItem(PLATE_DESIGN_KEY);
    if (plate !== null) {
      const design = normalizeDesign(JSON.parse(plate) as unknown);
      if (design.version !== 6) throw Error('Unexpected plate design version');
      return { design, message: 'Saved version-six design locally on this device' };
    }
    const offset = localStorage.getItem(OFFSET_DESIGN_KEY);
    if (offset !== null) {
      const design = normalizeDesign(JSON.parse(offset) as unknown);
      if (design.version !== 5) throw Error('Unexpected offset design version');
      return { design, message: 'Saved version-five design locally on this device' };
    }
    const pocket = localStorage.getItem(POCKET_DESIGN_KEY);
    if (pocket !== null) {
      const design = normalizeDesign(JSON.parse(pocket) as unknown);
      if (design.version !== 4) throw Error('Unexpected pocket design version');
      return { design, message: 'Saved version-four design locally on this device' };
    }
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
