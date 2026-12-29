import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addItem,
  changeCurrency,
  deleteItem,
  emptyBudget,
  emptyPrint,
  estimate,
  knownAmount,
  money,
  redactBudget,
  removeLine,
  resetLine,
  updateLine,
  validateBudget,
  type Budget,
  type CostItem,
  type CostFields,
} from './.build/editor/editor/cost-model.mjs';
import { required } from './tests/tooling-helpers.mts';

const buttons: CostItem = {
  id: 'buttons',
  name: 'Buttons',
  quantity: 12,
  unit: 'each',
  category: 'controls',
  source: 'Panel',
};
const lid: CostItem = {
  id: 'custom-lid',
  name: 'Top section',
  quantity: 4,
  unit: 'parts',
  category: 'printing',
  source: 'Custom',
};
const print = { ...emptyPrint(), material: 'PLA', grams: 25 };
const spool = { print, pack: 1000, price: 20, owned: 60 };

function row(b: Budget, item: CostItem, rev = 'one') {
  return required(estimate(b, [item], rev).lines[0]);
}
function quoted(fields: Partial<CostFields>, item: CostItem = buttons) {
  const budget = emptyBudget();
  return updateLine(budget, row(budget, item), fields);
}
function reopen(b: Budget) {
  const raw: unknown = JSON.parse(JSON.stringify(b));
  return validateBudget(raw);
}

void test('prices apply to consumed quantities and whole purchases after usable stock', () => {
  const display: CostItem = {
    ...buttons,
    id: 'custom-display',
    name: 'LCD',
    quantity: 1,
    category: 'display',
  };
  const b = quoted({ price: 3, owned: 4 });
  const both = addItem(b, display, 'one', { price: 210, owned: 1 });
  const result = estimate(both, [buttons], 'one');
  assert.deepEqual(result.categories, [
    { category: 'controls', value: 36, cash: 24, incomplete: false },
    { category: 'display', value: 210, cash: 0, incomplete: false },
  ]);
  assert.equal(result.value, 246);
  assert.equal(result.total, 24);
  assert.equal(result.incomplete, false);
  assert.equal(required(result.lines[0]).buy, 8);
  assert.equal(required(result.lines[1]).packs, 0);
  assert.equal(row(emptyBudget(), buttons).price, null);
});

void test('round partial packs upward once and charge tax, shipping and contingency in order', () => {
  const b = {
    ...quoted({ pack: 5, price: 10, owned: 1, waste: 25 }),
    tax: 8.5,
    shipping: 5,
    contingency: 10,
  };
  const result = estimate(b, [buttons], 'one');
  const line = required(result.lines[0]);
  assert.deepEqual([line.needed, line.packs, line.buy], [15, 3, 15]);
  assert.deepEqual([line.value, line.cash], [30, 30]);
  assert.deepEqual(
    [result.tax, result.shipping, result.contingency, result.total],
    [2.55, 5, 3.76, 41.31],
  );
  const tenth = quoted({ quantity: 0.3, price: 0.1, pack: 0.1 });
  assert.equal(row(tenth, buttons).packs, 3);
  assert.equal(row(tenth, buttons).value, 0.3);
  const fractions = quoted({ quantity: 1, price: 1.005 });
  assert.equal(row(fractions, buttons).value, 1.01);
  assert.equal(row({ ...fractions, currency: 'JPY' }, buttons).cash, 1);
  assert.ok(money(12, 'USD').includes('12'));
});

void test('fractional stock covers a decimal pack boundary without hiding a real shortage', () => {
  const purchase = (quantity: number, owned = 8.2, pack = 0.1) =>
    estimate(quoted({ quantity, owned, pack, price: 2 }), [buttons], 'one');
  const exact = purchase(8.3);
  const line = required(exact.lines[0]);
  assert.deepEqual([line.packs, line.buy, line.value, line.cash], [1, 0.1, 166, 2]);
  assert.equal(exact.total, 2);
  assert.equal(exact.incomplete, false);
  assert.equal(purchase(8.299999999).total, 2);
  assert.equal(purchase(8.300000001).total, 4);
  assert.equal(purchase(8.2).total, 0);
  assert.equal(purchase(8.200000001).total, 2);
  assert.equal(purchase(100.000001, 100, 0.000001).total, 2);
  assert.equal(purchase(0.3, 0).total, 6);
});

void test('unknowns stay explicit while zero price, fully owned and partial known totals remain distinct', () => {
  const unknown = { ...lid, quantity: null };
  const b = addItem(quoted({ price: 3 }), unknown, 'one', { price: 100 });
  const result = estimate(b, [buttons], 'one');
  assert.equal(result.incomplete, true);
  assert.equal(result.total, 36);
  assert.equal(result.value, 36);
  const line = required(result.lines[1]);
  assert.deepEqual(
    [line.value, line.needed, line.packs, line.buy, line.cash],
    [null, null, null, null, null],
  );
  const owned = row(quoted({ owned: 24 }), buttons);
  assert.equal(owned.value, null);
  assert.equal(owned.cash, 0);
  const unpriced = estimate(quoted({ owned: 8.2, quantity: 8.3, pack: 0.1 }), [buttons], 'one');
  const requiredPack = required(unpriced.lines[0]);
  assert.equal(requiredPack.buy, 0.1);
  assert.equal(requiredPack.value, null);
  assert.equal(requiredPack.cash, null);
  assert.ok(unpriced.incomplete && required(unpriced.categories[0]).incomplete);
  assert.equal(estimate(quoted({ quantity: 0 }), [buttons], 'one').incomplete, true);
  assert.equal(estimate(quoted({ price: 0 }), [buttons], 'one').incomplete, false);
});

void test('untouched fields follow their source, stale overrides survive revision changes and can be reviewed or reset', () => {
  const b = reopen(quoted({ ...buttons, price: 2 }));
  const more = { ...buttons, quantity: 16 };
  assert.equal(row(b, more).quantity, 16);
  assert.equal(row(b, more).stale, true);
  assert.equal(row(b, { ...buttons, source: 'Other panel' }).stale, true);
  assert.equal(row(b, buttons, 'changed elsewhere').stale, false);
  const overridden = quoted({ name: 'Switches', unit: 'sets', quantity: 8, price: 7 });
  const line = row(overridden, more, 'two');
  assert.equal(line.stale, true);
  assert.deepEqual([line.name, line.unit, line.quantity, line.value], ['Switches', 'sets', 8, 56]);
  const reviewed = updateLine(overridden, line, {});
  assert.equal(row(reviewed, more, 'two').stale, false);
  const reset = row(resetLine(reviewed, buttons.id), more, 'two');
  assert.deepEqual(
    [reset.name, reset.quantity, reset.price, reset.edited],
    ['Buttons', 16, null, false],
  );
});

void test('missing and removed rows do not contribute, and restore without silently discarding edits', () => {
  const b = quoted({ price: 6 });
  const missing = estimate(b, [], 'two');
  assert.equal(required(missing.lines[0]).orphan, true);
  assert.equal(missing.categories.length, 0);
  assert.equal(missing.total, 0);
  const removed = reopen(removeLine(b, row(b, buttons)));
  assert.equal(estimate(removed, [buttons], 'one').value, 0);
  const restored = updateLine(removed, row(removed, buttons), { removed: false });
  assert.equal(estimate(restored, [buttons], 'one').value, 72);
  const custom = addItem(restored, lid, 'one', spool);
  assert.deepEqual(deleteItem(custom, lid.id), restored);
  assert.throws(() => deleteItem(custom, buttons.id));
  assert.equal(estimate(b, [buttons], 'one').total, 72);
});

void test('four 25 g parts cost $2 consumed but buy one $20 spool after 60 g of stock', () => {
  const b = reopen(addItem(emptyBudget(), lid, 'one', spool));
  const estimateOne = estimate(b, [], 'one');
  const line = required(estimateOne.lines[0]);
  assert.deepEqual([line.needed, line.unitNeeded, line.value], [100, 'g', 2]);
  assert.deepEqual([line.packs, line.buy, line.cash], [1, 1000, 20]);
  assert.equal(estimateOne.incomplete, false);
  const stale = estimate(b, [], 'two');
  assert.ok(required(stale.lines[0]).stale && stale.incomplete);
  assert.equal(stale.total, 20);
  const removed = removeLine(b, line);
  assert.equal(estimate(reopen(removed), [], 'one').total, 0);
  const unknown = estimate(addItem(emptyBudget(), lid, 'one', { print: emptyPrint() }), [], 'one');
  assert.equal(required(unknown.lines[0]).needed, null);
  assert.equal(unknown.incomplete, true);
});

void test('slicer batch and separate support grams respect waste and switching to an outsourced quote', () => {
  const batch = { ...print, basis: 'batch' as const, supports: 5, included: true };
  const component = { ...lid, id: 'printing:lid' };
  const b = quoted({ ...spool, print: batch, waste: 20 }, component);
  const initial = row(b, component);
  assert.equal(initial.needed, 30);
  const additional = updateLine(b, initial, { print: { ...batch, included: false } });
  assert.equal(row(additional, component).needed, 36);
  const quote = updateLine(b, initial, {
    print: { ...batch, mode: 'quote' },
    price: 36,
    pack: 4,
    waste: 0,
  });
  const outsourced = row(reopen(quote), component);
  assert.deepEqual([outsourced.owned, outsourced.needed, outsourced.cash], [0, 4, 36]);
  assert.equal(outsourced.unitNeeded, 'parts');
  const reset = updateLine(quote, outsourced, { print });
  const filament = row(reset, component);
  assert.equal(filament.price, null);
  assert.equal(filament.pack, 1000);
});

void test('linked parts use one spool inventory and one purchase with no duplicate credit', () => {
  const grouped = { ...print, group: 'blue' };
  const a = addItem(emptyBudget(), lid, 'one', { ...spool, print: grouped, owned: 150 });
  const second = { ...lid, id: 'custom-base', name: 'Base' };
  const both = addItem(a, second, 'one', { print: { ...grouped, material: 'Old' }, price: 100 });
  const result = estimate(reopen(both), [], 'one');
  const first = required(result.lines[0]),
    last = required(result.lines[1]);
  assert.equal(result.value, 4);
  assert.equal(result.total, 20);
  assert.equal(last.print?.material, 'PLA');
  assert.equal(last.sharedWith, first.name);
  assert.equal(last.owned, 150);
  assert.equal(last.cash, 0);
  const more = updateLine(both, last, { owned: 200, price: 30 });
  assert.equal(estimate(more, [], 'one').value, 6);
  assert.equal(estimate(more, [], 'one').cash, 0);
  assert.equal(estimate(removeLine(both, first), [], 'one').cash, 0);
  const missing = updateLine(both, last, { print: { ...grouped, grams: null } });
  const unknown = estimate(missing, [], 'one');
  assert.equal(required(unknown.lines[0]).cash, null);
  assert.equal(unknown.incomplete, true);
  assert.equal(result.total, 20);
});

void test('switching currencies discards old quotes and redacted copies preserve the user inventory', () => {
  const secret = 'Private';
  const custom = { ...lid, source: secret, hint: secret };
  const b = addItem({ ...emptyBudget(), tax: 9, shipping: 17, contingency: 12 }, custom, 'one', {
    ...spool,
    print: { ...print, source: secret },
    notes: secret,
    vendor: secret,
    url: 'https://example.test/Private',
    date: '2026-12-26',
  });
  const next = changeCurrency(b, 'EUR');
  const converted = estimate(next, [], 'one');
  assert.equal(converted.currency, 'EUR');
  assert.equal(converted.shipping, 0);
  assert.equal(required(converted.lines[0]).price, null);
  const copy = reopen(redactBudget(b));
  assert.doesNotMatch(JSON.stringify(copy), /Private|2026-12-26|"price":/);
  assert.deepEqual([copy.tax, copy.shipping, copy.contingency], [0, 0, 0]);
  const line = required(estimate(copy, [], 'one').lines[0]);
  assert.deepEqual(
    [line.name, line.quantity, line.needed, line.owned, line.price],
    [lid.name, 4, 100, 60, null],
  );
  assert.equal(required(estimate(b, [], 'one').lines[0]).price, 20);
});

void test('budget imports reject incompatible, nonfinite and ambiguous data', () => {
  const b = emptyBudget();
  for (const patch of [
    { currency: 'x' },
    { scope: 'online' },
    { tax: -1 },
    { shipping: Infinity },
    { contingency: NaN },
    { custom: [lid, lid] },
    { custom: [{ ...lid, quantity: -5 }] },
    { custom: [{ ...lid, category: 'none' }] },
    { edits: [{}] },
  ])
    assert.throws(() => validateBudget({ ...b, ...patch }));
  for (const patch of [
    { price: -1 },
    { waste: 9999 },
    { owned: -1 },
    { pack: 0 },
    { quantity: Infinity },
    { url: 'javascript:test()' },
    { url: 'https://me@example.test' },
    { date: '2026-02-29' },
    { print: { ...print, grams: -1 } },
    { print: { ...print, basis: 'set' } },
  ])
    assert.throws(() =>
      validateBudget({ ...b, edits: [{ id: 'a', base: '00000000|01234567', changes: patch }] }),
    );
  assert.throws(() => estimate(b, [buttons, buttons], 'one'));
  assert.throws(
    () => validateBudget({ ...b, custom: [{ ...lid, id: 'control:stick' }] }),
    /custom item ID/,
  );
  assert.throws(
    () => validateBudget({ ...b, edits: [{ id: 'buttons', base: 'private', changes: {} }] }),
    /revision/,
  );
  const huge = reopen(quoted({ quantity: 1e9, price: 1e9 }));
  const result = estimate(huge, [buttons], 'one');
  assert.ok(result.incomplete);
  assert.ok(required(result.lines[0]).overflow);
  assert.equal(result.total, 0);
  assert.equal(required(result.lines[0]).value, null);
  assert.equal(required(result.lines[0]).cash, null);
  assert.equal(required(result.lines[0]).buy, null);
  assert.ok(required(result.categories[0]).incomplete);
});

void test('Known shipping cannot turn unknown purchases, tax or contingency into an estimate', () => {
  const budget = { ...quoted({ owned: 12 }), shipping: 15, tax: 5, contingency: 10 };
  const remaining = Array.from({ length: 8 }, (_, i) => ({ ...buttons, id: 'unknown-' + i }));
  const mixed = estimate(budget, [buttons, ...remaining], 'one');
  assert.equal(knownAmount(mixed, mixed.cash, 'cash', 'controls'), 'Unknown');
  for (const n of [mixed.cash, mixed.tax, mixed.contingency, mixed.total])
    assert.equal(knownAmount(mixed, n), 'Unknown');
  for (const b of [budget, { ...budget, edits: quoted({ price: 0 }).edits }]) {
    const known = estimate(b, [buttons], 'one');
    assert.equal(knownAmount(known, known.cash), '$0.00');
    assert.equal(knownAmount(known, known.total), '$16.50');
  }
});
