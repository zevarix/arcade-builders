import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import { defaultDesign } from '../.build/editor/model.mjs';
import {
  emptyArtwork,
  validateProject,
  type ArtProject,
} from '../.build/editor/editor/art-model.mjs';
import {
  summarizeHoldCategories,
  wireHoldCategories,
  wireHoldCategoryLabels,
} from '../.build/editor/editor/auto-wire-catalog.mjs';
import { detachableHarnessPlans } from '../.build/editor/editor/auto-wire-harness.mjs';
import { proposeWiring, wireGroups } from '../.build/editor/editor/auto-wire-model.mjs';
import { reconcileWiringById } from '../.build/editor/editor/auto-wire-reconcile.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { gpEncoder, wiringChecks } from '../.build/editor/editor/wire-model.mjs';
import { cabinetPanels } from '../.build/editor/editor/wire-targets.mjs';
import { required } from '../tests/tooling-helpers.mts';

// Exact Auto Wiring I baseline per preset (86 review messages across 20 presets, 1,414 wires).
const AUTO_WIRING_I_BASELINE: Record<string, number> = {
  mk2: 10,
  'smash-tv': 4,
  'super-sprint': 6,
  galaga: 1,
  kong: 1,
  joust: 2,
  umk3: 12,
  tee: 1,
  centipede: 1,
  tempest: 1,
  robotron: 2,
  'championship-sprint': 4,
  'off-road': 9,
  'solo-wheel': 3,
  'home-42': 12,
  pinball: 6,
  'driver-seat': 4,
  'light-aim': 4,
  'ball-deck': 1,
  'dial-deck': 2,
};

export async function auditWiringII() {
  assert.equal(legends.length, 51);
  for (const id of Object.keys(AUTO_WIRING_I_BASELINE)) {
    assert.ok(
      legends.some((l) => l.id === id),
      'Unknown baseline preset ID: ' + id,
    );
  }
  const baselineTotal = Object.values(AUTO_WIRING_I_BASELINE).reduce((a, b) => a + b, 0);
  assert.equal(baselineTotal, 86);

  const presetRows: string[] = [
    '| Preset | Baseline holds (I) | Remaining holds (II) | Drift | Held wires | External markers | Categories |',
    '|---|---:|---:|---|---:|---:|---|',
  ];
  const allDetails = [];
  let totalWires = 0;
  let totalRemainingHolds = 0;
  let remainingPresetCount = 0;
  const dockIds: string[] = [];

  for (const legend of legends) {
    const cabinet = await buildLegend(legend);
    const panels = cabinetPanels(cabinet);
    const groups = wireGroups(panels);
    const boards = groups.map(() => gpEncoder());
    const choices = groups.map((g, i) => ({
      group: g.id,
      board: required(boards[i]).id,
      prefix: 'P' + (i + 1),
      chain: true,
    }));
    const proposal = proposeWiring({ boards, links: [] }, panels, choices);
    assert.equal(proposal.holds.length, proposal.details.length, legend.id);
    assert.deepEqual(
      wiringChecks(proposal.wiring, panels).filter((c) => c.level === 'conflict'),
      [],
      legend.id,
    );

    // Every hold must carry a non-empty actionable next step.
    for (const d of proposal.details) {
      assert.ok(d.nextStep.trim().length > 0, legend.id + ' missing nextStep');
      allDetails.push(d);
    }

    // Strict zero-delta idempotency check.
    const repeat = proposeWiring(proposal.wiring, panels, choices);
    assert.deepEqual(repeat.added, [], legend.id + ' repeat added');
    assert.deepEqual(repeat.updated, [], legend.id + ' repeat updated');
    assert.deepEqual(repeat.wiring, proposal.wiring, legend.id + ' repeat wiring');

    // Full portable round-trip + wire-ID reconciliation across 3D traces, labels, cut list, and Budget.
    const project: ArtProject = await validateProject(
      JSON.parse(
        JSON.stringify({
          version: 1,
          design: defaultDesign(),
          cabinet,
          wiring: proposal.wiring,
          artwork: emptyArtwork(),
        }),
      ),
    );
    const rec = reconcileWiringById(project, 'in');
    assert.equal(rec.allConsistent, true, legend.id + ': ' + rec.mismatches.join('; '));
    assert.equal(rec.firmwareModified, false);

    // Detachable harness isolation check across all three dock presets.
    if (cabinet.mount?.source.kind === 'arcade-builders-dock') {
      dockIds.push(legend.id);
      const boundaries = detachableHarnessPlans(project);
      assert.equal(boundaries.length, 2, legend.id);
      assert.ok(
        boundaries.every((b) => b.state === 'incomplete' && b.mismatchReasons.length === 0),
        legend.id + ' unmeasured dock harness must be incomplete, not mismatched',
      );
      // Removing Player 2 leaves Player 1's links byte-identical after recalculation.
      const p1Panel = required(panels.find((p) => p.id.startsWith('dock:')));
      const p1Before = proposal.wiring.links.filter((l) => l.target.startsWith(p1Panel.id + ':'));
      const reducedPanels = panels.filter((p) => !p.id.startsWith('dock:') || p.id === p1Panel.id);
      const p1Choice = required(choices.find((ch) => ch.group === p1Panel.id));
      const afterP2Removed = proposeWiring(proposal.wiring, reducedPanels, [p1Choice]);
      const p1After = afterP2Removed.wiring.links.filter((l) =>
        l.target.startsWith(p1Panel.id + ':'),
      );
      assert.deepEqual(p1After, p1Before, legend.id + ' P1 changed when P2 removed');
    }

    totalWires += proposal.added.length;
    totalRemainingHolds += proposal.details.length;
    if (proposal.details.length) remainingPresetCount++;

    const beforeHolds = AUTO_WIRING_I_BASELINE[legend.id] ?? 0;
    const afterHolds = proposal.details.length;
    if (beforeHolds > 0 || afterHolds > 0) {
      const catSummary = summarizeHoldCategories(proposal.details)
        .filter((s) => s.messages > 0)
        .map((s) => s.label + ' (' + s.messages + ')')
        .join(', ');
      const heldWires = proposal.details.reduce((s, d) => s + d.wireCount, 0);
      const heldExt = proposal.details.reduce((s, d) => s + d.externalCount, 0);
      const delta = afterHolds - beforeHolds;
      const drift =
        delta === 0
          ? '0 (retained)'
          : delta < 0
            ? String(delta) + ' (twin-stick Move/Fire resolved)'
            : '+' + String(delta);
      presetRows.push(
        '| ' +
          [
            legend.title + ' (`' + legend.id + '`)',
            beforeHolds,
            afterHolds,
            drift,
            heldWires,
            heldExt,
            catSummary || 'Resolved',
          ].join(' | ') +
          ' |',
      );
    }
  }

  assert.deepEqual(dockIds.sort(), ['dock', 'dock-32', 'dock-43']);
  assert.equal(totalWires, 1444);
  assert.equal(totalRemainingHolds, 80);
  assert.equal(remainingPresetCount, 18);

  const summary = summarizeHoldCategories(allDetails);
  const categoryRows = [
    '| Category | Messages (held actions) | Individual wires withheld | External markers withheld | Disposition |',
    '|---|---:|---:|---:|---|',
    ...wireHoldCategories.map((cat) => {
      const row = required(summary.find((s) => s.category === cat));
      const note =
        cat === 'unsupported-interface'
          ? 'Retained with specialty interface explanations (wheels, pedals, trackballs, spinners).'
          : cat === 'ambiguous-action'
            ? 'Retained for explicit builder action mapping (never guesses next free GPIO).'
            : cat === 'real-conflict'
              ? 'All 6 Auto Wiring I twin-stick collisions resolved via GP2040-CE D-pad + face diamond (+30 wires).'
              : '0 in stock catalog; exercised in unit/browser tests for reserved pins & missing evidence.';
      return (
        '| ' +
        [wireHoldCategoryLabels[cat], row.messages, row.wires, row.external, note].join(' | ') +
        ' |'
      );
    }),
  ];

  return format(
    [
      '# Auto Wiring II · before/after preset audit (#732)',
      '51 presets audited. Auto Wiring I recorded **1,414 proposed wires** and **86 review messages across 20 presets**. Auto Wiring II resolves all **6 twin-stick Move/Fire real-conflict holds** (`smash-tv` Arena duo: −4 holds / +20 wires; `robotron` Signal storm: −2 holds / +10 wires) using documented GP2040-CE D-pad (`GP2–GP5`) and face-button diamond (`B4/B1/B2/B3` on `GP11/GP6/GP7/GP10`), bringing the catalog to **1,444 proposed wires** and **80 genuine remaining review messages across 18 presets** (**136 individual wires** + **12 external interface markers** withheld).',
      'Every remaining unknown is retained honestly with an explicit category and actionable next step. Reserved (`GP0`, `GP1`, `GP15`) and undocumented (`GP22`, `GP26`, `GP27`) terminals are never consumed. Repeating identical inputs adds and updates zero wires. All 51 presets reconcile by canonical wire ID across saved wiring, 3D inspection traces, printable wire labels, cut lists, Budget cost, and connection checks without writing live firmware.',
      'Across all three detachable dock presets (`dock`, `dock-32`, `dock-43`), removing Player 2 leaves Player 1’s assignments, ground returns, plug labels, and wire IDs byte-identical, and unmeasured harness boundaries stay cleanly classified as **Incomplete** (never **Mismatched** and never inventing pinouts). Software checks cannot establish hardware fit, wire gauge, or electrical safety; physical trials remain in #224, #525, and #554.',
      '## Classification summary',
      categoryRows.join('\n'),
      '## Preset reconciliation (before vs after)',
      presetRows.join('\n'),
      'Run `npm run audit:auto-wiring` to verify both Auto Wiring I and Auto Wiring II reports. Regenerate after reviewing an intentional change with `npm run build:editor && node scripts/auto-wire-ii-audit.mts`.',
    ].join('\n\n'),
    { parser: 'markdown', printWidth: 100 },
  );
}

export async function checkWiringIIAudit(write = false) {
  const path = new URL('../docs/AUTO-WIRING-II.md', import.meta.url);
  const report = await auditWiringII();
  if (write) await writeFile(path, report);
  else
    assert.equal(
      (await readFile(path, 'utf8')).replaceAll('\r\n', '\n'),
      report,
      'Review the Auto Wiring II preset audit.',
    );
}

if (import.meta.main) {
  await checkWiringIIAudit(!process.argv.includes('--check'));
  console.log(
    '51 presets · 86 -> 80 holds (6 twin-stick resolved, +30 wires) · 3 docks P1/P2 isolated · wire-ID reconciliation pass',
  );
}
