import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  emptyArtwork,
  newLayer,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { artFaces } from '../../.build/editor/editor/art-masks.mjs';
import { ArtState } from '../../.build/editor/editor/art-state.mjs';
import { labelPlan } from '../../.build/editor/editor/assembly-labels-model.mjs';
import { traceModel } from '../../.build/editor/editor/assembly-trace-model.mjs';
import { detachableHarnessPlans } from '../../.build/editor/editor/auto-wire-harness.mjs';
import { proposeWiring, wireGroups } from '../../.build/editor/editor/auto-wire-model.mjs';
import { reconcileWiringById } from '../../.build/editor/editor/auto-wire-reconcile.mjs';
import { publicCopy, sharedProject } from '../../.build/editor/editor/build-privacy.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import {
  activeConfiguration,
  addDockConfiguration,
  addRacingConfiguration,
  dockConfigurations,
  evaluateRacingCompatibility,
  selectConfiguration,
} from '../../.build/editor/editor/dock-config-model.mjs';
import {
  margins,
  parseDock,
  pinEnclosure,
  serializeDock,
  sourceOf,
  type Dock,
  type RacingMountSpec,
  type Slot,
} from '../../.build/editor/editor/dock-model.mjs';
import {
  changeoverGuideHtml,
  reconcileModularPurchases,
} from '../../.build/editor/editor/dock-reconcile.mjs';
import {
  inactiveDockPanelIds,
  snapshotActiveConfiguration,
  switchProjectConfiguration,
} from '../../.build/editor/editor/dock-restore.mjs';
import {
  previewConfigurationSwap,
  previewSlotSwap,
} from '../../.build/editor/editor/dock-swap-checks.mjs';
import {
  previewEnclosureUpgrade,
  reference,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import { canonicalJson, enclosureDigest } from '../../.build/editor/editor/enclosure-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { linkRecord } from '../../.build/editor/editor/ready-storage.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { gpEncoder, wiringChecks } from '../../.build/editor/editor/wire-model.mjs';
import { wireSchedule } from '../../.build/editor/editor/wire-output.mjs';
import { cabinetPanels, wirePanels } from '../../.build/editor/editor/wire-targets.mjs';
import { checkModularIIAudit } from '../../scripts/modular-controls-ii-audit.mts';
import { required } from '../tooling-helpers.mts';

const preset = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));

async function dockOf(presetId: 'dock' | 'dock-32' | 'dock-43') {
  const cab = await preset(presetId);
  const src = cab.mount?.source;
  assert.equal(src?.kind, 'arcade-builders-dock');
  return { cab, dock: src };
}

void test('#733 Modular Controls II · 51-preset compatibility & changeover audit passes', () =>
  checkModularIIAudit());

void test('#747 Save fighting, twin-stick, and gated wheel+pedal configurations without mutating master cases or legacy v1 saves', async () => {
  const { dock: legacyV1 } = await dockOf('dock');
  assert.equal(legacyV1.schemaVersion, 1);
  const v1Json = await serializeDock(legacyV1);
  const reopenedV1 = await parseDock(v1Json);
  assert.equal(reopenedV1.schemaVersion, 1);
  assert.deepEqual(reopenedV1, legacyV1, 'Legacy v1 single-config dock must round-trip untouched');

  const masterBefore = structuredClone(legacyV1.sources);
  // 1. Add Move/Fire twin-stick alternative on same receiver
  const { dock: withTwin, configuration: twinCfg } = await addDockConfiguration(legacyV1, {
    kind: 'twin-stick',
  });
  assert.equal(withTwin.schemaVersion, 2);
  assert.equal(dockConfigurations(withTwin).length, 2);
  assert.equal(twinCfg.kind, 'twin-stick');
  assert.equal(twinCfg.slots.length, 2);
  // Master enclosures stay untouched and Fight config remains active
  assert.deepEqual(
    withTwin.sources.slice(0, masterBefore.length),
    masterBefore,
    'Master fight stick snapshots must remain untouched',
  );
  // Twin-stick enclosures have distinct Move & Fire sticks
  for (const s of twinCfg.slots) {
    const enc = sourceOf(withTwin, s);
    const stickLabels = enc.source.design.parts
      .filter((p) => p.kind === 'stick')
      .map((p) => p.label);
    assert.deepEqual(stickLabels, ['Move', 'Fire']);
  }

  // 2. Compatible wheel+pedal configuration permitted ONLY when all measured mounting inputs pass
  const baseEnc = sourceOf(legacyV1, required(legacyV1.slots[0]));
  const wheelBase = reference(structuredClone(baseEnc));
  wheelBase.id = crypto.randomUUID();
  wheelBase.label = 'Compact Wheel Pod';
  if (wheelBase.body.kind === 'rectangular') {
    wheelBase.body.width = 12;
    wheelBase.body.depth = 10;
  }
  const wheelSrc = await pinEnclosure((await previewEnclosureUpgrade(wheelBase)).after);
  const measuredReceiverDock: Dock = {
    ...withTwin,
    receiver: {
      ...withTwin.receiver,
      width: 36,
      depth: 16,
      height: 14,
      loss: margins(0.125),
      gap: margins(0.125),
      between: 0.25,
    },
  };
  const slotTemplate: Omit<Slot, 'id' | 'digest'> = {
    label: 'Wheel Deck',
    orientation: 'front',
    at: { x: 10, y: 1, z: 0.5 },
    growth: margins(0.0625),
    path: { face: 'front', distance: 12 },
    support: null,
    locator: null,
    retained: 'yes',
    cable: 'disconnected',
    release: null,
    connector: null,
    service: null,
  };
  const goodRacing: RacingMountSpec = {
    wheelWidth: 12,
    wheelDepth: 10,
    wheelHeight: 11,
    wheelClampThickness: 1.25,
    pedalWidth: 14,
    pedalDepth: 14,
    pedalHeight: 8,
    floorBayWidth: 22,
    floorBayDepth: 18,
    floorBayHeight: 14,
    rigidSupport: 'measured',
    restraint: 'secured',
    pitchDegrees: 12,
  };
  const okRace = await addRacingConfiguration(
    measuredReceiverDock,
    goodRacing,
    wheelSrc,
    slotTemplate,
  );
  assert.equal(okRace.ok, true);
  if (!okRace.ok) return;
  assert.equal(dockConfigurations(okRace.dock).length, 3);
  assert.equal(okRace.configuration.kind, 'racing');

  // 3. Incompatible mounting arrangements (too narrow, missing support, steep pitch, unknown pedal bay) MUST be blocked
  const badRacing: RacingMountSpec = {
    ...goodRacing,
    wheelWidth: 42,
    floorBayWidth: 10,
    rigidSupport: 'missing',
    restraint: 'missing',
    pitchDegrees: 32,
  };
  const blocked = await addRacingConfiguration(
    measuredReceiverDock,
    badRacing,
    wheelSrc,
    slotTemplate,
  );
  assert.equal(blocked.ok, false);
  assert.equal(blocked.compatibility.status, 'blocked-conflict');
  assert.ok(blocked.compatibility.conflicts.some((c) => c.id === 'wheel-width'));
  assert.ok(blocked.compatibility.conflicts.some((c) => c.id === 'pedal-width'));
  assert.ok(blocked.compatibility.conflicts.some((c) => c.id === 'rigid-support'));
  assert.ok(blocked.compatibility.conflicts.some((c) => c.id === 'restraint'));
  assert.ok(blocked.compatibility.conflicts.some((c) => c.id === 'pitch'));

  const unmeasured = evaluateRacingCompatibility(measuredReceiverDock.receiver, {
    ...goodRacing,
    floorBayDepth: null,
  });
  assert.equal(unmeasured.permitted, false);
  assert.equal(unmeasured.status, 'incomplete-unknown');
  assert.ok(unmeasured.unknowns.some((u) => u.id === 'pedal-depth'));

  // 4. Selecting any saved configuration round-trips via Dock v2 JSON cleanly
  const selectedTwin = await selectConfiguration(okRace.dock, twinCfg.id);
  const v2RoundTrip = await parseDock(await serializeDock(selectedTwin));
  assert.equal(v2RoundTrip.schemaVersion, 2);
  assert.equal(v2RoundTrip.activeConfigurationId, twinCfg.id);
  assert.equal(dockConfigurations(v2RoundTrip).length, 3);
});

void test('#748 Pre-apply swap preview catches too-wide case, blocked release box, and unknown clearance while keeping Cancel atomic', async () => {
  const { dock } = await dockOf('dock-32');
  const beforeJson = await serializeDock(dock);
  const p1 = required(dock.slots[0]);
  const p2 = required(dock.slots[1]);

  // 1. Measured valid swap on same receiver: 0 conflicts
  const { dock: withTwin, configuration: twinCfg } = await addDockConfiguration(dock, {
    kind: 'twin-stick',
  });
  const cleanPreview = await previewConfigurationSwap(withTwin, twinCfg.id);
  assert.equal(cleanPreview.canApply, true);
  assert.equal(cleanPreview.conflicts.length, 0);

  // 2. Too-wide replacement case on Stick 2 -> MUST report Right/neighbor conflict and block apply
  const wideBase = reference(structuredClone(sourceOf(dock, p2)));
  wideBase.id = crypto.randomUUID();
  wideBase.label = 'Oversized 24in Case';
  if (wideBase.body.kind === 'rectangular') wideBase.body.width = 24;
  const wideSrc = await pinEnclosure((await previewEnclosureUpgrade(wideBase)).after);
  const widePreview = await previewSlotSwap(dock, p2.id, wideSrc);
  assert.equal(widePreview.canApply, false, 'Wider module must never be silently allowed to fit');
  assert.equal(widePreview.verdict, 'blocked-conflict');
  assert.ok(widePreview.conflicts.some((c) => c.category === 'seated-fit'));
  assert.ok(
    widePreview.affectedSides.some((s) => /Right|Stick/i.test(s)),
    'Conflict must name affected side: ' + widePreview.affectedSides.join(', '),
  );

  // 3. Blocked release access box (colliding with Stick 1 OR extending past receiver wall) -> MUST block apply
  const releaseBlocked = await previewSlotSwap(dock, p2.id, wideSrc, {
    release: { x: p1.at.x + 1, y: p1.at.y + 1, z: 0.5, width: 3, depth: 3, height: 2 },
    retained: 'no',
  });
  assert.equal(releaseBlocked.canApply, false);
  assert.ok(
    releaseBlocked.conflicts.some((c) => c.category === 'latch-release'),
    'Blocked release / disengaged latch must surface under latch-release',
  );

  // 4. Unknown clearance (missing tolerances / receiver height) -> MUST report explicit unknowns
  const unknownDock: Dock = {
    ...dock,
    receiver: { ...dock.receiver, height: null, gap: margins(null) },
  };
  const unknownPreview = await previewSlotSwap(unknownDock, p1.id, wideSrc);
  assert.ok(unknownPreview.unknowns.length > 0);
  assert.ok(
    unknownPreview.unknowns.some((u) => /unknown|missing/i.test(u.detail)),
    'Unknown measurements must be stated explicitly',
  );

  // 5. Rejecting / canceling never mutates the active dock, sibling stick, or serialized JSON
  assert.equal(await serializeDock(dock), beforeJson);
});

void test('#749 Lossless Fighting -> Twin-Sticks -> Fighting changeover restores hardware, artwork, wiring, mount plans & workshop across private ZIP backup + privacy scrubbing', async () => {
  for (const dockId of ['dock', 'dock-32', 'dock-43'] as const) {
    const { cab, dock: baseDock } = await dockOf(dockId);
    const { dock: v2Dock, configuration: twinCfg } = await addDockConfiguration(baseDock, {
      kind: 'twin-stick',
    });
    const fightId = activeConfiguration(v2Dock).id;
    const twinId = twinCfg.id;

    // Build cabinet with v2 dock and verified mount support/restraint for Fighting
    const fightCab = structuredClone(cab);
    const m = required(fightCab.mount);
    m.source = v2Dock;
    m.digest = await enclosureDigest(canonicalJson(v2Dock));
    m.support = 'measured';
    m.restraint = 'secured';

    // Wire Fighting (both sticks independently) + add controller artwork + record Fighting workshop
    const panelsF = cabinetPanels(fightCab);
    const groupsF = wireGroups(panelsF).filter((g) => g.panel.id.startsWith('dock:'));
    const boardsF = groupsF.map(() => gpEncoder());
    const wireF = proposeWiring(
      { boards: boardsF, links: [] },
      panelsF,
      groupsF.map((g, i) => ({
        group: g.id,
        board: required(boardsF[i]).id,
        prefix: 'F-P' + (i + 1),
        chain: true,
      })),
    );
    const fightWiring = structuredClone(wireF.wiring);
    // Add a custom measured route bend on Stick 1 wire 0
    required(fightWiring.links[0]).route = [{ x: 2.5, y: 3.5 }];
    required(fightWiring.links[0]).length = 11.5;
    required(fightWiring.links[0]).slack = 3;

    const facesF = artFaces(defaultDesign(), fightCab);
    const p1Face = required(
      facesF.find((f) => f.id === 'controller-' + required(v2Dock.slots[0]).id),
    );
    const fightLayer = newLayer('text', [p1Face]);
    fightLayer.text = 'FIGHT P1';

    const snapF = await cabinetSnapshot(fightCab);
    const fightWs = await linkRecord(snapF.doc, newWorkshop(snapF.doc, snapF.digest));

    const project0: ArtProject = {
      version: 1,
      design: defaultDesign(),
      cabinet: fightCab,
      workshop: fightWs,
      wiring: fightWiring,
      artwork: { ...emptyArtwork(), layers: [fightLayer] },
    };

    const fightBefore = snapshotActiveConfiguration(project0);
    assert.equal(fightBefore.controllers.length, 2);
    assert.equal(fightBefore.wireLinkIds.length, 42);
    assert.equal(fightBefore.artworkLayerIds.length, 1);
    assert.equal(fightBefore.workshopRevision, fightWs.revision);

    // Switch Fighting -> Twin-Sticks
    const toTwin = await switchProjectConfiguration(project0, twinId);
    assert.equal(toTwin.ok, true);
    assert.ok(
      toTwin.project.inactiveWorkshops?.[fightId],
      'Fighting workshop must be preserved while inactive',
    );
    assert.equal(toTwin.project.workshop, undefined);

    // Verify dormant Fighting wiring produces ZERO "Removed control" warnings while Twin-Sticks is active!
    const twinPanels = wirePanels(toTwin.project);
    const twinChecks = wiringChecks(required(toTwin.project.wiring), twinPanels);
    assert.ok(
      !twinChecks.some((c) => /Removed/i.test(c.message)),
      dockId + ' dormant Fighting links must not appear as Removed control during Twin-Sticks',
    );
    assert.equal(
      wireSchedule(required(toTwin.project.wiring), twinPanels, 'in').length,
      0,
      dockId +
        ' active wire schedule during unwired Twin-Sticks must exclude dormant Fighting wires',
    );
    assert.equal(inactiveDockPanelIds(toTwin.project.cabinet).length, 2);

    // Wire Twin-Sticks independently on its own encoders too!
    const groupsT = wireGroups(twinPanels).filter((g) => g.panel.id.startsWith('dock:'));
    const boardsT = groupsT.map(() => gpEncoder());
    const wireT = proposeWiring(
      {
        boards: [...required(toTwin.project.wiring).boards, ...boardsT],
        links: required(toTwin.project.wiring).links,
      },
      twinPanels,
      groupsT.map((g, i) => ({
        group: g.id,
        board: required(boardsT[i]).id,
        prefix: 'T-P' + (i + 1),
        chain: true,
      })),
    );
    assert.equal(
      wireT.holds.length,
      0,
      dockId + ' twin-stick Move/Fire must auto-wire with 0 holds under #732',
    );
    const twinWiredProject: ArtProject = { ...toTwin.project, wiring: wireT.wiring };
    const twinHarness = detachableHarnessPlans(twinWiredProject);
    assert.equal(twinHarness.length, 2);
    assert.ok(
      twinHarness.every((h) => h.mismatchReasons.length === 0),
      dockId + ' twin-stick harness plans must not conflict with dormant Fighting leads',
    );
    const twinReconcile = reconcileWiringById(twinWiredProject, 'in');
    assert.equal(
      twinReconcile.allConsistent,
      true,
      dockId + ' wire-ID reconciliation must stay consistent with dormant Fighting leads',
    );

    // Export full private project JSON & reopen in fresh profile (validateProject)
    const reopened = await validateProject(JSON.parse(JSON.stringify(twinWiredProject)));
    assert.ok(
      reopened.inactiveWorkshops?.[fightId],
      'Private backup must preserve inactive workshop',
    );

    // Switch Twin-Sticks -> Fighting on reopened project!
    const backToFight = await switchProjectConfiguration(reopened, fightId);
    assert.equal(backToFight.ok, true);
    assert.equal(backToFight.restoredWorkshopStatus, 'restored-current');
    const fightAfter = snapshotActiveConfiguration(backToFight.project);
    assert.deepEqual(
      fightAfter,
      fightBefore,
      dockId + ' Fight -> Twin -> Fight must restore identically',
    );

    // Verify editing receiver while inactive keeps Fighting workshop revision-bound check STALE until reviewed!
    const editedTwin = structuredClone(twinWiredProject);
    if (editedTwin.cabinet?.mount?.source.kind === 'arcade-builders-dock') {
      editedTwin.cabinet.mount.source.receiver.datum = 'Updated shop datum';
      editedTwin.cabinet.mount.digest = await enclosureDigest(
        canonicalJson(editedTwin.cabinet.mount.source),
      );
    }
    const backAfterEdit = await switchProjectConfiguration(editedTwin, fightId);
    assert.equal(backAfterEdit.ok, true);
    assert.equal(
      backAfterEdit.restoredWorkshopStatus,
      'stale-needs-review',
      'Changed geometry must keep revision-bound workshop stale until reviewed',
    );
    assert.equal(backAfterEdit.project.workshop, undefined);

    // Verify shared/public export scrubs private inactiveWorkshops & resets mount checks cleanly
    const redacted = await sharedProject(twinWiredProject, publicCopy());
    assert.equal(redacted.workshop, undefined);
    assert.equal(redacted.inactiveWorkshops, undefined);
    assert.equal(redacted.cabinet?.mount?.support, 'unknown');
    assert.equal(redacted.cabinet?.mount?.restraint, 'unknown');
  }
});

void test('#750 Reconcile shared-once vs configuration-specific purchases and generate escaped printable changeover guide', async () => {
  const { cab, dock: baseDock } = await dockOf('dock-43');
  const { dock: v2Dock, configuration: twinCfg } = await addDockConfiguration(baseDock, {
    kind: 'twin-stick',
  });
  const fightId = activeConfiguration(v2Dock).id;
  const twinId = twinCfg.id;

  const cabV2 = structuredClone(cab);
  const m = required(cabV2.mount);
  // Test XSS/HTML escaping on receiver datum without mutating frozen v2Dock
  const customDock = structuredClone(v2Dock);
  customDock.receiver.datum = 'Shelf <Rear & Left>';
  m.source = customDock;
  m.digest = await enclosureDigest(canonicalJson(customDock));

  const project: ArtProject = {
    version: 1,
    design: defaultDesign(),
    cabinet: cabV2,
    artwork: emptyArtwork(),
  };

  const rec = await reconcileModularPurchases(project);
  assert.ok(rec.sharedCount > 0, 'Shared cabinet items must be listed');
  assert.equal(
    rec.sharedOnce.filter((r) => r.id === 'dock:receiver').length,
    1,
    'Dock receiver must be counted exactly once',
  );
  assert.equal(
    rec.sharedOnce.filter((r) => r.id === 'display:main').length,
    1,
    'Main display must be counted exactly once',
  );
  assert.equal(rec.perConfiguration.length, 2);
  const fightBreakdown = required(rec.perConfiguration.find((c) => c.configId === fightId));
  const twinBreakdown = required(rec.perConfiguration.find((c) => c.configId === twinId));
  assert.ok(fightBreakdown.uniqueItems.length > 0, 'Fighting must have unique module items');
  assert.ok(twinBreakdown.uniqueItems.length > 0, 'Twin sticks must have unique module items');

  const html = await changeoverGuideHtml(project, fightId, twinId, 'in');
  assert.match(html, /Modular Changeover Guide/);
  assert.match(html, /Power down and unplug outgoing harnesses/);
  assert.match(html, /Release latches and remove outgoing modules/);
  assert.match(html, /Inspect receiver and seat incoming modules/);
  assert.match(html, /Reconnect harnesses and verify retention/);
  assert.match(html, /Unplugging test:/);
  assert.match(html, /Removal test:/);
  assert.match(html, /Replacement test:/);
  assert.match(html, /Reconnection test:/);
  assert.match(html, /Shared once across cabinet &amp; receiver:/);
  assert.ok(html.includes('Shelf &lt;Rear &amp; Left&gt;'), 'User text must be HTML-escaped');
  assert.ok(!html.includes('<Rear'), 'Raw unescaped angle brackets must never appear');
  assert.ok(html.includes('Content-Security-Policy'), 'Offline guide must include strict CSP');
  assert.ok(html.includes('prefers-color-scheme:dark'), 'Offline guide must support dark mode');
});

void test('#733 Adversarial review regressions: stale inactiveWorkshop import, dormant wiring isolation, accurate purchase reconciliation, strict racing gate, and previewSlotSwap preservation', async () => {
  const { cab, dock: baseDock } = await dockOf('dock');
  const { dock: v2Dock, configuration: twinCfg } = await addDockConfiguration(baseDock, {
    kind: 'twin-stick',
  });
  const fightId = activeConfiguration(v2Dock).id;
  const twinId = twinCfg.id;

  const cabV2 = structuredClone(cab);
  const m = required(cabV2.mount);
  m.source = v2Dock;
  m.digest = await enclosureDigest(canonicalJson(v2Dock));

  // Wire Fighting sticks, record Fighting workshop, then switch to Twin sticks
  const fightPanels = cabinetPanels(cabV2);
  const fightDockGroups = wireGroups(fightPanels).filter((g) => g.panel.id.startsWith('dock:'));
  const fightBoards = [gpEncoder(), gpEncoder()];
  const fightProp = proposeWiring(
    { boards: fightBoards, links: [] },
    fightPanels,
    fightDockGroups.map((g, i) => ({
      group: g.id,
      board: required(fightBoards[i]).id,
      prefix: 'P' + (i + 1),
      chain: true,
    })),
  );
  const { doc: fDoc, digest: fDigest } = await cabinetSnapshot(cabV2);
  const fightWorkshop = await linkRecord(fDoc, newWorkshop(fDoc, fDigest));

  const fightProject: ArtProject = {
    version: 1,
    design: defaultDesign(),
    cabinet: cabV2,
    wiring: fightProp.wiring,
    workshop: fightWorkshop,
    artwork: emptyArtwork(),
  };

  // 1. ArtState.geometry() must preserve inactiveWorkshops across updates
  const switched = await switchProjectConfiguration(fightProject, twinId);
  assert.equal(switched.ok, true);
  assert.ok(switched.project.inactiveWorkshops?.[fightId]);
  const artState = new ArtState(switched.project);
  artState.geometry(defaultDesign(), switched.project.cabinet);
  assert.ok(
    artState.project.inactiveWorkshops?.[fightId],
    'ArtState.geometry() must preserve inactiveWorkshops',
  );

  // 2. Dormant Fighting wiring must NOT leak into Auto-wire, traceModel, labelPlan, or costItems
  const twinCab = required(switched.project.cabinet);
  const twinPanels = cabinetPanels(twinCab);
  const twinBoard1 = gpEncoder();
  const twinProp = proposeWiring(
    {
      boards: [...fightProp.wiring.boards, twinBoard1],
      links: fightProp.wiring.links,
    },
    twinPanels,
    [
      {
        group: required(wireGroups(twinPanels)[0]).id,
        board: twinBoard1.id,
        prefix: 'P1',
        chain: true,
      },
    ],
  );
  assert.ok(
    !twinProp.holds.some((h) => /Control removed|distinct plug label/i.test(h)),
    'Dormant Fighting leads must not trigger removed-control or plug collision holds on Twin sticks: ' +
      twinProp.holds.join('; '),
  );
  assert.ok(
    twinProp.added.length > 0,
    'Twin stick should wire cleanly alongside dormant Fighting links',
  );

  const traced = traceModel(twinCab, twinPanels, switched.project.wiring, true);
  assert.ok(
    !traced.holds.some((h) => /Control or panel removed/i.test(h)),
    'Dormant Fighting links must not generate removed-control holds in traceModel',
  );
  const labels = labelPlan(switched.project, 'in');
  assert.ok(
    !labels.holds.some((h) => /Control or panel removed/i.test(h.message)),
    'Dormant Fighting links must not leak into labelPlan holds',
  );
  const twinCosts = costItems(switched.project, 'combined');
  assert.equal(
    twinCosts.find((i) => i.id === 'wiring:ends'),
    undefined,
    'Unwired Twin sticks must not be charged for dormant Fighting wire ends',
  );

  // 3. Stale inactiveWorkshop after editing receiver must STILL pass validateProject and stay preserved
  const editedTwin = structuredClone(switched.project);
  if (editedTwin.cabinet?.mount?.source.kind === 'arcade-builders-dock') {
    editedTwin.cabinet.mount.source.receiver.datum = 'Edited datum';
    editedTwin.cabinet.mount.digest = await enclosureDigest(
      canonicalJson(editedTwin.cabinet.mount.source),
    );
  }
  const reopenedStale = await validateProject(JSON.parse(JSON.stringify(editedTwin)));
  assert.ok(
    reopenedStale.inactiveWorkshops?.[fightId],
    'Reopening backup with stale inactiveWorkshop must succeed and preserve the record',
  );
  assert.deepEqual(
    reopenedStale.inactiveWorkshops?.[fightId]?.items,
    [],
    'Stale inactiveWorkshop must carry empty purchase items until re-reviewed',
  );
  const backStale = await switchProjectConfiguration(reopenedStale, fightId);
  assert.equal(backStale.restoredWorkshopStatus, 'stale-needs-review');
  assert.equal(backStale.project.workshop, undefined);
  assert.ok(
    backStale.project.inactiveWorkshops?.[fightId],
    'Switching back to stale configuration must preserve the stale workshop record rather than deleting it',
  );

  // 4. Purchase reconciliation must NOT classify stock:controller-* as sharedOnce
  const rec = await reconcileModularPurchases(fightProject);
  assert.ok(
    !rec.sharedOnce.some((i) => i.id.includes(':controller-')),
    'Controller-specific stock/trim/finish must never be classified as sharedOnce',
  );
  assert.ok(
    rec.perConfiguration.every((c) => c.uniqueItems.some((i) => i.id.includes(':controller-'))),
    'Each configuration must own its own controller stock/trim/finish rows',
  );

  // 5. Racing gate rejects out-of-range clamp thickness & blocks swap preview when support/restraint are unknown
  const measuredReceiver = {
    ...v2Dock.receiver,
    height: 12,
    loss: margins(0),
    gap: { left: 0.125, right: 0.125, rear: 0.125, front: 0.125, bottom: 0, top: 0.125 },
  };
  const badClamp = evaluateRacingCompatibility(measuredReceiver, {
    wheelWidth: 12,
    wheelDepth: 11,
    wheelHeight: 11,
    wheelClampThickness: 99,
    pedalWidth: 14,
    pedalDepth: 15,
    pedalHeight: 8,
    floorBayWidth: 20,
    floorBayDepth: 18,
    floorBayHeight: 14,
    rigidSupport: 'measured',
    restraint: 'secured',
    pitchDegrees: 10,
  });
  assert.equal(badClamp.permitted, false);
  assert.ok(badClamp.conflicts.some((c) => c.id === 'wheel-clamp'));

  const validSpec: RacingMountSpec = {
    wheelWidth: 12,
    wheelDepth: 11,
    wheelHeight: 11,
    wheelClampThickness: 1.5,
    pedalWidth: 14,
    pedalDepth: 15,
    pedalHeight: 8,
    floorBayWidth: 20,
    floorBayDepth: 18,
    floorBayHeight: 14,
    rigidSupport: 'measured',
    restraint: 'secured',
    pitchDegrees: 10,
  };
  const dockWithHeight: Dock = { ...structuredClone(v2Dock), receiver: measuredReceiver };
  const s0 = required(dockWithHeight.slots[0]);
  const wheelSrc = await pinEnclosure(sourceOf(dockWithHeight, s0));
  const tpl: Omit<Slot, 'id' | 'digest'> = {
    label: s0.label,
    orientation: s0.orientation,
    at: s0.at,
    growth: s0.growth,
    path: s0.path,
    support: s0.support,
    locator: s0.locator,
    retained: s0.retained,
    cable: s0.cable,
    release: s0.release,
    connector: s0.connector,
    service: s0.service,
  };
  const raceAdded = await addRacingConfiguration(dockWithHeight, validSpec, wheelSrc, tpl);
  assert.equal(raceAdded.ok, true);
  if (raceAdded.ok) {
    // Scrubbing racing rigidSupport/restraint to 'unknown' MUST block swap activation!
    const scrubbed = structuredClone(raceAdded.dock);
    const raceCfg = required(scrubbed.configurations?.find((c) => c.kind === 'racing'));
    if (raceCfg.racing) raceCfg.racing.rigidSupport = 'unknown';
    const swapBlocked = await previewConfigurationSwap(scrubbed, raceCfg.id);
    assert.equal(
      swapBlocked.canApply,
      false,
      'Unmeasured racing support must strictly block swap apply',
    );
  }

  // 6. previewSlotSwap must preserve existing slot growth/path/cable/release instead of wiping via bindSlot
  const slot1 = required(v2Dock.slots[0]);
  const sameEnc = await pinEnclosure(sourceOf(v2Dock, slot1));
  const slotPreview = await previewSlotSwap(v2Dock, slot1.id, sameEnc);
  const candidateSlot1 = required(slotPreview.candidateDock.slots.find((s) => s.id === slot1.id));
  assert.deepEqual(candidateSlot1.path, slot1.path, 'previewSlotSwap must preserve slot.path');
  assert.deepEqual(
    candidateSlot1.release,
    slot1.release,
    'previewSlotSwap must preserve slot.release',
  );
  assert.equal(candidateSlot1.cable, slot1.cable, 'previewSlotSwap must preserve slot.cable');
});
