import type { Cabinet } from './cabinet-model.mjs';
import { wallMounted, supportPrompt } from './series-model.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { accessoryGeometry, floorLevel } from './accessory-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { stationScene } from './station-geometry.mjs';

interface Piece {
  name: string;
  points: Point3[];
}
export function installationGeometry(c: Cabinet) {
  const parts: Piece[] = [],
    marks: Point3[] = [],
    art: Piece[] = [];
  const baseZ = -floorLevel(c).lift;
  const { width, base } = c.shell,
    i = c.installation;
  const dimensions = c.form;
  let incomplete = false;
  const box = (name: string, x: number, y: number, z: number, w: number, d: number, h: number) => {
    parts.push({
      name,
      points: [z, z + h].flatMap((z) => [
        { x, y, z },
        { x: x + w, y, z },
        { x: x + w, y: y + d, z },
        { x, y: y + d, z },
      ]),
    });
  };
  if (i && width !== null && base !== null) {
    switch (i.kind) {
      case 'wall':
        for (const z of [i.lower, i.upper])
          for (const s of [-1, 1]) marks.push({ x: (width + s * i.spacing) / 2, y: 0, z });
        break;
      case 'pedestal': {
        const w = dimensions?.supportWidth,
          d = dimensions?.supportDepth,
          h = dimensions?.supportHeight,
          o = dimensions?.overhang;
        if (w && d && h && o != null)
          box('Detachable pedestal', (width - w) / 2, base - o - d, baseZ - h, w, d, h);
        else incomplete = true;
        for (const x of [(width - i.spacing) / 2, (width + i.spacing) / 2, i.connector])
          marks.push({ x, y: i.offset, z: baseZ });
        break;
      }
      case 'driver': {
        const x = (width - i.seatWidth) / 2,
          y = base + i.seatGap,
          z = baseZ - (dimensions?.supportHeight ?? 0);
        const t = Math.min(i.seatDepth / 5, 2);
        box('Seat base', x, y, z, i.seatWidth, i.seatDepth, i.seatHeight);
        box('Seat back', x, y + i.seatDepth - t, z + i.seatHeight, i.seatWidth, t, i.backHeight);
        break;
      }
      case 'roller': {
        for (const q of stationScene(c)?.controls ?? []) {
          if (q.control.kind !== 'trackball' && q.control.kind !== 'spinner') continue;
          const w = i.plateWidth / 2,
            d = i.plateDepth / 2;
          art.push({
            name: 'Mounting plate',
            points: [q.at(-w, -d), q.at(w, -d), q.at(w, d), q.at(-w, d)],
          });
          const hand = Array.from({ length: 34 }, (_, j) => {
            const a = (Math.PI * (j % 17)) / 16 + (j > 16 ? Math.PI : 0);
            return q.at(
              i.handRadius * Math.cos(a),
              i.handRadius * Math.sin(a) - (j > 16 ? i.travel : 0),
            );
          });
          art.push({ name: 'Hand path', points: hand });
        }
      }
    }
  } else if (i) incomplete = true;
  const wall = i?.kind === 'wall' ? marks.map((p) => ({ ...p, y: -i.standoff })) : [];
  return { parts, marks, wall, art, incomplete, points: parts.flatMap((part) => part.points) };
}

export function pedals(c: Cabinet) {
  return (c.accessories ?? [])
    .filter((a) => a.kind === 'pedal' && a.face === 'floor')
    .map((a) => {
      const g = accessoryGeometry(c, a);
      const points = g ? [...g.footprint, ...g.inside, ...g.outside] : [];
      return { label: a.label, points, box: points.length ? bounds(points) : null };
    });
}

// Evaluate only the support that belongs to this installation. A wall
// attachment has no tabletop or base bearing footprint to compare.
export function checkBearing(
  c: Cabinet,
  sweep: Bounds3 | null,
  m: (n: number) => string,
  { unknown, conflict, note }: Record<'unknown' | 'conflict' | 'note', (message: string) => void>,
) {
  const f = c.form;
  if (!f) return;
  const { width, base } = c.shell;
  const support =
    f.supportWidth !== null ||
    f.supportDepth !== null ||
    f.kind === 'bartop' ||
    f.kind === 'case' ||
    !!f.supportHeight;
  if (wallMounted(c)) {
    if (f.supportHeight === null) unknown('Measure the mounted shell base above the room floor.');
    unknown(supportPrompt(c));
  } else if (support) {
    if (f.supportHeight === null) unknown('Measure the supporting surface above the room floor.');
    if (
      width === null ||
      base === null ||
      f.supportWidth === null ||
      f.supportDepth === null ||
      f.overhang === null
    )
      unknown('Measure the base and bearing surface, including its front offset.');
    else {
      const side = (width - f.supportWidth) / 2,
        rear = base - f.overhang - f.supportDepth;
      if (side > 0)
        conflict('Base extends ' + m(side) + ' beyond each side of the bearing surface.');
      if (rear > 0) conflict('Rear edge overhangs by ' + m(rear) + '.');
      if (f.overhang > 0) conflict('Front edge overhangs by ' + m(f.overhang) + '.');
      if (f.overhang >= base || f.overhang <= -f.supportDepth)
        conflict('Base misses the support completely.');
      if (sweep)
        note('Beyond front of support · ' + m(Math.max(0, sweep.max.y - base + f.overhang)));
    }
    if (c.installation?.kind !== 'pedestal') {
      if (!sweep || f.tableWidth === null || f.tableDepth === null)
        unknown('Measure usable table width and depth.');
      else {
        if (sweep.max.x - sweep.min.x > f.tableWidth || sweep.max.y - sweep.min.y > f.tableDepth)
          conflict('The operating footprint extends past the available tabletop.');
        if ((f.supportWidth ?? 0) > f.tableWidth || (f.supportDepth ?? 0) > f.tableDepth)
          conflict('Bearing surface exceeds available tabletop.');
      }
    }
  }
}
