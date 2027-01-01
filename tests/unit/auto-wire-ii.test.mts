import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import {
  specialtyRequirement,
  summarizeHoldCategories,
  wireHoldCategories,
} from '../../.build/editor/editor/auto-wire-catalog.mjs';
import {
  detachableHarnessPlans,
  harnessBoundarySummary,
  panelBoundaryPreview,
} from '../../.build/editor/editor/auto-wire-harness.mjs';
import { proposeWiring, wireGroups } from '../../.build/editor/editor/auto-wire-model.mjs';
import {
  previewEncoderReplacement,
  reconcileWiringById,
  wireReconciliationRevision,
} from '../../.build/editor/editor/auto-wire-reconcile.mjs';
import { disconnectRevision } from '../../.build/editor/editor/controller-hardware-model.mjs';
import { costRevision } from '../../.build/editor/editor/cost-items.mjs';
import {
  newDevice,
  newLead,
  type Electronics,
} from '../../.build/editor/editor/electronics-model.mjs';
import { canonicalJson, enclosureDigest } from '../../.build/editor/editor/enclosure-model.mjs';
import {
  compatibility,
  compatibilityReport,
} from '../../.build/editor/editor/first-compatibility.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { newWorkshop, workshopDigest } from '../../.build/editor/editor/ready-record.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import {
  ps5TwoPlayer,
  switchTwoPlayer,
  xboxTwoPlayer,
} from '../../.build/editor/editor/console-presets.mjs';
import { gpEncoder, newEncoder, type Encoder } from '../../.build/editor/editor/wire-model.mjs';
import { cabinetPanels, wirePanels } from '../../.build/editor/editor/wire-targets.mjs';
import { checkWiringIIAudit } from '../../scripts/auto-wire-ii-audit.mts';
import { required } from '../tooling-helpers.mts';

const preset = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));

void test('#743 Auto Wiring II · auditable before/after 51-preset classification report passes', () =>
  checkWiringIIAudit());

void test('#744 Arena duo & Signal storm map distinct Move/Fire directions using #385 target IDs without consuming reserved pins', async () => {
  for (const id of ['smash-tv', 'robotron'] as const) {
    const cab = await preset(id);
    const panels = cabinetPanels(cab);
    const groups = wireGroups(panels);
    const boards = groups.map(() => gpEncoder());
    const choices = groups.map((g, i) => ({
      group: g.id,
      board: required(boards[i]).id,
      prefix: 'P' + (i + 1),
      chain: true,
    }));
    const res = proposeWiring({ boards, links: [] }, panels, choices);
    assert.deepEqual(res.holds, [], id + ' twin-stick holds should resolve cleanly');
    const playerGroups = groups.filter((g) => g.panel.id.startsWith('players:'));
    assert.equal(playerGroups.length, id === 'smash-tv' ? 2 : 1);

    for (const [idx, group] of playerGroups.entries()) {
      const board = required(boards[groups.indexOf(group)]);
      const leads = res.wiring.links.filter((l) => l.board === board.id);
      const signals = leads.filter((l) => l.action);
      // 4 Move + 4 Fire + 1 Start = 9 signal leads per twin-stick player
      assert.equal(signals.length, 9, id + ' P' + (idx + 1) + ' signal count');
      const byAction = new Map(
        signals.map((l) => [l.action, required(board.terminals.find((t) => t.id === l.pin))]),
      );
      assert.equal(byAction.get('Move Up')?.gpio, 'GP2');
      assert.equal(byAction.get('Move Down')?.gpio, 'GP3');
      assert.equal(byAction.get('Move Right')?.gpio, 'GP4');
      assert.equal(byAction.get('Move Left')?.gpio, 'GP5');
      assert.equal(byAction.get('Fire Up')?.gpio, 'GP11');
      assert.equal(byAction.get('Fire Down')?.gpio, 'GP6');
      assert.equal(byAction.get('Fire Right')?.gpio, 'GP7');
      assert.equal(byAction.get('Fire Left')?.gpio, 'GP10');
      assert.equal(byAction.get('Start')?.gpio, 'GP17');
      // Verify #385 target IDs retain :<part>:up/down/left/right structure
      const moveUp = required(signals.find((l) => l.action === 'Move Up'));
      const fireUp = required(signals.find((l) => l.action === 'Fire Up'));
      assert.ok(moveUp.target.endsWith(':up'));
      assert.ok(fireUp.target.endsWith(':up'));
      assert.notEqual(moveUp.target, fireUp.target);
      // Verify NO reserved (GP0/GP1/GP15) or unknown (GP22/GP26/GP27) pins consumed
      for (const l of leads) {
        const pin = board.terminals.find((t) => t.id === l.pin);
        if (!pin) continue;
        assert.equal(pin.status, 'available');
        assert.ok(!['GP0', 'GP1', 'GP15', 'GP22', 'GP26', 'GP27'].includes(pin.gpio));
      }
    }

    // Marking GP11 reserved must hold Fire stick cleanly as unavailable-terminal (never steal GP0/GP22)
    const restrictedBoard = gpEncoder();
    required(restrictedBoard.terminals.find((t) => t.gpio === 'GP11')).status = 'reserved';
    const firstPlayer = required(playerGroups[0]);
    const blocked = proposeWiring({ boards: [restrictedBoard], links: [] }, panels, [
      { group: firstPlayer.id, board: restrictedBoard.id, prefix: 'P1', chain: true },
    ]);
    assert.ok(
      blocked.details.some((d) => d.category === 'unavailable-terminal' && d.wireCount === 5),
    );
    assert.ok(!blocked.wiring.links.some((l) => l.action.startsWith('Fire ')));
    assert.ok(blocked.wiring.links.some((l) => l.action === 'Move Up'));
  }

  // Custom non-Pico encoder with explicit Fire Up..Left / Move Up..Left terminals matches directly
  const custom: Encoder = {
    ...newEncoder(),
    name: 'Custom twin-stick encoder',
    source: 'Bench datasheet rev 2',
    revision: 'R2',
    firmware: 'Custom',
    order: 'Left to right',
    common: true,
    terminals: [
      ...[
        'Move Up',
        'Move Down',
        'Move Right',
        'Move Left',
        'Fire Up',
        'Fire Down',
        'Fire Right',
        'Fire Left',
        'Start',
      ].map((label, i) => ({
        id: 'sig-' + i,
        label,
        gpio: 'IN' + i,
        kind: 'signal' as const,
        status: 'available' as const,
      })),
      { id: 'gnd-0', label: 'GND', gpio: '', kind: 'ground', status: 'available' },
    ],
  };
  const robotron = await preset('robotron');
  const rPanels = cabinetPanels(robotron);
  const p1Group = required(wireGroups(rPanels).find((g) => g.panel.id.startsWith('players:')));
  const customRes = proposeWiring({ boards: [custom], links: [] }, rPanels, [
    { group: p1Group.id, board: custom.id, prefix: 'P1', chain: true },
  ]);
  assert.deepEqual(customRes.holds, []);
  assert.equal(customRes.added.filter((l) => l.action).length, 9);
});

void test('#743/#744 Specialty interfaces (wheel, pedal, spinner, trackball) explain required interface and classify holds across all 5 categories', async () => {
  // Racing (driver-seat: wheel + 2 pedals), tempest (spinner), tee (trackball)
  for (const [id, expectedText] of [
    ['driver-seat', /Steering wheel|Pedal/i],
    ['tempest', /spinner.*quadrature/i],
    ['tee', /trackball.*quadrature/i],
  ] as const) {
    const cab = await preset(id);
    const panels = cabinetPanels(cab);
    const groups = wireGroups(panels);
    const boards = groups.map(() => gpEncoder());
    const choices = groups.map((g, i) => ({
      group: g.id,
      board: required(boards[i]).id,
      prefix: 'P' + (i + 1),
      chain: true,
    }));
    const res = proposeWiring({ boards, links: [] }, panels, choices);
    const unsupported = res.details.filter((d) => d.category === 'unsupported-interface');
    assert.ok(unsupported.length > 0, id + ' must classify unsupported-interface');
    assert.ok(
      unsupported.some((d) => expectedText.test(d.message) && d.nextStep.length > 10),
      id + ' must explain required interface and next step',
    );
    const summary = summarizeHoldCategories(res.details);
    assert.equal(summary.length, wireHoldCategories.length);
  }
});

void test('#745 Detachable harness boundaries, P2 removal/replacement isolation, Incomplete vs Mismatched, and #692 compatibility report on all 3 docks', async () => {
  for (const dockId of ['dock', 'dock-32', 'dock-43'] as const) {
    const cab = await preset(dockId);
    const panels = cabinetPanels(cab).filter((p) => p.id.startsWith('dock:'));
    assert.equal(panels.length, 2);
    const boards = [gpEncoder(), gpEncoder()];
    const choices = panels.map((p, i) => ({
      group: p.id,
      board: required(boards[i]).id,
      prefix: 'P' + (i + 1) + '-J1',
      chain: true,
    }));
    const base = proposeWiring({ boards, links: [] }, panels, choices);
    assert.deepEqual(base.holds, []);
    const p1Panel = required(panels[0]);
    const p2Panel = required(panels[1]);

    // Give P1 explicit measured lengths, service slack, bends, and matching switch disconnects
    const wired = structuredClone(base.wiring);
    const p1Links = wired.links.filter((l) => l.target.startsWith(p1Panel.id + ':'));
    for (const l of p1Links) {
      l.length = 12;
      l.slack = 4;
      l.route = [{ x: 2, y: 3 }];
      l.disconnect = {
        blade: '2.8 mm',
        socket: '2.8 mm',
        adapter: 'Direct',
        revision: disconnectRevision(l),
      };
    }
    const p1Before = structuredClone(p1Links);

    // Give P2 a mismatched connector & insufficient slack on connected cable
    const p2Links = wired.links.filter((l) => l.target.startsWith(p2Panel.id + ':'));
    const p2First = required(p2Links[0]);
    p2First.length = 10;
    p2First.slack = 0.5;
    p2First.disconnect = {
      blade: '2.8 mm',
      socket: '4.8 mm',
      adapter: 'Direct',
      revision: disconnectRevision(p2First),
    };
    const cabConnected = structuredClone(cab);
    if (cabConnected.mount?.source.kind === 'arcade-builders-dock') {
      const s2 = required(cabConnected.mount.source.slots[1]);
      s2.cable = 'connected';
      if (s2.path) s2.path.distance = 6;
      cabConnected.mount.digest = await enclosureDigest(canonicalJson(cabConnected.mount.source));
    }

    // Add USB electronics path for P1 so P1 reaches ready-for-trial / incomplete-only (never mismatched)
    const host = { ...newDevice('host'), label: 'Host PC' };
    const plug1 = {
      ...newDevice('plug'),
      label: 'P1 Detachable Plug',
      part: 'panel:' + p1Panel.id,
      source: 'Neutrik NAUSB-W',
    };
    const enc1 = {
      ...newDevice('encoder'),
      label: 'P1 Pico',
      part: 'encoder:' + required(boards[0]).id,
    };
    const usb1 = {
      ...newLead('usb', host.id, plug1.id),
      label: 'USB-P1-A',
      fromPort: 'USB 1',
      toPort: 'Rear',
      connector: 'USB-A to USB-B',
      slack: 4,
      cut: 24,
      usb: {
        data: 'data' as const,
        path: 'detachable' as const,
        fromEnd: 'aPlug' as const,
        toEnd: 'bPlug' as const,
        relief: 'both' as const,
      },
    };
    const usb2 = {
      ...newLead('usb', plug1.id, enc1.id),
      label: 'USB-P1-B',
      fromPort: 'Front',
      toPort: 'USB',
      connector: 'USB-B to Micro-B',
      slack: 4,
      cut: 12,
      usb: {
        data: 'data' as const,
        path: 'detachable' as const,
        fromEnd: 'bPlug' as const,
        toEnd: 'microPlug' as const,
        relief: 'both' as const,
      },
    };
    const elec: Electronics = { devices: [host, plug1, enc1], leads: [usb1, usb2] };
    cabConnected.electronics = elec;

    const project: ArtProject = {
      version: 1,
      design: defaultDesign(),
      cabinet: cabConnected,
      wiring: wired,
      artwork: emptyArtwork(),
    };
    const plans = detachableHarnessPlans(project);
    assert.equal(plans.length, 2);
    const plan1 = required(plans.find((p) => p.panelId === p1Panel.id));
    const plan2 = required(plans.find((p) => p.panelId === p2Panel.id));
    assert.equal(plan1.plugLabel, 'P1-J1');
    assert.equal(plan1.mismatchReasons.length, 0, dockId + ' P1 must have zero mismatches');
    assert.deepEqual(plan1.usbLabels, ['USB-P1-A', 'USB-P1-B']);
    assert.equal(
      plan2.state,
      'mismatched',
      dockId + ' P2 mismatch & short slack must be mismatched',
    );
    assert.ok(plan2.mismatchReasons.some((r) => /do not match/i.test(r)));
    assert.ok(plan2.mismatchReasons.some((r) => /below dock removal travel/i.test(r)));

    // Verify #692 compatibility review & printable report include detachable harness boundaries
    const { doc, digest } = await cabinetSnapshot(cabConnected);
    const workshop = newWorkshop(doc, digest);
    const compat = compatibility(doc, workshop, 'in', defaultDesign(), project);
    assert.ok(
      compat.some((g) => g.checks.some((c) => c.includes('Detachable harness (Mismatched)'))),
      dockId + ' compatibility review must include detachable boundary status',
    );
    const html = compatibilityReport(compat, await workshopDigest(workshop), 'in');
    assert.match(html, /Detachable harness/);
    assert.ok(harnessBoundarySummary(plan2, 'in').some((s) => s.includes('Mismatch')));

    // Remove Player 2 completely -> Player 1 assignments, grounds, plugs, routes & IDs stay byte-identical
    const withoutP2 = proposeWiring(wired, [p1Panel], [required(choices[0])]);
    assert.deepEqual(
      withoutP2.wiring.links.filter((l) => l.target.startsWith(p1Panel.id + ':')),
      p1Before,
      dockId + ' P1 must remain byte-identical when P2 is removed',
    );
    // Replace Player 2 with a fresh encoder -> Player 1 remains byte-identical
    const p2Replacement = gpEncoder();
    const withNewP2 = proposeWiring(
      { boards: [...wired.boards, p2Replacement], links: wired.links },
      panels,
      [
        required(choices[0]),
        { group: p2Panel.id, board: p2Replacement.id, prefix: 'P2-J2', chain: true },
      ],
    );
    assert.deepEqual(
      withNewP2.wiring.links.filter((l) => l.target.startsWith(p1Panel.id + ':')),
      p1Before,
      dockId + ' P1 must remain byte-identical when P2 encoder is replaced',
    );
  }
});

void test('#746 Wire-ID reconciliation across 3D traces, labels, cut list, Budget cost, and non-mutating encoder replacement preview', async () => {
  const cab = await preset('pedestal');
  const panels = cabinetPanels(cab);
  const groups = wireGroups(panels);
  const boards = groups.map(() => gpEncoder());
  const choices = groups.map((g, i) => ({
    group: g.id,
    board: required(boards[i]).id,
    prefix: 'P' + (i + 1),
    chain: true,
  }));
  const base = proposeWiring({ boards, links: [] }, panels, choices);
  assert.deepEqual(base.holds, []);

  // Measure every wire, add a manual route bend on wire 0, lock wire 1 manually
  const wired = structuredClone(base.wiring);
  for (const [i, l] of wired.links.entries()) {
    l.length = 10 + (i % 3);
    l.slack = 2;
  }
  const bent = required(wired.links[0]);
  bent.route = [{ x: 3, y: 4 }];
  const manual = required(wired.links[1]);
  delete manual.auto;

  const project: ArtProject = {
    version: 1,
    design: defaultDesign(),
    cabinet: cab,
    wiring: wired,
    artwork: emptyArtwork(),
  };

  // Reconcile every wire by ID across saved design, 3D traces, labels, cut list, Budget, and connection checks
  const rec = reconcileWiringById(project, 'in');
  assert.equal(rec.allConsistent, true, rec.mismatches.join('; '));
  assert.equal(rec.firmwareModified, false);
  assert.equal(rec.wireCount, wired.links.length);
  assert.equal(rec.terminationEnds, wired.links.length * 2);
  assert.ok(rec.wireFeet !== null && rec.wireFeet > 0);
  assert.ok(rec.rows.every((r) => r.inHarnessPair && r.inCutList && r.inLabels && r.in3dTrace));
  assert.equal(rec.rows.find((r) => r.wireId === bent.id)?.locked, true);
  assert.equal(rec.rows.find((r) => r.wireId === manual.id)?.locked, true);

  // Verify costRevision stays stable for non-cost tag/route edits while wireReconciliationRevision tracks them
  const blankPlugProject = structuredClone(project);
  const sampleLink = required(blankPlugProject.wiring?.links[0]);
  sampleLink.plug = '';
  const costRev0 = costRevision(blankPlugProject);
  const wireRev0 = wireReconciliationRevision(blankPlugProject);
  sampleLink.tag = 'RENAMED-WIRE';
  assert.equal(
    costRevision(blankPlugProject),
    costRev0,
    'costRevision must not invalidate saved print estimates on tag rename',
  );
  const wireRev1 = wireReconciliationRevision(blankPlugProject);
  assert.notEqual(wireRev1, wireRev0, 'wireReconciliationRevision must track tag change');
  sampleLink.route.push({ x: 5, y: 6 });
  assert.equal(
    costRevision(blankPlugProject),
    costRev0,
    'costRevision must not invalidate saved print estimates on route edit',
  );
  const wireRev2 = wireReconciliationRevision(blankPlugProject);
  assert.notEqual(wireRev2, wireRev1, 'wireReconciliationRevision must track route change');

  // Preview replacing P1's encoder while keeping P1 wire 0/1 locked and P2 untouched
  const p1Group = required(groups[0]);
  const p1Board = required(boards[0]);
  const replacementBoard = gpEncoder();
  const replacementWiring = {
    boards: [...wired.boards, replacementBoard],
    links: structuredClone(wired.links),
  };
  // Unlock two unlocked leads on P1 (clear length/slack) so preview shows both remapped & preservedLocked
  const unlockedCandidates = replacementWiring.links.filter(
    (l) => l.board === p1Board.id && l.id !== bent.id && l.id !== manual.id,
  );
  for (const l of unlockedCandidates) {
    l.length = null;
    l.slack = null;
  }
  const beforeSnapshot = structuredClone(replacementWiring);
  const impact = previewEncoderReplacement(
    replacementWiring,
    panels,
    [{ group: p1Group.id, board: replacementBoard.id, prefix: 'P1', chain: true }],
    p1Group.id,
    p1Board.id,
    replacementBoard.id,
  );
  assert.equal(impact.firmwareModified, false);
  assert.deepEqual(
    replacementWiring,
    beforeSnapshot,
    'Replacement preview must not mutate saved wiring',
  );
  assert.ok(impact.preservedLocked.some((l) => l.id === bent.id));
  assert.ok(impact.preservedLocked.some((l) => l.id === manual.id));
  assert.ok(impact.remapped.length > 0, 'Unlocked P1 leads should preview remapping');
  assert.ok(impact.unaffectedWireIds.length > 0, 'P2 sibling leads must remain unaffected');

  // Verify 4-player tmnt deck also reconciles 100% by wire ID with zero repeat delta
  const tmnt = await preset('tmnt');
  const tPanels = cabinetPanels(tmnt);
  const tGroups = wireGroups(tPanels);
  const tBoards = tGroups.map(() => gpEncoder());
  const tChoices = tGroups.map((g, i) => ({
    group: g.id,
    board: required(tBoards[i]).id,
    prefix: 'P' + (i + 1),
    chain: true,
  }));
  const tProp = proposeWiring({ boards: tBoards, links: [] }, tPanels, tChoices);
  assert.deepEqual(tProp.holds, []);
  const tRec = reconcileWiringById(
    {
      version: 1,
      design: defaultDesign(),
      cabinet: tmnt,
      wiring: tProp.wiring,
      artwork: emptyArtwork(),
    },
    'in',
  );
  assert.equal(tRec.allConsistent, true, tRec.mismatches.join('; '));
  const tRepeat = proposeWiring(tProp.wiring, tPanels, tChoices);
  assert.deepEqual(tRepeat.added, []);
  assert.deepEqual(tRepeat.updated, []);
});

void test('#744 Single-stick console starters & renamed sticks preserve plain directions; Fire+B1 clash stays real-conflict', () => {
  const controllerPanel = (design: ReturnType<typeof defaultDesign>) =>
    required(wirePanels({ version: 1, design, artwork: emptyArtwork() })[0]);

  // Console starters (PS5, Xbox, Switch) and custom single-stick names must NOT prefix directions
  for (const [label, design] of [
    ['ps5', ps5TwoPlayer(1)],
    ['xbox', xboxTwoPlayer(1)],
    ['switch', switchTwoPlayer(1)],
  ] as const) {
    const panel = controllerPanel(design);
    const stickDirs = panel.targets.filter(
      (t) => t.kind === 'signal' && /^(Up|Down|Left|Right)$/.test(t.label),
    );
    assert.deepEqual(
      stickDirs.map((t) => t.role ?? t.label),
      ['Up', 'Down', 'Right', 'Left'],
      label + ' single stick must keep unprefixed direction roles',
    );
    const board = gpEncoder();
    const res = proposeWiring(
      { boards: [board], links: [] },
      [panel],
      [{ group: panel.id, board: board.id, prefix: 'P1', chain: true }],
    );
    const mappedDirs = res.wiring.links.filter((l) =>
      ['Up', 'Down', 'Right', 'Left'].includes(l.action),
    );
    assert.deepEqual(
      mappedDirs.map((l) => l.action),
      ['Up', 'Down', 'Right', 'Left'],
      label + ' console starter stick directions must map cleanly to GP2-GP5',
    );
    assert.ok(
      !res.holds.some((h) => /:\s*(Up|Down|Right|Left)\s*·/.test(h)),
      label + ' console starter must have zero stick direction holds',
    );
  }

  // Renamed single stick ("Sanwa JLF") keeps plain directions; twin-stick with extra face buttons holds Fire clashes as real-conflict
  const renamed = defaultDesign();
  const stick = required(renamed.parts.find((p) => p.kind === 'stick'));
  stick.label = 'Sanwa JLF';
  const renamedPanel = controllerPanel(renamed);
  const dirs = renamedPanel.targets.filter((t) => t.kind === 'signal' && t.part === stick.id);
  assert.deepEqual(
    dirs.map((t) => t.role ?? t.label),
    ['Up', 'Down', 'Right', 'Left'],
  );

  const clashDesign = defaultDesign();
  const moveStick = required(clashDesign.parts.find((p) => p.kind === 'stick'));
  moveStick.label = 'Move';
  clashDesign.parts.push({
    ...structuredClone(moveStick),
    id: 'fire-stick',
    label: 'Fire',
    x: moveStick.x + 4,
  });
  const clashPanel = controllerPanel(clashDesign);
  const clashBoard = gpEncoder();
  const clashRes = proposeWiring(
    { boards: [clashBoard], links: [] },
    [clashPanel],
    [{ group: clashPanel.id, board: clashBoard.id, prefix: 'P1', chain: true }],
  );
  assert.ok(
    clashRes.details.some(
      (d) => d.category === 'real-conflict' && /Fire (Down|Right|Left|Up)/.test(d.message),
    ),
    'Fire stick colliding with existing face buttons must be classified as real-conflict',
  );
});

void test('#745 Detachable harness boundary edge cases: short slack with null length, unknown disconnect, unwired controls, and wrong terminal kind', async () => {
  const cab = await preset('dock-32');
  const cabConnected = structuredClone(cab);
  if (cabConnected.mount?.source.kind === 'arcade-builders-dock') {
    const s1 = required(cabConnected.mount.source.slots[0]);
    s1.cable = 'connected';
    if (s1.path) s1.path.distance = 8;
    cabConnected.mount.digest = await enclosureDigest(canonicalJson(cabConnected.mount.source));
  }
  const panels = cabinetPanels(cabConnected);
  const p1Panel = required(panels.find((p) => p.id.startsWith('dock:')));
  const board = gpEncoder();
  const base = proposeWiring({ boards: [board], links: [] }, panels, [
    { group: p1Panel.id, board: board.id, prefix: 'P1-J1', chain: true },
  ]);

  // Case 1: slack < removalTravel with length === null MUST be mismatched (never masked by missing length)
  const shortNull = structuredClone(base.wiring);
  required(shortNull.links[0]).length = null;
  required(shortNull.links[0]).slack = 3;
  const pShort = required(
    detachableHarnessPlans({
      version: 1,
      design: defaultDesign(),
      cabinet: cabConnected,
      wiring: shortNull,
      artwork: emptyArtwork(),
    }).find((p) => p.panelId === p1Panel.id),
  );
  assert.equal(pShort.state, 'mismatched');
  assert.ok(pShort.mismatchReasons.some((r) => /below dock removal travel/i.test(r)));

  // Case 2: disconnect with 'unknown' blade/socket/adapter MUST be incomplete (never ready-for-trial)
  const unknownDisc = structuredClone(base.wiring);
  for (const l of unknownDisc.links) {
    l.length = 12;
    l.slack = 9;
    l.disconnect = {
      blade: 'unknown',
      socket: '2.8 mm',
      adapter: 'Direct',
      revision: disconnectRevision(l),
    };
  }
  const pUnknown = required(
    detachableHarnessPlans({
      version: 1,
      design: defaultDesign(),
      cabinet: cabConnected,
      wiring: unknownDisc,
      artwork: emptyArtwork(),
    }).find((p) => p.panelId === p1Panel.id),
  );
  assert.equal(pUnknown.state, 'incomplete');
  assert.ok(pUnknown.incompleteReasons.some((r) => /blade, socket or adapter is unknown/i.test(r)));

  // Case 3: unwired required control (remove one link) MUST remain incomplete
  const partial = structuredClone(base.wiring);
  partial.links.pop();
  const pPartial = required(
    detachableHarnessPlans({
      version: 1,
      design: defaultDesign(),
      cabinet: cabConnected,
      wiring: partial,
      artwork: emptyArtwork(),
    }).find((p) => p.panelId === p1Panel.id),
  );
  assert.equal(pPartial.state, 'incomplete');
  assert.ok(pPartial.incompleteReasons.some((r) => /remain unwired/i.test(r)));

  // Case 4: signal wire assigned to a ground terminal MUST be mismatched
  const wrongKind = structuredClone(base.wiring);
  const sig = required(wrongKind.links.find((l) => l.action));
  const gndTerm = required(board.terminals.find((t) => t.kind === 'ground'));
  sig.pin = gndTerm.id;
  const pWrong = required(
    detachableHarnessPlans({
      version: 1,
      design: defaultDesign(),
      cabinet: cabConnected,
      wiring: wrongKind,
      artwork: emptyArtwork(),
    }).find((p) => p.panelId === p1Panel.id),
  );
  assert.equal(pWrong.state, 'mismatched');
  assert.ok(pWrong.mismatchReasons.some((r) => /terminal kind/i.test(r)));
});

void test('#732 PR #767 review regressions: lighting target, single Fire stick, case-insensitive plugs, blank pin / stale disconnect, and encoder-inside-stick USB slack', async () => {
  // 1. Trackball LED/lighting target must NOT be classified as a quadrature specialty signal
  assert.equal(
    specialtyRequirement({
      id: 'panel:tb:light-power',
      panel: 'panel',
      part: 'tb',
      name: 'Trackball',
      label: 'LED power',
      kind: 'lighting',
      x: 5,
      y: 5,
      diameter: 3,
    }),
    undefined,
  );

  // 2. Single stick renamed "Fire" in a standalone controller must keep plain direction roles
  const fireDesign = defaultDesign();
  const singleStick = required(fireDesign.parts.find((p) => p.kind === 'stick'));
  singleStick.label = 'Fire';
  const firePanel = required(
    wirePanels({ version: 1, design: fireDesign, artwork: emptyArtwork() })[0],
  );
  const fireDirs = firePanel.targets.filter(
    (t) => t.kind === 'signal' && t.part === singleStick.id,
  );
  assert.deepEqual(
    fireDirs.map((t) => t.role ?? t.label),
    ['Up', 'Down', 'Right', 'Left'],
    'Single stick renamed Fire must not prefix directions',
  );

  // 3. Dock slot boundary edge cases: case-insensitive plug labels, blank pin, stale disconnect,
  //    unwired slot preview, and encoder-inside-stick USB slack vs internal switch leads
  const cab = await preset('dock-32');
  const cabConn = structuredClone(cab);
  if (cabConn.mount?.source.kind === 'arcade-builders-dock') {
    const s1 = required(cabConn.mount.source.slots[0]);
    s1.cable = 'connected';
    if (s1.path) s1.path.distance = 8;
    cabConn.mount.digest = await enclosureDigest(canonicalJson(cabConn.mount.source));
  }
  const panels = cabinetPanels(cabConn);
  const p1Panel = required(panels.find((p) => p.id.startsWith('dock:')));
  const p2Panel = required(panels.filter((p) => p.id.startsWith('dock:'))[1]);
  const board = gpEncoder();
  const base = proposeWiring({ boards: [board], links: [] }, panels, [
    { group: p1Panel.id, board: board.id, prefix: 'P1-J1', chain: true },
  ]);

  // 3a. Unwired P2 dock slot must still appear in panelBoundaryPreview as Incomplete
  const p2Preview = panelBoundaryPreview(p2Panel, panels, base.wiring, 'in');
  assert.ok(p2Preview?.includes('Incomplete'), 'Unwired dock slot must appear as Incomplete');

  // 3b. Case-insensitive plug labels ('P1-J1' vs 'p1-j1') must NOT raise multiple-plug mismatch
  const mixedCase = structuredClone(base.wiring);
  required(mixedCase.links[0]).plug = 'p1-j1';
  for (const l of mixedCase.links) {
    l.length = 12;
    l.slack = 9;
    l.disconnect = {
      blade: '2.8 mm',
      socket: '2.8 mm',
      adapter: 'Direct',
      revision: disconnectRevision(l),
    };
  }
  const pMixed = required(
    detachableHarnessPlans({
      version: 1,
      design: defaultDesign(),
      cabinet: cabConn,
      wiring: mixedCase,
      artwork: emptyArtwork(),
    }).find((p) => p.panelId === p1Panel.id),
  );
  assert.ok(
    !pMixed.mismatchReasons.some((r) => /Multiple plug labels/i.test(r)),
    'Case-insensitive plug labels must not trigger multiple-plug mismatch',
  );

  // 3c. Blank pin and stale disconnect must be classified as incomplete (not mismatch)
  const blankAndStale = structuredClone(mixedCase);
  const firstSig = required(blankAndStale.links.find((l) => l.action));
  firstSig.pin = '';
  const secondSig = required(blankAndStale.links.find((l) => l.action && l.id !== firstSig.id));
  if (secondSig.disconnect) secondSig.disconnect.revision = 'stale-rev';
  const pBlank = required(
    detachableHarnessPlans({
      version: 1,
      design: defaultDesign(),
      cabinet: cabConn,
      wiring: blankAndStale,
      artwork: emptyArtwork(),
    }).find((p) => p.panelId === p1Panel.id),
  );
  assert.equal(pBlank.state, 'incomplete');
  assert.equal(pBlank.mismatchReasons.length, 0);
  assert.ok(pBlank.incompleteReasons.some((r) => /terminal assignment missing/i.test(r)));
  assert.ok(pBlank.incompleteReasons.some((r) => /stale after wiring edit/i.test(r)));

  // 3d. Encoder inside stick (USB crosses dock plug): short internal switch slack is NOT mismatched,
  //     whereas short USB boundary lead slack IS mismatched
  const withUsb = structuredClone(mixedCase);
  for (const l of withUsb.links) l.slack = 1.5; // internal switch lead slack inside stick
  const host = { ...newDevice('host'), label: 'Mini PC' };
  const plug = {
    ...newDevice('plug'),
    label: 'P1 Dock Plug',
    part: 'panel:' + p1Panel.id,
    source: 'Neutrik NAUSB-W',
  };
  const encDev = {
    ...newDevice('encoder'),
    label: 'P1 Pico',
    part: 'encoder:' + board.id,
  };
  const lead1 = {
    ...newLead('usb', host.id, plug.id),
    label: 'Host to P1 Plug',
    fromPort: 'USB-A 1',
    toPort: 'Rear USB',
    connector: 'USB-A to USB-C',
    cut: 24,
    slack: 4,
  };
  const lead2 = {
    ...newLead('usb', plug.id, encDev.id),
    label: 'P1 Plug to Stick',
    fromPort: 'Dock USB',
    toPort: 'Pico USB-C',
    connector: 'USB-C right-angle',
    cut: 14,
    slack: 3, // below 8" removalTravel!
  };
  const cabWithUsb = structuredClone(cabConn);
  const electronics: Electronics = {
    devices: [host, plug, encDev],
    leads: [lead1, lead2],
  };
  cabWithUsb.electronics = electronics;
  const pShortUsb = required(
    detachableHarnessPlans({
      version: 1,
      design: defaultDesign(),
      cabinet: cabWithUsb,
      wiring: withUsb,
      artwork: emptyArtwork(),
    }).find((p) => p.panelId === p1Panel.id),
  );
  assert.equal(pShortUsb.state, 'mismatched');
  assert.ok(
    pShortUsb.mismatchReasons.some((r) => /USB lead.*below dock removal travel/i.test(r)),
    'Short boundary USB lead must trigger mismatch',
  );
  assert.ok(
    !pShortUsb.mismatchReasons.some((r) => /P1-J1.*below dock removal travel/i.test(r)),
    'Internal switch leads inside removable stick must not be flagged for dock removal travel',
  );
  // Raising the boundary USB lead slack >= removalTravel resolves the slack mismatch
  lead2.slack = 10;
  lead1.slack = 10;
  const pGoodUsb = required(
    detachableHarnessPlans({
      version: 1,
      design: defaultDesign(),
      cabinet: cabWithUsb,
      wiring: withUsb,
      artwork: emptyArtwork(),
    }).find((p) => p.panelId === p1Panel.id),
  );
  assert.ok(
    !pGoodUsb.mismatchReasons.some((r) => /below dock removal travel/i.test(r)),
    'Adequate boundary USB slack should have zero travel mismatches even with short internal switch leads',
  );
});
