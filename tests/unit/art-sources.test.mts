import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { imageHeader, validPrintSize } from '../../.build/editor/editor/image-assets.mjs';
import {
  ArtSources,
  artLimits,
  distinctSources,
  validateArtSource,
  type ArtSource,
} from '../../.build/editor/editor/art-sources.mjs';
import {
  buildArtArchive,
  openArtArchive,
  storeArtZip,
  readArtZip,
} from '../../.build/editor/editor/art-archive.mjs';
import { storeZip, zipLimits } from '../../.build/editor/editor/archive.mjs';
import { readStoredArchive } from '../../.build/editor/editor/archive-import.mjs';
import {
  emptyArtwork,
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';

const original: ArtSource = {
  id: 'a'.repeat(64),
  name: 'Left side.png',
  pixelWidth: 6600,
  pixelHeight: 2000,
  type: 'image/png',
};
const encoder = new TextEncoder();
function entry(name: string, data: unknown) {
  return { name, data: encoder.encode(JSON.stringify(data)) };
}
const controller = (): ArtProject => ({
  version: 1,
  design: defaultDesign(),
  artwork: emptyArtwork(),
});
const open = (blob: Blob, bank = new ArtSources()) =>
  openArtArchive(blob, validateProject, references, bank);

void test('Artwork print sizes are bounded before decode without raising the legacy panel limit', async () => {
  const png = await sharp('brand/social-preview.jpg').resize(5600, 260).png().toBuffer();
  assert.throws(() => imageHeader(png), /4096/);
  assert.deepEqual(imageHeader(png, false, true), { type: 'image/png', width: 5600, height: 260 });
  assert.ok(validPrintSize(8000, 6000));
  for (const [w, h] of [
    [8001, 6000],
    [32769, 1],
    [1, 32769],
    [0, 1],
    [NaN, 1],
    [2, 1.5],
  ] as const) {
    assert.equal(validPrintSize(w, h), false);
  }
  const changed = Buffer.from(png);
  changed.writeUInt32BE(10000, 16);
  changed.writeUInt32BE(10000, 20);
  assert.throws(() => imageHeader(changed, false, true), /48 million/);
  const bank = new ArtSources();
  await assert.rejects(bank.add(new Blob([changed]), 'Huge side.png'), /Huge side.png.*48 million/);
  await assert.rejects(bank.add(new Blob(['<svg/>']), 'Invalid.svg'), /Invalid.svg.*PNG/);
  await assert.rejects(bank.add(new Blob([]), 'Empty.png'), /Empty.png.*32 MiB/);
});

void test('Artwork metadata never holds bytes, reuses identical sources and rejects conflicting references', () => {
  assert.deepEqual(validateArtSource(original), original);
  for (const patch of [
    { id: 'a'.repeat(63) },
    { name: '../image' },
    { name: '\n' },
    { type: 'image/svg+xml' },
    { pixelWidth: 33000 },
    { pixelHeight: 1.5 },
    { blob: new Blob() },
  ]) {
    assert.throws(() => validateArtSource({ ...original, ...patch }));
  }
  const second = { ...original, name: 'Opposite.png' };
  assert.equal(distinctSources([original, second]).length, 1);
  assert.throws(() => distinctSources([original, { ...second, pixelWidth: 100 }]), /dimensions/);
  const many = Array.from({ length: artLimits.count + 1 }, (_, i) => ({
    ...original,
    id: i.toString(16).padStart(64, '0'),
  }));
  assert.throws(() => distinctSources(many), /24 distinct/);
  const bank = new ArtSources();
  assert.equal(bank.preview(original), undefined);
  assert.throws(() => bank.blob(original), /Missing Left side.png.*Relink/);
});

void test('Artwork ZIP retains standalones, incomplete uprights and legacy Controller v1 projects', async () => {
  for (const project of [controller(), { ...controller(), cabinet: await newCabinet(false) }]) {
    const zip = await buildArtArchive(project, [], new ArtSources());
    const restored = await open(zip);
    assert.deepEqual(restored, await validateProject(project));
    assert.deepEqual(
      [...readArtZip(new Uint8Array(await zip.arrayBuffer())).keys()],
      ['manifest.json', 'project.json'],
    );
  }
  const name = 'arcade-controller.json';
  const legacy = storeZip([
    entry(name, defaultDesign()),
    entry('manifest.json', {
      archiveVersion: 1,
      designVersion: 1,
      files: [{ name, role: 'Editable design' }],
    }),
  ]);
  const restored = await openArtArchive(
    legacy,
    validateProject,
    references,
    new ArtSources(),
    (design) => ({ ...controller(), design }),
  );
  assert.deepEqual(restored.design, defaultDesign());
  await assert.rejects(open(legacy), /Open design/);
});

void test('Artwork archive rejects malformed or missing images, payload substitution and over-budget source lists', async () => {
  const manifest = { archiveVersion: 3, projectFile: 'project.json', embedded: {}, sources: [] };
  const source = { ref: original, size: 1 };
  const archive = (patch: object, payload: unknown = controller()) =>
    storeZip([entry('manifest.json', { ...manifest, ...patch }), entry('project.json', payload)]);
  await assert.rejects(open(archive({}, { ...controller(), version: 2 })), /project version/);
  await assert.rejects(open(archive({ embedded: { unexpected: original.id } })), /embedded/);
  await assert.rejects(open(archive({ sources: [source] })), /unexpected artwork files/);
  await assert.rejects(open(archive({ sources: [source, source] })), /duplicate/);
  await assert.rejects(
    open(archive({ sources: [{ ...source, size: artLimits.source + 1 }] })),
    /Invalid size/,
  );
  const repeated = {
    ref: { ...original, pixelWidth: 1024, pixelHeight: 1024 },
    size: 7 * 1024 * 1024,
  };
  await assert.rejects(
    open(archive({ sources: [repeated], embedded: { left: original.id, right: original.id } })),
    /16 MiB/,
  );
  const duplicateKeys = storeZip([
    entry('manifest.json', manifest),
    {
      name: 'project.json',
      data: encoder.encode('{"version":2,' + JSON.stringify(controller()).slice(1)),
    },
  ]);
  await assert.rejects(open(duplicateKeys));
  const rows = ['1', '2', '3', '4'].map((n) => ({
    ref: { ...original, id: n.repeat(64) },
    size: artLimits.source,
  }));
  await assert.rejects(open(archive({ sources: rows })), /96 MiB/);
  const zip = storeZip([
    entry('manifest.json', { ...manifest, sources: [source] }),
    entry('project.json', controller()),
    entry('source-' + original.id + '.png', 1),
  ]);
  await assert.rejects(open(zip), /Left side.png/);
  await assert.rejects(buildArtArchive(controller(), [original], new ArtSources()), /Relink/);
});

void test('Print ZIP limits do not widen project imports or the flat filename policy', async () => {
  const files = Array.from({ length: 33 }, (_, i) => entry('tile-' + i + '.svg', i));
  assert.throws(() => storeZip(files), /count/);
  const bytes = new Uint8Array(await storeArtZip(files).arrayBuffer());
  assert.equal(readArtZip(bytes).size, 33);
  assert.throws(() => readStoredArchive(bytes), /ZIP/);
  assert.throws(() => readStoredArchive(bytes, 'artwork'), /ZIP/);
  assert.throws(() => storeArtZip([entry('../art.svg', 1)]), /filename/);
  assert.throws(
    () =>
      storeArtZip(
        Array.from({ length: zipLimits.print.entries + 1 }, (_, i) => entry(i + '.svg', i)),
      ),
    /count/,
  );
  assert.deepEqual(
    [zipLimits.design.bytes, zipLimits.artwork.bytes, zipLimits.print.bytes].map(
      (size) => size / 1024 / 1024,
    ),
    [64, 128, 256],
  );
});
