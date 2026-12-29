import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import * as pdf from 'pdf-lib';
import { setRecessPocket } from '../.build/editor/model.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { cabinetSnapshot } from '../.build/editor/editor/sheet-plan.mjs';
import {
  newWorkshop,
  readWorkshop,
  workshopDigest,
} from '../.build/editor/editor/ready-record.mjs';
import { benchReport, reviewWorkshop } from '../.build/editor/editor/ready-review.mjs';
import { newFabrication } from '../.build/editor/editor/ready-fabrication-model.mjs';
import {
  carrySelected,
  compareWorkshop,
  previousWorkshop,
} from '../.build/editor/editor/ready-carry.mjs';
import { journey } from '../.build/editor/editor/ready-journey.mjs';
import { samplePlans } from '../.build/editor/editor/ready-sample-model.mjs';
import { samplePdf } from '../.build/editor/editor/ready-sample-pdf.mjs';
import { applyMachining, machiningTargets } from '../.build/editor/editor/machining-cabinet.mjs';

type Snapshot = Awaited<ReturnType<typeof cabinetSnapshot>>;
async function verifyDock({ doc, json, digest }: Snapshot) {
  const w = newWorkshop(doc, digest);
  w.fabrication = newFabrication(doc);
  for (const [i, a] of w.fabrication.cases.entries()) {
    a.top = { material: 'Plywood', thickness: 0.75, source: 'Case ' + (i + 1) };
    a.marks[0] = 'Installed';
  }
  w.checks.fill(true);
  const origin = await previousWorkshop(json, JSON.stringify(w));
  const targets = machiningTargets(doc);
  assert.equal(targets.length, 2);
  for (const [index, t] of targets.entries()) {
    const edited = await applyMachining(
      doc,
      t,
      setRecessPocket(t.design, 'stick', { diameter: 1.5, depth: 0.125 }),
    );
    const next = await cabinetSnapshot(edited);
    const fresh = newWorkshop(next.doc, next.digest);
    const rows = compareWorkshop(origin, next.doc, fresh, 'in');
    const other = 1 - index;
    assert.match(rows.find((r) => r.id === 'C' + (index + 1))?.reason ?? '', /revision changed/);
    const kept = carrySelected(origin, next.doc, fresh, new Set(['C' + (other + 1)]));
    assert.equal(kept.fabrication?.cases[other]?.top.source, 'Case ' + (other + 1));
    assert.equal(kept.fabrication?.cases[index]?.top.source, '');
    assert.ok(kept.fabrication?.cases.every((a) => a.marks.every((m) => m === 'Pending')));
    assert.ok(kept.checks.every((x) => !x));
    assert.deepEqual(
      samplePlans(next.doc, kept)
        .filter((s) => s.kind === 'Pocket')
        .map((s) => s.slot),
      [index],
    );
  }
}

export async function firstBuildAudit() {
  assert.equal(legends.length, 51);
  const rows = [
    '| Cabinet | Hardware positions | Case pieces | Receiver and support lines | Sample profiles | Open physical checks |',
    '|---|---:|---:|---:|---:|---:|',
  ];
  let positions = 0,
    profiles = 0,
    pages = 0,
    docks = 0,
    checks = 0;
  for (const legend of legends) {
    const snapshot = await cabinetSnapshot(await buildLegend(legend));
    const { doc, digest } = snapshot;
    const w = newWorkshop(doc, digest);
    const revision = await workshopDigest(w);
    const { hardware, fabrication, issues } = reviewWorkshop(doc, w, 'in');
    const samples = samplePlans(doc, w);
    const dock = doc.mount?.source.kind === 'arcade-builders-dock';
    const cases = fabrication.rows.filter((r) => r.id.startsWith('C')).length;
    const receiver = fabrication.rows.filter((r) => r.id.startsWith('RX')).length;
    assert.equal(cases, dock ? 12 : 0);
    assert.equal(receiver, dock ? 3 : 0);
    assert.equal(new Set(samples.map((p) => p.id)).size, samples.length);
    assert.equal(hardware.measured + hardware.installed, 0);
    assert.ok([...hardware.holds, ...fabrication.holds].every((h) => issues.includes(h)));
    if (dock) {
      docks++;
      for (const slot of [0, 1])
        assert.equal(samples.filter((s) => s.slot === slot && s.kind === 'Mount').length, 9);
      await verifyDock(snapshot);
    }
    w.journey = journey(w, revision);
    w.journey.reviewed[0] = true;
    w.journey.handoff = 'Check <fit> & keep private';
    const restored = readWorkshop(JSON.stringify(w), doc, digest);
    assert.deepEqual(restored, w);
    assert.equal(await workshopDigest(restored), revision);
    assert.ok(restored.checks.every((x) => !x));
    assert.match(
      benchReport(doc, restored, 'in', revision, []),
      /Check &lt;fit&gt; &amp; keep private/,
    );
    for (const unit of ['in', 'mm'] as const) {
      const output = await pdf.PDFDocument.load(await samplePdf(doc, w, unit, revision, pdf));
      assert.equal(output.getSubject(), revision);
      assert.equal(output.getPageCount(), Math.max(1, samples.length));
      assert.equal(output.catalog.getViewerPreferences()?.getPrintScaling(), pdf.PrintScaling.None);
      for (const p of output.getPages()) {
        assert.ok(Math.abs(p.getWidth() - (unit === 'in' ? 612 : 595.28)) < 0.1);
        assert.ok(Math.abs(p.getHeight() - (unit === 'in' ? 792 : 841.89)) < 0.1);
        pages++;
      }
    }
    positions += hardware.total;
    profiles += samples.length;
    checks += w.checks.length;
    rows.push(
      '| ' +
        [legend.title, hardware.total, cases, receiver, samples.length, w.checks.length].join(
          ' | ',
        ) +
        ' |',
    );
  }
  assert.equal(docks, 3);
  return format(
    [
      '# Workshop Ready III · first build audit',
      `All ${legends.length} cabinet presets start with ${positions} hardware positions and ${checks} open physical checks in total. Each private workshop reopened with its handoff and reviewed step intact. No installation or measurement was confirmed by the planner.`,
      `The three dock presets each have two cases, one receiver and two support lines. Each case contributes a top, four walls and a floor outside the cabinet sheet count. Each stick has nine opening profiles. In six separate edits, adding a recess to one joystick blocked carryover for that case and preserved the other case’s selected stock. All confirmations and case progress stayed clear on the new revision.`,
      `${profiles} sample profiles produced ${pages} PDF pages across Letter and A4. The check reads back page counts, paper sizes, workshop identifiers and scaling preferences. Verify both printed axes, actual stock, component fits, joints, clearances and removal travel before using any output in the shop. Unresolved profiles remain paper studies.`,
      rows.join('\n'),
      'Run `npm run audit:first-build` to check the report. After reviewing a catalog change, rebuild the editor and run `node scripts/first-build-audit.mts` to regenerate it.',
    ].join('\n\n'),
    { parser: 'markdown', printWidth: 100 },
  );
}
if (import.meta.main) {
  const path = new URL('../docs/WORKSHOP-READY-III.md', import.meta.url);
  const study = await firstBuildAudit();
  if (process.argv.includes('--check'))
    assert.equal((await readFile(path, 'utf8')).replaceAll('\r\n', '\n'), study);
  else await writeFile(path, study);
  console.log(study.split('\n').slice(0, 8).join('\n'));
}
