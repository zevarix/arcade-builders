import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildArtArchive, openArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import {
  emptyArtwork,
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { autoElectronics } from '../../.build/editor/editor/auto-electronics.mjs';
import { isLocked, wireGroups } from '../../.build/editor/editor/auto-wire-model.mjs';
import {
  reconcileWiringById,
  wireReconciliationRevision,
} from '../../.build/editor/editor/auto-wire-reconcile.mjs';
import {
  disconnectRevision,
  hardwarePositions,
  matchBoard,
  mountEncoder,
} from '../../.build/editor/editor/controller-hardware-model.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { emptyBudget, estimate, updateLine } from '../../.build/editor/editor/cost-model.mjs';
import {
  addDockConfiguration,
  ensureConfigurations,
} from '../../.build/editor/editor/dock-config-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import { draftPlan, withElectronics } from '../../.build/editor/editor/electronics-project.mjs';
import {
  previewMeasurementChange,
  reference,
  validateMeasuredEnclosure,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  canonicalJson,
  enclosureDigest,
  snapshot as enclosureSnapshot,
} from '../../.build/editor/editor/enclosure-model.mjs';
import {
  detectEncoderProfileId,
  getEncoderCatalogMeta,
} from '../../.build/editor/editor/encoder-profiles.mjs';
import {
  traceRemovableModule,
  verifyModuleSwapWiring,
  verifyRemovalOrders,
} from '../../.build/editor/editor/encoder-trace.mjs';
import {
  americanFightStick,
  hybridFightStick,
  japaneseFightStick,
} from '../../.build/editor/editor/fightstick-references.mjs';
import {
  deriveGroupTerminalRequirements,
  proposeCatalogWiring,
  reconcileEncoderBudgetLines,
} from '../../.build/editor/editor/harness-reconcile.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import {
  boardDraft,
  boardVolumes,
  type BoardPlacement,
  type BoardProfile,
} from '../../.build/editor/editor/pcb-profile.mjs';
import { wireHarness } from '../../.build/editor/editor/wire-harness.mjs';
import {
  emptyWiring,
  validateWiring,
  wirePanels,
  wiringChecks,
  type Link,
} from '../../.build/editor/editor/wire-model.mjs';
import { wireCsv, wireReport } from '../../.build/editor/editor/wire-output.mjs';
import {
  defaultDesign,
  normalizeDesign,
  type Component,
  type Design,
} from '../../.build/editor/model.mjs';
import { hardwareFixture } from '../controller-hardware.mts';
import { required } from '../tooling-helpers.mts';

function withButtonVariants(
  base: Design,
  buttonProfileId: string,
  buttonVariantId: string,
  auxProfileId = buttonProfileId,
  auxVariantId = buttonVariantId,
): Design {
  return normalizeDesign({
    ...base,
    parts: base.parts.map((p): Component => {
      if (p.kind === 'auxiliary') {
        return {
          ...p,
          hardwareProfileId: auxProfileId,
          catalogVariantId: auxVariantId,
        };
      }
      if (p.kind === 'button') {
        return {
          ...p,
          hardwareProfileId: buttonProfileId,
          catalogVariantId: buttonVariantId,
        };
      }
      return p;
    }),
  });
}

function makeStandaloneProject(design: Design): ArtProject {
  return {
    version: 1,
    design,
    artwork: emptyArtwork(),
  };
}

async function buildDockProject(options?: {
  p1Design?: Design;
  p2Design?: Design;
  p1Board?: BoardProfile;
  p2Board?: BoardProfile;
  p1BoardId?: string;
  p2BoardId?: string;
  p1Cable?: 'connected' | 'disconnected' | 'absent' | 'unknown';
  p2Cable?: 'connected' | 'disconnected' | 'absent' | 'unknown';
  travelIn?: number;
  withElectronicsUsb?: boolean;
  usbSlackIn?: number;
}): Promise<ArtProject> {
  const baseCabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const mount = required(baseCabinet.mount);
  assert.equal(mount.source.kind, 'arcade-builders-dock');
  let dock = await ensureConfigurations(mount.source, 'Fighting', 'fight');

  const slots = dock.slots;
  assert.equal(slots.length, 2);

  const configs: readonly {
    slot: (typeof slots)[number];
    design?: Design;
    board?: BoardProfile;
    boardId: string;
    label: string;
  }[] = [
    {
      slot: required(slots[0]),
      ...(options?.p1Design ? { design: options.p1Design } : {}),
      ...(options?.p1Board ? { board: options.p1Board } : {}),
      boardId: options?.p1BoardId ?? 'pcb-p1',
      label: 'P1 PCB',
    },
    {
      slot: required(slots[1]),
      ...(options?.p2Design ? { design: options.p2Design } : {}),
      ...(options?.p2Board ? { board: options.p2Board } : {}),
      boardId: options?.p2BoardId ?? 'pcb-p2',
      label: 'P2 PCB',
    },
  ];

  for (const cfg of configs) {
    let enc = sourceOf(dock, cfg.slot);
    if (cfg.design) {
      enc = (
        await previewMeasurementChange(enc, {
          ...reference(enc),
          source: await enclosureSnapshot(cfg.design),
        })
      ).after;
    }
    if (cfg.board) {
      const bp: BoardPlacement = {
        id: cfg.boardId,
        profile: cfg.board,
        label: cfg.label,
        turn: '0',
        x: 2,
        y: 2,
        z: 0.75,
        ...boardDraft(cfg.board),
      };
      enc = await validateMeasuredEnclosure({
        ...enc,
        measurements: {
          ...enc.measurements,
          installation: {
            enclosureId: enc.id,
            sourceSha256: enc.source.sha256,
            datumLabel: enc.datumLabel,
            allowance: null,
            boards: [bp],
            volumes: boardVolumes(bp),
            supports: [],
          },
        },
      });
    }
    dock = await bindSlot(dock, await pinEnclosure(enc), cfg.slot.id);
  }

  const updatedSlots = dock.slots.map((s, idx) => ({
    ...s,
    cable: idx === 0 ? (options?.p1Cable ?? s.cable) : (options?.p2Cable ?? s.cable),
    path:
      options?.travelIn !== undefined
        ? { face: s.path?.face ?? 'front', distance: options.travelIn }
        : s.path,
  }));
  dock = {
    ...dock,
    slots: updatedSlots,
    ...(dock.configurations
      ? {
          configurations: dock.configurations.map((c) =>
            c.id === dock.activeConfigurationId ? { ...c, slots: updatedSlots } : c,
          ),
        }
      : {}),
  };

  const digest = await enclosureDigest(canonicalJson(dock));
  const nextMount = await mountSource(dock, baseCabinet.shell);
  const cabinet = { ...baseCabinet, mount: { ...nextMount, digest } };
  const project: ArtProject = {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet,
  };
  return structuredClone(await validateProject(project));
}

function attachElectronicsUsb(
  project: ArtProject,
  p1End: 'bPlug' | 'microPlug' = 'bPlug',
  p2End: 'bPlug' | 'microPlug' = 'bPlug',
  slackIn = 4,
): ArtProject {
  const cabinet = required(project.cabinet);
  const wiring = required(project.wiring);
  const { plan } = autoElectronics(cabinet, draftPlan(cabinet, wiring), wiring);
  const boards = wiring.boards;
  const p1BoardId = boards[0]?.id;
  const p2BoardId = boards[1]?.id;
  for (const [i, l] of plan.leads.entries()) {
    if (l.kind !== 'usb') continue;
    const to = plan.devices.find((d) => d.id === l.to);
    const isP1Enc = to?.kind === 'encoder' && p1BoardId && to.part === 'encoder:' + p1BoardId;
    const isP2Enc = to?.kind === 'encoder' && p2BoardId && to.part === 'encoder:' + p2BoardId;
    l.usb = {
      path: to?.kind === 'hub' ? 'hub' : to?.kind === 'encoder' ? 'detachable' : 'panel',
      fromEnd: to?.kind === 'encoder' ? 'aPlug' : 'aPlug',
      toEnd: isP1Enc ? p1End : isP2Enc ? p2End : to?.kind === 'hub' ? 'bPlug' : 'bPlug',
      data: 'data',
      relief: 'both',
    };
    l.fromPort = 'Port ' + (i + 1);
    l.toPort = 'Input';
    l.connector = to?.kind === 'plug' ? 'Neutrik NAUSB-W' : 'USB data cable ' + (i + 1);
    l.slack = slackIn;
    l.cut = 14;
  }
  return {
    ...project,
    cabinet: withElectronics(cabinet, plan),
  };
}

void test('Matched Brook Gen-5 twin-stick dock wires cleanly, stays idempotent on 2nd pass, and survives JSON & ZIP round-trip', async () => {
  const jp = japaneseFightStick();
  const base = await buildDockProject({
    p1Design: jp,
    p2Design: jp,
    p1Board: 'brook-gen5-full',
    p2Board: 'brook-gen5-full',
    p1Cable: 'disconnected',
    p2Cable: 'disconnected',
    travelIn: 3,
  });

  const groups = wireGroups(wirePanels(base)).filter((g) => g.panel.id.startsWith('dock:'));
  assert.equal(groups.length, 2);
  const p1 = required(groups[0]);
  const p2 = required(groups[1]);

  const selections = [
    {
      groupId: p1.id,
      profileId: 'brook-gen5-full' as const,
      harnessIds: ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'] as const,
      playerLabel: 'Player 1',
      targetPlatform: 'ps5',
    },
    {
      groupId: p2.id,
      profileId: 'brook-gen5-full' as const,
      harnessIds: ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'] as const,
      playerLabel: 'Player 2',
      targetPlatform: 'ps5',
    },
  ];

  const pass1 = proposeCatalogWiring(base, selections, { targetPlatform: 'ps5' });
  assert.equal(pass1.firmwareModified, false);
  assert.equal(pass1.holds.length, 0, 'Unexpected holds: ' + pass1.holds.join('; '));
  assert.equal(pass1.boardChanges.length, 2);
  assert.ok(pass1.added.length >= 20, 'Expected signal and ground wires for both sticks');
  assert.equal(pass1.nextWiring.boards.length, 2);

  // Distinct boards, distinct plug labels, persisted validated Encoder.meta, zero conflicts.
  const b1 = required(pass1.nextWiring.boards[0]);
  const b2 = required(pass1.nextWiring.boards[1]);
  assert.notEqual(b1.id, b2.id);
  assert.equal(getEncoderCatalogMeta(b1)?.variantId, 'brook-gen5-full');
  assert.deepEqual(getEncoderCatalogMeta(b1)?.harnessIds, ['brook-fighting-board-cable']);
  assert.equal(getEncoderCatalogMeta(b1)?.usbPassThroughId, 'neutrik-nausb-w-ab');
  assert.equal(getEncoderCatalogMeta(b2)?.variantId, 'brook-gen5-full');

  const p1Links = pass1.nextWiring.links.filter((l) => l.board === b1.id);
  const p2Links = pass1.nextWiring.links.filter((l) => l.board === b2.id);
  assert.ok(p1Links.length > 0 && p2Links.length > 0);
  const p1Plugs = new Set(p1Links.map((l) => l.plug));
  const p2Plugs = new Set(p2Links.map((l) => l.plug));
  assert.deepEqual([...p1Plugs], ['P1-J20']);
  assert.deepEqual([...p2Plugs], ['P2-J20']);
  assert.equal(
    wiringChecks(pass1.nextWiring, wirePanels(base)).filter((c) => c.level === 'conflict').length,
    0,
  );

  // Second identical pass MUST add zero changes!
  const wiredProject: ArtProject = { ...base, wiring: pass1.nextWiring };
  const pass2 = proposeCatalogWiring(wiredProject, selections, { targetPlatform: 'ps5' });
  assert.equal(pass2.changedCount, 0);
  assert.equal(pass2.added.length, 0);
  assert.equal(pass2.updated.length, 0);
  assert.equal(pass2.removed.length, 0);
  assert.equal(pass2.boardChanges.length, 0);
  assert.deepEqual(pass2.nextWiring, pass1.nextWiring);

  // Portable JSON & ZIP archive round-trip preserve Encoder.meta and wiring identically.
  const jsonRoundTrip = await validateProject(JSON.parse(JSON.stringify(wiredProject)));
  assert.deepEqual(jsonRoundTrip.wiring, wiredProject.wiring);
  assert.deepEqual(
    getEncoderCatalogMeta(required(jsonRoundTrip.wiring?.boards[0])),
    getEncoderCatalogMeta(b1),
  );
  const archive = await buildArtArchive(wiredProject, references(wiredProject), new ArtSources());
  const reopened = await openArtArchive(archive, validateProject, references, new ArtSources());
  assert.deepEqual(reopened.wiring, wiredProject.wiring);
});

void test('Mixed Brook P1 / Pico P2 twin-stick dock isolates boards, plugs, ground chains, USB ports, and independent removal orders (L->R & R->L)', async () => {
  const jp = japaneseFightStick();
  const base = await buildDockProject({
    p1Design: jp,
    p2Design: jp,
    p1Board: 'brook-gen5-full',
    p2Board: 'pico-r3',
    p1Cable: 'disconnected',
    p2Cable: 'connected',
    travelIn: 3.5,
  });

  const groups = wireGroups(wirePanels(base)).filter((g) => g.panel.id.startsWith('dock:'));
  const p1 = required(groups[0]);
  const p2 = required(groups[1]);

  const proposed = proposeCatalogWiring(base, [
    {
      groupId: p1.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
      playerLabel: 'Left Stick',
      targetPlatform: 'ps5',
    },
    {
      groupId: p2.id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads', 'neutrik-nausb-w-ab'],
      playerLabel: 'Right Stick',
      targetPlatform: 'pc',
    },
  ]);
  assert.equal(proposed.holds.length, 0, proposed.holds.join('; '));

  // Verify USB-Micro-B internal cable note for Pico before Electronics hops exist.
  const withoutElec: ArtProject = { ...base, wiring: proposed.nextWiring };
  const p2TraceBeforeElec = traceRemovableModule(withoutElec, p2.id);
  assert.equal(p2TraceBeforeElec.profileId, 'gp2040-pico-r3');
  assert.ok(
    p2TraceBeforeElec.usbDisconnect.connectors.some((c) => c.sideA.includes('USB Micro-B')),
    'Pico Neutrik fallback must reference USB Micro-B, not USB-B',
  );
  const p1TraceBeforeElec = traceRemovableModule(withoutElec, p1.id);
  assert.ok(
    p1TraceBeforeElec.usbDisconnect.connectors.some((c) => c.sideA.includes('encoder USB-B')),
  );

  // Attach full Electronics USB topology with 4 in slack (> 3.5 in travel) and verify L->R & R->L removal orders.
  const full = attachElectronicsUsb(withoutElec, 'bPlug', 'microPlug', 4);
  const orders = verifyRemovalOrders(full);
  assert.equal(orders.allIsolated, true);
  assert.equal(orders.zeroCrossPlayerGround, true);
  assert.equal(orders.p1First.length, 2);
  assert.equal(orders.p2First.length, 2);
  assert.equal(orders.p1First[0]?.removalOrderTested, 'p1-first');
  assert.equal(orders.p2First[0]?.removalOrderTested, 'p2-first');
  assert.equal(orders.p2First[0]?.panelId, p2.panel.id);

  // Trace individual button + joystick direction end-to-end on P1.
  const p1Trace = required(orders.p1First[0]);
  assert.ok(p1Trace.buttonTraces.length >= 8);
  assert.ok(p1Trace.joystickTraces.length === 4);
  const sampleBtn = required(p1Trace.buttonTraces[0]);
  const sampleStick = required(p1Trace.joystickTraces[0]);
  for (const tr of [sampleBtn, sampleStick]) {
    assert.ok(tr.wireId && tr.wireTag);
    assert.ok(tr.boardId && tr.boardPin !== 'Unassigned');
    assert.equal(tr.groundReturn.isolatedToPlayer, true);
    assert.notEqual(tr.groundReturn.ultimatePin, 'Unassigned');
    assert.equal(tr.issues.length, 0, tr.issues.join('; '));
    // Must distinguish internal switch wiring from USB disconnect boundary and show both mating halves.
    const internalConns = tr.connectors.filter((c) => c.boundary === 'internal-switch-wiring');
    const usbConns = tr.connectors.filter((c) => c.boundary === 'usb-disconnect-boundary');
    assert.ok(internalConns.length >= 2);
    assert.ok(internalConns.every((c) => !c.unplugDuringRemoval && c.sideA && c.sideB));
    assert.ok(usbConns.length >= 1);
    assert.ok(usbConns.some((c) => c.unplugDuringRemoval && c.sideA && c.sideB));
  }
  assert.equal(p1Trace.usbDisconnect.distinctFromInternalWiring, true);
  assert.equal(p1Trace.usbDisconnect.slackStatus, 'disconnect-before-lift');
  assert.match(p1Trace.usbDisconnect.unplugPoint, /Unplug at/);

  // P2 has connected cable with 4 in slack >= 3.5 in travel -> sufficient.
  const p2Trace = required(orders.p1First[1]);
  assert.equal(p2Trace.usbDisconnect.slackStatus, 'sufficient');
  assert.equal(p2Trace.usbDisconnect.removalTravelIn, 3.5);
  assert.equal(p2Trace.usbDisconnect.measuredUsbSlackIn, 4);

  // Insufficient USB slack (< travel) MUST flag pinch/strain risk!
  const pinched = attachElectronicsUsb(withoutElec, 'bPlug', 'microPlug', 1.5);
  const pinchedTrace = traceRemovableModule(pinched, p2.id);
  assert.equal(pinchedTrace.usbDisconnect.slackStatus, 'insufficient');
  assert.ok(pinchedTrace.pinchedOrUnknownRoutes.some((msg) => /pinch\/strain risk/i.test(msg)));

  // Independent mutation check: Lock a manual lead on P2 and re-wire P1 ONLY -> zero sibling bleed!
  const withP2Lock = structuredClone(full);
  const p2BoardId = required(p2Trace.encoderId);
  const p2FirstLink = required(withP2Lock.wiring?.links.find((l) => l.board === p2BoardId));
  p2FirstLink.length = 11.25;
  p2FirstLink.slack = 2.5;
  p2FirstLink.installed = 'a1b2c3d4';
  p2FirstLink.disconnect = {
    blade: '2.8 mm',
    socket: '2.8 mm',
    adapter: 'Direct',
    revision: disconnectRevision(p2FirstLink),
  };
  assert.equal(isLocked(p2FirstLink), true);

  const p2Before = structuredClone({
    board: withP2Lock.wiring?.boards.find((b) => b.id === p2BoardId),
    links: withP2Lock.wiring?.links.filter((l) => l.board === p2BoardId),
  });

  // Re-wire P1 alone to a different harness/plug label.
  const rewireP1Only = proposeCatalogWiring(withP2Lock, [
    {
      groupId: p1.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['fa-ufb20pin-harness', 'discrete-leads'],
      plugPrefix: 'L-FA20',
    },
  ]);
  const p2AfterP1Edit = {
    board: rewireP1Only.nextWiring.boards.find((b) => b.id === p2BoardId),
    links: rewireP1Only.nextWiring.links.filter((l) => l.board === p2BoardId),
  };
  assert.deepEqual(p2AfterP1Edit, p2Before, 'Re-wiring P1 must not bleed into P2');

  // Now re-wire P2 alone while P2 has its locked measured lead -> lock preserved & P1 untouched!
  const p1Before = structuredClone({
    board: rewireP1Only.nextWiring.boards.find((b) => b.id === p1Trace.encoderId),
    links: rewireP1Only.nextWiring.links.filter((l) => l.board === p1Trace.encoderId),
  });
  const afterP1Proj: ArtProject = { ...withP2Lock, wiring: rewireP1Only.nextWiring };
  const rewireP2Only = proposeCatalogWiring(afterP1Proj, [
    {
      groupId: p2.id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads'],
      plugPrefix: 'R-PICO-CUSTOM',
    },
  ]);
  assert.ok(rewireP2Only.preservedLocked.some((l) => l.id === p2FirstLink.id));
  const preservedLink = required(
    rewireP2Only.nextWiring.links.find((l) => l.id === p2FirstLink.id),
  );
  assert.deepEqual(preservedLink, p2FirstLink, 'Locked measured lead must stay identical');
  const p1AfterP2Edit = {
    board: rewireP2Only.nextWiring.boards.find((b) => b.id === p1Trace.encoderId),
    links: rewireP2Only.nextWiring.links.filter((l) => l.board === p1Trace.encoderId),
  };
  assert.deepEqual(p1AfterP2Edit, p1Before, 'Re-wiring P2 must not bleed into P1');

  // Deterministic print/output alignment: CSV, HTML report, and cut/label sheet are deterministic & carry tags/plugs/pins.
  const panels = wirePanels(afterP1Proj);
  const csv1 = wireCsv(rewireP2Only.nextWiring, panels, 'in');
  const csv2 = wireCsv(rewireP2Only.nextWiring, panels, 'in');
  assert.equal(csv1, csv2);
  assert.ok(csv1.includes('L-FA20'));
  assert.ok(csv1.includes('R-PICO-CUSTOM'));
  assert.ok(csv1.includes(p2FirstLink.tag));
  const report1 = wireReport(rewireP2Only.nextWiring, panels, 'in');
  const report2 = wireReport(rewireP2Only.nextWiring, panels, 'in');
  assert.equal(report1, report2);
  const labels1 = wireHarness(rewireP2Only.nextWiring, panels, 'in');
  const labels2 = wireHarness(rewireP2Only.nextWiring, panels, 'in');
  assert.equal(labels1, labels2);
});

void test('Fight -> Twin-stick -> Fight module swap recovers boards, Encoder.meta, locked leads, and wire assignments with different board types', async () => {
  const jp = japaneseFightStick();
  const base = await buildDockProject({
    p1Design: jp,
    p2Design: jp,
    p1Board: 'brook-gen5-full',
    p2Board: 'pico-r3',
  });
  const dockMount = required(base.cabinet?.mount);
  assert.equal(dockMount.source.kind, 'arcade-builders-dock');
  const added = await addDockConfiguration(dockMount.source, {
    kind: 'twin-stick',
    label: 'Twin sticks',
  });
  const twinConfigId = added.configuration.id;
  const fightCabinet = required(base.cabinet);
  const refreshedMount = await mountSource(added.dock, fightCabinet.shell);
  const fightProjectBase: ArtProject = {
    ...base,
    cabinet: {
      ...fightCabinet,
      mount: refreshedMount,
    },
  };

  const fightGroups = wireGroups(wirePanels(fightProjectBase)).filter((g) =>
    g.panel.id.startsWith('dock:'),
  );
  const fightProposed = proposeCatalogWiring(fightProjectBase, [
    {
      groupId: required(fightGroups[0]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
      plugPrefix: 'F-P1',
    },
    {
      groupId: required(fightGroups[1]).id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads'],
      plugPrefix: 'F-P2',
    },
  ]);
  assert.equal(fightProposed.holds.length, 0);

  // Add a locked manual route + measured length on Fight P1 before swapping!
  const fightWiring = structuredClone(fightProposed.nextWiring);
  const lockedFightLink = required(fightWiring.links[0]);
  lockedFightLink.route = [{ x: 4, y: 3 }];
  lockedFightLink.length = 9.5;
  lockedFightLink.slack = 1.5;

  const fightProject: ArtProject = { ...fightProjectBase, wiring: fightWiring };
  const swapResult = await verifyModuleSwapWiring(fightProject, twinConfigId);
  assert.equal(swapResult.ok, true, swapResult.mismatches.join('; '));
  assert.equal(swapResult.recoveredAssignments, true);
  assert.equal(swapResult.recoveredBoards, true);
  assert.equal(swapResult.recoveredMeta, true);
  assert.deepEqual(swapResult.mismatches, []);

  // Verify the restored locked lead survived byte-for-byte.
  const restoredLink = required(
    swapResult.restoredProject.wiring?.links.find((l) => l.id === lockedFightLink.id),
  );
  assert.deepEqual(restoredLink, lockedFightLink);

  // While on Twin-stick intermediate project, wire Twin-stick with a DIFFERENT board type and verify Fight links stay dormant and excluded from Twin-stick Budget!
  const twinGroups = wireGroups(wirePanels(swapResult.intermediateProject)).filter((g) =>
    g.panel.id.startsWith('dock:'),
  );
  assert.ok(twinGroups.length >= 1);
  const twinWired = proposeCatalogWiring(swapResult.intermediateProject, [
    {
      groupId: required(twinGroups[0]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['fa-usa-wire-bundle'],
      plugPrefix: 'TW-P1',
    },
  ]);
  const twinProject: ArtProject = {
    ...swapResult.intermediateProject,
    wiring: twinWired.nextWiring,
  };
  const twinBudget = costItems(twinProject, 'combined');
  assert.equal(
    twinBudget.some((r) => r.id === 'catalog:harness:brook-fighting-board-cable'),
    false,
    'Dormant Fight harness must not leak into active Twin-stick Budget',
  );
  assert.equal(
    twinBudget.some((r) => r.id === 'catalog:harness:fa-usa-wire-bundle'),
    true,
  );
});

void test('Terminal mismatches (.110 vs .187), mixed lever adapter bundles, blocked plugs, unverified pinouts, 24-button overflow, switchless bodies, and unmeasured ground chains', () => {
  // 1. .110" harness on .187" American buttons -> TERMINAL_SIZE_MISMATCH blocker holds mismatched parts.
  const usaDesign = withButtonVariants(americanFightStick(), 'il-a0211', 'il-psl-l-d44x-187');
  const usaStickId = required(usaDesign.parts.find((p) => p.kind === 'stick')).id;
  const usaProject = makeStandaloneProject(usaDesign);
  const usaGroup = required(wireGroups(wirePanels(usaProject))[0]);
  const mismatchProp = proposeCatalogWiring(usaProject, [
    {
      groupId: usaGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
      partVariantOverrides: { [usaStickId]: 'il-eurojoystick-2-d44x-187' },
    },
  ]);
  const mismatchEval = required(mismatchProp.harnessEvaluations[usaGroup.id]);
  assert.equal(mismatchEval.status, 'incompatible');
  assert.ok(mismatchEval.issues.some((i) => i.code === 'TERMINAL_SIZE_MISMATCH'));
  assert.ok(mismatchProp.holds.some((h) => h.includes('.187"')));
  assert.equal(
    mismatchProp.added.length,
    0,
    'Mismatched .187" switches must not be silently wired',
  );

  // 2. Mixed .187" lever + .110" Sanwa buttons with 20-pin cable + .187"-to-5-pin lever adapter -> compatible-with-adapter!
  const mixedLeverDesign = withButtonVariants(
    japaneseFightStick(),
    'sanwa-obsf-30',
    'sanwa-obsf-30-110',
    'sanwa-obsf-24',
    'sanwa-obsf-24-110',
  );
  const mixedStickId = required(mixedLeverDesign.parts.find((p) => p.kind === 'stick')).id;
  const mixedProj = makeStandaloneProject(mixedLeverDesign);
  const mixedGroup = required(wireGroups(wirePanels(mixedProj))[0]);
  const mixedProp = proposeCatalogWiring(mixedProj, [
    {
      groupId: mixedGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'fa-187-to-5pin-lever-adapter'],
      partVariantOverrides: { [mixedStickId]: 'il-eurojoystick-2-d44x-187' },
    },
  ]);
  assert.equal(mixedProp.holds.length, 0, mixedProp.holds.join('; '));
  assert.equal(
    mixedProp.harnessEvaluations[mixedGroup.id]?.status,
    'review-required',
    'Unmeasured ground chain length keeps harness status at review-required even when adapted',
  );
  assert.ok(mixedProp.added.length > 0);
  const mixedTrace = traceRemovableModule(
    { ...mixedProj, wiring: mixedProp.nextWiring },
    mixedGroup.id,
  );
  assert.ok(
    mixedTrace.joystickTraces[0]?.connectors.some((c) => c.stage === 'lever-adapter'),
    'Mixed stick trace must identify the lever-only conversion adapter',
  );

  // Hybrid reference stick has both Coin (IL PSL-L) and Select (24 mm), which honestly compete for Brook Select pin.
  const hybridDesign = withButtonVariants(
    hybridFightStick(),
    'sanwa-obsf-30',
    'sanwa-obsf-30-110',
    'sanwa-obsf-24',
    'sanwa-obsf-24-110',
  );
  const hybridStickId = required(hybridDesign.parts.find((p) => p.kind === 'stick')).id;
  const hybridProj = makeStandaloneProject(hybridDesign);
  const hybridGroup = required(wireGroups(wirePanels(hybridProj))[0]);
  const hybridProp = proposeCatalogWiring(hybridProj, [
    {
      groupId: hybridGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'fa-187-to-5pin-lever-adapter'],
      partVariantOverrides: { [hybridStickId]: 'il-eurojoystick-2-d44x-187' },
    },
  ]);
  assert.ok(
    hybridProp.holds.some((h) => /already claimed by another lead/i.test(h)),
    'Duplicate Coin + Select on one Brook board must hold the second claim cleanly',
  );
  assert.ok(hybridProp.added.length >= 16);

  // 3. Blocked plugs: duplicate 20-pin headers & invalid plug prefix.
  const jpProj = makeStandaloneProject(japaneseFightStick());
  const jpGroup = required(wireGroups(wirePanels(jpProj))[0]);
  const dupHeader = proposeCatalogWiring(jpProj, [
    {
      groupId: jpGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'fa-ufb20pin-harness'],
    },
  ]);
  assert.ok(
    dupHeader.harnessEvaluations[jpGroup.id]?.issues.some(
      (i) => i.code === 'DUPLICATE_HEADER_CONFLICT',
    ),
  );
  assert.equal(dupHeader.added.length, 0);

  const badPlug = proposeCatalogWiring(jpProj, [
    {
      groupId: jpGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
      plugPrefix: 'BAD\nPLUG',
    },
  ]);
  assert.ok(badPlug.holds.some((h) => /single-line/i.test(h)));

  // 4. Unverified pinouts: Gen-5X, Gen-5W (battery conflict), Gen-5 Mini (solder pads), manual-encoder -> hold & idempotent!
  for (const unverifiedProfile of [
    'brook-gen5x-full',
    'brook-gen5w-full',
    'brook-gen5-mini',
    'manual-encoder',
  ] as const) {
    const p1 = proposeCatalogWiring(jpProj, [
      {
        groupId: jpGroup.id,
        profileId: unverifiedProfile,
        harnessIds: ['discrete-leads'],
      },
    ]);
    assert.equal(p1.added.length, 0, `${unverifiedProfile} must hold unlocked leads`);
    assert.ok(p1.holds.length > 0, `${unverifiedProfile} must emit hold message`);
    if (unverifiedProfile === 'brook-gen5w-full') {
      assert.ok(p1.holds.some((h) => /battery/i.test(h)));
    }
    const p2 = proposeCatalogWiring({ ...jpProj, wiring: p1.nextWiring }, [
      {
        groupId: jpGroup.id,
        profileId: unverifiedProfile,
        harnessIds: ['discrete-leads'],
      },
    ]);
    assert.equal(p2.changedCount, 0, `${unverifiedProfile} second pass must be idempotent`);
  }

  // 5. 24-button overflow on Brook Gen-5 (maxSignalInputs = 19) -> EXCEEDS_ENCODER_INPUTS!
  const base24 = defaultDesign();
  const sampleBtn = required(base24.parts.find((p) => p.kind === 'button'));
  const extraButtons: Component[] = Array.from({ length: 24 }, (_, idx) => ({
    ...sampleBtn,
    id: `btn${idx + 1}`,
    label: `B${idx + 1}`,
    x: 1.5 + (idx % 8) * 1.4,
    y: 1.5 + Math.floor(idx / 8) * 1.5,
    hardwareProfileId: 'sanwa-obsf-30',
    catalogVariantId: 'sanwa-obsf-30-110',
  }));
  const panel24 = normalizeDesign({
    ...base24,
    panel: { ...base24.panel, width: 16, depth: 10 },
    parts: extraButtons,
    groups: [],
  });
  const proj24 = makeStandaloneProject(panel24);
  const group24 = required(wireGroups(wirePanels(proj24))[0]);
  const overflowProp = proposeCatalogWiring(proj24, [
    {
      groupId: group24.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['discrete-leads'],
    },
  ]);
  assert.ok(
    overflowProp.harnessEvaluations[group24.id]?.issues.some(
      (i) => i.code === 'EXCEEDS_ENCODER_INPUTS',
    ),
    '24 buttons on Brook Gen-5 must emit EXCEEDS_ENCODER_INPUTS',
  );
  assert.ok(overflowProp.holds.some((h) => /19 documented signal inputs/i.test(h)));

  // 6. Unmeasured ground chain + insufficient ground chain!
  const unmeasuredGnd = proposeCatalogWiring(jpProj, [
    {
      groupId: jpGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  assert.equal(
    unmeasuredGnd.harnessEvaluations[jpGroup.id]?.returnCheck.reachStatus,
    'unmeasured-length',
  );
  assert.ok(unmeasuredGnd.serviceNotes.some((n) => /ground daisy-chain|unmeasured/i.test(n)));

  const shortGnd = proposeCatalogWiring(jpProj, [
    {
      groupId: jpGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
      harnessContext: { groundChainLengthIn: 4 },
    },
  ]);
  assert.equal(shortGnd.harnessEvaluations[jpGroup.id]?.returnCheck.reachStatus, 'insufficient');
  assert.ok(shortGnd.holds.some((h) => /Ground chain length/i.test(h)));
  assert.equal(shortGnd.added.length, 0);

  // 7. Switchless button body (il-psl-l-bare, switchIncluded: 'excluded') held + mechanical profile ID not inferred!
  const bodyOnlyDesign = withButtonVariants(defaultDesign(), 'il-a0211', 'il-psl-l-bare');
  const bodyProj = makeStandaloneProject(bodyOnlyDesign);
  const bodyGroup = required(wireGroups(wirePanels(bodyProj))[0]);
  const bodyProp = proposeCatalogWiring(bodyProj, [
    {
      groupId: bodyGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['fa-usa-wire-bundle'],
    },
  ]);
  assert.ok(bodyProp.holds.some((h) => /no switch installed/i.test(h)));

  // Mechanical profile ID in partVariantOverrides must stay unknown (never silently infer .187").
  const nonExactReqs = deriveGroupTerminalRequirements(
    makeStandaloneProject(defaultDesign()),
    required(wireGroups(wirePanels(makeStandaloneProject(defaultDesign())))[0]),
    { b1: 'il-a0211' },
  );
  const b1Req = required(nonExactReqs.find((r) => r.partId === 'b1'));
  assert.equal(b1Req.terminalType, 'unknown');
  assert.equal(b1Req.variantId, null);

  // 8. Platform conflict: Brook Gen-5 on Xbox Series X|S -> incompatible hold!
  const xboxProp = proposeCatalogWiring(jpProj, [
    {
      groupId: jpGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
      targetPlatform: 'xbox-series-xs',
    },
  ]);
  assert.equal(xboxProp.platformChecks[jpGroup.id]?.compatible, false);
  assert.ok(xboxProp.holds.some((h) => /Xbox/i.test(h)));
});

void test('Budget single-count reconciliation across combined/controller/cabinet scopes prevents double-counting, preserves quotes on original keys, and keeps legacy JSON v1 untouched', async () => {
  // 1. Legacy save without Encoder.meta remains 100% untouched.
  const legacy = await hardwareFixture('pico-r3');
  const legacyBefore = costItems(legacy, 'combined');
  const legacyCopy = structuredClone(legacyBefore);
  reconcileEncoderBudgetLines(legacy, legacyCopy, 'combined');
  assert.deepEqual(legacyCopy, legacyBefore);

  // 2. Mixed twin-stick dock: Brook Gen-5 + premade cable on P1, GP2040-CE Pico R3 + discrete leads on P2.
  const jp = japaneseFightStick();
  const dockBase = await buildDockProject({
    p1Design: jp,
    p2Design: jp,
    p1Board: 'brook-gen5-full',
    p2Board: 'pico-r3',
  });
  const groups = wireGroups(wirePanels(dockBase)).filter((g) => g.panel.id.startsWith('dock:'));
  const proposed = proposeCatalogWiring(dockBase, [
    {
      groupId: required(groups[0]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
    },
    {
      groupId: required(groups[1]).id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads', 'neutrik-nausb-w-ab'],
    },
  ]);
  const withUsb = attachElectronicsUsb(
    { ...dockBase, wiring: proposed.nextWiring },
    'bPlug',
    'microPlug',
    4,
  );

  // Link BOTH encoders to their installed 3D PCBs and record a saved quote on P1's wiring:board:* key first!
  const positions = hardwarePositions(withUsb);
  assert.equal(positions.length, 2);
  const p1Pos = required(positions[0]);
  const p2Pos = required(positions[1]);
  assert.ok(matchBoard(p1Pos, required(p1Pos.boards[0]), required(withUsb.wiring)).candidate);
  assert.ok(matchBoard(p2Pos, required(p2Pos.boards[0]), required(withUsb.wiring)).candidate);

  const p1EncKey = 'wiring:board:' + required(p1Pos.encoder).id;
  const beforeLinkBill = estimate(
    emptyBudget(),
    costItems(withUsb, 'combined'),
    costRevision(withUsb),
  );
  const p1QuoteRow = required(beforeLinkBill.lines.find((l) => l.id === p1EncKey));
  withUsb.budget = updateLine(emptyBudget(), p1QuoteRow, { price: 59.95, notes: 'Brook quote' });

  withUsb.wiring = mountEncoder(withUsb, p1Pos.panel.id, required(p1Pos.boards[0]).id);
  withUsb.wiring = mountEncoder(withUsb, p2Pos.panel.id, required(p2Pos.boards[0]).id);

  const combined = costItems(withUsb, 'combined');
  // Encoders single-counted on pcb:* (zero duplicate wiring:board:* rows).
  assert.equal(combined.filter((r) => r.id.startsWith('wiring:board:')).length, 0);
  assert.equal(combined.filter((r) => r.id.startsWith('pcb:controller-')).length, 2);

  // Saved quote on wiring:board:* is NEVER transferred to pcb:*; it stays on its original key as orphan!
  const afterLinkBill = estimate(required(withUsb.budget), combined, costRevision(withUsb));
  const orphanLine = required(afterLinkBill.lines.find((l) => l.id === p1EncKey));
  assert.equal(orphanLine.orphan, true);
  assert.equal(orphanLine.price, 59.95);
  const p1PcbLine = required(
    afterLinkBill.lines.find((l) => l.id.startsWith('pcb:') && l.id.endsWith(':pcb-p1')),
  );
  assert.equal(p1PcbLine.price, null, 'Quote must never transfer between keys');

  // Shared dock receiver row explicitly separated from per-player carried hardware.
  const receiver = combined.find((r) => r.id === 'dock:receiver');
  assert.ok(receiver && /Shared dock equipment/i.test(receiver.hint ?? ''));

  // P1 Brook premade harness counted once; P2 discrete leads stay in wiring:wire & wiring:ends WITHOUT counting P1's covered leads!
  const brookHarnessRow = combined.find(
    (r) => r.id === 'catalog:harness:brook-fighting-board-cable',
  );
  assert.equal(brookHarnessRow?.quantity, 1);
  const p2LinksCount = required(withUsb.wiring).links.filter(
    (l) => l.board === required(p2Pos.encoder).id,
  ).length;
  const endsRow = required(combined.find((r) => r.id === 'wiring:ends'));
  assert.equal(endsRow.quantity, 2 * p2LinksCount);
  assert.match(endsRow.source, /harness-covered excluded/);

  // Controller scope & cabinet scope do not duplicate encoders or leak out-of-scope harnesses.
  const ctrlScope = costItems(withUsb, 'controller');
  assert.equal(
    ctrlScope.some((r) => r.id.startsWith('catalog:harness:')),
    false,
  );
  const cabScope = costItems(withUsb, 'cabinet');
  assert.equal(cabScope.filter((r) => r.id.startsWith('pcb:controller-')).length, 0);

  // Fully harness-covered standalone stick suppresses wiring:wire, wiring:ends, wiring:plugs completely!
  const standaloneJp = makeStandaloneProject(jp);
  const standaloneGroup = required(wireGroups(wirePanels(standaloneJp))[0]);
  const standaloneWired = proposeCatalogWiring(standaloneJp, [
    {
      groupId: standaloneGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  const standaloneCosts = costItems(
    { ...standaloneJp, wiring: standaloneWired.nextWiring },
    'controller',
  );
  assert.equal(
    standaloneCosts.find((r) => r.id === 'catalog:harness:brook-fighting-board-cable')?.quantity,
    1,
  );
  assert.equal(
    standaloneCosts.find((r) => r.id === 'wiring:wire'),
    undefined,
  );
  assert.equal(
    standaloneCosts.find((r) => r.id === 'wiring:ends'),
    undefined,
  );
  assert.equal(
    standaloneCosts.find((r) => r.id === 'wiring:plugs'),
    undefined,
  );

  // Brook Gen-5 Mini & Gen-5W emit single-counted accessory holds even when leads are held!
  const miniWired = proposeCatalogWiring(standaloneJp, [
    {
      groupId: standaloneGroup.id,
      profileId: 'brook-gen5-mini',
      harnessIds: ['discrete-leads'],
    },
  ]);
  const miniCosts = costItems({ ...standaloneJp, wiring: miniWired.nextWiring }, 'controller');
  assert.equal(miniCosts.find((r) => r.id === 'catalog:accessory:mini-breakout')?.quantity, 1);
  assert.equal(miniCosts.filter((r) => r.id.startsWith('wiring:board:')).length, 1);

  const gen5wWired = proposeCatalogWiring(standaloneJp, [
    {
      groupId: standaloneGroup.id,
      profileId: 'brook-gen5w-full',
      harnessIds: ['discrete-leads'],
    },
  ]);
  const gen5wCosts = costItems({ ...standaloneJp, wiring: gen5wWired.nextWiring }, 'controller');
  assert.equal(gen5wCosts.find((r) => r.id === 'catalog:accessory:gen5w-battery')?.quantity, 1);
});

void test('3D PCB identity mismatch and cross-player locked ground chains are caught by traceRemovableModule and proposeCatalogWiring', async () => {
  const jp = japaneseFightStick();
  const base = await buildDockProject({
    p1Design: jp,
    p2Design: jp,
    p1Board: 'pico-r3', // Physically a Pico R3...
    p2Board: 'pico-r3',
  });
  const groups = wireGroups(wirePanels(base)).filter((g) => g.panel.id.startsWith('dock:'));
  const p1 = required(groups[0]);
  const p2 = required(groups[1]);

  // ...but Wiring assigns Brook Gen-5 to P1!
  const wired = proposeCatalogWiring(base, [
    {
      groupId: p1.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
    {
      groupId: p2.id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads'],
    },
  ]);
  const mismatchedProject: ArtProject = { ...base, wiring: wired.nextWiring };
  const traceP1 = traceRemovableModule(mismatchedProject, p1.id);
  assert.equal(detectEncoderProfileId(required(wired.nextWiring.boards[0])), 'brook-gen5-full');
  assert.ok(
    traceP1.issues.some((m) => /3D placement/i.test(m)),
    '3D Pico placement vs Brook Wiring encoder must surface an explicit identity mismatch',
  );

  // Inject a manual cross-player ground chain from P2 into P1 and verify both trace and proposal catch it!
  const crossGroundWiring = structuredClone(wired.nextWiring);
  const p1Gnd = required(
    crossGroundWiring.links.find(
      (l) => l.target.startsWith(p1.panel.id) && l.target.endsWith(':ground'),
    ),
  );
  const p2Gnd = required(
    crossGroundWiring.links.find(
      (l) => l.target.startsWith(p2.panel.id) && l.target.endsWith(':ground'),
    ),
  );
  const lockedCross: Link = {
    ...p2Gnd,
    pin: '',
    via: p1Gnd.id,
    length: 12,
  };
  delete lockedCross.auto;
  crossGroundWiring.links = crossGroundWiring.links.map((l) =>
    l.id === p2Gnd.id ? lockedCross : l,
  );
  const crossProj: ArtProject = {
    ...mismatchedProject,
    wiring: validateWiring(crossGroundWiring),
  };
  const crossTrace = traceRemovableModule(crossProj, p2.id);
  assert.equal(crossTrace.zeroCrossPlayerGround, false);
  assert.equal(crossTrace.siblingPreserved, false);

  const crossProposal = proposeCatalogWiring(crossProj, [
    {
      groupId: p2.id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads'],
    },
  ]);
  assert.ok(
    crossProposal.holds.some((h) => /crosses into|separate player grounds/i.test(h)),
    'Locked cross-player ground chain must emit explicit hold',
  );
  // Locked cross-player lead is preserved untouched for manual repair (not silently deleted).
  assert.equal(crossProposal.nextWiring.links.find((l) => l.id === lockedCross.id)?.via, p1Gnd.id);
});

void test('Empty / legacy wiring preview cancel is non-mutating', () => {
  const proj = makeStandaloneProject(japaneseFightStick());
  const before = JSON.stringify(proj);
  const group = required(wireGroups(wirePanels(proj))[0]);
  const proposal = proposeCatalogWiring(proj, [
    {
      groupId: group.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  assert.ok(proposal.changedCount > 0);
  assert.equal(
    JSON.stringify(proj),
    before,
    'proposeCatalogWiring must never mutate input project',
  );
  assert.deepEqual(proj.wiring ?? emptyWiring(), emptyWiring());
});

void test('HIGH #1: mixed Brook Gen-5 + Pico R3 dock with Neutrik NAUSB-W emits distinct internal USB-B and USB Micro-B cable rows', async () => {
  const jp = japaneseFightStick();
  const dockBase = await buildDockProject({
    p1Design: jp,
    p2Design: jp,
    p1Board: 'brook-gen5-full',
    p2Board: 'pico-r3',
  });
  const groups = wireGroups(wirePanels(dockBase)).filter((g) => g.panel.id.startsWith('dock:'));
  const proposed = proposeCatalogWiring(dockBase, [
    {
      groupId: required(groups[0]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
    },
    {
      groupId: required(groups[1]).id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads', 'neutrik-nausb-w-ab'],
    },
  ]);
  assert.equal(proposed.holds.length, 0, proposed.holds.join('; '));

  const combined = costItems({ ...dockBase, wiring: proposed.nextWiring }, 'combined');
  const usbB = combined.find((r) => r.id === 'catalog:usb:internal-cable:usb-b');
  const usbMicroB = combined.find((r) => r.id === 'catalog:usb:internal-cable:usb-micro-b');
  assert.equal(usbB?.quantity, 1);
  assert.match(usbB?.name ?? '', /USB-B/);
  assert.equal(usbMicroB?.quantity, 1);
  assert.match(usbMicroB?.name ?? '', /USB Micro-B/);
  assert.equal(combined.find((r) => r.id === 'catalog:usb:neutrik-nausb-w-ab')?.quantity, 2);
  assert.equal(combined.find((r) => r.id === 'catalog:usb:external-cable')?.quantity, 2);
});

void test('HIGH #2: hybrid premade harness + discrete-leads preserves wiring:wire and wiring:ends for uncovered .187" leads', () => {
  const baseJp = japaneseFightStick();
  const sampleAction = required(baseJp.parts.find((p) => p.kind === 'button'));
  const existingControls = baseJp.parts
    .filter((p) => p.kind !== 'stick')
    .map((p): Component => {
      if (p.kind === 'button') {
        return { ...p, hardwareProfileId: 'sanwa-obsf-30', catalogVariantId: 'sanwa-obsf-30-110' };
      }
      if (p.kind === 'auxiliary') {
        return { ...p, hardwareProfileId: 'sanwa-obsf-24', catalogVariantId: 'sanwa-obsf-24-110' };
      }
      return p;
    });
  const hybridDesign = normalizeDesign({
    ...baseJp,
    groups: [],
    parts: [
      ...existingControls,
      {
        ...sampleAction,
        id: 'b7-il',
        label: 'L1',
        x: sampleAction.x + 4.5,
        y: sampleAction.y,
        hardwareProfileId: 'il-a0211',
        catalogVariantId: 'il-psl-l-d44x-187',
      },
      {
        ...sampleAction,
        id: 'b8-il',
        label: 'L2',
        x: sampleAction.x + 4.5,
        y: sampleAction.y + 1.5,
        hardwareProfileId: 'il-a0211',
        catalogVariantId: 'il-psl-l-d44x-187',
      },
    ],
  });
  assert.equal(
    hybridDesign.parts.filter((p) => p.catalogVariantId === 'sanwa-obsf-30-110').length,
    6,
  );
  assert.equal(
    hybridDesign.parts.filter((p) => p.catalogVariantId === 'il-psl-l-d44x-187').length,
    2,
  );

  const proj = makeStandaloneProject(hybridDesign);
  const group = required(wireGroups(wirePanels(proj))[0]);
  const proposed = proposeCatalogWiring(proj, [
    {
      groupId: group.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'discrete-leads'],
    },
  ]);
  assert.equal(proposed.holds.length, 0, proposed.holds.join('; '));
  const wiredProj: ArtProject = { ...proj, wiring: proposed.nextWiring };
  const costs = costItems(wiredProj, 'controller');

  assert.equal(
    costs.find((r) => r.id === 'catalog:harness:brook-fighting-board-cable')?.quantity,
    1,
  );
  const wireRow = required(costs.find((r) => r.id === 'wiring:wire'));
  const endsRow = required(costs.find((r) => r.id === 'wiring:ends'));
  // 2 uncovered .187" buttons × (1 signal + 1 ground) = 4 uncovered links -> 8 terminations!
  assert.equal(endsRow.quantity, 8);
  assert.match(wireRow.source, /^4 discrete lead\(s\)/);
  assert.equal(reconcileWiringById(wiredProj).allConsistent, true);
});

void test('HIGH #3: proposeCatalogWiring rejects hard blockers & invalid/duplicate plugs before mutating boards, and clears stale pins on unverified swaps', async () => {
  const jp = japaneseFightStick();
  const proj = makeStandaloneProject(jp);
  const group = required(wireGroups(wirePanels(proj))[0]);
  const initial = proposeCatalogWiring(proj, [
    {
      groupId: group.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  assert.equal(initial.holds.length, 0);
  const wiredProj: ArtProject = { ...proj, wiring: initial.nextWiring };

  // (a) Switching wired Brook Gen-5 to Pico with brook-fighting-board-cable checked -> ZERO mutations!
  const badSwap = proposeCatalogWiring(wiredProj, [
    {
      groupId: group.id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  assert.equal(badSwap.changedCount, 0);
  assert.equal(badSwap.boardChanges.length, 0);
  assert.deepEqual(badSwap.nextWiring, initial.nextWiring);
  assert.ok(
    badSwap.harnessEvaluations[group.id]?.issues.some(
      (i) => i.code === 'ENCODER_HEADER_MISSING' && i.severity === 'blocker',
    ),
  );
  assert.ok(badSwap.holds.length > 0);

  // (b1) Invalid plugPrefix (control char / empty / whitespace) leaves boards & links untouched with changedCount === 0.
  for (const invalidPlug of ['BAD\nPLUG', '', '   ']) {
    const badPlugProp = proposeCatalogWiring(wiredProj, [
      {
        groupId: group.id,
        profileId: 'brook-gen5-full',
        harnessIds: ['brook-fighting-board-cable'],
        plugPrefix: invalidPlug,
      },
    ]);
    assert.equal(
      badPlugProp.changedCount,
      0,
      `Expected 0 changes for plug ${JSON.stringify(invalidPlug)}`,
    );
    assert.deepEqual(badPlugProp.nextWiring, initial.nextWiring);
    assert.ok(badPlugProp.holds.some((h) => /single-line/i.test(h)));
  }

  // (b2) Duplicate dock plug prefix leaves Slot 2 untouched with changedCount === 0.
  const dockBase = await buildDockProject({ p1Design: jp, p2Design: jp });
  const dockGroups = wireGroups(wirePanels(dockBase)).filter((g) => g.panel.id.startsWith('dock:'));
  const dockP1Only = proposeCatalogWiring(dockBase, [
    {
      groupId: required(dockGroups[0]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
      plugPrefix: 'SHARED-J20',
    },
  ]);
  assert.equal(dockP1Only.holds.length, 0);
  const dupDockPlug = proposeCatalogWiring({ ...dockBase, wiring: dockP1Only.nextWiring }, [
    {
      groupId: required(dockGroups[1]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
      plugPrefix: 'shared-j20',
    },
  ]);
  assert.equal(dupDockPlug.changedCount, 0);
  assert.equal(dupDockPlug.boardChanges.length, 0);
  assert.deepEqual(dupDockPlug.nextWiring, dockP1Only.nextWiring);
  assert.ok(dupDockPlug.holds.some((h) => /distinct plug label/i.test(h)));

  // (c) Switching wired Brook Gen-5 to brook-gen5x-full clears all unlocked Gen-5 pins (and preserves locked leads).
  const withLock = structuredClone(initial.nextWiring);
  const lockedLink = required(withLock.links.find((l) => l.pin));
  lockedLink.length = 10;
  lockedLink.slack = 2;
  assert.equal(isLocked(lockedLink), true);

  const swapToGen5x = proposeCatalogWiring({ ...proj, wiring: withLock }, [
    {
      groupId: group.id,
      profileId: 'brook-gen5x-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  assert.equal(
    detectEncoderProfileId(required(swapToGen5x.nextWiring.boards[0])),
    'brook-gen5x-full',
  );
  const unlockedAfter = swapToGen5x.nextWiring.links.filter((l) => !isLocked(l));
  assert.ok(unlockedAfter.length > 0);
  assert.ok(
    unlockedAfter.every((l) => l.pin === ''),
    'Every unlocked Gen-5 pin assignment must be cleared when switching to unverified brook-gen5x-full',
  );
  assert.equal(
    swapToGen5x.nextWiring.links.find((l) => l.id === lockedLink.id)?.pin,
    lockedLink.pin,
    'Locked lead must remain untouched',
  );

  // Second identical pass on brook-gen5x-full must remain idempotent.
  const secondGen5x = proposeCatalogWiring({ ...proj, wiring: swapToGen5x.nextWiring }, [
    {
      groupId: group.id,
      profileId: 'brook-gen5x-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  assert.equal(secondGen5x.changedCount, 0);
});

void test('HIGH #5: unwired dock catalog board (brook-gen5-mini in Slot 1) emits zero rows in standalone controller scope', async () => {
  const jp = japaneseFightStick();
  const dockBase = await buildDockProject({ p1Design: jp, p2Design: jp });
  const dockGroups = wireGroups(wirePanels(dockBase)).filter((g) => g.panel.id.startsWith('dock:'));
  const miniSlot1 = proposeCatalogWiring(dockBase, [
    {
      groupId: required(dockGroups[0]).id,
      profileId: 'brook-gen5-mini',
      harnessIds: ['discrete-leads', 'neutrik-nausb-w-ab'],
    },
  ]);
  assert.equal(miniSlot1.added.length, 0);
  assert.equal(miniSlot1.nextWiring.boards.length, 1);

  const proj: ArtProject = { ...dockBase, wiring: miniSlot1.nextWiring };
  const controllerRows = costItems(proj, 'controller');
  assert.equal(
    controllerRows.some((r) => r.id.startsWith('wiring:board:') || r.id.startsWith('catalog:')),
    false,
    'Unwired dock board must not leak any encoder, accessory, or harness rows into controller scope',
  );
  const cabinetRows = costItems(proj, 'cabinet');
  assert.equal(
    cabinetRows.some((r) => r.id.startsWith('wiring:board:') || r.id.startsWith('catalog:')),
    false,
    'Unwired dock board must not leak into cabinet-only scope',
  );
  const combinedRows = costItems(proj, 'combined');
  assert.equal(combinedRows.filter((r) => r.id.startsWith('wiring:board:')).length, 1);
  assert.equal(combinedRows.find((r) => r.id === 'catalog:accessory:mini-breakout')?.quantity, 1);
});

void test('MEDIUM #7: shared PCB placement ID (b1) across dock slots annotates only each slot own pcb row', async () => {
  const jp = japaneseFightStick();
  const dockBase = await buildDockProject({
    p1Design: jp,
    p2Design: jp,
    p1Board: 'brook-gen5-full',
    p2Board: 'pico-r3',
    p1BoardId: 'b1',
    p2BoardId: 'b1',
  });
  const dockGroups = wireGroups(wirePanels(dockBase)).filter((g) => g.panel.id.startsWith('dock:'));
  const proposed = proposeCatalogWiring(dockBase, [
    {
      groupId: required(dockGroups[0]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
    {
      groupId: required(dockGroups[1]).id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads'],
    },
  ]);
  const withUsb = attachElectronicsUsb(
    { ...dockBase, wiring: proposed.nextWiring },
    'bPlug',
    'microPlug',
    4,
  );
  const positions = hardwarePositions(withUsb);
  assert.equal(positions.length, 2);
  const p1Pos = required(positions[0]);
  const p2Pos = required(positions[1]);
  assert.equal(required(p1Pos.boards[0]).id, 'b1');
  assert.equal(required(p2Pos.boards[0]).id, 'b1');

  withUsb.wiring = mountEncoder(withUsb, p1Pos.panel.id, 'b1');
  withUsb.wiring = mountEncoder(withUsb, p2Pos.panel.id, 'b1');

  const combined = costItems(withUsb, 'combined');
  const p1Pcb = required(combined.find((r) => r.id === `pcb:${p1Pos.physical}:b1`));
  const p2Pcb = required(combined.find((r) => r.id === `pcb:${p2Pos.physical}:b1`));
  assert.match(p1Pcb.hint ?? '', /brook-gen5-full/);
  assert.doesNotMatch(p1Pcb.hint ?? '', /gp2040-pico-r3/);
  assert.match(p2Pcb.hint ?? '', /gp2040-pico-r3/);
  assert.doesNotMatch(p2Pcb.hint ?? '', /brook-gen5-full/);
});

void test('MEDIUM #8: Electronics NAUSB-W count subtracts accurately without under-counting and Electronics USB cables are never double-counted', async () => {
  const jp = japaneseFightStick();
  const dockBase = await buildDockProject({
    p1Design: jp,
    p2Design: jp,
    p1Board: 'brook-gen5-full',
    p2Board: 'pico-r3',
  });
  const dockGroups = wireGroups(wirePanels(dockBase)).filter((g) => g.panel.id.startsWith('dock:'));
  const proposed = proposeCatalogWiring(dockBase, [
    {
      groupId: required(dockGroups[0]).id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
    },
    {
      groupId: required(dockGroups[1]).id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads', 'neutrik-nausb-w-ab'],
    },
  ]);

  // (b) Both players have Electronics NAUSB-W (qty 2) AND Electronics internal/external USB cables -> zero duplicates!
  const bothElec = attachElectronicsUsb(
    { ...dockBase, wiring: proposed.nextWiring },
    'bPlug',
    'microPlug',
    4,
  );
  const bothCosts = costItems(bothElec, 'combined');
  assert.equal(
    bothCosts.find((r) => r.id === 'electronics:connector:Neutrik NAUSB-W')?.quantity,
    2,
  );
  assert.equal(
    bothCosts.find((r) => r.id === 'catalog:usb:neutrik-nausb-w-ab'),
    undefined,
  );
  assert.equal(
    bothCosts.some((r) => r.id.startsWith('catalog:usb:internal-cable:')),
    false,
    'Electronics internal USB cables must suppress duplicate catalog internal USB cable rows',
  );
  assert.equal(
    bothCosts.find((r) => r.id === 'catalog:usb:external-cable'),
    undefined,
    'Electronics external USB cables must suppress duplicate catalog external USB cable rows',
  );

  // (a) 1 Electronics NAUSB-W (P1 only) + 2 catalog NAUSB-W selections -> total 2 counted (1 electronics + 1 catalog),
  // and P2's unmodeled USB cables stay emitted without double-counting P1!
  const p1OnlyElec = structuredClone(bothElec);
  const plan = required(p1OnlyElec.cabinet?.electronics);
  const p2BoardId = required(proposed.nextWiring.boards[1]).id;
  const p2EncDev = plan.devices.find((d) => d.part === 'encoder:' + p2BoardId);
  const p2PlugDev = plan.devices.find(
    (d) => d.kind === 'plug' && d.part === 'panel:' + required(dockGroups[1]).panel.id,
  );
  const dropIds = new Set([p2EncDev?.id, p2PlugDev?.id].filter((v): v is string => !!v));
  plan.leads = plan.leads.filter((l) => !dropIds.has(l.from) && !dropIds.has(l.to));

  const partialCosts = costItems(p1OnlyElec, 'combined');
  assert.equal(
    partialCosts.find((r) => r.id === 'electronics:connector:Neutrik NAUSB-W')?.quantity,
    1,
  );
  assert.equal(
    partialCosts.find((r) => r.id === 'catalog:usb:neutrik-nausb-w-ab')?.quantity,
    1,
    '2 catalog NAUSB-W minus 1 Electronics NAUSB-W must emit 1 remaining catalog NAUSB-W (total 2)',
  );
  assert.equal(
    partialCosts.find((r) => r.id === 'catalog:usb:internal-cable:usb-b'),
    undefined,
    'P1 internal USB-B cable already modeled in Electronics must not double-count',
  );
  assert.equal(
    partialCosts.find((r) => r.id === 'catalog:usb:internal-cable:usb-micro-b')?.quantity,
    1,
    'P2 unmodeled internal USB Micro-B cable must remain counted',
  );
  assert.equal(
    partialCosts.find((r) => r.id === 'catalog:usb:external-cable')?.quantity,
    1,
    'Only P2 unmodeled external USB cable must remain counted',
  );
});

void test('MEDIUM #9 & #12: reconcileWiringById succeeds on Brook premade harness and wireReconciliationRevision tracks board.meta changes', () => {
  const proj = makeStandaloneProject(japaneseFightStick());
  const group = required(wireGroups(wirePanels(proj))[0]);
  const brookOnly = proposeCatalogWiring(proj, [
    {
      groupId: group.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  const wiredBrook: ArtProject = { ...proj, wiring: brookOnly.nextWiring };
  const recon = reconcileWiringById(wiredBrook);
  assert.equal(recon.allConsistent, true, recon.mismatches.join('; '));

  const revBefore = wireReconciliationRevision(wiredBrook);
  const withNeutrik = proposeCatalogWiring(wiredBrook, [
    {
      groupId: group.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
    },
  ]);
  const revAfter = wireReconciliationRevision({ ...proj, wiring: withNeutrik.nextWiring });
  assert.notEqual(
    revAfter,
    revBefore,
    'wireReconciliationRevision must change when board.meta harness/USB selections change',
  );
});

void test('MEDIUM #10: deriveGroupTerminalRequirements handles Object.prototype part IDs without crashing', () => {
  const base = defaultDesign();
  const sampleBtn = required(base.parts.find((p) => p.kind === 'button'));
  const protoDesign = normalizeDesign({
    ...base,
    parts: [
      {
        ...sampleBtn,
        id: 'toString',
        label: 'Action 1',
        hardwareProfileId: 'sanwa-obsf-30',
        catalogVariantId: 'sanwa-obsf-30-110',
      },
      {
        ...sampleBtn,
        id: 'constructor',
        label: 'Action 2',
        x: sampleBtn.x + 1.5,
        hardwareProfileId: 'il-a0211',
        catalogVariantId: 'il-psl-l-d44x-187',
      },
    ],
    groups: [],
  });
  const protoProj = makeStandaloneProject(protoDesign);
  const ctrlGroup = required(wireGroups(wirePanels(protoProj))[0]);
  const ctrlReqs = deriveGroupTerminalRequirements(protoProj, ctrlGroup, {});
  assert.equal(ctrlReqs.length, 2);

  // Also test the non-design (players/parts) fallback branch with prototype keys.
  const syntheticGroup = {
    ...ctrlGroup,
    panel: { ...ctrlGroup.panel, id: 'players:cab-1' },
    targets: [
      {
        panel: 'players:cab-1',
        id: 'players:cab-1:toString:input',
        part: 'toString',
        name: 'Proto 1',
        label: 'Signal',
        kind: 'signal' as const,
        hardware: 'button',
        x: 1,
        y: 1,
        diameter: 1.18,
      },
      {
        panel: 'players:cab-1',
        id: 'players:cab-1:constructor:input',
        part: 'constructor',
        name: 'Proto 2',
        label: 'Signal',
        kind: 'signal' as const,
        hardware: 'button',
        x: 2.5,
        y: 1,
        diameter: 1.18,
      },
    ],
  };
  const deckReqs = deriveGroupTerminalRequirements(protoProj, syntheticGroup, {});
  assert.equal(deckReqs.length, 2);
  assert.equal(required(deckReqs[0]).terminalType, 'unknown');
  assert.equal(required(deckReqs[1]).terminalType, 'unknown');
});
