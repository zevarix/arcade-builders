import { swivelFields, newAccessory, type Accessory } from './accessory-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { baseSupport, cornerSupport, partFollow } from './support-follow.mjs';

const corners = [
  ['rearLeft', 'Rear left'],
  ['rearRight', 'Rear right'],
  ['frontLeft', 'Front left'],
  ['frontRight', 'Front right'],
] as const;

export const exampleInset = 3;

// Generate one proposed cabinet for both the preview and the undoable commit.
// Existing supports can live in Review, Parts or both. Keep unrelated pads,
// anchors, hardware and all previous evidence with its original revision.
export function lockingCasters(c: Cabinet) {
  const replaced: string[] = [];
  const kept = (c.accessories ?? []).filter((p) => {
    if (!baseSupport(p)) return true;
    replaced.push('Parts · ' + p.label);
    return false;
  });
  const contacts = c.review?.contacts.filter((p) => {
    if (p.kind !== 'foot' && p.kind !== 'caster') return true;
    replaced.push('Review · ' + p.label);
    return false;
  });
  const added = corners.map(([corner, label]): Accessory => {
    const { x, y, follow } = cornerSupport(c.shell, corner, exampleInset);
    return {
      ...newAccessory('caster'),
      label: label + ' caster',
      face: 'base',
      x,
      up: y,
      follow,
      brake: 'total',
    };
  });
  const next: Cabinet = {
    ...c,
    schemaVersion: c.construction ? 8 : c.schemaVersion === 7 ? 7 : 6,
    accessories: [...kept, ...added],
  };
  if (c.review && contacts) next.review = { ...c.review, contacts };
  return { replaced, added, next };
}

// Copy only common dimensions when there is exactly one linked caster per
// corner. A load or a mounting observation belongs to its individual position.
export function matchingCasters(c: Cabinet, source: Accessory) {
  const group = (c.accessories ?? []).filter((p) => baseSupport(p) && p.kind === 'caster');
  if (group.length !== 4 || !group.some((p) => p.id === source.id)) return [];
  const found = new Set(group.map((p) => partFollow(c, p)?.corner));
  if (!corners.every(([key]) => found.has(key))) return [];
  return group.filter((p) => p.id !== source.id);
}

export function copyCaster(source: Accessory, to: Accessory): Accessory {
  const result = { ...to, brake: source.brake ?? ('unknown' as const), mount: source.mount };
  for (const key of [
    'width',
    'height',
    'projection',
    'depth',
    'inset',
    'clearance',
    'lockSpace',
    'diameter',
    'fastener',
    'pitchX',
    'pitchY',
    'openingWidth',
    'openingHeight',
    'adjust',
  ] as const)
    result[key] = source[key];
  for (const key of swivelFields) {
    const v = source[key];
    if (v === undefined) delete result[key];
    else result[key] = v;
  }
  return result;
}
