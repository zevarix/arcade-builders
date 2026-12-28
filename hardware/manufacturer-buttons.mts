import type { ButtonProfile, ManufacturerEvidence } from './catalog.mts';

// Every unknown remains explicit. In particular, a nominal hole size does not
// establish the flange, retaining hardware, or installed electrical envelope.
const unknownEnvelope = {
  retainerOutsideRadiusMm: null,
  retainerThicknessMm: null,
  fullUnderPanelEnvelopeMm: null,
  connectorEnvelopeMm: null,
  flangeSeatToTerminalTipMm: null,
  bodyCalloutDiameterMm: null,
  physicalFit: 'not-tested',
} as const;

// Preserve +0.20 / -0.00 cutouts as closed intervals. Selecting a
// reference alone never picks a drill diameter inside either interval.
const serviceSwitch = {
  ...unknownEnvelope,
  manufacturer: 'E-Switch',
  evidence: 'manufacturer-drawing',
  kind: 'button',
  mounting: 'threaded',
  holeDiameterMm: null,
  holeToleranceMm: null,
  overallLengthMm: null,
  panelThicknessMm: { min: 1, max: 6 },
} as const;
const serviceUnknowns =
  'Measure usable thread, nut, seal, soldered leads and service clearance on the actual switch.';
export const serviceButtonProfiles: readonly ButtonProfile[] = [
  {
    ...serviceSwitch,
    id: 'e-switch-pv0h240ss',
    model: 'PV0H240SS',
    source: {
      url: 'https://configured-product-images.s3.amazonaws.com/2D/specs/PV0H240SS.pdf',
      title: 'E-Switch 52-PV0H240SS · high actuator',
      page: 1,
      revision: 'F',
      documentDate: '2024-05-16',
      reviewedOn: '2026-12-26',
    },
    holeRangeMm: { min: 12, max: 12.2 },
    flangeDiameterMm: 14,
    capDiameterMm: 9,
    flangeSeatToRimTopMm: 1.5,
    aboveFlangeSeatMm: 3,
    bodyThread: 'M12 × 0.75',
    flangeSeatToBodyEndMm: null,
    flangeSeatToTerminalTipMm: 18,
    switchDescription: 'Momentary SPST, high stainless actuator, unlit',
    unresolved: ['Bare terminal depth is 18 ± 1 mm. ' + serviceUnknowns],
  },
  ...(
    [
      ['F', 'flat', 1.5],
      ['H', 'high', 3.1],
      ['S', 'domed', 3],
    ] as const
  ).flatMap(([code, face, height]) =>
    (
      [
        ['2', 'solder', 17],
        ['6', 'screw', null],
      ] as const
    ).map(([end, termination, depth]): ButtonProfile => {
      const model = 'PV2' + code + end + '40SS';
      return {
        ...serviceSwitch,
        id: 'e-switch-' + model.toLowerCase(),
        model,
        source: {
          url: 'https://configured-product-images.s3.amazonaws.com/Datasheets/PV2.pdf',
          title:
            'E-Switch PV2 · p. 1 configuration and panel limits, p. 2 ' +
            termination +
            ' type, p. 3 ' +
            face +
            ' actuator',
          page: 2,
          revision: null,
          documentDate: '2026-03-18',
          reviewedOn: '2026-12-27',
        },
        holeRangeMm: { min: 16, max: 16.2 },
        flangeDiameterMm: 18,
        capDiameterMm: 12,
        aboveFlangeSeatMm: height,
        bodyThread: 'M16 × 1.0',
        flangeSeatToBodyEndMm: 14,
        flangeSeatToTerminalTipMm: depth,
        switchDescription:
          'Momentary SPST, ' + face + ' stainless actuator, ' + termination + ' terminals',
        unresolved: [
          (end === '6'
            ? 'The bore center is 15.9 ± 1 mm from the seat and the terminal block ends at 19 mm. Measure the projecting screw head separately. '
            : 'Bare terminal depth is 17 ± 1 mm in the series drawing. Confirm part revision and tolerances. ') +
            serviceUnknowns,
        ],
      };
    }),
  ),
  {
    ...serviceSwitch,
    id: 'e-switch-pv4f2b0ss',
    model: 'PV4F2B0SS',
    source: {
      url: 'https://configured-product-images.s3.amazonaws.com/2D/specs/PV4F2B0SS.pdf',
      title: 'E-Switch 52-PV4F2B0SS · unlit flat actuator, ECO-104373',
      page: 1,
      revision: 'D',
      documentDate: '2026-09-23',
      reviewedOn: '2026-12-27',
    },
    holeRangeMm: { min: 19, max: 19.2 },
    panelThicknessMm: { min: 1, max: 11 },
    flangeDiameterMm: 22,
    capDiameterMm: null,
    aboveFlangeSeatMm: 1.8,
    bodyThread: 'M19 × 1.0',
    flangeSeatToBodyEndMm: 27.5,
    flangeSeatToTerminalTipMm: 35,
    switchDescription: 'SPDT ON-(ON), flat stainless actuator, solder terminals, unlit',
    unresolved: [
      'Revision D shows 35 ± 1 mm to the bare terminals. The PV4 series drawing gives 36.9 ± 1 mm. Confirm the exact revision before sizing. ' +
        serviceUnknowns,
    ],
  },
];

function sanwa(
  model:
    | 'OBSF-24'
    | 'OBSF-30'
    | 'OBSN-24'
    | 'OBSN-30'
    | 'OBSFE-24'
    | 'OBSFE-30'
    | 'OBSF-30RG'
    | 'OBSC-30'
    | 'OBSJ-30',
  listing: string,
  mounting: ButtonProfile['mounting'],
  holeDiameterMm: number,
  maximumThicknessMm: number,
  switchDescription = 'SW-68 (as specified on the official standard-model listing)',
  reviewedOn = '2026-12-12',
): ButtonProfile {
  const source: ManufacturerEvidence = {
    url: 'https://www.sanwa-d.shop/shopdetail/' + listing + '/',
    title: model + ' — Sanwa Denshi official product listing',
    page: null,
    reviewedOn,
    revision: null,
  };
  return {
    ...unknownEnvelope,
    id: 'sanwa-' + model.toLowerCase(),
    manufacturer: 'Sanwa Denshi',
    model,
    source,
    evidence: 'manufacturer-specification',
    kind: 'button',
    mounting,
    holeDiameterMm,
    holeToleranceMm: 0.1,
    flangeDiameterMm: null,
    capDiameterMm: null,
    aboveFlangeSeatMm: null,
    overallLengthMm: null,
    bodyThread: null,
    flangeSeatToBodyEndMm: null,
    panelThicknessMm: { min: null, max: maximumThicknessMm },
    switchDescription,
    unresolved: [
      'Minimum panel thickness and actual clip seating or thread engagement.',
      'Flange, cap, body, retainer and installed switch/connector dimensions.',
      'Production revision and physical fit. Do not transfer this maximum to decorative or other variants.',
    ],
  };
}

export const sanwaButtonProfiles: readonly ButtonProfile[] = [
  sanwa('OBSF-24', '000000000110', 'snap-in', 24, 3.9),
  sanwa('OBSF-30', '000000000109', 'snap-in', 30, 3.9),
  sanwa('OBSN-24', '000000000179', 'threaded', 24, 5),
  sanwa('OBSN-30', '000000000178', 'threaded', 30, 5),
  // Verify each variant separately; neither appearance nor family establishes its limits.
  sanwa('OBSFE-24', '000000000112', 'snap-in', 24, 3.9, 'SW-68; elastomer cap', '2026-12-13'),
  sanwa('OBSFE-30', '000000000111', 'snap-in', 30, 3.9, 'SW-68; elastomer cap', '2026-12-13'),
  sanwa(
    'OBSF-30RG',
    '000000000180',
    'snap-in',
    30,
    3.7,
    'RG-SG (official high-life switch listing)',
    '2026-12-13',
  ),
  sanwa('OBSC-30', '000000000177', 'snap-in', 30, 3.9, 'SW-68; clear cap/body', '2026-12-13'),
  sanwa('OBSJ-30', '000000000174', 'snap-in', 30, 3.9, 'SW-68; metallic finish', '2026-12-13'),
];

interface LorenzoDrawing {
  readonly model: string;
  readonly reference: 'A0201' | 'A0211' | 'A0212' | 'A0213' | 'A0201C4TT000';
  readonly attachment: number;
  readonly capDiameterMm: number | null;
  readonly aboveFlangeSeatMm: number;
  readonly flangeSeatToBodyEndMm: number;
  readonly overallLengthMm: number;
  readonly maximumThicknessMm: number;
}

// The RGB assembly has its own page 1 drawing. Other models use page 2. The 28 mm callout is a thread
// designation (M28), not the separately dimensioned 28.5 mm panel opening.
function lorenzo(drawing: LorenzoDrawing): ButtonProfile {
  const rgb = drawing.reference === 'A0201C4TT000';
  const convex = drawing.reference === 'A0212';
  return {
    ...unknownEnvelope,
    id: 'il-' + drawing.reference.toLowerCase(),
    manufacturer: 'Industrias Lorenzo',
    model: drawing.model + ' (' + drawing.reference + ')',
    source: {
      url:
        'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=' +
        drawing.attachment,
      title: drawing.reference + ' ' + drawing.model + ' technical data (English)',
      page: rgb ? 1 : 2,
      reviewedOn: rgb || convex ? '2026-12-28' : '2026-12-12',
      revision: rgb ? '1.0.0' : '2.0.0',
    },
    evidence: 'manufacturer-drawing',
    kind: 'button',
    mounting: 'threaded',
    holeDiameterMm: 28.5,
    holeToleranceMm: null,
    flangeDiameterMm: convex ? 33.4 : 33.5,
    capDiameterMm: drawing.capDiameterMm,
    aboveFlangeSeatMm: drawing.aboveFlangeSeatMm,
    overallLengthMm: drawing.overallLengthMm,
    bodyThread: 'M28',
    flangeSeatToBodyEndMm: drawing.flangeSeatToBodyEndMm,
    panelThicknessMm: { min: 1, max: drawing.maximumThicknessMm },
    switchDescription: rgb
      ? 'CH3T-4,75 with RGB PCB and 200 mm lead. Check the actual wire exit and bend.'
      : 'Drawing lists Crouzet/Honeywell 2-terminal (6.35 mm), Cherry 3-terminal (6.35 or 4.75 mm), and mini-switch options.',
    unresolved: [
      'Exact retaining nut outside dimensions, installation and removal clearance.',
      'Overall length is for the illustrated assembly; selected switch, terminal orientation and mating connector may differ.',
      'Installed under-panel depth and full lateral envelope must be measured.',
      'Confirm thread engagement, actual panel stack and physical fit.',
    ],
  };
}

export const lorenzoButtonProfiles: readonly ButtonProfile[] = [
  lorenzo({
    model: 'PSL',
    reference: 'A0201',
    attachment: 986,
    capDiameterMm: 22,
    aboveFlangeSeatMm: 7.6,
    flangeSeatToBodyEndMm: 31.2,
    overallLengthMm: 65,
    maximumThicknessMm: 20,
  }),
  lorenzo({
    model: 'PSL-L',
    reference: 'A0211',
    attachment: 988,
    capDiameterMm: 22.4,
    aboveFlangeSeatMm: 7.8,
    flangeSeatToBodyEndMm: 35.7,
    overallLengthMm: 70,
    maximumThicknessMm: 25,
  }),
  lorenzo({
    model: 'PSL-L/CV',
    reference: 'A0213',
    attachment: 992,
    capDiameterMm: 22.3,
    aboveFlangeSeatMm: 6.5,
    flangeSeatToBodyEndMm: 35.7,
    overallLengthMm: 68,
    maximumThicknessMm: 25,
  }),
  lorenzo({
    model: 'PSL/CV',
    reference: 'A0212',
    attachment: 990,
    capDiameterMm: 22.2,
    aboveFlangeSeatMm: 7.8,
    flangeSeatToBodyEndMm: 30.2,
    overallLengthMm: 64.2,
    maximumThicknessMm: 20,
  }),
  lorenzo({
    model: 'PSL-H+PCI LED RGB Milky',
    reference: 'A0201C4TT000',
    attachment: 996,
    capDiameterMm: null,
    aboveFlangeSeatMm: 7.6,
    flangeSeatToBodyEndMm: 31.2,
    overallLengthMm: 65.1,
    maximumThicknessMm: 20,
  }),
  // A0204 has an internal switch and a different drawing revision/geometry.
  // Its side view labels a 28 mm body diameter, not an explicit M28 thread.
  {
    ...unknownEnvelope,
    id: 'il-a0204',
    manufacturer: 'Industrias Lorenzo',
    model: 'PSL-MI (A0204)',
    source: {
      url: 'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=998',
      title: 'A0204 PSL-MI technical data (English)',
      page: 2,
      reviewedOn: '2026-12-13',
      revision: '3.0.0',
    },
    evidence: 'manufacturer-drawing',
    kind: 'button',
    mounting: 'threaded',
    holeDiameterMm: 28.5,
    holeToleranceMm: null,
    flangeDiameterMm: 34,
    capDiameterMm: 21.5,
    bodyCalloutDiameterMm: 28,
    aboveFlangeSeatMm: 6.3,
    overallLengthMm: 42.7,
    bodyThread: null,
    flangeSeatToBodyEndMm: null,
    panelThicknessMm: { min: 1, max: 20 },
    switchDescription: 'Internal miniature microswitch; drawing lists multiple switch options.',
    unresolved: [
      'Exact thread designation, nut dimensions and tool access.',
      'Overall length refers to the illustrated assembly and does not establish installed connector clearance.',
      'Confirm selected switch and actual unit revision, mounting stack and physical fit.',
      'The related A0203 is a separate unthreaded shifter configuration, not this profile.',
    ],
  },
];

// The two screw-in pages independently show a 30–32 mm opening and 1–13 mm
// panel. Their drawings split the 6.5 mm cap-to-seat height differently.
// The 19.7 mm callout stops at the barrel, not at the terminal tips.
function qanbaClear(lx: boolean): ButtonProfile {
  const model = lx ? 'Gravity LX Clear 30 screw-in' : 'Gravity Clear 30 screw-in';
  return {
    ...unknownEnvelope,
    id: lx ? 'qanba-gravity-lx-clear-30' : 'qanba-gravity-clear-30',
    manufacturer: 'Qanba',
    model,
    source: {
      url:
        'https://www.qanba.com/products/qanba-gravity-clear-30mm-mechanical-pushbutton' +
        (lx ? '-9' : ''),
      title: model + ' · BUTTONS SIZE figure and product specification',
      page: null,
      reviewedOn: '2026-12-19',
      revision: null,
    },
    evidence: 'manufacturer-specification',
    kind: 'button',
    mounting: 'threaded',
    holeDiameterMm: null,
    holeRangeMm: { min: 30, max: 32 },
    holeToleranceMm: null,
    flangeDiameterMm: 33.6,
    capDiameterMm: 24.48,
    flangeSeatToRimTopMm: lx ? 3 : 3.8,
    aboveFlangeSeatMm: 6.5,
    flangeSeatToBodyEndMm: 19.7,
    retainerThicknessMm: 5.97,
    overallLengthMm: null,
    bodyThread: null,
    panelThicknessMm: { min: 1, max: 13 },
    switchDescription: 'Omron mechanical switch',
    unresolved: [
      'Nut outside diameter and thread designation; seat to bare terminal tip is not dimensioned.',
      'Complete underside, connector and wiring envelope, production revision and physical fit.',
    ],
  };
}

const qanbaKT30: ButtonProfile = {
  ...unknownEnvelope,
  id: 'qanba-gravity-kt-30',
  manufacturer: 'Qanba',
  model: 'Gravity KT 30 snap-in',
  source: {
    url: 'https://www.qanba.com/products/gravity-kt',
    title: 'Gravity KT 30 mm · mm/inch figure',
    page: null,
    reviewedOn: '2026-12-19',
    revision: null,
  },
  evidence: 'manufacturer-specification',
  kind: 'button',
  mounting: 'snap-in',
  holeDiameterMm: null,
  holeToleranceMm: null,
  flangeDiameterMm: 33.6,
  capDiameterMm: 25.51,
  bodyCalloutDiameterMm: 28.9,
  flangeSeatToRimTopMm: 2.88,
  aboveFlangeSeatMm: 6.14,
  flangeSeatToBodyEndMm: 19.7,
  flangeSeatToTerminalTipMm: 28.25,
  overallLengthMm: null,
  bodyThread: null,
  panelThicknessMm: null,
  switchDescription: null,
  unresolved: [
    'Panel opening and thickness are not specified; body diameter is not a cutout.',
    'Complete clip, switch, connector and wiring envelope, production revision and actual fit.',
  ],
};

export const qanbaButtonProfiles: readonly ButtonProfile[] = [
  qanbaClear(true),
  qanbaClear(false),
  qanbaKT30,
];

function gamerFinger(
  size: 24 | 30,
  fixing: 'buckle' | 'screw',
  panelThicknessMm: ButtonProfile['panelThicknessMm'],
): ButtonProfile {
  const screw = fixing === 'screw';
  const model = 'HBFS-' + size + '-G3-' + fixing.toUpperCase() + ' Black';
  return {
    ...unknownEnvelope,
    id: 'gamerfinger-hbfs-' + size + '-g3-' + fixing + '-black',
    manufacturer: 'GamerFinger',
    model,
    source: {
      url:
        'https://shop.gamerfinger.com/product/hbfs-' +
        size +
        '-g3-black' +
        (screw ? '-screw' : '') +
        '/',
      title: model + ' · SKU HBFS-' + (screw ? 'S' : 'B') + size + 'K',
      page: null,
      reviewedOn: '2026-12-19',
      revision: null,
    },
    evidence: 'manufacturer-specification',
    kind: 'button',
    mounting: screw ? 'threaded' : 'snap-in',
    holeDiameterMm: size,
    holeToleranceMm: null,
    flangeDiameterMm: null,
    capDiameterMm: null,
    aboveFlangeSeatMm: null,
    overallLengthMm: null,
    bodyThread: null,
    flangeSeatToBodyEndMm: null,
    panelThicknessMm,
    switchDescription: 'Cherry MX Speed Silver (listed switch)',
    unresolved: [
      ...(panelThicknessMm === null
        ? ['Panel thickness limits are not published for this variant.']
        : []),
      'Opening tolerance, flange, cap, axial body and retainer dimensions.',
      'Complete underside and mating connector/wiring envelope, production revision and physical fit.',
    ],
  };
}

export const gamerFingerButtonProfiles: readonly ButtonProfile[] = [
  gamerFinger(24, 'buckle', null),
  gamerFinger(24, 'screw', { min: 1, max: 10 }),
  gamerFinger(30, 'buckle', { min: 2, max: 4 }),
  gamerFinger(30, 'screw', null),
];
