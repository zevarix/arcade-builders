import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import { defaultDesign } from '../.build/editor/model.mjs';
import { emptyArtwork, type ArtProject } from '../.build/editor/editor/art-model.mjs';
import { catalog, procurement } from '../.build/editor/editor/build-parts.mjs';
import { assemblyStock } from '../.build/editor/editor/assembly-stock.mjs';
import { assemblyTraces } from '../.build/editor/editor/assembly-trace-model.mjs';
import { usbLedger } from '../.build/editor/editor/assembly-usb.mjs';
import { guidePage } from '../.build/editor/editor/exploded-view.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { cabinetSnapshot } from '../.build/editor/editor/sheet-plan.mjs';

export async function assemblyAudit() {
  assert.equal(legends.length, 51);
  let pieces = 0,
    steps = 0,
    sticks = 0,
    signals = 0,
    grounds = 0;
  const rows = [
    '| Cabinet | Steps | Parts | Stock rows | Stock links | Proposed leads | Unassigned contacts | Detachable cases |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
  ];
  for (const l of legends) {
    const { doc, digest, json } = await cabinetSnapshot(await buildLegend(l));
    const project: ArtProject = {
      version: 1,
      cabinet: doc,
      design: defaultDesign(),
      artwork: emptyArtwork(),
    };
    const { drawing, parts } = catalog(project);
    const codes = new Set(parts.map((p) => p.code));
    assert.equal(codes.size, parts.length, l.id);
    assert.deepEqual(
      catalog(project, 'mm').parts.map((p) => p.revision),
      parts.map((p) => p.revision),
      l.id,
    );
    const stock = await assemblyStock(project, doc, digest, 'in', parts);
    assert.ok(stock, l.id);
    assert.deepEqual(stock.purchases, procurement(project));
    const linked = stock.list.filter((r) => r.code);
    assert.ok(
      linked.every((r) => codes.has(r.code)),
      l.id,
    );
    const traces = assemblyTraces(doc);
    const leads = traces.groups.flatMap((g) => g.leads);
    const ledger = usbLedger(doc, 'in');
    assert.equal(
      ledger.cables.length,
      doc.electronics?.leads.filter((l) => l.kind === 'usb').length ?? 0,
    );
    const dock = doc.mount?.source.kind === 'arcade-builders-dock';
    assert.equal(ledger.panels.length, dock ? 2 : 0, l.id);
    if (dock) {
      const panels = traces.groups.filter((g) => g.panel.id.startsWith('dock:'));
      assert.equal(panels.length, 2);
      assert.equal(new Set(panels.map((g) => g.leads[0]?.board?.id)).size, 2);
      assert.equal(stock.list.filter((r) => r.group === 'Receiver').length, 3);
      for (const [i, g] of panels.entries()) {
        const prefix = 'C' + (i + 1) + '-';
        const matching = linked.filter((r) => r.id.startsWith(prefix));
        assert.equal(matching.length, 6);
        for (const r of matching)
          assert.equal(r.code, r.id === prefix + 'T' ? g.panelCode : g.caseCode);
        const input = g.leads.filter((l) => l.target.kind === 'signal');
        const returns = g.leads.filter((l) => l.target.kind === 'ground');
        assert.deepEqual([input.length, returns.length], [12, 9]);
        for (const [j, r] of returns.entries()) assert.equal(r.chain.length, j + 1);
        for (const t of g.leads) {
          assert.ok(t.link && t.board && t.pin && t.pico);
          assert.equal(t.link.plug, 'P' + (i + 1));
          assert.ok(
            t.chain.every((h) => h.board === t.board?.id && h.target.startsWith(g.panel.id + ':')),
          );
          assert.equal(t.chain.at(-1)?.pin, t.pin.id);
          assert.deepEqual(t.issues, []);
        }
        sticks++;
        signals += input.length;
        grounds += returns.length;
      }
    }
    const print = guidePage(drawing, doc.label, digest);
    assert.ok(print.includes(digest));
    assert.doesNotMatch(print, /NaN|Infinity|<script\b/);
    assert.equal((await cabinetSnapshot(doc)).json, json, l.id);
    pieces += parts.length;
    steps += drawing.steps.length;
    rows.push(
      '| ' +
        [
          l.title,
          drawing.steps.length,
          parts.length,
          stock.list.length,
          linked.length,
          leads.filter((v) => v.link).length,
          leads.filter((v) => !v.link).length,
          ledger.panels.length,
        ].join(' | ') +
        ' |',
    );
  }
  assert.equal(sticks, 6);
  return format(
    [
      '# Assembly Studio · catalog audit',
      'Across ' +
        legends.length +
        ' presets, the assembly guide contains ' +
        steps +
        ' steps and ' +
        pieces +
        ' parts and references. Each printable guide carries its cabinet revision. Part revisions remain stable across inches and millimeters. Each linked stock row points to a catalog part. With no workshop saved, the example layout leaves the current purchasing list unchanged.',
      'The three docks have ' +
        sticks +
        ' independent controller cases. Their previews contain ' +
        signals +
        ' signals and ' +
        grounds +
        ' ground connections. Each return chain ends on its own board. Each top and each set of five case pieces points to its corresponding panel or body. Each dock also lists one receiver and two support lines.',
      'Proposals are examples. Unassigned contacts need review in Wiring. The USB ledger reads only recorded connections. Verify the physical encoder, firmware, harness pin order, cable data capability, service travel and stock before building.',
      rows.join('\n'),
      'Run `npm run audit:assembly` to compare this report with the catalog. Regenerate after review with `node scripts/assembly-audit.mts`. Run `npm run test:assembly` for the desktop and phone walkthrough. Set `ASSEMBLY_LIVE` to the full deployed commit to check arcade.builders instead of the local editor.',
    ].join('\n\n'),
    { parser: 'markdown', printWidth: 100 },
  );
}
if (import.meta.main) {
  const path = new URL('../docs/ASSEMBLY-STUDIO.md', import.meta.url);
  const study = await assemblyAudit();
  if (process.argv.includes('--check'))
    assert.equal((await readFile(path, 'utf8')).replaceAll('\r\n', '\n'), study);
  else await writeFile(path, study);
  console.log(study.split('\n').slice(0, 5).join('\n'));
}
