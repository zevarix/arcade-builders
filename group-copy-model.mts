import { normalizeDesign, at, number, planningDiameter, panelPocketFits } from './model.mjs';
import type { Design } from './model.mjs';

// Recognize an explicit player identifier, not arbitrary digits in names.
export function playerNumber(label: string): number | null {
  const match = /^(?:p|player +)([1-9]\d{0,2})$/i.exec(label.trim());
  return match ? Number(match[1]) : null;
}
function copiedPlayerLabel(label: string, from: number | null, to: number | null): string {
  if (from === null || to === null || from === to) return label;
  const match = /^( *(?:p|player +))([1-9]\d{0,2})(?=$|[ :_-])/i.exec(label);
  if (!match || Number(match[2]) !== from) return label;
  const next = (match[1] ?? '') + to + label.slice(match[0].length);
  // Do not truncate a user's suffix. The dialog previews unchanged labels.
  return next.length <= 60 ? next : label;
}

// Duplicate a rigid arrangement with explicit translation. Never resize the
// panel, snap individual members, or reuse identities.
export function duplicateGroup(
  raw: unknown,
  groupId: string,
  newGroupId: string,
  label: string,
  memberIds: string[],
  dx: number,
  dy: number,
  renamePrefixes = true,
): Design {
  const design = normalizeDesign(raw);
  const group = design.groups.find((g) => g.id === groupId);
  if (!group?.members.length) throw Error('Choose a group with at least one component.');
  if (
    memberIds.length !== group.members.length ||
    design.parts.length + memberIds.length > 100 ||
    design.groups.length >= 100
  )
    throw Error('Group copy exceeds the design component or group limit.');
  number(dx, -100, 100, 'X offset');
  number(dy, -100, 100, 'Y offset');
  const copies = group.members.map((member, i) => {
    const original = design.parts.find((p) => p.id === member);
    if (!original) throw Error('Unknown group member');
    const p = {
      ...original,
      label: renamePrefixes
        ? copiedPlayerLabel(original.label, playerNumber(group.label), playerNumber(label))
        : original.label,
      id: at(memberIds, i),
      x: original.x + dx,
      y: original.y + dy,
    };
    const { width, depth, radius } = design.panel;
    const qx = Math.abs(p.x - width / 2) - (width / 2 - radius),
      qy = Math.abs(p.y - depth / 2) - (depth / 2 - radius);
    const distance =
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
    if (distance + planningDiameter(p) / 2 > 1e-7)
      throw Error('Copy does not fit the panel. Adjust the offsets or enlarge the panel first.');
    return p;
  });
  const attached = design.pockets?.find((p) => p.groupId === groupId);
  const copy = attached
    ? {
        ...attached,
        id: newGroupId.slice(0, 57) + '-pocket',
        label: label.slice(0, 53) + ' pocket',
        groupId: newGroupId,
        x: attached.x + dx,
        y: attached.y + dy,
      }
    : undefined;
  if (copy && !panelPocketFits(copy, design.panel))
    throw Error('Copied pocket does not fit the panel. Adjust the offsets.');
  return normalizeDesign({
    ...design,
    parts: [...design.parts, ...copies],
    groups: [...design.groups, { id: newGroupId, label, members: [...memberIds] }],
    ...(copy ? { pockets: [...(design.pockets ?? []), copy] } : {}),
  });
}
