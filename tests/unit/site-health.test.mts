import test from 'node:test';
import assert from 'node:assert/strict';
import {
  approvedSource,
  reviewedSourceUrls,
  certificateError,
  sitemapRoutes,
  sourceResult,
} from '../../scripts/site-health.mts';
import {
  xboxTwoPlayer,
  ps5TwoPlayer,
  switchTwoPlayer,
  verifyShowcases,
} from '../../scripts/showcase.mts';
import { inspectDesign } from '../../.build/editor/model.mjs';
import { component } from '../tooling-helpers.mts';
import { diagonalBands } from '../../.build/editor/editor/panel-pattern-presets.mjs';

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
void test('the current handbook and hardware citations pass review before any requests', async () => {
  const urls = await reviewedSourceUrls();
  for (const host of [
    'www.qanba.com',
    'shop.gamerfinger.com',
    'www.bao-lian.com',
    'www.us.istmall.co.kr',
    'www.sparkfun.com',
    'cdn.sparkfun.com',
    'paradisearcadeshop.com',
  ]) {
    assert.ok(
      urls.some((url) => url.hostname === host),
      host,
    );
  }
  assert.equal(new Set(urls.map((url) => url.href)).size, urls.length);
  for (const page of [
    'https://forum.arcadecontrols.com/index.php?topic=51235.0',
    'https://www.ultimarc.com/images/1/spintrakdiag.gif',
    'https://www.ultimarc.com/trackballs-and-spinners/spinner-accessories/knobs-for-spintrak-large/?variation_id=68',
  ])
    assert.ok(
      urls.some((url) => url.href === page),
      page,
    );
});

void test('source checks require exact approved HTTPS hosts, including on redirects', () => {
  assert.ok(approvedSource(new URL('https://docs.lightburnsoftware.com/latest/')));
  for (const url of [
    'http://ehs.mit.edu/',
    'https://ehs.mit.edu.example.invalid/',
    'https://other.mit.edu/',
    'https://ehs.mit.edu:444/',
    'https://user@ehs.mit.edu/',
  ])
    assert.equal(approvedSource(new URL(url)), false);
});

void test('tool, part and construction references allow only reviewed pages and editions', async () => {
  const sources = new Set((await reviewedSourceUrls()).map((url) => url.href));
  for (const address of [
    'https://www.electronics123.com/shop/com-11968-metal-pushbutton-momentary-16mm-green-8900',
    'https://www.harborfreight.com/14-in-to-1-38-in-carbide-tipped-forstner-drill-bit-set-with-38-in-shanks-8-piece-58271.html',
    'https://beersmith.com/mame/panel_mounting.htm',
    'https://www.arcadecab.com/BackBeams.htm',
    'https://www.arcadecab.com/Base.htm',
    'https://www.arcadecab.com/CabinetPlans2/CabinetPlans2_Ledgers.html',
    'https://www.betson.com/wp-content/uploads/2022/10/Fast-and-Furious-Arcade-Manual.pdf#page=10',
    'https://rawthrills.com/documents/',
    'https://rawthrills.com/games/minecraft-dungeons-arcade/',
    'https://rawthrills.com/wp-content/uploads/2021/05/Minecraft-v1.10.pdf',
    'https://www.woodmagazine.com/woodworking-how-to/tool-reviews/tablesaws/cut-cleaner-dadoes-and-rabbets',
    'https://www.woodsmith.com/article/the-secrets-of-a-face-frame/',
    'https://www.woodworkersjournal.com/folding-work-station-plan/',
  ]) {
    assert.ok(sources.has(address), address);
    assert.ok(approvedSource(new URL(address)));
    assert.equal(approvedSource(new URL('other', address)), false);
    assert.equal(approvedSource(new URL('?unreviewed', address)), false);
  }
});

void test('Cabinet Legends citations are limited to reviewed records, manuals and flyers', async () => {
  const sources = new Set((await reviewedSourceUrls()).map((url) => url.href));
  for (const address of [
    'https://arcade1up.com/pages/series-deluxe',
    'https://www.arcade-museum.com/Videogame/championship-sprint',
    'https://www.arcade-museum.com/Videogame/ironman-ivan-stewarts-super-off-road',
    'https://www.arcade-museum.com/Videogame/mortal-kombat-ii',
    'https://www.arcade-museum.com/Videogame/robotron-2084',
    'https://www.arcade-museum.com/Videogame/smash-t-v',
    'https://www.arcade-museum.com/Videogame/super-sprint',
    'https://www.arcade-museum.com/manuals-videogames/S/SuperOffRoad.pdf',
    'https://www.arcade-museum.com/tech-center/machine/xmen6p',
    'https://flyers.arcade-museum.com/videogames/show/5104',
    'https://www.hard--candy.com/wiki/candy/New_Astro_City',
    'https://www.neo-arcadia.com/materiel/bornes/neo-geo-mvs-4-25/',
  ]) {
    assert.ok(sources.has(address), address);
    assert.equal(approvedSource(new URL('other', address)), false);
    assert.equal(approvedSource(new URL('?unreviewed', address)), false);
    assert.equal(approvedSource(new URL(address.replace('https:', 'http:'))), false);
  }
});

void test('part citations allow only the individual references reviewed for fit', () => {
  for (const address of [
    'https://forum.arcadecontrols.com/index.php?topic=51235.0',
    'https://ae01.alicdn.com/kf/S7a1187bb8f0c4c7f99cc3d85d13f86f3u.pdf#page=1',
    'https://www.ebay.com/itm/392436810423',
    'https://i.ebayimg.com/images/g/VE4AAOSwSh1nqlNs/s-l1600.webp',
    'https://na.suzohapp.com/products/pushbuttons/58-9610-L',
    'https://na.suzohapp.com/products/pushbuttons/58-9616-L',
  ]) {
    const url = new URL(address);
    assert.equal(approvedSource(url), true);
    for (const changed of [
      new URL('/another-item', url),
      new URL('?another=1', url),
      new URL(address.replace('https:', 'http:')),
    ])
      assert.equal(approvedSource(changed), false);
  }
});
void test('the historical parts catalog approves only the reviewed archive item', () => {
  for (const url of [
    'https://configured-product-images.s3.amazonaws.com/2D/specs/PV0H240SS.pdf',
    'https://configured-product-images.s3.amazonaws.com/2D/specs/PV4F2B0SS.pdf',
    'https://configured-product-images.s3.amazonaws.com/Datasheets/PV2.pdf',
  ])
    assert.ok(approvedSource(new URL(url)));
  assert.equal(
    approvedSource(
      new URL('https://configured-product-images.s3.amazonaws.com/Datasheets/other.pdf'),
    ),
    false,
  );
  const sanwa = 'https://rs2006.co.jp/e/sanwaseimitsu/Sanwa2020OCR.pdf#page=12';
  assert.ok(approvedSource(new URL(sanwa)));
  assert.equal(approvedSource(new URL(sanwa.replace('OCR', 'another'))), false);
  const catalog = 'https://archive.org/details/suzo-happ-2007-2008-amusement-catalog';
  assert.ok(approvedSource(new URL(catalog)));
  assert.equal(approvedSource(new URL(catalog + '?other=1')), false);
  assert.equal(approvedSource(new URL('https://archive.org/details/another-item')), false);
  assert.equal(approvedSource(new URL('https://na.suzohapp.com/products/joysticks/')), false);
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
  assert.equal(files.size, 19);
  for (const slug of [
    'american-fight-stick',
    'japanese-fight-stick',
    'korean-fight-stick',
    'leverless-fight-stick',
    'hybrid-fight-stick',
  ] as const) {
    assert.ok(files.has(slug + '.json'), 'Missing showcase JSON: ' + slug);
    assert.ok(files.has(slug + '.svg'), 'Missing showcase SVG: ' + slug);
    const parsed: unknown = JSON.parse(files.get(slug + '.json') ?? '');
    assert.equal(typeof parsed, 'object');
    assert.ok(files.get(slug + '.svg')?.includes('<?xml version="1.0" encoding="UTF-8"?>'));
  }
});

void test('PS5 and Switch 2 examples carry complete matched digital control sets', () => {
  const cases = [
    [
      ps5TwoPlayer(),
      [
        'stick',
        'square',
        'triangle',
        'r1',
        'l1',
        'cross',
        'circle',
        'r2',
        'l2',
        'l3',
        'r3',
        'create',
        'ps',
        'touchpad',
        'mute',
        'options',
      ],
    ],
    [
      switchTwoPlayer(),
      [
        'stick',
        'y',
        'x',
        'r',
        'l',
        'b',
        'a',
        'zr',
        'zl',
        'ls',
        'rs',
        'minus',
        'capture',
        'home',
        'c',
        'gl',
        'gr',
        'plus',
      ],
    ],
  ] as const;
  for (const [design, roles] of cases) {
    assert.equal(design.version, 7);
    assert.equal(design.parts.length, roles.length * 2);
    assert.deepEqual(inspectDesign(design), []);
    assert.deepEqual(
      design.groups.map((g) => g.members),
      [1, 2].map((n) => roles.map((id) => 'p' + n + '-' + id)),
    );
    for (const role of roles) {
      const one = component(design, 'p1-' + role),
        two = component(design, 'p2-' + role);
      assert.ok(Math.abs(two.x - one.x - 17.5) < 1e-9);
      assert.deepEqual({ ...one, id: two.id, label: two.label, x: two.x }, two);
    }
  }
  const ps = ps5TwoPlayer(),
    ns = switchTwoPlayer();
  for (const id of ['square', 'triangle', 'cross', 'circle', 'create', 'touchpad', 'mute'])
    assert.deepEqual(component(ps, 'p1-' + id).legend, { kind: 'icon', id, ink: 'auto' });
  for (const id of ['capture', 'plus', 'minus', 'home'])
    assert.deepEqual(component(ns, 'p1-' + id).legend, { kind: 'icon', id, ink: 'auto' });
});

void test('Crown evidence permits only the specific HTTPS source notes', () => {
  const notes = 'https://arcade.builders/docs/reference/sources/#crown-203-drawings';
  const leverNotes = 'https://arcade.builders/docs/reference/sources/#crown-309-lever-drawings';
  const notes303 = 'https://arcade.builders/docs/reference/sources/#crown-303-lever-drawings';
  assert.ok(approvedSource(new URL(notes303)));
  assert.equal(approvedSource(new URL(notes303 + '-other')), false);
  assert.ok(approvedSource(new URL(leverNotes)));
  assert.equal(approvedSource(new URL(leverNotes + '-other')), false);
  assert.ok(approvedSource(new URL(notes)));
  assert.equal(approvedSource(new URL(notes + '-other')), false);
  assert.equal(
    approvedSource(new URL('http://samducksa.com/new/eng/product/index_view.php?UidNum=115')),
    false,
  );
});
