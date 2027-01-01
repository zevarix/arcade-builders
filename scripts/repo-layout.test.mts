import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { classifyPaths } from './pr-labeler.mts';
import { discoverSuite, repoRoot } from './run-tests.mts';

const ROOT_CORE_MODULES: readonly string[] = [
  'app.mts',
  'decal-model.mts',
  'edit-model.mts',
  'exports.mts',
  'group-copy-model.mts',
  'layout-model.mts',
  'model.mts',
  'svg-model.mts',
];

const ROOT_HOSTING_FILES: readonly string[] = ['.nojekyll', 'index.html'];

const ROOT_DOC_FILES: readonly string[] = [
  'ACCESSIBILITY.md',
  'AGENTS.md',
  'CODE_OF_CONDUCT.md',
  'CONTRIBUTING.md',
  'LICENSE',
  'README.md',
  'SECURITY.md',
  'SUPPORT.md',
];

const ROOT_CONFIG_FILES: readonly string[] = [
  '.editorconfig',
  '.gitattributes',
  '.gitignore',
  '.nvmrc',
  '.prettierignore',
  '.prettierrc.json',
  'eslint.config.mjs',
  'package-lock.json',
  'package.json',
  'tsconfig.json',
  'tsconfig.tools.json',
  'tsconfig.typecheck.json',
];

const EXPECTED_ROOT_FILES: readonly string[] = [
  ...ROOT_CORE_MODULES,
  ...ROOT_HOSTING_FILES,
  ...ROOT_DOC_FILES,
  ...ROOT_CONFIG_FILES,
].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

const IGNORED_UNTRACKED_ROOT_FILES = new Set(['.DS_Store', '.git']);

const DOCUMENTED_FILES: readonly string[] = [
  'CONTRIBUTING.md',
  'docs/TYPESCRIPT.md',
  'docs/EDITABLE-PRESETS.md',
  'docs/STUDIO-COMPONENTS.md',
  'README.md',
];

function sorted(values: readonly string[]): string[] {
  return [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function listRootTrackedFiles(): string[] {
  if (existsSync(join(repoRoot, '.git'))) {
    const output = execFileSync('git', ['ls-files'], { cwd: repoRoot, encoding: 'utf8' });
    return sorted(
      output.split(/\r?\n/).filter((entry) => entry.length > 0 && !entry.includes('/')),
    );
  }
  return sorted(
    readdirSync(repoRoot, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !IGNORED_UNTRACKED_ROOT_FILES.has(entry.name))
      .map((entry) => entry.name),
  );
}

function stripFencedCode(markdown: string): string {
  return markdown.replace(/^```[\s\S]*?^```/gm, '');
}

function headingSlug(heading: string): string {
  return heading
    .toLowerCase()
    .replaceAll('`', '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

function collectHeadingSlugs(filePath: string): Set<string> {
  const slugs = new Set<string>();
  const text = stripFencedCode(readFileSync(filePath, 'utf8'));
  for (const line of text.split(/\r?\n/)) {
    const match = /^#{1,6}\s+(.+)$/.exec(line);
    if (match?.[1]) slugs.add(headingSlug(match[1]));
  }
  return slugs;
}

function extractMarkdownTargets(markdown: string): string[] {
  const stripped = stripFencedCode(markdown);
  const targets: string[] = [];
  for (const match of stripped.matchAll(/!?\[[^[\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    if (match[1]) targets.push(match[1]);
  }
  for (const match of stripped.matchAll(/\[!\[[^[\]]*\]\([^)]+\)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    if (match[1]) targets.push(match[1]);
  }
  return targets;
}

void test('repository root preserves documented retained files with zero root tests, stylesheets, or unexpected .mts modules', () => {
  assert.equal(new Set(EXPECTED_ROOT_FILES).size, EXPECTED_ROOT_FILES.length);

  const trackedRoot = listRootTrackedFiles();
  const trackedSet = new Set(trackedRoot);
  for (const retained of EXPECTED_ROOT_FILES) {
    assert.ok(trackedSet.has(retained), `Documented retained root file missing: ${retained}`);
  }
  assert.deepEqual(
    trackedRoot.filter((name) => name.endsWith('.css')),
    [],
    'No tracked *.css files may exist at the repository root',
  );
  assert.deepEqual(
    trackedRoot.filter((name) => name.endsWith('.test.mts') || name.endsWith('.test.ts')),
    [],
    'No tracked test files may exist at the repository root',
  );
  assert.deepEqual(
    trackedRoot.filter((name) => name.endsWith('.mts')),
    sorted(ROOT_CORE_MODULES),
    'Only the retained public core/entry-point .mts modules may be tracked at the repository root',
  );

  const diskRootFiles = sorted(
    readdirSync(repoRoot, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name),
  );
  assert.deepEqual(
    diskRootFiles.filter((name) => name.endsWith('.css')),
    [],
    'No *.css files may exist at the repository root',
  );
  assert.deepEqual(
    diskRootFiles.filter((name) => name.endsWith('.test.mts') || name.endsWith('.test.ts')),
    [],
    'No test files may exist at the repository root',
  );
  assert.deepEqual(
    diskRootFiles.filter((name) => name.endsWith('.mts')),
    sorted(ROOT_CORE_MODULES),
    'Only the retained public core/entry-point .mts modules may exist at the repository root',
  );

  // Every retained root .mts module compiles 1-to-1 to public /<name>.mjs in both serve and assemble-site.
  const assembler = readFileSync(join(repoRoot, 'scripts/assemble-site.mts'), 'utf8');
  const devServer = readFileSync(join(repoRoot, 'scripts/serve.mts'), 'utf8');
  for (const sourceFile of ROOT_CORE_MODULES) {
    const publicModule = sourceFile.replace(/\.mts$/, '.mjs');
    assert.ok(
      assembler.includes(`'${publicModule}'`),
      `scripts/assemble-site.mts must publish ${publicModule}`,
    );
    assert.ok(
      devServer.includes(`'/${publicModule}'`),
      `scripts/serve.mts must serve /${publicModule}`,
    );
  }

  // This layout guard itself is auto-discovered in tooling and unit, never browser.
  const selfPath = 'scripts/repo-layout.test.mts';
  assert.ok(discoverSuite('tooling', repoRoot).includes(selfPath));
  assert.ok(discoverSuite('unit', repoRoot).includes(selfPath));
  assert.ok(!discoverSuite('browser', repoRoot).includes(selfPath));
});

void test('PR labeler classifies all retained root studio modules, styles and relocated tests cleanly', () => {
  for (const moduleName of ROOT_CORE_MODULES) {
    assert.deepEqual(
      classifyPaths([moduleName]),
      ['area: studio'],
      `Retained root studio module ${moduleName} must match area: studio`,
    );
    assert.deepEqual(
      classifyPaths(['nested/' + moduleName]),
      [],
      `Nested copy nested/${moduleName} must not match root studio rule`,
    );
  }

  assert.deepEqual(classifyPaths(['index.html']), ['area: studio']);
  assert.deepEqual(classifyPaths(['editor/desktop.mts']), ['area: studio']);
  assert.deepEqual(classifyPaths(['styles/styles.css']), ['area: studio']);
  assert.deepEqual(classifyPaths(['styles/cabinet.css']), ['area: studio']);
  assert.deepEqual(classifyPaths(['styles.css']), []);

  for (const ciPath of [
    'tests/unit/model.test.mts',
    'tests/unit/model.fuzz.test.ts',
    'tests/browser/browser.test.mts',
    'tests/type-contract.test.mts',
    'scripts/repo-layout.test.mts',
  ]) {
    assert.deepEqual(classifyPaths([ciPath]), ['area: ci'], `${ciPath} must match area: ci`);
  }
});

void test('repository layout and preset docs have valid relative local Markdown links and no stale test paths', () => {
  const unitTests = new Set(
    readdirSync(join(repoRoot, 'tests/unit')).filter(
      (name) => name.endsWith('.test.mts') || name.endsWith('.test.ts'),
    ),
  );
  const browserTests = new Set(
    readdirSync(join(repoRoot, 'tests/browser')).filter(
      (name) => name.endsWith('.test.mts') || name.endsWith('.test.ts'),
    ),
  );

  for (const relDoc of DOCUMENTED_FILES) {
    const absDoc = join(repoRoot, relDoc);
    const content = readFileSync(absDoc, 'utf8');
    const docDir = dirname(absDoc);

    for (const rawTarget of extractMarkdownTargets(content)) {
      if (/^(https?:|mailto:|\/)/i.test(rawTarget)) continue;
      const [pathWithoutQuery = ''] = rawTarget.split('?');
      const [pathPart = '', fragment = ''] = pathWithoutQuery.split('#');
      const resolvedTarget = pathPart ? resolve(docDir, pathPart) : absDoc;
      assert.ok(
        existsSync(resolvedTarget),
        `Broken relative Markdown link in ${relDoc}: ${rawTarget}`,
      );
      if (fragment && statSync(resolvedTarget).isFile() && resolvedTarget.endsWith('.md')) {
        const slugs = collectHeadingSlugs(resolvedTarget);
        assert.ok(slugs.has(fragment), `Broken Markdown heading anchor in ${relDoc}: ${rawTarget}`);
      }
    }

    for (const match of content.matchAll(/`([A-Za-z0-9_./-]+\.test\.m?ts)`/g)) {
      const ref = match[1];
      if (!ref) continue;
      if (unitTests.has(ref)) {
        assert.fail(
          `Stale bare unit test path in ${relDoc}: \`${ref}\` (expected tests/unit/${ref})`,
        );
      }
      if (browserTests.has(ref)) {
        assert.fail(
          `Stale bare browser test path in ${relDoc}: \`${ref}\` (expected tests/browser/${ref})`,
        );
      }
    }
  }
});
