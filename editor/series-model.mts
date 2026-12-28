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
