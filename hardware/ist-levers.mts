import type { LeverProfile } from './catalog.mts';

// Each listing includes its own multi-bracket drawing and specification table.
const variants = [
  ['45R', 'ISL-45R Alpha', 478, 'Omron 3A5', 'grip, shaft and collar'],
  ['47C', 'ISL-47C-B Alpha', 154, 'Geoseong GSM-V1623A3', 'grip, shaft and collar'],
  ['49S', 'ISL-49S-CAlpha', 234, 'Kailh MI2715', 'grip and neck'],
  ['N', 'ISL-N Alpha', 425, 'Kailh MI2715', 'grip and neck'],
] as const;

export const istLevers: readonly LeverProfile[] = variants.map(
  ([name, code, pid, switchDescription, excludes]): LeverProfile => ({
    id: 'ist-alpha-' + name.toLowerCase(),
    manufacturer: 'IST Solution',
    model: 'Alpha ' + name + ' (' + code + ')',
    source: {
      url: 'https://www.us.istmall.co.kr/Mobile/Product/Detail/view/pid/' + pid + '/cid/131',
      title: 'IST Alpha Lever ' + name + ' product specification and multi-bracket drawing',
      reviewedOn: '2026-12-20',
      page: null,
      revision: null,
    },
    kind: 'lever',
    evidence: 'manufacturer-specification',
    physicalFit: 'not-tested',
    plate: null,
    plateWidthMm: 95,
    plateDepthMm: 65,
    plateThicknessMm: null,
    roundMountHoleDiameterMm: null,
    shaftOpeningDiameterMm: null,
    alphaSpecification: {
      minimumPanelOpeningMm: 35,
      plateBoreMm: 35,
      bodyHeightMm: 37,
      excludes,
      switchDescription,
      connectorPins: 8,
    },
    upperShaftReference: null,
    upperShaftReferenceHeightMm: null,
    plateTopToBottomMm: null,
    shaftThread: null,
    completeMountPattern: null,
    fullUnderPanelEnvelopeMm: null,
    installedDepthMm: null,
    connectorEnvelopeMm: null,
    unresolved: [
      'Check production revision, switch, fasteners, plate thickness and slot alignment on the sample.',
      'IST notes 2–3 mm measurement variation in body height. Measure installed depth with wiring and full lever travel.',
    ],
  }),
);
