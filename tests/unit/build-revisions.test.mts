import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign, normalizeDesign, type Design } from '../../.build/editor/model.mjs';
import { artFaces } from '../../.build/editor/editor/art-masks.mjs';
import {
  emptyArtwork,
  newLayer,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { previewRevision } from '../../.build/editor/editor/build-impact.mjs';
import {
  componentRevisions,
  revisionTargets,
} from '../../.build/editor/editor/build-revisions.mjs';
import {
  newCabinet,
  validateCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { emptyBudget } from '../../.build/editor/editor/cost-model.mjs';
import { current } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { newLink, wirePanels } from '../../.build/editor/editor/wire-model.mjs';
import { required } from '../tooling-helpers.mts';

function relabel(d: Design) {
  const design = structuredClone(d);
  required(design.parts[0]).label = 'Revised lever';
  return normalizeDesign(design);
}
const project = (cabinet: Cabinet): ArtProject => ({
  version: 1,
  artwork: emptyArtwork(),
  design: defaultDesign(),
  budget: emptyBudget(),
  cabinet,
});
const example = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));
function mount(c: Cabinet) {
  const m = required(c.mount);
  const dock = m.source;
  assert.equal(dock.kind, 'arcade-builders-dock');
  return { m, dock, first: required(dock.slots[0]), second: required(dock.slots[1]) };
}

void test('Snapshot comparison reports linked dependents, preserves original for rollback and stops stale application', async () => {
  const design = defaultDesign(),
    cabinet = await newCabinet(true, design);
  const p = project(cabinet);
  p.design = relabel(design);
  const wire = required(
    wirePanels(p).find((panel) => panel.id.startsWith('snapshot:'))?.targets[0],
  );
  p.wiring = { boards: [], links: [newLink(wire)] };
  p.artwork.layers.push(newLayer('color', artFaces(p.design, cabinet)));
  const original = structuredClone(p);
  const preview = await previewRevision(p, 'snapshot', JSON.stringify(p.design));
  assert.ok(preview.changed);
  assert.equal(preview.installed.digest, cabinet.source?.sha256);
  assert.equal(
    preview.replacement.digest,
    (await componentRevisions(p)).find((r) => r.id === 'controller')?.digest,
  );
  const summary = preview.notes.join(' ');
  assert.match(summary, /Revised lever/);
  assert.match(summary, /Recheck 1 linked/);
  assert.match(summary, /Artwork .*Budget/);
  assert.deepEqual(p, original);
  const next = await preview.apply(p);
  assert.deepEqual(next.design, p.design);
  assert.deepEqual(next.cabinet?.source?.design, next.design);
  assert.deepEqual(next.artwork, p.artwork);
  assert.deepEqual(next.wiring, p.wiring);
  assert.deepEqual(next.budget, p.budget);
  assert.deepEqual(p, original);
  const revision = await previewRevision(next, 'snapshot', JSON.stringify(next.design));
  assert.equal(revision.changed, false);
  await assert.rejects(revision.apply(next), /already installed/);
  required(p.wiring.links[0]).tag = 'New tag';
  await assert.rejects(preview.apply(p), /changed/);
});

void test('Dock slots with repeated control IDs keep independent source pins, wire IDs and unaffected plans', async () => {
  const c = await example('dock-43');
  const { m, dock, first, second } = mount(c);
  const p = project(c);
  assert.deepEqual(
    revisionTargets(p).map((t) => t.id),
    [
      'controller',
      'cabinet',
      'dock',
      'slot:' + first.id,
      'player:' + first.id,
      'slot:' + second.id,
      'player:' + second.id,
    ],
  );
  const ids = (q: ArtProject) => wirePanels(q).flatMap((panel) => panel.targets.map((t) => t.id));
  const source = sourceOf(dock, second);
  const preview = await previewRevision(
    p,
    'player:' + second.id,
    JSON.stringify(relabel(source.source.design)),
  );
  const next = await preview.apply(p);
  const revised = mount(required(next.cabinet));
  assert.equal(preview.installed.digest, source.source.sha256);
  assert.deepEqual(revised.first, first);
  assert.deepEqual(revised.m.slots[0], m.slots[0]);
  assert.equal(revised.second.id, second.id);
  assert.deepEqual(revised.second.at, second.at);
  assert.notEqual(revised.second.digest, second.digest);
  assert.equal(revised.second.path, null);
  assert.notEqual(revised.m.digest, m.digest);
  assert.deepEqual(ids(next), ids(p));
  const manifest = await componentRevisions(await validateProject(next));
  assert.equal(manifest.find((r) => r.id === 'slot:' + second.id)?.digest, revised.second.digest);
  assert.equal(manifest.find((r) => r.id === 'dock')?.digest, revised.m.digest);
  const corrupt = structuredClone(revised.dock);
  required(corrupt.slots[0]).digest = second.digest;
  await assert.rejects(previewRevision(p, 'dock', JSON.stringify(corrupt)));
  await assert.rejects(previewRevision(p, 'slot:' + first.id, JSON.stringify(source)), /identity/);
  const caseEdit = await previewRevision(
    p,
    'slot:' + second.id,
    JSON.stringify({ ...source, label: 'New case' }),
  );
  const afterCase = mount(required((await caseEdit.apply(p)).cabinet));
  assert.equal(sourceOf(afterCase.dock, afterCase.second).label, 'New case');
  assert.deepEqual(afterCase.first, first);
});

void test('A reordered dock maps retained plans by slot identity and declines unrelated sources', async () => {
  const c = await example('dock-32');
  const { m, dock } = mount(c);
  const p = project({
    ...c,
    mount: { ...m, slots: m.slots.map((s, i) => ({ ...s, distance: i + 1 })) },
  });
  const update = await previewRevision(
    p,
    'dock',
    JSON.stringify({ ...dock, slots: [...dock.slots].reverse() }),
  );
  const revised = mount(required((await update.apply(p)).cabinet));
  assert.deepEqual(
    revised.m.slots.map((s) => s.distance),
    [2, 1],
  );
  await assert.rejects(
    previewRevision(p, 'dock', JSON.stringify({ ...dock, id: 'other' })),
    /identity/,
  );
});

void test('Station proposals accept only the matching player and preserve unrelated changes to the shell', async () => {
  const c = await example('opposed');
  const p = project(c);
  const edit = structuredClone(c);
  edit.label = 'Unrelated shell change';
  const target = required(edit.players?.stations[1]);
  target.label = 'New seat';
  const change = await previewRevision(p, 'station:' + target.id, JSON.stringify(edit));
  const next = required((await change.apply(p)).cabinet);
  assert.equal(next.label, c.label);
  assert.deepEqual(next.players?.stations[0], c.players?.stations[0]);
  assert.equal(next.players?.stations[1]?.label, target.label);
  assert.deepEqual(await validateCabinet(next), next);
  const whole = await previewRevision(p, 'cabinet', JSON.stringify(edit));
  assert.equal((await whole.apply(p)).cabinet?.label, edit.label);
  await assert.rejects(
    previewRevision(p, 'cabinet', JSON.stringify({ ...edit, id: crypto.randomUUID() })),
    /identity/,
  );
});

void test('Fixed enclosure and deck panel updates preserve their placement and invalidate fitting evidence', async () => {
  const c = await example('dock-32');
  const deck = await current(
    await createEnclosure(
      {
        id: 'deck',
        label: 'Deck',
        datumLabel: 'Rear corner',
        mountingMode: 'cabinet-mounted',
        accessStrategy: 'hinged-top',
        body: { kind: 'cabinet-provided' },
        pose: { x: 0, y: 0, zRear: 3.75, zFront: 3.75 },
      },
      defaultDesign(),
    ),
  );
  const fixed = await mountSource(deck, c.shell);
  fixed.support = 'measured';
  fixed.restraint = 'secured';
  fixed.at.y = 2;
  const p = project(await validateCabinet({ ...c, mount: fixed }));
  const ids = revisionTargets(p).map((t) => t.id);
  assert.ok(ids.includes('mounted-panel'));
  assert.ok(ids.includes('enclosure'));
  const next = await previewRevision(
    p,
    'enclosure',
    JSON.stringify({ ...deck, label: 'Service deck' }),
  );
  const q = await next.apply(p);
  const mounted = required(q.cabinet?.mount);
  assert.equal(mounted.source.label, 'Service deck');
  assert.deepEqual(mounted.at, fixed.at);
  assert.equal(mounted.support, 'unknown');
  assert.equal(mounted.restraint, 'unknown');
  const design = relabel(deck.source.design);
  const update = await previewRevision(q, 'mounted-panel', JSON.stringify(design));
  const revised = await validateProject(await update.apply(q));
  const source = required(revised.cabinet?.mount?.source);
  assert.equal(source.kind, 'arcade-builders-enclosure');
  assert.deepEqual(source.source.design, design);
  assert.equal(source.label, 'Service deck');
  assert.deepEqual(revised.cabinet?.mount?.at, fixed.at);
  assert.equal(p.cabinet?.mount?.support, 'measured');
});

void test('Unknown, duplicate or malformed proposal fields cannot mutate the project', async () => {
  const p = project(await newCabinet(true, defaultDesign()));
  const original = structuredClone(p);
  for (const text of ['{', '{"version":1,"version":1}', JSON.stringify({ ...p.design, extra: 1 })])
    await assert.rejects(previewRevision(p, 'snapshot', text));
  await assert.rejects(previewRevision(p, 'player:missing', JSON.stringify(p.design)));
  assert.deepEqual(p, original);
});
