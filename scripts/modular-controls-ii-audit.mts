import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defaultDesign } from '../.build/editor/model.mjs';
import { emptyArtwork, type ArtProject } from '../.build/editor/editor/art-model.mjs';
import {
  addDockConfiguration,
  activeConfiguration,
  dockConfigurations,
  evaluateRacingCompatibility,
} from '../.build/editor/editor/dock-config-model.mjs';
import { reconcileModularPurchases } from '../.build/editor/editor/dock-reconcile.mjs';
import {
  snapshotActiveConfiguration,
  switchProjectConfiguration,
} from '../.build/editor/editor/dock-restore.mjs';
import { previewConfigurationSwap } from '../.build/editor/editor/dock-swap-checks.mjs';
import { canonicalJson, enclosureDigest } from '../.build/editor/editor/enclosure-model.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { required } from '../tests/tooling-helpers.mts';

const reportPath = resolve('docs/MODULAR-CONTROLS-II.md');

export async function renderModularIIReport(): Promise<string> {
  let dockCount = 0;
  let fixedMountCount = 0;
  let integratedCount = 0;
  const dockRows: string[][] = [];

  for (const legend of legends) {
    const cab = await buildLegend(legend);
    const src = cab.mount?.source;
    if (src?.kind === 'arcade-builders-dock') {
      dockCount++;
      assert.equal(src.schemaVersion, 1, legend.id + ' preset must preserve v1 legacy schema');
      const baseProject: ArtProject = {
        version: 1,
        design: defaultDesign(),
        cabinet: cab,
        artwork: emptyArtwork(),
      };
      const added = await addDockConfiguration(src, { kind: 'twin-stick' });
      const v2Cab = {
        ...cab,
        mount: {
          ...required(cab.mount),
          source: added.dock,
          digest: await enclosureDigest(canonicalJson(added.dock)),
        },
      };
      const v2Project: ArtProject = { ...baseProject, cabinet: v2Cab };
      const fightId = activeConfiguration(added.dock).id;
      const twinId = added.configuration.id;
      const before = snapshotActiveConfiguration(v2Project);
      const swapToTwin = await previewConfigurationSwap(added.dock, twinId, undefined, cab.id);
      assert.equal(
        swapToTwin.canApply,
        true,
        legend.id + ' twin-stick swap must have 0 hard conflicts',
      );
      const switched = await switchProjectConfiguration(v2Project, twinId);
      assert.equal(switched.ok, true, legend.id + ' switch to twin-stick must succeed');
      const restored = await switchProjectConfiguration(switched.project, fightId);
      assert.equal(restored.ok, true, legend.id + ' switch back to fighting must succeed');
      const after = snapshotActiveConfiguration(restored.project);
      assert.deepEqual(
        after.controllers,
        before.controllers,
        legend.id + ' fight sticks must restore identically',
      );

      const rec = await reconcileModularPurchases(v2Project);
      const receiverRows = rec.sharedOnce.filter((r) => r.id === 'dock:receiver');
      assert.equal(receiverRows.length, 1, legend.id + ' dock receiver must be counted once');

      // Exercise compatible vs incompatible racing gate on a measured racing receiver
      const measuredRaceReceiver = {
        ...added.dock.receiver,
        height: Math.max(added.dock.receiver.height ?? 12, 12),
        loss: { left: 0, right: 0, rear: 0, front: 0, bottom: 0, top: 0 },
        gap: { left: 0.125, right: 0.125, rear: 0.125, front: 0.125, bottom: 0, top: 0.125 },
      };
      const compatibleRace = evaluateRacingCompatibility(measuredRaceReceiver, {
        wheelWidth: 12,
        wheelDepth: 11,
        wheelHeight: 11,
        wheelClampThickness: 1.5,
        pedalWidth: 14,
        pedalDepth: 15,
        pedalHeight: 8,
        floorBayWidth: 20,
        floorBayDepth: 18,
        floorBayHeight: 14,
        rigidSupport: 'measured',
        restraint: 'secured',
        pitchDegrees: 10,
      });
      assert.equal(
        compatibleRace.permitted,
        true,
        legend.id + ' compatible racing receiver must pass racing gate',
      );
      const narrowRace = evaluateRacingCompatibility(added.dock.receiver, {
        wheelWidth: 46,
        wheelDepth: 11,
        wheelHeight: 11,
        wheelClampThickness: 1.5,
        pedalWidth: 14,
        pedalDepth: 15,
        pedalHeight: 8,
        floorBayWidth: 12,
        floorBayDepth: 18,
        floorBayHeight: 14,
        rigidSupport: 'missing',
        restraint: 'missing',
        pitchDegrees: 35,
      });
      assert.equal(narrowRace.permitted, false);
      assert.ok(narrowRace.conflicts.length >= 4);

      dockRows.push([
        `\`${legend.id}\``,
        legend.title,
        String(src.slots.length),
        String(dockConfigurations(added.dock).length),
        `${swapToTwin.verdict} (${swapToTwin.conflicts.length} conflicts / ${swapToTwin.unknowns.length} unknowns)`,
        `${rec.sharedCount} shared once / ${rec.uniqueTotalCount} unique`,
        `${compatibleRace.status} vs ${narrowRace.conflicts.length} blocked`,
      ]);
    } else if (src) {
      fixedMountCount++;
    } else {
      integratedCount++;
    }
  }

  const headers = [
    'Preset ID',
    'Name',
    'Active Slots',
    'Configs Tested',
    'Fight → Twin Swap Preview',
    'Reconciled Purchases',
    'Racing Mount Gate (Measured vs Blocked)',
  ];
  const rightAlign = new Set([2, 3]);
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...dockRows.map((r) => (r[i] ?? '').length)),
  );
  const fmtRow = (cells: string[]) =>
    '| ' +
    cells
      .map((cell, i) => {
        const w = widths[i] ?? cell.length;
        return rightAlign.has(i) ? cell.padStart(w, ' ') : cell.padEnd(w, ' ');
      })
      .join(' | ') +
    ' |';
  const sep =
    '| ' +
    widths
      .map((w, i) =>
        rightAlign.has(i) ? '-'.repeat(Math.max(2, w - 1)) + ':' : '-'.repeat(Math.max(3, w)),
      )
      .join(' | ') +
    ' |';

  return [
    '# Modular Controls II · 51-Preset Compatibility & Changeover Audit',
    '',
    'Generated by `scripts/modular-controls-ii-audit.mts`. Verifies that all 51 existing Gallery presets preserve legacy v1 dock compatibility, support lossless Fighting → Twin-Sticks → Fighting changeover with shared-once purchase reconciliation across all docked presets (`dock`, `dock-32`, `dock-43`), and reject incompatible racing mounting arrangements without silently forcing fit.',
    '',
    `- **Presets audited:** ${legends.length} (${dockCount} docked multi-stick presets, ${fixedMountCount} fixed-mount presets, ${integratedCount} integrated deck/pedestal presets)`,
    '- **Legacy v1 preservation:** All docked presets keep `schemaVersion: 1` until a second configuration is explicitly added.',
    '- **Shared-once purchases:** Dock receiver, shell stock, display, stand and host equipment are counted once across configurations.',
    '- **Evidence boundary:** Software clearances and changeover guides are planning references only; physical hardware fit, latch strength and electrical trials remain in `#224`, `#525` and `#554`.',
    '',
    fmtRow(headers),
    sep,
    ...dockRows.map(fmtRow),
    '',
  ].join('\n');
}

export async function checkModularIIAudit() {
  const actual = await renderModularIIReport();
  const expected = await readFile(reportPath, 'utf8');
  assert.equal(
    actual,
    expected,
    'docs/MODULAR-CONTROLS-II.md is out of date. Run node scripts/modular-controls-ii-audit.mts',
  );
}

if (import.meta.url === new URL(process.argv[1] ?? '', 'file://').href) {
  if (process.argv.includes('--check')) {
    await checkModularIIAudit();
    console.log('Modular Controls II audit matches docs/MODULAR-CONTROLS-II.md');
  } else {
    await writeFile(reportPath, await renderModularIIReport());
    console.log('Wrote docs/MODULAR-CONTROLS-II.md');
  }
}
