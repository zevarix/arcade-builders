// Manufacturer drawing evidence, not a machining qualification.
// Preserve the manufacturer's millimeters and named measurement reference planes.
export interface DrawingEvidence {
  readonly url: string;
  readonly title: string;
  readonly page: number;
  readonly reviewedOn: string;
  readonly revision: string | null;
}

interface ProfileIdentity {
  readonly id: string;
  readonly manufacturer: string;
  readonly model: string;
  readonly source: DrawingEvidence;
  readonly evidence: 'manufacturer-drawing';
  readonly physicalFit: 'not-tested';
  readonly unresolved: readonly string[];
}

export interface ButtonProfile extends ProfileIdentity {
  readonly kind: 'button';
  readonly mounting: 'snap-in' | 'threaded';
  readonly holeDiameterMm: number;
  readonly flangeDiameterMm: number;
  readonly capDiameterMm: number;
  // Diameter indicated on the drawing, not a maximum envelope over clips/nut.
  readonly bodyCalloutDiameterMm: number;
  readonly aboveFlangeSeatMm: number;
  // Flange underside to bare terminal tip, not installed clearance below panel.
  readonly flangeSeatToTerminalTipMm: number;
  readonly retainerOutsideRadiusMm: number | null;
  readonly retainerThicknessMm: number | null;
  readonly panelThicknessMm: { readonly min: number; readonly max: number } | null;
  readonly fullUnderPanelEnvelopeMm: null;
  readonly connectorEnvelopeMm: null;
}

export interface LeverProfile extends ProfileIdentity {
  readonly kind: 'lever';
  readonly plate: 'SE' | 'SS';
  readonly plateWidthMm: number;
  readonly plateDepthMm: number;
  readonly plateThicknessMm: number;
  readonly roundMountHoleDiameterMm: number;
  // All vertical measures refer to the upper central plate plane shown.
  readonly upperShaftReference: 'thread-tip' | 'shaft-shoulder';
  readonly upperShaftReferenceHeightMm: number;
  readonly plateTopToBottomMm: number;
  readonly shaftThread: 'M6 x 1.0';
  readonly shaftOpeningDiameterMm: null;
  readonly completeMountPattern: null;
  readonly fullUnderPanelEnvelopeMm: null;
  readonly installedDepthMm: null;
  readonly connectorEnvelopeMm: null;
}

export type HardwareProfile = ButtonProfile | LeverProfile;
export interface HardwareCatalog {
  readonly version: 1;
  readonly units: 'mm';
  readonly profiles: readonly HardwareProfile[];
}

const drawing = (model: string, title = model): DrawingEvidence => ({
  url:
    'https://seimitsu.co.jp/wp-content/uploads/2023/11/' +
    encodeURIComponent('寸法図用_' + model) +
    '.pdf',
  title,
  page: 1,
  reviewedOn: '2026-12-12',
  // The inspected drawings do not print a revision identifier. The URL's
  // upload directory is not a manufacturing revision or issue date.
  revision: null,
});

const identity = (id: string, model: string, source: DrawingEvidence) => ({
  id,
  manufacturer: 'Seimitsu',
  model,
  source,
  evidence: 'manufacturer-drawing' as const,
  physicalFit: 'not-tested' as const,
});
const buttonUnresolved = [
  'Complete retaining-clip or nut and switch envelope, installation/removal clearance.',
  'Mating connectors, wiring bend radius and actual panel fit.',
  'Production revision, tolerances and physical qualification.',
] as const;
const leverUnresolved = [
  'Complete slot geometry and mounting pattern for the actual plate revision.',
  'Shaft opening, finished panel stack, shaft protrusion and orientation.',
  'Moving underside envelope, connector/harness clearance and physical fit.',
  'Confirm current revision; the manufacturer announced a retaining-ring change in 2023.',
] as const;

export const hardwareCatalog = {
  version: 1,
  units: 'mm',
  profiles: [
    {
      ...identity('seimitsu-ps-14-d', 'PS-14-D', drawing('PS-14-D')),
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
    {
      ...identity('seimitsu-ls-32-se', 'LS-32', drawing('LS-32', 'LS-32 (SE base)')),
      kind: 'lever',
      plate: 'SE',
      plateWidthMm: 97,
      plateDepthMm: 65,
      plateThicknessMm: 1.6,
      roundMountHoleDiameterMm: 5,
      upperShaftReference: 'thread-tip',
      upperShaftReferenceHeightMm: 37.24,
      plateTopToBottomMm: 39.66,
      shaftThread: 'M6 x 1.0',
      shaftOpeningDiameterMm: null,
      completeMountPattern: null,
      fullUnderPanelEnvelopeMm: null,
      installedDepthMm: null,
      connectorEnvelopeMm: null,
      unresolved: leverUnresolved,
    },
    {
      ...identity('seimitsu-ls-32-01-ss', 'LS-32-01', drawing('LS-32-01', 'LS-32-01 (SS base)')),
      kind: 'lever',
      plate: 'SS',
      plateWidthMm: 91.6,
      plateDepthMm: 59,
      plateThicknessMm: 1.6,
      roundMountHoleDiameterMm: 4.9,
      upperShaftReference: 'shaft-shoulder',
      upperShaftReferenceHeightMm: 27.54,
      plateTopToBottomMm: 39.66,
      shaftThread: 'M6 x 1.0',
      shaftOpeningDiameterMm: null,
      completeMountPattern: null,
      fullUnderPanelEnvelopeMm: null,
      installedDepthMm: null,
      connectorEnvelopeMm: null,
      unresolved: leverUnresolved,
    },
  ],
} as const satisfies HardwareCatalog;

function positive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) throw Error('Invalid ' + name);
}

// Trusted, typed source catalog only. Do not use this as a parser for imported
// designs or external catalogs. The build checks it before publishing anything.
export function validateCatalog(catalog: HardwareCatalog): void {
  if (catalog.version !== 1 || catalog.units !== 'mm' || !catalog.profiles.length)
    throw Error('Invalid hardware catalog');
  const ids = new Set<string>();
  for (const p of catalog.profiles) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id) || ids.has(p.id))
      throw Error('Invalid or duplicate hardware ID');
    ids.add(p.id);
    const source = new URL(p.source.url);
    if (
      source.origin !== 'https://seimitsu.co.jp' ||
      source.username ||
      source.password ||
      source.search ||
      source.hash ||
      !source.pathname.endsWith('.pdf') ||
      !Number.isInteger(p.source.page) ||
      p.source.page < 1 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(p.source.reviewedOn) ||
      !p.source.title ||
      !p.manufacturer ||
      !p.model
    )
      throw Error('Invalid hardware evidence: ' + p.id);
    if (
      p.evidence !== 'manufacturer-drawing' ||
      p.physicalFit !== 'not-tested' ||
      !p.unresolved.length ||
      p.fullUnderPanelEnvelopeMm !== null ||
      p.connectorEnvelopeMm !== null
    )
      throw Error('Drawing-only profile cannot claim physical qualification');
    if (p.kind === 'button') {
      for (const [name, value] of Object.entries({
        hole: p.holeDiameterMm,
        flange: p.flangeDiameterMm,
        cap: p.capDiameterMm,
        body: p.bodyCalloutDiameterMm,
        above: p.aboveFlangeSeatMm,
        depth: p.flangeSeatToTerminalTipMm,
      }))
        positive(value, name);
      if (p.flangeDiameterMm < p.holeDiameterMm || p.capDiameterMm > p.flangeDiameterMm)
        throw Error('Inconsistent button geometry');
      if (p.mounting === 'threaded') {
        if (p.retainerOutsideRadiusMm === null || p.retainerThicknessMm === null)
          throw Error('Missing documented threaded retainer dimensions');
        positive(p.retainerOutsideRadiusMm, 'retainer radius');
        positive(p.retainerThicknessMm, 'retainer thickness');
        if (2 * p.retainerOutsideRadiusMm < p.holeDiameterMm)
          throw Error('Inconsistent retainer geometry');
      } else if (p.retainerOutsideRadiusMm !== null || p.retainerThicknessMm !== null) {
        throw Error('Snap-in clip envelope must not be invented from a nut dimension');
      }
      if (p.panelThicknessMm !== null) {
        positive(p.panelThicknessMm.min, 'minimum panel thickness');
        positive(p.panelThicknessMm.max, 'maximum panel thickness');
        if (p.panelThicknessMm.min > p.panelThicknessMm.max)
          throw Error('Reversed panel thickness range');
      }
    } else {
      for (const [name, value] of Object.entries({
        width: p.plateWidthMm,
        depth: p.plateDepthMm,
        thickness: p.plateThicknessMm,
        hole: p.roundMountHoleDiameterMm,
        shaft: p.upperShaftReferenceHeightMm,
        underside: p.plateTopToBottomMm,
      }))
        positive(value, name);
      if (
        p.roundMountHoleDiameterMm > Math.min(p.plateWidthMm, p.plateDepthMm) ||
        p.shaftOpeningDiameterMm !== null ||
        p.completeMountPattern !== null ||
        p.installedDepthMm !== null
      )
        throw Error('Incomplete lever evidence must not become a drilling template');
    }
  }
}

export type ThicknessAssessment =
  'within-documented-range' | 'outside-documented-range' | 'not-documented';

// This evaluates only one documented dimension, never actual fit.
export function assessPanelThickness(
  profile: ButtonProfile,
  thicknessMm: number,
): ThicknessAssessment {
  positive(thicknessMm, 'panel thickness');
  const range = profile.panelThicknessMm;
  if (range === null) return 'not-documented';
  return thicknessMm >= range.min && thicknessMm <= range.max
    ? 'within-documented-range'
    : 'outside-documented-range';
}
