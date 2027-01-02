// Strict typed encoder profile catalog, front/underside terminal inspection,
// model-isolated platform compatibility checks, and non-mutating swap previews (#784).
// Grounded directly in hardware/brook-encoders.mts and compatible with editor/wire-model.mts.

import {
  BROOK_BOARD_VARIANT_IDS,
  BROOK_PLATFORM_IDS,
  brookBoardSpecs,
  isBrookBoardVariantId,
  type BrookBoardSpec,
  type BrookBoardVariantId,
} from '../hardware/brook-encoders.mjs';
import { validateSafeText } from '../hardware/supplier-schema.mjs';
import { isLocked } from './auto-wire-model.mjs';
import {
  gpEncoder,
  isDormantTarget,
  newEncoder,
  type Encoder,
  type Link,
  type Terminal,
  type WireKind,
  type WirePanel,
  type WireTarget,
  type Wiring,
} from './wire-model.mjs';

export const ENCODER_PROFILE_IDS = [
  ...BROOK_BOARD_VARIANT_IDS,
  'gp2040-pico-r3',
  'manual-encoder',
] as const;
export type EncoderProfileId = (typeof ENCODER_PROFILE_IDS)[number];
export type EncoderProfileKind = 'brook' | 'gp2040-ce' | 'manual';

export const TERMINAL_ROLES = [
  'signal',
  'ground',
  'power',
  'lighting',
  'reserved',
  'unknown',
] as const;
export type TerminalRole = (typeof TERMINAL_ROLES)[number];

export const TERMINAL_DOC_STATUSES = ['documented', 'reserved', 'unknown', 'unavailable'] as const;
export type TerminalDocStatus = (typeof TERMINAL_DOC_STATUSES)[number];
export type TerminalOrientation = 'front' | 'underside';
export type MultiStickRole = 'single-stick' | 'twin-stick' | 'wheel' | 'pedal';

export const TARGET_PLATFORM_IDS = [
  ...BROOK_PLATFORM_IDS,
  'linux',
  'ubuntu',
  'macos',
  'batocera',
  'xbox-one',
  'ps3',
] as const;
export type TargetPlatformId = (typeof TARGET_PLATFORM_IDS)[number];

export interface EncoderCatalogMeta {
  readonly variantId: EncoderProfileId;
  readonly harnessIds?: readonly string[];
  readonly adapterIds?: readonly string[];
  readonly usbPassThroughId?: string;
  readonly observedPlatforms?: readonly string[];
  readonly breakoutNote?: string;
}

export interface DocumentedTerminalSpec {
  readonly id: string;
  readonly connectorId: string;
  readonly connectorLabel: string;
  readonly pinNumber: number | null;
  readonly pinCode: string;
  readonly signalLabel: string;
  readonly canonicalAction?: string;
  readonly role: TerminalRole;
  readonly wireKind: WireKind;
  readonly status: TerminalDocStatus;
  readonly mode: string;
  readonly sourceRevision: string;
  readonly firmwareAssumption: string;
  readonly autoAssignable: boolean;
  readonly reason?: string;
  readonly manualReviewPath?: string;
  readonly headerRow?: number;
  readonly headerSide?: 'left' | 'right';
}

export interface EncoderConnectorSummary {
  readonly id: string;
  readonly label: string;
  readonly kind: string;
  readonly installed: 'pre-soldered' | 'solder-pads-only' | 'unverified' | 'custom';
  readonly pitchMm?: number;
  readonly pinCount: number | null;
  readonly dualRow: boolean;
  readonly notes: string;
}

export interface EncoderProfile {
  readonly id: EncoderProfileId;
  readonly kind: EncoderProfileKind;
  readonly name: string;
  readonly manufacturer: string;
  readonly family: string;
  readonly formFactor: 'full-size' | 'mini' | 'pico' | 'custom';
  readonly revision: string;
  readonly firmware: string;
  readonly firmwareAssumption: string;
  readonly source: string;
  readonly sourceRevision: string;
  readonly pinOrderFront: string;
  readonly pinOrderUnderside: string;
  readonly commonGround: boolean;
  readonly hasVerifiedPinout: boolean;
  readonly breakoutOrSolderingRequired: boolean;
  readonly brookSpec?: BrookBoardSpec;
  readonly connectors: readonly EncoderConnectorSummary[];
  readonly terminals: readonly DocumentedTerminalSpec[];
  readonly setupPrerequisites: readonly string[];
  readonly documentedFeatures: readonly string[];
  readonly conflicts: readonly string[];
  readonly missingEvidence: readonly string[];
}

export interface TerminalInspectionIssue {
  readonly code:
    | 'duplicate-terminal'
    | 'reserved-pin-misuse'
    | 'unknown-pin'
    | 'missing-pinout'
    | 'unverified-connector';
  readonly severity: 'conflict' | 'unknown';
  readonly connectorId: string;
  readonly terminalId?: string;
  readonly pinCode?: string;
  readonly message: string;
  readonly manualReviewPath: string;
}

export interface InspectedTerminalRow {
  readonly id: string;
  readonly connectorId: string;
  readonly connectorLabel: string;
  readonly pinNumber: number | null;
  readonly pinCode: string;
  readonly signalLabel: string;
  readonly canonicalAction?: string;
  readonly role: TerminalRole;
  readonly wireKind: WireKind;
  readonly status: TerminalDocStatus;
  readonly mode: string;
  readonly sourceRevision: string;
  readonly firmwareAssumption: string;
  readonly autoAssignable: boolean;
  readonly orientation: TerminalOrientation;
  readonly headerRow?: number;
  readonly visualSide?: 'left' | 'right';
  readonly reason?: string;
  readonly manualReviewPath?: string;
}

export interface DualRowPinPair {
  readonly connectorId: string;
  readonly row: number;
  readonly left: InspectedTerminalRow;
  readonly right: InspectedTerminalRow;
}

export interface TerminalInspectionResult {
  readonly profileId: EncoderProfileId;
  readonly boardName: string;
  readonly orientation: TerminalOrientation;
  readonly readingDirection: string;
  readonly reversedNotice: string | null;
  readonly sourceRevision: string;
  readonly firmwareAssumption: string;
  readonly hasVerifiedPinout: boolean;
  readonly rows: readonly InspectedTerminalRow[];
  readonly dualRowPairs: readonly DualRowPinPair[];
  readonly conflicts: readonly TerminalInspectionIssue[];
  readonly unknowns: readonly TerminalInspectionIssue[];
  readonly autoAssignableCount: number;
  readonly holdCount: number;
}

export interface PlatformCompatibilityOptions {
  readonly multiStickRole?: MultiStickRole;
  readonly observedHostTrial?: boolean;
  readonly observedPlatforms?: readonly string[];
}

export type PlatformDocumentationClaim =
  | 'vendor-claimed-supported'
  | 'excluded-by-vendor'
  | 'unverified'
  | 'community-firmware-mode'
  | 'manual-unverified';

export type PhysicalHostTrialStatus = 'not-tested' | 'user-observed';
export type CompatibilityVerdict = 'documented-supported' | 'unsupported' | 'hold';

export interface PlatformCompatibilityResult {
  readonly profileId: EncoderProfileId;
  readonly targetPlatform: string;
  readonly multiStickRole: MultiStickRole;
  readonly compatible: boolean | 'hold';
  readonly verdict: CompatibilityVerdict;
  readonly documentationClaim: PlatformDocumentationClaim;
  readonly documentedInputMode: string;
  readonly physicalHostTrial: PhysicalHostTrialStatus;
  readonly firmwareModified: false;
  readonly prerequisites: readonly string[];
  readonly optionalAccessories: readonly string[];
  readonly warnings: readonly string[];
  readonly conflicts: readonly string[];
  readonly analogEmulationBlocked: boolean;
  readonly explanation: string;
}

export interface CreateCatalogEncoderOptions {
  readonly id: string;
  readonly name?: string;
  readonly player?: string;
  readonly meta?: Partial<EncoderCatalogMeta>;
}

export interface ControlMappingRequest {
  readonly targetId: string;
  readonly action: string;
  readonly kind: WireKind;
  readonly tag?: string;
  readonly plug?: string;
}

export interface ControlMappingEntry {
  readonly targetId: string;
  readonly action: string;
  readonly kind: WireKind;
  readonly terminal?: DocumentedTerminalSpec;
  readonly link?: Link;
  readonly heldReason?: string;
  readonly manualReviewPath?: string;
}

export interface ProfileControlMappingResult {
  readonly profileId: EncoderProfileId;
  readonly board: Encoder;
  readonly mapped: readonly ControlMappingEntry[];
  readonly held: readonly ControlMappingEntry[];
  readonly links: readonly Link[];
  readonly wiring: Wiring;
}

export interface EncoderProfileSwapOptions {
  readonly targetPlatform?: string;
  readonly multiStickRole?: MultiStickRole;
  readonly name?: string;
  readonly player?: string;
  readonly meta?: Partial<EncoderCatalogMeta>;
}

export interface EncoderProfileSwapConflict {
  readonly linkId: string;
  readonly tag: string;
  readonly targetId: string;
  readonly action: string;
  readonly reason: string;
  readonly kind:
    | 'locked-lead'
    | 'missing-pinout'
    | 'no-matching-terminal'
    | 'reserved-pin'
    | 'unknown-terminal'
    | 'platform-incompatible';
}

export interface EncoderProfileSwapPreview {
  readonly encoderId: string;
  readonly fromProfileId: EncoderProfileId;
  readonly toProfileId: EncoderProfileId;
  readonly before: Wiring;
  readonly after: Wiring;
  readonly preservedLockedIds: readonly string[];
  readonly remappedIds: readonly string[];
  readonly conflictIds: readonly string[];
  readonly conflicts: readonly EncoderProfileSwapConflict[];
  readonly holdReasons: readonly string[];
  readonly siblingIdsUntouched: readonly string[];
  readonly platformCheck?: PlatformCompatibilityResult;
  readonly targetInspection: TerminalInspectionResult;
  readonly firmwareModified: false;
}

const CANONICAL_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WIRE_ID = /^[\w-]{1,96}$/;
const UNSAFE_HTML = /(?:<\s*\/?\s*[a-z]|javascript:|data:\s*text\/html|on[a-z]+\s*=)/i;
const META_KEYS = new Set([
  'variantId',
  'harnessIds',
  'adapterIds',
  'usbPassThroughId',
  'observedPlatforms',
  'breakoutNote',
]);
const MAX_META_ARRAY = 16;

const MINI_REASON =
  'Mini solder-pad pinout requires physical verification or verified breakout schematic before automatic assignment.';
const MINI_REVIEW =
  'Inspect the physical Mini PCB or verified breakout schematic and map terminals manually.';
const FULL_UNVERIFIED_REASON =
  'Brook lists standard 20-pin Fighting Board Cable compatibility, but no model-specific layout drawing or pin-by-pin electrical verification exists — confirm physical PCB silkscreen before automatic assignment.';
const FULL_UNVERIFIED_REVIEW =
  'Confirm physical PCB silkscreen and header pinout before automatic assignment.';
const GEN5W_SCREW_REASON =
  'Gen-5W docs do not confirm populated screw terminal blocks or their pin order.';
const GEN5W_SCREW_REVIEW =
  'Verify physically whether screw terminals are fitted, or use the 20-pin and 4-pin headers.';
const J20_HEADER_LABEL =
  '2×10 20-Pin Fighting Board Header (2.54 mm; Brook/OSC Pin 1–2 = +5V VCC, Focus Attack numbers VCC as 19–20 — verify PCB key)';
const J20_ORIENTATION_NOTE =
  "Brook/OSC numbers Pins 1–2 at the +5V (VCC) end whereas Focus Attack's 20-pin harness guide numbers from the directional end (VCC at Pins 19–20); always confirm the VCC/empty-end key on the physical PCB before plugging in.";
const SCREW_SILKSCREEN_NOTE =
  'Match PCB silkscreen label directly; physical screw-block strip order varies by board revision and is not numbered 1..21.';
const UNDERSIDE_SILKSCREEN_NOTE =
  'Underside view: unnumbered silkscreen block is not auto-reversed; match physical PCB silkscreen label directly.';
const UNDERSIDE_NOTICE =
  'Reversed/underside view (behind-panel wiring): dual-row header columns are mirrored horizontally (odd/even pins swapped), numbered single-row headers are reversed, and unnumbered silkscreen blocks must be matched directly on the PCB. Confirm Pin 1 / VCC key on the PCB.';

const MODE_DIR = 'Active-low digital switch (LS/DPAD/RS switchable)';
const MODE_ACT = 'Active-low digital action switch';
const MODE_OPT = 'Active-low digital option switch';
const MODE_GND = 'Common ground return';
const MODE_VCC = 'Reserved +5V supply rail';
const REASON_VCC = 'Reserved +5V VCC pin; never assign switches or grounds.';
const REVIEW_VCC = 'Leave unused for passive switches or verify +5V limits physically.';

const PICO_REF = gpEncoder();
const encoderMetaStore = new WeakMap<Encoder, EncoderCatalogMeta>();

const brookUnverifiedReason = (profile: EncoderProfile): string =>
  profile.formFactor === 'mini' ? MINI_REASON : FULL_UNVERIFIED_REASON;
const brookUnverifiedReview = (profile: EncoderProfile): string =>
  profile.formFactor === 'mini' ? MINI_REVIEW : FULL_UNVERIFIED_REVIEW;

export function isEncoderProfileId(value: string): value is EncoderProfileId {
  return ENCODER_PROFILE_IDS.some((id) => id === value);
}

const normKey = (v: string): string => v.trim().toUpperCase();
const normGpio = (v: string): string =>
  normKey(v).replace(/^(?:(?:GP(?:IO)?)[ _-]*)?0*(\d+)$/, '$1');
const autoAllowed = (role: TerminalRole, status: TerminalDocStatus): boolean =>
  status === 'documented' && (role === 'signal' || role === 'ground');

const ACTION_ALIAS_TABLE: ReadonlyMap<string, string> = new Map(
  (
    [
      ['UP', 'UP|MOVE UP|D-UP'],
      ['DOWN', 'DOWN|MOVE DOWN|D-DOWN'],
      ['LEFT', 'LEFT|MOVE LEFT|D-LEFT'],
      ['RIGHT', 'RIGHT|MOVE RIGHT|D-RIGHT'],
      ['1P', '1P|LP|B3|BUTTON 3|ACTION 3|SQUARE|X'],
      ['2P', '2P|MP|B4|BUTTON 4|ACTION 4|TRIANGLE|Y'],
      ['3P', '3P|HP|R1|RB|BUTTON 5|ACTION 5'],
      ['4P', '4P|L1|LB|BUTTON 7|ACTION 7'],
      ['1K', '1K|LK|B1|BUTTON 1|ACTION 1|CROSS|A'],
      ['2K', '2K|MK|B2|BUTTON 2|ACTION 2|CIRCLE|B'],
      ['3K', '3K|HK|R2|RT|BUTTON 6|ACTION 6'],
      ['4K', '4K|L2|LT|BUTTON 8|ACTION 8'],
      ['START', 'START|OPTIONS|MENU|S2|S2 · START'],
      ['SELECT', 'SELECT|COIN|COIN SWITCH|SHARE|BACK|VIEW|S1|S1 · COIN'],
      ['HOME', 'HOME|PS|GUIDE|A1'],
      ['L3', 'L3|LSB'],
      ['R3', 'R3|RSB'],
      ['TP', 'TP|TOUCHPAD|TP KEY|CAPTURE|A2'],
      ['TURBO', 'TURBO'],
    ] as const
  ).flatMap(([canonical, list]) => list.split('|').map((alias) => [alias, canonical] as const)),
);

export function canonicalizeControlAction(input: string): string | undefined {
  return ACTION_ALIAS_TABLE.get(normKey(input));
}

function makeSpec(
  id: string,
  connectorId: string,
  connectorLabel: string,
  pinNumber: number | null,
  pinCode: string,
  signalLabel: string,
  role: TerminalRole,
  wireKind: WireKind,
  status: TerminalDocStatus,
  mode: string,
  sourceRevision: string,
  firmwareAssumption: string,
  extra?: {
    readonly canonicalAction?: string;
    readonly reason?: string;
    readonly manualReviewPath?: string;
    readonly headerRow?: number;
    readonly headerSide?: 'left' | 'right';
  },
): DocumentedTerminalSpec {
  return {
    id,
    connectorId,
    connectorLabel,
    pinNumber,
    pinCode,
    signalLabel,
    role,
    wireKind,
    status,
    mode,
    sourceRevision,
    firmwareAssumption,
    autoAssignable: autoAllowed(role, status),
    ...(extra?.canonicalAction !== undefined ? { canonicalAction: extra.canonicalAction } : {}),
    ...(extra?.reason !== undefined ? { reason: extra.reason } : {}),
    ...(extra?.manualReviewPath !== undefined ? { manualReviewPath: extra.manualReviewPath } : {}),
    ...(extra?.headerRow !== undefined ? { headerRow: extra.headerRow } : {}),
    ...(extra?.headerSide !== undefined ? { headerSide: extra.headerSide } : {}),
  };
}

function makeInspectedRow(
  base: DocumentedTerminalSpec,
  orientation: TerminalOrientation,
  overrides?: {
    readonly id?: string;
    readonly pinCode?: string;
    readonly signalLabel?: string;
    readonly role?: TerminalRole;
    readonly wireKind?: WireKind;
    readonly status?: TerminalDocStatus;
    readonly autoAssignable?: boolean;
  },
): InspectedTerminalRow {
  return {
    id: overrides?.id ?? base.id,
    connectorId: base.connectorId,
    connectorLabel: base.connectorLabel,
    pinNumber: base.pinNumber,
    pinCode: overrides?.pinCode ?? base.pinCode,
    signalLabel: overrides?.signalLabel ?? base.signalLabel,
    ...(base.canonicalAction !== undefined ? { canonicalAction: base.canonicalAction } : {}),
    role: overrides?.role ?? base.role,
    wireKind: overrides?.wireKind ?? base.wireKind,
    status: overrides?.status ?? base.status,
    mode: base.mode,
    sourceRevision: base.sourceRevision,
    firmwareAssumption: base.firmwareAssumption,
    autoAssignable: overrides?.autoAssignable ?? base.autoAssignable,
    orientation,
    ...(base.headerRow !== undefined ? { headerRow: base.headerRow } : {}),
    ...(base.headerSide !== undefined ? { visualSide: base.headerSide } : {}),
    ...(base.reason !== undefined ? { reason: base.reason } : {}),
    ...(base.manualReviewPath !== undefined ? { manualReviewPath: base.manualReviewPath } : {}),
  };
}

function makeLink(
  id: string,
  target: string,
  board: string,
  pin: string,
  via: string,
  action: string,
  tag: string,
  plug: string,
  isSignal: boolean,
): Link {
  return {
    id,
    auto: true,
    target,
    board,
    pin,
    via,
    action,
    tag,
    color: isSignal ? '#2467bb' : '#475569',
    plug,
    route: [],
    length: null,
    slack: null,
  };
}

function validateMetaId(raw: unknown, field: string): string {
  if (
    typeof raw !== 'string' ||
    !raw ||
    raw.length > 80 ||
    UNSAFE_HTML.test(raw) ||
    !CANONICAL_ID.test(raw)
  ) {
    throw new Error(`Invalid ${field}: expected canonical ID.`);
  }
  return raw;
}

function validateMetaIdList(raw: unknown, field: string): readonly string[] {
  if (!Array.isArray(raw) || raw.length > MAX_META_ARRAY) {
    throw new Error(`Invalid ${field}: expected array of up to ${MAX_META_ARRAY} IDs.`);
  }
  const seen = new Set<string>();
  return raw.map((entry, idx) => {
    const id = validateMetaId(entry, `${field}[${idx}]`);
    if (seen.has(id)) throw new Error(`Invalid ${field}: duplicate "${id}".`);
    seen.add(id);
    return id;
  });
}

export function validateEncoderMeta(raw: unknown): EncoderCatalogMeta {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid encoder metadata: expected plain object.');
  }
  const proto: unknown = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) {
    throw new Error('Invalid encoder metadata: expected plain data object.');
  }
  const rec: Record<string, unknown> = {};
  for (const key of Reflect.ownKeys(raw)) {
    if (typeof key !== 'string' || !META_KEYS.has(key)) {
      throw new Error(`Invalid encoder metadata: unknown key "${String(key)}".`);
    }
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc?.enumerable || !Object.hasOwn(desc, 'value')) {
      throw new Error(`Invalid encoder metadata: "${key}" must be an own data property.`);
    }
    rec[key] = desc.value;
  }
  const rawVariant = rec['variantId'];
  if (typeof rawVariant !== 'string' || !isEncoderProfileId(rawVariant)) {
    throw new Error('Invalid encoderMeta.variantId.');
  }
  const harnessIds =
    'harnessIds' in rec ? validateMetaIdList(rec['harnessIds'], 'harnessIds') : undefined;
  const adapterIds =
    'adapterIds' in rec ? validateMetaIdList(rec['adapterIds'], 'adapterIds') : undefined;
  const usbPassThroughId =
    'usbPassThroughId' in rec
      ? validateMetaId(rec['usbPassThroughId'], 'usbPassThroughId')
      : undefined;
  const observedPlatforms =
    'observedPlatforms' in rec
      ? validateMetaIdList(rec['observedPlatforms'], 'observedPlatforms')
      : undefined;
  let breakoutNote: string | undefined;
  if ('breakoutNote' in rec) {
    const clean = validateSafeText(rec['breakoutNote'], 240, 'breakoutNote');
    if (UNSAFE_HTML.test(clean))
      throw new Error('Invalid breakoutNote: unsafe HTML/script rejected.');
    breakoutNote = clean;
  }
  return {
    variantId: rawVariant,
    ...(harnessIds !== undefined ? { harnessIds } : {}),
    ...(adapterIds !== undefined ? { adapterIds } : {}),
    ...(usbPassThroughId !== undefined ? { usbPassThroughId } : {}),
    ...(observedPlatforms !== undefined ? { observedPlatforms } : {}),
    ...(breakoutNote !== undefined ? { breakoutNote } : {}),
  };
}

// Exact official Brook Fighting Board / OSC H1 2×10 20-pin header pinout
// (Pins 1–2 at +5V VCC end; Focus Attack's 20-pin harness guide numbers from the directional end).
// Compact tuple specs: [pin, label, canonicalAction, role?, mode?]
const BROOK_20PIN: readonly (readonly [number, string, string | null, TerminalRole?, string?])[] = [
  [1, 'VCC (+5V Reserved)', null, 'power', MODE_VCC],
  [2, 'VCC (+5V Reserved)', null, 'power', MODE_VCC],
  [3, 'GND (Common)', null, 'ground', 'Common ground'],
  [4, 'GND (Common)', null, 'ground', 'Common ground'],
  [5, '4K (L2 / LT / ZL)', '4K'],
  [6, '3K (R2 / RT / ZR)', '3K'],
  [7, '2K (Circle / B / A)', '2K'],
  [8, '1K (Cross / A / B)', '1K'],
  [9, 'GND (Common)', null, 'ground', 'Common ground'],
  [10, '4P (L1 / LB / L)', '4P'],
  [11, '3P (R1 / RB / R)', '3P'],
  [12, '2P (Triangle / Y / X)', '2P'],
  [13, '1P (Square / X / Y)', '1P'],
  [14, 'Start / Options', 'START', 'signal', MODE_OPT],
  [15, 'Home / PS', 'HOME', 'signal', MODE_OPT],
  [16, 'Select / Share', 'SELECT', 'signal', MODE_OPT],
  [17, 'Left', 'LEFT', 'signal', MODE_DIR],
  [18, 'Right', 'RIGHT', 'signal', MODE_DIR],
  [19, 'Down', 'DOWN', 'signal', MODE_DIR],
  [20, 'Up', 'UP', 'signal', MODE_DIR],
];

const BROOK_4PIN: readonly (readonly [number, string, string | null, TerminalRole?])[] = [
  [1, 'GND (Aux)', null, 'ground'],
  [2, 'TP / Touchpad', 'TP'],
  [3, 'R3', 'R3'],
  [4, 'L3', 'L3'],
];

const BROOK_SCREW_SIGNALS =
  'Up Down Left Right 1P 2P 3P 4P 1K 2K 3K 4K Start Select Home Turbo L3 R3 TP'.split(' ');

function brookSourceRev(spec: BrookBoardSpec): string {
  const layout =
    spec.mountingEvidence.layoutDrawingEvidenceId !== null
      ? `, ${spec.mountingEvidence.layoutDrawingEvidenceId}`
      : '; no model-specific layout drawing';
  return `${spec.model} (${spec.evidenceIds[0] ?? spec.variantId}${spec.mpn ? `, MPN ${spec.mpn}` : ''}${layout})`;
}

function brookFirmwareNote(spec: BrookBoardSpec): string {
  const v = spec.firmwareNote.observedVersions.join(' / ');
  return v.includes('BETA')
    ? `Observed firmware ${v} (beta-labeled; check Brook Setting Tools).`
    : `Observed firmware ${v} (verify via Brook Fighting Board Center on Windows/macOS + Chrome).`;
}

function buildBrookTerminals(spec: BrookBoardSpec): readonly DocumentedTerminalSpec[] {
  const rev = brookSourceRev(spec);
  const fw = brookFirmwareNote(spec);

  if (spec.formFactor === 'mini') {
    const label = 'Unpopulated Solder Pads (Breakout / Soldering Required)';
    return [
      makeSpec(
        'pads-main-signal',
        'pads-main',
        label,
        null,
        'PADS-SIG',
        'Mini solder pads · Inputs (unverified)',
        'unknown',
        'signal',
        'unknown',
        'Bare solder pads only',
        rev,
        fw,
        { reason: MINI_REASON, manualReviewPath: MINI_REVIEW },
      ),
      makeSpec(
        'pads-main-gnd',
        'pads-main',
        label,
        null,
        'PADS-GND',
        'Mini solder pads · Ground (unverified)',
        'unknown',
        'ground',
        'unknown',
        'Bare solder pads only',
        rev,
        fw,
        { reason: MINI_REASON, manualReviewPath: MINI_REVIEW },
      ),
    ];
  }

  const pinoutVerified = spec.mountingEvidence.layoutDrawingEvidenceId !== null;
  const unverifiedHold = pinoutVerified
    ? undefined
    : { reason: FULL_UNVERIFIED_REASON, manualReviewPath: FULL_UNVERIFIED_REVIEW };
  const docStatus: TerminalDocStatus = pinoutVerified ? 'documented' : 'unknown';

  const rows: DocumentedTerminalSpec[] = [];
  for (const [pin, label, action, rawRole, rawMode] of BROOK_20PIN) {
    const role: TerminalRole = rawRole ?? 'signal';
    const isPwr = role === 'power';
    rows.push(
      makeSpec(
        `j-20pin-${pin}`,
        'j-20pin',
        J20_HEADER_LABEL,
        pin,
        `J20-${pin}`,
        label,
        role,
        role === 'ground' || isPwr ? role : 'signal',
        isPwr ? 'reserved' : docStatus,
        rawMode ?? MODE_ACT,
        rev,
        fw,
        {
          ...(action !== null ? { canonicalAction: action } : {}),
          headerRow: Math.ceil(pin / 2),
          headerSide: pin % 2 === 1 ? 'left' : 'right',
          ...(isPwr
            ? { reason: REASON_VCC, manualReviewPath: REVIEW_VCC }
            : (unverifiedHold ?? {})),
        },
      ),
    );
  }

  for (const [pin, label, action, rawRole] of BROOK_4PIN) {
    const role: TerminalRole = rawRole ?? 'signal';
    rows.push(
      makeSpec(
        `j-4pin-aux-${pin}`,
        'j-4pin-aux',
        '4-Pin L3/R3/Touchpad JST PH Header (2.0 mm)',
        pin,
        `J4-${pin}`,
        label,
        role,
        role === 'ground' ? 'ground' : 'signal',
        docStatus,
        role === 'ground' ? MODE_GND : 'Active-low digital aux switch',
        rev,
        fw,
        {
          ...(action !== null ? { canonicalAction: action } : {}),
          ...(unverifiedHold ?? {}),
        },
      ),
    );
  }

  if (spec.hasScrewTerminals === true) {
    const screwLabel = 'Solderless Screw Terminal Blocks (Silkscreen Labels; Unnumbered)';
    rows.push(
      makeSpec(
        'j-screw-vcc',
        'j-screw-terminals',
        screwLabel,
        null,
        'ST-VCC',
        'VCC (+5V Reserved)',
        'power',
        'power',
        'reserved',
        MODE_VCC,
        rev,
        fw,
        {
          reason: REASON_VCC,
          manualReviewPath: REVIEW_VCC,
        },
      ),
      makeSpec(
        'j-screw-gnd',
        'j-screw-terminals',
        screwLabel,
        null,
        'ST-GND',
        'GND',
        'ground',
        'ground',
        docStatus,
        `${MODE_GND}. ${SCREW_SILKSCREEN_NOTE}`,
        rev,
        fw,
        unverifiedHold,
      ),
    );
    for (const sig of BROOK_SCREW_SIGNALS) {
      const code = sig.toUpperCase();
      rows.push(
        makeSpec(
          `j-screw-${sig.toLowerCase()}`,
          'j-screw-terminals',
          screwLabel,
          null,
          `ST-${code}`,
          sig,
          'signal',
          'signal',
          docStatus,
          SCREW_SILKSCREEN_NOTE,
          rev,
          fw,
          { canonicalAction: code, ...(unverifiedHold ?? {}) },
        ),
      );
    }
  } else if (spec.hasScrewTerminals === 'unknown') {
    rows.push(
      makeSpec(
        'j-screw-unverified',
        'j-screw-terminals',
        'Screw Terminal Blocks (Presence Unconfirmed)',
        null,
        'ST-UNK',
        'Screw terminal block (unverified)',
        'unknown',
        'signal',
        'unknown',
        'Unverified on Gen-5W',
        rev,
        fw,
        { reason: GEN5W_SCREW_REASON, manualReviewPath: GEN5W_SCREW_REVIEW },
      ),
    );
  }

  const peripherals: readonly (readonly [
    string,
    string,
    string,
    string,
    string,
    TerminalRole,
    WireKind,
    string,
    string,
    string,
  ])[] = [
    [
      'j-rgb-led-1',
      'j-rgb-led',
      'WS2812B RGB-LED Header',
      'J-RGB',
      'WS2812B RGB-LED (Reserved)',
      'lighting',
      'lighting',
      'Optional WS2812B LED header',
      'Dedicated LED header; never auto-assign switches.',
      'Verify LED ratings and pinout physically.',
    ],
    [
      'j-oled-1',
      'j-oled',
      'OLED Display Header',
      'J-OLED',
      'OLED Display (Reserved)',
      'reserved',
      'signal',
      'Optional OLED display header',
      'Dedicated OLED header; never auto-assign switches.',
      'Verify OLED pinout physically.',
    ],
    [
      'j-usb-b-1',
      'j-usb-b',
      'USB-B Host Port',
      'J-USB',
      'USB-B Host Port (Reserved)',
      'reserved',
      'power',
      'USB-B host / passthrough port',
      'Host USB-B receptacle; never assign switches.',
      'Source USB-B cable separately.',
    ],
    ...(spec.wireless
      ? ([
          [
            'j-battery-1',
            'j-battery',
            'JST 2.0 mm Lithium Battery Connector',
            'J-BAT',
            'JST 2.0 mm 3.7 V Battery (Check Polarity)',
            'power',
            'power',
            '3.7 V (≥ 1800 mAh) JST 2.0 mm battery input',
            `Check JST 2.0 mm polarity before connecting. ${spec.conflicts[0] ?? ''}`.trim(),
            'Verify JST 2.0 mm polarity and box contents before connecting a 3.7 V battery or 18650 holder.',
          ],
          [
            'j-antenna-1',
            'j-antenna',
            'Wireless Antenna Connector',
            'J-ANT',
            'Wireless Antenna (Reserved)',
            'reserved',
            'signal',
            'RF antenna jack for Antenna Set ×1',
            'RF antenna connector; never assign switches.',
            'Attach Antenna Set away from metal shielding.',
          ],
        ] as const)
      : []),
  ];

  for (const [id, cid, clabel, code, sig, role, kind, mode, reason, review] of peripherals) {
    rows.push(
      makeSpec(id, cid, clabel, null, code, sig, role, kind, 'reserved', mode, rev, fw, {
        reason,
        manualReviewPath: review,
      }),
    );
  }

  return rows;
}

function buildBrookProfile(variantId: BrookBoardVariantId): EncoderProfile {
  const spec = brookBoardSpecs[variantId];
  const isMini = spec.formFactor === 'mini';
  const pinoutVerified = !isMini && spec.mountingEvidence.layoutDrawingEvidenceId !== null;
  const revision = isMini
    ? `${variantId} · mini ${spec.dimensionsMm.width}×${spec.dimensionsMm.depth} mm · solder pads`
    : `${variantId}${spec.mpn ? ` · MPN ${spec.mpn}` : ''} · ${spec.dimensionsMm.width}×${spec.dimensionsMm.depth} mm${spec.wireless ? ' · wireless' : ''}`;
  return {
    id: variantId,
    kind: 'brook',
    name: spec.model,
    manufacturer: 'Brook',
    family: spec.wireless
      ? 'Gen-5W Wireless'
      : variantId.startsWith('brook-gen5x')
        ? 'Gen-5X Series'
        : 'Gen-5 Series',
    formFactor: spec.formFactor,
    revision,
    firmware: `Brook ${spec.firmwareNote.observedVersions.join(' / ')}`,
    firmwareAssumption: brookFirmwareNote(spec),
    source: spec.officialProductUrl,
    sourceRevision: brookSourceRev(spec),
    pinOrderFront: isMini
      ? 'Solder pads only (40.64×40.64 mm). Verify pad numbering physically.'
      : pinoutVerified
        ? 'Component side, USB-B on right short edge (matching gen-5-layout.png; verify orientation on physical PCB)'
        : 'Component side, USB-B on right short edge (verify orientation on physical PCB; no model layout drawing)',
    pinOrderUnderside: isMini
      ? 'Underside Mini pads: verify against physical PCB silkscreen.'
      : 'Underside view (USB-B on left when flipped): J20 mirrors columns (even 2–20 left, odd 1–19 right; Brook/OSC Pin 1–2 = +5V VCC, Focus Attack numbers VCC as 19–20 — confirm PCB key); J4 reverses 4–1; match unnumbered screw-terminal silkscreen directly.',
    commonGround: !isMini,
    hasVerifiedPinout: pinoutVerified,
    breakoutOrSolderingRequired: spec.breakoutOrSolderingRequired,
    brookSpec: spec,
    connectors: spec.connectors.map((c) => ({
      id: c.id,
      label: c.label,
      kind: c.kind,
      installed:
        c.installed === 'pre-soldered' ||
        c.installed === 'solder-pads-only' ||
        c.installed === 'unverified'
          ? c.installed
          : 'unverified',
      ...(c.pitchMm !== undefined ? { pitchMm: c.pitchMm } : {}),
      pinCount:
        c.id === 'j-20pin'
          ? 20
          : c.id === 'j-4pin-aux'
            ? 4
            : c.id === 'j-screw-terminals' && spec.hasScrewTerminals === true
              ? BROOK_SCREW_SIGNALS.length + 2
              : null,
      dualRow: c.id === 'j-20pin',
      notes:
        c.id === 'j-20pin'
          ? `${c.notes} ${J20_ORIENTATION_NOTE}`
          : c.id === 'j-screw-terminals' && spec.hasScrewTerminals === true
            ? SCREW_SILKSCREEN_NOTE
            : c.notes,
    })),
    terminals: buildBrookTerminals(spec),
    setupPrerequisites: spec.setupPrerequisites,
    documentedFeatures: spec.documentedFeatures,
    conflicts: spec.conflicts,
    missingEvidence: spec.missingEvidence,
  };
}

function buildPicoProfile(): EncoderProfile {
  const rev = `Raspberry Pi Pico R3 A4 + ${PICO_REF.firmware}`;
  const fw =
    'GP2040-CE default Pico BoardConfig.h; confirm flashed release and Web Configurator overrides.';
  return {
    id: 'gp2040-pico-r3',
    kind: 'gp2040-ce',
    name: PICO_REF.name,
    manufacturer: 'Raspberry Pi / OpenStickCommunity',
    family: 'GP2040-CE',
    formFactor: 'pico',
    revision: PICO_REF.revision,
    firmware: PICO_REF.firmware,
    firmwareAssumption: fw,
    source: PICO_REF.source,
    sourceRevision: rev,
    pinOrderFront: PICO_REF.order,
    pinOrderUnderside: 'Underside (solder side), USB at top. Left 40–21 down, right 1–20 down.',
    commonGround: PICO_REF.common,
    hasVerifiedPinout: true,
    breakoutOrSolderingRequired: false,
    connectors: [
      {
        id: 'pico-header',
        label: '2×20 Raspberry Pi Pico R3 Header',
        kind: '20-pin-header',
        installed: 'pre-soldered',
        pitchMm: 2.54,
        pinCount: 40,
        dualRow: true,
        notes: 'Standard 40-pin 2.54 mm header footprint; confirm fitted headers or breakout.',
      },
    ],
    terminals: PICO_REF.terminals.map((t, idx) => {
      const pin = idx + 1;
      const rawRole = t.label.split(' · ').slice(1).join(' · ').trim() || t.label;
      const status: TerminalDocStatus = t.status === 'available' ? 'documented' : t.status;
      const role: TerminalRole =
        status === 'unknown'
          ? 'unknown'
          : t.kind === 'ground' || t.kind === 'power' || t.kind === 'lighting'
            ? t.kind
            : status === 'reserved' || status === 'unavailable'
              ? 'reserved'
              : 'signal';
      const action = canonicalizeControlAction(rawRole);
      const isLeft = pin <= 20;
      return makeSpec(
        `pico-pin-${pin}`,
        'pico-header',
        '2×20 Raspberry Pi Pico R3 Header (2.54 mm)',
        pin,
        t.gpio || `PIN-${pin}`,
        rawRole,
        role,
        t.kind,
        status,
        role === 'signal'
          ? 'GP2040-CE digital GPIO'
          : role === 'ground' && status === 'documented'
            ? MODE_GND
            : `${role} (${status})`,
        rev,
        fw,
        {
          ...(action !== undefined ? { canonicalAction: action } : {}),
          headerRow: isLeft ? pin : 41 - pin,
          headerSide: isLeft ? 'left' : 'right',
          ...(!autoAllowed(role, status)
            ? {
                reason: `Pin ${pin} (${t.gpio || rawRole}) is ${status} and excluded from auto-assignment.`,
                manualReviewPath: 'Confirm pin assignment in GP2040-CE Web Configurator.',
              }
            : {}),
        },
      );
    }),
    setupPrerequisites: [
      'Verify flashed GP2040-CE release and Web Configurator overrides before wiring.',
      'PS4/PS5/Xbox auth requires an external USB passthrough port + dongle (not built into bare Pico R3).',
    ],
    documentedFeatures: [
      'Open-source GP2040-CE firmware',
      '40-pin Pico R3 reference map with common ground',
    ],
    conflicts: [],
    missingEvidence: [
      'Console auth passthrough hardware and breakout footprint are build-dependent.',
    ],
  };
}

function buildManualProfile(): EncoderProfile {
  const rev = 'User-supplied board datasheet required';
  const fw = 'Unverified custom or manual encoder firmware.';
  const review = 'Record datasheet source, revision, firmware, and verified terminals manually.';
  return {
    id: 'manual-encoder',
    kind: 'manual',
    name: 'Manual encoder',
    manufacturer: 'Custom / User-supplied',
    family: 'Manual',
    formFactor: 'custom',
    revision: '',
    firmware: '',
    firmwareAssumption: fw,
    source: '',
    sourceRevision: rev,
    pinOrderFront: 'Record physical pin numbering direction from your board datasheet.',
    pinOrderUnderside: 'Verify mirrored underside pin order against your physical PCB.',
    commonGround: false,
    hasVerifiedPinout: false,
    breakoutOrSolderingRequired: false,
    connectors: [
      {
        id: 'manual-terminal',
        label: 'Manual / Custom Terminals',
        kind: 'unknown',
        installed: 'custom',
        pinCount: null,
        dualRow: false,
        notes: 'User-defined terminals; verify labels, polarity, and ground path physically.',
      },
    ],
    terminals: [
      makeSpec(
        'manual-input-1',
        'manual-terminal',
        'Manual / Custom Terminals',
        null,
        'IN-1',
        'Input 1',
        'unknown',
        'signal',
        'unknown',
        'Unverified manual terminal',
        rev,
        fw,
        {
          reason: 'Manual encoder terminals start unverified.',
          manualReviewPath: review,
        },
      ),
      makeSpec(
        'manual-return-1',
        'manual-terminal',
        'Manual / Custom Terminals',
        null,
        'RET-1',
        'Return 1',
        'unknown',
        'ground',
        'unknown',
        'Unverified manual return',
        rev,
        fw,
        {
          reason: 'Manual encoder returns start unverified.',
          manualReviewPath: review,
        },
      ),
    ],
    setupPrerequisites: [
      'Record board revision, firmware, datasheet source, and pin numbering direction.',
      'Confirm common-ground vs isolated-return behavior before sharing returns.',
    ],
    documentedFeatures: ['Manual terminal definitions for third-party encoders'],
    conflicts: [],
    missingEvidence: ['No bundled pinout or platform compatibility matrix for manual encoders.'],
  };
}

export const encoderProfiles: Readonly<Record<EncoderProfileId, EncoderProfile>> = {
  'brook-gen5-full': buildBrookProfile('brook-gen5-full'),
  'brook-gen5-mini': buildBrookProfile('brook-gen5-mini'),
  'brook-gen5x-full': buildBrookProfile('brook-gen5x-full'),
  'brook-gen5x-mini': buildBrookProfile('brook-gen5x-mini'),
  'brook-gen5w-full': buildBrookProfile('brook-gen5w-full'),
  'gp2040-pico-r3': buildPicoProfile(),
  'manual-encoder': buildManualProfile(),
};

export function listEncoderProfiles(): readonly EncoderProfile[] {
  return ENCODER_PROFILE_IDS.map((id) => encoderProfiles[id]);
}

export function getEncoderProfile(id: string): EncoderProfile | undefined {
  return isEncoderProfileId(id) ? encoderProfiles[id] : undefined;
}

export function getEncoderCatalogMeta(encoder: Encoder): EncoderCatalogMeta | undefined {
  return encoderMetaStore.get(encoder);
}

export function detectEncoderProfileId(encoder: Encoder): EncoderProfileId {
  const meta = encoderMetaStore.get(encoder);
  if (meta) return meta.variantId;
  for (const id of BROOK_BOARD_VARIANT_IDS) {
    if (encoder.revision.startsWith(id) || encoder.id === id || encoder.id.startsWith(id + ':')) {
      return id;
    }
  }
  if (
    encoder.source === PICO_REF.source ||
    encoder.firmware === PICO_REF.firmware ||
    encoder.revision === PICO_REF.revision
  ) {
    return 'gp2040-pico-r3';
  }
  if (encoder.terminals.some((t) => t.id.startsWith('j-20pin-'))) {
    if (encoder.terminals.some((t) => t.id === 'j-battery-1') || encoder.source.includes('gen5w'))
      return 'brook-gen5w-full';
    if (encoder.source.includes('gen5x')) return 'brook-gen5x-full';
    if (encoder.source.includes('gen5series')) return 'brook-gen5-full';
  }
  if (encoder.terminals.some((t) => t.id.startsWith('pads-main-'))) {
    if (encoder.source.includes('gen5x')) return 'brook-gen5x-mini';
    if (encoder.source.includes('gen5series')) return 'brook-gen5-mini';
  }
  return 'manual-encoder';
}

export function createCatalogEncoder(
  profileId: EncoderProfileId,
  options: CreateCatalogEncoderOptions,
): Encoder {
  if (!isEncoderProfileId(profileId))
    throw new Error(`Unsupported encoder profile "${String(profileId)}".`);
  if (typeof options.id !== 'string' || !WIRE_ID.test(options.id)) {
    throw new Error('Invalid encoder id: expected 1–96 ASCII letters, digits, _ or -.');
  }
  const meta = validateEncoderMeta({
    ...(options.meta ?? {}),
    variantId: options.meta?.variantId ?? profileId,
  });
  if (meta.variantId !== profileId)
    throw new Error(`Metadata variantId "${meta.variantId}" mismatches "${profileId}".`);

  const profile = encoderProfiles[profileId];
  let boardName = profile.name;
  if (options.name !== undefined) {
    boardName = validateSafeText(options.name, 120, 'encoder.name');
    if (UNSAFE_HTML.test(boardName)) throw new Error('Invalid encoder.name.');
  } else if (options.player !== undefined) {
    const cleanPlayer = validateSafeText(options.player, 40, 'encoder.player');
    if (UNSAFE_HTML.test(cleanPlayer)) throw new Error('Invalid encoder.player.');
    boardName = `${cleanPlayer} · ${profile.name}`.slice(0, 120);
  }

  const board: Encoder =
    profileId === 'gp2040-pico-r3'
      ? { ...gpEncoder(), id: options.id, name: boardName }
      : profileId === 'manual-encoder'
        ? { ...newEncoder(), id: options.id, name: boardName }
        : {
            id: options.id,
            name: boardName,
            revision: profile.revision,
            firmware: profile.firmware,
            source: profile.source,
            order: profile.pinOrderFront,
            common: profile.commonGround,
            terminals: profile.terminals.map((s) => ({
              id: s.id,
              label: `${s.pinCode} · ${s.signalLabel}`,
              gpio: s.pinCode,
              kind: s.wireKind,
              status: s.status === 'documented' ? 'available' : s.status,
            })),
          };
  encoderMetaStore.set(board, meta);
  return board;
}

function orientRows(
  rows: readonly InspectedTerminalRow[],
  orientation: TerminalOrientation,
): {
  readonly ordered: readonly InspectedTerminalRow[];
  readonly pairs: readonly DualRowPinPair[];
} {
  const byConn = new Map<string, InspectedTerminalRow[]>();
  const connOrder: string[] = [];
  for (const row of rows) {
    let bucket = byConn.get(row.connectorId);
    if (!bucket) {
      bucket = [];
      byConn.set(row.connectorId, bucket);
      connOrder.push(row.connectorId);
    }
    bucket.push(row);
  }

  const ordered: InspectedTerminalRow[] = [];
  const pairs: DualRowPinPair[] = [];

  for (const cid of connOrder) {
    const bucket = byConn.get(cid) ?? [];
    if (bucket.some((r) => r.headerRow !== undefined && r.visualSide !== undefined)) {
      const byRow = new Map<
        number,
        {
          left?: InspectedTerminalRow;
          right?: InspectedTerminalRow;
          overflow: InspectedTerminalRow[];
        }
      >();
      for (const r of bucket) {
        if (r.headerRow === undefined) {
          ordered.push({ ...r, orientation });
          continue;
        }
        let slot = byRow.get(r.headerRow);
        if (!slot) {
          slot = { overflow: [] };
          byRow.set(r.headerRow, slot);
        }
        const side: 'left' | 'right' =
          orientation === 'underside'
            ? r.visualSide === 'left'
              ? 'right'
              : 'left'
            : (r.visualSide ?? 'left');
        const next: InspectedTerminalRow = { ...r, orientation, visualSide: side };
        if (side === 'left') {
          if (slot.left === undefined) slot.left = next;
          else slot.overflow.push(next);
        } else if (slot.right === undefined) slot.right = next;
        else slot.overflow.push(next);
      }
      for (const n of [...byRow.keys()].sort((a, b) => a - b)) {
        const slot = byRow.get(n);
        if (!slot) continue;
        if (slot.left && slot.right) {
          ordered.push(slot.left, slot.right);
          pairs.push({ connectorId: cid, row: n, left: slot.left, right: slot.right });
        } else if (slot.left) ordered.push(slot.left);
        else if (slot.right) ordered.push(slot.right);
        if (slot.overflow.length > 0) ordered.push(...slot.overflow);
      }
    } else if (
      orientation === 'underside' &&
      bucket.length > 0 &&
      bucket.every((r) => r.pinNumber !== null)
    ) {
      ordered.push(...[...bucket].reverse().map((r) => ({ ...r, orientation })));
    } else {
      for (const r of bucket) {
        ordered.push(
          orientation === 'underside' && r.pinNumber === null
            ? {
                ...r,
                orientation,
                manualReviewPath: r.manualReviewPath
                  ? `${r.manualReviewPath} ${UNDERSIDE_SILKSCREEN_NOTE}`
                  : UNDERSIDE_SILKSCREEN_NOTE,
              }
            : { ...r, orientation },
        );
      }
    }
  }
  return { ordered, pairs };
}

export function inspectEncoderTerminals(
  profileOrEncoder: EncoderProfileId | Encoder,
  orientation: TerminalOrientation = 'front',
  links: readonly Link[] = [],
): TerminalInspectionResult {
  const isId = typeof profileOrEncoder === 'string';
  if (isId && !isEncoderProfileId(profileOrEncoder)) {
    throw new Error(`Unsupported encoder profile "${String(profileOrEncoder)}".`);
  }
  const profileId = isId ? profileOrEncoder : detectEncoderProfileId(profileOrEncoder);
  const profile = encoderProfiles[profileId];
  const board = isId ? undefined : profileOrEncoder;
  const boardName = board?.name ?? profile.name;
  const conflicts: TerminalInspectionIssue[] = [];
  const unknowns: TerminalInspectionIssue[] = [];

  const pushIssue = (
    target: TerminalInspectionIssue[],
    code: TerminalInspectionIssue['code'],
    severity: 'conflict' | 'unknown',
    connectorId: string,
    message: string,
    manualReviewPath: string,
    terminalId?: string,
    pinCode?: string,
  ) => {
    target.push({
      code,
      severity,
      connectorId,
      ...(terminalId !== undefined ? { terminalId } : {}),
      ...(pinCode !== undefined ? { pinCode } : {}),
      message,
      manualReviewPath,
    });
  };

  let baseRows: InspectedTerminalRow[];

  if (!board) {
    baseRows = profile.terminals.map((s) => makeInspectedRow(s, orientation));
  } else {
    const specById = new Map(profile.terminals.map((t) => [t.id, t] as const));
    const specByCode = new Map(profile.terminals.map((t) => [normGpio(t.pinCode), t] as const));
    const specByPin = new Map<number, DocumentedTerminalSpec>();
    if (profileId === 'gp2040-pico-r3') {
      for (const t of profile.terminals) if (t.pinNumber !== null) specByPin.set(t.pinNumber, t);
    }

    const codeCounts = new Map<string, number>();
    const labelCounts = new Map<string, number>();
    for (const t of board.terminals) {
      const c = normGpio(t.gpio);
      if (c) codeCounts.set(c, (codeCounts.get(c) ?? 0) + 1);
      const l = normKey(t.label);
      if (l) labelCounts.set(l, (labelCounts.get(l) ?? 0) + 1);
    }

    baseRows = board.terminals.map((t, idx) => {
      const codeKey = normGpio(t.gpio);
      const labelKey = normKey(t.label);
      const spec =
        specById.get(t.id) ??
        (codeKey ? specByCode.get(codeKey) : undefined) ??
        specByPin.get(idx + 1);
      const docStatus: TerminalDocStatus = t.status === 'available' ? 'documented' : t.status;
      const role: TerminalRole =
        spec?.role ??
        (docStatus === 'unknown'
          ? 'unknown'
          : docStatus === 'reserved' || docStatus === 'unavailable'
            ? t.kind === 'power' || t.kind === 'lighting'
              ? t.kind
              : 'reserved'
            : t.kind);
      const dupCode = Boolean(codeKey && (codeCounts.get(codeKey) ?? 0) > 1);
      const dupLabel = Boolean(labelKey && (labelCounts.get(labelKey) ?? 0) > 1);
      const reservedOverridden =
        spec !== undefined &&
        (spec.status === 'reserved' ||
          spec.status === 'unavailable' ||
          spec.role === 'power' ||
          spec.role === 'reserved' ||
          spec.role === 'lighting') &&
        docStatus === 'documented';

      if (dupCode || dupLabel) {
        pushIssue(
          conflicts,
          'duplicate-terminal',
          'conflict',
          spec?.connectorId ?? 'custom',
          dupCode
            ? `${boardName} · Duplicate terminal code "${t.gpio}".`
            : `${boardName} · Duplicate terminal label "${t.label}".`,
          'Give every physical terminal a distinct code and label before wiring.',
          t.id,
          t.gpio.length > 0 ? t.gpio : t.id,
        );
      }
      if (reservedOverridden) {
        pushIssue(
          conflicts,
          'reserved-pin-misuse',
          'conflict',
          spec.connectorId,
          `${boardName} · Reserved pin ${spec.pinCode} (${spec.signalLabel}) was marked available.`,
          spec.manualReviewPath ??
            'Restore reserved status and choose a documented signal/ground pin.',
          t.id,
          spec.pinCode,
        );
      }

      const pinCode = t.gpio.length > 0 ? t.gpio : (spec?.pinCode ?? t.id);
      const customPinMatch = /^PIN[-_]?([1-9]\d{0,3})$/i.exec(t.gpio.trim());
      const customPinNumber = customPinMatch?.[1] !== undefined ? Number(customPinMatch[1]) : null;
      const fallbackSpec =
        spec ??
        makeSpec(
          t.id,
          'custom',
          'Custom terminal',
          customPinNumber,
          pinCode,
          t.label,
          role,
          t.kind,
          docStatus,
          'Custom terminal',
          board.source || profile.sourceRevision,
          board.firmware || profile.firmwareAssumption,
        );
      const autoAssignable =
        !dupCode &&
        !dupLabel &&
        !reservedOverridden &&
        profile.hasVerifiedPinout &&
        autoAllowed(role, docStatus) &&
        (spec === undefined || spec.autoAssignable);

      return makeInspectedRow(fallbackSpec, orientation, {
        id: t.id,
        pinCode,
        signalLabel: spec?.signalLabel ?? t.label,
        role,
        wireKind: t.kind,
        status: reservedOverridden ? 'reserved' : docStatus,
        autoAssignable,
      });
    });

    const rowById = new Map(baseRows.map((r) => [r.id, r] as const));
    for (const link of links) {
      if (link.board !== board.id || !link.pin) continue;
      const row = rowById.get(link.pin);
      if (
        row &&
        (row.status === 'reserved' ||
          row.status === 'unavailable' ||
          row.role === 'power' ||
          row.role === 'reserved')
      ) {
        pushIssue(
          conflicts,
          'reserved-pin-misuse',
          'conflict',
          row.connectorId,
          `${boardName} · Wire "${link.tag}" connects to reserved/power pin ${row.pinCode} (${row.signalLabel}).`,
          row.manualReviewPath ?? 'Move this wire to a documented, available signal or ground pin.',
          row.id,
          row.pinCode,
        );
      }
    }
  }

  const hasVerifiedPinout =
    profile.hasVerifiedPinout &&
    (board === undefined ||
      (Boolean(board.source.trim()) && Boolean(board.order.trim()) && board.terminals.length > 0));

  if (!hasVerifiedPinout) {
    pushIssue(
      unknowns,
      'missing-pinout',
      'unknown',
      profile.connectors[0]?.id ?? 'custom',
      profile.kind === 'brook'
        ? `${boardName} · ${brookUnverifiedReason(profile)}`
        : `${boardName} · Missing verified pinout or source.`,
      profile.kind === 'brook'
        ? brookUnverifiedReview(profile)
        : 'Record board source, pin order, and verified terminals.',
    );
  }

  for (const row of baseRows) {
    if (row.status === 'unknown') {
      pushIssue(
        unknowns,
        row.connectorId === 'j-screw-terminals' ? 'unverified-connector' : 'unknown-pin',
        'unknown',
        row.connectorId,
        `${boardName} · ${row.pinCode} (${row.signalLabel}): ${row.reason ?? 'Pinout unverified.'}`,
        row.manualReviewPath ?? 'Verify this terminal physically before assigning.',
        row.id,
        row.pinCode,
      );
    }
  }

  const { ordered, pairs } = orientRows(baseRows, orientation);
  return {
    profileId,
    boardName,
    orientation,
    readingDirection:
      orientation === 'underside' ? profile.pinOrderUnderside : profile.pinOrderFront,
    reversedNotice: orientation === 'underside' ? UNDERSIDE_NOTICE : null,
    sourceRevision: profile.sourceRevision,
    firmwareAssumption: profile.firmwareAssumption,
    hasVerifiedPinout,
    rows: ordered,
    dualRowPairs: pairs,
    conflicts,
    unknowns,
    autoAssignableCount: ordered.filter((r) => r.autoAssignable).length,
    holdCount: conflicts.length + unknowns.length,
  };
}

function dedupe(items: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  return items.filter((s) => {
    const t = s.trim();
    if (!t || seen.has(t)) return false;
    seen.add(t);
    return true;
  });
}

function brookAccessories(spec: BrookBoardSpec): readonly string[] {
  const acc = spec.optionalAccessories;
  const out = [
    acc.fightingBoardCable === 'direct-20pin-compatible'
      ? 'Brook Fighting Board Cable (20-pin + 4-pin .110" harness, sold separately).'
      : 'Breakout board or header soldering required for 20-pin harness.',
  ];
  if (acc.rgbLed === 'documented-header')
    out.push('Optional WS2812B RGB-LED accessory (sold separately).');
  if (acc.oledDisplay === 'documented-header') out.push('Optional OLED display (sold separately).');
  if (acc.bluetoothModuleNote) out.push(acc.bluetoothModuleNote);
  if (acc.wirelessBatteryNote) out.push(acc.wirelessBatteryNote);
  if (acc.wirelessAntennaNote) out.push(acc.wirelessAntennaNote);
  return out;
}

const PICO_OPEN_MODES: Readonly<Record<string, string>> = {
  pc: 'GP2040-CE XInput / DirectInput / HID USB mode',
  'steam-deck': 'GP2040-CE XInput / HID USB mode (SteamOS)',
  linux: 'GP2040-CE XInput / HID USB mode (Linux)',
  ubuntu: 'GP2040-CE XInput / HID USB mode (Ubuntu)',
  batocera: 'GP2040-CE XInput / HID USB mode (Batocera)',
  switch: 'GP2040-CE Nintendo Switch USB mode',
  ps3: 'GP2040-CE PS3 USB mode',
};

export function checkPlatformCompatibility(
  profileId: EncoderProfileId,
  targetPlatform: string,
  options?: PlatformCompatibilityOptions,
): PlatformCompatibilityResult {
  if (!isEncoderProfileId(profileId))
    throw new Error(`Unsupported encoder profile "${String(profileId)}".`);
  const platform = targetPlatform.trim().toLowerCase();
  if (!platform) throw new Error('Target platform must be non-empty.');

  const multiStickRole: MultiStickRole = options?.multiStickRole ?? 'single-stick';
  const observed =
    options?.observedHostTrial === true ||
    Boolean(options?.observedPlatforms?.some((p) => p.trim().toLowerCase() === platform));
  const physicalHostTrial: PhysicalHostTrialStatus = observed ? 'user-observed' : 'not-tested';
  const profile = encoderProfiles[profileId];

  let compatible: boolean | 'hold';
  let verdict: CompatibilityVerdict;
  let documentationClaim: PlatformDocumentationClaim;
  let documentedInputMode: string;
  let explanation: string;
  const prerequisites: string[] = [...profile.setupPrerequisites];
  const optionalAccessories: string[] = [];
  const warnings: string[] = [];
  const conflicts: string[] = [...profile.conflicts];

  if (isBrookBoardVariantId(profileId)) {
    const spec = brookBoardSpecs[profileId];
    prerequisites.push(
      spec.firmwareNote.updaterHostRequirement,
      `Observed firmware: ${spec.firmwareNote.observedVersions.join(', ')} (never assumes pre-flashed firmware or writes to hardware).`,
    );
    optionalAccessories.push(...brookAccessories(spec));

    const claim = spec.platforms.find((p) => p.platformId === platform);
    if (claim) {
      documentationClaim = 'vendor-claimed-supported';
      documentedInputMode = claim.documentedInputMode;
      compatible = true;
      verdict = 'documented-supported';
      prerequisites.push(...claim.setupConditions);
      explanation = `${spec.model} vendor docs claim ${claim.label} (${claim.documentedInputMode}). Host trial: ${physicalHostTrial}.`;
    } else if (spec.excludedPlatforms.some((p) => p === platform)) {
      documentationClaim = 'excluded-by-vendor';
      documentedInputMode = `Excluded on ${spec.model}`;
      compatible = false;
      verdict = 'unsupported';
      explanation = `${spec.model} excludes "${platform}" (supports ${spec.platforms.map((p) => p.label).join(', ')} only). Do not inherit across models.`;
      warnings.push(explanation);
    } else {
      documentationClaim = 'unverified';
      documentedInputMode = `Not in ${spec.model} vendor table (unverified)`;
      compatible = 'hold';
      verdict = 'hold';
      explanation = `"${platform}" is unverified on ${spec.model} without a physical host trial.`;
      warnings.push(...spec.unverifiedHostsAndSoftware);
    }

    if (spec.firmwareNote.observedVersions.some((v) => v.includes('BETA'))) {
      warnings.push(
        `${spec.model} firmware (${spec.firmwareNote.observedVersions.join(', ')}) is beta-labeled.`,
      );
    }
    if (spec.ps5BluetoothOffOrModuleRequired) {
      warnings.push(
        'Mini PS5 requirement: disable PS5 Bluetooth unless an external Bluetooth module is installed.',
      );
    }
    if (spec.wireless) {
      warnings.push(
        'Gen-5W battery caution: verify JST 2.0 mm 3.7 V (≥ 1800 mAh) polarity and box contents.',
      );
    }
  } else if (profileId === 'gp2040-pico-r3') {
    optionalAccessories.push('External USB-A passthrough + auth dongle for PS4/PS5/Xbox hosts.');
    const mode = PICO_OPEN_MODES[platform];
    if (mode) {
      documentationClaim = 'community-firmware-mode';
      documentedInputMode = mode;
      compatible = true;
      verdict = 'documented-supported';
      explanation = `GP2040-CE documents ${mode}. Host trial: ${physicalHostTrial}.`;
    } else {
      documentationClaim = 'unverified';
      documentedInputMode = 'Requires external auth passthrough or unverified on bare Pico R3';
      compatible = 'hold';
      verdict = 'hold';
      explanation = `Bare Pico R3 with GP2040-CE cannot verify "${platform}" without external auth hardware or host trial.`;
      warnings.push(explanation);
    }
  } else {
    documentationClaim = 'manual-unverified';
    documentedInputMode = 'Unverified manual encoder';
    compatible = 'hold';
    verdict = 'hold';
    explanation = `Manual encoder has no bundled platform matrix for "${platform}".`;
    warnings.push(explanation);
  }

  let analogEmulationBlocked = false;
  if (multiStickRole !== 'single-stick') {
    analogEmulationBlocked = true;
    const isBrook = isBrookBoardVariantId(profileId);
    if (multiStickRole === 'wheel' || multiStickRole === 'pedal') {
      compatible = false;
      verdict = 'unsupported';
      explanation = `${profile.name} does not support ${multiStickRole}: LS/DPAD/RS stick emulation is mutually exclusive digital switching, not analog/quadrature ${multiStickRole} hardware.`;
      warnings.push(explanation);
    } else if (isBrook) {
      compatible = false;
      verdict = 'unsupported';
      explanation = `${profile.name} does not establish simultaneous twin-stick: Brook LS/DPAD/RS mode switching is mutually exclusive digital stick emulation, not dual-analog hardware.`;
      warnings.push(explanation);
    } else {
      compatible = 'hold';
      verdict = 'hold';
      explanation = `Analog stick emulation (LS/DPAD/RS) on ${profile.name} cannot establish simultaneous dual-analog twin-stick; review discrete digital switch inputs manually.`;
      warnings.push(explanation);
    }
  }

  return {
    profileId,
    targetPlatform: platform,
    multiStickRole,
    compatible,
    verdict,
    documentationClaim,
    documentedInputMode,
    physicalHostTrial,
    firmwareModified: false,
    prerequisites: dedupe(prerequisites),
    optionalAccessories: dedupe(optionalAccessories),
    warnings: dedupe(warnings),
    conflicts: dedupe(conflicts),
    analogEmulationBlocked,
    explanation,
  };
}

function findWireTerminal(
  board: Encoder,
  profileId: EncoderProfileId,
  action: string,
): { readonly terminal?: Terminal; readonly spec?: DocumentedTerminalSpec } {
  const profile = encoderProfiles[profileId];
  const canonical = profile.hasVerifiedPinout ? canonicalizeControlAction(action) : undefined;
  if (!canonical) return {};
  const matches = profile.terminals.filter(
    (t) => t.role === 'signal' && t.autoAssignable && t.canonicalAction === canonical,
  );
  const spec =
    matches.find((t) => t.connectorId === 'j-20pin' || t.connectorId === 'j-4pin-aux') ??
    matches[0];
  if (!spec) return {};
  if (profileId === 'gp2040-pico-r3' && spec.pinNumber !== null) {
    const byPos = board.terminals[spec.pinNumber - 1];
    if (byPos?.kind === 'signal') return { terminal: byPos, spec };
  }
  const match =
    board.terminals.find((t) => t.id === spec.id) ??
    board.terminals.find((t) => normGpio(t.gpio) === normGpio(spec.pinCode));
  return match ? { terminal: match, spec } : { spec };
}

function uniqueTag(base: string, used: Set<string>): string {
  const root = base.trim() || 'W';
  let tag = root;
  let n = 1;
  while (used.has(normKey(tag))) tag = `${root}-${++n}`;
  used.add(normKey(tag));
  return tag;
}

export function mapControlsToProfile(
  profileId: EncoderProfileId,
  controls: readonly ControlMappingRequest[],
  options: CreateCatalogEncoderOptions & {
    readonly plug?: string;
    readonly commonGroundChain?: boolean;
  },
): ProfileControlMappingResult {
  const board = createCatalogEncoder(profileId, options);
  const profile = encoderProfiles[profileId];
  const plug = options.plug ?? 'P1';
  const chain = options.commonGroundChain ?? profile.commonGround;
  const mapped: ControlMappingEntry[] = [];
  const held: ControlMappingEntry[] = [];
  const links: Link[] = [];
  const usedTags = new Set<string>();
  const claimed = new Set<string>();
  const grounds = board.terminals.filter((t) => t.kind === 'ground' && t.status === 'available');
  let gIdx = 0;
  let gRoot = '';
  let gRootSpec: DocumentedTerminalSpec | undefined;

  const hold = (req: ControlMappingRequest, heldReason: string, manualReviewPath: string) =>
    held.push({
      targetId: req.targetId,
      action: req.action,
      kind: req.kind,
      heldReason,
      manualReviewPath,
    });

  for (let i = 0; i < controls.length; i++) {
    const req = controls[i];
    if (!req) continue;
    const linkId = `map-${options.id.slice(0, 80)}-${i + 1}`;

    if (!profile.hasVerifiedPinout) {
      const gen5wTurbo =
        profileId === 'brook-gen5w-full' && canonicalizeControlAction(req.action) === 'TURBO';
      hold(
        req,
        gen5wTurbo
          ? GEN5W_SCREW_REASON
          : profile.kind === 'brook'
            ? brookUnverifiedReason(profile)
            : 'Unverified pinout.',
        gen5wTurbo
          ? GEN5W_SCREW_REVIEW
          : profile.kind === 'brook'
            ? brookUnverifiedReview(profile)
            : 'Document pinout manually.',
      );
      continue;
    }
    if (req.kind === 'power' || req.kind === 'lighting') {
      hold(req, `${req.kind} leads are never auto-assigned.`, 'Verify power/LED specs physically.');
      continue;
    }
    if (req.kind === 'ground') {
      const tag = uniqueTag(req.tag ?? `${plug}-G`, usedTags);
      if (chain && profile.commonGround && gRoot) {
        const link = makeLink(
          linkId,
          req.targetId,
          board.id,
          '',
          gRoot,
          '',
          tag,
          req.plug ?? plug,
          false,
        );
        links.push(link);
        mapped.push({
          targetId: req.targetId,
          action: req.action,
          kind: req.kind,
          ...(gRootSpec !== undefined ? { terminal: gRootSpec } : {}),
          link,
        });
        continue;
      }
      const gTerm = grounds[gIdx] ?? (profile.commonGround ? grounds[0] : undefined);
      if (!gTerm) {
        hold(req, `No available ground on ${profile.name}.`, 'Verify ground returns manually.');
        continue;
      }
      gIdx += 1;
      const gBoardIdx = board.terminals.indexOf(gTerm);
      const gPinMatch = /^(\d+)\s*·/.exec(gTerm.label);
      const gPinNum =
        profileId === 'gp2040-pico-r3'
          ? gBoardIdx >= 0
            ? gBoardIdx + 1
            : gPinMatch?.[1] !== undefined
              ? Number(gPinMatch[1])
              : null
          : null;
      const spec =
        profile.terminals.find((t) => t.id === gTerm.id) ??
        (gPinNum !== null ? profile.terminals.find((t) => t.pinNumber === gPinNum) : undefined) ??
        (gTerm.gpio.length > 0
          ? profile.terminals.find((t) => normGpio(t.pinCode) === normGpio(gTerm.gpio))
          : undefined);
      const link = makeLink(
        linkId,
        req.targetId,
        board.id,
        gTerm.id,
        '',
        '',
        tag,
        req.plug ?? plug,
        false,
      );
      if (!gRoot) {
        gRoot = link.id;
        gRootSpec = spec;
      }
      links.push(link);
      mapped.push({
        targetId: req.targetId,
        action: req.action,
        kind: req.kind,
        ...(spec !== undefined ? { terminal: spec } : {}),
        link,
      });
      continue;
    }

    const { terminal, spec } = findWireTerminal(board, profileId, req.action);
    if (!terminal || !spec || terminal.status !== 'available' || claimed.has(terminal.id)) {
      hold(
        req,
        terminal && claimed.has(terminal.id)
          ? `Terminal ${terminal.label} already claimed.`
          : `No available signal pin matches "${req.action}".`,
        'Assign a documented action or map manually.',
      );
      continue;
    }
    claimed.add(terminal.id);
    const link = makeLink(
      linkId,
      req.targetId,
      board.id,
      terminal.id,
      '',
      req.action,
      uniqueTag(req.tag ?? `${plug}-S`, usedTags),
      req.plug ?? plug,
      true,
    );
    links.push(link);
    mapped.push({
      targetId: req.targetId,
      action: req.action,
      kind: req.kind,
      terminal: spec,
      link,
    });
  }

  return { profileId, board, mapped, held, links, wiring: { boards: [board], links } };
}

function inferKind(link: Link, targets: ReadonlyMap<string, WireTarget>): WireKind {
  const t = targets.get(link.target);
  if (t && t.kind !== 'external') return t.kind;
  if (link.target.endsWith(':ground') || (!link.action.trim() && Boolean(link.via)))
    return 'ground';
  if (link.target.endsWith(':power')) return 'power';
  if (link.target.endsWith(':lighting')) return 'lighting';
  return 'signal';
}

function inferAction(link: Link, targets: ReadonlyMap<string, WireTarget>): string {
  if (link.action.trim()) return link.action.trim();
  const t = targets.get(link.target);
  if (!t) return '';
  if (t.role?.trim()) return t.role.trim();
  if (/^(Up|Down|Left|Right)$/.test(t.label)) return t.label;
  return /^Coin switch/i.test(t.label) ? 'Coin' : '';
}

export function previewEncoderProfileSwap(
  currentWiring: Wiring,
  panels: readonly WirePanel[],
  encoderId: string,
  targetProfileId: EncoderProfileId,
  options?: EncoderProfileSwapOptions,
): EncoderProfileSwapPreview {
  if (!isEncoderProfileId(targetProfileId))
    throw new Error(`Unsupported target profile "${String(targetProfileId)}".`);
  const idx = currentWiring.boards.findIndex((b) => b.id === encoderId);
  const origBoard = idx >= 0 ? currentWiring.boards[idx] : undefined;
  if (!origBoard) throw new Error(`Encoder "${encoderId}" not found in wiring.`);

  const before = structuredClone(currentWiring);
  const after = structuredClone(currentWiring);
  const existing = after.boards[idx];
  if (!existing) throw new Error(`Encoder "${encoderId}" not found in wiring.`);

  const fromProfileId = detectEncoderProfileId(origBoard);
  const replacementBase = createCatalogEncoder(targetProfileId, {
    id: encoderId,
    ...(options?.name !== undefined ? { name: options.name } : {}),
    ...(options?.player !== undefined ? { player: options.player } : {}),
    ...(options?.meta !== undefined ? { meta: options.meta } : {}),
  });
  const replacement: Encoder = {
    ...replacementBase,
    ...(existing.mount !== undefined ? { mount: structuredClone(existing.mount) } : {}),
  };
  const replacementMeta = encoderMetaStore.get(replacementBase);
  if (replacementMeta) encoderMetaStore.set(replacement, structuredClone(replacementMeta));
  after.boards[idx] = replacement;
  currentWiring.boards.forEach((orig, i) => {
    const origMeta = encoderMetaStore.get(orig);
    if (!origMeta) return;
    const beforeBoard = before.boards[i];
    if (beforeBoard) encoderMetaStore.set(beforeBoard, structuredClone(origMeta));
    if (i !== idx) {
      const afterBoard = after.boards[i];
      if (afterBoard) encoderMetaStore.set(afterBoard, structuredClone(origMeta));
    }
  });

  const targetInspection = inspectEncoderTerminals(replacement, 'front');
  const platformCheck =
    options?.targetPlatform !== undefined
      ? checkPlatformCompatibility(targetProfileId, options.targetPlatform, {
          ...(options.multiStickRole !== undefined
            ? { multiStickRole: options.multiStickRole }
            : {}),
        })
      : undefined;

  const panelList = [...panels];
  const targets = new Map(panels.flatMap((p) => p.targets.map((t) => [t.id, t] as const)));
  const newPins = new Map(replacement.terminals.map((t) => [t.id, t] as const));

  const preservedLockedIds: string[] = [];
  const remappedIds: string[] = [];
  const conflictIds: string[] = [];
  const conflicts: EncoderProfileSwapConflict[] = [];
  const holdReasons: string[] = [];
  const siblingIdsUntouched: string[] = [];

  if (!targetInspection.hasVerifiedPinout) {
    for (const u of targetInspection.unknowns)
      if (u.code === 'missing-pinout') holdReasons.push(u.message);
  }
  if (targetProfileId === 'brook-gen5w-full')
    holdReasons.push(...encoderProfiles['brook-gen5w-full'].conflicts);
  if (platformCheck && platformCheck.compatible !== true) {
    holdReasons.push(platformCheck.explanation);
    if (platformCheck.compatible === false) {
      conflicts.push({
        linkId: '',
        tag: replacement.name,
        targetId: platformCheck.targetPlatform,
        action: platformCheck.multiStickRole,
        kind: 'platform-incompatible',
        reason: platformCheck.explanation,
      });
    }
  }

  const addConflict = (
    link: Link,
    action: string,
    kind: EncoderProfileSwapConflict['kind'],
    reason: string,
  ) => {
    if (!conflictIds.includes(link.id)) conflictIds.push(link.id);
    conflicts.push({ linkId: link.id, tag: link.tag, targetId: link.target, action, kind, reason });
    holdReasons.push(`${link.tag} · ${reason}`);
  };

  const claimedSig = new Set<string>();
  const claimedGnd = new Set<string>();
  const unlocked: Link[] = [];

  for (const link of after.links) {
    if (link.board !== encoderId) {
      siblingIdsUntouched.push(link.id);
      continue;
    }
    if (isDormantTarget(link.target, panelList)) continue;
    if (!isLocked(link)) {
      unlocked.push(link);
      continue;
    }
    preservedLockedIds.push(link.id);
    const kind = inferKind(link, targets);
    const action = inferAction(link, targets);
    if (link.via) {
      if (!replacement.common)
        addConflict(
          link,
          action,
          'locked-lead',
          `Locked ground chain needs common ground on ${replacement.name}.`,
        );
      continue;
    }
    const pin = link.pin ? newPins.get(link.pin) : undefined;
    if (!pin)
      addConflict(
        link,
        action,
        'locked-lead',
        `Locked pin "${link.pin || '(none)'}" missing on ${replacement.name}.`,
      );
    else if (pin.status !== 'available') {
      addConflict(
        link,
        action,
        pin.status === 'unknown' ? 'unknown-terminal' : 'reserved-pin',
        `Locked pin ${pin.label} is ${pin.status}.`,
      );
    } else if (pin.kind !== kind) {
      addConflict(
        link,
        action,
        'locked-lead',
        `Locked lead needs ${kind}; ${pin.label} is ${pin.kind}.`,
      );
    } else if (kind === 'signal') claimedSig.add(pin.id);
    else if (kind === 'ground') claimedGnd.add(pin.id);
  }

  const availGnds = replacement.terminals.filter(
    (t) => t.kind === 'ground' && t.status === 'available',
  );

  for (const link of unlocked) {
    const kind = inferKind(link, targets);
    const action = inferAction(link, targets);

    if (!targetInspection.hasVerifiedPinout) {
      link.pin = '';
      if (link.via && !replacement.common) link.via = '';
      const gen5wTurbo =
        targetProfileId === 'brook-gen5w-full' && canonicalizeControlAction(action) === 'TURBO';
      addConflict(
        link,
        action,
        gen5wTurbo ? 'unknown-terminal' : 'missing-pinout',
        gen5wTurbo ? GEN5W_SCREW_REASON : `${replacement.name} has no verified pinout.`,
      );
      continue;
    }
    if (kind === 'power' || kind === 'lighting') {
      link.pin = '';
      addConflict(link, action, 'reserved-pin', `${kind} lead cannot be auto-remapped.`);
      continue;
    }
    if (kind === 'ground') {
      if (link.via) {
        if (replacement.common) remappedIds.push(link.id);
        else {
          link.via = '';
          link.pin = '';
          addConflict(link, action, 'missing-pinout', 'Chained ground requires common ground.');
        }
        continue;
      }
      const same = link.pin ? newPins.get(link.pin) : undefined;
      const gnd =
        same?.kind === 'ground' && same.status === 'available'
          ? same
          : (availGnds.find((g) => !claimedGnd.has(g.id)) ??
            (replacement.common ? availGnds[0] : undefined));
      if (!gnd) {
        link.pin = '';
        addConflict(
          link,
          action,
          'no-matching-terminal',
          `No available ground on ${replacement.name}.`,
        );
        continue;
      }
      claimedGnd.add(gnd.id);
      link.pin = gnd.id;
      remappedIds.push(link.id);
      continue;
    }

    const { terminal, spec } = findWireTerminal(replacement, targetProfileId, action);
    if (!terminal || !spec) {
      link.pin = '';
      addConflict(
        link,
        action,
        'no-matching-terminal',
        `No matching signal pin for "${action || link.target}".`,
      );
      continue;
    }
    if (terminal.status !== 'available' || claimedSig.has(terminal.id)) {
      link.pin = '';
      addConflict(
        link,
        action,
        terminal.status === 'unknown'
          ? 'unknown-terminal'
          : terminal.status !== 'available'
            ? 'reserved-pin'
            : 'no-matching-terminal',
        terminal.status !== 'available'
          ? `Terminal ${terminal.label} is ${terminal.status}.`
          : `Terminal ${terminal.label} already claimed.`,
      );
      continue;
    }
    claimedSig.add(terminal.id);
    link.pin = terminal.id;
    remappedIds.push(link.id);
  }

  return {
    encoderId,
    fromProfileId,
    toProfileId: targetProfileId,
    before,
    after,
    preservedLockedIds,
    remappedIds,
    conflictIds,
    conflicts,
    holdReasons: dedupe(holdReasons),
    siblingIdsUntouched,
    ...(platformCheck !== undefined ? { platformCheck } : {}),
    targetInspection,
    firmwareModified: false,
  };
}
