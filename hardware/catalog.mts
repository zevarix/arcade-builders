import { serviceButtonProfiles } from './manufacturer-buttons.mts';
import { crownLevers } from './crown-levers.mts';
import { crownButtons, crownSourceNotes } from './crown-buttons.mts';
import { istLevers } from './ist-levers.mts';
import { drawing, identity } from './seimitsu-evidence.mts';
import { seimitsuButtons, additionalButtons, positive } from './button-catalog.mts';
import { ultimarcButtons } from './ultimarc-buttons.mts';
import { ultimarcLevers } from './ultimarc-profiles.mts';
import { baolianButtons } from './baolian-buttons.mts';
import { baolianLevers } from './baolian-levers.mts';
import { oscButtons } from './osc-buttons.mts';
export { assessPanelThickness, assessButtonHole, holeLabel } from './button-catalog.mts';
export type { ThicknessAssessment } from './button-catalog.mts';

// Manufacturer evidence, not a machining qualification.
// Preserve the manufacturer's millimeters and named measurement reference planes.
export interface ManufacturerEvidence {
  readonly url: string;
  readonly title: string;
  readonly page: number | null;
  readonly reviewedOn: string;
  readonly revision: string | null;
  readonly documentDate?: string;
  // Printed page can differ from the PDF page index when a cover is present.
  readonly printedPage?: number;
}

export interface ManufacturerOrdering {
  readonly page: number;
  readonly printedPage: number;
  readonly variants: readonly { readonly sku: string; readonly color: string }[];
}

export interface ButtonBomItem {
  readonly name: string;
  readonly qty: number;
  readonly optional?: true;
}

export interface ButtonBom {
  readonly printedParts: readonly ButtonBomItem[];
  readonly purchasedParts: readonly ButtonBomItem[];
}

interface ProfileIdentity {
  readonly id: string;
  readonly manufacturer: string;
  readonly model: string;
  readonly source: ManufacturerEvidence;
  readonly ordering?: ManufacturerOrdering;
  readonly evidence: 'manufacturer-drawing' | 'manufacturer-specification' | 'community-cad';
  readonly physicalFit: 'not-tested';
  readonly unresolved: readonly string[];
}

export interface ButtonProfile extends ProfileIdentity {
  readonly kind: 'button';
  readonly mounting: 'snap-in' | 'threaded';
  readonly alsoSnapIn?: true;
  // A nominal cutout is actionable; a compatibility interval is not a drill size.
  readonly holeDiameterMm: number | null;
  readonly holeRangeMm?: { readonly min: number; readonly max: number } | null;
  readonly holeToleranceMm: number | null;
  readonly flangeDiameterMm: number | null;
  readonly capDiameterMm: number | null;
  // Diameter indicated on the drawing, not a maximum envelope over clips/nut.
  readonly bodyCalloutDiameterMm: number | null;
  // Rim top and cap top are independently dimensioned above the seating plane.
  readonly flangeSeatToRimTopMm?: number | null;
  readonly aboveFlangeSeatMm: number | null;
  // Flange underside to bare terminal tip, not installed clearance below panel.
  readonly flangeSeatToTerminalTipMm: number | null;
  readonly retainerOutsideRadiusMm: number | null;
  readonly retainerThicknessMm: number | null;
  readonly panelThicknessMm: { readonly min: number | null; readonly max: number | null } | null;
  readonly geometricMaxPanelMm?: number | null;
  readonly billOfMaterials?: ButtonBom;
  readonly overallLengthMm: number | null;
  readonly bodyThread: string | null;
  readonly flangeSeatToBodyEndMm: number | null;
  readonly switchDescription: string | null;
  readonly fullUnderPanelEnvelopeMm: null;
  readonly connectorEnvelopeMm: null;
}

// Center spacings are as dimensioned in the panel drawing. Flattened
// round holes retain the indicated diameter and width across the flats;
// these are not signed coordinates or manufacturing tolerances.
interface PanelMountingGroup {
  readonly shape: 'round' | 'flattened-round';
  readonly diameterMm: number;
  readonly flatWidthMm: number | null;
  readonly flatAxis: 'x' | 'y' | null;
  readonly columns: 2;
  readonly rows: 1 | 2;
  readonly spacingXmm: number;
  readonly spacingYmm: number | null;
}

export interface LeverProfile extends ProfileIdentity {
  readonly kind: 'lever';
  readonly plate: 'SE' | 'SS' | 'VF' | null;
  readonly plateWidthMm: number | null;
  readonly plateDepthMm: number | null;
  readonly plateThicknessMm: number | null;
  readonly roundMountHoleDiameterMm: number | null;
  // All vertical measures refer to the upper central plate plane shown.
  readonly upperShaftReference:
    'thread-tip' | 'shaft-shoulder' | 'ball-underside' | 'handle-top' | null;
  readonly upperShaftReferenceHeightMm: number | null;
  readonly plateTopToBottomMm: number | null;
  // Independently dimensioned ball and underside references, not installed clearance.
  readonly ballDiameterMm?: number;
  readonly ballUndersideAbovePlateMm?: number;
  readonly plateUndersideToBottomMm?: number;
  readonly shaftThread: 'M6 x 1.0' | null;
  // Partial drawing callouts only: absolute offsets of the indicated round
  // mounting hole from the shaft centerlines, not signed coordinates or slots.
  // The side-view span is not a complete moving/installed envelope.
  readonly mountingCallouts?: {
    readonly roundHoleAbsXmm: number;
    readonly roundHoleAbsYmm: number;
    readonly sideViewSpanMm: number;
  };
  // Manufacturer panel drawings can specify a central opening without
  // establishing installed shaft clearance or a qualified complete pattern.
  readonly shaftOpeningDiameterMm: number | null;
  // The bracket bore and minimum case opening are independent specifications.
  readonly alphaSpecification?: {
    readonly minimumPanelOpeningMm: number;
    readonly plateBoreMm: number;
    readonly bodyHeightMm: number;
    readonly excludes: string;
    readonly switchDescription: string;
    readonly connectorPins: number;
  };
  readonly panelMountingCallouts?: {
    readonly page: number;
    readonly groups: readonly PanelMountingGroup[];
  };
  // Published mounting size from a product listing, not a dimensioned
  // plate or signed hole pattern. Never use it as a drilling template.
  readonly mountingSpecification?: {
    readonly spanMm: number;
    readonly crossSpanMm: number | null;
    readonly flatPlateIncluded: boolean;
    readonly shaftCoverIncluded: boolean;
    readonly tiltAngleDeg: number;
    readonly modes: readonly [4, 8];
    readonly ballIncluded: false;
  };
  // Named partial plan spacings, not a complete bolt/slot pattern or signed coordinates.
  readonly mountingSpacingsMm?: {
    readonly feature: 'round-holes' | 'slotted-features';
    readonly x: number;
    readonly y: number;
  };
  readonly illustratedPlanSpanMm?: {
    readonly width: number;
    readonly depth: number;
    readonly includes: 'servo-motor';
  };
  readonly illustratedOverallLengthMm?: number;
  readonly handleHeightOptions?: readonly {
    readonly dustCoverLengthMm: number;
    readonly handleTopAbovePlateMm: number;
  }[];
  readonly completeMountPattern: null;
  readonly fullUnderPanelEnvelopeMm: null;
  readonly installedDepthMm: null;
  readonly connectorEnvelopeMm: null;
}

export type HardwareProfile = ButtonProfile | LeverProfile;
export interface HardwareCatalog {
  readonly version: 2 | 3;
  readonly units: 'mm';
  readonly profiles: readonly HardwareProfile[];
}

const leverUnresolved = [
  'Complete slot geometry and mounting pattern for the actual plate revision.',
  'Shaft opening, finished panel stack, shaft protrusion and orientation.',
  'Moving underside envelope, connector/harness clearance and physical fit.',
  'Confirm current revision; the manufacturer announced a retaining-ring change in 2023.',
] as const;

// Additional levers preserve the actual drawing's plate variant and vertical
// reference. The upload directory is a URL locator, not a revision date.
function additionalLever(
  model: string,
  plate: NonNullable<LeverProfile['plate']>,
  uploadDirectory: '2023/11' | '2024/05',
  dimensions: Pick<
    LeverProfile,
    | 'plateWidthMm'
    | 'plateDepthMm'
    | 'roundMountHoleDiameterMm'
    | 'upperShaftReference'
    | 'upperShaftReferenceHeightMm'
    | 'plateTopToBottomMm'
    | 'shaftThread'
  > & { readonly mountingCallouts: NonNullable<LeverProfile['mountingCallouts']> },
  specificLimits: readonly string[] = [],
): LeverProfile {
  return {
    ...identity('seimitsu-' + model.toLowerCase() + '-' + plate.toLowerCase(), model, {
      url:
        'https://seimitsu.co.jp/wp-content/uploads/' +
        uploadDirectory +
        '/' +
        encodeURIComponent('寸法図用_' + model) +
        '.pdf',
      title: model + ' (' + plate + (model === 'LS-58-01' ? ' base P=40)' : ' base)'),
      page: 1,
      reviewedOn: '2026-12-13',
      revision: null,
    }),
    kind: 'lever',
    plate,
    plateThicknessMm: 1.6,
    ...dimensions,
    shaftOpeningDiameterMm: null,
    completeMountPattern: null,
    fullUnderPanelEnvelopeMm: null,
    installedDepthMm: null,
    connectorEnvelopeMm: null,
    unresolved: [
      'Verify actual plate, mounting points and any slots; partial round-hole offsets are not a complete machining template.',
      'Shaft opening, finished mounting stack, moving underside clearance and cable/connector envelope.',
      'Production revision and physical fit.',
      ...specificLimits,
    ],
  };
}

// iL source pages contain separate elevation and panel mounting drawings.
// Keep the plan axes consistent with the panel mounting drawing, not the
// orientation of the product illustration.
const lorenzoLevers: readonly LeverProfile[] = [
  {
    id: 'il-a03442',
    manufacturer: 'Industrias Lorenzo',
    model: 'Eurojoystick/2 (P/E2, A03442)',
    source: {
      url: 'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=1022',
      title: 'A03442 Eurojoystick/2 technical data (English)',
      page: 1,
      reviewedOn: '2026-12-13',
      revision: '2.0.0',
    },
    evidence: 'manufacturer-drawing',
    kind: 'lever',
    physicalFit: 'not-tested',
    plate: null,
    plateWidthMm: 91,
    plateDepthMm: 79,
    plateThicknessMm: 8.8,
    roundMountHoleDiameterMm: 5.9,
    upperShaftReference: 'handle-top',
    upperShaftReferenceHeightMm: 86.95,
    plateTopToBottomMm: null,
    shaftThread: null,
    shaftOpeningDiameterMm: 35,
    illustratedOverallLengthMm: 146.5,
    panelMountingCallouts: {
      page: 2,
      groups: [
        {
          shape: 'round',
          diameterMm: 5.9,
          flatWidthMm: null,
          flatAxis: null,
          columns: 2,
          rows: 2,
          spacingXmm: 75.9,
          spacingYmm: 65.6,
        },
        {
          shape: 'flattened-round',
          diameterMm: 9.9,
          flatWidthMm: 7.4,
          flatAxis: 'x',
          columns: 2,
          rows: 2,
          spacingXmm: 77.4,
          spacingYmm: 46.3,
        },
      ],
    },
    completeMountPattern: null,
    fullUnderPanelEnvelopeMm: null,
    installedDepthMm: null,
    connectorEnvelopeMm: null,
    unresolved: [
      'Standard A03442 only, not the separately illustrated A03442X1C PCB configuration on PDF page 3.',
      'Use the dimensioned overall hole-center spacing; the page 2 right half-span callout appears inconsistent with the total. No signed coordinates inferred.',
      'The overall and above-plate lengths refer to the illustrated assembly, not installed clearance.',
      'Verify the actual part, plate orientation, mounting stack, hardware, tolerances and moving connector envelope before cutting.',
    ],
  },
  {
    id: 'il-a03551',
    manufacturer: 'Industrias Lorenzo',
    model: 'Magnetic Joystick (P/MI, A03551)',
    source: {
      url: 'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=1026',
      title: 'A03551 Magnetic Joystick technical data (English)',
      page: 1,
      reviewedOn: '2026-12-13',
      revision: '3.0.0',
    },
    evidence: 'manufacturer-drawing',
    kind: 'lever',
    physicalFit: 'not-tested',
    plate: null,
    plateWidthMm: 95.4,
    plateDepthMm: 63.3,
    plateThicknessMm: 2,
    roundMountHoleDiameterMm: null,
    upperShaftReference: null,
    upperShaftReferenceHeightMm: null,
    plateTopToBottomMm: null,
    shaftThread: null,
    shaftOpeningDiameterMm: 35,
    illustratedOverallLengthMm: 126,
    handleHeightOptions: [
      { dustCoverLengthMm: 24, handleTopAbovePlateMm: 70 },
      { dustCoverLengthMm: 34, handleTopAbovePlateMm: 80 },
      { dustCoverLengthMm: 41, handleTopAbovePlateMm: 87 },
    ],
    panelMountingCallouts: {
      page: 3,
      groups: [
        {
          shape: 'flattened-round',
          diameterMm: 9,
          flatWidthMm: 7,
          flatAxis: 'x',
          columns: 2,
          rows: 2,
          spacingXmm: 76,
          spacingYmm: 46.5,
        },
        {
          shape: 'flattened-round',
          diameterMm: 8,
          flatWidthMm: 5.3,
          flatAxis: 'y',
          columns: 2,
          rows: 1,
          spacingXmm: 74.4,
          spacingYmm: null,
        },
      ],
    },
    completeMountPattern: null,
    fullUnderPanelEnvelopeMm: null,
    installedDepthMm: null,
    connectorEnvelopeMm: null,
    unresolved: [
      'The drawing lists several dust-cover/shaft configurations; the illustrated overall length is not established for every option.',
      'The 43.2 mm side-view callout does not reach the lowest shaft tip; it is not a complete below-plate depth.',
      'Optional threaded and LED shafts are separate configurations, not the standard knob assembly.',
      'Verify actual mounting hardware, panel stack, tolerances, travel and connector envelope before cutting.',
    ],
  },
];

// Exact model listings specify installation size and operating details.
// They do not establish plate envelope, hole size or installed clearance.
function sanwaLever(
  model: string,
  listing: string,
  flatPlate: boolean,
  shaftCover: boolean,
): LeverProfile {
  return {
    id: 'sanwa-' + model.toLowerCase(),
    manufacturer: 'Sanwa Denshi',
    model,
    source: {
      url: 'https://www.sanwa-d.shop/shopdetail/' + listing + '/',
      title: model + ' official product specification',
      page: null,
      reviewedOn: '2026-12-13',
      revision: null,
    },
    evidence: 'manufacturer-specification',
    kind: 'lever',
    physicalFit: 'not-tested',
    plate: null,
    plateWidthMm: null,
    plateDepthMm: null,
    plateThicknessMm: null,
    roundMountHoleDiameterMm: null,
    upperShaftReference: null,
    upperShaftReferenceHeightMm: null,
    plateTopToBottomMm: null,
    shaftThread: null,
    shaftOpeningDiameterMm: null,
    mountingSpecification: {
      spanMm: flatPlate ? 85 : 65,
      crossSpanMm: flatPlate ? 40 : null,
      flatPlateIncluded: flatPlate,
      shaftCoverIncluded: shaftCover,
      tiltAngleDeg: 8.5,
      modes: [4, 8],
      ballIncluded: false,
    },
    completeMountPattern: null,
    fullUnderPanelEnvelopeMm: null,
    installedDepthMm: null,
    connectorEnvelopeMm: null,
    unresolved: [
      'Listing mounting size is not a plate outline or complete hole/slot pattern.',
      'Confirm actual plate and hole geometry, shaft opening, panel stack, and installed clearance.',
      'Ball top sold separately; verify the selected handle and shaft dimensions.',
      'Production revision, tolerances and physical qualification remain unknown.',
    ],
  };
}

const sanwaLevers: readonly LeverProfile[] = [
  sanwaLever('JLF-TP-8Y', '000000000101', false, false),
  sanwaLever('JLF-TP-8Y-SK', '000000000102', false, true),
  sanwaLever('JLF-TP-8YT', '000000000100', true, false),
  sanwaLever('JLF-TP-8YT-SK', '000000000097', true, true),
  sanwaLever('JLX2-TP-8YT-SK', '000000000105', true, true),
];

export const hardwareCatalog = {
  version: 3,
  units: 'mm',
  profiles: [
    ...seimitsuButtons,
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
    ...additionalButtons,
    additionalLever(
      'LS-32-SC',
      'SE',
      '2023/11',
      {
        plateWidthMm: 97,
        plateDepthMm: 65,
        roundMountHoleDiameterMm: 5,
        upperShaftReference: 'shaft-shoulder',
        upperShaftReferenceHeightMm: 27.54,
        plateTopToBottomMm: 39.66,
        shaftThread: 'M6 x 1.0',
        mountingCallouts: { roundHoleAbsXmm: 42.5, roundHoleAbsYmm: 10, sideViewSpanMm: 88.4 },
      },
      [
        'SE round holes are staggered; do not treat absolute offsets as a symmetric rectangular pattern.',
        'Confirm LS-32 family retaining-ring revision (2023 manufacturer notice).',
      ],
    ),
    additionalLever(
      'LS-40',
      'SE',
      '2023/11',
      {
        plateWidthMm: 97,
        plateDepthMm: 65,
        roundMountHoleDiameterMm: 5,
        upperShaftReference: 'thread-tip',
        upperShaftReferenceHeightMm: 39.93,
        plateTopToBottomMm: 40.57,
        shaftThread: 'M6 x 1.0',
        mountingCallouts: { roundHoleAbsXmm: 42.5, roundHoleAbsYmm: 10, sideViewSpanMm: 88.4 },
      },
      ['SE round holes are staggered; slot geometry remains unqualified.'],
    ),
    additionalLever('LS-56', 'VF', '2023/11', {
      plateWidthMm: 75,
      plateDepthMm: 65,
      roundMountHoleDiameterMm: 4.5,
      upperShaftReference: 'shaft-shoulder',
      upperShaftReferenceHeightMm: 32.15,
      plateTopToBottomMm: 38.1,
      shaftThread: 'M6 x 1.0',
      mountingCallouts: { roundHoleAbsXmm: 32.5, roundHoleAbsYmm: 0, sideViewSpanMm: 67.3 },
    }),
    additionalLever('LS-56-01', 'VF', '2023/11', {
      plateWidthMm: 75,
      plateDepthMm: 65,
      roundMountHoleDiameterMm: 4.5,
      upperShaftReference: 'shaft-shoulder',
      upperShaftReferenceHeightMm: 32.15,
      plateTopToBottomMm: 38.1,
      shaftThread: 'M6 x 1.0',
      mountingCallouts: { roundHoleAbsXmm: 32.5, roundHoleAbsYmm: 0, sideViewSpanMm: 64 },
    }),
    additionalLever(
      'LS-58-01',
      'SS',
      '2024/05',
      {
        plateWidthMm: 91.6,
        plateDepthMm: 59,
        roundMountHoleDiameterMm: 4.9,
        upperShaftReference: 'ball-underside',
        upperShaftReferenceHeightMm: 32.15,
        plateTopToBottomMm: 38.1,
        shaftThread: null,
        mountingCallouts: { roundHoleAbsXmm: 40, roundHoleAbsYmm: 0, sideViewSpanMm: 64 },
      },
      [
        'SS P=40 drawing: 59 mm mounting-tab span and a separate 65 mm central span.',
        'The 32.15 mm upper dimension ends at the ball underside; thread and finished-panel protrusion are not specified.',
      ],
    ),
    ...lorenzoLevers,
    ...sanwaLevers,
    ...ultimarcButtons,
    ...ultimarcLevers,
    ...baolianButtons,
    ...baolianLevers,
    ...istLevers,
    ...crownButtons,
    ...crownLevers,
    ...oscButtons,
  ],
} as const satisfies HardwareCatalog;

// Trusted, typed source catalog only. Do not use this as a parser for imported
// designs or external catalogs. The build checks it before publishing anything.
export function validateCatalog(catalog: HardwareCatalog): void {
  if (![2, 3].includes(catalog.version) || catalog.units !== 'mm' || !catalog.profiles.length)
    throw Error('Invalid hardware catalog');
  const ids = new Set<string>();
  const orderCodes = new Set<string>();
  for (const p of catalog.profiles) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id) || ids.has(p.id))
      throw Error('Invalid or duplicate hardware ID');
    ids.add(p.id);
    const source = new URL(p.source.url);
    // Recognize only the reviewed manufacturer document routes. Do not accept
    // an arbitrary redirected URL or claim a web listing is a drawing.
    const seimitsu =
      p.manufacturer === 'Seimitsu' &&
      source.origin === 'https://seimitsu.co.jp' &&
      source.pathname.startsWith('/wp-content/uploads/') &&
      source.pathname.endsWith('.pdf') &&
      !source.search;
    const sanwa =
      p.manufacturer === 'Sanwa Denshi' &&
      source.origin === 'https://www.sanwa-d.shop' &&
      /^\/shopdetail\/[0-9]+\/$/.test(source.pathname) &&
      !source.search;
    const lorenzo =
      p.manufacturer === 'Industrias Lorenzo' &&
      source.origin === 'https://www.industrias-lorenzo.com' &&
      source.pathname === '/en/index.php' &&
      /^\?controller=attachment&id_attachment=[0-9]+$/.test(source.search);
    const qanba =
      p.manufacturer === 'Qanba' &&
      p.kind === 'button' &&
      source.origin === 'https://www.qanba.com' &&
      [
        '/products/qanba-gravity-30ks-button-clear-blue',
        '/products/qanba-gravity-clear-30mm-mechanical-pushbutton-9',
        '/products/qanba-gravity-clear-30mm-mechanical-pushbutton',
        '/products/gravity-kt',
      ].includes(source.pathname) &&
      !source.search;
    const service =
      p.manufacturer === 'E-Switch' && p.kind === 'button'
        ? serviceButtonProfiles.find(
            (item) =>
              item.id === p.id &&
              item.model === p.model &&
              item.source.url === p.source.url &&
              item.source.page === p.source.page &&
              item.source.revision === p.source.revision &&
              item.source.documentDate === p.source.documentDate,
          )
        : undefined;
    const gamerFinger =
      p.manufacturer === 'GamerFinger' &&
      p.kind === 'button' &&
      source.origin === 'https://shop.gamerfinger.com' &&
      /^\/product\/hbfs-(24|30)-g3-black(-screw)?\/$/.test(source.pathname) &&
      !source.search;
    const ultimarc =
      p.manufacturer === 'Ultimarc' &&
      source.origin === 'https://www.ultimarc.com' &&
      !source.search &&
      (p.kind === 'button'
        ? [
            '/images/1/button-diag.gif',
            '/images/1/ulux-diag.gif',
            '/arcade/buttons/goldleaf-pushbuttons/',
          ]
        : [
            '/images/1/ultrastik_diag.jpg',
            '/images/1/u360f-diag3.jpg',
            '/images/1/servostik_mounting.pdf',
            '/images/1/tstik-diag.gif',
          ]
      ).includes(source.pathname);
    const baolian =
      p.manufacturer === 'Baolian' &&
      source.origin === 'https://www.bao-lian.com' &&
      !source.search &&
      (p.kind === 'button'
        ? [
            '2026/06/30加强型卡式按钮Ⅲ-规格书.pdf',
            '2016/05/30加强型卡式按钮-短行程-规格书.pdf',
            '2016/05/24型加强圆按即插按钮-规格书.pdf',
            '2016/05/新凸型豪华即插按钮-规格书.pdf',
          ]
        : ['2016/05/BL铁座摇杆红圆头铁锥体_规格书.pdf', '2026/05/霍尔感应万向游戏摇杆-规格书.pdf']
      ).some(
        (path) =>
          new URL('/wp-content/uploads/' + path, source.origin).pathname === source.pathname,
      );
    const ist =
      p.manufacturer === 'IST Solution' && p.kind === 'lever'
        ? istLevers.find(
            (item) =>
              item.id === p.id && item.model === p.model && item.source.url === p.source.url,
          )
        : undefined;
    const crown =
      p.kind === 'button' &&
      p.manufacturer === 'Crown (Samducksa)' &&
      p.source.url === crownSourceNotes
        ? crownButtons.find(
            (item) =>
              item.id === p.id && item.model === p.model && item.source.title === p.source.title,
          )
        : undefined;
    const crownLever =
      p.kind === 'lever' && p.manufacturer === 'Crown (Samducksa)'
        ? crownLevers.find(
            (item) =>
              item.id === p.id &&
              item.source.url === p.source.url &&
              item.model === p.model &&
              item.source.title === p.source.title,
          )
        : undefined;
    const osc =
      p.kind === 'button' &&
      p.manufacturer === 'OpenStickCommunity' &&
      p.source.url.startsWith(
        'https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/',
      ) &&
      !source.search &&
      !source.hash;
    const raster =
      crownLever !== undefined ||
      crown !== undefined ||
      (ultimarc && /\.(gif|jpg)$/.test(source.pathname));
    const listing =
      ist !== undefined ||
      sanwa ||
      qanba ||
      gamerFinger ||
      (ultimarc && source.pathname.endsWith('/'));
    if (
      !(
        listing ||
        service ||
        seimitsu ||
        lorenzo ||
        ultimarc ||
        baolian ||
        crown ||
        crownLever ||
        osc
      ) ||
      source.username ||
      source.password ||
      (source.hash && !crown && !crownLever) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(p.source.reviewedOn) ||
      !p.source.title ||
      !p.model ||
      (osc
        ? p.evidence !== 'community-cad' || p.source.page !== null || !p.source.revision
        : listing
          ? p.evidence !== 'manufacturer-specification' || p.source.page !== null
          : p.evidence !== 'manufacturer-drawing' ||
            (raster
              ? p.source.page !== null
              : p.source.page === null || !Number.isInteger(p.source.page) || p.source.page < 1)) ||
      (lorenzo && !p.source.revision)
    )
      throw Error('Invalid hardware evidence: ' + p.id);
    if (baolian) {
      const order = p.ordering;
      if (
        catalog.version !== 3 ||
        !p.source.revision ||
        !p.source.documentDate ||
        !/^\d{4}-\d{2}-\d{2}$/.test(p.source.documentDate) ||
        p.source.page === null ||
        p.source.printedPage !== p.source.page - 1 ||
        order?.page !== 2 ||
        order.printedPage !== 1 ||
        !order.variants.length
      )
        throw Error('Missing Baolian revision and ordering evidence');
      for (const variant of order.variants) {
        if (!/^\d{8}$/.test(variant.sku) || !variant.color || orderCodes.has(variant.sku))
          throw Error('Invalid or duplicate Baolian order code');
        orderCodes.add(variant.sku);
      }
      if (
        p.kind === 'button' &&
        (p.source.page !== 4 ||
          p.holeDiameterMm !== null ||
          p.holeRangeMm ||
          p.panelThicknessMm !== null)
      )
        throw Error('Baolian body drawings do not specify panel openings or limits');
    }
    if (
      p.physicalFit !== 'not-tested' ||
      !p.unresolved.length ||
      p.fullUnderPanelEnvelopeMm !== null ||
      p.connectorEnvelopeMm !== null
    )
      throw Error('Reference profile cannot claim physical qualification');
    if (p.kind === 'button') {
      const range = p.holeRangeMm;
      if (
        service &&
        (p.mounting !== 'threaded' ||
          p.holeDiameterMm !== null ||
          !range ||
          range.min !== service.holeRangeMm?.min ||
          range.max !== service.holeRangeMm?.max ||
          p.flangeDiameterMm !== service.flangeDiameterMm ||
          p.capDiameterMm !== service.capDiameterMm ||
          p.bodyThread !== service.bodyThread ||
          p.flangeSeatToTerminalTipMm !== service.flangeSeatToTerminalTipMm ||
          p.panelThicknessMm?.min !== 1 ||
          p.panelThicknessMm.max !== service.panelThicknessMm?.max ||
          p.flangeSeatToBodyEndMm !== service.flangeSeatToBodyEndMm ||
          p.aboveFlangeSeatMm !== service.aboveFlangeSeatMm ||
          p.retainerOutsideRadiusMm !== null ||
          p.retainerThicknessMm !== null)
      )
        throw Error('Invalid E-Switch mounting evidence');
      if (crown) {
        if (
          catalog.version !== 3 ||
          p.source.revision !== null ||
          p.mounting !== crown.mounting ||
          p.alsoSnapIn !== crown.alsoSnapIn ||
          p.holeDiameterMm !== crown.holeDiameterMm ||
          p.flangeDiameterMm !== crown.flangeDiameterMm ||
          p.holeRangeMm ||
          p.holeToleranceMm !== null ||
          p.panelThicknessMm !== null ||
          p.switchDescription !== crown.switchDescription ||
          p.flangeSeatToTerminalTipMm !== null
        )
          throw Error('Invalid Crown 203 mounting evidence');
      } else if (p.alsoSnapIn !== undefined) throw Error('Unexpected dual mounting claim');
      if (osc) {
        const bom = p.billOfMaterials;
        if (
          catalog.version !== 3 ||
          p.mounting !== 'threaded' ||
          p.holeDiameterMm !== null ||
          p.holeToleranceMm !== null ||
          p.holeRangeMm ||
          p.panelThicknessMm !== null ||
          p.flangeSeatToTerminalTipMm !== null ||
          !bom?.printedParts.length ||
          !bom.purchasedParts.length
        )
          throw Error('Invalid OpenStickCommunity CAD button evidence');
        for (const item of [...bom.printedParts, ...bom.purchasedParts]) {
          if (!item.name || !Number.isInteger(item.qty) || item.qty < 1)
            throw Error('Invalid button bill of materials');
        }
      }
      if (p.geometricMaxPanelMm != null)
        positive(p.geometricMaxPanelMm, 'geometric max panel thickness');
      const nominal = p.holeDiameterMm;
      if (nominal !== null) positive(nominal, 'hole diameter');
      if (catalog.version === 2 && (nominal === null || range || p.panelThicknessMm?.max === null))
        throw Error('Opening intervals and missing bounds require catalog version 3');
      if (range) {
        positive(range.min, 'minimum opening');
        positive(range.max, 'maximum opening');
        if (range.min >= range.max || nominal !== null)
          throw Error('Invalid or ambiguous mounting opening');
      }
      if (p.holeToleranceMm !== null && (nominal === null || p.holeToleranceMm >= nominal))
        throw Error('Inconsistent hole tolerance');
      const maxOpening =
        range?.max ?? (nominal === null ? null : nominal + (p.holeToleranceMm ?? 0));
      for (const [name, value] of Object.entries({
        flange: p.flangeDiameterMm,
        cap: p.capDiameterMm,
        body: p.bodyCalloutDiameterMm,
        above: p.aboveFlangeSeatMm,
        depth: p.flangeSeatToTerminalTipMm,
        tolerance: p.holeToleranceMm,
        overall: p.overallLengthMm,
        bodyLength: p.flangeSeatToBodyEndMm,
      }))
        if (value !== null) positive(value, name);
      if (
        p.flangeDiameterMm !== null &&
        ((maxOpening !== null && p.flangeDiameterMm < maxOpening) ||
          (p.capDiameterMm !== null && p.capDiameterMm > p.flangeDiameterMm))
      )
        throw Error('Inconsistent button geometry');
      if (p.flangeSeatToRimTopMm != null) {
        positive(p.flangeSeatToRimTopMm, 'rim height');
        if (p.aboveFlangeSeatMm !== null && p.flangeSeatToRimTopMm >= p.aboveFlangeSeatMm)
          throw Error('Rim must be below the documented cap top');
      }
      if (
        p.overallLengthMm !== null &&
        p.aboveFlangeSeatMm !== null &&
        p.overallLengthMm <= p.aboveFlangeSeatMm
      )
        throw Error('Inconsistent axial length');
      // A threaded button may have no documented nut dimensions. Keep them
      // unknown instead of deriving them from the hole or flange.
      if (
        p.mounting === 'snap-in' &&
        (p.retainerOutsideRadiusMm !== null || p.retainerThicknessMm !== null)
      )
        throw Error('Snap-in clip envelope must not be invented from a nut dimension');
      if (p.retainerOutsideRadiusMm !== null) {
        positive(p.retainerOutsideRadiusMm, 'retainer radius');
        if (maxOpening !== null && 2 * p.retainerOutsideRadiusMm < maxOpening)
          throw Error('Inconsistent retainer geometry');
      }
      if (p.retainerThicknessMm !== null) positive(p.retainerThicknessMm, 'retainer thickness');
      if (p.panelThicknessMm !== null) {
        const { min, max } = p.panelThicknessMm;
        if (min === null && max === null) throw Error('Empty panel thickness limits');
        if (max !== null) positive(max, 'maximum panel thickness');
        if (min !== null) positive(min, 'minimum panel thickness');
        if (min !== null && max !== null && min > max)
          throw Error('Reversed panel thickness range');
      }
    } else {
      if (
        crownLever &&
        (catalog.version !== 3 ||
          p.source.revision !== null ||
          p.plateWidthMm !== 97 ||
          p.plateDepthMm !== 65 ||
          p.plateTopToBottomMm !== 39.08 ||
          p.mountingSpacingsMm?.feature !== 'slotted-features' ||
          p.mountingSpacingsMm.x !== 85 ||
          p.mountingSpacingsMm.y !== 40 ||
          p.plate !== null ||
          p.plateThicknessMm !== null ||
          p.roundMountHoleDiameterMm !== null ||
          p.upperShaftReference !== null ||
          p.upperShaftReferenceHeightMm !== null ||
          p.shaftThread !== null ||
          p.handleHeightOptions !== undefined ||
          p.plateUndersideToBottomMm !== undefined ||
          p.illustratedOverallLengthMm !== undefined ||
          p.ballDiameterMm !== undefined ||
          p.ballUndersideAbovePlateMm !== undefined)
      )
        throw Error('Invalid Crown lever drawing evidence');
      if (((p.mountingSpacingsMm && !crownLever) || p.illustratedPlanSpanMm) && !ultimarc)
        throw Error('Unexpected partial plan reference');
      const alpha = p.alphaSpecification;
      if (ist) {
        const expected = ist.alphaSpecification;
        if (
          catalog.version !== 3 ||
          !alpha ||
          alpha.switchDescription !== expected?.switchDescription ||
          alpha.excludes !== expected.excludes ||
          alpha.connectorPins !== 8 ||
          alpha.bodyHeightMm !== 37 ||
          alpha.minimumPanelOpeningMm !== 35 ||
          alpha.plateBoreMm !== 35 ||
          p.plateWidthMm !== 95 ||
          p.plateDepthMm !== 65 ||
          p.plate !== null ||
          p.plateThicknessMm !== null ||
          p.roundMountHoleDiameterMm !== null ||
          p.plateTopToBottomMm !== null ||
          p.upperShaftReference !== null ||
          p.shaftThread !== null ||
          p.handleHeightOptions !== undefined ||
          p.plateUndersideToBottomMm !== undefined ||
          p.illustratedOverallLengthMm !== undefined ||
          p.ballDiameterMm !== undefined ||
          p.ballUndersideAbovePlateMm !== undefined
        )
          throw Error('Invalid IST Alpha assembly evidence');
      } else if (alpha) throw Error('Unexpected IST Alpha specification');
      if (sanwa) {
        const spec = p.mountingSpecification;
        if (
          !spec ||
          p.plate !== null ||
          p.plateWidthMm !== null ||
          p.plateDepthMm !== null ||
          p.plateThicknessMm !== null ||
          p.roundMountHoleDiameterMm !== null ||
          p.upperShaftReference !== null ||
          p.upperShaftReferenceHeightMm !== null ||
          p.plateTopToBottomMm !== null ||
          p.shaftThread !== null ||
          p.shaftOpeningDiameterMm !== null ||
          p.mountingCallouts !== undefined ||
          p.panelMountingCallouts !== undefined ||
          p.illustratedOverallLengthMm !== undefined ||
          p.handleHeightOptions !== undefined ||
          p.completeMountPattern !== null ||
          p.installedDepthMm !== null ||
          spec.ballIncluded !== false ||
          spec.modes.length !== 2 ||
          spec.modes[0] !== 4 ||
          spec.modes[1] !== 8 ||
          typeof spec.flatPlateIncluded !== 'boolean' ||
          typeof spec.shaftCoverIncluded !== 'boolean' ||
          spec.flatPlateIncluded !== (spec.crossSpanMm !== null)
        )
          throw Error('Invalid listing-based lever evidence');
        positive(spec.spanMm, 'listed mounting size');
        if (spec.crossSpanMm !== null) positive(spec.crossSpanMm, 'listed cross span');
        positive(spec.tiltAngleDeg, 'listed tilt angle');
        if (spec.tiltAngleDeg >= 90) throw Error('Invalid listed tilt angle');
        continue;
      }
      if (
        p.plateWidthMm === null ||
        p.plateDepthMm === null ||
        (!ultimarc &&
          !ist &&
          !crownLever &&
          !(baolian && p.id === 'baolian-bl-iron-base') &&
          p.plateThicknessMm === null) ||
        p.mountingSpecification !== undefined
      )
        throw Error('Missing plate drawing dimensions');
      for (const [name, value] of Object.entries({
        width: p.plateWidthMm,
        depth: p.plateDepthMm,
        thickness: p.plateThicknessMm,
        hole: p.roundMountHoleDiameterMm,
        shaft: p.upperShaftReferenceHeightMm,
        underside: p.plateTopToBottomMm,
      }))
        if (value !== null) positive(value, name);
      if (
        seimitsu &&
        (p.plate === null ||
          p.roundMountHoleDiameterMm === null ||
          p.upperShaftReference === null ||
          p.upperShaftReferenceHeightMm === null ||
          p.plateTopToBottomMm === null ||
          p.panelMountingCallouts !== undefined)
      )
        throw Error('Missing Seimitsu drawing dimensions');
      if ((p.upperShaftReference === null) !== (p.upperShaftReferenceHeightMm === null))
        throw Error('Missing height reference or measurement');
      if (baolian) {
        if (
          p.ballDiameterMm === undefined ||
          p.ballUndersideAbovePlateMm === undefined ||
          p.upperShaftReference !== 'handle-top' ||
          p.upperShaftReferenceHeightMm === null ||
          p.ballUndersideAbovePlateMm >= p.upperShaftReferenceHeightMm ||
          p.plateTopToBottomMm === null ||
          p.plate !== null ||
          p.shaftThread !== null ||
          p.shaftOpeningDiameterMm !== null
        )
          throw Error('Incomplete Baolian lever reference planes');
        positive(p.ballDiameterMm, 'ball diameter');
        positive(p.ballUndersideAbovePlateMm, 'ball underside height');
        if (p.plateUndersideToBottomMm !== undefined) {
          positive(p.plateUndersideToBottomMm, 'plate underside to bottom');
          if (
            p.plateThicknessMm === null ||
            Math.abs(p.plateUndersideToBottomMm + p.plateThicknessMm - p.plateTopToBottomMm) > 1e-9
          )
            throw Error('Inconsistent Baolian underside reference planes');
        } else if (p.id !== 'baolian-bl-iron-base')
          throw Error('Missing printed Baolian plate underside measurement');
      }
      const spacings = p.mountingSpacingsMm;
      if (spacings) {
        positive(spacings.x, 'plan spacing X');
        positive(spacings.y, 'plan spacing Y');
        const hole = p.roundMountHoleDiameterMm ?? 0;
        if (
          (spacings.feature === 'round-holes'
            ? !hole
            : spacings.feature !== 'slotted-features' || hole) ||
          spacings.x + hole > p.plateWidthMm ||
          spacings.y + hole > p.plateDepthMm
        )
          throw Error('Inconsistent plan spacing');
      }
      const span = p.illustratedPlanSpanMm;
      if (span) {
        positive(span.width, 'combined plan width');
        positive(span.depth, 'combined plan depth');
        if (
          source.pathname !== '/images/1/servostik_mounting.pdf' ||
          span.includes !== 'servo-motor' ||
          span.width < p.plateWidthMm ||
          span.depth < p.plateDepthMm
        )
          throw Error('Inconsistent combined plan span');
      }
      const callouts = p.mountingCallouts;
      if (callouts) {
        positive(callouts.roundHoleAbsXmm, 'round-hole horizontal offset');
        positive(callouts.sideViewSpanMm, 'illustrated side-view span');
        if (
          p.roundMountHoleDiameterMm === null ||
          !Number.isFinite(callouts.roundHoleAbsYmm) ||
          callouts.roundHoleAbsYmm < 0 ||
          callouts.roundHoleAbsXmm + p.roundMountHoleDiameterMm / 2 > p.plateWidthMm / 2 ||
          callouts.roundHoleAbsYmm + p.roundMountHoleDiameterMm / 2 > p.plateDepthMm / 2
        )
          throw Error('Inconsistent round-hole callouts');
      }
      const panel = p.panelMountingCallouts;
      if (panel) {
        if (
          !lorenzo ||
          !Number.isInteger(panel.page) ||
          panel.page < 1 ||
          !panel.groups.length ||
          p.shaftOpeningDiameterMm === null ||
          p.plate !== null ||
          callouts
        )
          throw Error('Invalid panel mounting evidence');
        positive(p.shaftOpeningDiameterMm, 'shaft opening');
        if (p.shaftOpeningDiameterMm > Math.min(p.plateWidthMm, p.plateDepthMm))
          throw Error('Inconsistent shaft opening');
        for (const group of panel.groups) {
          positive(group.diameterMm, 'feature diameter');
          positive(group.spacingXmm, 'feature center spacing X');
          if (
            group.columns !== 2 ||
            ![1, 2].includes(group.rows) ||
            (group.rows === 1) !== (group.spacingYmm === null)
          )
            throw Error('Invalid feature group');
          if (group.spacingYmm !== null) positive(group.spacingYmm, 'feature center spacing Y');
          if (group.shape === 'round') {
            if (group.flatWidthMm !== null || group.flatAxis !== null)
              throw Error('Round hole cannot have flats');
          } else if (group.shape === 'flattened-round') {
            if (group.flatWidthMm === null || !['x', 'y'].includes(group.flatAxis ?? ''))
              throw Error('Missing flattened hole dimension');
            positive(group.flatWidthMm, 'flattened hole width');
            if (group.flatWidthMm >= group.diameterMm) throw Error('Invalid flattened hole width');
          } else throw Error('Unknown mounting feature');
          const sizeX =
            group.flatAxis === 'x' ? (group.flatWidthMm ?? group.diameterMm) : group.diameterMm;
          const sizeY =
            group.flatAxis === 'y' ? (group.flatWidthMm ?? group.diameterMm) : group.diameterMm;
          if (
            group.spacingXmm + sizeX > p.plateWidthMm ||
            (group.spacingYmm ?? 0) + sizeY > p.plateDepthMm
          )
            throw Error('Mounting feature group exceeds plate dimensions');
        }
        const roundGroups = panel.groups.filter((g) => g.shape === 'round');
        if (
          p.roundMountHoleDiameterMm === null
            ? roundGroups.length > 0
            : !roundGroups.some((g) => g.diameterMm === p.roundMountHoleDiameterMm)
        )
          throw Error('Inconsistent round mounting hole callout');
      } else if (p.shaftOpeningDiameterMm !== null || lorenzo)
        throw Error('Missing panel mounting drawing evidence');
      if (p.illustratedOverallLengthMm !== undefined) {
        positive(p.illustratedOverallLengthMm, 'illustrated overall length');
        if (
          p.upperShaftReferenceHeightMm !== null &&
          p.illustratedOverallLengthMm <= p.upperShaftReferenceHeightMm + (p.plateThicknessMm ?? 0)
        )
          throw Error('Inconsistent lever overall length');
      }
      if (p.handleHeightOptions !== undefined) {
        if (!p.handleHeightOptions.length || p.upperShaftReferenceHeightMm !== null)
          throw Error('Variant heights must not be treated as one fixed height');
        const covers = new Set<number>();
        for (const option of p.handleHeightOptions) {
          positive(option.dustCoverLengthMm, 'dust cover length');
          positive(option.handleTopAbovePlateMm, 'handle height');
          if (covers.has(option.dustCoverLengthMm)) throw Error('Duplicate height option');
          covers.add(option.dustCoverLengthMm);
        }
      }
      if (
        (p.roundMountHoleDiameterMm !== null &&
          p.roundMountHoleDiameterMm > Math.min(p.plateWidthMm, p.plateDepthMm)) ||
        p.completeMountPattern !== null ||
        p.installedDepthMm !== null
      )
        throw Error('Incomplete lever evidence must not become a drilling template');
    }
  }
}
