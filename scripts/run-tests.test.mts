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

void test('repository discovery partitions unit, browser, fuzz and tooling suites without cross-contamination', () => {
  const unit = discoverSuite('unit', repoRoot);
  const browser = discoverSuite('browser', repoRoot);
  const fuzz = discoverSuite('fuzz', repoRoot);
  const tooling = discoverSuite('tooling', repoRoot);

  assert.ok(isSortedUnique(unit), 'unit suite must be sorted and deduplicated');
  assert.ok(isSortedUnique(browser), 'browser suite must be sorted and deduplicated');
  assert.ok(isSortedUnique(fuzz), 'fuzz suite must be sorted and deduplicated');
  assert.ok(isSortedUnique(tooling), 'tooling suite must be sorted and deduplicated');

  // Every fuzz and tooling test belongs to the unit suite and never the browser suite.
  assert.ok(
    fuzz.some((p) => p === 'model.fuzz.test.ts' || p === 'tests/unit/model.fuzz.test.ts'),
    'fuzz suite must include model.fuzz.test.ts',
  );
  for (const path of [...fuzz, ...tooling]) {
    assert.ok(unit.includes(path), `unit suite missing ${path}`);
    assert.ok(!browser.includes(path), `browser suite must exclude ${path}`);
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
    assert.ok(unit.includes(toolTest), `unit suite missing ${toolTest}`);
  }
  assert.ok(
    browser.some((p) => p === 'browser.test.mts' || p === 'tests/browser/browser.test.mts'),
    'browser suite must include bare browser.test.mts',
  );

  // Disjointness between unit and browser suites, plus exclusion of compile-only and handbook tests.
  const browserSet = new Set(browser);
  for (const path of unit) {
    assert.ok(!browserSet.has(path), `overlap between unit and browser: ${path}`);
  }
  for (const excluded of [
    'tests/type-contract.test.mts',
    'handbook/integrations/selector-compat.test.mts',
    'scripts/test-handbook.mts',
  ]) {
    assert.ok(!unit.includes(excluded), `unit suite must exclude ${excluded}`);
    assert.ok(!browser.includes(excluded), `browser suite must exclude ${excluded}`);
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

void test('isolated workspace discovers new matching tests once and excludes helpers, generated files, deps, fixtures and the other suite', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arcade-discovery-'));
  try {
    const passBody = "import test from 'node:test';\nvoid test('ok', () => {});\n";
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

    // CLI --list and filtered execution succeed on passing tests.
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

    const passed = spawnSync(
      process.execPath,
      [runnerScript, 'unit', '--root', dir, '--test-name-pattern=ok'],
      { encoding: 'utf8', env: cleanEnv() },
    );
    assert.equal(passed.status, 0);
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
