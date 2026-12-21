import type { LeverProfile } from './catalog.mts';

export const crownLeverSourceNotes =
  'https://arcade.builders/docs/reference/sources/#crown-309-lever-drawings';

// Match the product heading and elevation. The MJ-Plus sheet disagrees with itself.
const variants = [
  ['mj', 'CWL-309MJ', 397, 485],
  ['fj', 'CWL-309FJ Ver. Helpme', 396, 484],
  ['mj-dx', 'CWL-309MJ-DX', 386, 472],
  ['fj-dx', 'CWL-309FJ-DX', 378, 487],
] as const;

export const crownLevers: readonly LeverProfile[] = variants.map(
  ([suffix, model, entry, sheet]): LeverProfile => ({
    id: 'crown-309' + suffix,
    manufacturer: 'Crown (Samducksa)',
    model,
    source: {
      url: crownLeverSourceNotes,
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
