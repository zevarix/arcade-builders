import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { catalog, procurement } from '../../.build/editor/editor/build-parts.mjs';
import { stepKits } from '../../.build/editor/editor/assembly-kit.mjs';
import { assemblyStock } from '../../.build/editor/editor/assembly-stock.mjs';
import {
  cabinetVersion,
  validateCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { inspectPanel } from '../../.build/editor/editor/construction-geometry.mjs';
import {
  packagePanel,
  panelDxf,
  schedule,
} from '../../.build/editor/editor/construction-output.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import {
  emptyBudget,
  estimate,
  updateLine,
  type CostItem,
} from '../../.build/editor/editor/cost-model.mjs';
import {
  blankDisplayStand,
  exampleAttachedStand,
  exampleFloorStand,
  switchStandArrangement,
  type DisplayStand,
} from '../../.build/editor/editor/display-stand-model.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { shoppingPlan } from '../../.build/editor/editor/first-shopping.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { machiningTargets } from '../../.build/editor/editor/machining-cabinet.mjs';
import { hardwarePlan } from '../../.build/editor/editor/ready-hardware-plan.mjs';
import { newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { reviewWorkshop } from '../../.build/editor/editor/ready-review.mjs';
import { linkRecord } from '../../.build/editor/editor/ready-storage.mjs';
import { template } from '../../.build/editor/editor/ready-templates-model.mjs';
import { emptyReview, newRemoval } from '../../.build/editor/editor/review-model.mjs';
import { cabinetPlan, cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { readStoredZip } from '../archive-reader.mts';
import { required } from '../tooling-helpers.mts';

async function legendById(id: string): Promise<Cabinet> {
  return buildLegend(
    required(
      legends.find((l) => l.id === id),
      id,
    ),
  );
}

function withStand(c: Cabinet, stand: DisplayStand): Cabinet {
  const copy = structuredClone(c);
  const display = required(copy.equipment?.display);
  display.external = true;
  display.stand = stand;
  return copy;
}

function measuredStand(
  stand: DisplayStand,
  kind: 'purchased' | 'custom' = stand.arrangement === 'floor' ? 'purchased' : 'custom',
): DisplayStand {
  return {
    ...stand,
    kind,
    source: 'Shop caliper check <verified> & logged',
    vesaWidth: 15.75,
    vesaHeight: 15.75,
    fasteners: '4 × M8 × 25 mm steel bolts <class 8.8>',
    loadRatingKg: 50,
    standMassKg: 14.5,
    stabilityNote: '10° loaded tilt check passed on level floor',
    ...(stand.arrangement === 'attached'
      ? { attachFasteners: '4 × 5/16-18 carriage bolts & steel backing plate' }
      : {}),
  };
}

function makeProject(cabinet: Cabinet): ArtProject {
  return {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet,
  };
}

async function withLinkedWorkshop(project: ArtProject): Promise<ArtProject> {
  const { doc, digest } = await cabinetSnapshot(required(project.cabinet));
  const w = newWorkshop(doc, digest);
  const workshop = await linkRecord(doc, w);
  return { ...project, cabinet: doc, workshop };
}

function byId(items: readonly CostItem[], id: string): CostItem {
  return required(
    items.find((item) => item.id === id),
    id,
  );
}

function standLikeIds(items: readonly CostItem[]): string[] {
  return items
    .map((item) => item.id)
    .filter((id) => id.startsWith('display:') || id.startsWith('shop:part:V'))
    .sort();
}

void test('Budget and Workshop reconcile floor stand and attached upright to single non-duplicate counts', async () => {
  const pedestal = await legendById('pedestal');

  // 1. Purchased floor stand (measured VESA, fasteners, cover).
  const floorPurchased = withStand(
    pedestal,
    measuredStand(exampleFloorStand(pedestal), 'purchased'),
  );
  const floorProject = makeProject(floorPurchased);
  const floorBudgetOnly = costItems(floorProject, 'cabinet');
  assert.deepEqual(standLikeIds(floorBudgetOnly), [
    'display:cable-cover',
    'display:main',
    'display:stand-floor',
    'display:vesa-hardware',
  ]);
  assert.equal(byId(floorBudgetOnly, 'display:main').quantity, 1);
  assert.equal(byId(floorBudgetOnly, 'display:stand-floor').quantity, 1);
  assert.match(byId(floorBudgetOnly, 'display:stand-floor').name, /Purchased rear floor TV stand/);
  assert.match(byId(floorBudgetOnly, 'display:stand-floor').source, /Purchased assembly/);
  assert.equal(byId(floorBudgetOnly, 'display:vesa-hardware').quantity, 1);
  assert.equal(byId(floorBudgetOnly, 'display:cable-cover').quantity, 1);
  assert.match(byId(floorBudgetOnly, 'display:cable-cover').hint ?? '', /Non-structural/);

  // With saved Workshop linked: shop:part:V2* replace display:stand-floor / vesa / cover 1-for-1.
  const floorWithShop = await withLinkedWorkshop(floorProject);
  const floorShopBudget = costItems(floorWithShop, 'cabinet');
  assert.deepEqual(standLikeIds(floorShopBudget), [
    'display:main',
    'shop:part:V2',
    'shop:part:V2-C',
    'shop:part:V2-M',
  ]);
  assert.equal(byId(floorShopBudget, 'display:main').quantity, 1);
  assert.equal(byId(floorShopBudget, 'shop:part:V2').quantity, 1);
  assert.equal(byId(floorShopBudget, 'shop:part:V2-M').quantity, 1);
  assert.equal(byId(floorShopBudget, 'shop:part:V2-C').quantity, 1);

  // Purchased floor stand with UNKNOWN VESA/fasteners and NO cover preserves unverified allowance.
  const floorUnknownVesa = withStand(pedestal, {
    ...measuredStand(exampleFloorStand(pedestal), 'purchased'),
    vesaWidth: null,
    vesaHeight: null,
    fasteners: '',
    coverWidth: null,
    coverHeight: null,
    coverDepth: null,
  });
  const floorUnkBudget = costItems(makeProject(floorUnknownVesa), 'cabinet');
  assert.deepEqual(standLikeIds(floorUnkBudget), [
    'display:main',
    'display:stand-floor',
    'display:vesa-hardware',
  ]);
  assert.equal(byId(floorUnkBudget, 'display:stand-floor').quantity, 1);
  assert.equal(byId(floorUnkBudget, 'display:vesa-hardware').quantity, null);
  assert.match(byId(floorUnkBudget, 'display:vesa-hardware').source, /Unverified allowance/);

  const floorUnkWithShop = costItems(
    await withLinkedWorkshop(makeProject(floorUnknownVesa)),
    'cabinet',
  );
  assert.deepEqual(standLikeIds(floorUnkWithShop), [
    'display:main',
    'display:vesa-hardware',
    'shop:part:V2',
  ]);
  assert.equal(byId(floorUnkWithShop, 'shop:part:V2').quantity, 1);
  assert.equal(byId(floorUnkWithShop, 'display:vesa-hardware').quantity, null);

  // 2. Custom attached upright (measured VESA, fasteners, shell attachment, cover).
  const attachedCustom = withStand(
    pedestal,
    measuredStand(exampleAttachedStand(pedestal), 'custom'),
  );
  const attachedProject = makeProject(attachedCustom);
  const attachedBudgetOnly = costItems(attachedProject, 'cabinet');
  assert.deepEqual(standLikeIds(attachedBudgetOnly), [
    'display:cable-cover',
    'display:main',
    'display:stand-attachment',
    'display:stand-upright',
    'display:vesa-hardware',
  ]);
  assert.equal(byId(attachedBudgetOnly, 'display:main').quantity, 1);
  assert.equal(byId(attachedBudgetOnly, 'display:stand-upright').quantity, 1);
  assert.match(byId(attachedBudgetOnly, 'display:stand-upright').source, /Builder-measured stock/);
  assert.equal(byId(attachedBudgetOnly, 'display:stand-attachment').quantity, 1);
  assert.equal(byId(attachedBudgetOnly, 'display:vesa-hardware').quantity, 1);
  assert.equal(byId(attachedBudgetOnly, 'display:cable-cover').quantity, 1);

  const attachedWithShop = await withLinkedWorkshop(attachedProject);
  const attachedShopBudget = costItems(attachedWithShop, 'cabinet');
  assert.deepEqual(standLikeIds(attachedShopBudget), [
    'display:main',
    'shop:part:V2',
    'shop:part:V2-A',
    'shop:part:V2-C',
    'shop:part:V2-M',
  ]);
  assert.equal(byId(attachedBudgetOnly, 'display:stand-upright').category, 'hardware');
  assert.equal(byId(attachedBudgetOnly, 'display:cable-cover').category, 'hardware');
  assert.equal(byId(attachedShopBudget, 'shop:part:V2').category, 'hardware');
  assert.equal(byId(attachedShopBudget, 'shop:part:V2-A').category, 'hardware');
  assert.equal(byId(attachedShopBudget, 'shop:part:V2-M').category, 'hardware');
  assert.equal(byId(attachedShopBudget, 'shop:part:V2-C').category, 'hardware');

  // Floor stand with missing baseFrontOffset or postHeight <= baseHeight stays unverified (null qty + hold).
  for (const invalidPatch of [
    { baseFrontOffset: null },
    { postHeight: 0.75, baseHeight: 0.75 },
  ] as const) {
    const badFloor = withStand(pedestal, {
      ...measuredStand(exampleFloorStand(pedestal), 'purchased'),
      ...invalidPatch,
    });
    assert.equal(
      byId(costItems(makeProject(badFloor), 'cabinet'), 'display:stand-floor').quantity,
      null,
    );
    const badSnap = await cabinetSnapshot(badFloor);
    const badReport = reviewWorkshop(badSnap.doc, newWorkshop(badSnap.doc, badSnap.digest), 'in');
    assert.equal(required(badReport.manifest.parts.find((p) => p.id === 'V2')).kind, 'reference');
    assert.ok(badReport.manifest.holds.some((h) => h.includes('Complete missing rear TV stand')));
  }

  // Attached upright with unknown attachment fasteners keeps display:stand-attachment as null allowance.
  const attachedNoBolts = withStand(pedestal, {
    ...measuredStand(exampleAttachedStand(pedestal), 'custom'),
    attachFasteners: '',
  });
  const attachedNoBoltsShop = costItems(
    await withLinkedWorkshop(makeProject(attachedNoBolts)),
    'cabinet',
  );
  assert.deepEqual(standLikeIds(attachedNoBoltsShop), [
    'display:main',
    'display:stand-attachment',
    'shop:part:V2',
    'shop:part:V2-C',
    'shop:part:V2-M',
  ]);
  assert.equal(byId(attachedNoBoltsShop, 'display:stand-attachment').quantity, null);

  // 3. Example floor & attached stands stay reference-only in Workshop and keep unverified allowances in Budget.
  for (const [arrangement, example] of [
    ['floor', exampleFloorStand(pedestal)],
    ['attached', exampleAttachedStand(pedestal)],
  ] as const) {
    const doc = withStand(pedestal, example);
    const snap = await cabinetSnapshot(doc);
    const report = reviewWorkshop(snap.doc, newWorkshop(snap.doc, snap.digest), 'in');
    const v2 = required(report.manifest.parts.find((p) => p.id === 'V2'));
    assert.equal(v2.kind, 'reference');
    assert.match(v2.label, /example reference/);
    assert.ok(report.manifest.holds.some((h) => h.includes('Example reference only')));
    assert.ok(report.manifest.holds.some((h) => h.startsWith('V2-M')));
    if (arrangement === 'attached') {
      assert.ok(report.manifest.parts.some((p) => p.id === 'V2-A' && p.kind === 'reference'));
      assert.ok(report.manifest.holds.some((h) => h.startsWith('V2-A')));
    } else {
      assert.equal(
        report.manifest.parts.some((p) => p.id === 'V2-A'),
        false,
      );
    }

    const withoutShop = costItems(makeProject(doc), 'cabinet');
    const withShop = costItems(await withLinkedWorkshop(makeProject(doc)), 'cabinet');
    const standId = arrangement === 'floor' ? 'display:stand-floor' : 'display:stand-upright';
    assert.equal(byId(withoutShop, standId).quantity, null);
    assert.equal(byId(withoutShop, 'display:vesa-hardware').quantity, null);
    assert.deepEqual(standLikeIds(withShop), standLikeIds(withoutShop));
  }

  // Assembly kit stages modeled stand rows once in equipment AND target === 'display' service steps
  // both without Workshop and with linked Workshop.
  const withDisplayService = (doc: Cabinet): Cabinet => {
    const copy = structuredClone(doc);
    copy.review = {
      ...(copy.review ?? emptyReview()),
      removals: [newRemoval('display', 'Display service removal')],
    };
    return copy;
  };
  const standOrderIds = (orders: readonly { line: { id: string } }[]) =>
    orders
      .map((o) => o.line.id)
      .filter((id) => id.startsWith('display:') || id.startsWith('shop:part:V'))
      .sort();

  for (const [doc, expectedRaw, expectedShop] of [
    [
      withDisplayService(floorPurchased),
      ['display:cable-cover', 'display:main', 'display:stand-floor', 'display:vesa-hardware'],
      ['display:main', 'shop:part:V2', 'shop:part:V2-C', 'shop:part:V2-M'],
    ],
    [
      withDisplayService(attachedCustom),
      [
        'display:cable-cover',
        'display:main',
        'display:stand-attachment',
        'display:stand-upright',
        'display:vesa-hardware',
      ],
      ['display:main', 'shop:part:V2', 'shop:part:V2-A', 'shop:part:V2-C', 'shop:part:V2-M'],
    ],
  ] as const) {
    const snap = await cabinetSnapshot(doc);
    const rawProj = makeProject(snap.doc);
    const rawCat = catalog(rawProj, 'in');
    const rawStock = required(
      await assemblyStock(rawProj, snap.doc, snap.digest, 'in', rawCat.parts),
    );
    const rawKits = stepKits(snap.doc, rawCat.drawing, rawStock);
    const rawEquip = required(
      rawKits.steps.find((s) => s.title.toLowerCase().includes('equipment')),
    );
    const rawSvc = required(
      rawKits.service.find((s) => s.title.includes('Display service removal')),
    );
    assert.deepEqual(standOrderIds(rawEquip.orders), [...expectedRaw]);
    assert.deepEqual(standOrderIds(rawSvc.orders), [...expectedRaw]);

    const linkedProj = await withLinkedWorkshop(rawProj);
    const linkedCat = catalog(linkedProj, 'in');
    const linkedStock = required(
      await assemblyStock(linkedProj, snap.doc, snap.digest, 'in', linkedCat.parts),
    );
    const linkedKits = stepKits(snap.doc, linkedCat.drawing, linkedStock);
    const linkedEquip = required(
      linkedKits.steps.find((s) => s.title.toLowerCase().includes('equipment')),
    );
    const linkedSvc = required(
      linkedKits.service.find((s) => s.title.includes('Display service removal')),
    );
    assert.deepEqual(standOrderIds(linkedEquip.orders), [...expectedShop]);
    assert.deepEqual(standOrderIds(linkedSvc.orders), [...expectedShop]);
  }
});

void test('switching stand arrangements and editing stand fields clears stale rows and updates costRevision', async () => {
  const pedestal = await legendById('pedestal');
  const floorStand = measuredStand(exampleFloorStand(pedestal), 'purchased');
  const floorDoc = withStand(pedestal, floorStand);
  const floorProject = makeProject(floorDoc);
  const revFloor = costRevision(floorProject);

  // Price the floor stand and cable cover in Budget.
  let budget = emptyBudget();
  budget.scope = 'cabinet';
  const est0 = estimate(budget, costItems(floorProject, 'cabinet'), revFloor);
  budget = updateLine(budget, required(est0.lines.find((l) => l.id === 'display:stand-floor')), {
    price: 185,
  });
  budget = updateLine(budget, required(est0.lines.find((l) => l.id === 'display:cable-cover')), {
    price: 24,
  });
  floorProject.budget = budget;
  assert.ok(shoppingPlan(floorProject).rows.some((r) => r.line.id === 'display:stand-floor'));

  // Every individual stand edit changes costRevision.
  const mutations: Partial<DisplayStand>[] = [
    { setback: (floorStand.setback ?? 3) + 1 },
    { postHeight: (floorStand.postHeight ?? 60) + 2 },
    { vesaWidth: 11.81 },
    { fasteners: '4 × M6 × 20 mm bolts' },
    { coverWidth: 6 },
    { kind: 'custom' },
    { loadRatingKg: 65 },
    { stabilityNote: 'Updated stability check' },
  ];
  for (const patch of mutations) {
    const edited = withStand(pedestal, { ...floorStand, ...patch });
    assert.notEqual(
      costRevision(makeProject(edited)),
      revFloor,
      'costRevision must change for ' + JSON.stringify(patch),
    );
  }

  // Switch floor -> attached: display:stand-floor becomes orphan and leaves procurement/shoppingPlan.
  const attachedStand: DisplayStand = {
    ...switchStandArrangement(floorStand, 'attached'),
    attachWidth: 18,
    attachHeight: 16,
    attachDepth: 3,
    attachBottom: 12,
    attachFasteners: '4 × 5/16-18 bolts & backing plate',
  };
  const attachedDoc = withStand(pedestal, attachedStand);
  const attachedProject: ArtProject = { ...floorProject, cabinet: attachedDoc };
  const revAttached = costRevision(attachedProject);
  assert.notEqual(revAttached, revFloor);

  const estAttached = estimate(budget, costItems(attachedProject, 'cabinet'), revAttached);
  assert.equal(estAttached.lines.find((l) => l.id === 'display:stand-floor')?.orphan, true);
  assert.equal(estAttached.lines.find((l) => l.id === 'display:stand-upright')?.orphan, false);
  assert.equal(estAttached.lines.find((l) => l.id === 'display:stand-attachment')?.orphan, false);
  const shopAttached = shoppingPlan(attachedProject);
  assert.equal(
    shopAttached.rows.some((r) => r.line.id === 'display:stand-floor'),
    false,
  );
  assert.ok(shopAttached.rows.some((r) => r.line.id === 'display:stand-upright'));
  assert.ok(shopAttached.rows.some((r) => r.line.id === 'display:stand-attachment'));
  assert.equal(
    procurement(attachedProject).rows.some((r) => r.line.id === 'display:stand-floor'),
    false,
  );

  // Switch attached -> room target (external: true, stand: undefined).
  const roomTargetDoc = structuredClone(attachedDoc);
  delete required(roomTargetDoc.equipment?.display).stand;
  const roomTargetProject: ArtProject = { ...floorProject, cabinet: roomTargetDoc };
  const revRoom = costRevision(roomTargetProject);
  assert.notEqual(revRoom, revAttached);
  assert.deepEqual(standLikeIds(costItems(roomTargetProject, 'cabinet')), ['display:main']);
  assert.equal(
    shoppingPlan(roomTargetProject).rows.some((r) => r.line.id.startsWith('display:stand-')),
    false,
  );

  // Switch room target -> cabinet-mounted (external: undefined).
  const mountedDoc = structuredClone(roomTargetDoc);
  delete required(mountedDoc.equipment?.display).external;
  const revMounted = costRevision(makeProject(mountedDoc));
  assert.notEqual(revMounted, revRoom);
  assert.deepEqual(standLikeIds(costItems(makeProject(mountedDoc), 'cabinet')), ['display:main']);

  // Blank stand still yields explicit unknown rows without crashing.
  const blankFloor = withStand(pedestal, blankDisplayStand('floor'));
  const blankItems = costItems(makeProject(blankFloor), 'cabinet');
  assert.equal(byId(blankItems, 'display:stand-floor').quantity, null);
  assert.equal(byId(blankItems, 'display:vesa-hardware').quantity, null);
});

void test('Hardware Plan and exported HTML Cabinet Plan preserve source kinds, datums, unknowns and XSS escaping', async () => {
  const pedestal = await legendById('pedestal');
  const floorDoc = withStand(pedestal, measuredStand(exampleFloorStand(pedestal), 'purchased'));
  const attachedDoc = withStand(pedestal, measuredStand(exampleAttachedStand(pedestal), 'custom'));
  const exampleDoc = withStand(pedestal, exampleFloorStand(pedestal));

  // Hardware plan checks.
  const floorHw = hardwarePlan(floorDoc, 'rev-floor', 'in').flatMap((g) => g.rows);
  assert.ok(floorHw.some((r) => r.key === 'stand:floor'));
  assert.ok(floorHw.some((r) => r.key === 'stand:vesa'));
  assert.ok(floorHw.some((r) => r.key === 'stand:cover'));
  assert.equal(
    floorHw.some((r) => r.key === 'stand:attachment' || r.key === 'stand:attached'),
    false,
  );

  const attachedHw = hardwarePlan(attachedDoc, 'rev-att', 'mm').flatMap((g) => g.rows);
  assert.ok(attachedHw.some((r) => r.key === 'stand:attached'));
  assert.ok(attachedHw.some((r) => r.key === 'stand:attachment'));
  assert.equal(
    attachedHw.some((r) => r.key === 'stand:floor'),
    false,
  );

  const exampleHw = hardwarePlan(exampleDoc, 'rev-ex', 'in').flatMap((g) => g.rows);
  assert.match(required(exampleHw.find((r) => r.key === 'stand:floor')).conflict ?? '', /example/i);
  assert.match(required(exampleHw.find((r) => r.key === 'stand:vesa')).conflict ?? '', /VESA/);

  // Exported HTML Cabinet Plan checks (both in and mm + HTML escaping).
  const floorHtml = await cabinetPlan(floorDoc, 'in');
  assert.match(floorHtml, /Rear TV stand/);
  assert.match(floorHtml, /Independent rear floor stand/);
  assert.match(floorHtml, /Purchased assembly/);
  assert.match(floorHtml, /Room floor datum/);
  assert.match(floorHtml, /Non-structural cable shroud only/);
  assert.match(floorHtml, /Shop caliper check &lt;verified&gt; &amp; logged/);
  assert.doesNotMatch(floorHtml, /<verified>/);
  assert.match(floorHtml, /excluded from cabinet panel DXFs/i);

  const attachedHtml = await cabinetPlan(attachedDoc, 'mm');
  assert.match(attachedHtml, /Pedestal-attached rear upright/);
  assert.match(attachedHtml, /Builder-measured stock/);
  assert.match(attachedHtml, /Shell rear datum/);
  assert.match(attachedHtml, /Shell attachment fasteners/);
  assert.match(attachedHtml, /Excluded from back panel DXF/);

  const exampleHtml = await cabinetPlan(exampleDoc, 'in');
  assert.match(exampleHtml, /Example reference/);
  assert.match(exampleHtml, /VESA mounting pattern/);
  assert.match(exampleHtml, /Unknown/);
  assert.match(exampleHtml, /Unverified/);
});

void test('unqualified stand drilling is excluded from cabinet panel DXFs and dock controller DXFs stay bit-for-bit identical', async () => {
  const pedestal = await legendById('pedestal');
  const readyDraft = {
    ...pedestal,
    construction: {
      stock: { base: 0.75, back: 0.75, front: 0.75 },
      operations: [],
    },
  };
  const readyShell: Cabinet = await validateCabinet({
    ...readyDraft,
    schemaVersion: cabinetVersion(readyDraft),
  });
  const baseBack = inspectPanel(readyShell, 'back');
  assert.equal(baseBack.ready, true);
  const baseBackDxf = panelDxf(baseBack, 'in').content;

  // Floor stand: back panel DXF matches shell without stand (zero stand/VESA holes) and layers.json records exclusion.
  const floorDoc = withStand(readyShell, measuredStand(exampleFloorStand(readyShell), 'purchased'));
  const floorZip = readStoredZip(
    Buffer.from(await (await packagePanel(floorDoc, 'back', 'in')).arrayBuffer()),
  );
  assert.equal(required(floorZip.get('back-in.dxf')).toString(), baseBackDxf);
  assert.match(
    required(floorZip.get('layers.json')).toString(),
    /Rear TV stand, VESA and shell attachment drilling are excluded/,
  );
  assert.match(
    required(floorZip.get('schedule.html')).toString(),
    /Rear TV stand · outside DXF output/,
  );

  // Attached upright: inspectPanel(), direct panelDxf(), packagePanel(), schedule(), and 1:1 template()
  // all uniformly withhold the back panel DXF; left panel still exports.
  const attachedDoc = withStand(
    readyShell,
    measuredStand(exampleAttachedStand(readyShell), 'custom'),
  );
  const attachedBack = inspectPanel(attachedDoc, 'back');
  assert.equal(attachedBack.ready, false);
  assert.ok(
    attachedBack.issues.some((i) => i.includes('Rear TV upright attaches to the back panel')),
  );
  assert.throws(() => panelDxf(attachedBack, 'in'), /Resolve panel measurements and conflicts/);
  assert.ok(
    template(attachedDoc, 'back').issues.some((i) =>
      i.includes('Rear TV upright attaches to the back panel'),
    ),
  );
  await assert.rejects(
    packagePanel(attachedDoc, 'back', 'in'),
    /withheld from cabinet panel DXF export/,
  );
  await assert.rejects(
    packagePanel(attachedDoc, 'back', 'mm'),
    /withheld from cabinet panel DXF export/,
  );
  const backSchedule = schedule(attachedDoc, 'in', 'a'.repeat(64), 'back');
  assert.match(backSchedule, /DXF withheld\./);
  assert.match(backSchedule, /Rear TV upright attaches to the back panel/);
  const leftZip = readStoredZip(
    Buffer.from(await (await packagePanel(attachedDoc, 'left', 'in')).arrayBuffer()),
  );
  assert.ok(leftZip.get('left-in.dxf'));
  assert.match(
    required(leftZip.get('layers.json')).toString(),
    /Rear TV stand, VESA and shell attachment drilling are excluded/,
  );

  // All three dock presets (dock, dock-32, dock-43): BOTH removable sticks' controller DXFs remain 100% bit-for-bit identical!
  for (const id of ['dock', 'dock-32', 'dock-43'] as const) {
    const preset = await legendById(id);
    const baselineTargets = machiningTargets(preset);
    assert.equal(baselineTargets.length, 2, id + ' should have two removable sticks');
    const baselineDxf = baselineTargets.map((t) => ({
      in: buildDxfPackage(t.design, 'in'),
      mm: buildDxfPackage(t.design, 'mm'),
    }));

    for (const stand of [
      measuredStand(exampleFloorStand(preset), 'purchased'),
      measuredStand(exampleAttachedStand(preset), 'custom'),
    ]) {
      const updated = withStand(preset, stand);
      const nextTargets = machiningTargets(updated);
      assert.equal(nextTargets.length, 2);
      for (const [i, target] of nextTargets.entries()) {
        assert.deepEqual(
          buildDxfPackage(target.design, 'in'),
          required(baselineDxf[i]).in,
          id + ' slot ' + i + ' (in) must remain bit-for-bit identical for ' + stand.arrangement,
        );
        assert.deepEqual(
          buildDxfPackage(target.design, 'mm'),
          required(baselineDxf[i]).mm,
          id + ' slot ' + i + ' (mm) must remain bit-for-bit identical for ' + stand.arrangement,
        );
      }
    }
  }
});

void test('all 51 Gallery presets remain unchanged without modeled stand in Budget, Workshop, Hardware Plan and HTML Plan', async () => {
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const doc = await buildLegend(legend);
    const proj = makeProject(doc);
    const items = costItems(proj, 'cabinet');
    assert.equal(
      items.some(
        (r) =>
          r.id.startsWith('display:stand-') ||
          r.id === 'display:vesa-hardware' ||
          r.id === 'display:cable-cover',
      ),
      false,
      legend.id,
    );
    const hw = hardwarePlan(doc, 'rev', 'in').flatMap((g) => g.rows);
    assert.equal(
      hw.some((r) => r.key.startsWith('stand:')),
      false,
      legend.id,
    );
    if (legend.id === 'pedestal') {
      const snap = await cabinetSnapshot(doc);
      const review = reviewWorkshop(snap.doc, newWorkshop(snap.doc, snap.digest), 'in');
      assert.equal(review.manifest.parts.find((p) => p.id === 'V2')?.kind, 'hardware');
      assert.equal(
        review.manifest.parts.some((p) => p.id === 'V2-M' || p.id === 'V2-A' || p.id === 'V2-C'),
        false,
      );
      const html = await cabinetPlan(snap.doc, 'in');
      assert.doesNotMatch(html, /Rear TV stand/);
    }
  }
});
