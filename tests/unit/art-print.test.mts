import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { cabinetGeometry, geometryChange } from '../../.build/editor/editor/cabinet-geometry.mjs';
import { ArtState } from '../../.build/editor/editor/art-state.mjs';
import { readArtZip } from '../../.build/editor/editor/art-archive.mjs';
import { artFaces } from '../../.build/editor/editor/art-masks.mjs';
import { emptyArtwork, newLayer } from '../../.build/editor/editor/art-model.mjs';
import { renderArtwork } from '../../.build/editor/editor/art-render.mjs';
import { ArtSources, originalId } from '../../.build/editor/editor/art-sources.mjs';
import { printSettings, facePrint } from '../../.build/editor/editor/art-print.mjs';
import { printLayout } from '../../.build/editor/editor/art-print-layout.mjs';
import {
  preflight,
  printPackage,
  type PrintJob,
} from '../../.build/editor/editor/art-print-package.mjs';
import { required } from '../tooling-helpers.mts';

async function setup(upright = false): Promise<PrintJob> {
  const design = defaultDesign();
  const base = await newCabinet(true, design);
  const cabinet = upright
    ? {
        ...base,
        shell: {
          ...base.shell,
          run: 10.5,
          base: 27,
          front: 32,
          left: 1.125,
          right: 0.5,
          crownY: 19.5,
        },
      }
    : undefined;
  const faces = artFaces(design, cabinet);
  const artwork = emptyArtwork();
  return {
    faces,
    artwork,
    sources: new ArtSources(),
    revision: 'A & B <1>',
    render: renderArtwork(artwork, faces, design, cabinet),
  };
}
async function unpack(job: PrintJob) {
  const entries = readArtZip(new Uint8Array(await (await printPackage(job)).arrayBuffer()));
  const text = (name: string) => new TextDecoder().decode(required(entries.get(name), name));
  // Use an independent SVG reader at a known physical resolution. Neither
  // the plan nor the in-app preview supplies the measured dimensions.
  async function measure(name: string, width: number, height: number) {
    const meta = await sharp(required(entries.get(name), name), { density: 72 }).metadata();
    assert.equal(meta.width, Math.round(width * 72), name);
    assert.equal(meta.height, Math.round(height * 72), name);
  }
  return { entries, text, measure };
}

void test('custom trim stays cubic through proof and print, with the original deck and mirrored side layers', async () => {
  const design = defaultDesign(),
    base = await newCabinet(true, design);
  const artwork = emptyArtwork(),
    state = new ArtState({ version: 1, design, cabinet: base, artwork });
  const face = (id: string) => required(state.faces.find((f) => f.id === id));
  const sides = { ...newLayer('pattern', [face('left'), face('right')]), mirror: true };
  const deck = { ...newLayer('text', [face('deck')]), text: 'Custom deck' };
  artwork.layers = [sides, deck];
  const original = structuredClone(artwork);
  const roof = face('top').path;
  const controller = face('controller').path;
  state.choose('deck', deck.id);
  const g = required(cabinetGeometry(base));
  g.side = [
    { x: -2, y: 5 },
    { x: 20, y: 5, o: [8, 0] },
    { x: 20, y: 65, i: [8, 0] },
    { x: -2, y: 65 },
  ];
  g.top = [
    { x: -18, y: -1 },
    { x: 24, y: -1 },
    { x: 24, y: 9, o: [-6, 8] },
    { x: -18, y: 9, i: [6, 8] },
  ];
  const cabinet = geometryChange(base, g);
  state.geometry(design, cabinet);
  assert.equal(state.face?.id, 'deck');
  assert.equal(state.layer?.id, deck.id);
  assert.deepEqual(state.dormant, []);
  assert.equal(face('top').path, roof);
  assert.equal(face('controller').path, controller);
  const { faces, sources } = state;
  const job = {
    faces,
    sources,
    artwork,
    revision: 'Edited',
    render: renderArtwork(artwork, faces, design, cabinet),
  };
  const plan = preflight(job);
  const { text, measure } = await unpack(job);
  assert.match(text('proof.svg'), /Custom deck/);
  for (const id of ['left', 'right', 'deck']) {
    const { stem } = required(plan.panels.find((p) => p.id === id));
    const { path } = face(id);
    assert.match(path, / C/);
    for (const name of [stem + '-cuts.svg', stem + '-guides.svg', 'proof.svg']) {
      assert.ok(text(name).includes(path), name + ' · ' + id);
    }
    await measure(
      stem + '-print.svg',
      id === 'deck' ? 42.25 : 28.25,
      id === 'deck' ? 16.25 : 60.25,
    );
  }
  assert.deepEqual(artwork, original);
  state.geometry(design, base);
  assert.deepEqual(state.art, original);
  assert.equal(face('deck').outline, undefined);
});

void test('preflight catches lettering across a re-entrant cubic even between preview vertices', async () => {
  const base = await newCabinet(true),
    geometry = required(cabinetGeometry(base));
  geometry.top = [
    { x: -20, y: 0, o: [8, 8] },
    { x: 20, y: 0, i: [-8, 6] },
    { x: 20, y: 12 },
    { x: -20, y: 12 },
  ];
  const job = await setup();
  job.faces = artFaces(defaultDesign(), geometryChange(base, geometry));
  const deck = required(job.faces.find((f) => f.id === 'deck'));
  const title = { ...newLayer('text', [deck]), text: 'Lettering', width: 12, height: 2, y: 0.2764 };
  job.artwork.layers.push(title);
  // Top of text at 5.2764 inches. The edge dips to 5.276518 between samples.
  const clipped = () =>
    preflight(job).warnings.some((w) => w.includes('Lettering') && w.includes('clipped'));
  assert.ok(clipped());
  title.y += 0.001;
  assert.ok(!clipped());
});

void test('art print preserves asymmetric edges, opening centers and developed sizes in independent SVGs', async () => {
  const job = await setup(true);
  const { faces, artwork } = job;
  const marquee = required(faces.find((f) => f.id === 'marquee'));
  const caption = { ...newLayer('text', [marquee]), text: 'BLAST & <GO>' };
  artwork.layers.push(newLayer('pattern', faces), caption);
  const trim = { ...facePrint(artwork.print, 'marquee'), wrap: 0.5, bleed: 0.25 };
  artwork.print.faces['marquee'] = trim;
  artwork.print.mode = 'sheet';
  artwork.print.width = 48;
  const before = structuredClone({ faces, artwork });
  const plan = preflight(job);
  const { entries, text, measure } = await unpack(job);
  assert.deepEqual({ faces, artwork }, before);
  const stem = (id: string) => required(plan.panels.find((p) => p.id === id)).stem;
  await measure(stem('left') + '-print.svg', 27.25, 72.25);
  await measure(stem('marquee') + '-print.svg', 36.875 + 1.5, 8 + 1.5);
  await measure(stem('deck') + '-print.svg', 36.875 + 0.25, Math.hypot(10.5, 4) + 0.25);
  await measure('sheet-001.svg', 48, 96);
  await measure('scale-check.svg', 5, 2);
  assert.match(text('scale-check.svg'), /100 mm/);
  assert.match(text('proof.svg'), /scaled preview/);
  assert.match(text('proof.svg'), /BLAST &amp; &lt;GO&gt;/);
  assert.match(text('print-plan.json'), /purchasedSqIn/);
  assert.match(text(stem('marquee') + '-print.svg'), /translate\(0.75 0.75\)/);
  const left = required(faces.find((f) => f.id === 'left')),
    right = required(faces.find((f) => f.id === 'right'));
  assert.notEqual(left.path, right.path);
  assert.ok(text(stem('left') + '-cuts.svg').includes(left.path));
  assert.ok(text(stem('right') + '-guides.svg').includes(right.path));
  const controller = required(faces.find((f) => f.id === 'controller'));
  const confirmed = controller.openings.filter((o) => o.verified);
  assert.ok(confirmed.length);
  for (const { path } of confirmed) {
    assert.ok(text(stem('controller') + '-cuts.svg').includes(path));
    assert.ok(!text(stem('controller') + '-print.svg').includes(path));
  }
  for (const [name, bytes] of entries) {
    if (!name.endsWith('.svg')) continue;
    assert.equal((await sharp(bytes).metadata()).format, 'svg');
  }
});

void test('art print stock rows preserve margin, spacing, rotation, waste and face counts', async () => {
  const { faces } = await setup(true);
  for (const mode of ['roll', 'sheet'] as const) {
    const settings = { ...printSettings(), mode, width: 44, height: 82, margin: 0.75, gap: 0.5 };
    settings.faces['deck'] = { ...facePrint(settings, 'deck'), rotate: false };
    const { pages, quantities } = printLayout(faces, settings);
    assert.equal(pages.length, mode === 'roll' ? 1 : quantities.sheetCount);
    assert.ok(quantities.wasteSqIn > 0);
    assert.equal(quantities.wasteSqIn + quantities.trimSqIn, quantities.purchasedSqIn);
    assert.deepEqual(
      pages.flatMap((p) => p.pieces.map((place) => place.id)).sort(),
      faces.map((f) => f.id).sort(),
    );
    for (const page of pages)
      for (const [index, p] of page.pieces.entries()) {
        if (p.id === 'deck') assert.equal(p.rotated, false);
        assert.ok(p.x >= settings.margin && p.y >= settings.margin);
        assert.ok(p.x + p.width <= page.width - settings.margin + 1e-8);
        assert.ok(p.y + p.height <= page.height - settings.margin + 1e-8);
        for (const q of page.pieces.slice(0, index)) {
          const gap = settings.gap - 1e-8;
          assert.ok(
            p.x + p.width + gap <= q.x ||
              q.x + q.width + gap <= p.x ||
              p.y + p.height + gap <= q.y ||
              q.y + q.height + gap <= p.y,
          );
        }
      }
  }
  const [panel] = (await setup()).faces;
  assert.ok(panel);
  const stock = { ...printSettings(), width: 14 };
  const plan = printLayout([panel], stock);
  assert.equal(plan.pages[0]?.pieces[0]?.rotated, true);
  assert.throws(() => printLayout([panel], { ...stock, rotate: false }), /does not fit/);
});

void test('art print tile windows overlap in physical units and unresolved guides never become cuts', async () => {
  const job = await setup(),
    panel = required(job.faces[0]);
  const first = required(panel.openings[0]);
  first.verified = false;
  job.artwork.layers.push(newLayer('color', [panel]));
  job.artwork.print = { ...printSettings(), mode: 'tile', width: 8.5, height: 11, rotate: false };
  const { pages, panels } = preflight(job);
  assert.equal(pages.length, 6);
  assert.ok(Math.abs((pages[1]?.pieces[0]?.offsetX ?? 0) - 7.51) < 1e-6);
  assert.ok(Math.abs((pages[3]?.pieces[0]?.offsetY ?? 0) - 9.89) < 1e-6);
  const last = required(pages[5]?.pieces[0]);
  assert.ok(Math.abs(last.offsetX + last.width - (panel.width + 0.25)) < 1e-6);
  assert.ok(Math.abs(last.offsetY + last.height - (panel.height + 0.25)) < 1e-6);
  assert.deepEqual(panels[0]?.omitted, [first.name]);
  const { entries, text, measure } = await unpack(job);
  await measure('tile-006.svg', 8.5, 11);
  async function alpha(name: string, left: number, top: number) {
    const pixel = await sharp(required(entries.get(name)), { density: 72 })
      .extract({ left, top, width: 1, height: 1 })
      .ensureAlpha()
      .raw()
      .toBuffer();
    return pixel[3];
  }
  // The artwork extends through the bleed. Each tiled sheet clips the same
  // artwork to its printable tile window inside the margin + registration band.
  assert.equal(await alpha('01-controller-print.svg', 2, 2), 255);
  assert.equal(await alpha('tile-001.svg', 2, 2), 0);
  assert.equal(await alpha('tile-001.svg', 30, 30), 255);
  assert.equal(await alpha('tile-006.svg', 30, 30), 255);
  assert.equal(await alpha('tile-006.svg', 300, 30), 0);
  assert.match(text('tile-002.svg'), /translate\(-7\.14 0\.37\)/);
  assert.ok(!text('01-controller-cuts.svg').includes(first.path));
  assert.ok(text('01-controller-guides.svg').includes(first.path));
  assert.match(text('readme.txt'), /Unverified cuts omitted/);
  job.artwork.print.faces['controller'] = {
    ...facePrint(job.artwork.print, 'controller'),
    cuts: false,
  };
  job.artwork.print.panelsOnly = true;
  const minimal = await unpack(job);
  assert.ok(!minimal.entries.has('tile-001.svg'));
  assert.ok(!minimal.entries.has('01-controller-cuts.svg'));
  assert.ok(minimal.entries.has('01-controller-print.svg'));
});

void test('art print checks lettering, coverage and effective resolution before embedding original bytes', async () => {
  const job = await setup();
  const pixels = await sharp({
    create: { width: 360, height: 240, channels: 3, background: '#14bb85' },
  })
    .png()
    .toBuffer();
  const source = {
    name: 'Full source.png',
    id: await originalId(Uint8Array.from(pixels).buffer),
    pixelWidth: 360,
    pixelHeight: 240,
    type: 'image/png' as const,
  };
  const image = newLayer('image', job.faces, source);
  const label = { ...newLayer('text', job.faces), x: 8 };
  job.artwork.layers.push(image, label);
  const report = preflight(job);
  assert.equal(report.panels[0]?.images[0]?.ppi, 20);
  assert.match(report.warnings.join(' '), /20 ppi/);
  assert.match(report.warnings.join(' '), /clipped/);
  assert.match(report.warnings.join(' '), /uncovered/);
  await assert.rejects(printPackage(job), /Relink missing original/);
  const uri = 'data:image/png;base64,';
  const preview = uri + (await sharp(pixels).resize(18).png().toBuffer()).toString('base64');
  const original = uri + pixels.toString('base64');
  job.sources = {
    has: () => true,
    preview: () => preview,
    original: () => Promise.resolve(original),
    blob: () => new Blob([Uint8Array.from(pixels)]),
  };
  const { text } = await unpack(job);
  assert.ok(text('proof.svg').includes(preview));
  assert.ok(!text('proof.svg').includes(original));
  assert.ok(text('01-controller-print.svg').includes(original));
  assert.ok(text('roll-001.svg').includes(original));
  const rendered = await sharp(Buffer.from(text('01-controller-print.svg')))
    .extract({ left: 72, top: 72, width: 1, height: 1 })
    .ensureAlpha()
    .raw()
    .toBuffer();
  assert.deepEqual([...rendered], [20, 187, 133, 255]);
  image.width *= 2;
  assert.equal(preflight(job).panels[0]?.images[0]?.ppi, 10);
});

void test('art print rejects invalid options and bounded tiling prevents unusable packages', async () => {
  const { faces } = await setup();
  const normal = printSettings();
  assert.deepEqual(printSettings(normal), normal);
  for (const patch of [
    { width: Infinity },
    { margin: -1 },
    { rotate: 1 },
    { faces: { '/': {} } },
    { mode: 'fit' },
  ])
    assert.throws(() => printSettings({ ...normal, ...patch }));
  assert.throws(() => printLayout([], normal), /Measure/);
  assert.throws(
    () => printLayout(faces, { ...normal, mode: 'tile', width: 1, height: 1, gap: 0.5 }),
    /registration/,
  );
  assert.throws(
    () => printLayout(faces, { ...normal, mode: 'tile', width: 3, height: 3, gap: 2.3 }),
    /overlap/,
  );
  assert.throws(
    () => printLayout(faces, { ...normal, mode: 'tile', width: 3, height: 3, gap: 2.1 }),
    /256/,
  );
});
