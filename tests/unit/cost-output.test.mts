import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  emptyBudget,
  emptyPrint,
  estimate,
  updateLine,
  type CostFields,
  type CostItem,
} from '../../.build/editor/editor/cost-model.mjs';
import { costCsv, costHtml } from '../../.build/editor/editor/cost-output.mjs';
import { required } from '../tooling-helpers.mts';

const button: CostItem = {
  id: 'push',
  name: 'Buttons',
  category: 'controls',
  quantity: 12,
  unit: 'each',
  source: 'Private assembly path',
  hint: 'Private material detail',
};
const revision = 'Build-782';
function report(item: CostItem, changes: Partial<CostFields>) {
  const initial = emptyBudget();
  const first = required(estimate(initial, [item], revision).lines[0]);
  const budget = updateLine(initial, first, changes);
  const result = estimate(budget, [item], revision);
  return {
    html: costHtml(budget, result, true),
    csv: costCsv(budget, result, true),
    sharedHtml: costHtml(budget, result),
    sharedCsv: costCsv(budget, result),
  };
}

// All fields are quoted. Commas inside the quotes cannot start a new column.
function entries(csv: string) {
  assert.ok(csv.endsWith('\r\n'));
  const rows = csv
    .trim()
    .split('\r\n')
    .map((text) => {
      const matches = [...text.matchAll(/"((?:[^"]|"")*)"/g)];
      assert.equal(matches.map((token) => token[0]).join(','), text);
      return matches.map((token) => required(token[1]).replaceAll('""', '"'));
    });
  const headers = required(rows.shift());
  return rows.map((values) => {
    assert.equal(values.length, headers.length);
    return new Map(headers.map((name, i) => [name, required(values[i])]));
  });
}

void test('private and public budget exports agree on quantities and design revision', () => {
  const files = report(button, {
    price: 3,
    owned: 4,
    vendor: 'Private vendor',
    url: 'https://example.org/supplier',
    date: '2026-12-26',
    notes: 'Private note',
  });
  for (const text of Object.values(files)) {
    assert.ok(text.includes(revision));
    assert.match(text, /Buttons/);
  }
  for (const text of [files.sharedHtml, files.sharedCsv]) {
    assert.doesNotMatch(text, /Private|example\.org|2026-12-26|USD|\$36|\$24|Pack price/);
  }
  const [line, totals] = entries(files.csv);
  assert.equal(line?.get('Needed'), '12');
  assert.equal(line?.get('On hand'), '4');
  assert.equal(line?.get('Buy units'), '8');
  assert.equal(line?.get('Value'), '36');
  assert.equal(line?.get('Purchase'), '24');
  assert.equal(line?.get('Notes'), 'Private note');
  assert.equal(totals?.get('Cash required'), '24');
  assert.equal(totals?.get('Purchase'), '');
  assert.equal(entries(files.sharedCsv)[0]?.get('Buy units'), '8');
  assert.match(files.html, /<th scope="row">Buttons/);
  assert.match(files.html, /<th scope="col">Purchase/);
  assert.match(files.html, /default-src 'none'/);
  assert.match(files.html, /@media print/);
  assert.match(files.html, /Private assembly path/);
  assert.match(files.html, /Private note/);
  assert.doesNotMatch(files.html, /<(?:a|script|img|iframe|form|link)\b/i);
});

void test('printed material reports distinguish spool purchase from grams consumed', () => {
  const item: CostItem = {
    ...button,
    name: 'Corners',
    category: 'printing',
    quantity: 4,
    unit: 'parts',
  };
  const files = report(item, {
    print: {
      ...emptyPrint(),
      material: 'PLA',
      grams: 25,
      source: 'Private slicer profile',
      included: true,
      supports: 17,
    },
    pack: 1000,
    price: 20,
    owned: 60,
  });
  const row = required(entries(files.csv)[0]);
  assert.equal(row.get('Grams'), '25');
  assert.equal(row.get('Extra supports g'), '');
  assert.equal(row.get('Needed'), '100');
  assert.equal(row.get('On hand'), '60');
  assert.equal(row.get('Packs to buy'), '1');
  assert.equal(row.get('Value'), '2');
  assert.equal(row.get('Purchase'), '20');
  assert.equal(row.get('Print source'), 'Private slicer profile');
  for (const text of [files.sharedCsv, files.sharedHtml]) {
    assert.match(text, /PLA/);
    assert.doesNotMatch(text, /Private/);
  }
  assert.match(files.html, /25 g per part/);
  assert.match(files.html, /100 g/);
  assert.match(files.html, /1 spool of 1000 g/);
  const quote = report(item, {
    price: 26,
    print: { ...emptyPrint(), mode: 'quote', grams: 999, source: 'Old slicer profile' },
  });
  assert.equal(entries(quote.csv)[0]?.get('Grams'), '');
  assert.match(quote.html, /Outsourced/);
  assert.doesNotMatch(quote.html, /999 g|Old slicer profile/);
  assert.doesNotMatch(quote.csv, /Old slicer profile/);
});

void test('exports exclude removed rows and call out unknown values without inventing a price', () => {
  const incomplete = report({ ...button, quantity: null }, {});
  assert.match(incomplete.html, /Incomplete estimate/);
  assert.match(incomplete.html, /Unknown quantity/);
  assert.match(incomplete.html, /Unknown price/);
  assert.equal(entries(incomplete.csv)[0]?.get('Needed'), 'Unknown');
  assert.equal(entries(incomplete.csv)[0]?.get('Pack price'), 'Unknown');
  const removed = report(button, { removed: true });
  for (const text of Object.values(removed)) assert.doesNotMatch(text, /Buttons/);
  assert.equal(entries(removed.csv).length, 1);
  assert.match(removed.html, /No active items/);
});

void test('formula-like inputs remain quoted text in CSV and inert text in the print sheet', () => {
  const files = report(
    { ...button, name: '\t=1+2,"quoted"', unit: '@x' },
    {
      notes: '\r\n+12,34',
      vendor: '-1',
      print: { ...emptyPrint(), material: '＝1', source: '<img src=x>' },
    },
  );
  const row = required(entries(files.csv)[0]);
  assert.equal(row.get('Item'), `' =1+2,"quoted"`);
  assert.equal(row.get('Unit'), "'@x");
  assert.equal(row.get('Notes'), "'  +12,34");
  assert.equal(row.get('Vendor'), "'-1");
  assert.equal(row.get('Material'), "'＝1");
  assert.match(files.html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(files.html, /<img\b/);
});

void test('shared spool stock appears once, with per-part usage and the stock owner identified', () => {
  const items: CostItem[] = ['Back', 'Lid'].map((name) => ({
    id: name,
    name,
    category: 'printing',
    unit: 'part',
    quantity: 1,
    source: 'Section',
  }));
  let budget = emptyBudget();
  for (const item of items) {
    const line = required(estimate(budget, items, revision).lines.find((l) => l.id === item.id));
    budget = updateLine(budget, line, {
      print: { ...emptyPrint(), group: 'Private group', material: 'PLA', grams: 40 },
      price: 20,
      owned: 60,
      pack: 1000,
    });
  }
  const result = estimate(budget, items, revision);
  const [first, second, totals] = entries(costCsv(budget, result, true));
  assert.equal(first?.get('On hand'), '60');
  assert.equal(second?.get('On hand'), '');
  assert.equal(first?.get('Packs to buy'), '1');
  assert.equal(second?.get('Packs to buy'), '');
  assert.equal(second?.get('Needed'), '40');
  assert.equal(totals?.get('Cash required'), '20');
  for (const text of [costCsv(budget, result), costHtml(budget, result)]) {
    assert.match(text, /Stock and purchases under Back/);
    assert.doesNotMatch(text, /Private group/);
  }
});

void test('unpriced category sums are unknown, with explicit zero and owned stock kept distinct', () => {
  for (const [changes, value, cash] of [
    [{}, 'Unknown', 'Unknown'],
    [{ price: 0 }, '0', '0'],
    [{ owned: 12 }, 'Unknown', '0'],
    [{ price: 3, owned: 4 }, '36', '24'],
  ] as const) {
    const files = report(button, changes);
    const totals = required(entries(files.csv).at(-1));
    assert.equal(totals.get('Build value'), value);
    assert.equal(totals.get('Purchases'), cash);
    const shown = (n: string) => (n === 'Unknown' ? n : '$' + n + '.00');
    assert.ok(files.html.includes('<td>' + shown(value) + '</td><td>' + shown(cash) + '</td>'));
  }
});

void test('An owned or free item cannot establish a zero subtotal for other unpriced purchases', () => {
  const initial = { ...emptyBudget(), shipping: 15, tax: 5, contingency: 10 };
  const items = [button, { ...button, id: 'unpriced', name: 'Pending quote' }];
  for (const fields of [{ owned: 12 }, { price: 0 }]) {
    const budget = updateLine(
      initial,
      required(estimate(initial, items, revision).lines[0]),
      fields,
    );
    const result = estimate(budget, items, revision);
    const totals = required(entries(costCsv(budget, result, true)).at(-1));
    assert.equal(totals.get('Shipping'), '15');
    for (const key of ['Purchases', 'Tax', 'Contingency', 'Cash required', 'Build value'])
      assert.equal(totals.get(key), 'Unknown');
    assert.match(
      costHtml(budget, result, true),
      /<th scope="row">Controls · Incomplete<\/th><td>Unknown<\/td><td>Unknown<\/td>/,
    );
  }
});
