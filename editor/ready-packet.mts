import { samplePdf } from './ready-sample-pdf.mjs';
import { outstanding as checksLeft } from './qualification-checks.mjs';
import { cabinetMachining, machiningPacketAssets } from './machining-guide.mjs';
import { fitSheet } from './qualification-guide.mjs';
import { storeZip, type ZipEntry } from './archive.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import { templateChoices, template, templateTitle } from './ready-templates-model.mjs';
import { templatePdf } from './ready-templates-pdf.mjs';
import { planTiles, type PrintOptions } from './print-model.mjs';
import { reviewWorkshop, benchReport, preflight } from './ready-review.mjs';
import { readWorkshop, workshopDigest, type Workshop } from './ready-record.mjs';
import { sequencePage, sequenceReport } from './ready-sequence-model.mjs';
import { layoutSummary } from './blank-layout.mjs';
import { paragraph, section, type Unit } from './plan-document.mjs';

// Both print bundles receive the validated Workshop paired with this cabinet.
// Delay each page until requested so an export can omit whole categories.
export async function shopDocuments(doc: Cabinet, w: Workshop, unit: Unit, revision: string) {
  const findings = await preflight(doc, unit);
  const plan = reviewWorkshop(doc, w, unit, revision);
  const holds = [...plan.issues, ...plan.gates.missing, ...findings];
  const outstanding = checksLeft(w, revision);
  if (outstanding) holds.unshift(outstanding + ' physical checks outstanding.');
  const report = sequenceReport(plan.layout, unit, plan.labels, holds);
  return {
    summary: () =>
      section('Private workshop · parts and stock') +
      paragraph('Workshop revision · ' + revision) +
      paragraph(
        layoutSummary(plan.layout) + ' · ' + plan.manifest.cuts.length + ' framing pieces',
      ) +
      paragraph(
        plan.gates.materials +
          ' · ' +
          plan.gates.construction +
          ' · ' +
          outstanding +
          ' physical checks outstanding. Verify in the shop.',
      ),
    bench: () => benchReport(doc, w, unit, revision, findings),
    sequence: (labels = false) => sequencePage(report, revision, labels),
  };
}

// Generate everything from one validated pair. No external assets, costs or links
// are required to read the printed packet at the bench.
export async function shopPacket(
  c: Cabinet,
  work: Workshop,
  unit: Unit,
  lib: Parameters<typeof templatePdf>[3],
) {
  const { doc, json, digest } = await cabinetSnapshot(c);
  const w = readWorkshop(JSON.stringify(work), doc, digest);
  const revision = await workshopDigest(w);
  const pages = await shopDocuments(doc, w, unit, revision);
  const entries: ZipEntry[] = [];
  const add = (name: string, text: string) =>
    entries.push({ name, data: new TextEncoder().encode(text) });
  add('cabinet.json', json);
  add('workshop.json', JSON.stringify(w));
  add('01-stock-and-assembly.html', pages.bench());
  add('02-sheet-cuts.html', pages.sequence());
  add('03-labels.html', pages.sequence(true));
  add('04-fit-sheet.html', fitSheet(doc, w, unit, revision));
  add('05-machining.html', cabinetMachining(doc, unit, digest, revision));
  entries.push({
    name: '06-scrap-samples.pdf',
    data: new Uint8Array(await samplePdf(doc, w, unit, revision, lib)),
  });
  const opts: PrintOptions = {
    paper: unit === 'mm' ? 'a4' : 'letter',
    orientation: 'portrait',
    mode: 'tiled',
    kind: 'drill',
    units: unit,
    margin: 0.5,
    overlap: 0.5,
  };
  let tiles = 0;
  const deckAssets = machiningPacketAssets(doc, unit);
  const deckFiles: string[] = [];
  for (const f of deckAssets?.files ?? []) {
    const path = 'deck-dxf-' + f.name;
    add(path, f.content);
    deckFiles.push(path);
  }
  const notes = [
    'Arcade Builders · Private shop packet',
    doc.label,
    'Cabinet ' + digest,
    'Workshop ' + revision,
    '',
    'Start with 01-stock-and-assembly.html. Check open items before using the cut sequence and labels.',
    'Use 04-fit-sheet.html for a dry fit. Record actual observations in Build qualification.',
    'Review each panel in 05-machining.html. Layout diameters are not opening sizes.',
    ...(deckAssets ? [deckAssets.summary] : []),
    ...(deckFiles.length ? ['Player deck DXF & manifest · ' + deckFiles.join(', ')] : []),
    'Use the First build steps in 01-stock-and-assembly.html for handoff. Check both axes in 06-scrap-samples.pdf at actual size before using scrap.',
    'For a portable job, open cabinet.json first and then workshop.json in Workshop Ready.',
    'Planning copy. Sheet totals cover placed parts only. Confirm all hardware, joints, clearances and support.',
    'PDFs show original face geometry for paper fitting, before end and trim adjustments. They are not machine toolpaths.',
    'Use ' +
      (unit === 'mm' ? 'A4' : 'US Letter') +
      ' at 100% (actual size) with scaling off. Print proof.pdf first. Measure the 1 in / 25.4 mm square on both axes.',
    'Verify the assembled dimensions. Do not print the HTML at 1:1.',
    '',
  ];
  let proof = false;
  for (const id of templateChoices(doc)) {
    const title = templateTitle(id);
    let view;
    try {
      view = template(doc, id);
      const size = planTiles(view.width, view.depth, opts);
      if (tiles + size.tiles.length > 600)
        throw Error('Packet tile limit. Export this drawing in 1:1 patterns.');
      tiles += size.tiles.length;
    } catch (e) {
      notes.push(
        title + ' · No pattern · ' + (e instanceof Error ? e.message : 'Check drawing limits.'),
      );
      continue;
    }
    if (!proof) {
      entries.push({
        name: 'proof.pdf',
        data: new Uint8Array(await templatePdf(view, revision, opts, lib, true)),
      });
      proof = true;
    }
    const name = 'pattern-' + id + '.pdf';
    entries.push({ name, data: new Uint8Array(await templatePdf(view, revision, opts, lib)) });
    notes.push(name + ' · ' + title);
  }
  if (!proof) throw Error('No printable face. Check panel measurements or use Bench report.');
  add('read-first.txt', notes.join('\n'));
  return storeZip(entries, 'print');
}
