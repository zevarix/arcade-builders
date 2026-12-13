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
  readonly reference: 'A0201' | 'A0211' | 'A0213';
  readonly attachment: number;
  readonly capDiameterMm: number;
  readonly aboveFlangeSeatMm: number;
  readonly flangeSeatToBodyEndMm: number;
  readonly overallLengthMm: number;
  readonly maximumThicknessMm: number;
}

// Rev 2.0.0, English edition, page 2. The 28 mm callout is a thread
// designation (M28), not the separately dimensioned 28.5 mm panel opening.
function lorenzo(drawing: LorenzoDrawing): ButtonProfile {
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
      page: 2,
      reviewedOn: '2026-12-12',
      revision: '2.0.0',
    },
    evidence: 'manufacturer-drawing',
    kind: 'button',
    mounting: 'threaded',
    holeDiameterMm: 28.5,
    holeToleranceMm: null,
    flangeDiameterMm: 33.5,
    capDiameterMm: drawing.capDiameterMm,
    aboveFlangeSeatMm: drawing.aboveFlangeSeatMm,
    overallLengthMm: drawing.overallLengthMm,
    bodyThread: 'M28',
    flangeSeatToBodyEndMm: drawing.flangeSeatToBodyEndMm,
    panelThicknessMm: { min: 1, max: drawing.maximumThicknessMm },
    switchDescription:
      'Drawing lists Crouzet/Honeywell 2-terminal (6.35 mm), Cherry 3-terminal (6.35 or 4.75 mm), and mini-switch options.',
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
