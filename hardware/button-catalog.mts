import type { ButtonProfile } from './catalog.mts';
import { drawing, identity } from './seimitsu-evidence.mts';
import {
  sanwaButtonProfiles,
  lorenzoButtonProfiles,
  qanbaButtonProfiles,
  gamerFingerButtonProfiles,
  serviceButtonProfiles,
} from './manufacturer-buttons.mts';
import { ultimarcButtons } from './ultimarc-buttons.mts';
import { crownButtons } from './crown-buttons.mts';
import { baolianButtons } from './baolian-buttons.mts';
import { oscButtons } from './osc-buttons.mts';

const buttonUnresolved = [
  'Complete retaining-clip or nut and switch envelope, installation/removal clearance.',
  'Mating connectors, wiring bend radius and actual panel fit.',
  'Production revision, tolerances and physical qualification.',
] as const;
const originalButtonUnknowns = {
  holeToleranceMm: null,
  overallLengthMm: null,
  bodyThread: null,
  flangeSeatToBodyEndMm: null,
  switchDescription: null,
} as const;

// The product page's BUTTON SIZE elevation identifies both KS snap-in sizes
// and the permitted round openings. Diameter callouts measure different features.
function qanbaKS(size: 24 | 30): ButtonProfile {
  return {
    id: 'qanba-gravity-ks-' + size,
    manufacturer: 'Qanba',
    model: 'Gravity KS ' + size + ' snap-in',
    source: {
      url: 'https://www.qanba.com/products/qanba-gravity-30ks-button-clear-blue',
      title: 'Gravity KS 30/24 mm · BUTTON SIZE figure',
      page: null,
      reviewedOn: '2026-12-19',
      revision: null,
    },
    evidence: 'manufacturer-specification',
    physicalFit: 'not-tested',
    unresolved: [
      'Complete clip envelope, connector and wire clearance, production revision and actual fit are unknown.',
    ],
    kind: 'button',
    mounting: 'snap-in',
    holeDiameterMm: null,
    holeToleranceMm: null,
    holeRangeMm: { min: size, max: size + 0.5 },
    flangeDiameterMm: size === 30 ? 33.6 : 27.2,
    capDiameterMm: size === 30 ? 25.5 : 20.7,
    bodyCalloutDiameterMm: size === 30 ? 28.9 : 23.7,
    flangeSeatToRimTopMm: 2.8,
    aboveFlangeSeatMm: 5.6,
    flangeSeatToTerminalTipMm: size === 30 ? 28.3 : 26.5,
    retainerOutsideRadiusMm: null,
    retainerThicknessMm: null,
    panelThicknessMm: { min: 1, max: 5 },
    overallLengthMm: null,
    bodyThread: null,
    flangeSeatToBodyEndMm: null,
    switchDescription: 'Omron mechanical switch',
    fullUnderPanelEnvelopeMm: null,
    connectorEnvelopeMm: null,
  };
}

export const seimitsuButtons: readonly ButtonProfile[] = [
  {
    ...identity('seimitsu-ps-14-d', 'PS-14-D', drawing('PS-14-D')),
    ...originalButtonUnknowns,
    kind: 'button',
    mounting: 'snap-in',
    holeDiameterMm: 24,
    flangeDiameterMm: 26.7,
    capDiameterMm: 20,
    bodyCalloutDiameterMm: 23.6,
    aboveFlangeSeatMm: 4.5,
    flangeSeatToTerminalTipMm: 32.5,
    retainerOutsideRadiusMm: null,
    retainerThicknessMm: null,
    panelThicknessMm: { min: 1.2, max: 3 },
    fullUnderPanelEnvelopeMm: null,
    connectorEnvelopeMm: null,
    unresolved: buttonUnresolved,
  },
  {
    ...identity('seimitsu-ps-14-g', 'PS-14-G', drawing('PS-14-G')),
    ...originalButtonUnknowns,
    kind: 'button',
    mounting: 'snap-in',
    holeDiameterMm: 30,
    flangeDiameterMm: 34.5,
    capDiameterMm: 26.2,
    bodyCalloutDiameterMm: 29.8,
    aboveFlangeSeatMm: 5.2,
    flangeSeatToTerminalTipMm: 33.2,
    retainerOutsideRadiusMm: null,
    retainerThicknessMm: null,
    panelThicknessMm: { min: 1.2, max: 3 },
    fullUnderPanelEnvelopeMm: null,
    connectorEnvelopeMm: null,
    unresolved: buttonUnresolved,
  },
  {
    ...identity(
      'seimitsu-ps-14-dn',
      'PS-14-DN',
      drawing('PS-14-DN', 'PS-14-DN / PS-14-DN-C / PS-14-DN-K'),
    ),
    ...originalButtonUnknowns,
    kind: 'button',
    mounting: 'threaded',
    holeDiameterMm: 24,
    flangeDiameterMm: 26.7,
    capDiameterMm: 19.8,
    bodyCalloutDiameterMm: 22.4,
    aboveFlangeSeatMm: 6.4,
    flangeSeatToTerminalTipMm: 31.2,
    retainerOutsideRadiusMm: 14.2,
    retainerThicknessMm: 6,
    panelThicknessMm: null,
    fullUnderPanelEnvelopeMm: null,
    connectorEnvelopeMm: null,
    unresolved: [
      ...buttonUnresolved,
      'Allowed panel thickness and minimum thread engagement are not stated on this drawing.',
    ],
  },
  {
    ...identity(
      'seimitsu-ps-14-gn',
      'PS-14-GN',
      drawing('PS-14-GN', 'PS-14-GN / PS-14-GN-C / PS-14-KN'),
    ),
    ...originalButtonUnknowns,
    kind: 'button',
    mounting: 'threaded',
    holeDiameterMm: 30,
    flangeDiameterMm: 33,
    capDiameterMm: 24.4,
    bodyCalloutDiameterMm: 28.2,
    aboveFlangeSeatMm: 6.9,
    flangeSeatToTerminalTipMm: 34.3,
    retainerOutsideRadiusMm: 17.5,
    retainerThicknessMm: 6,
    panelThicknessMm: null,
    fullUnderPanelEnvelopeMm: null,
    connectorEnvelopeMm: null,
    unresolved: [
      ...buttonUnresolved,
      'Allowed panel thickness and minimum thread engagement are not stated on this drawing.',
    ],
  },
];

export const additionalButtons: readonly ButtonProfile[] = [
  ...sanwaButtonProfiles,
  ...lorenzoButtonProfiles,
  qanbaKS(24),
  qanbaKS(30),
  ...qanbaButtonProfiles,
  ...gamerFingerButtonProfiles,
  ...serviceButtonProfiles,
];

// Only button records participate in startup and the interactive chooser.
export const buttonCatalog: readonly ButtonProfile[] = [
  ...seimitsuButtons,
  ...additionalButtons,
  ...ultimarcButtons,
  ...baolianButtons,
  ...crownButtons,
  ...oscButtons,
];

export function positive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) throw Error('Invalid ' + name);
}

export type ThicknessAssessment =
  | 'within-documented-range'
  | 'outside-documented-range'
  | 'not-above-documented-maximum'
  | 'not-below-documented-minimum'
  | 'not-documented';

// This evaluates only one documented dimension, never actual fit.
export function assessPanelThickness(
  profile: ButtonProfile,
  thicknessMm: number,
): ThicknessAssessment {
  positive(thicknessMm, 'panel thickness');
  const range = profile.panelThicknessMm;
  if (range === null) return 'not-documented';
  // Tolerate conversion noise only (inches are canonical in the saved design).
  if (
    (range.max !== null && thicknessMm - range.max > 1e-9) ||
    (range.min !== null && range.min - thicknessMm > 1e-9)
  )
    return 'outside-documented-range';
  if (range.min === null) return 'not-above-documented-maximum';
  if (range.max === null) return 'not-below-documented-minimum';
  return 'within-documented-range';
}

// Assess the stored opening against only documented dimensions. A nominal
// without a tolerance permits four-decimal inch display rounding, not a cut tolerance.
export function assessButtonHole(profile: ButtonProfile, holeMm: number | null) {
  if (holeMm === null) return 'not-measured';
  positive(holeMm, 'saved hole');
  const { holeDiameterMm: nominal, holeToleranceMm: tolerance, holeRangeMm: range } = profile;
  if (range) return holeMm >= range.min - 1e-9 && holeMm <= range.max + 1e-9 ? 'within' : 'outside';
  if (nominal === null) return 'not-documented';
  return Math.abs(holeMm - nominal) <= (tolerance ?? 0.000050001 * 25.4) + 1e-9
    ? 'within'
    : 'outside';
}

export function mountingLabel(profile: ButtonProfile): string {
  return profile.alsoSnapIn ? 'threaded or snap-in' : profile.mounting;
}

export function holeLabel(profile: ButtonProfile): string {
  const { holeDiameterMm: nominal, holeToleranceMm: tolerance, holeRangeMm: range } = profile;
  if (range) return range.min + '–' + range.max + ' mm opening range';
  if (nominal === null) return 'Opening unknown';
  return nominal + (tolerance === null ? '' : ' ± ' + tolerance) + ' mm nominal hole';
}
