// Lightweight, catalog-free Budget & wiring-coverage reconciliation for catalog encoders (#788).
// Reads persisted Encoder.meta directly and avoids importing supplier catalogs or harness engines.

import type { ArtProject } from './art-model.mjs';
import { estimateHarness } from './auto-wire-estimates.mjs';
import type { CostItem, Scope } from './cost-model.mjs';
import { dormantDockPrefixes } from './dock-restore.mjs';
import { attachments, routeLength } from './electronics-geometry.mjs';
import type { Lead } from './electronics-model.mjs';
import type { Encoder, Link, Terminal, WirePanel, WireTarget } from './wire-model.mjs';
import { wirePanels } from './wire-targets.mjs';

type UsbPortType = 'usb-b' | 'usb-micro-b' | 'unknown';
type BudgetOptionId =
  | 'brook-fighting-board-cable'
  | 'fa-ufb20pin-harness'
  | 'fa-usa-wire-bundle'
  | 'fa-187-to-5pin-lever-adapter'
  | 'neutrik-nausb-w-ab'
  | 'discrete-leads';

// Tuple layout: [displayName, usbPortType, requiresBreakout, wireless]
type ProfileTuple = readonly [string, UsbPortType, boolean, boolean];
// Tuple layout: [rowKey, label, unit, reason, premade]
type OptionTuple = readonly [string, string, string, string, boolean];

interface PanelGroup {
  readonly id: string;
  readonly name: string;
  readonly panel: WirePanel;
  readonly targets: WireTarget[];
}

const PROFILES: Readonly<Record<string, ProfileTuple>> = {
  'brook-gen5-full': ['Brook Gen-5 Fighting Board', 'usb-b', false, false],
  'brook-gen5-mini': ['Brook Gen-5 Mini Fighting Board', 'unknown', true, false],
  'brook-gen5x-full': ['Brook Gen-5X Fighting Board', 'usb-b', false, false],
  'brook-gen5x-mini': ['Brook Gen-5X Mini Fighting Board', 'unknown', true, false],
  'brook-gen5w-full': ['Brook Gen-5W Wireless Fighting Board', 'usb-b', false, true],
  'gp2040-pico-r3': ['Raspberry Pi Pico', 'usb-micro-b', false, false],
  'manual-encoder': ['Manual encoder', 'unknown', false, false],
};

const OPTIONS: readonly (readonly [BudgetOptionId, OptionTuple])[] = [
  [
    'brook-fighting-board-cable',
    [
      'harness:brook-fighting-board-cable',
      'Brook Fighting Board Cable (20-pin + 4-pin, .110" QDs)',
      'harness',
      'Primary 20-pin + 4-pin .110" harness replacing discrete leads for covered controls.',
      true,
    ],
  ],
  [
    'fa-ufb20pin-harness',
    [
      'harness:fa-ufb20pin-harness',
      'Focus Attack 20-Pin Harness (5-pin + .110" QDs)',
      'harness',
      '20-pin .110" harness replacing discrete leads for covered controls (excludes 4-pin aux).',
      true,
    ],
  ],
  [
    'fa-usa-wire-bundle',
    [
      'harness:fa-usa-wire-bundle',
      'Focus Attack American Wiring Bundle (.187" + .110" aux + 4-pin)',
      'kit',
      'Mixed .187" + .110" screw-terminal bundle replacing discrete wire for covered controls.',
      true,
    ],
  ],
  [
    'fa-187-to-5pin-lever-adapter',
    [
      'adapter:fa-187-to-5pin-lever-adapter',
      'Focus Attack .187"-to-5-Pin Lever Conversion Harness',
      'adapter',
      'Converts 5-pin JST PH lever plug to 4× .187" lever microswitches (lever only).',
      true,
    ],
  ],
  [
    'neutrik-nausb-w-ab',
    [
      'usb:neutrik-nausb-w-ab',
      'Neutrik NAUSB-W Reversible USB A/B Feed-Through',
      'each',
      'Reversible D-series USB A/B panel feed-through.',
      false,
    ],
  ],
  [
    'discrete-leads',
    [
      'discrete:leads',
      'Discrete hookup wire & matching crimp QDs',
      'set',
      'Single-counted discrete hookup wire and matching crimp QDs for held/unassigned leads.',
      false,
    ],
  ],
];

const OPTION_MAP: ReadonlyMap<string, OptionTuple> = new Map(OPTIONS);

function profileFor(variantId: string): ProfileTuple {
  return (
    (Object.hasOwn(PROFILES, variantId) ? PROFILES[variantId] : undefined) ?? [
      variantId || 'Encoder',
      'unknown',
      false,
      false,
    ]
  );
}

function metaOptions(meta: Encoder['meta']): readonly BudgetOptionId[] {
  if (!meta) return [];
  const chosen = new Set<string>();
  for (const id of meta.harnessIds ?? []) if (OPTION_MAP.has(id)) chosen.add(id);
  for (const id of meta.adapterIds ?? []) if (OPTION_MAP.has(id)) chosen.add(id);
  if (meta.usbPassThroughId && OPTION_MAP.has(meta.usbPassThroughId)) {
    chosen.add(meta.usbPassThroughId);
  }
  return OPTIONS.filter(([id]) => chosen.has(id)).map(([id]) => id);
}

function contactOf(targetId: string): string {
  const idx = targetId.lastIndexOf(':');
  return idx >= 0 ? targetId.slice(0, idx) : targetId;
}

function groupPanels(panels: readonly WirePanel[]): PanelGroup[] {
  const groups = new Map<string, PanelGroup>();
  for (const panel of panels) {
    for (const target of panel.targets) {
      let { id, name } = panel;
      if (target.station) {
        id += ':' + target.station.id;
        name += ' · ' + target.station.name;
      } else if (panel.id.startsWith('parts:')) {
        id = contactOf(target.id);
        name += ' · ' + target.name;
        if (target.label.startsWith('Coin switch ')) name += ' · ' + target.label;
      }
      const group: PanelGroup = groups.get(id) ?? { id, name, panel, targets: [] };
      group.targets.push(target);
      groups.set(id, group);
    }
  }
  return [...groups.values()];
}

function slugId(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'station'
  );
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function findOwnerByBoardId(board: Encoder, groups: readonly PanelGroup[]): PanelGroup | undefined {
  if (!board.id.startsWith('enc-')) return undefined;
  const exact = groups.find((g) => 'enc-' + slugId(g.id) === board.id);
  if (exact) return exact;
  const hashed = groups.find((g) => board.id.endsWith('-' + fnv1aHex(g.id)));
  if (hashed) return hashed;
  const legacy = groups.filter((g) => 'enc-' + slugId(g.id).slice(0, 72) === board.id);
  if (legacy.length === 1) return legacy[0];
  if (legacy.length > 1) {
    const byName = legacy.filter(
      (g) => board.name === g.name || board.name.startsWith(g.name + ' · '),
    );
    if (byName.length === 1) return byName[0];
  }
  return undefined;
}

function panelPrefixForBoardId(boardId: string): string | undefined {
  if (boardId === 'enc-controller') return 'controller';
  const m = /^enc-(dock|mount|parts|players|snapshot)-/.exec(boardId);
  return m?.[1] ? m[1] + ':' : undefined;
}

function physicalIdForPanel(panelId?: string): string | undefined {
  if (!panelId) return undefined;
  if (panelId.startsWith('dock:')) {
    const slotId = panelId.split(':')[3];
    return slotId ? 'controller-' + slotId : undefined;
  }
  if (/^(?:mount:|snapshot:|controller$)/.test(panelId)) return 'controller';
  return /^(?:parts|players):/.test(panelId) ? 'cabinet' : undefined;
}

function internalUsbCableLabel(usbPortType: UsbPortType): string {
  return usbPortType === 'usb-b'
    ? 'Internal USB-A to USB-B cable (Neutrik NAUSB-W to encoder)'
    : usbPortType === 'usb-micro-b'
      ? 'Internal USB-A to USB Micro-B cable (Neutrik NAUSB-W to Pico R3)'
      : 'Internal USB cable (board-side USB connector unverified — confirm breakout/encoder port)';
}

function scopeHelpers(project: ArtProject, scope: Scope) {
  const cabinet = scope === 'controller' ? undefined : project.cabinet;
  const dormant = dormantDockPrefixes(cabinet);
  const loose =
    scope === 'combined' && !!cabinet && !cabinet.mount && !cabinet.source && !cabinet.players;
  const prefixInScope = (idWithColon: string): boolean => {
    if (dormant.some((p) => idWithColon.startsWith(p))) return false;
    if (idWithColon.startsWith('controller:')) return !cabinet || loose;
    return (
      !!cabinet &&
      (scope === 'combined' ||
        idWithColon.startsWith('parts:') ||
        idWithColon.startsWith('players:'))
    );
  };
  return {
    cabinet,
    dormant,
    loose,
    linkInScope: prefixInScope,
    groupInScope: (panelId: string): boolean => prefixInScope(panelId + ':'),
  };
}

type BoardHeader = 'j20' | 'j4' | 'screw';

function headerOf(termId: string): BoardHeader | undefined {
  if (termId.startsWith('j-20pin-')) return 'j20';
  if (termId.startsWith('j-4pin-aux-')) return 'j4';
  if (termId.startsWith('j-screw-')) return 'screw';
  return undefined;
}

function isDisconnectBlocked(link: Link, header: BoardHeader): boolean {
  const d = link.disconnect;
  if (!d) return false;
  if (d.adapter === 'Needed' || d.blade === 'unknown' || d.socket === 'unknown') return true;
  if (d.adapter !== 'Fitted' && d.blade !== d.socket) return true;
  if (d.blade === '6.3 mm') return true;
  return header !== 'screw' && d.blade === '4.8 mm' && d.adapter !== 'Fitted';
}

function isDiscretePlug(plug: string): boolean {
  return /(?:^|[-_\s])disc(?:rete)?(?:$|[-_\s])/i.test(plug);
}

function resolveAcceptedTerminal(
  link: Link,
  board: Encoder,
  targetKind: 'signal' | 'ground',
  termById: ReadonlyMap<string, Terminal>,
  allLinksById: ReadonlyMap<string, Link>,
): Terminal | undefined {
  if (targetKind === 'signal') {
    if (!link.pin) return undefined;
    const term = termById.get(link.pin);
    return term?.status === 'available' && term.kind === 'signal' ? term : undefined;
  }
  let cur: Link | undefined = link;
  const seen = new Set<string>();
  while (cur && !cur.pin && cur.via) {
    if (seen.has(cur.id)) return undefined;
    seen.add(cur.id);
    const next = allLinksById.get(cur.via);
    if (next?.board !== board.id) return undefined;
    cur = next;
  }
  if (!cur?.pin) return undefined;
  const term = termById.get(cur.pin);
  return term?.status === 'available' && term.kind === 'ground' ? term : undefined;
}

function collectBoardCoverage(
  board: Encoder,
  boardLinks: readonly Link[],
  allLinksById: ReadonlyMap<string, Link>,
  targetById: ReadonlyMap<string, WireTarget>,
  stickContacts: ReadonlySet<string>,
  coveredLinkIds: Set<string>,
  coveredPlugs?: Set<string>,
): void {
  const opts = metaOptions(board.meta);
  const hasBrook = opts.includes('brook-fighting-board-cable');
  const hasFa20 = opts.includes('fa-ufb20pin-harness') && !hasBrook;
  const hasUsa = opts.includes('fa-usa-wire-bundle');
  const has20 = hasBrook || hasFa20;
  if (!has20 && !hasUsa) return;

  const termById = new Map(board.terminals.map((t) => [t.id, t] as const));
  const usedSignalPins = new Set<string>();
  let leverReturns20Left = has20 ? 1 : 0;
  let btnReturns20Left = hasBrook ? 14 : hasFa20 ? 11 : 0;
  let usaScrewSignalsLeft = hasUsa ? 19 : 0;
  let usa4PinSignalsLeft = hasUsa && !hasBrook ? 3 : 0;
  let screwReturnsUsaLeft = hasUsa ? 33 : 0;
  let aux4ReturnsUsaLeft = hasUsa && !hasBrook ? 1 : 0;

  const mark = (link: Link): void => {
    coveredLinkIds.add(link.id);
    const plug = link.plug.trim();
    if (coveredPlugs && plug) coveredPlugs.add(JSON.stringify([link.board, plug]));
  };

  for (const link of boardLinks) {
    const target = targetById.get(link.target);
    if (!target || (target.kind !== 'signal' && target.kind !== 'ground')) continue;
    if (target.unknownMechanisms) continue;

    const term = resolveAcceptedTerminal(link, board, target.kind, termById, allLinksById);
    if (!term) continue;
    const header = headerOf(term.id);
    if (!header || isDiscretePlug(link.plug) || isDisconnectBlocked(link, header)) continue;

    const isSig = target.kind === 'signal';
    if (header === 'j20') {
      if (!has20) continue;
      if (isSig) {
        if (!usedSignalPins.has(term.id)) {
          usedSignalPins.add(term.id);
          mark(link);
        }
      } else if (stickContacts.has(contactOf(target.id)) && leverReturns20Left > 0) {
        leverReturns20Left--;
        mark(link);
      } else if (btnReturns20Left > 0) {
        btnReturns20Left--;
        mark(link);
      }
    } else if (header === 'j4') {
      if (!hasBrook && !hasUsa) continue;
      if (isSig) {
        if (usedSignalPins.has(term.id)) continue;
        if (hasBrook) {
          usedSignalPins.add(term.id);
          mark(link);
        } else if (link.auto === true && usa4PinSignalsLeft > 0) {
          usa4PinSignalsLeft--;
          usedSignalPins.add(term.id);
          mark(link);
        }
      } else if (hasBrook) {
        if (btnReturns20Left > 0) {
          btnReturns20Left--;
          mark(link);
        }
      } else if (link.auto === true) {
        if (aux4ReturnsUsaLeft > 0) {
          aux4ReturnsUsaLeft--;
          mark(link);
        } else if (screwReturnsUsaLeft > 0) {
          screwReturnsUsaLeft--;
          mark(link);
        }
      }
    } else if (hasUsa && link.auto === true) {
      if (isSig) {
        if (!usedSignalPins.has(term.id) && usaScrewSignalsLeft > 0) {
          usaScrewSignalsLeft--;
          usedSignalPins.add(term.id);
          mark(link);
        }
      } else if (screwReturnsUsaLeft > 0) {
        screwReturnsUsaLeft--;
        mark(link);
      }
    }
  }
}

function buildTargetIndex(panels: readonly WirePanel[]): {
  readonly targetById: Map<string, WireTarget>;
  readonly stickContacts: Set<string>;
} {
  const targetById = new Map<string, WireTarget>();
  const stickContacts = new Set<string>();
  for (const panel of panels) {
    for (const target of panel.targets) {
      targetById.set(target.id, target);
      if (target.kind === 'signal' && target.id.endsWith(':up')) {
        stickContacts.add(contactOf(target.id));
      }
    }
  }
  return { targetById, stickContacts };
}

/**
 * Compute per-link premade harness coverage from persisted Encoder.meta and accepted
 * non-unknown board terminal assignments (leaving blank/unknown/discrete leads uncovered).
 */
export function coveredCatalogLinkIds(project: ArtProject, scope: Scope = 'combined'): Set<string> {
  const wiring = project.wiring;
  if (!wiring?.boards.some((b) => b.meta)) return new Set();

  const { linkInScope } = scopeHelpers(project, scope);
  const scopedLinks = wiring.links.filter((l) => linkInScope(l.target));
  if (!scopedLinks.length) return new Set();

  const { targetById, stickContacts } = buildTargetIndex(wirePanels(project));
  const allLinksById = new Map(wiring.links.map((l) => [l.id, l] as const));
  const covered = new Set<string>();

  for (const board of wiring.boards) {
    if (!board.meta) continue;
    const boardLinks = scopedLinks.filter((l) => l.board === board.id);
    if (boardLinks.length) {
      collectBoardCoverage(board, boardLinks, allLinksById, targetById, stickContacts, covered);
    }
  }
  return covered;
}

function wireFeetSummary(
  project: ArtProject,
  links: readonly Link[],
  scope: Scope,
  panels?: WirePanel[],
): { readonly feet: number | null; readonly estimated: number; readonly routed: number } {
  const wiring = project.wiring;
  if (!wiring || !links.length) return { feet: 0, estimated: 0, routed: 0 };

  const cabinet = scope === 'controller' ? undefined : project.cabinet;
  const plan = cabinet?.electronics;
  const included = new Set(links.map((l) => l.id));
  const mapped = new Map<string, Lead[]>();
  if (plan) {
    for (const lead of plan.leads) {
      if (lead.kind === 'air' || !lead.link || !included.has(lead.link)) continue;
      const routes = mapped.get(lead.link) ?? [];
      routes.push(lead);
      mapped.set(lead.link, routes);
    }
  }
  const refs = plan && mapped.size && cabinet ? attachments(cabinet) : undefined;
  const resolvedPanels = panels ?? (links.some((l) => l.estimate) ? wirePanels(project) : []);

  let inches = 0;
  let unknown = false;
  let estimated = 0;
  for (const wire of links) {
    const routes = mapped.get(wire.id);
    if (routes && routes.length > 1) {
      unknown = true;
      continue;
    }
    const route = routes?.[0];
    const measured = wire.length === null || wire.slack === null ? null : wire.length + wire.slack;
    const cut =
      route?.cut ??
      measured ??
      (route && cabinet && plan && refs
        ? routeLength(cabinet, plan, route, refs)
        : estimateHarness(wire, wiring, resolvedPanels));
    if (cut === null) {
      unknown = true;
    } else {
      inches += cut;
      if (route?.cut == null && measured === null) estimated++;
    }
  }
  return { feet: unknown ? null : inches / 12, estimated, routed: mapped.size };
}

/**
 * Total hookup wire feet for a set of discrete leads using Electronics-aware precedence:
 * unique Electronics final cut, Wiring length + slack, then route/panel estimate,
 * leaving duplicate Electronics routes unresolved (null).
 */
export function expectedWireFeet(
  project: ArtProject,
  links: readonly Link[],
  scope: Scope = 'combined',
  panels?: WirePanel[],
): number | null {
  return wireFeetSummary(project, links, scope, panels).feet;
}

/**
 * Single-count catalog encoders, harnesses, adapters, USB feed-throughs, and required accessory
 * holds in Budget rows, removing superseded generic controller allowances and suppressing generic
 * wiring wire/end/plug allowances strictly for harness-covered leads (#788).
 */
export function reconcileEncoderBudgetLines(
  project: ArtProject,
  rows: CostItem[],
  scope: Scope = 'combined',
): void {
  const wiring = project.wiring;
  if (!wiring?.boards.some((b) => b.meta)) return;

  const catalogBoards = wiring.boards.filter((b) => b.meta !== undefined);
  const { cabinet, dormant, loose, linkInScope, groupInScope } = scopeHelpers(project, scope);
  const panels = wirePanels(project);
  const groups = groupPanels(panels);
  const { targetById, stickContacts } = buildTargetIndex(panels);

  const scopedLinks = wiring.links.filter((l) => linkInScope(l.target));
  const allLinksById = new Map(wiring.links.map((l) => [l.id, l] as const));
  const dormantBoardIds = new Set(
    wiring.links.filter((l) => dormant.some((p) => l.target.startsWith(p))).map((l) => l.board),
  );
  const scopedBoardIds = new Set(scopedLinks.map((l) => l.board));

  const removeRow = (id: string): void => {
    const idx = rows.findIndex((r) => r.id === id);
    if (idx >= 0) rows.splice(idx, 1);
  };

  // Tag shared dock equipment clearly when a dock receiver row is present.
  const receiverRow = rows.find((r) => r.id === 'dock:receiver');
  if (receiverRow) {
    receiverRow.hint =
      'Shared dock equipment (common across players). Per-player carried encoders, harnesses, and USB disconnects are listed separately.';
  }

  // Precompute active Electronics USB cables, connectors, and devices for per-owner deduplication.
  const elecCableIds = new Set(
    rows.filter((r) => r.id.startsWith('electronics:cable:')).map((r) => r.id),
  );
  const elecConnectorIds = new Set(
    rows.filter((r) => r.id.startsWith('electronics:connector:')).map((r) => r.id),
  );
  const elecDeviceIds = new Set(
    rows.filter((r) => r.id.startsWith('electronics:device:')).map((r) => r.id),
  );
  const plan = cabinet?.electronics;
  const usbLeads = plan
    ? plan.leads.filter((l) => {
        if (l.kind !== 'usb') return false;
        const h = l.harness.trim();
        return elecCableIds.has('electronics:cable:' + (h ? 'group:usb:' + h : 'lead:' + l.id));
      })
    : [];

  const elecUsbCoverage = (
    board: Encoder,
    panelId?: string,
  ): { readonly nausb: boolean; readonly internal: boolean; readonly external: boolean } => {
    if (!plan) return { nausb: false, internal: false, external: false };
    const encIds = new Set(
      plan.devices.filter((d) => d.part === 'encoder:' + board.id).map((d) => d.id),
    );
    if (board.mount?.device) encIds.add(board.mount.device);
    const panelPart = panelId ? 'panel:' + panelId : undefined;
    const plugIds = new Set(
      plan.devices
        .filter(
          (d) =>
            d.kind === 'plug' &&
            panelPart &&
            d.part === panelPart &&
            !usbLeads.some((l) => l.from === d.id && l.to && !encIds.has(l.to)),
        )
        .map((d) => d.id),
    );
    let internal = false;
    let external = false;
    for (const l of usbLeads) {
      if (!encIds.has(l.to)) continue;
      const fromDev = plan.devices.find((d) => d.id === l.from);
      if (fromDev?.kind === 'plug') {
        if (!fromDev.part.startsWith('panel:') || !panelPart || fromDev.part === panelPart) {
          plugIds.add(fromDev.id);
        }
        internal = true;
      } else {
        internal = external = true;
      }
    }
    if (plugIds.size) {
      external ||= usbLeads.some((l) => plugIds.has(l.to));
      internal ||= usbLeads.some((l) => plugIds.has(l.from));
    }
    const nausbLead = usbLeads.some((l) => {
      const conn = l.connector.trim();
      return (
        !!conn &&
        /nausb/i.test(conn) &&
        elecConnectorIds.has('electronics:connector:' + conn) &&
        (plugIds.has(l.to) || plugIds.has(l.from) || encIds.has(l.to))
      );
    });
    const nausbDevice = [...plugIds].some((pid) => {
      const dev = plan.devices.find((d) => d.id === pid);
      return !!dev && /nausb/i.test(dev.label) && elecDeviceIds.has('electronics:device:' + dev.id);
    });
    return { nausb: nausbLead || nausbDevice, internal, external };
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
    const meta = board.meta;
    if (!meta) continue;
    const boardLinks = scopedLinks.filter((l) => l.board === board.id);
    const hasActiveLinks = boardLinks.length > 0;
    const anyLinksAnywhere = wiring.links.some((l) => l.board === board.id);

    // Resolve the board's owning group/panel across ALL project groups first so dock/cabinet boards
    // never leak into standalone 'controller' scope or fall back to an unrelated panel.
    const explicitOwner =
      groups.find((g) => boardLinks.some((l) => g.targets.some((t) => t.id === l.target))) ??
      (board.mount ? groups.find((g) => g.panel.id === board.mount?.panel) : undefined) ??
      findOwnerByBoardId(board, groups);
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
    const ownerPanelId = board.mount?.panel ?? ownerGroup?.panel.id;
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
    const [profileName, usbPortType, requiresBreakout, wireless] = profileFor(meta.variantId);
    const physicalId = physicalIdForPanel(ownerPanelId);
    const pcbRowId =
      board.mount && physicalId ? `pcb:${physicalId}:${board.mount.placement}` : undefined;
    const pcbRow = pcbRowId ? rows.find((r) => r.id === pcbRowId) : undefined;
    const boardRow = rows.find((r) => r.id === 'wiring:board:' + board.id);
    if (pcbRow && !boardRow) {
      pcbRow.positions = carrier;
      pcbRow.hint = [
        pcbRow.hint,
        `Catalog encoder · ${profileName} (${meta.variantId}, ${carrier}). Single-counted with installed PCB.`,
      ]
        .filter(Boolean)
        .join(' ');
    } else if (boardRow) {
      boardRow.name = board.name || profileName;
      boardRow.positions = carrier;
      boardRow.source = `Encoder & harness · ${profileName} · ${carrier}`;
      boardRow.hint = `Single-counted physical encoder (${meta.variantId}). Verify included kit items before ordering.`;
    } else if (!scopedBoardIds.has(board.id) && !pcbRow) {
      rows.push({
        id: 'wiring:board:' + board.id,
        name: board.name || profileName,
        category: 'electronics',
        unit: 'each',
        quantity: 1,
        positions: carrier,
        source: `Encoder & harness · ${profileName} · ${carrier}`,
        hint: `Single-counted physical encoder (${meta.variantId}). Wiring leads currently held for review.`,
      });
    }
    // Remove the owning controller/slot's generic allowance even before leads are assigned.
    if (physicalId && physicalId !== 'cabinet') {
      removeRow('electronics:' + physicalId);
    }

    // Required model-specific accessory holds (Mini breakout, Gen-5W battery/antenna).
    if (requiresBreakout) {
      addCatalogRow(
        'catalog:accessory:mini-breakout',
        'Brook Mini breakout board / 20-pin header soldering kit (hold)',
        'each',
        1,
        carrier,
        `${profileName} exposes solder pads only; source breakout or direct soldering supplies separately.`,
      );
    }
    if (wireless) {
      addCatalogRow(
        'catalog:accessory:gen5w-battery',
        'Brook Gen-5W 3.7 V (>= 1800 mAh) JST 2.0 mm battery / 18650 holder (verify box contents)',
        'each',
        1,
        carrier,
        'Verify JST 2.0 mm polarity, box contents, and Antenna Set clearance before ordering.',
      );
    }

    const selectedOpts = metaOptions(meta);
    if (!selectedOpts.length) continue;

    const usbCov = selectedOpts.includes('neutrik-nausb-w-ab')
      ? elecUsbCoverage(board, ownerPanelId)
      : undefined;

    for (const opt of selectedOpts) {
      const spec = OPTION_MAP.get(opt);
      if (!spec) continue;
      const [rowKey, label, unit, reason] = spec;
      if (opt === 'discrete-leads') {
        if (!hasActiveLinks) addCatalogRow('catalog:' + rowKey, label, unit, 1, carrier, reason);
        continue;
      }
      if (opt === 'neutrik-nausb-w-ab') {
        if (!usbCov?.nausb) addCatalogRow('catalog:' + rowKey, label, unit, 1, carrier, reason);
        if (!usbCov?.internal) {
          addCatalogRow(
            'catalog:usb:internal-cable:' + usbPortType,
            internalUsbCableLabel(usbPortType),
            'cable',
            1,
            carrier,
            usbPortType === 'unknown'
              ? 'Required internal mating half sold separately; verify encoder/breakout USB connector before ordering.'
              : 'Required internal mating half sold separately.',
          );
        }
        if (!usbCov?.external) {
          addCatalogRow(
            'catalog:usb:external-cable',
            'External host USB cable (NAUSB-W front to host)',
            'cable',
            1,
            carrier,
            'Required external mating half sold separately.',
          );
        }
        addCatalogRow(
          'catalog:usb:neutrik-scdp-cover',
          'Neutrik SCDP rubber sealing cover / gasket',
          'each',
          1,
          carrier,
          'Optional dust/sealing cover sold separately.',
          true,
        );
        continue;
      }
      addCatalogRow('catalog:' + rowKey, label, unit, 1, carrier, reason);
    }

    if (hasActiveLinks && selectedOpts.some((opt) => OPTION_MAP.get(opt)?.[4] === true)) {
      collectBoardCoverage(
        board,
        boardLinks,
        allLinksById,
        targetById,
        stickContacts,
        coveredLinkIds,
        coveredPlugs,
      );
    }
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
  if (uncoveredLinks.length === 0) {
    removeRow('wiring:wire');
    removeRow('wiring:ends');
    removeRow('wiring:plugs');
    return;
  }

  const wireRow = rows.find((r) => r.id === 'wiring:wire');
  if (wireRow) {
    const { feet, estimated, routed } = wireFeetSummary(project, uncoveredLinks, scope, panels);
    wireRow.quantity = feet;
    wireRow.name = estimated > 0 ? 'Hookup wire · estimate' : 'Hookup wire';
    wireRow.source = `${uncoveredLinks.length} discrete lead(s) · ${coveredLinkIds.size} covered by harness`;
    wireRow.hint =
      routed > 0
        ? `Excludes ${coveredLinkIds.size} harness-covered lead(s). Includes ${routed} Electronics-routed discrete lead(s) (final cut, Wiring length + slack, then route/panel estimate; duplicate routes stay unresolved).`
        : `Excludes ${coveredLinkIds.size} lead(s) already counted in accepted harness bundle(s).`;
  }

  const endsRow = rows.find((r) => r.id === 'wiring:ends');
  if (endsRow) {
    endsRow.quantity = 2 * uncoveredLinks.length;
    endsRow.source = `Wiring · two ends per discrete lead (${coveredLinkIds.size} harness-covered excluded)`;
    endsRow.hint = 'Single-counted terminations for uncovered discrete leads only.';
  }

  const plugsRow = rows.find((r) => r.id === 'wiring:plugs');
  if (plugsRow) {
    const mappedLinkIds = new Set(
      cabinet?.electronics?.leads.filter((l) => l.kind !== 'air').map((l) => l.link) ?? [],
    );
    const mappedPlugs = new Set<string>();
    for (const l of scopedLinks) {
      const p = l.plug.trim();
      if (p && mappedLinkIds.has(l.id)) mappedPlugs.add(JSON.stringify([l.board, p]));
    }
    const uncoveredPlugs = new Set<string>();
    for (const l of uncoveredLinks) {
      const p = l.plug.trim();
      if (p) {
        const pk = JSON.stringify([l.board, p]);
        if (!coveredPlugs.has(pk) && !mappedPlugs.has(pk)) uncoveredPlugs.add(pk);
      }
    }
    if (uncoveredPlugs.size === 0) removeRow('wiring:plugs');
    else {
      plugsRow.quantity = uncoveredPlugs.size;
      plugsRow.source = 'Wiring · uncovered discrete plugs only';
    }
  }
}
