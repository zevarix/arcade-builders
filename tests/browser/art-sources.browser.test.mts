import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { serve } from '../../scripts/serve.mts';
import { browserEngine } from '../browser-engine.mts';
import { required } from '../tooling-helpers.mts';
import type { ArtProject } from '../../.build/editor/editor/art-model.mjs';
import type { ArtSource } from '../../.build/editor/editor/art-sources.mjs';
import type { Browser } from 'playwright';

async function open(browser: Browser, url: string) {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html lang="en"><title>Artwork recovery test</title><input type="file" multiple></html>',
    }),
  );
  await page.goto(url);
  // Warm all required application modules before disconnecting the browser.
  await page.evaluate(async () => {
    for (const name of [
      'art-archive',
      'art-model',
      'art-sources',
      'art-masks',
      'cabinet-model',
      'image-assets',
      'surface-model',
      'archive',
    ])
      await import(new URL('/editor/' + name + '.mjs', location.href).href);
  });
  return page;
}

void test('Artwork keeps both large sides and marquee at original resolution across a fresh offline browser', async () => {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = 'http://127.0.0.1:' + address.port + '/tests/art-sources.html';
  const browser = await browserEngine.launch();
  try {
    const page = await open(browser, url);
    const files = await Promise.all(
      (
        [
          ['left.png', 'brand/banner-original.png', 1152, 4300],
          ['right.jpeg', 'brand/social-preview.jpg', 1080, 4250],
          ['marquee.webp', 'brand/banner-original.png', 4608, 640],
        ] as const
      ).map(async ([name, path, width, height]) => {
        const source = sharp(path).resize(width, height, { fit: 'fill' });
        const type = name.endsWith('png') ? 'png' : name.endsWith('jpeg') ? 'jpeg' : 'webp';
        return { name, mimeType: 'image/' + type, buffer: await source.toFormat(type).toBuffer() };
      }),
    );
    assert.ok(
      files[0] && files[1] && files[0].buffer.length + files[1].buffer.length > 2 * 1024 * 1024,
    );
    await page.locator('input').setInputFiles(files);
    await page.context().setOffline(true);
    const pending = page.waitForEvent('download');
    const result = await page.evaluate(async () => {
      const { ArtSources } = (await import(
        new URL('/editor/art-sources.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/art-sources.mjs');
      const archive = (await import(
        new URL('/editor/art-archive.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/art-archive.mjs');
      const { emptyArtwork, newLayer, references, validateProject } = (await import(
        new URL('/editor/art-model.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/art-model.mjs');
      const { defaultDesign } = (await import(
        new URL('/model.mjs', location.href).href
      )) as typeof import('../../.build/editor/model.mjs');
      const { newCabinet } = (await import(
        new URL('/editor/cabinet-model.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/cabinet-model.mjs');
      const { artFaces } = (await import(
        new URL('/editor/art-masks.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/art-masks.mjs');
      const project: ArtProject = {
        version: 1,
        design: defaultDesign(),
        cabinet: await newCabinet(true),
        artwork: emptyArtwork(),
      };
      const bank = new ArtSources(),
        faces = artFaces(project.design, project.cabinet);
      const input = document.querySelector('input')?.files;
      if (!input?.[0] || !input[1] || !input[2]) throw Error('Missing test artwork');
      const originals = await Promise.all(Array.from(input, (file) => bank.add(file)));
      const duplicate = await bank.add(input[0], 'Other name.png');
      const previews = [];
      for (const ref of [...originals, duplicate]) {
        const img = new Image();
        img.src = bank.preview(ref) ?? '';
        await img.decode();
        previews.push(Math.max(img.width, img.height));
        const id = ref === duplicate && previews.length === 4 ? 'right' : ref.name.split('.')[0];
        const layer = newLayer(
          'image',
          faces.filter((f) => f.id === id),
          ref,
        );
        layer.x = previews.length;
        project.artwork.layers.push(layer);
      }
      const zip = await archive.buildArtArchive(project, references(project), bank);
      const before = await archive.artDraftInfo();
      const saved = await archive.saveArtDraft(project, references(project), bank, 0);
      const removed = { ...project, artwork: emptyArtwork() };
      await archive.saveArtDraft(removed, [], bank, saved.generation);
      const restored = new ArtSources();
      const revision = await archive.loadArtDraft(validateProject, references, restored, true);
      const stale = await archive.saveArtDraft(removed, [], bank, 1).then(
        () => false,
        () => true,
      );
      const entries = archive.readArtZip(new Uint8Array(await zip.arrayBuffer()));
      const link = document.createElement('a');
      link.download = 'studio.zip';
      link.href = URL.createObjectURL(zip);
      document.body.append(link);
      link.click();
      return {
        previews,
        before,
        stale,
        rev: revision.project.artwork.layers.length,
        restored: originals.every((ref) => restored.has(ref)),
        entries: entries.size,
        projectBytes: entries.get('project.json')?.byteLength,
      };
    });
    assert.deepEqual(result.previews, [768, 768, 768, 768]);
    assert.equal(result.before.generation, 0);
    assert.ok(result.stale && result.restored && result.rev === 4);
    assert.equal(result.entries, 5);
    assert.ok(required(result.projectBytes) < 16 * 1024);
    const fresh = await open(browser, url);
    await fresh.locator('input').setInputFiles(required(await (await pending).path()));
    await fresh.context().setOffline(true);
    const imported = await fresh.evaluate(async () => {
      const { ArtSources, originalId } = (await import(
        new URL('/editor/art-sources.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/art-sources.mjs');
      const archive = (await import(
        new URL('/editor/art-archive.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/art-archive.mjs');
      const { references, validateProject } = (await import(
        new URL('/editor/art-model.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/art-model.mjs');
      const zip = document.querySelector('input')?.files?.[0];
      if (!zip) throw Error('No archive');
      const bank = new ArtSources();
      const project = await archive.openArtArchive(zip, validateProject, references, bank);
      const refs = references(project);
      const ids = await Promise.all(
        refs.map(async (ref) => originalId(await bank.blob(ref).arrayBuffer())),
      );
      const entries = archive.readArtZip(new Uint8Array(await zip.arrayBuffer()));
      const files = Array.from(entries, ([name, bytes]) => ({ name, data: new Uint8Array(bytes) }));
      const last = files.at(-1);
      if (!last) throw Error('No archive entries');
      last.data[last.data.length - 1] = (last.data.at(-1) ?? 0) ^ 1;
      const interrupted = await archive
        .openArtArchive(archive.storeArtZip(files), validateProject, references, bank)
        .then(
          () => false,
          () => true,
        );
      const baseline = await archive.saveArtDraft(project, refs, bank, 0);
      const original = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put');
      if (!original) throw Error('Missing IDBObjectStore.put');
      let quota = false;
      try {
        IDBObjectStore.prototype.put = () => {
          throw new DOMException('Storage full', 'QuotaExceededError');
        };
        await archive.saveArtDraft(project, refs, bank, baseline.generation);
      } catch (e) {
        quota = e instanceof Error && /quota/i.test(e.message);
      } finally {
        Object.defineProperty(IDBObjectStore.prototype, 'put', original);
      }
      const saved = await archive.loadArtDraft(validateProject, references, new ArtSources());
      return {
        ids,
        interrupted,
        quota,
        generation: saved.generation,
        retained: refs.every((ref) => bank.has(ref)),
        x: project.artwork.layers.map((l) => l.x),
      };
    });
    assert.deepEqual(
      imported.ids,
      files.map((f) => createHash('sha256').update(f.buffer).digest('hex')),
    );
    assert.deepEqual(imported.x, [1, 2, 3, 4]);
    assert.ok(imported.interrupted && imported.quota && imported.retained);
    assert.equal(imported.generation, 1);
  } finally {
    await browser.close();
    server.close();
  }
});

void test('Artwork migrates embedded faces and Controller PNGs without duplicating bytes and recovers missing originals', async () => {
  const server = await serve(),
    address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await browserEngine.launch();
  try {
    const page = await open(
      browser,
      'http://127.0.0.1:' + address.port + '/tests/art-sources.html',
    );
    await page.locator('input').setInputFiles('brand/social-preview.jpg');
    const result = await page.evaluate(async () => {
      const { ArtSources, openArtDatabase } = (await import(
        new URL('/editor/art-sources.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/art-sources.mjs');
      const { normalizeImage, storeImage, imageData } = (await import(
        new URL('/editor/image-assets.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/image-assets.mjs');
      const archive = (await import(
        new URL('/editor/art-archive.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/art-archive.mjs');
      const { references, validateProject, emptyArtwork } = (await import(
        new URL('/editor/art-model.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/art-model.mjs');
      const { defaultDesign, normalizeDesign } = (await import(
        new URL('/model.mjs', location.href).href
      )) as typeof import('../../.build/editor/model.mjs');
      const { newCabinet } = (await import(
        new URL('/editor/cabinet-model.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/cabinet-model.mjs');
      const { initialSurfaces } = (await import(
        new URL('/editor/surface-model.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/surface-model.mjs');
      const file = document.querySelector('input')?.files?.[0];
      if (!file) throw Error('Missing test image');
      const asset = await normalizeImage(file, 512);
      await storeImage(asset);
      const { id, pixelWidth, pixelHeight } = asset;
      const panelImage = {
        id,
        pixelWidth,
        pixelHeight,
        width: 10,
        x: 0,
        y: 0,
        angle: 0,
        opacity: 1,
      };
      const design = normalizeDesign({ ...defaultDesign(), version: 10, panelImage });
      const surfaces = initialSurfaces(),
        png = await imageData(asset.blob);
      surfaces.faces.left.art = surfaces.faces.right.art = png;
      const cabinet = { ...(await newCabinet(true, design)), schemaVersion: 3 as const, surfaces };
      const project: ArtProject = { version: 1, design, cabinet, artwork: emptyArtwork() };
      const bank = new ArtSources();
      const legacy = await bank.legacy(design, cabinet);
      const zip = await archive.buildArtArchive(project, [], bank);
      const entries = archive.readArtZip(new Uint8Array(await zip.arrayBuffer()));
      const restored = await archive.openArtArchive(
        zip,
        validateProject,
        references,
        new ArtSources(),
      );
      // A fixed mount or dock may pin another design. Even with no editable
      // layers its image must travel independently of the live Controller.
      const { createEnclosure } = (await import(
        new URL('/editor/enclosure-model.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-model.mjs');
      const { current } = (await import(
        new URL('/editor/enclosure-measurements.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/enclosure-measurements.mjs');
      const { newDock, newSlot, pinEnclosure } = (await import(
        new URL('/editor/dock-model.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/dock-model.mjs');
      const { mountSource } = (await import(
        new URL('/editor/mount-model.mjs', location.href).href
      )) as typeof import('../../.build/editor/editor/mount-model.mjs');
      const full = await normalizeImage(file);
      const other = normalizeDesign({
        ...design,
        panelImage: {
          ...panelImage,
          id: full.id,
          pixelWidth: full.pixelWidth,
          pixelHeight: full.pixelHeight,
        },
      });
      const enclosure = async (d: typeof design, fixed: boolean) =>
        current(
          await createEnclosure(
            {
              id: 'case',
              label: 'Case',
              datumLabel: 'Rear',
              accessStrategy: 'unknown',
              pose: null,
              mountingMode: fixed ? 'cabinet-mounted' : 'dockable',
              body: fixed
                ? { kind: 'cabinet-provided' }
                : {
                    kind: 'rectangular',
                    width: 18,
                    depth: 12,
                    rearTop: 4,
                    frontTop: 4,
                    wallThickness: null,
                    baseThickness: null,
                    usableInterior: null,
                  },
            },
            d,
          ),
        );
      const dock = newDock();
      for (const d of [design, other]) {
        const pinned = await pinEnclosure(await enclosure(d, false));
        dock.sources.push(pinned);
        dock.slots.push(newSlot('Case ' + dock.sources.length, pinned.digest));
      }
      const mounted = [];
      for (const source of [await enclosure(other, true), dock]) {
        const mount = await mountSource(source, cabinet.shell);
        const linked = { ...project, cabinet: { ...cabinet, mount } };
        const refs = await bank.legacy(design, linked.cabinet);
        const ref = refs.find((r) => r.ref.id === full.id)?.ref;
        if (!ref) throw Error('Mounted panel is missing.');
        if (!bank.has(ref)) await bank.relink(ref, file);
        const portable = await archive.buildArtArchive(linked, [], bank);
        const dest = new ArtSources();
        await archive.openArtArchive(portable, validateProject, references, dest);
        mounted.push(dest.has(ref));
      }
      const onlyController = { version: 1 as const, design, artwork: emptyArtwork() };
      await archive.saveArtDraft(onlyController, [], bank, 0);
      const db = await openArtDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('originals', 'readwrite');
        tx.objectStore('originals').delete(id);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(Error('Could not simulate lost original'));
      });
      db.close();
      const recovered = new ArtSources();
      const saved = await archive.loadArtDraft(validateProject, references, recovered);
      const ref: ArtSource | undefined = saved.missing[0];
      if (!ref) throw Error('Missing original not identified');
      const wrong = await recovered.relink(ref, file).then(
        () => false,
        () => true,
      );
      await recovered.relink(ref, asset.blob);
      // A missing legacy embedded cabinet PNG must stay blocked on draft load
      // instead of clearing finish.art to null and dropping the face link.
      await archive.saveArtDraft(project, [], bank, 1);
      const legacyRef = legacy.find((r) => r.face === 'left')?.ref;
      if (!legacyRef) throw Error('Legacy embedded cabinet reference missing');
      const db2 = await openArtDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db2.transaction('originals', 'readwrite');
        tx.objectStore('originals').delete(legacyRef.id);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(Error('Could not simulate lost embedded PNG'));
      });
      db2.close();
      const blockedLegacy = await archive
        .loadArtDraft(validateProject, references, new ArtSources())
        .then(
          () => false,
          (err: unknown) => err instanceof Error && err.message.includes('Missing '),
        );
      return {
        mounted,
        faces: legacy.map((r) => r.face),
        entries: entries.size,
        embedded: new TextDecoder().decode(entries.get('project.json')).includes('base64'),
        same:
          restored.cabinet?.surfaces?.faces.left.art === png &&
          restored.cabinet.surfaces.faces.right.art === png,
        wrong,
        relinked: recovered.has(ref),
        blockedLegacy,
      };
    });
    assert.deepEqual(result, {
      mounted: [true, true],
      faces: ['controller', 'snapshot', 'left', 'right'],
      entries: 3,
      embedded: false,
      same: true,
      wrong: true,
      relinked: true,
      blockedLegacy: true,
    });
  } finally {
    await browser.close();
    server.close();
  }
});
