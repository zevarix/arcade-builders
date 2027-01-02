import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { verifyShowcases } from './showcase.mts';
import { monetization } from '../config/monetization.mts';
import { hardwareCatalog, validateCatalog } from '../hardware/catalog.mts';
import { controlDeckCatalog, validateControlDeckCatalog } from '../hardware/deck-catalog.mts';
import { renderHardwareReference } from './hardware-reference.mts';
import { keyFile, validateKey } from './notify-indexnow.mts';

const allowed = new Set([
  'https://arcade.builders/docs/',
  'https://zevarix.github.io/arcade-builders/docs/',
]);
const decodedEntities: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&quot;': '"',
  '&apos;': "'",
  '&lt;': '<',
  '&gt;': '>',
  '&#39;': "'",
  '&#x27;': "'",
};
const encodedEntities: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const unescape = (s: string): string =>
  s.replace(/&(?:amp|quot|apos|lt|gt|#39|#x27);/g, (m) => decodedEntities[m] ?? m);
const escapeXml = (s: string): string => s.replace(/[&<>"']/g, (c) => encodedEntities[c] ?? c);
const one = (html: string, regex: RegExp, label: string): string => {
  const m = html.match(regex);
  if (!m?.[1]) throw Error('Missing ' + label);
  return unescape(m[1]);
};
async function walk(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else files.push(path);
  }
  return files;
}
const canonical = (html: string) => one(html, /<link rel="canonical" href="([^"]+)"/, 'canonical');
const title = (html: string) =>
  one(html, /<meta property="og:title" content="([^"]+)"/, 'Open Graph title');
const description = (html: string) =>
  one(html, /<meta name="description" content="([^"]+)"/, 'description');
const cleanMd = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/([\\[\]])/g, '\\$1');

export async function writeDiscovery(output: string): Promise<void> {
  validateCatalog(hardwareCatalog);
  validateControlDeckCatalog(controlDeckCatalog);
  const reference = new URL(
    '../handbook/src/content/docs/reference/hardware-profiles.md',
    import.meta.url,
  );
  if ((await readFile(reference, 'utf8')) !== renderHardwareReference())
    throw Error('Hardware reference is stale');
  const docDir = join(output, 'docs');
  const docsBase = canonical(await readFile(join(docDir, 'index.html'), 'utf8'));
  if (!allowed.has(docsBase)) throw Error('Unexpected handbook canonical origin: ' + docsBase);
  const siteRoot = new URL('../', docsBase).href;
  if (siteRoot === 'https://arcade.builders/') {
    const marker = await readFile(new URL('../public/' + keyFile, import.meta.url));
    validateKey(marker);
    await writeFile(join(output, keyFile), marker);
  }
  const pages = [];
  for (const file of (await walk(docDir)).filter((p) => p.endsWith(sep + 'index.html')).sort()) {
    const path = relative(docDir, file)
      .replace(/index\.html$/, '')
      .split(sep)
      .join('/');
    const html = await readFile(file, 'utf8');
    const url = new URL(path, docsBase).href;
    if (canonical(html) !== url) throw Error('Canonical mismatch: ' + path);
    pages.push({ path, url, title: title(html), description: description(html) });
  }
  if (!pages.some((p) => p.path === '')) throw Error('Missing handbook home');
  const indexFile = join(output, 'index.html');
  const template = await readFile(indexFile, 'utf8');
  let index = template.replaceAll('https://arcade.builders/', siteRoot);
  if (monetization.adsensePublisherId) {
    const id = monetization.adsensePublisherId;
    index = index.replace(
      '</head>',
      '<meta name="google-adsense-account" content="' + id + '">\n</head>',
    );
    await writeFile(
      join(output, 'ads.txt'),
      'google.com, ' + id.slice(3) + ', DIRECT, f08c47fec0942fa0\n',
    );
  }
  await writeFile(indexFile, index);
  const urls = [siteRoot, new URL('examples/', siteRoot).href, ...pages.map((p) => p.url)];
  await writeFile(
    join(output, 'sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls.map((u) => '  <url><loc>' + escapeXml(u) + '</loc></url>').join('\n') +
      '\n</urlset>\n',
  );
  await writeFile(
    join(output, 'robots.txt'),
    'User-agent: *\nDisallow:\n\nSitemap: ' + new URL('sitemap.xml', siteRoot).href + '\n',
  );
  const sections = [
    ['Start here', 'start/'],
    ['Studio', 'studio/'],
    ['Controller building', 'build/'],
    ['Cabinet building', 'cabinet/'],
    ['Reference', 'reference/'],
  ] as const;
  let llms =
    '# Arcade Builders\n\n> Free open-source arcade controller layout designer and arcade-building handbook. The studio edits measured top-panel geometry in the browser and exports controller JSON, SVG, PNG, PDF, project archives and CAD DXF packages. No account is required.\n\nDesigns are local to the browser. Use controller JSON for geometry and a project archive for local images. The enclosure planner saves a separate assembly JSON with a frozen controller snapshot. The dock planner compares seated and straight removal clearances on a measured shelf. Dock JSON stores the receiver, placements and frozen enclosures. Measurements use inches. X starts at the left edge and Y at the rear. Verify hardware, underside mounting and print scale. The cabinet studio places a fixed deck or a saved dock on a pitched upright and checks measured service paths. Artwork Studio links graphics across measured faces. Use an Artwork project ZIP to move the complete build with originals, and the separate print ZIP for proofing and full-size panels.\n\n## Start\n\n- [Controller studio](' +
    siteRoot +
    '): Edit a design.\n- [Handbook](' +
    docsBase +
    '): Learn the software and workshop workflow.\n- [Example gallery](' +
    new URL('examples/', siteRoot).href +
    '): Open complete, editable arcade layouts.\n- [Two-player Xbox-style example](' +
    new URL('examples/xbox-series-two-player.json', siteRoot).href +
    '): Two stations with editable green artwork.\n- [Two-player PS5-style example](' +
    new URL('examples/ps5-two-player.json', siteRoot).href +
    '): Original geometric face symbols and blue artwork.\n- [Two-player Switch 2-style example](' +
    new URL('examples/switch-2-two-player.json', siteRoot).href +
    '): Nintendo-style controls and cyan/coral artwork.\n- [Editable example](' +
    new URL('examples/fight-stick.json', siteRoot).href +
    '): A version-seven fight stick with six grouped action buttons and editable diagonal bands.\n- [American arcade fight stick reference](' +
    new URL('examples/american-fight-stick.json', siteRoot).href +
    '): 18 × 12 × 0.75 in long-stem reference with Industrias Lorenzo PSL-L/PSL-L/CV profiles and .187" switch assumptions.\n- [Japanese snap-in fight stick reference](' +
    new URL('examples/japanese-fight-stick.json', siteRoot).href +
    '): Reuses the neon six-button fight stick on a 0.125 in panel with Sanwa OBSF-30/OBSF-24 .110" snap-in profiles.\n- [Korean grommet-lever fight stick reference](' +
    new URL('examples/korean-fight-stick.json', siteRoot).href +
    '): 17 × 11 × 0.125 in layout with Crown SDB-203-30 buttons, 35 mm lever opening and .187"-to-5-pin conversion assumptions.\n- [Leverless fight stick reference](' +
    new URL('examples/leverless-fight-stick.json', siteRoot).href +
    '): 16 × 9 × 0.125 in all-button reference with separate 24 mm Directions/Actions groups and a 30 mm thumb jump.\n- [Hybrid fight stick reference](' +
    new URL('examples/hybrid-fight-stick.json', siteRoot).href +
    '): 18 × 11.5 × 0.125 in mixed-hardware layout combining .110" Qanba Gravity KS / Sanwa 24 mm buttons with .187" IL PSL-L auxiliaries.\n- [JSON schema](' +
    new URL('design.schema.json', siteRoot).href +
    '): Version-one shape and range constraints. Application validation also checks cross-field and membership rules.\n- [Version-two JSON schema](' +
    new URL('design-v2.schema.json', siteRoot).href +
    '): Extended controls, independent nullable circular panel openings.\n- [Version-three JSON schema](' +
    new URL('design-v3.schema.json', siteRoot).href +
    '): Measured holes and slots.\n- [Version-four JSON schema](' +
    new URL('design-v4.schema.json', siteRoot).href +
    '): Independent or group-linked rounded panel pockets.\n- [Version-five JSON schema](' +
    new URL('design-v5.schema.json', siteRoot).href +
    '): Component-relative offset recesses.\n- [Version-six JSON schema](' +
    new URL('design-v6.schema.json', siteRoot).href +
    '): Measured mounting plates, separate from cuts.\n- [Version-seven JSON schema](' +
    new URL('design-v7.schema.json', siteRoot).href +
    '): Procedural panel artwork, separate from machining geometry.\n- [Version-eight JSON schema](' +
    new URL('design-v8.schema.json', siteRoot).href +
    '): Measured, ordered vector text and shape decals, separate from machining geometry.\n- [Version-nine JSON schema](' +
    new URL('design-v9.schema.json', siteRoot).href +
    '): Native device-dependent Unicode emoji artwork.\n- [Version-ten JSON schema](' +
    new URL('design-v10.schema.json', siteRoot).href +
    '): Local raster artwork references; image bytes are in IndexedDB or a project archive.\n- [Version-eleven JSON schema](' +
    new URL('design-v11.schema.json', siteRoot).href +
    '): Optional user-entered planning clearance checks, independent of cuts.\n- [Version-twelve JSON schema](' +
    new URL('design-v12.schema.json', siteRoot).href +
    '): Optional OpenStickCommunity fixed-PCB board alignment references.\n- [Manufacturer hardware catalog](' +
    new URL('hardware-catalog.json', siteRoot).href +
    '): Manufacturer-documented dimensions in millimeters, explicit unknowns, no physical fit qualification.\n- [Control-deck research catalog](' +
    new URL('control-deck-catalog.json', siteRoot).href +
    '): Trackball and spinner evidence, configuration alternatives and explicit unknowns.\n- [Source repository](https://github.com/zevarix/arcade-builders): MIT-licensed source, issues and engineering guidance.\n';
  for (const [heading, prefix] of sections) {
    llms += '\n## ' + heading + '\n\n';
    for (const p of pages.filter((p) => p.path.startsWith(prefix)))
      llms += '- [' + cleanMd(p.title) + '](' + p.url + '): ' + cleanMd(p.description) + '\n';
  }
  await writeFile(join(output, 'llms.txt'), llms);
  await writeFile(
    join(output, 'hardware-catalog.json'),
    JSON.stringify(hardwareCatalog, null, 2) + '\n',
  );
  await writeFile(
    join(output, 'control-deck-catalog.json'),
    JSON.stringify(controlDeckCatalog, null, 2) + '\n',
  );
  await mkdir(join(output, 'examples'), { recursive: true });
  for (const [path, contents] of await verifyShowcases()) {
    await writeFile(
      join(output, 'examples', path),
      path === 'index.html' ? contents.replaceAll('https://arcade.builders/', siteRoot) : contents,
    );
  }
  console.log(
    'Discovery: ' +
      urls.length +
      ' canonical pages, sitemap, robots, llms.txt and examples for ' +
      siteRoot,
  );
}
