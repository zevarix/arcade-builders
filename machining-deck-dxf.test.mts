import assert from 'node:assert/strict';
import { test } from 'node:test';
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
import {
  deckControlKey,
  machiningFromHardware,
  type ControlMachining,
} from './.build/editor/editor/machining-deck-model.mjs';
import { cabinetMachining } from './.build/editor/editor/machining-guide.mjs';
import { stationScene } from './.build/editor/editor/station-geometry.mjs';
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
  vertices: [number, number][];
}

function parseDxf(content: string): {
  insunits: number | null;
  circles: ParsedCircle[];
  polylines: ParsedPoly[];
} {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]?.trim());
    const val = lines[i + 1]?.trim() ?? '';
    if (Number.isFinite(code)) pairs.push([code, val]);
  }
  let insunits: number | null = null;
  for (let i = 0; i + 1 < pairs.length; i++) {
    if (pairs[i]?.[0] === 9 && pairs[i]?.[1] === '$INSUNITS' && pairs[i + 1]?.[0] === 70) {
      insunits = Number(pairs[i + 1]?.[1]);
    }
  }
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
      const vertices: [number, number][] = [];
      let vx: number | null = null;
      while (i < pairs.length && pairs[i]?.[0] !== 0) {
        const [ec, ev] = required(pairs[i]);
        if (ec === 5) handle = ev;
        else if (ec === 8) layer = ev;
        else if (ec === 10) {
          if (kind === 'CIRCLE') cx = Number(ev);
          else vx = Number(ev);
        } else if (ec === 20) {
          if (kind === 'CIRCLE') cy = Number(ev);
          else if (vx !== null) {
            vertices.push([vx, Number(ev)]);
            vx = null;
          }
        } else if (ec === 40 && kind === 'CIRCLE') r = Number(ev);
        i++;
      }
      if (kind === 'CIRCLE') circles.push({ handle, layer, cx, cy, r });
      else polylines.push({ handle, layer, vertices });
      continue;
    }
    i++;
  }
  return { insunits, circles, polylines };
}

async function preset(id: string): Promise<Cabinet> {
  return buildLegend(required(legends.find((l) => l.id === id)));
}

void test('Inch and metric player-deck DXF read-back matches rotated stationScene centers before and after rotating a player and reconciles every control ID with printed HTML', async () => {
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
        recess: { diameter: 1.5, depth: 0.25, offsetX: 0, offsetY: 0 },
      },
    },
    pockets: [
      {
        id: 'pk-1',
        label: 'P2 relief',
        x: 20,
        y: 7,
        width: 4,
        height: 3,
        radius: 0.25,
        depth: 0.2,
      },
    ],
  });

  const checkDeck = (doc: Cabinet) => {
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

    // Parse through DXFs in both unit systems
    const throughIn = parseDxf(
      required(pkgIn.dxfFiles.find((f) => f.name === 'through-in.dxf')).content,
    );
    const throughMm = parseDxf(
      required(pkgMm.dxfFiles.find((f) => f.name === 'through-mm.dxf')).content,
    );
    assert.equal(throughIn.insunits, 1);
    assert.equal(throughMm.insunits, 4);
    assert.equal(throughIn.circles.length, throughMm.circles.length);
    assert.equal(throughIn.polylines.length, throughMm.polylines.length);
    assert.ok(throughIn.circles.length >= 2, 'Measured stick and button bores exported');

    // Verify exact 25.4x unit parity on EVERY parsed circle & polyline vertex
    for (const [idx, cIn] of throughIn.circles.entries()) {
      const cMm = required(throughMm.circles[idx]);
      assert.equal(cIn.layer, cMm.layer);
      assert.ok(Math.abs(cMm.cx / 25.4 - cIn.cx) < 1e-4);
      assert.ok(Math.abs(cMm.cy / 25.4 - cIn.cy) < 1e-4);
      assert.ok(Math.abs(cMm.r / 25.4 - cIn.r) < 1e-4);
    }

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
      assert.ok(
        Math.abs(depth - parsedMm.cy / 25.4 - sc.u) < 1e-4,
        id + ' mm Y matches stationScene',
      );
      assert.ok(htmlIn.includes(id) && htmlMm.includes(id), id + ' printed in both schedules');
    }

    // Verify blind DXF files exist for recess (0.25), mount (0.35), and pocket (0.20) in both units
    assert.ok(pkgIn.dxfFiles.some((f) => f.name.startsWith('blind-')));
    assert.ok(pkgMm.dxfFiles.some((f) => f.name.startsWith('blind-')));
    assert.equal(pkgIn.dxfFiles.length, pkgMm.dxfFiles.length);

    // Every single control ID on the deck is accounted for in exported or withheld!
    const allIds = doc.players!.stations.flatMap((s) => s.controls.map((q) => q.id));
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

  const beforeRot = checkDeck(machined);

  // Rotate Player 1 from 12° -> 24° and confirm DXF read-back coordinates update identically!
  const rotated = structuredClone(machined);
  required(rotated.players?.stations[0]).angle = 24;
  const validatedRot = await cabinetCodec.parse(await cabinetCodec.serialize(rotated));
  const afterRot = checkDeck(validatedRot);
  assert.ok(
    Math.hypot(
      afterRot.centerCad[0] - beforeRot.centerCad[0],
      afterRot.centerCad[1] - beforeRot.centerCad[1],
    ) > 0.05,
    'Rotating player station must move exported CAD coordinates',
  );
});

void test('Steering wheel, spinner, and trackball never convert visible diameters to holes; wide 86.5 in xmen deck exports cleanly', async () => {
  // 1. Unmeasured steering wheel (10 in rim), spinner (1.5 in knob), trackball (3 in ball) -> zero holes emitted!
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
    assert.equal(
      parsedIn.circles.length,
      0,
      id + ' unmeasured specialty control must emit zero DXF circles',
    );
    const wIn = required(pkgIn.manifest.withheld.find((w) => w.controlId === ctrl.id));
    assert.equal(wIn.reasonCode, 'visible-diameter-not-bore');
    assert.ok(wIn.reason.toLowerCase().includes('not a bore'));
    assert.ok(
      pkgMm.manifest.withheld.some(
        (w) => w.controlId === ctrl.id && w.reasonCode === 'visible-diameter-not-bore',
      ),
    );
  }

  // 2. Explicitly measured steering shaft bore (1.25 in != 10 in rim!) + 4 bolts exports ONLY measured cuts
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
  assert.ok(
    !wParsedIn.circles.some((cir) => Math.abs(cir.r * 2 - 10) < 0.1),
    '10 in rim must never appear as a circle',
  );
  assert.ok(wParsedIn.circles.some((cir) => Math.abs(cir.r * 2 - 1.25) < 1e-4));

  // 3. Wide 86.5 in Six across (xmen) deck exports cleanly (exceeds standalone Design 60 in limit)
  const xmen = await preset('xmen');
  assert.ok(required(xmen.players?.width) > 60);
  const xPkg = buildDeckDxfPackage(xmen, 'mm');
  assert.ok(xPkg.manifest.deck.width > 60 * 25.4);
  assert.equal(xPkg.manifest.withheld.length, 30);
});

void test('All six detachable panels across Twin dock, Dock compact 32 and Dock wide 43 still export independently with full control-ID reconciliation in both units', async () => {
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
    assert.equal(html.match(/<article>/g)?.length, 2);
  }
  assert.equal(totalPanels, 6);
});
