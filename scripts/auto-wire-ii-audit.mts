import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import {
  createPart,
  defaultDesign,
  type Component,
  type ComponentKind,
  type Design,
} from '../.build/editor/model.mjs';
import {
  emptyArtwork,
  validateProject,
  type ArtProject,
} from '../.build/editor/editor/art-model.mjs';
import { autoElectronics } from '../.build/editor/editor/auto-electronics.mjs';
import {
  summarizeHoldCategories,
  wireHoldCategories,
  wireHoldCategoryLabels,
} from '../.build/editor/editor/auto-wire-catalog.mjs';
import { detachableHarnessPlans } from '../.build/editor/editor/auto-wire-harness.mjs';
import {
  proposeWiring,
  wireGroups,
  type WireGroup,
} from '../.build/editor/editor/auto-wire-model.mjs';
import { reconcileWiringById } from '../.build/editor/editor/auto-wire-reconcile.mjs';
import { cabinetGeometry, geometryChange } from '../.build/editor/editor/cabinet-geometry.mjs';
import type { Cabinet } from '../.build/editor/editor/cabinet-model.mjs';
import { inspectCorners } from '../.build/editor/editor/corner-geometry.mjs';
import { costItems } from '../.build/editor/editor/cost-items.mjs';
import {
  addDockConfiguration,
  ensureConfigurations,
} from '../.build/editor/editor/dock-config-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../.build/editor/editor/dock-model.mjs';
import { switchProjectConfiguration } from '../.build/editor/editor/dock-restore.mjs';
import { buildDxfPackage } from '../.build/editor/editor/dxf-model.mjs';
import { draftPlan, withElectronics } from '../.build/editor/editor/electronics-project.mjs';
import type { InstalledPlan } from '../.build/editor/editor/enclosure-installed.mjs';
import {
  validateMeasuredEnclosure,
  type MeasuredEnclosure,
} from '../.build/editor/editor/enclosure-measurements.mjs';
import { canonicalJson, enclosureDigest } from '../.build/editor/editor/enclosure-model.mjs';
import {
  analyzeBoardPlacement,
  checkSwapBoardPlacements,
  mountingCentersWithUnits,
} from '../.build/editor/editor/encoder-placement.mjs';
import {
  checkPlatformCompatibility,
  getEncoderProfile,
  inspectEncoderTerminals,
  mapControlsToProfile,
  previewEncoderProfileSwap,
  type ControlMappingRequest,
  type EncoderProfileId,
} from '../.build/editor/editor/encoder-profiles.mjs';
import {
  traceRemovableModule,
  verifyRemovalOrders,
} from '../.build/editor/editor/encoder-trace.mjs';
import {
  FIGHT_STICK_REFERENCES,
  type FightStickArchetypeId,
} from '../.build/editor/editor/fightstick-references.mjs';
import {
  derivePanelTerminalRequirements,
  evaluateHarnessCombination,
  harnessBudgetItems,
  recommendHarnesses,
  type HarnessEvaluation,
  type PanelTerminalRequirement,
} from '../.build/editor/editor/harness-matcher.mjs';
import { proposeCatalogWiring } from '../.build/editor/editor/harness-reconcile.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { cutCorner } from '../.build/editor/editor/outline-math.mjs';
import { outlineSolids } from '../.build/editor/editor/outline-solids.mjs';
import {
  boardDraft,
  boardScheduleRows,
  boardVolumes,
  type BoardPlacement,
  type BoardProfile,
} from '../.build/editor/editor/pcb-profile.mjs';
import {
  gpEncoder,
  wiringChecks,
  type Link,
  type WirePanel,
  type Wiring,
} from '../.build/editor/editor/wire-model.mjs';
import { cabinetPanels } from '../.build/editor/editor/wire-targets.mjs';
import { required } from '../tests/tooling-helpers.mts';

const MM = (value: number): number => value / 25.4;

// Exact Auto Wiring I baseline per preset (86 review messages across 20 presets, 1,414 wires).
const AUTO_WIRING_I_BASELINE: Record<string, number> = {
  mk2: 10,
  'smash-tv': 4,
  'super-sprint': 6,
  galaga: 1,
  kong: 1,
  joust: 2,
  umk3: 12,
  tee: 1,
  centipede: 1,
  tempest: 1,
  robotron: 2,
  'championship-sprint': 4,
  'off-road': 9,
  'solo-wheel': 3,
  'home-42': 12,
  pinball: 6,
  'driver-seat': 4,
  'light-aim': 4,
  'ball-deck': 1,
  'dial-deck': 2,
};

// Explicit per-part catalog variant IDs for all 5 fight-stick reference archetypes
// (hardwareProfileId never silently infers switch terminal width after #786 review).
const FIGHT_STICK_RESOLVED_OVERRIDES: Readonly<
  Record<FightStickArchetypeId, Readonly<Record<string, string>>>
> = {
  'american-fight-stick': {
    stick: 'il-eurojoystick-2-d44x-187',
    b1: 'il-psl-l-d44x-187',
    b2: 'il-psl-l-d44x-187',
    b3: 'il-psl-l-d44x-187',
    b4: 'il-psl-l-d44x-187',
    b5: 'il-psl-l-d44x-187',
    b6: 'il-psl-l-d44x-187',
    coin: 'il-psl-lcv-d44x-187',
    start: 'il-psl-lcv-d44x-187',
    select: 'il-psl-lcv-d44x-187',
  },
  'japanese-fight-stick': {
    stick: 'sanwa-jlf-tp-8yt-5pin',
    b1: 'sanwa-obsf-30-110',
    b2: 'sanwa-obsf-30-110',
    b3: 'sanwa-obsf-30-110',
    b4: 'sanwa-obsf-30-110',
    b5: 'sanwa-obsf-30-110',
    b6: 'sanwa-obsf-30-110',
    coin: 'sanwa-obsf-24-110',
    start: 'sanwa-obsf-24-110',
  },
  'korean-fight-stick': {
    stick: 'crown-309mj-187',
    b1: 'crown-sdb-203-30-110',
    b2: 'crown-sdb-203-30-110',
    b3: 'crown-sdb-203-30-110',
    b4: 'crown-sdb-203-30-110',
    b5: 'crown-sdb-203-30-110',
    b6: 'crown-sdb-203-30-110',
    b7: 'crown-sdb-203-30-110',
    b8: 'crown-sdb-203-30-110',
    start: 'sanwa-obsf-24-110',
    select: 'sanwa-obsf-24-110',
    home: 'sanwa-obsf-24-110',
  },
  'leverless-fight-stick': {
    'p1-left': 'sanwa-obsf-24-110',
    'p1-down': 'sanwa-obsf-24-110',
    'p1-right': 'sanwa-obsf-24-110',
    'p1-up': 'sanwa-obsf-30-110',
    'p1-action-1': 'sanwa-obsf-24-110',
    'p1-action-2': 'sanwa-obsf-24-110',
    'p1-action-3': 'sanwa-obsf-24-110',
    'p1-action-4': 'sanwa-obsf-24-110',
    'p1-action-5': 'sanwa-obsf-24-110',
    'p1-action-6': 'sanwa-obsf-24-110',
    'p1-action-7': 'sanwa-obsf-24-110',
    'p1-action-8': 'sanwa-obsf-24-110',
    'p1-menu': 'sanwa-obsf-24-110',
    'p1-select': 'sanwa-obsf-24-110',
  },
  'hybrid-fight-stick': {
    stick: 'sanwa-jlf-tp-8yt-5pin',
    b1: 'qanba-gravity-ks-30-110',
    b2: 'qanba-gravity-ks-30-110',
    b3: 'qanba-gravity-ks-30-110',
    b4: 'qanba-gravity-ks-30-110',
    b5: 'qanba-gravity-ks-30-110',
    b6: 'qanba-gravity-ks-30-110',
    b7: 'qanba-gravity-ks-30-110',
    b8: 'qanba-gravity-ks-30-110',
    start: 'il-psl-l-d44x-187',
    coin: 'il-psl-l-d44x-187',
    select: 'sanwa-obsf-24-110',
    home: 'sanwa-obsf-24-110',
  },
};

function holdCountOf(ev: HarnessEvaluation): number {
  return ev.issues.filter((i) => i.severity === 'blocker' || i.severity === 'unknown').length;
}

function summarizeTerminalClasses(
  reqs: readonly PanelTerminalRequirement[],
  wheelPresent = false,
): string {
  const classes = new Set<string>();
  for (const r of reqs) {
    if (r.role === 'deck-control') {
      if (wheelPresent && /wheel/i.test(r.label)) classes.add('deck-control (wheel)');
      else classes.add(`deck-control (${r.controlKind})`);
    } else if (r.terminalType === '.110-quick-disconnect') classes.add('.110" QD');
    else if (r.terminalType === '.187-quick-disconnect') classes.add('.187" QD');
    else if (r.terminalType === '.250-quick-disconnect') classes.add('.250" QD');
    else if (r.terminalType === '5-pin-jst-ph') classes.add('5-pin JST PH');
    else classes.add('unknown');
  }
  return [...classes].sort().join(', ');
}

function primaryPlayerDesignForCabinet(cabinet: Cabinet): {
  readonly design: Design;
  readonly playerCount: number;
  readonly scopeLabel: string;
  readonly hasWheel: boolean;
} {
  if (cabinet.mount?.source.kind === 'arcade-builders-dock') {
    const firstSlot = required(cabinet.mount.source.slots[0]);
    const enc = sourceOf(cabinet.mount.source, firstSlot);
    return {
      design: enc.source.design,
      playerCount: cabinet.mount.source.slots.length,
      scopeLabel: `${cabinet.mount.source.slots.length} dock slots`,
      hasWheel: false,
    };
  }
  const players = required(cabinet.players);
  const firstStation = required(players.stations[0]);
  let hasWheel = false;
  const parts: Component[] = firstStation.controls.map((ctrl, idx) => {
    let kind: ComponentKind;
    if (ctrl.kind === 'aux') kind = 'auxiliary';
    else if (ctrl.kind === 'wheel') {
      kind = 'trackball';
      hasWheel = true;
    } else kind = ctrl.kind;
    const label = ctrl.label || ctrl.assignment || ctrl.kind;
    return createPart(kind, ctrl.id || `ctrl-${idx + 1}`, 4, 4, label);
  });
  const base = defaultDesign();
  const design: Design = {
    ...base,
    panel: {
      ...base.panel,
      width: players.width ?? base.panel.width,
      depth: players.depth ?? base.panel.depth,
    },
    parts,
  };
  return {
    design,
    playerCount: players.stations.length,
    scopeLabel: `${players.stations.length} station${players.stations.length === 1 ? '' : 's'}`,
    hasWheel,
  };
}

function groupToControlRequests(group: WireGroup, plug: string): ControlMappingRequest[] {
  const requests: ControlMappingRequest[] = [];
  for (const t of group.targets) {
    if (t.optional || (t.kind !== 'signal' && t.kind !== 'ground')) continue;
    const roleText = t.role?.trim();
    const rawAction = roleText !== undefined && roleText.length > 0 ? roleText : t.label;
    const action = /^Coin switch( [12])?$/.test(rawAction) ? 'Coin' : rawAction;
    requests.push({
      targetId: t.id,
      action: t.kind === 'ground' ? '' : action,
      kind: t.kind,
      plug,
    });
  }
  return requests;
}

function assertIsolatedGroundChains(wiring: Wiring, context: string): void {
  const byId = new Map(wiring.links.map((l) => [l.id, l]));
  for (const link of wiring.links) {
    if (!link.via) continue;
    const parent = byId.get(link.via);
    assert.ok(parent, `${context}: missing parent ground link ${link.via}`);
    assert.equal(
      parent.board,
      link.board,
      `${context}: cross-player ground chain detected (${link.board} -> ${parent.board})`,
    );
  }
}

function buildBoardPlacement(
  profile: BoardProfile,
  id: string,
  label: string,
  measured: boolean,
): BoardPlacement {
  const base = boardDraft(profile);
  const isMini = profile === 'brook-gen5-mini' || profile === 'brook-gen5x-mini';
  const isPicoBoard = profile === 'pico-r3' || profile === 'pico-h';
  if (!measured) {
    return {
      ...base,
      id,
      label,
      profile,
      turn: '0',
      x: 4,
      y: 2,
      z: 0.75,
    };
  }
  return {
    ...base,
    id,
    label,
    profile,
    turn: '0',
    x: 4,
    y: 2,
    z: 0.75,
    rise: MM(14),
    drop: MM(isPicoBoard ? 8 : 2.5),
    left: 0,
    right: MM(isMini ? 0 : 2.5),
    rear: MM(isPicoBoard ? 1.5 : 0),
    front: 0,
    postHeight: MM(isPicoBoard ? 9 : 6),
    postWidth: MM(5),
    plug: isMini ? null : MM(20),
    bend: isMini ? null : MM(15),
    lift: MM(12),
    ...(profile === 'brook-gen5-full' ||
    profile === 'brook-gen5x-full' ||
    profile === 'brook-gen5w-full'
      ? { headerRise: MM(10) }
      : {}),
    ...(isMini ? { breakoutRise: MM(18) } : {}),
    ...(profile === 'brook-gen5w-full' ? { accessoryClearance: MM(25) } : {}),
  };
}

function installBoardsInEnclosure(enc: MeasuredEnclosure, boards: BoardPlacement[]): InstalledPlan {
  const existing = enc.measurements.installation;
  return {
    enclosureId: enc.id,
    sourceSha256: enc.source.sha256,
    datumLabel: enc.datumLabel,
    allowance: existing?.allowance ?? 0,
    boards,
    volumes: boards.flatMap((b) => boardVolumes(b)),
    supports: existing?.supports ?? [],
  };
}

function attachDockUsb(
  project: ArtProject,
  p1End: 'bPlug' | 'microPlug',
  p2End: 'bPlug' | 'microPlug',
  slackIn = 4,
): ArtProject {
  const cabinet = required(project.cabinet);
  const wiring = required(project.wiring);
  const { plan } = autoElectronics(cabinet, draftPlan(cabinet, wiring), wiring);
  const p1BoardId = wiring.boards[0]?.id;
  const p2BoardId = wiring.boards[1]?.id;
  for (const [i, l] of plan.leads.entries()) {
    if (l.kind !== 'usb') continue;
    const to = plan.devices.find((d) => d.id === l.to);
    const isP1Enc = to?.kind === 'encoder' && p1BoardId && to.part === 'encoder:' + p1BoardId;
    const isP2Enc = to?.kind === 'encoder' && p2BoardId && to.part === 'encoder:' + p2BoardId;
    l.usb = {
      path: to?.kind === 'hub' ? 'hub' : to?.kind === 'encoder' ? 'detachable' : 'panel',
      fromEnd: 'aPlug',
      toEnd: isP1Enc ? p1End : isP2Enc ? p2End : 'bPlug',
      data: 'data',
      relief: 'both',
    };
    l.fromPort = 'Port ' + (i + 1);
    l.toPort = 'Input';
    l.connector = to?.kind === 'plug' ? 'Neutrik NAUSB-W' : 'USB data cable ' + (i + 1);
    l.slack = slackIn;
    l.cut = 14;
  }
  return { ...project, cabinet: withElectronics(cabinet, plan) };
}

async function auditDockCampaign3(
  legendId: string,
  title: string,
  cabinet: Cabinet,
  panels: WirePanel[],
): Promise<string[]> {
  const mount = required(cabinet.mount);
  if (mount.source.kind !== 'arcade-builders-dock') {
    throw new Error(`${legendId}: expected arcade-builders-dock mount`);
  }
  const dockSource = mount.source;
  const dockPanels = panels.filter((p) => p.id.startsWith('dock:'));
  assert.equal(dockPanels.length, 2, `${legendId}: expected 2 dock panels`);
  const groups = wireGroups(dockPanels);
  assert.equal(groups.length, 2, `${legendId}: expected 2 dock groups`);
  const p1Group = required(groups[0]);
  const p2Group = required(groups[1]);

  const modes: readonly (readonly [string, EncoderProfileId, EncoderProfileId, BoardProfile])[] = [
    ['Matched Brook Gen-5 (P1 + P2)', 'brook-gen5-full', 'brook-gen5-full', 'brook-gen5-full'],
    ['Mixed Brook Gen-5 / GP2040-CE Pico', 'brook-gen5-full', 'gp2040-pico-r3', 'pico-h'],
  ];

  const rows: string[] = [];
  for (const [modeLabel, p1Profile, p2Profile, p2PlacementProfile] of modes) {
    const p1Res = mapControlsToProfile(p1Profile, groupToControlRequests(p1Group, 'P1-J1'), {
      id: `${legendId}-p1`,
      player: 'Player 1',
      plug: 'P1-J1',
      commonGroundChain: true,
    });
    const p2Res = mapControlsToProfile(p2Profile, groupToControlRequests(p2Group, 'P2-J1'), {
      id: `${legendId}-p2`,
      player: 'Player 2',
      plug: 'P2-J1',
      commonGroundChain: true,
    });
    assert.equal(p1Res.held.length, 0, `${legendId} ${modeLabel} P1 holds`);
    assert.equal(p2Res.held.length, 0, `${legendId} ${modeLabel} P2 holds`);
    assert.equal(p1Res.links.length, 21, `${legendId} ${modeLabel} P1 link count`);
    assert.equal(p2Res.links.length, 21, `${legendId} ${modeLabel} P2 link count`);

    const combinedWiring: Wiring = {
      boards: [p1Res.board, p2Res.board],
      links: [...p1Res.links, ...p2Res.links],
    };
    assertIsolatedGroundChains(combinedWiring, `${legendId} ${modeLabel}`);
    assert.deepEqual(
      wiringChecks(combinedWiring, dockPanels).filter((c) => c.level === 'conflict'),
      [],
      `${legendId} ${modeLabel} wiring checks`,
    );

    const project: ArtProject = await validateProject(
      JSON.parse(
        JSON.stringify({
          version: 1,
          design: defaultDesign(),
          cabinet,
          wiring: combinedWiring,
          artwork: emptyArtwork(),
        }),
      ),
    );
    const rec = reconcileWiringById(project, 'in');
    assert.equal(rec.allConsistent, true, `${legendId} ${modeLabel}: ${rec.mismatches.join('; ')}`);
    assert.equal(rec.firmwareModified, false);

    // End-to-end catalog premade-harness + Neutrik NAUSB-W reconciliation, distinct USB-B/Micro-B
    // Budget rows, and simulated P1-first & P2-first removal orders via verifyRemovalOrders.
    const baseDockProject: ArtProject = {
      version: 1,
      design: defaultDesign(),
      cabinet,
      artwork: emptyArtwork(),
    };
    const isMixed = p2Profile === 'gp2040-pico-r3';
    const catalogSelections = [
      {
        groupId: p1Group.id,
        profileId: p1Profile,
        harnessIds: ['brook-fighting-board-cable'] as const,
        usbPassThroughId: 'neutrik-nausb-w-ab',
        playerLabel: 'Player 1',
      },
      {
        groupId: p2Group.id,
        profileId: p2Profile,
        harnessIds: (isMixed ? ['discrete-leads'] : ['brook-fighting-board-cable']) as readonly (
          'discrete-leads' | 'brook-fighting-board-cable'
        )[],
        usbPassThroughId: 'neutrik-nausb-w-ab',
        playerLabel: 'Player 2',
      },
    ];
    const catalogProp = proposeCatalogWiring(baseDockProject, catalogSelections);
    assert.equal(
      catalogProp.holds.length,
      0,
      `${legendId} ${modeLabel} catalog holds: ${catalogProp.holds.join('; ')}`,
    );
    assert.equal(catalogProp.firmwareModified, false);
    assert.equal(catalogProp.nextWiring.boards.length, 2);

    const wiredCatalog: ArtProject = await validateProject(
      JSON.parse(JSON.stringify({ ...baseDockProject, wiring: catalogProp.nextWiring })),
    );
    const catalogRepeat = proposeCatalogWiring(wiredCatalog, catalogSelections);
    assert.equal(catalogRepeat.changedCount, 0, `${legendId} ${modeLabel} catalog idempotency`);

    const catalogRec = reconcileWiringById(wiredCatalog, 'in');
    assert.equal(
      catalogRec.allConsistent,
      true,
      `${legendId} ${modeLabel} catalog reconcile: ${catalogRec.mismatches.join('; ')}`,
    );
    assert.equal(catalogRec.firmwareModified, false);

    const catalogCosts = costItems(wiredCatalog, 'combined');
    const brookHarnessRow = required(
      catalogCosts.find((r) => r.id === 'catalog:harness:brook-fighting-board-cable'),
    );
    const usbBCableRow = required(
      catalogCosts.find((r) => r.id === 'catalog:usb:internal-cable:usb-b'),
    );
    const usbMicroBCableRow = catalogCosts.find(
      (r) => r.id === 'catalog:usb:internal-cable:usb-micro-b',
    );
    assert.ok(usbBCableRow.name.includes('USB-A to USB-B'));
    if (isMixed) {
      assert.equal(brookHarnessRow.quantity, 1);
      assert.equal(usbBCableRow.quantity, 1);
      const microRow = required(usbMicroBCableRow);
      assert.equal(microRow.quantity, 1);
      assert.ok(microRow.name.includes('USB-A to USB Micro-B'));
      const p2BoardId = required(catalogProp.nextWiring.boards[1]).id;
      const p2LeadCount = catalogProp.nextWiring.links.filter((l) => l.board === p2BoardId).length;
      assert.equal(
        required(catalogCosts.find((r) => r.id === 'wiring:ends')).quantity,
        2 * p2LeadCount,
      );
    } else {
      assert.equal(brookHarnessRow.quantity, 2);
      assert.equal(usbBCableRow.quantity, 2);
      assert.equal(usbMicroBCableRow, undefined);
      assert.equal(
        catalogCosts.find((r) => r.id === 'wiring:wire'),
        undefined,
      );
      assert.equal(
        catalogCosts.find((r) => r.id === 'wiring:ends'),
        undefined,
      );
      assert.equal(
        catalogCosts.find((r) => r.id === 'wiring:plugs'),
        undefined,
      );
    }

    // Thread #5: A wired dock with NO Electronics USB plan must fail verifyRemovalOrders.
    const noUsbOrders = verifyRemovalOrders(wiredCatalog);
    assert.equal(
      noUsbOrders.allIsolated,
      false,
      `${legendId} ${modeLabel}: dock without Electronics USB plan must not report allIsolated`,
    );
    assert.ok(
      noUsbOrders.issues.some((m) => /not yet recorded in Electronics/i.test(m)),
      `${legendId} ${modeLabel}: missing Electronics USB plan must report explicit issue`,
    );

    const wiredWithUsb = attachDockUsb(wiredCatalog, 'bPlug', isMixed ? 'microPlug' : 'bPlug', 4);
    const usbRec = reconcileWiringById(wiredWithUsb, 'in');
    assert.equal(
      usbRec.allConsistent,
      true,
      `${legendId} ${modeLabel} USB reconcile: ${usbRec.mismatches.join('; ')}`,
    );
    const orders = verifyRemovalOrders(wiredWithUsb);
    assert.equal(
      orders.allIsolated,
      true,
      `${legendId} ${modeLabel} removal orders: ${orders.issues.join('; ')}`,
    );
    assert.equal(orders.zeroCrossPlayerGround, true);
    assert.deepEqual(orders.issues, []);
    assert.equal(orders.p1First.length, 2);
    assert.equal(orders.p2First.length, 2);
    for (const traced of [...orders.p1First, ...orders.p2First]) {
      assert.ok(traced.encoderId !== null);
      assert.equal(traced.siblingPreserved, true);
      assert.equal(traced.zeroCrossPlayerGround, true);
      assert.deepEqual(traced.issues, []);
      assert.equal(traced.usbDisconnect.hops.length, 3);
      // Thread #13: Only the upstream external cable entering the panel plug is marked unplugHere;
      // the internal plug -> encoder cable stays represented as connected (unplugHere: false).
      const unplugHops = traced.usbDisconnect.hops.filter((h) => h.unplugHere);
      assert.equal(
        unplugHops.length,
        1,
        `${legendId} ${modeLabel}: expected exactly 1 external unplugHere hop`,
      );
      assert.equal(unplugHops[0]?.toDevice, traced.panelName);
      assert.equal(
        traced.usbDisconnect.hops.at(-1)?.unplugHere,
        false,
        `${legendId} ${modeLabel}: internal plug -> encoder cable must stay connected`,
      );
    }

    // Thread #3: Two players sharing the same normalized hub output port must fail isolation.
    const sharedPortProj = structuredClone(wiredWithUsb);
    const sharedPlan = required(sharedPortProj.cabinet?.electronics);
    const plugIds = new Set(sharedPlan.devices.filter((d) => d.kind === 'plug').map((d) => d.id));
    const hubToPlugLeads = sharedPlan.leads.filter((l) => l.kind === 'usb' && plugIds.has(l.to));
    assert.equal(hubToPlugLeads.length, 2);
    required(hubToPlugLeads[0]).fromPort = 'Port 1';
    required(hubToPlugLeads[1]).fromPort = 'port 1';
    const sharedPortOrders = verifyRemovalOrders(sharedPortProj);
    assert.equal(
      sharedPortOrders.allIsolated,
      false,
      `${legendId} ${modeLabel}: shared hub output port must fail verifyRemovalOrders`,
    );
    assert.ok(
      sharedPortOrders.issues.some((m) => /Duplicate USB output/i.test(m)),
      `${legendId} ${modeLabel}: expected normalized duplicate USB output conflict`,
    );
    assert.ok(
      sharedPortOrders.p1First[0]?.usbDisconnect.checks.some((m) =>
        /Duplicate USB output/i.test(m),
      ),
    );
    assert.ok(
      sharedPortOrders.p2First[0]?.usbDisconnect.checks.some((m) =>
        /Duplicate USB output/i.test(m),
      ),
    );

    // Thread #4: Removing ONE control's ground return (while others remain grounded) must fail.
    const partialGndProj = structuredClone(wiredWithUsb);
    const partialWiring = required(partialGndProj.wiring);
    const p1TargetSet = new Set(p1Group.targets.map((t) => t.id));
    const leafP1Ground = required(
      partialWiring.links.find(
        (l) =>
          p1TargetSet.has(l.target) &&
          l.target.endsWith(':ground') &&
          !partialWiring.links.some((other) => other.via === l.id),
      ),
    );
    partialWiring.links = partialWiring.links.filter((l) => l.id !== leafP1Ground.id);
    const partialGndOrders = verifyRemovalOrders(partialGndProj);
    assert.equal(
      partialGndOrders.allIsolated,
      false,
      `${legendId} ${modeLabel}: partial missing ground return must fail verifyRemovalOrders`,
    );
    assert.equal(partialGndOrders.p1First[0]?.siblingPreserved, false);
    assert.ok(
      partialGndOrders.issues.some((m) => /missing valid ground return/i.test(m)),
      `${legendId} ${modeLabel}: expected explicit ungrounded control issue`,
    );

    // Thread #5: Connected-mode removal with unmeasured USB slack must fail verifyRemovalOrders.
    const unmeasuredProj = structuredClone(wiredWithUsb);
    const unmeasCab = required(unmeasuredProj.cabinet);
    const unmeasMount = required(unmeasCab.mount);
    assert.equal(unmeasMount.source.kind, 'arcade-builders-dock');
    const srcDock = unmeasMount.source;
    const connectedSlots = srcDock.slots.map((s) => ({
      ...s,
      cable: 'connected' as const,
    }));
    const connectedDock = {
      ...srcDock,
      slots: connectedSlots,
      ...(srcDock.configurations
        ? {
            configurations: srcDock.configurations.map((cfg) =>
              cfg.id === srcDock.activeConfigurationId ? { ...cfg, slots: connectedSlots } : cfg,
            ),
          }
        : {}),
    };
    unmeasCab.mount = {
      ...unmeasMount,
      source: connectedDock,
      digest: await enclosureDigest(canonicalJson(connectedDock)),
    };
    for (const l of required(unmeasCab.electronics).leads) {
      if (l.kind === 'usb') l.slack = null;
    }
    const unmeasuredOrders = verifyRemovalOrders(unmeasuredProj);
    assert.equal(
      unmeasuredOrders.allIsolated,
      false,
      `${legendId} ${modeLabel}: connected-mode unmeasured USB slack must fail verifyRemovalOrders`,
    );
    assert.equal(unmeasuredOrders.p1First[0]?.usbDisconnect.slackStatus, 'unmeasured');
    assert.ok(unmeasuredOrders.issues.some((m) => /unmeasured/i.test(m)));

    // Both removal orders preserve the surviving player's links byte-identically with zero conflicts.
    const p1Panel = required(dockPanels[0]);
    const p2Panel = required(dockPanels[1]);
    const p1Before = combinedWiring.links.filter((l) => l.target.startsWith(p1Panel.id + ':'));
    const p2Before = combinedWiring.links.filter((l) => l.target.startsWith(p2Panel.id + ':'));

    const wiringWithoutP2: Wiring = {
      boards: [p1Res.board],
      links: combinedWiring.links.filter((l) => l.board !== p2Res.board.id),
    };
    assert.deepEqual(
      wiringWithoutP2.links,
      p1Before,
      `${legendId} ${modeLabel}: removing P2 altered P1`,
    );
    assert.deepEqual(
      wiringChecks(wiringWithoutP2, [p1Panel]).filter((c) => c.level === 'conflict'),
      [],
      `${legendId} ${modeLabel}: P1 conflict after P2 removed`,
    );

    const wiringWithoutP1: Wiring = {
      boards: [p2Res.board],
      links: combinedWiring.links.filter((l) => l.board !== p1Res.board.id),
    };
    assert.deepEqual(
      wiringWithoutP1.links,
      p2Before,
      `${legendId} ${modeLabel}: removing P1 altered P2`,
    );
    assert.deepEqual(
      wiringChecks(wiringWithoutP1, [p2Panel]).filter((c) => c.level === 'conflict'),
      [],
      `${legendId} ${modeLabel}: P2 conflict after P1 removed`,
    );

    // Independent edits on either player leave the sibling's links byte-identical.
    const editedP2Wiring: Wiring = {
      boards: combinedWiring.boards,
      links: combinedWiring.links.map((l, idx) =>
        l.board === p2Res.board.id && idx === p1Res.links.length
          ? { ...l, tag: `${l.tag}-EDITED`, action: 'Edited P2 Action' }
          : l,
      ),
    };
    assert.deepEqual(
      editedP2Wiring.links.filter((l) => l.board === p1Res.board.id),
      p1Before,
      `${legendId} ${modeLabel}: editing P2 altered P1`,
    );
    const editedP1Wiring: Wiring = {
      boards: combinedWiring.boards,
      links: combinedWiring.links.map((l, idx) =>
        l.board === p1Res.board.id && idx === 0
          ? { ...l, tag: `${l.tag}-EDITED`, action: 'Edited P1 Action' }
          : l,
      ),
    };
    assert.deepEqual(
      editedP1Wiring.links.filter((l) => l.board === p2Res.board.id),
      p2Before,
      `${legendId} ${modeLabel}: editing P1 altered P2`,
    );
    assert.deepEqual(
      wiringChecks(editedP2Wiring, dockPanels).filter((c) => c.level === 'conflict'),
      [],
      `${legendId} ${modeLabel}: P2 edit introduced conflict`,
    );
    assert.deepEqual(
      wiringChecks(editedP1Wiring, dockPanels).filter((c) => c.level === 'conflict'),
      [],
      `${legendId} ${modeLabel}: P1 edit introduced conflict`,
    );

    // On the mixed pairing, preview swapping P2 Pico -> Brook Gen-5 and verify P1 is untouched.
    if (p2Profile === 'gp2040-pico-r3') {
      const swapPreview = previewEncoderProfileSwap(
        combinedWiring,
        dockPanels,
        p2Res.board.id,
        'brook-gen5-full',
        { targetPlatform: 'ps5' },
      );
      assert.equal(swapPreview.siblingIdsUntouched.length, p1Before.length);
      assert.equal(swapPreview.firmwareModified, false);
      assert.equal(swapPreview.conflicts.length, 0);
    }

    // Independent per-slot 3D board placements on the dock's two enclosures.
    const dockSlots = dockSource.slots;
    assert.equal(dockSlots.length, 2, `${legendId}: expected 2 dock slots`);
    const slot0 = required(dockSlots[0]);
    const slot1 = required(dockSlots[1]);
    const enc0 = sourceOf(dockSource, slot0);
    const enc1 = sourceOf(dockSource, slot1);
    const board0 = buildBoardPlacement('brook-gen5-full', `${legendId}-pcb-p1`, 'P1 Gen-5', true);
    const board1 = buildBoardPlacement(
      p2PlacementProfile,
      `${legendId}-pcb-p2`,
      p2PlacementProfile === 'pico-h' ? 'P2 Pico H' : 'P2 Gen-5',
      true,
    );
    const schedule = boardScheduleRows([board0, board1], (v) =>
      v === null ? 'Unknown' : `${(v * 25.4).toFixed(2)} mm`,
    );
    assert.equal(schedule.coordinates.length, 2);
    assert.equal(schedule.clearances.length, 2);
    assert.ok(
      required(schedule.coordinates[0])[3]?.includes('(approx. centerline — unverified)'),
      `${legendId}: brook-gen5-full USB-B centerline must be marked approx. unverified`,
    );
    assert.equal(
      required(schedule.clearances[0]).length,
      7,
      `${legendId}: clearance schedule must include header/breakout/accessory column`,
    );

    const review0 = analyzeBoardPlacement(board0, enc0, {
      installation: installBoardsInEnclosure(enc0, [board0]),
    });
    const review1 = analyzeBoardPlacement(board1, enc1, {
      installation: installBoardsInEnclosure(enc1, [board1]),
    });
    assert.equal(review0.qualification, 'not-qualified');
    assert.equal(review1.qualification, 'not-qualified');
    assert.equal(review0.mounting.fastenerSizeInferred, false);
    assert.equal(review0.mounting.boreIn, null);
    assert.ok(
      review0.volumeIds.every((id) => !review1.volumeIds.includes(id)),
      `${legendId}: P1 and P2 volume IDs must remain disjoint`,
    );

    // Fight -> Twin-stick -> Fight swap preservation via checkSwapBoardPlacements.
    let dock = await ensureConfigurations(dockSource, 'Fighting', 'fight');
    const fightConfigId = required(dock.activeConfigurationId);
    const slotPairs: readonly (readonly [string, BoardPlacement])[] = [
      [required(dock.slots[0]).id, board0],
      [required(dock.slots[1]).id, board1],
    ];
    for (const [slotId, board] of slotPairs) {
      const slot = required(dock.slots.find((s) => s.id === slotId));
      const enc = sourceOf(dock, slot);
      const updated = await validateMeasuredEnclosure({
        ...enc,
        measurements: {
          ...enc.measurements,
          installation: installBoardsInEnclosure(enc, [board]),
        },
      });
      dock = await bindSlot(dock, await pinEnclosure(updated), slot.id);
    }
    const added = await addDockConfiguration(dock, { kind: 'twin-stick', label: 'Twin sticks' });
    dock = added.dock;
    const fightProject: ArtProject = {
      version: 1,
      design: defaultDesign(),
      artwork: emptyArtwork(),
      cabinet: {
        ...cabinet,
        mount: { ...mount, source: dock, digest: await enclosureDigest(canonicalJson(dock)) },
      },
    };
    const toTwin = await switchProjectConfiguration(fightProject, added.configuration.id);
    assert.equal(toTwin.ok, true, `${legendId} ${modeLabel}: Fight -> Twin-stick failed`);
    const backToFight = await switchProjectConfiguration(toTwin.project, fightConfigId);
    assert.equal(backToFight.ok, true, `${legendId} ${modeLabel}: Twin-stick -> Fight failed`);
    const swapCheck = checkSwapBoardPlacements(fightProject, backToFight.project);
    assert.equal(
      swapCheck.preserved,
      true,
      `${legendId} ${modeLabel}: swap mismatch ${swapCheck.mismatches.join('; ')}`,
    );
    assert.deepEqual(swapCheck.mismatches, []);

    // 500%-zoom rounded Twin dock geometry check: four 0.5 in side rounds preserve both sticks,
    // Brook/Pico wiring reconciliation, and 3D board placements with finite tessellated curves.
    let geometryCheckNote = 'Standard dock geometry';
    if (legendId === 'dock') {
      const baseCabinet = required(fightProject.cabinet);
      const baseGeo = required(cabinetGeometry(baseCabinet));
      let roundedSide = baseGeo.side;
      for (const idx of [5, 4, 3, 2]) roundedSide = cutCorner(roundedSide, idx, 'round', 0.5);
      const roundedCabinet = geometryChange(baseCabinet, { ...baseGeo, side: roundedSide });
      const cornerInsp = inspectCorners(roundedCabinet);
      assert.equal(cornerInsp.matched, true, `dock ${modeLabel}: rounded corners must match`);
      assert.deepEqual(
        cornerInsp.activeCorners.map((c) => c.code),
        ['GC4', 'GC5', 'GC6', 'GC7'],
        `dock ${modeLabel}: expected 4 active rounded corners GC4..GC7`,
      );
      const solids = outlineSolids(roundedCabinet);
      assert.ok(solids.side && solids.side.length > 20, `dock ${modeLabel}: curved side outline`);
      assert.ok(
        solids.side.every((pt) => Number.isFinite(pt.y) && Number.isFinite(pt.z)),
        `dock ${modeLabel}: non-finite side outline vertex`,
      );
      assert.ok(solids.sideExtents !== null, `dock ${modeLabel}: side extents missing`);
      const roundedMount = required(roundedCabinet.mount);
      assert.equal(roundedMount.source.kind, 'arcade-builders-dock');
      assert.deepEqual(
        roundedMount.source.slots.map((s) => s.digest),
        dock.slots.map((s) => s.digest),
        `dock ${modeLabel}: rounding altered dock slot digests`,
      );
      const roundedProject: ArtProject = await validateProject(
        JSON.parse(
          JSON.stringify({
            version: 1,
            design: defaultDesign(),
            cabinet: roundedCabinet,
            wiring: combinedWiring,
            artwork: emptyArtwork(),
          }),
        ),
      );
      const roundedRec = reconcileWiringById(roundedProject, 'in');
      assert.equal(
        roundedRec.allConsistent,
        true,
        `dock ${modeLabel} rounded: ${roundedRec.mismatches.join('; ')}`,
      );
      const roundedPlacementCheck = checkSwapBoardPlacements(fightProject, roundedProject);
      assert.equal(roundedPlacementCheck.preserved, true, `dock ${modeLabel}: rounded board drift`);
      geometryCheckNote = `4× 0.5" rounds (GC4–GC7, ${solids.side.length} pts @ 500% tol.)`;
    }

    rows.push(
      '| ' +
        [
          `${title} (\`${legendId}\`)`,
          modeLabel,
          `${p1Res.links.length} + ${p2Res.links.length} (isolated)`,
          isMixed
            ? 'Independent edits, simulated P1/P2 removal orders & distinct `usb-b`/`usb-micro-b` budget'
            : 'Independent edits, simulated P1/P2 removal orders & single-counted premade harness',
          `${review0.volumeIds.length} + ${review1.volumeIds.length} volumes`,
          `Preserved (0 mismatches) · ${geometryCheckNote}`,
        ].join(' | ') +
        ' |',
    );
  }
  return rows;
}

async function auditStationDeck(
  legendId: string,
  title: string,
  cabinet: Cabinet,
  panels: WirePanel[],
  expectedStations: number,
): Promise<string> {
  const playerPanel = required(panels.find((p) => p.id.startsWith('players:')));
  const stationGroups = wireGroups([playerPanel]);
  assert.equal(stationGroups.length, expectedStations, `${legendId}: station count`);

  const boards: Wiring['boards'] = [];
  const links: Link[] = [];
  for (let i = 0; i < stationGroups.length; i++) {
    const group = required(stationGroups[i]);
    const prefix = `P${i + 1}`;
    const res = mapControlsToProfile(
      'brook-gen5-full',
      groupToControlRequests(group, `${prefix}-J1`),
      {
        id: `${legendId}-p${i + 1}`,
        player: `Player ${i + 1}`,
        plug: `${prefix}-J1`,
        commonGroundChain: true,
      },
    );
    assert.equal(res.held.length, 0, `${legendId} ${prefix} holds`);
    boards.push(res.board);
    links.push(...res.links);
  }

  const wiring: Wiring = { boards, links };
  assertIsolatedGroundChains(wiring, legendId);
  assert.deepEqual(
    wiringChecks(wiring, [playerPanel]).filter((c) => c.level === 'conflict'),
    [],
    `${legendId}: station wiring checks`,
  );

  const project: ArtProject = await validateProject(
    JSON.parse(
      JSON.stringify({
        version: 1,
        design: defaultDesign(),
        cabinet,
        wiring,
        artwork: emptyArtwork(),
      }),
    ),
  );
  const rec = reconcileWiringById(project, 'in');
  assert.equal(rec.allConsistent, true, `${legendId}: ${rec.mismatches.join('; ')}`);
  assert.equal(rec.firmwareModified, false);

  // Thread #2: Shared player-deck WirePanel must resolve each WireGroup.id to its own encoder,
  // targets, and sibling isolation checks (never mixing Station 1 into Station 2/3/4).
  for (let i = 0; i < stationGroups.length; i++) {
    const group = required(stationGroups[i]);
    const expectedBoard = required(boards[i]);
    const tr = traceRemovableModule(project, group.id);
    assert.equal(tr.encoderId, expectedBoard.id, `${legendId} station ${i + 1} encoder trace`);
    assert.equal(tr.panelName, group.name);
    assert.ok(tr.allTraces.length > 0);
    assert.ok(
      tr.allTraces.every((c) => c.boardId === expectedBoard.id),
      `${legendId} station ${i + 1} must trace only its own controls`,
    );
    assert.ok(tr.siblingIsolation.length >= expectedStations - 1);
    assert.equal(tr.zeroCrossPlayerGround, true);
    assert.equal(
      tr.siblingPreserved,
      true,
      `${legendId} station ${i + 1}: ${tr.issues.join('; ')}`,
    );
  }

  // Cross-station ground chain on the same shared WirePanel must be caught for Station 2.
  const crossProj = structuredClone(project);
  const crossWiring = required(crossProj.wiring);
  const s1Targets = new Set(required(stationGroups[0]).targets.map((t) => t.id));
  const s2Targets = new Set(required(stationGroups[1]).targets.map((t) => t.id));
  const s1Gnd = required(
    crossWiring.links.find((l) => s1Targets.has(l.target) && l.target.endsWith(':ground')),
  );
  const s2Gnd = required(
    crossWiring.links.find((l) => s2Targets.has(l.target) && l.target.endsWith(':ground')),
  );
  crossWiring.links = crossWiring.links.map((l) =>
    l.id === s2Gnd.id ? { ...l, pin: '', via: s1Gnd.id } : l,
  );
  const crossTrace = traceRemovableModule(crossProj, required(stationGroups[1]).id);
  assert.equal(crossTrace.encoderId, required(boards[1]).id);
  assert.equal(crossTrace.zeroCrossPlayerGround, false);
  assert.equal(crossTrace.siblingPreserved, false);
  assert.ok(
    crossTrace.siblingIsolation.some(
      (s) => s.siblingSlotId === required(stationGroups[0]).id && s.sharesGroundChain,
    ),
    `${legendId}: cross-station ground on shared deck must flag Station 1 sibling`,
  );

  const { design, playerCount } = primaryPlayerDesignForCabinet(cabinet);
  const reqs = derivePanelTerminalRequirements(design);
  const crossCheck = evaluateHarnessCombination('brook-gen5-full', reqs, ['discrete-leads'], {
    panelWidthIn: design.panel.width,
    panelDepthIn: design.panel.depth,
    playerCount,
    combinedCrossPlayerGround: true,
  });
  assert.equal(crossCheck.status, 'incompatible');
  assert.ok(
    crossCheck.issues.some(
      (i) => i.severity === 'blocker' && i.code === 'CROSS_PLAYER_GROUND_FORBIDDEN',
    ),
    `${legendId}: cross-player ground must be blocked`,
  );

  const coinPanels = panels.filter((p) => p.id.startsWith('parts:'));
  const note =
    legendId === 'pedestal'
      ? 'Freestanding display target outside body; 2 isolated stations.'
      : `4 isolated stations; ${coinPanels.length} separate front coin-door panel kept independent.`;

  return (
    '| ' +
    [
      `${title} (\`${legendId}\`)`,
      String(expectedStations),
      String(boards.length),
      `${links.length} leads (0 cross-player chains)`,
      'Blocked (`CROSS_PLAYER_GROUND_FORBIDDEN`)',
      note,
    ].join(' | ') +
    ' |'
  );
}

function runNegativeBoundaryMatrix(sampleEnclosure: MeasuredEnclosure): string[] {
  const rows: string[] = [];
  const makePart = (kind: ComponentKind, id: string, label: string, variantId: string) => ({
    ...createPart(kind, id, 4, 4, label),
    catalogVariantId: variantId,
  });
  const base = defaultDesign();
  const mkDesign = (parts: Component[]): Design => ({
    ...base,
    version: 12,
    parts,
    groups: [],
  });

  // 1. .110" vs .187" mismatch blocked in both directions.
  const usaDesign = mkDesign([
    makePart('stick', 'stick', 'IL Eurojoystick 2', 'il-eurojoystick-2-d44x-187'),
    makePart('button', 'b1', 'IL PSL-L', 'il-psl-l-d44x-187'),
  ]);
  const jpDesign = mkDesign([
    makePart('stick', 'stick', 'Sanwa JLF', 'sanwa-jlf-tp-8yt-5pin'),
    makePart('button', 'b1', 'Sanwa OBSF-30', 'sanwa-obsf-30-110'),
  ]);
  const jpReqs = derivePanelTerminalRequirements(jpDesign);
  const usaReqs = derivePanelTerminalRequirements(usaDesign);

  const ev110On187 = evaluateHarnessCombination('brook-gen5-full', usaReqs, [
    'brook-fighting-board-cable',
  ]);
  const ev187On110 = evaluateHarnessCombination('brook-gen5-full', jpReqs, ['fa-usa-wire-bundle']);
  assert.equal(ev110On187.status, 'incompatible');
  assert.ok(
    ev110On187.issues.some((i) => i.severity === 'blocker' && i.code === 'TERMINAL_SIZE_MISMATCH'),
  );
  assert.equal(ev187On110.status, 'incompatible');
  assert.ok(
    ev187On110.issues.some((i) => i.severity === 'blocker' && i.code === 'TERMINAL_SIZE_MISMATCH'),
  );
  rows.push(
    '| `.110"` vs `.187"` terminal mismatch | `brook-fighting-board-cable` on `.187"` & `fa-usa-wire-bundle` on `.110"` | `incompatible` | `TERMINAL_SIZE_MISMATCH` blocker in both directions (no silent conversion). |',
  );

  // 2. .250" Cherry D44X (D449-V3AA) blocked on both .110" and .187" harnesses; accepted via discrete leads once route verified.
  const d44x250Design = mkDesign([
    makePart('stick', 'stick', 'IL Lever', 'il-eurojoystick-2-d44x-187'),
    makePart('button', 'b1', 'Cherry D449-V3AA', 'cherry-d44x-250'),
  ]);
  const d44xReqs = derivePanelTerminalRequirements(d44x250Design);
  const ev250On110 = evaluateHarnessCombination('brook-gen5-full', d44xReqs, [
    'brook-fighting-board-cable',
  ]);
  const ev250On187 = evaluateHarnessCombination('brook-gen5-full', d44xReqs, [
    'fa-usa-wire-bundle',
  ]);
  const ev250Unverified = evaluateHarnessCombination(
    'brook-gen5-full',
    d44xReqs,
    ['discrete-leads'],
    {
      panelWidthIn: 14,
      groundChainLengthIn: 24,
    },
  );
  const ev250Discrete = evaluateHarnessCombination(
    'brook-gen5-full',
    d44xReqs,
    ['discrete-leads'],
    {
      panelWidthIn: 14,
      groundChainLengthIn: 24,
      groundReachVerified: true,
    },
  );
  assert.equal(ev250On110.status, 'incompatible');
  assert.equal(ev250On187.status, 'incompatible');
  assert.ok(
    ev250On187.issues.some(
      (i) =>
        i.severity === 'blocker' &&
        i.code === 'TERMINAL_SIZE_MISMATCH' &&
        i.affectedPartIds.includes('b1'),
    ),
  );
  assert.equal(ev250Unverified.status, 'review-required');
  assert.equal(ev250Discrete.status, 'compatible');
  rows.push(
    '| `.250"` Cherry D44X (`D449-V3AA`) | `cherry-d44x-250` on `.110"` & `.187"` harnesses | `incompatible` | `TERMINAL_SIZE_MISMATCH` blocker on both; `compatible` with `discrete-leads` + verified reach. |',
  );

  // 3. Lever-only adapter rejected on .187" pushbuttons.
  const evAdapterBtn = evaluateHarnessCombination('brook-gen5-full', usaReqs, [
    'brook-fighting-board-cable',
    'fa-187-to-5pin-lever-adapter',
  ]);
  assert.equal(evAdapterBtn.status, 'incompatible');
  assert.ok(
    evAdapterBtn.issues.some(
      (i) => i.severity === 'blocker' && i.code === 'LEVER_ADAPTER_BUTTON_REJECTED',
    ),
  );
  assert.deepEqual(required(evAdapterBtn.adapterChecks[0]).allowedRoles, ['lever-direction']);
  rows.push(
    '| Lever-only adapter on pushbuttons | `fa-187-to-5pin-lever-adapter` with `.187"` button | `incompatible` | `LEVER_ADAPTER_BUTTON_REJECTED` blocker; adapter restricted to `lever-direction`. |',
  );

  // 4. brook-gen5-mini breakout hold (harness + pinout + placement).
  const miniHarness = evaluateHarnessCombination('brook-gen5-mini', jpReqs, [
    'brook-fighting-board-cable',
  ]);
  const miniInspect = inspectEncoderTerminals('brook-gen5-mini', 'front');
  const miniPlacement = analyzeBoardPlacement(
    buildBoardPlacement('brook-gen5-mini', 'audit-mini', 'Gen-5 Mini', false),
    sampleEnclosure,
  );
  assert.equal(miniHarness.status, 'incompatible');
  assert.ok(
    miniHarness.issues.some((i) => i.severity === 'blocker' && i.code === 'MINI_BREAKOUT_REQUIRED'),
  );
  assert.equal(miniInspect.hasVerifiedPinout, false);
  assert.equal(miniInspect.autoAssignableCount, 0);
  assert.equal(miniPlacement.status, 'unmeasured');
  assert.equal(miniPlacement.mounting.centers.length, 0);
  assert.ok(miniPlacement.uncheckedDimensions.some((u) => u.includes('breakoutRise')));
  rows.push(
    '| `brook-gen5-mini` breakout hold | 20-pin cable + pinout + 3D placement | `incompatible` / `unmeasured` | `MINI_BREAKOUT_REQUIRED` blocker; 0 auto pins; 0 mounting centers; `breakoutRise` unchecked. |',
  );

  // 5. brook-gen5x-full unverified pinout hold (electrical + terminal + PS4 exclusion + no gen-5-layout.png inheritance).
  const gen5xHarness = evaluateHarnessCombination(
    'brook-gen5x-full',
    jpReqs,
    ['brook-fighting-board-cable'],
    { groundReachVerified: true },
  );
  const gen5xPs4 = checkPlatformCompatibility('brook-gen5x-full', 'ps4');
  const gen5xInspect = inspectEncoderTerminals('brook-gen5x-full', 'front');
  const gen5xMount = mountingCentersWithUnits(
    buildBoardPlacement('brook-gen5x-full', 'audit-5x', 'Gen-5X', false),
  );
  assert.equal(gen5xHarness.status, 'review-required');
  assert.ok(
    gen5xHarness.issues.some(
      (i) => i.severity === 'unknown' && i.code === 'UNVERIFIED_ENCODER_PINOUT',
    ),
  );
  assert.equal(gen5xPs4.compatible, false);
  assert.equal(gen5xPs4.verdict, 'unsupported');
  assert.equal(gen5xPs4.documentationClaim, 'excluded-by-vendor');
  assert.equal(gen5xInspect.hasVerifiedPinout, false);
  assert.equal(gen5xInspect.autoAssignableCount, 0);
  assert.equal(gen5xMount.centers.length, 0);
  assert.equal(gen5xMount.layoutSource, null);
  rows.push(
    '| `brook-gen5x-full` pinout & PS4 hold | 20-pin harness + PS4 check + pinout + centers | `review-required` / `unsupported` | `UNVERIFIED_ENCODER_PINOUT`, PS4 `excluded-by-vendor`, 0 auto pins, 0 centers (`gen-5-layout.png` never inherited). |',
  );

  // 6. brook-gen5w-full unverified pinout + screw-terminal + battery conflict + PS4 exclusion + unverified-location accessoryClearance.
  const gen5w20Pin = evaluateHarnessCombination(
    'brook-gen5w-full',
    jpReqs,
    ['brook-fighting-board-cable'],
    { groundReachVerified: true },
  );
  const gen5wUsa = evaluateHarnessCombination('brook-gen5w-full', usaReqs, ['fa-usa-wire-bundle']);
  const gen5wPs5 = checkPlatformCompatibility('brook-gen5w-full', 'ps5');
  const gen5wPs4 = checkPlatformCompatibility('brook-gen5w-full', 'ps4');
  const gen5wPlacement = analyzeBoardPlacement(
    buildBoardPlacement('brook-gen5w-full', 'audit-5w', 'Gen-5W', true),
    sampleEnclosure,
  );
  assert.equal(gen5w20Pin.status, 'review-required');
  assert.ok(
    gen5w20Pin.issues.some(
      (i) => i.severity === 'unknown' && i.code === 'UNVERIFIED_ENCODER_PINOUT',
    ),
  );
  assert.equal(gen5wUsa.status, 'review-required');
  assert.ok(
    gen5wUsa.issues.some(
      (i) => i.severity === 'unknown' && i.code === 'UNVERIFIED_SCREW_TERMINALS',
    ),
  );
  assert.ok(gen5wPs5.conflicts.length >= 1);
  assert.equal(gen5wPs4.compatible, false);
  assert.equal(gen5wPlacement.status, 'unmeasured');
  assert.equal(gen5wPlacement.envelopes.accessoryEnvelope?.status, 'unmeasured');
  assert.equal(gen5wPlacement.envelopes.accessoryEnvelope?.boundsIn, null);
  rows.push(
    '| `brook-gen5w-full` pinout, screw & battery hold | 20-pin & USA bundle, PS5/PS4 & 3D placement | `review-required` / `unsupported` | `UNVERIFIED_ENCODER_PINOUT` + `UNVERIFIED_SCREW_TERMINALS`, battery conflict, PS4 excluded, `accessoryEnvelope.boundsIn: null`. |',
  );

  // 7. 24-button signal input capacity block on Brook full-size (19 max) vs Pico R3 (26 max).
  const buttons24Design = mkDesign(
    Array.from({ length: 24 }, (_, idx) =>
      makePart('button', `btn-${idx + 1}`, `Button ${idx + 1}`, 'sanwa-obsf-30-110'),
    ),
  );
  const buttons24Reqs = derivePanelTerminalRequirements(buttons24Design);
  const ev24Brook = evaluateHarnessCombination(
    'brook-gen5-full',
    buttons24Reqs,
    ['brook-fighting-board-cable', 'discrete-leads'],
    { groundReachVerified: true },
  );
  const ev24Pico = evaluateHarnessCombination('gp2040-pico-r3', buttons24Reqs, ['discrete-leads'], {
    groundReachVerified: true,
  });
  assert.equal(ev24Brook.status, 'incompatible');
  const capIssue = required(
    ev24Brook.issues.find((i) => i.severity === 'blocker' && i.code === 'EXCEEDS_ENCODER_INPUTS'),
  );
  assert.equal(capIssue.affectedPartIds.length, 5);
  assert.equal(ev24Pico.status, 'compatible');
  rows.push(
    '| 24-button input capacity block | 24× `.110"` buttons on `brook-gen5-full` (19 max) vs `gp2040-pico-r3` (26 max) | `incompatible` / `compatible` | `EXCEEDS_ENCODER_INPUTS` blocks 5 overflow buttons on Brook even with `discrete-leads`; passes on Pico R3. |',
  );

  // 8. Unmeasured ground chain hold (omitted, null, and unverified raw length vs short vs verified).
  const evReachOmitted = evaluateHarnessCombination('brook-gen5-full', jpReqs, [
    'brook-fighting-board-cable',
  ]);
  const evReachNull = evaluateHarnessCombination(
    'brook-gen5-full',
    jpReqs,
    ['brook-fighting-board-cable'],
    { groundChainLengthIn: null },
  );
  const evReachRawOnly = evaluateHarnessCombination(
    'brook-gen5-full',
    jpReqs,
    ['brook-fighting-board-cable'],
    { panelWidthIn: 14, groundChainLengthIn: 24 },
  );
  const evReachShort = evaluateHarnessCombination(
    'brook-gen5-full',
    jpReqs,
    ['brook-fighting-board-cable'],
    { panelWidthIn: 14, groundChainLengthIn: 6 },
  );
  const evReachVerified = evaluateHarnessCombination(
    'brook-gen5-full',
    jpReqs,
    ['brook-fighting-board-cable'],
    { panelWidthIn: 14, groundChainLengthIn: 24, groundReachVerified: true },
  );
  assert.equal(evReachOmitted.status, 'review-required');
  assert.equal(evReachOmitted.returnCheck.reachStatus, 'unmeasured-length');
  assert.equal(evReachNull.status, 'review-required');
  assert.equal(evReachNull.returnCheck.reachStatus, 'unmeasured-length');
  assert.equal(evReachRawOnly.status, 'review-required');
  assert.equal(evReachRawOnly.returnCheck.reachStatus, 'unmeasured-length');
  assert.ok(
    evReachRawOnly.issues.some(
      (i) => i.severity === 'unknown' && i.code === 'UNKNOWN_HARNESS_LENGTH',
    ),
  );
  assert.equal(evReachShort.status, 'incompatible');
  assert.equal(evReachShort.returnCheck.reachStatus, 'insufficient');
  assert.ok(
    evReachShort.issues.some(
      (i) => i.severity === 'blocker' && i.code === 'INSUFFICIENT_GROUND_REACH',
    ),
  );
  assert.equal(evReachVerified.status, 'compatible');
  assert.equal(evReachVerified.returnCheck.reachStatus, 'verified');
  rows.push(
    '| Unmeasured ground chain hold | Omitted / `null` / raw `24 in` vs short `6 in` vs `groundReachVerified: true` | `review-required` / `incompatible` / `compatible` | `UNKNOWN_HARNESS_LENGTH` until route verified; `INSUFFICIENT_GROUND_REACH` on short chain. |',
  );

  // 9. Bare Raspberry Pi Pico R3 solder-pads-only requirement (distinct from factory-headered Pico H).
  const picoProfile = required(getEncoderProfile('gp2040-pico-r3'));
  const picoConnector = required(picoProfile.connectors[0]);
  assert.equal(picoProfile.breakoutOrSolderingRequired, true);
  assert.equal(picoConnector.kind, 'solder-pad');
  assert.equal(picoConnector.installed, 'solder-pads-only');
  rows.push(
    '| Bare Pico R3 solder-pads-only | `getEncoderProfile("gp2040-pico-r3")` connector inventory | `solder-pads-only` | `breakoutOrSolderingRequired: true`; unpopulated 2×20 header pads require soldering or breakout (distinct from Pico H). |',
  );

  // 10. Neutrik NAUSB-W internal cable matches encoder USB port (USB-B vs USB Micro-B vs unverified).
  const neutrikBrook = evaluateHarnessCombination(
    'brook-gen5-full',
    jpReqs,
    ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
    { groundReachVerified: true },
  );
  const neutrikPico = evaluateHarnessCombination(
    'gp2040-pico-r3',
    jpReqs,
    ['discrete-leads', 'neutrik-nausb-w-ab'],
    { groundReachVerified: true },
  );
  const neutrikMini = evaluateHarnessCombination(
    'brook-gen5-mini',
    jpReqs,
    ['discrete-leads', 'neutrik-nausb-w-ab'],
    { groundReachVerified: true },
  );
  const brookCableLine = required(
    neutrikBrook.budgetLines.find((l) => l.key === 'usb:internal-cable:usb-b'),
  );
  const picoCableLine = required(
    neutrikPico.budgetLines.find((l) => l.key === 'usb:internal-cable:usb-micro-b'),
  );
  const miniCableLine = required(
    neutrikMini.budgetLines.find((l) => l.key === 'usb:internal-cable:unknown'),
  );
  assert.ok(brookCableLine.label.includes('USB-A to USB-B'));
  assert.ok(picoCableLine.label.includes('USB-A to USB Micro-B'));
  assert.ok(miniCableLine.label.includes('unverified'));
  assert.ok(
    neutrikMini.issues.some(
      (i) => i.severity === 'unknown' && i.code === 'UNVERIFIED_ENCODER_USB_PORT',
    ),
  );
  rows.push(
    '| Neutrik NAUSB-W USB-B vs Micro-B | `neutrik-nausb-w-ab` on Brook full, Pico R3 & Gen-5 Mini | `USB-B` / `USB Micro-B` / `unverified` | Distinct `usb:internal-cable:usb-b` / `usb-micro-b` / `unknown` keys match encoder `usbPortType`; Mini emits `UNVERIFIED_ENCODER_USB_PORT`. |',
  );

  // 11. Unverified physical installation + DXF zero-leak check.
  const unmeasuredGen5 = buildBoardPlacement(
    'brook-gen5-full',
    'audit-unmeas',
    'Unmeasured Gen-5',
    false,
  );
  const unmeasuredReview = analyzeBoardPlacement(unmeasuredGen5, sampleEnclosure);
  assert.equal(unmeasuredReview.status, 'unmeasured');
  assert.equal(unmeasuredReview.qualification, 'not-qualified');
  assert.equal(unmeasuredReview.mounting.fastenerSizeInferred, false);
  assert.equal(unmeasuredReview.mounting.boreIn, null);
  assert.equal(unmeasuredReview.mounting.centers.length, 4);

  const dxf = buildDxfPackage(sampleEnclosure.source.design, 'mm');
  const allOps = dxf.schedule.files.flatMap((f) => f.operations);
  assert.equal(
    allOps.some(
      (op) => op.label.toLowerCase().includes('brook') || op.label.includes('audit-unmeas'),
    ),
    false,
  );
  const circles = allOps.filter((op) => op.geometry.kind === 'CIRCLE');
  assert.equal(
    circles.length,
    sampleEnclosure.source.design.parts.filter((p) => p.hole !== null).length,
  );
  rows.push(
    '| Unverified install & DXF zero-leak | Unmeasured `brook-gen5-full` + `buildDxfPackage` | `unmeasured` / `not-qualified` | `boreIn: null`, `fastenerSizeInferred: false`, and 0 Brook PCB holes leaked into DXF output. |',
  );

  // 12. Cross-player shared ground forbidden + single-counted budget lines check.
  const crossGround = evaluateHarnessCombination(
    'brook-gen5-full',
    jpReqs,
    ['brook-fighting-board-cable'],
    { playerCount: 2, combinedCrossPlayerGround: true },
  );
  assert.equal(crossGround.status, 'incompatible');
  assert.ok(
    crossGround.issues.some(
      (i) => i.severity === 'blocker' && i.code === 'CROSS_PLAYER_GROUND_FORBIDDEN',
    ),
  );
  const singleCounted = harnessBudgetItems(neutrikBrook);
  const keys = singleCounted.map((line) => line.key);
  assert.equal(new Set(keys).size, keys.length);
  rows.push(
    '| Cross-player shared ground | 2-player `combinedCrossPlayerGround: true` | `incompatible` | `CROSS_PLAYER_GROUND_FORBIDDEN` blocker; budget keys unique and single-counted. |',
  );

  return rows;
}

export async function auditWiringII() {
  assert.equal(legends.length, 51);
  for (const id of Object.keys(AUTO_WIRING_I_BASELINE)) {
    assert.ok(
      legends.some((l) => l.id === id),
      'Unknown baseline preset ID: ' + id,
    );
  }
  const baselineTotal = Object.values(AUTO_WIRING_I_BASELINE).reduce((a, b) => a + b, 0);
  assert.equal(baselineTotal, 86);

  const presetRows: string[] = [
    '| Preset | Baseline holds (I) | Remaining holds (II) | Drift | Held wires | External markers | Categories |',
    '|---|---:|---:|---|---:|---:|---|',
  ];
  const galleryHarnessRows: string[] = [
    '| Preset | Scope | Controls | Terminal classes | Top recommendation (`brook-gen5-full`) | Status | Holds |',
    '|---|---|---:|---|---|---|---:|',
  ];
  const dockMatrixRows: string[] = [
    '| Dock preset | Pairing | Mapped leads | Edits & removal orders (P1 / P2) | 3D placements | Swap & 500% rounded geometry |',
    '|---|---|---|---|---|---|',
  ];
  const specialDeckRows: string[] = [
    '| Preset | Stations | Encoders | Mapped station leads | Cross-player ground | Notes |',
    '|---|---:|---:|---|---|---|',
  ];

  const allDetails = [];
  let totalWires = 0;
  let totalRemainingHolds = 0;
  let remainingPresetCount = 0;
  const dockIds: string[] = [];
  let sampleEnclosure: MeasuredEnclosure | undefined;

  for (const legend of legends) {
    const cabinet = await buildLegend(legend);
    const panels = cabinetPanels(cabinet);
    const groups = wireGroups(panels);
    const boards = groups.map(() => gpEncoder());
    const choices = groups.map((g, i) => ({
      group: g.id,
      board: required(boards[i]).id,
      prefix: 'P' + (i + 1),
      chain: true,
    }));
    const proposal = proposeWiring({ boards, links: [] }, panels, choices);
    assert.equal(proposal.holds.length, proposal.details.length, legend.id);
    assert.deepEqual(
      wiringChecks(proposal.wiring, panels).filter((c) => c.level === 'conflict'),
      [],
      legend.id,
    );

    // Every hold must carry a non-empty actionable next step.
    for (const d of proposal.details) {
      assert.ok(d.nextStep.trim().length > 0, legend.id + ' missing nextStep');
      allDetails.push(d);
    }

    // Strict zero-delta idempotency check.
    const repeat = proposeWiring(proposal.wiring, panels, choices);
    assert.deepEqual(repeat.added, [], legend.id + ' repeat added');
    assert.deepEqual(repeat.updated, [], legend.id + ' repeat updated');
    assert.deepEqual(repeat.wiring, proposal.wiring, legend.id + ' repeat wiring');

    // Full portable round-trip + wire-ID reconciliation across 3D traces, labels, cut list, and Budget.
    const project: ArtProject = await validateProject(
      JSON.parse(
        JSON.stringify({
          version: 1,
          design: defaultDesign(),
          cabinet,
          wiring: proposal.wiring,
          artwork: emptyArtwork(),
        }),
      ),
    );
    const rec = reconcileWiringById(project, 'in');
    assert.equal(rec.allConsistent, true, legend.id + ': ' + rec.mismatches.join('; '));
    assert.equal(rec.firmwareModified, false);

    // Campaign 3 (#772) harness-matcher evaluation across all 51 Gallery presets.
    const { design, playerCount, scopeLabel, hasWheel } = primaryPlayerDesignForCabinet(cabinet);
    const reqs = derivePanelTerminalRequirements(design);
    const recs = recommendHarnesses('brook-gen5-full', reqs, {
      panelWidthIn: design.panel.width,
      panelDepthIn: design.panel.depth,
      playerCount,
    });
    const topRec = required(recs[0]);
    galleryHarnessRows.push(
      '| ' +
        [
          `${legend.title} (\`${legend.id}\`)`,
          scopeLabel,
          String(reqs.length),
          summarizeTerminalClasses(reqs, hasWheel),
          `\`${topRec.options.join(' + ')}\``,
          `\`${topRec.evaluation.status}\``,
          String(holdCountOf(topRec.evaluation)),
        ].join(' | ') +
        ' |',
    );

    // Detachable harness isolation check + Campaign 3 matched/mixed & swap audit across all 3 docks.
    if (cabinet.mount?.source.kind === 'arcade-builders-dock') {
      dockIds.push(legend.id);
      sampleEnclosure ??= sourceOf(cabinet.mount.source, required(cabinet.mount.source.slots[0]));
      const boundaries = detachableHarnessPlans(project);
      assert.equal(boundaries.length, 2, legend.id);
      assert.ok(
        boundaries.every((b) => b.state === 'incomplete' && b.mismatchReasons.length === 0),
        legend.id + ' unmeasured dock harness must be incomplete, not mismatched',
      );
      // Removing Player 2 leaves Player 1's links byte-identical after recalculation.
      const p1Panel = required(panels.find((p) => p.id.startsWith('dock:')));
      const p1Before = proposal.wiring.links.filter((l) => l.target.startsWith(p1Panel.id + ':'));
      const reducedPanels = panels.filter((p) => !p.id.startsWith('dock:') || p.id === p1Panel.id);
      const p1Choice = required(choices.find((ch) => ch.group === p1Panel.id));
      const afterP2Removed = proposeWiring(proposal.wiring, reducedPanels, [p1Choice]);
      const p1After = afterP2Removed.wiring.links.filter((l) =>
        l.target.startsWith(p1Panel.id + ':'),
      );
      assert.deepEqual(p1After, p1Before, legend.id + ' P1 changed when P2 removed');

      dockMatrixRows.push(...(await auditDockCampaign3(legend.id, legend.title, cabinet, panels)));
    }

    if (legend.id === 'pedestal') {
      specialDeckRows.push(await auditStationDeck(legend.id, legend.title, cabinet, panels, 2));
    } else if (legend.id === 'tmnt') {
      specialDeckRows.push(await auditStationDeck(legend.id, legend.title, cabinet, panels, 4));
    }

    totalWires += proposal.added.length;
    totalRemainingHolds += proposal.details.length;
    if (proposal.details.length) remainingPresetCount++;

    const beforeHolds = AUTO_WIRING_I_BASELINE[legend.id] ?? 0;
    const afterHolds = proposal.details.length;
    if (beforeHolds > 0 || afterHolds > 0) {
      const catSummary = summarizeHoldCategories(proposal.details)
        .filter((s) => s.messages > 0)
        .map((s) => s.label + ' (' + s.messages + ')')
        .join(', ');
      const heldWires = proposal.details.reduce((s, d) => s + d.wireCount, 0);
      const heldExt = proposal.details.reduce((s, d) => s + d.externalCount, 0);
      const delta = afterHolds - beforeHolds;
      const drift =
        delta === 0
          ? '0 (retained)'
          : delta < 0
            ? String(delta) + ' (twin-stick Move/Fire resolved)'
            : '+' + String(delta);
      presetRows.push(
        '| ' +
          [
            legend.title + ' (`' + legend.id + '`)',
            beforeHolds,
            afterHolds,
            drift,
            heldWires,
            heldExt,
            catSummary || 'Resolved',
          ].join(' | ') +
          ' |',
      );
    }
  }

  assert.deepEqual(dockIds.sort(), ['dock', 'dock-32', 'dock-43']);
  assert.equal(totalWires, 1444);
  assert.equal(totalRemainingHolds, 80);
  assert.equal(remainingPresetCount, 18);
  assert.equal(specialDeckRows.length, 4); // header + separator + pedestal + tmnt

  // Evaluate all 5 fight-stick reference archetypes (as-built zero-guess vs catalog-resolved + verified reach).
  assert.equal(FIGHT_STICK_REFERENCES.length, 5);
  const archetypeRows: string[] = [
    '| Archetype | Mode | Controls | Terminal classes | Top recommendation (`brook-gen5-full`) | Status | Holds |',
    '|---|---|---:|---|---|---|---:|',
  ];
  for (const ref of FIGHT_STICK_REFERENCES) {
    const design = ref.build();
    const rawReqs = derivePanelTerminalRequirements(design);
    const rawTop = required(
      recommendHarnesses('brook-gen5-full', rawReqs, {
        panelWidthIn: design.panel.width,
        panelDepthIn: design.panel.depth,
      })[0],
    );
    assert.equal(rawTop.evaluation.status, 'review-required', `${ref.slug} as-built must hold`);
    assert.equal(holdCountOf(rawTop.evaluation), 2, `${ref.slug} as-built holds`);
    archetypeRows.push(
      '| ' +
        [
          `${ref.title} (\`${ref.slug}\`)`,
          'As-built',
          String(rawReqs.length),
          summarizeTerminalClasses(rawReqs),
          `\`${rawTop.options.join(' + ')}\``,
          `\`${rawTop.evaluation.status}\``,
          String(holdCountOf(rawTop.evaluation)),
        ].join(' | ') +
        ' |',
    );
    const overrides = FIGHT_STICK_RESOLVED_OVERRIDES[ref.slug];
    const resolvedReqs = derivePanelTerminalRequirements(design, {
      partVariantOverrides: overrides,
    });
    const resolvedTop = required(
      recommendHarnesses('brook-gen5-full', resolvedReqs, {
        panelWidthIn: design.panel.width,
        panelDepthIn: design.panel.depth,
        groundReachVerified: true,
      })[0],
    );
    assert.equal(holdCountOf(resolvedTop.evaluation), 0, `${ref.slug} resolved holds`);
    archetypeRows.push(
      '| ' +
        [
          `${ref.title} (\`${ref.slug}\`)`,
          'Catalog-resolved (verified reach)',
          String(resolvedReqs.length),
          summarizeTerminalClasses(resolvedReqs),
          `\`${resolvedTop.options.join(' + ')}\``,
          `\`${resolvedTop.evaluation.status}\``,
          String(holdCountOf(resolvedTop.evaluation)),
        ].join(' | ') +
        ' |',
    );
  }

  const boundaryRows: string[] = [
    '| Boundary / negative case | Exercised inputs | Result | Verified protection |',
    '|---|---|---|---|',
    ...runNegativeBoundaryMatrix(required(sampleEnclosure)),
  ];

  const summary = summarizeHoldCategories(allDetails);
  const categoryRows = [
    '| Category | Messages (held actions) | Individual wires withheld | External markers withheld | Disposition |',
    '|---|---:|---:|---:|---|',
    ...wireHoldCategories.map((cat) => {
      const row = required(summary.find((s) => s.category === cat));
      const note =
        cat === 'unsupported-interface'
          ? 'Retained with specialty interface explanations (wheels, pedals, trackballs, spinners).'
          : cat === 'ambiguous-action'
            ? 'Retained for explicit builder action mapping (never guesses next free GPIO).'
            : cat === 'real-conflict'
              ? 'All 6 Auto Wiring I twin-stick collisions resolved via GP2040-CE D-pad + face diamond (+30 wires).'
              : '0 in stock catalog; exercised in unit/browser tests for reserved pins & missing evidence.';
      return (
        '| ' +
        [wireHoldCategoryLabels[cat], row.messages, row.wires, row.external, note].join(' | ') +
        ' |'
      );
    }),
  ];

  return format(
    [
      '# Auto Wiring II · before/after preset audit (#732, #772, #788)',
      '51 presets audited. Auto Wiring I recorded **1,414 proposed wires** and **86 review messages across 20 presets**. Auto Wiring II resolves all **6 twin-stick Move/Fire real-conflict holds** (`smash-tv` Arena duo: −4 holds / +20 wires; `robotron` Signal storm: −2 holds / +10 wires) using documented GP2040-CE D-pad (`GP2–GP5`) and face-button diamond (`B4/B1/B2/B3` on `GP11/GP6/GP7/GP10`), bringing the catalog to **1,444 proposed wires** and **80 genuine remaining review messages across 18 presets** (**136 individual wires** + **12 external interface markers** withheld). Campaign 3 (#772 / #788) preserves this exact 51-preset baseline with **0 drift** while adding live encoder profile, harness matching, 3D placement, dock swap, 500% rounded Twin dock geometry, and negative boundary checks below.',
      'Every remaining unknown is retained honestly with an explicit category and actionable next step. Reserved (`GP0`, `GP1`, `GP15`) and undocumented (`GP22`, `GP26`, `GP27`) terminals are never consumed. Repeating identical inputs adds and updates zero wires. All 51 presets reconcile by canonical wire ID across saved wiring, 3D inspection traces, printable wire labels, cut lists, Budget cost, and connection checks without writing live firmware.',
      'Across all three detachable dock presets (`dock`, `dock-32`, `dock-43`), removing Player 2 leaves Player 1’s assignments, ground returns, plug labels, and wire IDs byte-identical, and unmeasured harness boundaries stay cleanly classified as **Incomplete** (never **Mismatched** and never inventing pinouts). Software checks cannot establish hardware fit, wire gauge, console qualification, firmware state, or electrical safety; physical trials remain in #224, #525, #554, and #709.',
      '## Classification summary',
      categoryRows.join('\n'),
      '## Preset reconciliation (before vs after)',
      presetRows.join('\n'),
      '## Campaign 3 (#772) Encoder & Harness Matrix',
      'Live verification across `encoder-profiles.mts`, `encoder-placement.mts`, `harness-matcher.mts`, `harness-reconcile.mts`, `encoder-trace.mts`, `pcb-profile.mts`, `fightstick-references.mts`, `corner-geometry.mts`, `outline-solids.mts`, and `dxf-model.mts`. Software acceptance stays strictly separate from hardware, firmware, and console trials (`physicalHostTrial: not-tested`, `qualification: not-qualified`, `firmwareModified: false`).',
      '### Fight-stick reference archetypes (5 presets · as-built vs catalog-resolved)',
      'As-built references link mechanical `hardwareProfileId` records without explicit switch `catalogVariantId` overrides or measured harness routes, so all five archetypes stay held at `review-required` (`UNKNOWN_SWITCH_TERMINAL` + `UNKNOWN_HARNESS_LENGTH` — never silently inferring switch terminal width from a mechanical profile or assuming unmeasured daisy-chain reach). Supplying exact per-part catalog switch variants alongside verified route reach (`groundReachVerified: true`) resolves every archetype cleanly with zero silent size conversion.',
      archetypeRows.join('\n'),
      '### Detachable docks · matched Brook Gen-5 vs mixed Brook / Pico, swaps & 500% rounded Twin dock geometry',
      'All 3 dock presets (`dock`, `dock-32`, `dock-43`) exercise matched **Brook Gen-5 + Brook Gen-5** and mixed **Brook Gen-5 + GP2040-CE Pico** pairings with independent per-player ground chains, explicit premade `harnessIds` + `neutrik-nausb-w-ab` reconciliation (`reconcileWiringById` `allConsistent: true`), distinct `catalog:usb:internal-cable:usb-b` vs `catalog:usb:internal-cable:usb-micro-b` Budget rows, independent edit isolation, simulated P1-first and P2-first removal orders (`verifyRemovalOrders`), non-mutating P2 swap preview (`gp2040-pico-r3` → `brook-gen5-full`), independent 3D board placements, `boardScheduleRows` clearance columns, and lossless `Fight → Twin-stick → Fight` changeover (`checkSwapBoardPlacements`). On **Twin dock (`dock`)**, applying all four `0.5 in` side rounds (`GC4–GC7`) preserves high-resolution curved side solids (`0.008 in` tessellation tolerance for 500% zoom inspection), dock slot digests, wiring reconciliation, and both players’ 3D board placements with 0 mismatches.',
      dockMatrixRows.join('\n'),
      '### Open pedestal and 4-player deck isolation',
      specialDeckRows.join('\n'),
      '### Negative and evidence boundary matrix',
      boundaryRows.join('\n'),
      '### All 51 Gallery presets · terminal requirements & harness recommendations',
      'Stock Gallery legends keep generic control switches un-cataloged (`unknown` terminal width) and harness routing unmeasured (`UNKNOWN_HARNESS_LENGTH`), so `recommendHarnesses` holds every preset at `review-required` (`2` holds on standard switch decks, `3` holds on specialty wheel, trackball, and spinner decks that add an explicit `deck-control` shared-ground hold) rather than guessing `.110"` vs `.187"` quick disconnects or harness lengths.',
      galleryHarnessRows.join('\n'),
      'Run `npm run audit:auto-wiring` to verify both Auto Wiring I and Auto Wiring II reports. Regenerate after reviewing an intentional change with `npm run build:editor && node scripts/auto-wire-ii-audit.mts`.',
    ].join('\n\n'),
    { parser: 'markdown', printWidth: 100 },
  );
}

export async function checkWiringIIAudit(write = false) {
  const path = new URL('../docs/AUTO-WIRING-II.md', import.meta.url);
  const report = await auditWiringII();
  if (write) await writeFile(path, report);
  else
    assert.equal(
      (await readFile(path, 'utf8')).replaceAll('\r\n', '\n'),
      report,
      'Review the Auto Wiring II preset audit.',
    );
}

if (import.meta.main) {
  await checkWiringIIAudit(!process.argv.includes('--check'));
  console.log(
    '51 presets + 5 archetypes · 86 -> 80 holds (1,444 wires, 0 drift) · 3 docks matched/mixed, swaps & 500% rounded Twin dock · pedestal + 4P · 12 negative boundary checks pass',
  );
}
