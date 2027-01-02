// Catalog encoder & harness wiring reconciliation (#787) and
// single-counted Budget reconciliation (#788).

import { brookBoardSpecs, isBrookBoardVariantId } from '../hardware/brook-encoders.mjs';
import { supplierCatalog } from '../hardware/supplier-catalog.mjs';
import type { SwitchIncludedState, TerminalType } from '../hardware/supplier-schema.mjs';
import type { Design } from '../model.mjs';
import type { ArtProject } from './art-model.mjs';
import { specialtyRequirement } from './auto-wire-catalog.mjs';
import { estimateHarness } from './auto-wire-estimates.mjs';
import { isLocked, picoAction, wireGroups, type WireGroup } from './auto-wire-model.mjs';
import type { Disconnect } from './controller-hardware-input.mjs';
import { costFingerprint, type CostItem, type Scope } from './cost-model.mjs';
import { sourceOf, type Slot } from './dock-model.mjs';
import { dormantDockPrefixes } from './dock-restore.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import {
  canonicalizeControlAction,
  checkPlatformCompatibility,
  createCatalogEncoder,
  detectEncoderProfileId,
  encoderProfiles,
  getEncoderCatalogMeta,
  inspectEncoderTerminals,
  isEncoderProfileId,
  validateEncoderMeta,
  type EncoderCatalogMeta,
  type EncoderProfileId,
  type MultiStickRole,
  type PlatformCompatibilityResult,
} from './encoder-profiles.mjs';
import {
  HARNESS_OPTION_IDS,
  derivePanelTerminalRequirements,
  evaluateHarnessCombination,
  harnessBudgetItems,
  isHarnessOptionId,
  type HarnessEvaluation,
  type HarnessEvaluationContext,
  type HarnessOptionId,
  type PanelTerminalRequirement,
} from './harness-matcher.mjs';
import type { BoardPlacement } from './pcb-profile.mjs';
import {
  emptyWiring,
  isDormantTarget,
  validateWiring,
  wireLength,
  wirePanels,
  type Encoder,
  type Link,
  type Terminal,
  type WireTarget,
  type Wiring,
} from './wire-model.mjs';

const WIRE_HARNESS_SET = new Set<HarnessOptionId>([
  'brook-fighting-board-cable',
  'fa-ufb20pin-harness',
  'fa-usa-wire-bundle',
  'discrete-leads',
]);
const ADAPTER_SET = new Set<HarnessOptionId>(['fa-187-to-5pin-lever-adapter']);
export const USB_OPTION_ID: HarnessOptionId = 'neutrik-nausb-w-ab';

export interface CatalogWiringSelection {
  readonly groupId: string;
  readonly profileId: EncoderProfileId;
  readonly harnessIds: readonly HarnessOptionId[];
  readonly plugPrefix?: string;
  readonly boardId?: string;
  readonly boardName?: string;
  readonly playerLabel?: string;
  readonly commonGroundChain?: boolean;
  readonly usbPassThroughId?: string;
  readonly observedPlatforms?: readonly string[];
  readonly breakoutNote?: string;
  readonly harnessContext?: HarnessEvaluationContext;
  readonly partVariantOverrides?: Readonly<Record<string, string>>;
  readonly targetPlatform?: string;
  readonly multiStickRole?: MultiStickRole;
}

export interface CatalogWiringOptions {
  readonly targetPlatform?: string;
  readonly observedPlatforms?: readonly string[];
  readonly recordNominalDisconnects?: boolean;
}

export interface CatalogWireDiffEntry {
  readonly wireId: string;
  readonly tag: string;
  readonly targetId: string;
  readonly controlName: string;
  readonly boardId: string;
  readonly boardName: string;
  readonly change: 'added' | 'updated' | 'removed' | 'preserved-locked';
  readonly beforePin?: string;
  readonly afterPin?: string;
  readonly beforePlug?: string;
  readonly afterPlug?: string;
  readonly connectorNote: string;
}

export interface CatalogBoardChange {
  readonly groupId: string;
  readonly boardId: string;
  readonly action: 'added' | 'updated';
  readonly profileId: EncoderProfileId;
  readonly boardName: string;
}

export interface CatalogWiringProposal {
  readonly nextWiring: Wiring;
  readonly added: readonly Link[];
  readonly updated: readonly Link[];
  readonly removed: readonly Link[];
  readonly preservedLocked: readonly Link[];
  readonly boardChanges: readonly CatalogBoardChange[];
  readonly changedCount: number;
  readonly diff: readonly CatalogWireDiffEntry[];
  readonly holds: readonly string[];
  readonly serviceNotes: readonly string[];
  readonly harnessEvaluations: Readonly<Record<string, HarnessEvaluation>>;
  readonly platformChecks: Readonly<Record<string, PlatformCompatibilityResult>>;
  readonly firmwareModified: false;
}

export interface GroupEnclosureContext {
  readonly enclosure: MeasuredEnclosure | null;
  readonly slot: Slot | null;
  readonly installedBoards: readonly BoardPlacement[];
  readonly design: Design | null;
}

const key = (text: string): string => text.trim().toUpperCase();

function linkDisconnectRevision(link: Link): string {
  return costFingerprint(
    canonicalJson([link.id, link.target, link.board, link.pin, link.via, link.plug]),
  );
}

function slugId(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'station';
}

const groupBoardId = (g: WireGroup): string => `enc-${slugId(g.id).slice(0, 72)}`;

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function deterministicLinkId(targetId: string, used: Set<string>): string {
  const clean = targetId.replaceAll(':', '-');
  const base =
    clean.length <= 72 ? 'auto-' + clean : `auto-${clean.slice(-60)}-${fnv1aHex(targetId)}`;
  return uniqueString(base, used);
}

export function contactOf(targetId: string): string {
  const idx = targetId.lastIndexOf(':');
  return idx >= 0 ? targetId.slice(0, idx) : targetId;
}

export function targetRole(target: WireTarget): string {
  if (target.unknownMechanisms || target.label === 'Interface') return '';
  if (target.role?.trim()) return target.role.trim();
  if (/^(Up|Down|Left|Right)$/.test(target.label)) return target.label;
  if (/^Coin switch( [12])?$/.test(target.label)) return 'Coin';
  return '';
}

function uniqueString(base: string, used: Set<string>, upper = false): string {
  let candidate = base;
  let n = 1;
  while (used.has(upper ? key(candidate) : candidate)) {
    candidate = `${base}-${++n}`;
  }
  used.add(upper ? key(candidate) : candidate);
  return candidate;
}

function canonicalHarnessOrder(ids: readonly HarnessOptionId[]): readonly HarnessOptionId[] {
  const set = new Set(ids);
  return HARNESS_OPTION_IDS.filter((id) => set.has(id));
}

export function metaHarnessOptions(
  meta: EncoderCatalogMeta | undefined,
): readonly HarnessOptionId[] {
  if (!meta) return [];
  const collected: HarnessOptionId[] = [];
  for (const id of meta.harnessIds ?? []) if (isHarnessOptionId(id)) collected.push(id);
  for (const id of meta.adapterIds ?? []) if (isHarnessOptionId(id)) collected.push(id);
  if (meta.usbPassThroughId && isHarnessOptionId(meta.usbPassThroughId)) {
    collected.push(meta.usbPassThroughId);
  }
  return canonicalHarnessOrder(collected);
}

export function groupEnclosureContext(project: ArtProject, panelId: string): GroupEnclosureContext {
  const cabinet = project.cabinet;
  if (panelId === 'controller') {
    return { enclosure: null, slot: null, installedBoards: [], design: project.design };
  }
  const mount = cabinet?.mount;
  if (panelId.startsWith('dock:') && mount?.source.kind === 'arcade-builders-dock') {
    const slotId = panelId.split(':')[3];
    const slot = mount.source.slots.find((s) => s.id === slotId) ?? null;
    const enclosure = slot ? sourceOf(mount.source, slot) : null;
    return {
      enclosure,
      slot,
      installedBoards: enclosure?.measurements.installation?.boards ?? [],
      design: enclosure?.source.design ?? null,
    };
  }
  if (panelId.startsWith('mount:') && mount?.source.kind === 'arcade-builders-enclosure') {
    const enclosure = mount.source;
    return {
      enclosure,
      slot: null,
      installedBoards: enclosure.measurements.installation?.boards ?? [],
      design: enclosure.source.design,
    };
  }
  if (panelId.startsWith('snapshot:') && cabinet?.source) {
    return { enclosure: null, slot: null, installedBoards: [], design: cabinet.source.design };
  }
  return { enclosure: null, slot: null, installedBoards: [], design: null };
}

function resolveOverrideVariant(ref: string | undefined): {
  readonly variantId: string | null;
  readonly terminalType: TerminalType;
  readonly switchIncluded: SwitchIncludedState;
  readonly note?: string;
} {
  if (!ref?.trim()) return { variantId: null, terminalType: 'unknown', switchIncluded: 'unknown' };
  const clean = ref.trim();
  const direct = supplierCatalog.getVariant(clean);
  let variant = direct;
  if (!variant) {
    const offer = supplierCatalog.getOffer(clean);
    if (offer) {
      if (offer.matchStatus === 'exact-match' && offer.variantId) {
        variant = supplierCatalog.getVariant(offer.variantId);
      } else {
        return {
          variantId: null,
          terminalType: 'unknown',
          switchIncluded: 'unknown',
          note: `Offer "${clean}" (${offer.matchStatus}) does not isolate a single switch terminal variant; select an exact catalog variant.`,
        };
      }
    }
  }
  if (!variant) {
    const isMechanical =
      supplierCatalog.getPart(clean) !== undefined ||
      supplierCatalog.findByCatalogProfile(clean).variants.length > 0;
    return {
      variantId: null,
      terminalType: 'unknown',
      switchIncluded: 'unknown',
      note: isMechanical
        ? `Mechanical part/profile reference "${clean}" does not establish switch terminal width; select a specific catalog variant.`
        : `No verified switch terminal record for "${clean}"; confirm physically.`,
    };
  }
  const known = variant.terminals.filter((t) => t !== 'unknown');
  const terminalType: TerminalType =
    known.length === 1 && known[0] !== undefined ? known[0] : 'unknown';
  return {
    variantId: variant.id,
    terminalType,
    switchIncluded: variant.switchIncluded,
  };
}

export function deriveGroupTerminalRequirements(
  project: ArtProject,
  group: WireGroup,
  partVariantOverrides?: Readonly<Record<string, string>>,
): readonly PanelTerminalRequirement[] {
  const ctx = groupEnclosureContext(project, group.panel.id);
  if (ctx.design) {
    return derivePanelTerminalRequirements(ctx.design, {
      ...(partVariantOverrides ? { partVariantOverrides } : {}),
    });
  }
  // Player deck stations or cabinet accessories: derive honest requirements from unique controls.
  const seen = new Set<string>();
  const reqs: PanelTerminalRequirement[] = [];
  for (const target of group.targets) {
    if (seen.has(target.part)) continue;
    seen.add(target.part);
    const hw = target.hardware ?? '';
    const isDeck =
      target.kind === 'external' ||
      target.label === 'Interface' ||
      /^(?:trackball|spinner|wheel|pedal)$/.test(hw);
    if (isDeck) {
      reqs.push({
        partId: target.part,
        label: target.name,
        controlKind: hw === 'spinner' ? 'spinner' : hw === 'trackball' ? 'trackball' : 'auxiliary',
        role: 'deck-control',
        variantId: null,
        terminalType: 'unknown',
        contactCount: 0,
        switchIncluded: 'not-applicable',
        sharedGroundEligible: false,
        matingNotes: [
          'Specialty/optical interface requires dedicated wiring outside shared ground.',
        ],
        unknowns: [`${target.name}: verify dedicated interface separately.`],
      });
      continue;
    }
    const isStick =
      hw === 'stick' || hw === 'fourWay' || /^(Up|Down|Left|Right)$/.test(target.label);
    const isAux = hw === 'auxiliary' || hw === 'aux' || hw === 'coin';
    const overrideRef =
      partVariantOverrides && Object.hasOwn(partVariantOverrides, target.part)
        ? partVariantOverrides[target.part]
        : undefined;
    const override = resolveOverrideVariant(overrideRef);
    const role = isStick ? 'lever-direction' : isAux ? 'aux-button' : 'action-button';
    const unknowns: string[] = [];
    if (override.note) unknowns.push(`${target.name}: ${override.note}`);
    else if (override.switchIncluded === 'excluded') {
      unknowns.push(
        `${target.name}: no switch installed; select switches before finalizing harness.`,
      );
    } else if (override.terminalType === 'unknown') {
      unknowns.push(
        `${target.name}: switch terminal width unknown; assign catalog variant or verify.`,
      );
    }
    reqs.push({
      partId: target.part,
      label: target.name,
      controlKind: isStick ? 'stick' : isAux ? 'auxiliary' : 'button',
      role,
      variantId: override.variantId,
      terminalType: override.terminalType,
      contactCount:
        override.switchIncluded === 'excluded'
          ? 0
          : isStick
            ? override.terminalType === '5-pin-jst-ph'
              ? 5
              : override.terminalType === 'unknown'
                ? 0
                : 8
            : 2,
      switchIncluded: override.switchIncluded,
      sharedGroundEligible: true,
      matingNotes: [],
      unknowns,
    });
  }
  return reqs;
}

function deterministicBoard(
  profileId: EncoderProfileId,
  boardId: string,
  boardName: string,
  meta: EncoderCatalogMeta,
  existing?: Encoder,
): Encoder {
  const sameProfile = existing !== undefined && detectEncoderProfileId(existing) === profileId;
  if (sameProfile) {
    return {
      ...existing,
      name: boardName,
      meta,
    };
  }
  const created = createCatalogEncoder(profileId, {
    id: boardId,
    name: boardName,
    meta,
  });
  const terminals: Terminal[] =
    profileId === 'gp2040-pico-r3' || profileId === 'manual-encoder'
      ? created.terminals.map((t, i) => ({
          ...t,
          id: `${boardId.slice(0, 80)}-p${i + 1}`,
        }))
      : created.terminals;
  return {
    ...created,
    ...(existing?.mount !== undefined ? { mount: structuredClone(existing.mount) } : {}),
    meta,
    terminals,
  };
}

function defaultPlugFor(
  group: WireGroup,
  groups: readonly WireGroup[],
  profileId: EncoderProfileId,
  harnessIds: readonly HarnessOptionId[],
  usedDockPlugs: Set<string>,
): string {
  const isDock = group.panel.id.startsWith('dock:') || !!group.panel.removalCable;
  const dockIndex = groups
    .filter((g) => g.panel.id.startsWith('dock:') || !!g.panel.removalCable)
    .indexOf(group);
  const playerIndex = groups.filter((g) => g.panel.id.startsWith('players:')).indexOf(group);
  const prefix = isDock
    ? `P${dockIndex + 1}`
    : playerIndex >= 0
      ? `P${playerIndex + 1}`
      : `J${groups.indexOf(group) + 1}`;
  const suffix = harnessIds.includes('brook-fighting-board-cable')
    ? 'J20'
    : harnessIds.includes('fa-ufb20pin-harness')
      ? 'FA20'
      : harnessIds.includes('fa-usa-wire-bundle')
        ? 'USA'
        : profileId === 'gp2040-pico-r3'
          ? 'PICO'
          : 'DISC';
  const base = `${prefix}-${suffix}`;
  if (!isDock) return base;
  return uniqueString(base, usedDockPlugs, true);
}

function preferredBrookPin(
  board: Encoder,
  canonicalAction: string,
  harnessIds: readonly HarnessOptionId[],
): Terminal | undefined {
  const profile = encoderProfiles[detectEncoderProfileId(board)];
  if (!profile.hasVerifiedPinout) return undefined;
  const matches = profile.terminals.filter(
    (t) => t.role === 'signal' && t.autoAssignable && t.canonicalAction === canonicalAction,
  );
  if (!matches.length) return undefined;
  const usaOnly =
    harnessIds.includes('fa-usa-wire-bundle') &&
    !harnessIds.includes('brook-fighting-board-cable') &&
    !harnessIds.includes('fa-ufb20pin-harness');
  const order = usaOnly
    ? ['j-screw-terminals', 'j-4pin-aux', 'j-20pin']
    : ['j-20pin', 'j-4pin-aux', 'j-screw-terminals'];
  for (const cid of order) {
    const spec = matches.find((m) => m.connectorId === cid);
    if (!spec) continue;
    const term = board.terminals.find((t) => t.id === spec.id);
    if (term?.kind === 'signal' && term.status === 'available') return term;
  }
  return undefined;
}

function preferredBrookGrounds(board: Encoder, harnessIds: readonly HarnessOptionId[]): Terminal[] {
  const avail = board.terminals.filter((t) => t.kind === 'ground' && t.status === 'available');
  const usaOnly =
    harnessIds.includes('fa-usa-wire-bundle') &&
    !harnessIds.includes('brook-fighting-board-cable') &&
    !harnessIds.includes('fa-ufb20pin-harness');
  const rank = (id: string): number => {
    if (usaOnly) {
      if (id === 'j-screw-gnd') return 0;
      if (id.startsWith('j-4pin-aux-')) return 1;
      if (id.startsWith('j-20pin-')) return 2;
      return 3;
    }
    if (id.startsWith('j-20pin-')) return 0;
    if (id.startsWith('j-4pin-aux-')) return 1;
    if (id === 'j-screw-gnd') return 2;
    return 3;
  };
  return [...avail].sort((a, b) => rank(a.id) - rank(b.id));
}

const FULL_ACTION_NAMES: Readonly<Record<string, string>> = {
  'LIGHT PUNCH': 'LP',
  'MEDIUM PUNCH': 'MP',
  'HEAVY PUNCH': 'HP',
  'LIGHT KICK': 'LK',
  'MEDIUM KICK': 'MK',
  'HEAVY KICK': 'HK',
  'SHOULDER L1': 'L1',
  'SHOULDER L2': 'L2',
  'SHOULDER R1': 'R1',
  'SHOULDER R2': 'R2',
};

function normalizeActionRole(rawRole: string): string {
  const stripped = rawRole.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const upper = key(stripped);
  return Object.hasOwn(FULL_ACTION_NAMES, upper)
    ? (FULL_ACTION_NAMES[upper] ?? stripped)
    : stripped;
}

function matchSignalTerminal(
  board: Encoder,
  profileId: EncoderProfileId,
  target: WireTarget,
  harnessIds: readonly HarnessOptionId[],
): { readonly pin?: Terminal; readonly reason?: string } {
  const spec = specialtyRequirement(target);
  if (spec) return { reason: `${target.name} · ${spec.label} · ${spec.reason}` };
  if (target.unknownMechanisms) {
    return { reason: `${target.name} · Coin mechanism count unknown; confirm before wiring.` };
  }
  const rawRole = targetRole(target);
  if (!rawRole) {
    return { reason: `${target.name} · Action unspecified; assign a documented action first.` };
  }
  const normRole = normalizeActionRole(rawRole);
  if (profileId === 'gp2040-pico-r3') {
    const action = picoAction(normRole);
    if (!action) {
      return { reason: `${target.name} · Action "${rawRole}" has no GP2040-CE default pin.` };
    }
    const matches = board.terminals.filter(
      (t) => t.kind === 'signal' && key(t.label.split(' · ')[1] ?? '') === action,
    );
    const pin = matches[0];
    if (matches.length !== 1 || pin?.status !== 'available') {
      return { reason: `${target.name} · No available Pico GPIO matches "${action}".` };
    }
    return { pin };
  }
  const canonical = canonicalizeControlAction(normRole);
  if (!canonical) {
    return {
      reason: `${target.name} · Action "${rawRole}" has no documented signal pin on ${board.name}.`,
    };
  }
  const fa20Only =
    harnessIds.includes('fa-ufb20pin-harness') &&
    !harnessIds.includes('brook-fighting-board-cable') &&
    !harnessIds.includes('discrete-leads') &&
    !harnessIds.includes('fa-usa-wire-bundle');
  if (fa20Only && (canonical === 'L3' || canonical === 'R3' || canonical === 'TP')) {
    return {
      reason: `${target.name} · FA-UFB20PIN-HARNESS omits the 4-pin L3/R3/TP aux cable; add discrete leads or 4-pin aux harness.`,
    };
  }
  const pin = preferredBrookPin(board, canonical, harnessIds);
  if (!pin) {
    return {
      reason: `${target.name} · No available verified terminal matches "${canonical}" on ${board.name}.`,
    };
  }
  return { pin };
}

export function terminalWidthLabel(type: TerminalType): Disconnect['blade'] {
  if (type === '.110-quick-disconnect') return '2.8 mm';
  if (type === '.187-quick-disconnect') return '4.8 mm';
  if (type === '.250-quick-disconnect') return '6.3 mm';
  if (type === '5-pin-jst-ph') return 'Multi-pin';
  return 'unknown';
}

export function harnessSocketWidth(
  req: PanelTerminalRequirement | undefined,
  harnessIds: readonly HarnessOptionId[],
): { readonly socket: Disconnect['socket']; readonly adapter: Disconnect['adapter'] } {
  if (!req) return { socket: 'unknown', adapter: 'unknown' };
  const has20 =
    harnessIds.includes('brook-fighting-board-cable') || harnessIds.includes('fa-ufb20pin-harness');
  const hasUsa = harnessIds.includes('fa-usa-wire-bundle');
  const hasAdapter = harnessIds.includes('fa-187-to-5pin-lever-adapter');
  const hasDiscrete = harnessIds.includes('discrete-leads');
  if (req.role === 'lever-direction') {
    if (req.terminalType === '5-pin-jst-ph' && has20) {
      return { socket: 'Multi-pin', adapter: 'Direct' };
    }
    if (req.terminalType === '.187-quick-disconnect') {
      if (has20 && hasAdapter) return { socket: '4.8 mm', adapter: 'Fitted' };
      if (hasUsa || hasDiscrete) return { socket: '4.8 mm', adapter: 'Direct' };
      if (has20) return { socket: 'Multi-pin', adapter: 'Needed' };
    }
  }
  if (req.terminalType === '.110-quick-disconnect') {
    if (has20 || (hasUsa && req.role === 'aux-button') || hasDiscrete) {
      return { socket: '2.8 mm', adapter: 'Direct' };
    }
    if (hasUsa) return { socket: '4.8 mm', adapter: 'Needed' };
  }
  if (req.terminalType === '.187-quick-disconnect') {
    if (hasUsa || hasDiscrete) return { socket: '4.8 mm', adapter: 'Direct' };
    if (has20) return { socket: '2.8 mm', adapter: 'Needed' };
  }
  if (req.terminalType === '.250-quick-disconnect') {
    if (hasDiscrete) return { socket: '6.3 mm', adapter: 'Direct' };
    if (hasUsa) return { socket: '4.8 mm', adapter: 'Needed' };
    if (has20) return { socket: '2.8 mm', adapter: 'Needed' };
  }
  return { socket: 'unknown', adapter: 'unknown' };
}

function connectorSummaryText(
  req: PanelTerminalRequirement | undefined,
  harnessIds: readonly HarnessOptionId[],
  pinLabel: string,
): string {
  const blade = req ? terminalWidthLabel(req.terminalType) : 'unknown';
  const { socket, adapter } = harnessSocketWidth(req, harnessIds);
  const harnessTag = harnessIds.length ? harnessIds.join(' + ') : 'unspecified harness';
  return `${blade} switch ↔ ${socket} (${harnessTag}, adapter: ${adapter}) → ${pinLabel || 'unassigned'}`;
}

export function proposeCatalogWiring(
  project: ArtProject,
  selections: readonly CatalogWiringSelection[],
  options?: CatalogWiringOptions,
): CatalogWiringProposal {
  const panels = wirePanels(project);
  const groups = wireGroups(panels);
  const current = project.wiring ?? emptyWiring();
  const nextWiring: Wiring = structuredClone(current);

  const added: Link[] = [];
  const updated: Link[] = [];
  const removed: Link[] = [];
  const preservedLocked: Link[] = [];
  const boardChanges: CatalogBoardChange[] = [];
  const diff: CatalogWireDiffEntry[] = [];
  const holds: string[] = [];
  const serviceNotes: string[] = [];
  const harnessEvaluations: Record<string, HarnessEvaluation> = {};
  const platformChecks: Record<string, PlatformCompatibilityResult> = {};

  const pushHold = (msg: string): void => {
    if (!holds.includes(msg)) holds.push(msg);
  };
  const pushServiceNote = (msg: string): void => {
    if (!serviceNotes.includes(msg)) serviceNotes.push(msg);
  };
  const pushDiff = (
    link: Link,
    target: WireTarget,
    boardId: string,
    boardName: string,
    change: CatalogWireDiffEntry['change'],
    connectorNote: string,
    extra?: Pick<CatalogWireDiffEntry, 'beforePin' | 'afterPin' | 'beforePlug' | 'afterPlug'>,
  ): void => {
    diff.push({
      wireId: link.id,
      tag: link.tag,
      targetId: link.target,
      controlName: `${target.name} · ${target.label}`,
      boardId,
      boardName,
      change,
      ...extra,
      connectorNote,
    });
  };

  const dockCount = groups.filter(
    (g) => g.panel.id.startsWith('dock:') || !!g.panel.removalCable,
  ).length;
  const playerDeckCount = groups.filter((g) => g.panel.id.startsWith('players:')).length;
  const totalPlayers = Math.max(1, dockCount || playerDeckCount || 1);

  const resolveGroup = (groupId: string): WireGroup | undefined =>
    groups.find((g) => g.id === groupId) ??
    (() => {
      const byPanel = groups.filter((g) => g.panel.id === groupId);
      return byPanel.length === 1 ? byPanel[0] : undefined;
    })();

  // Pre-track plugs & boards already used by UNSELECTED active dock groups to guarantee isolation.
  const selectedGroupIds = new Set<string>();
  for (const sel of selections) {
    const g = resolveGroup(sel.groupId);
    if (g) selectedGroupIds.add(g.id);
  }
  const targetOwner = new Map<string, WireGroup>();
  for (const g of groups) for (const t of g.targets) targetOwner.set(t.id, g);

  const usedDockBoards = new Set<string>();
  const usedDockPlugs = new Set<string>();
  for (const link of nextWiring.links) {
    if (isDormantTarget(link.target, panels)) continue;
    const owner = targetOwner.get(link.target);
    if (!owner || selectedGroupIds.has(owner.id)) continue;
    if (owner.panel.id.startsWith('dock:') || !!owner.panel.removalCable) {
      if (link.board) usedDockBoards.add(link.board);
      if (link.plug.trim()) usedDockPlugs.add(key(link.plug));
    }
  }

  const byTarget = new Map<string, Link>();
  const extraDuplicateLinks: Link[] = [];
  for (const l of nextWiring.links) {
    if (byTarget.has(l.target)) extraDuplicateLinks.push(l);
    else byTarget.set(l.target, l);
  }
  const linksById = new Map<string, Link>(nextWiring.links.map((l) => [l.id, l]));
  const usedLinkIds = new Set<string>(nextWiring.links.flatMap((l) => [l.id, l.via]));
  const usedTags = new Set<string>(nextWiring.links.map((l) => key(l.tag)));

  for (const sel of selections) {
    if (!isEncoderProfileId(sel.profileId)) {
      pushHold(`Unsupported encoder profile "${String(sel.profileId)}".`);
      continue;
    }
    const group = resolveGroup(sel.groupId);
    if (!group) {
      pushHold(`Control group "${sel.groupId}" not found in project.`);
      continue;
    }
    const isDock = group.panel.id.startsWith('dock:') || !!group.panel.removalCable;
    const groupTargets = new Set(group.targets.map((t) => t.id));

    // Normalize selected harness/adapter/USB options cleanly.
    const rawOpts: HarnessOptionId[] = [...sel.harnessIds.filter((id) => isHarnessOptionId(id))];
    if (sel.usbPassThroughId === USB_OPTION_ID && !rawOpts.includes(USB_OPTION_ID)) {
      rawOpts.push(USB_OPTION_ID);
    }
    const effectiveOpts = canonicalHarnessOrder(rawOpts);
    const harnessOnly = effectiveOpts.filter((id) => WIRE_HARNESS_SET.has(id));
    const adapterOnly = effectiveOpts.filter((id) => ADAPTER_SET.has(id));
    const usbId =
      sel.usbPassThroughId ?? (effectiveOpts.includes(USB_OPTION_ID) ? USB_OPTION_ID : undefined);
    const observed = sel.observedPlatforms ?? options?.observedPlatforms;

    const meta = validateEncoderMeta({
      variantId: sel.profileId,
      ...(harnessOnly.length ? { harnessIds: harnessOnly } : {}),
      ...(adapterOnly.length ? { adapterIds: adapterOnly } : {}),
      ...(usbId ? { usbPassThroughId: usbId } : {}),
      ...(observed?.length ? { observedPlatforms: observed } : {}),
      ...(sel.breakoutNote?.trim() ? { breakoutNote: sel.breakoutNote.trim() } : {}),
    });

    // Resolve requirements and evaluate harness & platform compatibility.
    const reqs = deriveGroupTerminalRequirements(project, group, sel.partVariantOverrides);
    const reqByPart = new Map(reqs.map((r) => [r.partId, r] as const));
    const evalCtx: HarnessEvaluationContext = {
      ...(group.panel.width !== null ? { panelWidthIn: group.panel.width } : {}),
      ...(group.panel.depth !== null ? { panelDepthIn: group.panel.depth } : {}),
      playerCount: totalPlayers,
      ...(sel.harnessContext ?? {}),
    };
    const harnessEval = evaluateHarnessCombination(sel.profileId, reqs, effectiveOpts, evalCtx);
    harnessEvaluations[group.id] = harnessEval;

    const targetPlatform = sel.targetPlatform ?? options?.targetPlatform;
    if (targetPlatform) {
      const plat = checkPlatformCompatibility(sel.profileId, targetPlatform, {
        ...(sel.multiStickRole !== undefined ? { multiStickRole: sel.multiStickRole } : {}),
        ...(observed?.length ? { observedPlatforms: observed } : {}),
      });
      platformChecks[group.id] = plat;
      if (plat.compatible === false) pushHold(`${group.name} · ${plat.explanation}`);
    }

    // Determine deterministic board ID without ever colliding with sibling dock boards.
    const existingGroupBoardIds = [
      ...new Set(
        nextWiring.links.filter((l) => groupTargets.has(l.target) && l.board).map((l) => l.board),
      ),
    ];
    const currentGroupBoardId =
      existingGroupBoardIds.length === 1 &&
      existingGroupBoardIds[0] !== undefined &&
      (!isDock || !usedDockBoards.has(existingGroupBoardIds[0]))
        ? existingGroupBoardIds[0]
        : undefined;
    const deterministicSlug = groupBoardId(group);
    const existingBySlug = nextWiring.boards.find(
      (b) => b.id === deterministicSlug && (!isDock || !usedDockBoards.has(b.id)),
    );
    const fallbackBoardId =
      isDock && usedDockBoards.has(deterministicSlug)
        ? uniqueString(deterministicSlug, new Set(usedDockBoards))
        : deterministicSlug;
    const boardId = sel.boardId ?? currentGroupBoardId ?? existingBySlug?.id ?? fallbackBoardId;
    if (isDock && usedDockBoards.has(boardId)) {
      pushHold(`${group.name} · Use a separate encoder for each detachable controller.`);
      continue;
    }
    const existingBoardIdx = nextWiring.boards.findIndex((b) => b.id === boardId);
    const existingBoard = existingBoardIdx >= 0 ? nextWiring.boards[existingBoardIdx] : undefined;
    if (existingBoardIdx < 0 && nextWiring.boards.length >= 16) {
      pushHold(`${group.name} · Project limit of 16 encoders reached.`);
      continue;
    }

    // Validate explicit plug prefix BEFORE mutating nextWiring.boards or dock tracking sets.
    const trimmedPlug = sel.plugPrefix?.trim();
    if (sel.plugPrefix !== undefined) {
      if (!trimmedPlug || trimmedPlug.length > 48 || /[\p{Cc}\u2028\u2029]/u.test(sel.plugPrefix)) {
        pushHold(`${group.name} · Plug label must be single-line and up to 48 characters.`);
        continue;
      }
      if (isDock && usedDockPlugs.has(key(trimmedPlug))) {
        pushHold(`${group.name} · Use a distinct plug label for each detachable controller.`);
        continue;
      }
    }

    // Check hard global compatibility blockers BEFORE mutating nextWiring.boards or boardChanges.
    // Boards held strictly for UNVERIFIED_ENCODER_PINOUT or MINI_BREAKOUT_REQUIRED (with no hard
    // global blocker) are still intentionally persisted below.
    const hardGlobalBlockerCodes = new Set([
      'ENCODER_HEADER_MISSING',
      'DUPLICATE_HEADER_CONFLICT',
      'CROSS_PLAYER_GROUND_FORBIDDEN',
    ]);
    if (
      harnessEval.issues.some(
        (i) =>
          i.severity === 'blocker' &&
          i.code !== 'MINI_BREAKOUT_REQUIRED' &&
          (hardGlobalBlockerCodes.has(i.code) || i.affectedPartIds.length === 0),
      )
    ) {
      for (const issue of harnessEval.issues) {
        if (issue.severity === 'blocker') pushHold(`${group.name} · ${issue.message}`);
      }
      continue;
    }

    const rawPlug =
      trimmedPlug ?? defaultPlugFor(group, groups, sel.profileId, effectiveOpts, usedDockPlugs);
    const profile = encoderProfiles[sel.profileId];
    const trimmedPlayer = sel.playerLabel?.trim() ?? '';
    const defaultBoardName =
      `${trimmedPlayer.length > 0 ? trimmedPlayer : group.name} · ${profile.name}`.slice(0, 120);
    const boardName = sel.boardName?.trim() ? sel.boardName.trim().slice(0, 120) : defaultBoardName;
    const nextBoard = deterministicBoard(sel.profileId, boardId, boardName, meta, existingBoard);
    let boardAction: CatalogBoardChange['action'] | undefined;
    if (existingBoardIdx >= 0) {
      if (JSON.stringify(existingBoard) !== JSON.stringify(nextBoard)) {
        nextWiring.boards[existingBoardIdx] = nextBoard;
        boardAction = 'updated';
      }
    } else {
      nextWiring.boards.push(nextBoard);
      boardAction = 'added';
    }
    if (boardAction) {
      boardChanges.push({
        groupId: group.id,
        boardId: nextBoard.id,
        action: boardAction,
        profileId: sel.profileId,
        boardName: nextBoard.name,
      });
    }
    if (isDock) {
      usedDockBoards.add(nextBoard.id);
      usedDockPlugs.add(key(rawPlug));
    }

    // Propagate service-loop / strain-relief advisories from dock removal metadata.
    if (group.panel.removalCable === 'connected') {
      const travelNote =
        group.panel.removalTravel !== null && group.panel.removalTravel !== undefined
          ? ` (${group.panel.removalTravel} in travel)`
          : '';
      pushServiceNote(
        `${group.name} · Removal cable stays connected${travelNote}; verify service loop slack and strain relief at both ends.`,
      );
    } else if (group.panel.removalCable === 'disconnected') {
      pushServiceNote(
        `${group.name} · Unplug player USB disconnect before lifting; keep internal switch harness (${rawPlug}) sealed inside the stick.`,
      );
    } else if (group.panel.removalCable === 'absent' || group.panel.removalCable === 'unknown') {
      pushServiceNote(
        `${group.name} · Removal cable mode is ${group.panel.removalCable}; confirm disconnect boundary and service slack.`,
      );
    }

    // Surface unmeasured ground reach, USB port unknowns, missing plug halves, and lever flip notes.
    for (const issue of harnessEval.issues) {
      if (
        issue.code === 'UNKNOWN_HARNESS_LENGTH' ||
        issue.code === 'UNVERIFIED_ENCODER_USB_PORT' ||
        issue.code === 'MISSING_PLUG_HALF' ||
        issue.code === 'SEIMITSU_5PIN_FLIP_REQUIRED'
      ) {
        pushServiceNote(`${group.name} · ${issue.message}`);
      }
    }

    // Check locked leads in this group FIRST — never mutate any locked lead!
    const claimedSignals = new Set<string>();
    const claimedGrounds = new Set<string>();
    const boardPins = new Map(nextBoard.terminals.map((t) => [t.id, t] as const));

    for (const target of group.targets) {
      const prev = byTarget.get(target.id);
      if (!prev || !isLocked(prev)) continue;
      preservedLocked.push(prev);
      const pinObj = prev.pin ? boardPins.get(prev.pin) : undefined;
      pushDiff(
        prev,
        target,
        prev.board,
        nextWiring.boards.find((b) => b.id === prev.board)?.name ?? prev.board,
        'preserved-locked',
        'Locked / measured / manual lead preserved untouched.',
        {
          ...(prev.pin ? { beforePin: prev.pin, afterPin: prev.pin } : {}),
          ...(prev.plug ? { beforePlug: prev.plug, afterPlug: prev.plug } : {}),
        },
      );
      if (prev.via) {
        const viaLink = linksById.get(prev.via);
        const viaOwner = viaLink ? targetOwner.get(viaLink.target) : undefined;
        if (viaOwner && viaOwner.panel.id !== group.panel.id) {
          pushHold(
            `${group.name} · Locked ground chain ${prev.tag} crosses into ${viaOwner.name}; separate player grounds.`,
          );
        }
      }
      if (prev.board === nextBoard.id) {
        if (prev.via) {
          if (!nextBoard.common) {
            pushHold(
              `${group.name} · Locked ground chain ${prev.tag} requires common ground on ${nextBoard.name}.`,
            );
          }
        } else if (!pinObj) {
          pushHold(
            `${group.name} · Locked lead ${prev.tag} references pin missing on ${nextBoard.name}; review manually.`,
          );
        } else if (pinObj.status !== 'available') {
          pushHold(
            `${group.name} · Locked lead ${prev.tag} uses ${pinObj.status} pin ${pinObj.label}.`,
          );
        } else if (pinObj.kind === 'signal') {
          claimedSignals.add(pinObj.id);
        } else if (pinObj.kind === 'ground') {
          claimedGrounds.add(pinObj.id);
        }
      }
    }

    // Check pinout verification & remaining harness holds.
    const inspection = inspectEncoderTerminals(nextBoard, 'front');
    if (
      !inspection.hasVerifiedPinout ||
      harnessEval.issues.some((i) => i.code === 'UNVERIFIED_ENCODER_PINOUT')
    ) {
      for (const u of inspection.unknowns) {
        if (u.code === 'missing-pinout') pushHold(`${group.name} · ${u.message}`);
      }
      for (const issue of harnessEval.issues) {
        if (issue.code === 'UNVERIFIED_ENCODER_PINOUT' || issue.code === 'MINI_BREAKOUT_REQUIRED') {
          pushHold(`${group.name} · ${issue.message}`);
        }
      }
      if (sel.profileId === 'brook-gen5w-full') {
        for (const c of encoderProfiles['brook-gen5w-full'].conflicts) {
          pushHold(`${group.name} · ${c}`);
        }
      }
      // Clear unlocked leads whose pin is missing or unverified ('unknown') on the new board (idempotent).
      for (const target of group.targets) {
        const prev = byTarget.get(target.id);
        if (!prev || isLocked(prev) || prev.board !== nextBoard.id) continue;
        const pinObj = prev.pin ? boardPins.get(prev.pin) : undefined;
        const clearPin = Boolean(prev.pin && (!pinObj || pinObj.status === 'unknown'));
        const clearVia = Boolean(prev.via && !nextBoard.common);
        if (clearPin || clearVia) {
          const cleared: Link = {
            ...prev,
            pin: clearPin ? '' : prev.pin,
            via: clearVia ? '' : prev.via,
          };
          byTarget.set(target.id, cleared);
          linksById.set(cleared.id, cleared);
          updated.push(cleared);
          pushDiff(
            cleared,
            target,
            nextBoard.id,
            nextBoard.name,
            'updated',
            'Pin cleared — unverified pinout held for manual review.',
            {
              ...(prev.pin ? { beforePin: prev.pin, afterPin: cleared.pin } : {}),
              beforePlug: prev.plug,
              afterPlug: cleared.plug,
            },
          );
        }
      }
      continue;
    }

    const blockedParts = new Set<string>();
    let hasMiniBlocker = false;
    for (const issue of harnessEval.issues) {
      if (issue.severity === 'blocker') {
        pushHold(`${group.name} · ${issue.message}`);
        if (issue.code === 'MINI_BREAKOUT_REQUIRED') hasMiniBlocker = true;
        for (const pid of issue.affectedPartIds) blockedParts.add(pid);
      } else if (issue.code === 'MISSING_AUX_HARNESS' || issue.code === 'SWITCH_NOT_INSTALLED') {
        pushHold(`${group.name} · ${issue.message}`);
        if (issue.code === 'SWITCH_NOT_INSTALLED') {
          for (const pid of issue.affectedPartIds) blockedParts.add(pid);
        }
      }
    }
    if (hasMiniBlocker) continue;

    // Group switch contacts atomically (signals + ground per switch).
    const contacts = new Map<string, WireTarget[]>();
    for (const target of group.targets) {
      if (target.kind !== 'signal' && target.kind !== 'ground') {
        if (!target.optional && !byTarget.has(target.id)) {
          const spec = specialtyRequirement(target);
          pushHold(
            spec
              ? `${group.name} · ${target.name} · ${spec.label} · ${spec.reason}`
              : `${group.name} · ${target.name} · Verify ${target.label} separately.`,
          );
        }
        continue;
      }
      const cid = contactOf(target.id);
      const list = contacts.get(cid) ?? [];
      list.push(target);
      contacts.set(cid, list);
    }

    const useChain = (sel.commonGroundChain ?? nextBoard.common) && nextBoard.common;
    if (sel.commonGroundChain === true && !nextBoard.common) {
      pushHold(`${group.name} · Common-ground chaining requires documented common ground.`);
    }

    const orderedGrounds = isBrookBoardVariantId(sel.profileId)
      ? preferredBrookGrounds(nextBoard, effectiveOpts)
      : nextBoard.terminals.filter((t) => t.kind === 'ground' && t.status === 'available');
    let groundRootId = '';

    for (const targets of contacts.values()) {
      const groundTarget = targets.find((t) => t.kind === 'ground');
      const signalTargets = targets.filter((t) => t.kind === 'signal');
      if (!groundTarget || !signalTargets.length) continue;

      if (blockedParts.has(groundTarget.part)) {
        continue;
      }

      // If any locked lead on this contact belongs to a DIFFERENT board, hold the contact.
      const existingContactLinks = targets.flatMap((t) => {
        const l = byTarget.get(t.id);
        return l ? [l] : [];
      });
      if (existingContactLinks.some((l) => isLocked(l) && l.board !== nextBoard.id)) {
        pushHold(
          `${group.name} · ${groundTarget.name} · Locked lead uses another encoder; review manually.`,
        );
        continue;
      }

      const plannedPins = new Map<WireTarget, Terminal>();
      let contactBlocked = false;
      for (const sig of signalTargets) {
        const prev = byTarget.get(sig.id);
        if (prev && isLocked(prev)) continue;
        const match = matchSignalTerminal(nextBoard, sel.profileId, sig, effectiveOpts);
        if (!match.pin) {
          if (match.reason) pushHold(`${group.name} · ${match.reason}`);
          contactBlocked = true;
          break;
        }
        const alreadyUsedByOther =
          claimedSignals.has(match.pin.id) ||
          [...byTarget.values()].some(
            (l) =>
              !isDormantTarget(l.target, panels) &&
              l.board === nextBoard.id &&
              l.pin === match.pin?.id &&
              l.target !== sig.id &&
              !groupTargets.has(l.target),
          );
        if (alreadyUsedByOther) {
          pushHold(
            `${group.name} · ${sig.name} · Pin ${match.pin.label} is already claimed by another lead.`,
          );
          contactBlocked = true;
          break;
        }
        plannedPins.set(sig, match.pin);
      }
      if (contactBlocked) continue;

      // Determine ground pin or same-group ground chain.
      const prevGround = byTarget.get(groundTarget.id);
      let groundPinId = '';
      let groundViaId = '';
      let assignGround = false;
      if (prevGround && isLocked(prevGround)) {
        if (!groundRootId && prevGround.board === nextBoard.id && !prevGround.via) {
          groundRootId = prevGround.id;
        }
      } else {
        assignGround = true;
        if (useChain && groundRootId) {
          groundViaId = groundRootId;
        } else {
          const prevStillAvail =
            prevGround?.board === nextBoard.id && prevGround.pin
              ? orderedGrounds.find(
                  (g) => g.id === prevGround.pin && (!claimedGrounds.has(g.id) || nextBoard.common),
                )
              : undefined;
          const freeGround =
            prevStillAvail ??
            orderedGrounds.find((g) => !claimedGrounds.has(g.id)) ??
            (nextBoard.common ? orderedGrounds[0] : undefined);
          if (!freeGround) {
            pushHold(
              `${group.name} · ${groundTarget.name} · No unused ground terminal available on ${nextBoard.name}.`,
            );
            continue;
          }
          groundPinId = freeGround.id;
        }
      }

      const req = reqByPart.get(groundTarget.part);

      const upsert = (
        target: WireTarget,
        pinId: string,
        viaId: string,
        actionText: string,
        isSig: boolean,
      ): Link => {
        const prev = byTarget.get(target.id);
        const linkId = prev?.id ?? deterministicLinkId(target.id, usedLinkIds);
        const baseTag = `${key(rawPlug)}-${isSig ? 'S' : 'G'}`;
        const tag =
          prev?.plug === rawPlug
            ? prev.tag
            : prev && key(prev.tag).startsWith(baseTag)
              ? prev.tag
              : uniqueString(baseTag, usedTags, true);
        const nextLink: Link = {
          ...(prev ?? {
            id: linkId,
            auto: true as const,
            target: target.id,
            board: nextBoard.id,
            pin: pinId,
            via: viaId,
            action: actionText,
            tag,
            color: isSig ? '#2467bb' : '#475569',
            plug: rawPlug,
            route: [],
            length: null,
            slack: null,
          }),
          auto: true as const,
          board: nextBoard.id,
          pin: pinId,
          via: viaId,
          action: actionText,
          tag,
          plug: rawPlug,
        };
        if (options?.recordNominalDisconnects === true) {
          const { socket, adapter } = harnessSocketWidth(req, effectiveOpts);
          nextLink.disconnect = {
            blade: req ? terminalWidthLabel(req.terminalType) : 'unknown',
            socket,
            adapter,
            revision: linkDisconnectRevision(nextLink),
          };
        }
        const pinObj = pinId ? boardPins.get(pinId) : undefined;
        const pinText = viaId ? `Via ${linksById.get(viaId)?.tag ?? viaId}` : (pinObj?.label ?? '');
        if (!prev) {
          added.push(nextLink);
          pushDiff(
            nextLink,
            target,
            nextBoard.id,
            nextBoard.name,
            'added',
            connectorSummaryText(req, effectiveOpts, pinText),
            { afterPin: pinText, afterPlug: nextLink.plug },
          );
        } else if (JSON.stringify(prev) !== JSON.stringify(nextLink)) {
          const beforePinObj = prev.pin ? boardPins.get(prev.pin) : undefined;
          const beforePinText = prev.via
            ? `Via ${linksById.get(prev.via)?.tag ?? prev.via}`
            : (beforePinObj?.label ?? prev.pin);
          updated.push(nextLink);
          pushDiff(
            nextLink,
            target,
            nextBoard.id,
            nextBoard.name,
            'updated',
            connectorSummaryText(req, effectiveOpts, pinText),
            {
              beforePin: beforePinText,
              afterPin: pinText,
              beforePlug: prev.plug,
              afterPlug: nextLink.plug,
            },
          );
        }
        byTarget.set(target.id, nextLink);
        linksById.set(nextLink.id, nextLink);
        return nextLink;
      };

      for (const [sig, pin] of plannedPins.entries()) {
        claimedSignals.add(pin.id);
        upsert(sig, pin.id, '', targetRole(sig), true);
      }
      if (assignGround) {
        if (groundPinId) claimedGrounds.add(groundPinId);
        const gLink = upsert(groundTarget, groundPinId, groundViaId, '', false);
        if (useChain && !groundRootId) groundRootId = gLink.id;
      }
    }
  }

  nextWiring.links = [...byTarget.values(), ...extraDuplicateLinks];
  const validated = validateWiring(nextWiring);
  const changedCount = added.length + updated.length + removed.length + boardChanges.length;

  return {
    nextWiring: validated,
    added,
    updated,
    removed,
    preservedLocked,
    boardChanges,
    changedCount,
    diff,
    holds,
    serviceNotes,
    harnessEvaluations,
    platformChecks,
    firmwareModified: false,
  };
}

/**
 * Single-count catalog encoders, harnesses, adapters, USB feed-throughs, and required accessory
 * holds in Budget rows, suppressing generic wiring wire/end/plug allowances for harness-covered
 * leads and clearly separating shared dock equipment from per-player carried electronics (#788).
 */
export function reconcileEncoderBudgetLines(
  project: ArtProject,
  rows: CostItem[],
  scope: Scope = 'combined',
): void {
  const wiring = project.wiring;
  if (!wiring?.boards.length) return;

  // Legacy projects without any catalog metadata remain 100% untouched.
  const catalogBoards = wiring.boards.filter((b) => getEncoderCatalogMeta(b) !== undefined);
  if (!catalogBoards.length) return;

  const cabinet = scope === 'controller' ? undefined : project.cabinet;
  const dormant = dormantDockPrefixes(cabinet);
  const loose =
    scope === 'combined' && !!cabinet && !cabinet.mount && !cabinet.source && !cabinet.players;
  const panels = wirePanels(project);
  const groups = wireGroups(panels);

  const linkInScope = (target: string): boolean => {
    if (dormant.some((p) => target.startsWith(p))) return false;
    if (target.startsWith('controller:')) return !cabinet || loose;
    return (
      !!cabinet &&
      (scope === 'combined' || target.startsWith('parts:') || target.startsWith('players:'))
    );
  };
  const groupInScope = (panelId: string): boolean => {
    if (dormant.some((p) => (panelId + ':').startsWith(p))) return false;
    if (panelId === 'controller') return !cabinet || loose;
    return (
      !!cabinet &&
      (scope === 'combined' || panelId.startsWith('parts:') || panelId.startsWith('players:'))
    );
  };

  const scopedLinks = wiring.links.filter((l) => linkInScope(l.target));
  const dormantBoardIds = new Set(
    wiring.links.filter((l) => dormant.some((p) => l.target.startsWith(p))).map((l) => l.board),
  );
  const scopedBoardIds = new Set(scopedLinks.map((l) => l.board));

  // Tag shared dock equipment clearly when a dock receiver row is present.
  const receiverRow = rows.find((r) => r.id === 'dock:receiver');
  if (receiverRow) {
    receiverRow.hint =
      'Shared dock equipment (common across players). Per-player carried encoders, harnesses, and USB disconnects are listed separately.';
  }

  // Precompute Electronics NAUSB-W count and active USB cable leads for single-counted deduplication.
  const electronicsNausbQty = rows.reduce(
    (sum, r) =>
      r.id.startsWith('electronics:connector:') &&
      /nausb/i.test(r.name) &&
      typeof r.quantity === 'number'
        ? sum + r.quantity
        : sum,
    0,
  );
  const elecCableIds = new Set(
    rows.filter((r) => r.id.startsWith('electronics:cable:')).map((r) => r.id),
  );
  const plan = cabinet?.electronics;
  const usbLeads =
    plan && elecCableIds.size
      ? plan.leads.filter((l) => {
          if (l.kind !== 'usb') return false;
          const h = l.harness.trim();
          return elecCableIds.has('electronics:cable:' + (h ? 'group:usb:' + h : 'lead:' + l.id));
        })
      : [];
  const elecUsbCoverage = (
    board: Encoder,
    panelId?: string,
  ): { readonly internal: boolean; readonly external: boolean } => {
    if (!plan || !usbLeads.length) return { internal: false, external: false };
    const encIds = new Set(
      plan.devices.filter((d) => d.part === 'encoder:' + board.id).map((d) => d.id),
    );
    if (board.mount?.device) encIds.add(board.mount.device);
    const plugIds = new Set(
      plan.devices
        .filter((d) => d.kind === 'plug' && panelId && d.part === 'panel:' + panelId)
        .map((d) => d.id),
    );
    let internal = false;
    let external = false;
    for (const l of usbLeads) {
      if (!encIds.has(l.to)) continue;
      const fromDev = plan.devices.find((d) => d.id === l.from);
      if (fromDev?.kind === 'plug') {
        plugIds.add(fromDev.id);
        internal = true;
      } else {
        internal = external = true;
      }
    }
    if (plugIds.size) {
      external ||= usbLeads.some((l) => plugIds.has(l.to));
      internal ||= usbLeads.some((l) => plugIds.has(l.from));
    }
    return { internal, external };
  };

  const panelPrefixForBoardId = (boardId: string): string | undefined => {
    if (boardId === 'enc-controller') return 'controller';
    const m = /^enc-(dock|mount|parts|players|snapshot)-/.exec(boardId);
    return m?.[1] ? m[1] + ':' : undefined;
  };

  const physicalIdForPanel = (panelId?: string): string | undefined => {
    if (!panelId) return undefined;
    if (panelId.startsWith('dock:')) {
      const slotId = panelId.split(':')[3];
      return slotId ? 'controller-' + slotId : undefined;
    }
    if (/^(?:mount:|snapshot:|controller$)/.test(panelId)) return 'controller';
    return /^(?:parts|players):/.test(panelId) ? 'cabinet' : undefined;
  };

  interface AggregatedCatalogItem {
    readonly id: string;
    readonly name: string;
    readonly unit: string;
    quantity: number;
    readonly carriers: string[];
    readonly reason: string;
    readonly optional: boolean;
  }
  const catalogAgg = new Map<string, AggregatedCatalogItem>();
  const addCatalogRow = (
    id: string,
    name: string,
    unit: string,
    qty: number,
    carrier: string,
    reason: string,
    optional = false,
  ): void => {
    if (qty <= 0) return;
    const prev = catalogAgg.get(id);
    if (prev) {
      prev.quantity += qty;
      if (!prev.carriers.includes(carrier)) prev.carriers.push(carrier);
    } else {
      catalogAgg.set(id, { id, name, unit, quantity: qty, carriers: [carrier], reason, optional });
    }
  };

  const coveredLinkIds = new Set<string>();
  const coveredPlugs = new Set<string>();

  for (const board of catalogBoards) {
    const meta = getEncoderCatalogMeta(board);
    if (!meta) continue;
    const boardLinks = scopedLinks.filter((l) => l.board === board.id);
    const hasActiveLinks = boardLinks.length > 0;
    const anyLinksAnywhere = wiring.links.some((l) => l.board === board.id);

    // Resolve the board's owning group/panel across ALL project groups first so dock/cabinet boards
    // never leak into standalone 'controller' scope or fall back to an unrelated panel.
    const explicitOwner =
      groups.find((g) => boardLinks.some((l) => g.targets.some((t) => t.id === l.target))) ??
      (board.mount ? groups.find((g) => g.panel.id === board.mount?.panel) : undefined) ??
      groups.find((g) => groupBoardId(g) === board.id);
    const explicitPanel =
      explicitOwner?.panel.id ?? board.mount?.panel ?? panelPrefixForBoardId(board.id);

    // Exclude boards belonging strictly to dormant dock configs or out-of-scope panels.
    if (!hasActiveLinks) {
      if (dormantBoardIds.has(board.id) || anyLinksAnywhere) continue;
      if (explicitPanel !== undefined) {
        if (!groupInScope(explicitPanel)) continue;
        if (!explicitOwner && /^(?:dock|mount|snapshot):$/.test(explicitPanel)) continue;
      } else {
        if (scope === 'cabinet') continue;
        if (cabinet && !loose && !groups.some((g) => groupInScope(g.panel.id))) continue;
      }
    }

    const ownerGroup =
      explicitOwner ??
      (explicitPanel !== undefined ? undefined : groups.find((g) => groupInScope(g.panel.id)));
    const isCarried = Boolean(
      ownerGroup &&
      (ownerGroup.panel.id.startsWith('dock:') ||
        ownerGroup.panel.id === 'controller' ||
        ownerGroup.panel.id.startsWith('players:')),
    );
    const carrier = ownerGroup
      ? `${isCarried ? 'Carried by' : 'Shared'} ${ownerGroup.name}`
      : `Carried by ${board.name}`;

    // Single-count physical board (match exact physical PCB row ID so shared placement IDs never collide).
    const profile = encoderProfiles[meta.variantId];
    const physicalId = physicalIdForPanel(board.mount?.panel ?? ownerGroup?.panel.id);
    const pcbRowId =
      board.mount && physicalId ? `pcb:${physicalId}:${board.mount.placement}` : undefined;
    const pcbRow = pcbRowId ? rows.find((r) => r.id === pcbRowId) : undefined;
    const boardRow = rows.find((r) => r.id === 'wiring:board:' + board.id);
    if (pcbRow && !boardRow) {
      pcbRow.positions = carrier;
      pcbRow.hint = [
        pcbRow.hint,
        `Catalog encoder · ${profile.name} (${meta.variantId}, ${carrier}). Single-counted with installed PCB.`,
      ]
        .filter(Boolean)
        .join(' ');
    } else if (boardRow) {
      boardRow.name = board.name || profile.name;
      boardRow.positions = carrier;
      boardRow.source = `Encoder & harness · ${profile.name} · ${carrier}`;
      boardRow.hint = `Single-counted physical encoder (${meta.variantId}). Verify included kit items before ordering.`;
    } else if (!scopedBoardIds.has(board.id) && !pcbRow) {
      rows.push({
        id: 'wiring:board:' + board.id,
        name: board.name || profile.name,
        category: 'electronics',
        unit: 'each',
        quantity: 1,
        positions: carrier,
        source: `Encoder & harness · ${profile.name} · ${carrier}`,
        hint: `Single-counted physical encoder (${meta.variantId}). Wiring leads currently held for review.`,
      });
    }

    // Required model-specific accessory holds (Mini breakout, Gen-5W battery/antenna).
    if (isBrookBoardVariantId(meta.variantId)) {
      const spec = brookBoardSpecs[meta.variantId];
      if (spec.breakoutOrSolderingRequired) {
        addCatalogRow(
          'catalog:accessory:mini-breakout',
          'Brook Mini breakout board / 20-pin header soldering kit (hold)',
          'each',
          1,
          carrier,
          `${spec.model} exposes solder pads only; source breakout or direct soldering supplies separately.`,
        );
      }
      if (spec.wireless) {
        addCatalogRow(
          'catalog:accessory:gen5w-battery',
          'Brook Gen-5W 3.7 V (>= 1800 mAh) JST 2.0 mm battery / 18650 holder (verify box contents)',
          'each',
          1,
          carrier,
          'Verify JST 2.0 mm polarity, box contents, and Antenna Set clearance before ordering.',
        );
      }
    }

    // Evaluate accepted harnesses & adapters for single-counted SKU rows + covered lead deductions.
    const selectedOpts = metaHarnessOptions(meta);
    if (!selectedOpts.length) continue;

    const reqs = ownerGroup ? deriveGroupTerminalRequirements(project, ownerGroup) : [];
    const usbCov = elecUsbCoverage(board, ownerGroup?.panel.id);
    const evalCtx: HarnessEvaluationContext = {
      ...(ownerGroup?.panel.width !== null && ownerGroup?.panel.width !== undefined
        ? { panelWidthIn: ownerGroup.panel.width }
        : {}),
      ...(ownerGroup?.panel.depth !== null && ownerGroup?.panel.depth !== undefined
        ? { panelDepthIn: ownerGroup.panel.depth }
        : {}),
      playerCount: Math.max(1, groups.filter((g) => g.panel.id.startsWith('dock:')).length || 1),
      ...(usbCov.internal ? { internalUsbCableIncluded: true } : {}),
      ...(usbCov.external ? { externalUsbCableIncluded: true } : {}),
    };
    const ev = evaluateHarnessCombination(meta.variantId, reqs, selectedOpts, evalCtx);
    const budgetItems = harnessBudgetItems(ev);
    const hasPremadeHarness = budgetItems.some((item) => item.replacesDiscreteWire);

    for (const line of budgetItems) {
      // Discrete leads on wired boards stay counted by wiring:wire / wiring:ends so they are never double-counted.
      if (
        (line.key.startsWith('discrete:') || line.key.startsWith('discrete-return:')) &&
        hasActiveLinks
      ) {
        continue;
      }
      addCatalogRow(
        'catalog:' + line.key,
        line.label,
        line.unit,
        line.quantity,
        carrier,
        line.reason,
        line.optional,
      );
    }

    if (hasPremadeHarness) {
      // Evaluate premade-only coverage separately when discrete-leads is also selected so supplemental
      // discrete leads remain in uncoveredLinks and stay counted in wiring:wire & wiring:ends.
      const premadeOpts = selectedOpts.filter((o) => o !== 'discrete-leads');
      const premadeEv =
        premadeOpts.length === selectedOpts.length
          ? ev
          : evaluateHarnessCombination(meta.variantId, reqs, premadeOpts, evalCtx);
      const coveredParts = new Set(premadeEv.coveredPartIds);
      for (const link of boardLinks) {
        const target = ownerGroup?.targets.find((t) => t.id === link.target);
        const partCovered =
          target !== undefined &&
          (coveredParts.has(target.part) ||
            (reqs.length > 0 &&
              reqs.every((r) => r.terminalType === 'unknown') &&
              !premadeEv.issues.some((i) => i.severity === 'blocker')));
        if (partCovered) {
          coveredLinkIds.add(link.id);
          if (link.plug.trim()) coveredPlugs.add(JSON.stringify([link.board, link.plug.trim()]));
        }
      }
    }
  }

  // Reconcile catalog Neutrik NAUSB-W count against Electronics NAUSB-W connector rows without under-counting.
  const nausbAgg = catalogAgg.get('catalog:usb:neutrik-nausb-w-ab');
  if (nausbAgg && electronicsNausbQty > 0) {
    nausbAgg.quantity = Math.max(0, nausbAgg.quantity - electronicsNausbQty);
    if (nausbAgg.quantity === 0) catalogAgg.delete('catalog:usb:neutrik-nausb-w-ab');
  }

  // Push single-counted catalog harness/adapter/USB/accessory rows.
  for (const item of catalogAgg.values()) {
    rows.push({
      id: item.id,
      name: item.name,
      category: 'electronics',
      unit: item.unit,
      quantity: item.quantity,
      positions: item.carriers.join('; '),
      source: `Encoder & harness · ${item.carriers.join(', ')}`,
      hint: `${item.optional ? 'Optional · ' : ''}${item.reason}`,
    });
  }

  // Suppress or reduce generic wiring:wire, wiring:ends, wiring:plugs for harness-covered leads.
  if (!coveredLinkIds.size) return;

  const uncoveredLinks = scopedLinks.filter((l) => !coveredLinkIds.has(l.id));
  const removeRow = (id: string): void => {
    const idx = rows.findIndex((r) => r.id === id);
    if (idx >= 0) rows.splice(idx, 1);
  };

  if (uncoveredLinks.length === 0) {
    removeRow('wiring:wire');
    removeRow('wiring:ends');
    removeRow('wiring:plugs');
    return;
  }

  const wireRow = rows.find((r) => r.id === 'wiring:wire');
  if (wireRow) {
    let inches = 0;
    let unknown = false;
    for (const l of uncoveredLinks) {
      const measured = wireLength(l);
      if (measured !== null) inches += measured;
      else {
        const est = estimateHarness(l, wiring, panels);
        if (est === null) unknown = true;
        else inches += est;
      }
    }
    wireRow.quantity = unknown ? null : inches / 12;
    wireRow.source = `${uncoveredLinks.length} discrete lead(s) · ${coveredLinkIds.size} covered by harness`;
    wireRow.hint = `Excludes ${coveredLinkIds.size} lead(s) already counted in accepted harness bundle(s).`;
  }

  const endsRow = rows.find((r) => r.id === 'wiring:ends');
  if (endsRow) {
    endsRow.quantity = 2 * uncoveredLinks.length;
    endsRow.source = `Wiring · two ends per discrete lead (${coveredLinkIds.size} harness-covered excluded)`;
    endsRow.hint = 'Single-counted terminations for uncovered discrete leads only.';
  }

  const plugsRow = rows.find((r) => r.id === 'wiring:plugs');
  if (plugsRow) {
    const uncoveredPlugs = new Set<string>();
    for (const l of uncoveredLinks) {
      const p = l.plug.trim();
      if (p) {
        const pk = JSON.stringify([l.board, p]);
        if (!coveredPlugs.has(pk)) uncoveredPlugs.add(pk);
      }
    }
    if (uncoveredPlugs.size === 0) removeRow('wiring:plugs');
    else {
      plugsRow.quantity = uncoveredPlugs.size;
      plugsRow.source = 'Wiring · uncovered discrete plugs only';
    }
  }
}
