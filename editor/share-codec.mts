import { normalizeDesign } from '../model.mjs';
import type { Design } from '../model.mjs';

// The transport version is independent of the design schema version.
export const MAX_SHARE_TOKEN = 8000;
const MAX_EXPANDED = 1024 * 1024;
async function readBounded(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => undefined);
        throw Error('Design exceeds the share-link size limit. Use Save JSON instead.');
      }
      chunks.push(result.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
export async function encodeShare(raw: unknown): Promise<string> {
  const design = normalizeDesign(raw);
  const json = new TextEncoder().encode(JSON.stringify(design));
  if (json.byteLength > MAX_EXPANDED) throw Error('Design is too large for a share link.');
  if (typeof CompressionStream === 'undefined')
    throw Error('This browser cannot create compressed links. Use Save JSON instead.');
  const bytes = await readBounded(
    new Blob([json]).stream().pipeThrough(new CompressionStream('gzip')),
    Math.floor(((MAX_SHARE_TOKEN - 3) * 3) / 4),
  );
  const token =
    'v1.' +
    btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join(''))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
  if (token.length > MAX_SHARE_TOKEN)
    throw Error('Design is too large for a share link. Use Save JSON instead.');
  return token;
}
export async function decodeShare(token: string): Promise<Design> {
  if (token.length > MAX_SHARE_TOKEN || !/^v1\.[A-Za-z0-9_-]+$/.test(token))
    throw Error('Invalid, unsupported or oversized design link.');
  if (typeof DecompressionStream === 'undefined')
    throw Error('This browser cannot open compressed links. Ask for the JSON file instead.');
  const encoded = token.slice(3).replaceAll('-', '+').replaceAll('_', '/');
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const expanded = await readBounded(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
    MAX_EXPANDED,
  );
  return normalizeDesign(
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(expanded)) as unknown,
  );
}
