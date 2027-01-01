import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from './.build/editor/model.mjs';
import { artFaces } from './.build/editor/editor/art-masks.mjs';
import { cabinetGeometry, geometryChange } from './.build/editor/editor/cabinet-geometry.mjs';
import type { Cabinet } from './.build/editor/editor/cabinet-model.mjs';
import { canonicalJson, enclosureDigest } from './.build/editor/editor/enclosure-model.mjs';
import { inspectPanel } from './.build/editor/editor/construction-geometry.mjs';
import { costRevision } from './.build/editor/editor/cost-items.mjs';
import { exampleFloorStand } from './.build/editor/editor/display-stand-model.mjs';
import { guide } from './.build/editor/editor/exploded-model.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { applyDeckMachining, machiningTargets } from './.build/editor/editor/machining-cabinet.mjs';
import {
  deckMachiningConflicts,
  inspectDeckMachining,
} from './.build/editor/editor/machining-deck-checks.mjs';
import {
  deckControlKey,
  extractDeckMachiningDraft,
  machiningFromHardware,
  type ControlMachining,
} from './.build/editor/editor/machining-deck-model.mjs';
import {
  deckArtOpenings,
  deckAssemblyDetails,
  deckPanelHold,
} from './.build/editor/editor/machining-deck-plan.mjs';
import { hardwarePlan } from './.build/editor/editor/ready-hardware-plan.mjs';
import { newWorkshop } from './.build/editor/editor/ready-record.mjs';
import { reviewWorkshop } from './.build/editor/editor/ready-review.mjs';
import { samplePlans } from './.build/editor/editor/ready-sample-model.mjs';
import { template } from './.build/editor/editor/ready-templates-model.mjs';
import { framingClearances } from './.build/editor/editor/woodworking-clearances.mjs';
import { required } from './tests/tooling-helpers.mts';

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
