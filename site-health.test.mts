import test from 'node:test';
import assert from 'node:assert/strict';
import { certificateError, sitemapRoutes, sourceResult } from './scripts/site-health.mts';

void test('site health rejects foreign, duplicated and non-public sitemap routes', () => {
  const sitemap = (...urls: string[]) =>
    '<urlset>' + urls.map((u) => '<loc>' + u + '</loc>').join('') + '</urlset>';
  const root = 'https://arcade.builders/',
    docs = root + 'docs/';
  assert.deepEqual(sitemapRoutes(sitemap(root, docs)), [root, docs]);
  assert.throws(() => sitemapRoutes(sitemap(root, docs, docs)));
  assert.throws(() => sitemapRoutes(sitemap(root, docs, 'https://example.invalid/docs/')));
  assert.throws(() => sitemapRoutes(sitemap(root, docs, root + 'private/')));
});
void test('only a certificate-specific error qualifies for the known HTTPS blocker', () => {
  assert.equal(
    certificateError(
      new Error('fetch failed', { cause: { code: 'ERR_TLS_CERT_ALTNAME_INVALID' } }),
    ),
    true,
  );
  assert.equal(
    certificateError(new Error('fetch failed', { cause: { code: 'ECONNREFUSED' } })),
    false,
  );
});
void test('external link audit confirms hard missing pages and distinguishes transients', () => {
  assert.equal(sourceResult(200), 'available');
  assert.equal(sourceResult(404), 'inconclusive');
  assert.equal(sourceResult(404, 200), 'inconclusive');
  assert.equal(sourceResult(410, 404), 'broken');
  assert.equal(sourceResult(429), 'inconclusive');
});
