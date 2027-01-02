// Official manufacturer evidence, parts, variants, and model-isolated board specifications
// for the Brook Gen-5 fighting board series and standalone Fighting Board Cable (#781).
// Every model keeps its own platform claims, connector inventory, breakout requirements,
// layout drawing provenance, firmware notes, and preserved source conflicts.

import type {
  DimensionsMm,
  EvidenceRecord,
  ManufacturerPart,
  PartVariant,
  TerminalType,
} from './supplier-schema.mts';

export const BROOK_BOARD_VARIANT_IDS = [
  'brook-gen5-full',
  'brook-gen5-mini',
  'brook-gen5x-full',
  'brook-gen5x-mini',
  'brook-gen5w-full',
] as const;
export type BrookBoardVariantId = (typeof BROOK_BOARD_VARIANT_IDS)[number];

export const BROOK_ACCESSORY_VARIANT_IDS = ['brook-fighting-board-cable'] as const;
export type BrookAccessoryVariantId = (typeof BROOK_ACCESSORY_VARIANT_IDS)[number];

export const BROOK_VARIANT_IDS = [
  ...BROOK_BOARD_VARIANT_IDS,
  ...BROOK_ACCESSORY_VARIANT_IDS,
] as const;
export type BrookVariantId = (typeof BROOK_VARIANT_IDS)[number];

export const BROOK_PLATFORM_IDS = [
  'ps5',
  'ps4',
  'xbox-series-xs',
  'switch-2',
  'switch',
  'pc',
  'steam-deck',
] as const;
export type BrookPlatformId = (typeof BROOK_PLATFORM_IDS)[number];

export type BrookConnectionMode = 'wired' | 'wireless-and-wired';

export type BrookConnectorKind =
  TerminalType | 'rgb-ws2812b-header' | 'oled-header' | 'wireless-antenna';

export type BrookConnectorInstallState =
  'pre-soldered' | 'solder-pads-only' | 'optional-accessory' | 'unverified';

export type BrookOptionalHeaderStatus =
  'documented-header' | 'solder-pads-or-breakout-unverified' | 'unsupported' | 'unverified';

export interface BrookConnectorSpec {
  readonly id: string;
  readonly label: string;
  readonly kind: BrookConnectorKind;
  readonly installed: BrookConnectorInstallState;
  readonly pitchMm?: number;
  readonly notes: string;
}

export interface BrookPlatformClaim {
  readonly platformId: BrookPlatformId;
  readonly label: string;
  readonly vendorClaim: 'claimed-supported';
  readonly documentedInputMode: string;
  readonly physicalHostTrial: 'not-tested';
  readonly setupConditions: readonly string[];
}

export interface BrookMountingEvidence {
  readonly layoutDrawingEvidenceId: string | null;
  readonly mountingCentersVerified: boolean;
  readonly fastenerSizeDerivedFromPcbHole: false;
  readonly note: string;
}

export interface BrookFirmwareNote {
  readonly observedVersions: readonly string[];
  readonly updaterHostRequirement: string;
  readonly downloadUrl: string;
  readonly userGuideUrl: string;
}

export interface BrookWirelessDetails {
  readonly wiredLatencyClaimMs: number;
  readonly wirelessRangeRecommendedM: readonly [number, number];
  readonly wirelessRangeMaxM: number;
  readonly batteryRequirement: string;
  readonly antennaIncludedInSpecTable: boolean;
}

export interface BrookOptionalAccessories {
  readonly rgbLed: BrookOptionalHeaderStatus;
  readonly oledDisplay: BrookOptionalHeaderStatus;
  readonly fightingBoardCable: 'direct-20pin-compatible' | 'requires-breakout-or-header-soldering';
  readonly bluetoothModuleNote?: string;
  readonly wirelessBatteryNote?: string;
  readonly wirelessAntennaNote?: string;
}

export interface BrookBoardSpec {
  readonly variantId: BrookBoardVariantId;
  readonly partId: string;
  readonly model: string;
  readonly formFactor: 'full-size' | 'mini';
  readonly mpn?: string;
  readonly officialProductUrl: string;
  readonly layoutDrawingUrl: string | null;
  readonly dimensionsMm: DimensionsMm;
  readonly weightGrams: number;
  readonly mountingEvidence: BrookMountingEvidence;
  readonly connectionMode: BrookConnectionMode;
  readonly wireless: boolean;
  readonly wirelessDetails?: BrookWirelessDetails;
  readonly hasPreSoldered20Pin: boolean;
  readonly hasScrewTerminals: boolean | 'unknown';
  readonly breakoutOrSolderingRequired: boolean;
  readonly ps5BluetoothOffOrModuleRequired: boolean;
  readonly connectors: readonly BrookConnectorSpec[];
  readonly optionalAccessories: BrookOptionalAccessories;
  readonly platforms: readonly BrookPlatformClaim[];
  readonly excludedPlatforms: readonly BrookPlatformId[];
  readonly physicalHostTrial: 'not-tested';
  readonly unverifiedHostsAndSoftware: readonly string[];
  readonly setupPrerequisites: readonly string[];
  readonly firmwareNote: BrookFirmwareNote;
  readonly boxContents: readonly string[];
  readonly wiringHarnessIncluded: false;
  readonly usbCableIncluded: false;
  readonly documentedFeatures: readonly string[];
  readonly evidenceIds: readonly string[];
  readonly conflicts: readonly string[];
  readonly missingEvidence: readonly string[];
}

export interface BrookIsolationInput {
  readonly evidence: readonly EvidenceRecord[];
  readonly parts: readonly ManufacturerPart[];
  readonly variants: readonly PartVariant[];
  readonly boardSpecs: Readonly<Record<BrookBoardVariantId, BrookBoardSpec>>;
}

const REVIEWED_ON = '2027-01-01';
const URL_GEN5_SERIES = 'https://www.brookaccessory.com/products/gen5series/index.html';
const URL_GEN5_LAYOUT =
  'https://www.brookaccessory.com/products/gen5series/images/gen-5-layout.png';
const URL_USER_GUIDE = 'https://www.brookaccessory.com/download/User_Guide/';
const URL_SETTING_TOOLS = 'https://www.brookaccessory.com/download/Setting_Tools/';
const URL_GEN5X_SERIES = 'https://www.brookaccessory.com/products/gen5xseries/index.html';
const URL_GEN5W = 'https://www.brookaccessory.com/products/gen5w/index.html';
const URL_GEN5W_FAQ = 'https://www.brookaccessory.com/faq/Gen-5_wireless_Fighting_Board/';
const URL_FB_CABLE_STORE = 'https://store.brookgaming.com/products/fighting-board-cable';
const URL_FB_CABLE_DETAIL = 'https://www.brookaccessory.com/detail/59387342/';

const PS5_USB_COMMUNICATION_NOTE =
  'PS5 recommended setup: Settings → Accessories → Controller → Communication Method → Use USB Cable.';
const MINI_PS5_BLUETOOTH_PREREQUISITE =
  'PS5 Bluetooth must be turned off unless an additional Bluetooth module is installed.';
const UPDATER_HOST_REQUIREMENT =
  'Brook Fighting Board Center and web updater require Windows or macOS with Google Chrome (Linux and mobile browsers unsupported); do not assume pre-flashed firmware revision.';
const GEN5W_BATTERY_CONFLICT =
  'Battery inclusion conflict on gen5w/index.html: marketing hero copy states "Standard accessories include a rechargeable lithium battery", whereas the Specifications "Include" list contains only Gen-5W Fighting Board x1, Brook Inside sticker x1, and Antenna Set x1, and installation notes plus FAQ require installing a separate 3.7 V (≥ 1800 mAh) JST 2.0 mm lithium battery or 18650 holder.';

// Mechanical drawings establish dimensions only. Each electrical map needs its own review.
const GEN5_PINOUT = 'ev-brook-gen5-pinout';

export function hasBrookPinoutEvidence(spec: BrookBoardSpec): boolean {
  return (
    spec.variantId === 'brook-gen5-full' &&
    spec.formFactor === 'full-size' &&
    spec.evidenceIds.includes(GEN5_PINOUT)
  );
}

export const brookEvidence: readonly EvidenceRecord[] = [
  {
    id: GEN5_PINOUT,
    kind: 'manufacturer-guide',
    title: 'Brook Gen-5 full-size · J9 and J4 connector map',
    url: URL_GEN5_SERIES,
    reviewedOn: '2027-01-02',
    notes:
      'Support → Gen-5 User Guide, Gen-5 _Manual_202508V4.pdf p. 2. Cross-checked J9 pin 1 and J4 pad 1 against the component photo and Brook Fighting Board Cable guide. Confirm board revision before wiring.',
  },
  {
    id: 'ev-brook-gen5-series',
    kind: 'manufacturer-spec',
    title: 'Brook Gen-5 and Gen-5 Mini Fighting Board Official Product Page',
    url: URL_GEN5_SERIES,
    reviewedOn: REVIEWED_ON,
    notes:
      'Official product specifications for Gen-5 (full-size, 96.01 × 45.01 mm, 33 g, MPN ZPM0054, pre-soldered 20-pin header + screw terminal blocks) and Gen-5 Mini (40.64 × 40.64 mm, 4 g, solder pads only; requires PS5 Bluetooth off or optional BT module). Vendor claims PS5, PS4, Switch 2, Switch, and PC (XInput) wired support; no harness or USB cable included.',
  },
  {
    id: 'ev-brook-gen5-layout',
    kind: 'manufacturer-drawing',
    title: 'Brook Gen-5 Full-Size Layout Drawing (gen-5-layout.png)',
    url: URL_GEN5_LAYOUT,
    reviewedOn: REVIEWED_ON,
    notes:
      'Official layout drawing for full-size Brook Gen-5 (brook-gen5-full) ONLY. Must never be inherited by Gen-5 Mini, Gen-5X, Gen-5X Mini, or Gen-5W. Verify mounting centers on physical hardware; never infer drill or screw size from PCB hole diameter.',
  },
  {
    id: 'ev-brook-user-guide',
    kind: 'manufacturer-guide',
    title: 'Brook Official User Guides Download Portal',
    url: URL_USER_GUIDE,
    reviewedOn: REVIEWED_ON,
    notes:
      'Official Brook user guide portal documenting PS5 wired USB communication method (Settings → Accessories → Controller → Communication Method → Use USB Cable), SOCD/turbo/lock controls, and model-specific setup notes.',
  },
  {
    id: 'ev-brook-setting-tools',
    kind: 'manufacturer-guide',
    title: 'Brook Fighting Board Center and Firmware Download Portal',
    url: URL_SETTING_TOOLS,
    reviewedOn: REVIEWED_ON,
    notes:
      'Official Brook Fighting Board Center and firmware updater portal. Requires Windows or macOS with Google Chrome (Linux and mobile browsers unsupported). Observed firmware notes: Gen-5 v1.3.0.0 (2026-05) / v1.3.1.0, Gen-5X v1.6.2.0 BETA (2025-10), Gen-5W V14 (2026-01).',
  },
  {
    id: 'ev-brook-gen5x-series',
    kind: 'manufacturer-spec',
    title: 'Brook Gen-5X and Gen-5X Mini Fighting Board Official Product Page',
    url: URL_GEN5X_SERIES,
    reviewedOn: REVIEWED_ON,
    notes:
      'Official product specifications for Gen-5X (96.01 × 45.01 mm, 33 g, pre-soldered 20-pin header + screw terminals) and Gen-5X Mini (40.64 × 40.64 mm, 4 g, solder pads only; requires PS5 Bluetooth off or optional BT module). Vendor claims PS5, Xbox Series X|S, Switch 2, Switch, and PC (XInput) wired support; PS4 is NOT listed.',
  },
  {
    id: 'ev-brook-gen5w-spec',
    kind: 'manufacturer-spec',
    title: 'Brook Gen-5W Wireless Fighting Board Official Product Page',
    url: URL_GEN5W,
    reviewedOn: REVIEWED_ON,
    notes:
      'Official product specifications for Gen-5W (96.01 × 45.01 mm, 33 g, wired and wireless mode, 1.4 ms wired latency claim, 5–8 m recommended / 10 m max wireless range, pre-soldered pin header, RGB/OLED headers, antenna set, firmware V14 2026-01). Vendor claims PS5, PC, and Steam Deck ONLY (no PS4, Xbox Series X|S, Switch, or Switch 2).',
    conflicts: [GEN5W_BATTERY_CONFLICT],
  },
  {
    id: 'ev-brook-gen5w-faq',
    kind: 'manufacturer-guide',
    title: 'Brook Gen-5W Wireless Fighting Board Official FAQ',
    url: URL_GEN5W_FAQ,
    reviewedOn: REVIEWED_ON,
    notes:
      'Official Brook Gen-5W FAQ specifying a 3.7 V (≥ 1800 mAh) rechargeable lithium battery with JST 2.0 mm connector (verify connector polarity before connecting) or 18650 rechargeable battery holder to enable wireless functionality.',
    conflicts: [
      'Brook Gen-5W FAQ and installation instructions require installing a 3.7 V (≥ 1800 mAh) JST 2.0 mm lithium battery or 18650 holder, conflicting with hero copy on gen5w/index.html stating standard accessories include a rechargeable lithium battery.',
    ],
  },
  {
    id: 'ev-brook-fb-cable-store',
    kind: 'manufacturer-spec',
    title: 'Brook Fighting Board Cable (20-Pin + 4-Pin) Official Store Listing',
    url: URL_FB_CABLE_STORE,
    reviewedOn: REVIEWED_ON,
    notes:
      'Official Brook Gaming store listing for the standalone Fighting Board Cable harness (checked and purchased separately from every PCB): 20-pin .100" female header, 5-pin JST PH lever connector, .110" quick disconnects for 8 action + 3 option buttons and grounds, plus 4-pin L3/R3/Touchpad harness.',
  },
  {
    id: 'ev-brook-fb-cable-detail',
    kind: 'manufacturer-spec',
    title: 'Brook Fighting Board Cable Official Product Detail Page',
    url: URL_FB_CABLE_DETAIL,
    reviewedOn: REVIEWED_ON,
    notes:
      'Official Brook Accessory detail page for the standalone 20-pin + 4-pin Fighting Board Cable (.110" quick disconnects and 5-pin JST PH lever plug). Incompatible with .187" American switches without separate wiring/adapters and not directly pluggable into bare Gen-5 Mini or Gen-5X Mini boards without a breakout or soldered header.',
  },
];

export const brookParts: readonly ManufacturerPart[] = [
  {
    id: 'part-brook-gen5',
    manufacturer: 'Brook',
    family: 'Gen-5 Series',
    model: 'Brook Gen-5 Fighting Board',
    category: 'encoder',
    evidenceIds: [
      'ev-brook-gen5-series',
      'ev-brook-gen5-layout',
      GEN5_PINOUT,
      'ev-brook-user-guide',
      'ev-brook-setting-tools',
    ],
    unresolved: [
      'Installed height over pre-soldered 20-pin header, screw terminal blocks, and USB-B port is unverified in official text tables.',
      'Verify mounting centers and standoff clearance against gen-5-layout.png and actual PCB; never infer drill or screw size from PCB hole diameter.',
      'Platform list reflects vendor claims only (physicalHostTrial: not-tested); macOS, Linux, Ubuntu, Xbox consoles, and specific game titles remain unverified.',
      'No wiring harness or USB-B cable is included in the box; check Brook Fighting Board Cable or discrete leads separately.',
    ],
    branded: true,
    notes:
      'Full-size wired fighting board (96.01 × 45.01 mm, 33 g, MPN ZPM0054) with pre-soldered 20-pin header, screw terminals, 4-pin L3/R3/Touchpad header, USB-B, RGB-LED, and OLED headers. Distinct from Gen-5 Mini.',
  },
  {
    id: 'part-brook-gen5-mini',
    manufacturer: 'Brook',
    family: 'Gen-5 Series',
    model: 'Brook Gen-5 Mini Fighting Board',
    category: 'encoder',
    evidenceIds: ['ev-brook-gen5-series', 'ev-brook-user-guide', 'ev-brook-setting-tools'],
    unresolved: [
      'No separate Gen-5 Mini mechanical drawing is published; full-size gen-5-layout.png mounting centers and 20-pin header positions do NOT apply.',
      'Requires soldering or an external breakout board; installed height, pad-level pinout, and breakout footprint are unverified without a Mini drawing or physical hardware.',
      MINI_PS5_BLUETOOTH_PREREQUISITE,
      'Platform list reflects vendor claims only (physicalHostTrial: not-tested); macOS, Linux, Ubuntu, Xbox consoles, and specific game titles remain unverified.',
    ],
    branded: true,
    notes:
      'Compact wired fighting board (40.64 × 40.64 mm, 4 g) with solder pads only (no pre-soldered 20-pin header or screw terminal block). Distinct from full-size Gen-5.',
  },
  {
    id: 'part-brook-gen5x',
    manufacturer: 'Brook',
    family: 'Gen-5X Series',
    model: 'Brook Gen-5X Fighting Board',
    category: 'encoder',
    evidenceIds: ['ev-brook-gen5x-series', 'ev-brook-user-guide', 'ev-brook-setting-tools'],
    unresolved: [
      'No Gen-5X-specific mechanical layout drawing is published; do not inherit full-size Gen-5 gen-5-layout.png mounting centers or pin assignments without physical verification.',
      'Installed height over pre-soldered 20-pin header, screw terminal blocks, and USB-B port is unverified in official text tables.',
      'Observed firmware v1.6.2.0 BETA (2025-10) is beta-labeled; verify current firmware and Xbox Series X|S accessory policy before physical host trials.',
      'Platform list reflects vendor claims only (physicalHostTrial: not-tested); PS4 is NOT supported, and macOS, Linux, Ubuntu, and specific game titles remain unverified.',
    ],
    branded: true,
    notes:
      'Full-size wired fighting board (96.01 × 45.01 mm, 33 g) with pre-soldered 20-pin header and screw terminals. Vendor claims PS5, Xbox Series X|S, Switch 2, Switch, and PC (XInput); excludes PS4.',
  },
  {
    id: 'part-brook-gen5x-mini',
    manufacturer: 'Brook',
    family: 'Gen-5X Series',
    model: 'Brook Gen-5X Mini Fighting Board',
    category: 'encoder',
    evidenceIds: ['ev-brook-gen5x-series', 'ev-brook-user-guide', 'ev-brook-setting-tools'],
    unresolved: [
      'No separate Gen-5X Mini mechanical drawing is published; full-size gen-5-layout.png mounting centers and 20-pin header positions do NOT apply.',
      'Requires soldering or an external breakout board; installed height, pad-level pinout, and breakout footprint are unverified without a Gen-5X Mini drawing or physical hardware.',
      MINI_PS5_BLUETOOTH_PREREQUISITE,
      'Observed firmware v1.6.2.0 BETA (2025-10) is beta-labeled; platform list reflects vendor claims only (physicalHostTrial: not-tested), PS4 is NOT supported, and macOS, Linux, Ubuntu, and specific game titles remain unverified.',
    ],
    branded: true,
    notes:
      'Compact wired fighting board (40.64 × 40.64 mm, 4 g) with solder pads only (no pre-soldered 20-pin header or screw terminal block). Vendor claims PS5, Xbox Series X|S, Switch 2, Switch, and PC (XInput); excludes PS4.',
  },
  {
    id: 'part-brook-gen5w',
    manufacturer: 'Brook',
    family: 'Gen-5W Wireless',
    model: 'Brook Gen-5W Wireless Fighting Board',
    category: 'encoder',
    evidenceIds: [
      'ev-brook-gen5w-spec',
      'ev-brook-gen5w-faq',
      'ev-brook-user-guide',
      'ev-brook-setting-tools',
    ],
    unresolved: [
      GEN5W_BATTERY_CONFLICT,
      'Verify physical JST 2.0 mm battery connector polarity before connecting a 3.7 V (≥ 1800 mAh) lithium battery or 18650 holder.',
      'No Gen-5W-specific mechanical layout drawing is published; do not inherit full-size Gen-5 gen-5-layout.png mounting centers, antenna routing, or battery clearances.',
      'Installed height over headers/connectors and whether screw terminal blocks are populated are unverified in official text tables.',
      'Platform list reflects vendor claims only (physicalHostTrial: not-tested) for PS5, PC, and Steam Deck ONLY (no PS4, Xbox Series X|S, Switch, or Switch 2); desktop Linux, Ubuntu, macOS, and specific game titles remain unverified.',
    ],
    branded: true,
    notes:
      'Full-size wireless and wired fighting board (96.01 × 45.01 mm, 33 g) with pre-soldered 20-pin header, 4-pin JST PH, USB-B, JST 2.0 mm battery port, RGB/OLED headers, and antenna connector. Vendor claims PS5, PC, and Steam Deck only.',
  },
  {
    id: 'part-brook-fb-cable',
    manufacturer: 'Brook',
    family: 'Fighting Board Accessories',
    model: 'Brook Fighting Board Cable (20-Pin + 4-Pin)',
    category: 'harness',
    evidenceIds: ['ev-brook-fb-cable-store', 'ev-brook-fb-cable-detail'],
    unresolved: [
      'Checked separately from every Brook PCB; not bundled with any Gen-5, Gen-5X, or Gen-5W board.',
      'Incompatible with .187" (4.8 mm) or .250" (6.35 mm) American microswitches without separate wiring or conversion adapters.',
      'Requires a pre-soldered 2×10 20-pin .100" male header; NOT directly pluggable into bare brook-gen5-mini or brook-gen5x-mini boards without an external breakout board or soldered header.',
      'Individual lead lengths, wire gauge (AWG), and daisy-chain tap spacing require physical verification inside the enclosure.',
    ],
    branded: true,
    notes:
      'Standalone 20-pin + 4-pin wiring harness with 5-pin JST PH lever plug and .110" female quick disconnects for Japanese-style buttons.',
  },
];

export const brookVariants: readonly PartVariant[] = [
  {
    id: 'brook-gen5-full',
    partId: 'part-brook-gen5',
    label: 'Brook Gen-5 Fighting Board (Full-Size, 20-Pin + Screw Terminals)',
    revision: 'firmware v1.3.0.0 / v1.3.1.0 note',
    mpn: 'ZPM0054',
    switchIncluded: 'not-applicable',
    terminals: ['20-pin-header', 'screw-terminal', '4-pin-jst-ph', 'usb-b'],
    mountingHoleMm: null,
    mountingNote:
      '96.01 × 45.01 mm full-size PCB (33 g). Verify mounting centers against gen-5-layout.png and actual PCB; never infer drill or screw size from PCB hole diameter.',
    dimensionsMm: { width: 96.01, depth: 45.01, height: null },
    evidenceIds: [
      'ev-brook-gen5-series',
      'ev-brook-gen5-layout',
      GEN5_PINOUT,
      'ev-brook-user-guide',
      'ev-brook-setting-tools',
    ],
    unresolved: [
      'Installed height over headers, screw terminals, and USB-B plug bend clearance is unverified in official text tables.',
      'Physical host trials not performed (physicalHostTrial: not-tested); macOS, Linux, Ubuntu, Xbox, and specific games remain unverified.',
      'Wiring harness and USB-B cable are sold separately (box contains board ×1 and sticker ×1 only).',
    ],
    machiningHold:
      'Layout image gen-5-layout.png is evidence for brook-gen5-full only and is not a qualified drilling template; confirm mounting centers, standoff fasteners, and plug clearances on physical hardware.',
  },
  {
    id: 'brook-gen5-mini',
    partId: 'part-brook-gen5-mini',
    label: 'Brook Gen-5 Mini Fighting Board (Solder Pads Only)',
    revision: 'firmware v1.3.0.0 / v1.3.1.0 note',
    switchIncluded: 'not-applicable',
    terminals: ['solder-pad'],
    mountingHoleMm: null,
    mountingNote:
      '40.64 × 40.64 mm compact PCB (4 g). Solder pads only — requires soldering or an external breakout board; full-size gen-5-layout.png mounting centers and 20-pin header positions do NOT apply.',
    dimensionsMm: { width: 40.64, depth: 40.64, height: null },
    evidenceIds: ['ev-brook-gen5-series', 'ev-brook-user-guide', 'ev-brook-setting-tools'],
    unresolved: [
      'No separate Mini mechanical layout drawing is published; installed height, pad-level pinout, and external breakout dimensions remain unverified.',
      MINI_PS5_BLUETOOTH_PREREQUISITE,
      'Physical host trials not performed (physicalHostTrial: not-tested); macOS, Linux, Ubuntu, Xbox, and specific games remain unverified.',
      'Not directly pluggable with 20-pin Fighting Board Cable without soldering or a compatible breakout board.',
    ],
    machiningHold:
      'No Mini layout drawing is published; never inherit full-size gen-5-layout.png mounting centers or cutouts. Measure actual Mini board and breakout before fabricating mounts.',
  },
  {
    id: 'brook-gen5x-full',
    partId: 'part-brook-gen5x',
    label: 'Brook Gen-5X Fighting Board (Full-Size, 20-Pin + Screw Terminals)',
    revision: 'firmware v1.6.2.0 BETA (2025-10) note',
    switchIncluded: 'not-applicable',
    terminals: ['20-pin-header', 'screw-terminal', '4-pin-jst-ph', 'usb-b'],
    mountingHoleMm: null,
    mountingNote:
      '96.01 × 45.01 mm full-size PCB (33 g). No Gen-5X-specific layout drawing published; verify physical mounting centers and hole clearances on actual Gen-5X hardware without inheriting Gen-5 drawing.',
    dimensionsMm: { width: 96.01, depth: 45.01, height: null },
    evidenceIds: ['ev-brook-gen5x-series', 'ev-brook-user-guide', 'ev-brook-setting-tools'],
    unresolved: [
      'Installed height over headers, screw terminals, and USB-B plug bend clearance is unverified in official text tables.',
      'No Gen-5X-specific mechanical layout drawing is published; do not inherit full-size gen-5-layout.png mounting centers or pin assignments.',
      'Observed firmware v1.6.2.0 BETA (2025-10) is beta-labeled; PS4 is NOT supported, and physical host trials are not performed (physicalHostTrial: not-tested).',
      'Wiring harness and USB-B cable are sold separately.',
    ],
    machiningHold:
      'No Gen-5X-specific layout drawing is published; verify physical PCB mounting centers, fastener fit, and USB-B plug clearance before fabricating mounts.',
  },
  {
    id: 'brook-gen5x-mini',
    partId: 'part-brook-gen5x-mini',
    label: 'Brook Gen-5X Mini Fighting Board (Solder Pads Only)',
    revision: 'firmware v1.6.2.0 BETA (2025-10) note',
    switchIncluded: 'not-applicable',
    terminals: ['solder-pad'],
    mountingHoleMm: null,
    mountingNote:
      '40.64 × 40.64 mm compact PCB (4 g). Solder pads only — requires soldering or an external breakout board; full-size gen-5-layout.png mounting centers and 20-pin header positions do NOT apply.',
    dimensionsMm: { width: 40.64, depth: 40.64, height: null },
    evidenceIds: ['ev-brook-gen5x-series', 'ev-brook-user-guide', 'ev-brook-setting-tools'],
    unresolved: [
      'No separate Gen-5X Mini mechanical layout drawing is published; installed height, pad-level pinout, and external breakout dimensions remain unverified.',
      MINI_PS5_BLUETOOTH_PREREQUISITE,
      'Observed firmware v1.6.2.0 BETA (2025-10) is beta-labeled; PS4 is NOT supported, and physical host trials are not performed (physicalHostTrial: not-tested).',
      'Not directly pluggable with 20-pin Fighting Board Cable without soldering or a compatible breakout board.',
    ],
    machiningHold:
      'No Gen-5X Mini layout drawing is published; never inherit full-size gen-5-layout.png mounting centers or cutouts. Measure actual Mini board and breakout before fabricating mounts.',
  },
  {
    id: 'brook-gen5w-full',
    partId: 'part-brook-gen5w',
    label: 'Brook Gen-5W Wireless Fighting Board (Full-Size, Wired + Wireless)',
    revision: 'firmware V14 (2026-01) note',
    switchIncluded: 'not-applicable',
    terminals: ['20-pin-header', '4-pin-jst-ph', 'usb-b', 'jst-2mm-battery'],
    mountingHoleMm: null,
    mountingNote:
      '96.01 × 45.01 mm full-size PCB (33 g). No Gen-5W-specific layout drawing published; verify mounting centers, wireless antenna routing, and JST 2.0 mm battery bay/polarity on actual Gen-5W hardware.',
    dimensionsMm: { width: 96.01, depth: 45.01, height: null },
    evidenceIds: [
      'ev-brook-gen5w-spec',
      'ev-brook-gen5w-faq',
      'ev-brook-user-guide',
      'ev-brook-setting-tools',
    ],
    unresolved: [
      GEN5W_BATTERY_CONFLICT,
      'Check JST 2.0 mm battery connector polarity before installing a 3.7 V (≥ 1800 mAh) lithium battery or 18650 holder.',
      'Installed height over headers/connectors and whether screw terminal blocks are populated are unverified in official text tables.',
      'No Gen-5W-specific layout drawing is published; do not inherit gen-5-layout.png.',
      'Vendor claims PS5, PC, and Steam Deck ONLY (no PS4, Xbox Series X|S, Switch, or Switch 2); physical host trials not performed (physicalHostTrial: not-tested).',
    ],
    conflicts: [GEN5W_BATTERY_CONFLICT],
    machiningHold:
      'No Gen-5W-specific layout drawing is published; verify physical PCB mounting centers, wireless antenna clearance, and lithium battery compartment fit before fabricating mounts.',
  },
  {
    id: 'brook-fighting-board-cable',
    partId: 'part-brook-fb-cable',
    label: 'Brook Fighting Board Cable (20-Pin .100" + 5-Pin Lever + 4-Pin L3/R3/TP, .110" QDs)',
    switchIncluded: 'not-applicable',
    terminals: ['20-pin-header', '5-pin-jst-ph', '4-pin-jst-ph', '.110-quick-disconnect'],
    dimensionsMm: null,
    leadBreakdown: [
      {
        label: '20-pin .100" (2.54 mm) female fighting board header plug',
        terminal: '20-pin-header',
        count: 1,
        role: 'adapter',
      },
      {
        label: '5-pin JST PH lever connector (Sanwa JLF-style 5-pin)',
        terminal: '5-pin-jst-ph',
        count: 1,
        role: 'lever',
      },
      {
        label: 'Action button signal leads (.110" / 2.8 mm female quick disconnect)',
        terminal: '.110-quick-disconnect',
        count: 8,
        role: 'signal',
      },
      {
        label: 'Option button signal leads (.110" / 2.8 mm female quick disconnect)',
        terminal: '.110-quick-disconnect',
        count: 3,
        role: 'aux',
      },
      {
        label: 'Action and option button ground daisy chains (.110" quick disconnect)',
        terminal: '.110-quick-disconnect',
        count: 2,
        role: 'ground',
      },
      {
        label: '4-pin JST PH L3/R3/Touchpad header plug',
        terminal: '4-pin-jst-ph',
        count: 1,
        role: 'aux',
      },
      {
        label: 'L3/R3/Touchpad signal leads (.110" quick disconnect)',
        terminal: '.110-quick-disconnect',
        count: 3,
        role: 'aux',
      },
      {
        label: 'L3/R3/Touchpad ground daisy chain (.110" quick disconnect)',
        terminal: '.110-quick-disconnect',
        count: 1,
        role: 'ground',
      },
    ],
    evidenceIds: ['ev-brook-fb-cable-store', 'ev-brook-fb-cable-detail'],
    unresolved: [
      'Checked separately from every Brook PCB; not bundled with any Gen-5, Gen-5X, or Gen-5W fighting board.',
      'Uses .110" (2.8 mm) quick disconnects; incompatible with .187" (4.8 mm) or .250" (6.35 mm) American switches without separate wiring or conversion adapters.',
      'Requires a pre-soldered 2×10 20-pin .100" male header; NOT directly pluggable into bare brook-gen5-mini or brook-gen5x-mini boards without an external breakout board or soldered header.',
      'Individual lead lengths, wire gauge (AWG), and daisy-chain tap spacing require physical verification inside your enclosure.',
    ],
  },
];

const FULL_SIZE_WIRED_CONNECTORS: readonly BrookConnectorSpec[] = [
  {
    id: 'j-20pin',
    label: '2×10 20-Pin Fighting Board Header',
    kind: '20-pin-header',
    installed: 'pre-soldered',
    pitchMm: 2.54,
    notes:
      'Pre-soldered 2.54 mm (.100") male pin header compatible with standard 20-pin harnesses.',
  },
  {
    id: 'j-screw-terminals',
    label: 'Solderless Screw Terminal Blocks',
    kind: 'screw-terminal',
    installed: 'pre-soldered',
    notes: 'Pre-installed solderless screw terminal blocks for discrete button/lever wires.',
  },
  {
    id: 'j-4pin-aux',
    label: '4-Pin L3/R3/Touchpad Header',
    kind: '4-pin-jst-ph',
    installed: 'pre-soldered',
    pitchMm: 2.0,
    notes: '4-pin JST PH header for L3, R3, Touchpad, and ground leads.',
  },
  {
    id: 'j-usb-b',
    label: 'USB-B Host Port',
    kind: 'usb-b',
    installed: 'pre-soldered',
    notes: 'Full-size USB Type-B receptacle for wired host connection or panel passthrough cable.',
  },
  {
    id: 'j-rgb-led',
    label: 'WS2812B Daisy-Chain RGB-LED Header',
    kind: 'rgb-ws2812b-header',
    installed: 'pre-soldered',
    notes:
      'Optional WS2812B addressable RGB-LED daisy-chain header (LED accessories sold separately).',
  },
  {
    id: 'j-oled',
    label: 'OLED Display Header',
    kind: 'oled-header',
    installed: 'pre-soldered',
    notes: 'Optional status OLED display header (OLED module sold separately).',
  },
];

const MINI_SOLDER_PAD_CONNECTORS: readonly BrookConnectorSpec[] = [
  {
    id: 'pads-main',
    label: 'Unpopulated Solder Pads (Breakout / Soldering Required)',
    kind: 'solder-pad',
    installed: 'solder-pads-only',
    notes:
      'Bare 40.64 × 40.64 mm PCB with solder pads only; no pre-soldered 20-pin header and no screw terminal blocks. Requires direct soldering or an external breakout board.',
  },
];

const GEN5_COMMON_FEATURES: readonly string[] = [
  '4 SOCD modes (UP Priority, CAPCOM/Neutral, Last Priority, BYPASS)',
  'LS / DPAD / RS stick emulation mode switch',
  'Touchpad emulation',
  'Turbo mode (5 / 10 / 15 / 20 / 25 Hz)',
  'Tournament Lock',
  'Brook Fighting Board Center PC/macOS configuration software',
];

export const brookBoardSpecs: Readonly<Record<BrookBoardVariantId, BrookBoardSpec>> = {
  'brook-gen5-full': {
    variantId: 'brook-gen5-full',
    partId: 'part-brook-gen5',
    model: 'Brook Gen-5 Fighting Board',
    formFactor: 'full-size',
    mpn: 'ZPM0054',
    officialProductUrl: URL_GEN5_SERIES,
    layoutDrawingUrl: URL_GEN5_LAYOUT,
    dimensionsMm: { width: 96.01, depth: 45.01, height: null },
    weightGrams: 33,
    mountingEvidence: {
      layoutDrawingEvidenceId: 'ev-brook-gen5-layout',
      mountingCentersVerified: false,
      fastenerSizeDerivedFromPcbHole: false,
      note: 'gen-5-layout.png is evidence for full-size brook-gen5-full ONLY. Verify mounting centers and standoff hardware on physical PCB; never infer drill or screw size from PCB hole diameter.',
    },
    connectionMode: 'wired',
    wireless: false,
    hasPreSoldered20Pin: true,
    hasScrewTerminals: true,
    breakoutOrSolderingRequired: false,
    ps5BluetoothOffOrModuleRequired: false,
    connectors: FULL_SIZE_WIRED_CONNECTORS,
    optionalAccessories: {
      rgbLed: 'documented-header',
      oledDisplay: 'documented-header',
      fightingBoardCable: 'direct-20pin-compatible',
    },
    platforms: [
      {
        platformId: 'ps5',
        label: 'PS5',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'PS5 wired USB controller mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [PS5_USB_COMMUNICATION_NOTE],
      },
      {
        platformId: 'ps4',
        label: 'PS4',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'PS4 wired controller mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
      {
        platformId: 'switch-2',
        label: 'Switch 2',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Nintendo Switch 2 wired USB mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: ['Confirm latest Gen-5 firmware before Switch 2 host testing.'],
      },
      {
        platformId: 'switch',
        label: 'Switch',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Nintendo Switch wired USB mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
      {
        platformId: 'pc',
        label: 'PC (XInput)',
        vendorClaim: 'claimed-supported',
        documentedInputMode:
          'PC XInput wired mode (vendor-claimed; alternate HID modes unverified)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
    ],
    excludedPlatforms: ['xbox-series-xs', 'steam-deck'],
    physicalHostTrial: 'not-tested',
    unverifiedHostsAndSoftware: [
      'macOS, Linux, and Ubuntu gameplay host support (not listed in Brook console table; unverified).',
      'Xbox Series X|S and Xbox One consoles (not claimed on Gen-5; use Gen-5X for vendor-claimed Xbox Series X|S).',
      'Steam Deck (not listed in Gen-5 vendor console table; unverified).',
      'Specific game titles, legacy arcade-stick game modes, and tournament firmware rules (unverified without physical host trials).',
    ],
    setupPrerequisites: [
      PS5_USB_COMMUNICATION_NOTE,
      UPDATER_HOST_REQUIREMENT,
      'Source a 20-pin harness (such as Brook Fighting Board Cable for .110" buttons) or discrete screw-terminal leads and a USB-B cable separately.',
    ],
    firmwareNote: {
      observedVersions: ['v1.3.0.0 (2026-05)', 'v1.3.1.0'],
      updaterHostRequirement: UPDATER_HOST_REQUIREMENT,
      downloadUrl: URL_SETTING_TOOLS,
      userGuideUrl: URL_USER_GUIDE,
    },
    boxContents: ['Gen-5 Fighting Board ×1', 'Brook Inside sticker ×1'],
    wiringHarnessIncluded: false,
    usbCableIncluded: false,
    documentedFeatures: GEN5_COMMON_FEATURES,
    evidenceIds: [
      'ev-brook-gen5-series',
      'ev-brook-gen5-layout',
      GEN5_PINOUT,
      'ev-brook-user-guide',
      'ev-brook-setting-tools',
    ],
    conflicts: [],
    missingEvidence: [
      'Installed board height over pre-soldered 20-pin header, screw terminals, and USB-B connector (height: null).',
      'Physical verification of gen-5-layout.png mounting centers and standoff fastener selection.',
      'Confirm the board revision and continuity on physical hardware.',
      'Physical host trials across claimed consoles, PC, and unverified operating systems/games.',
    ],
  },
  'brook-gen5-mini': {
    variantId: 'brook-gen5-mini',
    partId: 'part-brook-gen5-mini',
    model: 'Brook Gen-5 Mini Fighting Board',
    formFactor: 'mini',
    officialProductUrl: URL_GEN5_SERIES,
    layoutDrawingUrl: null,
    dimensionsMm: { width: 40.64, depth: 40.64, height: null },
    weightGrams: 4,
    mountingEvidence: {
      layoutDrawingEvidenceId: null,
      mountingCentersVerified: false,
      fastenerSizeDerivedFromPcbHole: false,
      note: 'No Mini layout drawing is published. Full-size gen-5-layout.png mounting centers and 20-pin header positions do NOT apply to Gen-5 Mini; never infer drill or screw size from PCB hole diameter.',
    },
    connectionMode: 'wired',
    wireless: false,
    hasPreSoldered20Pin: false,
    hasScrewTerminals: false,
    breakoutOrSolderingRequired: true,
    ps5BluetoothOffOrModuleRequired: true,
    connectors: MINI_SOLDER_PAD_CONNECTORS,
    optionalAccessories: {
      rgbLed: 'solder-pads-or-breakout-unverified',
      oledDisplay: 'solder-pads-or-breakout-unverified',
      fightingBoardCable: 'requires-breakout-or-header-soldering',
      bluetoothModuleNote:
        'Optional external Bluetooth module avoids having to disable PS5 Bluetooth during wired PS5 use.',
    },
    platforms: [
      {
        platformId: 'ps5',
        label: 'PS5',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'PS5 wired USB controller mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [MINI_PS5_BLUETOOTH_PREREQUISITE, PS5_USB_COMMUNICATION_NOTE],
      },
      {
        platformId: 'ps4',
        label: 'PS4',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'PS4 wired controller mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
      {
        platformId: 'switch-2',
        label: 'Switch 2',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Nintendo Switch 2 wired USB mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: ['Confirm latest Gen-5 series firmware before Switch 2 host testing.'],
      },
      {
        platformId: 'switch',
        label: 'Switch',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Nintendo Switch wired USB mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
      {
        platformId: 'pc',
        label: 'PC (XInput)',
        vendorClaim: 'claimed-supported',
        documentedInputMode:
          'PC XInput wired mode (vendor-claimed; alternate HID modes unverified)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
    ],
    excludedPlatforms: ['xbox-series-xs', 'steam-deck'],
    physicalHostTrial: 'not-tested',
    unverifiedHostsAndSoftware: [
      'macOS, Linux, and Ubuntu gameplay host support (not listed in Brook console table; unverified).',
      'Xbox Series X|S and Xbox One consoles (not claimed on Gen-5 Mini).',
      'Steam Deck (not listed in Gen-5 Mini vendor console table; unverified).',
      'Specific game titles, legacy arcade-stick game modes, and tournament firmware rules (unverified without physical host trials).',
    ],
    setupPrerequisites: [
      MINI_PS5_BLUETOOTH_PREREQUISITE,
      'Requires direct soldering or an external breakout board (bare 40.64 × 40.64 mm PCB has solder pads only; no pre-soldered 20-pin header or screw terminal block).',
      PS5_USB_COMMUNICATION_NOTE,
      UPDATER_HOST_REQUIREMENT,
    ],
    firmwareNote: {
      observedVersions: ['v1.3.0.0 (2026-05)', 'v1.3.1.0'],
      updaterHostRequirement: UPDATER_HOST_REQUIREMENT,
      downloadUrl: URL_SETTING_TOOLS,
      userGuideUrl: URL_USER_GUIDE,
    },
    boxContents: ['Gen-5 Mini Fighting Board ×1'],
    wiringHarnessIncluded: false,
    usbCableIncluded: false,
    documentedFeatures: GEN5_COMMON_FEATURES,
    evidenceIds: ['ev-brook-gen5-series', 'ev-brook-user-guide', 'ev-brook-setting-tools'],
    conflicts: [],
    missingEvidence: [
      'Mini-specific mechanical layout drawing, mounting centers, and installed height (height: null; full-size gen-5-layout.png does NOT apply).',
      'Mini solder-pad pinout table, RGB/OLED breakout header support, and external breakout board envelope.',
      'Physical host trials across claimed consoles, PS5 Bluetooth-off/module workflow, and unverified operating systems/games.',
    ],
  },
  'brook-gen5x-full': {
    variantId: 'brook-gen5x-full',
    partId: 'part-brook-gen5x',
    model: 'Brook Gen-5X Fighting Board',
    formFactor: 'full-size',
    officialProductUrl: URL_GEN5X_SERIES,
    layoutDrawingUrl: null,
    dimensionsMm: { width: 96.01, depth: 45.01, height: null },
    weightGrams: 33,
    mountingEvidence: {
      layoutDrawingEvidenceId: null,
      mountingCentersVerified: false,
      fastenerSizeDerivedFromPcbHole: false,
      note: 'No Gen-5X-specific layout drawing is published. Never inherit full-size Gen-5 gen-5-layout.png mounting centers without physical verification, and never infer drill or screw size from PCB hole diameter.',
    },
    connectionMode: 'wired',
    wireless: false,
    hasPreSoldered20Pin: true,
    hasScrewTerminals: true,
    breakoutOrSolderingRequired: false,
    ps5BluetoothOffOrModuleRequired: false,
    connectors: FULL_SIZE_WIRED_CONNECTORS,
    optionalAccessories: {
      rgbLed: 'documented-header',
      oledDisplay: 'documented-header',
      fightingBoardCable: 'direct-20pin-compatible',
    },
    platforms: [
      {
        platformId: 'ps5',
        label: 'PS5',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'PS5 wired USB controller mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [PS5_USB_COMMUNICATION_NOTE],
      },
      {
        platformId: 'xbox-series-xs',
        label: 'Xbox Series X|S',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Xbox Series X|S wired USB controller mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [
          'Verify current Gen-5X firmware (observed v1.6.2.0 BETA) and current Xbox console accessory policy before host testing.',
        ],
      },
      {
        platformId: 'switch-2',
        label: 'Switch 2',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Nintendo Switch 2 wired USB mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: ['Confirm latest Gen-5X firmware before Switch 2 host testing.'],
      },
      {
        platformId: 'switch',
        label: 'Switch',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Nintendo Switch wired USB mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
      {
        platformId: 'pc',
        label: 'PC (XInput)',
        vendorClaim: 'claimed-supported',
        documentedInputMode:
          'PC XInput wired mode (vendor-claimed; alternate HID modes unverified)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
    ],
    excludedPlatforms: ['ps4', 'steam-deck'],
    physicalHostTrial: 'not-tested',
    unverifiedHostsAndSoftware: [
      'PS4 consoles (explicitly excluded on Gen-5X; do NOT inherit PS4 support from Gen-5).',
      'macOS, Linux, and Ubuntu gameplay host support (not listed in Brook console table; unverified).',
      'Steam Deck (not listed in Gen-5X vendor console table; unverified).',
      'Specific game titles, legacy arcade-stick modes, and tournament firmware rules (unverified without physical host trials).',
    ],
    setupPrerequisites: [
      PS5_USB_COMMUNICATION_NOTE,
      UPDATER_HOST_REQUIREMENT,
      'Check Brook Setting Tools for stable firmware superseding observed v1.6.2.0 BETA (2025-10).',
      'Source a 20-pin harness or discrete screw-terminal leads and a USB-B cable separately.',
    ],
    firmwareNote: {
      observedVersions: ['v1.6.2.0 BETA (2025-10)'],
      updaterHostRequirement: UPDATER_HOST_REQUIREMENT,
      downloadUrl: URL_SETTING_TOOLS,
      userGuideUrl: URL_USER_GUIDE,
    },
    boxContents: ['Gen-5X Fighting Board ×1', 'Brook Inside sticker ×1'],
    wiringHarnessIncluded: false,
    usbCableIncluded: false,
    documentedFeatures: GEN5_COMMON_FEATURES,
    evidenceIds: ['ev-brook-gen5x-series', 'ev-brook-user-guide', 'ev-brook-setting-tools'],
    conflicts: [],
    missingEvidence: [
      'Gen-5X-specific mechanical layout drawing, mounting centers, and installed height (height: null; gen-5-layout.png belongs to Gen-5 only).',
      'Pin-by-pin electrical verification for Campaign 3 auto-wiring.',
      'Stable non-beta firmware status beyond v1.6.2.0 BETA (2025-10).',
      'Physical host trials across claimed consoles, PC, and unverified operating systems/games.',
    ],
  },
  'brook-gen5x-mini': {
    variantId: 'brook-gen5x-mini',
    partId: 'part-brook-gen5x-mini',
    model: 'Brook Gen-5X Mini Fighting Board',
    formFactor: 'mini',
    officialProductUrl: URL_GEN5X_SERIES,
    layoutDrawingUrl: null,
    dimensionsMm: { width: 40.64, depth: 40.64, height: null },
    weightGrams: 4,
    mountingEvidence: {
      layoutDrawingEvidenceId: null,
      mountingCentersVerified: false,
      fastenerSizeDerivedFromPcbHole: false,
      note: 'No Gen-5X Mini layout drawing is published. Full-size gen-5-layout.png mounting centers and 20-pin header positions do NOT apply; never infer drill or screw size from PCB hole diameter.',
    },
    connectionMode: 'wired',
    wireless: false,
    hasPreSoldered20Pin: false,
    hasScrewTerminals: false,
    breakoutOrSolderingRequired: true,
    ps5BluetoothOffOrModuleRequired: true,
    connectors: MINI_SOLDER_PAD_CONNECTORS,
    optionalAccessories: {
      rgbLed: 'solder-pads-or-breakout-unverified',
      oledDisplay: 'solder-pads-or-breakout-unverified',
      fightingBoardCable: 'requires-breakout-or-header-soldering',
      bluetoothModuleNote:
        'Optional external Bluetooth module avoids having to disable PS5 Bluetooth during wired PS5 use.',
    },
    platforms: [
      {
        platformId: 'ps5',
        label: 'PS5',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'PS5 wired USB controller mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [MINI_PS5_BLUETOOTH_PREREQUISITE, PS5_USB_COMMUNICATION_NOTE],
      },
      {
        platformId: 'xbox-series-xs',
        label: 'Xbox Series X|S',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Xbox Series X|S wired USB controller mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [
          'Verify current Gen-5X firmware (observed v1.6.2.0 BETA) and current Xbox console accessory policy before host testing.',
        ],
      },
      {
        platformId: 'switch-2',
        label: 'Switch 2',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Nintendo Switch 2 wired USB mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: ['Confirm latest Gen-5X series firmware before Switch 2 host testing.'],
      },
      {
        platformId: 'switch',
        label: 'Switch',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Nintendo Switch wired USB mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
      {
        platformId: 'pc',
        label: 'PC (XInput)',
        vendorClaim: 'claimed-supported',
        documentedInputMode:
          'PC XInput wired mode (vendor-claimed; alternate HID modes unverified)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
    ],
    excludedPlatforms: ['ps4', 'steam-deck'],
    physicalHostTrial: 'not-tested',
    unverifiedHostsAndSoftware: [
      'PS4 consoles (explicitly excluded on Gen-5X Mini; do NOT inherit PS4 support from Gen-5).',
      'macOS, Linux, and Ubuntu gameplay host support (not listed in Brook console table; unverified).',
      'Steam Deck (not listed in Gen-5X Mini vendor console table; unverified).',
      'Specific game titles, legacy arcade-stick modes, and tournament firmware rules (unverified without physical host trials).',
    ],
    setupPrerequisites: [
      MINI_PS5_BLUETOOTH_PREREQUISITE,
      'Requires direct soldering or an external breakout board (bare 40.64 × 40.64 mm PCB has solder pads only; no pre-soldered 20-pin header or screw terminal block).',
      PS5_USB_COMMUNICATION_NOTE,
      UPDATER_HOST_REQUIREMENT,
      'Check Brook Setting Tools for stable firmware superseding observed v1.6.2.0 BETA (2025-10).',
    ],
    firmwareNote: {
      observedVersions: ['v1.6.2.0 BETA (2025-10)'],
      updaterHostRequirement: UPDATER_HOST_REQUIREMENT,
      downloadUrl: URL_SETTING_TOOLS,
      userGuideUrl: URL_USER_GUIDE,
    },
    boxContents: ['Gen-5X Mini Fighting Board ×1'],
    wiringHarnessIncluded: false,
    usbCableIncluded: false,
    documentedFeatures: GEN5_COMMON_FEATURES,
    evidenceIds: ['ev-brook-gen5x-series', 'ev-brook-user-guide', 'ev-brook-setting-tools'],
    conflicts: [],
    missingEvidence: [
      'Gen-5X Mini mechanical layout drawing, mounting centers, and installed height (height: null; full-size gen-5-layout.png does NOT apply).',
      'Mini solder-pad pinout table, RGB/OLED breakout header support, and external breakout board envelope.',
      'Stable non-beta firmware status beyond v1.6.2.0 BETA (2025-10).',
      'Physical host trials across claimed consoles, PS5 Bluetooth-off/module workflow, and unverified operating systems/games.',
    ],
  },
  'brook-gen5w-full': {
    variantId: 'brook-gen5w-full',
    partId: 'part-brook-gen5w',
    model: 'Brook Gen-5W Wireless Fighting Board',
    formFactor: 'full-size',
    officialProductUrl: URL_GEN5W,
    layoutDrawingUrl: null,
    dimensionsMm: { width: 96.01, depth: 45.01, height: null },
    weightGrams: 33,
    mountingEvidence: {
      layoutDrawingEvidenceId: null,
      mountingCentersVerified: false,
      fastenerSizeDerivedFromPcbHole: false,
      note: 'No Gen-5W-specific layout drawing is published. Never inherit full-size Gen-5 gen-5-layout.png mounting centers, antenna routing, or battery clearances, and never infer drill or screw size from PCB hole diameter.',
    },
    connectionMode: 'wireless-and-wired',
    wireless: true,
    wirelessDetails: {
      wiredLatencyClaimMs: 1.4,
      wirelessRangeRecommendedM: [5, 8],
      wirelessRangeMaxM: 10,
      batteryRequirement:
        '3.7 V (≥ 1800 mAh) rechargeable lithium battery with JST 2.0 mm connector (verify connector polarity) or 18650 rechargeable battery holder per Brook FAQ.',
      antennaIncludedInSpecTable: true,
    },
    hasPreSoldered20Pin: true,
    hasScrewTerminals: 'unknown',
    breakoutOrSolderingRequired: false,
    ps5BluetoothOffOrModuleRequired: false,
    connectors: [
      {
        id: 'j-20pin',
        label: '2×10 20-Pin Fighting Board Header',
        kind: '20-pin-header',
        installed: 'pre-soldered',
        pitchMm: 2.54,
        notes:
          'Pre-soldered 2.54 mm (.100") male pin header compatible with standard 20-pin harnesses.',
      },
      {
        id: 'j-screw-terminals',
        label: 'Screw Terminal Blocks (Presence Unconfirmed)',
        kind: 'screw-terminal',
        installed: 'unverified',
        notes:
          'Official Gen-5W documentation does not confirm whether screw terminal blocks are fitted; verify physically before planning discrete screw-terminal wiring.',
      },
      {
        id: 'j-4pin-aux',
        label: '4-Pin L3/R3/Touchpad Header',
        kind: '4-pin-jst-ph',
        installed: 'pre-soldered',
        pitchMm: 2.0,
        notes: '4-pin JST PH header for L3, R3, Touchpad, and ground leads.',
      },
      {
        id: 'j-usb-b',
        label: 'USB-B Host / Charging Port',
        kind: 'usb-b',
        installed: 'pre-soldered',
        notes: 'USB Type-B receptacle for wired play (1.4 ms vendor latency claim) and USB power.',
      },
      {
        id: 'j-battery',
        label: 'JST 2.0 mm Lithium Battery Connector',
        kind: 'jst-2mm-battery',
        installed: 'pre-soldered',
        pitchMm: 2.0,
        notes:
          '3.7 V (≥ 1800 mAh) lithium battery input per Brook FAQ; check polarity before plugging in. Battery inclusion is conflicted between hero copy and spec table.',
      },
      {
        id: 'j-antenna',
        label: 'Wireless Antenna Connector',
        kind: 'wireless-antenna',
        installed: 'pre-soldered',
        notes:
          'Mates with Antenna Set ×1 listed in Specifications "Include" table (5–8 m rec / 10 m max range).',
      },
      {
        id: 'j-rgb-led',
        label: 'WS2812B Daisy-Chain RGB-LED Header',
        kind: 'rgb-ws2812b-header',
        installed: 'pre-soldered',
        notes: 'Optional WS2812B RGB-LED header (LED accessories sold separately).',
      },
      {
        id: 'j-oled',
        label: 'OLED Display Header',
        kind: 'oled-header',
        installed: 'pre-soldered',
        notes: 'Optional status OLED display header (OLED module sold separately).',
      },
    ],
    optionalAccessories: {
      rgbLed: 'documented-header',
      oledDisplay: 'documented-header',
      fightingBoardCable: 'direct-20pin-compatible',
      wirelessBatteryNote:
        '3.7 V (≥ 1800 mAh) lithium battery with JST 2.0 mm connector (verify polarity) or 18650 holder required for wireless operation; verify whether battery is shipped due to official page conflict.',
      wirelessAntennaNote: 'Antenna Set ×1 is listed in the Specifications "Include" table.',
    },
    platforms: [
      {
        platformId: 'ps5',
        label: 'PS5',
        vendorClaim: 'claimed-supported',
        documentedInputMode:
          'PS5 wireless or wired USB controller mode (vendor-claimed; 1.4 ms wired claim)',
        physicalHostTrial: 'not-tested',
        setupConditions: [
          'Install compatible 3.7 V (≥ 1800 mAh) lithium battery (verify JST 2.0 mm polarity) and Antenna Set for wireless play.',
          PS5_USB_COMMUNICATION_NOTE,
        ],
      },
      {
        platformId: 'pc',
        label: 'PC',
        vendorClaim: 'claimed-supported',
        documentedInputMode:
          'PC wired or wireless controller mode (vendor-claimed; exact default HID/XInput profile requires physical verification)',
        physicalHostTrial: 'not-tested',
        setupConditions: [],
      },
      {
        platformId: 'steam-deck',
        label: 'Steam Deck',
        vendorClaim: 'claimed-supported',
        documentedInputMode: 'Steam Deck wireless or wired mode (vendor-claimed)',
        physicalHostTrial: 'not-tested',
        setupConditions: [
          'Install compatible 3.7 V (≥ 1800 mAh) lithium battery and Antenna Set for wireless operation.',
        ],
      },
    ],
    excludedPlatforms: ['ps4', 'xbox-series-xs', 'switch-2', 'switch'],
    physicalHostTrial: 'not-tested',
    unverifiedHostsAndSoftware: [
      'PS4, Xbox Series X|S, Switch, and Switch 2 consoles (NOT listed on Gen-5W; do NOT inherit console lists from Gen-5 or Gen-5X).',
      'Desktop Linux, Ubuntu, and macOS host support (Steam Deck claim does not verify general desktop Linux distributions or macOS).',
      'Specific game titles, wireless interference environments, and tournament wireless policies (unverified without physical host trials).',
    ],
    setupPrerequisites: [
      'Resolve battery supply before assembly: official hero copy and specifications table conflict on whether a rechargeable lithium battery is included; Brook FAQ specifies a 3.7 V (≥ 1800 mAh) lithium battery with JST 2.0 mm connector (check polarity!) or 18650 holder.',
      'Install the Antenna Set listed in Specifications before wireless use.',
      PS5_USB_COMMUNICATION_NOTE,
      UPDATER_HOST_REQUIREMENT,
      'Source a 20-pin harness and USB-B cable separately.',
    ],
    firmwareNote: {
      observedVersions: ['V14 (2026-01)'],
      updaterHostRequirement: UPDATER_HOST_REQUIREMENT,
      downloadUrl: URL_SETTING_TOOLS,
      userGuideUrl: URL_USER_GUIDE,
    },
    boxContents: ['Gen-5W Fighting Board ×1', 'Brook Inside sticker ×1', 'Antenna Set ×1'],
    wiringHarnessIncluded: false,
    usbCableIncluded: false,
    documentedFeatures: [
      'Dual wireless and wired operating modes (1.4 ms wired latency claim; 5–8 m recommended / 10 m max wireless range)',
      'Pre-soldered 20-pin header and 4-pin L3/R3/Touchpad header',
      'JST 2.0 mm 3.7 V lithium battery input and external wireless antenna connector',
      'Optional WS2812B RGB-LED and OLED display headers',
      'SOCD, Turbo, Touchpad emulation, and Tournament Lock controls (verify exact firmware V14 modes physically)',
    ],
    evidenceIds: [
      'ev-brook-gen5w-spec',
      'ev-brook-gen5w-faq',
      'ev-brook-user-guide',
      'ev-brook-setting-tools',
    ],
    conflicts: [GEN5W_BATTERY_CONFLICT],
    missingEvidence: [
      'Resolution of lithium battery box-inclusion conflict on physical receipt.',
      'Gen-5W-specific mechanical layout drawing, mounting centers, antenna lead bend radius, battery bay clearance, and installed height (height: null).',
      'Confirmation of whether screw terminal blocks are fitted on shipping Gen-5W boards.',
      'Pin-by-pin electrical verification and battery safety/charging measurements for Campaign 3.',
      'Physical host trials on PS5, PC, Steam Deck, and unverified operating systems/games.',
    ],
  },
};

export function isBrookBoardVariantId(variantId: string): variantId is BrookBoardVariantId {
  return BROOK_BOARD_VARIANT_IDS.some((id) => id === variantId);
}

export function getBrookBoardSpec(variantId: string): BrookBoardSpec | undefined {
  return isBrookBoardVariantId(variantId) ? brookBoardSpecs[variantId] : undefined;
}

function hasPlatform(spec: BrookBoardSpec, platformId: BrookPlatformId): boolean {
  return spec.platforms.some((entry) => entry.platformId === platformId);
}

// Pure regression invariant checker ensuring mounting data, layout drawings, console claims,
// breakout requirements, wireless conflicts, and standalone cable metadata never leak across models.
export function verifyBrookModelIsolation(
  input: BrookIsolationInput = {
    evidence: brookEvidence,
    parts: brookParts,
    variants: brookVariants,
    boardSpecs: brookBoardSpecs,
  },
): readonly string[] {
  const issues: string[] = [];
  const evidenceById = new Map(input.evidence.map((record) => [record.id, record]));
  const partsById = new Map(input.parts.map((part) => [part.id, part]));
  const variantsById = new Map(input.variants.map((variant) => [variant.id, variant]));

  const layoutEvidenceIds = new Set(
    input.evidence.filter((record) => record.url === URL_GEN5_LAYOUT).map((record) => record.id),
  );
  if (layoutEvidenceIds.size !== 1) {
    issues.push(
      `Expected exactly one evidence record for gen-5-layout.png, found ${layoutEvidenceIds.size}.`,
    );
  }

  const seenPartIds = new Set<string>();
  for (const variantId of BROOK_BOARD_VARIANT_IDS) {
    const spec = input.boardSpecs[variantId];
    const variant = variantsById.get(variantId);
    if (!variant) {
      issues.push(`Missing PartVariant for board "${variantId}".`);
      continue;
    }
    const part = partsById.get(variant.partId);
    if (!part) {
      issues.push(`Missing ManufacturerPart "${variant.partId}" for board "${variantId}".`);
      continue;
    }
    if (part.category !== 'encoder') {
      issues.push(`Board "${variantId}" must belong to an encoder part, found "${part.category}".`);
    }
    if (spec.partId !== variant.partId) {
      issues.push(
        `Board spec "${variantId}" partId mismatch (${spec.partId} vs ${variant.partId}).`,
      );
    }
    if (seenPartIds.has(part.id)) {
      issues.push(`Board part "${part.id}" is shared across multiple Brook models.`);
    }
    seenPartIds.add(part.id);

    // Epistemic & unbundled guarantees across every board.
    if (spec.physicalHostTrial !== 'not-tested') {
      issues.push(`Board "${variantId}" must mark physicalHostTrial as "not-tested".`);
    }
    for (const claim of spec.platforms) {
      if (claim.physicalHostTrial !== 'not-tested') {
        issues.push(
          `Board "${variantId}" platform "${claim.platformId}" must mark physicalHostTrial as "not-tested".`,
        );
      }
    }
    if (spec.unverifiedHostsAndSoftware.length === 0) {
      issues.push(`Board "${variantId}" must explicitly record unverified OSes/games.`);
    }
    if (spec.wiringHarnessIncluded || spec.usbCableIncluded) {
      issues.push(`Board "${variantId}" must not claim bundled wiring harness or USB cable.`);
    }

    // Disjoint claimed vs excluded platform lists.
    const claimedIds = new Set<BrookPlatformId>();
    for (const claim of spec.platforms) {
      if (claimedIds.has(claim.platformId)) {
        issues.push(`Duplicate platform "${claim.platformId}" on board "${variantId}".`);
      }
      claimedIds.add(claim.platformId);
    }
    for (const excluded of spec.excludedPlatforms) {
      if (claimedIds.has(excluded)) {
        issues.push(`Platform "${excluded}" is both claimed and excluded on board "${variantId}".`);
      }
    }

    if (spec.evidenceIds.includes(GEN5_PINOUT) !== (variantId === 'brook-gen5-full')) {
      issues.push(`Unexpected Gen-5 electrical evidence for "${variantId}".`);
    }

    // Layout drawing isolation: gen-5-layout.png belongs to brook-gen5-full ONLY.
    const referencesLayoutEvidence =
      spec.evidenceIds.some((id) => layoutEvidenceIds.has(id)) ||
      variant.evidenceIds.some((id) => layoutEvidenceIds.has(id)) ||
      part.evidenceIds.some((id) => layoutEvidenceIds.has(id)) ||
      (spec.mountingEvidence.layoutDrawingEvidenceId !== null &&
        layoutEvidenceIds.has(spec.mountingEvidence.layoutDrawingEvidenceId));
    if (variantId === 'brook-gen5-full') {
      if (spec.layoutDrawingUrl !== URL_GEN5_LAYOUT || !referencesLayoutEvidence) {
        issues.push('brook-gen5-full must link gen-5-layout.png as its model-specific drawing.');
      }
    } else if (spec.layoutDrawingUrl !== null || referencesLayoutEvidence) {
      issues.push(
        `Full-size Gen-5 layout drawing leaked onto non-Gen-5-full model "${variantId}".`,
      );
    }

    // Dimensions parity with PartVariant.
    const dims = variant.dimensionsMm;
    if (
      dims?.width !== spec.dimensionsMm.width ||
      dims.depth !== spec.dimensionsMm.depth ||
      dims.height !== spec.dimensionsMm.height
    ) {
      issues.push(`Dimensions mismatch between PartVariant and BrookBoardSpec for "${variantId}".`);
    }
    if (spec.dimensionsMm.height !== null) {
      issues.push(`Installed height for "${variantId}" must remain null while unverified.`);
    }

    // Evidence reference integrity.
    for (const evId of spec.evidenceIds) {
      if (!evidenceById.has(evId)) {
        issues.push(`Broken evidenceId "${evId}" in BrookBoardSpec "${variantId}".`);
      }
    }

    // Mini vs full-size mechanical & connector isolation.
    if (variantId === 'brook-gen5-mini' || variantId === 'brook-gen5x-mini') {
      if (
        spec.formFactor !== 'mini' ||
        spec.dimensionsMm.width !== 40.64 ||
        spec.dimensionsMm.depth !== 40.64 ||
        spec.weightGrams !== 4
      ) {
        issues.push(`Mini board "${variantId}" must remain 40.64 × 40.64 mm, 4 g.`);
      }
      if (
        !spec.breakoutOrSolderingRequired ||
        spec.hasPreSoldered20Pin ||
        spec.hasScrewTerminals !== false ||
        spec.optionalAccessories.fightingBoardCable !== 'requires-breakout-or-header-soldering'
      ) {
        issues.push(
          `Mini board "${variantId}" must require soldering/breakout with no 20-pin/screw terminals.`,
        );
      }
      if (
        !variant.terminals.includes('solder-pad') ||
        variant.terminals.includes('20-pin-header') ||
        variant.terminals.includes('screw-terminal')
      ) {
        issues.push(
          `Mini variant "${variantId}" terminals leaked full-size headers or omitted solder-pad.`,
        );
      }
      if (
        !spec.connectors.some(
          (c) => c.kind === 'solder-pad' && c.installed === 'solder-pads-only',
        ) ||
        spec.connectors.some(
          (c) =>
            c.installed === 'pre-soldered' &&
            (c.kind === '20-pin-header' || c.kind === 'screw-terminal'),
        )
      ) {
        issues.push(
          `Mini board "${variantId}" connectors inventory leaked pre-soldered 20-pin/screw terminals or omitted solder-pads-only entry.`,
        );
      }
      if (!spec.ps5BluetoothOffOrModuleRequired) {
        issues.push(
          `Mini board "${variantId}" must carry the PS5 Bluetooth-off or BT-module prerequisite.`,
        );
      }
    } else {
      if (
        spec.formFactor !== 'full-size' ||
        spec.dimensionsMm.width !== 96.01 ||
        spec.dimensionsMm.depth !== 45.01 ||
        spec.weightGrams !== 33
      ) {
        issues.push(`Full-size board "${variantId}" must remain 96.01 × 45.01 mm, 33 g.`);
      }
      if (
        spec.breakoutOrSolderingRequired ||
        !spec.hasPreSoldered20Pin ||
        !variant.terminals.includes('20-pin-header') ||
        spec.optionalAccessories.fightingBoardCable !== 'direct-20pin-compatible'
      ) {
        issues.push(
          `Full-size board "${variantId}" must carry pre-soldered 20-pin header metadata.`,
        );
      }
      if (
        !spec.connectors.some((c) => c.kind === '20-pin-header' && c.installed === 'pre-soldered')
      ) {
        issues.push(
          `Full-size board "${variantId}" connectors inventory must include a pre-soldered 20-pin header.`,
        );
      }
      if (
        spec.hasScrewTerminals === 'unknown' &&
        !spec.connectors.some((c) => c.kind === 'screw-terminal' && c.installed === 'unverified')
      ) {
        issues.push(
          `Board "${variantId}" with unknown screw terminals must mark screw-terminal connector as unverified.`,
        );
      }
      if (spec.ps5BluetoothOffOrModuleRequired) {
        issues.push(
          `Full-size board "${variantId}" must not inherit Mini PS5 Bluetooth-off prerequisite.`,
        );
      }
    }

    // Wireless vs wired isolation.
    if (variantId === 'brook-gen5w-full') {
      if (
        spec.connectionMode !== 'wireless-and-wired' ||
        !spec.wireless ||
        spec.wirelessDetails === undefined ||
        !variant.terminals.includes('jst-2mm-battery')
      ) {
        issues.push('brook-gen5w-full must declare wireless-and-wired mode and jst-2mm-battery.');
      }
      if (spec.conflicts.length === 0 || (variant.conflicts?.length ?? 0) === 0) {
        issues.push(
          'brook-gen5w-full must explicitly preserve the lithium battery inclusion conflict.',
        );
      }
    } else if (
      spec.connectionMode !== 'wired' ||
      spec.wireless ||
      spec.wirelessDetails !== undefined ||
      variant.terminals.includes('jst-2mm-battery')
    ) {
      issues.push(`Wired-only board "${variantId}" leaked wireless mode or battery connector.`);
    }
  }

  // Model-specific platform list isolation.
  for (const gen5Id of ['brook-gen5-full', 'brook-gen5-mini'] as const) {
    const spec = input.boardSpecs[gen5Id];
    if (!hasPlatform(spec, 'ps4')) {
      issues.push(`${gen5Id} must include vendor-claimed PS4 support.`);
    }
    if (hasPlatform(spec, 'xbox-series-xs') || hasPlatform(spec, 'steam-deck')) {
      issues.push(`${gen5Id} leaked Xbox Series X|S or Steam Deck from another model.`);
    }
  }
  for (const gen5xId of ['brook-gen5x-full', 'brook-gen5x-mini'] as const) {
    const spec = input.boardSpecs[gen5xId];
    if (!hasPlatform(spec, 'xbox-series-xs')) {
      issues.push(`${gen5xId} must include vendor-claimed Xbox Series X|S support.`);
    }
    if (hasPlatform(spec, 'ps4') || hasPlatform(spec, 'steam-deck')) {
      issues.push(`${gen5xId} leaked PS4 or Steam Deck from another model.`);
    }
  }
  const gen5w = input.boardSpecs['brook-gen5w-full'];
  if (
    !hasPlatform(gen5w, 'ps5') ||
    !hasPlatform(gen5w, 'pc') ||
    !hasPlatform(gen5w, 'steam-deck')
  ) {
    issues.push('brook-gen5w-full must include vendor-claimed PS5, PC, and Steam Deck support.');
  }
  for (const forbidden of ['ps4', 'xbox-series-xs', 'switch-2', 'switch'] as const) {
    if (hasPlatform(gen5w, forbidden)) {
      issues.push(`brook-gen5w-full leaked unsupported platform "${forbidden}".`);
    }
  }

  // Standalone harness isolation: Fighting Board Cable must remain a separate harness part.
  const cableVariant = variantsById.get('brook-fighting-board-cable');
  if (!cableVariant) {
    issues.push('Missing standalone PartVariant "brook-fighting-board-cable".');
  } else {
    const cablePart = partsById.get(cableVariant.partId);
    if (cablePart?.id !== 'part-brook-fb-cable' || cablePart.category !== 'harness') {
      issues.push(
        'brook-fighting-board-cable must belong to standalone harness part "part-brook-fb-cable".',
      );
    }
    if (seenPartIds.has(cableVariant.partId)) {
      issues.push('brook-fighting-board-cable must not share a ManufacturerPart with any PCB.');
    }
    for (const requiredTerminal of [
      '20-pin-header',
      '5-pin-jst-ph',
      '4-pin-jst-ph',
      '.110-quick-disconnect',
    ] as const) {
      if (!cableVariant.terminals.includes(requiredTerminal)) {
        issues.push(`brook-fighting-board-cable missing required terminal "${requiredTerminal}".`);
      }
    }
    for (const forbiddenTerminal of [
      '.187-quick-disconnect',
      '.250-quick-disconnect',
      'solder-pad',
    ] as const) {
      if (cableVariant.terminals.includes(forbiddenTerminal)) {
        issues.push(
          `brook-fighting-board-cable must not list incompatible terminal "${forbiddenTerminal}".`,
        );
      }
    }
    if (!cableVariant.leadBreakdown || cableVariant.leadBreakdown.length === 0) {
      issues.push('brook-fighting-board-cable must provide a populated leadBreakdown.');
    }
  }

  return issues;
}
