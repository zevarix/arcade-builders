import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import {
  emptyArtwork,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { autoElectronics } from '../../.build/editor/editor/auto-electronics.mjs';
import { wireGroups } from '../../.build/editor/editor/auto-wire-model.mjs';
import { reconcileWiringById } from '../../.build/editor/editor/auto-wire-reconcile.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { emptyBudget, estimate, updateLine } from '../../.build/editor/editor/cost-model.mjs';
import { ensureConfigurations } from '../../.build/editor/editor/dock-config-model.mjs';
import { bindSlot, pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import {
  emptyElectronics,
  newDevice,
  newLead,
} from '../../.build/editor/editor/electronics-model.mjs';
import { draftPlan, withElectronics } from '../../.build/editor/editor/electronics-project.mjs';
import {
  previewMeasurementChange,
  reference,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  canonicalJson,
  enclosureDigest,
  snapshot as enclosureSnapshot,
} from '../../.build/editor/editor/enclosure-model.mjs';
import {
  coveredCatalogLinkIds,
  reconcileEncoderBudgetLines,
} from '../../.build/editor/editor/encoder-budget.mjs';
import { createCatalogEncoder } from '../../.build/editor/editor/encoder-profiles.mjs';
import {
  americanFightStick,
  japaneseFightStick,
} from '../../.build/editor/editor/fightstick-references.mjs';
import { proposeCatalogWiring } from '../../.build/editor/editor/harness-reconcile.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { validateWiring, wirePanels, type Link } from '../../.build/editor/editor/wire-model.mjs';
import { defaultDesign, type Design } from '../../.build/editor/model.mjs';
import { required } from '../tooling-helpers.mts';

function makeStandaloneProject(design: Design): ArtProject {
  return {
    version: 1,
    design,
    artwork: emptyArtwork(),
  };
}

async function buildDockProject(p1Design: Design, p2Design: Design): Promise<ArtProject> {
  const baseCabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const mount = required(baseCabinet.mount);
  assert.equal(mount.source.kind, 'arcade-builders-dock');
  let dock = await ensureConfigurations(mount.source, 'Fighting', 'fight');
  assert.equal(dock.slots.length, 2);

  for (const [idx, design] of [p1Design, p2Design].entries()) {
    const slot = required(dock.slots[idx]);
    const enc = sourceOf(dock, slot);
    const updated = (
      await previewMeasurementChange(enc, {
        ...reference(enc),
        source: await enclosureSnapshot(design),
      })
    ).after;
    dock = await bindSlot(dock, await pinEnclosure(updated), slot.id);
  }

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

function attachElectronicsUsb(project: ArtProject): ArtProject {
  const cabinet = required(project.cabinet);
  const wiring = required(project.wiring);
  const { plan } = autoElectronics(cabinet, draftPlan(cabinet, wiring), wiring);
  for (const [i, l] of plan.leads.entries()) {
    if (l.kind !== 'usb') continue;
    const to = plan.devices.find((d) => d.id === l.to);
    l.usb = {
      path: to?.kind === 'hub' ? 'hub' : to?.kind === 'encoder' ? 'detachable' : 'panel',
      fromEnd: 'aPlug',
      toEnd: 'bPlug',
      data: 'data',
      relief: 'both',
    };
    l.fromPort = 'Port ' + (i + 1);
    l.toPort = 'Input';
    l.connector = to?.kind === 'plug' ? 'Neutrik NAUSB-W' : 'USB data cable ' + (i + 1);
    l.slack = 4;
    l.cut = 14;
  }
  return { ...project, cabinet: withElectronics(cabinet, plan) };
}

function makeLink(overrides: Partial<Link> & Pick<Link, 'id' | 'target' | 'board'>): Link {
  return {
    pin: '',
    via: '',
    action: '',
    tag: 'W-' + overrides.id.toUpperCase(),
    color: '#2467bb',
    plug: 'J1-J20',
    route: [],
    length: 10,
    slack: 2,
    auto: true,
    ...overrides,
  };
}

void test('Thread #11: cost-items.mts and encoder-budget.mts are strictly catalog-free and legacy projects return untouched', async () => {
  const costItemsSrc = await readFile(resolve('editor/cost-items.mts'), 'utf8');
  const encoderBudgetSrc = await readFile(resolve('editor/encoder-budget.mts'), 'utf8');
  const forbidden = [
    /hardware\/supplier-catalog/,
    /hardware\/catalog/,
    /hardware\/brook-encoders/,
    /harness-matcher/,
    /harness-reconcile/,
    /encoder-profiles/,
  ];

  for (const pattern of forbidden) {
    assert.doesNotMatch(
      costItemsSrc,
      pattern,
      `editor/cost-items.mts must not import ${pattern.source}`,
    );
    assert.doesNotMatch(
      encoderBudgetSrc,
      pattern,
      `editor/encoder-budget.mts must not import ${pattern.source}`,
    );
  }
  assert.doesNotMatch(
    encoderBudgetSrc,
    /\.\.\/hardware\//,
    'editor/encoder-budget.mts must not import any module from hardware/',
  );
  assert.match(costItemsSrc, /from '\.\/encoder-budget\.mjs'/);

  // Legacy project with zero board.meta returns immediately with zero covered links and untouched rows.
  const legacy: ArtProject = {
    ...makeStandaloneProject(defaultDesign()),
    wiring: {
      boards: [
        {
          id: 'legacy-b1',
          name: 'Legacy Board',
          revision: 'v1',
          firmware: '',
          source: '',
          order: '',
          common: true,
          terminals: [
            { id: 't1', label: 'In 1', gpio: 'GP0', kind: 'signal', status: 'available' },
            { id: 'g1', label: 'GND', gpio: 'GND', kind: 'ground', status: 'available' },
          ],
        },
      ],
      links: [
        makeLink({ id: 'l1', target: 'controller:b1:input', board: 'legacy-b1', pin: 't1' }),
        makeLink({ id: 'l2', target: 'controller:b1:ground', board: 'legacy-b1', pin: 'g1' }),
      ],
    },
  };
  assert.equal(coveredCatalogLinkIds(legacy, 'controller').size, 0);
  const rows = costItems(legacy, 'controller');
  const snapshot = structuredClone(rows);
  reconcileEncoderBudgetLines(legacy, snapshot, 'controller');
  assert.deepEqual(snapshot, rows);
});

void test('Thread #16: unwired held catalog encoder removes owning controller generic allowance without double-counting', async () => {
  // 1. Standalone controller with held Brook Gen-5X (0 leads assigned).
  const standalone = makeStandaloneProject(japaneseFightStick());
  const heldGen5x = createCatalogEncoder('brook-gen5x-full', {
    id: 'enc-controller',
    meta: {
      variantId: 'brook-gen5x-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  });
  const standaloneHeld: ArtProject = {
    ...standalone,
    wiring: { boards: [heldGen5x], links: [] },
  };
  const standaloneCosts = costItems(standaloneHeld, 'controller');
  assert.equal(
    standaloneCosts.find((r) => r.id === 'wiring:board:enc-controller')?.quantity,
    1,
    'Held catalog board row must be emitted',
  );
  assert.equal(
    standaloneCosts.find((r) => r.id === 'electronics:controller'),
    undefined,
    'Generic electronics:controller allowance must be removed when a held catalog board is present',
  );

  // A previously entered quantity on electronics:controller must become an orphan (not double-counted).
  const baselineCosts = costItems(standalone, 'controller');
  const genericRow = required(baselineCosts.find((r) => r.id === 'electronics:controller'));
  const priorBill = estimate(emptyBudget(), baselineCosts, costRevision(standalone));
  const priorGeneric = required(priorBill.lines.find((l) => l.id === genericRow.id));
  const savedBudget = updateLine(emptyBudget(), priorGeneric, { quantity: 1, price: 45 });
  const afterBill = estimate(savedBudget, standaloneCosts, costRevision(standaloneHeld));
  const activeBoardRows = afterBill.lines.filter(
    (l) =>
      !l.orphan && (l.id === 'electronics:controller' || l.id === 'wiring:board:enc-controller'),
  );
  assert.equal(activeBoardRows.length, 1);
  assert.equal(activeBoardRows[0]?.id, 'wiring:board:enc-controller');
  assert.equal(afterBill.lines.find((l) => l.id === 'electronics:controller')?.orphan, true);

  // 2. Dock slot P1 with held Gen-5X removes ONLY P1 generic allowance, keeping P2 generic allowance.
  const jp = japaneseFightStick();
  const dockBase = await buildDockProject(jp, jp);
  const dockGroups = wireGroups(wirePanels(dockBase)).filter((g) => g.panel.id.startsWith('dock:'));
  const p1Group = required(dockGroups[0]);
  const p2Group = required(dockGroups[1]);
  const p1SlotId = required(p1Group.panel.id.split(':')[3]);
  const p2SlotId = required(p2Group.panel.id.split(':')[3]);
  const heldDock = proposeCatalogWiring(dockBase, [
    {
      groupId: p1Group.id,
      profileId: 'brook-gen5x-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  assert.equal(heldDock.added.length, 0);
  const dockHeldCosts = costItems({ ...dockBase, wiring: heldDock.nextWiring }, 'combined');
  assert.equal(
    dockHeldCosts.find((r) => r.id === 'electronics:controller-' + p1SlotId),
    undefined,
    'P1 generic allowance must be removed for held Gen-5X dock board',
  );
  assert.ok(
    dockHeldCosts.find((r) => r.id === 'electronics:controller-' + p2SlotId),
    'Unassigned P2 slot must retain its generic allowance',
  );
});

void test('Thread #17: per-link coverage leaves unknown terminals and discrete screw-terminal leads counted and avoids double-counting covered signals', () => {
  const base = makeStandaloneProject(japaneseFightStick());

  // (a) Unverified Gen-5X (unknown terminal status) + blank pin link -> 0 covered links!
  const gen5x = createCatalogEncoder('brook-gen5x-full', {
    id: 'enc-controller',
    meta: {
      variantId: 'brook-gen5x-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  });
  const unknownProj: ArtProject = {
    ...base,
    wiring: validateWiring({
      boards: [gen5x],
      links: [
        makeLink({
          id: 'u-sig',
          target: 'controller:b1:input',
          board: gen5x.id,
          pin: 'j-20pin-13',
        }),
        makeLink({
          id: 'u-gnd',
          target: 'controller:b1:ground',
          board: gen5x.id,
          pin: 'j-20pin-3',
        }),
        makeLink({
          id: 'u-blank',
          target: 'controller:b2:input',
          board: gen5x.id,
          pin: '',
        }),
      ],
    }),
  };
  assert.equal(coveredCatalogLinkIds(unknownProj, 'controller').size, 0);
  const unknownCosts = costItems(unknownProj, 'controller');
  assert.equal(unknownCosts.find((r) => r.id === 'wiring:ends')?.quantity, 6);

  // (b) Verified Gen-5 with 20-pin cable + discrete-leads:
  // - b1: J20 signal + J20 ground -> BOTH covered
  // - b2: J20 signal ONLY (return missing) -> signal covered (NOT double-counted!)
  // - b3: J20 signal + discrete j-screw-gnd return -> signal covered, return UNCOVERED
  // - b4: J20 signal + blank-pin unresolved return -> signal covered, return UNCOVERED
  // - b5: preserved discrete j-screw-1k signal + j-screw-gnd chained return -> BOTH UNCOVERED
  const gen5 = createCatalogEncoder('brook-gen5-full', {
    id: 'enc-controller',
    meta: {
      variantId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'discrete-leads'],
    },
  });
  const hybridProj: ArtProject = {
    ...base,
    wiring: validateWiring({
      boards: [gen5],
      links: [
        makeLink({ id: 'b1-s', target: 'controller:b1:input', board: gen5.id, pin: 'j-20pin-13' }),
        makeLink({ id: 'b1-g', target: 'controller:b1:ground', board: gen5.id, pin: 'j-20pin-3' }),
        makeLink({ id: 'b2-s', target: 'controller:b2:input', board: gen5.id, pin: 'j-20pin-12' }),
        makeLink({ id: 'b3-s', target: 'controller:b3:input', board: gen5.id, pin: 'j-20pin-11' }),
        makeLink({
          id: 'b3-g',
          target: 'controller:b3:ground',
          board: gen5.id,
          pin: 'j-screw-gnd',
          plug: 'J1-DISC',
          length: 9,
          slack: 3,
        }),
        makeLink({ id: 'b4-s', target: 'controller:b4:input', board: gen5.id, pin: 'j-20pin-10' }),
        makeLink({
          id: 'b4-g',
          target: 'controller:b4:ground',
          board: gen5.id,
          pin: '',
          plug: '',
          length: 12,
          slack: 0,
        }),
        makeLink({
          id: 'b5-s',
          target: 'controller:b5:input',
          board: gen5.id,
          pin: 'j-screw-1k',
          plug: 'J1-DISC',
          length: 6,
          slack: 6,
        }),
        makeLink({
          id: 'b5-g',
          target: 'controller:b5:ground',
          board: gen5.id,
          pin: '',
          via: 'b3-g',
          plug: 'J1-DISC',
          length: 12,
          slack: 0,
        }),
      ],
    }),
  };
  const covered = coveredCatalogLinkIds(hybridProj, 'controller');
  assert.deepEqual([...covered].sort(), ['b1-g', 'b1-s', 'b2-s', 'b3-s', 'b4-s']);

  const hybridCosts = costItems(hybridProj, 'controller');
  // Uncovered links: b3-g (12 in), b4-g (12 in), b5-s (12 in), b5-g (12 in) = 4 leads -> 8 ends, 4 ft!
  assert.equal(hybridCosts.find((r) => r.id === 'wiring:ends')?.quantity, 8);
  assert.equal(hybridCosts.find((r) => r.id === 'wiring:wire')?.quantity, 4);
  assert.equal(reconcileWiringById(hybridProj, 'in').allConsistent, true);

  // (c) fa-ufb20pin-harness covers j-20pin-* ONLY, leaving j-4pin-aux-* links uncovered.
  const fa20Board = createCatalogEncoder('brook-gen5-full', {
    id: 'enc-controller',
    meta: {
      variantId: 'brook-gen5-full',
      harnessIds: ['fa-ufb20pin-harness'],
    },
  });
  const fa20Proj: ArtProject = {
    ...base,
    wiring: validateWiring({
      boards: [fa20Board],
      links: [
        makeLink({
          id: 'j20-s',
          target: 'controller:b1:input',
          board: fa20Board.id,
          pin: 'j-20pin-13',
        }),
        makeLink({
          id: 'j4-s',
          target: 'controller:start:input',
          board: fa20Board.id,
          pin: 'j-4pin-aux-4',
        }),
      ],
    }),
  };
  const fa20Cov = coveredCatalogLinkIds(fa20Proj, 'controller');
  assert.equal(fa20Cov.has('j20-s'), true);
  assert.equal(fa20Cov.has('j4-s'), false);

  // (d) fa-usa-wire-bundle covers auto-allocated screw links while leaving preserved manual (!auto) screw leads uncovered.
  const usaBoard = createCatalogEncoder('brook-gen5-full', {
    id: 'enc-controller',
    meta: {
      variantId: 'brook-gen5-full',
      harnessIds: ['fa-usa-wire-bundle'],
    },
  });
  const manualLead = makeLink({
    id: 'man-s',
    target: 'controller:b2:input',
    board: usaBoard.id,
    pin: 'j-screw-2p',
    plug: 'J1-USA',
  });
  delete manualLead.auto;
  const usaProj: ArtProject = {
    ...base,
    wiring: validateWiring({
      boards: [usaBoard],
      links: [
        makeLink({
          id: 'usa-s',
          target: 'controller:b1:input',
          board: usaBoard.id,
          pin: 'j-screw-1p',
          plug: 'J1-USA',
        }),
        manualLead,
      ],
    }),
  };
  const usaCov = coveredCatalogLinkIds(usaProj, 'controller');
  assert.equal(usaCov.has('usa-s'), true);
  assert.equal(usaCov.has('man-s'), false);
});

void test('Thread #18: Neutrik NAUSB-W deduplicates strictly against the same owning panel/encoder disconnect path', async () => {
  const jp = japaneseFightStick();
  const dockBase = await buildDockProject(jp, jp);
  const dockGroups = wireGroups(wirePanels(dockBase)).filter((g) => g.panel.id.startsWith('dock:'));
  const p1Group = required(dockGroups[0]);
  const p2Group = required(dockGroups[1]);

  // ONLY P1 selects neutrik-nausb-w-ab in Encoder Studio; P2 does NOT.
  const wired = proposeCatalogWiring(dockBase, [
    {
      groupId: p1Group.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
    },
    {
      groupId: p2Group.id,
      profileId: 'gp2040-pico-r3',
      harnessIds: ['discrete-leads'],
    },
  ]);
  assert.equal(wired.holds.length, 0, wired.holds.join('; '));

  const bothElec = attachElectronicsUsb({ ...dockBase, wiring: wired.nextWiring });
  const p1BoardId = required(wired.nextWiring.boards[0]).id;
  const p2BoardId = required(wired.nextWiring.boards[1]).id;

  // (a) Electronics records a NAUSB-W ONLY on P2's disconnect path (P1 has no Electronics USB leads).
  const p2OnlyElec = structuredClone(bothElec);
  const planP2Only = required(p2OnlyElec.cabinet?.electronics);
  const p1EncDev = planP2Only.devices.find((d) => d.part === 'encoder:' + p1BoardId);
  const p1PlugDev = planP2Only.devices.find(
    (d) => d.kind === 'plug' && d.part === 'panel:' + p1Group.panel.id,
  );
  const dropP1 = new Set([p1EncDev?.id, p1PlugDev?.id].filter((v): v is string => !!v));
  planP2Only.leads = planP2Only.leads.filter((l) => !dropP1.has(l.from) && !dropP1.has(l.to));

  const crossPlayerCosts = costItems(p2OnlyElec, 'combined');
  assert.equal(
    crossPlayerCosts.find((r) => r.id === 'electronics:connector:Neutrik NAUSB-W')?.quantity,
    1,
    'P2 Electronics NAUSB-W must remain counted',
  );
  assert.equal(
    crossPlayerCosts.find((r) => r.id === 'catalog:usb:neutrik-nausb-w-ab')?.quantity,
    1,
    'P1 catalog NAUSB-W must NOT be credited by P2 Electronics NAUSB-W (total must be 2)',
  );

  // (a2) Shared cabinet USB bulkhead NAUSB-W unrelated to P1 also must NOT suppress P1 catalog NAUSB-W.
  const sharedCabElec = structuredClone(p2OnlyElec);
  const planShared = required(sharedCabElec.cabinet?.electronics);
  planShared.leads = planShared.leads.filter((l) => l.connector !== 'Neutrik NAUSB-W');
  const hubLead = required(planShared.leads.find((l) => l.kind === 'usb'));
  hubLead.connector = 'Neutrik NAUSB-W';
  const sharedCosts = costItems(sharedCabElec, 'combined');
  assert.equal(
    sharedCosts.find((r) => r.id === 'electronics:connector:Neutrik NAUSB-W')?.quantity,
    1,
  );
  assert.equal(
    sharedCosts.find((r) => r.id === 'catalog:usb:neutrik-nausb-w-ab')?.quantity,
    1,
    'Unrelated shared cabinet NAUSB-W must NOT credit P1 catalog NAUSB-W',
  );

  // (b) Electronics records a NAUSB-W ONLY on P1's own disconnect path -> deduplicates to 1 total!
  const p1OnlyElec = structuredClone(bothElec);
  const planP1Only = required(p1OnlyElec.cabinet?.electronics);
  const p2EncDev = planP1Only.devices.find((d) => d.part === 'encoder:' + p2BoardId);
  const p2PlugDev = planP1Only.devices.find(
    (d) => d.kind === 'plug' && d.part === 'panel:' + p2Group.panel.id,
  );
  const dropP2 = new Set([p2EncDev?.id, p2PlugDev?.id].filter((v): v is string => !!v));
  planP1Only.leads = planP1Only.leads.filter((l) => !dropP2.has(l.from) && !dropP2.has(l.to));

  const samePlayerCosts = costItems(p1OnlyElec, 'combined');
  assert.equal(
    samePlayerCosts.find((r) => r.id === 'electronics:connector:Neutrik NAUSB-W')?.quantity,
    1,
  );
  assert.equal(
    samePlayerCosts.find((r) => r.id === 'catalog:usb:neutrik-nausb-w-ab'),
    undefined,
    'P1 catalog NAUSB-W must deduplicate against P1 own Electronics NAUSB-W (total must be 1)',
  );
});

void test('Thread #19 & #20: mixed premade/discrete honors Electronics cut/route precedence, duplicate route holds, and excludes mapped plugs', async () => {
  const jp = japaneseFightStick();
  const dockBase = await buildDockProject(jp, jp);
  const dockGroups = wireGroups(wirePanels(dockBase)).filter((g) => g.panel.id.startsWith('dock:'));
  const p1Group = required(dockGroups[0]);
  const p2Group = required(dockGroups[1]);

  const p1Board = createCatalogEncoder('brook-gen5-full', {
    id: 'enc-p1',
    meta: { variantId: 'brook-gen5-full', harnessIds: ['brook-fighting-board-cable'] },
  });
  const p2Board = createCatalogEncoder('gp2040-pico-r3', {
    id: 'enc-p2',
    meta: { variantId: 'gp2040-pico-r3', harnessIds: ['discrete-leads'] },
  });
  const p1Sig = required(p1Group.targets.find((t) => t.kind === 'signal'));
  const p1Gnd = required(p1Group.targets.find((t) => t.kind === 'ground'));
  const p2Sigs = p2Group.targets.filter((t) => t.kind === 'signal');
  const p2Gnd = required(p2Group.targets.find((t) => t.kind === 'ground'));
  const picoSigPins = p2Board.terminals.filter(
    (t) => t.kind === 'signal' && t.status === 'available',
  );
  const picoGndPin = required(
    p2Board.terminals.find((t) => t.kind === 'ground' && t.status === 'available'),
  );

  const lP1Sig = makeLink({
    id: 'p1-s',
    target: p1Sig.id,
    board: p1Board.id,
    pin: 'j-20pin-13',
    plug: 'P1-J20',
    length: 10,
    slack: 2,
  });
  const lP1Gnd = makeLink({
    id: 'p1-g',
    target: p1Gnd.id,
    board: p1Board.id,
    pin: 'j-20pin-3',
    plug: 'P1-J20',
    length: 10,
    slack: 2,
  });
  const lP2Mapped = makeLink({
    id: 'p2-s1',
    target: required(p2Sigs[0]).id,
    board: p2Board.id,
    pin: required(picoSigPins[0]).id,
    plug: 'P2-PICO',
    length: 10,
    slack: 2, // 12 in Wiring measurement
  });
  const lP2Unmapped = makeLink({
    id: 'p2-g1',
    target: p2Gnd.id,
    board: p2Board.id,
    pin: picoGndPin.id,
    plug: 'P2-AUX',
    length: 12,
    slack: 0, // 12 in Wiring measurement
  });

  const makePlan = (
    leadsForP2: readonly { cut: number | null; slack: number | null; connector: string }[],
  ) => {
    const plan = emptyElectronics();
    const devA = { ...newDevice('encoder'), id: 'dev-a', x: 0, y: 0, z: 0 };
    const devB = { ...newDevice('load'), id: 'dev-b', x: 0, y: 9, z: 0 };
    plan.devices.push(devA, devB);
    for (const [idx, spec] of leadsForP2.entries()) {
      const lead = {
        ...newLead('signal', devA.id, devB.id),
        id: 'el-' + (idx + 1),
        link: lP2Mapped.id,
        cut: spec.cut,
        slack: spec.slack,
        connector: spec.connector,
      };
      plan.leads.push(lead);
    }
    return plan;
  };

  const baseWiring = validateWiring({
    boards: [p1Board, p2Board],
    links: [lP1Sig, lP1Gnd, lP2Mapped, lP2Unmapped],
  });

  // (a) Unique Electronics final cut (24 in) overrides Wiring measurement (12 in) -> (24 + 12) / 12 = 3 ft!
  // AND mapped plug P2-PICO is excluded from wiring:plugs, leaving ONLY unmapped P2-AUX (quantity = 1)!
  const cutProj: ArtProject = {
    ...dockBase,
    wiring: baseWiring,
    cabinet: withElectronics(
      required(dockBase.cabinet),
      makePlan([{ cut: 24, slack: 2, connector: 'JST-XH' }]),
    ),
  };
  const cutCosts = costItems(cutProj, 'combined');
  assert.equal(
    cutCosts.find((r) => r.id === 'wiring:wire')?.quantity,
    3,
    'Unique Electronics cut (24 in) + unmapped Wiring lead (12 in) must total 3 ft',
  );
  assert.equal(
    cutCosts.find((r) => r.id === 'wiring:plugs')?.quantity,
    1,
    'Covered P1-J20 and Electronics-mapped P2-PICO must both be excluded, leaving only P2-AUX',
  );
  assert.equal(cutCosts.find((r) => r.id === 'electronics:connector:JST-XH')?.quantity, 1);

  // If P2-AUX is renamed to P2-PICO (so ALL uncovered plugs are Electronics-mapped), wiring:plugs must be removed completely!
  const allMappedPlugsProj: ArtProject = {
    ...cutProj,
    wiring: validateWiring({
      boards: [p1Board, p2Board],
      links: [lP1Sig, lP1Gnd, lP2Mapped, { ...lP2Unmapped, plug: 'P2-PICO' }],
    }),
  };
  assert.equal(
    costItems(allMappedPlugsProj, 'combined').find((r) => r.id === 'wiring:plugs'),
    undefined,
    'wiring:plugs must be removed when every uncovered plug is already mapped in Electronics',
  );

  // (b) Unique Electronics 3D route estimate (distance 9 + slack 3 = 12 in) when Wiring length & cut are null -> (12 + 12) / 12 = 2 ft!
  const routeProj: ArtProject = {
    ...dockBase,
    wiring: validateWiring({
      boards: [p1Board, p2Board],
      links: [lP1Sig, lP1Gnd, { ...lP2Mapped, length: null, slack: null }, lP2Unmapped],
    }),
    cabinet: withElectronics(
      required(dockBase.cabinet),
      makePlan([{ cut: null, slack: 3, connector: 'JST-XH' }]),
    ),
  };
  assert.equal(
    costItems(routeProj, 'combined').find((r) => r.id === 'wiring:wire')?.quantity,
    2,
    'Electronics 3D route estimate (12 in) + unmapped Wiring lead (12 in) must total 2 ft',
  );

  // (c) Duplicate Electronics routes on an uncovered lead must keep wiring:wire unresolved (quantity: null)!
  const dupProj: ArtProject = {
    ...dockBase,
    wiring: baseWiring,
    cabinet: withElectronics(
      required(dockBase.cabinet),
      makePlan([
        { cut: 24, slack: 2, connector: 'JST-XH' },
        { cut: 18, slack: 2, connector: 'JST-XH' },
      ]),
    ),
  };
  assert.equal(
    costItems(dupProj, 'combined').find((r) => r.id === 'wiring:wire')?.quantity,
    null,
    'Duplicate Electronics routes on an uncovered lead must hold wiring:wire quantity as null',
  );
});

void test('Thread #1: mixed Brook/Pico dock fails reconcileWiringById if Pico wiring:ends or wiring:wire is missing or undercounted, and passes when exact', async () => {
  const jp = japaneseFightStick();
  const dockBase = await buildDockProject(jp, jp);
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
  assert.equal(proposed.holds.length, 0, proposed.holds.join('; '));

  // Measure every link so expected wire feet is exact and deterministic.
  const measuredWiring = validateWiring({
    boards: proposed.nextWiring.boards,
    links: proposed.nextWiring.links.map((l) => ({ ...l, length: 10, slack: 2 })),
  });
  const mixedProj: ArtProject = { ...dockBase, wiring: measuredWiring };

  // 1. Exact Budget costs pass reconciliation cleanly.
  const exactCosts = costItems(mixedProj, 'combined');
  assert.ok(exactCosts.some((r) => r.id === 'catalog:harness:brook-fighting-board-cable'));
  const exactRec = reconcileWiringById(mixedProj, 'in');
  assert.equal(exactRec.allConsistent, true, exactRec.mismatches.join('; '));

  // 2. Missing wiring:ends MUST fail even though a Brook catalog:harness:* row is present!
  const missingEnds = exactCosts.filter((r) => r.id !== 'wiring:ends');
  const recMissingEnds = reconcileWiringById(mixedProj, 'in', missingEnds);
  assert.equal(recMissingEnds.allConsistent, false);
  assert.ok(recMissingEnds.mismatches.some((m) => /wiring:ends/i.test(m)));

  // 3. Undercounted wiring:ends MUST fail!
  const underEnds = exactCosts.map((r) =>
    r.id === 'wiring:ends' && typeof r.quantity === 'number'
      ? { ...r, quantity: r.quantity - 2 }
      : r,
  );
  const recUnderEnds = reconcileWiringById(mixedProj, 'in', underEnds);
  assert.equal(recUnderEnds.allConsistent, false);
  assert.ok(recUnderEnds.mismatches.some((m) => /Budget terminations/i.test(m)));

  // 4. Missing wiring:wire MUST fail even though a Brook catalog:harness:* row is present!
  const missingWire = exactCosts.filter((r) => r.id !== 'wiring:wire');
  const recMissingWire = reconcileWiringById(mixedProj, 'in', missingWire);
  assert.equal(recMissingWire.allConsistent, false);
  assert.ok(recMissingWire.mismatches.some((m) => /wiring:wire/i.test(m)));

  // 5. Undercounted wiring:wire MUST fail!
  const underWire = exactCosts.map((r) =>
    r.id === 'wiring:wire' && typeof r.quantity === 'number'
      ? { ...r, quantity: r.quantity - 0.5 }
      : r,
  );
  const recUnderWire = reconcileWiringById(mixedProj, 'in', underWire);
  assert.equal(recUnderWire.allConsistent, false);
  assert.ok(recUnderWire.mismatches.some((m) => /Budget wire feet/i.test(m)));

  // 6. Fully covered standalone Brook project allows wiring:ends & wiring:wire to be absent.
  const standalone = makeStandaloneProject(jp);
  const standaloneGroup = required(wireGroups(wirePanels(standalone))[0]);
  const brookOnly = proposeCatalogWiring(standalone, [
    {
      groupId: standaloneGroup.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['brook-fighting-board-cable'],
    },
  ]);
  const brookProj: ArtProject = { ...standalone, wiring: brookOnly.nextWiring };
  const brookRec = reconcileWiringById(brookProj, 'in');
  assert.equal(brookRec.allConsistent, true, brookRec.mismatches.join('; '));
});

void test('Hybrid fa-usa-wire-bundle + discrete-leads preserves supplemental .250" discrete wire & ends in Budget and reconciles idempotently', () => {
  const us = americanFightStick();
  const project = makeStandaloneProject(us);
  const group = required(wireGroups(wirePanels(project))[0]);
  const overrides: Record<string, string> = {
    stick: 'il-eurojoystick-2-cherry-187',
    b1: 'cherry-d44x-250',
    b2: 'il-psl-l-d44x-187',
    b3: 'il-psl-l-d44x-187',
    b4: 'il-psl-l-d44x-187',
    b5: 'il-psl-l-d44x-187',
    b6: 'il-psl-l-d44x-187',
  };
  const proposal = proposeCatalogWiring(project, [
    {
      groupId: group.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['fa-usa-wire-bundle', 'discrete-leads'],
      plugPrefix: 'J1-USA',
      partVariantOverrides: overrides,
    },
  ]);

  const b1Links = proposal.nextWiring.links.filter((l) => l.target.startsWith('controller:b1:'));
  assert.equal(b1Links.length, 2, 'b1 should have both signal and ground links');
  assert.ok(
    b1Links.every((l) => l.plug === 'J1-USA-DISC'),
    `Expected -DISC plug on supplemental .250" button links, got: ${b1Links.map((l) => l.plug).join(', ')}`,
  );

  const b2Links = proposal.nextWiring.links.filter((l) => l.target.startsWith('controller:b2:'));
  assert.ok(
    b2Links.every((l) => l.plug === 'J1-USA'),
    'USA-bundle-covered .187" button should keep base J1-USA plug',
  );

  const wired: ArtProject = { ...project, wiring: proposal.nextWiring };
  const covered = coveredCatalogLinkIds(wired, 'controller');
  for (const link of b1Links) {
    assert.equal(
      covered.has(link.id),
      false,
      `Supplemental .250" link ${link.id} must remain uncovered`,
    );
  }
  for (const link of b2Links) {
    assert.equal(covered.has(link.id), true, `USA-bundle link ${link.id} should be covered`);
  }

  const rows = costItems(wired, 'controller');
  assert.ok(rows.some((r) => r.id === 'catalog:harness:fa-usa-wire-bundle'));
  const wireRow = rows.find((r) => r.id === 'wiring:wire');
  const endsRow = rows.find((r) => r.id === 'wiring:ends');
  assert.ok(wireRow, 'wiring:wire must remain present for supplemental .250" discrete leads');
  assert.ok(endsRow, 'wiring:ends must remain present for supplemental .250" discrete leads');
  assert.equal(
    endsRow.quantity,
    2 * proposal.nextWiring.links.filter((l) => !covered.has(l.id)).length,
    'wiring:ends must equal 2x uncovered discrete links',
  );
  assert.ok(
    typeof endsRow.quantity === 'number' && endsRow.quantity >= 4,
    'At least 4 terminations required for uncovered b1 signal + ground',
  );

  const rec = reconcileWiringById(wired, 'in');
  assert.equal(rec.allConsistent, true, rec.mismatches.join('; '));

  // Reopening with the stripped base plug prefix ('J1-USA') must be idempotent (0 changes).
  const reopened = proposeCatalogWiring(wired, [
    {
      groupId: group.id,
      profileId: 'brook-gen5-full',
      harnessIds: ['fa-usa-wire-bundle', 'discrete-leads'],
      plugPrefix: 'J1-USA',
      partVariantOverrides: overrides,
    },
  ]);
  assert.equal(
    reopened.changedCount,
    0,
    'Reopening hybrid stick with base plug must be idempotent',
  );
});
