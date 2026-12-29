import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import { defaultDesign } from '../.build/editor/model.mjs';
import {
  emptyArtwork,
  validateProject,
  type ArtProject,
} from '../.build/editor/editor/art-model.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { cabinetSnapshot } from '../.build/editor/editor/sheet-plan.mjs';
import { assemblyTraces } from '../.build/editor/editor/assembly-trace-model.mjs';
import {
  guideGroups,
  guideHtml,
  progress,
  firmwareAction,
  installation,
} from '../.build/editor/editor/controller-project.mjs';
import { required } from '../tests/tooling-helpers.mts';

export async function controllerAudit() {
  assert.equal(legends.length, 51);
  const rows = [
    '| Preset | Groups | Contacts | Signals planned | Returns planned | Unassigned | Detachable sticks |',
    '|---|---:|---:|---:|---:|---:|---:|',
  ];
  let sticks = 0,
    signals = 0,
    returns = 0;
  for (const l of legends) {
    const { doc } = await cabinetSnapshot(await buildLegend(l));
    const p: ArtProject = {
      version: 1,
      cabinet: doc,
      design: defaultDesign(),
      artwork: emptyArtwork(),
    };
    const blank = guideGroups(p);
    assert.ok(
      blank.every((g) => g.leads.every((t) => !t.link && !t.board && !t.pin)),
      l.id,
    );
    const proposal = assemblyTraces(doc).wiring;
    const q = await validateProject(JSON.parse(JSON.stringify({ ...p, wiring: proposal })));
    const groups = guideGroups(q).filter((g) => g.panel.id !== 'controller');
    const leads = groups.flatMap((g) => g.leads);
    assert.equal(leads.filter((t) => !!t.link).length, proposal.links.length, l.id);
    const docks = groups.filter((g) => g.panel.id.startsWith('dock:'));
    const twin = doc.mount?.source.kind === 'arcade-builders-dock';
    assert.equal(docks.length, twin ? 2 : 0, l.id);
    if (twin) {
      assert.equal(new Set(docks.map((g) => g.leads[0]?.board?.id)).size, 2);
      assert.equal(new Set(docks.map((g) => g.leads[0]?.link?.plug)).size, 2);
      const wiring = required(q.wiring);
      for (const g of docks) {
        const inputs = g.leads.filter((t) => t.target.kind === 'signal');
        const grounds = g.leads.filter((t) => t.target.kind === 'ground');
        assert.equal(inputs.length, 12);
        assert.equal(grounds.length, 9);
        assert.ok(
          inputs.every((t) => t.pico && firmwareAction(t).endsWith('matches default')),
          l.id,
        );
        assert.ok(
          grounds.every((t) => t.pico === 3 && t.chain.every((r) => r.board === t.board?.id)),
        );
        for (const t of g.leads) {
          assert.equal(progress(g, t), 'Open', l.id + ' ' + t.issues.join(' '));
          required(t.link).installed = required(installation(g, t));
        }
        signals += inputs.length;
        returns += grounds.length;
        sticks++;
      }
      const restored = await validateProject(JSON.parse(JSON.stringify({ ...q, wiring })));
      const result = guideGroups(restored).filter((g) => g.panel.id.startsWith('dock:'));
      assert.equal(result.length, 2);
      for (const g of result)
        assert.equal(g.leads.filter((t) => progress(g, t) === 'Recorded').length, 21);
      assert.match(guideHtml(result, 'mm'), /GP17/);
    }
    rows.push(
      '| ' +
        [
          l.title,
          groups.length,
          leads.length,
          leads.filter((t) => t.link && t.target.kind === 'signal').length,
          leads.filter((t) => t.link && t.target.kind === 'ground').length,
          leads.filter((t) => !t.link).length,
          docks.length,
        ].join(' | ') +
        ' |',
    );
  }
  assert.equal(sticks, 6);
  return format(
    [
      '# Controller Studio · catalog audit',
      'For all 51 Gallery presets, an unwired project opens without example assignments. The audit then saves an Auto-wire proposal as test data, reloads the project through the import validator and reconciles cabinet contacts. Counts exclude the separate standalone controller. Unassigned and external contacts need individual review.',
      'The three docks have ' +
        sticks +
        ' detachable sticks with ' +
        signals +
        ' signals and ' +
        returns +
        ' returns. Each pair has distinct encoders and plugs. The audit checks the pinned Pico mapping and each ground chain, records every lead in a test copy and confirms both checklists survive a second round trip. These software checks supply no physical build or host evidence.',
      rows.join('\n'),
      'Run `npm run audit:controller` to check the catalog and `node scripts/controller-audit.mts` to regenerate this page after review. Use `npm run test:controller` for the desktop and narrow touch walkthroughs. Set `CONTROLLER_LIVE` to the full deployed commit to require a matching build at arcade.builders.',
    ].join('\n\n'),
    { parser: 'markdown', printWidth: 100 },
  );
}
if (import.meta.main) {
  const path = new URL('../docs/CONTROLLER-STUDIO.md', import.meta.url);
  const report = await controllerAudit();
  if (process.argv.includes('--check'))
    assert.equal((await readFile(path, 'utf8')).replaceAll('\r\n', '\n'), report);
  else await writeFile(path, report);
  console.log(report.split('\n').slice(0, 5).join('\n'));
}
