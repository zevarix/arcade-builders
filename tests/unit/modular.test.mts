import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import {
  current,
  reference,
  serializeMeasuredEnclosure,
  parseEnclosureFile,
  validateMeasuredEnclosure,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import { deriveEnclosureGeometry } from '../../.build/editor/editor/enclosure-geometry.mjs';
import { analyzeInstalledGeometry } from '../../.build/editor/editor/enclosure-installed.mjs';
import { addModularPost, modularCopy } from '../../.build/editor/editor/modular-copy.mjs';
import { modularMaterials } from '../../.build/editor/editor/modular-model.mjs';

async function original() {
  return current(
    await createEnclosure(
      {
        id: 'modular-study',
        label: 'Existing instance',
        datumLabel: 'My datum',
        mountingMode: 'dockable',
        accessStrategy: 'unknown',
        body: { kind: 'unknown' },
        pose: null,
      },
      defaultDesign(),
    ),
  );
}

void test('modular assembly datums, grids and connector bounds come from three distinct plate sets', async () => {
  const source = await original();
  for (const [key, width, depth, height, axes, portX, portWidth] of [
    ['osm', 400, 185, 45, [13, 172.5, 227.5, 387], 200, 23.7],
    ['mini', 250, 185, 45, [13, 237], 125.012, 24.05],
    ['slim', 340, 160, 26, [10, 160, 180, 330], 134, 9.5],
  ] as const) {
    const copy = await modularCopy(source, key);
    assert.equal(copy.id, source.id);
    assert.equal(copy.mountingMode, 'dockable');
    assert.equal(copy.body.kind, 'rectangular');
    assert.equal(copy.body.width, width / 25.4);
    assert.equal(copy.body.depth, depth / 25.4);
    assert.equal(copy.body.usableInterior, null);
    assert.equal(copy.body.wallThickness, null);
    assert.equal(copy.body.baseThickness, 5 / 25.4);
    assert.equal(copy.source.design.panel.thickness, 5 / 25.4);
    assert.ok(copy.pose && Math.abs(copy.pose.zRear * 25.4 - height) < 1e-9);
    assert.deepEqual(copy.source.design.parts, source.source.design.parts);
    const plan = copy.measurements.installation;
    assert.ok(plan);
    const report = analyzeInstalledGeometry(reference(copy), plan);
    assert.equal(report.qualification, 'not-qualified');
    assert.equal(report.allowance, null);
    assert.ok(report.pairs.every((p) => p.status === 'unknown'));
    const axesXY = plan.volumes
      .filter((v) => v.role === 'fixed-obstruction')
      .map((v) => {
        assert.equal(v.state, 'measured');
        const g = v.geometry;
        return [g.x + g.width / 2, g.y + g.depth / 2].map((n) => Number((n * 25.4).toFixed(2)));
      });
    assert.deepEqual(
      axesXY,
      [key === 'slim' ? 10 : 13, key === 'slim' ? 150 : 172].flatMap((y) =>
        axes.map((x) => [x, y]),
      ),
    );
    const port = plan.volumes.find((v) => v.role === 'connector-access');
    assert.ok(port?.state === 'measured');
    assert.equal(port.geometry.width, portWidth / 25.4);
    assert.ok(Math.abs((port.geometry.x + port.geometry.width / 2) * 25.4 - portX) < 1e-9);
    assert.deepEqual(
      modularMaterials(copy).map((r) => r.quantity),
      [axes.length * 2, axes.length * 4],
    );
    assert.deepEqual(await parseEnclosureFile(await serializeMeasuredEnclosure(copy)), copy);
  }
  assert.deepEqual(source.source.design, defaultDesign());
  assert.equal(source.measurements.installation, null);
});

void test('custom panel overhang, relocated connector and removed post affect only the edited instance', async () => {
  const source = await original();
  const sibling = await modularCopy(source, 'mini');
  const edited = await modularCopy(sibling, 'mini', { width: 14, depth: 8, thickness: 0.5 });
  assert.equal(deriveEnclosureGeometry(reference(edited)).checks.footprint.status, 'conflict');
  const plan = edited.measurements.installation;
  assert.ok(plan);
  const moved = await validateMeasuredEnclosure({
    ...edited,
    measurements: {
      ...edited.measurements,
      installation: {
        ...plan,
        volumes: plan.volumes
          .filter((v) => v.id !== 'osm-mini-post-4')
          .map((v) =>
            v.role === 'connector-access' && v.state === 'measured'
              ? { ...v, geometry: { ...v.geometry, x: 0.1, y: 0.45 } }
              : v,
          ),
      },
    },
  });
  const saved = await parseEnclosureFile(await serializeMeasuredEnclosure(moved));
  assert.equal(saved.schemaVersion, 2);
  assert.equal(saved.source.design.panel.width, 14);
  assert.equal(saved.source.design.panel.thickness, 0.5);
  const checks = analyzeInstalledGeometry(reference(saved), saved.measurements.installation);
  assert.ok(
    checks.pairs.some(
      (p) =>
        p.status === 'conflict' &&
        p.firstId === 'osm-mini-port' &&
        p.secondId === 'osm-mini-post-1',
    ),
  );
  assert.deepEqual(
    modularMaterials(saved).map((r) => r.quantity),
    [3, 6],
  );
  assert.deepEqual(
    modularMaterials(sibling).map((r) => r.quantity),
    [4, 8],
  );
  assert.equal(sibling.source.design.panel.width, 250 / 25.4);
  assert.equal(source.source.design.panel.width, 18);
  const bare = await modularCopy(saved, 'slim', source.source.design.panel, false);
  assert.equal(bare.source.sha256, source.source.sha256);
  assert.equal(bare.measurements.installation, null);
  assert.deepEqual(modularMaterials(bare), []);
  const first = await addModularPost(bare);
  const second = await addModularPost(first.next);
  assert.notEqual(first.id, second.id);
  assert.equal(first.next.measurements.installation?.volumes[0]?.state, 'unknown');
  assert.deepEqual(
    modularMaterials(second.next).map((row) => row.quantity),
    [2, 4],
  );
  assert.deepEqual(
    await parseEnclosureFile(await serializeMeasuredEnclosure(second.next)),
    second.next,
  );
  assert.equal(bare.measurements.installation, null);
  await assert.rejects(addModularPost(source), /modular case/);
  await assert.rejects(
    modularCopy(saved, 'osm', { width: 1, depth: 8, thickness: 0.5 }),
    /panel width/,
  );
});
