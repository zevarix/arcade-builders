import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyPaths, createGitHubRequest, requestedApply, runLabeler } from './pr-labeler.mts';
import type { GitHubRequest } from './pr-labeler.mts';

const repository = {
  id: 1494557677,
  full_name: 'zevarix/arcade-builders',
  default_branch: 'main',
  private: false,
  archived: false,
};
const configured = [
  'area: studio',
  'area: handbook',
  'area: ci',
  'dependencies',
  'community',
  'security',
];
const labels = (names: readonly string[]) => names.map((name) => ({ name }));
const pull = {
  number: 195,
  state: 'open',
  head: { sha: 'a'.repeat(40), ref: 'feature', repo: { id: 123 } },
  base: { sha: 'b'.repeat(40), ref: 'main', repo: repository },
  changed_files: 2,
  labels: labels(['documentation']),
};
const changed = [
  { filename: 'docs/PROJECT.md', status: 'modified' },
  { filename: 'handbook/package.json', status: 'modified' },
];
const listPath = '/pulls?state=open&base=main&sort=created&direction=desc&per_page=50&page=1';
const labelsPath = '/labels?per_page=100&page=1';
const filesPath = '/pulls/195/files?per_page=100&page=1';
type Override = (path: string, count: number) => unknown;
function fixture(overrides: Override = () => undefined) {
  const calls: { path: string; add: readonly string[] | undefined }[] = [];
  let current = [...pull.labels];
  const request: GitHubRequest = (path, add) => {
    calls.push({ path, add });
    const count = calls.filter((call) => call.path === path).length;
    const override = overrides(path, count);
    if (override !== undefined) return Promise.resolve(override);
    if (path === '') return Promise.resolve(repository);
    if (path === labelsPath) return Promise.resolve(labels(configured));
    if (path === listPath) return Promise.resolve([pull]);
    if (path === '/pulls/195') return Promise.resolve({ ...pull, labels: current });
    if (path === filesPath) return Promise.resolve(changed);
    if (path === '/issues/195/labels' && add) {
      current = labels([...new Set([...current.map((label) => label.name), ...add])]);
      return Promise.resolve(current);
    }
    return Promise.reject(new Error('Unexpected API request in test.'));
  };
  return { request, calls, current: () => current.map((label) => label.name) };
}

void test('root names, nested paths, dotfiles, exact prefixes and overlapping rules retain the former matching semantics', () => {
  const cases: [string, string[]][] = [
    ['app.mts', ['area: studio']],
    ['decal-model.mts', ['area: studio']],
    ['edit-model.mts', ['area: studio']],
    ['exports.mts', ['area: studio']],
    ['group-copy-model.mts', ['area: studio']],
    ['layout-model.mts', ['area: studio']],
    ['model.mts', ['area: studio']],
    ['svg-model.mts', ['area: studio']],
    ['editor/.nested/anything', ['area: studio']],
    ['index.html', ['area: studio']],
    ['styles/styles.css', ['area: studio']],
    ['styles/cabinet.css', ['area: studio']],
    ['styles-old/styles.css', []],
    ['styles', []],
    ['styles.css', []],
    ['nested/model.mts', []],
    ['nested/decal-model.mts', []],
    ['editor-old/foo', []],
    ['editor', []],
    ['handbook/nested/guide.md', ['area: handbook']],
    ['docs/PROJECT.md', ['area: handbook']],
    ['docs-old/PROJECT.md', []],
    ['.github/workflows/dependency-review.yml', ['area: ci', 'security']],
    ['scripts/thing.mts', ['area: ci']],
    ['nested/.test.mts', ['area: ci']],
    ['root.test.mts', ['area: ci']],
    ['tests/fixture', ['area: ci']],
    ['tests/unit/model.test.mts', ['area: ci']],
    ['tests/unit/model.fuzz.test.ts', ['area: ci']],
    ['tests/browser/browser.test.mts', ['area: ci']],
    ['tests/type-contract.test.mts', ['area: ci']],
    ['tsconfig.tools.json', ['area: ci']],
    ['tsconfig.json', ['area: ci']],
    ['nested/tsconfig.json', []],
    ['eslint.config.mjs', ['area: ci']],
    ['package.json', ['dependencies']],
    ['.hidden/package-lock.json', ['dependencies']],
    ['.github/dependabot.yml', ['dependencies', 'security']],
    ['CONTRIBUTING.md', ['community']],
    ['CODE_OF_CONDUCT.md', ['community']],
    ['SUPPORT.md', ['community']],
    ['ACCESSIBILITY.md', ['community']],
    ['.github/ISSUE_TEMPLATE/bug.yml', ['community']],
    ['.github/pull_request_template.md', ['community']],
    ['SECURITY.md', ['security']],
    ['nested/SECURITY.md', []],
    ['Docs/foo.md', []],
    ['docs/$(echo never-execute)\n::error::not-a-command', ['area: handbook']],
  ];
  for (const [path, expected] of cases) assert.deepEqual(classifyPaths([path]), expected, path);
  assert.deepEqual(classifyPaths([]), []);
  assert.deepEqual(classifyPaths(['package.json', 'docs/README.md', 'package-lock.json']), [
    'area: handbook',
    'dependencies',
  ]);
});

void test('default dry run plans only missing labels without changing manual labels or making writes', async () => {
  const f = fixture();
  assert.deepEqual(await runLabeler(f.request), [
    { number: 195, labelsToAdd: ['area: handbook', 'dependencies'], applied: false },
  ]);
  assert.equal(
    f.calls.some((call) => call.add !== undefined),
    false,
  );
  assert.deepEqual(f.current(), ['documentation']);
});

void test('apply adds only missing labels and verifies the updated PR without replacing manual labels', async () => {
  const f = fixture();
  assert.deepEqual(await runLabeler(f.request, true), [
    { number: 195, labelsToAdd: ['area: handbook', 'dependencies'], applied: true },
  ]);
  const writes = f.calls.filter((call) => call.add !== undefined);
  assert.deepEqual(writes, [
    { path: '/issues/195/labels', add: ['area: handbook', 'dependencies'] },
  ]);
  assert.deepEqual(f.current(), ['documentation', 'area: handbook', 'dependencies']);
  assert.equal(f.calls.at(-1)?.path, '/pulls/195');
});

void test('a rename uses its destination and a removed file retains its current path', async () => {
  const f = fixture((path) => {
    if (path === filesPath)
      return [
        { filename: 'new.txt', previous_filename: 'SECURITY.md', status: 'renamed' },
        { filename: 'editor/old.mts', status: 'removed' },
      ];
    return undefined;
  });
  assert.deepEqual(await runLabeler(f.request), [
    { number: 195, labelsToAdd: ['area: studio'], applied: false },
  ]);
});

void test('an already-labeled or empty change never issues a write', async () => {
  const f = fixture((path) =>
    path === '/pulls/195'
      ? { ...pull, labels: labels(['documentation', 'area: handbook', 'dependencies']) }
      : undefined,
  );
  assert.deepEqual(await runLabeler(f.request, true), [
    { number: 195, labelsToAdd: [], applied: false },
  ]);
  assert.equal(
    f.calls.some((call) => call.add !== undefined),
    false,
  );
  const empty = fixture((path) =>
    path === '/pulls/195' ? { ...pull, changed_files: 0 } : path === filesPath ? [] : undefined,
  );
  assert.deepEqual(await runLabeler(empty.request, true), [
    { number: 195, labelsToAdd: [], applied: false },
  ]);
  assert.equal(
    empty.calls.some((call) => call.add !== undefined),
    false,
  );
});

void test('file pagination reads the declared count across pages', async () => {
  const f = fixture((path) => {
    if (path === '/pulls/195') return { ...pull, changed_files: 101 };
    if (path === filesPath)
      return Array.from({ length: 100 }, (_, i) => ({
        filename: 'other/file-' + i,
        status: 'modified',
      }));
    if (path === '/pulls/195/files?per_page=100&page=2')
      return [{ filename: 'package-lock.json', status: 'added' }];
    return undefined;
  });
  assert.deepEqual(await runLabeler(f.request), [
    { number: 195, labelsToAdd: ['dependencies'], applied: false },
  ]);
});

void test('malformed, truncated, duplicate, over-cap, stale or wrong-repository input fails closed before a write', async () => {
  const overrides: Override[] = [
    (p) => (p === '' ? { ...repository, id: 999 } : undefined),
    (p) =>
      p === labelsPath ? labels(configured.filter((name) => name !== 'security')) : undefined,
    (p) => (p === listPath ? [pull, pull] : undefined),
    (p) =>
      p === listPath
        ? Array.from({ length: 51 }, (_, i) => ({ ...pull, number: i + 1 }))
        : undefined,
    (p) => (p === '/pulls/195' ? { ...pull, changed_files: 3001 } : undefined),
    (p) => (p === filesPath ? changed.slice(0, 1) : undefined),
    (p) => (p === filesPath ? [changed[0], changed[0]] : undefined),
    (p) =>
      p === filesPath
        ? [{ filename: '../SECURITY.md', status: 'modified' }, changed[1]]
        : undefined,
    (p) => (p === filesPath ? [{ filename: 'new.txt', status: 'renamed' }, changed[1]] : undefined),
    (p) => (p === filesPath ? [{ filename: 'new.txt', status: 'unknown' }, changed[1]] : undefined),
    (p) =>
      p === '/pulls/195'
        ? { ...pull, base: { ...pull.base, repo: { ...repository, id: 999 } } }
        : undefined,
    (p) => (p === '/pulls/195' ? { ...pull, base: { ...pull.base, ref: 'other' } } : undefined),
    (p, count) =>
      p === '/pulls/195' && count >= 2
        ? { ...pull, head: { ...pull.head, sha: 'c'.repeat(40) } }
        : undefined,
    (p, count) =>
      p === '/pulls/195' && count >= 3
        ? { ...pull, base: { ...pull.base, sha: 'd'.repeat(40) } }
        : undefined,
    (p, count) => (p === '/pulls/195' && count >= 2 ? { ...pull, state: 'closed' } : undefined),
    (p, count) =>
      p === labelsPath && count >= 2
        ? labels(configured.filter((name) => name !== 'dependencies'))
        : undefined,
  ];
  for (const override of overrides) {
    const f = fixture(override);
    await assert.rejects(runLabeler(f.request, true));
    assert.equal(
      f.calls.some((call) => call.add !== undefined),
      false,
    );
  }
});

void test('a new manual label just before apply is preserved and a newly present category is not sent', async () => {
  const f = fixture((path, count) =>
    path === '/pulls/195' && count === 3
      ? { ...pull, labels: labels(['documentation', 'area: handbook']) }
      : undefined,
  );
  // Simulate an independently updated label set in the POST response.
  const api: GitHubRequest = (path, add) =>
    path === '/issues/195/labels' && add
      ? Promise.resolve(labels(['documentation', 'area: handbook', ...add]))
      : path === '/pulls/195' && f.calls.filter((call) => call.path === '/pulls/195').length === 3
        ? Promise.resolve({
            ...pull,
            labels: labels(['documentation', 'area: handbook', 'dependencies']),
          })
        : f.request(path, add);
  assert.deepEqual(await runLabeler(api, true), [
    { number: 195, labelsToAdd: ['dependencies'], applied: true },
  ]);
});

void test('API errors stop the run without writes; unverified write readback fails', async () => {
  const f = fixture((path) => {
    if (path === filesPath) throw new Error('simulated API failure');
    return undefined;
  });
  await assert.rejects(runLabeler(f.request, true), /simulated API failure/);
  assert.equal(
    f.calls.some((call) => call.add !== undefined),
    false,
  );
  const g = fixture((path) =>
    path === '/issues/195/labels' ? labels(['documentation']) : undefined,
  );
  await assert.rejects(runLabeler(g.request, true));
});

const workflowEnv = {
  GITHUB_ACTIONS: 'true',
  GITHUB_REPOSITORY: 'zevarix/arcade-builders',
  GITHUB_REPOSITORY_ID: '1494557677',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_WORKFLOW_REF: 'zevarix/arcade-builders/.github/workflows/labeler.yml@refs/heads/main',
  GITHUB_SHA: 'a'.repeat(40),
  GH_TOKEN: 'test-token',
};
void test('apply is explicit and restricted to the trusted main workflow', () => {
  assert.equal(requestedApply([], {}), false);
  assert.equal(requestedApply(['--apply'], workflowEnv), true);
  assert.equal(
    requestedApply(['--apply'], { ...workflowEnv, GITHUB_EVENT_NAME: 'schedule' }),
    true,
  );
  for (const key of Object.keys(workflowEnv))
    assert.throws(() => requestedApply(['--apply'], { ...workflowEnv, [key]: '' }));
  assert.throws(() =>
    requestedApply(['--apply'], { ...workflowEnv, GITHUB_EVENT_NAME: 'pull_request' }),
  );
  assert.throws(() => requestedApply(['--force'], workflowEnv));
});

void test('HTTP transport uses the fixed API origin, additive POST only when authorized, and rejects error responses', async () => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fakeFetch: typeof fetch = (input, init) => {
    calls.push({
      url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      init,
    });
    return Promise.resolve(new Response(JSON.stringify(labels(['area: studio'])), { status: 200 }));
  };
  const readOnly = createGitHubRequest(undefined, false, fakeFetch);
  await readOnly('/pulls/195');
  assert.equal(calls[0]?.url, 'https://api.github.com/repos/zevarix/arcade-builders/pulls/195');
  assert.equal(calls[0]?.init?.method, 'GET');
  assert.equal(calls[0]?.init?.redirect, 'error');
  assert.equal(new Headers(calls[0]?.init?.headers).has('Authorization'), false);
  await assert.rejects(readOnly('/issues/195/labels', ['area: studio']));
  const writable = createGitHubRequest('test-token', true, fakeFetch);
  await writable('/issues/195/labels', ['area: studio']);
  assert.equal(calls[1]?.init?.method, 'POST');
  assert.equal(calls[1]?.init?.body, '{"labels":["area: studio"]}');
  await assert.rejects(writable('/issues/195/labels', ['not-configured']));
  await assert.rejects(writable('/labels', ['area: studio']));
  assert.equal(calls.length, 2);
  await assert.rejects(
    createGitHubRequest(undefined, false, () =>
      Promise.resolve(new Response('secret response', { status: 403 })),
    )('/pulls/195'),
    /HTTP 403/,
  );
});
