import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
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
  return { parts, marks, art, incomplete, points: parts.flatMap((part) => part.points) };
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
