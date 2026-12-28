import { storeZip, type ZipEntry, zipLimits } from './archive.mjs';
import { readStoredArchive } from './archive-import.mjs';
import { imageHeader } from './image-assets.mjs';
import { originalId } from './art-sources.mjs';
import {
  readTrial,
  trialPage,
  trialFileLimit,
  type TrialPlan,
  type Trial,
} from './trial-model.mjs';

const encode = new TextEncoder();
const decode = new TextDecoder('utf-8', { fatal: true });
const photoLimit = 24;
const totalLimit = 48 * 1024 * 1024;
export interface TrialPhoto {
  bytes: Uint8Array<ArrayBuffer>;
  type: string;
  digest: string;
}
export type TrialPhotos = Map<number, TrialPhoto>;
export function photoFile(row: number, photo: TrialPhoto) {
  return (
    'check-' +
    (row + 1) +
    '-' +
    photo.digest.slice(0, 12) +
    '.' +
    (photo.type === 'image/jpeg' ? 'jpg' : photo.type.slice(6))
  );
}

export async function readPhoto(
  file: Blob,
  others: TrialPhotos,
  index: number,
): Promise<TrialPhoto> {
  if (file.size > 12 * 1024 * 1024) throw Error('Use a still image up to 12 MiB.');
  let sum = file.size;
  for (const [row, photo] of others) if (row !== index) sum += photo.bytes.length;
  if (sum > totalLimit || (!others.has(index) && others.size >= photoLimit))
    throw Error('A trial holds up to 24 photos totaling 48 MiB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { type } = imageHeader(bytes);
  if (typeof Image !== 'undefined') {
    const image = new Image();
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    try {
      image.src = url;
      await image.decode();
    } catch {
      throw Error('This photo could not be decoded.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return { bytes, type, digest: await originalId(bytes.buffer) };
}

function manifest(t: Trial, photos: TrialPhotos, record: string) {
  return {
    format: 'arcade-trial-photos-v1',
    digest: t.digest,
    record,
    unit: t.unit,
    kind: t.kind,
    photos: [...photos]
      .sort(([a], [b]) => a - b)
      .map(([row, p]) => ({ row, file: photoFile(row, p), sha256: p.digest })),
  };
}
export async function trialArchive(trial: Trial, photos: TrialPhotos) {
  const json = encode.encode(JSON.stringify(trial));
  const index = manifest(trial, photos, await originalId(json.buffer));
  const links = new Map(index.photos.map(({ row, file }) => [row, file]));
  const entries: ZipEntry[] = [
    { name: 'trial.json', data: json },
    { name: 'photos.json', data: encode.encode(JSON.stringify(index)) },
    { name: 'index.html', data: encode.encode(trialPage(trial, links)) },
  ];
  for (const [row, photo] of photos)
    entries.push({ name: photoFile(row, photo), data: photo.bytes });
  return storeZip(entries);
}

// Stage the whole attachment set. Never insert the supplied HTML into the editor.
export async function loadTrialFile(file: File, plan: TrialPlan) {
  const zipped = /\.zip$/i.test(file.name);
  if (file.size > (zipped ? zipLimits.design.bytes : trialFileLimit(plan)))
    throw Error('Trial file is too large.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const files = zipped ? readStoredArchive(bytes) : undefined;
  const json = files ? files.get('trial.json') : bytes;
  if (!json || json.length > trialFileLimit(plan)) throw Error('Missing or oversized trial JSON.');
  const text = decode.decode(json);
  const trial = readTrial(text, plan);
  const original: unknown = JSON.parse(text);
  const extended =
    trial.format === 'arcade-trial-v2' &&
    !!original &&
    typeof original === 'object' &&
    'format' in original &&
    original.format === 'arcade-trial-v1';
  const photos: TrialPhotos = new Map();
  if (files) {
    const fail = () => Error('Photo list, check number or image does not match this trial.');
    const data = files.get('photos.json');
    if (!data || data.length > 16384 || !files.has('index.html')) throw fail();
    let raw: unknown;
    try {
      raw = JSON.parse(decode.decode(data));
    } catch {
      throw fail();
    }
    if (
      !raw ||
      typeof raw !== 'object' ||
      !('photos' in raw) ||
      !Array.isArray(raw.photos) ||
      files.size !== raw.photos.length + 3 ||
      raw.photos.length > photoLimit
    )
      throw fail();
    for (const candidate of raw.photos as unknown[]) {
      if (
        !candidate ||
        typeof candidate !== 'object' ||
        !('row' in candidate) ||
        !('file' in candidate) ||
        typeof candidate.file !== 'string' ||
        typeof candidate.row !== 'number'
      )
        throw fail();
      const { row } = candidate;
      if (!Number.isSafeInteger(row) || !trial.checks[row] || photos.has(row)) throw fail();
      const src = files.get(candidate.file);
      if (!src) throw fail();
      photos.set(row, await readPhoto(new Blob([new Uint8Array(src)]), photos, row));
    }
    if (
      JSON.stringify(raw) !==
      JSON.stringify(manifest(trial, photos, await originalId(new Uint8Array(json).buffer)))
    )
      throw fail();
  }
  return { trial, photos, extended, zipped };
}
