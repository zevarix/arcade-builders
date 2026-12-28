import { validImageDimensions } from '../model.mjs';
import type { PanelImage } from '../model.mjs';

const MAX_SOURCE = 12 * 1024 * 1024;
const MAX_PNG = 8 * 1024 * 1024;
const DB = 'arcade-planner-image-assets';
const STORE = 'png-v1';
export interface ImageAsset {
  id: string;
  pixelWidth: number;
  pixelHeight: number;
  blob: Blob;
}
interface Header {
  type: 'image/png' | 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
}
// The legacy controller normalizer still uses the smaller panel image limits.
// Print originals have a separate allowance and are decoded one at a time.
export const MAX_ORIGINAL = 32 * 1024 * 1024;
export function validPrintSize(width: number, height: number): boolean {
  return (
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0 &&
    width <= 32768 &&
    height <= 32768 &&
    width * height <= 48_000_000
  );
}
function bounded(print: boolean, type: Header['type'], width: number, height: number): Header {
  if (print && !validPrintSize(width, height))
    throw Error('Choose an image within 32,768 pixels per side and 48 million decoded pixels.');
  if (!print && !validImageDimensions(width, height))
    throw Error('Image exceeds 4096 pixels per side or 12 million decoded pixels.');
  return { type, width, height };
}
const normalizedChunks = [
  'IHDR',
  'IDAT',
  'IEND',
  'PLTE',
  'tRNS',
  'sRGB',
  'gAMA',
  'cHRM',
  'pHYs',
  'iCCP',
  'sBIT',
];
function ascii(bytes: Uint8Array, offset: number, size: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + size));
}
export function imageHeader(bytes: Uint8Array, normalized = false, print = false): Header {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fail = () => {
    throw Error('Unsupported or malformed still image. Choose PNG, JPEG or WebP.');
  };
  if (bytes.length < 12 || bytes.length > (print ? MAX_ORIGINAL : MAX_SOURCE)) return fail();
  if (view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    if (bytes.length < 33 || view.getUint32(8) !== 13 || ascii(bytes, 12, 4) !== 'IHDR')
      return fail();
    const header = bounded(print, 'image/png', view.getUint32(16), view.getUint32(20));
    let offset = 8,
      data = false;
    while (offset + 12 <= bytes.length) {
      const len = view.getUint32(offset),
        name = ascii(bytes, offset + 4, 4),
        end = offset + 12 + len;
      if (end > bytes.length || ['acTL', 'fcTL', 'fdAT'].includes(name)) return fail();
      if (normalized && !normalizedChunks.includes(name))
        throw Error('Stored PNG contains unsupported metadata.');
      if (name === 'IDAT') data = true;
      if (name === 'IEND') {
        if (len !== 0 || end !== bytes.length || !data) return fail();
        return header;
      }
      offset = end;
    }
    return fail();
  }
  if (normalized) return fail();
  if (view.getUint16(0) === 0xffd8) {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 255) return fail();
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === undefined || marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length)
        return fail();
      const len = view.getUint16(offset);
      if (len < 2 || offset + len > bytes.length) return fail();
      if (
        [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(
          marker,
        )
      ) {
        if (len < 8) return fail();
        return bounded(print, 'image/jpeg', view.getUint16(offset + 5), view.getUint16(offset + 3));
      }
      offset += len;
    }
    return fail();
  }
  if (
    ascii(bytes, 0, 4) === 'RIFF' &&
    ascii(bytes, 8, 4) === 'WEBP' &&
    view.getUint32(4, true) + 8 === bytes.length
  ) {
    let offset = 12,
      extended: Header | undefined,
      frame: Header | undefined;
    const u24 = (p: number) => view.getUint16(p, true) + view.getUint8(p + 2) * 65536;
    while (offset + 8 <= bytes.length) {
      const name = ascii(bytes, offset, 4),
        length = view.getUint32(offset + 4, true),
        p = offset + 8,
        end = p + length;
      if (end > bytes.length || ['ANIM', 'ANMF'].includes(name)) return fail();
      if (name === 'VP8X') {
        if (length !== 10 || extended || (view.getUint8(p) & 2) !== 0) return fail();
        extended = bounded(print, 'image/webp', u24(p + 4) + 1, u24(p + 7) + 1);
      } else if (name === 'VP8 ') {
        if (
          frame ||
          length < 10 ||
          (view.getUint8(p) & 1) !== 0 ||
          ascii(bytes, p + 3, 3) !== '\x9d\x01\x2a'
        )
          return fail();
        frame = bounded(
          print,
          'image/webp',
          view.getUint16(p + 6, true) & 0x3fff,
          view.getUint16(p + 8, true) & 0x3fff,
        );
      } else if (name === 'VP8L') {
        if (frame || length < 5 || view.getUint8(p) !== 0x2f) return fail();
        const bits = view.getUint32(p + 1, true);
        frame = bounded(print, 'image/webp', (bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
      }
      offset = end + (length % 2);
    }
    if (
      offset !== bytes.length ||
      !frame ||
      (extended && (extended.width !== frame.width || extended.height !== frame.height))
    )
      return fail();
    return frame;
  }
  return fail();
}
// Browser PNG encoders can emit ancillary metadata (e.g. Firefox deBG).
// Retain only image/color data from our own canvas rendition; never accept
// those extra chunks in a project asset. Retained bytes/CRCs stay unchanged.
function stripEncoderMetadata(bytes: Uint8Array<ArrayBuffer>): Blob {
  imageHeader(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts: BlobPart[] = [bytes.subarray(0, 8)];
  let offset = 8;
  while (offset < bytes.length) {
    const name = ascii(bytes, offset + 4, 4),
      end = offset + 12 + view.getUint32(offset);
    if (normalizedChunks.includes(name)) parts.push(bytes.subarray(offset, end));
    else if ((view.getUint8(offset + 4) & 32) === 0)
      throw Error('Unexpected critical PNG encoder chunk.');
    offset = end;
  }
  return new Blob(parts, { type: 'image/png' });
}
async function digest(blob: Blob): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function decoded(blob: Blob): Promise<ImageBitmap> {
  const bitmap = await createImageBitmap(blob);
  if (!validImageDimensions(bitmap.width, bitmap.height)) {
    bitmap.close();
    throw Error('Decoded image exceeds supported dimensions.');
  }
  return bitmap;
}
export async function normalizeImage(file: Blob, maxSide = 4096): Promise<ImageAsset> {
  if (file.size > MAX_SOURCE) throw Error('Image file exceeds 12 MiB.');
  const bytes = new Uint8Array(await file.arrayBuffer()),
    header = imageHeader(bytes);
  const bitmap = await decoded(new Blob([bytes], { type: header.type }));
  try {
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw Error('Image conversion is unavailable.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encoded = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error('Image conversion failed.'))),
        'image/png',
      ),
    );
    const blob = stripEncoderMetadata(new Uint8Array(await encoded.arrayBuffer()));
    if (blob.size > MAX_PNG)
      throw Error('Normalized image exceeds 8 MiB. Reduce image dimensions or complexity.');
    const h = imageHeader(new Uint8Array(await blob.arrayBuffer()), true);
    if (h.width !== canvas.width || h.height !== canvas.height)
      throw Error('Image conversion changed dimensions.');
    return { id: await digest(blob), pixelWidth: h.width, pixelHeight: h.height, blob };
  } finally {
    bitmap.close();
  }
}
export async function verifyImage(
  ref: PanelImage,
  blob: Blob,
  decode = false,
): Promise<ImageAsset> {
  if (blob.size > MAX_PNG) throw Error('Stored image exceeds 8 MiB.');
  const h = imageHeader(new Uint8Array(await blob.arrayBuffer()), true);
  if (h.width !== ref.pixelWidth || h.height !== ref.pixelHeight || (await digest(blob)) !== ref.id)
    throw Error(
      'Image does not match its saved identity. Choose Replace explicitly to use a different image.',
    );
  if (decode) {
    const bitmap = await decoded(blob);
    try {
      if (bitmap.width !== h.width || bitmap.height !== h.height)
        throw Error('Image dimensions do not match.');
    } finally {
      bitmap.close();
    }
  }
  return { id: ref.id, pixelWidth: h.width, pixelHeight: h.height, blob };
}
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(Error('Local image storage unavailable.'));
    request.onblocked = () => {
      blocked = true;
      reject(Error('Local image storage upgrade blocked. Close other tabs and retry.'));
    };
  });
}
function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = (event) => {
      const request = event.target instanceof IDBRequest ? event.target.error : undefined;
      const reason = request ?? tx.error;
      reject(
        Error(
          'Local image storage failed or quota was exceeded.' +
            (reason ? ' (' + reason.name + ': ' + reason.message + ')' : ''),
        ),
      );
    };
  });
}
let cached: { key: string; promise: Promise<string | undefined> } | undefined;
export function storeImage(asset: ImageAsset) {
  return storeImages([asset]);
}
// A portable build may contain different originals on every dock slot. Publish
// them together, only after the builder accepts the validated preview.
export async function storeImages(assets: readonly ImageAsset[]): Promise<void> {
  if (!assets.length) return;
  // Binary buffers avoid browser-specific IndexedDB Blob serialization
  // failures (notably ephemeral WebKit profiles). Do all async reads before
  // starting the write transaction, which may auto-close between tasks.
  const rows = await Promise.all(
    assets.map(async (a) => ({ id: a.id, bytes: await a.blob.arrayBuffer() })),
  );
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, 'readwrite'),
      done = transactionDone(tx);
    try {
      for (const row of rows) tx.objectStore(STORE).put(row.bytes, row.id);
    } catch (error) {
      tx.abort();
      await done.catch(() => undefined);
      throw error;
    }
    await done;
    cached = undefined;
  } finally {
    db.close();
  }
}
export async function readImage(ref: PanelImage): Promise<ImageAsset | undefined> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, 'readonly'),
      done = transactionDone(tx),
      request = tx.objectStore(STORE).get(ref.id);
    await done;
    const raw: unknown = request.result;
    if (raw === undefined) return undefined;
    const blob = raw instanceof ArrayBuffer ? new Blob([raw], { type: 'image/png' }) : raw;
    if (!(blob instanceof Blob)) throw Error('Stored image is invalid.');
    return await verifyImage(ref, blob);
  } finally {
    db.close();
  }
}
export function imageData(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(Error('Image encoding failed.'));
    reader.onerror = () => reject(Error('Image encoding failed.'));
    reader.readAsDataURL(blob);
  });
}
export function resolveImage(ref: PanelImage): Promise<string | undefined> {
  const key = ref.id + ':' + ref.pixelWidth + ':' + ref.pixelHeight;
  if (cached?.key === key) return cached.promise;
  const promise = readImage(ref).then((asset) => (asset ? imageData(asset.blob) : undefined));
  cached = { key, promise };
  void promise.then(
    (value) => {
      if (!value && cached?.promise === promise) cached = undefined;
    },
    () => {
      if (cached?.promise === promise) cached = undefined;
    },
  );
  return promise;
}
export async function requireImage(ref: PanelImage | undefined): Promise<string | undefined> {
  if (!ref) return undefined;
  const data = await resolveImage(ref);
  if (!data)
    throw Error(
      'Local artwork image missing. Relink or open a complete ZIP before exporting appearance.',
    );
  return data;
}
