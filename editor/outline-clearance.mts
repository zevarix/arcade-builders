import { customLayer } from './cabinet-geometry.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { Geo } from './outline-math.mjs';

const rounded = (n: number) => Number(n.toFixed(2));
const eps = 1e-7;

// Keep the original panel datum for player anchors. An asymmetric top
// changes the transport limits without shifting the controls with it.
function playingTop(c: Cabinet) {
  return !c.mount && customLayer(c, 'top') ? c.geometry : undefined;
}

export function knownDeckSides(c: Cabinet): number[] {
  const panel = c.players?.width;
  const shell = c.shell.width;
  if (!panel || shell === null) return [];
  const g = playingTop(c);
  if (g) {
    const { x, w } = Geo.bounds(g.top);
    return [shell / 2 + x, shell / 2 + x + w];
  }
  const left = (shell - panel) / 2;
  return [left, left + panel];
}

export function playingPlate(
  c: Cabinet,
  width: number,
  depth: number,
  panel: (x: number, u: number, h?: number) => Point3,
) {
  const g = playingTop(c);
  const limits = g ? Geo.bounds(g.top) : null;
  const left = limits ? width / 2 + limits.x : 0;
  const right = left + (limits?.w ?? width);
  const back = limits?.y ?? 0;
  const front = back + (limits?.h ?? depth);
  const thickness = g?.thickness ?? c.players?.thickness;
  // Retain the four-corner broad phase used by the passage and seat tests.
  const corners = (h: number) => [
    panel(left, back, h),
    panel(right, back, h),
    panel(right, front, h),
    panel(left, front, h),
  ];
  return {
    top: corners(0),
    bottom: thickness ? corners(-thickness) : [],
    front: panel(width / 2, front),
  };
}

export function panelMargin(
  c: Cabinet,
  width: number,
  depth: number,
  x: number,
  y: number,
  diameter: number,
) {
  const custom = playingTop(c);
  const point = { x: x - width / 2, y };
  const clearance = custom
    ? Geo.inside(custom.top, point)
      ? Geo.nearest(custom.top, point).d
      : 0
    : Math.min(x, width - x, y, depth - y);
  return clearance - diameter / 2;
}

function topCheck(c: Cabinet, length: number | null) {
  const g = playingTop(c);
  if (!g || c.shell.width === null || !length) return null;
  const { x, y, w, h } = Geo.bounds(g.top);
  const left = x + c.shell.width / 2;
  const right = c.shell.width - left - w;
  const over = left < (c.shell.left ?? 0) - eps || right < (c.shell.right ?? 0) - eps;
  return {
    conflict: over && c.players?.mode === 'integrated',
    message: `Custom top · ${rounded(w)} × ${rounded(h)} in · ${rounded(Math.max(0, -left))} in left overhang · ${rounded(Math.max(0, -right))} in right overhang · ${rounded(Math.max(0, y + h - length))} in past the ledge. Verify bearing and release clearance.`,
  };
}

export function deckChecks(
  c: Cabinet,
  add: (id: string, level: 'note' | 'unknown' | 'conflict', message: string) => void,
) {
  const l = c.players;
  if (!l?.width || !l.depth) return;
  const { inside, length } = inspectShell(c.shell);
  const custom = topCheck(c, length);
  if (inside === null || !length) add('', 'unknown', 'Measure the side supports and ledge.');
  else if (custom) add('', custom.conflict ? 'conflict' : 'note', custom.message);
  else {
    const side = (inside - l.width) / 2;
    const fore = l.depth - length;
    add(
      '',
      side < -eps && l.mode === 'integrated' ? 'conflict' : 'note',
      `${l.mode === 'integrated' ? 'Integrated' : 'Removable'} panel · ${rounded(Math.abs(side))} in ${side < 0 ? 'over the side stock' : 'inside each side'} · ${rounded(Math.abs(fore))} in ${fore < 0 ? 'short of' : 'past'} the ledge. Transport width at least ${rounded(Math.max(l.width, c.shell.width ?? 0))} in.`,
    );
    if (l.mode === 'removable')
      add(
        '',
        'note',
        'Verify release travel, alignment, retention and unplug space. Compare with a measured assembly under Mount.',
      );
  }
}
