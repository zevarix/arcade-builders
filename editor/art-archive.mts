import { storeZip, zipLimits, type ZipEntry } from './archive.mjs';
import { readDesignArchive, readStoredArchive } from './archive-import.mjs';
import { ART_LIMIT, faces, isFace, type Face } from './surface-model.mjs';
import { buildIndex } from './build-transfer.mjs';
import { canonicalJson, readEnclosureJson } from './enclosure-model.mjs';
import { storeImages, verifyImage, type ImageAsset } from './image-assets.mjs';
import {
  ArtSources,
  artLimits,
  distinctSources,
  openArtDatabase,
  panelImages,
  panelSource,
  readOriginal,
  validateArtSource,
  type ArtSource,
} from './art-sources.mjs';
import { migrateArtworkLayout } from './art-masks.mjs';
import { validateProject, type ArtProject } from './art-model.mjs';
import type { Design } from '../model.mjs';

const utf8 = new TextEncoder(),
  decoder = new TextDecoder('utf-8', { fatal: true });
const maxProject = 4 * 1024 * 1024;
type Validate = (raw: unknown) => ArtProject | Promise<ArtProject>;
type References = (project: ArtProject) => readonly ArtSource[];
interface Entry {
  ref: ArtSource;
  size: number;
}
interface Manifest {
  archiveVersion: 3;
  projectFile: 'project.json';
  sources: Entry[];
  embedded: Partial<Record<Face, string>>;
}
interface DocumentRecord {
  manifest: Manifest;
  json: string;
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function sourceName(ref: ArtSource) {
  return 'source-' + ref.id + '.' + ref.type.slice(6);
}
function parseManifest(raw: unknown): Manifest {
  if (
    !record(raw) ||
    raw['archiveVersion'] !== 3 ||
    raw['projectFile'] !== 'project.json' ||
    !Array.isArray(raw['sources']) ||
    raw['sources'].length > artLimits.count ||
    !record(raw['embedded'])
  )
    throw Error('Invalid Artwork archive manifest.');
  const embedded: Manifest['embedded'] = {};
  for (const [face, id] of Object.entries(raw['embedded'])) {
    if (!isFace(face) || typeof id !== 'string' || !/^[0-9a-f]{64}$/.test(id))
      throw Error('Invalid embedded cabinet image reference.');
    embedded[face] = id;
  }
  const sources: Entry[] = [];
  let total = 0;
  for (const row of raw['sources'] as unknown[]) {
    if (!record(row)) throw Error('Invalid source entry.');
    const ref = validateArtSource(row['ref']),
      size = row['size'];
    if (
      typeof size !== 'number' ||
      !Number.isInteger(size) ||
      size < 1 ||
      size > artLimits.source ||
      sources.some((e) => e.ref.id === ref.id)
    )
      throw Error('Invalid size or duplicate entry for ' + ref.name + '.');
    total += size;
    sources.push({ ref, size });
  }
  if (total > artLimits.originals)
    throw Error('Artwork originals exceed 96 MiB. Open a smaller project ZIP.');
  // Charge the expanded bytes for every face, even when the ZIP stores
  // one shared original. Check before materializing any legacy data URLs.
  let expanded = 0;
  for (const id of Object.values(embedded)) {
    const source = sources.find((row) => row.ref.id === id);
    if (
      source?.ref.type !== 'image/png' ||
      Math.max(source.ref.pixelWidth, source.ref.pixelHeight) > 1024
    )
      throw Error('Invalid embedded cabinet artwork.');
    expanded += 'data:image/png;base64,'.length + 4 * Math.ceil(source.size / 3);
    if (expanded > ART_LIMIT) throw Error('Embedded cabinet artwork exceeds 16 MiB.');
  }
  return { archiveVersion: 3, projectFile: 'project.json', embedded, sources };
}
function checkedJson(json: string) {
  if (json.length > maxProject || utf8.encode(json).length > maxProject)
    throw Error(
      'Project data exceeds 4 MiB excluding artwork originals. Reduce the design or layer count.',
    );
  return json;
}
async function pack(project: ArtProject, refs: readonly ArtSource[], bank: ArtSources) {
  const snapshot = structuredClone(project);
  const embedded: Manifest['embedded'] = {};
  const legacy = await bank.legacy(snapshot.design, snapshot.cabinet);
  for (const { face, ref } of legacy) {
    if (!isFace(face) || !snapshot.cabinet?.surfaces) continue;
    // Retain v3+ cabinet data URLs on the model boundary, once per SHA in the ZIP.
    embedded[face] = ref.id;
    snapshot.cabinet.surfaces.faces[face].art = null;
  }
  const rows = distinctSources([...refs, ...legacy.map((row) => row.ref)]);
  const sources = rows.map((ref) => ({ ref, size: bank.blob(ref).size }));
  const manifest: Manifest = { archiveVersion: 3, projectFile: 'project.json', embedded, sources };
  const json = checkedJson(JSON.stringify(snapshot));
  return { manifest, json };
}
async function unpack(
  entry: DocumentRecord,
  validate: Validate,
  references: References,
  bank: ArtSources,
  panelAssets: ImageAsset[],
) {
  const { manifest, json } = entry;
  const raw = readEnclosureJson(json, maxProject);
  const cabinet = record(raw) && raw['cabinet'],
    surfaces = record(cabinet) && cabinet['surfaces'],
    finishes = record(surfaces) && surfaces['faces'];
  const legacy: ArtSource[] = [];
  for (const face of faces) {
    const finish = record(finishes) && finishes[face];
    if (record(finish) && finish['art'] !== null)
      throw Error('Artwork project images must be separate originals.');
    const id = manifest.embedded[face];
    if (!id) continue;
    const ref = manifest.sources.find((row) => row.ref.id === id)?.ref;
    if (!ref || !record(finish)) throw Error('Invalid embedded artwork for ' + face + '.');
    finish['art'] = await bank.original(ref);
    legacy.push(ref);
  }
  const project = await validate(raw);
  const panels = panelImages(project.design, project.cabinet).map((row) => row.panel);
  const expected = distinctSources([...references(project), ...panels.map(panelSource), ...legacy]);
  const actual = manifest.sources.map((row) => row.ref);
  if (
    expected.length !== actual.length ||
    distinctSources([...actual, ...expected]).length !== actual.length
  )
    throw Error('Artwork source list does not match the project. Use a complete project ZIP.');
  // Old controller images must pass the stricter normalized PNG rules before
  // being made available to the existing panel renderer on a fresh device.

  for (const panel of panels) {
    const ref = panelSource(panel);
    if (bank.has(ref) && !panelAssets.some((a) => a.id === ref.id))
      panelAssets.push(await verifyImage(panel, bank.blob(ref), true));
  }

  return project;
}

export function storeArtZip(entries: readonly ZipEntry[]) {
  return storeZip(entries, 'print');
}
export function readArtZip(bytes: Uint8Array) {
  return readStoredArchive(bytes, 'print');
}

export async function buildArtArchive(
  project: ArtProject,
  refs: readonly ArtSource[],
  sources: ArtSources,
) {
  const normalized = await validateProject(project);
  const { manifest, json } = await pack(normalized, refs, sources);
  const header = { ...manifest, archiveVersion: 4, build: await buildIndex(normalized, json) };
  const bytes = utf8.encode(JSON.stringify(header));
  if (bytes.length > 65536)
    throw Error('Build manifest exceeds 64 KiB. Reduce the number of sources.');
  const files: ZipEntry[] = [
    { name: 'manifest.json', data: bytes },
    { name: manifest.projectFile, data: utf8.encode(json) },
  ];
  for (const { ref } of manifest.sources)
    files.push({
      name: sourceName(ref),
      data: new Uint8Array(await sources.blob(ref).arrayBuffer()),
    });
  return storeZip(files, 'artwork');
}

// Preparation has no write effects. Keep verified images in memory until preview
// acceptance. The legacy import API commits only after the same full validation.
export async function stageArtArchive(
  file: Blob,
  validate: Validate,
  references: References,
  fromController?: (design: Design) => ArtProject,
) {
  if (file.size > zipLimits.artwork.bytes)
    throw Error('Choose an Artwork project ZIP up to 128 MiB.');
  const files = readStoredArchive(new Uint8Array(await file.arrayBuffer()), 'artwork');
  const header = files.get('manifest.json');
  if (!header || header.length > 65536) throw Error('Missing or oversized archive manifest.');
  const raw = readEnclosureJson(decoder.decode(header), 65536);
  const staged = new ArtSources();
  const assets: ImageAsset[] = [];
  if (record(raw) && (raw['archiveVersion'] === 1 || raw['archiveVersion'] === 2)) {
    if (!fromController || file.size > zipLimits.design.bytes)
      throw Error('Use File → Open design in Controller for this archive.');
    const { design, asset } = await readDesignArchive(files);
    const project = await validate(fromController(design));
    if (asset && design.panelImage) {
      await staged.relink(panelSource(design.panelImage), asset.blob);
      assets.push(asset);
    }
    return { project, sources: staged, assets, version: raw['archiveVersion'] };
  }
  const current = record(raw) && raw['archiveVersion'] === 4;
  if (!current && record(raw) && Object.hasOwn(raw, 'build'))
    throw Error('Invalid build manifest version.');
  const manifest = parseManifest(current ? { ...raw, archiveVersion: 3 } : raw);
  const data = files.get(manifest.projectFile);
  if (!data || data.length > maxProject || files.size !== manifest.sources.length + 2)
    throw Error('Missing project, oversized project or unexpected artwork files.');
  const json = decoder.decode(data);
  for (const { ref, size } of manifest.sources) {
    const bytes = files.get(sourceName(ref));
    if (bytes?.byteLength !== size)
      throw Error('Missing or incomplete ' + ref.name + '. Use an intact project ZIP.');
    await staged.relink(ref, new Blob([new Uint8Array(bytes)], { type: ref.type }));
  }
  const project = await unpack({ manifest, json }, validate, references, staged, assets);
  if (current) {
    const expected = { ...manifest, archiveVersion: 4, build: await buildIndex(project, json) };
    if (canonicalJson(raw, 65536) !== canonicalJson(expected, 65536))
      throw Error(
        'Project data or component revisions do not match the manifest. Open an intact backup.',
      );
  }
  return {
    project: migrateArtworkLayout(project),
    sources: staged,
    assets,
    version: current ? 4 : 3,
  };
}

export async function openArtArchive(
  file: Blob,
  validate: Validate,
  references: References,
  sources: ArtSources,
  fromController?: (design: Design) => ArtProject,
) {
  const preview = await stageArtArchive(file, validate, references, fromController);
  await storeImages(preview.assets);
  sources.adopt(preview.sources);
  return preview.project;
}

// A single readwrite transaction replaces the active revision, retains its
// predecessor and releases only originals no longer used by either revision.
interface Draft {
  generation: number;
  current: DocumentRecord;
  previous?: DocumentRecord;
}
const DRAFTS = 'drafts',
  ORIG = 'originals',
  BACKUP = ' Open a backup ZIP.';
function parseRecord(value: unknown): DocumentRecord {
  if (!record(value) || typeof value['json'] !== 'string')
    throw Error('Invalid saved artwork.' + BACKUP);
  return { json: checkedJson(value['json']), manifest: parseManifest(value['manifest']) };
}
function parseDraft(raw: unknown): Draft | undefined {
  if (raw === undefined) return undefined;
  if (
    !record(raw) ||
    typeof raw['generation'] !== 'number' ||
    !Number.isSafeInteger(raw['generation']) ||
    raw['generation'] < 1
  )
    throw Error('Invalid saved revision.' + BACKUP);
  return {
    generation: raw['generation'],
    current: parseRecord(raw['current']),
    ...(raw['previous'] === undefined ? {} : { previous: parseRecord(raw['previous']) }),
  };
}
function info(draft: Draft | undefined) {
  return { generation: draft?.generation ?? 0, previous: !!draft?.previous };
}
async function transaction<T>(
  mode: IDBTransactionMode,
  run: (draft: Draft | undefined, tx: IDBTransaction) => T,
) {
  const db = await openArtDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction([DRAFTS, ORIG], mode);
      let result: T;
      let error: unknown;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () =>
        reject(
          error instanceof Error && !(error instanceof DOMException)
            ? error
            : Error(
                'Artwork storage or quota failure. The saved project is unchanged. Download a ZIP.',
              ),
        );
      const request: IDBRequest<unknown> = tx.objectStore(DRAFTS).get('studio');
      request.onsuccess = () => {
        try {
          result = run(parseDraft(request.result), tx);
        } catch (e) {
          error = e;
          tx.abort();
        }
      };
    });
  } finally {
    db.close();
  }
}
export function artDraftInfo() {
  return transaction('readonly', info);
}

export async function saveArtDraft(
  project: ArtProject,
  refs: readonly ArtSource[],
  sources: ArtSources,
  expected: number,
) {
  const current = await pack(project, refs, sources);
  // Copy the immutable originals before beginning the transaction. Blob writes
  // can fail in private WebKit sessions; binary buffers work there too.
  const data = new Map<string, ArrayBuffer>();
  for (const { ref } of current.manifest.sources)
    data.set(ref.id, await sources.blob(ref).arrayBuffer());
  return transaction('readwrite', (old, tx) => {
    if ((old?.generation ?? 0) !== expected)
      throw Error('Artwork changed in another tab. Export this project or reopen the latest save.');
    const next: Draft = {
      generation: expected + 1,
      current,
      ...(old ? { previous: old.current } : {}),
    };
    const sizes = new Map<string, number>();
    for (const document of [next.previous, current]) {
      for (const { ref, size } of document?.manifest.sources ?? []) sizes.set(ref.id, size);
    }
    const total = [...sizes.values()].reduce(
      (sum, value) => sum + value,
      utf8.encode(JSON.stringify(next)).length,
    );
    if (total > artLimits.storage)
      throw Error(
        'Artwork and its previous revision exceed local storage. Export this project as a ZIP.',
      );
    const originals = tx.objectStore(ORIG);
    for (const { ref } of old?.previous?.manifest.sources ?? [])
      if (!sizes.has(ref.id)) originals.delete(ref.id);
    for (const [id, bytes] of data) originals.put(bytes, id);
    tx.objectStore(DRAFTS).put(next, 'studio');
    return info(next);
  });
}

export async function loadArtDraft(
  validate: Validate,
  references: References,
  sources: ArtSources,
  previous = false,
  deferImages = false,
) {
  const { entry, bytes, state } = await transaction('readonly', (draft, tx) => {
    const entry = previous ? draft?.previous : draft?.current;
    if (!entry) throw Error('No saved Artwork project for this revision.');
    const store = tx.objectStore(ORIG);
    const bytes = entry.manifest.sources.map(({ ref }) =>
      readOriginal(store, ref.id).catch(() => undefined),
    );
    return { entry, bytes, state: info(draft) };
  });
  const staged = new ArtSources(),
    missing: ArtSource[] = [];
  for (const [i, { ref, size }] of entry.manifest.sources.entries()) {
    const raw = await bytes[i];
    if (raw?.byteLength === size) {
      try {
        await staged.relink(ref, new Blob([raw], { type: ref.type }));
        continue;
      } catch {
        // A missing or damaged original never removes the layer or transform.
      }
    }
    missing.push(ref);
  }
  const assets: ImageAsset[] = [];
  const project = migrateArtworkLayout(await unpack(entry, validate, references, staged, assets));
  if (!deferImages) await storeImages(assets);
  sources.adopt(staged);
  return { project, missing, assets, ...state };
}

export async function removeArtOriginal(id: string): Promise<boolean> {
  return transaction('readwrite', (draft, tx) => {
    const retained = [draft?.current, draft?.previous].some((doc) =>
      doc?.manifest.sources.some((row) => row.ref.id === id),
    );
    if (retained) return false;
    tx.objectStore(ORIG).delete(id);
    return true;
  });
}
