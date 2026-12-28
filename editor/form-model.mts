import { record, invalid } from './enclosure-input.mjs';

// Keep this marker stable for saved studies, even if a catalog entry is revised.
export const studySourcePrefix = 'Custom study · ';

export const forms = {
  upright: 'Upright',
  bartop: 'Bartop',
  accessible: 'Seated and standing',
  wide: 'Wide four-player',
  hideaway: 'Hideaway',
  case: 'Portable case',
  rotating: 'Rotating screen',
} as const;
export type FormKind = keyof typeof forms;
export const supportFields = {
  supportHeight: 'Surface height',
  supportWidth: 'Bearing width',
  supportDepth: 'Bearing depth',
  overhang: 'Front overhang',
  tableWidth: 'Available width',
  tableDepth: 'Available depth',
  backClearance: 'Behind shell',
  cord: 'Cable allowance',
  vent: 'Vent space',
  service: 'Service pull',
} as const;
export type SupportKey = keyof typeof supportFields;
export type CabinetForm = { kind: FormKind | 'wall' } & Record<SupportKey, number | null>;
export function isForm(key: unknown): key is FormKind {
  return typeof key === 'string' && Object.hasOwn(forms, key);
}
export const kinds = Object.keys(forms).filter(isForm);
export const supportKeys = Object.keys(supportFields).filter((key): key is SupportKey =>
  Object.hasOwn(supportFields, key),
);

export function blankForm(kind: CabinetForm['kind']): CabinetForm {
  return {
    kind,
    supportHeight: kind === 'wall' || kind === 'bartop' || kind === 'case' ? null : 0,
    supportWidth: null,
    supportDepth: null,
    overhang: 0,
    tableWidth: null,
    tableDepth: null,
    backClearance: null,
    cord: null,
    vent: null,
    service: null,
  };
}
export function validateForm(data: unknown): CabinetForm {
  const r = record(data, ['kind', ...supportKeys]);
  const kind = r['kind'];
  if (kind !== 'wall' && !isForm(kind)) return invalid();
  const result = blankForm(kind);
  for (const key of supportKeys) {
    const v = r[key];
    if (
      v !== null &&
      (typeof v !== 'number' ||
        !Number.isFinite(v) ||
        v > 1000 ||
        v < (key === 'overhang' ? -1000 : 0) ||
        (v === 0 && ['supportWidth', 'supportDepth', 'tableWidth', 'tableDepth'].includes(key)))
    )
      throw Error('Check ' + supportFields[key].toLowerCase() + '.');
    result[key] = v;
  }
  return result;
}
