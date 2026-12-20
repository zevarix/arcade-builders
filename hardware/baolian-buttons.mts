import type { ButtonProfile } from './catalog.mts';
import { baolianIdentity, baolianSource } from './baolian-evidence.mts';

const round = baolianSource(
  '2026/06/30加强型卡式按钮Ⅲ-规格书.pdf',
  '30 mm Round-Locking Push Button III specification',
  '1.1',
  '2021-10-13',
  4,
);
const short = baolianSource(
  '2016/05/30加强型卡式按钮-短行程-规格书.pdf',
  '30 mm Round-Locking Push Button (short travel) specification',
  '1.1',
  '2019-01-19',
  4,
);
const threaded24 = baolianSource(
  '2016/05/24型加强圆按即插按钮-规格书.pdf',
  '24 mm Strengthened Round Push Button (plug-in style) specification',
  '1.0',
  '2018-08-28',
  4,
);
const threaded28 = baolianSource(
  '2016/05/新凸型豪华即插按钮-规格书.pdf',
  '28 mm Round Convexity Push Button (plug-in style) specification',
  '1.0',
  '2018-08-28',
  4,
);
const unknowns = {
  kind: 'button',
  holeDiameterMm: null,
  holeToleranceMm: null,
  holeRangeMm: null,
  bodyCalloutDiameterMm: null,
  aboveFlangeSeatMm: null,
  flangeSeatToTerminalTipMm: null,
  retainerOutsideRadiusMm: null,
  retainerThicknessMm: null,
  panelThicknessMm: null,
  overallLengthMm: null,
  bodyThread: null,
  flangeSeatToBodyEndMm: null,
  switchDescription: null,
  fullUnderPanelEnvelopeMm: null,
  connectorEnvelopeMm: null,
} as const;
const roundDimensions = {
  ...unknowns,
  mounting: 'snap-in',
  flangeDiameterMm: 32.8,
  capDiameterMm: 24.9,
  // Upper cylindrical body callout; the lower body is 29.4 mm.
  bodyCalloutDiameterMm: 29.66,
  flangeSeatToRimTopMm: 3.5,
  aboveFlangeSeatMm: 7.42,
  flangeSeatToTerminalTipMm: 26.4,
  overallLengthMm: 33.82,
  unresolved: [
    'Free clip span 38.3 mm and body diameters do not establish a panel opening. Panel thickness, complete clip and connector clearance and physical fit are unknown.',
  ],
} as const;
const threadedLimits = [
  'Body thread is not a panel opening. Cap top height, terminal-tip depth, nut envelope, allowed panel thickness and wired clearance remain unknown.',
] as const;
export const baolianButtons: readonly ButtonProfile[] = [
  {
    ...roundDimensions,
    ...baolianIdentity('round-locking-iii-click', 'Round-Locking III 30 (with click)', round, [
      ['10113900', 'Pink'],
      ['10113901', 'Yellow'],
      ['10113902', 'Blue'],
      ['10113903', 'Green'],
      ['10113904', 'Black'],
      ['10113905', 'White'],
      ['10113906', 'Deep red'],
    ]),
    switchDescription: 'Integral microswitch with click',
  },
  {
    ...roundDimensions,
    ...baolianIdentity('round-locking-iii-no-click', 'Round-Locking III 30 (no click)', round, [
      ['10113907', 'Red'],
      ['10113908', 'Yellow'],
      ['10113909', 'Blue'],
      ['10113910', 'Green'],
      ['10113911', 'Black'],
      ['10113912', 'White'],
      ['10113913', 'Deep red'],
    ]),
    switchDescription: 'Integral microswitch without click',
  },
  {
    ...unknowns,
    ...baolianIdentity('round-locking-short-travel', 'Round-Locking 30 (short travel)', short, [
      ['10123030', 'Red'],
      ['10123031', 'Yellow'],
      ['10123032', 'Blue'],
      ['10123033', 'Green'],
      ['10123034', 'Gray'],
      ['10123035', 'White'],
    ]),
    mounting: 'snap-in',
    flangeDiameterMm: 32.8,
    capDiameterMm: 24.7,
    bodyCalloutDiameterMm: 29.7,
    flangeSeatToRimTopMm: 3.5,
    aboveFlangeSeatMm: 7.2,
    flangeSeatToBodyEndMm: 17,
    switchDescription: 'Integral short-travel microswitch',
    unresolved: [
      '24.2 mm ends at the body, not terminal tips. Opening, thickness, bare-terminal depth and wired clearance are unknown; 10123036 is not in this ordering table.',
    ],
  },
  {
    ...unknowns,
    ...baolianIdentity(
      'strengthened-round-24-click',
      'Strengthened Round 24 (with click)',
      threaded24,
      [
        ['10109006', 'Red'],
        ['10109007', 'Yellow'],
        ['10109008', 'Blue'],
        ['10109009', 'Green'],
      ],
    ),
    mounting: 'threaded',
    flangeDiameterMm: 27.6,
    capDiameterMm: 19.6,
    flangeSeatToRimTopMm: 3,
    bodyThread: 'M24 x 2',
    flangeSeatToBodyEndMm: 26,
    switchDescription: 'Plug-in style with click',
    unresolved: threadedLimits,
  },
  {
    ...unknowns,
    ...baolianIdentity('round-convexity-28-click', 'Round Convexity 28 (with click)', threaded28, [
      ['10103010', 'Red'],
      ['10103011', 'Yellow'],
      ['10103012', 'Blue'],
      ['10103013', 'Green'],
    ]),
    mounting: 'threaded',
    flangeDiameterMm: 34.2,
    capDiameterMm: 22.7,
    flangeSeatToRimTopMm: 4.7,
    bodyThread: 'M28 x 1.5',
    flangeSeatToBodyEndMm: 33.3,
    switchDescription: 'Plug-in style with click',
    unresolved: threadedLimits,
  },
];
