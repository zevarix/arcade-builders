import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export interface PagesArtifactIdentity {
  repository: string;
  repositoryId: number;
  runId: number;
  runAttempt: number;
  headSha: string;
  artifactName: string;
  artifactId: number;
}

function record(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw Error('Invalid Pages artifact metadata.');
  return raw as Record<string, unknown>;
}

function positiveId(value: string | undefined, field: string): number {
  if (!value || !/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value)))
    throw Error('Missing or invalid ' + field + '.');
  return Number(value);
}

// The expected name is derived from the trusted runner's current identity.
// An upload output or old attempt alone is never sufficient to select a deploy.
export function expectedPagesArtifact(env: NodeJS.ProcessEnv): PagesArtifactIdentity {
  if (
    env['GITHUB_REF'] !== 'refs/heads/main' ||
    (env['GITHUB_EVENT_NAME'] !== 'push' && env['GITHUB_EVENT_NAME'] !== 'workflow_dispatch')
  )
    throw Error('Pages artifact readiness requires an accepted main run.');
  const repository = env['GITHUB_REPOSITORY'];
  if (
    !repository ||
    !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(repository) ||
    repository.endsWith('/.') ||
    repository.endsWith('/..')
  )
    throw Error('Invalid repository identity.');
  const repositoryId = positiveId(env['GITHUB_REPOSITORY_ID'], 'repository ID');
  const runId = positiveId(env['GITHUB_RUN_ID'], 'run ID');
  const runAttempt = positiveId(env['GITHUB_RUN_ATTEMPT'], 'run attempt');
  const headSha = env['GITHUB_SHA'];
  if (!headSha || !/^[a-f0-9]{40}$/.test(headSha)) throw Error('Invalid accepted commit identity.');
  const artifactName = 'github-pages-' + runId + '-' + runAttempt;
  if (env['PAGES_ARTIFACT_NAME'] !== artifactName)
    throw Error('Pages artifact name does not match the current run and attempt.');
  const artifactId = positiveId(env['PAGES_ARTIFACT_ID'], 'uploaded artifact ID');
  return { repository, repositoryId, runId, runAttempt, headSha, artifactName, artifactId };
}

// A partial index is never deployable. Only this specific inconsistency
// can be polled again, within the original readiness deadline.
class IncompleteListing extends Error {}

export function inspectPagesArtifact(
  raw: unknown,
  expected: PagesArtifactIdentity,
): 'missing' | 'ready' {
  const listing = record(raw);
  const rows = listing['artifacts'],
    total = listing['total_count'];
  if (
    !Array.isArray(rows) ||
    typeof total !== 'number' ||
    !Number.isSafeInteger(total) ||
    total < 0
  )
    throw Error('Invalid run-scoped artifact listing.');
  if (total === 0 && rows.length === 0) return 'missing';
  const counts = 'total=' + total + ', rows=' + rows.length;
  if (total > 1 || rows.length > 1) throw Error('Ambiguous Pages artifact listing: ' + counts);
  if (rows.length === 0) throw new IncompleteListing(counts);
  const artifact = record(rows[0]);
  if (artifact['id'] !== expected.artifactId || artifact['name'] !== expected.artifactName)
    throw Error('Artifact does not match the expected upload identity.');
  if (artifact['expired'] !== false)
    throw Error('Pages artifact is expired or expiry status is unknown.');
  const size = artifact['size_in_bytes'];
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0)
    throw Error('Pages artifact has no verified positive size.');
  const run = record(artifact['workflow_run']);
  if (
    run['id'] !== expected.runId ||
    run['repository_id'] !== expected.repositoryId ||
    run['head_repository_id'] !== expected.repositoryId ||
    run['head_branch'] !== 'main' ||
    run['head_sha'] !== expected.headSha
  )
    throw Error('Artifact run, repository or commit does not match accepted main.');
  // A visible row must pass every identity check even if the count lags.
  if (total === 0) throw new IncompleteListing(counts);
  return 'ready';
}

export async function waitForPagesArtifact(
  expected: PagesArtifactIdentity,
  read: () => Promise<unknown>,
  pause: () => Promise<void>,
  attempts = 10,
): Promise<void> {
  if (!Number.isSafeInteger(attempts) || attempts < 1 || attempts > 10)
    throw Error('Invalid artifact readiness attempt count.');
  for (let i = 0; i < attempts; i++) {
    const response = await read();
    try {
      if (inspectPagesArtifact(response, expected) === 'ready') return;
    } catch (error) {
      if (!(error instanceof IncompleteListing)) throw error;
      console.log('Incomplete Pages artifact listing on read ' + (i + 1) + ': ' + error.message);
    }
    if (i + 1 < attempts) await pause();
  }
  throw Error(
    'Expected Pages artifact is not visible after bounded readiness checks; deployment was not started.',
  );
}

async function main(): Promise<void> {
  const expected = expectedPagesArtifact(process.env),
    token = process.env['GH_TOKEN'];
  if (!token) throw Error('Missing readback authorization.');
  const url = new URL(
    'https://api.github.com/repos/' +
      expected.repository +
      '/actions/runs/' +
      expected.runId +
      '/artifacts',
  );
  url.searchParams.set('name', expected.artifactName);
  url.searchParams.set('per_page', '100');
  await waitForPagesArtifact(
    expected,
    async () => {
      const response = await fetch(url, {
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'arcade-builders-pages-readiness',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (response.status !== 200) {
        await response.body?.cancel();
        throw Error('Pages artifact metadata request failed with HTTP ' + response.status + '.');
      }
      const result: unknown = await response.json();
      return result;
    },
    async () => {
      console.log('Waiting for the exact uploaded Pages artifact to become visible.');
      await sleep(3000);
    },
  );
  console.log(
    'Verified Pages artifact ' +
      expected.artifactId +
      ' for ' +
      expected.artifactName +
      ' at ' +
      expected.headSha +
      '.',
  );
  // This proves REST visibility only. deploy-pages has its own internal
  // artifact service; a provider-side failure must still fail the job.
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
