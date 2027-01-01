import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const directory = new URL('.github/ISSUE_TEMPLATE/', root);
const repository = 'https://github.com/zevarix/arcade-builders';
const privateReport = repository + '/security/advisories/new';

void test('Support routes every public report to an existing issue form and keeps private reporting separate', async () => {
  const support = await readFile(new URL('SUPPORT.md', root), 'utf8');
  const files = (await readdir(directory)).filter(
    (name) => name.endsWith('.yml') && name !== 'config.yml',
  );
  const links = Array.from(support.matchAll(/\]\((https:\/\/[^)\s]+)\)/g), (match) => match[1]);
  const destinations = new Set(links);
  assert.ok(destinations.has(repository + '/issues/new/choose'));
  const routed = links.filter((url) => url?.startsWith(repository + '/issues/new?'));
  assert.deepEqual(
    routed.sort(),
    files.map((name) => repository + '/issues/new?template=' + name).sort(),
  );
  for (const file of [...files, 'config.yml']) {
    const source = await readFile(new URL(file, directory), 'utf8');
    assert.ok(source.includes(privateReport), file + ' must offer private vulnerability reporting');
  }
  assert.ok(destinations.has(privateReport));
  assert.ok(destinations.has(repository + '/discussions/41'));
  assert.ok(destinations.has('https://arcade.builders/docs/start/share-your-build/'));
});
