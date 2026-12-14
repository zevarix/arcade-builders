import {
  normalizeDesign,
  groupForPart,
  panelPocketProjection,
  machiningProjection,
  roundedTouch,
  outlineCore,
  outlineDistance,
  recessCenter,
} from '../model.mjs';
import { setPanelPockets } from '../edit-model.mjs';
import type { Design, PanelPocket } from '../model.mjs';

export interface ConnectionSource {
  key: string;
  pocket: PanelPocket;
  partId?: string;
}
export function connectionSources(design: Design): ConnectionSource[] {
  const individual = design.parts.flatMap((p): ConnectionSource[] => {
    if (!p.recess) return [];
    const group = groupForPart(design, p.id);
    return [
      {
        key: 'part:' + p.id,
        partId: p.id,
        pocket: {
          id: p.id,
          label: p.label,
          ...recessCenter(p),
          width: p.recess.diameter,
          height: p.recess.diameter,
          radius: p.recess.diameter / 2,
          depth: p.recess.depth,
          ...(group ? { groupId: group.id } : {}),
        },
      },
    ];
  });
  return [
    ...individual,
    ...(design.pockets ?? []).map((pocket) => ({ key: 'panel:' + pocket.id, pocket })),
  ];
}
function area(p: PanelPocket): number {
  return p.width * p.height - (4 - Math.PI) * p.radius * p.radius;
}
export function planConnection(raw: unknown, keys: string[], newId: string, radius?: number) {
  const source = normalizeDesign(raw),
    available = connectionSources(source);
  if (keys.length < 2 || new Set(keys).size !== keys.length)
    throw Error('Select at least two distinct measured pockets.');
  const selected = keys.map((key) => {
    const entry = available.find((p) => p.key === key);
    if (!entry) throw Error('Selected pocket no longer exists.');
    return entry;
  });
  const first = selected[0]?.pocket;
  if (!first) throw Error('Select pockets first.');
  if (selected.some((s) => s.pocket.depth !== first.depth))
    throw Error('Selected pockets must have exactly matching measured depths.');
  if (selected.some((s) => s.pocket.groupId !== first.groupId))
    throw Error('Selected pockets must share the same ownership (one group or independent).');
  if (source.pockets?.some((p) => p.id === newId))
    throw Error('Replacement pocket identity already exists.');
  for (const [i, a] of selected.entries())
    if (selected.slice(i + 1).some((b) => roundedTouch(a.pocket, b.pocket)))
      throw Error('Original pockets overlap or touch. Resolve that conflict before connecting.');
  const existing = panelPocketProjection(source),
    machining = machiningProjection(source);
  if (
    selected.some((s) =>
      s.partId !== undefined
        ? machining.affected.has(s.partId)
        : existing.conflicts.has(s.pocket.id),
    )
  )
    throw Error('Resolve conflicts in the selected original pockets before connecting.');
  const left = Math.min(...selected.map((s) => s.pocket.x - s.pocket.width / 2)),
    right = Math.max(...selected.map((s) => s.pocket.x + s.pocket.width / 2)),
    top = Math.min(...selected.map((s) => s.pocket.y - s.pocket.height / 2)),
    bottom = Math.max(...selected.map((s) => s.pocket.y + s.pocket.height / 2));
  const proposed: PanelPocket = {
    id: newId,
    label: first.groupId ? 'Connected group pocket' : 'Connected manual pocket',
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    width: right - left,
    height: bottom - top,
    radius: radius ?? Math.min(...selected.map((s) => s.pocket.radius)),
    depth: first.depth,
    ...(first.groupId === undefined ? {} : { groupId: first.groupId }),
  };
  if (
    !Number.isFinite(proposed.radius) ||
    proposed.radius < 0 ||
    proposed.radius > Math.min(proposed.width, proposed.height) / 2
  )
    throw Error('Enter a valid corner radius.');
  if (
    selected.some((s) =>
      outlineCore(s.pocket).some(
        (point) => outlineDistance(proposed, point) + s.pocket.radius > 1e-7,
      ),
    )
  )
    throw Error('The proposed corner radius would clip an original pocket. Reduce the radius.');
  const partIds = new Set(selected.flatMap((s) => (s.partId === undefined ? [] : [s.partId])));
  const pocketIds = new Set(selected.filter((s) => s.partId === undefined).map((s) => s.pocket.id));
  const covered = new Set(partIds);
  for (const [id, p] of existing.coverage) if (pocketIds.has(p.id)) covered.add(id);
  const parts = source.parts.map((p) => {
    if (!partIds.has(p.id)) return p;
    const next = { ...p };
    delete next.recess;
    return next;
  });
  const next = setPanelPockets({ ...source, parts }, [
    ...(source.pockets ?? []).filter((p) => !pocketIds.has(p.id)),
    proposed,
  ]);
  const report = panelPocketProjection(next),
    after = machiningProjection(next);
  const issues: string[] = [];
  if (report.conflicts.has(newId)) issues.push(...report.warnings);
  for (const id of covered)
    if (after.affected.has(id) || report.coverage.get(id)?.id !== newId)
      issues.push(
        'Selected opening coverage is unresolved: ' +
          (source.parts.find((p) => p.id === id)?.label ?? id) +
          '.',
      );
  for (const [id, p] of report.coverage)
    if (p.id === newId && !covered.has(id))
      issues.push(
        'Would thin material beneath an unselected opening: ' +
          (source.parts.find((b) => b.id === id)?.label ?? id) +
          '.',
      );
  const addedArea = Math.max(
    0,
    area(proposed) - selected.reduce((sum, s) => sum + area(s.pocket), 0),
  );
  return {
    next,
    proposed,
    selected,
    addedArea,
    grossVolume: addedArea * first.depth,
    issues: [...new Set(issues)],
  };
}
