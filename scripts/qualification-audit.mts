// The only changed records in this study are temporary copies. Every panel
// uses the same grain rule, margins and kerf in both runs.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import { close, shortKerfs } from '../.build/editor/editor/blank-replay.mjs';
import type { Cabinet } from '../.build/editor/editor/cabinet-model.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import {
  panelFit,
  sheetChoices,
  stockChangeError,
} from '../.build/editor/editor/qualification-fit.mjs';
import {
  inspection,
  newWorkshop,
  readWorkshop,
  type Workshop,
} from '../.build/editor/editor/ready-record.mjs';
import { reviewWorkshop } from '../.build/editor/editor/ready-review.mjs';
import { cutSequence } from '../.build/editor/editor/ready-sequence-model.mjs';
import { cabinetSnapshot } from '../.build/editor/editor/sheet-plan.mjs';

function verify(c: Cabinet, w: Workshop) {
  const saved = readWorkshop(JSON.stringify(w), c, w.cabinet);
  const { layout, labels, purchase, gates } = reviewWorkshop(c, saved, 'in');
  const { sheets, excluded, stock, rows } = layout;
  assert.equal(stock.rotate, false);
  assert.equal(stock.edge, 0.25);
  assert.equal(stock.kerf, 0.125);
  assert.equal(gates.materialReady, false);
  assert.ok(saved.parts.every((p) => p.basis !== 'Measured' && p.grain === 'sheet'));
  assert.equal(saved.checks.length, inspection(c).length);
  assert.ok(saved.checks.every((x) => !x));
  assert.equal(saved.trials?.length ?? 0, 0);
  const placed = new Set<number>();
  const replay = cutSequence(layout);
  for (const [i, sheet] of sheets.entries()) {
    const seq = replay[i];
    assert.ok(seq);
    assert.equal(seq.blanks.size, sheet.parts.length);
    for (const part of sheet.parts) {
      const row = rows[part.index - 1];
      assert.ok(row?.width && row.span && seq.blanks.has(part.index));
      assert.equal(row.label, part.name);
      assert.equal(row.disposition, 'make');
      assert.equal(row.material, sheet.material);
      assert.equal(row.thickness, sheet.thickness);
      assert.ok(!placed.has(part.index) && !part.turned);
      assert.ok(close(part.w, row.width) && close(part.h, row.span));
      placed.add(part.index);
    }
  }
  assert.equal(placed.size + excluded.length, rows.length);
  const cuts = replay.flatMap((s) => s.cuts);
  assert.equal(shortKerfs(cuts, stock.kerf).length, 0);
  assert.equal(layout.shortCuts, 0);
  assert.equal(
    purchase
      .filter((x) => x.id.startsWith('shop:sheet:'))
      .reduce((sum, x) => sum + (x.quantity ?? 0), 0),
    sheets.length,
  );
  assert.equal(
    purchase.some((x) => x.id === 'shop:excluded'),
    excluded.length > 0,
  );
  return { layout, placed, cuts: cuts.length, frame: labels.length - rows.length };
}

export async function qualificationAudit(): Promise<string> {
  const totals = {
    placed: 0,
    sheets: 0,
    held: 0,
    oversize: 0,
    helped: 0,
    wide: 0,
    wider: 0,
    study: 0,
    studySheets: 0,
    cuts: 0,
    frame: 0,
    checks: 0,
  };
  const table = [
    '| Preset | Placed | Held IDs | Too large | Sheets | Size change (in) | Study placed | Study sheets | Cuts | Checks open |',
    '| --- | ---: | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |',
  ];
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const { id, title } = legend;
    const { doc, digest } = await cabinetSnapshot(await buildLegend(legend));
    const w = newWorkshop(doc, digest);
    const before = JSON.stringify(w);
    const start = verify(doc, w);
    const trial = structuredClone(w);
    assert.deepEqual(w.stock, {
      width: 48,
      length: 96,
      edge: 0.25,
      kerf: 0.125,
      cross: null,
      rotate: false,
    });
    const [best] = sheetChoices(start.layout, ['48x120', '60x60', '60x96', '72x96']);
    let change = 'Same';
    if (best) {
      assert.equal(best.alternate, id === 'pinball' ? '60x96' : '72x96', id);
      if (best.alternate === '60x96') totals.wide++;
      else totals.wider++;
      trial.stock.alternate = best.alternate;
      change = '+ ' + best.alternate.replace('x', ' × ');
      const changed = verify(doc, trial);
      assert.equal(changed.layout.excluded.length, best.remaining, id);
      assert.equal(changed.layout.sheets.length, best.sheets, id);
      assert.equal(changed.layout.shortCuts, best.short, id);
      for (const index of start.placed) assert.ok(changed.placed.has(index), id);
      totals.helped += changed.placed.size - start.placed.size;
    }
    const held: string[] = [];
    for (const [i, row] of start.layout.rows.entries()) {
      if (w.decisions[i] !== 'Hold') {
        if (!start.placed.has(i + 1)) {
          assert.equal(panelFit(row, w.stock)?.straight, false, id);
          totals.oversize++;
        }
        continue;
      }
      const part = trial.parts[i];
      assert.ok(part && !start.placed.has(i + 1));
      assert.ok(row.key === 'display' || row.key === 'deck' || row.key === 'marquee');
      held.push(part.id);
      trial.decisions[i] = 'Include';
      part.material = 'Plywood';
      part.thickness = 0.75;
      part.basis = 'Example';
      assert.equal(stockChangeError(w, trial, i), undefined, id);
    }
    if (id === 'xmen') {
      assert.equal(best, undefined);
      const custom = verify(doc, trial);
      assert.equal(custom.layout.excluded.length, 10);
      const back = custom.layout.rows.find((row) => row.key === 'back');
      assert.ok(back);
      const fit = panelFit(back, w.stock);
      assert.ok(fit);
      assert.deepEqual(fit, { width: 87, length: 78.5, straight: false, turned: false });
      trial.stock.width = fit.width;
      change = '87 × 96 primary';
    }
    const study = verify(doc, trial);
    assert.deepEqual(study.layout.excluded, [], id);
    assert.equal(study.placed.size, w.decisions.length, id);
    assert.equal(JSON.stringify(w), before, id);
    const outside = start.layout.excluded.length - held.length;
    totals.held += held.length;
    totals.placed += start.placed.size;
    totals.sheets += start.layout.sheets.length;
    totals.study += study.placed.size;
    totals.studySheets += study.layout.sheets.length;
    totals.cuts += study.cuts;
    totals.frame += start.frame;
    totals.checks += w.checks.length;
    table.push(
      '| ' +
        [
          title,
          start.placed.size + '/' + w.decisions.length,
          held.join(', '),
          outside,
          start.layout.sheets.length,
          change,
          study.placed.size + '/' + w.decisions.length,
          study.layout.sheets.length,
          study.cuts,
          w.checks.length,
        ].join(' | ') +
        ' |',
    );
  }
  assert.deepEqual(totals, {
    placed: 475,
    sheets: 162,
    held: 55,
    oversize: 74,
    helped: 65,
    wide: 1,
    wider: 7,
    study: 604,
    studySheets: 184,
    cuts: 1753,
    frame: 656,
    checks: 451,
  });
  const text = [
    '# Build Qualification I · Whole-blank study',
    '**All 51 stock layouts begin partial.** The presets place 475 of 604 sheet blanks on 162 sheets. Of the 129 unplaced blanks, 55 need a supply decision and 74 exceed the usable sheet in their specified orientation.',
    '## What changes the result',
    '1. Each preset starts with 48 × 96 in stock, 0.25 in margins on all four edges and a 0.125 in kerf. The usable rectangle is 47.5 × 95.5 in. Grain stays locked throughout.',
    '2. Test the second sizes offered by the stock assistant before changing any panel decisions. Seven presets benefit from 72 × 96 in and Gravity lane from 60 × 96 in. Together these alternatives place 65 additional blanks and displace none. A plus sign in the table keeps the original size available alongside the second size.',
    '3. For this calculation only, make the 55 held panels from 0.75 in example plywood. They include 51 display faces, three removable-controller ledges and one marquee. Choose actual materials, a separate insert, a purchase or an opening to suit each build. A display cutout in a solid panel still needs the full blank. The ledge, receiver and removable cases require separate decisions.',
    '4. Six across still has ten unplaced blanks including the display. Its 86.5 × 78 in back needs at least 87 × 78.5 in with both margins. The study replaces the primary size with a hypothetical 87 × 96 in sheet. Confirm actual supply and handling or revise the design. This test assumes no seams or joins.',
    'The study places **604 of 604** whole blanks on **184 sheets** across 51 independent layouts. It replays ' +
      totals.cuts +
      ' cuts including edge trims with no short kerfs. Framing has ' +
      totals.frame +
      ' separate records outside these sheet counts. Materials remain unverified and all ' +
      totals.checks +
      ' physical checks stay open. These quantities describe a sizing experiment. Verify actual stock, joinery, access, support and hardware before ordering or cutting.',
    '## Preset results',
    'Placed, Held IDs, Too large and Sheets describe the original plan. Study columns and Cuts describe the example. Each row starts a separate purchase list.',
    table.join('\n'),
    '## Reproduce',
    'Run `npm run build:editor` and `node scripts/qualification-audit.mts --check`. To regenerate the file run `node scripts/qualification-audit.mts`. The [audit](../scripts/qualification-audit.mts) reopens each study, checks every blank against the cut replay and material group, verifies sheet purchase quantities and confirms that no measurement, trial or physical check was recorded.',
  ].join('\n\n');
  return format(text, { parser: 'markdown', printWidth: 100 });
}

if (import.meta.main) {
  const output = new URL('../docs/BUILD-QUALIFICATION-I.md', import.meta.url);
  const report = await qualificationAudit();
  if (process.argv.includes('--check')) {
    assert.ok(
      (await readFile(output, 'utf8')).replaceAll('\r\n', '\n') === report,
      'Stock audit changed. Regenerate and review docs/BUILD-QUALIFICATION-I.md.',
    );
  } else await writeFile(output, report);
  console.log(
    '51 presets · 475/604 placed by default · 604/604 in the example · 451 physical checks open',
  );
}
