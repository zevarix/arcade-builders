import { planningDiameter, round } from '../model.mjs';
import type { Component, Design, Point } from '../model.mjs';

// A bounded suggestion, not a packing solver or a physical fit qualification.
// Candidate coordinates are deterministic and independent of display units.
export function suggestPlacement(
  design: Design,
  part: Component,
  preferred: Point,
  grid = 0,
): Point {
  const { width, depth, radius } = design.panel;
  const r = planningDiameter(part) / 2;
  if (2 * r > width || 2 * r > depth)
    throw Error('No suggested position fits. Enlarge the panel or move controls.');
  const inset = 0.025;
  const occupied = design.parts.map((p) => ({ x: p.x, y: p.y, r: planningDiameter(p) / 2 }));
  const fits = (x: number, y: number): boolean => {
    const qx = Math.abs(x - width / 2) - (width / 2 - radius);
    const qy = Math.abs(y - depth / 2) - (depth / 2 - radius);
    const distance =
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
    return (
      distance + r <= -inset + 1e-8 &&
      occupied.every((p) => Math.hypot(x - p.x, y - p.y) >= r + p.r + inset - 1e-8)
    );
  };
  let best: Point | undefined,
    distance = Infinity;
  const consider = (x: number, y: number) => {
    x = round(grid > 0 ? Math.round(x / grid) * grid : x);
    y = round(grid > 0 ? Math.round(y / grid) * grid : y);
    const d = (x - preferred[0]) ** 2 + (y - preferred[1]) ** 2;
    if (d >= distance || !fits(x, y)) return;
    best = [x, y];
    distance = d;
  };
  consider(...preferred);
  if (best && distance === 0) return best;
  // Test legal grid edges and center first, then nearby grid intersections.
  const candidates = (size: number, origin: number) => {
    const edge = grid > 0 ? Math.ceil((r + inset) / grid) * grid : r + inset;
    const result = [origin, size / 2, edge, size - edge];
    const step = grid > 0 ? Math.max(0.05, grid) : 0.25;
    for (let v = edge; v <= size - r - inset; v += step) result.push(v);
    return result;
  };
  for (const y of candidates(depth, preferred[1]))
    for (const x of candidates(width, preferred[0])) consider(x, y);
  if (!best) throw Error('No free suggested position found. Move controls or enlarge the panel.');
  return best;
}
export function uniqueLabel(design: Design, base: string, numbered = false): string {
  const labels = new Set(design.parts.map((p) => p.label.toLowerCase()));
  if (!labels.has(base.toLowerCase())) return base;
  for (let i = numbered ? 2 : 1; i <= 101; i++) {
    const suffix = ' ' + i;
    const candidate = base.slice(0, 60 - suffix.length) + suffix;
    if (!labels.has(candidate.toLowerCase())) return candidate;
  }
  throw Error('No unique component label available.');
}
