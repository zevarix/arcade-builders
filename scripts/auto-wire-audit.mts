import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import { defaultDesign } from '../.build/editor/model.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { emptyArtwork, validateProject } from '../.build/editor/editor/art-model.mjs';
import { cabinetPanels } from '../.build/editor/editor/wire-targets.mjs';
import { gpEncoder, wiringChecks, wireLength } from '../.build/editor/editor/wire-model.mjs';
import { wireGroups, proposeWiring } from '../.build/editor/editor/auto-wire-model.mjs';
import { costItems } from '../.build/editor/editor/cost-items.mjs';
import { required } from '../tests/tooling-helpers.mts';

export async function auditWiring() {
  const rows = ['| Cabinet | Groups | Signals | Returns | Holds |', '|---|---:|---:|---:|---:|'];
  const docks: string[] = [];
  let assigned = 0,
    held = 0,
    partial = 0;
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const cabinet = await buildLegend(legend);
    const panels = cabinetPanels(cabinet),
      groups = wireGroups(panels);
    const boards = groups.map(() => gpEncoder());
    const choices = groups.map((g, i) => ({
      group: g.id,
      board: required(boards[i]).id,
      prefix: 'P' + (i + 1),
      chain: true,
    }));
    const original = { boards, links: [] };
    const proposal = proposeWiring(original, panels, choices);
    const { added, holds, wiring } = proposal;
    assert.ok(added.length, legend.id);
    assert.deepEqual(original.links, []);
    assert.deepEqual(
      wiringChecks(wiring, panels).filter((c) => c.level === 'conflict'),
      [],
      legend.id,
    );
    for (const l of added) {
      const g = required(groups.find((group) => group.targets.some((t) => t.id === l.target)));
      const target = required(g.targets.find((t) => t.id === l.target));
      assert.ok(target.kind === 'signal' || target.kind === 'ground');
      assert.equal(l.board, required(choices.find((c) => c.group === g.id)).board);
      assert.equal(wireLength(l), null);
      assert.equal(l.auto, true);
      assert.ok(l.tag && l.plug);
    }
    assert.equal(new Set(added.map((l) => l.tag)).size, added.length);
    const project = await validateProject(
      JSON.parse(
        JSON.stringify({
          version: 1,
          design: defaultDesign(),
          cabinet,
          wiring,
          artwork: emptyArtwork(),
        }),
      ),
    );
    const saved = required(project.wiring);
    assert.deepEqual(saved, wiring);
    const rerun = proposeWiring(saved, cabinetPanels(required(project.cabinet)), choices);
    assert.deepEqual(rerun.added, []);
    assert.deepEqual(rerun.updated, []);
    assert.deepEqual(rerun.wiring, wiring);
    assert.deepEqual(rerun.holds, holds);
    const sticks = groups.filter((g) => g.panel.id.startsWith('dock:'));
    if (sticks.length) {
      docks.push(legend.id);
      assert.equal(sticks.length, 2);
      const plugNames = new Set<string>();
      for (const stick of sticks) {
        const leads = added.filter((l) => stick.targets.some((t) => t.id === l.target));
        assert.equal(leads.length, 21);
        assert.equal(leads.filter((l) => l.target.endsWith(':ground')).length, 9);
        assert.equal(leads.filter((l) => l.via).length, 8);
        for (const l of leads) {
          if (l.via) assert.ok(leads.some((other) => other.id === l.via));
          plugNames.add(l.plug);
        }
      }
      assert.equal(plugNames.size, 2);
      const costs = costItems(project, 'combined');
      assert.equal(
        costs.filter((r) => r.id.startsWith('wiring:board:')).length,
        new Set(added.map((l) => l.board)).size,
      );
      assert.equal(required(costs.find((r) => r.id === 'wiring:ends')).quantity, added.length * 2);
      assert.equal(required(costs.find((r) => r.id === 'wiring:wire')).quantity, null);
    }
    const returns = added.filter((l) => l.target.endsWith(':ground')).length;
    assigned += added.length;
    held += holds.length;
    if (holds.length) partial++;
    rows.push(
      '| ' +
        [legend.title, groups.length, added.length - returns, returns, holds.length].join(' | ') +
        ' |',
    );
  }
  assert.deepEqual(docks.sort(), ['dock', 'dock-32', 'dock-43']);
  return format(
    [
      '# Auto Wiring I · cabinet preset audit',
      legends.length +
        ' presets, ' +
        assigned +
        ' proposed wires and ' +
        held +
        ' review messages across ' +
        partial +
        ' presets. All projects reopen without changing their assignments. Repeating the same choices adds and updates zero wires.',
      'The software test assigns a separate Pico map to each cabinet group and opts into common returns. Groups include cabinet switches and unsupported interfaces. These choices exercise the planner and do not recommend buying one encoder per group. The separate loose controller stays out of the cabinet totals.',
      'Holds count planner messages, not missing wires. An uncertain action or interface can withhold several wires. Optional lighting, other electronics and physical checks remain separate even with zero holds. Inspect Checks before using any result.',
      'The three detachable presets each exercise both slots, with 12 signals and nine returns per stick, eight local chain segments, independent encoders and distinct plug labels. No route, cut length, electrical rating or physical connection is verified by this test.',
      rows.join('\n'),
      'Run `npm run audit:auto-wiring` to check the catalog. To refresh this report after reviewing an intentional change, run `npm run build:editor` followed by `node scripts/auto-wire-audit.mts`.',
    ].join('\n\n'),
    { parser: 'markdown', printWidth: 100 },
  );
}

export async function checkWiringAudit(write = false) {
  const path = new URL('../docs/AUTO-WIRING-I.md', import.meta.url);
  const report = await auditWiring();
  if (write) await writeFile(path, report);
  else
    assert.equal(
      (await readFile(path, 'utf8')).replaceAll('\r\n', '\n'),
      report,
      'Review the Auto Wiring preset audit.',
    );
}
if (import.meta.main) {
  await checkWiringAudit(!process.argv.includes('--check'));
  console.log(
    '51 presets · both detachable sticks on three cabinets · portable restore and repeat pass',
  );
}
