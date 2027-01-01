import { spawnSync } from 'node:child_process';
import { readdirSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type TestSuite = 'unit' | 'browser' | 'fuzz' | 'tooling';

const SUITES: readonly TestSuite[] = ['unit', 'browser', 'fuzz', 'tooling'];
const IGNORED_DIRS = new Set([
  '.astro',
  '.build',
  '.git',
  '.theme-source',
  '_site',
  'dist',
  'fixtures',
  'handbook',
  'node_modules',
  'playwright-report',
  'release-candidate',
  'test-results',
  'vendor',
]);
const TYPE_ONLY_CONTRACTS = new Set(['tests/type-contract.test.mts']);

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function isTestSuite(value: string): value is TestSuite {
  return (SUITES as readonly string[]).includes(value);
}

export function isBrowserTestName(name: string): boolean {
  return (
    name === 'browser.test.mts' ||
    name === 'browser.test.ts' ||
    name.endsWith('.browser.test.mts') ||
    name.endsWith('.browser.test.ts')
  );
}

export function isFuzzTestName(name: string): boolean {
  return name.endsWith('.fuzz.test.ts') || name.endsWith('.fuzz.test.mts');
}

export function isUnitTestName(name: string): boolean {
  return (name.endsWith('.test.mts') || name.endsWith('.test.ts')) && !isBrowserTestName(name);
}

function comparePaths(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function scanDirectory(
  rootDir: string,
  relDir: string,
  recursive: boolean,
  matches: (name: string) => boolean,
  found: Set<string>,
): void {
  const fullDir = relDir ? join(rootDir, relDir) : rootDir;
  let entries;
  try {
    entries = readdirSync(fullDir, { withFileTypes: true });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }
  entries.sort((a, b) => comparePaths(a.name, b.name));
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!recursive || entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) continue;
      scanDirectory(rootDir, relPath, true, matches, found);
      continue;
    }
    if (!entry.isFile() || TYPE_ONLY_CONTRACTS.has(relPath)) continue;
    if (matches(entry.name)) found.add(relPath);
  }
}

export function discoverSuite(suite: TestSuite, rootDir = repoRoot): string[] {
  const found = new Set<string>();
  if (suite === 'unit') {
    scanDirectory(rootDir, '', false, isUnitTestName, found);
    scanDirectory(rootDir, 'tests/unit', true, isUnitTestName, found);
    scanDirectory(rootDir, 'scripts', true, isUnitTestName, found);
  } else if (suite === 'browser') {
    scanDirectory(rootDir, '', false, isBrowserTestName, found);
    scanDirectory(rootDir, 'tests/browser', true, isBrowserTestName, found);
  } else if (suite === 'tooling') {
    scanDirectory(rootDir, 'scripts', true, isUnitTestName, found);
  } else {
    scanDirectory(rootDir, '', false, isFuzzTestName, found);
    scanDirectory(rootDir, 'tests/unit', true, isFuzzTestName, found);
  }
  const files = [...found].sort(comparePaths);
  if (files.length === 0) {
    throw new Error(`No test files discovered for suite "${suite}" in ${rootDir}.`);
  }
  return files;
}

export interface ParsedArgs {
  suite: TestSuite;
  list: boolean;
  rootDir: string;
  testArgs: string[];
}

export function parseArgs(argv: readonly string[]): ParsedArgs {
  const suiteArg = argv[0];
  if (!suiteArg || !isTestSuite(suiteArg)) {
    throw new Error(
      `Expected a test suite (${SUITES.join(', ')}), received: ${suiteArg ?? '(none)'}.`,
    );
  }
  let list = false;
  let rootDir = repoRoot;
  const testArgs: string[] = [];
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === undefined) continue;
    if (arg === '--') {
      testArgs.push(...argv.slice(i + 1));
      break;
    }
    if (arg === '--list') {
      list = true;
      continue;
    }
    if (arg === '--root') {
      const next = argv[i + 1];
      if (!next) throw new Error('Expected a directory path after --root.');
      rootDir = resolve(next);
      i++;
      continue;
    }
    if (arg.startsWith('--root=')) {
      const value = arg.slice('--root='.length);
      if (!value) throw new Error('Expected a directory path after --root=.');
      rootDir = resolve(value);
      continue;
    }
    testArgs.push(arg);
  }
  return { suite: suiteArg, list, rootDir, testArgs };
}

export function runSuite(
  suite: TestSuite,
  options?: { rootDir?: string; testArgs?: readonly string[] },
): number {
  const rootDir = options?.rootDir ?? repoRoot;
  const testArgs = options?.testArgs ?? [];
  const files = discoverSuite(suite, rootDir);
  const run = spawnSync(process.execPath, ['--test', ...testArgs, ...files], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  if (run.error) throw run.error;
  if (run.signal) {
    throw new Error(`Test runner for suite "${suite}" terminated by signal ${run.signal}.`);
  }
  return run.status ?? 1;
}

function isMainEntry(entry: string | undefined): boolean {
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return import.meta.url === pathToFileURL(resolve(entry)).href;
  }
}

if (isMainEntry(process.argv[1])) {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.list) {
      const files = discoverSuite(parsed.suite, parsed.rootDir);
      console.log(files.join('\n'));
    } else {
      process.exitCode = runSuite(parsed.suite, {
        rootDir: parsed.rootDir,
        testArgs: parsed.testArgs,
      });
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Test discovery failed.');
    process.exitCode = 1;
  }
}
