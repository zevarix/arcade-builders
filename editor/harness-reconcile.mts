// Catalog encoder & harness wiring reconciliation (#787).
// Single-counted Budget reconciliation (#788) lives in editor/encoder-budget.mts.

import { isBrookBoardVariantId } from '../hardware/brook-encoders.mjs';
import { supplierCatalog } from '../hardware/supplier-catalog.mjs';
import type { SwitchIncludedState, TerminalType } from '../hardware/supplier-schema.mjs';
import type { Design } from '../model.mjs';
import { matchesBrookContact } from './encoder-brook.mjs';
import type { ArtProject } from './art-model.mjs';
import { specialtyRequirement } from './auto-wire-catalog.mjs';
import { isLocked, picoAction, wireGroups, type WireGroup } from './auto-wire-model.mjs';
import type { Disconnect } from './controller-hardware-input.mjs';
import { costFingerprint } from './cost-model.mjs';
import { sourceOf, type Slot } from './dock-model.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import {
  canonicalizeControlAction,
  checkPlatformCompatibility,
  createCatalogEncoder,
  detectEncoderProfileId,
  hasLegacyBrookPins,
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

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function deterministicGroupBoardId(groupId: string): string {
  const slug = slugId(groupId);
  return slug.length > 62 ? `enc-${slug.slice(0, 62)}-${fnv1aHex(groupId)}` : `enc-${slug}`;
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
  if (sameProfile && !hasLegacyBrookPins(existing)) {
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
    ? 'J9'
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

type BrookConnectorMode = 'premade-20pin' | 'usa-bundle' | 'discrete-screw' | 'default';

function brookConnectorOrder(
  mode: BrookConnectorMode,
  harnessIds: readonly HarnessOptionId[],
): readonly string[] {
  if (mode === 'discrete-screw') return ['j-screw-terminals'];
  if (mode === 'usa-bundle') return ['j-screw-terminals', 'j-4pin-aux'];
  if (mode === 'premade-20pin') {
    return harnessIds.includes('brook-fighting-board-cable')
      ? ['j-20pin', 'j-4pin-aux']
      : ['j-20pin'];
  }
  return ['j-20pin', 'j-4pin-aux', 'j-screw-terminals'];
}

function preferredBrookPin(
  board: Encoder,
  canonicalAction: string,
  harnessIds: readonly HarnessOptionId[],
  mode: BrookConnectorMode,
): Terminal | undefined {
  const profile = encoderProfiles[detectEncoderProfileId(board)];
  if (!profile.hasVerifiedPinout) return undefined;
  const matches = profile.terminals.filter(
    (t) => t.role === 'signal' && t.autoAssignable && t.canonicalAction === canonicalAction,
  );
  if (!matches.length) return undefined;
  for (const cid of brookConnectorOrder(mode, harnessIds)) {
    const spec = matches.find((m) => m.connectorId === cid);
    if (!spec) continue;
    const term = board.terminals.find((t) => t.id === spec.id);
    if (term?.status === 'available' && matchesBrookContact(term, spec)) return term;
  }
  return undefined;
}

function preferredBrookGrounds(
  board: Encoder,
  harnessIds: readonly HarnessOptionId[],
  mode: BrookConnectorMode,
): Terminal[] {
  const profile = encoderProfiles[detectEncoderProfileId(board)];
  const avail = board.terminals.filter(
    (t) =>
      t.kind === 'ground' &&
      t.status === 'available' &&
      profile.terminals.some(
        (spec) => spec.role === 'ground' && spec.autoAssignable && matchesBrookContact(t, spec),
      ),
  );
  if (mode === 'discrete-screw') {
    return avail.filter((t) => t.id.startsWith('j-screw-'));
  }
  if (mode === 'premade-20pin') {
    const allow4Pin = harnessIds.includes('brook-fighting-board-cable');
    return avail
      .filter((t) => t.id.startsWith('j9-') || (allow4Pin && t.id.startsWith('j4-')))
      .sort((a, b) =>
        a.id.startsWith('j9-') === b.id.startsWith('j9-') ? 0 : a.id.startsWith('j9-') ? -1 : 1,
      );
  }
  if (mode === 'usa-bundle') {
    return avail
      .filter((t) => t.id.startsWith('j-screw-') || t.id.startsWith('j4-'))
      .sort((a, b) =>
        a.id.startsWith('j-screw-') === b.id.startsWith('j-screw-')
          ? 0
          : a.id.startsWith('j-screw-')
            ? -1
            : 1,
      );
  }
  const rank = (id: string): number => {
    if (id.startsWith('j9-')) return 0;
    if (id.startsWith('j4-')) return 1;
    if (id.startsWith('j-screw-')) return 2;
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
  mode: BrookConnectorMode,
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
  const pin = preferredBrookPin(board, canonical, harnessIds, mode);
  if (!pin) {
    const has20Pin =
      harnessIds.includes('brook-fighting-board-cable') ||
      harnessIds.includes('fa-ufb20pin-harness');
    return {
      reason:
        mode === 'discrete-screw'
          ? `${target.name} · Supplemental discrete lead requires an available documented screw terminal for "${canonical}" on ${board.name}${has20Pin ? ' (20-pin header is occupied by premade harness)' : ''}.`
          : `${target.name} · No available verified terminal matches "${canonical}" on ${board.name}.`,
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
      if (link.plug.trim()) {
        usedDockPlugs.add(key(link.plug));
        usedDockPlugs.add(key(link.plug.replace(/-DISC$/i, '')));
      }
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

    // Resolve requirements and evaluate harness compatibility.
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

    // Determine deterministic board ID without colliding with sibling dock or shared deck boards.
    const currentLinks = [...byTarget.values(), ...extraDuplicateLinks];
    const isBoardUsedByOtherGroup = (candidateId: string): boolean =>
      currentLinks.some(
        (l) =>
          !isDormantTarget(l.target, panels) &&
          l.board === candidateId &&
          !groupTargets.has(l.target),
      );
    const existingGroupBoardIds = [
      ...new Set(
        currentLinks.filter((l) => groupTargets.has(l.target) && l.board).map((l) => l.board),
      ),
    ];
    const currentGroupBoardId =
      existingGroupBoardIds.length === 1 &&
      existingGroupBoardIds[0] !== undefined &&
      (!isDock || !usedDockBoards.has(existingGroupBoardIds[0]))
        ? existingGroupBoardIds[0]
        : undefined;
    const deterministicSlug = deterministicGroupBoardId(group.id);
    const existingBySlug = nextWiring.boards.find(
      (b) => b.id === deterministicSlug && (!isDock || !usedDockBoards.has(b.id)),
    );
    const fallbackBoardId =
      isDock && usedDockBoards.has(deterministicSlug)
        ? uniqueString(deterministicSlug, new Set(usedDockBoards))
        : deterministicSlug;
    let boardId = sel.boardId ?? currentGroupBoardId ?? existingBySlug?.id ?? fallbackBoardId;
    if (isDock && usedDockBoards.has(boardId)) {
      pushHold(`${group.name} · Use a separate encoder for each detachable controller.`);
      continue;
    }
    let existingBoardIdx = nextWiring.boards.findIndex((b) => b.id === boardId);
    let existingBoard = existingBoardIdx >= 0 ? nextWiring.boards[existingBoardIdx] : undefined;

    const profile = encoderProfiles[sel.profileId];
    const explicitBoardName = sel.boardName?.trim();
    const trimmedPlayer = sel.playerLabel?.trim() ?? '';
    const defaultBoardName =
      `${trimmedPlayer.length > 0 ? trimmedPlayer : group.name} · ${profile.name}`.slice(0, 120);

    const buildBoardCandidate = (
      targetBoardId: string,
      targetExisting?: Encoder,
    ): { readonly board: Encoder; readonly observed: readonly string[] | undefined } => {
      const sameExistingProfile =
        targetExisting !== undefined && detectEncoderProfileId(targetExisting) === sel.profileId;
      const existingMeta = sameExistingProfile ? getEncoderCatalogMeta(targetExisting) : undefined;
      const observed =
        sel.observedPlatforms ?? options?.observedPlatforms ?? existingMeta?.observedPlatforms;
      const breakoutNote =
        sel.breakoutNote !== undefined ? sel.breakoutNote.trim() : existingMeta?.breakoutNote;
      const meta = validateEncoderMeta({
        variantId: sel.profileId,
        ...(harnessOnly.length ? { harnessIds: harnessOnly } : {}),
        ...(adapterOnly.length ? { adapterIds: adapterOnly } : {}),
        ...(usbId ? { usbPassThroughId: usbId } : {}),
        ...(observed?.length ? { observedPlatforms: observed } : {}),
        ...(breakoutNote ? { breakoutNote } : {}),
      });
      const boardName = explicitBoardName
        ? explicitBoardName.slice(0, 120)
        : trimmedPlayer.length > 0
          ? defaultBoardName
          : targetExisting?.name.trim()
            ? targetExisting.name
            : defaultBoardName;
      return {
        board: deterministicBoard(sel.profileId, targetBoardId, boardName, meta, targetExisting),
        observed,
      };
    };

    let candidate = buildBoardCandidate(boardId, existingBoard);
    const boardWouldChange =
      existingBoard !== undefined &&
      JSON.stringify(existingBoard) !== JSON.stringify(candidate.board);
    if (
      existingBoard !== undefined &&
      boardWouldChange &&
      isBoardUsedByOtherGroup(existingBoard.id)
    ) {
      // Another group still references existingBoard; allocate a separate board for this station
      // so sibling leads remain valid instead of mutating the shared board in place.
      const canReuseSlug =
        deterministicSlug !== existingBoard.id &&
        !isBoardUsedByOtherGroup(deterministicSlug) &&
        (!isDock || !usedDockBoards.has(deterministicSlug));
      if (canReuseSlug) {
        boardId = deterministicSlug;
        existingBoardIdx = nextWiring.boards.findIndex((b) => b.id === boardId);
        existingBoard = existingBoardIdx >= 0 ? nextWiring.boards[existingBoardIdx] : undefined;
      } else {
        const takenBoardIds = new Set(nextWiring.boards.map((b) => b.id));
        if (isDock) for (const id of usedDockBoards) takenBoardIds.add(id);
        boardId = uniqueString(deterministicSlug, takenBoardIds);
        existingBoardIdx = -1;
        existingBoard = undefined;
      }
      candidate = buildBoardCandidate(boardId, existingBoard);
    }

    const targetPlatform = sel.targetPlatform ?? options?.targetPlatform;
    if (targetPlatform) {
      const plat = checkPlatformCompatibility(sel.profileId, targetPlatform, {
        ...(sel.multiStickRole !== undefined ? { multiStickRole: sel.multiStickRole } : {}),
        ...(candidate.observed?.length ? { observedPlatforms: candidate.observed } : {}),
      });
      platformChecks[group.id] = plat;
      if (plat.compatible === false) pushHold(`${group.name} · ${plat.explanation}`);
    }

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
      if (
        isDock &&
        (usedDockPlugs.has(key(trimmedPlug)) ||
          usedDockPlugs.has(key(trimmedPlug.replace(/-DISC$/i, ''))))
      ) {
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
    const previousBoard = existingBoard;
    const nextBoard = candidate.board;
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

    const prevPinDisplay = (prev: Link): string => {
      if (prev.via) return `Via ${linksById.get(prev.via)?.tag ?? prev.via}`;
      if (!prev.pin) return '';
      const prevBoard =
        prev.board === nextBoard.id
          ? (previousBoard ?? nextBoard)
          : nextWiring.boards.find((b) => b.id === prev.board);
      return (
        prevBoard?.terminals.find((t) => t.id === prev.pin)?.label ??
        boardPins.get(prev.pin)?.label ??
        prev.pin
      );
    };

    const clearUnlockedTargets = (
      targetsToClear: readonly WireTarget[],
      reasonNote: string,
    ): void => {
      const lockedOtherContacts = new Set<string>();
      for (const t of group.targets) {
        const l = byTarget.get(t.id);
        if (l && isLocked(l) && l.board !== nextBoard.id) {
          lockedOtherContacts.add(contactOf(t.id));
        }
      }
      for (const target of targetsToClear) {
        const prev = byTarget.get(target.id);
        if (!prev || isLocked(prev) || lockedOtherContacts.has(contactOf(target.id))) continue;
        if (prev.board === nextBoard.id && prev.pin === '' && prev.via === '') continue;
        const beforePinText = prevPinDisplay(prev);
        const cleared: Link = {
          ...prev,
          board: nextBoard.id,
          pin: '',
          via: '',
        };
        byTarget.set(target.id, cleared);
        linksById.set(cleared.id, cleared);
        updated.push(cleared);
        pushDiff(cleared, target, nextBoard.id, nextBoard.name, 'updated', reasonNote, {
          ...(beforePinText ? { beforePin: beforePinText } : {}),
          afterPin: '',
          beforePlug: prev.plug,
          afterPlug: cleared.plug,
        });
      }
    };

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
      // Clear unlocked leads whose pin/chain is unverified or dangling on the new board (idempotent).
      clearUnlockedTargets(
        group.targets,
        'Pin cleared — unverified pinout held for manual review.',
      );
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
    if (hasMiniBlocker) {
      clearUnlockedTargets(
        group.targets,
        'Pin cleared — breakout board or soldering required; held for review.',
      );
      continue;
    }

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

    const isBrook = isBrookBoardVariantId(sel.profileId);
    const hasBrookCable = effectiveOpts.includes('brook-fighting-board-cable');
    const hasFa20 = effectiveOpts.includes('fa-ufb20pin-harness');
    const has20Pin = hasBrookCable || hasFa20;
    const hasUsa = effectiveOpts.includes('fa-usa-wire-bundle');
    const hasDiscrete = effectiveOpts.includes('discrete-leads');

    const premade20Covered = (() => {
      if (!isBrook || !has20Pin || (!hasDiscrete && !hasUsa)) return null;
      const premadeOpts = effectiveOpts.filter(
        (o) => o !== 'discrete-leads' && o !== 'fa-usa-wire-bundle',
      );
      return new Set(
        evaluateHarnessCombination(sel.profileId, reqs, premadeOpts, evalCtx).coveredPartIds,
      );
    })();

    const premadeUsaCovered = (() => {
      if (!isBrook || has20Pin || !hasUsa || !hasDiscrete) return null;
      const usaOpts = effectiveOpts.filter((o) => o !== 'discrete-leads');
      return new Set(
        evaluateHarnessCombination(sel.profileId, reqs, usaOpts, evalCtx).coveredPartIds,
      );
    })();

    const brookModeForContact = (
      partId: string,
      req: PanelTerminalRequirement | undefined,
      signals: readonly WireTarget[],
    ): BrookConnectorMode => {
      if (!isBrook) return 'default';
      if (has20Pin) {
        if (premade20Covered !== null) {
          if (req && req.terminalType !== 'unknown' && !premade20Covered.has(partId)) {
            return 'discrete-screw';
          }
          const needsScrew = signals.some((sig) => {
            const canonical = canonicalizeControlAction(normalizeActionRole(targetRole(sig)));
            return (
              canonical === 'TURBO' ||
              (!hasBrookCable && (canonical === 'L3' || canonical === 'R3' || canonical === 'TP'))
            );
          });
          if (needsScrew) return 'discrete-screw';
        }
        return 'premade-20pin';
      }
      if (hasUsa) {
        if (
          premadeUsaCovered !== null &&
          req &&
          req.terminalType !== 'unknown' &&
          !premadeUsaCovered.has(partId)
        ) {
          return 'discrete-screw';
        }
        return 'usa-bundle';
      }
      if (hasDiscrete) return 'discrete-screw';
      return 'default';
    };

    const availableGrounds = nextBoard.terminals.filter(
      (t) => t.kind === 'ground' && t.status === 'available',
    );
    const groundRoots = new Map<string, string>();

    for (const targets of contacts.values()) {
      const groundTarget = targets.find((t) => t.kind === 'ground');
      const signalTargets = targets.filter((t) => t.kind === 'signal');
      if (!groundTarget || !signalTargets.length) continue;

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

      if (blockedParts.has(groundTarget.part)) {
        clearUnlockedTargets(
          targets,
          'Pin cleared — switch terminal or harness incompatible; held for review.',
        );
        continue;
      }

      const req = reqByPart.get(groundTarget.part);
      const contactMode = brookModeForContact(groundTarget.part, req, signalTargets);
      const groundBucket = isBrook ? contactMode : 'default';
      const contactGrounds = isBrook
        ? preferredBrookGrounds(nextBoard, effectiveOpts, contactMode)
        : availableGrounds;

      const plannedPins = new Map<WireTarget, Terminal>();
      let contactBlocked = false;
      for (const sig of signalTargets) {
        const prev = byTarget.get(sig.id);
        if (prev && isLocked(prev)) continue;
        const match = matchSignalTerminal(
          nextBoard,
          sel.profileId,
          sig,
          effectiveOpts,
          contactMode,
        );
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
      if (contactBlocked) {
        clearUnlockedTargets(
          targets,
          contactMode === 'discrete-screw'
            ? 'Pin cleared — documented screw terminal unavailable; held for review.'
            : 'Pin cleared — no compatible available board terminal; held for review.',
        );
        continue;
      }

      // Determine ground pin or same-group ground chain (never reuse an invalid/missing locked root).
      const prevGround = byTarget.get(groundTarget.id);
      let groundPinId = '';
      let groundViaId = '';
      let assignGround = false;
      if (prevGround && isLocked(prevGround)) {
        const lockedPin = prevGround.pin ? boardPins.get(prevGround.pin) : undefined;
        const validLockedRoot =
          prevGround.board === nextBoard.id &&
          !prevGround.via &&
          lockedPin?.kind === 'ground' &&
          lockedPin.status === 'available' &&
          contactGrounds.some((g) => g.id === lockedPin.id);
        if (!groundRoots.has(groundBucket) && validLockedRoot) {
          groundRoots.set(groundBucket, prevGround.id);
        }
      } else {
        assignGround = true;
        const existingRoot = groundRoots.get(groundBucket);
        if (useChain && existingRoot) {
          groundViaId = existingRoot;
        } else {
          const prevStillAvail =
            prevGround?.board === nextBoard.id && prevGround.pin
              ? contactGrounds.find(
                  (g) => g.id === prevGround.pin && (!claimedGrounds.has(g.id) || nextBoard.common),
                )
              : undefined;
          const freeGround =
            prevStillAvail ??
            contactGrounds.find((g) => !claimedGrounds.has(g.id)) ??
            (nextBoard.common ? contactGrounds[0] : undefined);
          if (!freeGround) {
            pushHold(
              contactMode === 'discrete-screw'
                ? `${group.name} · ${groundTarget.name} · Supplemental discrete lead requires an available documented screw-terminal ground on ${nextBoard.name}${has20Pin ? ' (20-pin header is occupied by premade harness)' : ''}.`
                : `${group.name} · ${groundTarget.name} · No unused ground terminal available on ${nextBoard.name}.`,
            );
            clearUnlockedTargets(
              targets,
              contactMode === 'discrete-screw'
                ? 'Pin cleared — documented screw-terminal ground unavailable; held for review.'
                : 'Pin cleared — no available ground terminal; held for review.',
            );
            continue;
          }
          groundPinId = freeGround.id;
        }
      }

      const contactPlug =
        contactMode === 'discrete-screw' && (hasUsa || has20Pin)
          ? `${rawPlug.replace(/-DISC$/i, '').slice(0, 43)}-DISC`
          : rawPlug;
      if (isDock && contactPlug !== rawPlug) usedDockPlugs.add(key(contactPlug));

      const upsert = (
        target: WireTarget,
        pinId: string,
        viaId: string,
        actionText: string,
        isSig: boolean,
      ): Link => {
        const prev = byTarget.get(target.id);
        const linkId = prev?.id ?? deterministicLinkId(target.id, usedLinkIds);
        const baseTag = `${key(contactPlug)}-${isSig ? 'S' : 'G'}`;
        const tag =
          prev?.plug === contactPlug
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
            plug: contactPlug,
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
          plug: contactPlug,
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
          const beforePinText = prevPinDisplay(prev);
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
        if (useChain && !groundRoots.has(groundBucket)) groundRoots.set(groundBucket, gLink.id);
      }
    }

    // Clear any remaining unlocked dangling pins/chains in this group and warn if a locked chain
    // now routes through a cleared/unassigned lead.
    for (const target of group.targets) {
      const cur = byTarget.get(target.id);
      if (!cur) continue;
      if (isLocked(cur)) {
        if (cur.board === nextBoard.id && cur.via) {
          const viaLink = linksById.get(cur.via);
          if (!viaLink || (viaLink.pin === '' && viaLink.via === '')) {
            pushHold(
              `${group.name} · Locked ground chain ${cur.tag} routes through unassigned lead ${viaLink?.tag ?? cur.via}; review manually.`,
            );
          }
        }
        continue;
      }
      if (cur.board !== nextBoard.id) continue;
      const pinObj = cur.pin ? boardPins.get(cur.pin) : undefined;
      const danglingPin = Boolean(cur.pin && pinObj?.status !== 'available');
      const viaLink = cur.via ? linksById.get(cur.via) : undefined;
      const danglingVia = Boolean(
        cur.via &&
        (!nextBoard.common ||
          viaLink?.board !== nextBoard.id ||
          (viaLink.pin === '' && viaLink.via === '')),
      );
      if (danglingPin || danglingVia) {
        const beforePinText = prevPinDisplay(cur);
        const cleared: Link = {
          ...cur,
          pin: danglingPin ? '' : cur.pin,
          via: danglingVia ? '' : cur.via,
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
          'Pin cleared — dangling terminal or ground chain held for review.',
          {
            ...(beforePinText ? { beforePin: beforePinText } : {}),
            afterPin: cleared.pin,
            beforePlug: cur.plug,
            afterPlug: cleared.plug,
          },
        );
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

export { reconcileEncoderBudgetLines } from './encoder-budget.mjs';
