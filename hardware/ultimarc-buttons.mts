import type { ButtonProfile, ManufacturerEvidence } from './catalog.mts';

const base = 'https://www.ultimarc.com/';
export const source = (
  path: string,
  title: string,
  page: number | null = null,
): ManufacturerEvidence => ({
  url: base + path,
  title,
  page,
  reviewedOn: '2026-12-19',
  revision: null,
});
export const identity = (id: string, model: string) => ({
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
