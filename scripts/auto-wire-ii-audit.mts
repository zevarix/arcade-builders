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
import type { Cabinet } from '../.build/editor/editor/cabinet-model.mjs';
import {
  addDockConfiguration,
  ensureConfigurations,
} from '../.build/editor/editor/dock-config-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../.build/editor/editor/dock-model.mjs';
import { switchProjectConfiguration } from '../.build/editor/editor/dock-restore.mjs';
import { buildDxfPackage } from '../.build/editor/editor/dxf-model.mjs';
import type { InstalledPlan } from '../.build/editor/editor/enclosure-installed.mjs';
import {
  validateMeasuredEnclosure,
  type MeasuredEnclosure,
} from '../.build/editor/editor/enclosure-measurements.mjs';
import {
  analyzeBoardPlacement,
  checkSwapBoardPlacements,
  mountingCentersWithUnits,
} from '../.build/editor/editor/encoder-placement.mjs';
import {
  checkPlatformCompatibility,
  inspectEncoderTerminals,
  mapControlsToProfile,
  previewEncoderProfileSwap,
  type ControlMappingRequest,
  type EncoderProfileId,
} from '../.build/editor/editor/encoder-profiles.mjs';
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
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import {
  boardDraft,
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
  },
  'japanese-fight-stick': {
    stick: 'sanwa-jlf-tp-8yt-5pin',
  },
  'korean-fight-stick': {
    stick: 'crown-309mj-187',
  },
  'leverless-fight-stick': {},
  'hybrid-fight-stick': {
    stick: 'sanwa-jlf-tp-8yt-5pin',
    start: 'il-psl-l-d44x-187',
    coin: 'il-psl-l-d44x-187',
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
    const rawAction = t.role?.trim() || t.label;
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
      cabinet: { ...cabinet, mount: { ...mount, source: dock } },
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

    rows.push(
      '| ' +
        [
          `${title} (\`${legendId}\`)`,
          modeLabel,
          `${p1Res.links.length} + ${p2Res.links.length} (isolated)`,
          'Both orders byte-identical',
          `${review0.volumeIds.length} + ${review1.volumeIds.length} volumes`,
          'Preserved (0 mismatches)',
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

  const boards = [];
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
  const ev110On187 = evaluateHarnessCombination(
    'brook-gen5-full',
    derivePanelTerminalRequirements(usaDesign),
    ['brook-fighting-board-cable'],
  );
  const ev187On110 = evaluateHarnessCombination(
    'brook-gen5-full',
    derivePanelTerminalRequirements(jpDesign),
    ['fa-usa-wire-bundle'],
  );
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

  // 2. .250" Cherry D44X (D449-V3AA) blocked on both .110" and .187" harnesses; accepted via discrete leads.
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
  const ev250Discrete = evaluateHarnessCombination(
    'brook-gen5-full',
    d44xReqs,
    ['discrete-leads'],
    {
      panelWidthIn: 14,
      groundChainLengthIn: 24,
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
  assert.equal(ev250Discrete.status, 'compatible');
  rows.push(
    '| `.250"` Cherry D44X (`D449-V3AA`) | `cherry-d44x-250` on `.110"` & `.187"` harnesses | `incompatible` | `TERMINAL_SIZE_MISMATCH` blocker on both; `compatible` with `discrete-leads`. |',
  );

  // 3. Lever-only adapter rejected on .187" pushbuttons.
  const evAdapterBtn = evaluateHarnessCombination(
    'brook-gen5-full',
    derivePanelTerminalRequirements(usaDesign),
    ['brook-fighting-board-cable', 'fa-187-to-5pin-lever-adapter'],
  );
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
  const miniHarness = evaluateHarnessCombination(
    'brook-gen5-mini',
    derivePanelTerminalRequirements(jpDesign),
    ['brook-fighting-board-cable'],
  );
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

  // 5. brook-gen5w-full unverified screw-terminal + battery inclusion conflict + PS4 exclusion + accessoryClearance.
  const gen5wUsa = evaluateHarnessCombination(
    'brook-gen5w-full',
    derivePanelTerminalRequirements(usaDesign),
    ['fa-usa-wire-bundle'],
  );
  const gen5wPs5 = checkPlatformCompatibility('brook-gen5w-full', 'ps5');
  const gen5wPs4 = checkPlatformCompatibility('brook-gen5w-full', 'ps4');
  const gen5wPlacement = analyzeBoardPlacement(
    buildBoardPlacement('brook-gen5w-full', 'audit-5w', 'Gen-5W', false),
    sampleEnclosure,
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
  assert.ok(gen5wPlacement.uncheckedDimensions.some((u) => u.includes('accessoryClearance')));
  rows.push(
    '| `brook-gen5w-full` screw + battery hold | `fa-usa-wire-bundle`, PS5/PS4 check & placement | `review-required` / `unsupported` | `UNVERIFIED_SCREW_TERMINALS`, preserved lithium battery conflict, PS4 excluded, `accessoryClearance` hold. |',
  );

  // 6. brook-gen5x-full PS4 exclusion + unverified pinout + no gen-5-layout.png inheritance.
  const gen5xPs4 = checkPlatformCompatibility('brook-gen5x-full', 'ps4');
  const gen5xInspect = inspectEncoderTerminals('brook-gen5x-full', 'front');
  const gen5xMount = mountingCentersWithUnits(
    buildBoardPlacement('brook-gen5x-full', 'audit-5x', 'Gen-5X', false),
  );
  assert.equal(gen5xPs4.compatible, false);
  assert.equal(gen5xPs4.verdict, 'unsupported');
  assert.equal(gen5xPs4.documentationClaim, 'excluded-by-vendor');
  assert.equal(gen5xInspect.hasVerifiedPinout, false);
  assert.equal(gen5xInspect.autoAssignableCount, 0);
  assert.equal(gen5xMount.centers.length, 0);
  assert.equal(gen5xMount.layoutSource, null);
  rows.push(
    '| `brook-gen5x-full` PS4 & pinout hold | PS4 platform check + pinout + mounting centers | `unsupported` / unverified | `excluded-by-vendor` for PS4; 0 auto pins; 0 mounting centers (`gen-5-layout.png` never inherited). |',
  );

  // 7. Unverified physical installation + DXF zero-leak check.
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

  // 8. Cross-player shared ground forbidden + single-counted budget lines check.
  const crossGround = evaluateHarnessCombination(
    'brook-gen5-full',
    derivePanelTerminalRequirements(jpDesign),
    ['brook-fighting-board-cable'],
    { playerCount: 2, combinedCrossPlayerGround: true },
  );
  assert.equal(crossGround.status, 'incompatible');
  assert.ok(
    crossGround.issues.some(
      (i) => i.severity === 'blocker' && i.code === 'CROSS_PLAYER_GROUND_FORBIDDEN',
    ),
  );
  const singleCounted = harnessBudgetItems(
    evaluateHarnessCombination('brook-gen5-full', derivePanelTerminalRequirements(jpDesign), [
      'brook-fighting-board-cable',
      'neutrik-nausb-w-ab',
    ]),
  );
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
    '| Dock preset | Pairing | Mapped leads | Removal orders (P1 / P2) | 3D placements | Fight → Twin-stick → Fight |',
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
      if (!sampleEnclosure) {
        sampleEnclosure = sourceOf(cabinet.mount.source, required(cabinet.mount.source.slots[0]));
      }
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

  // Evaluate all 5 fight-stick reference archetypes (as-built zero-guess + catalog-resolved variants).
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
      })[0],
    );
    assert.equal(holdCountOf(resolvedTop.evaluation), 0, `${ref.slug} resolved holds`);
    archetypeRows.push(
      '| ' +
        [
          `${ref.title} (\`${ref.slug}\`)`,
          'Catalog-resolved',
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
      '51 presets audited. Auto Wiring I recorded **1,414 proposed wires** and **86 review messages across 20 presets**. Auto Wiring II resolves all **6 twin-stick Move/Fire real-conflict holds** (`smash-tv` Arena duo: −4 holds / +20 wires; `robotron` Signal storm: −2 holds / +10 wires) using documented GP2040-CE D-pad (`GP2–GP5`) and face-button diamond (`B4/B1/B2/B3` on `GP11/GP6/GP7/GP10`), bringing the catalog to **1,444 proposed wires** and **80 genuine remaining review messages across 18 presets** (**136 individual wires** + **12 external interface markers** withheld). Campaign 3 (#772 / #788) preserves this exact 51-preset baseline with **0 drift** while adding live encoder profile, harness matching, 3D placement, dock swap, and negative boundary checks below.',
      'Every remaining unknown is retained honestly with an explicit category and actionable next step. Reserved (`GP0`, `GP1`, `GP15`) and undocumented (`GP22`, `GP26`, `GP27`) terminals are never consumed. Repeating identical inputs adds and updates zero wires. All 51 presets reconcile by canonical wire ID across saved wiring, 3D inspection traces, printable wire labels, cut lists, Budget cost, and connection checks without writing live firmware.',
      'Across all three detachable dock presets (`dock`, `dock-32`, `dock-43`), removing Player 2 leaves Player 1’s assignments, ground returns, plug labels, and wire IDs byte-identical, and unmeasured harness boundaries stay cleanly classified as **Incomplete** (never **Mismatched** and never inventing pinouts). Software checks cannot establish hardware fit, wire gauge, console qualification, firmware state, or electrical safety; physical trials remain in #224, #525, #554, and #709.',
      '## Classification summary',
      categoryRows.join('\n'),
      '## Preset reconciliation (before vs after)',
      presetRows.join('\n'),
      '## Campaign 3 (#772) Encoder & Harness Matrix',
      'Live verification across `encoder-profiles.mts`, `encoder-placement.mts`, `harness-matcher.mts`, `fightstick-references.mts`, and `dxf-model.mts`. Software acceptance stays strictly separate from hardware, firmware, and console trials (`physicalHostTrial: not-tested`, `qualification: not-qualified`, `firmwareModified: false`).',
      '### Fight-stick reference archetypes (5 presets · as-built vs catalog-resolved)',
      'As-built references preserve `unknown` switch holds wherever levers are generic or Industrias Lorenzo `il-a0211` bodies leave `.187"` vs `.250"` switches optional. Applying exact catalog switch variants resolves every terminal width cleanly without silent size conversion.',
      archetypeRows.join('\n'),
      '### Detachable docks · matched Brook Gen-5 vs mixed Brook / Pico & Fight ↔ Twin-stick swaps',
      'All 3 dock presets (`dock`, `dock-32`, `dock-43`) exercise matched **Brook Gen-5 + Brook Gen-5** and mixed **Brook Gen-5 + GP2040-CE Pico** pairings with independent per-player ground chains, byte-identical preservation under both P1-removed and P2-removed orders, non-mutating P2 swap preview (`gp2040-pico-r3` → `brook-gen5-full`), independent 3D board placements, and lossless `Fight → Twin-stick → Fight` changeover (`checkSwapBoardPlacements`).',
      dockMatrixRows.join('\n'),
      '### Open pedestal and 4-player deck isolation',
      specialDeckRows.join('\n'),
      '### Negative and evidence boundary matrix',
      boundaryRows.join('\n'),
      '### All 51 Gallery presets · terminal requirements & harness recommendations',
      'Stock Gallery legends keep generic control switches un-cataloged (`unknown` terminal width) so `recommendHarnesses` holds every preset at `review-required` rather than guessing `.110"` vs `.187"` quick disconnects. Specialty wheel, trackball, and spinner decks add an explicit `deck-control` shared-ground hold.',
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
    '51 presets + 5 archetypes · 86 -> 80 holds (1,444 wires, 0 drift) · 3 docks matched/mixed & swaps · pedestal + 4P · 8 negative boundary checks pass',
  );
}
