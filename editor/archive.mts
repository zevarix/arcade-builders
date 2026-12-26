import { normalizeDesign, designFileStem, inspectDesign } from '../model.mjs';
import { hasPanelArtwork } from '../decal-model.mjs';
import type { DrawingMode, MeasurementUnits } from '../model.mjs';
import { pngImage, buildPlan, exportSvg, artworkSvg } from '../exports.mjs';
import { recessAdvisories } from '../hardware/recess-advice.mjs';
import { fabricationReview } from '../hardware/fabrication-review.mjs';
import { clearanceReport } from '../hardware/planning-clearances.mjs';

export interface ZipEntry {
  name: string;
  data: Uint8Array<ArrayBuffer>;
}
const utf8 = new TextEncoder();
// Opt-in bounds for original artwork and tiled print runs. Legacy project
// readers and writers continue to use their existing limits.
export const zipLimits = {
  design: { entries: 32, bytes: 64 * 1024 * 1024 },
  artwork: { entries: 32, bytes: 128 * 1024 * 1024 },
  print: { entries: 1024, bytes: 256 * 1024 * 1024 },
} as const;
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = (c >>> 8) ^ (crcTable[(c ^ b) & 255] ?? 0);
  return (c ^ 0xffffffff) >>> 0;
}

// Bounded ZIP32 writer for our own files. PNG and PDF are already compressed.
export function storeZip(
  entries: readonly ZipEntry[],
  kind: keyof typeof zipLimits = 'design',
): Blob {
  const limit = zipLimits[kind];
  if (!entries.length || entries.length > limit.entries)
    throw Error('Invalid archive entry count.');
  const parts: BlobPart[] = [];
  const directory: Uint8Array<ArrayBuffer>[] = [];
  const names = new Set<string>();
  let offset = 0,
    directorySize = 0;
  for (const entry of entries) {
    if (
      !/^[a-z0-9][a-z0-9.-]{0,119}$/.test(entry.name) ||
      entry.name.includes('..') ||
      names.has(entry.name)
    )
      throw Error('Invalid or duplicate archive filename.');
    names.add(entry.name);
    const name = utf8.encode(entry.name);
    const size = entry.data.byteLength;
    if (size > limit.bytes || offset + size + 30 + name.length > limit.bytes)
      throw Error('Design archive is too large.');
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + name.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x800, true);
    l.setUint16(12, 33, true); // DOS date: 1980-01-01
    l.setUint32(14, crc, true);
    l.setUint32(18, size, true);
    l.setUint32(22, size, true);
    l.setUint16(26, name.length, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x800, true);
    c.setUint16(14, 33, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, size, true);
    c.setUint32(24, size, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.set(name, 46);
    parts.push(local, entry.data);
    directory.push(central);
    offset += local.length + size;
    directorySize += central.length;
  }
  if (offset + directorySize + 22 > limit.bytes) throw Error('Design archive is too large.');
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, entries.length, true);
  e.setUint16(10, entries.length, true);
  e.setUint32(12, directorySize, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
}

export async function buildArchive(
  raw: unknown,
  units: MeasurementUnits,
  pdf: Parameters<typeof buildPlan>[1],
): Promise<Blob> {
  const snapshot = normalizeDesign(raw);
  const stem = designFileStem(snapshot);
  const entries: ZipEntry[] = [];
  const files: { name: string; role: string }[] = [];
  const add = (name: string, data: Uint8Array<ArrayBuffer>, role: string) => {
    entries.push({ name, data });
    files.push({ name, role });
  };
  add(stem + '.json', utf8.encode(JSON.stringify(snapshot, null, 2) + '\n'), 'Editable design');
  let data: string | undefined,
    artworkAsset: { name: string; id: string; pixelWidth: number; pixelHeight: number } | undefined;
  if (snapshot.panelImage) {
    const { readImage, imageData } = await import('./image-assets.mjs');
    const asset = await readImage(snapshot.panelImage);
    if (!asset)
      throw Error('Local artwork image missing. Relink before creating a complete archive.');
    const name = 'image-' + asset.id + '.png';
    artworkAsset = {
      name,
      id: asset.id,
      pixelWidth: asset.pixelWidth,
      pixelHeight: asset.pixelHeight,
    };
    data = await imageData(asset.blob);
    add(name, new Uint8Array(await asset.blob.arrayBuffer()), 'Normalized local image asset');
  }
  if (hasPanelArtwork(snapshot))
    add(
      stem + '-artwork.svg',
      utf8.encode(artworkSvg(snapshot, data)),
      'Actual-size decorative artwork, not a cutting template',
    );
  const views: { mode: DrawingMode; role: string }[] = [
    { mode: 'layout', role: 'Appearance drawing' },
    { mode: 'drill', role: 'Provisional through openings and mounting features' },
  ];
  if (
    snapshot.parts.some(
      (p) =>
        p.underside !== undefined ||
        p.plate !== undefined ||
        p.recess !== undefined ||
        p.mounts?.some((m) => m.kind === 'blind'),
    ) ||
    (snapshot.pockets?.length ?? 0) > 0 ||
    recessAdvisories(snapshot).length
  )
    views.push({ mode: 'clearance', role: 'Measured underside projection, not cuts' });
  let appearancePng: Uint8Array<ArrayBuffer> | undefined;
  for (const { mode, role } of views) {
    const name = stem + '-' + mode;
    add(name + '.svg', utf8.encode(exportSvg(snapshot, mode, data)), role + ' (SVG)');
    const png = new Uint8Array(await (await pngImage(snapshot, mode, data)).arrayBuffer());
    add(name + '.png', png, role + ' (PNG)');
    if (mode === 'layout') appearancePng = png;
  }
  add(
    stem + '-build-plan.pdf',
    new Uint8Array(await buildPlan(snapshot, pdf, units, appearancePng)),
    'Provisional build plan',
  );
  const manifest = {
    archiveVersion: artworkAsset ? 2 : 1,
    ...(artworkAsset ? { designFile: stem + '.json', artworkAsset } : {}),
    designVersion: snapshot.version,
    title: snapshot.title ?? null,
    units,
    files,
    visibleWarnings: inspectDesign(snapshot).length,
    fabricationReview: fabricationReview(snapshot),
    ...(snapshot.clearances ? { planningClearanceReview: clearanceReport(snapshot, units) } : {}),
    limitations:
      'Planning references only. Confirm actual hardware, mounting features, underside clearance and print scale. No physical fit qualification. Clearance views are included when measured footprints, mounting plates, measured recesses, panel pockets, blind mounting holes or recess advisories exist.',
  };
  entries.push({
    name: 'manifest.json',
    data: utf8.encode(JSON.stringify(manifest, null, 2) + '\n'),
  });
  return storeZip(entries);
}
