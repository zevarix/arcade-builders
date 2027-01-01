import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hardwareCatalog } from '../../.build/editor/hardware/catalog.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { artFaces } from '../../.build/editor/editor/art-masks.mjs';
import { assemblyStock } from '../../.build/editor/editor/assembly-stock.mjs';
import { catalog as partCatalog } from '../../.build/editor/editor/build-parts.mjs';
import { cabinetGeometry, geometryChange } from '../../.build/editor/editor/cabinet-geometry.mjs';
import type { Cabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { canonicalJson, enclosureDigest } from '../../.build/editor/editor/enclosure-model.mjs';
import { inspectPanel } from '../../.build/editor/editor/construction-geometry.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { exampleFloorStand } from '../../.build/editor/editor/display-stand-model.mjs';
import { guide } from '../../.build/editor/editor/exploded-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import {
  applyDeckMachining,
  machiningTargets,
} from '../../.build/editor/editor/machining-cabinet.mjs';
import { stockSchedule } from '../../.build/editor/editor/construction-stock.mjs';
import {
  deckMachiningConflicts,
  inspectDeckMachining,
  LEVER_LABELS,
  LEVER_LIMITS,
} from '../../.build/editor/editor/machining-deck-checks.mjs';
import { deckProjector } from '../../.build/editor/editor/machining-deck-core.mjs';
import {
  deckControlKey,
  deckMachiningPlan,
  extractDeckMachiningDraft,
  machiningFromHardware,
  type ControlMachining,
} from '../../.build/editor/editor/machining-deck-model.mjs';
import {
  deckArtOpenings,
  deckAssemblyDetails,
  deckPanelHold,
  deckRowIndex,
  deckWorkshopChecks,
} from '../../.build/editor/editor/machining-deck-plan.mjs';
import { hardwarePlan } from '../../.build/editor/editor/ready-hardware-plan.mjs';
import { newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { reviewWorkshop } from '../../.build/editor/editor/ready-review.mjs';
import { samplePlans } from '../../.build/editor/editor/ready-sample-model.mjs';
import { template } from '../../.build/editor/editor/ready-templates-model.mjs';
import { stationScene } from '../../.build/editor/editor/station-geometry.mjs';
import { blankTrim } from '../../.build/editor/editor/trim-model.mjs';
import { framingClearances } from '../../.build/editor/editor/woodworking-clearances.mjs';
import { required } from '../tooling-helpers.mts';

const projectOf = (cabinet: Cabinet) => ({
  version: 1 as const,
  design: defaultDesign(),
  cabinet,
  artwork: {
    layers: [],
    print: {
      mode: 'roll' as const,
      width: 24,
      height: 36,
      margin: 0.5,
      gap: 0.5,
      rotate: true,
      ppi: 150,
      panelsOnly: false,
      faces: {},
    },
  },
});

async function loadPreset(id: string): Promise<Cabinet> {
  return buildLegend(required(legends.find((l) => l.id === id)));
}

function patchControl(
  c: Cabinet,
  stationIndex: number,
  controlIndex: number,
  machining: ControlMachining | undefined,
): Cabinet {
  const s = required(c.players?.stations[stationIndex]);
  const q = required(s.controls[controlIndex]);
  const draft = extractDeckMachiningDraft(c);
  const key = deckControlKey(s.id, q.id);
  if (machining) draft.controls[key] = machining;
  else delete draft.controls[key];
  return applyDeckMachining(c, draft);
}

void test('All 51 untouched presets report zero deck machining conflicts and preserve 6 independent dock panels', async () => {
  assert.equal(legends.length, 51);
  let dockPanelCount = 0;
  for (const legend of legends) {
    const c = await buildLegend(legend);
    if (c.players) {
      assert.deepEqual(deckMachiningConflicts(c), [], legend.id + ' zero default conflicts');
      const art = deckArtOpenings(c);
      assert.equal(
        art.openings.filter((o) => o.verified).length,
        0,
        legend.id + ' unmeasured deck controls must never produce verified art cuts',
      );
      assert.equal(deckPanelHold(c, 'deck'), null, legend.id + ' no default deck hold');
    } else {
      dockPanelCount += machiningTargets(c).length;
    }
  }
  assert.equal(dockPanelCount, 6);
});

void test('Detects edge, custom top outline, rotated neighbor, underside hardware, and framing collisions plus incomplete controls', async () => {
  // 1. Edge conflict on pedestal deck (move control close to front edge with 1.181 in bore)
  const pedBase = await loadPreset('pedestal');
  const pedEdge = structuredClone(pedBase);
  const ps0 = required(pedEdge.players?.stations[0]);
  const pq0 = required(ps0.controls[0]);
  const pq1 = required(ps0.controls[1]);
  pq0.up = 5.4; // pushes bore past front edge of 13.04 in deep deck
  const withEdge = applyDeckMachining(pedEdge, {
    controls: {
      [deckControlKey(ps0.id, pq0.id)]: { hole: 1.5 },
      [deckControlKey(ps0.id, pq1.id)]: {
        hardware: { catalog: 'button', id: 'ultimarc-classic' },
        hole: null,
      },
    },
  });
  const edgePlan = required(inspectDeckMachining(withEdge, 'in'));
  const edgeCtrl = required(edgePlan.controls.find((r) => r.controlId === pq0.id));
  const incCtrl = required(edgePlan.controls.find((r) => r.controlId === pq1.id));
  assert.equal(edgeCtrl.state, 'conflict');
  assert.ok(edgeCtrl.conflicts.some((cf) => cf.kind === 'edge'));
  assert.equal(incCtrl.state, 'incomplete');
  assert.ok(deckPanelHold(withEdge, 'deck')?.includes('unresolved conflict'));
  assert.equal(deckPanelHold(withEdge, 'left'), null);
  assert.equal(inspectPanel(withEdge, 'deck').ready, false);

  // 2. Custom top outline conflict (shrink curved top outline inward so a measured opening crosses outline)
  const pedCustom = structuredClone(pedBase);
  const geom = required(cabinetGeometry(pedCustom));
  const shrunkTop = geom.top.map((a) => ({
    ...a,
    x: a.x * 0.55,
    ...(a.i ? { i: [a.i[0] * 0.55, a.i[1]] as [number, number] } : {}),
    ...(a.o ? { o: [a.o[0] * 0.55, a.o[1]] as [number, number] } : {}),
  }));
  const withCustomGeom = geometryChange(pedCustom, {
    ...geom,
    top: shrunkTop,
    custom: geom.custom.includes('top') ? geom.custom : [...geom.custom, 'top'],
  });
  const sCustom = required(withCustomGeom.players?.stations[0]);
  const qCustom = required(sCustom.controls[0]);
  const withOutlineConflict = applyDeckMachining(withCustomGeom, {
    controls: { [deckControlKey(sCustom.id, qCustom.id)]: { hole: 1.5 } },
  });
  assert.ok(
    deckMachiningConflicts(withOutlineConflict).some(
      (cf) => cf.controlId === qCustom.id && cf.kind === 'outline',
    ),
    'Measured bore outside custom top outline must report outline conflict',
  );

  // 3. Rotated neighbor conflict (two controls on rotated +12 deg tmnt station with colliding plates & undersides)
  const tmnt = await loadPreset('tmnt');
  const ts0 = required(tmnt.players?.stations[0]);
  assert.equal(ts0.angle, 12);
  const tq0 = required(ts0.controls[0]);
  const tq1 = required(ts0.controls[1]);
  const withNeighbor = applyDeckMachining(tmnt, {
    controls: {
      [deckControlKey(ts0.id, tq0.id)]: {
        hole: 1.0,
        plate: { width: 5.5, depth: 5.5, offsetX: 0, offsetY: 0, angle: 0 },
        underside: { width: 5.5, depth: 5.5, height: 2.5, offsetX: 0, offsetY: 0, angle: 0 },
      },
      [deckControlKey(ts0.id, tq1.id)]: {
        hole: 1.0,
        plate: { width: 5.5, depth: 5.5, offsetX: 0, offsetY: 0, angle: 0 },
        underside: { width: 5.5, depth: 5.5, height: 2.5, offsetX: 0, offsetY: 0, angle: 0 },
      },
    },
  });
  const neighborCfs = deckMachiningConflicts(withNeighbor);
  assert.ok(neighborCfs.some((cf) => cf.kind === 'neighbor'));
  assert.ok(neighborCfs.some((cf) => cf.kind === 'underside'));

  // 4. Framing collision & 3D underside obstacle collision on mk2 (collides with R3 Deck tie & coin door surround)
  const mk2 = await loadPreset('mk2');
  const fs0 = required(mk2.players?.stations[0]);
  const fq0 = required(fs0.controls[0]);
  const withFraming = applyDeckMachining(mk2, {
    controls: {
      [deckControlKey(fs0.id, fq0.id)]: {
        hole: 1.0,
        plate: { width: 8, depth: 12, offsetX: 0, offsetY: 0, angle: 0 },
        underside: { width: 8, depth: 12, height: 22, offsetX: 0, offsetY: 0, angle: 0 },
      },
    },
  });
  const frameCfs = deckMachiningConflicts(withFraming);
  assert.ok(
    frameCfs.some((cf) => cf.kind === 'framing'),
    'Deep underside colliding with R3 Deck tie / coin door surround must report framing conflict',
  );
  assert.ok(
    framingClearances(withFraming).some((z) => z.label.includes(fq0.label)),
    'woodworking-clearances must include measured deck framing zones',
  );
});

void test('Propagates verified openings to Artwork, Assembly, Workshop, Templates, Samples and Budget, and fixing one conflict preserves unrelated controls', async () => {
  const pedBase = await loadPreset('pedestal');
  // Also attach #709 separate rear floor stand to verify coexistence!
  const withStand: Cabinet = structuredClone(pedBase);
  if (withStand.equipment?.display)
    withStand.equipment.display.stand = exampleFloorStand(withStand);

  const s0 = required(withStand.players?.stations[0]);
  const s1 = required(withStand.players?.stations[1]);
  const clearBtn = required(s0.controls.find((q) => q.kind === 'button'));
  const conflictBtn = required(s1.controls.find((q) => q.kind === 'button'));
  const untouchedCtrl = required(s0.controls[0]);

  const clearHw = machiningFromHardware({ catalog: 'button', id: 'il-a0201' }, 'button');
  const clearMachining: ControlMachining = {
    ...clearHw.machining,
    recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
  };
  const badMachining: ControlMachining = {
    hole: 1.181,
    recess: { diameter: 1.5, depth: 0.85, offsetX: 0, offsetY: 0 }, // exceeds 0.75 in stock -> thickness conflict!
  };

  const broken = applyDeckMachining(withStand, {
    controls: {
      [deckControlKey(s0.id, clearBtn.id)]: clearMachining,
      [deckControlKey(s1.id, conflictBtn.id)]: badMachining,
    },
  });

  // Artwork masks: clearBtn verified cut, conflictBtn withheld guide with warning, untouchedCtrl guide only
  const artBroken = artFaces(defaultDesign(), broken);
  const deckBroken = required(artBroken.find((f) => f.id === 'deck'));
  assert.equal(deckBroken.openings.filter((o) => o.verified).length, 1);
  assert.ok(deckBroken.openings.some((o) => o.verified && o.name.includes(clearBtn.label)));
  assert.ok(
    deckBroken.openings.some((o) => !o.verified && o.name.includes(conflictBtn.label)),
    'Conflicting control must stay unverified guide in artwork mask',
  );
  assert.ok(deckBroken.warnings.some((w) => w.includes('conflict')));

  // Assembly Studio, Workshop Hardware, Workshop Review, Templates, Samples, Joinery, Budget
  const asmBroken = required(deckAssemblyDetails(broken, 'in'));
  assert.match(asmBroken.stockStatus, /Held · deck machining conflict/);
  const expBroken = guide(broken, 'in');
  assert.ok(
    expBroken.parts.some((p) => p.code === 'T1'),
    '#709 stand pieces stay intact',
  );

  const digestBroken = await enclosureDigest(canonicalJson(broken));
  const wBroken = newWorkshop(broken, digestBroken);
  const revBroken = reviewWorkshop(broken, wBroken, 'in');
  const deckRowBroken = required(revBroken.layout.rows.find((r) => r.key === 'deck'));
  assert.match(deckRowBroken.explanation ?? '', /Held · deck machining conflict/);
  const hwBroken = hardwarePlan(broken, digestBroken, 'in');
  const clearRowBroken = required(
    hwBroken.flatMap((g) => g.rows).find((r) => r.key === 'station:' + clearBtn.id),
  );
  const badRowBroken = required(
    hwBroken.flatMap((g) => g.rows).find((r) => r.key === 'station:' + conflictBtn.id),
  );
  const untouchedRowBroken = required(
    hwBroken.flatMap((g) => g.rows).find((r) => r.key === 'station:' + untouchedCtrl.id),
  );
  assert.ok(
    clearRowBroken.size !== null && Math.abs(clearRowBroken.size - clearHw.machining.hole!) < 1e-4,
  );
  assert.equal(clearRowBroken.recess, 0.25);
  assert.equal(clearRowBroken.conflict, undefined);
  assert.ok(badRowBroken.conflict?.includes('Resolve deck machining conflict'));
  assert.equal(untouchedRowBroken.size, null);

  const tplBroken = template(broken, 'deck');
  assert.ok(tplBroken.traces.some((t) => t.role === 'opening' && t.label.includes(clearBtn.label)));
  assert.ok(tplBroken.issues.some((msg) => msg.includes('Cut withheld (conflict)')));

  const smpBroken = samplePlans(broken, wBroken, 'in');
  const badSample = smpBroken.find(
    (s) => s.label.includes(s1.label) && s.label.includes(conflictBtn.label) && s.kind === 'Mount',
  );
  assert.equal(badSample?.printable, false);

  const costRevBroken = costRevision({
    version: 1,
    design: defaultDesign(),
    cabinet: broken,
    artwork: {
      layers: [],
      print: {
        mode: 'roll',
        width: 24,
        height: 36,
        margin: 0.5,
        gap: 0.5,
        rotate: true,
        ppi: 150,
        panelsOnly: false,
        faces: {},
      },
    },
  });

  // Now fix ONLY conflictBtn (reduce recess depth from 0.85 -> 0.25 in)
  const fixed = patchControl(broken, 1, s1.controls.indexOf(conflictBtn), {
    hole: 1.181,
    recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
  });

  // Verify ALL downstream outputs updated AND clearBtn + untouchedCtrl preserved intact!
  const artFixed = artFaces(defaultDesign(), fixed);
  const deckFixed = required(artFixed.find((f) => f.id === 'deck'));
  assert.equal(deckFixed.openings.filter((o) => o.verified).length, 2);
  assert.ok(!deckFixed.warnings.some((w) => w.includes('conflict')));

  const asmFixed = required(deckAssemblyDetails(fixed, 'in'));
  assert.equal(asmFixed.stockStatus, '');
  assert.match(asmFixed.deckNote, /2\/\d+ verified openings/);

  const digestFixed = await enclosureDigest(canonicalJson(fixed));
  const wFixed = newWorkshop(fixed, digestFixed);
  const revFixed = reviewWorkshop(fixed, wFixed, 'in');
  const deckRowFixed = required(revFixed.layout.rows.find((r) => r.key === 'deck'));
  assert.ok(!(deckRowFixed.explanation ?? '').includes('Held · deck machining'));
  assert.equal(deckPanelHold(fixed, 'deck'), null);

  const hwFixed = hardwarePlan(fixed, digestFixed, 'in');
  const clearRowFixed = required(
    hwFixed.flatMap((g) => g.rows).find((r) => r.key === 'station:' + clearBtn.id),
  );
  const fixedRowFixed = required(
    hwFixed.flatMap((g) => g.rows).find((r) => r.key === 'station:' + conflictBtn.id),
  );
  const untouchedRowFixed = required(
    hwFixed.flatMap((g) => g.rows).find((r) => r.key === 'station:' + untouchedCtrl.id),
  );
  assert.deepEqual(clearRowFixed, clearRowBroken, 'Unrelated measured control must stay unchanged');
  assert.deepEqual(
    untouchedRowFixed,
    untouchedRowBroken,
    'Untouched unmeasured control must stay unchanged',
  );
  assert.equal(fixedRowFixed.conflict, undefined);
  assert.equal(fixedRowFixed.size, 1.181);
  assert.equal(fixedRowFixed.recess, 0.25);

  const tplFixed = template(fixed, 'deck');
  assert.ok(tplFixed.traces.filter((t) => t.role === 'opening').length >= 2);
  assert.ok(!tplFixed.issues.some((msg) => msg.includes('Cut withheld (conflict)')));

  const costRevFixed = costRevision({
    version: 1,
    design: defaultDesign(),
    cabinet: fixed,
    artwork: {
      layers: [],
      print: {
        mode: 'roll',
        width: 24,
        height: 36,
        margin: 0.5,
        gap: 0.5,
        rotate: true,
        ppi: 150,
        panelsOnly: false,
        faces: {},
      },
    },
  });
  assert.notEqual(
    costRevFixed,
    costRevBroken,
    'Budget revision must invalidate when deck machining changes',
  );
});

void test('C1: Rotated stations (tmnt +12 deg, opposed 90 deg) match deckMachiningPlan and stationScene within 1e-9 for all features', async () => {
  for (const id of ['tmnt', 'opposed'] as const) {
    const base = await loadPreset(id);
    const s0 = required(base.players?.stations[0]);
    const stick = required(s0.controls.find((q) => q.kind === 'stick'));
    const machined = applyDeckMachining(base, {
      controls: {
        [deckControlKey(s0.id, stick.id)]: {
          hole: 0.945,
          recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
          plate: { width: 3.5, depth: 2.2, offsetX: 0.1, offsetY: -0.05, angle: 15 },
          mounts: {
            pattern: 'Rotated 2-slot',
            holes: [
              {
                dx: -1.4,
                dy: 0,
                diameter: 0.2,
                kind: 'through',
                depth: null,
                slot: { length: 0.45, angle: 90 },
              },
              { dx: 1.4, dy: 0, diameter: 0.2, kind: 'blind', depth: 0.3 },
            ],
          },
          underside: { width: 3.6, depth: 2.3, height: 1.2, offsetX: 0, offsetY: 0, angle: 0 },
        },
      },
    });
    const full = required(deckMachiningPlan(machined, 'in'));
    const inspected = required(inspectDeckMachining(machined, 'in'));
    const scene = required(stationScene(machined));
    const fRow = required(full.controls.find((r) => r.controlId === stick.id));
    const iRow = required(inspected.controls.find((r) => r.controlId === stick.id));
    const sc = required(scene.controls.find((item) => item.control.id === stick.id));
    assert.ok(Math.abs(required(iRow.x) - sc.x) < 1e-9, id + ' hole X matches stationScene');
    assert.ok(Math.abs(required(iRow.u) - sc.u) < 1e-9, id + ' hole U matches stationScene');
    assert.ok(
      Math.abs(required(iRow.recess).x - required(iRow.x)) < 1e-9,
      id + ' concentric recess X must stay centered on bore',
    );
    assert.ok(
      Math.abs(required(iRow.recess).u - required(iRow.u)) < 1e-9,
      id + ' concentric recess U must stay centered on bore',
    );
    assert.ok(Math.abs(required(iRow.plate).x - required(fRow.plate).x) < 1e-9);
    assert.ok(Math.abs(required(iRow.plate).u - required(fRow.plate).u) < 1e-9);
    assert.equal(required(iRow.plate).angle, required(fRow.plate).angle);
    assert.ok(Math.abs(required(iRow.underside).x - required(fRow.underside).x) < 1e-9);
    assert.ok(Math.abs(required(iRow.underside).u - required(fRow.underside).u) < 1e-9);
    for (let k = 0; k < required(fRow.mounts).holes.length; k++) {
      const fh = required(fRow.mounts?.holes[k]);
      const ih = required(iRow.mounts?.holes[k]);
      assert.ok(Math.abs(ih.x - fh.x) < 1e-9, id + ' mount ' + k + ' X parity');
      assert.ok(Math.abs(ih.u - fh.u) < 1e-9, id + ' mount ' + k + ' U parity');
      assert.equal(ih.slot?.angle, fh.slot?.angle);
    }
  }
});

void test('C2 & C4: LEVER_LABELS matches catalog 1-for-1, unknown lever stays incomplete, and 3 mm Seimitsu snap-in button works on recessed 0.75 in wood', async () => {
  const catalogLevers = hardwareCatalog.profiles.filter((p) => p.kind === 'lever');
  assert.equal(Object.keys(LEVER_LABELS).length, catalogLevers.length);
  for (const lev of catalogLevers)
    assert.equal(LEVER_LABELS[lev.id], lev.manufacturer + ' ' + lev.model);

  const ped = await loadPreset('pedestal');
  const s0 = required(ped.players?.stations[0]);
  const stick = required(s0.controls.find((q) => q.kind === 'stick'));
  const btn = required(s0.controls.find((q) => q.kind === 'button'));

  // Unavailable lever reference MUST NOT propagate as verified cut
  const badLev = applyDeckMachining(ped, {
    controls: {
      [deckControlKey(s0.id, stick.id)]: {
        hardware: { catalog: 'lever', id: 'nonexistent-lever-xyz' },
        hole: 0.945,
      },
    },
  });
  const badPlan = required(inspectDeckMachining(badLev, 'in'));
  assert.equal(
    required(badPlan.controls.find((r) => r.controlId === stick.id)).state,
    'incomplete',
  );
  assert.equal(deckArtOpenings(badLev).openings.filter((o) => o.verified).length, 0);
  assert.ok(deckPanelHold(badLev, 'deck')?.includes('incomplete'));
  assert.equal(template(badLev, 'deck').traces.filter((t) => t.role === 'opening').length, 0);
  const badSnap = await enclosureDigest(canonicalJson(badLev));
  const badDeckSamples = samplePlans(badLev, newWorkshop(badLev, badSnap), 'in').filter((sp) =>
    sp.id.startsWith('D'),
  );
  assert.ok(badDeckSamples.length > 0 && badDeckSamples.every((sp) => sp.printable === false));

  // R1: Prototype key ('constructor') MUST NOT bypass unavailable lever rejection
  const protoLev = applyDeckMachining(ped, {
    controls: {
      [deckControlKey(s0.id, stick.id)]: {
        hardware: { catalog: 'lever', id: 'constructor' },
        hole: 0.945,
      },
    },
  });
  const protoPlan = required(inspectDeckMachining(protoLev, 'in'));
  assert.equal(
    required(protoPlan.controls.find((r) => r.controlId === stick.id)).state,
    'incomplete',
  );
  assert.equal(required(protoPlan.controls.find((r) => r.controlId === stick.id)).hardware, null);
  assert.equal(deckArtOpenings(protoLev).openings.filter((o) => o.verified).length, 0);
  assert.ok(deckPanelHold(protoLev, 'deck')?.includes('incomplete'));

  // Valid lever resolves human label in Assembly, Templates, and Budget (no raw slug leak!)
  const goodLev = applyDeckMachining(ped, {
    controls: {
      [deckControlKey(s0.id, stick.id)]: {
        hardware: { catalog: 'lever', id: 'sanwa-jlf-tp-8yt' },
        hole: 0.945,
      },
    },
  });
  const goodAsm = required(deckAssemblyDetails(goodLev, 'in'));
  assert.match(required(goodAsm.controls.get(stick.id)), /Sanwa Denshi JLF-TP-8YT/);
  const budgetRows = costItems(projectOf(goodLev), 'cabinet');
  const stickBudget = required(budgetRows.find((r) => r.id === 'station:' + stick.id));
  assert.match(stickBudget.source, /Sanwa Denshi JLF-TP-8YT/);
  assert.doesNotMatch(stickBudget.source, /sanwa-jlf-tp-8yt/);

  // C4: Seimitsu PS-14-G (1.2-3.0 mm) fails unrecessed on 0.75 in wood, succeeds with 0.65 in recess (2.54 mm web)
  const snapHw = machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-g' }, 'button');
  const rawSnap = applyDeckMachining(ped, {
    controls: { [deckControlKey(s0.id, btn.id)]: snapHw.machining },
  });
  assert.ok(
    deckMachiningConflicts(rawSnap).some(
      (cf) => cf.controlId === btn.id && cf.kind === 'thickness',
    ),
  );
  const recessedSnap = applyDeckMachining(ped, {
    controls: {
      [deckControlKey(s0.id, btn.id)]: {
        ...snapHw.machining,
        recess: { diameter: 1.5, depth: 0.65, offsetX: 0, offsetY: 0 },
      },
    },
  });
  assert.deepEqual(deckMachiningConflicts(recessedSnap), []);
  const recPlan = required(inspectDeckMachining(recessedSnap, 'in'));
  const recCtrl = required(recPlan.controls.find((r) => r.controlId === btn.id));
  assert.equal(recCtrl.state, 'measured');
  assert.ok(recCtrl.disclosures.some((d) => d.includes('0.125 in')));
  assert.equal(deckArtOpenings(recessedSnap).openings.filter((o) => o.verified).length, 1);
});

void test('C3, I1, I2, I4, I5, M2: Shell/return/side-wall 3D checks, deck-level pocket holds, unknown width/depth, removable trim guard, underside vs recess, rounded template loops, and unit-independent revisions', async () => {
  // C3 + R2: mk2 6.0 in underside squarely over horizontal Front return 1 (u = 9.45) collides specifically with Front return 1; 1.5 in stays clear
  const mk2 = await loadPreset('mk2');
  const mk2Ret = structuredClone(mk2);
  const ms0 = required(mk2Ret.players?.stations[0]);
  const mBtn = required(ms0.controls.find((q) => q.kind === 'button'));
  ms0.up = 9.45;
  ms0.angle = 0;
  mBtn.up = 0;
  ms0.controls = [mBtn];
  const deepMk2 = applyDeckMachining(mk2Ret, {
    controls: {
      [deckControlKey(ms0.id, mBtn.id)]: {
        hole: 1.18,
        underside: { width: 2, depth: 2, height: 6, offsetX: 0, offsetY: 0, angle: 0 },
      },
    },
  });
  assert.ok(
    deckMachiningConflicts(deepMk2).some(
      (cf) => cf.kind === 'framing' && cf.message.includes('Front return 1'),
    ),
    '6.0 in underside at u=9.45 on mk2 must collide specifically with Front return 1',
  );
  const shallowMk2 = applyDeckMachining(mk2Ret, {
    controls: {
      [deckControlKey(ms0.id, mBtn.id)]: {
        hole: 1.18,
        underside: { width: 2, depth: 2, height: 1.5, offsetX: 0, offsetY: 0, angle: 0 },
      },
    },
  });
  assert.deepEqual(deckMachiningConflicts(shallowMk2), []);

  // C3 + R3: opposed overhanging deck with rotated -90 deg station penetrating Left side wall reports framing collision
  const opposed = await loadPreset('opposed');
  const oppWall = structuredClone(opposed);
  const oppS1 = required(oppWall.players?.stations[1]);
  assert.equal(oppS1.angle, -90);
  const oStick = required(oppS1.controls.find((q) => q.kind === 'stick'));
  // Left side wall spans x in [0, 0.75] (deck left = (24-52)/2 = -14 -> deck x = 14.375 lands at x = 0.375),
  // and side wall profile ends near y = 21.25. With angle = -90, local width (4 in) runs along Y!
  oppS1.x = 14.375;
  oppS1.up = 7.75;
  oStick.x = 0;
  oStick.up = 0;
  const oppBad = applyDeckMachining(oppWall, {
    controls: {
      [deckControlKey(oppS1.id, oStick.id)]: {
        hole: 0.945,
        underside: { width: 4, depth: 2, height: 2.5, offsetX: 0, offsetY: 0, angle: 0 },
      },
    },
  });
  assert.ok(
    deckMachiningConflicts(oppBad).some(
      (cf) => cf.kind === 'framing' && cf.message.includes('Left side wall'),
    ),
    'Rotated -90 deg underside penetrating Left side wall must report framing conflict',
  );

  // I1: Deck-level pocket conflict with ZERO machined controls still holds Workshop, Materials, Assembly, and Assembly Stock
  const ped = await loadPreset('pedestal');
  const badPocketOnly = applyDeckMachining(ped, {
    controls: {},
    pockets: [
      {
        id: 'pk-bad',
        label: 'Bad pocket',
        x: 0.2,
        y: 0.2,
        width: 4,
        height: 3,
        radius: 0.2,
        depth: 0.9,
      },
    ],
  });
  assert.ok(deckPanelHold(badPocketOnly, 'deck')?.includes('conflict'));
  assert.match(deckWorkshopChecks(badPocketOnly).deckHold ?? '', /Held · deck machining conflict/);
  const asmPocket = required(deckAssemblyDetails(badPocketOnly, 'in'));
  assert.match(asmPocket.stockStatus, /Held · deck machining conflict/);
  assert.ok(asmPocket.checks.length > 0);
  assert.doesNotMatch(
    deckMachiningConflicts(badPocketOnly)
      .map((cf) => cf.message)
      .join(' '),
    /pocket pocket/i,
  );
  const pkDigest = await enclosureDigest(canonicalJson(badPocketOnly));
  const pkW = newWorkshop(badPocketOnly, pkDigest);
  const pkRev = reviewWorkshop(badPocketOnly, pkW, 'in');
  assert.ok(pkRev.stockIssues.some((m) => m.includes('Player deck')));
  assert.ok(pkRev.issues.some((m) => m.includes('Player deck')));
  assert.match(pkRev.gates.construction, /checks or holds/);
  const stockInfo = required(
    await assemblyStock(projectOf(badPocketOnly), badPocketOnly, pkDigest, 'in', []),
  );
  assert.ok(stockInfo.list.some((r) => r.status.includes('Held · deck machining conflict')));

  // I2: Unknown deck width with machined control stays incomplete & withholds verified cuts
  const noWidth = structuredClone(ped);
  required(noWidth.players).width = null;
  const nwS0 = required(noWidth.players?.stations[0]);
  const nwBtn = required(nwS0.controls.find((q) => q.kind === 'button'));
  const nwMach = applyDeckMachining(noWidth, {
    controls: { [deckControlKey(nwS0.id, nwBtn.id)]: { hole: 1.181 } },
  });
  assert.equal(
    required(inspectDeckMachining(nwMach, 'in')?.controls.find((r) => r.controlId === nwBtn.id))
      .state,
    'incomplete',
  );
  assert.equal(deckArtOpenings(nwMach).openings.filter((o) => o.verified).length, 0);
  assert.ok(deckPanelHold(nwMach, 'deck')?.includes('Measure deck width and depth'));

  // I4: Removable deck (bartop) does not falsely inherit cabinet-ledge T-molding groove conflicts
  const bartop = await loadPreset('bartop');
  const btTrim = structuredClone(bartop);
  btTrim.trim = [
    {
      ...blankTrim('deck:2'),
      finish: 'molding',
      groove: true,
      width: 0.75,
      stock: 0.75,
      slotWidth: 0.0625,
      slotDepth: 0.3,
      offset: 0.375,
    },
  ];
  const bs0 = required(btTrim.players?.stations[0]);
  const bBtn = required(bs0.controls.find((q) => q.kind === 'button'));
  const btMach = applyDeckMachining(btTrim, {
    controls: { [deckControlKey(bs0.id, bBtn.id)]: { hole: 1.181 } },
  });
  assert.equal(
    deckMachiningConflicts(btMach).filter((cf) => cf.kind === 'trim').length,
    0,
    'Removable bartop top must not trigger ledge T-molding conflicts',
  );

  // I5 & M2: Underside vs neighbor recess + rounded pocket & slotted mount curved loops + unit-independent catalog revision
  const ps0 = required(ped.players?.stations[0]);
  const pBtns = ps0.controls.filter((q) => q.kind === 'button');
  const pb0 = required(pBtns[0]);
  const pb1 = required(pBtns[1]);
  const underRecess = applyDeckMachining(ped, {
    controls: {
      [deckControlKey(ps0.id, pb0.id)]: {
        hole: 1.1,
        underside: { width: 3.5, depth: 2.0, height: 1.2, offsetX: 0.5, offsetY: 0, angle: 0 },
      },
      [deckControlKey(ps0.id, pb1.id)]: {
        hole: 1.1,
        recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
      },
    },
  });
  assert.ok(
    deckMachiningConflicts(underRecess).some(
      (cf) => cf.kind === 'underside' && cf.message.includes('recess'),
    ),
  );

  const pStick = required(ps0.controls.find((q) => q.kind === 'stick'));
  const withSlotAndPocket = applyDeckMachining(ped, {
    controls: {
      [deckControlKey(ps0.id, pStick.id)]: {
        hole: 0.945,
        mounts: {
          pattern: 'Slotted 2-bolt',
          holes: [
            {
              dx: -1.4,
              dy: 0,
              diameter: 0.2,
              kind: 'through',
              depth: null,
              slot: { length: 0.5, angle: 90 },
            },
          ],
        },
      },
    },
    pockets: [
      {
        id: 'pk-rnd',
        label: 'Relief zone',
        x: 19,
        y: 2.5,
        width: 3,
        height: 2,
        radius: 0.25,
        depth: 0.2,
      },
    ],
  });
  const tpl = template(withSlotAndPocket, 'deck');
  const slotTrace = required(tpl.traces.find((t) => t.label.includes('Slot 1')));
  const pocketTrace = required(tpl.traces.find((t) => t.label.includes('Relief zone')));
  assert.ok(
    slotTrace.points.length > 4,
    'Slotted mount template trace has rounded semicircle ends',
  );
  assert.ok(pocketTrace.points.length > 4, 'Rounded pocket template trace has curved corners');
  const catIn = partCatalog(projectOf(withSlotAndPocket), 'in');
  const catMm = partCatalog(projectOf(withSlotAndPocket), 'mm');
  const pDeckIn = required(catIn.parts.find((p) => p.code === 'P1'));
  const pDeckMm = required(catMm.parts.find((p) => p.code === 'P1'));
  assert.equal(pDeckIn.revision, pDeckMm.revision, 'Deck part revision must be unit-independent');
});

void test('PR #764 review regressions: blank bounds, exact slot concavity, custom side, missing 3D, removable separation, revisions, and disclosures', async () => {
  const ped = await loadPreset('pedestal');
  const s0 = required(ped.players?.stations[0]);
  const btn = required(s0.controls.find((q) => q.kind === 'button'));
  const stick = required(s0.controls.find((q) => q.kind === 'stick'));
  const btnKey = deckControlKey(s0.id, btn.id);
  const stickKey = deckControlKey(s0.id, stick.id);

  // 1. Integrated rectangular deck exceeding shell blank in stockSchedule flags edge conflict
  const wideDeck = structuredClone(ped);
  required(wideDeck.players).width = (wideDeck.players?.width ?? 36) + 8;
  const edgeBtn = required(wideDeck.players?.stations[0]?.controls.find((q) => q.id === btn.id));
  edgeBtn.x = -(required(wideDeck.players?.stations[0]?.x) - 1);
  const wideMach = applyDeckMachining(wideDeck, {
    controls: { [btnKey]: { hole: 1.181 } },
  });
  assert.ok(
    deckMachiningConflicts(wideMach).some((cf) => cf.kind === 'edge' && cf.controlId === btn.id),
    'Bore outside integrated shell deck blank must trigger an edge conflict',
  );

  // 2. Exact capsule-vs-custom-top concavity detects a 0.005 in narrow notch missed by 0.125 in sampling
  const geo = required(cabinetGeometry(ped));
  const w = required(ped.players?.width);
  const half = w / 2;
  const d = required(ped.players?.depth);
  // Notch protruding into the rear edge at deck X = 4.060..4.065 reaching Y = 1.02
  const notchedTop = [
    { x: -half, y: 0 },
    { x: 4.06 - half, y: 0 },
    { x: 4.06 - half, y: 1.02 },
    { x: 4.065 - half, y: 1.02 },
    { x: 4.065 - half, y: 0 },
    { x: half, y: 0 },
    { x: half, y: d },
    { x: -half, y: d },
  ];
  const notched = geometryChange(ped, { ...geo, top: notchedTop });
  const nS0 = required(notched.players?.stations[0]);
  const nBtn = required(nS0.controls.find((q) => q.id === btn.id));
  const slotDx = 4.5 - ((nS0.x ?? 0) + (nBtn.x ?? 0));
  const slotDy = 1.0 - ((nS0.up ?? 0) + (nBtn.up ?? 0));
  const notchMach = applyDeckMachining(notched, {
    controls: {
      [btnKey]: {
        hole: 1.1,
        mounts: {
          pattern: 'Narrow slot',
          holes: [
            {
              dx: slotDx,
              dy: slotDy,
              diameter: 0.02,
              kind: 'through',
              depth: null,
              slot: { length: 1.0, angle: 0 },
            },
          ],
        },
      },
    },
  });
  assert.ok(
    deckMachiningConflicts(notchMach).some(
      (cf) => cf.kind === 'outline' && cf.controlId === btn.id,
    ),
    'Narrow concavity intersecting slot centerline must trigger outline conflict',
  );

  // 3. Custom side outline is used for side-wall collision checks
  const cutSide = geometryChange(ped, {
    ...geo,
    // Keep only rear vertical band y in [0, 3], removing front side wall where player controls sit
    side: [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 36 },
      { x: 0, y: 36 },
    ],
  });
  const wallHitNominal = applyDeckMachining(ped, {
    controls: {
      [btnKey]: {
        hole: 1.1,
        underside: { width: 20, depth: 2, height: 2, offsetX: -12, offsetY: 0, angle: 0 },
      },
    },
  });
  const wallHitCut = applyDeckMachining(cutSide, {
    controls: {
      [btnKey]: {
        hole: 1.1,
        underside: { width: 20, depth: 2, height: 2, offsetX: -12, offsetY: 0, angle: 0 },
      },
    },
  });
  assert.ok(
    deckMachiningConflicts(wallHitNominal).some((cf) => cf.message.includes('Left side wall')),
  );
  assert.ok(
    !deckMachiningConflicts(wallHitCut).some((cf) => cf.message.includes('Left side wall')),
    'Removed custom side-wall region must not falsely report side-wall collision',
  );

  // 4. Missing 3D projector or unknown deck thickness marks controls incomplete and withholds verified output
  const noPitch = structuredClone(ped);
  noPitch.shell.front = null;
  const noPitchMach = applyDeckMachining(noPitch, { controls: { [btnKey]: { hole: 1.181 } } });
  const noPitchPlan = required(inspectDeckMachining(noPitchMach, 'in'));
  assert.equal(required(noPitchPlan.controls.find((r) => r.key === btnKey)).state, 'incomplete');
  assert.equal(deckArtOpenings(noPitchMach).openings.filter((o) => o.verified).length, 0);
  assert.ok(deckPanelHold(noPitchMach, 'deck')?.includes('incomplete'));

  const noThick = structuredClone(ped);
  required(noThick.players).thickness = null;
  const noThickMach = applyDeckMachining(noThick, { controls: { [btnKey]: { hole: 1.181 } } });
  const noThickPlan = required(inspectDeckMachining(noThickMach, 'in'));
  assert.equal(required(noThickPlan.controls.find((r) => r.key === btnKey)).state, 'incomplete');
  assert.equal(deckArtOpenings(noThickMach).openings.filter((o) => o.verified).length, 0);

  // 5. Removable custom top uses players.thickness for placement offset (matching stationFrame)
  const bartop = await loadPreset('bartop');
  const btGeo = required(cabinetGeometry(bartop));
  const btCustom = geometryChange(bartop, { ...btGeo, thickness: 1.25, custom: ['top'] });
  const pNom = required(deckProjector(bartop));
  const pCust = required(deckProjector(btCustom));
  const aNom = pNom.panel(10, 5, 0);
  const aCust = pCust.panel(10, 5, 0);
  assert.ok(
    Math.abs(aNom.z - aCust.z) < 1e-9 && Math.abs(aNom.y - aCust.y) < 1e-9,
    'Removable custom top placement offset must match stationFrame (players.thickness)',
  );

  // 6. Isolated shared pocket with unknown deck thickness stays held across Workshop, Assembly, deckPanelHold, templates & samples
  const isoPocketCab = structuredClone(ped);
  required(isoPocketCab.players).thickness = null;
  const isoPocket = applyDeckMachining(isoPocketCab, {
    controls: {},
    pockets: [
      {
        id: 'iso-pk',
        label: 'Isolated pocket',
        x: 18,
        y: 5,
        width: 3,
        height: 2,
        radius: 0.2,
        depth: 0.25,
      },
    ],
  });
  assert.ok(deckPanelHold(isoPocket, 'deck')?.includes('deck thickness'));
  assert.ok(deckWorkshopChecks(isoPocket).deckHold?.includes('incomplete'));
  assert.ok(deckAssemblyDetails(isoPocket, 'in')?.stockStatus.includes('incomplete'));
  const isoTpl = template(isoPocket, 'deck');
  assert.equal(isoTpl.traces.filter((t) => t.label.includes('Isolated pocket')).length, 0);
  assert.ok(
    isoTpl.issues.some((msg) => msg.includes('Isolated pocket') && msg.includes('thickness')),
  );

  // 7 & 9. Removable bartop without custom top does not map to cabinet ledge and withholds ledge template traces
  assert.equal(deckRowIndex(stockSchedule(bartop), bartop), -1);
  assert.ok(deckRowIndex(stockSchedule(btCustom), btCustom) >= 0);
  const btS0 = required(bartop.players?.stations[0]);
  const btBtn = required(btS0.controls.find((q) => q.kind === 'button'));
  const btEdited = applyDeckMachining(bartop, {
    controls: { [deckControlKey(btS0.id, btBtn.id)]: { hole: 1.181 } },
  });
  const btTpl = template(btEdited, 'deck');
  assert.equal(btTpl.traces.filter((t) => t.role === 'opening').length, 0);
  assert.ok(btTpl.issues.some((msg) => msg.includes('withheld from the ledge template')));
  const btWs = newWorkshop(btEdited, await enclosureDigest(canonicalJson(btEdited)));
  const btSamples = samplePlans(btEdited, btWs);
  assert.ok(btSamples.some((sp) => sp.stock === 'Removable player top'));

  // 8. Changing a clear bore invalidates deckRevision in build-parts / assembly
  const boreA = applyDeckMachining(ped, { controls: { [btnKey]: { hole: 1.181 } } });
  const boreB = applyDeckMachining(ped, { controls: { [btnKey]: { hole: 1.1 } } });
  const revA = required(
    partCatalog(projectOf(boreA), 'in').parts.find((p) => p.code === 'P1'),
  ).revision;
  const revB = required(
    partCatalog(projectOf(boreB), 'in').parts.find((p) => p.code === 'P1'),
  ).revision;
  assert.notEqual(revA, revB, 'Changing bore diameter must update deck revision');

  // 11. LEVER_LIMITS matches hardwareCatalog 1-for-1 and IST Alpha 24 mm opening warns across Artwork, Assembly, Workshop & templates
  const expectedLimits: Record<string, { min?: number; shaft?: number }> = {};
  for (const prof of hardwareCatalog.profiles) {
    if (prof.kind !== 'lever') continue;
    const min =
      'alphaSpecification' in prof ? prof.alphaSpecification?.minimumPanelOpeningMm : undefined;
    const shaft = prof.shaftOpeningDiameterMm;
    if (min != null || shaft != null)
      expectedLimits[prof.id] = {
        ...(min != null ? { min } : {}),
        ...(shaft != null ? { shaft } : {}),
      };
  }
  assert.deepEqual(LEVER_LIMITS, expectedLimits);
  const alphaSmall = applyDeckMachining(ped, {
    controls: {
      [stickKey]: { hardware: { catalog: 'lever', id: 'ist-alpha-49s' }, hole: 24 / 25.4 },
    },
  });
  assert.ok(
    deckArtOpenings(alphaSmall).warnings.some((w) => w.includes('35 mm panel minimum')),
    'Artwork warnings must surface IST Alpha 35 mm minimum',
  );
  assert.ok(
    deckAssemblyDetails(alphaSmall, 'in')?.checks.some((c) => c.includes('35 mm panel minimum')),
    'Assembly checks must surface IST Alpha 35 mm minimum',
  );
  assert.ok(
    template(alphaSmall, 'deck').issues.some((i) => i.includes('35 mm panel minimum')),
    'Template issues must surface IST Alpha 35 mm minimum',
  );

  // 12. Removing an entry from options.draft clears saved machining instead of falling back
  const clearDraftPlan = required(inspectDeckMachining(boreA, 'in', { draft: { controls: {} } }));
  assert.equal(required(clearDraftPlan.controls.find((r) => r.key === btnKey)).state, 'unmeasured');
  assert.equal(clearDraftPlan.summary.measured, 0);

  // 15. Thin-web recess disclosure & pocket thin-web advisory reach Workshop and templates
  const thinCab = applyDeckMachining(ped, {
    controls: {
      [btnKey]: { hole: 1.1, recess: { diameter: 1.5, depth: 0.65, offsetX: 0, offsetY: 0 } },
    },
    pockets: [
      {
        id: 'thin-pk',
        label: 'Thin zone',
        x: 18,
        y: 2.5,
        width: 3,
        height: 2,
        radius: 0.2,
        depth: 0.65,
      },
    ],
  });
  const hwGroups = hardwarePlan(thinCab, await enclosureDigest(canonicalJson(thinCab)), 'in');
  const p1Group = required(hwGroups.find((g) => g.label === s0.label));
  const btnRow = required(p1Group.rows.find((r) => r.key === 'station:' + btn.id));
  assert.ok(btnRow.warnings.some((w) => w.includes('under 0.125 in')));
  assert.ok(p1Group.notes.some((n) => n.includes('under 0.125 in')));
  const thinTpl = template(thinCab, 'deck');
  assert.ok(thinTpl.issues.some((i) => i.includes('under 0.125 in')));
});
