import { normalizeDesign, createGroup, setGroupMember } from './model.mjs';
import type { Design, PanelImage, PanelPattern, PanelPocket, MountingHole } from './model.mjs';
import type { PanelDecal } from './decal-model.mjs';

export function setPanelPattern(design: Design, pattern: PanelPattern | undefined): Design {
  const next = { ...design };
  if (pattern) {
    if (next.version < 7) next.version = 7;
    next.panelPattern = pattern;
  } else delete next.panelPattern;
  return normalizeDesign(next);
}

export function setPanelImage(design: Design, image: PanelImage | undefined): Design {
  const next = { ...design };
  if (image) {
    if (next.version < 10) next.version = 10;
    next.panelImage = image;
  } else delete next.panelImage;
  return normalizeDesign(next);
}

export function setPanelDecals(design: Design, decals: PanelDecal[]): Design {
  const next = { ...design };
  if (decals.length) {
    if (decals.some((d) => d.kind === 'emoji') && next.version < 9) next.version = 9;
    else if (next.version < 8) next.version = 8;
    next.decals = decals;
  } else delete next.decals;
  return normalizeDesign(next);
}

export function setPanelPockets(design: Design, pockets: PanelPocket[]): Design {
  return normalizeDesign({
    ...design,
    version: pockets.length && design.version < 4 ? 4 : design.version,
    ...(pockets.length || design.version >= 4 ? { pockets } : {}),
  });
}

export function setMountingHoles(design: Design, partId: string, mounts: MountingHole[]): Design {
  if (!design.parts.some((p) => p.id === partId)) throw Error('Unknown component');
  return normalizeDesign({
    ...design,
    version: mounts.length && design.version < 3 ? 3 : design.version,
    parts: design.parts.map((p) => {
      if (p.id !== partId) return p;
      const next = { ...p };
      if (mounts.length) next.mounts = mounts;
      else delete next.mounts;
      return next;
    }),
  });
}

export function groupSelection(
  source: Design,
  ids: readonly string[],
  target: string,
  label: string,
  transfer: boolean,
): Design {
  if (
    !ids.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !source.parts.some((p) => p.id === id))
  )
    throw Error('Invalid selection.');
  if (
    source.groups.some((g) => g.id !== target && g.members.some((id) => ids.includes(id))) &&
    !transfer
  )
    throw Error('Confirm the membership transfer.');
  let next = source;
  if (!source.groups.some((g) => g.id === target)) next = createGroup(next, target, label, []);
  for (const id of source.parts.filter((p) => ids.includes(p.id)).map((p) => p.id))
    next = setGroupMember(next, target, id, true);
  return normalizeDesign(next);
}
