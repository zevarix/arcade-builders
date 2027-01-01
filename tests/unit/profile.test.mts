import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cabinetCodec,
  inspectShell,
  newCabinet,
  spansAt,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { followFront, reshape, squareFront } from '../../.build/editor/editor/form-points.mjs';
import { matchLedge } from '../../.build/editor/editor/mount-fit.mjs';
import { blankTrim } from '../../.build/editor/editor/trim-model.mjs';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import { accessoryGeometry } from '../../.build/editor/editor/accessory-geometry.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { artFaces } from '../../.build/editor/editor/art-masks.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { emptyArtwork } from '../../.build/editor/editor/art-model.mjs';
import { required } from '../tooling-helpers.mts';

void test('recess the coin door behind the 28 inch player edge without disturbing the controller', async () => {
  const base = await newCabinet(true);
  const before = { ...base, shell: { ...base.shell, base: 18.8157 } };
  const coin = examplePart(before, 'coin');
  assert.notEqual(required(accessoryGeometry(before, coin)).tilt, 0);
  const c = squareFront(before);
  const plan = await cabinetCodec.parse(await cabinetCodec.serialize(c));
  const { anchors, profile, pitch } = inspectShell(plan.shell);
  assert.deepEqual(anchors, inspectShell(before.shell).profile);
  assert.equal(pitch, inspectShell(before.shell).pitch);
  assert.deepEqual(spansAt(profile, 20), [[0, 18.8157]]);
  assert.deepEqual(spansAt(profile, 32), [[0, 28]]);
  const g = required(accessoryGeometry(plan, coin));
  assert.ok(Math.abs(g.tilt) < 1e-6);
  assert.equal(g.span, 30.5);
  assert.ok(g.footprint.length && g.footprint.every((p) => p.y === required(g.footprint[0]).y));
  const design = defaultDesign();
  assert.equal(artFaces(design, plan).find((f) => f.id === 'front')?.height, 30.5);
  const rows = costItems({ version: 1, artwork: emptyArtwork(), design, cabinet: plan }, 'cabinet');
  assert.deepEqual(
    rows
      .filter((r) => r.id.startsWith('stock:return-'))
      .map((r) => Number(((r.quantity ?? 0) * 144).toFixed(5))),
    [339.8191, 148],
  );
  const match = followFront(plan.shell, matchLedge(plan.shell, 15, required(pitch)));
  assert.equal(match.returns?.[1]?.y, required(match.rearY) + required(match.run));
  assert.ok(Math.abs(required(inspectShell(match).length) - 15) < 1e-9);
  const resized = followFront(plan.shell, { ...plan.shell, base: 20, run: 13 });
  assert.deepEqual(resized.returns, [
    { y: 20, z: 30.5 },
    { y: 29, z: 30.5 },
  ]);
  const changed = reshape(
    plan,
    [
      { y: 19, z: 30 },
      { y: 28, z: 31 },
    ],
    0,
  );
  assert.equal(followFront(changed.shell, { ...changed.shell, base: 20 }).returns?.[0]?.y, 19);
  const plain = reshape(plan, [], 0);
  assert.equal(await cabinetCodec.serialize(plain), await cabinetCodec.serialize(before));
});
void test('reject crossing, coincident, unordered or excessive front grips and old-format injection', async () => {
  const c = await newCabinet(true);
  await assert.rejects(
    cabinetCodec.parse(
      JSON.stringify({ ...c, schemaVersion: 6, trim: [blankTrim('left:return-12')] }),
    ),
    /missing front point/,
  );
  const pt = { y: 22, z: 16 };
  for (const returns of [
    [pt, pt],
    [{ y: 24, z: 18 }, pt],
    [{ y: 0, z: 5 }],
    Array.from({ length: 13 }, (_, i) => ({ y: 22, z: i + 1 })),
    [],
    [null],
    [{ ...pt, free: true }],
    [{ ...pt, z: 36 }],
  ]) {
    await assert.rejects(
      cabinetCodec.parse(
        JSON.stringify({ ...c, schemaVersion: 7, shell: { ...c.shell, returns } }),
      ),
    );
  }
  await assert.rejects(
    cabinetCodec.parse(JSON.stringify({ ...c, shell: { ...c.shell, returns: [pt] } })),
  );
});
