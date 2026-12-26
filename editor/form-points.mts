import {
  cabinetVersion,
  inspectShell,
  type Cabinet,
  type Station,
  type Shell,
} from './cabinet-model.mjs';
import { adjustReturnTrim } from './trim-geometry.mjs';
export function ends(s: Shell) {
  if (s.base === null || s.front === null || s.rearY === null || s.run === null) return null;
  return { floor: { y: s.base, z: 0 }, ledge: { y: s.rearY + s.run, z: s.front } };
}

// A flush edge is a constraint on its adjoining point. Detached points
// retain the position entered by the builder.
export function followFront(previous: Shell, next: Shell): Shell {
  const a = ends(previous),
    b = ends(next);
  if (!a || !b || !next.returns || next.returns !== previous.returns) return next;
  const points = next.returns.map((p, i, all) => {
    if (i === 0 && p.y === a.floor.y && p.y !== b.floor.y) return { ...p, y: b.floor.y };
    if (i === all.length - 1 && p.y === a.ledge.y && p.y !== b.ledge.y)
      return { ...p, y: b.ledge.y };
    return p;
  });
  return { ...next, returns: points };
}
export function reshape(c: Cabinet, points: Station[], index: number, delta: 1 | -1 | 0 = 0) {
  const shell = { ...c.shell };
  if (points.length) shell.returns = points;
  else delete shell.returns;
  inspectShell(shell);
  const next = { ...(delta ? adjustReturnTrim(c, index, delta) : c), shell };
  return { ...next, schemaVersion: cabinetVersion(next) };
}
export function squareFront(c: Cabinet) {
  const edge = ends(c.shell);
  if (!edge || edge.ledge.y <= edge.floor.y)
    throw Error('Reduce Base depth below the player edge depth first.');
  const z = edge.ledge.z - Math.min(4, edge.ledge.z / 3);
  let cleared = c;
  for (let i = (c.shell.returns?.length ?? 0) - 1; i >= 0; i--)
    cleared = adjustReturnTrim(cleared, i, -1);
  return reshape(
    cleared,
    [
      { y: edge.floor.y, z },
      { y: edge.ledge.y, z },
    ],
    0,
  );
}
