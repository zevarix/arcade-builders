import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Pass literal paths as argv. cmd.exe preserves single quotes in package scripts.
const modules = [
  'model.mjs',
  'svg-model.mjs',
  'hardware/fabrication-review.mjs',
  'hardware/planning-clearances.mjs',
  'layout-model.mjs',
  'group-copy-model.mjs',
  'edit-model.mjs',
  'editor/transform-model.mjs',
  'editor/dxf-model.mjs',
  'editor/print-model.mjs',
  'editor/print-pdf.mjs',
  'editor/console-presets.mjs',
  'decal-model.mjs',
  'exports.mjs',
].map((name) => '.build/editor/' + name);
const dir = mkdtempSync(join(tmpdir(), 'arcade-coverage-'));
try {
  const report = join(dir, 'coverage.lcov');
  const run = spawnSync(
    process.execPath,
    [
      '--test',
      '--experimental-test-coverage',
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      '--test-reporter=lcov',
      '--test-reporter-destination=' + report,
      ...modules.map((file) => '--test-coverage-include=' + file),
      '--test-coverage-lines=95',
      '--test-coverage-branches=84',
      '--test-coverage-functions=95',
      'tests/unit/model.test.mts',
      'tests/unit/exports.test.mts',
      'tests/unit/dxf.test.mts',
    ],
    { stdio: 'inherit' },
  );
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error('Coverage run failed');
  const sources = readFileSync(report, 'utf8')
    .replaceAll('\\', '/')
    .split(/\r?\n/)
    .filter((line) => line.startsWith('SF:'))
    .map((line) => line.slice(3));
  for (const file of modules) {
    if (!sources.some((source) => source === file || source.endsWith('/' + file)))
      throw Error('Missing coverage for ' + file);
  }
  console.log('Confirmed coverage for all ' + modules.length + ' modules.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
