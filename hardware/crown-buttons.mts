import type { ButtonProfile } from './catalog.mts';

// The maker serves these sheets over HTTP only. Link to the manual source register.
export const crownSourceNotes =
  'https://arcade.builders/docs/reference/sources/#crown-203-drawings';

const defaults = {
  manufacturer: 'Crown (Samducksa)',
  kind: 'button',
  evidence: 'manufacturer-drawing',
  physicalFit: 'not-tested',
  panelThicknessMm: null,
  holeToleranceMm: null,
  capDiameterMm: null,
  bodyCalloutDiameterMm: null,
  bodyThread: null,
  aboveFlangeSeatMm: null,
  flangeSeatToBodyEndMm: null,
  flangeSeatToTerminalTipMm: null,
  retainerOutsideRadiusMm: null,
  retainerThicknessMm: null,
  fullUnderPanelEnvelopeMm: null,
  connectorEnvelopeMm: null,
  overallLengthMm: 40,
  flangeDiameterMm: 32,
  switchDescription: null,
} as const;

function source(entry: number, sheet: number) {
  return {
    url: crownSourceNotes,
    title: 'Samducksa source notes · entry ' + entry + ' · PD_1_' + sheet + '.jpg',
    reviewedOn: '2026-12-20',
    page: null,
    revision: null,
  };
}

function cherry(clear: boolean): ButtonProfile {
  return {
    ...defaults,
    id: clear ? 'crown-sdb-203c-30' : 'crown-sdb-203-30',
    model: clear ? 'SDB-203C-30mm Cherry' : 'SDB-203-30mm Cherry',
    source: clear ? source(422, 541) : source(421, 540),
    mounting: 'threaded',
    alsoSnapIn: true,
    holeDiameterMm: 30,
    flangeDiameterMm: 33,
    flangeSeatToRimTopMm: 3,
    aboveFlangeSeatMm: 7,
    flangeSeatToBodyEndMm: 25,
    overallLengthMm: null,
    switchDescription: 'Cherry MX Speed Silver',
    unresolved: [
      'The same sheet gives a 10 mm maximum in English and 16 mm in Korean. Verify the nut or clips on your panel before cutting.',
      'Check terminal and wire clearance on the actual assembly.',
    ],
  };
}

export const crownButtons: readonly ButtonProfile[] = [
  {
    ...defaults,
    id: 'crown-cwb-203-a',
    model: 'CWB 203 A',
    source: source(114, 410),
    mounting: 'snap-in',
    holeDiameterMm: null,
    unresolved: [
      'No panel cutout is specified. The 23 mm inner dimension and the 203 C opening do not establish the hole. Check clip engagement and wiring.',
    ],
  },
  {
    ...defaults,
    id: 'crown-cwb-203-c',
    model: 'CWB 203 C',
    source: source(115, 409),
    mounting: 'threaded',
    holeDiameterMm: 27.5,
    unresolved: [
      'Use only for the illustrated threaded 203 C with solder terminals. Confirm the exact assembly, nut and wiring space.',
    ],
  },
  cherry(false),
  cherry(true),
];
