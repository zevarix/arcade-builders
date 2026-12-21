import type { ButtonBom, ButtonBomItem, ButtonProfile } from './catalog.mts';

const BASE =
  'https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/';

const COMMON = {
  manufacturer: 'OpenStickCommunity',
  kind: 'button',
  evidence: 'community-cad',
  physicalFit: 'not-tested',
  mounting: 'threaded',
  holeDiameterMm: null,
  holeToleranceMm: null,
  holeRangeMm: null,
  bodyCalloutDiameterMm: null,
  panelThicknessMm: null,
  geometricMaxPanelMm: 6,
  flangeSeatToTerminalTipMm: null,
  retainerThicknessMm: 10,
  overallLengthMm: null,
  fullUnderPanelEnvelopeMm: null,
  connectorEnvelopeMm: null,
} as const;

const COMMON_UNRESOLVED =
  'CAD-derived measurements (CC BY 4.0 © 2025 TheTrain); cutout tolerance, FDM print shrinkage, panel thickness range, and connector/wiring clearance are unverified.';

const THIN_NOTE =
  'Thin Nut STL is present in upstream files but undocumented in the README and omitted from the 3MF plate.';

const part = (name: string, qty = 1, optional = false): ButtonBomItem =>
  optional ? { name, qty, optional: true } : { name, qty };

const PRONG_OR_PH = part('2.8 mm prong (DJ610-2.8-2) or PH2.0 2-pin header', 1, true);

function bom(family: 'mx' | 'lp' | 'he' | 'sitong', thin: boolean): ButtonBom {
  const printedParts = [
    part('Main Body'),
    ...(family === 'sitong' ? [] : [part('Plunger')]),
    part('Ring'),
    part(thin ? 'Thin Nut' : 'Nut'),
  ];
  if (family === 'mx') {
    return {
      printedParts,
      purchasedParts: [
        part('MX-style switch'),
        part('OSBMX v2 PCB (Ø22 mm)', 1, true),
        part('MX hotswap socket', 1, true),
        part('M2×5 mm self-tapping screw', 2, true),
        PRONG_OR_PH,
      ],
    };
  }
  if (family === 'he') {
    return {
      printedParts,
      purchasedParts: [
        part('Hall-effect switch (Gateron Jade tested)'),
        part('OSBHE v2 PCBA (DRV5053 + JST PH 3-pin)'),
        part('M2×5 mm self-tapping screw', 2),
      ],
    };
  }
  return {
    printedParts,
    purchasedParts: [
      part('Kailh Choc v2 LP switch'),
      ...(family === 'sitong' ? [part('SiTong non-art cap')] : []),
      part('OSBLP v2 PCB (22×14 mm)'),
      part('LP hotswap socket'),
      part('M2×5 mm self-tapping screw', 2),
      PRONG_OR_PH,
    ],
  };
}

function osb(family: 'mx' | 'lp' | 'he', size: 24 | 30, thin: boolean): ButtonProfile {
  const tag = family === 'mx' ? 'OSBMX' : family === 'lp' ? 'OSBLP' : 'OSBHE';
  const he = family === 'he';
  const sm = size === 24;
  const unresolved: string[] = [COMMON_UNRESOLVED];
  if (thin && !he) unresolved.push(THIN_NOTE);
  if (he)
    unresolved.push(
      'Requires GP2040-CE v0.7.12+ (external ADC mux board needed for >3–4 buttons); only Gateron Jade switches tested; bottom JST PH 3-pin header adds ~6 mm below PCB.',
    );
  return {
    ...COMMON,
    id: 'osc-' + tag.toLowerCase() + '-v2-' + size + (thin ? '-thin' : ''),
    model: tag + ' v2 ' + size + ' mm · ' + (thin ? 'Thin Nut' : 'Standard Nut'),
    source: {
      url: BASE + tag + '%20v2/README.md',
      title: 'OpenStickCommunity ' + tag + ' v2 (CC BY 4.0, TheTrain)',
      page: null,
      reviewedOn: '2026-12-21',
      revision: 'v2 (99a8e6f)',
    },
    flangeDiameterMm: (sm ? 28 : 34) + (he ? 0.01 : 0),
    capDiameterMm: sm ? 19 : 25,
    flangeSeatToRimTopMm: 3,
    aboveFlangeSeatMm: 6.5,
    flangeSeatToBodyEndMm: he ? 16.2 : 12.2,
    bodyThread: sm ? 'Ø23.98 × 1 mm printed thread' : 'Ø30.00 × 1 mm printed thread',
    retainerOutsideRadiusMm: thin
      ? sm
        ? 14
        : 16.75
      : he
        ? sm
          ? 14.68
          : 17.34
        : sm
          ? 14.78
          : 17.38,
    switchDescription:
      family === 'mx'
        ? 'Cherry MX-style switch · optional Ø22 mm PCB (2.8 mm prongs / PH2.0)'
        : family === 'lp'
          ? 'Kailh Choc v2 LP switch · 22×14 mm PCB'
          : 'Hall-effect switch (Gateron Jade tested) · Ø22 mm DRV5053 PCBA + JST PH 3-pin',
    billOfMaterials: bom(family, thin),
    unresolved,
  };
}

function sitongLp(size: 24 | 30): ButtonProfile {
  return {
    ...osb('lp', size, false),
    id: 'osc-osblp-v2-sitong-' + size,
    model: 'OSBLP v2 SiTong ' + size + ' mm',
    source: {
      url: BASE + 'OSBLP%20v2/Community%20submissions/OSBLP%20v2%20-%20SiTong%20Edition/README.md',
      title: 'OpenStickCommunity OSBLP v2 SiTong Edition (CC BY 4.0, TheTrain)',
      page: null,
      reviewedOn: '2026-12-21',
      revision: 'v2 SiTong (99a8e6f)',
    },
    capDiameterMm: null,
    flangeSeatToRimTopMm: 2.3,
    aboveFlangeSeatMm: null,
    switchDescription: 'Kailh Choc v2 LP switch + purchased SiTong non-art cap · 22×14 mm PCB',
    billOfMaterials: bom('sitong', false),
    unresolved: [
      COMMON_UNRESOLVED,
      'Third-party SiTong non-art cap dimensions are unknown; upstream README erroneously lists a Plunger instead of the included Ring.',
    ],
  };
}

export const oscButtons: readonly ButtonProfile[] = [
  ...(['mx', 'lp', 'he'] as const).flatMap((f) =>
    ([24, 30] as const).flatMap((s) => ([false, true] as const).map((t) => osb(f, s, t))),
  ),
  sitongLp(24),
  sitongLp(30),
];
