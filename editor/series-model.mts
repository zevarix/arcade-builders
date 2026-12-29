import type { Cabinet } from './cabinet-model.mjs';
import { forms, studySourcePrefix, type SupportKey } from './form-model.mjs';
import { invalid, property, record } from './enclosure-input.mjs';

export type Installation =
  | { kind: 'wall'; spacing: number; lower: number; upper: number; standoff: number }
  | { kind: 'pedestal'; spacing: number; offset: number; connector: number; fasteners: number }
  | {
      kind: 'driver';
      seatWidth: number;
      seatDepth: number;
      seatHeight: number;
      seatGap: number;
      backHeight: number;
    }
  | { kind: 'roller'; plateWidth: number; plateDepth: number; handRadius: number; travel: number };

export const installationFields = {
  wall: {
    spacing: 'Mount spacing across',
    lower: 'Lower row above base',
    upper: 'Upper row above base',
    standoff: 'Wall to back panel',
  },
  pedestal: {
    spacing: 'Pin spacing across',
    offset: 'Pin row from rear',
    connector: 'Plug from left',
    fasteners: 'Removable fasteners',
  },
  driver: {
    seatWidth: 'Seat width',
    seatDepth: 'Seat depth',
    seatHeight: 'Seat height',
    seatGap: 'Seat gap from base',
    backHeight: 'Back above seat',
  },
  roller: {
    plateWidth: 'Plate width',
    plateDepth: 'Plate depth',
    handRadius: 'Hand radius',
    travel: 'Follow-through',
  },
} as const;

export function validateInstallation(input: unknown): Installation {
  const kind = property(input, 'kind');
  if (kind !== 'wall' && kind !== 'pedestal' && kind !== 'driver' && kind !== 'roller')
    return invalid();
  const row = record(input, ['kind', ...Object.keys(installationFields[kind])]);
  const n = (key: string, zero = false) => {
    const v = row[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v > 1000 || v < (zero ? 0 : 0.00001))
      throw Error('Check installation dimensions in the current units.');
    return v;
  };
  switch (kind) {
    case 'wall': {
      const lower = n('lower', true),
        upper = n('upper');
      if (upper <= lower) throw Error('The upper mounting row must be above the lower row.');
      return { kind, spacing: n('spacing'), lower, upper, standoff: n('standoff', true) };
    }
    case 'pedestal': {
      const fasteners = n('fasteners');
      if (!Number.isInteger(fasteners) || fasteners > 64)
        throw Error('Enter a whole fastener count from 1 to 64.');
      return {
        kind,
        spacing: n('spacing'),
        offset: n('offset', true),
        connector: n('connector', true),
        fasteners,
      };
    }
    case 'driver':
      return {
        kind,
        seatWidth: n('seatWidth'),
        seatDepth: n('seatDepth'),
        seatHeight: n('seatHeight'),
        seatGap: n('seatGap', true),
        backHeight: n('backHeight'),
      };
    case 'roller':
      return {
        kind,
        plateWidth: n('plateWidth'),
        plateDepth: n('plateDepth'),
        handRadius: n('handRadius'),
        travel: n('travel', true),
      };
  }
}

// Wall ribbon has measured mount rows. Wall bar may have no mount dimensions.
// Earlier Wall bar files used the shared short shell and only recorded their
// installation in the study source. Never infer mounting from a user title.
export function wallMounted(c: Cabinet) {
  return (
    c.installation?.kind === 'wall' ||
    c.form?.kind === 'wall' ||
    (c.form?.kind === 'bartop' &&
      !c.installation &&
      !!c.review?.source.startsWith(studySourcePrefix + 'Wall bar · '))
  );
}
export function pinballPlayfield(c: Cabinet) {
  const d = c.equipment?.display;
  const portrait = (d?.active.height ?? 0) > (d?.active.width ?? 0);
  return (
    (portrait && c.equipment?.marquee?.mode === 'screen' && (d?.body.tilt ?? 0) >= 60) ||
    !!c.accessories?.some((p) => p.kind === 'flipper' || p.kind === 'launch')
  );
}
export function formName(c: Cabinet) {
  if (wallMounted(c)) return 'Wall mounted';
  if (c.installation?.kind === 'pedestal') return 'Lift-off pedestal';
  if (c.installation?.kind === 'driver') return 'Seated';
  if (c.equipment?.display?.external) return 'Pedestal';
  if (pinballPlayfield(c)) return 'Virtual pinball';
  const kind = c.form?.kind ?? 'upright';
  return kind === 'wall' ? 'Wall mounted' : forms[kind];
}
export function supportPrompt(c: Cabinet) {
  if (wallMounted(c))
    return 'Verify wall backing, brackets, fasteners and restraint for the loaded cabinet. Mount capacity is unverified.';
  if (c.installation?.kind === 'pedestal')
    return 'Check the pedestal bearing area and restraint at the removable joint.';
  if (c.form?.kind === 'bartop' || c.form?.kind === 'case')
    return 'Check bearing, overhang and restraint on the actual tabletop.';
  return '';
}
export function applicableSupport(c: Cabinet, key: SupportKey) {
  const wall = wallMounted(c);
  if (wall && (key === 'overhang' || key === 'supportWidth' || key === 'supportDepth'))
    return false;
  return (
    !(wall || c.installation?.kind === 'pedestal') || (key !== 'tableWidth' && key !== 'tableDepth')
  );
}
