import { $ } from './dom.mjs';
import { storage } from './storage.mjs';

const sections = [
  'enclosure-inspector',
  'components-inspector',
  'arrangement-inspector',
  'part-inspector',
] as const;
const key = 'arcade-planner/inspector-v1';

// Disclosure preferences are separate from physical design data and history.
export function initializeInspectorPanels(): void {
  const saved = storage.get(key);
  for (const id of sections) {
    if (saved && typeof saved === 'object' && Object.hasOwn(saved, id)) {
      const value: unknown = Reflect.get(saved, id);
      if (typeof value === 'boolean') $(id).open = value;
    }
  }
  const persist = () => {
    storage.set(key, Object.fromEntries(sections.map((id) => [id, $(id).open])));
  };
  for (const id of sections) $(id).addEventListener('toggle', persist);
}
