import type { MeasuredEnclosure } from './enclosure-measurements.mjs';

// See build/modular for the source files, frame transform, attribution and
// omitted features. Millimetres here, inches at the enclosure boundary.
export const modularRevision = '99a8e6f';
export const modularProfiles = {
  osm: {
    name: 'OSM',
    year: 2024,
    width: 400,
    depth: 185,
    bodyTop: 40,
    x: [13, 172.5, 227.5, 387],
    y: [13, 172],
    port: { centerX: 200, y: 5, centerZ: 22.5, width: 23.7, depth: 5, height: 23.7 },
    structure: 'Split at 200 mm · JLF supports · 35 mm posts',
  },
  mini: {
    name: 'OSM Mini',
    year: 2024,
    width: 250,
    depth: 185,
    bodyTop: 40,
    x: [13, 237],
    y: [13, 172],
    port: { centerX: 125.012, y: 0.5, centerZ: 22.5, width: 24.05, depth: 9, height: 24.05 },
    structure: 'Single lid and base · JLF supports · 35 mm posts',
  },
  slim: {
    name: 'OSM Slim',
    year: 2025,
    width: 340,
    depth: 160,
    bodyTop: 21,
    x: [10, 160, 180, 330],
    y: [10, 150],
    port: { centerX: 134, y: 0.5, centerZ: 16.25, width: 9.5, depth: 1.5, height: 4 },
    structure: 'Split at 170 mm · stickless · verify conflicting post lengths',
  },
} as const;
export type ModularKey = keyof typeof modularProfiles;

export function modularDatum(key: ModularKey) {
  const p = modularProfiles[key];
  return p.name + ' · ' + modularRevision + ' · rear left base · TheTrain ' + p.year + ' CC BY 4.0';
}

export function modularKey(e: MeasuredEnclosure) {
  return (['osm', 'mini', 'slim'] as const).find((key) => e.datumLabel === modularDatum(key));
}

// Installation identities survive a rename, a relocation and a JSON round trip.
// Only count the paired positions. The other fasteners vary with the sections.
export function modularMaterials(e: MeasuredEnclosure) {
  const posts = e.measurements.installation?.volumes.filter(
    (v) =>
      /^osm-(osm|mini|slim)-post-\d+$/.test(v.id) &&
      v.role === 'fixed-obstruction' &&
      v.state !== 'absent',
  );
  if (!posts?.length) return [];
  const source = 'Open Stick Modular · ' + modularRevision;
  const hint =
    'One M4 post and two face bolts per planned axis. Check post length, thread engagement and additional bracket hardware.';
  return [
    { id: 'posts', name: 'M4 standoffs', quantity: posts.length, source, hint },
    { id: 'bolts', name: 'M4 face bolts', quantity: 2 * posts.length, source, hint },
  ];
}
