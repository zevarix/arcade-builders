import type { LeverProfile } from './catalog.mts';
import { identity, source } from './ultimarc-buttons.mts';
export { ultimarcButtons } from './ultimarc-buttons.mts';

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
