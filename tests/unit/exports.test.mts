import sharp from 'sharp';
import { diagonalBands } from '../../.build/editor/editor/panel-pattern-presets.mjs';
import test from 'node:test';
import { storeZip } from '../../.build/editor/editor/archive.mjs';
import { readStoredZip } from '../archive-reader.mts';
import assert from 'node:assert/strict';
import * as pdf from 'pdf-lib';
import {
  defaultDesign,
  createPart,
  setUndersideEnvelope,
  setRecessPocket,
  setMountingPlate,
  setDesignTitle,
} from '../../.build/editor/model.mjs';
import {
  setMountingHoles,
  setPanelPockets,
  setPanelPattern,
} from '../../.build/editor/edit-model.mjs';
import { svgDocument } from '../../.build/editor/svg-model.mjs';
import { buildPlan, pngDimensions, exportSvg } from '../../.build/editor/exports.mjs';
import { applyDeckReference } from '../../.build/editor/hardware/deck-profiles.mjs';
import { applyButtonProfile } from '../../.build/editor/hardware/button-profiles.mjs';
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

void test('PDF includes component-specific hardware reference notices', async () => {
  const design = applyButtonProfile(defaultDesign(), 'b1', 'sanwa-obsf-30');
  const data = await buildPlan(design, pdf, 'in');
  const doc = await pdf.PDFDocument.load(data);
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects) {
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi)) {
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
        }
      }
    }
  }
  const text = contents.join(' ');
  assert.match(text, /Button 1 \(Sanwa Denshi OBSF-30\)/);
  assert.match(text, /flange diameter is unknown/);
  assert.match(text, /outside the documented maximum 3.9 mm/);
  assert.match(text, /Physical fit is not tested/);
});

void test('extended PDF schedules retain unknown component centers without inventing holes', async () => {
  const base = defaultDesign();
  const ball = { ...createPart('trackball', 'ball', 4, 9), hole: 3.25 };
  const dial = createPart('spinner', 'dial', 14, 9);
  const data = await buildPlan({ ...base, version: 2, parts: [ball, dial] }, pdf, 'in');
  const doc = await pdf.PDFDocument.load(data);
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  const text = contents.join(' ');
  assert.match(text, /Component center schedule/);
  assert.match(text, /1 trackball\(s\).*1 spinner\(s\)/);
  assert.match(text, /Trackball 4 9 3\.25 3/);
  assert.match(text, /Spinner 14 9 Unknown 1\.5/);
  assert.match(text, /Panel opening unknown; omitted from drilling exports/);
  assert.match(text, /User-entered circular opening is provisional/);
});

void test('PDF schedules identify decorative legends separately from component names and holes', async () => {
  const design = defaultDesign();
  const b = design.parts.find((p) => p.id === 'b1');
  assert.ok(b);
  b.legend = { kind: 'icon', id: 'play', ink: 'auto' };
  const doc = await pdf.PDFDocument.load(await buildPlan(design, pdf, 'in'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  assert.match(contents.join(' '), /Button 1 Face legend: Start \/ play 9\.4 5\.45 1\.125 1\.32/);
});

void test('PDF records selected deck configurations and unresolved mounting evidence', async () => {
  const base = defaultDesign();
  const raw = {
    ...base,
    version: 2 as const,
    parts: [createPart('trackball', 'ball', 4, 9), createPart('spinner', 'dial', 14, 9)],
  };
  const design = applyDeckReference(
    applyDeckReference(raw, 'ball', 'ultimarc-u-trak', 'with-trim-mm'),
    'dial',
    'ultimarc-spintrak',
    'large',
  );
  const doc = await pdf.PDFDocument.load(await buildPlan(design, pdf, 'in'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  const text = contents.join(' ');
  assert.match(text, /Ultimarc U-Trak FlushMount Arcade Trackball/);
  assert.match(text, /Published unit limits disagree/);
  assert.match(text, /No fastener holes generated/);
  assert.match(text, /Ultimarc SpinTrak Rotary Control/);
  assert.match(text, /mounting bore is undocumented/);
});

void test('PDF reports measured projected envelopes, unknown heights and conflicts without adding cuts', async () => {
  let d = setUndersideEnvelope(defaultDesign(), 'b1', {
    width: 3,
    depth: 2.5,
    offsetX: 0.25,
    offsetY: -0.25,
    height: 2,
  });
  d = setUndersideEnvelope(d, 'b2', { width: 3, depth: 2.5, offsetX: 0, offsetY: 0, height: null });
  const doc = await pdf.PDFDocument.load(await buildPlan(d, pdf, 'in'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  const text = contents.join(' ');
  assert.match(text, /Underside projection - not cuts/);
  assert.match(text, /7 footprint\(s\) unknown/);
  assert.match(text, /Button 1: underside footprint 3 in x 2.5 in/);
  assert.match(text, /height below panel Unknown/);
  assert.match(text, /Button 1 \/ Button 2 underside envelopes overlap or touch/);
});

void test('named PDF includes visible title and supports long Unicode metadata', async () => {
  const d = setDesignTitle(defaultDesign(), 'Compact controller & test');
  const doc = await pdf.PDFDocument.load(await buildPlan(d, pdf, 'in'));
  assert.equal(doc.getTitle(), 'Compact controller & test - Arcade Builders build plan');
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  assert.match(contents.join(' '), /Layout: Compact controller & test/);
  const long = '日本語 ' + 'W'.repeat(96);
  const unicode = await pdf.PDFDocument.load(await buildPlan(setDesignTitle(d, long), pdf, 'mm'));
  assert.equal(unicode.getTitle(), long + ' - Arcade Builders build plan');
  assert.ok(unicode.getPageCount() >= 2);
});

void test('stored ZIP writer produces independently readable files and rejects unsafe names', async () => {
  const first = new TextEncoder().encode('{"title":"Test"}');
  const second = new Uint8Array([0, 1, 128, 255]);
  const zip = await storeZip([
    { name: 'design.json', data: first },
    { name: 'preview.png', data: second },
  ]).arrayBuffer();
  const entries = readStoredZip(Buffer.from(zip));
  assert.deepEqual(entries.get('design.json'), Buffer.from(first));
  assert.deepEqual(entries.get('preview.png'), Buffer.from(second));
  for (const name of ['../design.json', 'a/b.json', 'a\\b.json', 'a..b.json', '<bad>.json'])
    assert.throws(() => storeZip([{ name, data: first }]), /filename/);
  assert.throws(
    () =>
      storeZip([
        { name: 'test.json', data: first },
        { name: 'test.json', data: second },
      ]),
    /duplicate/,
  );
  assert.throws(() => storeZip([]), /count/);
});

void test('recess notes appear in clearance exports and PDF but not drilling geometry', async () => {
  const source = applyButtonProfile(defaultDesign(), 'b1', 'sanwa-obsf-30');
  const view = exportSvg(source, 'clearance');
  assert.match(view, /data-recess-advice="b1"/);
  assert.match(view, /R 15\.15 mm/);
  assert.match(view, /Forstner bit/);
  assert.match(view, /NOT CUTS/);
  assert.equal(exportSvg(source, 'drill'), svgDocument(source, 'drill'));
  assert.equal(exportSvg(source, 'layout'), svgDocument(source, 'layout'));
  assert.equal(exportSvg(defaultDesign(), 'clearance'), svgDocument(defaultDesign(), 'clearance'));
  const doc = await pdf.PDFDocument.load(await buildPlan(source, pdf, 'in'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  const text = contents.join(' ');
  assert.match(text, /Recess advisory \(not a cut\)/);
  assert.match(text, /Minimum local reduction by arithmetic: 15\.15 mm/);
  assert.match(text, /Forstner bit/);
  assert.match(text, /remaining material strength are unverified/);
});

void test('PDF and underside SVG retain explicit blind-pocket measurements', async () => {
  const d = setRecessPocket(applyButtonProfile(defaultDesign(), 'b1', 'sanwa-obsf-30'), 'b1', {
    diameter: 1.5,
    depth: 0.625,
  });
  const svg = exportSvg(d, 'clearance');
  assert.match(svg, /data-recess-pocket="b1"/);
  assert.match(svg, /P 15\.875 mm/);
  assert.doesNotMatch(exportSvg(d, 'drill'), /data-recess-pocket/);
  const doc = await pdf.PDFDocument.load(await buildPlan(d, pdf, 'in'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  const text = contents.join(' ');
  assert.match(text, /planned blind recess/);
  assert.match(text, /diameter 1\.5 in, depth below underside 0\.625 in/);
  assert.match(text, /remaining material 0\.125 in/);
  assert.match(text, /structural strength/);
});

void test('PDF distinguishes through and blind mounting operations with measured centers and depths', async () => {
  const d = setMountingHoles(defaultDesign(), 'stick', [
    { kind: 'through', diameter: 0.125, offsetX: -1.5, offsetY: -1.5 },
    { kind: 'blind', diameter: 0.2, offsetX: 1.5, offsetY: 1.5, depth: 0.25 },
  ]);
  const doc = await pdf.PDFDocument.load(await buildPlan(d, pdf, 'in'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  const text = contents.join(' ');
  assert.match(
    text,
    /mounting hole 1: through mounting hole, center X 2\.75 in, Y 4\.6 in, diameter 0\.125 in/,
  );
  assert.match(
    text,
    /mounting hole 2: blind from underside, depth 0\.25 in, center X 5\.75 in, Y 7\.6 in, diameter 0\.2 in/,
  );
});

void test('PDF draws round-ended through slots and records both operation schedules', async () => {
  const d = setMountingHoles(defaultDesign(), 'stick', [
    {
      kind: 'through',
      diameter: 0.2,
      offsetX: -1.5,
      offsetY: -1.5,
      slot: { length: 0.8, angle: 45 },
    },
    {
      kind: 'blind',
      diameter: 0.25,
      offsetX: 1.5,
      offsetY: 1.5,
      depth: 0.25,
      slot: { length: 1, angle: 90 },
    },
  ]);
  const doc = await pdf.PDFDocument.load(await buildPlan(d, pdf, 'in'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  const text = contents.join(' ');
  assert.match(text, /mounting slot 1: through mounting slot/);
  assert.match(text, /width 0\.2 in, overall length 0\.8 in, angle 45 deg clockwise/);
  assert.match(text, /mounting slot 2: blind from underside, depth 0\.25 in/);
  assert.match(text, /width 0\.25 in, overall length 1 in, angle 90 deg clockwise/);
});

void test('PDF identifies independent and group-linked panel pocket operations', async () => {
  const d = setPanelPockets(defaultDesign(), [
    {
      id: 'manual',
      label: 'Manual pocket',
      x: 5,
      y: 3,
      width: 2,
      height: 2,
      radius: 1,
      depth: 0.25,
    },
  ]);
  const doc = await pdf.PDFDocument.load(await buildPlan(d, pdf, 'in'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  const text = contents.join(' ');
  assert.match(text, /Manual pocket: planned blind panel pocket, center X 5 in, Y 3 in/);
  assert.match(text, /width 2 in, height 2 in, corner radius 1 in/);
  assert.match(text, /remaining material 0\.5 in/);
  assert.match(text, /Independent manual pocket/);
});

void test('PDF reports the actual offset recess center rather than the primary opening', async () => {
  const d = setRecessPocket(defaultDesign(), 'b1', {
    diameter: 2,
    depth: 0.5,
    offset: { x: 0.125, y: -0.125 },
  });
  const part = d.parts.find((p) => p.id === 'b1');
  assert.ok(part);
  const doc = await pdf.PDFDocument.load(await buildPlan(d, pdf, 'in'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  assert.ok(
    contents
      .join(' ')
      .includes(
        'planned blind recess, center X ' +
          Math.round((part.x + 0.125) * 10000) / 10000 +
          ' in, Y ' +
          Math.round((part.y - 0.125) * 10000) / 10000 +
          ' in',
      ),
  );
});

void test('PDF records measured plate dimensions and unknown thickness separately from cuts', async () => {
  const d = setMountingPlate(defaultDesign(), 'stick', {
    width: 3,
    depth: 2,
    offsetX: 0.25,
    offsetY: 0,
    angle: 45,
    thickness: null,
  });
  const doc = await pdf.PDFDocument.load(await buildPlan(d, pdf, 'in'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  const text = contents.join(' ');
  assert.match(text, /mounting plate \(hardware, not a cut\), 3 in x 2 in/);
  assert.match(text, /offsets X 0\.25 in, Y 0 in, angle 45 deg clockwise, thickness Unknown/);
});

void test('patterned PDF includes a separate appearance preview from the same rendered snapshot', async () => {
  const design = setPanelPattern(defaultDesign(), diagonalBands());
  const { width, height } = pngDimensions(design);
  const png = await sharp(Buffer.from(svgDocument(design)))
    .resize(width, height)
    .png()
    .toBuffer();
  const original = await pdf.PDFDocument.load(
    await buildPlan(setPanelPattern(design, undefined), pdf),
  );
  const doc = await pdf.PDFDocument.load(await buildPlan(design, pdf, 'in', png));
  assert.equal(doc.getPageCount(), original.getPageCount() + 1);
  const preview = doc.getPage(doc.getPageCount() - 1);
  const resources = preview.node.Resources();
  assert.ok(resources);
  const images = resources.lookup(pdf.PDFName.of('XObject'), pdf.PDFDict);
  assert.equal(images.keys().length, 1);
  const image = doc.context.lookup(images.values()[0]);
  assert.ok(image instanceof pdf.PDFRawStream);
  assert.equal(image.dict.lookup(pdf.PDFName.of('Width'), pdf.PDFNumber).asNumber(), width);
  assert.equal(image.dict.lookup(pdf.PDFName.of('Height'), pdf.PDFNumber).asNumber(), height);
  for (const page of doc.getPages().slice(0, -1)) {
    const resources = page.node.Resources();
    const xobjects = resources?.lookupMaybe(pdf.PDFName.of('XObject'), pdf.PDFDict);
    assert.equal(xobjects?.keys().length ?? 0, 0);
  }
});

void test('decal-only artwork rasterizes at physical positions, clips at rounded corners and adds a PDF preview', async () => {
  const { setPanelDecals } = await import('../../.build/editor/edit-model.mjs');
  const { artworkSvg } = await import('../../.build/editor/exports.mjs');
  const base = defaultDesign();
  base.panel.radius = 1;
  base.panel.color = '#101010';
  const design = setPanelDecals(base, [
    {
      id: 'red',
      kind: 'shape',
      shape: 'circle',
      x: 3,
      y: 3,
      size: 2,
      angle: 0,
      color: '#ff0000',
      opacity: 1,
    },
    {
      id: 'edge',
      kind: 'shape',
      shape: 'square',
      x: 0,
      y: 0,
      size: 2,
      angle: 0,
      color: '#00ff00',
      opacity: 1,
    },
  ]);
  const width = 1800,
    height = 1200;
  const raster = await sharp(Buffer.from(artworkSvg(design)))
    .resize(width, height)
    .ensureAlpha()
    .raw()
    .toBuffer();
  const pixel = (x: number, y: number) =>
    Array.from(raster.subarray((y * width + x) * 4, (y * width + x) * 4 + 4));
  assert.deepEqual(pixel(300, 300), [255, 0, 0, 255]);
  assert.deepEqual(pixel(500, 300), [16, 16, 16, 255]);
  assert.equal(pixel(0, 0)[3], 0);
  const png = await sharp(Buffer.from(svgDocument(design)))
    .resize(width, height)
    .png()
    .toBuffer();
  const plain = await pdf.PDFDocument.load(await buildPlan(setPanelDecals(design, []), pdf));
  const plan = await pdf.PDFDocument.load(await buildPlan(design, pdf, 'in', png));
  assert.equal(plan.getPageCount(), plain.getPageCount() + 1);
  const preview = plan.getPage(plan.getPageCount() - 1);
  const images = preview.node.Resources()?.lookup(pdf.PDFName.of('XObject'), pdf.PDFDict);
  assert.equal(images?.keys().length, 1);
  const image = plan.context.lookup(images?.values()[0]);
  assert.ok(image instanceof pdf.PDFRawStream);
  assert.equal(image.dict.lookup(pdf.PDFName.of('Width'), pdf.PDFNumber).asNumber(), width);
  assert.equal(image.dict.lookup(pdf.PDFName.of('Height'), pdf.PDFNumber).asNumber(), height);
});

void test('fabrication outputs disclose unresolved references without changing openings', async () => {
  const base = defaultDesign();
  const documented = applyButtonProfile(base, 'b1', 'il-a0201');
  const partial = applyButtonProfile(documented, 'b2', 'sanwa-obsf-30');
  const modified = applyButtonProfile(partial, 'b3', 'il-a0201');
  const design = {
    ...modified,
    version: 2 as const,
    parts: [
      ...modified.parts.map((p) =>
        p.id === 'b3'
          ? { ...p, hole: 1 }
          : p.id === 'b4'
            ? { ...p, hardwareProfileId: 'future-model' }
            : p,
      ),
      createPart('spinner', 'spin', 4, 10),
    ],
  };
  const before = structuredClone(design);
  const drill = exportSvg(design, 'drill');
  assert.match(drill, /Unreferenced controls: 6/);
  assert.match(drill, /Unavailable references: 1/);
  assert.match(drill, /Modified reference dimensions: 1/);
  assert.match(drill, /Incomplete reference dimensions: 1/);
  assert.match(drill, /Unknown openings omitted: 1/);
  assert.match(drill, /Physical fit is not qualified/);
  assert.doesNotMatch(drill, /data-part="spin"/);
  assert.match(drill, /data-part="b3"[^]*?<circle[^>]*r="0.5"/);
  assert.match(exportSvg(design, 'clearance'), /Unreferenced controls: 6/);
  assert.doesNotMatch(exportSvg(design, 'layout'), /Unreferenced controls:/);
  const plan = await pdf.PDFDocument.load(await buildPlan(design, pdf, 'mm'));
  const contents: string[] = [];
  for (const page of plan.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => plan.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  assert.match(contents.join(' '), /Unreferenced controls: 6/);
  assert.match(contents.join(' '), /outside the documented maximum 3.9 mm/);
  assert.deepEqual(design, before);
});

void test('fabrication review distinguishes deck evidence and preserves manual openings', async () => {
  const { fabricationReview } = await import('../../.build/editor/hardware/fabrication-review.mjs');
  const base = {
    ...defaultDesign(),
    version: 2 as const,
    parts: [createPart('trackball', 'ball', 5, 5), createPart('spinner', 'spin', 13, 5)],
  };
  const referenced = applyDeckReference(
    applyDeckReference(base, 'ball', 'ultimarc-u-trak', 'without-trim-mm'),
    'spin',
    'ultimarc-spintrak',
    'large',
  );
  assert.match(fabricationReview(referenced), /Unreferenced controls: 0/);
  assert.match(fabricationReview(referenced), /Incomplete reference dimensions: 1/);
  assert.match(fabricationReview(referenced), /Unknown openings omitted: 1/);
  const changed = {
    ...referenced,
    parts: referenced.parts.map((p) => (p.id === 'ball' ? { ...p, hole: 2.8 } : p)),
  };
  assert.match(fabricationReview(changed), /Modified reference dimensions: 1/);
  const missing = {
    ...changed,
    parts: changed.parts.map((p) =>
      p.id === 'spin'
        ? { ...p, deckReference: { profileId: 'future-spinner', optionId: 'future-knob' }, hole: 1 }
        : p,
    ),
  };
  assert.match(fabricationReview(missing), /Unavailable references: 1/);
  assert.match(fabricationReview(missing), /Unknown openings: 0/);
  assert.match(exportSvg(missing, 'drill'), /data-part="spin"[^]*?<circle[^>]*r="0.5"/);
  assert.match(fabricationReview({ ...base, parts: [] }), /Physical fit is not qualified/);
});

void test('clearance allowances add review information but not machining or appearance geometry', async () => {
  const { normalizeDesign } = await import('../../.build/editor/model.mjs');
  const base = normalizeDesign({ ...defaultDesign(), version: 11 });
  const d = normalizeDesign({
    ...base,
    clearances: { surfaceGap: 0.5, surfaceEdge: 0.25, undersideGap: 0.25, undersideEdge: null },
  });
  const noDescription = (svg: string) => svg.replace(/<desc>[^]*?<\/desc>/g, '');
  for (const mode of ['drill', 'clearance'] as const) {
    const out = exportSvg(d, mode);
    assert.match(out, /Planning clearance checks/);
    assert.match(out, /footprint unknown/);
    assert.equal(noDescription(out), noDescription(exportSvg(base, mode)));
  }
  assert.equal(exportSvg(d, 'layout'), exportSvg(base, 'layout'));
  const doc = await pdf.PDFDocument.load(await buildPlan(d, pdf, 'mm'));
  const contents: string[] = [];
  for (const page of doc.getPages()) {
    const streams = page.node.Contents();
    const objects =
      streams instanceof pdf.PDFArray
        ? streams.asArray().map((entry) => doc.context.lookup(entry))
        : [streams];
    for (const stream of objects)
      if (stream instanceof pdf.PDFRawStream) {
        const operators = Buffer.from(pdf.decodePDFRawStream(stream).decode()).toString('ascii');
        for (const match of operators.matchAll(/<([a-f0-9]+)> Tj/gi))
          contents.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
      }
  }
  assert.match(contents.join(' '), /Planning clearance checks: surface gap 12.7 mm/);
  assert.match(contents.join(' '), /9 footprint unknown/);
});

void test('actual-size print plan covers asymmetric panels at 72 points per inch and never shrinks a single sheet', async () => {
  const { planPrint, PRINT_PAPERS } = await import('../../.build/editor/editor/print-model.mjs');
  const panel = { width: 18, depth: 12 };
  const options = {
    paper: 'letter',
    orientation: 'portrait',
    mode: 'tiled',
    kind: 'drill',
    margin: 0.25,
    overlap: 0.5,
    units: 'in',
  } as const;
  const plan = planPrint(panel, options);
  assert.equal(plan.columns, 3);
  assert.equal(plan.rows, 2);
  assert.equal(plan.tiles.length, 6);
  assert.equal(plan.contentWidth, 7.75);
  assert.equal(plan.contentHeight, 8.5);
  assert.equal(plan.tiles[1]?.x, 7.125);
  assert.equal(plan.tiles[3]?.y, 7.875);
  const a4 = planPrint(
    { width: 35, depth: 11 },
    { ...options, paper: 'a4', orientation: 'landscape', units: 'mm' },
  );
  assert.ok(a4.tiles.length > 1);
  assert.equal(a4.paperWidth, 297 / 25.4);
  assert.equal(a4.paperHeight, 210 / 25.4);
  assert.throws(() => planPrint(panel, { ...options, mode: 'single' }), /does not fit/);
  const large = planPrint(panel, {
    ...options,
    paper: '18x24',
    orientation: 'landscape',
    mode: 'single',
  });
  assert.equal(large.tiles.length, 1);
  assert.equal(large.paperWidth, 24);
  assert.equal(large.paperHeight, 18);
  assert.ok(PRINT_PAPERS.some((p) => p.id === '30x42'));
  for (const bad of [
    { ...options, margin: -1 },
    { ...options, overlap: 0 },
    { ...options, overlap: 100 },
    { ...options, paper: 'bad' },
  ]) {
    assert.throws(() => planPrint(panel, bad as typeof options));
  }
});

void test('actual-size drilling PDF uses exact sheet boxes, vector circles and separate calibration square', async () => {
  const { buildActualSizePdf } = await import('../../.build/editor/editor/print-pdf.mjs');
  const d = {
    ...defaultDesign(),
    version: 3 as const,
    parts: [
      {
        ...createPart('button', 'known', 2, 3),
        hole: 1,
        mounts: [
          { kind: 'through' as const, diameter: 0.25, offsetX: 2, offsetY: 1 },
          { kind: 'blind' as const, diameter: 0.25, offsetX: 2, offsetY: 2, depth: 0.2 },
        ],
      },
      createPart('spinner', 'unknown', 10, 8),
    ],
  };
  const options = {
    paper: '18x24',
    orientation: 'landscape',
    mode: 'single',
    kind: 'drill',
    margin: 0.25,
    overlap: 0.5,
    units: 'mm',
  } as const;
  const out = await buildActualSizePdf(d, pdf, options);
  const doc = await pdf.PDFDocument.load(out);
  assert.equal(doc.getPageCount(), 1);
  assert.deepEqual(doc.getPage(0).getSize(), { width: 1728, height: 1296 });
  assert.equal(doc.catalog.getViewerPreferences()?.getPrintScaling(), pdf.PrintScaling.None);
  const streams = doc.getPage(0).node.Contents();
  const objects =
    streams instanceof pdf.PDFArray
      ? streams.asArray().map((entry) => doc.context.lookup(entry))
      : [streams];
  const content = objects
    .filter((s) => s instanceof pdf.PDFRawStream)
    .map((s) => Buffer.from(pdf.decodePDFRawStream(s).decode()).toString('ascii'))
    .join('\n');
  assert.match(content, /0 0 m\n0 72 l\n72 72 l\n72 0 l\nh/);
  // The 1-inch opening is centered at (360,889.2) on the
  // 24 x 18-inch sheet. Its left/right extents differ by 72 pt.
  assert.match(content, /72 0 0 -72 0 0 cm/);
  assert.match(content, /324 889\.2 m/);
  assert.match(content, /396 889\.2 c/);
  // Through mount at (504,817.2), radius 9pt. The blind mount
  // would have been at (504,745.2), but is not a drilling operation.
  assert.match(content, /495 817\.2 m/);
  assert.doesNotMatch(content, /495 745\.2 m/);
  assert.match(doc.getSubject() ?? '', /Unreferenced controls: 2/);
  const words = Array.from(content.matchAll(/<([a-f0-9]+)> Tj/gi), (m) =>
    Buffer.from(m[1] ?? '', 'hex').toString('latin1'),
  ).join(' ');
  assert.match(words, /100%/);
  assert.match(words, /25.4 mm/);
  assert.match(words, /Unknown openings omitted: 1/);
  assert.match(words, /NOT QUALIFIED/);
  assert.doesNotMatch(content, / Do\n/);
  const tiled = await pdf.PDFDocument.load(
    await buildActualSizePdf(d, pdf, {
      ...options,
      paper: 'letter',
      orientation: 'portrait',
      mode: 'tiled',
    }),
  );
  assert.equal(tiled.getPageCount(), 6);
  assert.deepEqual(tiled.getPage(0).getSize(), { width: 612, height: 792 });
  const invalid = { ...d, parts: [{ ...createPart('button', 'outside', 0.2, 2), hole: 1 }] };
  await assert.rejects(() => buildActualSizePdf(invalid, pdf, options), /outside the panel/);
});

void test('artwork PDF keeps raster pixels and physical placement separate from drilling vectors', async () => {
  const { buildActualSizePdf } = await import('../../.build/editor/editor/print-pdf.mjs');
  const { artworkRasterSize } = await import('../../.build/editor/editor/print-model.mjs');
  const d = setPanelPattern(defaultDesign(), diagonalBands());
  const options = {
    paper: '18x24',
    orientation: 'landscape',
    mode: 'single',
    kind: 'artwork',
    margin: 0.25,
    overlap: 0.5,
    units: 'in',
  } as const;
  const size = artworkRasterSize(d.panel);
  assert.deepEqual(size, { width: 2700, height: 1800, ppi: 150 });
  const large = artworkRasterSize({ width: 60, depth: 60 });
  assert.ok(large.width * large.height <= 12_000_000);
  assert.ok(large.ppi < 150);
  const png = await sharp({
    create: { width: size.width, height: size.height, channels: 3, background: '#228833' },
  })
    .png()
    .toBuffer();
  const doc = await pdf.PDFDocument.load(await buildActualSizePdf(d, pdf, options, png));
  const page = doc.getPage(0),
    stream = page.node.Contents();
  const objects =
    stream instanceof pdf.PDFArray
      ? stream.asArray().map((entry) => doc.context.lookup(entry))
      : [stream];
  const content = objects
    .filter((s) => s instanceof pdf.PDFRawStream)
    .map((s) => Buffer.from(pdf.decodePDFRawStream(s).decode()).toString('ascii'))
    .join('\n');
  assert.match(content, /1296 0 0 864 0 0 cm/);
  assert.match(content, / Do\n/);
  assert.doesNotMatch(content, /72 0 0 -72 0 0 cm/);
  const words = Array.from(content.matchAll(/<([a-f0-9]+)> Tj/gi), (m) =>
    Buffer.from(m[1] ?? '', 'hex').toString('latin1'),
  ).join(' ');
  assert.match(words, /NOT A CUTTING TEMPLATE/);
  assert.match(words, /150 ppi/);
  await assert.rejects(() => buildActualSizePdf(d, pdf, options), /Rendered artwork/);
  await assert.rejects(
    () => buildActualSizePdf(defaultDesign(), pdf, options, png),
    /No panel artwork/,
  );
  const small = await sharp({ create: { width: 32, height: 32, channels: 3, background: 'red' } })
    .png()
    .toBuffer();
  await assert.rejects(() => buildActualSizePdf(d, pdf, options, small), /resolution/);
});
