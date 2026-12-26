import { crc32, zipLimits } from './archive.mjs';
import { normalizeDesign, designFileStem } from '../model.mjs';
import type { Design } from '../model.mjs';
import { verifyImage, storeImage } from './image-assets.mjs';
const decoder = new TextDecoder('utf-8', { fatal: true });
export function readStoredArchive(
  bytes: Uint8Array,
  kind: keyof typeof zipLimits = 'design',
): Map<string, Uint8Array> {
  const limit = zipLimits[kind];
  const fail = (): never => {
    throw Error('Invalid or unsupported project ZIP. Use an Arcade Builders stored archive.');
  };
  if (bytes.length < 22 || bytes.length > limit.bytes) return fail();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    end = bytes.length - 22;
  const u16 = (i: number) => view.getUint16(i, true),
    u32 = (i: number) => view.getUint32(i, true);
  if (u32(end) !== 0x06054b50 || u16(end + 4) || u16(end + 6) || u16(end + 20)) return fail();
  const count = u16(end + 10),
    start = u32(end + 16);
  if (!count || count > limit.entries || u16(end + 8) !== count || start + u32(end + 12) !== end)
    return fail();
  let cursor = start,
    local = 0;
  const entries = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    if (
      cursor + 46 > end ||
      u32(cursor) !== 0x02014b50 ||
      u16(cursor + 8) !== 0x800 ||
      u16(cursor + 10) ||
      u16(cursor + 30) ||
      u16(cursor + 32) ||
      u16(cursor + 34)
    )
      return fail();
    const crc = u32(cursor + 16),
      size = u32(cursor + 24),
      nameLength = u16(cursor + 28);
    if (
      u32(cursor + 20) !== size ||
      u32(cursor + 42) !== local ||
      nameLength < 1 ||
      nameLength > 120 ||
      cursor + 46 + nameLength > end ||
      local + 30 + nameLength > start
    )
      return fail();
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    if (!/^[a-z0-9][a-z0-9.-]{0,119}$/.test(name) || name.includes('..') || entries.has(name))
      return fail();
    if (
      u32(local) !== 0x04034b50 ||
      u16(local + 6) !== 0x800 ||
      u16(local + 8) ||
      u32(local + 14) !== crc ||
      u32(local + 18) !== size ||
      u32(local + 22) !== size ||
      u16(local + 26) !== nameLength ||
      u16(local + 28)
    )
      return fail();
    if (decoder.decode(bytes.subarray(local + 30, local + 30 + nameLength)) !== name) return fail();
    const from = local + 30 + nameLength,
      to = from + size;
    if (to > start) return fail();
    const data = bytes.subarray(from, to);
    if (crc32(data) !== crc) return fail();
    entries.set(name, data);
    local = to;
    cursor += 46 + nameLength;
  }
  if (local !== start || cursor !== end) return fail();
  return entries;
}
function object(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    throw Error('Invalid archive manifest.');
  return raw as Record<string, unknown>;
}
export async function openProjectArchive(file: Blob): Promise<Design> {
  if (file.size > zipLimits.design.bytes) throw Error('Project ZIP exceeds 64 MiB.');
  const { design, asset } = await readDesignArchive(
    readStoredArchive(new Uint8Array(await file.arrayBuffer())),
  );
  if (asset) await storeImage(asset);
  return design;
}
// The Artwork importer stages a complete legacy project before writing anything.
export async function readDesignArchive(entries: Map<string, Uint8Array>) {
  const manifestBytes = entries.get('manifest.json');
  if (!manifestBytes || manifestBytes.length > 65536)
    throw Error('Missing or oversized archive manifest.');
  const manifest = object(JSON.parse(decoder.decode(manifestBytes)) as unknown);
  if (manifest['archiveVersion'] !== 1 && manifest['archiveVersion'] !== 2)
    throw Error('Unsupported archive version.');
  const jsonNames = Array.from(entries.keys()).filter(
    (n) => n.endsWith('.json') && n !== 'manifest.json',
  );
  const jsonName = jsonNames[0];
  if (jsonNames.length !== 1 || !jsonName) throw Error('Expected one editable design in archive.');
  const json = entries.get(jsonName);
  if (!json || json.length > 1024 * 1024) throw Error('Missing or oversized design JSON.');
  const design = normalizeDesign(JSON.parse(decoder.decode(json)) as unknown);
  if (jsonName !== designFileStem(design) + '.json' || manifest['designVersion'] !== design.version)
    throw Error('Archive design identity mismatch.');
  if (!Array.isArray(manifest['files'])) throw Error('Invalid archive file list.');
  const listed = new Set<string>();
  const files: unknown[] = manifest['files'];
  for (const raw of files) {
    const entry = object(raw),
      name = entry['name'];
    if (
      typeof name !== 'string' ||
      name === 'manifest.json' ||
      !entries.has(name) ||
      listed.has(name) ||
      typeof entry['role'] !== 'string'
    )
      throw Error('Archive file list mismatch.');
    listed.add(name);
  }
  if (listed.size !== entries.size - 1) throw Error('Archive contains unlisted files.');
  if (design.panelImage) {
    const ref = design.panelImage;
    if (manifest['archiveVersion'] !== 2 || manifest['designFile'] !== jsonName)
      throw Error('Image artwork requires a complete version-two project archive.');
    const metadata = object(manifest['artworkAsset']),
      name = 'image-' + ref.id + '.png';
    if (
      metadata['name'] !== name ||
      metadata['id'] !== ref.id ||
      metadata['pixelWidth'] !== ref.pixelWidth ||
      metadata['pixelHeight'] !== ref.pixelHeight
    )
      throw Error('Image manifest identity mismatch.');
    const data = entries.get(name);
    if (!data) throw Error('Image missing from project ZIP.');
    const asset = await verifyImage(
      ref,
      new Blob([new Uint8Array(data)], { type: 'image/png' }),
      true,
    );
    return { design, asset };
  } else if (manifest['artworkAsset'] !== undefined)
    throw Error('Unexpected image asset manifest.');
  return { design, asset: undefined };
}
