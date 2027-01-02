// Harness and adapter compatibility engine (#786).
// Matches documented encoders, wiring harnesses, lever adapters, USB feed-throughs,
// and discrete leads against exact catalog switch terminals without silent conversion,
// speculative pinouts, cross-player ground chains, or duplicate budget allowances.

import { getBrookBoardSpec } from '../hardware/brook-encoders.mjs';
import { supplierCatalog } from '../hardware/supplier-catalog.mjs';
import type {
  PartVariant,
  SwitchIncludedState,
  TerminalType,
} from '../hardware/supplier-schema.mjs';
import type { Component, ComponentKind, Design } from '../model.mjs';

export const HARNESS_OPTION_IDS = [
  'brook-fighting-board-cable',
  'fa-ufb20pin-harness',
  'fa-usa-wire-bundle',
  'fa-187-to-5pin-lever-adapter',
  'neutrik-nausb-w-ab',
  'discrete-leads',
] as const;

export type HarnessOptionId = (typeof HARNESS_OPTION_IDS)[number];

export type PanelControlRole = 'lever-direction' | 'action-button' | 'aux-button' | 'deck-control';

export interface PanelTerminalRequirement {
  readonly partId: string;
  readonly label: string;
  readonly controlKind: ComponentKind;
  readonly role: PanelControlRole;
  readonly variantId: string | null;
  readonly terminalType: TerminalType;
  readonly contactCount: number;
  readonly switchIncluded: SwitchIncludedState;
  readonly sharedGroundEligible: boolean;
  readonly matingNotes: readonly string[];
  readonly unknowns: readonly string[];
}

export interface DerivePanelRequirementsOptions {
  readonly playerId?: string;
  readonly partVariantOverrides?: Readonly<Record<string, string>>;
}

export type HarnessCompatibilityStatus =
  'compatible' | 'compatible-with-adapter' | 'review-required' | 'incompatible';

export type HarnessIssueSeverity = 'blocker' | 'warning' | 'unknown';

export interface AdapterEndCheck {
  readonly adapterId: HarnessOptionId;
  readonly sourceEndType: TerminalType;
  readonly sourceEndMatched: boolean;
  readonly targetEndType: TerminalType;
  readonly targetEndMatched: boolean;
  readonly allowedRoles: readonly PanelControlRole[];
  readonly rejectedReasons: readonly string[];
}

export interface HarnessIssue {
  readonly severity: HarnessIssueSeverity;
  readonly code: string;
  readonly message: string;
  readonly affectedPartIds: readonly string[];
  readonly optionId?: HarnessOptionId;
}

export type GroundReachStatus = 'verified' | 'unmeasured-length' | 'insufficient';

export interface ReturnCheckSummary {
  readonly needed: number;
  readonly available: number | null;
  readonly availableByTerminal: Readonly<Partial<Record<TerminalType, number>>>;
  readonly reachStatus: GroundReachStatus;
  readonly crossPlayerGroundAllowed: false;
}

export interface UnusedExtraEntry {
  readonly label: string;
  readonly quantity: number;
  readonly terminalType: TerminalType;
}

export interface HarnessBudgetLine {
  readonly key: string;
  readonly variantId: string | null;
  readonly label: string;
  readonly quantity: number;
  readonly unit: string;
  readonly replacesDiscreteWire: boolean;
  readonly coveredLeadCount: number;
  readonly optional: boolean;
  readonly reason: string;
}

export interface HarnessEvaluationContext {
  readonly panelWidthIn?: number;
  readonly panelDepthIn?: number;
  readonly playerCount?: number;
  readonly requireUsbPassThrough?: boolean;
  readonly internalUsbCableIncluded?: boolean;
  readonly externalUsbCableIncluded?: boolean;
  readonly groundChainLengthIn?: number | null;
  readonly requiredGroundSpanIn?: number;
  readonly groundReachVerified?: boolean;
  readonly usbSealingCoverIncluded?: boolean;
  readonly usbFinishSpecified?: boolean;
  readonly combinedCrossPlayerGround?: boolean;
  readonly breakoutBoardInstalled?: boolean;
  readonly screwTerminalsVerified?: boolean;
  readonly harnessLeadLengthVerified?: boolean;
  readonly encoderHas5PinLeverHeader?: boolean;
}

export interface HarnessEvaluation {
  readonly status: HarnessCompatibilityStatus;
  readonly encoderVariantId: string;
  readonly selectedOptions: readonly HarnessOptionId[];
  readonly coveredPartIds: readonly string[];
  readonly uncoveredPartIds: readonly string[];
  readonly issues: readonly HarnessIssue[];
  readonly adapterChecks: readonly AdapterEndCheck[];
  readonly returnCheck: ReturnCheckSummary;
  readonly unusedExtras: readonly UnusedExtraEntry[];
  readonly unresolvedItems: readonly string[];
  readonly budgetLines: readonly HarnessBudgetLine[];
}

export interface HarnessRecommendation {
  readonly options: readonly HarnessOptionId[];
  readonly label: string;
  readonly summary: string;
  readonly evaluation: HarnessEvaluation;
}

type TriState = boolean | 'unknown';
type EncoderUsbPortType = 'usb-b' | 'usb-micro-b' | 'unknown';

interface EncoderCapabilities {
  readonly known: boolean;
  readonly manual: boolean;
  readonly pinoutVerified: boolean;
  readonly label: string;
  readonly breakoutRequired: boolean;
  readonly hasGpioHeader: boolean;
  readonly has20PinHeader: TriState;
  readonly has4PinAuxHeader: TriState;
  readonly hasScrewTerminals: TriState;
  readonly has5PinLeverHeader: boolean;
  readonly maxSignalInputs: number | null;
  readonly usbPortType: EncoderUsbPortType;
}

const FOUR_PIN_AUX_PATTERN = /\b(?:l3|r3|tp|touch\s*pad|touchpad|ls\s*click|rs\s*click)\b/i;
const FOUR_PIN_AUX_ID_PATTERN = /^(?:l3|r3|tp|touchpad)(?:[_:-]|$)/i;
const SEIMITSU_5PIN_ID = 'seimitsu-ls-32-01-5pin';
const COMPACT_MAX_WIDTH_IN = 18;
const MIN_TAP_PITCH_IN = 1.25;
const BROOK_FULL_SIGNAL_INPUTS = 19;
const PICO_R3_SIGNAL_INPUTS = 26;

const OPTION_LABELS: Readonly<Record<HarnessOptionId, string>> = {
  'brook-fighting-board-cable': 'Brook Fighting Board Cable (20-pin + 4-pin, .110" QDs)',
  'fa-ufb20pin-harness': 'Focus Attack 20-Pin Harness (5-pin + .110" QDs)',
  'fa-usa-wire-bundle': 'Focus Attack American Wiring Bundle (.187" + .110" aux + 4-pin)',
  'fa-187-to-5pin-lever-adapter': 'Focus Attack .187"-to-5-Pin Lever Conversion Harness',
  'neutrik-nausb-w-ab': 'Neutrik NAUSB-W Reversible USB A/B Feed-Through',
  'discrete-leads': 'Discrete hookup wire & matching crimp QDs',
};

const TERMINAL_DISPLAY: Readonly<Record<TerminalType, string>> = {
  '.110-quick-disconnect': '.110" (2.8 mm) QD',
  '.187-quick-disconnect': '.187" (4.8 mm) QD',
  '.250-quick-disconnect': '.250" (6.3 mm) QD',
  '5-pin-jst-ph': '5-pin JST PH',
  '20-pin-header': '20-pin .100" header',
  '4-pin-jst-ph': '4-pin JST PH',
  'screw-terminal': 'screw terminal',
  'solder-pad': 'solder pad',
  'usb-b': 'USB-B',
  'usb-c': 'USB-C',
  'usb-a-passthrough': 'USB-A feed-through',
  'jst-2mm-battery': 'JST 2.0 mm battery',
  unknown: 'unknown terminal',
};

const OPTION_PRIORITY: Readonly<Record<HarnessOptionId, number>> = {
  'brook-fighting-board-cable': 0,
  'fa-usa-wire-bundle': 1,
  'fa-ufb20pin-harness': 2,
  'fa-187-to-5pin-lever-adapter': 3,
  'discrete-leads': 4,
  'neutrik-nausb-w-ab': 5,
};

export function isHarnessOptionId(value: string): value is HarnessOptionId {
  return HARNESS_OPTION_IDS.some((id) => id === value);
}

const compareLex = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function uniqueStrings(items: readonly string[]): readonly string[] {
  return [...new Set(items.filter((item) => item.length > 0))];
}

function resolveExplicitCatalogVariant(rawRef: string): {
  readonly variant?: PartVariant;
  readonly reason?: string;
} {
  const key = rawRef.trim();
  if (!key) return {};
  const direct = supplierCatalog.getVariant(key);
  if (direct) return { variant: direct };
  const offer = supplierCatalog.getOffer(key);
  if (offer) {
    if (offer.matchStatus === 'exact-match' && offer.variantId) {
      const offerVariant = supplierCatalog.getVariant(offer.variantId);
      if (offerVariant) return { variant: offerVariant };
    }
    return {
      reason: `Offer "${key}" (${offer.matchStatus}) does not isolate a single switch terminal variant; select an exact catalog variant.`,
    };
  }
  if (
    supplierCatalog.getPart(key) !== undefined ||
    supplierCatalog.findByCatalogProfile(key).variants.length > 0
  ) {
    return {
      reason: `Mechanical part/profile reference "${key}" does not establish switch terminal width; select a specific catalog variant.`,
    };
  }
  return { reason: `No verified switch terminal record for "${key}"; confirm physically.` };
}

function filterPlayerParts(design: Design, playerId?: string): readonly Component[] {
  const key = playerId?.trim().toLowerCase() ?? '';
  if (!key) return design.parts;
  const group = design.groups.find(
    (g) => g.id.trim().toLowerCase() === key || g.label.trim().toLowerCase() === key,
  );
  if (group) {
    const members = new Set(group.members);
    return design.parts.filter((p) => members.has(p.id));
  }
  const prefixed = design.parts.filter((p) => {
    const id = p.id.toLowerCase();
    return id.startsWith(`${key}-`) || id.startsWith(`${key}_`) || id.startsWith(`${key}:`);
  });
  return prefixed;
}

function controlRoleFor(kind: ComponentKind): PanelControlRole {
  return kind === 'stick'
    ? 'lever-direction'
    : kind === 'button'
      ? 'action-button'
      : kind === 'auxiliary'
        ? 'aux-button'
        : 'deck-control';
}

function isFourPinAuxLegend(part: Component): boolean {
  if (!part.legend) return false;
  return part.legend.kind === 'icon'
    ? part.legend.id === 'touchpad'
    : /^(?:l3|r3|tp|touch)$/i.test(part.legend.text.trim());
}

function isFourPinAuxRequirement(req: PanelTerminalRequirement): boolean {
  if (req.role !== 'aux-button') return false;
  return (
    FOUR_PIN_AUX_PATTERN.test(req.label) ||
    FOUR_PIN_AUX_ID_PATTERN.test(req.partId) ||
    req.matingNotes.some((n) => /4-pin\s+l3\/r3\/touchpad/i.test(n))
  );
}

const signalCountFor = (req: PanelTerminalRequirement): number =>
  req.role === 'deck-control' ? 0 : req.role === 'lever-direction' ? 4 : 1;

const returnCountFor = (req: PanelTerminalRequirement): number =>
  req.role === 'deck-control' || !req.sharedGroundEligible
    ? 0
    : req.role === 'lever-direction'
      ? req.terminalType === '5-pin-jst-ph'
        ? 1
        : 4
      : 1;

export function derivePanelTerminalRequirements(
  design: Design,
  options?: DerivePanelRequirementsOptions,
): readonly PanelTerminalRequirement[] {
  const parts = filterPlayerParts(design, options?.playerId);
  const overrides = options?.partVariantOverrides;

  return parts.map((part): PanelTerminalRequirement => {
    const role = controlRoleFor(part.kind);
    if (role === 'deck-control') {
      const ref = part.deckReference
        ? `${part.deckReference.profileId}/${part.deckReference.optionId}`
        : (part.catalogVariantId ?? part.hardwareProfileId ?? '');
      return {
        partId: part.id,
        label: part.label,
        controlKind: part.kind,
        role,
        variantId: null,
        terminalType: 'unknown',
        contactCount: 0,
        switchIncluded: 'not-applicable',
        sharedGroundEligible: false,
        matingNotes: [
          `Optical/analog ${part.kind} requires dedicated USB/HID or quadrature encoder wiring.`,
        ],
        unknowns: [
          `${part.label}${ref ? ` (${ref})` : ''} is not eligible for shared pushbutton ground daisy-chain; verify interface manually.`,
        ],
      };
    }

    const nonEmpty = (value?: string): string | undefined => {
      const trimmed = value?.trim();
      return trimmed && trimmed.length > 0 ? trimmed : undefined;
    };
    const overrideRef =
      overrides && Object.hasOwn(overrides, part.id) ? overrides[part.id] : undefined;
    const explicitRef = nonEmpty(overrideRef) ?? nonEmpty(part.catalogVariantId);
    const profileRef = nonEmpty(part.hardwareProfileId);
    const matingNotes: string[] = [];
    const unknowns: string[] = [];
    if (role === 'aux-button' && isFourPinAuxLegend(part)) {
      matingNotes.push('4-pin L3/R3/Touchpad channel indicated by legend.');
    }

    const fallback = (note: string): PanelTerminalRequirement => ({
      partId: part.id,
      label: part.label,
      controlKind: part.kind,
      role,
      variantId: null,
      terminalType: 'unknown',
      contactCount: role === 'lever-direction' ? 0 : 2,
      switchIncluded: 'unknown',
      sharedGroundEligible: true,
      matingNotes,
      unknowns: [note],
    });

    if (!explicitRef) {
      return fallback(
        profileRef
          ? `Mechanical profile reference "${profileRef}" does not establish switch terminal width; select a specific catalog variant.`
          : role === 'lever-direction'
            ? 'Generic lever: 5-pin JST PH vs 4× .187" switches unknown; assign catalog variant.'
            : 'Generic button: switch terminal width (.110"/.187"/.250") unknown; assign catalog variant.',
      );
    }

    const resolved = resolveExplicitCatalogVariant(explicitRef);
    if (!resolved.variant) {
      return fallback(
        resolved.reason ??
          `No verified switch terminal record for "${explicitRef}"; confirm physically.`,
      );
    }
    const variant = resolved.variant;

    const knownTerms = variant.terminals.filter((t) => t !== 'unknown');
    let terminalType: TerminalType = 'unknown';
    let contactCount = role === 'lever-direction' ? 0 : 2;

    if (variant.switchIncluded === 'excluded') {
      contactCount = 0;
      unknowns.push(
        `No switch installed (${variant.id}); select switches before finalizing harness terminals.`,
      );
    } else if (knownTerms.length === 1 && knownTerms[0] !== undefined) {
      terminalType = knownTerms[0];
      contactCount = role === 'lever-direction' ? (terminalType === '5-pin-jst-ph' ? 5 : 8) : 2;
      if (variant.switchIncluded === 'optional') {
        unknowns.push(
          `Switch selection optional on ${variant.id}; confirm ${TERMINAL_DISPLAY[terminalType]} switch before finalizing harness.`,
        );
      }
    } else if (knownTerms.length > 1) {
      unknowns.push(
        `Switch option unfinalized on ${variant.id} (${knownTerms.map((t) => TERMINAL_DISPLAY[t]).join(' vs ')}); select switch before finalizing harness.`,
      );
    } else {
      unknowns.push(`Unverified terminal width on ${variant.id}; measure switch tabs physically.`);
    }

    if (variant.id === SEIMITSU_5PIN_ID) {
      matingNotes.push(
        'Seimitsu LS-32-01 5-pin JST PH pin order is flipped vs Sanwa JLF; flip plug orientation and check ground continuity.',
      );
    } else if (terminalType === '5-pin-jst-ph') {
      matingNotes.push('Native 5-pin JST PH lever header (4 directions + common ground).');
    } else if (terminalType === '.250-quick-disconnect') {
      matingNotes.push(
        `${variant.mpn ? `${variant.mpn} ` : ''}.250" (6.3 mm) tabs; never force .187" or .110" sockets.`,
      );
    } else if (terminalType === '.187-quick-disconnect') {
      matingNotes.push(
        role === 'lever-direction'
          ? '4× individual .187" lever switches (8 tabs); needs .187" discrete leads or .187"-to-5-pin lever adapter.'
          : '.187" (4.8 mm) QD blades (1 signal + 1 return).',
      );
    } else if (terminalType === '.110-quick-disconnect') {
      matingNotes.push('.110" (2.8 mm) QD blades (1 signal + 1 return).');
    }

    return {
      partId: part.id,
      label: part.label,
      controlKind: part.kind,
      role,
      variantId: variant.id,
      terminalType,
      contactCount,
      switchIncluded: variant.switchIncluded,
      sharedGroundEligible: true,
      matingNotes,
      unknowns,
    };
  });
}

function resolveEncoderCapabilities(encoderVariantId: string): EncoderCapabilities {
  const brook = getBrookBoardSpec(encoderVariantId);
  if (brook) {
    const isFull = brook.formFactor === 'full-size';
    return {
      known: true,
      manual: false,
      pinoutVerified: isFull && brook.mountingEvidence.layoutDrawingEvidenceId !== null,
      label: brook.model,
      breakoutRequired: brook.breakoutOrSolderingRequired,
      hasGpioHeader: false,
      has20PinHeader: brook.connectors.some(
        (c) => c.kind === '20-pin-header' && c.installed === 'pre-soldered',
      ),
      has4PinAuxHeader: brook.connectors.some(
        (c) => c.kind === '4-pin-jst-ph' && c.installed === 'pre-soldered',
      ),
      hasScrewTerminals: brook.hasScrewTerminals,
      has5PinLeverHeader: false,
      maxSignalInputs: isFull ? BROOK_FULL_SIGNAL_INPUTS : null,
      usbPortType: brook.connectors.some(
        (c) => c.kind === 'usb-b' && c.installed === 'pre-soldered',
      )
        ? 'usb-b'
        : 'unknown',
    };
  }
  if (encoderVariantId === 'gp2040-pico-r3') {
    return {
      known: true,
      manual: false,
      pinoutVerified: true,
      label: 'Raspberry Pi Pico R3 (GP2040-CE)',
      breakoutRequired: false,
      hasGpioHeader: true,
      has20PinHeader: false,
      has4PinAuxHeader: false,
      hasScrewTerminals: false,
      has5PinLeverHeader: false,
      maxSignalInputs: PICO_R3_SIGNAL_INPUTS,
      usbPortType: 'usb-micro-b',
    };
  }
  if (encoderVariantId === 'manual-encoder') {
    return {
      known: true,
      manual: true,
      pinoutVerified: false,
      label: 'Manual / Custom Encoder',
      breakoutRequired: false,
      hasGpioHeader: false,
      has20PinHeader: 'unknown',
      has4PinAuxHeader: 'unknown',
      hasScrewTerminals: 'unknown',
      has5PinLeverHeader: false,
      maxSignalInputs: null,
      usbPortType: 'unknown',
    };
  }
  const variant = supplierCatalog.getVariant(encoderVariantId);
  const ownerPart = variant ? supplierCatalog.getPart(variant.partId) : undefined;
  if (variant && ownerPart?.category === 'encoder') {
    const solderOnly =
      variant.terminals.includes('solder-pad') &&
      !variant.terminals.includes('20-pin-header') &&
      !variant.terminals.includes('screw-terminal');
    return {
      known: true,
      manual: false,
      pinoutVerified: false,
      label: variant.label,
      breakoutRequired: solderOnly,
      hasGpioHeader: false,
      has20PinHeader: variant.terminals.includes('20-pin-header'),
      has4PinAuxHeader: variant.terminals.includes('4-pin-jst-ph'),
      hasScrewTerminals: variant.terminals.includes('screw-terminal'),
      has5PinLeverHeader: variant.terminals.includes('5-pin-jst-ph'),
      maxSignalInputs: null,
      usbPortType: variant.terminals.includes('usb-b') ? 'usb-b' : 'unknown',
    };
  }
  return {
    known: false,
    manual: false,
    pinoutVerified: false,
    label: encoderVariantId || 'Unknown encoder',
    breakoutRequired: false,
    hasGpioHeader: false,
    has20PinHeader: 'unknown',
    has4PinAuxHeader: 'unknown',
    hasScrewTerminals: 'unknown',
    has5PinLeverHeader: false,
    maxSignalInputs: null,
    usbPortType: 'unknown',
  };
}

function internalUsbCableLabel(usbPortType: EncoderUsbPortType): string {
  return usbPortType === 'usb-b'
    ? 'Internal USB-A to USB-B cable (Neutrik NAUSB-W to encoder)'
    : usbPortType === 'usb-micro-b'
      ? 'Internal USB-A to USB Micro-B cable (Neutrik NAUSB-W to Pico R3)'
      : 'Internal USB cable (board-side USB connector unverified — confirm breakout/encoder port)';
}

function pushIssue(
  issues: HarnessIssue[],
  severity: HarnessIssueSeverity,
  code: string,
  message: string,
  affectedPartIds: readonly string[],
  optionId?: HarnessOptionId,
): void {
  issues.push({
    severity,
    code,
    message,
    affectedPartIds: [...affectedPartIds],
    ...(optionId !== undefined ? { optionId } : {}),
  });
}

function addUnresolvedIssue(
  issues: HarnessIssue[],
  unresolved: string[],
  severity: HarnessIssueSeverity,
  code: string,
  message: string,
  affectedPartIds: readonly string[],
  optionId?: HarnessOptionId,
): void {
  pushIssue(issues, severity, code, message, affectedPartIds, optionId);
  unresolved.push(message);
}

function addExtra(
  extras: UnusedExtraEntry[],
  label: string,
  quantity: number,
  terminalType: TerminalType,
): void {
  if (quantity > 0) extras.push({ label, quantity, terminalType });
}

function addBudget(
  lines: HarnessBudgetLine[],
  key: string,
  variantId: string | null,
  label: string,
  quantity: number,
  unit: string,
  replacesDiscreteWire: boolean,
  coveredLeadCount: number,
  optional: boolean,
  reason: string,
): void {
  if (quantity <= 0) return;
  lines.push({
    key,
    variantId,
    label,
    quantity,
    unit,
    replacesDiscreteWire,
    coveredLeadCount,
    optional,
    reason,
  });
}

function checkBoardHeader(
  encoder: EncoderCapabilities,
  optionId: HarnessOptionId,
  available: TriState,
  headerLabel: string,
  isScrew: boolean,
  context: HarnessEvaluationContext | undefined,
  issues: HarnessIssue[],
  unresolved: string[],
): boolean {
  if (encoder.breakoutRequired) {
    if (context?.breakoutBoardInstalled === true) {
      addUnresolvedIssue(
        issues,
        unresolved,
        'unknown',
        'MINI_BREAKOUT_REQUIRED',
        `${encoder.label} breakout pinout and clearance remain unverified for ${OPTION_LABELS[optionId]}.`,
        [],
        optionId,
      );
      return true;
    }
    pushIssue(
      issues,
      'blocker',
      'MINI_BREAKOUT_REQUIRED',
      `${encoder.label} has solder pads only (no ${headerLabel}); breakout board or soldered header required.`,
      [],
      optionId,
    );
    return false;
  }
  if (encoder.hasGpioHeader && !isScrew && context?.breakoutBoardInstalled === true) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'unknown',
      'UNVERIFIED_BREAKOUT_HEADER',
      `${encoder.label} breakout ${headerLabel} pinout and clearance remain unverified for ${OPTION_LABELS[optionId]}.`,
      [],
      optionId,
    );
    return true;
  }
  if (available === true) return true;
  if (available === 'unknown') {
    if (isScrew && context?.screwTerminalsVerified === true) return true;
    addUnresolvedIssue(
      issues,
      unresolved,
      'unknown',
      encoder.manual
        ? 'MANUAL_ENCODER_UNVERIFIED'
        : isScrew
          ? 'UNVERIFIED_SCREW_TERMINALS'
          : 'UNKNOWN_ENCODER_SPEC',
      encoder.manual
        ? `${encoder.label} does not verify ${headerLabel} for ${OPTION_LABELS[optionId]}; confirm against your board datasheet.`
        : isScrew
          ? `${encoder.label} screw terminals are unverified in official docs; inspect hardware before using ${OPTION_LABELS[optionId]}.`
          : `${encoder.label} does not confirm ${headerLabel} for ${OPTION_LABELS[optionId]}.`,
      [],
      optionId,
    );
    return true;
  }
  pushIssue(
    issues,
    'blocker',
    'ENCODER_HEADER_MISSING',
    `${encoder.label} lacks ${headerLabel} required by ${OPTION_LABELS[optionId]}.`,
    [],
    optionId,
  );
  return false;
}

export function evaluateHarnessCombination(
  encoderVariantId: string,
  requirements: readonly PanelTerminalRequirement[],
  selectedOptions: readonly HarnessOptionId[],
  context?: HarnessEvaluationContext,
): HarnessEvaluation {
  const options = [...new Set(selectedOptions)];
  const optSet = new Set<HarnessOptionId>(options);
  const encoder = resolveEncoderCapabilities(encoderVariantId);

  const issues: HarnessIssue[] = [];
  const adapterChecks: AdapterEndCheck[] = [];
  const unusedExtras: UnusedExtraEntry[] = [];
  const unresolved: string[] = [];
  const budgetLines: HarnessBudgetLine[] = [];

  const hasBrook = optSet.has('brook-fighting-board-cable');
  const hasFa20 = optSet.has('fa-ufb20pin-harness');
  const hasUsa = optSet.has('fa-usa-wire-bundle');
  const hasAdapter = optSet.has('fa-187-to-5pin-lever-adapter');
  const hasNeutrik = optSet.has('neutrik-nausb-w-ab');
  const hasDiscrete = optSet.has('discrete-leads');

  if (!encoder.known) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'unknown',
      'UNKNOWN_ENCODER_SPEC',
      `Encoder "${encoderVariantId}" is not in the documented catalog; pinout cannot be assumed.`,
      [],
    );
  } else if (encoder.manual) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'unknown',
      'MANUAL_ENCODER_UNVERIFIED',
      `${encoder.label}: verify board datasheet, header types, terminal pinout, and common-ground return path manually.`,
      [],
    );
  }

  const playerCount = context?.playerCount ?? 1;
  if (context?.combinedCrossPlayerGround === true) {
    pushIssue(
      issues,
      'blocker',
      'CROSS_PLAYER_GROUND_FORBIDDEN',
      'Cross-player shared ground chains are forbidden; keep an isolated ground chain per player.',
      [],
    );
  } else if (playerCount > 1) {
    pushIssue(
      issues,
      'warning',
      'CROSS_PLAYER_GROUND_FORBIDDEN',
      `${playerCount}-player build: never share ground chains across players; keep per-player harnesses isolated.`,
      [],
    );
  }

  if (hasBrook && hasFa20) {
    pushIssue(
      issues,
      'blocker',
      'DUPLICATE_HEADER_CONFLICT',
      'Only one 20-pin harness can plug into a single 20-pin board header.',
      [],
      'fa-ufb20pin-harness',
    );
  }

  const brookUsable =
    hasBrook &&
    checkBoardHeader(
      encoder,
      'brook-fighting-board-cable',
      encoder.has20PinHeader,
      '20-pin .100" header',
      false,
      context,
      issues,
      unresolved,
    ) &&
    checkBoardHeader(
      encoder,
      'brook-fighting-board-cable',
      encoder.has4PinAuxHeader,
      '4-pin JST PH aux header',
      false,
      context,
      issues,
      unresolved,
    );

  const fa20Usable =
    hasFa20 &&
    !hasBrook &&
    checkBoardHeader(
      encoder,
      'fa-ufb20pin-harness',
      encoder.has20PinHeader,
      '20-pin .100" header',
      false,
      context,
      issues,
      unresolved,
    );

  const usaUsable =
    hasUsa &&
    checkBoardHeader(
      encoder,
      'fa-usa-wire-bundle',
      encoder.hasScrewTerminals,
      'screw terminal block',
      true,
      context,
      issues,
      unresolved,
    );

  const aux110Reqs = requirements.filter(
    (r) =>
      r.role === 'aux-button' &&
      r.switchIncluded !== 'excluded' &&
      r.terminalType === '.110-quick-disconnect',
  );
  const panelNeeds4PinAux =
    aux110Reqs.some((r) => isFourPinAuxRequirement(r)) || aux110Reqs.length > 3;

  const usaFourPinUsable =
    usaUsable &&
    (encoder.has4PinAuxHeader === true ||
      (encoder.has4PinAuxHeader === 'unknown' &&
        panelNeeds4PinAux &&
        checkBoardHeader(
          encoder,
          'fa-usa-wire-bundle',
          encoder.has4PinAuxHeader,
          '4-pin JST PH aux header',
          false,
          context,
          issues,
          unresolved,
        )));

  if (hasDiscrete) {
    if (encoder.breakoutRequired) {
      addUnresolvedIssue(
        issues,
        unresolved,
        'unknown',
        'MINI_BREAKOUT_REQUIRED',
        `${encoder.label} exposes solder pads only; discrete leads require soldering or a verified breakout.`,
        [],
        'discrete-leads',
      );
    } else if (encoder.manual) {
      if (context?.screwTerminalsVerified !== true) {
        addUnresolvedIssue(
          issues,
          unresolved,
          'unknown',
          'MANUAL_ENCODER_UNVERIFIED',
          `${encoder.label} terminals are unverified; confirm board termination and ground path before using discrete leads.`,
          [],
          'discrete-leads',
        );
      }
    } else if (encoder.hasGpioHeader) {
      pushIssue(
        issues,
        'warning',
        'GPIO_DISCRETE_TERMINATION',
        `${encoder.label} uses a 2.54 mm GPIO header (0 screw terminals); crimp female header sockets or solder discrete leads to documented single-player ground.`,
        [],
        'discrete-leads',
      );
    } else if (
      encoder.hasScrewTerminals === 'unknown' &&
      context?.screwTerminalsVerified !== true
    ) {
      addUnresolvedIssue(
        issues,
        unresolved,
        'unknown',
        'UNVERIFIED_SCREW_TERMINALS',
        `${encoder.label} screw terminals are unverified; confirm board termination before using discrete leads.`,
        [],
        'discrete-leads',
      );
    } else if (encoder.hasScrewTerminals === false && encoder.known) {
      addUnresolvedIssue(
        issues,
        unresolved,
        'unknown',
        'ENCODER_HEADER_MISSING',
        `${encoder.label} lacks screw terminals; discrete leads require header crimping or soldering.`,
        [],
        'discrete-leads',
      );
    }
  }

  // Classify panel requirements without guessing missing switch types.
  const deckControls: PanelTerminalRequirement[] = [];
  const switchControls: PanelTerminalRequirement[] = [];
  const excludedControls: PanelTerminalRequirement[] = [];
  const unknownControls: PanelTerminalRequirement[] = [];
  const optionalControls: PanelTerminalRequirement[] = [];

  for (const req of requirements) {
    if (req.role === 'deck-control' || !req.sharedGroundEligible) deckControls.push(req);
    else if (req.switchIncluded === 'excluded') excludedControls.push(req);
    else if (req.terminalType === 'unknown') unknownControls.push(req);
    else {
      if (req.switchIncluded === 'optional') optionalControls.push(req);
      switchControls.push(req);
    }
  }

  if (deckControls.length > 0) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'unknown',
      'SHARED_GROUND_INELIGIBLE',
      `${deckControls.map((r) => r.label).join(', ')}: deck controls cannot share the pushbutton ground chain.`,
      deckControls.map((r) => r.partId),
    );
  }
  if (excludedControls.length > 0) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'unknown',
      'SWITCH_NOT_INSTALLED',
      `${excludedControls.map((r) => r.label).join(', ')}: no switch installed; select switches before finalizing harness.`,
      excludedControls.map((r) => r.partId),
    );
  }
  if (unknownControls.length > 0) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'unknown',
      'UNKNOWN_SWITCH_TERMINAL',
      `${unknownControls.map((r) => r.label).join(', ')}: switch terminal width unknown; never assume .110" or .187".`,
      unknownControls.map((r) => r.partId),
    );
  }
  if (optionalControls.length > 0) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'unknown',
      'SWITCH_OPTIONAL_UNCONFIRMED',
      `${optionalControls.map((r) => r.label).join(', ')}: switch optional on listing; confirm inclusion before purchase.`,
      optionalControls.map((r) => r.partId),
    );
  }

  // Verify BOTH ends of the lever-only conversion adapter.
  const levers187 = switchControls.filter(
    (r) => r.role === 'lever-direction' && r.terminalType === '.187-quick-disconnect',
  );
  const buttons187 = switchControls.filter(
    (r) =>
      (r.role === 'action-button' || r.role === 'aux-button') &&
      r.terminalType === '.187-quick-disconnect',
  );
  const buttons250 = switchControls.filter(
    (r) =>
      (r.role === 'action-button' || r.role === 'aux-button') &&
      r.terminalType === '.250-quick-disconnect',
  );
  const levers250 = switchControls.filter(
    (r) => r.role === 'lever-direction' && r.terminalType === '.250-quick-disconnect',
  );

  const explicit5PinHeader =
    !encoder.has5PinLeverHeader && context?.encoderHas5PinLeverHeader === true;
  const has5PinLeverHeader = encoder.has5PinLeverHeader || explicit5PinHeader;

  let leverAdapterActive = false;
  if (hasAdapter) {
    if (explicit5PinHeader && encoder.known && !encoder.manual) {
      addUnresolvedIssue(
        issues,
        unresolved,
        'unknown',
        'UNVERIFIED_BREAKOUT_HEADER',
        `${encoder.label} external 5-pin JST PH lever header pinout remains unverified for ${OPTION_LABELS['fa-187-to-5pin-lever-adapter']}.`,
        [],
        'fa-187-to-5pin-lever-adapter',
      );
    }
    const sourceEndMatched = brookUsable || fa20Usable || has5PinLeverHeader;
    const targetEndMatched = levers187.length > 0;
    const rejectedReasons: string[] = [];

    if (!sourceEndMatched) {
      const msg =
        'Adapter source end (5-pin JST PH) unmatched: needs a 20-pin harness or 5-pin lever header.';
      rejectedReasons.push(msg);
      pushIssue(
        issues,
        'blocker',
        'ADAPTER_SOURCE_UNMATCHED',
        msg,
        levers187.map((r) => r.partId),
        'fa-187-to-5pin-lever-adapter',
      );
    }

    const uncoveredWideButtons = [
      ...(hasUsa || hasDiscrete ? [] : buttons187),
      ...(hasDiscrete ? [] : buttons250),
    ];
    if (uncoveredWideButtons.length > 0) {
      const msg =
        '.187"-to-5-pin conversion harness is lever-only (4 switches) and cannot adapt pushbuttons.';
      rejectedReasons.push(msg);
      pushIssue(
        issues,
        'blocker',
        'LEVER_ADAPTER_BUTTON_REJECTED',
        msg,
        uncoveredWideButtons.map((r) => r.partId),
        'fa-187-to-5pin-lever-adapter',
      );
    }

    if (!targetEndMatched) {
      const leverIds = switchControls
        .filter((r) => r.role === 'lever-direction')
        .map((r) => r.partId);
      const msg =
        levers250.length > 0
          ? 'Adapter target end (.187" lever) unmatched: cannot mate with .250" lever switch tabs.'
          : 'Adapter target end (.187" lever) unmatched: no .187" 4-switch lever on panel.';
      rejectedReasons.push(msg);
      pushIssue(
        issues,
        'blocker',
        'ADAPTER_TARGET_UNMATCHED',
        msg,
        leverIds,
        'fa-187-to-5pin-lever-adapter',
      );
    }

    adapterChecks.push({
      adapterId: 'fa-187-to-5pin-lever-adapter',
      sourceEndType: '5-pin-jst-ph',
      sourceEndMatched,
      targetEndType: '.187-quick-disconnect',
      targetEndMatched,
      allowedRoles: ['lever-direction'],
      rejectedReasons,
    });
    leverAdapterActive = sourceEndMatched && targetEndMatched;
  }

  // Channel allocation strictly by exact terminal width, role, and documented encoder signal inputs.
  const covered = new Set<string>();
  const twentyPinActive = brookUsable || fa20Usable;
  const active20Opt: HarnessOptionId | undefined = brookUsable
    ? 'brook-fighting-board-cable'
    : fa20Usable
      ? 'fa-ufb20pin-harness'
      : undefined;

  let brookLeads = 0;
  let fa20Leads = 0;
  let usaLeads = 0;
  let adapterLeads = 0;

  let boardSignalsLeft: number | null = encoder.maxSignalInputs;
  let harness5PinLeft = twentyPinActive ? 1 : 0;
  let board5PinLeft = has5PinLeverHeader ? 1 : 0;
  let act110Left = twentyPinActive ? 8 : 0;
  let opt110Left = twentyPinActive ? 3 : 0;
  let gnd20PinLeft = twentyPinActive ? 11 : 0;
  let brook4PinAuxLeft = brookUsable ? 3 : 0;
  let brook4PinGndLeft = brookUsable ? 3 : 0;

  let usaSig187Left = usaUsable ? 16 : 0;
  let usaGnd187Left = usaUsable ? 30 : 0;
  let usaOpt110Left = usaUsable ? 3 : 0;
  let usaOptGnd110Left = usaUsable ? 3 : 0;
  let usa4PinAuxLeft = usaFourPinUsable ? 3 : 0;
  let usa4PinGndLeft = usaFourPinUsable ? 1 : 0;

  let adapterConsumed5Pin = false;
  let adapterConsumedHarness5Pin = false;
  const exceededInputParts = new Set<string>();
  const missingAuxParts: string[] = [];
  const lowSignalParts: string[] = [];
  const lowReturnParts: string[] = [];
  const returnShortfall = new Map<TerminalType, number>();

  const claimBoardSignals = (partId: string, needed: number): boolean => {
    if (boardSignalsLeft !== null) {
      if (boardSignalsLeft < needed) {
        exceededInputParts.add(partId);
        return false;
      }
      boardSignalsLeft -= needed;
    }
    return true;
  };
  const add20Leads = (n: number): void => {
    if (brookUsable) brookLeads += n;
    else if (fa20Usable) fa20Leads += n;
  };
  const addBrookLeads = (n: number): void => {
    brookLeads += n;
  };
  const addUsaLeads = (n: number): void => {
    usaLeads += n;
  };
  const addShortfall = (term: TerminalType, qty: number, partId: string): void => {
    returnShortfall.set(term, (returnShortfall.get(term) ?? 0) + qty);
    lowReturnParts.push(partId);
  };
  const coverClaimedSignal = (
    partId: string,
    term: TerminalType,
    takeGround: () => boolean,
    addLeads: (n: number) => void,
  ): void => {
    if (takeGround()) {
      covered.add(partId);
      addLeads(2);
    } else if (hasDiscrete) {
      covered.add(partId);
      addLeads(1);
      returnShortfall.set(term, (returnShortfall.get(term) ?? 0) + 1);
    } else {
      addLeads(1);
      addShortfall(term, 1, partId);
    }
  };
  const take20Gnd = (): boolean => {
    if (gnd20PinLeft < 1) return false;
    gnd20PinLeft--;
    return true;
  };
  const takeBrook4PinGnd = (): boolean => {
    if (brook4PinGndLeft < 1) return false;
    brook4PinGndLeft--;
    return true;
  };
  const takeUsa187Gnd = (): boolean => {
    if (usaGnd187Left < 1) return false;
    usaGnd187Left--;
    return true;
  };
  const pushMismatch = (
    req: PanelTerminalRequirement,
    msg: string,
    opt?: HarnessOptionId,
  ): void => {
    pushIssue(issues, 'blocker', 'TERMINAL_SIZE_MISMATCH', msg, [req.partId], opt);
  };

  // Pass 1: Levers.
  for (const req of switchControls) {
    if (req.role !== 'lever-direction') continue;
    if (req.terminalType === '5-pin-jst-ph') {
      if (harness5PinLeft > 0) {
        if (!claimBoardSignals(req.partId, 4)) continue;
        harness5PinLeft--;
        covered.add(req.partId);
        add20Leads(5);
        if (req.variantId === SEIMITSU_5PIN_ID) {
          pushIssue(
            issues,
            'warning',
            'SEIMITSU_5PIN_FLIP_REQUIRED',
            `${req.label}: Seimitsu LS-32-01 5-pin JST PH orientation is flipped vs Sanwa JLF; flip plug and verify ground.`,
            [req.partId],
            active20Opt,
          );
        }
      } else if (twentyPinActive) {
        lowSignalParts.push(req.partId);
      } else if (usaUsable && !hasDiscrete) {
        pushMismatch(
          req,
          `${req.label} uses 5-pin JST PH, incompatible with .187" leads in FA-USA-WIRE-BUNDLE.`,
          'fa-usa-wire-bundle',
        );
      }
    } else if (req.terminalType === '.187-quick-disconnect') {
      if (leverAdapterActive && !adapterConsumed5Pin && harness5PinLeft + board5PinLeft > 0) {
        if (!claimBoardSignals(req.partId, 4)) continue;
        if (harness5PinLeft > 0) {
          harness5PinLeft--;
          adapterConsumedHarness5Pin = true;
        } else {
          board5PinLeft--;
        }
        adapterConsumed5Pin = true;
        covered.add(req.partId);
        adapterLeads += 8;
      } else if (usaUsable) {
        if (usaSig187Left >= 4) {
          if (!claimBoardSignals(req.partId, 4)) continue;
          usaSig187Left -= 4;
          const usedGnd = Math.min(4, usaGnd187Left);
          usaGnd187Left -= usedGnd;
          const missingGnd = 4 - usedGnd;
          if (missingGnd === 0) {
            covered.add(req.partId);
            usaLeads += 8;
          } else if (hasDiscrete) {
            covered.add(req.partId);
            usaLeads += 4 + usedGnd;
            returnShortfall.set(
              '.187-quick-disconnect',
              (returnShortfall.get('.187-quick-disconnect') ?? 0) + missingGnd,
            );
          } else {
            usaLeads += 4 + usedGnd;
            addShortfall('.187-quick-disconnect', missingGnd, req.partId);
          }
        } else {
          lowSignalParts.push(req.partId);
        }
      } else if (twentyPinActive && !hasAdapter && !hasDiscrete) {
        pushMismatch(
          req,
          `${req.label} uses 4× .187" switches; cannot mate directly with 5-pin JST PH plug (add lever adapter or discrete leads).`,
          active20Opt,
        );
      } else if ((adapterConsumed5Pin || (twentyPinActive && hasAdapter)) && !hasDiscrete) {
        lowSignalParts.push(req.partId);
      }
    } else if (
      req.terminalType === '.250-quick-disconnect' &&
      (twentyPinActive || usaUsable) &&
      !hasDiscrete
    ) {
      pushMismatch(
        req,
        `${req.label} uses .250" tabs; neither .110" nor .187" sockets fit .250" tabs.`,
        usaUsable ? 'fa-usa-wire-bundle' : active20Opt,
      );
    }
  }

  // Pass 2: Action & auxiliary buttons.
  for (const req of switchControls) {
    if (req.role === 'lever-direction') continue;

    if (req.terminalType === '.250-quick-disconnect') {
      if ((twentyPinActive || usaUsable) && !hasDiscrete) {
        pushMismatch(
          req,
          `${req.label} uses .250" (6.3 mm) tabs (e.g., Cherry D449-V3AA); .110" and .187" harnesses do not fit.`,
          usaUsable ? 'fa-usa-wire-bundle' : active20Opt,
        );
      }
      continue;
    }

    if (req.terminalType === '.187-quick-disconnect') {
      if (usaUsable) {
        if (usaSig187Left >= 1) {
          if (!claimBoardSignals(req.partId, 1)) continue;
          usaSig187Left--;
          coverClaimedSignal(req.partId, '.187-quick-disconnect', takeUsa187Gnd, addUsaLeads);
        } else {
          lowSignalParts.push(req.partId);
        }
      } else if (twentyPinActive && !hasDiscrete) {
        pushMismatch(
          req,
          `${req.label} has .187" blades; .110" sockets do not fit .187" switches (no silent conversion).`,
          active20Opt,
        );
      }
      continue;
    }

    if (req.terminalType !== '.110-quick-disconnect') continue;

    if (req.role === 'action-button') {
      if (twentyPinActive) {
        if (act110Left >= 1) {
          if (!claimBoardSignals(req.partId, 1)) continue;
          act110Left--;
          coverClaimedSignal(req.partId, '.110-quick-disconnect', take20Gnd, add20Leads);
        } else {
          lowSignalParts.push(req.partId);
        }
      } else if (usaUsable && !hasDiscrete) {
        pushMismatch(
          req,
          `${req.label} is a .110" action button, incompatible with .187" main leads in FA-USA-WIRE-BUNDLE.`,
          'fa-usa-wire-bundle',
        );
      }
      continue;
    }

    const wants4Pin = isFourPinAuxRequirement(req);
    if (twentyPinActive) {
      if (wants4Pin) {
        if (brookUsable) {
          if (brook4PinAuxLeft >= 1) {
            if (!claimBoardSignals(req.partId, 1)) continue;
            brook4PinAuxLeft--;
            coverClaimedSignal(
              req.partId,
              '.110-quick-disconnect',
              takeBrook4PinGnd,
              addBrookLeads,
            );
          } else {
            lowSignalParts.push(req.partId);
          }
        } else if (fa20Usable) {
          missingAuxParts.push(req.partId);
        }
      } else if (opt110Left >= 1) {
        if (!claimBoardSignals(req.partId, 1)) continue;
        opt110Left--;
        coverClaimedSignal(req.partId, '.110-quick-disconnect', take20Gnd, add20Leads);
      } else if (brookUsable && brook4PinAuxLeft >= 1) {
        if (!claimBoardSignals(req.partId, 1)) continue;
        brook4PinAuxLeft--;
        coverClaimedSignal(req.partId, '.110-quick-disconnect', takeBrook4PinGnd, addBrookLeads);
      } else if (fa20Usable && !hasDiscrete) {
        missingAuxParts.push(req.partId);
      } else {
        lowSignalParts.push(req.partId);
      }
      continue;
    }

    if (usaUsable) {
      const takeGnd = (): boolean => {
        if (wants4Pin) {
          if (usa4PinGndLeft >= 1) {
            usa4PinGndLeft--;
            return true;
          }
          if (usaOptGnd110Left >= 1) {
            usaOptGnd110Left--;
            return true;
          }
          return false;
        }
        if (usaOptGnd110Left >= 1) {
          usaOptGnd110Left--;
          return true;
        }
        if (usa4PinGndLeft >= 1) {
          usa4PinGndLeft--;
          return true;
        }
        return false;
      };
      const use4Pin = wants4Pin ? usa4PinAuxLeft >= 1 : usaOpt110Left < 1 && usa4PinAuxLeft >= 1;
      const gotSignal = wants4Pin ? usa4PinAuxLeft >= 1 : usaOpt110Left >= 1 || usa4PinAuxLeft >= 1;

      if (!gotSignal) {
        lowSignalParts.push(req.partId);
      } else if (claimBoardSignals(req.partId, 1)) {
        if (use4Pin) usa4PinAuxLeft--;
        else usaOpt110Left--;
        coverClaimedSignal(req.partId, '.110-quick-disconnect', takeGnd, addUsaLeads);
      }
    }
  }

  // Pass 3: Discrete leads cover ONLY uncovered known-terminal controls within remaining encoder inputs.
  const discreteByTerm = new Map<TerminalType, number>();
  const discreteReturnByTerm = new Map<TerminalType, number>();
  const discreteCoveredIds: string[] = [];
  if (hasDiscrete) {
    for (const [term, qty] of returnShortfall.entries()) discreteReturnByTerm.set(term, qty);
    returnShortfall.clear();
    lowReturnParts.length = 0;
    for (const req of switchControls) {
      if (covered.has(req.partId) || exceededInputParts.has(req.partId)) continue;
      const sigs = signalCountFor(req);
      if (!claimBoardSignals(req.partId, sigs)) continue;
      covered.add(req.partId);
      discreteCoveredIds.push(req.partId);
      const count = sigs + returnCountFor(req);
      discreteByTerm.set(req.terminalType, (discreteByTerm.get(req.terminalType) ?? 0) + count);
      if (req.variantId === SEIMITSU_5PIN_ID) {
        pushIssue(
          issues,
          'warning',
          'SEIMITSU_5PIN_FLIP_REQUIRED',
          `${req.label}: verify Seimitsu LS-32-01 5-pin pinout before crimping discrete lever pigtail.`,
          [req.partId],
          'discrete-leads',
        );
      }
    }
    lowSignalParts.length = 0;
    missingAuxParts.length = 0;
    if (encoder.maxSignalInputs === null && discreteCoveredIds.length > 0) {
      addUnresolvedIssue(
        issues,
        unresolved,
        'unknown',
        'UNVERIFIED_ENCODER_INPUT_CAPACITY',
        `${encoder.label} has no verified digital signal-input limit; confirm enough unused board inputs exist for ${discreteCoveredIds.length} discrete control(s).`,
        discreteCoveredIds,
        'discrete-leads',
      );
    }
  }

  if (exceededInputParts.size > 0 && encoder.maxSignalInputs !== null) {
    const overflowIds = [...exceededInputParts];
    pushIssue(
      issues,
      'blocker',
      'EXCEEDS_ENCODER_INPUTS',
      `${overflowIds.length} control(s) exceed ${encoder.label}'s ${encoder.maxSignalInputs} documented signal inputs; extra wire cannot create encoder channels.`,
      overflowIds,
      hasDiscrete ? 'discrete-leads' : usaUsable ? 'fa-usa-wire-bundle' : active20Opt,
    );
  }
  if (missingAuxParts.length > 0) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'warning',
      'MISSING_AUX_HARNESS',
      `FA-UFB20PIN-HARNESS excludes the 4-pin L3/R3/Touchpad cable needed for ${missingAuxParts.length} aux button(s).`,
      missingAuxParts,
      'fa-ufb20pin-harness',
    );
  }
  if (lowSignalParts.length > 0) {
    pushIssue(
      issues,
      'blocker',
      'INSUFFICIENT_SIGNAL_LEADS',
      `${lowSignalParts.length} control(s) exceed available signal leads in the selected harness.`,
      lowSignalParts,
      usaUsable ? 'fa-usa-wire-bundle' : active20Opt,
    );
  }
  if (lowReturnParts.length > 0) {
    const detail = [...returnShortfall.entries()]
      .map(([t, q]) => `${q}× ${TERMINAL_DISPLAY[t]}`)
      .join(', ');
    pushIssue(
      issues,
      'blocker',
      'INSUFFICIENT_RETURNS',
      `Too few matching ground returns (${detail} short) for ${lowReturnParts.length} control(s).`,
      lowReturnParts,
      usaUsable ? 'fa-usa-wire-bundle' : active20Opt,
    );
  }
  if (options.length === 0 && requirements.length > 0) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'unknown',
      'NO_HARNESS_SELECTED',
      'No harness or discrete lead option selected.',
      requirements.map((r) => r.partId),
    );
  }

  // USB feed-through & missing mating plug halves.
  const internalCableDesc = internalUsbCableLabel(encoder.usbPortType);
  if (hasNeutrik) {
    if (encoder.breakoutRequired && context?.breakoutBoardInstalled !== true) {
      pushIssue(
        issues,
        'warning',
        'MINI_BREAKOUT_REQUIRED',
        `${encoder.label} has no pre-soldered USB port; verify USB breakout before mating to NAUSB-W.`,
        [],
        'neutrik-nausb-w-ab',
      );
    }
    if (encoder.usbPortType === 'unknown') {
      addUnresolvedIssue(
        issues,
        unresolved,
        'unknown',
        'UNVERIFIED_ENCODER_USB_PORT',
        `${encoder.label} board-side USB connector is unverified; confirm breakout or encoder USB port before ordering the internal NAUSB-W cable.`,
        [],
        'neutrik-nausb-w-ab',
      );
    }
    if (context?.internalUsbCableIncluded !== true) {
      addUnresolvedIssue(
        issues,
        unresolved,
        'warning',
        'MISSING_PLUG_HALF',
        `Neutrik NAUSB-W missing internal mating cable: ${internalCableDesc} (sold separately).`,
        [],
        'neutrik-nausb-w-ab',
      );
    }
    if (context?.externalUsbCableIncluded !== true) {
      addUnresolvedIssue(
        issues,
        unresolved,
        'warning',
        'MISSING_PLUG_HALF',
        'Neutrik NAUSB-W missing external host USB cable (NAUSB-W front to host, sold separately).',
        [],
        'neutrik-nausb-w-ab',
      );
    }
    if (context?.usbSealingCoverIncluded !== true || context?.usbFinishSpecified !== true) {
      pushIssue(
        issues,
        'warning',
        'OPTIONAL_PART_UNSPECIFIED',
        'Neutrik NAUSB-W finish (nickel vs black) and optional SCDP sealing cover are sold/selected separately.',
        [],
        'neutrik-nausb-w-ab',
      );
    }
  } else if (context?.requireUsbPassThrough === true) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'warning',
      'MISSING_PLUG_HALF',
      'USB pass-through required, but Neutrik NAUSB-W and mating internal/external cables are not selected.',
      [],
    );
  }

  // Return count & ground-chain reach verification.
  const neededReturns = requirements.reduce((sum, req) => sum + returnCountFor(req), 0);
  const availableByTerminal: Partial<Record<TerminalType, number>> = {};
  let totalAvailableReturns = 0;
  const addAvailableReturn = (term: TerminalType, qty: number): void => {
    if (qty <= 0) return;
    availableByTerminal[term] = (availableByTerminal[term] ?? 0) + qty;
    totalAvailableReturns += qty;
  };
  if (brookUsable) {
    addAvailableReturn('.110-quick-disconnect', 14);
    if (!adapterConsumedHarness5Pin) addAvailableReturn('5-pin-jst-ph', 1);
  } else if (fa20Usable) {
    addAvailableReturn('.110-quick-disconnect', 11);
    if (!adapterConsumedHarness5Pin) addAvailableReturn('5-pin-jst-ph', 1);
  }
  if (adapterConsumed5Pin) {
    addAvailableReturn('.187-quick-disconnect', 4);
  }
  if (usaUsable) {
    addAvailableReturn('.187-quick-disconnect', 30);
    addAvailableReturn('.110-quick-disconnect', 3 + (usaFourPinUsable ? 1 : 0));
  }
  const neededTerms = new Set<TerminalType>();
  for (const req of requirements) {
    if (returnCountFor(req) > 0) neededTerms.add(req.terminalType);
  }
  const matchingReturns =
    neededTerms.size > 0
      ? [...neededTerms].reduce((sum, term) => sum + (availableByTerminal[term] ?? 0), 0)
      : totalAvailableReturns;
  const availableReturns: number | null = hasDiscrete
    ? null
    : options.length === 0
      ? 0
      : matchingReturns;

  const hasWiring = hasBrook || hasFa20 || hasUsa || hasAdapter || hasDiscrete;
  const positiveDim = (value?: number): number =>
    value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
  const explicitSpanIn = positiveDim(context?.requiredGroundSpanIn);
  const minSpanIn = Math.max(
    explicitSpanIn,
    positiveDim(context?.panelWidthIn),
    neededReturns * MIN_TAP_PITCH_IN,
  );
  const chainLen = context?.groundChainLengthIn;
  const measuredChainLen: number | null =
    typeof chainLen === 'number' && Number.isFinite(chainLen) ? chainLen : null;
  const reachExplicitlyVerified =
    context?.groundReachVerified === true || context?.harnessLeadLengthVerified === true;
  let reachStatus: GroundReachStatus;

  if (neededReturns === 0) {
    reachStatus = 'verified';
  } else if (lowReturnParts.length > 0) {
    reachStatus = 'insufficient';
  } else if (measuredChainLen !== null && measuredChainLen < minSpanIn) {
    reachStatus = 'insufficient';
    const spanKind = explicitSpanIn > 0 ? 'measured route span' : 'estimated panel span';
    pushIssue(
      issues,
      'blocker',
      'INSUFFICIENT_GROUND_REACH',
      `Ground chain length (${measuredChainLen.toFixed(1)} in) is below ${spanKind} (${minSpanIn.toFixed(1)} in).`,
      switchControls.map((r) => r.partId),
    );
  } else if (reachExplicitlyVerified) {
    reachStatus = 'verified';
  } else {
    reachStatus = 'unmeasured-length';
    if (hasWiring) {
      const widePanel =
        (context?.panelWidthIn !== undefined && context.panelWidthIn > COMPACT_MAX_WIDTH_IN) ||
        (context?.panelDepthIn !== undefined && context.panelDepthIn > COMPACT_MAX_WIDTH_IN);
      const msg =
        measuredChainLen !== null
          ? `Total ground chain length (${measuredChainLen.toFixed(1)} in) alone does not confirm per-tap spacing or 2D/3D control routing across actual control positions and panel depth; verify route reach explicitly.`
          : widePanel
            ? `Panel dimensions exceed ${COMPACT_MAX_WIDTH_IN} in with unmeasured harness/ground-chain lengths; verify control routing and tap spacing.`
            : 'Harness wire lengths and ground daisy-chain tap spacing are unmeasured; confirm routing against actual control positions and panel depth.';
      addUnresolvedIssue(issues, unresolved, 'unknown', 'UNKNOWN_HARNESS_LENGTH', msg, []);
    }
  }

  // Unused extras reporting.
  if (brookUsable || fa20Usable) {
    addExtra(unusedExtras, 'Unused 5-pin JST PH lever connector', harness5PinLeft, '5-pin-jst-ph');
    addExtra(unusedExtras, 'Unused .110" action leads', act110Left, '.110-quick-disconnect');
    addExtra(unusedExtras, 'Unused .110" option leads', opt110Left, '.110-quick-disconnect');
    if (brookUsable) {
      addExtra(
        unusedExtras,
        'Unused 4-pin L3/R3/TP .110" leads',
        brook4PinAuxLeft,
        '.110-quick-disconnect',
      );
    }
    addExtra(
      unusedExtras,
      'Unused .110" ground daisy-chain taps',
      gnd20PinLeft + (brookUsable ? brook4PinGndLeft : 0),
      '.110-quick-disconnect',
    );
  }
  if (usaUsable) {
    addExtra(
      unusedExtras,
      'Unused .187" discrete signal leads',
      usaSig187Left,
      '.187-quick-disconnect',
    );
    addExtra(
      unusedExtras,
      'Unused .187" ground daisy-chain taps',
      usaGnd187Left,
      '.187-quick-disconnect',
    );
    addExtra(unusedExtras, 'Unused .110" option leads', usaOpt110Left, '.110-quick-disconnect');
    addExtra(
      unusedExtras,
      'Unused .110" option ground taps',
      usaOptGnd110Left,
      '.110-quick-disconnect',
    );
    if (usaFourPinUsable) {
      addExtra(
        unusedExtras,
        'Unused 4-pin L3/R3/TP .110" signal leads',
        usa4PinAuxLeft,
        '.110-quick-disconnect',
      );
      addExtra(
        unusedExtras,
        'Unused 4-pin L3/R3/TP .110" ground lead',
        usa4PinGndLeft,
        '.110-quick-disconnect',
      );
    }
  }

  // Single-counted Budget lines (zero duplicate allowances).
  if (hasBrook) {
    addBudget(
      budgetLines,
      'harness:brook-fighting-board-cable',
      'brook-fighting-board-cable',
      OPTION_LABELS['brook-fighting-board-cable'],
      1,
      'harness',
      true,
      brookLeads,
      false,
      'Primary 20-pin + 4-pin .110" harness replacing discrete leads for covered controls.',
    );
  }
  if (hasFa20) {
    addBudget(
      budgetLines,
      'harness:fa-ufb20pin-harness',
      'fa-ufb20pin-harness',
      OPTION_LABELS['fa-ufb20pin-harness'],
      1,
      'harness',
      true,
      fa20Leads,
      false,
      '20-pin .110" harness replacing discrete leads for covered controls (excludes 4-pin aux).',
    );
    if (missingAuxParts.length > 0) {
      addBudget(
        budgetLines,
        'accessory:4-pin-aux-harness',
        null,
        '4-pin JST PH L3/R3/Touchpad harness (.110" QDs, sold separately)',
        1,
        'harness',
        true,
        0,
        false,
        `Needed for ${missingAuxParts.length} uncovered L3/R3/TP aux button(s).`,
      );
    }
  }
  if (hasUsa) {
    addBudget(
      budgetLines,
      'harness:fa-usa-wire-bundle',
      'fa-usa-wire-bundle',
      OPTION_LABELS['fa-usa-wire-bundle'],
      1,
      'kit',
      true,
      usaLeads,
      false,
      'Mixed .187" + .110" screw-terminal bundle replacing discrete wire for covered controls.',
    );
  }
  if (hasAdapter) {
    addBudget(
      budgetLines,
      'adapter:fa-187-to-5pin-lever-adapter',
      'fa-187-to-5pin-lever-adapter',
      OPTION_LABELS['fa-187-to-5pin-lever-adapter'],
      1,
      'adapter',
      true,
      adapterLeads,
      false,
      'Converts 5-pin JST PH lever plug to 4× .187" lever microswitches (lever only).',
    );
  }
  if (hasNeutrik) {
    addBudget(
      budgetLines,
      'usb:neutrik-nausb-w-ab',
      'neutrik-nausb-w-ab',
      OPTION_LABELS['neutrik-nausb-w-ab'],
      1,
      'each',
      false,
      0,
      false,
      'Reversible D-series USB A/B panel feed-through.',
    );
    if (context?.internalUsbCableIncluded !== true) {
      addBudget(
        budgetLines,
        `usb:internal-cable:${encoder.usbPortType}`,
        null,
        internalCableDesc,
        1,
        'cable',
        false,
        0,
        false,
        encoder.usbPortType === 'unknown'
          ? 'Required internal mating half sold separately; verify encoder/breakout USB connector before ordering.'
          : 'Required internal mating half sold separately.',
      );
    }
    if (context?.externalUsbCableIncluded !== true) {
      addBudget(
        budgetLines,
        'usb:external-cable',
        null,
        'External host USB cable (NAUSB-W front to host)',
        1,
        'cable',
        false,
        0,
        false,
        'Required external mating half sold separately.',
      );
    }
    if (context?.usbSealingCoverIncluded !== true) {
      addBudget(
        budgetLines,
        'usb:neutrik-scdp-cover',
        null,
        'Neutrik SCDP rubber sealing cover / gasket',
        1,
        'each',
        false,
        0,
        true,
        'Optional dust/sealing cover sold separately.',
      );
    }
  }
  if (hasDiscrete) {
    for (const term of [...discreteByTerm.keys()].sort(compareLex)) {
      const qty = discreteByTerm.get(term) ?? 0;
      addBudget(
        budgetLines,
        `discrete:${term}`,
        null,
        `Discrete leads + ${TERMINAL_DISPLAY[term]} sockets (uncovered controls only)`,
        qty,
        'lead',
        false,
        qty,
        false,
        `Single-counted discrete leads for uncovered ${TERMINAL_DISPLAY[term]} controls only.`,
      );
    }
    for (const term of [...discreteReturnByTerm.keys()].sort(compareLex)) {
      const qty = discreteReturnByTerm.get(term) ?? 0;
      addBudget(
        budgetLines,
        `discrete-return:${term}`,
        null,
        `Additional ${TERMINAL_DISPLAY[term]} ground return taps (shortfall only)`,
        qty,
        'tap',
        false,
        qty,
        false,
        'Covers only ground return taps not supplied by the bundled harness.',
      );
    }
  }

  const coveredPartIds = requirements.filter((r) => covered.has(r.partId)).map((r) => r.partId);
  const uncoveredPartIds = requirements.filter((r) => !covered.has(r.partId)).map((r) => r.partId);

  const hasBlocker = issues.some((i) => i.severity === 'blocker');
  if (encoder.known && !encoder.manual && !encoder.pinoutVerified && !hasBlocker) {
    addUnresolvedIssue(
      issues,
      unresolved,
      'unknown',
      'UNVERIFIED_ENCODER_PINOUT',
      `${encoder.label} lacks a verified model-specific pinout drawing; confirm physical PCB silkscreen and header pin order before finalizing harness.`,
      [],
    );
  }
  const hasUnknown = issues.some((i) => i.severity === 'unknown');
  const hasReviewWarning = issues.some(
    (i) => i.code === 'MISSING_AUX_HARNESS' || i.code === 'MISSING_PLUG_HALF',
  );

  const status: HarnessCompatibilityStatus = hasBlocker
    ? 'incompatible'
    : hasUnknown || hasReviewWarning || uncoveredPartIds.length > 0 || requirements.length === 0
      ? 'review-required'
      : hasAdapter && leverAdapterActive
        ? 'compatible-with-adapter'
        : 'compatible';

  return {
    status,
    encoderVariantId,
    selectedOptions: options,
    coveredPartIds,
    uncoveredPartIds,
    issues,
    adapterChecks,
    returnCheck: {
      needed: neededReturns,
      available: availableReturns,
      availableByTerminal,
      reachStatus,
      crossPlayerGroundAllowed: false,
    },
    unusedExtras,
    unresolvedItems: uniqueStrings(unresolved),
    budgetLines,
  };
}

export function harnessBudgetItems(evaluation: HarnessEvaluation): readonly HarnessBudgetLine[] {
  const seen = new Set<string>();
  return evaluation.budgetLines.filter((line) => {
    if (seen.has(line.key) || line.quantity <= 0) return false;
    seen.add(line.key);
    return true;
  });
}

const isDiscreteOnly = (options: readonly HarnessOptionId[]): boolean =>
  options.every((opt) => opt === 'discrete-leads' || opt === 'neutrik-nausb-w-ab');

function recommendationTier(rec: HarnessRecommendation): number {
  const { status, selectedOptions } = rec.evaluation;
  const discreteOnly = isDiscreteOnly(selectedOptions);
  const hybrid = !discreteOnly && selectedOptions.includes('discrete-leads');
  if (status === 'compatible' && !discreteOnly && !hybrid) return 0;
  if (status === 'compatible-with-adapter' && !hybrid) return 1;
  if (status === 'compatible' || status === 'compatible-with-adapter') return 2;
  return status === 'review-required' ? 3 : 4;
}

const priorityKey = (options: readonly HarnessOptionId[]): string =>
  options.map((opt) => `${OPTION_PRIORITY[opt]}:${opt}`).join('+');

function summarizeRecommendation(
  options: readonly HarnessOptionId[],
  ev: HarnessEvaluation,
): { readonly label: string; readonly summary: string } {
  const label = options.map((opt) => OPTION_LABELS[opt]).join(' + ');
  const count = (sev: HarnessIssueSeverity): number =>
    ev.issues.filter((i) => i.severity === sev).length;
  const summary =
    ev.status === 'compatible'
      ? `Compatible (${ev.coveredPartIds.length} covered, ${count('warning')} warning(s)).`
      : ev.status === 'compatible-with-adapter'
        ? `Compatible with lever adapter (${ev.coveredPartIds.length} covered, ${count('warning')} warning(s)).`
        : ev.status === 'review-required'
          ? `Review required (${ev.coveredPartIds.length} covered, ${ev.uncoveredPartIds.length} uncovered, ${count('unknown')} unknown(s)).`
          : `Incompatible (${count('blocker')} blocker(s), ${ev.uncoveredPartIds.length} uncovered).`;
  return { label, summary };
}

export function recommendHarnesses(
  encoderVariantId: string,
  requirements: readonly PanelTerminalRequirement[],
  context?: HarnessEvaluationContext,
): readonly HarnessRecommendation[] {
  const usb: readonly HarnessOptionId[] =
    context?.requireUsbPassThrough === true ? ['neutrik-nausb-w-ab'] : [];

  const candidates: (readonly HarnessOptionId[])[] = [
    ['brook-fighting-board-cable', ...usb],
    ['fa-ufb20pin-harness', ...usb],
    ['fa-usa-wire-bundle', ...usb],
    ['brook-fighting-board-cable', 'fa-187-to-5pin-lever-adapter', ...usb],
    ['fa-ufb20pin-harness', 'fa-187-to-5pin-lever-adapter', ...usb],
    ['discrete-leads', ...usb],
  ];

  const results: HarnessRecommendation[] = [];
  const evalPush = (opts: readonly HarnessOptionId[]): HarnessEvaluation => {
    const evaluation = evaluateHarnessCombination(encoderVariantId, requirements, opts, context);
    const { label, summary } = summarizeRecommendation(opts, evaluation);
    results.push({ options: evaluation.selectedOptions, label, summary, evaluation });
    return evaluation;
  };

  let usaEval: HarnessEvaluation | undefined;
  let brookEval: HarnessEvaluation | undefined;
  let brookAdapterEval: HarnessEvaluation | undefined;
  for (const opts of candidates) {
    const ev = evalPush(opts);
    if (opts[0] === 'fa-usa-wire-bundle') usaEval = ev;
    if (opts[0] === 'brook-fighting-board-cable') {
      if (opts[1] === 'fa-187-to-5pin-lever-adapter') brookAdapterEval = ev;
      else brookEval = ev;
    }
  }

  const needsSupplement = (ev: HarnessEvaluation): boolean =>
    ev.coveredPartIds.length > 0 &&
    (ev.uncoveredPartIds.length > 0 ||
      ev.issues.some(
        (i) => i.code === 'INSUFFICIENT_RETURNS' || i.code === 'INSUFFICIENT_SIGNAL_LEADS',
      ));

  const hasHeaderBlocker = (ev: HarnessEvaluation): boolean =>
    ev.issues.some(
      (i) =>
        i.severity === 'blocker' &&
        (i.code === 'MINI_BREAKOUT_REQUIRED' || i.code === 'ENCODER_HEADER_MISSING'),
    );

  if (usaEval && needsSupplement(usaEval) && !hasHeaderBlocker(usaEval)) {
    evalPush(['fa-usa-wire-bundle', 'discrete-leads', ...usb]);
  }
  if (brookEval && needsSupplement(brookEval) && !hasHeaderBlocker(brookEval)) {
    evalPush(['brook-fighting-board-cable', 'discrete-leads', ...usb]);
  }
  if (
    brookAdapterEval &&
    needsSupplement(brookAdapterEval) &&
    !hasHeaderBlocker(brookAdapterEval) &&
    brookAdapterEval.adapterChecks.some((c) => c.sourceEndMatched && c.targetEndMatched)
  ) {
    evalPush([
      'brook-fighting-board-cable',
      'fa-187-to-5pin-lever-adapter',
      'discrete-leads',
      ...usb,
    ]);
  }

  const sevCount = (r: HarnessRecommendation, s: HarnessIssueSeverity): number =>
    r.evaluation.issues.filter((i) => i.severity === s).length;
  const discreteLeadCount = (r: HarnessRecommendation): number =>
    r.evaluation.budgetLines
      .filter((l) => !l.replacesDiscreteWire)
      .reduce((sum, l) => sum + l.coveredLeadCount, 0);

  results.sort(
    (a, b) =>
      recommendationTier(a) - recommendationTier(b) ||
      sevCount(a, 'blocker') - sevCount(b, 'blocker') ||
      a.evaluation.uncoveredPartIds.length - b.evaluation.uncoveredPartIds.length ||
      sevCount(a, 'unknown') - sevCount(b, 'unknown') ||
      Number(isDiscreteOnly(a.options)) - Number(isDiscreteOnly(b.options)) ||
      discreteLeadCount(a) - discreteLeadCount(b) ||
      sevCount(a, 'warning') - sevCount(b, 'warning') ||
      compareLex(priorityKey(a.options), priorityKey(b.options)),
  );

  return results;
}
