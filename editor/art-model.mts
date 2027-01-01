import { validateRecords, type BuildRecords } from './build-records.mjs';
import { normalizeDesign, type Design } from '../model.mjs';
import { validateCabinet, type Cabinet } from './cabinet-model.mjs';
import { validateBudget, type Budget } from './cost-model.mjs';
import type { ArtFace } from './art-masks.mjs';
import { printSettings, type PrintSettings } from './art-print.mjs';
import {
  distinctSources,
  panelImages,
  panelSource,
  validateArtSource,
  type ArtSource,
} from './art-sources.mjs';

import type { ArtProofMark } from './artwork-proof.mjs';

export interface ArtProject {
  version: 1;
  design: Design;
  cabinet?: Cabinet;
  workshop?: import('./ready-storage.mjs').WorkshopLink;
  inactiveWorkshops?: Record<string, import('./ready-storage.mjs').WorkshopLink>;
  artwork: ArtDocument;
  budget?: Budget;
  records?: BuildRecords;
  wiring?: import('./wire-model.mjs').Wiring;
}
export interface ArtDocument {
  layers: ArtLayer[];
  print: PrintSettings;
  imported?: string[];
  proofs?: Record<string, ArtProofMark>;
  layout?: 2;
}
export type LayerKind = 'image' | 'text' | 'color' | 'pattern';
export interface ArtLayer {
  id: string;
  kind: LayerKind;
  faces: string[];
  source?: ArtSource;
  text: string;
  color: string;
  accent: string;
  spacing: number;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  opacity: number;
  crop: number;
  mirror: boolean;
  hidden: boolean;
  locked: boolean;
  flipped?: boolean;
}
export const layerLimit = 80;

function record(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw Error('Expected an artwork record.');
  return Object.fromEntries(Object.entries(raw));
}
function number(raw: unknown, min: number, max: number) {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min || raw > max)
    throw Error('Artwork value outside ' + min + ' to ' + max + '.');
  return raw;
}
function flag(raw: unknown) {
  if (typeof raw !== 'boolean') throw Error('Invalid layer setting.');
  return raw;
}
function color(raw: unknown) {
  if (typeof raw !== 'string' || !/^#[a-f0-9]{6}$/i.test(raw))
    throw Error('Invalid artwork color.');
  return raw;
}
const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
function key(raw: unknown) {
  if (typeof raw !== 'string' || !ID_RE.test(raw)) throw Error('Invalid artwork ID.');
  return raw;
}
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function validateProofs(raw: unknown): Record<string, ArtProofMark> | undefined {
  if (raw === undefined) return undefined;
  const entries = Object.entries(record(raw));
  if (entries.length > 1024) throw Error('Too many artwork proof records.');
  if (!entries.length) return undefined;
  const out: Record<string, ArtProofMark> = {};
  for (const [id, value] of entries) {
    if (FORBIDDEN_KEYS.has(id) || !ID_RE.test(id)) throw Error('Invalid artwork proof face ID.');
    const mark = record(value),
      digest = mark['digest'];
    if (
      Object.keys(mark).length !== 1 ||
      typeof digest !== 'string' ||
      !/^pf-[0-9a-f]{16}$/.test(digest)
    )
      throw Error('Invalid artwork proof digest.');
    out[id] = { digest };
  }
  return out;
}
export function validateLayer(raw: unknown): ArtLayer {
  const r = record(raw),
    kind = r['kind'],
    text = r['text'],
    faces: unknown = r['faces'];
  if (kind !== 'image' && kind !== 'text' && kind !== 'color' && kind !== 'pattern')
    throw Error('Unknown artwork layer.');
  if (typeof text !== 'string' || text.length > 120 || text.includes(String.fromCharCode(0)))
    throw Error('Keep lettering within 120 characters.');
  if (
    !Array.isArray(faces) ||
    !faces.length ||
    faces.length > 64 ||
    new Set(faces).size !== faces.length
  )
    throw Error('Choose one or more distinct faces.');
  return {
    id: key(r['id']),
    kind,
    text,
    faces: faces.map(key),
    ...(kind === 'image' ? { source: validateArtSource(r['source']) } : {}),
    color: color(r['color']),
    accent: color(r['accent']),
    spacing: number(r['spacing'], 0.05, 200),
    x: number(r['x'], -10000, 10000),
    y: number(r['y'], -10000, 10000),
    width: number(r['width'], 0.001, 10000),
    height: number(r['height'], 0.001, 10000),
    angle: number(r['angle'], -360, 360),
    opacity: number(r['opacity'], 0, 1),
    crop: number(r['crop'], 0, 49),
    mirror: flag(r['mirror']),
    hidden: flag(r['hidden']),
    locked: flag(r['locked']),
    ...(r['flipped'] === undefined ? {} : { flipped: flag(r['flipped']) }),
  };
}
export function emptyArtwork(): ArtDocument {
  return { layers: [], print: printSettings(), layout: 2 };
}
export function references(project: ArtProject) {
  const unique = new Map<string, ArtSource>();
  for (const { source } of project.artwork.layers)
    if (source) {
      const prev = unique.get(source.id);
      if (
        prev &&
        (prev.pixelWidth !== source.pixelWidth ||
          prev.pixelHeight !== source.pixelHeight ||
          prev.type !== source.type)
      )
        throw Error('Conflicting dimensions for ' + source.name + '.');
      unique.set(source.id, source);
    }
  return [...unique.values()];
}
export async function validateProject(raw: unknown): Promise<ArtProject> {
  const r = record(raw),
    a = record(r['artwork']),
    layers: unknown = a['layers'],
    imported: unknown = a['imported'] ?? [],
    layout: unknown = a['layout'];
  if (r['version'] !== 1 || !Array.isArray(layers) || layers.length > layerLimit)
    throw Error('Unknown project version or too many artwork layers.');
  if (layout !== undefined && layout !== 2) throw Error('Unknown artwork layout version.');
  if (
    !Array.isArray(imported) ||
    imported.length > 256 ||
    !imported.every(
      (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,80}:[a-f0-9]{64}$/.test(v),
    )
  )
    throw Error('Invalid legacy image list.');
  const proofs = validateProofs(a['proofs']);
  const artwork: ArtDocument = {
    layers: layers.map(validateLayer),
    print: printSettings(a['print']),
    imported: imported.map((v: unknown) => String(v)),
    ...(proofs ? { proofs } : {}),
    ...(layout === 2 ? { layout: 2 as const } : {}),
  };
  if (new Set(artwork.layers.map((l) => l.id)).size !== layers.length)
    throw Error('Duplicate layer ID.');
  const project: ArtProject = {
    version: 1,
    design: normalizeDesign(r['design']),
    ...(r['records'] === undefined ? {} : { records: validateRecords(r['records']) }),
    ...(r['wiring'] === undefined
      ? {}
      : { wiring: (await import('./wire-model.mjs')).validateWiring(r['wiring']) }),
    ...(r['budget'] === undefined ? {} : { budget: validateBudget(r['budget']) }),
    artwork,
    ...(r['cabinet'] !== undefined ? { cabinet: await validateCabinet(r['cabinet']) } : {}),
  };
  if (r['workshop'] !== undefined) {
    if (!project.cabinet) throw Error('Workshop backup requires the matching cabinet.');
    const { linkWorkshop } = await import('./ready-storage.mjs');
    const link = await linkWorkshop(project.cabinet, r['workshop']);
    if (!link) throw Error('Workshop record unavailable.');
    project.workshop = link;
  }
  if (r['inactiveWorkshops'] !== undefined) {
    const rawInactive = r['inactiveWorkshops'];
    const cab = project.cabinet;
    const mountSource = cab?.mount?.source;
    if (
      !cab ||
      mountSource?.kind !== 'arcade-builders-dock' ||
      mountSource.schemaVersion !== 2 ||
      !mountSource.configurations ||
      !rawInactive ||
      typeof rawInactive !== 'object' ||
      Array.isArray(rawInactive)
    )
      throw Error('Inactive workshops require a multi-configuration dock cabinet.');
    const inactiveRecord = record(rawInactive);
    if (Object.keys(inactiveRecord).length > 8) throw Error('Too many inactive workshop records.');
    const { validateInactiveWorkshops } = await import('./dock-restore.mjs');
    project.inactiveWorkshops = await validateInactiveWorkshops(cab, inactiveRecord);
  }
  distinctSources([
    ...references(project),
    ...panelImages(project.design, project.cabinet).map(({ panel }) => panelSource(panel)),
  ]);
  return project;
}

export function bounds(faces: ArtFace[]) {
  const { x, y, width, height } = groupBounds(faces, []);
  return { x, y, width, height };
}
export function targets(layer: ArtLayer, faces: ArtFace[]) {
  const linked = faces.filter((f) => layer.faces.includes(f.id));
  return layer.mirror && linked.some((f) => f.id === 'left')
    ? linked.filter((f) => f.id !== 'right')
    : linked;
}
function sideLinkedOrigins(
  group: ArtFace[],
  faces: ArtFace[],
): Map<string, { x: number; y: number }> | null {
  const strips = group.filter((f) => f.id !== 'left' && f.id !== 'right');
  const first = strips[0];
  if (strips.length === group.length || !first?.sideSeam) return null;
  const left = faces.find((f) => f.id === 'left'),
    right = faces.find((f) => f.id === 'right'),
    sideW = left?.width ?? right?.width,
    u = first.sideSeam.u;
  if (
    sideW === undefined ||
    !strips.every(
      (f) =>
        f.sideSeam && Math.abs(f.sideSeam.u - u) < 1e-4 && Math.abs(f.width - first.width) < 1e-4,
    )
  )
    return null;
  const bx = left ? left.x : first.x - u,
    by = left ? left.y : (right?.y ?? first.y - first.sideSeam.vTop);
  const origins = new Map<string, { x: number; y: number }>();
  if (left) origins.set('left', { x: bx, y: by });
  for (const f of strips) if (f.sideSeam) origins.set(f.id, { x: bx + u, y: by + f.sideSeam.vTop });
  if (right) origins.set('right', { x: bx + 2 * u + first.width - sideW, y: by });
  return origins;
}
export function groupBounds(active: ArtFace[], faces: ArtFace[] = active) {
  if (!active.length) throw Error('Choose a measured surface.');
  const origins = sideLinkedOrigins(active, faces),
    ox = (f: ArtFace) => origins?.get(f.id)?.x ?? f.x,
    oy = (f: ArtFace) => origins?.get(f.id)?.y ?? f.y,
    x = Math.min(...active.map(ox)),
    y = Math.min(...active.map(oy));
  return {
    x,
    y,
    width: Math.max(...active.map((f) => ox(f) - x + f.width)),
    height: Math.max(...active.map((f) => oy(f) - y + f.height)),
    ox,
    oy,
  };
}
// Centers stay relative to the developed group when the cabinet is resized.
// Mirrored sides share the left face as the anchor. Never reflect lettering.
export function placement(layer: ArtLayer, face: ArtFace, faces: ArtFace[]) {
  const left =
      layer.mirror && face.id === 'right' && layer.faces.includes('left')
        ? faces.find((f) => f.id === 'left')
        : undefined,
    group = targets(layer, faces),
    active = group.length ? group : [face],
    box = groupBounds(active, faces),
    anchor = left ?? face,
    x = box.x - box.ox(anchor) + box.width / 2 + layer.x,
    y = box.y - box.oy(anchor) + box.height / 2 + layer.y;
  return {
    x: left ? face.width - x : x,
    y,
    flip: layer.kind !== 'text' && !!left !== !!layer.flipped,
  };
}
export function newLayer(
  kind: LayerKind,
  faces: ArtFace[],
  source?: ArtSource,
  allFaces: ArtFace[] = faces,
): ArtLayer {
  const box = groupBounds(faces, allFaces);
  let width = box.width,
    height = box.height;
  if (source) {
    const scale = Math.max(width / source.pixelWidth, height / source.pixelHeight);
    width = source.pixelWidth * scale;
    height = source.pixelHeight * scale;
  } else if (kind === 'text') {
    width *= 0.84;
    height = Math.min(width / 5, height * 0.7);
  }
  return validateLayer({
    id: crypto.randomUUID(),
    kind,
    faces: faces.map((f) => f.id),
    source,
    text: 'ARCADE',
    color: kind === 'text' ? '#ffce44' : '#233568',
    accent: '#4b94c6',
    spacing: 1.5,
    x: 0,
    y: 0,
    width,
    height,
    angle: 0,
    opacity: 1,
    crop: 0,
    mirror: false,
    hidden: false,
    locked: false,
  });
}
export function separate(layer: ArtLayer, f: ArtFace, faces: ArtFace[], id: string) {
  const old = placement(layer, f, faces);
  return validateLayer({
    ...layer,
    id,
    faces: [f.id],
    x: old.x - f.width / 2,
    y: old.y - f.height / 2,
    mirror: false,
    flipped: old.flip,
  });
}
export function separateAll(layer: ArtLayer, faces: ArtFace[]) {
  if (layer.locked || layer.faces.length < 2) throw Error('Select a linked, unlocked layer.');
  // Measure every copy against the original wrap before dropping any anchors.
  return layer.faces.map((id, index) => {
    const face = faces.find((f) => f.id === id);
    if (!face) throw Error('Restore the missing surfaces before separating.');
    return separate(layer, face, faces, index === 0 ? layer.id : crypto.randomUUID());
  });
}
export function unlink(layer: ArtLayer, face: ArtFace, faces: ArtFace[]) {
  if (layer.locked || !layer.faces.includes(face.id) || layer.faces.length < 2)
    throw Error('Select a linked, unlocked layer.');
  let remaining = layer.faces.filter((id) => id !== face.id);
  const copies = [separate(layer, face, faces, crypto.randomUUID())];
  // Without the left anchor, the reflected right side cannot share a single
  // transform with a front panel or other unreflected faces.
  if (layer.mirror && face.id === 'left' && remaining.includes('right') && remaining.length > 1) {
    const right = faces.find((f) => f.id === 'right');
    if (!right) throw Error('Restore the missing surfaces before unlinking.');
    copies.push(separate(layer, right, faces, crypto.randomUUID()));
    remaining = remaining.filter((id) => id !== 'right');
  }
  const next = {
    ...layer,
    faces: remaining,
    mirror: layer.mirror && remaining.includes('left') && remaining.includes('right'),
  };
  const first = targets(next, faces)[0];
  if (!first) throw Error('Restore the missing surfaces before unlinking.');
  const before = placement(layer, first, faces);
  const after = placement(next, first, faces);
  return [
    validateLayer({
      ...next,
      x: layer.x + before.x - after.x,
      y: layer.y + before.y - after.y,
      flipped: before.flip,
    }),
    ...copies,
  ];
}
