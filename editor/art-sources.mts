import type { Design, PanelImage } from '../model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { faces, names } from './surface-model.mjs';
import {
  imageData,
  imageHeader,
  MAX_ORIGINAL,
  normalizeImage,
  readImage,
  storeImage,
  validPrintSize,
  verifyImage,
} from './image-assets.mjs';

// This is all that belongs in an editable layer, revision or undo entry.
// One byte identity can have many placements, names and independent crops.
export interface ArtSource {
  id: string;
  name: string;
  pixelWidth: number;
  pixelHeight: number;
  type: 'image/png' | 'image/jpeg' | 'image/webp';
}
const MiB = 1024 * 1024;
export const artLimits = {
  count: 24,
  originals: 96 * MiB,
  previews: 32 * MiB,
  previewSide: 768,
  source: MAX_ORIGINAL,
  storage: 256 * MiB,
} as const;
const unsafe = /[\p{Cc}\p{Cf}\\/]/gu;
function fileName(value: string) {
  return Array.from(value.replace(unsafe, ' ').trim()).slice(0, 120).join('').trim() || 'Artwork';
}
export function validateArtSource(raw: unknown): ArtSource {
  if (
    typeof raw !== 'object' ||
    !raw ||
    Array.isArray(raw) ||
    Object.keys(raw).length !== 5 ||
    !(
      'id' in raw &&
      'type' in raw &&
      'name' in raw &&
      'pixelWidth' in raw &&
      'pixelHeight' in raw
    ) ||
    typeof raw.id !== 'string' ||
    !/^[0-9a-f]{64}$/.test(raw.id) ||
    typeof raw.name !== 'string' ||
    raw.name.length > 240 ||
    fileName(raw.name) !== raw.name ||
    (raw.type !== 'image/png' && raw.type !== 'image/jpeg' && raw.type !== 'image/webp') ||
    typeof raw.pixelWidth !== 'number' ||
    typeof raw.pixelHeight !== 'number' ||
    !validPrintSize(raw.pixelWidth, raw.pixelHeight)
  )
    throw Error('Invalid artwork source identity or dimensions.');
  return {
    id: raw.id,
    type: raw.type,
    name: raw.name,
    pixelWidth: raw.pixelWidth,
    pixelHeight: raw.pixelHeight,
  };
}
function same(a: ArtSource, b: ArtSource) {
  return (
    a.id === b.id &&
    a.type === b.type &&
    a.pixelWidth === b.pixelWidth &&
    a.pixelHeight === b.pixelHeight
  );
}
export function distinctSources(refs: readonly ArtSource[]) {
  const seen = new Map<string, ArtSource>();
  for (const value of refs) {
    const ref = validateArtSource(value);
    const existing = seen.get(ref.id);
    if (existing && !same(existing, ref))
      throw Error('Inconsistent dimensions or file type for ' + ref.name + '.');
    seen.set(ref.id, ref);
  }
  if (seen.size > artLimits.count)
    throw Error('Keep at most 24 distinct artwork originals in a project.');
  return [...seen.values()];
}
// A mounted deck can reference a different design from both the current
// controller and the cabinet snapshot. Docks pin their own distinct designs.
export function panelImages(design: Design, cabinet?: Cabinet) {
  const rows: { face: string; panel: PanelImage }[] = [];
  function add(face: string, panel?: PanelImage) {
    if (panel) rows.push({ face, panel });
  }
  add('controller', design.panelImage);
  add('snapshot', cabinet?.source?.design.panelImage);
  const mount = cabinet?.mount?.source;
  if (mount?.kind === 'arcade-builders-dock') {
    for (const source of mount.sources)
      add('dock-' + source.digest, source.enclosure.source.design.panelImage);
  } else add('mount', mount?.source.design.panelImage);
  return rows;
}
export function panelSource(panel: PanelImage): ArtSource {
  const { id, pixelWidth, pixelHeight } = panel;
  return {
    id,
    pixelWidth,
    pixelHeight,
    name: 'Controller image ' + id.slice(0, 8) + '.png',
    type: 'image/png',
  };
}
export function embeddedPng(data: string) {
  const body = atob(data.slice('data:image/png;base64,'.length));
  return new Blob([Uint8Array.from(body, (c) => c.charCodeAt(0))], { type: 'image/png' });
}
export async function originalId(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// A single queue bounds transient decoding, including multiselect and drop.
// The preview is disposable. The original bytes are retained without conversion.
let ready = Promise.resolve();
function sequential<T>(read: () => Promise<T>) {
  const result = ready.then(read);
  ready = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
async function renderPreview(original: Blob, width: number, height: number) {
  const bitmap = await createImageBitmap(original);
  try {
    // JPEG EXIF orientation may exchange the two axes.
    const w = bitmap.width,
      h = bitmap.height;
    if (!((w === width && h === height) || (w === height && h === width)))
      throw Error('Decoded dimensions differ from the image header.');
    const ratio = Math.min(1, artLimits.previewSide / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * ratio));
    canvas.height = Math.max(1, Math.round(h * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw Error('Image preview is unavailable.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const preview = canvas.toDataURL('image/png');
    if (!preview.startsWith('data:image/png;base64,'))
      throw Error('Could not create an image preview.');
    return { pixelWidth: w, pixelHeight: h, preview };
  } finally {
    bitmap.close();
  }
}

interface Asset {
  ref: ArtSource;
  original: Blob;
  preview: string;
}

const NO_DB = 'Artwork storage is unavailable. Download a project ZIP instead.';
const RELEASE = ' Save a ZIP and reopen it to release unused sources.';
const DIFF = 'The saved image dimensions or type differ.';

export function openArtDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open('arcade-builders-artwork', 1);
    } catch (error) {
      reject(Error(NO_DB, { cause: error }));
      return;
    }
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore('drafts');
      request.result.createObjectStore('originals');
    };
    request.onerror = () => reject(Error(NO_DB));
    request.onblocked = () => {
      blocked = true;
      reject(Error('Close other tabs to unlock Artwork storage or download a project ZIP.'));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) db.close();
      else {
        db.onversionchange = () => db.close();
        resolve(db);
      }
    };
  });
}
export function readOriginal(store: IDBObjectStore, id: string) {
  return new Promise<ArrayBuffer | undefined>((resolve, reject) => {
    const request: IDBRequest<unknown> = store.get(id);
    request.onsuccess = () =>
      resolve(request.result instanceof ArrayBuffer ? request.result : undefined);
    request.onerror = () =>
      reject(Error('Cannot read a saved artwork source. Relink the exact original.'));
  });
}

export class ArtSources {
  private assets = new Map<string, Asset>();
  private panels = new Map<string, PanelImage>();
  private forgotten = new Set<string>();
  private get(ref: ArtSource) {
    const asset = this.assets.get(ref.id);
    return asset && same(asset.ref, ref) ? asset : undefined;
  }
  has(ref: ArtSource) {
    return !!this.get(ref);
  }
  preview(ref: ArtSource) {
    return this.get(ref)?.preview;
  }
  blob(ref: ArtSource) {
    const asset = this.get(ref);
    if (!asset)
      throw Error(
        'Missing ' + ref.name + '. Relink the exact original or open a complete project ZIP.',
      );
    return asset.original;
  }
  async original(ref: ArtSource) {
    return imageData(this.blob(ref));
  }
  forget(ref: ArtSource) {
    this.assets.delete(ref.id);
    this.forgotten.add(ref.id);
  }
  // Publish a staged import only when every source and all geometry validated.
  adopt(staged: ArtSources, refs?: readonly ArtSource[]) {
    if (refs) {
      this.assets.clear();
      this.panels.clear();
      this.forgotten.clear();
      for (const ref of distinctSources(refs)) {
        const asset = staged.get(ref);
        if (asset) this.assets.set(ref.id, asset);
        if (staged.forgotten.has(ref.id)) this.forgotten.add(ref.id);
      }
      return;
    }
    this.assets = new Map(staged.assets);
    this.panels = new Map(staged.panels);
    this.forgotten = new Set(staged.forgotten);
  }
  private ingest(file: Blob, name: string, expected?: ArtSource) {
    return sequential(async () => {
      try {
        if (!file.size || file.size > artLimits.source)
          throw Error('Choose a nonempty still image up to 32 MiB.');
        const bytes = await file.arrayBuffer();
        const header = imageHeader(new Uint8Array(bytes), false, true);
        const id = await originalId(bytes);
        if (expected && id !== expected.id)
          throw Error('Choose the exact original file or use Replace for a different image.');
        const found = this.assets.get(id);
        if (found) {
          if (expected && !same(found.ref, expected)) throw Error(DIFF);
          this.forgotten.delete(id);
          return found.ref;
        }
        const entries = [...this.assets.values()];
        if (
          entries.length >= artLimits.count ||
          entries.reduce((n, a) => n + a.original.size, file.size) > artLimits.originals
        )
          throw Error('The working set allows 24 originals and 96 MiB.' + RELEASE);
        // Snapshot File bytes now. A file on disk can change after selection.
        const original = new Blob([bytes], { type: header.type });
        const { pixelWidth, pixelHeight, preview } = await renderPreview(
          original,
          header.width,
          header.height,
        );
        const ref = { id, type: header.type, pixelWidth, pixelHeight, name };
        if (expected && !same(ref, expected)) throw Error(DIFF);
        if (entries.reduce((n, a) => n + a.preview.length, preview.length) > artLimits.previews)
          throw Error('The preview cache would exceed 32 MiB.' + RELEASE);
        const source = Object.freeze(ref);
        this.assets.set(id, { ref: source, original, preview });
        this.forgotten.delete(id);
        return source;
      } catch (error) {
        throw Error(
          name +
            ' — ' +
            (error instanceof Error ? error.message : 'Image could not be decoded.') +
            ' No existing image was replaced.',
          { cause: error },
        );
      }
    });
  }
  add(file: Blob, name?: string) {
    return this.ingest(file, fileName(name ?? (file instanceof File ? file.name : 'Artwork')));
  }
  async relink(ref: ArtSource, file: Blob) {
    const expected = validateArtSource(ref);
    const panel = this.panels.get(expected.id);
    // Older Controller projects kept the canvas-normalized PNG. As in
    // Controller, accept the selected file only if it reproduces that exact ID.
    if (
      panel &&
      file.size <= artLimits.source &&
      (await originalId(await file.arrayBuffer())) !== panel.id
    )
      file = (await normalizeImage(file)).blob;
    await this.ingest(file, expected.name, expected);
    if (panel) await storeImage(await verifyImage(panel, this.blob(expected), true));
  }
  async load(refs: readonly ArtSource[]) {
    const pending = distinctSources(refs).filter((ref) => !this.has(ref));
    if (!pending.length) return [];
    const loadable = pending.filter((ref) => !this.forgotten.has(ref.id));
    if (loadable.length) {
      const db = await openArtDatabase().catch(() => undefined);
      if (db) {
        try {
          for (const ref of loadable) {
            const store = db.transaction('originals').objectStore('originals');
            const bytes = await readOriginal(store, ref.id).catch(() => undefined);
            if (bytes) await this.ingest(new Blob([bytes]), ref.name, ref).catch(() => undefined);
          }
        } finally {
          db.close();
        }
      }
    }
    return pending.filter((ref) => !this.has(ref));
  }
  async legacy(design: Design, cabinet?: Cabinet) {
    const rows: { face: string; ref: ArtSource }[] = [];
    for (const { face, panel } of panelImages(design, cabinet)) {
      const ref = panelSource(panel);
      this.panels.set(panel.id, panel);
      if (!this.has(ref) && !this.forgotten.has(panel.id)) {
        const asset = await readImage(panel).catch(() => undefined);
        if (asset) await this.ingest(asset.blob, ref.name, ref);
      }
      rows.push({ face, ref });
    }
    for (const face of faces) {
      const data = cabinet?.surfaces?.faces[face].art;
      if (!data) continue;
      const blob = embeddedPng(data);
      const bytes = await blob.arrayBuffer();
      const id = await originalId(bytes);
      const label = fileName(names[face] + '.png');
      if (this.forgotten.has(id)) {
        const header = imageHeader(new Uint8Array(bytes), false, true);
        rows.push({
          face,
          ref: Object.freeze({
            id,
            type: header.type,
            pixelWidth: header.width,
            pixelHeight: header.height,
            name: label,
          }),
        });
      } else {
        rows.push({ face, ref: await this.add(blob, label) });
      }
    }
    return rows;
  }
}
