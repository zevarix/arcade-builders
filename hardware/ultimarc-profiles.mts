import type { ButtonProfile, LeverProfile, ManufacturerEvidence } from './catalog.mts';

const base = 'https://www.ultimarc.com/';
const source = (path: string, title: string, page: number | null = null): ManufacturerEvidence => ({
  url: base + path,
  title,
  page,
  reviewedOn: '2026-12-19',
  revision: null,
});
const identity = (id: string, model: string) => ({
  id: 'ultimarc-' + id,
  manufacturer: 'Ultimarc',
  model,
  physicalFit: 'not-tested' as const,
});
const buttonDefaults = {
  kind: 'button',
  mounting: 'threaded',
  holeDiameterMm: null,
  holeToleranceMm: null,
  flangeDiameterMm: null,
  capDiameterMm: null,
  bodyCalloutDiameterMm: null,
  aboveFlangeSeatMm: null,
  flangeSeatToTerminalTipMm: null,
  retainerOutsideRadiusMm: null,
  retainerThicknessMm: null,
  overallLengthMm: null,
  bodyThread: null,
  flangeSeatToBodyEndMm: null,
  fullUnderPanelEnvelopeMm: null,
  connectorEnvelopeMm: null,
} as const;
export const ultimarcButtons: readonly ButtonProfile[] = [
  {
    ...buttonDefaults,
    ...identity('classic', 'Classic pushbutton (illustrated switch)'),
    source: source('images/1/button-diag.gif', 'Classic button dimension drawing'),
    evidence: 'manufacturer-drawing',
    flangeDiameterMm: 33.5,
    capDiameterMm: 22.3,
    aboveFlangeSeatMm: 7.5,
    flangeSeatToBodyEndMm: 31,
    overallLengthMm: 64.25,
    bodyThread: 'M28 x 2',
    panelThicknessMm: { min: 1, max: 20 },
    switchDescription: 'Illustrated external microswitch',
    unresolved: [
      'Body thread is not a specified opening. Confirm current thread length, switch and connector clearance.',
    ],
  },
  {
    ...buttonDefaults,
    ...identity('ultralux', 'Ultralux standard LED (chrome/translucent)'),
    source: source('images/1/ulux-diag.gif', 'Ultralux button dimension drawing'),
    evidence: 'manufacturer-drawing',
    holeRangeMm: { min: 28, max: 30 },
    flangeDiameterMm: 34,
    capDiameterMm: 23.8,
    bodyCalloutDiameterMm: 28,
    flangeSeatToRimTopMm: 3.8,
    aboveFlangeSeatMm: 6.5,
    flangeSeatToBodyEndMm: 31,
    overallLengthMm: 65,
    panelThicknessMm: { min: 1, max: 25 },
    switchDescription: 'External microswitch and standard bayonet LED',
    unresolved: [
      'Opening interval and rim height are from both product listings. RGB option, connectors and complete clearance are not qualified.',
    ],
  },
  {
    ...buttonDefaults,
    ...identity('goldleaf', 'GoldLeaf pushbutton'),
    source: source('arcade/buttons/goldleaf-pushbuttons/', 'GoldLeaf product specification'),
    evidence: 'manufacturer-specification',
    panelThicknessMm: { min: null, max: 19 },
    switchDescription: 'Integral leaf switch',
    unresolved: [
      '10 mm describes the moving part only, not installation depth. Opening, external dimensions, RGB option and connectors remain unqualified.',
    ],
  },
];

const leverDefaults = {
  kind: 'lever',
  evidence: 'manufacturer-drawing',
  plate: null,
  plateThicknessMm: null,
  roundMountHoleDiameterMm: null,
  upperShaftReference: null,
  upperShaftReferenceHeightMm: null,
  plateTopToBottomMm: null,
  shaftThread: null,
  shaftOpeningDiameterMm: null,
  completeMountPattern: null,
  fullUnderPanelEnvelopeMm: null,
  installedDepthMm: null,
  connectorEnvelopeMm: null,
} as const;
const standard = {
  ...leverDefaults,
  source: source('images/1/ultrastik_diag.jpg', 'UltraStik 360 standard mounting drawing'),
  plateWidthMm: 91,
  plateDepthMm: 80,
  roundMountHoleDiameterMm: 6,
  upperShaftReference: 'handle-top',
  plateTopToBottomMm: 50,
  mountingSpacingsMm: { feature: 'round-holes', x: 76, y: 66 },
  unresolved: [
    'Standard shaft only. Optional longer shaft and restrictors are separate; front ball-top restrictor opening does not apply to the base lever.',
  ],
} as const;
export const ultimarcLevers: readonly LeverProfile[] = [
  {
    ...standard,
    ...identity('ultrastik-360-oval', 'UltraStik 360 standard oval top'),
    upperShaftReferenceHeightMm: 78,
  },
  {
    ...standard,
    ...identity('ultrastik-360-ball', 'UltraStik 360 standard ball top'),
    upperShaftReferenceHeightMm: 69,
  },
  {
    ...leverDefaults,
    ...identity('ultrastik-360-flight', 'UltraStik 360 flight stick'),
    source: source('images/1/u360f-diag3.jpg', 'UltraStik 360 flight mounting drawing'),
    plateWidthMm: 97,
    plateDepthMm: 64,
    upperShaftReference: 'handle-top',
    upperShaftReferenceHeightMm: 130,
    mountingSpacingsMm: { feature: 'slotted-features', x: 81.6, y: 44 },
    unresolved: [
      'Handle height comes from the separate flight elevation (u360f_dims.jpg). Slot widths and underside are unknown; standard restrictors do not fit.',
    ],
  },
  {
    ...leverDefaults,
    ...identity('servostik', 'ServoStik (with servo motor)'),
    source: source('images/1/servostik_mounting.pdf', 'ServoStik mounting drawing', 1),
    plateWidthMm: 78,
    plateDepthMm: 95,
    illustratedPlanSpanMm: { width: 105, depth: 104, includes: 'servo-motor' },
    unresolved: [
      'Combined plan span includes the motor but not the separate control board, harness, mounting kit or installed clearance.',
    ],
  },
  {
    ...leverDefaults,
    ...identity('mag-stik-plus', 'Mag-Stik Plus (illustrated grip)'),
    source: source('images/1/tstik-diag.gif', 'Mag-Stik Plus mounting drawing'),
    plateWidthMm: 63,
    plateDepthMm: 95.5,
    plateThicknessMm: 2,
    upperShaftReference: 'handle-top',
    upperShaftReferenceHeightMm: 88,
    unresolved: [
      '54 mm lower dimension starts below the plate top; it is not entered as top-plane depth. Mixed slot references and optional ball top require verification.',
    ],
  },
];
