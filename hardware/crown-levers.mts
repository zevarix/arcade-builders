import type { LeverProfile } from './catalog.mts';

export const crownLeverSourceNotes =
  'https://arcade.builders/docs/reference/sources/#crown-309-lever-drawings';

export const crown303SourceNotes =
  'https://arcade.builders/docs/reference/sources/#crown-303-lever-drawings';

// Include only sheets with matching product headings and elevations.
const variants = [
  ['309mj', 'CWL-309MJ', 397, 485],
  ['309fj', 'CWL-309FJ Ver. Helpme', 396, 484],
  ['309mj-dx', 'CWL-309MJ-DX', 386, 472],
  ['309fj-dx', 'CWL-309FJ-DX', 378, 487],
  ['303fj', 'CWL-303FJ', 395, 483],
  ['303fj-dx', 'CWL-303FJ-DX', 390, 477],
  ['309fj-plus', 'CWL-309FJ-Plus Ver. Helpme', 384, 470],
] as const;

export const crownLevers: readonly LeverProfile[] = variants.map(
  ([suffix, model, entry, sheet]): LeverProfile => ({
    id: 'crown-' + suffix,
    manufacturer: 'Crown (Samducksa)',
    model,
    source: {
      url: suffix.startsWith('303') ? crown303SourceNotes : crownLeverSourceNotes,
      title: 'Samducksa ' + model + ' entry ' + entry + ', PD_1_' + sheet + '.jpg',
      reviewedOn: '2026-12-20',
      page: null,
      revision: null,
    },
    kind: 'lever',
    evidence: 'manufacturer-drawing',
    physicalFit: 'not-tested',
    plate: null,
    plateWidthMm: 97,
    plateDepthMm: 65,
    plateThicknessMm: null,
    roundMountHoleDiameterMm: null,
    mountingSpacingsMm: { feature: 'slotted-features', x: 85, y: 40 },
    shaftOpeningDiameterMm: null,
    upperShaftReference: null,
    upperShaftReferenceHeightMm: null,
    plateTopToBottomMm: 39.08,
    shaftThread: null,
    completeMountPattern: null,
    fullUnderPanelEnvelopeMm: null,
    installedDepthMm: null,
    connectorEnvelopeMm: null,
    unresolved: [
      'Verify revision, panel opening, plate thickness, slot travel and fastener fit on the actual lever.',
      'Measure wired depth and moving clearance from the finished panel.',
    ],
  }),
);
