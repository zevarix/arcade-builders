import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as pdf from 'pdf-lib';
import { defaultDesign } from './.build/editor/model.mjs';
import { readArtZip } from './.build/editor/editor/art-archive.mjs';
import { cabinetGeometry } from './.build/editor/editor/cabinet-geometry.mjs';
import { cabinetCodec, type Cabinet } from './.build/editor/editor/cabinet-model.mjs';
import { buildDxfPackage } from './.build/editor/editor/dxf-model.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { applyDeckMachining, machiningTargets } from './.build/editor/editor/machining-cabinet.mjs';
import {
  buildDeckDxfPackage,
  reconcileDeckOperations,
  reconcileDesignOperations,
} from './.build/editor/editor/machining-deck-dxf.mjs';
import { deckReconciliationSummary } from './.build/editor/editor/machining-deck-report.mjs';
import {
  deckControlKey,
  machiningFromHardware,
  type ControlMachining,
} from './.build/editor/editor/machining-deck-model.mjs';
import { cabinetMachining, controllerMachining } from './.build/editor/editor/machining-guide.mjs';
import { shopPacket } from './.build/editor/editor/ready-packet.mjs';
import { newWorkshop } from './.build/editor/editor/ready-record.mjs';
import { cabinetSnapshot } from './.build/editor/editor/sheet-plan.mjs';
import { stationScene } from './.build/editor/editor/station-geometry.mjs';
import { dxfExample } from './tests/dxf-fixture.mts';
import { required } from './tests/tooling-helpers.mts';

interface ParsedCircle {
  handle: string;
  layer: string;
  cx: number;
  cy: number;
  r: number;
}
interface ParsedPoly {
  handle: string;
  layer: string;
  closed: boolean;
  vertices: [number, number, number][];
}
interface ParsedDxf {
  insunits: number | null;
  measurement: number | null;
  layers: Set<string>;
  handles: string[];
  circles: ParsedCircle[];
  polylines: ParsedPoly[];
}

function parseDxf(content: string): ParsedDxf {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]?.trim());
    const val = lines[i + 1]?.trim() ?? '';
    if (Number.isFinite(code)) pairs.push([code, val]);
  }
  let insunits: number | null = null;
  let measurement: number | null = null;
  const layers = new Set<string>();
  for (let i = 0; i + 1 < pairs.length; i++) {
    const [c, v] = required(pairs[i]);
    const [nc, nv] = required(pairs[i + 1]);
    if (c === 9 && v === '$INSUNITS' && nc === 70) insunits = Number(nv);
    if (c === 9 && v === '$MEASUREMENT' && nc === 70) measurement = Number(nv);
    if (c === 0 && v === 'LAYER') {
      for (let j = i + 1; j < pairs.length && pairs[j]?.[0] !== 0; j++)
        if (pairs[j]?.[0] === 2) layers.add(required(pairs[j])[1]);
    }
  }
  const handles: string[] = [];
  const circles: ParsedCircle[] = [];
  const polylines: ParsedPoly[] = [];
  let inEntities = false;
  let i = 0;
  while (i < pairs.length) {
    const [c, v] = required(pairs[i]);
    if (c === 2 && v === 'ENTITIES') {
      inEntities = true;
      i++;
      continue;
    }
    if (inEntities && c === 0 && v === 'ENDSEC') break;
    if (inEntities && c === 0 && (v === 'CIRCLE' || v === 'LWPOLYLINE')) {
      const kind = v;
      i++;
      let handle = '';
      let layer = '';
      let cx = 0;
      let cy = 0;
      let r = 0;
      let closed = false;
      const vertices: [number, number, number][] = [];
      let vx: number | null = null;
      while (i < pairs.length && pairs[i]?.[0] !== 0) {
        const [ec, ev] = required(pairs[i]);
        if (ec === 5) handle = ev;
        else if (ec === 8) layer = ev;
        else if (ec === 70 && kind === 'LWPOLYLINE') closed = (Number(ev) & 1) === 1;
        else if (ec === 10) {
          if (kind === 'CIRCLE') cx = Number(ev);
          else vx = Number(ev);
        } else if (ec === 20) {
          if (kind === 'CIRCLE') cy = Number(ev);
          else if (vx !== null) {
            vertices.push([vx, Number(ev), 0]);
            vx = null;
          }
        } else if (ec === 42 && kind === 'LWPOLYLINE' && vertices.length) {
          required(vertices.at(-1))[2] = Number(ev);
        } else if (ec === 40 && kind === 'CIRCLE') r = Number(ev);
        i++;
      }
      handles.push(handle);
      if (kind === 'CIRCLE') circles.push({ handle, layer, cx, cy, r });
      else polylines.push({ handle, layer, closed, vertices });
      continue;
    }
    i++;
  }
  return { insunits, measurement, layers, handles, circles, polylines };
}

function assertValidDxfMeta(parsed: ParsedDxf, units: 'in' | 'mm') {
  assert.equal(parsed.insunits, units === 'in' ? 1 : 4);
  assert.equal(parsed.measurement, units === 'in' ? 0 : 1);
  // Handles are unique and strictly monotonically increasing hex values
  const nums = parsed.handles.map((h) => Number.parseInt(h, 16));
  assert.equal(new Set(parsed.handles).size, parsed.handles.length);
  for (let i = 1; i < nums.length; i++)
    assert.ok(required(nums[i]) > required(nums[i - 1]), 'Handles strictly monotonic');
  for (const c of parsed.circles) assert.ok(parsed.layers.has(c.layer), 'Circle layer declared');
  for (const p of parsed.polylines) {
    assert.ok(parsed.layers.has(p.layer), 'Polyline layer declared');
    assert.equal(p.closed, true, 'All deck contours and slots are closed LWPOLYLINEs');
  }
}

function assertParity254(dxfIn: ParsedDxf, dxfMm: ParsedDxf) {
  assertValidDxfMeta(dxfIn, 'in');
  assertValidDxfMeta(dxfMm, 'mm');
  assert.equal(dxfIn.circles.length, dxfMm.circles.length);
  assert.equal(dxfIn.polylines.length, dxfMm.polylines.length);
  for (const [idx, cIn] of dxfIn.circles.entries()) {
    const cMm = required(dxfMm.circles[idx]);
    assert.equal(cIn.layer, cMm.layer);
    assert.ok(Math.abs(cMm.cx / 25.4 - cIn.cx) < 1e-4);
    assert.ok(Math.abs(cMm.cy / 25.4 - cIn.cy) < 1e-4);
    assert.ok(Math.abs(cMm.r / 25.4 - cIn.r) < 1e-4);
  }
  for (const [idx, pIn] of dxfIn.polylines.entries()) {
    const pMm = required(dxfMm.polylines[idx]);
    assert.equal(pIn.layer, pMm.layer);
    assert.equal(pIn.closed, pMm.closed);
    assert.equal(pIn.vertices.length, pMm.vertices.length);
    for (const [vi, vIn] of pIn.vertices.entries()) {
      const vMm = required(pMm.vertices[vi]);
      assert.ok(Math.abs(vMm[0] / 25.4 - vIn[0]) < 1e-4, 'Polyline X 25.4x parity');
      assert.ok(Math.abs(vMm[1] / 25.4 - vIn[1]) < 1e-4, 'Polyline Y 25.4x parity');
      assert.ok(Math.abs(vMm[2] - vIn[2]) < 1e-6, 'Polyline arc bulge unitless parity');
    }
  }
}

async function preset(id: string): Promise<Cabinet> {
  return buildLegend(required(legends.find((l) => l.id === id)));
}

void test('Inch and metric player-deck DXF read-back verifies circles, polylines, bulges, blind depths, rotated offsets & slot angles before and after rotating a player', async () => {
  const tmnt = await preset('tmnt');
  const s0 = required(tmnt.players?.stations[0]);
  assert.equal(s0.angle, 12);
  const stick = required(s0.controls.find((q) => q.kind === 'stick'));
  const btn = required(s0.controls.find((q) => q.kind === 'button'));
  const btnHw = machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-g' }, 'button');

  const machined = applyDeckMachining(tmnt, {
    controls: {
      [deckControlKey(s0.id, stick.id)]: {
        hardware: { catalog: 'lever', id: 'seimitsu-ls-32-se' },
        hole: 0.945,
        plate: { width: 3.82, depth: 2.56, thickness: 0.063, offsetX: 0, offsetY: 0, angle: 0 },
        mounts: {
          pattern: 'SE plate',
          holes: [
            {
              dx: -1.5,
              dy: -0.9,
              diameter: 0.2,
              kind: 'through',
              depth: null,
              slot: { length: 0.45, angle: 90 },
            },
            { dx: 1.5, dy: 0.9, diameter: 0.2, kind: 'blind', depth: 0.35 },
          ],
        },
      },
      [deckControlKey(s0.id, btn.id)]: {
        ...btnHw.machining,
        recess: { diameter: 1.5, depth: 0.25, offsetX: 0.08, offsetY: -0.04 },
      },
    },
    pockets: [
      {
        id: 'pk-1',
        label: 'Open relief',
        x: 34,
        y: 2.5,
        width: 3,
        height: 2,
        radius: 0.25,
        depth: 0.2,
      },
    ],
  });

  const checkDeck = (doc: Cabinet, expectedSlotAngle: number) => {
    const pkgIn = buildDeckDxfPackage(doc, 'in');
    const pkgMm = buildDeckDxfPackage(doc, 'mm');
    const recIn = reconcileDeckOperations(doc, 'in');
    const recMm = reconcileDeckOperations(doc, 'mm');
    const htmlIn = cabinetMachining(doc, 'in', 'test-rev-0001');
    const htmlMm = cabinetMachining(doc, 'mm', 'test-rev-0001');
    const depth = required(doc.players?.depth);
    const sceneMap = new Map(
      (stationScene(doc)?.controls ?? []).map((item) => [item.control.id, item]),
    );

    // Verify all 4 files exist (through + 3 distinct blind depths: 0.20, 0.25, 0.35)
    assert.equal(pkgIn.dxfFiles.length, 4);
    assert.equal(pkgMm.dxfFiles.length, 4);
    assert.equal(pkgIn.manifest.files.length, 4);
    for (let fi = 0; fi < pkgIn.dxfFiles.length; fi++) {
      const fIn = required(pkgIn.dxfFiles[fi]);
      const fMm = required(pkgMm.dxfFiles[fi]);
      const rIn = required(pkgIn.manifest.files[fi]);
      const rMm = required(pkgMm.manifest.files[fi]);
      assertParity254(parseDxf(fIn.content), parseDxf(fMm.content));
      if (rIn.depthFromUnderside !== null && rMm.depthFromUnderside !== null) {
        assert.ok(Math.abs(rMm.depthFromUnderside / 25.4 - rIn.depthFromUnderside) < 1e-4);
        assert.ok(
          Math.abs(required(rMm.remainingThickness) / 25.4 - required(rIn.remainingThickness)) <
            1e-4,
        );
      }
    }

    const throughIn = parseDxf(
      required(pkgIn.dxfFiles.find((f) => f.name === 'through-in.dxf')).content,
    );
    const throughMm = parseDxf(
      required(pkgMm.dxfFiles.find((f) => f.name === 'through-mm.dxf')).content,
    );
    // Outline polyline + rotated through-slot capsule polyline (4 vertices with two +/-1 semicircle bulges)
    assert.equal(throughIn.polylines.length, 2);
    const slotExp = required(
      pkgIn.manifest.exported.find((e) => e.operationType === 'through-slot'),
    );
    assert.equal(slotExp.angle, expectedSlotAngle);
    const slotPoly = required(throughIn.polylines.find((p) => p.handle === slotExp.handle));
    assert.equal(slotPoly.layer, 'THROUGH_MOUNTS');
    assert.equal(slotPoly.vertices.length, 4);
    assert.equal(slotPoly.vertices.filter((v) => Math.abs(Math.abs(v[2]) - 1) < 1e-6).length, 2);
    const straightIdx = slotPoly.vertices.findIndex((v) => Math.abs(v[2]) < 1e-6);
    const sv0 = required(slotPoly.vertices[straightIdx]);
    const sv1 = required(slotPoly.vertices[(straightIdx + 1) % 4]);
    const polyCadAngle =
      ((((Math.atan2(sv1[1] - sv0[1], sv1[0] - sv0[0]) * 180) / Math.PI) % 180) + 180) % 180;
    assert.ok(
      Math.abs(polyCadAngle - expectedSlotAngle) < 1e-3,
      'Emitted DXF capsule axis angle (' +
        polyCadAngle +
        ') must match manifest CAD angle (' +
        expectedSlotAngle +
        ')',
    );

    // Verify rotated non-zero recess offset in blind-02-in.dxf (depth 0.25)
    const blindRecessFile = required(
      pkgIn.manifest.files.find((f) => f.depthFromUnderside === 0.25),
    );
    const blindRecessDxf = parseDxf(
      required(pkgIn.dxfFiles.find((f) => f.name === blindRecessFile.name)).content,
    );
    const recExp = required(
      pkgIn.manifest.exported.find(
        (e) => e.controlId === btn.id && e.operationType === 'blind-recess',
      ),
    );
    const recCir = required(blindRecessDxf.circles.find((c) => c.handle === recExp.handle));
    const rad = (required(doc.players?.stations[0]?.angle) * Math.PI) / 180;
    const btnScene = required(sceneMap.get(btn.id));
    const expRx = btnScene.x + 0.08 * Math.cos(rad) - -0.04 * Math.sin(rad);
    const expRu = btnScene.u + 0.08 * Math.sin(rad) + -0.04 * Math.cos(rad);
    assert.ok(Math.abs(recCir.cx - expRx) < 1e-5, 'Rotated non-zero recess X matches');
    assert.ok(Math.abs(depth - recCir.cy - expRu) < 1e-5, 'Rotated non-zero recess Y matches');

    // Verify blind-01 pocket polyline and blind-03 blind mount circle exist in parsed DXFs
    const pocketFile = required(pkgIn.manifest.files.find((f) => f.depthFromUnderside === 0.2));
    const pocketDxf = parseDxf(
      required(pkgIn.dxfFiles.find((f) => f.name === pocketFile.name)).content,
    );
    assert.equal(pocketDxf.polylines.length, 1);
    assert.equal(required(pocketDxf.polylines[0]).layer, 'BLIND_POCKETS');
    const blindMountFile = required(
      pkgIn.manifest.files.find((f) => f.depthFromUnderside === 0.35),
    );
    const blindMountDxf = parseDxf(
      required(pkgIn.dxfFiles.find((f) => f.name === blindMountFile.name)).content,
    );
    assert.equal(blindMountDxf.circles.length, 1);
    assert.equal(required(blindMountDxf.circles[0]).layer, 'BLIND_MOUNTS');

    // Verify primary bore CAD coordinates reconstruct stationScene rotated centers
    for (const id of [stick.id, btn.id]) {
      const expIn = required(
        pkgIn.manifest.exported.find(
          (e) => e.controlId === id && e.operationType === 'primary-opening',
        ),
      );
      const expMm = required(
        pkgMm.manifest.exported.find(
          (e) => e.controlId === id && e.operationType === 'primary-opening',
        ),
      );
      const parsedIn = required(throughIn.circles.find((c) => c.handle === expIn.handle));
      const parsedMm = required(throughMm.circles.find((c) => c.handle === expMm.handle));
      const sc = required(sceneMap.get(id));
      assert.ok(Math.abs(parsedIn.cx - sc.x) < 1e-5, id + ' X matches stationScene');
      assert.ok(Math.abs(depth - parsedIn.cy - sc.u) < 1e-5, id + ' Y_cad matches depth - u');
      assert.ok(Math.abs(parsedMm.cx / 25.4 - sc.x) < 1e-4, id + ' mm X matches stationScene');
      assert.ok(Math.abs(depth - parsedMm.cy / 25.4 - sc.u) < 1e-4, id + ' mm Y matches');
      assert.ok(htmlIn.includes(id) && htmlMm.includes(id), id + ' printed in both schedules');
    }

    // Printed HTML discloses CAD origin clearly
    assert.match(htmlIn, /CAD origin: front-left; X right; Y toward rear; top-view XY/);

    // Every single control ID on the deck is accounted for in exported or withheld
    const allIds = required(doc.players).stations.flatMap((s) => s.controls.map((q) => q.id));
    for (const id of allIds) {
      const inExported = pkgIn.manifest.exported.some((e) => e.controlId === id);
      const inWithheld = pkgIn.manifest.withheld.some((w) => w.controlId === id);
      assert.ok(inExported || inWithheld, 'Control ID ' + id + ' must be reconciled');
      assert.ok(recIn.rows.some((r) => r.controlId === id));
      assert.ok(recMm.rows.some((r) => r.controlId === id));
      assert.ok(htmlIn.includes(id), 'HTML schedule reconciles ' + id);
    }
    return required(
      pkgIn.manifest.exported.find(
        (e) => e.controlId === stick.id && e.operationType === 'primary-opening',
      ),
    );
  };

  const beforeRot = checkDeck(machined, 78);

  // Rotate Player 1 from 12° -> 24° and confirm DXF read-back coordinates & reflected CAD slot angle update identically
  const rotated = structuredClone(machined);
  required(rotated.players?.stations[0]).angle = 24;
  const validatedRot = await cabinetCodec.parse(await cabinetCodec.serialize(rotated));
  const afterRot = checkDeck(validatedRot, 66);
  assert.ok(
    Math.hypot(
      afterRot.centerCad[0] - beforeRot.centerCad[0],
      afterRot.centerCad[1] - beforeRot.centerCad[1],
    ) > 0.05,
    'Rotating player station must move exported CAD coordinates',
  );
});

void test('Steering wheel, spinner, and trackball never convert visible diameters to holes; wide 86.5 in xmen deck exports cleanly', async () => {
  for (const [id, kind, visDiam] of [
    ['solo-wheel', 'wheel', 10],
    ['tempest', 'spinner', 1.5],
    ['tee', 'trackball', 3],
  ] as const) {
    const c = await preset(id);
    const ctrl = required(
      c.players?.stations.flatMap((s) => s.controls).find((q) => q.kind === kind),
    );
    assert.equal(ctrl.diameter, visDiam);
    const pkgIn = buildDeckDxfPackage(c, 'in');
    const pkgMm = buildDeckDxfPackage(c, 'mm');
    const parsedIn = parseDxf(
      required(pkgIn.dxfFiles.find((f) => f.name === 'through-in.dxf')).content,
    );
    assert.equal(parsedIn.circles.length, 0);
    const wIn = required(pkgIn.manifest.withheld.find((w) => w.controlId === ctrl.id));
    assert.equal(wIn.reasonCode, 'visible-diameter-not-bore');
    assert.ok(wIn.reason.toLowerCase().includes('not a bore'));
    assert.ok(
      pkgMm.manifest.withheld.some(
        (w) => w.controlId === ctrl.id && w.reasonCode === 'visible-diameter-not-bore',
      ),
    );
  }

  const wheelCab = await preset('solo-wheel');
  const ws = required(wheelCab.players?.stations[0]);
  const wheelCtrl = required(ws.controls.find((q) => q.kind === 'wheel'));
  const measuredWheel = applyDeckMachining(wheelCab, {
    controls: {
      [deckControlKey(ws.id, wheelCtrl.id)]: {
        hole: 1.25,
        mounts: {
          pattern: 'Steering column 4-bolt',
          holes: [
            { dx: -1, dy: -1, diameter: 0.25, kind: 'through', depth: null },
            { dx: 1, dy: -1, diameter: 0.25, kind: 'through', depth: null },
            { dx: -1, dy: 1, diameter: 0.25, kind: 'through', depth: null },
            { dx: 1, dy: 1, diameter: 0.25, kind: 'through', depth: null },
          ],
        },
      } satisfies ControlMachining,
    },
  });
  const wPkgIn = buildDeckDxfPackage(measuredWheel, 'in');
  const wParsedIn = parseDxf(
    required(wPkgIn.dxfFiles.find((f) => f.name === 'through-in.dxf')).content,
  );
  assert.equal(wParsedIn.circles.length, 5);
  assert.ok(!wParsedIn.circles.some((cir) => Math.abs(cir.r * 2 - 10) < 0.1));
  assert.ok(wParsedIn.circles.some((cir) => Math.abs(cir.r * 2 - 1.25) < 1e-4));

  const xmen = await preset('xmen');
  assert.ok(required(xmen.players?.width) > 60);
  const xPkg = buildDeckDxfPackage(xmen, 'mm');
  assert.ok(xPkg.manifest.deck.width > 60 * 25.4);
  assert.equal(xPkg.manifest.withheld.length, 30);
});

void test('Collision guards withhold overlapping openings, blind mounts, recesses, pockets, out-of-bounds covering pockets, non-convex custom notches, and blind-depth collisions without crashing', async () => {
  const tmnt = await preset('tmnt');
  const s0 = required(tmnt.players?.stations[0]);
  const btns = s0.controls.filter((q) => q.kind === 'button');
  const b1 = required(btns[0]);
  const b2 = required(btns[1]);
  const stick = required(s0.controls.find((q) => q.kind === 'stick'));
  const kB1 = deckControlKey(s0.id, b1.id);
  const kB2 = deckControlKey(s0.id, b2.id);
  const kStick = deckControlKey(s0.id, stick.id);

  // 1. Overlapping through openings -> both withheld + HTML summary & checks reflect conflict
  const overlapOpen = applyDeckMachining(tmnt, {
    controls: { [kB1]: { hole: 2 }, [kB2]: { hole: 2 } },
  });
  const openPkg = buildDeckDxfPackage(overlapOpen, 'in');
  assert.equal(
    openPkg.manifest.exported.filter((e) => e.operationType === 'primary-opening').length,
    0,
  );
  assert.equal(openPkg.manifest.withheld.filter((w) => w.reasonCode === 'conflict').length, 2);
  const openHtml = cabinetMachining(overlapOpen, 'in', 'conflict-rev-1');
  assert.match(openHtml, /0 measured · 0 incomplete · 2 conflict/);
  assert.match(openHtml, /openings overlap or touch/);

  // 2. Blind mount overlapping own opening + sibling blind mount -> withheld from blind DXF
  const blindMountClash = applyDeckMachining(tmnt, {
    controls: {
      [kStick]: {
        hole: 0.945,
        mounts: {
          pattern: 'Bad blind mounts',
          holes: [
            { dx: 0, dy: 0, diameter: 0.2, kind: 'blind', depth: 0.3 },
            { dx: 0.05, dy: 0, diameter: 0.2, kind: 'blind', depth: 0.3 },
          ],
        },
      },
    },
  });
  const bmPkg = buildDeckDxfPackage(blindMountClash, 'in');
  assert.equal(bmPkg.dxfFiles.length, 1, 'Colliding blind mounts emit no blind DXF');
  assert.ok(
    bmPkg.manifest.withheld.some((w) => w.controlId === stick.id && w.reasonCode === 'conflict'),
  );

  // 3. Adjacent overlapping blind recesses -> both withheld from blind DXF
  const recessClash = applyDeckMachining(tmnt, {
    controls: {
      [kB1]: { hole: 1.18, recess: { diameter: 2.2, depth: 0.25, offsetX: 0, offsetY: 0 } },
      [kB2]: { hole: 1.18, recess: { diameter: 2.2, depth: 0.25, offsetX: 0, offsetY: 0 } },
    },
  });
  const rcPkg = buildDeckDxfPackage(recessClash, 'in');
  assert.equal(rcPkg.dxfFiles.length, 1, 'Overlapping recesses emit no blind DXF');
  const rcConflicts = rcPkg.manifest.withheld.filter((w) => w.reasonCode === 'conflict');
  assert.equal(rcConflicts.length, 4);
  assert.equal(rcConflicts.filter((w) => w.operationType === 'blind-recess').length, 2);
  assert.equal(rcConflicts.filter((w) => w.operationType === 'primary-opening').length, 2);

  // 4. Overlapping pockets -> both withheld
  const pocketClash = applyDeckMachining(tmnt, {
    controls: {},
    pockets: [
      {
        id: 'pk-a',
        label: 'Pocket A',
        x: 34,
        y: 2.5,
        width: 3,
        height: 2,
        radius: 0.2,
        depth: 0.2,
      },
      {
        id: 'pk-b',
        label: 'Pocket B',
        x: 35,
        y: 2.5,
        width: 3,
        height: 2,
        radius: 0.2,
        depth: 0.2,
      },
    ],
  });
  const pkPkg = buildDeckDxfPackage(pocketClash, 'in');
  assert.equal(pkPkg.dxfFiles.length, 1);
  assert.equal(
    pkPkg.manifest.withheld.filter((w) => w.controlKind === 'pocket' && w.reasonCode === 'conflict')
      .length,
    2,
  );

  // 5. Pocket partially cutting a measured control AND pocket colliding with a recess -> BOTH pocket & control withheld
  const scene = required(stationScene(tmnt));
  const b1Pos = required(scene.controls.find((item) => item.control.id === b1.id));
  const partialPocket = applyDeckMachining(tmnt, {
    controls: { [kB1]: { hole: 1.18 } },
    pockets: [
      {
        id: 'pk-part',
        label: 'Partial pocket',
        x: b1Pos.x + 1.0,
        y: b1Pos.u,
        width: 2.0,
        height: 2.0,
        radius: 0.1,
        depth: 0.2,
      },
    ],
  });
  const partPkg = buildDeckDxfPackage(partialPocket, 'in');
  assert.equal(partPkg.dxfFiles.length, 1);
  assert.ok(
    partPkg.manifest.withheld.some((w) => w.controlId === b1.id && w.reasonCode === 'conflict'),
  );
  assert.ok(
    partPkg.manifest.withheld.some((w) => w.controlId === 'pk-part' && w.reasonCode === 'conflict'),
  );

  // 6. Withheld out-of-bounds covering pocket cascades to covered control (no stale "Uses pocket ..." in HTML)
  const oobCover = applyDeckMachining(tmnt, {
    controls: { [kB1]: { hole: 1.18 } },
    pockets: [
      {
        id: 'pk-oob',
        label: 'OOB cover',
        x: b1Pos.x,
        y: 0.5,
        width: 4.0,
        height: 14.0,
        radius: 0.1,
        depth: 0.2,
      },
    ],
  });
  const oobPkg = buildDeckDxfPackage(oobCover, 'in');
  assert.equal(oobPkg.dxfFiles.length, 1);
  assert.ok(
    oobPkg.manifest.withheld.some((w) => w.controlId === b1.id && w.reasonCode === 'conflict'),
  );
  const oobHtml = cabinetMachining(oobCover, 'in', 'oob-rev-1');
  assert.doesNotMatch(oobHtml, /Uses pocket OOB cover/);

  // 7. Blind depth separation below DXF precision -> reconcileDeckOperations, cabinetMachining, deckReconciliationSummary & shopPacket never crash
  const closeDepths = applyDeckMachining(tmnt, {
    controls: {
      [kB1]: { hole: 1.18, recess: { diameter: 1.4, depth: 0.25, offsetX: 0, offsetY: 0 } },
      [kB2]: {
        hole: 1.18,
        recess: { diameter: 1.4, depth: 0.25000000000001, offsetX: 0, offsetY: 0 },
      },
    },
  });
  const blockedRec = reconcileDeckOperations(closeDepths, 'in');
  assert.ok(blockedRec.exportBlockedReason?.includes('Blind depth separation'));
  assert.equal(blockedRec.exportedCount, 0);
  // Both measured controls enumerate primary opening + blind recess separately, while unmeasured siblings preserve 'unmeasured'
  assert.equal(blockedRec.withheldCount, blockedRec.controlCount + 2);
  assert.equal(
    blockedRec.rows.filter((r) => r.operationType === 'blind-recess' && r.reasonCode === 'conflict')
      .length,
    2,
  );
  assert.equal(
    blockedRec.rows.filter((r) => r.reasonCode === 'unmeasured').length,
    blockedRec.controlCount - 2,
  );
  const blockedHtml = cabinetMachining(closeDepths, 'in', 'blocked-rev-1');
  assert.match(blockedHtml, /DXF export blocked/);
  assert.match(blockedHtml, /Blind depth separation/);
  // Planned states preserved on package-wide block (2 measured, 0 conflict) and Deck DXF blocker listed once
  assert.match(blockedHtml, /2 measured · 0 incomplete · 0 conflict/);
  const summaryLine = required(deckReconciliationSummary(closeDepths, 'in'));
  assert.match(summaryLine, /Blocked: Blind depth separation/);
  const snap = await cabinetSnapshot(closeDepths);
  const packet = await shopPacket(snap.doc, newWorkshop(snap.doc, snap.digest), 'in', pdf);
  const packetFiles = readArtZip(new Uint8Array(await packet.arrayBuffer()));
  const readFirst = new TextDecoder().decode(required(packetFiles.get('read-first.txt')));
  assert.ok(readFirst.includes('Blind depth separation'));

  // 8. Non-convex custom top outline notch catches pocket whose 4 corners are inside while its edge crosses the notch
  const customCab = structuredClone(await preset('solo-wheel'));
  const cw = required(customCab.players?.width);
  const cd = required(customCab.players?.depth);
  const baseGeom = required(cabinetGeometry(customCab));
  customCab.geometry = {
    ...baseGeom,
    custom: ['top'],
    top: [
      { x: -cw / 2, y: 0 },
      { x: -1, y: 0 },
      { x: -1, y: cd * 0.6 },
      { x: 1, y: cd * 0.6 },
      { x: 1, y: 0 },
      { x: cw / 2, y: 0 },
      { x: cw / 2, y: cd },
      { x: -cw / 2, y: cd },
    ],
  };
  const notched = applyDeckMachining(customCab, {
    controls: {},
    pockets: [
      {
        id: 'pk-notch',
        label: 'Notch cross',
        x: cw / 2,
        y: cd * 0.35,
        width: 8,
        height: 2,
        radius: 0.1,
        depth: 0.2,
      },
    ],
  });
  const notchPkg = buildDeckDxfPackage(notched, 'in');
  assert.equal(notchPkg.dxfFiles.length, 1, 'Pocket crossing concave custom notch is withheld');
  assert.ok(
    notchPkg.manifest.withheld.some(
      (w) => w.controlId === 'pk-notch' && w.reasonCode === 'conflict',
    ),
  );

  // 9. Missing deck dimensions and missing thickness hold cleanly without throwing
  const noDims = structuredClone(tmnt);
  required(noDims.players).width = null;
  const noDimsRec = reconcileDeckOperations(noDims, 'in');
  assert.ok(noDimsRec.exportBlockedReason?.includes('Measure deck width and depth'));
  assert.ok(noDimsRec.rows.every((r) => r.reasonCode === 'missing-deck-dimensions'));

  // 10. XSS / HTML escaping in cabinet label, control label, and pocket label
  const xssCab = structuredClone(tmnt);
  xssCab.label = '<script>alert("cab")</script>';
  required(xssCab.players?.stations[0]?.controls[0]).label = '<img src=x onerror=alert(1)>';
  const xssMach = applyDeckMachining(xssCab, {
    controls: {},
    pockets: [
      {
        id: 'pk-xss',
        label: '<b>Pocket</b>',
        x: 34,
        y: 2.5,
        width: 3,
        height: 2,
        radius: 0.2,
        depth: 0.2,
      },
    ],
  });
  const xssHtml = cabinetMachining(xssMach, 'in', 'xss-rev-1');
  const xssLower = xssHtml.toLowerCase();
  assert.equal(xssLower.includes('<script'), false);
  assert.equal(xssLower.includes('<img src=x'), false);
  assert.equal(xssLower.includes('<b>pocket</b>'), false);
  assert.ok(xssHtml.includes('&lt;script&gt;alert(&quot;cab&quot;)&lt;/script&gt;'));
  assert.ok(xssHtml.includes('&lt;img src=x onerror=alert(1)&gt;'));
});

void test('All six detachable panels across Twin dock, Dock compact 32 and Dock wide 43 still export independently, and blocked design reconciliation keeps recesses & mounts', async () => {
  let totalPanels = 0;
  for (const id of ['dock', 'dock-32', 'dock-43'] as const) {
    const c = await preset(id);
    const targets = machiningTargets(c);
    assert.equal(targets.length, 2, id + ' keeps two independent detachable panels');
    for (const target of targets) {
      totalPanels++;
      const dxfIn = buildDxfPackage(target.design, 'in', { includeOmissionDetails: true });
      const dxfMm = buildDxfPackage(target.design, 'mm', { includeOmissionDetails: true });
      const recIn = reconcileDesignOperations(target.design, 'in');
      const recMm = reconcileDesignOperations(target.design, 'mm');
      assert.equal(dxfIn.schedule.files.length, dxfMm.schedule.files.length);
      assert.equal(recIn.exportedCount, recMm.exportedCount);
      assert.equal(recIn.withheldCount, recMm.withheldCount);
      for (const part of target.design.parts) {
        assert.ok(
          recIn.rows.some((r) => r.controlId === part.id),
          id + ' ' + target.label + ' reconciles ' + part.id,
        );
      }
    }
    const html = cabinetMachining(c, 'mm', 'dock-rev-0001');
    assert.match(html, /DXF &amp; print operation reconciliation/);
    assert.match(html, /CAD origin:/);
    assert.equal(html.match(/<article>/g)?.length, 2);
  }
  assert.equal(totalPanels, 6);

  // Blocked standalone Design reconciliation retains recesses, mounts, openings, and pockets
  const blockedDesign = structuredClone(dxfExample());
  // Force an overlap between the first two parts to block buildDxfPackage
  required(blockedDesign.parts[1]).x = required(blockedDesign.parts[0]).x;
  required(blockedDesign.parts[1]).y = required(blockedDesign.parts[0]).y;
  const blockedRec = reconcileDesignOperations(blockedDesign, 'in');
  assert.ok(blockedRec.exportBlockedReason !== null);
  assert.equal(blockedRec.exportedCount, 0);
  assert.ok(blockedRec.rows.some((r) => r.operationType === 'blind-recess'));
  assert.ok(
    blockedRec.rows.some(
      (r) =>
        r.operationType === 'through-mount' ||
        r.operationType === 'through-slot' ||
        r.operationType === 'blind-mount' ||
        r.operationType === 'blind-slot',
    ),
  );
  assert.ok(blockedRec.rows.some((r) => r.operationType === 'blind-pocket'));
});

void test('Custom top thickness, flattened curve chord guard, unmeasured neighbor collision, shifted datum disclosure, per-op withheld rows, layout report checks, panel blocker, and shopPacket deck DXFs', async () => {
  const tmnt = await preset('tmnt');
  const s0 = required(tmnt.players?.stations[0]);
  const b1 = required(s0.controls.find((q) => q.kind === 'button'));
  const b2 = required(s0.controls.filter((q) => q.kind === 'button')[1]);
  const k1 = deckControlKey(s0.id, b1.id);
  const k2 = deckControlKey(s0.id, b2.id);

  // 1. Custom top geometry.thickness (0.25 in) overrides stale players.thickness (0.75 in)
  const thinCustom = structuredClone(tmnt);
  thinCustom.geometry = {
    ...required(cabinetGeometry(thinCustom)),
    thickness: 0.25,
    custom: ['top'],
  };
  const deepOnThin = applyDeckMachining(thinCustom, {
    controls: {
      [k1]: {
        hole: 1.18,
        recess: { diameter: 1.4, depth: 0.5, offsetX: 0, offsetY: 0 },
        mounts: {
          pattern: 'P',
          holes: [{ kind: 'through', diameter: 0.2, depth: null, dx: 0.9, dy: 0 }],
        },
      },
    },
  });
  const thinPkg = buildDeckDxfPackage(deepOnThin, 'in');
  assert.equal(thinPkg.manifest.deck.thickness, 0.25);
  assert.equal(
    thinPkg.dxfFiles.length,
    1,
    '0.5 in blind recess on 0.25 in custom top must be withheld',
  );
  // Per-operation withheld enumeration preserves primary-opening, blind-recess, and through-mount rows
  const withheldK1 = thinPkg.manifest.withheld.filter((w) => w.controlId === b1.id);
  assert.ok(withheldK1.some((w) => w.operationType === 'primary-opening'));
  assert.ok(withheldK1.some((w) => w.operationType === 'blind-recess'));
  assert.ok(withheldK1.some((w) => w.operationType === 'through-mount'));

  // 2. Shifted/asymmetric custom top discloses nominal datum & custom outline min CAD X/Y offsets
  const shifted = structuredClone(await preset('solo-wheel'));
  const sw = required(shifted.players?.width);
  const sd = required(shifted.players?.depth);
  const sGeom = required(cabinetGeometry(shifted));
  shifted.geometry = {
    ...sGeom,
    custom: ['top'],
    top: [
      { x: -sw / 2 + 1.5, y: 0.5 },
      { x: sw / 2, y: 0.5 },
      { x: sw / 2, y: sd - 0.75 },
      { x: -sw / 2 + 1.5, y: sd - 0.75 },
    ],
  };
  const shiftedPkg = buildDeckDxfPackage(shifted, 'in');
  assert.match(
    shiftedPkg.manifest.origin,
    /nominal deck datum; custom outline min CAD 1\.5 in \/ 0\.75 in/,
  );
  assert.match(
    cabinetMachining(shifted, 'in', 'shift-rev-1'),
    /nominal deck datum; custom outline min CAD/,
  );

  // 3. Flattened outward curve chord catches circular bore placed between chord and analytic curve
  const curved = structuredClone(await preset('solo-wheel'));
  const cw = required(curved.players?.width);
  const cd = required(curved.players?.depth);
  const cGeom = required(cabinetGeometry(curved));
  // Shallow outward Bezier curve along rear edge (y=0) bowing to y = -0.0018 (below 0.002 flattening tolerance -> single chord at y=0!)
  curved.geometry = {
    ...cGeom,
    custom: ['top'],
    top: [
      { x: -cw / 2, y: 0, o: [cw / 3, -0.0024] },
      { x: cw / 2, y: 0, i: [-cw / 3, -0.0024] },
      { x: cw / 2, y: cd },
      { x: -cw / 2, y: cd },
    ],
  };
  const cs0 = required(curved.players?.stations[0]);
  const cBtn = required(cs0.controls.find((q) => q.kind === 'button'));
  cs0.x = cw / 2;
  cs0.up = 0.5;
  cs0.angle = 0;
  cBtn.x = 0;
  cBtn.up = 0;
  // Analytic curve passes through y = -0.0018 (distance 0.5018 -> diam 1.0036 clears analytically),
  // whereas the emitted 0.002-flattened chord runs straight at y = 0 (distance 0.5000 -> diam 1.0015 crosses chord!)
  const chordCab = applyDeckMachining(curved, {
    controls: { [deckControlKey(cs0.id, cBtn.id)]: { hole: 1.0015 } },
  });
  const chordPkg = buildDeckDxfPackage(chordCab, 'in');
  assert.ok(
    chordPkg.manifest.withheld.some((w) => w.controlId === cBtn.id && w.reasonCode === 'conflict'),
    'Circular cut crossing flattened custom-top chord must be withheld',
  );

  // 4. Measured mount overlapping unmeasured neighbor's visible envelope is withheld while neighbor stays unmeasured
  const neighborCab = applyDeckMachining(tmnt, {
    controls: {
      [k1]: {
        hole: 1.18,
        mounts: {
          pattern: 'HitNeighbor',
          holes: [
            {
              kind: 'through',
              diameter: 0.25,
              depth: null,
              dx: required(b2.x) - required(b1.x),
              dy: required(b2.up) - required(b1.up),
            },
          ],
        },
      },
    },
  });
  const nPkg = buildDeckDxfPackage(neighborCab, 'in');
  assert.ok(
    nPkg.manifest.withheld.some((w) => w.controlId === b1.id && w.reasonCode === 'conflict'),
  );
  assert.ok(
    nPkg.manifest.withheld.some((w) => w.controlId === b2.id && w.reasonCode === 'unmeasured'),
  );

  // 5. stationChecks overlapping visible bodies appear in Check before machining even when bores are small
  const tightLayout = structuredClone(tmnt);
  const ts0 = required(tightLayout.players?.stations[0]);
  const tb1 = required(ts0.controls.find((q) => q.kind === 'button'));
  const tb2 = required(ts0.controls.filter((q) => q.kind === 'button')[1]);
  tb2.x = required(tb1.x) + 0.5;
  tb2.up = required(tb1.up);
  const tightMach = applyDeckMachining(tightLayout, {
    controls: { [k1]: { hole: 0.2 }, [k2]: { hole: 0.2 } },
  });
  const tightHtml = cabinetMachining(tightMach, 'in', 'tight-rev-1');
  assert.match(tightHtml, /Layout \(visible envelope\)/);

  // 6. Panel report displays rec.exportBlockedReason on empty 8x8 panel with radius 4 - 1e-9
  const badPanel = structuredClone(defaultDesign());
  badPanel.parts = [];
  badPanel.panel.width = 8;
  badPanel.panel.depth = 8;
  badPanel.panel.radius = 4 - 1e-9;
  const badPanelHtml = await controllerMachining(badPanel, 'Bad Panel', 'in');
  assert.match(badPanelHtml, /DXF export blocked/);
  assert.match(badPanelHtml, /Panel DXF/);

  // 7. shopPacket includes matching deck-dxf/through-in.dxf, blind-01-in.dxf, and operations.json
  const readyCab = applyDeckMachining(tmnt, {
    controls: {
      [k1]: { hole: 1.18, recess: { diameter: 1.4, depth: 0.2, offsetX: 0, offsetY: 0 } },
    },
  });
  const snap = await cabinetSnapshot(readyCab);
  const pkt = await shopPacket(snap.doc, newWorkshop(snap.doc, snap.digest), 'in', pdf);
  const zip = readArtZip(new Uint8Array(await pkt.arrayBuffer()));
  assert.ok(zip.has('deck-dxf-through-in.dxf'), 'shopPacket includes deck-dxf-through-in.dxf');
  assert.ok(zip.has('deck-dxf-blind-01-in.dxf'), 'shopPacket includes deck-dxf-blind-01-in.dxf');
  assert.ok(zip.has('deck-dxf-operations.json'), 'shopPacket includes deck-dxf-operations.json');
  const readFirst = new TextDecoder().decode(required(zip.get('read-first.txt')));
  assert.ok(readFirst.includes('deck-dxf-through-in.dxf'));
});
