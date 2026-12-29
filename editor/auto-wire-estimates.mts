import type { Link, WirePanel, Wiring } from './wire-model.mjs';

// A drawing estimate follows the panel, not the schematic's off-panel board
// graphic. Each chained segment ends at the next switch, not at the encoder.
export function estimateHarness(link: Link, wiring: Wiring, panels: WirePanel[]): number | null {
  const anchor = link.estimate;
  if (!anchor || link.length !== null || link.slack !== null) return null;
  const panel = panels.find((p) => p.targets.some((t) => t.id === link.target));
  const board = wiring.boards.find((b) => b.id === link.board);
  if (!board || !panel || panel.width === null || panel.depth === null) return null;
  const { width, depth } = panel;
  const inside = (p: { x: number; y: number }) =>
    p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= depth;
  if (!inside(anchor)) return null;
  const find = (l: Link) => panel.targets.find((t) => t.id === l.target);
  const start = find(link);
  if (
    !start ||
    (start.kind !== 'signal' && start.kind !== 'ground') ||
    start.x === null ||
    start.y === null
  )
    return null;
  let point = { x: start.x, y: start.y },
    end = { x: anchor.x, y: anchor.y };
  if (!inside(point)) return null;
  const visited = new Set<string>();
  let current = link;
  while (current.via) {
    if (current.pin || !board.common || start.kind !== 'ground' || visited.has(current.id))
      return null;
    visited.add(current.id);
    const parent = wiring.links.find((l) => l.id === current.via);
    if (parent?.board !== link.board) return null;
    const stop = find(parent);
    if (
      stop?.kind !== 'ground' ||
      stop.x === null ||
      stop.y === null ||
      start.station?.id !== stop.station?.id
    )
      return null;
    if (current === link) end = { x: stop.x, y: stop.y };
    current = parent;
  }
  const pin = board.terminals.find((t) => t.id === current.pin);
  if (
    pin?.kind !== start.kind ||
    pin.status !== 'available' ||
    wiring.links.some((l) => l.id !== current.id && l.board === board.id && l.pin === current.pin)
  )
    return null;
  let total = anchor.loop;
  for (const next of [...link.route, end]) {
    if (!inside(next)) return null;
    total += Math.hypot(next.x - point.x, next.y - point.y);
    point = next;
  }
  return total;
}
