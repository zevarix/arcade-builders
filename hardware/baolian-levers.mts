import type { LeverProfile } from './catalog.mts';
import { baolianIdentity, baolianSource } from './baolian-evidence.mts';

const hall = (page: number) =>
  baolianSource(
    '2026/05/霍尔感应万向游戏摇杆-规格书.pdf',
    'BL digital joystick specification',
    '1.0',
    '2021-06-03',
    page,
  );
const ironBase = baolianSource(
  '2016/05/BL铁座摇杆红圆头铁锥体_规格书.pdf',
  'BL joystick with knob injected specification',
  '1.0',
  '2015-08-21',
  3,
);
const unknowns = {
  kind: 'lever',
  plate: null,
  plateThicknessMm: null,
  roundMountHoleDiameterMm: null,
  upperShaftReference: 'handle-top',
  shaftThread: null,
  shaftOpeningDiameterMm: null,
  completeMountPattern: null,
  fullUnderPanelEnvelopeMm: null,
  installedDepthMm: null,
  connectorEnvelopeMm: null,
} as const;
const hallDimensions = {
  ...unknowns,
  plateWidthMm: 78,
  plateDepthMm: 95,
  plateThicknessMm: 2,
  roundMountHoleDiameterMm: 5.5,
  ballUndersideAbovePlateMm: 35.95,
  unresolved: [
    'The drawing shows a 65 mm housing in two elevations, partial hole and slot callouts and the illustrated vertical span. No signed complete pattern, shaft opening, mating wiring clearance or installed fit is established.',
  ],
} as const;
const noConnector = {
  ...hallDimensions,
  // Same bottom line measured from the printed underside and calculated top plane.
  plateUndersideToBottomMm: 55.9,
  plateTopToBottomMm: 57.9,
} as const;
export const baolianLevers: readonly LeverProfile[] = [
  {
    ...unknowns,
    ...baolianIdentity('bl-iron-base', 'BL iron-base (injected ball)', ironBase, [
      ['10612010', 'Red'],
      ['10612044', 'Black'],
    ]),
    plateWidthMm: 95,
    plateDepthMm: 66,
    ballDiameterMm: 35,
    ballUndersideAbovePlateMm: 44,
    upperShaftReferenceHeightMm: 78.2,
    plateTopToBottomMm: 40.7,
    unresolved: [
      'Operating diameter 56 ± 5 mm is motion, not an opening. Illustrated underside span 86.5 mm includes protrusions, not wired clearance. Plate thickness and full hole/slot pattern are unqualified.',
    ],
  },
  {
    ...noConnector,
    ...baolianIdentity(
      'hall-35-unlit-no-connector',
      'Hall 35 unlit (no board connector)',
      hall(7),
      [
        ['10111305', 'Red'],
        ['10111302', 'Yellow'],
        ['10111303', 'Blue'],
        ['10111304', 'Green'],
        ['10111309', 'Dark blue'],
        ['10111301', 'Clear'],
      ],
    ),
    ballDiameterMm: 34.8,
    upperShaftReferenceHeightMm: 69.74,
  },
  {
    ...noConnector,
    ...baolianIdentity(
      'hall-43-unlit-no-connector',
      'Hall 43 clear unlit (no board connector)',
      hall(8),
      [['10111300', 'Clear']],
    ),
    ballDiameterMm: 43,
    upperShaftReferenceHeightMm: 77.71,
  },
  {
    ...hallDimensions,
    ...baolianIdentity('hall-43-lit-connector', 'Hall 43 clear lit (board connector)', hall(10), [
      ['10111200', 'Clear'],
    ]),
    ballDiameterMm: 43,
    upperShaftReferenceHeightMm: 77.71,
    plateUndersideToBottomMm: 57.7,
    plateTopToBottomMm: 59.7,
  },
];
