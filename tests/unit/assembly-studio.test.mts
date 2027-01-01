import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import { assemblyStock } from '../../.build/editor/editor/assembly-stock.mjs';
import { catalog, procurement } from '../../.build/editor/editor/build-parts.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { newFabrication } from '../../.build/editor/editor/ready-fabrication-model.mjs';
import { linkWorkshop, useWorkshop } from '../../.build/editor/editor/ready-storage.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { assemblyAudit } from '../../scripts/assembly-audit.mts';
import { required } from '../tooling-helpers.mts';

void test('Assembly Studio matches all 51 cabinets, six cases, wiring and current purchasing', async () => {
  const report = await readFile('docs/ASSEMBLY-STUDIO.md', 'utf8');
  assert.equal(await assemblyAudit(), report.replaceAll('\r\n', '\n'));
});

void test('A private workshop supersedes nominal quantities only on the matching cabinet revision', async () => {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
  );
  const project: ArtProject = {
    version: 1,
    design: defaultDesign(),
    artwork: emptyArtwork(),
    cabinet: doc,
  };
  const record = newWorkshop(doc, digest);
  record.fabrication = newFabrication(doc);
  required(record.fabrication.cases[1]).top = {
    material: 'Maple',
    thickness: 0.75,
    source: 'P2 offcut',
  };
  const before = structuredClone(record);
  useWorkshop(record);
  try {
    const workshop = required(await linkWorkshop(doc));
    const model = required(await assemblyStock(project, doc, digest, 'mm', catalog(project).parts));
    assert.equal(model.revision, workshop.revision);
    assert.deepEqual(model.purchases, procurement({ ...project, workshop }));
    assert.equal(model.purchases.rows.filter((r) => r.line.id === 'shop:case:C2-T').length, 1);
    assert.deepEqual(
      model.list.filter((r) => r.detail.includes('P2 offcut')).map((r) => r.code),
      ['M3'],
    );
    assert.ok(
      model.list.filter((r) => r.id.startsWith('C1-')).every((r) => !r.detail.includes('Maple')),
    );
    assert.ok(
      model.list
        .filter((r) => r.id === 'P07' || r.id === 'P08')
        .every((r) => r.status.includes('Held')),
    );
    const changed = await cabinetSnapshot({ ...doc, label: 'Revised cabinet' });
    const updated = { ...project, cabinet: changed.doc };
    const fresh = required(
      await assemblyStock(updated, changed.doc, changed.digest, 'in', catalog(updated).parts),
    );
    assert.equal(fresh.revision, undefined);
    assert.deepEqual(fresh.purchases, procurement(updated));
    assert.doesNotMatch(JSON.stringify(fresh), /P2 offcut/);
    assert.deepEqual(record, before);
    record.parts = [];
    assert.equal(await assemblyStock(project, doc, digest, 'in', catalog(project).parts), null);
  } finally {
    useWorkshop();
  }
});
