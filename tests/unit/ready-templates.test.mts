import test from 'node:test';
import assert from 'node:assert/strict';
import * as pdf from 'pdf-lib';
import { required } from '../tooling-helpers.mts';
import { template, templateChoices } from '../../.build/editor/editor/ready-templates-model.mjs';
import { templatePdf } from '../../.build/editor/editor/ready-templates-pdf.mjs';
import {
  planPrint,
  planTiles,
  type PrintOptions,
} from '../../.build/editor/editor/print-model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import { template as operation } from '../../.build/editor/editor/construction-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';

const opts: PrintOptions = {
  paper: 'letter',
  orientation: 'portrait',
  mode: 'tiled',
  kind: 'drill',
  margin: 0.375,
  overlap: 0.5,
  units: 'mm',
};

function contentOf(doc: pdf.PDFDocument, page: pdf.PDFPage) {
  const streams = page.node.Contents();
  const objects =
    streams instanceof pdf.PDFArray
      ? streams.asArray().map((s) => doc.context.lookup(s))
      : [streams];
  return objects
    .filter((s) => s instanceof pdf.PDFRawStream)
    .map((s) => Buffer.from(pdf.decodePDFRawStream(s).decode()).toString('ascii'))
    .join('\n');
}

function wordsOf(content: string) {
  return Array.from(content.matchAll(/<([a-f0-9]+)> Tj/gi), (r) =>
    Buffer.from(r[1] ?? '', 'hex').toString('latin1'),
  ).join(' ');
}

void test('Every Legend carries both side profiles through a full-size sheet grid', async () => {
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const c = await buildLegend(legend);
    for (const face of ['left', 'right'] as const) {
      const v = template(c, face);
      assert.equal(v.depth, c.shell.height, legend.id);
      assert.ok(required(v.traces[0]).points.length >= 8, legend.id);
      const p = planTiles(v.width, v.depth, opts);
      const first = required(p.tiles[0]),
        last = required(p.tiles.at(-1));
      assert.ok(
        first.x <= 0 &&
          first.y <= 0 &&
          last.x + p.contentWidth >= v.width &&
          last.y + p.contentHeight >= v.depth,
        legend.id,
      );
    }
  }
});

void test('Panel templates retain blind depths, reversal and explicit holds for missing geometry', async () => {
  const c = await newCabinet(true);
  const withDado = { ...c, construction: { stock: {}, operations: [operation('left', 'dado')] } };
  const left = template(withDado, 'left');
  assert.equal(left.traces[1]?.depth, 0.25);
  assert.deepEqual(left.traces[1]?.points[0], [1, 71]);
  assert.deepEqual(template(withDado, 'left', true).traces[1]?.points[0], [27, 71]);
  assert.equal(template(withDado, 'right').traces.length, 1);
  assert.ok(!templateChoices(c).includes('dock-top'));
  assert.throws(() => template(c, 'dock-top'), /dock/);
  const blank = await newCabinet(false);
  assert.throws(() => template(blank, 'left'), /shell/);
  assert.throws(() => planTiles(1000, 1000, opts), /Too many/);
  assert.throws(() => planPrint({ width: 28, depth: 72 }, opts), /Invalid panel/);
});

void test('Both controller envelopes and their full access paths remain visible beyond the receiver', async () => {
  const c = structuredClone(await buildLegend(required(legends.find((l) => l.id === 'dock-32'))));
  const d = c.mount?.source;
  assert.ok(d?.kind === 'arcade-builders-dock');
  const first = required(d.slots[0]);
  first.release = { x: -1, y: 1, z: 0, width: 1, depth: 1, height: 1 };
  first.path = { face: 'top', distance: 11 };
  const top = template(c, 'dock-top');
  assert.equal(top.x, -1);
  assert.equal(top.width, 39);
  assert.equal(top.traces.filter((t) => t.role === 'case').length, 2);
  assert.ok(top.traces.some((t) => t.label.includes('release')));
  assert.equal(top.traces.filter((t) => t.role === 'sweep').length, 1);
  assert.ok(top.depth > 14);
  assert.ok(template(c, 'dock-front').depth > 11);
  assert.equal(template(c, 'dock-side').traces.filter((t) => t.role === 'sweep').length, 2);
  d.receiver.width = null;
  assert.throws(() => template(c, 'dock-top'), /receiver/);
});
void test('Slope and out-of-plane removal remain distinct for the two cases in the paper handoff', async () => {
  const c = structuredClone(await buildLegend(required(legends.find((l) => l.id === 'dock-32'))));
  const dock = c.mount?.source;
  assert.ok(dock?.kind === 'arcade-builders-dock');
  const first = required(dock.slots[0]);
  const body = sourceOf(dock, first).body;
  assert.ok(body.kind === 'rectangular');
  body.rearTop = 4;
  body.frontTop = 2;
  first.at.z = 0.5;
  first.retained = 'yes';
  first.cable = 'disconnected';
  first.path = { face: 'top', distance: 11 };
  first.label = 'W'.repeat(80);
  first.release = { x: -1, y: 1, z: 0, width: 1, depth: 1, height: 1 };
  const side = template(c, 'dock-side');
  const cases = side.traces.filter((t) => t.role === 'case');
  assert.deepEqual(cases[0]?.points.slice(0, 2), [
    [1, 1.5],
    [1 + body.depth, 3.5],
  ]);
  assert.deepEqual(
    cases[1]?.points.slice(0, 2).map((p) => p[1]),
    [3, 3],
  );
  const top = template(c, 'dock-top');
  const doc = await pdf.PDFDocument.load(
    await templatePdf(top, 'b'.repeat(64), { ...opts, margin: 1 }, pdf),
  );
  const key = doc
    .getPages()
    .map((page) => wordsOf(contentOf(doc, page)))
    .join(' ');
  assert.ok(key.replaceAll(' ', '').includes('W'.repeat(80)));
  assert.match(key, /Retained yes - Cable disconnected/);
  assert.match(key, /Removal top 279\.4 mm - Grip\/release drawn - Connector unknown/);
  assert.match(key, /P2 - Player 2 - Retained unknown - Cable unknown/);
  assert.match(key, /Removal front 355\.6 mm/);
});

void test('PDF proof and tile set preserve vector scale, clipping, calibration, seams and source revision', async () => {
  const ref = 'a'.repeat(64);
  const v = template(await newCabinet(true), 'left');
  const tiled = planTiles(v.width, v.depth, opts);
  const doc = await pdf.PDFDocument.load(await templatePdf(v, ref, opts, pdf));
  assert.equal(doc.getSubject(), ref);
  assert.equal(doc.getPageCount(), tiled.tiles.length + 1);
  assert.equal(doc.catalog.getViewerPreferences()?.getPrintScaling(), pdf.PrintScaling.None);
  for (const i of [0, 1]) {
    assert.deepEqual(doc.getPage(i).getSize(), { width: 612, height: 792 });
    const content = contentOf(doc, doc.getPage(i));
    assert.match(content, /0 0 m\n0 72 l\n72 72 l\n72 0 l\nh/);
    assert.match(content, /W\nn/);
    assert.doesNotMatch(content, / Do\n/);
    const words = wordsOf(content);
    assert.ok(words.includes(ref));
    assert.match(words, /X1/);
    assert.match(words, /100%/);
  }
  const proof = await pdf.PDFDocument.load(await templatePdf(v, ref, opts, pdf, true));
  assert.equal(proof.getPageCount(), 1);
});
