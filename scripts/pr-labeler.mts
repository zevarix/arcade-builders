import { pathToFileURL } from 'node:url';

const repository = 'zevarix/arcade-builders';
const repositoryId = 1494557677;
const baseBranch = 'main';
const mainRef = 'refs/heads/main';
const apiRoot = 'https://api.github.com/repos/' + repository;
const workflowRef = repository + '/.github/workflows/labeler.yml@' + mainRef;
const maxFiles = 3000;
const maxRequests = 500;
const pageSize = 100;

interface Rule {
  label: string;
  matches: (path: string) => boolean;
}
const under = (path: string, prefix: string): boolean => path.startsWith(prefix + '/');
const root = (path: string, names: readonly string[]): boolean => names.includes(path);
const basename = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

// Authoritative six-rule policy. These simple predicates preserve the former
// labeler's dot=true, case-sensitive any-glob-to-any-file semantics.
const rules: readonly Rule[] = [
  {
    label: 'area: studio',
    matches: (path) =>
      root(path, [
        'app.mts',
        'decal-model.mts',
        'edit-model.mts',
        'exports.mts',
        'group-copy-model.mts',
        'index.html',
        'layout-model.mts',
        'model.mts',
        'svg-model.mts',
      ]) ||
      under(path, 'editor') ||
      under(path, 'styles'),
  },
  {
    label: 'area: handbook',
    matches: (path) => under(path, 'handbook') || under(path, 'docs'),
  },
  {
    label: 'area: ci',
    matches: (path) =>
      under(path, '.github/workflows') ||
      under(path, 'scripts') ||
      under(path, 'tests') ||
      basename(path).endsWith('.test.mts') ||
      (!path.includes('/') && path.startsWith('tsconfig') && path.endsWith('.json')) ||
      path === 'eslint.config.mjs',
  },
  {
    label: 'dependencies',
    matches: (path) =>
      root(basename(path), ['package.json', 'package-lock.json']) ||
      path === '.github/dependabot.yml',
  },
  {
    label: 'community',
    matches: (path) =>
      root(path, [
        'CONTRIBUTING.md',
        'CODE_OF_CONDUCT.md',
        'SUPPORT.md',
        'ACCESSIBILITY.md',
        '.github/pull_request_template.md',
      ]) || under(path, '.github/ISSUE_TEMPLATE'),
  },
  {
    label: 'security',
    matches: (path) =>
      root(path, [
        'SECURITY.md',
        '.github/workflows/dependency-review.yml',
        '.github/dependabot.yml',
      ]),
  },
];
const ruleNames = rules.map((rule) => rule.label);

export type GitHubRequest = (path: string, add?: readonly string[]) => Promise<unknown>;
interface PullIdentity {
  number: number;
  headSha: string;
  headRepoId: number;
  headRef: string;
  baseSha: string;
}
interface PullSnapshot extends PullIdentity {
  changedFiles: number;
  labels: Set<string>;
}
interface LabelPlan {
  snapshot: PullSnapshot;
  desired: string[];
}
interface LabelResult {
  number: number;
  labelsToAdd: string[];
  applied: boolean;
}

function record(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid GitHub object.');
  return raw as Record<string, unknown>;
}
function array(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) throw Error('Invalid GitHub array.');
  return raw;
}
function integer(raw: unknown, minimum = 1): number {
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < minimum)
    throw Error('Invalid GitHub numeric identity.');
  return raw;
}
function nonempty(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0) throw Error('Invalid GitHub text field.');
  return raw;
}
function sha(raw: unknown): string {
  if (typeof raw !== 'string' || !/^[a-f0-9]{40}$/.test(raw))
    throw Error('Invalid commit identity.');
  return raw;
}
function filename(raw: unknown): string {
  const path = nonempty(raw);
  if (path.includes('\0') || path.split('/').some((part) => !part || part === '.' || part === '..'))
    throw Error('Invalid changed-file path.');
  return path;
}

export function classifyPaths(paths: readonly string[]): string[] {
  const valid = paths.map(filename);
  return rules.filter((rule) => valid.some(rule.matches)).map((rule) => rule.label);
}

function parseIdentity(raw: unknown): PullIdentity {
  const pull = record(raw),
    base = record(pull['base']),
    head = record(pull['head']),
    baseRepo = record(base['repo']),
    headRepo = record(head['repo']);
  if (
    pull['state'] !== 'open' ||
    base['ref'] !== baseBranch ||
    baseRepo['id'] !== repositoryId ||
    baseRepo['full_name'] !== repository
  )
    throw Error('Pull request is not an open main-target PR in the expected repository.');
  return {
    number: integer(pull['number']),
    headSha: sha(head['sha']),
    headRepoId: integer(headRepo['id']),
    headRef: nonempty(head['ref']),
    baseSha: sha(base['sha']),
  };
}
function assertIdentity(expected: PullIdentity, actual: PullIdentity): void {
  if (
    expected.number !== actual.number ||
    expected.headSha !== actual.headSha ||
    expected.headRepoId !== actual.headRepoId ||
    expected.headRef !== actual.headRef ||
    expected.baseSha !== actual.baseSha
  )
    throw Error('Pull request identity changed; no further label writes will be attempted.');
}
function parseLabels(raw: unknown): Set<string> {
  const names = new Set<string>();
  for (const row of array(raw)) {
    const label = record(row),
      name = nonempty(label['name']);
    if (names.has(name)) throw Error('Duplicate label metadata.');
    names.add(name);
  }
  return names;
}
async function assertConfiguredLabels(request: GitHubRequest): Promise<void> {
  const names = new Set<string>();
  for (let page = 1; page <= 5; page++) {
    const rows = array(await request('/labels?per_page=100&page=' + page));
    if (rows.length > pageSize) throw Error('Invalid repository label page.');
    for (const row of rows) {
      const label = record(row),
        name = nonempty(label['name']);
      if (names.has(name)) throw Error('Duplicate repository label.');
      // Archived labels are not eligible for application.
      if (label['archived_at'] !== undefined && label['archived_at'] !== null)
        throw Error('Archived label metadata requires review.');
      names.add(name);
    }
    if (rows.length < pageSize) {
      if (!ruleNames.every((name) => names.has(name)))
        throw Error('A configured repository label is missing.');
      return;
    }
  }
  throw Error('Repository label pagination exceeded its bound.');
}
async function readPull(request: GitHubRequest, identity: PullIdentity): Promise<PullSnapshot> {
  const raw = record(await request('/pulls/' + identity.number));
  const actual = parseIdentity(raw);
  assertIdentity(identity, actual);
  const changedFiles = integer(raw['changed_files'], 0);
  if (changedFiles > maxFiles)
    throw Error('Pull request exceeds the complete changed-file API limit.');
  return { ...actual, changedFiles, labels: parseLabels(raw['labels']) };
}
function assertSnapshot(expected: PullSnapshot, actual: PullSnapshot): void {
  assertIdentity(expected, actual);
  if (expected.changedFiles !== actual.changedFiles)
    throw Error('Pull request changed-file count changed.');
}
async function readFiles(request: GitHubRequest, snapshot: PullSnapshot): Promise<string[]> {
  const paths = new Set<string>();
  const pages = Math.max(1, Math.ceil(snapshot.changedFiles / pageSize));
  for (let page = 1; page <= pages; page++) {
    const rows = array(
      await request('/pulls/' + snapshot.number + '/files?per_page=100&page=' + page),
    );
    if (rows.length !== Math.min(pageSize, snapshot.changedFiles - paths.size))
      throw Error('Incomplete or inconsistent changed-file page.');
    for (const row of rows) {
      const file = record(row),
        path = filename(file['filename']),
        status = nonempty(file['status']);
      if (
        !['added', 'removed', 'modified', 'renamed', 'copied', 'changed', 'unchanged'].includes(
          status,
        )
      )
        throw Error('Unsupported changed-file status.');
      // Match the current filename, as the previous action did. Validate rename
      // metadata without treating the former path as another changed file.
      if (status === 'renamed') filename(file['previous_filename']);
      if (paths.has(path)) throw Error('Duplicate changed-file path.');
      paths.add(path);
    }
  }
  if (paths.size !== snapshot.changedFiles) throw Error('Incomplete changed-file listing.');
  return [...paths];
}
function missingLabels(desired: readonly string[], existing: Set<string>): string[] {
  const add = desired.filter((label) => !existing.has(label));
  if (existing.size + add.length > 100) throw Error('Pull request label limit would be exceeded.');
  return add;
}
function assertLabels(expected: readonly string[], actual: Set<string>): void {
  if (!expected.every((label) => actual.has(label)))
    throw Error('Label application readback did not match.');
}

export async function runLabeler(request: GitHubRequest, apply = false): Promise<LabelResult[]> {
  const repo = record(await request(''));
  if (
    repo['id'] !== repositoryId ||
    repo['full_name'] !== repository ||
    repo['default_branch'] !== baseBranch ||
    repo['private'] !== false ||
    repo['archived'] !== false
  )
    throw Error('Repository identity or operating state is unexpected.');
  await assertConfiguredLabels(request);
  const open = array(
    await request('/pulls?state=open&base=main&sort=created&direction=desc&per_page=50&page=1'),
  );
  if (open.length > 50) throw Error('Open pull request limit exceeded.');
  const identities = open.map(parseIdentity);
  if (new Set(identities.map((pull) => pull.number)).size !== identities.length)
    throw Error('Duplicate open pull request.');

  // Preflight every selected PR before the first write.
  const plans: LabelPlan[] = [];
  for (const identity of identities) {
    const before = await readPull(request, identity);
    const desired = classifyPaths(await readFiles(request, before));
    const after = await readPull(request, identity);
    assertSnapshot(before, after);
    missingLabels(desired, after.labels);
    plans.push({ snapshot: after, desired });
  }

  const results: LabelResult[] = [];
  for (const { snapshot, desired } of plans) {
    let add = missingLabels(desired, snapshot.labels),
      applied = false;
    if (apply && add.length) {
      await assertConfiguredLabels(request);
      const current = await readPull(request, snapshot);
      assertSnapshot(snapshot, current);
      add = missingLabels(desired, current.labels);
      if (add.length) {
        const expected = [...current.labels, ...add];
        // Add only, never PUT/replace. GitHub has no head-conditioned label
        // POST: this narrows, but cannot eliminate, the last-moment race.
        const response = await request('/issues/' + current.number + '/labels', add);
        assertLabels(expected, parseLabels(response));
        const verified = await readPull(request, current);
        assertSnapshot(current, verified);
        assertLabels(expected, verified.labels);
        applied = true;
      }
    }
    results.push({ number: snapshot.number, labelsToAdd: add, applied });
  }
  return results;
}

export function requestedApply(args: readonly string[], env: NodeJS.ProcessEnv): boolean {
  if (!args.length) return false;
  if (args.length !== 1 || args[0] !== '--apply') throw Error('Expected no arguments or --apply.');
  if (
    env['GITHUB_ACTIONS'] !== 'true' ||
    env['GITHUB_REPOSITORY'] !== repository ||
    env['GITHUB_REPOSITORY_ID'] !== String(repositoryId) ||
    env['GITHUB_REF'] !== mainRef ||
    env['GITHUB_WORKFLOW_REF'] !== workflowRef ||
    !env['GH_TOKEN'] ||
    (env['GITHUB_EVENT_NAME'] !== 'schedule' && env['GITHUB_EVENT_NAME'] !== 'workflow_dispatch')
  )
    throw Error('Apply is restricted to the trusted main labeling workflow.');
  sha(env['GITHUB_SHA']);
  return true;
}

export function createGitHubRequest(
  token: string | undefined,
  allowWrite: boolean,
  fetcher: typeof fetch = fetch,
): GitHubRequest {
  let requests = 0;
  return async (path, add) => {
    if (++requests > maxRequests) throw Error('GitHub request budget exhausted.');
    if (
      add !== undefined &&
      (!allowWrite ||
        !token ||
        !/^\/issues\/[1-9][0-9]*\/labels$/.test(path) ||
        !add.length ||
        new Set(add).size !== add.length ||
        !add.every((name) => ruleNames.includes(name)))
    )
      throw Error('Refusing unauthorized or invalid label write.');
    const url = new URL(apiRoot + path);
    if (
      url.origin !== 'https://api.github.com' ||
      (url.pathname !== '/repos/' + repository &&
        !url.pathname.startsWith('/repos/' + repository + '/'))
    )
      throw Error('Refusing request outside the expected repository.');
    const headers = new Headers({
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'arcade-builders-pr-labeler',
    });
    if (token) headers.set('Authorization', 'Bearer ' + token);
    const init: RequestInit = {
      method: add === undefined ? 'GET' : 'POST',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    };
    if (add !== undefined) {
      headers.set('Content-Type', 'application/json');
      init.body = JSON.stringify({ labels: add });
    }
    let response: Response;
    try {
      response = await fetcher(url, init);
    } catch {
      throw Error('GitHub request failed; no retry will be attempted.');
    }
    if (response.status !== 200) {
      await response.body?.cancel();
      throw Error('GitHub request failed with HTTP ' + response.status + '.');
    }
    try {
      const raw: unknown = await response.json();
      return raw;
    } catch {
      throw Error('GitHub returned invalid JSON.');
    }
  };
}

async function main(): Promise<void> {
  const apply = requestedApply(process.argv.slice(2), process.env);
  const results = await runLabeler(createGitHubRequest(process.env['GH_TOKEN'], apply), apply);
  for (const result of results) {
    const action = result.applied ? 'added' : apply ? 'no changes' : 'would add';
    console.log(
      'PR #' + result.number + ': ' + action + ' ' + (result.labelsToAdd.join(', ') || '(none)'),
    );
  }
  console.log(
    (apply ? 'Apply' : 'Read-only dry run') +
      ' completed for ' +
      results.length +
      ' pull requests.',
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Labeling failed.');
    process.exitCode = 1;
  }
}
