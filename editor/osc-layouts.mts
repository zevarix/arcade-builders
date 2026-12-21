import { at, clamp, groupActionButtons, normalizeDesign, round } from '../model.mjs';
import type { Component, Design } from '../model.mjs';
import {
  OSC_BOARDS,
  boardReferenceStatus,
  getOscBoard,
  type OscBoardControl,
} from '../hardware/osc-boards.mjs';

export { OSC_BOARDS, boardReferenceStatus, getOscBoard };

const mm = (value: number): number => round(value / 25.4);

function controlColor(c: OscBoardControl): string {
  if (c.role === 'auxiliary') return '#74777d';
  if (c.role === 'direction') return c.id === 'up' || c.id === 'option' ? '#bd252b' : '#f2f0e9';
  return c.id.startsWith('p') ? '#17191c' : '#bd252b';
}

export function createOscStarter(boardId: string): Design {
  const board = getOscBoard(boardId);
  if (!board) throw Error('Unknown OpenStickCommunity board.');
  const parts: Component[] = board.controls.map((c) => ({
    id: c.id,
    kind: c.role === 'auxiliary' ? 'auxiliary' : 'button',
    label: c.label,
    x: mm(c.xMm),
    y: mm(c.yMm),
    diameter: mm(c.diameterMm),
    hole: mm(c.holeMm),
    color: controlColor(c),
    rim: '#17191c',
    legend: c.legend,
  }));
  const members = (role: OscBoardControl['role']) =>
    board.controls.filter((c) => c.role === role).map((c) => c.id);
  return normalizeDesign({
    version: 12,
    title: board.name,
    boardReference: { id: board.id, revision: board.revision },
    panel: {
      width: mm(board.widthMm),
      depth: mm(board.depthMm),
      thickness: 0.125,
      radius: mm(board.radiusMm),
      color: '#20262e',
      trim: '#17191c',
    },
    parts,
    groups: [
      { id: 'osc-directions', label: 'Directions', members: members('direction') },
      { id: 'osc-actions', label: 'Actions', members: members('action') },
      { id: 'osc-auxiliary', label: 'Auxiliary', members: members('auxiliary') },
    ],
  });
}

// Applies the qualified 8-button action cluster relative offsets to any existing
// 8-button group without modifying other groups, labels, colors or hardware.
export function applyOscActionGroup(source: Design, groupId: string, boardId: string): Design {
  const board = getOscBoard(boardId);
  if (!board) throw Error('Unknown OpenStickCommunity board.');
  const design = normalizeDesign(source);
  const buttons = groupActionButtons(design, groupId);
  const actions = board.controls.filter((c) => c.role === 'action');
  if (buttons.length !== 8 || actions.length !== 8)
    throw Error('OpenStickCommunity action clusters require exactly eight action buttons.');
  const origin = at(actions, 0);
  const placed = buttons.map((p, i) => {
    const c = at(actions, i);
    return { ...p, x: round((c.xMm - origin.xMm) / 25.4), y: round((c.yMm - origin.yMm) / 25.4) };
  });
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++) {
      const a = at(placed, i),
        b = at(placed, j);
      if (Math.hypot(a.x - b.x, a.y - b.y) < (a.diameter + b.diameter) / 2 - 1e-7)
        throw Error('Buttons would overlap. Use smaller button diameters for this cluster.');
    }
  const panel = design.panel;
  const translate = (key: 'x' | 'y', size: number): number => {
    const min = Math.max(...placed.map((p) => p.diameter / 2 - p[key]));
    const max = Math.min(...placed.map((p) => size - p.diameter / 2 - p[key]));
    const low = Math.ceil((min - 1e-9) * 10000) / 10000,
      high = Math.floor((max + 1e-9) * 10000) / 10000;
    if (low > high) throw Error('This action cluster does not fit the panel.');
    const center = buttons.reduce((sum, p) => sum + p[key], 0) / buttons.length;
    const relative = placed.reduce((sum, p) => sum + p[key], 0) / placed.length;
    return clamp(round(center - relative), low, high);
  };
  const dx = translate('x', panel.width),
    dy = translate('y', panel.depth);
  const mapped = new Map(
    placed.map((p) => [p.id, { ...p, x: round(p.x + dx), y: round(p.y + dy) }]),
  );
  for (const p of mapped.values()) {
    const qx = Math.abs(p.x - panel.width / 2) - (panel.width / 2 - panel.radius);
    const qy = Math.abs(p.y - panel.depth / 2) - (panel.depth / 2 - panel.radius);
    const distance =
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - panel.radius;
    if (distance + p.diameter / 2 > 1e-7)
      throw Error('This action cluster does not fit the rounded panel corners.');
  }
  return normalizeDesign({ ...design, parts: design.parts.map((p) => mapped.get(p.id) ?? p) });
}
