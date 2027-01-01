import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import { accessoryChecks } from '../../.build/editor/editor/accessory-checks.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { artFaces } from '../../.build/editor/editor/art-masks.mjs';
import { stepKits } from '../../.build/editor/editor/assembly-kit.mjs';
import { autoElectronics } from '../../.build/editor/editor/auto-electronics.mjs';
import { suggestRoute } from '../../.build/editor/editor/auto-electronics-routes.mjs';
import { proposeWiring, wireGroups } from '../../.build/editor/editor/auto-wire-model.mjs';
import { catalog } from '../../.build/editor/editor/build-parts.mjs';
import {
  cabinetCodec,
  cabinetVersion,
  validateCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { lockingCasters } from '../../.build/editor/editor/caster-set.mjs';
import { inspectPanel } from '../../.build/editor/editor/construction-geometry.mjs';
import {
  packagePanel,
  panelDxf,
  schedule,
} from '../../.build/editor/editor/construction-output.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { standTransportEnvelope } from '../../.build/editor/editor/display-stand-checks.mjs';
import { standGeometry } from '../../.build/editor/editor/display-stand-geometry.mjs';
import {
  exampleAttachedStand,
  exampleFloorStand,
  switchStandArrangement,
  type DisplayStand,
} from '../../.build/editor/editor/display-stand-model.mjs';
import { standCostItems, standPanelHold } from '../../.build/editor/editor/display-stand-plan.mjs';
import { buildDxfPackage, type DxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { newDevice, newLead } from '../../.build/editor/editor/electronics-model.mjs';
import { draftPlan } from '../../.build/editor/editor/electronics-project.mjs';
import { routeInfo, routeScene } from '../../.build/editor/editor/electronics-routes.mjs';
import { inspectEquipment } from '../../.build/editor/editor/equipment-checks.mjs';
import { guide } from '../../.build/editor/editor/exploded-model.mjs';
import { setupEnvelope } from '../../.build/editor/editor/form-geometry.mjs';
import { startCabinet } from '../../.build/editor/editor/form-presets.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { machiningTargets } from '../../.build/editor/editor/machining-cabinet.mjs';
import { fitMount } from '../../.build/editor/editor/mount-fit.mjs';
import { accessReview } from '../../.build/editor/editor/ready-access.mjs';
import { newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { reviewWorkshop } from '../../.build/editor/editor/ready-review.mjs';
import { linkRecord } from '../../.build/editor/editor/ready-storage.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import { reviewGeometry } from '../../.build/editor/editor/review-geometry.mjs';
import { cabinetPlan, cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { stationChecks } from '../../.build/editor/editor/station-geometry.mjs';
import { examplePlayers } from '../../.build/editor/editor/station-model.mjs';
import { gpEncoder, wiringChecks } from '../../.build/editor/editor/wire-model.mjs';
import { wirePanels } from '../../.build/editor/editor/wire-targets.mjs';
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

function makeProject(cabinet: Cabinet): ArtProject {
  return {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet,
  };
}

function measuredStand(c: Cabinet, arrangement: 'floor' | 'attached'): DisplayStand {
  const base = arrangement === 'floor' ? exampleFloorStand(c) : exampleAttachedStand(c);
  return {
    ...base,
    kind: arrangement === 'floor' ? 'purchased' : 'custom',
    source: 'Shop tape measurements · 2026-12',
    setback: 4.5,
    offsetX: 0,
    bracketDepth: 3.5,
    channelWidth: 2,
    channelDepth: 1.25,
    cableBend: 1.5,
    rearService: 6,
    vesaWidth: 15.75,
    vesaHeight: 15.75,
    fasteners: '4 × M8 × 25 mm steel bolts with washers',
    loadRatingKg: 50,
    standMassKg: 14,
    stabilityNote: '10 deg tilt check verified on level floor.',
    ...(base.coverDepth !== null ? { coverDepth: 4.5 } : {}),
    ...(arrangement === 'floor'
      ? { baseWidth: 40, baseDepth: 18, baseHeight: 0.75, baseFrontOffset: 3.5 }
      : {
          postWidth: 2.5,
          postDepth: 2.5,
          attachWidth: 22,
          attachHeight: 16,
          attachDepth: 4.5,
          attachBottom: 12,
          attachFasteners: '4 × 5/16-18 carriage bolts through backing plate',
        }),
  };
}

async function configureExternalDisplay(
  base: Cabinet,
  mode: 'room' | 'floor' | 'attached',
  options?: { lowerShell?: boolean; stockThickness?: number },
): Promise<Cabinet> {
  const c = structuredClone(base);
  if (options?.lowerShell) {
    const rear = c.shell.rear ?? 35;
    const nextHeight = rear + 3.5;
    c.shell = {
      ...c.shell,
      rakeZ: rear + 1,
      crownZ: rear + 2,
      height: nextHeight,
    };
    if (c.rails) {
      c.rails = c.rails.filter((r) => r.z === null || r.z + (r.height ?? 0) <= nextHeight - 1);
    }
  }
  const eq = required(c.equipment);
  const d = required(eq.display);
  eq.source = 'Measured hardware · 2026-12';
  eq.gap = 0.25;
  eq.tolerance = 0.125;
  d.external = true;
  d.mass = 12;
  d.model = 'Measured 43 in LED display';
  d.compatibility = 'VESA 400 × 400 mm';
  d.orientation = 'Landscape';
  d.attachment = '4 × M8 into VESA plate';
  d.body = {
    ...d.body,
    depth: 2,
    x: (c.shell.width ?? 48) / 2,
    y: 1,
    z: Math.max(d.body.z ?? 53, (c.shell.height ?? 38.5) + 14.5),
    tilt: 0,
  };
  d.datum = { x: 0, up: 0, behind: 2 };
  d.bracket = { width: 16, height: 12, depth: 1.7, x: 0, up: 0, behind: 2.3 };
  d.plug = { width: 4, height: 2, depth: 1.25, x: -13, up: -6, behind: 2 };
  d.vent = { width: 14, height: 2, depth: 1.5, x: 0, up: 8, behind: 2 };
  d.tool = { width: 3, height: 3, depth: 1.5, x: 13, up: -6, behind: 2 };
  d.button = { width: 2, height: 1, depth: 1, x: 15, up: -9, behind: 2 };
  if (mode === 'room') {
    delete d.stand;
  } else {
    d.stand = measuredStand(c, mode);
  }
  if (c.form) c.form.backClearance = 30;
  if (c.review) {
    c.review.tolerance = 0.125;
    c.review.source = 'Shop tape measurements · 2026-12';
    c.review.masses = { cabinet: 24, controller: 6, other: 2 };
  }
  if (options?.stockThickness !== undefined) {
    c.construction = {
      stock: {
        base: options.stockThickness,
        back: options.stockThickness,
        front: options.stockThickness,
        top: options.stockThickness,
      },
      operations: [],
    };
  }
  const draft = { ...c, schemaVersion: cabinetVersion(c) };
  return validateCabinet(draft);
}

function primaryOpeningCount(pkg: DxfPackage): number {
  return pkg.schedule.files
    .flatMap((file) => file.operations)
    .filter((op) => op.layer === 'PRIMARY_OPENINGS').length;
}

function isFiniteBounds(b: {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
}): boolean {
  return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].every((n) => Number.isFinite(n));
}

function isFiniteEnvelope(e: {
  width: number | null;
  depth: number | null;
  height: number | null;
  minWidth?: number | null;
  minDepth?: number | null;
  minHeight?: number | null;
  minX: number | null;
  maxX: number | null;
  minY: number | null;
  maxY: number | null;
  minZ: number | null;
  maxZ: number | null;
}): boolean {
  const requiredFinite = [e.minX, e.maxX, e.minY, e.maxY];
  const optionalFinite = [
    e.width,
    e.depth,
    e.height,
    e.minWidth,
    e.minDepth,
    e.minHeight,
    e.minZ,
    e.maxZ,
  ];
  return (
    requiredFinite.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    optionalFinite.every((n) => n === null || n === undefined || Number.isFinite(n))
  );
}

void test('all 51 Gallery presets preserve exact legacy behavior and Split pedestal stays independent of Display.stand', async () => {
  assert.equal(legends.length, 51);

  for (const legend of legends) {
    const doc = await buildLegend(legend);
    const project = makeProject(doc);
    const display = doc.equipment?.display;

    assert.equal(display?.stand, undefined, legend.id + ' must not carry an unexpected stand');
    assert.equal(
      display?.external ?? false,
      legend.id === 'pedestal',
      legend.id + ' external display flag must match legacy preset',
    );
    assert.equal(standGeometry(doc).active, false, legend.id + ' standGeometry must stay inactive');

    const fit = doc.mount ? fitMount(doc.shell, doc.mount, doc.equipment, doc) : null;
    if (doc.mount) assert.ok(fit, legend.id + ' mount must fit');

    const revGeo = reviewGeometry(doc, fit);
    assert.ok(isFiniteEnvelope(revGeo.assembled), legend.id + ' finite reviewGeometry assembled');
    if (revGeo.extents) {
      assert.ok(isFiniteBounds(revGeo.extents), legend.id + ' finite reviewGeometry extents');
    }

    const env = setupEnvelope(doc);
    assert.ok(env.playing && isFiniteBounds(env.playing), legend.id + ' finite setupEnvelope');
    if (env.packed) {
      assert.ok(isFiniteBounds(env.packed), legend.id + ' finite packed envelope');
    }

    const g = guide(doc, 'in');
    assert.ok(g.steps.length > 0, legend.id + ' guide has steps');
    assert.equal(
      g.parts.some((p) => /^T\d+$/.test(p.code)),
      false,
      legend.id + ' guide must not invent T* stand pieces',
    );

    const cat = catalog(project, 'in');
    assert.ok(cat.parts.length > 0, legend.id + ' catalog has entries');
    assert.equal(
      cat.parts.some((p) => p.code === 'V2-M' || p.code === 'V2-A' || p.code === 'V2-C'),
      false,
      legend.id + ' catalog must not include rear stand sub-parts',
    );

    const items = costItems(project, 'cabinet');
    assert.ok(items.length > 0, legend.id + ' costItems populated');
    assert.equal(
      items.some(
        (r) =>
          r.id.startsWith('display:stand-') ||
          r.id === 'display:vesa-hardware' ||
          r.id === 'display:cable-cover',
      ),
      false,
      legend.id + ' costItems must not include rear stand rows',
    );

    const snap = await cabinetSnapshot(doc);
    const workshop = reviewWorkshop(snap.doc, newWorkshop(snap.doc, snap.digest), 'in');
    assert.ok(workshop.manifest.parts.length > 0, legend.id + ' workshop manifest populated');
    assert.equal(
      workshop.manifest.parts.some((p) => p.id === 'V2-M' || p.id === 'V2-A' || p.id === 'V2-C'),
      false,
      legend.id + ' workshop must not include rear stand sub-parts',
    );

    const targets = machiningTargets(doc);
    if (legend.id === 'dock' || legend.id === 'dock-32' || legend.id === 'dock-43') {
      assert.equal(targets.length, 2, legend.id + ' must expose 2 machining targets');
    } else {
      assert.ok(Array.isArray(targets), legend.id + ' machiningTargets valid');
    }

    const panels = wirePanels(project);
    assert.ok(panels.length > 0, legend.id + ' wirePanels populated');

    const faces = artFaces(project.design, doc);
    assert.ok(faces.length > 0, legend.id + ' artFaces populated');
  }

  // Split pedestal stays completely independent of Display.stand.
  const split = await legendById('split-pedestal');
  assert.equal(
    split.installation?.kind,
    'pedestal',
    'Split pedestal keeps its own pedestal installation model',
  );
  assert.equal(split.equipment?.display?.external, undefined);
  assert.equal(split.equipment?.display?.stand, undefined);
  assert.equal(standGeometry(split).active, false);
  assert.deepEqual(standCostItems(split.equipment?.display), []);
  assert.equal(standPanelHold(split, 'back'), null);
  const splitHtml = await cabinetPlan(split, 'in');
  assert.doesNotMatch(splitHtml, /Rear TV stand/);
  const splitProject = makeProject(split);
  assert.ok(guide(split, 'in').parts.every((p) => !/^T\d+$/.test(p.code)));
  assert.equal(
    costItems(splitProject, 'cabinet').some((i) => i.id.startsWith('display:stand-')),
    false,
  );
});

void test('all three dock presets keep both detachable fight sticks independent across floor and attached stands with identical DXFs', async () => {
  for (const presetId of ['dock', 'dock-32', 'dock-43'] as const) {
    const base = await legendById(presetId);
    const baselineTargets = machiningTargets(base);
    assert.equal(baselineTargets.length, 2, presetId + ' baseline must have 2 detachable sticks');

    const baselineDxf = baselineTargets.map((t, index) => {
      const pkgIn = buildDxfPackage(t.design, 'in');
      const pkgMm = buildDxfPackage(t.design, 'mm');
      assert.equal(
        primaryOpeningCount(pkgIn),
        9,
        presetId + ' stick ' + String(index + 1) + ' (in) must have 9 primary openings',
      );
      assert.equal(
        primaryOpeningCount(pkgMm),
        9,
        presetId + ' stick ' + String(index + 1) + ' (mm) must have 9 primary openings',
      );
      return { in: pkgIn, mm: pkgMm };
    });

    for (const arrangement of ['floor', 'attached'] as const) {
      const c = await configureExternalDisplay(base, arrangement, { lowerShell: true });
      const project = makeProject(c);
      const eq = required(c.equipment);
      const mount = required(c.mount);

      // 1. Both sticks clear properly positioned rear stand independently.
      const clearFit = required(fitMount(c.shell, mount, eq, c));
      assert.equal(clearFit.items.length, 2, presetId + ' ' + arrangement);
      assert.notEqual(
        required(clearFit.items[0]).slot,
        required(clearFit.items[1]).slot,
        presetId + ' ' + arrangement + ' distinct slots',
      );
      for (const item of clearFit.items) {
        assert.equal(
          item.hits.some(
            (h) => h.target.includes('Stand') || h.target.includes('Display mounting bracket'),
          ),
          false,
          presetId + ' ' + arrangement + ' ' + item.label + ' clears rear stand',
        );
      }

      // 2. Independent Player 1 removal, hinged-lid, and seated checks leave Player 2 clear.
      const p1Blocked = structuredClone(c);
      const p1Mount = required(p1Blocked.mount);
      assert.equal(p1Mount.source.kind, 'arcade-builders-dock');
      required(p1Mount.slots[0]).lift = 'vertical';
      required(p1Mount.slots[0]).distance = 12;
      const p1Display = required(p1Blocked.equipment?.display);
      p1Display.body = { ...p1Display.body, x: 10, y: 23, z: 42, height: 10 };
      const p1Stand = required(p1Display.stand);
      p1Stand.postCount = 1;
      p1Stand.postSpacing = null;
      p1Stand.offsetX = 0;
      p1Stand.setback = 0;
      p1Stand.bracketWidth = 10;
      p1Stand.bracketHeight = 8;
      p1Stand.bracketDepth = 21;

      const p1RemoveFit = required(
        fitMount(p1Blocked.shell, p1Mount, required(p1Blocked.equipment), p1Blocked),
      );
      assert.ok(
        required(p1RemoveFit.items[0]).hits.some(
          (h) => h.action === 'remove' && h.target.includes('Display mounting bracket'),
        ),
        presetId + ' ' + arrangement + ' Player 1 vertical removal catches overhanging bracket',
      );
      assert.equal(
        required(p1RemoveFit.items[1]).hits.some(
          (h) => h.target.includes('Stand') || h.target.includes('Display mounting bracket'),
        ),
        false,
        presetId + ' ' + arrangement + ' Player 2 stays clear during Player 1 removal hit',
      );

      // Player 1 hinged lid check leaves Player 2 clear.
      const p1Lid = structuredClone(p1Blocked);
      const lidMount = required(p1Lid.mount);
      assert.equal(lidMount.source.kind, 'arcade-builders-dock');
      const p1Enc = required(lidMount.source.sources[0]).enclosure;
      p1Enc.measurements.installation = {
        enclosureId: p1Enc.id,
        sourceSha256: p1Enc.source.sha256,
        datumLabel: p1Enc.datumLabel,
        allowance: 0,
        volumes: [],
        supports: [],
      };
      p1Enc.measurements.service = {
        bindings: [],
        closedSupportIds: [],
        motion: {
          kind: 'hinge',
          axis: 'x',
          style: 'continuous',
          pivotY: 0,
          pivotZ: 3.75,
          openDegrees: 90,
          stopDegrees: 90,
        },
        latchEngaged: 'unknown',
        holdOpen: 'unknown',
        pinchReview: 'unknown',
        cable: { state: 'unknown' },
      };
      required(lidMount.slots[0]).service = 'installed';
      const lidFit = required(fitMount(p1Lid.shell, lidMount, required(p1Lid.equipment), p1Lid));
      assert.ok(
        required(lidFit.items[0]).hits.some(
          (h) => h.action === 'lid' && h.target.includes('Display mounting bracket'),
        ),
        presetId + ' ' + arrangement + ' Player 1 hinged lid catches overhanging bracket',
      );
      assert.equal(
        required(lidFit.items[1]).hits.some(
          (h) => h.target.includes('Stand') || h.target.includes('Display mounting bracket'),
        ),
        false,
        presetId + ' ' + arrangement + ' Player 2 stays clear during Player 1 lid hit',
      );

      // Player 1 seated drop check leaves Player 2 clear.
      const p1Seated = structuredClone(p1Blocked);
      required(p1Seated.equipment?.display).body.z = required(p1Seated.shell.rear) + 2;
      const seatedFit = required(
        fitMount(p1Seated.shell, required(p1Seated.mount), required(p1Seated.equipment), p1Seated),
      );
      assert.ok(
        required(seatedFit.items[0]).hits.some(
          (h) => h.action === 'seated' && h.target.includes('Display mounting bracket'),
        ),
        presetId + ' ' + arrangement + ' Player 1 seated catches lowered bracket',
      );
      assert.equal(
        required(seatedFit.items[1]).hits.some(
          (h) => h.target.includes('Stand') || h.target.includes('Display mounting bracket'),
        ),
        false,
        presetId + ' ' + arrangement + ' Player 2 stays clear during Player 1 seated hit',
      );

      // Independent Player 2 removal check leaves Player 1 clear!
      const p2Blocked = structuredClone(c);
      const p2Mount = required(p2Blocked.mount);
      required(p2Mount.slots[1]).lift = 'vertical';
      required(p2Mount.slots[1]).distance = 12;
      const shellW = required(p2Blocked.shell.width);
      const p2Display = required(p2Blocked.equipment?.display);
      p2Display.body = { ...p2Display.body, x: shellW - 10, y: 23, z: 42, height: 10 };
      const p2Stand = required(p2Display.stand);
      p2Stand.postCount = 1;
      p2Stand.postSpacing = null;
      p2Stand.offsetX = 0;
      p2Stand.setback = 0;
      p2Stand.bracketWidth = 10;
      p2Stand.bracketHeight = 8;
      p2Stand.bracketDepth = 21;

      const p2RemoveFit = required(
        fitMount(p2Blocked.shell, p2Mount, required(p2Blocked.equipment), p2Blocked),
      );
      assert.equal(
        required(p2RemoveFit.items[0]).hits.some(
          (h) => h.target.includes('Stand') || h.target.includes('Display mounting bracket'),
        ),
        false,
        presetId + ' ' + arrangement + ' Player 1 stays clear during Player 2 removal hit',
      );
      assert.ok(
        required(p2RemoveFit.items[1]).hits.some(
          (h) => h.action === 'remove' && h.target.includes('Display mounting bracket'),
        ),
        presetId + ' ' + arrangement + ' Player 2 vertical removal catches overhanging bracket',
      );

      // 3. Independent dock:* wiring harnesses and electronics routing stay intact.
      const panels = wirePanels(project);
      const dockPanels = panels.filter((p) => p.id.startsWith('dock:'));
      assert.equal(dockPanels.length, 2, presetId + ' ' + arrangement + ' two dock:* panels');
      assert.notEqual(required(dockPanels[0]).id, required(dockPanels[1]).id);

      const groups = wireGroups(dockPanels);
      assert.equal(groups.length, 2, presetId + ' ' + arrangement + ' two wire groups');
      const boards = groups.map(() => gpEncoder());
      const choices = groups.map((g, i) => ({
        group: g.id,
        board: required(boards[i]).id,
        prefix: 'P' + String(i + 1),
        chain: true,
      }));
      const { wiring } = proposeWiring({ boards, links: [] }, dockPanels, choices);
      assert.deepEqual(
        wiringChecks(wiring, dockPanels).filter((w) => w.level === 'conflict'),
        [],
        presetId + ' ' + arrangement + ' zero wiring conflicts',
      );
      const boardIds = new Set(wiring.boards.map((b) => b.id));
      assert.equal(boardIds.size, 2);

      const autoPlan = autoElectronics(c, draftPlan(c), wiring);
      const dockPlugIds = new Set(
        autoPlan.plan.devices.filter((d) => d.part.startsWith('panel:dock:')).map((d) => d.id),
      );
      assert.equal(
        dockPlugIds.size,
        2,
        presetId + ' ' + arrangement + ' exposes two distinct panel:dock:* plug devices',
      );
      const dockUsbLeads = autoPlan.plan.leads.filter(
        (l) => l.kind === 'usb' && dockPlugIds.has(l.to),
      );
      assert.equal(
        dockUsbLeads.length,
        2,
        presetId + ' ' + arrangement + ' retains two independent dock:* USB leads',
      );
      assert.equal(
        new Set(dockUsbLeads.map((l) => l.to)).size,
        2,
        presetId + ' ' + arrangement + ' two distinct dock:* lead targets',
      );

      // 4. Both detachable fight sticks' DXF machining packages remain bit-for-bit identical in inches and mm!
      const nextTargets = machiningTargets(c);
      assert.equal(nextTargets.length, 2);
      for (const [i, target] of nextTargets.entries()) {
        const pkgIn = buildDxfPackage(target.design, 'in');
        const pkgMm = buildDxfPackage(target.design, 'mm');
        assert.equal(primaryOpeningCount(pkgIn), 9);
        assert.equal(primaryOpeningCount(pkgMm), 9);
        assert.deepEqual(
          pkgIn,
          required(baselineDxf[i]).in,
          presetId + ' ' + arrangement + ' stick ' + String(i + 1) + ' (in) bit-for-bit identical',
        );
        assert.deepEqual(
          pkgMm,
          required(baselineDxf[i]).mm,
          presetId + ' ' + arrangement + ' stick ' + String(i + 1) + ' (mm) bit-for-bit identical',
        );
      }

      // Edit stand fields & switch arrangement -> still bit-for-bit identical!
      const edited = structuredClone(c);
      const editedDisplay = required(edited.equipment?.display);
      editedDisplay.stand = switchStandArrangement(
        required(editedDisplay.stand),
        arrangement === 'floor' ? 'attached' : 'floor',
      );
      editedDisplay.stand.setback = 6;
      const editedTargets = machiningTargets(edited);
      for (const [i, target] of editedTargets.entries()) {
        assert.deepEqual(buildDxfPackage(target.design, 'in'), required(baselineDxf[i]).in);
        assert.deepEqual(buildDxfPackage(target.design, 'mm'), required(baselineDxf[i]).mm);
      }
    }
  }
});

void test('four-player decks (wide and 4-station pedestal) verify bounds, sightlines, service access, cable routing, Assembly Studio, Budget reconciliation and attached DXF hold', async () => {
  const wideBase = await startCabinet('wide', true);
  assert.equal(wideBase.players?.stations.length, 4, 'wide starter has 4 stations');

  const pedestalBase = await legendById('pedestal');
  const pedestal4Base = structuredClone(pedestalBase);
  pedestal4Base.shell = { ...pedestal4Base.shell, width: 64 };
  pedestal4Base.players = examplePlayers(pedestal4Base, 4);
  assert.equal(pedestal4Base.players.stations.length, 4, '4-station pedestal has 4 stations');

  for (const [label, base] of [
    ['wide', wideBase],
    ['pedestal-4p', pedestal4Base],
  ] as const) {
    const roomDoc = await configureExternalDisplay(base, 'room', {
      lowerShell: label === 'wide',
      stockThickness: 0.75,
    });
    const floorDoc = await configureExternalDisplay(base, 'floor', {
      lowerShell: label === 'wide',
      stockThickness: 0.75,
    });
    const attachedDoc = await configureExternalDisplay(base, 'attached', {
      lowerShell: label === 'wide',
      stockThickness: 0.75,
    });

    const roomEnv = setupEnvelope(roomDoc);
    const roomPlay = required(roomEnv.playing);

    for (const [mode, doc] of [
      ['room', roomDoc],
      ['floor', floorDoc],
      ['attached', attachedDoc],
    ] as const) {
      const tag = label + ' · ' + mode;
      const project = makeProject(doc);
      const eq = required(doc.equipment);

      // JSON round-trip preserves cabinet identically.
      const serialized = await cabinetCodec.serialize(doc);
      assert.deepEqual(await cabinetCodec.parse(serialized), doc, tag + ' JSON round-trip');

      // 1. Setup vs transport bounds.
      const env = setupEnvelope(doc);
      const play = required(env.playing);
      const sg = standGeometry(doc);
      const revGeo = reviewGeometry(doc, null);
      const baseTransport = reviewGeometry(roomDoc, null).assembled;
      const transport = standTransportEnvelope(doc, baseTransport, revGeo.extents);
      if (mode === 'room') {
        assert.equal(sg.active, false, tag);
        assert.equal(sg.cabinetTransportBox, null, tag);
        assert.equal(sg.separateTransportBox, null, tag);
      } else {
        assert.equal(sg.active, true, tag);
        assert.ok(play.min.y < roomPlay.min.y, tag + ' playing setup extends behind shell rear');
        if (mode === 'floor') {
          assert.equal(
            sg.cabinetTransportBox,
            null,
            tag + ' floor stand excluded from cabinet transport',
          );
          assert.ok(
            sg.separateTransportBox !== null &&
              isFiniteBounds(sg.separateTransportBox) &&
              sg.separateTransportBox.min.z <= 0,
            tag + ' floor stand + TV travel together as a separate floor-standing transport unit',
          );
          assert.equal(
            transport.minY,
            baseTransport.minY,
            tag + ' floor stand leaves cabinet transport depth unchanged',
          );
        } else {
          assert.ok(
            sg.cabinetTransportBox !== null && isFiniteBounds(sg.cabinetTransportBox),
            tag + ' attached upright included in cabinet transport',
          );
          assert.ok(
            sg.separateTransportBox !== null &&
              isFiniteBounds(sg.separateTransportBox) &&
              sg.separateTransportBox.min.z > 30,
            tag + ' unbolted external TV travels separately from attached upright',
          );
          assert.ok(
            transport.minY !== null &&
              baseTransport.minY !== null &&
              transport.minY < baseTransport.minY,
            tag + ' attached upright extends cabinet transport depth',
          );
        }
      }

      // 2. Four-player sightlines.
      const sightConflicts = stationChecks(doc, true).filter(
        (s) => s.level === 'conflict' && s.message.includes('Sightline'),
      );
      assert.deepEqual(sightConflicts, [], tag + ' all 4 player sightlines clear');
      if (mode !== 'room') {
        const obstructed = structuredClone(doc);
        required(obstructed.equipment?.display).body.y = -6;
        required(obstructed.equipment?.display?.stand).setback = 1;
        const obstructedHits = stationChecks(obstructed, true).filter(
          (s) =>
            s.level === 'conflict' &&
            s.message.includes('Sightline') &&
            s.message.includes('Stand'),
        );
        assert.ok(
          obstructedHits.length >= 2,
          tag + ' misplaced stand post blocks multiple 4P sightlines',
        );
      }

      // 3. Service access and mandatory physical review.
      const eqChecks = inspectEquipment(doc.shell, eq, null, false, doc);
      assert.deepEqual(
        eqChecks.filter((r) => r.status === 'conflict'),
        [],
        tag + ' zero equipment conflicts on measured stand',
      );
      const rev = inspectReview(doc, null);
      const acc = await accessReview(doc, 'in');
      assert.ok(acc.groups.length > 0, tag + ' accessReview produces groups');
      if (mode !== 'room') {
        assert.ok(
          eqChecks.some((r) => r.status === 'unknown' && r.label.includes('physical')),
          tag + ' equipment review retains mandatory physical verification',
        );
        assert.ok(
          rev.findings.some((f) => f.id === 'stand-physical' && f.status === 'unknown'),
          tag + ' cabinet review retains open stand-physical check',
        );
        assert.ok(
          acc.groups.some(
            (g) =>
              g.state === 'Play' &&
              g.items.some((i) => i.includes('Display stand physical review')),
          ),
          tag + ' accessReview carries Play display stand physical review group',
        );
        assert.ok(
          acc.groups.some(
            (g) =>
              g.state === 'Service' &&
              g.items.some((i) => i.includes('Cable cover (non-structural)')),
          ),
          tag + ' accessReview carries Service non-structural cable cover notice',
        );
      }

      // 4. Cable routing.
      if (mode === 'room') {
        assert.equal(sg.route.length, 0, tag + ' room target has no stand cable route');
      } else {
        assert.ok(sg.route.length >= 2, tag + ' stand cable route has waypoints');
        const tvDev = { ...newDevice('load'), label: 'External TV', part: 'display' };
        const hostDev = {
          ...newDevice('host'),
          label: 'Main host',
          x: required(doc.shell.width) / 2,
          y: 10,
          z: 14,
        };
        const lead = newLead('signal', tvDev.id, hostDev.id);
        const ePlan = { devices: [tvDev, hostDev], leads: [lead] };
        const scene = routeScene(doc);
        const suggested = suggestRoute(doc, ePlan, lead, scene, 2);
        assert.ok(
          !('reason' in suggested),
          tag +
            ' suggestRoute routes video lead via stand: ' +
            ('reason' in suggested ? suggested.reason : ''),
        );
        assert.ok(suggested.points.length >= 2, tag + ' suggestRoute adds stand waypoints');
        const info = routeInfo(
          doc,
          { devices: [tvDev, hostDev], leads: [suggested] },
          suggested,
          scene,
        );
        assert.ok(info.distance !== null && info.distance > 0, tag + ' routeInfo finite distance');
        assert.equal(info.hits.size, 0, tag + ' routed video lead avoids stand/shell hits');
      }

      // 5. Assembly Studio pieces.
      const standPieces = guide(doc, 'in').parts.filter((p) => /^T\d+$/.test(p.code));
      if (mode === 'room') {
        assert.equal(standPieces.length, 0, tag + ' no T* pieces for room target');
      } else {
        assert.ok(
          standPieces.length >= 4,
          tag + ' Assembly Studio lists T1..Tn stand pieces (' + String(standPieces.length) + ')',
        );
      }

      // 6. Budget single-count reconciliation (without Workshop AND with linked Workshop).
      const budgetOnly = costItems(project, 'cabinet');
      assert.equal(
        budgetOnly.filter((i) => i.id === 'display:main').length,
        1,
        tag + ' single TV row without Workshop',
      );
      if (mode === 'room') {
        assert.equal(
          budgetOnly.some(
            (i) =>
              i.id.startsWith('display:stand-') ||
              i.id === 'display:vesa-hardware' ||
              i.id === 'display:cable-cover',
          ),
          false,
          tag + ' no stand budget rows on room target',
        );
      } else if (mode === 'floor') {
        assert.equal(budgetOnly.filter((i) => i.id === 'display:stand-floor').length, 1, tag);
        assert.equal(budgetOnly.filter((i) => i.id === 'display:vesa-hardware').length, 1, tag);
        assert.equal(budgetOnly.filter((i) => i.id === 'display:cable-cover').length, 1, tag);
        assert.equal(budgetOnly.filter((i) => i.id === 'display:stand-upright').length, 0, tag);
        assert.equal(budgetOnly.filter((i) => i.id === 'display:stand-attachment').length, 0, tag);
      } else {
        assert.equal(budgetOnly.filter((i) => i.id === 'display:stand-upright').length, 1, tag);
        assert.equal(budgetOnly.filter((i) => i.id === 'display:stand-attachment').length, 1, tag);
        assert.equal(budgetOnly.filter((i) => i.id === 'display:vesa-hardware').length, 1, tag);
        assert.equal(budgetOnly.filter((i) => i.id === 'display:cable-cover').length, 1, tag);
        assert.equal(budgetOnly.filter((i) => i.id === 'display:stand-floor').length, 0, tag);
      }

      const snap = await cabinetSnapshot(doc);
      const linkedWorkshop = await linkRecord(snap.doc, newWorkshop(snap.doc, snap.digest));
      const budgetWithWorkshop = costItems(
        { ...project, cabinet: snap.doc, workshop: linkedWorkshop },
        'cabinet',
      );
      assert.equal(
        budgetWithWorkshop.filter((i) => i.id === 'display:main').length,
        1,
        tag + ' single TV row with Workshop',
      );
      if (mode !== 'room') {
        assert.equal(budgetWithWorkshop.filter((i) => i.id === 'shop:part:V2').length, 1, tag);
        assert.equal(budgetWithWorkshop.filter((i) => i.id === 'shop:part:V2-M').length, 1, tag);
        assert.equal(budgetWithWorkshop.filter((i) => i.id === 'shop:part:V2-C').length, 1, tag);
        assert.equal(
          budgetWithWorkshop.filter((i) => i.id === 'shop:part:V2-A').length,
          mode === 'attached' ? 1 : 0,
          tag,
        );
        assert.equal(
          budgetWithWorkshop.some(
            (i) =>
              i.id.startsWith('display:stand-') ||
              i.id === 'display:vesa-hardware' ||
              i.id === 'display:cable-cover',
          ),
          false,
          tag + ' zero duplicate display:* stand rows when Workshop is linked',
        );
      }

      // 7. Attached back-panel DXF hold.
      const backHold = standPanelHold(doc, 'back');
      const backPanel = inspectPanel(doc, 'back');
      if (mode === 'attached') {
        assert.ok(backHold !== null, tag + ' attached upright holds back panel DXF');
        assert.equal(backPanel.ready, false, tag + ' attached back panel is not DXF-ready');
        assert.throws(() => panelDxf(backPanel, 'in'), /Resolve panel measurements and conflicts/);
        await assert.rejects(
          packagePanel(doc, 'back', 'in'),
          /withheld from cabinet panel DXF export/,
        );
        await assert.rejects(
          packagePanel(doc, 'back', 'mm'),
          /withheld from cabinet panel DXF export/,
        );
        const backSchedule = schedule(doc, 'in', snap.digest, 'back');
        assert.match(backSchedule, /DXF withheld\./);
        const leftZip = readStoredZip(
          Buffer.from(await (await packagePanel(doc, 'left', 'in')).arrayBuffer()),
        );
        assert.ok(leftZip.get('left-in.dxf'), tag + ' unaffected left panel remains exportable');
      } else {
        assert.equal(backHold, null, tag + ' back panel has no rear-upright hold');
        assert.equal(
          backPanel.issues.some((i) => i.includes('Rear TV upright attaches to the back panel')),
          false,
          tag + ' no rear-upright issue on back panel',
        );
      }
    }
  }
});

void test('rear-face accessories, caster swivel sweeps, single-lift floorZ and display service step kits integrate cleanly with rear TV stands', async () => {
  const pedestal = await legendById('pedestal');

  // 1. Rear-face IEC inlet overlapping attached upright backing plate triggers accessoryChecks conflict.
  const attached = structuredClone(await configureExternalDisplay(pedestal, 'attached'));
  const inlet = {
    ...examplePart(attached, 'power'),
    face: 'back' as const,
    x: (attached.shell.width ?? 42) / 2,
    up: 18,
  };
  attached.accessories = [inlet];
  const inletChecks = accessoryChecks(attached);
  assert.ok(
    inletChecks.some(
      (ch) => ch.level === 'conflict' && ch.message.includes('Shell rear attachment'),
    ),
    'Rear-face accessory overlapping attached upright backing plate must flag conflict',
  );

  // 2. Floor stand base encroaching into rear locking caster wheel/pedal sweep triggers conflict,
  //    while standFloorZ lifts exactly once (no double lift).
  const rolling = structuredClone(await configureExternalDisplay(pedestal, 'floor'));
  rolling.accessories = lockingCasters(rolling).added.map(({ id, label, x, up, follow }) => ({
    ...examplePart(rolling, 'caster'),
    id,
    label,
    x,
    up,
    ...(follow ? { follow } : {}),
    brake: 'total' as const,
    inset: 0,
    trail: 1.5,
    wheelDiameter: 3,
    wheelWidth: 1.25,
    pedalTip: 3.5,
    pedalWidth: 1.25,
    lockSpace: 1,
    pivotX: 0,
    pivotY: 0,
  }));
  const rollingStand = required(rolling.equipment?.display?.stand);
  // Set baseFrontOffset so base reaches Y = -0.25 (just behind shell rear Y = 0),
  // clear of the static caster footprint inside Y >= 0.5, yet well inside the rear caster's sweep circle!
  rollingStand.setback = 4.5;
  rollingStand.baseFrontOffset = 4.25;
  const rollingGeo = standGeometry(rolling);
  assert.equal(rollingGeo.floorZ, -4, 'Single-lift floorZ matches 4 in caster lift exactly once');
  const casterSweepChecks = accessoryChecks(rolling);
  assert.ok(
    casterSweepChecks.some(
      (ch) =>
        ch.level === 'conflict' &&
        (ch.message.includes('Wheel sweep') ||
          ch.message.includes('Pedal sweep') ||
          ch.message.includes('Brake access')) &&
        ch.message.includes('Stand floor base'),
    ),
    'Rear caster swivel/pedal sweep overlapping floor stand base must flag conflict',
  );

  // 3. Display-targeted service removal step kit includes T1..Tn stand pieces alongside E* display pieces.
  const serviceDoc = structuredClone(await configureExternalDisplay(pedestal, 'floor'));
  required(serviceDoc.review).removals = [
    {
      id: 'rm-display',
      label: 'Remove external TV',
      target: 'display',
      direction: 'rear',
      distance: 6,
      connector: 'Disconnect HDMI and IEC power',
    },
  ];
  const g = guide(serviceDoc, 'in');
  const kits = stepKits(serviceDoc, g, null);
  const displayServiceKit = kits.service.find((k) => k.title.includes('Remove external TV'));
  assert.ok(displayServiceKit, 'Display service step kit must exist');
  assert.ok(
    displayServiceKit.parts.some((p) => /^T\d+$/.test(p.code)),
    'Display service step kit must include T* stand pieces',
  );
});
