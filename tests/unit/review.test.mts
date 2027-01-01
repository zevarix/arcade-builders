import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import {
  newCabinet,
  cabinetCodec,
  validateCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import {
  emptyReview,
  reviewExample,
  newVent,
  newDoor,
  newRemoval,
  newContact,
  newPassage,
  validateReview,
  reviewRevision,
  type CabinetReview,
} from '../../.build/editor/editor/review-model.mjs';
import {
  reviewGeometry,
  doorPoint,
  doorSweepBounds,
  passageDimensions,
} from '../../.build/editor/editor/review-geometry.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import {
  equipmentExample,
  emptyEquipment,
  newModule,
} from '../../.build/editor/editor/equipment-model.mjs';
import { boxPoints } from '../../.build/editor/editor/equipment-geometry.mjs';
import { initialSurfaces } from '../../.build/editor/editor/surface-model.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import type { Fit } from '../../.build/editor/editor/mount-fit.mjs';
import { required } from '../tooling-helpers.mts';

async function v5(review: CabinetReview = reviewExample(), withEquipment = true): Promise<Cabinet> {
  const base = await newCabinet(true, defaultDesign());
  const surfaces = initialSurfaces();
  surfaces.preview = true;
  return {
    ...base,
    schemaVersion: 5,
    surfaces,
    ...(withEquipment ? { equipment: equipmentExample() } : {}),
    review,
  };
}

void test('v5 cabinet codec round-trips review and keeps v1-v4 compatible', async () => {
  const c1 = await newCabinet(true);
  assert.deepEqual(await cabinetCodec.parse(await cabinetCodec.serialize(c1)), c1);
  const c4: Cabinet = { ...c1, schemaVersion: 4, equipment: emptyEquipment() };
  assert.deepEqual(await cabinetCodec.parse(await cabinetCodec.serialize(c4)), c4);

  const doc = await v5();
  const rev = await reviewRevision(doc);
  assert.match(rev, /^[a-f0-9]{64}$/);
  doc.review?.evidence.push({
    id: 'obs-1',
    category: 'cooling',
    summary: 'Ambient probe at 24 C after 1 h soak',
    source: 'Thermocouple log 2026-12-21',
    revision: rev,
  });
  const parsed = await cabinetCodec.parse(await cabinetCodec.serialize(doc));
  assert.deepEqual(parsed, doc);
  assert.ok(Object.isFrozen(parsed.review));
  assert.equal(await reviewRevision(parsed), rev);
  await assert.rejects(validateCabinet({ ...doc, schemaVersion: 4 }), /versions 1–13/);
  await assert.rejects(validateCabinet({ ...doc, schemaVersion: 1 }), /versions 1–13/);
});

void test('validateReview strictly rejects extra keys, bad bounds, duplicates, control chars, oversized arrays, bad hashes', () => {
  const base = reviewExample();
  assert.deepEqual(validateReview(base), base);
  assert.ok(
    base.vents.some(
      (v) =>
        v.kind === 'fan' &&
        Math.abs(v.body.width! - 4.7244) < 1e-4 &&
        Math.abs(v.body.depth! - 0.9843) < 1e-4,
    ),
  );
  assert.throws(() => validateReview({ ...base, extra: 1 }));
  assert.throws(() => validateReview({ ...base, tolerance: -0.1 }));
  assert.throws(() => validateReview({ ...base, tolerance: Number.NaN }));
  assert.throws(() => validateReview({ ...base, tolerance: Number.POSITIVE_INFINITY }));
  assert.throws(() => validateReview({ ...base, tolerance: 1001 }));
  assert.throws(() => validateReview({ ...base, source: 'bad\nline' }));
  assert.throws(() => validateReview({ ...base, source: 'x'.repeat(121) }));
  const v = newVent('intake');
  assert.throws(() => validateReview({ ...base, vents: [v, { ...v }] }));
  const d = newDoor();
  d.id = v.id;
  assert.throws(() => validateReview({ ...base, vents: [v], doors: [d] }));
  const badDoor = newDoor();
  badDoor.swing = 181;
  assert.throws(() => validateReview({ ...base, doors: [badDoor] }));
  badDoor.swing = -1;
  assert.throws(() => validateReview({ ...base, doors: [badDoor] }));
  const badVent = newVent('fan');
  badVent.body.tilt = 91;
  assert.throws(() => validateReview({ ...base, vents: [badVent] }));

  // Zero IS valid for non-size measurements
  const zeroOk = emptyReview();
  zeroOk.tolerance = 0;
  const zc = newContact('base');
  zc.height = 0;
  zeroOk.contacts.push(zc);
  const zp = newPassage();
  zp.allowance = 0;
  zeroOk.passages.push(zp);
  const zd = newDoor();
  zd.swing = 0;
  zd.pull = 0;
  zd.tool = 0;
  zeroOk.doors.push(zd);
  assert.deepEqual(validateReview(zeroOk), zeroOk);

  const zeroSize = newVent('intake');
  zeroSize.body.width = 0;
  assert.throws(() => validateReview({ ...emptyReview(), vents: [zeroSize] }));
  assert.throws(() =>
    validateReview({ ...emptyReview(), vents: Array.from({ length: 13 }, () => newVent('fan')) }),
  );
  assert.throws(() =>
    validateReview({ ...emptyReview(), doors: Array.from({ length: 9 }, () => newDoor()) }),
  );
  assert.throws(() =>
    validateReview({ ...emptyReview(), removals: Array.from({ length: 17 }, () => newRemoval()) }),
  );
  assert.throws(() =>
    validateReview({
      ...emptyReview(),
      contacts: Array.from({ length: 13 }, () => newContact('foot')),
    }),
  );
  assert.throws(() =>
    validateReview({ ...emptyReview(), passages: Array.from({ length: 9 }, () => newPassage()) }),
  );
  assert.throws(() =>
    validateReview({
      ...emptyReview(),
      evidence: Array.from({ length: 25 }, (_, i) => ({
        id: 'e' + i,
        category: 'support' as const,
        summary: 'ok',
        source: 's',
        revision: 'a'.repeat(64),
      })),
    }),
  );
  assert.throws(() =>
    validateReview({
      ...emptyReview(),
      evidence: [{ id: 'e0', category: 'cooling', summary: 'ok', source: 's', revision: 'bad' }],
    }),
  );
  assert.throws(() =>
    validateReview({
      ...emptyReview(),
      evidence: [
        { id: 'e0', category: 'cooling', summary: 'ok', source: 's', revision: 'A'.repeat(64) },
      ],
    }),
  );
});

void test('reviewRevision invalidates on spatial edits and preserves evidence', async () => {
  const doc = await v5();
  const r0 = await reviewRevision(doc);
  const withObs: Cabinet = {
    ...doc,
    review: {
      ...required(doc.review),
      evidence: [
        {
          id: 'obs-1',
          category: 'service',
          summary: 'Checked latch',
          source: 'hand',
          revision: r0,
        },
      ],
    },
  };
  assert.equal(await reviewRevision(withObs), r0);
  assert.notEqual(await reviewRevision({ ...doc, shell: { ...doc.shell, width: 40 } }), r0);
  const eq = required(doc.equipment);
  assert.notEqual(await reviewRevision({ ...doc, equipment: { ...eq, source: 'new source' } }), r0);
  assert.notEqual(
    await reviewRevision({ ...doc, review: { ...required(doc.review), tolerance: 0.25 } }),
    r0,
  );
  const changed = { ...withObs, shell: { ...withObs.shell, base: 30 } };
  const rep = inspectReview(changed, null, await reviewRevision(changed));
  assert.equal(rep.evidence.length, 1);
  assert.equal(rep.evidence[0]?.current, false);
  assert.equal(inspectReview(withObs, null, r0).evidence[0]?.current, true);
});

void test('continuous doorSweepBounds catches mid-swing arc bulge plus removable/sliding translation', () => {
  const door = newDoor();
  door.face = 'rear';
  door.opening = 'hinged';
  door.hinge = 'left';
  door.swing = 180;
  door.body = { width: 20, height: 10, depth: 1, x: 15, y: 1, z: 10, tilt: 0 };
  const pts = required(boxPoints(door.body));
  const sweep = doorSweepBounds(pts, door);
  const endMinY = Math.min(
    ...pts.flatMap((p) => [doorPoint(p, door, 0).y, doorPoint(p, door, 1).y]),
  );
  assert.ok(sweep.min.y <= -19.999);
  assert.ok(sweep.min.y < endMinY - 18);

  const rem = newDoor();
  rem.face = 'right';
  rem.opening = 'removable';
  rem.pull = 6;
  rem.body = { width: 10, height: 10, depth: 1, x: 30, y: 10, z: 10, tilt: 0 };
  const r0 = required(required(boxPoints(rem.body))[0]);
  assert.equal(doorPoint(r0, rem, 1).x, r0.x + 6);

  const slide = newDoor();
  slide.face = 'rear';
  slide.opening = 'sliding';
  slide.pull = 8;
  slide.body = { width: 10, height: 10, depth: 1, x: 15, y: 1, z: 10, tilt: 0 };
  const s0 = required(required(boxPoints(slide.body))[0]);
  assert.equal(doorPoint(s0, slide, 1).x, s0.x + 8);
});

void test('ventilation covers clear paths, blocked fan, grille wall conflict, unknown depth, covered panel, and recalculation', async () => {
  // Unobstructed intake & exhaust
  const clear = emptyReview();
  clear.tolerance = 0.125;
  clear.source = 'Tape measure';
  const intake = newVent('intake');
  intake.face = 'rear';
  intake.body = { width: 8, height: 4, depth: 0.75, x: 19.25, y: 0.75, z: 10, tilt: 0 };
  intake.clearance = 2;
  intake.path = 4;
  const exhaust = newVent('exhaust');
  exhaust.face = 'rear';
  exhaust.body = { width: 8, height: 4, depth: 0.75, x: 19.25, y: 0.75, z: 60, tilt: 0 };
  exhaust.clearance = 2;
  exhaust.path = 4;
  clear.vents.push(intake, exhaust);
  const okRep = inspectReview(await v5(clear, false), null);
  const okV = okRep.findings.filter(
    (f) => f.area === 'ventilation' && f.status === 'within entered limits',
  );
  assert.ok(okV.length >= 2 && okV.every((f) => /thermal/i.test(f.next)));
  assert.match(okRep.physicalNotice, /never certify/i);

  // Unknown component depth & missing intake/exhaust
  const bare = emptyReview();
  const unkFan = newVent('fan');
  unkFan.body = { width: 4.7244, height: 4.7244, depth: null, x: 19, y: 1, z: 50, tilt: 0 };
  bare.vents.push(unkFan);
  const bareRep = inspectReview(await v5(bare, false), null);
  assert.ok(
    bareRep.findings.some(
      (f) => f.area === 'ventilation' && f.status === 'unknown' && /intake/i.test(f.pair),
    ),
  );
  assert.ok(
    bareRep.findings.some(
      (f) => f.area === 'ventilation' && f.status === 'unknown' && /exhaust/i.test(f.pair),
    ),
  );
  assert.ok(bareRep.findings.some((f) => f.pair === unkFan.label && f.status === 'unknown'));

  // Fan blocked by computer module, grille outside stock, and vent covered by removable panel
  const eq = equipmentExample();
  const pc = newModule('computer');
  pc.label = 'Mini PC';
  pc.body = { width: 7, height: 5, depth: 5, x: 19.25, y: 4, z: 54, tilt: 0 };
  eq.modules.push(pc);
  const rev = reviewExample();
  const badGrille = newVent('grille');
  badGrille.label = 'Wide grille';
  badGrille.face = 'rear';
  badGrille.body = { width: 40, height: 4, depth: 0.5, x: 19.25, y: 0.5, z: 20, tilt: 0 };
  badGrille.clearance = 1;
  badGrille.path = 3;
  rev.vents.push(badGrille);
  // Cover intake with closed removable panel
  const cover = newDoor();
  cover.label = 'Rear cover';
  cover.face = 'rear';
  cover.opening = 'removable';
  cover.pull = 6;
  cover.tool = 2;
  cover.support = 'Thumb screws';
  cover.body = { width: 16, height: 8, depth: 0.5, x: 19.25, y: 0.5, z: 10, tilt: 0 };
  rev.doors.push(cover);

  const doc = { ...(await v5(rev, false)), equipment: eq };
  const rep = inspectReview(doc, null);
  assert.ok(
    rep.findings.some(
      (f) => f.area === 'ventilation' && f.status === 'conflict' && f.pair.includes('Mini PC'),
    ),
  );
  assert.ok(
    rep.findings.some(
      (f) =>
        f.area === 'ventilation' &&
        f.status === 'conflict' &&
        f.pair.includes('Wide grille') &&
        /shell wall/i.test(f.pair),
    ),
  );
  assert.ok(
    rep.findings.some(
      (f) => f.area === 'ventilation' && f.status === 'conflict' && f.pair.includes('Rear cover'),
    ),
  );

  // Equipment edit recalculates clearances (move Mini PC out of fan path)
  pc.body.z = 30;
  const movedRep = inspectReview(doc, null);
  assert.ok(
    !movedRep.findings.some(
      (f) => f.area === 'ventilation' && f.pair.includes('Mini PC') && f.status === 'conflict',
    ),
  );

  // Closed surface face flags possible conflict
  const surfDoc = await v5(clear, false);
  required(surfDoc.surfaces).faces.back.visible = true;
  assert.ok(
    inspectReview(surfDoc, null).findings.some(
      (f) =>
        f.area === 'ventilation' &&
        f.status === 'possible conflict' &&
        /closed back surface/i.test(f.pair),
    ),
  );
});

void test('access covers clear door, mid-swing collision, removal blocked, connector missing clearance, and mount summary', async () => {
  const rev = emptyReview();
  rev.tolerance = 0.125;
  rev.source = 'Caliper';
  // Door that opens completely without collision
  const clearDoor = newDoor();
  clearDoor.label = 'Side hatch';
  clearDoor.face = 'left';
  clearDoor.opening = 'hinged';
  clearDoor.hinge = 'left';
  clearDoor.swing = 90;
  clearDoor.tool = 3;
  clearDoor.support = 'Gas strut';
  clearDoor.body = { width: 10, height: 10, depth: 0.75, x: 0.75, y: 12, z: 20, tilt: 0 };
  rev.doors.push(clearDoor);
  // Door with intermediate swing collision (clear at 0% and 100%)
  const rearDoor = newDoor();
  rearDoor.label = 'Rear door';
  rearDoor.face = 'rear';
  rearDoor.opening = 'hinged';
  rearDoor.hinge = 'left';
  rearDoor.swing = 120;
  rearDoor.tool = 2;
  rearDoor.support = 'Magnetic catch';
  rearDoor.body = { width: 16, height: 12, depth: 0.75, x: 12, y: 0.75, z: 20, tilt: 0 };
  rev.doors.push(rearDoor);
  const wallPost = newVent('exclusion');
  wallPost.label = 'Rear wall stud';
  wallPost.face = 'interior';
  wallPost.body = { width: 2, height: 4, depth: 2, x: 19, y: -6, z: 20, tilt: 0 };
  rev.vents.push(wallPost);

  // Computer fits inside but cannot be removed because speaker bar blocks extraction
  const eq = equipmentExample();
  const pc = newModule('computer');
  pc.label = 'PC tower';
  pc.body = { width: 8, height: 6, depth: 8, x: 19.25, y: 10, z: 22, tilt: 0 };
  const bar = newModule('audio');
  bar.label = 'Crossbar';
  bar.body = { width: 20, height: 4, depth: 2, x: 19.25, y: 15, z: 22, tilt: 0 };
  eq.modules.push(pc, bar);
  const rmPc = newRemoval(pc.id, 'PC extraction');
  rmPc.direction = 'front';
  rmPc.distance = 10;
  rmPc.connector = 'Unplug IEC & DP';
  const rmMarq = newRemoval('marquee', 'Marquee connector');
  rmMarq.direction = 'front';
  rmMarq.distance = 6;
  rmMarq.connector = ''; // Missing connector access note!
  rev.removals.push(rmPc, rmMarq);

  const fitMock = {
    items: [
      {
        label: 'Docked P1',
        lid: { kind: 'translation', dx: 0, dy: 0, dz: 6 },
        remove: null,
        hits: [],
        solids: [],
        envelope: [],
        zones: [],
      },
      {
        label: 'Fixed deck',
        lid: null,
        remove: null,
        hits: [{ part: 'Lid', target: 'Display housing', action: 'lid', fraction: 0.4 }],
        solids: [],
        envelope: [],
        zones: [],
      },
    ],
    blocks: [],
  } as unknown as Fit;

  const rep = inspectReview({ ...(await v5(rev, false)), equipment: eq }, fitMock);
  assert.ok(
    rep.findings.some(
      (f) =>
        f.area === 'access' &&
        f.pair === 'Side hatch sweep' &&
        f.status === 'within entered limits',
    ),
  );
  const hitDoor = rep.findings.find(
    (f) => f.area === 'access' && f.status === 'conflict' && f.inspect?.kind === 'door',
  );
  assert.ok(hitDoor?.fraction !== undefined && hitDoor.fraction > 0 && hitDoor.fraction < 1);
  assert.ok(
    rep.findings.some(
      (f) =>
        f.area === 'access' &&
        f.status === 'conflict' &&
        f.inspect?.kind === 'removal' &&
        f.pair.includes('Crossbar'),
    ),
  );
  assert.ok(
    rep.findings.some(
      (f) => f.area === 'access' && f.status === 'unknown' && f.pair.includes('Marquee connector'),
    ),
  );
  assert.ok(
    rep.findings.some(
      (f) =>
        f.area === 'access' && f.pair.includes('Docked P1') && f.status === 'within entered limits',
    ),
  );
  assert.ok(
    rep.findings.some(
      (f) =>
        f.area === 'access' &&
        f.pair.includes('Fixed deck') &&
        f.status === 'conflict' &&
        f.fraction === 0.4,
    ),
  );
});

void test('support checks base edge, overhang, unlocked casters, open-service load, restraint, and kg mass', async () => {
  const rev = reviewExample();
  const badFoot = newContact('foot');
  badFoot.label = 'Over-edge foot';
  badFoot.x = 19;
  badFoot.y = 29;
  badFoot.width = 2;
  badFoot.depth = 2;
  badFoot.height = 0.5;
  const caster = newContact('caster');
  caster.label = 'Rear caster';
  caster.x = 10;
  caster.y = 5;
  caster.width = 2;
  caster.depth = 2;
  caster.height = 2;
  caster.locking = false;
  rev.contacts.push(badFoot, caster);

  const doc = await v5(rev);
  const rep = inspectReview(doc, null);
  assert.ok(
    rep.findings.some(
      (f) => f.area === 'support' && f.status === 'conflict' && f.pair.includes('Over-edge foot'),
    ),
  );
  assert.ok(rep.findings.some((f) => f.area === 'support' && f.pair.includes('Rear caster')));
  assert.ok(
    rep.findings.some(
      (f) =>
        f.area === 'support' && f.pair.includes('Open-service') && f.status === 'possible conflict',
    ),
  );
  assert.ok(
    rep.findings.some(
      (f) => f.area === 'support' && f.status === 'unknown' && /restraint/i.test(f.pair),
    ),
  );
  assert.equal(rep.totalMassKg, null);

  rev.masses = { cabinet: 45, controller: 6, other: 4 };
  const eq = required(doc.equipment);
  required(eq.display).mass = 8;
  rev.restraint = {
    method: 'Wall tether',
    location: 'Rear stud',
    ratedLoad: 80,
    play: true,
    removal: true,
    service: true,
  };
  const full = inspectReview({ ...doc, review: rev, equipment: eq }, null);
  assert.equal(full.totalMassKg, 63);
  assert.ok(
    full.findings.some(
      (f) =>
        f.area === 'support' &&
        f.pair.includes('Open-service') &&
        f.status === 'within entered limits',
    ),
  );
});

void test('transport checks assembled vs stripped envelopes, orientations, allowance, and tolerance', async () => {
  const rev = reviewExample();
  const doc = await v5(rev);
  const narrow = inspectReview(doc, null).findings.find(
    (f) => f.area === 'transport' && f.status === 'conflict' && f.inspect?.kind === 'passage',
  );
  assert.ok(narrow);

  const side = structuredClone(rev);
  required(side.passages[0]).orientation = 'rotated';
  const ok = inspectReview({ ...doc, review: side }, null).findings.find(
    (f) => f.area === 'transport' && f.status === 'within entered limits',
  );
  assert.ok(ok && /turns.*stairs/i.test(ok.next));

  const marg = structuredClone(rev);
  const p = required(marg.passages[0]);
  p.orientation = 'rotated';
  p.stripped = true;
  p.width = 26.1;
  p.allowance = 1;
  assert.ok(
    inspectReview({ ...doc, review: marg }, null).findings.some(
      (f) => f.area === 'transport' && f.status === 'possible conflict',
    ),
  );
  const g = reviewGeometry(doc, null);
  const pp = required(g.parts.find((x) => x.role === 'passage'));
  const p0 = required(rev.passages[0]);
  assert.equal(pp.id, 'passage-' + p0.id);
  assert.equal(pp.owner, p0.id);
  const span = (pts: typeof pp.points, k: 'x' | 'y' | 'z') =>
    Math.max(...pts.map((pt) => pt[k])) - Math.min(...pts.map((pt) => pt[k]));
  assert.ok(Math.abs(span(pp.points, 'x') - required(p0.width)) < 1e-6);
  assert.ok(Math.abs(span(pp.points, 'y') - 0.25) < 1e-6);
  assert.ok(Math.abs(span(pp.points, 'z') - required(p0.height)) < 1e-6);
  const gr = reviewGeometry({ ...doc, review: side }, null);
  const ppr = required(gr.parts.find((x) => x.role === 'passage'));
  assert.ok(Math.abs(span(ppr.points, 'y') - required(p0.width)) < 1e-6);
  assert.ok(Math.abs(span(ppr.points, 'x') - 0.25) < 1e-6);
  const rmPart = g.parts.find((x) => x.role === 'removal');
  assert.ok(rmPart && rmPart.id === rmPart.owner && rmPart.id === required(rev.removals[0]).id);
  assert.ok(!inspectReview(doc, null).findings.some((f) => /removal removal/i.test(f.pair)));
  assert.deepEqual(passageDimensions(g.assembled, 'upright'), [
    g.assembled.width,
    g.assembled.height,
  ]);
  assert.deepEqual(passageDimensions(g.assembled, 'rotated'), [
    g.assembled.depth,
    g.assembled.height,
  ]);
  assert.deepEqual(passageDimensions(g.assembled, 'tilted'), [null, null]);
  assert.deepEqual(passageDimensions(g.assembled, 'flat'), [g.assembled.width, g.assembled.depth]);

  // AB-06: tilted orientation never implies clearance without a measured tilt angle.
  const tiltedRev = reviewExample();
  const tp = required(tiltedRev.passages[0]);
  tp.orientation = 'tilted';
  tp.width = 60;
  tp.height = 60;
  tp.allowance = 1;
  const tiltedFind = required(
    inspectReview({ ...doc, review: tiltedRev }, null).findings.find((f) => f.area === 'transport'),
  );
  assert.equal(tiltedFind.status, 'unknown');
  assert.match(tiltedFind.next, /tilt angle/i);

  // AB-05: clearing support X preserves known 4 in support height (72 + 4 vs 76 - 2 => -2 in deficit);
  // unknown support height propagates to unknown (unless known minimum already conflicts).
  const ab5 = reviewExample();
  for (const c of ab5.contacts) c.height = 4;
  const p5 = required(ab5.passages[0]);
  p5.orientation = 'upright';
  p5.width = 48;
  p5.height = 76;
  p5.allowance = 1;
  const full5 = required(
    inspectReview({ ...doc, review: ab5 }, null).findings.find((f) => f.area === 'transport'),
  );
  assert.equal(full5.status, 'conflict');
  assert.equal(full5.gap, -2);
  const noX = reviewExample();
  for (const c of noX.contacts) {
    c.x = null;
    c.height = 4;
  }
  const pNoX = required(noX.passages[0]);
  pNoX.orientation = 'upright';
  pNoX.width = 48;
  pNoX.height = 76;
  pNoX.allowance = 1;
  const noXFind = required(
    inspectReview({ ...doc, review: noX }, null).findings.find((f) => f.area === 'transport'),
  );
  assert.equal(noXFind.status, 'conflict');
  assert.equal(noXFind.gap, -2);
  const unkH = reviewExample();
  for (const c of unkH.contacts) c.height = null;
  const pUnk = required(unkH.passages[0]);
  pUnk.orientation = 'upright';
  pUnk.width = 48;
  pUnk.height = 80;
  pUnk.allowance = 1;
  assert.equal(reviewGeometry({ ...doc, review: unkH }, null).assembled.height, null);
  const unkFind = required(
    inspectReview({ ...doc, review: unkH }, null).findings.find((f) => f.area === 'transport'),
  );
  assert.equal(unkFind.status, 'unknown');

  // AB-08: projecting supports and other physical components expand assembled transport bounds
  // without breaking unknown propagation, overhang separation, or stripped envelopes.
  const ab8 = reviewExample();
  required(ab8.contacts[0]).width = 8; // Rear left foot: x=2.5, width=8 -> [-1.5, 6.5]
  required(ab8.contacts[1]).width = 8; // Rear right foot: x=36, width=8 -> [32, 40]
  const p8 = required(ab8.passages[0]);
  p8.orientation = 'upright';
  p8.width = 41;
  p8.height = 80;
  p8.allowance = 1;
  p8.stripped = false;
  const g8 = reviewGeometry({ ...doc, review: ab8 }, null);
  assert.equal(g8.assembled.width, 41.5);
  assert.equal(g8.assembled.overhangLeft, 0);
  assert.equal(g8.assembled.overhangRight, 0);
  const f8 = required(
    inspectReview({ ...doc, review: ab8 }, null).findings.find((f) => f.area === 'transport'),
  );
  assert.equal(f8.status, 'conflict');
  assert.equal(f8.gap, -2.5);

  // Stripped passage stays independent of projecting assembled supports.
  const ab8Strip = structuredClone(ab8);
  required(ab8Strip.passages[0]).stripped = true;
  const f8Strip = required(
    inspectReview({ ...doc, review: ab8Strip }, null).findings.find((f) => f.area === 'transport'),
  );
  assert.equal(f8Strip.status, 'within entered limits');
  assert.equal(f8Strip.gap, 0.5);

  // Projecting support in Y affects rotated and flat orientations.
  const ab8Y = reviewExample();
  required(ab8Y.contacts[2]).y = 27;
  required(ab8Y.contacts[2]).depth = 6; // [24, 30] -> assembled depth 30 in
  const p8Rot = required(ab8Y.passages[0]);
  p8Rot.orientation = 'rotated';
  p8Rot.width = 31;
  p8Rot.height = 80;
  p8Rot.allowance = 1;
  assert.equal(reviewGeometry({ ...doc, review: ab8Y }, null).assembled.depth, 30);
  const f8Rot = required(
    inspectReview({ ...doc, review: ab8Y }, null).findings.find((f) => f.area === 'transport'),
  );
  assert.equal(f8Rot.status, 'conflict');
  assert.equal(f8Rot.gap, -1);
  const ab8Flat = structuredClone(ab8Y);
  required(ab8Flat.passages[0]).orientation = 'flat';
  required(ab8Flat.passages[0]).width = 44;
  required(ab8Flat.passages[0]).height = 31;
  const f8Flat = required(
    inspectReview({ ...doc, review: ab8Flat }, null).findings.find((f) => f.area === 'transport'),
  );
  assert.equal(f8Flat.status, 'conflict');
  assert.equal(f8Flat.gap, -1);

  // Projecting physical equipment, mounted hardware, and vents expand assembled bounds;
  // non-physical exclusions do not.
  const eqProj = equipmentExample();
  const extMod = newModule('other');
  extMod.label = 'Rear bracket';
  extMod.body = { width: 4, height: 4, depth: 3, x: 19.25, y: 0.5, z: 40, tilt: 0 }; // y in [-2.5, 0.5]
  eqProj.modules.push(extMod);
  const revProj = reviewExample();
  const topFan = newVent('fan');
  topFan.face = 'top';
  topFan.body = { width: 4, height: 4, depth: 2, x: 19.25, y: 10, z: 72, tilt: 0 }; // z in [70, 74]
  const farExcl = newVent('exclusion');
  farExcl.body = { width: 60, height: 90, depth: 40, x: 19.25, y: 20, z: 40, tilt: 0 };
  revProj.vents.push(topFan, farExcl);
  const gProj = reviewGeometry({ ...doc, equipment: eqProj, review: revProj }, null);
  assert.equal(gProj.assembled.width, 38.5);
  assert.equal(gProj.assembled.depth, 30.5);
  assert.equal(gProj.assembled.height, 74.5);

  // Missing support X propagates to unknown on a generous upright doorway, while rotated stays known.
  const noXWide = structuredClone(noX);
  required(noXWide.passages[0]).width = 80;
  required(noXWide.passages[0]).height = 80;
  assert.equal(reviewGeometry({ ...doc, review: noXWide }, null).assembled.width, null);
  assert.equal(
    required(
      inspectReview({ ...doc, review: noXWide }, null).findings.find((f) => f.area === 'transport'),
    ).status,
    'unknown',
  );
  required(noXWide.passages[0]).orientation = 'rotated';
  assert.equal(
    required(
      inspectReview({ ...doc, review: noXWide }, null).findings.find((f) => f.area === 'transport'),
    ).status,
    'within entered limits',
  );

  // Incomplete physical equipment body propagates to unknown on generous doorways but keeps known conflicts.
  const eqInc = equipmentExample();
  const incMod = newModule('computer');
  incMod.body = { width: 8, height: 6, depth: null, x: 19.25, y: 10, z: 20, tilt: 0 };
  eqInc.modules.push(incMod);
  const wideRev = reviewExample();
  required(wideRev.passages[0]).width = 60;
  required(wideRev.passages[0]).height = 90;
  assert.equal(
    required(
      inspectReview({ ...doc, equipment: eqInc, review: wideRev }, null).findings.find(
        (f) => f.area === 'transport',
      ),
    ).status,
    'unknown',
  );
  required(wideRev.passages[0]).width = 36;
  assert.equal(
    required(
      inspectReview({ ...doc, equipment: eqInc, review: wideRev }, null).findings.find(
        (f) => f.area === 'transport',
      ),
    ).status,
    'conflict',
  );
});

void test('property: doorSweepBounds encloses sampled arc points and stays finite', async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom<'rear' | 'front' | 'left' | 'right' | 'top'>(
        'rear',
        'front',
        'left',
        'right',
        'top',
      ),
      fc.constantFrom<'left' | 'right' | 'top' | 'bottom'>('left', 'right', 'top', 'bottom'),
      fc.double({ min: 0, max: 180, noNaN: true }),
      fc.double({ min: 0, max: 1, noNaN: true }),
      (face, hinge, swing, t) => {
        const door = newDoor();
        door.face = face;
        door.opening = 'hinged';
        door.hinge = hinge;
        door.swing = swing;
        door.body = { width: 12, height: 18, depth: 0.75, x: 15, y: 10, z: 20, tilt: 0 };
        const pts = required(boxPoints(door.body));
        const sweep = doorSweepBounds(pts, door);
        for (const p of pts) {
          const m = doorPoint(p, door, t);
          assert.ok(Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.z));
          assert.ok(m.x >= sweep.min.x - 1e-6 && m.x <= sweep.max.x + 1e-6);
          assert.ok(m.y >= sweep.min.y - 1e-6 && m.y <= sweep.max.y + 1e-6);
          assert.ok(m.z >= sweep.min.z - 1e-6 && m.z <= sweep.max.z + 1e-6);
        }
      },
    ),
    { numRuns: 80 },
  );
});
