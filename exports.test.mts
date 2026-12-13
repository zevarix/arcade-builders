import test from 'node:test';
import assert from 'node:assert/strict';
import * as pdf from 'pdf-lib';
import { defaultDesign, createPart } from './.build/editor/model.mjs';
import { buildPlan, pngDimensions } from './.build/editor/exports.mjs';
void test('PNG dimensions preserve aspect ratio and bound maximum size', () => {
  assert.deepEqual(pngDimensions(defaultDesign()), { width: 3000, height: 2000 });
  const d = defaultDesign();
  d.panel.width = 4;
  d.panel.depth = 60;
  assert.deepEqual(pngDimensions(d), { width: 200, height: 3000 });
});
void test('PDF plan is a valid multi-page printable document with measurements', async () => {
  const data = await buildPlan(defaultDesign(), pdf, 'in');
  assert.equal(Buffer.from(data).subarray(0, 5).toString(), '%PDF-');
  const doc = await pdf.PDFDocument.load(data);
  assert.equal(doc.getPageCount(), 2);
  assert.equal(doc.getTitle(), 'Arcade Builders - Controller top panel build plan');
  assert.deepEqual(doc.getPage(0).getSize(), { width: 612, height: 792 });
});
void test('large and invalid layouts paginate safely, including Unicode labels', async () => {
  const d = defaultDesign();
  d.parts = Array.from({ length: 100 }, (_, i) =>
    createPart('button', 'id' + i, i % 20, Math.floor(i / 20), 'Part ' + i + ' 日本語 & <label>'),
  );
  const data = await buildPlan(d, pdf, 'mm');
  const doc = await pdf.PDFDocument.load(data);
  assert.ok(doc.getPageCount() > 4);
});
