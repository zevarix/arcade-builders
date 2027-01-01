import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { newWorkshop, readWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { reviewWorkshop } from '../../.build/editor/editor/ready-review.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { layOutBlanks } from '../../.build/editor/editor/blank-layout.mjs';
import {
  panelFit,
  sheetChoices,
  stockChangeError,
} from '../../.build/editor/editor/qualification-fit.mjs';
import { required } from '../tooling-helpers.mts';

const sizes = ['48x120', '60x60', '60x96', '72x96'] as const;
async function example(id: string) {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === id))),
  );
  const w = newWorkshop(doc, digest);
  return { doc, digest, w };
}

void test('Gravity lane places both whole sides on verified secondary stock and preserves its supply decisions', async () => {
  const { doc, digest, w } = await example('pinball');
  const before = JSON.stringify(w);
  const { layout } = reviewWorkshop(doc, w, 'mm');
  const [best] = sheetChoices(layout, sizes);
  assert.ok(best);
  assert.equal(best.alternate, '60x96');
  assert.equal(best.remaining, 2);
  const proposed = structuredClone(w);
  proposed.stock.alternate = best.alternate;
  const saved = readWorkshop(JSON.stringify(proposed), doc, digest);
  assert.deepEqual(saved.decisions, w.decisions);
  assert.deepEqual(saved.parts, w.parts);
  const after = reviewWorkshop(doc, saved, 'mm');
  assert.equal(after.layout.excluded.length, best.remaining);
  assert.equal(after.layout.sheets.length, best.sheets);
  assert.equal(after.layout.shortCuts, 0);
  const parts = after.layout.sheets.flatMap((s) => s.parts);
  for (const key of ['left', 'right']) {
    const side = required(after.rows.find((x) => x.key === key));
    assert.ok(layout.excluded.some((x) => x.name === side.label));
    assert.ok(parts.some((x) => x.name === side.label && !x.turned));
  }
  assert.deepEqual(sheetChoices(after.layout, sizes), []);
  assert.equal(after.gates.materialReady, false);
  assert.equal(JSON.stringify(w), before);
});

void test('Measure each gross sheet independently, including both margins, per-part turns and current alternate', async () => {
  const { doc, w } = await example('off-road');
  const { layout } = reviewWorkshop(doc, w, 'in');
  const base = required(layout.rows.find((x) => x.key === 'base'));
  const fit = required(panelFit(base, w.stock));
  assert.equal(fit.width, 60.5);
  assert.equal(fit.straight, false);
  assert.equal(fit.turned, true);
  assert.deepEqual(
    sheetChoices(layout, sizes).map((x) => x.alternate),
    ['72x96'],
  );
  assert.equal(layOutBlanks([{ ...base, grain: 'free' }], w.stock).excluded.length, 0);
  assert.equal(
    layOutBlanks([{ ...base, grain: 'locked' }], { ...w.stock, rotate: true }).excluded.length,
    1,
  );
  const long = { ...base, label: 'Long', width: 45, span: 105 };
  const wide = { ...base, label: 'Wide' };
  const mixed = layOutBlanks([long, wide, { ...wide, label: 'Wide pair' }], {
    ...w.stock,
    alternate: '48x120',
  });
  assert.equal(mixed.excluded.length, 2);
  assert.deepEqual(
    sheetChoices(mixed, sizes),
    [],
    'A wider second sheet would strand the long blank',
  );
  assert.equal(panelFit({ ...wide, span: null }, w.stock), undefined);
});

void test('A two-stick ledge, a display cutout and a separate display supply remain distinct', async () => {
  const { doc, w } = await example('dock-32');
  const trial = structuredClone(w);
  const deck = 6,
    display = 7;
  assert.equal(w.decisions[deck], 'Hold');
  assert.equal(w.decisions[display], 'Hold');
  trial.decisions[deck] = 'Include';
  assert.match(stockChangeError(w, trial, deck) ?? '', /material/);
  const p = required(trial.parts[deck]);
  p.material = 'Plywood';
  assert.match(stockChangeError(w, trial, deck) ?? '', /thickness/);
  p.thickness = 0.75;
  assert.equal(stockChangeError(w, trial, deck), undefined);
  const displaySpec = required(trial.parts[display]);
  trial.decisions[display] = 'Opening';
  assert.match(stockChangeError(w, trial, display) ?? '', /opening/);
  displaySpec.source = 'Open display frame on independent supports';
  assert.equal(stockChangeError(w, trial, display), undefined);
  const opening = reviewWorkshop(doc, trial, 'in');
  assert.equal(opening.layout.resolved.length, 1);
  assert.equal(opening.layout.excluded.length, 0);
  assert.ok(!opening.gates.materialReady);
  displaySpec.source = '';
  displaySpec.material = 'Acrylic';
  displaySpec.thickness = 0.125;
  for (const decision of ['Buy', 'Replaced'] as const) {
    trial.decisions[display] = decision;
    assert.match(stockChangeError(w, trial, display) ?? '', /source/);
  }
  displaySpec.source = 'Supplier specification';
  assert.equal(stockChangeError(w, trial, display), undefined);
  assert.equal(
    reviewWorkshop(doc, trial, 'in').purchase.find((x) => x.id === 'shop:insert:P08')?.quantity,
    1,
  );
  trial.decisions[display] = 'Include';
  const made = reviewWorkshop(doc, trial, 'in');
  assert.equal(made.layout.resolved.length, 0);
  assert.equal(made.layout.sheets.flatMap((s) => s.parts).length, 12);
  assert.equal(
    made.purchase.some((x) => x.id === 'shop:insert:P08'),
    false,
  );
  assert.deepEqual(w.decisions.slice(deck, display + 1), ['Hold', 'Hold']);
});
