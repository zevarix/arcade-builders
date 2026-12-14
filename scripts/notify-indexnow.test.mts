import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { keyFile, validateKey, selectPages, notifyPages } from './notify-indexnow.mts';

const root = 'https://arcade.builders/';
const docs = root + 'docs/guide/';
const marker = root + keyFile;
const endpoint = 'https://api.indexnow.org/indexnow';
const sitemap =
  '<urlset><url><loc>' + root + '</loc></url><url><loc>' + docs + '</loc></url></urlset>';
const keyBytes = await readFile(new URL('../public/' + keyFile, import.meta.url));
const page = Buffer.from('reviewed page');
const readArtifact = (file: string): Promise<Buffer> =>
  Promise.resolve(file === keyFile ? keyBytes : page);

void test('marker agrees with the public key filename', () => {
  assert.match(validateKey(keyBytes), /^[a-f0-9]{32}$/);
  assert.throws(() => validateKey(Buffer.from('invalid')), /Invalid public/);
});

void test('selects only distinct canonical sitemap paths', () => {
  assert.deepEqual(selectPages(sitemap, ['/', '/docs/guide/']), [
    { url: root, file: './index.html' },
    { url: docs, file: './docs/guide/index.html' },
  ]);
  for (const paths of [
    [],
    ['/', '/'],
    ['https://example.com/'],
    ['/../'],
    ['/docs'],
    ['/docs/?q=x'],
    ['/missing/'],
    ['/docs/#x'],
  ]) {
    assert.throws(() => selectPages(sitemap, paths));
  }
});

void test('submits only the selected verified canonical pages', async () => {
  for (const status of [200, 202]) {
    const calls: (string | URL | Request)[] = [];
    const result = await notifyPages(
      sitemap,
      ['/', '/docs/guide/'],
      readArtifact,
      (url, options) => {
        calls.push(url);
        if (url === marker) return Promise.resolve(new Response(keyBytes.toString('utf8')));
        if (url === root || url === docs)
          return Promise.resolve(new Response(page.toString('utf8')));
        assert.equal(url, endpoint);
        assert.equal(options?.method, 'POST');
        assert.equal(options?.redirect, 'error');
        assert.equal(typeof options?.body, 'string');
        if (typeof options?.body !== 'string') throw Error('Missing request body');
        const body: unknown = JSON.parse(options.body);
        assert.deepEqual(body, {
          host: 'arcade.builders',
          key: validateKey(keyBytes),
          keyLocation: marker,
          urlList: [root, docs],
        });
        return Promise.resolve(new Response(null, { status }));
      },
    );
    assert.deepEqual(result, { status, urls: [root, docs] });
    assert.deepEqual(calls, [marker, root, docs, endpoint]);
  }
});

void test('blocks submission if any page or key is missing or mismatched', async () => {
  for (const broken of [marker, root, docs]) {
    for (const body of ['', 'changed']) {
      await assert.rejects(
        notifyPages(sitemap, ['/', '/docs/guide/'], readArtifact, (url) => {
          assert.notEqual(url, endpoint);
          return Promise.resolve(
            new Response(
              url === broken
                ? body
                : url === marker
                  ? keyBytes.toString('utf8')
                  : page.toString('utf8'),
            ),
          );
        }),
        /Live (length differs|bytes differ)/,
      );
    }
  }
});

void test('does not retry rejected or uncertain POSTs', async () => {
  for (const status of [403, 429, 500, 'network'] as const) {
    let posts = 0;
    await assert.rejects(
      notifyPages(sitemap, ['/'], readArtifact, (url) => {
        if (url === marker) return Promise.resolve(new Response(keyBytes.toString('utf8')));
        if (url === root) return Promise.resolve(new Response(page.toString('utf8')));
        assert.equal(url, endpoint);
        posts++;
        if (status === 'network') throw new Error('connection lost');
        return Promise.resolve(new Response(null, { status }));
      }),
    );
    assert.equal(posts, 1);
  }
});
