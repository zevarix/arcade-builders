import type { WireTarget } from './wire-model.mjs';

export const wireHoldCategories = [
  'unsupported-interface',
  'ambiguous-action',
  'unavailable-terminal',
  'missing-evidence',
  'real-conflict',
] as const;

export type WireHoldCategory = (typeof wireHoldCategories)[number];

export const wireHoldCategoryLabels: Record<WireHoldCategory, string> = {
  'unsupported-interface': 'Unsupported interface',
  'ambiguous-action': 'Ambiguous action',
  'unavailable-terminal': 'Unavailable terminal',
  'missing-evidence': 'Missing evidence',
  'real-conflict': 'Real conflict',
};

export interface SpecialtyRequirement {
  kind: 'wheel' | 'pedal' | 'trackball' | 'spinner';
  label: string;
  reason: string;
  nextStep: string;
}

export interface WireHoldRecord {
  groupId: string;
  groupName: string;
  category: WireHoldCategory;
  controlName: string;
  action: string;
  targetIds: string[];
  wireCount: number;
  externalCount: number;
  message: string;
  nextStep: string;
}

export interface HoldCategorySummary {
  category: WireHoldCategory;
  label: string;
  messages: number;
  wires: number;
  external: number;
}

const SPECIALTY: Record<SpecialtyRequirement['kind'], SpecialtyRequirement> = {
  wheel: {
    kind: 'wheel',
    label: 'Steering wheel interface',
    reason:
      'Steering wheels require a dedicated USB/HID wheel controller or documented analog/quadrature interface, not standard digital switch pins.',
    nextStep:
      'Document the steering controller or USB bridge and power/stop limits in Electronics instead of wiring to switch GPIOs.',
  },
  pedal: {
    kind: 'pedal',
    label: 'Pedal interface',
    reason:
      'Pedals require a documented potentiometer/Hall-effect analog input or matching wheel pedal port, not digital switch GPIOs.',
    nextStep:
      'Record the pedal interface, connector and voltage range in Electronics or connect to a verified racing wheel base.',
  },
  trackball: {
    kind: 'trackball',
    label: 'Optical quadrature trackball interface',
    reason:
      'Trackballs require a documented quadrature-to-USB/HID optical encoder interface (X/Y channels and supply voltage), not microswitch pins.',
    nextStep:
      'Document a compatible quadrature USB/HID interface board and supply rating in Electronics before wiring.',
  },
  spinner: {
    kind: 'spinner',
    label: 'Optical quadrature spinner interface',
    reason:
      'Spinners require a documented rotary quadrature-to-USB/HID interface (A/B channels and supply voltage), not digital switch pins.',
    nextStep:
      'Document a compatible rotary quadrature USB/HID interface board and supply rating in Electronics before wiring.',
  },
};

const TWIN_STICK_PICO = new Map<string, string>([
  ['MOVE UP', 'UP'],
  ['MOVE DOWN', 'DOWN'],
  ['MOVE RIGHT', 'RIGHT'],
  ['MOVE LEFT', 'LEFT'],
  // Documented GP2040-CE Pico R3 face-button diamond: B4 North, B1 South, B2 East, B3 West.
  ['FIRE UP', 'B4'],
  ['FIRE DOWN', 'B1'],
  ['FIRE RIGHT', 'B2'],
  ['FIRE LEFT', 'B3'],
]);

export function twinStickPicoAction(normalizedKey: string): string | undefined {
  return TWIN_STICK_PICO.get(normalizedKey);
}

export function targetHardwareKind(target: WireTarget): string {
  const raw = target.hardware?.trim() ?? '';
  if (!raw) return '';
  if (raw.startsWith('[')) {
    const match = /^\[\s*"([^"]+)"/.exec(raw);
    return match?.[1] ?? '';
  }
  return raw;
}

export function specialtyRequirement(target: WireTarget): SpecialtyRequirement | undefined {
  if (target.kind !== 'signal' && target.kind !== 'external') return undefined;
  const kind = targetHardwareKind(target);
  if (kind === 'wheel' || kind === 'pedal' || kind === 'trackball' || kind === 'spinner')
    return SPECIALTY[kind];
  if (target.kind === 'external')
    return /pedal/i.test(target.label) ? SPECIALTY.pedal : SPECIALTY.wheel;
  if (target.label === 'Interface')
    return /trackball/i.test(target.name) ? SPECIALTY.trackball : SPECIALTY.spinner;
  return undefined;
}

export function holdTargetsSummary(targets: WireTarget[]): {
  targetIds: string[];
  wireCount: number;
  externalCount: number;
} {
  let wireCount = 0;
  let externalCount = 0;
  const targetIds: string[] = [];
  for (const t of targets) {
    if (t.optional) continue;
    targetIds.push(t.id);
    if (t.kind === 'external') externalCount++;
    else wireCount++;
  }
  return { targetIds, wireCount, externalCount };
}

export function summarizeHoldCategories(details: WireHoldRecord[]): HoldCategorySummary[] {
  return wireHoldCategories.map((category) => {
    const items = details.filter((d) => d.category === category);
    return {
      category,
      label: wireHoldCategoryLabels[category],
      messages: items.length,
      wires: items.reduce((sum, item) => sum + item.wireCount, 0),
      external: items.reduce((sum, item) => sum + item.externalCount, 0),
    };
  });
}

export function holdNextStep(category: WireHoldCategory, control = ''): string {
  switch (category) {
    case 'unsupported-interface':
      return 'Use a documented specialty USB/HID or analog interface in Electronics instead of switch GPIOs.';
    case 'ambiguous-action':
      return (
        'Assign a documented GP2040-CE action or add a matching terminal label on a custom encoder' +
        (control ? ' for ' + control : '') +
        '.'
      );
    case 'unavailable-terminal':
      return 'Choose an encoder with an available, unreserved terminal or enable common-ground chaining when documented.';
    case 'missing-evidence':
      return 'Record the missing mechanism count, board pinout provenance or harness documentation before wiring.';
    case 'real-conflict':
      return 'Resolve duplicate action mappings, shared detachable encoders/plugs or locked leads before applying.';
  }
}
