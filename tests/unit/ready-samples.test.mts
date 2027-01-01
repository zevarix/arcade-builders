import test from 'node:test';
import assert from 'node:assert/strict';
import * as pdf from 'pdf-lib';
import { required } from '../tooling-helpers.mts';
import { defaultDesign, setRecessPocket } from '../../.build/editor/model.mjs';
import { setMountingHoles, setPanelPockets } from '../../.build/editor/edit-model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { template } from '../../.build/editor/editor/construction-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { machiningTargets } from '../../.build/editor/editor/machining-cabinet.mjs';
import { controlKey, blankHardware } from '../../.build/editor/editor/ready-hardware.mjs';
import { newFabrication } from '../../.build/editor/editor/ready-fabrication-model.mjs';
import {
  newWorkshop,
  readWorkshop,
  workshopDigest,
} from '../../.build/editor/editor/ready-record.mjs';
import { observationDay } from '../../.build/editor/editor/qualification-record.mjs';
import {
  samplePlans,
  sampleMeasures,
  recordSample,
  readSamples,
} from '../../.build/editor/editor/ready-sample-model.mjs';
import { samplePdf } from '../../.build/editor/editor/ready-sample-pdf.mjs';

const identity = 'd'.repeat(64);
const dock = () => buildLegend(required(legends.find((l) => l.id === 'dock-32')));
function content(doc: pdf.PDFDocument, page = 0) {
  const streams = doc.getPage(page).node.Contents();
  assert.ok(streams instanceof pdf.PDFArray);
  return streams
    .asArray()
    .map((s) => doc.context.lookup(s))
    .filter((s) => s instanceof pdf.PDFRawStream)
    .map((s) => Buffer.from(pdf.decodePDFRawStream(s).decode()).toString('ascii'))
    .join('\n');
}

void test('Cleat and joint test pieces keep real width and depth, distinguish projection and withhold impossible cuts', async () => {
  const c = structuredClone(await newCabinet(true));
  c.construction = {
    stock: {},
    operations: [
      template('left', 'cleat'),
      template('left', 'dado'),
      template('right', 'rabbet'),
      { ...template('right', 'groove'), width: 9 },
      template('left', 'screw'),
    ],
  };
  const w = newWorkshop(c, identity);
  const samples = samplePlans(c, w);
  assert.equal(samples.length, 5);
  assert.match(sampleMeasures(required(samples[0]), 'mm').join(' '), /Projection 19.05 mm/);
  const dado = required(samples[1]);
  assert.deepEqual([dado.width, dado.height, dado.depth], [0.75, 3, 0.25]);
  assert.match(dado.holds.join(' '), /mating scrap/);
  assert.equal(samples[2]?.profile, 'edge');
  assert.equal(samples[3]?.printable, false);
  assert.equal(samples[4]?.width, 0.125);
  required(w.parts[0]).thickness = 0.25;
  assert.equal(samplePlans(c, w)[1]?.printable, false);
});

void test('Recess, rounded shared pocket and rotated slot yield distinct local geometry, never a panel template', async () => {
  const base = setRecessPocket(defaultDesign(), 'stick', { diameter: 1.5, depth: 0.25 });
  const mounted = setMountingHoles(base, 'stick', [
    {
      kind: 'blind',
      diameter: 0.125,
      offsetX: 2,
      offsetY: 0,
      depth: 0.2,
      slot: { angle: 45, length: 0.375 },
    },
  ]);
  const d = setPanelPockets(mounted, [
    { id: 'test', label: 'Floor', width: 3, height: 2, x: 3, y: 2, radius: 0.5, depth: 0.3 },
  ]);
  const c = await newCabinet(true, d);
  const w = newWorkshop(c, identity);
  const plans = samplePlans(c, w);
  assert.deepEqual(
    plans.filter((p) => p.kind === 'Pocket').map((p) => [p.width, p.height, p.radius, p.depth]),
    [
      [3, 2, 0.5, 0.3],
      [1.5, 1.5, 0.75, 0.25],
    ],
  );
  const slot = required(plans.find((p) => p.id.endsWith('M1')));
  assert.deepEqual([slot.width, slot.height, slot.depth], [0.375, 0.125, 0.2]);
  assert.ok(slot.holds.length);
  for (const id of [slot.id, 'T1P1']) {
    const doc = await pdf.PDFDocument.load(await samplePdf(c, w, 'mm', identity, pdf, id));
    assert.equal(doc.getPageCount(), 1);
    assert.match(content(doc), / c\n/);
  }
});

void test('Both sticks retain independent stock, hardware and dated scrap history. No full-build checks are changed', async () => {
  const c = await dock(),
    w = newWorkshop(c, identity);
  w.fabrication = newFabrication(c);
  required(w.fabrication.cases[1]).top = { thickness: 0.5, material: 'Maple', source: 'Offcut' };
  const secondTarget = required(machiningTargets(c)[1]);
  const replacement = blankHardware(controlKey(secondTarget, 'stick'), w.cabinet);
  replacement.supply = 'Substitute';
  replacement.model = 'Replacement lever';
  w.hardware = [replacement];
  const plans = samplePlans(c, w);
  for (const slot of [0, 1]) assert.equal(plans.filter((p) => p.slot === slot).length, 9);
  assert.equal(plans.find((p) => p.slot === 0)?.thickness, 0.75);
  const second = required(plans.find((p) => p.slot === 1));
  assert.equal(second.thickness, 0.5);
  assert.equal(second.hardware, 'Replacement lever');
  assert.equal(plans.filter((p) => p.hardware === replacement.model).length, 1);
  assert.match(second.holds.join(' '), /substitute/);
  assert.match(second.holds.join(' '), /differs/);
  const revision = await workshopDigest(w);
  const result = {
    id: second.id,
    revision,
    scale: true,
    date: observationDay(),
    outcome: 'Fits sample' as const,
    note: 'Rim seats on paper',
  };
  const initial = structuredClone(w);
  assert.throws(() => recordSample(w, { ...result, scale: false }), /both axes/);
  recordSample(w, result);
  assert.deepEqual(w, { ...initial, samples: [result] });
  assert.deepEqual(readWorkshop(JSON.stringify(w), c, identity), w);
  assert.equal(await workshopDigest(w), revision);
  replacement.model = 'Another replacement';
  assert.notEqual(await workshopDigest(w), revision);
  replacement.model = 'Replacement lever';
  required(w.fabrication.cases[1]).top.thickness = 0.75;
  assert.notEqual(await workshopDigest(w), revision);
  for (const change of [
    { id: 'T3C1B' },
    { revision: 'a' },
    { note: 'a\nb' },
    { outcome: 'Passed' },
    { date: '3000-01-01' },
    { scale: 'yes' },
    { junk: false },
  ])
    assert.throws(() => readSamples([{ ...result, ...change }], c, w));
});

void test('Actual-size sample drawings carry revision and X/Y calibration at 72 points per inch on Letter and A4', async () => {
  const c = await dock(),
    w = newWorkshop(c, identity);
  const revision = await workshopDigest(w);
  for (const unit of ['in', 'mm'] as const) {
    const doc = await pdf.PDFDocument.load(await samplePdf(c, w, unit, revision, pdf));
    assert.equal(doc.getPageCount(), 20);
    assert.equal(doc.getSubject(), revision);
    assert.equal(doc.catalog.getViewerPreferences()?.getPrintScaling(), pdf.PrintScaling.None);
    assert.equal(doc.getPage(0).getSize().width, (unit === 'in' ? 8.5 : 210 / 25.4) * 72);
    for (const i of [0, 2, 11]) assert.match(content(doc, i), /0 0 m\n0 72 l\n72 72 l\n72 0 l\nh/);
    assert.match(content(doc), /108 0 l\n108 216 l\n0 216 l/);
    assert.match(content(doc, 2), /81 40.5 c/);
  }
  await assert.rejects(samplePdf(c, w, 'in', revision, pdf, 'missing'), /Select a sample/);
});

void test('The largest single-sheet profile stays full size. Oversize features carry a hold without a path', async () => {
  const pocket = {
    id: 'p1',
    label: 'Witness',
    x: 4,
    y: 3,
    width: 5.5,
    height: 4,
    depth: 0.125,
    radius: 0,
  };
  const c = await newCabinet(
    true,
    setPanelPockets(defaultDesign(), [pocket, { ...pocket, id: 'p2', x: 12, width: 5.501 }]),
  );
  const w = newWorkshop(c, identity);
  for (const unit of ['in', 'mm'] as const) {
    const doc = await pdf.PDFDocument.load(await samplePdf(c, w, unit, identity, pdf));
    assert.match(content(doc, 0), /396 0 l\n396 288 l\n0 288 l/);
    assert.doesNotMatch(content(doc, 1), /396.* 288 l/);
    const notes = Array.from(content(doc, 1).matchAll(/<([a-f0-9]+)> Tj/gi), (r) =>
      Buffer.from(r[1] ?? '', 'hex').toString('ascii'),
    ).join(' ');
    assert.match(notes, /NO PATTERN/);
    assert.match(notes, /No scaled substitute/);
  }
});

void test('Unsafe fastener projections and impossible mating joints stay paper only in the preview and PDF', async () => {
  const c = structuredClone(await newCabinet(true));
  c.construction = {
    stock: {},
    operations: [template('left', 'screw'), template('right', 'dado')],
  };
  const w = newWorkshop(c, identity);
  for (const i of [0, 1, 2])
    Object.assign(required(w.parts[i]), {
      material: 'Birch',
      source: 'Measured offcut',
      basis: 'Measured',
      thickness: i === 2 ? 1 : 0.75,
    });
  const screw = required(w.joints.screws[0]);
  Object.assign(screw, { length: 1.25, entry: 0.25, stock: 0.75, pilot: 0.25, diameter: 0.19 });
  Object.assign(required(w.joints.pairs[0]), { target: 2, gap: 0.3 });
  const saved = readWorkshop(JSON.stringify(w), c, identity);
  const plans = samplePlans(c, saved);
  const screwHolds = required(plans[0]).holds.join(' ');
  assert.match(screwHolds, /Tip projects by 0.25 in/);
  assert.match(screwHolds, /Pilot ends before tip/);
  assert.match(required(samplePlans(c, saved, 'mm')[0]).holds.join(' '), /Tip projects by 6.35 mm/);
  const jointHolds = required(plans[1]).holds.join(' ');
  assert.match(jointHolds, /Mating stock is thicker/);
  assert.match(jointHolds, /Clearance leaves no engagement/);
  const file = await pdf.PDFDocument.load(
    await samplePdf(c, saved, 'in', await workshopDigest(saved), pdf),
  );
  for (const [index, issue] of [/Tip projects by/, /Clearance leaves no engagement/].entries()) {
    const printed = Array.from(content(file, index).matchAll(/<([a-f0-9]+)> Tj/gi), (m) =>
      Buffer.from(m[1] ?? '', 'hex').toString('ascii'),
    ).join(' ');
    assert.match(printed, /HOLD - PAPER ONLY/);
    assert.match(printed, issue);
  }
  screw.length = 0.5;
  assert.deepEqual(required(samplePlans(c, w)[0]).holds, []);
});
