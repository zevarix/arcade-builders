import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { inspectDesign, normalizeDesign } from '../.build/editor/model.mjs';
import { svgDocument } from '../.build/editor/svg-model.mjs';
import { required, record, array } from '../tests/tooling-helpers.mts';
import { crown303SourceNotes, crownLeverSourceNotes } from '../hardware/crown-levers.mts';
import { crownSourceNotes } from '../hardware/crown-buttons.mts';
import { hardwareCatalog } from '../hardware/catalog.mts';
import { controlDeckCatalog } from '../hardware/deck-catalog.mts';
import { supplierCatalog } from '../hardware/supplier-catalog.mts';

const publicRoot = 'https://arcade.builders/';
const repo = 'https://github.com/zevarix/arcade-builders';
const pendingCertificateCodes = new Set([
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'SELF_SIGNED_CERT_IN_CHAIN',
]);
export function certificateError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause = error.cause;
  return (
    typeof cause === 'object' &&
    cause !== null &&
    'code' in cause &&
    typeof cause.code === 'string' &&
    pendingCertificateCodes.has(cause.code)
  );
}
async function request(url: string): Promise<Response> {
  return fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12000) });
}
async function text(url: string): Promise<string> {
  const result = await request(url);
  assert.equal(result.status, 200, url);
  return result.text();
}

export function sitemapRoutes(xml: string): string[] {
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => required(m[1]));
  assert.ok(urls.length >= 2 && urls.length <= 100, 'Unexpected sitemap size');
  assert.equal(new Set(urls).size, urls.length, 'Duplicate sitemap URL');
  for (const url of urls) {
    const value = new URL(url);
    if (value.origin !== 'https://arcade.builders') throw Error('Unexpected sitemap origin');
    assert.ok(
      value.pathname === '/' ||
        value.pathname === '/examples/' ||
        value.pathname.startsWith('/docs/'),
      'Unexpected sitemap route',
    );
    assert.ok(!value.search && !value.hash && !value.username && !value.password);
  }
  const canonicalUrls = new Set(urls);
  assert.ok(canonicalUrls.has(publicRoot) && canonicalUrls.has(publicRoot + 'docs/'));
  return urls;
}

export async function checkPublicSite(allowPendingCertificate: boolean): Promise<void> {
  let transport = publicRoot;
  try {
    const root = await request(publicRoot);
    await root.body?.cancel();
    assert.equal(root.status, 200, 'Secure editor response');
  } catch (error) {
    if (!allowPendingCertificate || !certificateError(error)) throw error;
    transport = 'http://arcade.builders/';
    console.warn(
      'BLOCKED: valid HTTPS unavailable (tracked in ' +
        repo +
        '/issues/3). Checking only public read-only HTTP content; no TLS verification bypass.',
    );
  }
  const secure = transport === publicRoot;
  const robots = await text(transport + 'robots.txt');
  assert.ok(robots.includes('Sitemap: ' + publicRoot + 'sitemap.xml'));
  const routes = sitemapRoutes(await text(transport + 'sitemap.xml'));
  assert.ok(
    (await text(transport + 'llms.txt')).includes(publicRoot + 'examples/fight-stick.json'),
  );
  const hardware = record(JSON.parse(await text(transport + 'hardware-catalog.json')) as unknown);
  assert.equal(hardware['version'], hardwareCatalog.version);
  assert.equal(hardware['units'], 'mm');
  const profiles = array(hardware['profiles']);
  assert.ok(profiles.length >= 1);
  assert.ok(profiles.every((p) => record(p)['physicalFit'] === 'not-tested'));
  const deck: unknown = JSON.parse(await text(transport + 'control-deck-catalog.json'));
  assert.deepEqual(deck, controlDeckCatalog);
  const example: unknown = JSON.parse(await text(transport + 'examples/fight-stick.json'));
  assert.equal(normalizeDesign(example).parts.length, 9);
  for (const [slug, count] of [
    ['xbox-series-two-player', 30],
    ['ps5-two-player', 32],
    ['switch-2-two-player', 36],
  ] as const) {
    const showcase = normalizeDesign(
      JSON.parse(await text(transport + 'examples/' + slug + '.json')) as unknown,
    );
    assert.equal(showcase.version, 7);
    assert.equal(showcase.parts.length, count);
    assert.deepEqual(inspectDesign(showcase), []);
    assert.equal(await text(transport + 'examples/' + slug + '.svg'), svgDocument(showcase));
  }
  assert.ok(routes.includes(publicRoot + 'examples/'));

  const schema: unknown = JSON.parse(await text(transport + 'design.schema.json'));
  assert.equal(record(record(record(schema)['properties'])['version'])['const'], 1);
  const advancedSchema: unknown = JSON.parse(await text(transport + 'design-v2.schema.json'));
  assert.equal(record(record(record(advancedSchema)['properties'])['version'])['const'], 2);
  const mountingSchema: unknown = JSON.parse(await text(transport + 'design-v3.schema.json'));
  assert.equal(record(record(record(mountingSchema)['properties'])['version'])['const'], 3);
  const pocketSchema: unknown = JSON.parse(await text(transport + 'design-v4.schema.json'));
  assert.equal(record(record(record(pocketSchema)['properties'])['version'])['const'], 4);
  const offsetSchema: unknown = JSON.parse(await text(transport + 'design-v5.schema.json'));
  assert.equal(record(record(record(offsetSchema)['properties'])['version'])['const'], 5);
  const plateSchema: unknown = JSON.parse(await text(transport + 'design-v6.schema.json'));
  assert.equal(record(record(record(plateSchema)['properties'])['version'])['const'], 6);
  const artSchema: unknown = JSON.parse(await text(transport + 'design-v7.schema.json'));
  assert.equal(record(record(record(artSchema)['properties'])['version'])['const'], 7);
  const decalSchema: unknown = JSON.parse(await text(transport + 'design-v8.schema.json'));
  assert.equal(record(record(record(decalSchema)['properties'])['version'])['const'], 8);
  const emojiSchema: unknown = JSON.parse(await text(transport + 'design-v9.schema.json'));
  assert.equal(record(record(record(emojiSchema)['properties'])['version'])['const'], 9);
  const imageSchema: unknown = JSON.parse(await text(transport + 'design-v10.schema.json'));
  assert.equal(record(record(record(imageSchema)['properties'])['version'])['const'], 10);
  const clearanceSchema: unknown = JSON.parse(await text(transport + 'design-v11.schema.json'));
  assert.equal(record(record(record(clearanceSchema)['properties'])['version'])['const'], 11);
  for (const route of routes) {
    const path = new URL(route).pathname.slice(1);
    const body = await text(transport + path);
    assert.ok(
      body.includes('<link rel="canonical" href="' + route + '"'),
      'Missing canonical: ' + route,
    );
  }
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const errors: string[] = [],
      badAssets: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => {
      if (r.url().startsWith(transport) && r.status() >= 400)
        badAssets.push(r.url() + ' ' + r.status());
    });
    assert.equal(required(await page.goto(transport)).status(), 200);
    await page.locator('.component').first().waitFor();
    assert.equal(await page.locator('.component').count(), 9);
    assert.equal(await page.evaluate(() => isSecureContext), secure);
    if (secure) {
      await page.locator('#tab-groups').click();
      await page.locator('#new-group').click();
      await page.locator('#group-members input[data-part-id="b2"]').check();
      await page.waitForFunction(() => document.querySelectorAll('.group-outline').length === 1);
      await page.reload();
      await page.locator('.group-outline').first().waitFor();
    }
    const opened = context.waitForEvent('page');
    await page.locator('#d-guide').click();
    const handbook = await opened;
    await handbook.waitForURL(transport + 'docs/');
    await handbook.getByRole('button', { name: 'Search', exact: true }).click();
    await handbook.getByPlaceholder('Search').fill('retaining nut');
    await handbook.locator('.pagefind-ui__result-link').first().waitFor({ timeout: 20000 });
    assert.deepEqual(errors, []);
    assert.deepEqual(badAssets, []);
  } finally {
    await browser.close();
  }
  if (secure) {
    for (const url of [
      'http://arcade.builders/',
      'https://www.arcade.builders/',
      'http://www.arcade.builders/',
    ]) {
      let current = url;
      for (let hops = 0; hops < 4 && current !== publicRoot; hops++) {
        const response = await request(current);
        await response.body?.cancel();
        assert.ok([301, 302, 307, 308].includes(response.status), 'Expected redirect: ' + current);
        current = new URL(required(response.headers.get('location')), current).href;
        assert.ok(
          [
            'http://arcade.builders/',
            'https://arcade.builders/',
            'https://www.arcade.builders/',
            'http://www.arcade.builders/',
          ].includes(current),
          'Unexpected redirect destination',
        );
      }
      assert.equal(current, publicRoot, 'Redirect did not reach the secure apex: ' + url);
    }
  }
  console.log(
    JSON.stringify({
      transport,
      secure,
      canonicalPages: routes.length,
      search: 'passed',
      editor: secure ? 'saved group verified' : 'read-only rendered',
      https: secure ? 'passed' : 'blocked by #3',
    }),
  );
}

// Review a small rotating set of already-cited public sources; no crawling, cookies,
// credentials or follow-through to an unreviewed host. 404/410 requires confirmation.
export type SourceResult = 'available' | 'broken' | 'inconclusive';
export function sourceResult(status: number, confirmation?: number): SourceResult {
  if (status >= 200 && status < 300) return 'available';
  if ((status === 404 || status === 410) && (confirmation === 404 || confirmation === 410))
    return 'broken';
  return 'inconclusive';
}
// Review exact public hosts before adding them. Check every redirect against the same list.
const sourceHosts = new Set([
  'archive.supercombo.gg',
  'cdn.sparkfun.com',
  'docs.astro.build',
  'docs.lightburnsoftware.com',
  'ehs.mit.edu',
  'fablab.gsd.harvard.edu',
  'forum.digikey.com',
  'github.com',
  'gp2040-ce.info',
  'groovygamegear.com',
  'help.autodesk.com',
  'kowalarcade.wordpress.com',
  'paradisearcadeshop.com',
  'sdtechin.com',
  'seimitsu.co.jp',
  'shop.gamerfinger.com',
  'shopbottools.com',
  'starlight.astro.build',
  'store.brookgaming.com',
  'stores.horiusa.com',
  'switches-sensors.zf.com',
  'wiki.arcadecontrols.com',
  'www.acrylite.co',
  'www.apawood.org',
  'www.bao-lian.com',
  'www.brookaccessory.com',
  'www.hse.gov.uk',
  'www.industrias-lorenzo.com',
  'www.osha.gov',
  'www.qanba.com',
  'www.rockler.com',
  'www.sanwa-d.co.jp',
  'www.sanwa-d.shop',
  'www.slagcoin.com',
  'www.sparkfun.com',
  'www.troteclaser.com',
  'www.ultimarc.com',
  'www.us.istmall.co.kr',
  'www.woodcraft.com',
]);

// Scope third-party drawings, part listings and the historical jig discussion
// to the individual URLs checked for the hardware register.
const reviewedPartPages = new Set([
  'https://www.electronics123.com/shop/com-11968-metal-pushbutton-momentary-16mm-green-8900',
  'https://www.harborfreight.com/14-in-to-1-38-in-carbide-tipped-forstner-drill-bit-set-with-38-in-shanks-8-piece-58271.html',
  'https://forum.arcadecontrols.com/index.php?topic=51235.0',
  'https://ae01.alicdn.com/kf/S7a1187bb8f0c4c7f99cc3d85d13f86f3u.pdf#page=1',
  'https://www.ebay.com/itm/392436810423',
  'https://i.ebayimg.com/images/g/VE4AAOSwSh1nqlNs/s-l1600.webp',
  'https://na.suzohapp.com/products/pushbuttons/58-9610-L',
  'https://na.suzohapp.com/products/pushbuttons/58-9616-L',
  'https://focusattack.com/187-to-5-pin-conversion-harness/',
  'https://focusattack.com/20-pin-joystick-button-harness/',
  'https://focusattack.com/brook-gen-5-native-ps4-ps5-switch-switch-2-pc-fighting-board/',
  'https://focusattack.com/bundle-american-wiring-for-afs-happ-il-enclosure/',
  'https://focusattack.com/electrical/cabling/by-type/usb/',
  'https://focusattack.com/il-psl-l-translucent-concave-long-stem-pushbutton-blue/',
  'https://focusattack.com/sanwa-obsf-30mm-pushbuttons-black/',
  'https://focusattack.com/suzo-happ-player-1-imprint-concave-long-stem-pushbutton-white/',
  'https://retroarcadecrafts.com/collections/baolian-buttons',
  'https://retroarcadecrafts.com/products/brook-gaming-gen-5-series-fighting-board-ps5-ps4-switch-pc',
  'https://retroarcadecrafts.com/products/fightbox-m8-arcade-game-controller-for-pc-ps-xbox-switch',
  'https://retroarcadecrafts.com/products/fightbox-r8-mortal-kombat-arcade-fight-stick',
  'https://retroarcadecrafts.com/products/original-sanwa-jlf-tp-8yt-joystick-obsf-30-24-buttons-usb-board-arcade-diy-kits',
]);

// Restrict construction references to the individual guides and manual reviewed.
const reviewedConstructionPages = new Set([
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
]);

// Cabinet Legends uses these records for attribution. Review individual catalog
// entries and flyers without approving the surrounding archives.
const reviewedCabinetPages = new Set([
  'https://arcade1up.com/pages/series-deluxe',
  'https://flyers.arcade-museum.com/videogames/show/2824',
  'https://flyers.arcade-museum.com/videogames/show/5104',
  'https://flyers.arcade-museum.com/videogames/show/525',
  'https://www.arcade-museum.com/Videogame/centipede',
  'https://www.arcade-museum.com/Videogame/championship-sprint',
  'https://www.arcade-museum.com/Videogame/defender--williams',
  'https://www.arcade-museum.com/Videogame/donkey-kong',
  'https://www.arcade-museum.com/Videogame/galaga',
  'https://www.arcade-museum.com/Videogame/gauntlet',
  'https://www.arcade-museum.com/Videogame/golden-tee-golf-97',
  'https://www.arcade-museum.com/Videogame/ironman-ivan-stewarts-super-off-road',
  'https://www.arcade-museum.com/Videogame/joust',
  'https://www.arcade-museum.com/Videogame/mortal-kombat-ii',
  'https://www.arcade-museum.com/Videogame/nba-jam',
  'https://www.arcade-museum.com/Videogame/pac-man',
  'https://www.arcade-museum.com/Videogame/robotron-2084',
  'https://www.arcade-museum.com/Videogame/simpsons-the',
  'https://www.arcade-museum.com/Videogame/smash-t-v',
  'https://www.arcade-museum.com/Videogame/street-fighter-ii-the-world-warrior',
  'https://www.arcade-museum.com/Videogame/super-sprint',
  'https://www.arcade-museum.com/Videogame/teenage-mutant-ninja-turtles',
  'https://www.arcade-museum.com/Videogame/tempest',
  'https://www.arcade-museum.com/Videogame/ultimate-mortal-kombat-3',
  'https://www.arcade-museum.com/manuals-videogames/S/SuperOffRoad.pdf',
  'https://www.arcade-museum.com/tech-center/machine/xmen6p',
  'https://www.hard--candy.com/wiki/candy/Blast_City',
  'https://www.hard--candy.com/wiki/candy/New_Astro_City',
  'https://www.neo-arcadia.com/materiel/bornes/neo-geo-mvs-4-25/',
]);

export function approvedSource(url: URL): boolean {
  if (
    reviewedConstructionPages.has(url.href) ||
    reviewedPartPages.has(url.href) ||
    reviewedCabinetPages.has(url.href)
  )
    return true;
  // Only the reviewed HTTPS notes, never the legacy HTTP drawing server.
  if (
    url.href === crownSourceNotes ||
    url.href === crownLeverSourceNotes ||
    url.href === crown303SourceNotes
  )
    return true;
  // Archive mirrors and document buckets are reviewed one document at a time.
  if (url.href === 'https://rs2006.co.jp/e/sanwaseimitsu/Sanwa2020OCR.pdf#page=12') return true;
  if (
    url.href === 'https://configured-product-images.s3.amazonaws.com/2D/specs/PV0H240SS.pdf' ||
    url.href === 'https://configured-product-images.s3.amazonaws.com/2D/specs/PV4F2B0SS.pdf' ||
    url.href === 'https://configured-product-images.s3.amazonaws.com/Datasheets/PV2.pdf'
  )
    return true;
  if (url.href === 'https://archive.org/details/suzo-happ-2007-2008-amusement-catalog') return true;
  return (
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    sourceHosts.has(url.hostname)
  );
}

async function sourceStatus(url: URL): Promise<number> {
  let current = url;
  for (let i = 0; i < 4; i++) {
    if (!approvedSource(current)) return 0;
    try {
      const response = await fetch(current, {
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: { 'user-agent': 'ArcadeBuildersLinkCheck/1.0', range: 'bytes=0-1023' },
      });
      await response.body?.cancel();
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location) return 0;
        current = new URL(location, current);
        continue;
      }
      return response.status;
    } catch {
      return 0;
    }
  }
  return 0;
}
export async function reviewedSourceUrls(): Promise<URL[]> {
  const source = await readFile('handbook/src/content/docs/reference/sources.md', 'utf8');
  const urls = [
    ...new Set(
      [...source.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)]
        .map((m) => required(m[1]))
        .concat(hardwareCatalog.profiles.map((p) => p.source.url))
        .concat(
          controlDeckCatalog.profiles.flatMap((p) => [
            p.source.url,
            ...p.supportingSources,
            ...(p.kind === 'trackball'
              ? [p.trimListing.url]
              : [p.dimensionalIllustration.url, ...p.attachments.map((a) => a.listing.url)]),
          ]),
        )
        .concat(supplierCatalog.allPublicUrls())
        .map((u) => new URL(u).href),
    ),
  ]
    .map((u) => new URL(u))
    .sort((a, b) => a.href.localeCompare(b.href));
  const unknown = [
    ...new Set(urls.filter((url) => !approvedSource(url)).map((url) => url.hostname)),
  ];
  assert.ok(
    unknown.length === 0,
    'Review cited source hosts or URL format before scheduling requests: ' + unknown.join(', '),
  );
  return urls;
}

export async function checkSourceLinks(): Promise<void> {
  const urls = await reviewedSourceUrls();
  const batchSize = 6;
  const offset =
    (Math.floor(Date.now() / 86400000) % Math.ceil(urls.length / batchSize)) * batchSize;
  const batch = urls.slice(offset, offset + batchSize);
  const report = [];
  for (const url of batch) {
    const status = await sourceStatus(url);
    let confirmation: number | undefined;
    if (status === 404 || status === 410) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      confirmation = await sourceStatus(url);
    }
    report.push({
      url: url.href,
      status,
      confirmation,
      result: sourceResult(status, confirmation),
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  console.log(JSON.stringify({ sourceLinks: report, total: urls.length, offset }, null, 2));
  assert.ok(
    report.every((r) => r.result !== 'broken'),
    'Confirmed broken source link; review the report',
  );
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.includes('--sources')) await checkSourceLinks();
  else await checkPublicSite(process.env['ALLOW_PENDING_TLS'] === '1');
}
