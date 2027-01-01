import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import {
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { ArtState, fromController } from '../../.build/editor/editor/art-state.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { buildArtArchive, openArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import {
  addItem,
  emptyBudget,
  emptyPrint,
  estimate,
  redactBudget,
} from '../../.build/editor/editor/cost-model.mjs';
import { costRevision, costItems } from '../../.build/editor/editor/cost-items.mjs';
import { required } from '../tooling-helpers.mts';

async function roundTrip(p: ArtProject) {
  const zip = await buildArtArchive(p, references(p), new ArtSources());
  return await openArtArchive(zip, validateProject, references, new ArtSources());
}
void test('offline project ZIP preserves a budget separately from geometry and private details can be omitted', async () => {
  const p: ArtProject = { ...fromController(defaultDesign()), cabinet: await newCabinet(true) };
  const rev = costRevision(p);
  const budget = addItem(
    emptyBudget(),
    {
      name: 'Button caps',
      id: 'custom-caps',
      unit: 'part',
      category: 'printing',
      source: 'Private inventory',
      quantity: 4,
    },
    rev,
    {
      pack: 1000,
      owned: 60,
      price: 20,
      print: { ...emptyPrint(), source: 'Private slicer', grams: 25 },
      notes: 'Private notes',
      url: 'https://example.org/invoice',
      date: '2026-12-20',
      vendor: 'Private vendor',
    },
  );
  const opened = await roundTrip({ ...p, budget });
  assert.deepEqual(opened.budget, budget);
  assert.equal(costRevision(opened), rev);
  const caps = required(
    estimate(required(opened.budget), costItems(opened, 'combined'), rev).lines.find(
      (l) => l.id === 'custom-caps',
    ),
  );
  assert.deepEqual([caps.needed, caps.value, caps.cash, caps.stale], [100, 2, 20, false]);
  const shared = await roundTrip({ ...p, budget: redactBudget(budget) });
  assert.doesNotMatch(JSON.stringify(shared), /Private|invoice|2026-12-20|"price":20/);
  assert.equal(shared.budget?.custom[0]?.quantity, 4);
  assert.equal(budget.edits[0]?.changes.price, 20);
});
void test('older project files remain readable, malformed budget fields are rejected, and art history keeps the quote', async () => {
  const legacy = fromController(defaultDesign());
  assert.equal((await roundTrip(legacy)).budget, undefined);
  for (const budget of [
    null,
    [],
    { ...emptyBudget(), currency: '$' },
    { ...emptyBudget(), edits: [{ id: 'x', base: '', changes: { owned: -1 } }] },
  ])
    await assert.rejects(validateProject({ ...legacy, budget }));
  const state = new ArtState({ ...legacy, budget: { ...emptyBudget(), shipping: 12 } });
  const before = state.project.budget;
  state.change({ ...state.art, print: { ...state.art.print, width: 45 } });
  state.geometry(defaultDesign(), await newCabinet(true));
  state.travel(true);
  assert.equal(state.project.budget, before);
  state.geometry(defaultDesign());
  assert.equal(state.project.budget, before);
});
