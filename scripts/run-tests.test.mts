import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import {
  discoverSuite,
  isBrowserTestName,
  isUnitTestName,
  parseArgs,
  repoRoot,
} from './run-tests.mts';

const runnerScript = join(repoRoot, 'scripts/run-tests.mts');

// Captured from package.json at baseline commit 9d2d0a04 (141 unit/fuzz/tooling + 103 browser).
// Discovery must retain every baseline suite (at root or relocated under tests/unit or tests/browser)
// while allowing newly added matching tests without hard-coded total caps.
const BASELINE_UNIT_TESTS: readonly string[] = [
  'accessory-geometry.test.mts',
  'accessory.test.mts',
  'art-masks.test.mts',
  'art-model.test.mts',
  'art-print.test.mts',
  'art-sources.test.mts',
  'artwork-studio-ii.test.mts',
  'assembly-fasteners.test.mts',
  'assembly-inspect.test.mts',
  'assembly-kit.test.mts',
  'assembly-labels.test.mts',
  'assembly-motion.test.mts',
  'assembly-plan.test.mts',
  'assembly-studio.test.mts',
  'assembly-trace.test.mts',
  'assembly-usb.test.mts',
  'auto-electronics.test.mts',
  'auto-wire-audit.test.mts',
  'auto-wire-ii.test.mts',
  'auto-wire.test.mts',
  'build-docs.test.mts',
  'build-records.test.mts',
  'build-revisions.test.mts',
  'build-sequence.test.mts',
  'build-transfer.test.mts',
  'cabinet-board.test.mts',
  'cabinet-controls.test.mts',
  'cabinet.test.mts',
  'caster-set.test.mts',
  'construction.test.mts',
  'controller-hardware.test.mts',
  'controller-live.test.mts',
  'controller-pico.test.mts',
  'controller-studio.test.mts',
  'corner-construction.test.mts',
  'cost-items.test.mts',
  'cost-model.test.mts',
  'cost-output.test.mts',
  'cost-project.test.mts',
  'deck-evidence.test.mts',
  'display-stand-acceptance.test.mts',
  'display-stand-budget.test.mts',
  'display-stand-checks.test.mts',
  'display-stand-views.test.mts',
  'display-stand.test.mts',
  'dock.test.mts',
  'dxf.test.mts',
  'editable-copies.test.mts',
  'electronics-budget.test.mts',
  'electronics-checks.test.mts',
  'electronics-project.test.mts',
  'electronics-routes.test.mts',
  'electronics.test.mts',
  'enclosure-geometry.test.mts',
  'enclosure-installed.test.mts',
  'enclosure-layers.test.mts',
  'enclosure-measurements.test.mts',
  'enclosure-service.test.mts',
  'enclosure-storage.test.mts',
  'enclosure.test.mts',
  'equipment.test.mts',
  'exploded.test.mts',
  'exports.test.mts',
  'first-host.test.mts',
  'first-prototype.test.mts',
  'first-readiness.test.mts',
  'first-shopping.test.mts',
  'form.test.mts',
  'geometry-cabinet.test.mts',
  'hardware.test.mts',
  'heritage.test.mts',
  'home-arcade.test.mts',
  'intake.test.mts',
  'kit-model.test.mts',
  'legend-passage.test.mts',
  'legends.test.mts',
  'machining-cabinet.test.mts',
  'machining-deck-checks.test.mts',
  'machining-deck-dxf.test.mts',
  'machining-deck-hardware.test.mts',
  'machining-deck-model.test.mts',
  'machining-guide.test.mts',
  'machining-model.test.mts',
  'model.fuzz.test.ts',
  'model.test.mts',
  'modular-controls-ii.test.mts',
  'modular.test.mts',
  'motion.test.mts',
  'mount.test.mts',
  'osc-layouts.test.mts',
  'outline-math.test.mts',
  'outline-solids.test.mts',
  'outline-ui.test.mts',
  'panel-section.test.mts',
  'pcb.test.mts',
  'pocket-record.test.mts',
  'precision.test.mts',
  'profile-plan.test.mts',
  'profile.test.mts',
  'qualification-record.test.mts',
  'qualification-stock.test.mts',
  'qualification.test.mts',
  'ready-access.test.mts',
  'ready-fabrication.test.mts',
  'ready-hardware.test.mts',
  'ready-joints.test.mts',
  'ready-samples.test.mts',
  'ready-sequence.test.mts',
  'ready-templates.test.mts',
  'ready.test.mts',
  'reference-fit.test.mts',
  'review.test.mts',
  'rolling.test.mts',
  'room.test.mts',
  'scripts/check-upstream.test.mts',
  'scripts/notify-indexnow.test.mts',
  'scripts/pages-artifact.test.mts',
  'scripts/pr-labeler.test.mts',
  'scripts/typescript-reminder.test.mts',
  'series-inputs.test.mts',
  'series-installation.test.mts',
  'series-model.test.mts',
  'series-tables.test.mts',
  'service-board.test.mts',
  'service-trial.test.mts',
  'sheet.test.mts',
  'site-health.test.mts',
  'specialty.test.mts',
  'station.test.mts',
  'storage.test.mts',
  'studio-geometry.test.mts',
  'support.test.mts',
  'trim.test.mts',
  'wire-output.test.mts',
  'wire.test.mts',
  'woodworking-geometry.test.mts',
  'woodworking-model.test.mts',
  'woodworking-presets.test.mts',
  'workshop-ii.test.mts',
  'workshop-iii.test.mts',
  'workshop.test.mts',
];

const BASELINE_BROWSER_TESTS: readonly string[] = [
  'accessory.browser.test.mts',
  'art-print.browser.test.mts',
  'art-sources.browser.test.mts',
  'art-studio.browser.test.mts',
  'artwork-studio-ii.browser.test.mts',
  'assembly-fasteners.browser.test.mts',
  'assembly-inspect.browser.test.mts',
  'assembly-kit.browser.test.mts',
  'assembly-labels.browser.test.mts',
  'assembly-motion.browser.test.mts',
  'assembly-studio.browser.test.mts',
  'assembly-trace.browser.test.mts',
  'assembly-usb.browser.test.mts',
  'auto-electronics.browser.test.mts',
  'auto-wire-ii.browser.test.mts',
  'auto-wire.browser.test.mts',
  'browser.test.mts',
  'build-sequence.browser.test.mts',
  'build.browser.test.mts',
  'cabinet-board.browser.test.mts',
  'cabinet-controls.browser.test.mts',
  'cabinet-inspection.browser.test.mts',
  'cabinet.browser.test.mts',
  'caster-set.browser.test.mts',
  'construction.browser.test.mts',
  'controller-hardware.browser.test.mts',
  'controller-live.browser.test.mts',
  'controller-pico.browser.test.mts',
  'controller-studio.browser.test.mts',
  'controls.browser.test.mts',
  'corner-construction.browser.test.mts',
  'cost-studio.browser.test.mts',
  'deck-evidence.browser.test.mts',
  'display-stand-acceptance.browser.test.mts',
  'display-stand-budget.browser.test.mts',
  'display-stand-checks.browser.test.mts',
  'display-stand-edit.browser.test.mts',
  'display-stand-views.browser.test.mts',
  'dock.browser.test.mts',
  'editable-copies.browser.test.mts',
  'editable-hardware.browser.test.mts',
  'electronics-wire.browser.test.mts',
  'electronics.browser.test.mts',
  'enclosure-storage.browser.test.mts',
  'enclosure-ui.browser.test.mts',
  'exploded.browser.test.mts',
  'first-host.browser.test.mts',
  'first-prototype.browser.test.mts',
  'first-readiness.browser.test.mts',
  'first-shopping.browser.test.mts',
  'form.browser.test.mts',
  'geometry-cabinet.browser.test.mts',
  'gesture.browser.test.mts',
  'heritage.browser.test.mts',
  'home-arcade.browser.test.mts',
  'legends-workshop.browser.test.mts',
  'legends.browser.test.mts',
  'machining-campaign.browser.test.mts',
  'machining-controller.browser.test.mts',
  'machining-deck-downstream.browser.test.mts',
  'machining-deck-dxf.browser.test.mts',
  'machining-deck-view.browser.test.mts',
  'machining.browser.test.mts',
  'modular-controls-ii.browser.test.mts',
  'modular.browser.test.mts',
  'motion.browser.test.mts',
  'outline-solids.browser.test.mts',
  'outline-ui.browser.test.mts',
  'panel-section.browser.test.mts',
  'pcb.browser.test.mts',
  'pocket-record.browser.test.mts',
  'precision-move.browser.test.mts',
  'precision.browser.test.mts',
  'preset-proof.browser.test.mts',
  'profile.browser.test.mts',
  'qualification.browser.test.mts',
  'ready-fabrication.browser.test.mts',
  'ready-gallery.browser.test.mts',
  'ready-hardware.browser.test.mts',
  'ready-joints.browser.test.mts',
  'ready-samples.browser.test.mts',
  'ready-sequence.browser.test.mts',
  'ready-templates.browser.test.mts',
  'ready.browser.test.mts',
  'reference-fit.browser.test.mts',
  'responsive.browser.test.mts',
  'rolling.browser.test.mts',
  'room.browser.test.mts',
  'series.browser.test.mts',
  'service-board.browser.test.mts',
  'service-trial.browser.test.mts',
  'sheet.browser.test.mts',
  'shortlist.browser.test.mts',
  'specialty.browser.test.mts',
  'support.browser.test.mts',
  'ux-access.browser.test.mts',
  'ux-build.browser.test.mts',
  'ux-tech.browser.test.mts',
  'wire.browser.test.mts',
  'woodworking.browser.test.mts',
  'workshop-ii.browser.test.mts',
  'workshop-iii.browser.test.mts',
  'workshop.browser.test.mts',
];

function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env['NODE_TEST_CONTEXT'];
  return env;
}

function writeFixture(root: string, relPath: string, content: string): void {
  const full = join(root, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
}

function isSortedUnique(paths: readonly string[]): boolean {
  for (let i = 1; i < paths.length; i++) {
    const prev = paths[i - 1];
    const curr = paths[i];
    if (prev === undefined || curr === undefined || prev >= curr) return false;
  }
  return true;
}

void test('repository discovery retains every baseline suite member and partitions lanes without cross-contamination', () => {
  const unit = discoverSuite('unit', repoRoot);
  const browser = discoverSuite('browser', repoRoot);
  const fuzz = discoverSuite('fuzz', repoRoot);
  const tooling = discoverSuite('tooling', repoRoot);

  assert.ok(isSortedUnique(unit), 'unit suite must be sorted and deduplicated');
  assert.ok(isSortedUnique(browser), 'browser suite must be sorted and deduplicated');
  assert.ok(isSortedUnique(fuzz), 'fuzz suite must be sorted and deduplicated');
  assert.ok(isSortedUnique(tooling), 'tooling suite must be sorted and deduplicated');

  const unitSet = new Set(unit);
  const browserSet = new Set(browser);

  // Every baseline 9d2d0a04 unit/fuzz/tooling entry must survive discovery once.
  const missingUnit = BASELINE_UNIT_TESTS.filter(
    (entry) => !unitSet.has(entry) && !unitSet.has('tests/unit/' + entry),
  );
  assert.deepEqual(missingUnit, [], 'missing baseline unit/fuzz/tooling tests');
  assert.deepEqual(
    unit.filter((p) => !p.includes('/')),
    [],
    'unit/fuzz tests must live under tests/unit or scripts, not repo root',
  );

  // Every baseline 9d2d0a04 browser entry (including bare browser.test.mts) must survive discovery once.
  const missingBrowser = BASELINE_BROWSER_TESTS.filter(
    (entry) => !browserSet.has(entry) && !browserSet.has('tests/browser/' + entry),
  );
  assert.deepEqual(missingBrowser, [], 'missing baseline browser tests');
  assert.deepEqual(
    browser.filter((p) => !p.includes('/')),
    [],
    'browser tests must live under tests/browser, not repo root',
  );

  // Every fuzz and tooling test belongs to the unit suite and never the browser suite.
  assert.ok(
    fuzz.some((p) => p === 'model.fuzz.test.ts' || p === 'tests/unit/model.fuzz.test.ts'),
    'fuzz suite must include model.fuzz.test.ts',
  );
  for (const path of [...fuzz, ...tooling]) {
    assert.ok(unitSet.has(path), `unit suite missing ${path}`);
    assert.ok(!browserSet.has(path), `browser suite must exclude ${path}`);
  }

  // Canonical tooling suite entries and bare browser entry stay in their expected lanes.
  for (const toolTest of [
    'scripts/check-upstream.test.mts',
    'scripts/notify-indexnow.test.mts',
    'scripts/pages-artifact.test.mts',
    'scripts/pr-labeler.test.mts',
    'scripts/run-tests.test.mts',
    'scripts/typescript-reminder.test.mts',
  ]) {
    assert.ok(tooling.includes(toolTest), `tooling suite missing ${toolTest}`);
    assert.ok(unitSet.has(toolTest), `unit suite missing ${toolTest}`);
  }
  assert.ok(
    browser.some((p) => p === 'browser.test.mts' || p === 'tests/browser/browser.test.mts'),
    'browser suite must include bare browser.test.mts',
  );

  // Disjointness between unit and browser suites, plus exclusion of compile-only and handbook tests.
  for (const path of unit) {
    assert.ok(!browserSet.has(path), `overlap between unit and browser: ${path}`);
  }
  for (const excluded of [
    'tests/type-contract.test.mts',
    'handbook/integrations/selector-compat.test.mts',
    'scripts/test-handbook.mts',
  ]) {
    assert.ok(!unitSet.has(excluded), `unit suite must exclude ${excluded}`);
    assert.ok(!browserSet.has(excluded), `browser suite must exclude ${excluded}`);
  }

  // Default package.json commands preserve post-test Workshop audit and separate handbook/fuzz lanes.
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };
  assert.match(
    pkg.scripts['test'] ?? '',
    /run-tests\.mts unit && node scripts\/workshop-audit\.mts/,
  );
  assert.match(pkg.scripts['test:browser'] ?? '', /run-tests\.mts browser/);
  assert.match(pkg.scripts['test:fuzz'] ?? '', /run-tests\.mts fuzz/);
  assert.match(
    pkg.scripts['test:handbook'] ?? '',
    /handbook\/integrations\/selector-compat\.test\.mts/,
  );
});

void test('isolated workspace discovers new matching tests once, forwards filters, and excludes non-suite files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arcade-discovery-'));
  try {
    const passBody =
      "import assert from 'node:assert/strict';\nimport test from 'node:test';\nvoid test('ok', () => {});\nvoid test('filtered-out-failure', () => { assert.fail('must not run when filtered'); });\n";
    // Valid matching files across root, tests/unit, tests/browser and scripts.
    writeFixture(dir, 'root-unit.test.mts', passBody);
    writeFixture(dir, 'tests/unit/added-unit.test.mts', passBody);
    writeFixture(dir, 'tests/unit/model.fuzz.test.ts', passBody);
    writeFixture(dir, 'scripts/tool-check.test.mts', passBody);
    writeFixture(dir, 'browser.test.mts', passBody);
    writeFixture(dir, 'tests/browser/added-ui.browser.test.mts', passBody);

    // Must be excluded from discovery.
    writeFixture(dir, 'tests/type-contract.test.mts', 'export const x: number = 1;\n');
    writeFixture(dir, 'tests/helper.mts', 'export const helper = true;\n');
    writeFixture(dir, 'tests/unit/helper.mts', 'export const unitHelper = true;\n');
    writeFixture(dir, 'tests/browser/helper.mts', 'export const browserHelper = true;\n');
    writeFixture(dir, 'tests/unit/fixtures/ignored.test.mts', passBody);
    writeFixture(dir, 'fixtures/ignored.test.mts', passBody);
    writeFixture(dir, '.build/editor/generated.test.mts', passBody);
    writeFixture(dir, '_site/generated.test.mts', passBody);
    writeFixture(dir, 'node_modules/pkg/dep.test.mts', passBody);
    writeFixture(dir, 'handbook/integrations/selector-compat.test.mts', passBody);
    writeFixture(dir, 'tests/browser/misplaced-unit.test.mts', passBody);
    writeFixture(dir, 'tests/unit/misplaced.browser.test.mts', passBody);

    assert.deepEqual(discoverSuite('unit', dir), [
      'root-unit.test.mts',
      'scripts/tool-check.test.mts',
      'tests/unit/added-unit.test.mts',
      'tests/unit/model.fuzz.test.ts',
    ]);
    assert.deepEqual(discoverSuite('browser', dir), [
      'browser.test.mts',
      'tests/browser/added-ui.browser.test.mts',
    ]);
    assert.deepEqual(discoverSuite('fuzz', dir), ['tests/unit/model.fuzz.test.ts']);
    assert.deepEqual(discoverSuite('tooling', dir), ['scripts/tool-check.test.mts']);

    // CLI --list outputs sorted unique POSIX paths.
    const listed = spawnSync(process.execPath, [runnerScript, 'unit', '--root', dir, '--list'], {
      encoding: 'utf8',
      env: cleanEnv(),
    });
    assert.equal(listed.status, 0);
    assert.deepEqual(listed.stdout.trim().split(/\r?\n/), [
      'root-unit.test.mts',
      'scripts/tool-check.test.mts',
      'tests/unit/added-unit.test.mts',
      'tests/unit/model.fuzz.test.ts',
    ]);

    // Unfiltered run fails because of filtered-out-failure; --test-name-pattern=^ok$ proves filtering actually executes.
    const unfiltered = spawnSync(process.execPath, [runnerScript, 'unit', '--root', dir], {
      encoding: 'utf8',
      env: cleanEnv(),
    });
    assert.notEqual(unfiltered.status, 0);
    assert.match(unfiltered.stdout + unfiltered.stderr, /must not run when filtered/);

    const filtered = spawnSync(
      process.execPath,
      [runnerScript, 'unit', '--root', dir, '--test-name-pattern=^ok$'],
      { encoding: 'utf8', env: cleanEnv() },
    );
    assert.equal(filtered.status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

void test('missing suites, unknown suites and failing tests propagate non-zero exit codes', () => {
  const emptyDir = mkdtempSync(join(tmpdir(), 'arcade-empty-suite-'));
  const failDir = mkdtempSync(join(tmpdir(), 'arcade-fail-suite-'));
  try {
    assert.throws(() => parseArgs([]), /Expected a test suite/);
    assert.throws(() => parseArgs(['unknown']), /Expected a test suite/);
    assert.throws(() => discoverSuite('unit', emptyDir), /No test files discovered/);

    const missingRun = spawnSync(process.execPath, [runnerScript, 'browser', '--root', emptyDir], {
      encoding: 'utf8',
      env: cleanEnv(),
    });
    assert.notEqual(missingRun.status, 0);
    assert.match(missingRun.stderr, /No test files discovered/);

    writeFixture(
      failDir,
      'tests/unit/deliberate-failure.test.mts',
      "import assert from 'node:assert/strict';\nimport test from 'node:test';\nvoid test('fails', () => { assert.fail('expected failure'); });\n",
    );
    const failRun = spawnSync(process.execPath, [runnerScript, 'unit', '--root', failDir], {
      encoding: 'utf8',
      env: cleanEnv(),
    });
    assert.notEqual(failRun.status, 0);
    assert.match(failRun.stdout + failRun.stderr, /expected failure/);

    // --root=<dir> form works and rejects empty value.
    assert.equal(parseArgs(['unit', `--root=${failDir}`]).rootDir, failDir);
    assert.throws(() => parseArgs(['unit', '--root=']), /Expected a directory path/);
    const missingEq = spawnSync(
      process.execPath,
      [runnerScript, 'unit', `--root=${emptyDir}`, '--list'],
      {
        encoding: 'utf8',
        env: cleanEnv(),
      },
    );
    assert.notEqual(missingEq.status, 0);

    // .browser.test.ts classifies as browser, never unit.
    assert.equal(isBrowserTestName('browser.test.ts'), true);
    assert.equal(isBrowserTestName('extra.browser.test.ts'), true);
    assert.equal(isUnitTestName('extra.browser.test.ts'), false);

    // Symlinked runner path still executes CLI entrypoint, and symlinked test files/dirs are skipped.
    try {
      const linkEntry = join(failDir, 'run-tests-link.mts');
      symlinkSync(runnerScript, linkEntry);
      const viaLink = spawnSync(
        process.execPath,
        [linkEntry, 'unit', `--root=${failDir}`, '--list'],
        {
          encoding: 'utf8',
          env: cleanEnv(),
        },
      );
      assert.equal(viaLink.status, 0);
      assert.deepEqual(viaLink.stdout.trim().split(/\r?\n/), [
        'tests/unit/deliberate-failure.test.mts',
      ]);

      const symTarget = join(failDir, 'external-dir');
      writeFixture(
        symTarget,
        'symlinked.test.mts',
        "import test from 'node:test';\nvoid test('s', () => {});\n",
      );
      symlinkSync(
        join(symTarget, 'symlinked.test.mts'),
        join(failDir, 'tests/unit/symlinked-file.test.mts'),
      );
      symlinkSync(symTarget, join(failDir, 'tests/unit/symlinked-dir'));
      assert.deepEqual(discoverSuite('unit', failDir), ['tests/unit/deliberate-failure.test.mts']);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EPERM')) throw error;
    }
  } finally {
    rmSync(emptyDir, { recursive: true, force: true });
    rmSync(failDir, { recursive: true, force: true });
  }
});
