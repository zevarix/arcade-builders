import type { KitPart, KitPreset } from './kit-catalog.mjs';
import { validateBudget, type Budget, type CostItem } from './cost-model.mjs';

// Store the public inventory as a snapshot. Reopening a project must never
// rebase an edited or detached kit on the latest vendor listing.
type Editable<T> = { -readonly [K in keyof T]: T[K] };
export interface KitEntry extends Editable<KitPart> {
  covers: string;
  reviewMatch?: boolean;
  selected?: boolean;
  // Verified or explicitly confirmed capacity in one bundle, independent of
  // demand. Raising a component's quantity cannot raise its allowance.
  included: number | null;
}
export interface KitState extends Editable<KitPreset> {
  perBundle: number;
  detached: boolean;
  parts: KitEntry[];
}

function entry(part: KitPart, perBundle: number): KitEntry {
  return {
    ...part,
    covers: '',
    selected: !part.optional,
    included:
      part.status === 'included' && part.quantity !== null
        ? part.quantity * (part.perPlayer ? perBundle : 1)
        : null,
  };
}

export function kitFrom(preset: KitPreset, players = preset.players): KitState {
  return {
    ...preset,
    players,
    detached: false,
    perBundle: preset.players,
    parts: preset.parts.map((part) => entry(part, preset.players)),
  };
}

export function setKit(budget: Budget, kit: KitState | undefined, replace = false): Budget {
  // Component IDs are local to one inventory. Do not transfer a supplier's
  // price or an old exclusion when replacing the kit, even on matching IDs.
  const reset = replace || !kit || kit.id !== budget.kit?.id;
  const ids = new Set(kit?.parts.map((part) => 'kit:' + part.id));
  ids.add('kit:bundle');
  const edits = budget.edits.filter((e) => !e.id.startsWith('kit:') || (!reset && ids.has(e.id)));
  return validateBudget({ ...budget, kit, edits });
}

function activeKit(budget: Budget) {
  if (!budget.kit) throw Error('Choose a kit first.');
  return budget.kit;
}

export function addPart(budget: Budget, part: KitPart): Budget {
  const kit = activeKit(budget);
  return setKit(budget, {
    ...kit,
    parts: [...kit.parts, entry(part, kit.perBundle)],
  });
}

export function substitutePart(budget: Budget, id: string, part: KitPart): Budget {
  const kit = activeKit(budget);
  const key = id.replace(/^kit:/, '');
  const old = kit.parts.find((item) => item.id === key);
  if (!old) throw Error('Choose a kit component.');
  // A confirmed substitution replaces this component's quote, coverage
  // and name together. Other components retain their own edits.
  const replacement = { ...entry(part, kit.perBundle), id: key, selected: true };
  const edits = budget.edits.filter((edit) => edit.id !== 'kit:' + key);
  return setKit(
    { ...budget, edits },
    { ...kit, parts: kit.parts.map((item) => (item === old ? replacement : item)) },
  );
}

// Suggest only the standard generic roles in the preview. A named hardware
// profile, PCB switch, non-standard bore or auxiliary button needs a decision.
export function suggestedCoverage(budget: Budget, items: readonly CostItem[]): Budget {
  const kit = activeKit(budget);
  const parts = kit.parts.map((part) => {
    if (part.covers || part.reviewMatch || part.status === 'unknown') return part;
    const id =
      part.id === 'joystick' ? 'control:stick' : part.id === 'button' ? 'control:button' : '';
    const item = items.find((i) => i.id === id);
    if (item?.unit !== 'each' || item.category !== 'controls' || !item.quantity) return part;
    for (const key of [id, 'kit:' + part.id]) {
      const change = budget.edits.find((e) => e.id === key)?.changes;
      if (change?.removed || change?.name || change?.category || change?.unit || change?.print)
        return part;
    }
    return { ...part, covers: id };
  });
  return setKit(budget, { ...kit, parts });
}
