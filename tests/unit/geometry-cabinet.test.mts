import { template as operation } from '../../.build/editor/editor/construction-model.mjs';
import { inspectPanel } from '../../.build/editor/editor/construction-geometry.mjs';
import { reviewKey } from '../../.build/editor/editor/equipment-model.mjs';
import { reviewRevision } from '../../.build/editor/editor/review-model.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  emptyArtwork,
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { buildArtArchive, openArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { emptyBudget } from '../../.build/editor/editor/cost-model.mjs';
import { componentRevisions } from '../../.build/editor/editor/build-revisions.mjs';
import {
  cabinetCodec,
  cabinetVersion,
  validateCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import {
  cabinetGeometry,
  geometryChange,
  seedGeometry,
} from '../../.build/editor/editor/cabinet-geometry.mjs';
import { CabinetHistory } from '../../.build/editor/editor/cabinet-history.mjs';
import { Geo, cutCorner } from '../../.build/editor/editor/outline-math.mjs';
import { cabinetPlan, cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { template } from '../../.build/editor/editor/ready-templates-model.mjs';
import { stockSchedule } from '../../.build/editor/editor/construction-stock.mjs';
import { newWorkshop, readWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';

const example = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));
const project = (cabinet: Cabinet): ArtProject => ({
  version: 1,
  artwork: emptyArtwork(),
  design: defaultDesign(),
  budget: emptyBudget(),
  cabinet,
});
const revise = (c: Cabinet) => {
  const g = structuredClone(required(cabinetGeometry(c)));
  g.side = Geo.split(g.side, g.side.length - 1);
  required(g.side.at(-1)).x -= 1;
  g.top = [
    { x: -22, y: 0 },
    { x: 22, y: 0 },
    { x: 22, y: 11 },
    { x: 20, y: 13 },
    { x: -22, y: 13 },
  ];
  g.box = [
    { x: -18, y: 0 },
    { x: 18, y: 0 },
    { x: 20, y: 11 },
    { x: -17, y: 12 },
  ];
  return geometryChange(c, g);
};
void test('51 catalog entries have independent editable sides, boxes and tops, recoverable history, blank dimensions and reopenable cabinet files', async () => {
  const ids = new Set<string>();
  for (const l of legends) {
    const c = await buildLegend(l);
    ids.add(l.id);
    assert.equal(c.schemaVersion, 13, l.id);
    assert.deepEqual(c.geometry?.custom, []);
    const before = await cabinetCodec.serialize(c);
    const changed = revise(c),
      g = required(changed.geometry);
    assert.deepEqual(g.custom, ['side', 'box', 'top']);
    const history = new CabinetHistory();
    history.record(c);
    history.record(changed, 'Change all outlines');
    history.index--;
    assert.equal(
      await cabinetCodec.serialize(required(history.entries[history.index]).doc),
      before,
    );
    assert.ok(history.canRedo);
    history.index++;
    const loaded = await cabinetCodec.parse(
      await cabinetCodec.serialize(required(history.entries[history.index]).doc),
    );
    assert.deepEqual(loaded.geometry, g, l.id);
    assert.deepEqual(loaded.shell, c.shell);
    assert.deepEqual(loaded.players, c.players);
    assert.deepEqual(loaded.mount?.source, c.mount?.source);
    const stock = stockSchedule(loaded);
    assert.equal(stock.filter((r) => r.outline === 'side').length, 2);
    assert.equal(stock[0]?.width, Geo.bounds(g.side).w, l.id);
    assert.equal(stock.find((r) => r.outline === 'top')?.width, 44);
    assert.equal(stock.find((r) => r.outline === 'box')?.width, 38);
    assert.equal(
      stock.filter((r) => r.key === 'deck').length,
      c.mount || c.players?.mode === 'removable' ? 3 : 2,
    );
    assert.equal(await cabinetCodec.serialize(c), before);
  }
  assert.equal(ids.size, 51);
});
void test('published v11 and v12 documents remain unchanged until edited and malformed v13 data is rejected', async () => {
  for (const id of ['mk2', 'wall-slim']) {
    const legacy = structuredClone(await example(id));
    delete legacy.geometry;
    legacy.schemaVersion = cabinetVersion(legacy);
    assert.equal(legacy.schemaVersion, id === 'mk2' ? 11 : 12);
    const old = await validateCabinet(legacy);
    assert.equal(old.geometry, undefined);
    const c = revise(old);
    const g = required(c.geometry);
    for (const geometry of [
      { ...g, custom: ['side', 'side'] },
      { ...g, top: [] },
      {
        ...g,
        box: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
          { x: 1, y: 0 },
        ],
      },
      { ...g, thickness: g.height + 1 },
      { ...g, side: [...g.side, { x: 0, y: 1, js: '?' }] },
    ])
      await assert.rejects(validateCabinet({ ...c, geometry }));
    assert.deepEqual(await validateCabinet(c), c);
  }
});
void test('geometry alters the cabinet revision, survives a portable project, and rejects obsolete workshop records', async () => {
  const initial = await example('dock-32'),
    c = revise(initial),
    p = project(c);
  const zip = await buildArtArchive(p, references(p), new ArtSources());
  const result = await openArtArchive(zip, validateProject, references, new ArtSources());
  assert.deepEqual(result.cabinet?.geometry, c.geometry);
  const hash = async (q: ArtProject) =>
    (await componentRevisions(q)).find((r) => r.id === 'cabinet')?.digest;
  assert.notEqual(await hash(project(initial)), await hash(result));
  const { digest } = await cabinetSnapshot(initial);
  const { digest: latest } = await cabinetSnapshot(c);
  assert.throws(() => readWorkshop(JSON.stringify(newWorkshop(initial, digest)), c, latest));
  const plan = await cabinetPlan(c, 'mm');
  for (const path of ['top', 'box', 'side'])
    assert.ok(plan.includes('data-outline="' + path + '"'));
  assert.match(plan, /1117.6 mm/);
});
void test('curves and controller overhang survive stock, workshop drawings and changes to named dimensions', async () => {
  const initial = await example('mk2');
  assert.equal(initial.shell.width, 32);
  const draft = revise(initial),
    g = structuredClone(required(draft.geometry));
  g.side = cutCorner(g.side, 0, 'round', 0.25);
  const c = geometryChange(initial, g);
  const top = template(c, 'deck');
  assert.equal(top.width, 44);
  const left = template(c, 'left');
  assert.ok(required(left.traces[0]).points.length > g.side.length);
  assert.ok(left.issues.some((s) => s.includes('Edited outline')));
  assert.ok((await cabinetPlan(c, 'in')).includes(Geo.path(g.side)));
  const resized = seedGeometry({ ...c, shell: { ...c.shell, width: 36 } });
  assert.deepEqual(resized.geometry, g);
  assert.deepEqual(resized.players, initial.players);
});
void test('branching cabinet history preserves earlier entries and only discards redo on a new change', async () => {
  const h = new CabinetHistory();
  const c = await example('modern-32');
  for (let i = 0; i < 80; i++) h.record({ ...c, label: String(i) });
  assert.equal(h.entries.length, 61);
  h.index = 4;
  assert.ok(h.canUndo && h.canRedo);
  h.record(revise(c), 'Restore top');
  assert.equal(h.index, 5);
  assert.equal(h.entries.length, 6);
  assert.equal(h.canRedo, false);
  h.clear();
  assert.equal(h.canUndo || h.canRedo, false);
});

void test('invalid generated coordinates cannot replace a reopenable cabinet', async () => {
  const c = await example('mk2');
  const before = await cabinetCodec.serialize(c);
  assert.throws(
    () => seedGeometry({ ...c, shell: { ...c.shell, run: 997 } }),
    /Cabinet outline.*1000/,
  );
  assert.equal(await cabinetCodec.serialize(c), before);
});

void test('integrated slab uses blank-local cuts exactly once while supports keep their cabinet datums', async () => {
  const c = revise(await example('mk2'));
  const ops = [
    { ...operation('deck', 'rabbet'), direction: 'right' as const },
    { ...operation('deck', 'rabbet'), direction: 'left' as const },
    operation('deck', 'groove'),
  ];
  const check = inspectPanel({ ...c, construction: { stock: {}, operations: ops } }, 'deck');
  assert.deepEqual(
    check.features.slice(0, 3).map((f) => f.marks[0]?.x),
    [43.25, 0, 1],
  );
  assert.match(check.origin, /bounding blank/);
  const side = inspectPanel(
    { ...c, rails: [{ y: 6, z: 4, depth: 2, height: 2, label: 'Rail' }] },
    'left',
  );
  assert.equal(side.features.find((r) => r.label.includes('Rail'))?.marks[0]?.x, 7);
});
void test('custom outlines retire cabinet and equipment evidence, restoring the original shape restores the keys', async () => {
  for (const id of ['mk2', 'dock-32', 'opposed']) {
    const c = await example(id),
      changed = revise(c);
    const old = { ...c };
    delete old.geometry;
    for (const digest of [reviewKey, reviewRevision]) {
      assert.equal(await digest(old), await digest(c));
      assert.notEqual(await digest(changed), await digest(c));
      assert.equal(await digest(geometryChange(changed, required(c.geometry))), await digest(c));
    }
  }
});
