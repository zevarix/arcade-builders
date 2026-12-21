import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  expectedPagesArtifact,
  inspectPagesArtifact,
  waitForPagesArtifact,
} from './pages-artifact.mts';
import type { PagesArtifactIdentity } from './pages-artifact.mts';

const env = {
  GITHUB_REPOSITORY: 'zevarix/arcade-builders',
  GITHUB_REPOSITORY_ID: '1494557677',
  GITHUB_RUN_ID: '49344200855',
  GITHUB_RUN_ATTEMPT: '2',
  GITHUB_SHA: 'ae004ae2bd69fdd8550356f52a7d29b38c776b49',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_EVENT_NAME: 'push',
  PAGES_ARTIFACT_NAME: 'github-pages-49344200855-2',
  PAGES_ARTIFACT_ID: '16789115800',
};
const expected = expectedPagesArtifact(env);
const artifact = {
  id: 16789115800,
  name: 'github-pages-49344200855-2',
  size_in_bytes: 1533158,
  expired: false,
  workflow_run: {
    id: 49344200855,
    repository_id: 1494557677,
    head_repository_id: 1494557677,
    head_branch: 'main',
    head_sha: env.GITHUB_SHA,
  },
};
const listing = (a: unknown) => ({ total_count: 1, artifacts: [a] });
const missing = { total_count: 0, artifacts: [] };

void test('Pages artifact identity binds current main run, attempt, repository, commit and uploaded ID', () => {
  assert.deepEqual(expected, {
    repository: env.GITHUB_REPOSITORY,
    repositoryId: 1494557677,
    runId: 49344200855,
    runAttempt: 2,
    headSha: env.GITHUB_SHA,
    artifactName: env.PAGES_ARTIFACT_NAME,
    artifactId: 16789115800,
  });
  assert.equal(inspectPagesArtifact(listing(artifact), expected), 'ready');
  assert.equal(inspectPagesArtifact(missing, expected), 'missing');
  for (const bad of [
    { GITHUB_RUN_ATTEMPT: '1' },
    { GITHUB_RUN_ID: '0' },
    { GITHUB_REPOSITORY: 'zevarix/../other' },
    { GITHUB_REPOSITORY_ID: '1.5' },
    { GITHUB_SHA: 'bad' },
    { GITHUB_REF: 'refs/heads/feature' },
    { GITHUB_EVENT_NAME: 'pull_request' },
    { PAGES_ARTIFACT_ID: '' },
    { PAGES_ARTIFACT_ID: '99999999999999999999' },
    { PAGES_ARTIFACT_NAME: 'github-pages' },
  ])
    assert.throws(() => expectedPagesArtifact({ ...env, ...bad }));
});

void test('Pages artifact discovery refuses mismatched, ambiguous, stale, expired and incomplete records', () => {
  for (const row of [
    { total_count: 2, artifacts: [artifact, artifact] },
    { total_count: 0, artifacts: [artifact] },
    { total_count: 1, artifacts: [] },
    listing({ ...artifact, id: 16789115801 }),
    listing({ ...artifact, name: 'github-pages-49344200855-1' }),
    listing({ ...artifact, size_in_bytes: 0 }),
    listing({ ...artifact, expired: true }),
    listing({ ...artifact, workflow_run: undefined }),
    listing({ ...artifact, workflow_run: { ...artifact.workflow_run, id: 49344200854 } }),
    listing({ ...artifact, workflow_run: { ...artifact.workflow_run, head_sha: 'b'.repeat(40) } }),
    listing({ ...artifact, workflow_run: { ...artifact.workflow_run, head_branch: 'feature' } }),
    listing({ ...artifact, workflow_run: { ...artifact.workflow_run, repository_id: 1 } }),
    listing({ ...artifact, workflow_run: { ...artifact.workflow_run, head_repository_id: 1 } }),
    null,
    { total_count: '0', artifacts: [] },
    { total_count: 0 },
  ])
    assert.throws(() => inspectPagesArtifact(row, expected));
});

void test('Pages readiness polls only a missing exact artifact and stops once it is visible', async () => {
  let calls = 0,
    waits = 0;
  await waitForPagesArtifact(
    expected,
    () => {
      calls++;
      return Promise.resolve(calls < 3 ? missing : listing(artifact));
    },
    () => {
      waits++;
      return Promise.resolve();
    },
    4,
  );
  assert.equal(calls, 3);
  assert.equal(waits, 2);
});

void test('Pages readiness exhausts its finite attempts and never retries invalid identity or API failure', async () => {
  let reads = 0,
    waits = 0;
  const pause = () => {
    waits++;
    return Promise.resolve();
  };
  await assert.rejects(
    waitForPagesArtifact(
      expected,
      () => {
        reads++;
        return Promise.resolve(missing);
      },
      pause,
      3,
    ),
    /not visible/i,
  );
  assert.equal(reads, 3);
  assert.equal(waits, 2);
  await assert.rejects(
    waitForPagesArtifact(
      expected,
      () => {
        reads++;
        return Promise.resolve(listing({ ...artifact, expired: true }));
      },
      pause,
      3,
    ),
    /expired/i,
  );
  assert.equal(reads, 4);
  assert.equal(waits, 2);
  await assert.rejects(
    waitForPagesArtifact(
      expected,
      () => {
        reads++;
        return Promise.reject(Error('API unavailable'));
      },
      pause,
      3,
    ),
    /API unavailable/,
  );
  assert.equal(reads, 5);
  assert.equal(waits, 2);
  await assert.rejects(
    waitForPagesArtifact(expected, () => Promise.resolve(missing), pause, 0),
    /attempt/i,
  );
});

void test('A different retry attempt has a distinct identity and cannot accept a previous artifact', () => {
  const later: PagesArtifactIdentity = expectedPagesArtifact({
    ...env,
    GITHUB_RUN_ATTEMPT: '3',
    PAGES_ARTIFACT_NAME: 'github-pages-49344200855-3',
    PAGES_ARTIFACT_ID: '16789115801',
  });
  assert.notEqual(later.artifactName, expected.artifactName);
  assert.throws(() => inspectPagesArtifact(listing(artifact), later));
});

void test('Pages waits for a consistent count and exact row before allowing deployment', async () => {
  const partial = [
    { total_count: 1, artifacts: [] },
    { total_count: 0, artifacts: [artifact] },
  ];
  let calls = 0,
    pauses = 0;
  await waitForPagesArtifact(
    expected,
    () => Promise.resolve(partial[calls++] ?? listing(artifact)),
    () => {
      pauses++;
      return Promise.resolve();
    },
    3,
  );
  assert.equal(calls, 3);
  assert.equal(pauses, 2);
  for (const pending of partial) {
    await assert.rejects(
      waitForPagesArtifact(
        expected,
        () => Promise.resolve(pending),
        () => Promise.resolve(),
        2,
      ),
      /not visible/,
    );
  }
});
void test('Pages never polls duplicate rows, contradictory identity or stale metadata', async () => {
  for (const listing of [
    { total_count: 2, artifacts: [artifact] },
    { total_count: 1, artifacts: [artifact, artifact] },
    { total_count: 0, artifacts: [{ ...artifact, id: 1 }] },
    { total_count: 0, artifacts: [{ ...artifact, expired: true }] },
  ]) {
    let reads = 0;
    await assert.rejects(
      waitForPagesArtifact(
        expected,
        () => {
          reads++;
          return Promise.resolve(listing);
        },
        () => Promise.resolve(),
        2,
      ),
      /Ambiguous|identity|expired/,
    );
    assert.equal(reads, 1);
  }
});
