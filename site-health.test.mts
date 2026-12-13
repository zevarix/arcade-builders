import test from 'node:test';
import assert from 'node:assert/strict';
import { certificateError, sitemapRoutes, sourceResult } from './scripts/site-health.mts';
import { xboxTwoPlayer, verifyShowcases } from './scripts/showcase.mts';
import { inspectDesign } from './.build/editor/model.mjs';
import { component } from './tests/tooling-helpers.mts';
import { diagonalBands } from './.build/editor/editor/panel-pattern-presets.mjs';

void test('site health rejects foreign, duplicated and non-public sitemap routes', () => {
  const sitemap = (...urls: string[]) =>
    '<urlset>' + urls.map((u) => '<loc>' + u + '</loc>').join('') + '</urlset>';
  const root = 'https://arcade.builders/',
    docs = root + 'docs/';
  assert.deepEqual(sitemapRoutes(sitemap(root, docs)), [root, docs]);
  assert.deepEqual(sitemapRoutes(sitemap(root, root + 'examples/', docs)), [
    root,
    root + 'examples/',
    docs,
  ]);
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

void test('Xbox-style showcase has two matched complete stations and canonical portable artwork', async () => {
  const design = xboxTwoPlayer();
  const roles = [
    'stick',
    'x',
    'y',
    'rb',
    'lb',
    'a',
    'b',
    'rt',
    'lt',
    'ls',
    'rs',
    'view',
    'guide',
    'share',
    'menu',
  ];
  assert.equal(design.version, 7);
  assert.equal(design.panel.width, 35);
  assert.equal(design.panel.depth, 11);
  assert.deepEqual(design.panelPattern, diagonalBands());
  assert.deepEqual(inspectDesign(design), []);
  assert.equal(design.parts.length, 30);
  assert.deepEqual(
    design.groups.map((g) => g.members),
    [1, 2].map((n) => roles.map((role) => 'p' + n + '-' + role)),
  );
  for (const role of roles) {
    const one = component(design, 'p1-' + role),
      two = component(design, 'p2-' + role);
    const {
      id: firstId,
      x: firstX,
      label: firstLabel,
      legend: firstLegend,
      ...firstGeometry
    } = one;
    const {
      id: secondId,
      x: secondX,
      label: secondLabel,
      legend: secondLegend,
      ...secondGeometry
    } = two;
    assert.equal(firstId, 'p1-' + role);
    assert.equal(secondId, 'p2-' + role);
    assert.equal(firstLabel.replace(/^P1:/, 'P2:'), secondLabel);
    assert.ok(Math.abs(secondX - firstX - 17.5) < 1e-9);
    assert.deepEqual(firstGeometry, secondGeometry);
    if (role === 'menu') {
      assert.deepEqual(firstLegend, { kind: 'icon', id: 'player-one', ink: 'auto' });
      assert.deepEqual(secondLegend, { kind: 'icon', id: 'player-two', ink: 'auto' });
    } else assert.deepEqual(firstLegend, secondLegend);
  }
  const files = await verifyShowcases();
  assert.equal(files.size, 5);
});
