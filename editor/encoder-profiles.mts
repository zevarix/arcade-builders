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
import { gpEncoder } from './wire-presets.mjs';
import {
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
  readonly panelId?: string;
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
  'Mini solder-pad pinout requires physical or breakout verification before auto-assign.';
const MINI_REVIEW = 'Verify physical Mini PCB or breakout schematic; map manually.';
const FULL_UNVERIFIED_REASON =
  '20-pin cable listed, but no model layout drawing or pin verification exists — confirm physical PCB silkscreen before auto-assign.';
const FULL_UNVERIFIED_REVIEW = 'Confirm physical PCB silkscreen and pinout before wiring.';
const GEN5W_SCREW_REASON = 'Gen-5W docs do not confirm populated screw terminals or pin order.';
const GEN5W_SCREW_REVIEW = 'Verify whether screw terminals are fitted, or use J20/J4.';
const J20_KEY_NOTE =
  'Brook/OSC Pins 1–2 = +5V VCC; Focus Attack numbers VCC as 19–20 — confirm PCB key';
const J20_HEADER_LABEL = `2×10 20-Pin Header (2.54 mm; ${J20_KEY_NOTE})`;
const J20_ORIENTATION_NOTE = `${J20_KEY_NOTE}.`;
const SCREW_SILKSCREEN_NOTE =
  'Match PCB silkscreen label directly; strip order varies by revision and is not numbered 1..21.';
const UNDERSIDE_SILKSCREEN_NOTE = 'Underside: unnumbered block not reversed; match PCB silkscreen.';
const UNDERSIDE_NOTICE =
  'Underside view: dual-row columns mirrored horizontally, numbered single-row headers reversed, unnumbered silkscreen matched directly. Confirm Pin 1 / VCC key.';
const FRONT_USB_RIGHT = 'Component side, USB-B on right short edge (';
const NO_SW = 'never assign switches.';
const SOLD_SEP = ' (sold separately).';
const PICO_HDR = '2×20 Raspberry Pi Pico R3 Header';
const PICO_HID = 'GP2040-CE XInput / HID USB mode';
const MANUAL_TERM = 'Manual / Custom Terminals';
const STICK_EMU = 'LS/DPAD/RS stick emulation is mutually exclusive digital switching, not ';

const MODE_AL = 'Active-low digital ';
const MODE_DIR = `${MODE_AL}switch (LS/DPAD/RS)`;
const MODE_ACT = `${MODE_AL}action switch`;
const MODE_OPT = `${MODE_AL}option switch`;
const MODE_GND = 'Common ground';
const MODE_VCC = 'Reserved +5V supply rail';
const LABEL_VCC = 'VCC (+5V Reserved)';
const LABEL_GND = 'GND (Common)';
const REASON_VCC = `Reserved +5V VCC pin; ${NO_SW}`;
const REVIEW_VCC = 'Leave unused for passive switches or verify +5V limits physically.';

const PICO_REF = gpEncoder();
const encoderMetaStore = new WeakMap<Encoder, EncoderCatalogMeta>();

const brookUnverifiedReason = (profile: EncoderProfile): string =>
  profile.formFactor === 'mini' ? MINI_REASON : FULL_UNVERIFIED_REASON;
const brookUnverifiedReview = (profile: EncoderProfile): string =>
  profile.formFactor === 'mini' ? MINI_REVIEW : FULL_UNVERIFIED_REVIEW;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function isProfileId(value: string): value is EncoderProfileId {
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

function canonAction(input: string): string | undefined {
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
  const out: Mutable<DocumentedTerminalSpec> = {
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
  };
  if (extra?.canonicalAction !== undefined) out.canonicalAction = extra.canonicalAction;
  if (extra?.reason !== undefined) out.reason = extra.reason;
  if (extra?.manualReviewPath !== undefined) out.manualReviewPath = extra.manualReviewPath;
  if (extra?.headerRow !== undefined) out.headerRow = extra.headerRow;
  if (extra?.headerSide !== undefined) out.headerSide = extra.headerSide;
  return out;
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
  const out: Mutable<InspectedTerminalRow> = {
    id: overrides?.id ?? base.id,
    connectorId: base.connectorId,
    connectorLabel: base.connectorLabel,
    pinNumber: base.pinNumber,
    pinCode: overrides?.pinCode ?? base.pinCode,
    signalLabel: overrides?.signalLabel ?? base.signalLabel,
    role: overrides?.role ?? base.role,
    wireKind: overrides?.wireKind ?? base.wireKind,
    status: overrides?.status ?? base.status,
    mode: base.mode,
    sourceRevision: base.sourceRevision,
    firmwareAssumption: base.firmwareAssumption,
    autoAssignable: overrides?.autoAssignable ?? base.autoAssignable,
    orientation,
  };
  if (base.canonicalAction !== undefined) out.canonicalAction = base.canonicalAction;
  if (base.headerRow !== undefined) out.headerRow = base.headerRow;
  if (base.headerSide !== undefined) out.visualSide = base.headerSide;
  if (base.reason !== undefined) out.reason = base.reason;
  if (base.manualReviewPath !== undefined) out.manualReviewPath = base.manualReviewPath;
  return out;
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

function badMeta(msg: string): never {
  throw new Error(`Invalid encoder metadata: ${msg}`);
}

function validateMetaId(raw: unknown, field: string): string {
  if (
    typeof raw !== 'string' ||
    !raw ||
    raw.length > 80 ||
    UNSAFE_HTML.test(raw) ||
    !CANONICAL_ID.test(raw)
  ) {
    badMeta(`${field} expected canonical ID.`);
  }
  return raw;
}

function validateMetaIdList(raw: unknown, field: string): readonly string[] {
  if (
    !Array.isArray(raw) ||
    raw.length > MAX_META_ARRAY ||
    Reflect.ownKeys(raw).length !== raw.length + 1
  ) {
    badMeta(`${field} expected array of up to ${MAX_META_ARRAY} IDs.`);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (let idx = 0; idx < raw.length; idx++) {
    const desc = Object.getOwnPropertyDescriptor(raw, String(idx));
    if (!desc?.enumerable || !Object.hasOwn(desc, 'value')) {
      badMeta(`${field}[${idx}] must be an own data element.`);
    }
    const id = validateMetaId(desc.value, `${field}[${idx}]`);
    if (seen.has(id)) badMeta(`duplicate ${field} "${id}".`);
    seen.add(id);
    out.push(id);
  }
  return out;
}

function validateMeta(raw: unknown): EncoderCatalogMeta {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    badMeta('expected plain object.');
  }
  const proto: unknown = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) {
    badMeta('expected plain data object.');
  }
  const rec: Record<string, unknown> = {};
  for (const key of Reflect.ownKeys(raw)) {
    if (typeof key !== 'string' || !META_KEYS.has(key)) {
      badMeta(`unknown key "${String(key)}".`);
    }
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc?.enumerable || !Object.hasOwn(desc, 'value')) {
      badMeta(`"${key}" must be an own data property.`);
    }
    rec[key] = desc.value;
  }
  const rawVariant = rec['variantId'];
  if (typeof rawVariant !== 'string' || !isProfileId(rawVariant)) {
    badMeta('invalid variantId.');
  }
  const out: Mutable<EncoderCatalogMeta> = { variantId: rawVariant };
  if ('harnessIds' in rec) out.harnessIds = validateMetaIdList(rec['harnessIds'], 'harnessIds');
  if ('adapterIds' in rec) out.adapterIds = validateMetaIdList(rec['adapterIds'], 'adapterIds');
  if ('usbPassThroughId' in rec)
    out.usbPassThroughId = validateMetaId(rec['usbPassThroughId'], 'usbPassThroughId');
  if ('observedPlatforms' in rec)
    out.observedPlatforms = validateMetaIdList(rec['observedPlatforms'], 'observedPlatforms');
  if ('breakoutNote' in rec) {
    const clean = validateSafeText(rec['breakoutNote'], 240, 'breakoutNote');
    if (UNSAFE_HTML.test(clean)) badMeta('unsafe breakoutNote.');
    out.breakoutNote = clean;
  }
  return out;
}

// Exact official Brook Fighting Board / OSC H1 2×10 20-pin header pinout
// (Pins 1–2 at +5V VCC end; Focus Attack's 20-pin harness guide numbers from the directional end).
// Compact tuple specs: [pin, label, canonicalAction, role?, mode?]
const BROOK_20PIN: readonly (readonly [number, string, string | null, TerminalRole?, string?])[] = [
  [1, LABEL_VCC, null, 'power', MODE_VCC],
  [2, LABEL_VCC, null, 'power', MODE_VCC],
  [3, LABEL_GND, null, 'ground', MODE_GND],
  [4, LABEL_GND, null, 'ground', MODE_GND],
  [5, '4K (L2 / LT / ZL)', '4K'],
  [6, '3K (R2 / RT / ZR)', '3K'],
  [7, '2K (Circle / B / A)', '2K'],
  [8, '1K (Cross / A / B)', '1K'],
  [9, LABEL_GND, null, 'ground', MODE_GND],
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
        role === 'ground' ? MODE_GND : `${MODE_AL}aux switch`,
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
        LABEL_VCC,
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
        'Screw Terminal Blocks (Unconfirmed)',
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
      'Optional WS2812B header',
      `LED header; ${NO_SW}`,
      'Verify LED ratings/pinout.',
    ],
    [
      'j-oled-1',
      'j-oled',
      'OLED Display Header',
      'J-OLED',
      'OLED Display (Reserved)',
      'reserved',
      'signal',
      'Optional OLED header',
      `OLED header; ${NO_SW}`,
      'Verify OLED pinout.',
    ],
    [
      'j-usb-b-1',
      'j-usb-b',
      'USB-B Host Port',
      'J-USB',
      'USB-B Host Port (Reserved)',
      'reserved',
      'power',
      'USB-B host port',
      `USB-B port; ${NO_SW}`,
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
            '3.7 V (≥ 1800 mAh) JST 2.0 mm input',
            `Check JST 2.0 mm polarity. ${spec.conflicts[0] ?? ''}`.trim(),
            'Verify JST 2.0 mm polarity and box contents before connecting a 3.7 V battery.',
          ],
          [
            'j-antenna-1',
            'j-antenna',
            'Wireless Antenna Connector',
            'J-ANT',
            'Wireless Antenna (Reserved)',
            'reserved',
            'signal',
            'RF antenna jack (Antenna Set ×1)',
            `RF antenna jack; ${NO_SW}`,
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
        ? `${FRONT_USB_RIGHT}matching gen-5-layout.png; verify orientation on physical PCB)`
        : `${FRONT_USB_RIGHT}verify PCB orientation; no layout drawing)`,
    pinOrderUnderside: isMini
      ? 'Underside Mini pads: verify against physical PCB silkscreen.'
      : `Underside (USB-B left): J20 mirrors columns (even 2–20 left, odd 1–19 right; ${J20_KEY_NOTE}); J4 reverses 4–1; match screw silkscreen directly.`,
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
    breakoutOrSolderingRequired: true,
    connectors: [
      {
        id: 'pico-header',
        label: PICO_HDR,
        kind: 'solder-pad',
        installed: 'solder-pads-only',
        pitchMm: 2.54,
        pinCount: 40,
        dualRow: true,
        notes:
          'Bare Pico R3 pin rows are unpopulated (unlike Pico H); requires user-fitted 2.54 mm pin headers, breakout, or direct soldering.',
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
      const action = canonAction(rawRole);
      const isLeft = pin <= 20;
      return makeSpec(
        `pico-pin-${pin}`,
        'pico-header',
        `${PICO_HDR} (2.54 mm)`,
        pin,
        t.gpio || `PIN-${pin}`,
        rawRole,
        role,
        t.kind,
        status,
        role === 'signal'
          ? 'GP2040-CE GPIO'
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
                reason: `Pin ${pin} (${t.gpio || rawRole}) is ${status}; excluded from auto-assign.`,
                manualReviewPath: 'Confirm pin in GP2040-CE Web Configurator.',
              }
            : {}),
        },
      );
    }),
    setupPrerequisites: [
      'Verify flashed GP2040-CE release and Web Configurator overrides before wiring.',
      'PS4/PS5/Xbox auth requires an external USB passthrough + dongle (not on bare Pico R3).',
    ],
    documentedFeatures: ['Open-source GP2040-CE firmware', '40-pin Pico R3 map with common ground'],
    conflicts: [],
    missingEvidence: ['Console auth passthrough and fitted header/breakout are build-dependent.'],
  };
}

function buildManualProfile(): EncoderProfile {
  const rev = 'User-supplied datasheet required';
  const fw = 'Unverified custom/manual firmware.';
  const review = 'Record datasheet source, revision, firmware, and verified terminals.';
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
    pinOrderFront: 'Record pin numbering direction from board datasheet.',
    pinOrderUnderside: 'Verify mirrored underside pin order on physical PCB.',
    commonGround: false,
    hasVerifiedPinout: false,
    breakoutOrSolderingRequired: false,
    connectors: [
      {
        id: 'manual-terminal',
        label: MANUAL_TERM,
        kind: 'unknown',
        installed: 'custom',
        pinCount: null,
        dualRow: false,
        notes: 'User-defined terminals; verify labels, polarity, and ground path.',
      },
    ],
    terminals: [
      makeSpec(
        'manual-input-1',
        'manual-terminal',
        MANUAL_TERM,
        null,
        'IN-1',
        'Input 1',
        'unknown',
        'signal',
        'unknown',
        'Unverified manual terminal',
        rev,
        fw,
        { reason: 'Manual terminals start unverified.', manualReviewPath: review },
      ),
      makeSpec(
        'manual-return-1',
        'manual-terminal',
        MANUAL_TERM,
        null,
        'RET-1',
        'Return 1',
        'unknown',
        'ground',
        'unknown',
        'Unverified manual return',
        rev,
        fw,
        { reason: 'Manual returns start unverified.', manualReviewPath: review },
      ),
    ],
    setupPrerequisites: [
      review,
      'Confirm common-ground vs isolated-return behavior before sharing returns.',
    ],
    documentedFeatures: ['Manual terminal definitions for third-party encoders'],
    conflicts: [],
    missingEvidence: ['No bundled pinout or platform matrix for manual encoders.'],
  };
}

const profiles: Readonly<Record<EncoderProfileId, EncoderProfile>> = {
  'brook-gen5-full': buildBrookProfile('brook-gen5-full'),
  'brook-gen5-mini': buildBrookProfile('brook-gen5-mini'),
  'brook-gen5x-full': buildBrookProfile('brook-gen5x-full'),
  'brook-gen5x-mini': buildBrookProfile('brook-gen5x-mini'),
  'brook-gen5w-full': buildBrookProfile('brook-gen5w-full'),
  'gp2040-pico-r3': buildPicoProfile(),
  'manual-encoder': buildManualProfile(),
};

export function listEncoderProfiles(): readonly EncoderProfile[] {
  return ENCODER_PROFILE_IDS.map((id) => profiles[id]);
}

export function getEncoderProfile(id: string): EncoderProfile | undefined {
  return isProfileId(id) ? profiles[id] : undefined;
}

function getMeta(encoder: Encoder): EncoderCatalogMeta | undefined {
  return encoder.meta ?? encoderMetaStore.get(encoder);
}

function detectId(encoder: Encoder): EncoderProfileId {
  const meta = getMeta(encoder);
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

function createBoard(profileId: EncoderProfileId, options: CreateCatalogEncoderOptions): Encoder {
  if (!isProfileId(profileId))
    throw new Error(`Unsupported encoder profile "${String(profileId)}".`);
  if (typeof options.id !== 'string' || !WIRE_ID.test(options.id)) {
    throw new Error('Invalid encoder id: expected 1–96 ASCII letters, digits, _ or -.');
  }
  const meta = validateMeta({
    ...(options.meta ?? {}),
    variantId: options.meta?.variantId ?? profileId,
  });
  if (meta.variantId !== profileId)
    throw new Error(`Metadata variantId "${meta.variantId}" mismatches "${profileId}".`);

  const profile = profiles[profileId];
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
      ? { ...gpEncoder(), id: options.id, name: boardName, meta }
      : profileId === 'manual-encoder'
        ? { ...newEncoder(), id: options.id, name: boardName, meta }
        : {
            id: options.id,
            name: boardName,
            meta,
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

function inspectTerminals(
  profileOrEncoder: EncoderProfileId | Encoder,
  orientation: TerminalOrientation = 'front',
  links: readonly Link[] = [],
): TerminalInspectionResult {
  const isId = typeof profileOrEncoder === 'string';
  if (isId && !isProfileId(profileOrEncoder)) {
    throw new Error(`Unsupported encoder profile "${String(profileOrEncoder)}".`);
  }
  const profileId = isId ? profileOrEncoder : detectId(profileOrEncoder);
  const profile = profiles[profileId];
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
    const issue: Mutable<TerminalInspectionIssue> = {
      code,
      severity,
      connectorId,
      message,
      manualReviewPath,
    };
    if (terminalId !== undefined) issue.terminalId = terminalId;
    if (pinCode !== undefined) issue.pinCode = pinCode;
    target.push(issue);
  };

  const boardProvenanceMissing =
    board !== undefined &&
    (!board.source.trim() || !board.order.trim() || board.terminals.length === 0);
  const hasVerifiedPinout = profile.hasVerifiedPinout && !boardProvenanceMissing;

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
      const byPin = !codeKey ? specByPin.get(idx + 1) : undefined;
      const spec =
        specById.get(t.id) ??
        (codeKey ? specByCode.get(codeKey) : undefined) ??
        (byPin !== undefined && t.label.startsWith(`${idx + 1} · `) ? byPin : undefined);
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
          spec.role === 'reserved') &&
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
      const rowStatus: TerminalDocStatus = reservedOverridden
        ? 'reserved'
        : !spec || boardProvenanceMissing || (!hasVerifiedPinout && docStatus === 'documented')
          ? 'unknown'
          : docStatus;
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
          rowStatus,
          'Custom terminal',
          board.source || profile.sourceRevision,
          board.firmware || profile.firmwareAssumption,
          {
            reason: 'Undocumented terminal; not in profile pinout.',
            manualReviewPath: 'Verify this terminal physically before assigning.',
          },
        );
      const autoAssignable =
        !dupCode &&
        !dupLabel &&
        !reservedOverridden &&
        hasVerifiedPinout &&
        spec !== undefined &&
        spec.autoAssignable &&
        autoAllowed(role, rowStatus);

      return makeInspectedRow(fallbackSpec, orientation, {
        id: t.id,
        pinCode,
        signalLabel: spec?.signalLabel ?? t.label,
        role,
        wireKind: t.kind,
        status: rowStatus,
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

  if (!hasVerifiedPinout) {
    pushIssue(
      unknowns,
      'missing-pinout',
      'unknown',
      profile.connectors[0]?.id ?? 'custom',
      profile.kind === 'brook' && !profile.hasVerifiedPinout
        ? `${boardName} · ${brookUnverifiedReason(profile)}`
        : `${boardName} · Missing verified pinout, source, or pin order.`,
      profile.kind === 'brook' && !profile.hasVerifiedPinout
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
      ? `Brook Fighting Board Cable 20-pin + 4-pin .110" harness${SOLD_SEP}`
      : 'Breakout board or header soldering required for 20-pin harness.',
  ];
  if (acc.rgbLed === 'documented-header') out.push(`Optional WS2812B RGB-LED${SOLD_SEP}`);
  if (acc.oledDisplay === 'documented-header') out.push(`Optional OLED display${SOLD_SEP}`);
  if (acc.bluetoothModuleNote) out.push(acc.bluetoothModuleNote);
  if (acc.wirelessBatteryNote) out.push(acc.wirelessBatteryNote);
  if (acc.wirelessAntennaNote) out.push(acc.wirelessAntennaNote);
  return out;
}

const PICO_OPEN_MODES: Readonly<Record<string, string>> = {
  pc: 'GP2040-CE XInput / DirectInput / HID USB mode',
  'steam-deck': `${PICO_HID} (SteamOS)`,
  linux: `${PICO_HID} (Linux)`,
  ubuntu: `${PICO_HID} (Ubuntu)`,
  batocera: `${PICO_HID} (Batocera)`,
  switch: 'GP2040-CE Nintendo Switch USB mode',
  ps3: 'GP2040-CE PS3 USB mode',
};

function checkPlatform(
  profileId: EncoderProfileId,
  targetPlatform: string,
  options?: PlatformCompatibilityOptions,
): PlatformCompatibilityResult {
  if (!isProfileId(profileId))
    throw new Error(`Unsupported encoder profile "${String(profileId)}".`);
  const platform = targetPlatform.trim().toLowerCase();
  if (!platform) throw new Error('Target platform must be non-empty.');

  const multiStickRole: MultiStickRole = options?.multiStickRole ?? 'single-stick';
  const observed =
    options?.observedHostTrial === true ||
    Boolean(options?.observedPlatforms?.some((p) => p.trim().toLowerCase() === platform));
  const physicalHostTrial: PhysicalHostTrialStatus = observed ? 'user-observed' : 'not-tested';
  const profile = profiles[profileId];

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
      `Observed firmware: ${spec.firmwareNote.observedVersions.join(', ')} (not pre-flashed; read-only).`,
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
        'Mini PS5: disable PS5 Bluetooth unless an external Bluetooth module is installed.',
      );
    }
    if (spec.wireless) {
      warnings.push(
        'Gen-5W battery caution: verify JST 2.0 mm 3.7 V (≥ 1800 mAh) polarity and box contents.',
      );
    }
  } else if (profileId === 'gp2040-pico-r3') {
    optionalAccessories.push('External USB-A passthrough + auth dongle for PS4/PS5/Xbox.');
    const mode = Object.hasOwn(PICO_OPEN_MODES, platform) ? PICO_OPEN_MODES[platform] : undefined;
    if (mode !== undefined) {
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
      explanation = `Bare Pico R3 cannot verify "${platform}" without external auth hardware or host trial.`;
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
      explanation = `${profile.name} does not support ${multiStickRole}: ${STICK_EMU}analog/quadrature ${multiStickRole} hardware.`;
      warnings.push(explanation);
    } else if (isBrook) {
      compatible = false;
      verdict = 'unsupported';
      explanation = `${profile.name} does not establish twin-stick: ${STICK_EMU}dual-analog hardware.`;
      warnings.push(explanation);
    } else {
      compatible = 'hold';
      verdict = 'hold';
      explanation = `${profile.name}: ${STICK_EMU}dual-analog twin-stick; review discrete switches manually.`;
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
  const profile = profiles[profileId];
  const canonical = profile.hasVerifiedPinout ? canonAction(action) : undefined;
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

function fnvHex(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

function requestScope(req: ControlMappingRequest, defaultPlug: string): string {
  const reqPlug = (req.plug ?? defaultPlug).trim();
  const explicit = req.panelId?.trim();
  if (explicit) return `${explicit}|${reqPlug}`;
  const parts = req.targetId.replace(/:mechanism-\d+(?=:[^:]+$)/, '').split(':');
  return `${parts.length >= 3 ? parts.slice(0, -2).join(':') : ''}|${reqPlug}`;
}

export function mapControlsToProfile(
  profileId: EncoderProfileId,
  controls: readonly ControlMappingRequest[],
  options: CreateCatalogEncoderOptions & {
    readonly plug?: string;
    readonly commonGroundChain?: boolean;
  },
): ProfileControlMappingResult {
  const board = createBoard(profileId, options);
  const profile = profiles[profileId];
  const plug = options.plug ?? 'P1';
  const chain = options.commonGroundChain ?? profile.commonGround;
  const idBase =
    options.id.length > 64 ? `${options.id.slice(0, 55)}-${fnvHex(options.id)}` : options.id;
  const mapped: ControlMappingEntry[] = [];
  const held: ControlMappingEntry[] = [];
  const links: Link[] = [];
  const usedTags = new Set<string>();
  const claimed = new Set<string>();
  const grounds = board.terminals.filter((t) => t.kind === 'ground' && t.status === 'available');
  const claimedGroundPins = new Set<string>();
  const scopeFirstGround = new Map<string, Terminal>();
  const groundRoots = new Map<
    string,
    { readonly id: string; readonly spec: DocumentedTerminalSpec | undefined }
  >();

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
    const linkId = `map-${idBase}-${i + 1}`;
    const reqPlug = req.plug ?? plug;

    if (!profile.hasVerifiedPinout) {
      const gen5wTurbo = profileId === 'brook-gen5w-full' && canonAction(req.action) === 'TURBO';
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
      const scope = requestScope(req, plug);
      const tag = uniqueTag(req.tag ?? `${reqPlug}-G`, usedTags);
      const scopeRoot = groundRoots.get(scope);
      if (chain && profile.commonGround && scopeRoot) {
        const link = makeLink(
          linkId,
          req.targetId,
          board.id,
          '',
          scopeRoot.id,
          '',
          tag,
          reqPlug,
          false,
        );
        links.push(link);
        mapped.push({
          targetId: req.targetId,
          action: req.action,
          kind: req.kind,
          ...(scopeRoot.spec !== undefined ? { terminal: scopeRoot.spec } : {}),
          link,
        });
        continue;
      }
      const gTerm =
        grounds.find((g) => !claimedGroundPins.has(g.id)) ??
        (!chain && profile.commonGround ? scopeFirstGround.get(scope) : undefined);
      if (!gTerm) {
        hold(
          req,
          grounds.length > 0
            ? 'Do not share one encoder ground chain across separate detachable panels/players.'
            : `No available ground on ${profile.name}.`,
          'Assign an independent encoder or dedicated ground return for each detachable panel/plug.',
        );
        continue;
      }
      claimedGroundPins.add(gTerm.id);
      if (!scopeFirstGround.has(scope)) scopeFirstGround.set(scope, gTerm);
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
      const link = makeLink(linkId, req.targetId, board.id, gTerm.id, '', '', tag, reqPlug, false);
      if (!scopeRoot) groundRoots.set(scope, { id: link.id, spec });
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
      uniqueTag(req.tag ?? `${reqPlug}-S`, usedTags),
      reqPlug,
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

function carryMeta(source: EncoderCatalogMeta, sameProfile: boolean): Partial<EncoderCatalogMeta> {
  const next: Mutable<Partial<EncoderCatalogMeta>> = {};
  if (source.harnessIds !== undefined) next.harnessIds = [...source.harnessIds];
  if (source.adapterIds !== undefined) next.adapterIds = [...source.adapterIds];
  if (source.usbPassThroughId !== undefined) next.usbPassThroughId = source.usbPassThroughId;
  if (source.breakoutNote !== undefined) next.breakoutNote = source.breakoutNote;
  if (sameProfile && source.observedPlatforms !== undefined)
    next.observedPlatforms = [...source.observedPlatforms];
  return next;
}

export function previewEncoderProfileSwap(
  currentWiring: Wiring,
  panels: readonly WirePanel[],
  encoderId: string,
  targetProfileId: EncoderProfileId,
  options?: EncoderProfileSwapOptions,
): EncoderProfileSwapPreview {
  if (!isProfileId(targetProfileId))
    throw new Error(`Unsupported target profile "${String(targetProfileId)}".`);
  const idx = currentWiring.boards.findIndex((b) => b.id === encoderId);
  const origBoard = idx >= 0 ? currentWiring.boards[idx] : undefined;
  if (!origBoard) throw new Error(`Encoder "${encoderId}" not found in wiring.`);

  const before = structuredClone(currentWiring);
  const after = structuredClone(currentWiring);
  const existing = after.boards[idx];
  if (!existing) throw new Error(`Encoder "${encoderId}" not found in wiring.`);

  const fromProfileId = detectId(origBoard);
  const sourceMeta = getMeta(origBoard);
  const createOpts: Mutable<CreateCatalogEncoderOptions> = { id: encoderId };
  if (options?.name !== undefined) createOpts.name = options.name;
  if (options?.player !== undefined) createOpts.player = options.player;
  if (options?.meta !== undefined) createOpts.meta = options.meta;
  else if (sourceMeta !== undefined)
    createOpts.meta = carryMeta(sourceMeta, targetProfileId === fromProfileId);

  const replacementBase = createBoard(targetProfileId, createOpts);
  const keepName =
    options?.name === undefined && options?.player === undefined && existing.name.trim().length > 0;
  let terminals = replacementBase.terminals;
  if (fromProfileId === 'gp2040-pico-r3' && targetProfileId === 'gp2040-pico-r3') {
    const picoPinByGpio = new Map<string, number>();
    for (const s of profiles['gp2040-pico-r3'].terminals) {
      if (s.pinNumber !== null && s.pinCode.startsWith('GP'))
        picoPinByGpio.set(normGpio(s.pinCode), s.pinNumber);
    }
    const idByPin = new Map<number, string>();
    const usedIds = new Set<string>();
    existing.terminals.forEach((old, oldIdx) => {
      const gKey = normGpio(old.gpio);
      const byGpio = gKey ? picoPinByGpio.get(gKey) : undefined;
      const m = /^(\d+)\s*·/.exec(old.label);
      const byLabel = m?.[1] !== undefined ? Number(m[1]) : undefined;
      const pin =
        byGpio ??
        (byLabel !== undefined && byLabel >= 1 && byLabel <= 40 ? byLabel : undefined) ??
        (existing.terminals.length === terminals.length ? oldIdx + 1 : undefined);
      if (pin !== undefined && !idByPin.has(pin) && !usedIds.has(old.id)) {
        idByPin.set(pin, old.id);
        usedIds.add(old.id);
      }
    });
    terminals = terminals.map((term, i) => {
      const keptId = idByPin.get(i + 1);
      return keptId !== undefined ? { ...term, id: keptId } : term;
    });
  }
  const replacement: Encoder = {
    ...replacementBase,
    name: keepName ? existing.name : replacementBase.name,
    terminals,
  };
  if (existing.mount !== undefined) replacement.mount = structuredClone(existing.mount);
  if (replacement.meta) encoderMetaStore.set(replacement, replacement.meta);
  after.boards[idx] = replacement;

  const targetInspection = inspectTerminals(replacement, 'front');
  const platformCheck =
    options?.targetPlatform !== undefined
      ? checkPlatform(
          targetProfileId,
          options.targetPlatform,
          options.multiStickRole !== undefined
            ? { multiStickRole: options.multiStickRole }
            : undefined,
        )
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
    holdReasons.push(...profiles['brook-gen5w-full'].conflicts);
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
      const gen5wTurbo = targetProfileId === 'brook-gen5w-full' && canonAction(action) === 'TURBO';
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

  const out: Mutable<EncoderProfileSwapPreview> = {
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
    targetInspection,
    firmwareModified: false,
  };
  if (platformCheck !== undefined) out.platformCheck = platformCheck;
  return out;
}

export {
  isProfileId as isEncoderProfileId,
  canonAction as canonicalizeControlAction,
  validateMeta as validateEncoderMeta,
  profiles as encoderProfiles,
  getMeta as getEncoderCatalogMeta,
  detectId as detectEncoderProfileId,
  createBoard as createCatalogEncoder,
  inspectTerminals as inspectEncoderTerminals,
  checkPlatform as checkPlatformCompatibility,
};
