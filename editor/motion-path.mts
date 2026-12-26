import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { positioned, segmentBounds } from './enclosure-service.mjs';
import { frame, geometry } from './equipment-geometry.mjs';
import type { DisplayMotion } from './motion-model.mjs';

import type { Motion } from './mount-fit.mjs';
const radians = Math.PI / 180;
const sub = (a: Point3, b: Point3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

type Frame = (right: number, up: number, behind: number) => Point3;
function prism(map: Frame, w: number, h: number, start: number, end: number) {
  return [start, end].flatMap((d) => [
    map(-w / 2, h / 2, d),
    map(w / 2, h / 2, d),
    map(w / 2, -h / 2, d),
    map(-w / 2, -h / 2, d),
  ]);
}

// The Equipment pose always describes play (t = 1). A closing hinge and
// vertical lift reuse the enclosure engine. For a turntable, rotate in the
// display plane, preserving each corner's signed depth along the tilted axis.
function movement(m: DisplayMotion, map: Frame, tilt: number) {
  const { travel, kind, pivotX, pivotUp, pivotBehind } = m;
  const turn = kind === 'rotation',
    lift = kind === 'lift';
  if (travel === null || (!lift && (pivotUp === null || pivotBehind === null || pivotX === null)))
    return null;
  const pivot = map(pivotX ?? 0, pivotUp ?? 0, pivotBehind ?? 0);
  const s = Math.sin(tilt * radians),
    c = Math.cos(tilt * radians);
  const local = (p: Point3) => {
    if (!turn) return p;
    const { x, y, z } = sub(p, pivot);
    return { x: c * y + s * z, y: x, z: -s * y + c * z };
  };
  const world = (p: Point3) =>
    turn ? { x: pivot.x + p.y, y: pivot.y + c * p.x - s * p.z, z: pivot.z + s * p.x + c * p.z } : p;
  const path: Motion = lift
    ? { kind: 'translation', dx: 0, dy: 0, dz: -travel }
    : {
        kind: 'hinge',
        style: 'continuous',
        axis: 'x',
        pivotY: turn ? 0 : pivot.y,
        pivotZ: turn ? 0 : pivot.z,
        openDegrees: turn ? travel : -travel,
        stopDegrees: m.stop,
      };
  const at = (p: Point3, t: number) => (t === 1 ? p : world(positioned(local(p), path, 1 - t)));
  function swept(points: Point3[], a = 0, b = 1) {
    if (!turn) return segmentBounds(points, path, 1 - b, 1 - a);
    // Bound each corner independently before undoing tilt. Its axial
    // coordinate is constant, so these bounds include every interior extremum.
    return bounds(
      points.flatMap((p) =>
        [segmentBounds([local(p)], path, 1 - b, 1 - a)].flatMap(({ min, max }) =>
          [min, max].map(world),
        ),
      ),
    );
  }
  const radius = (p: Point3) => {
    const q = local(p);
    return path.kind === 'translation' ? 0 : Math.hypot(q.y - path.pivotY, q.z - path.pivotZ);
  };
  const length = (p: Point3) => (lift ? travel : radius(p) * radians * Math.abs(travel));
  return {
    at,
    sweepOf: swept,
    pivot,
    radius,
    length,
    angle: lift ? 0 : Math.abs(travel) * radians,
  };
}

export function motionLayout(c: Cabinet) {
  const m = c.motion,
    d = c.equipment?.display;
  if (!m || !d || !c.equipment) return null;
  const { width, height, depth, tilt } = d.body,
    map = frame(d.body);
  if (!map || !width || !height || !depth || tilt === null) return null;
  const path = movement(m, map, tilt);
  if (!path) return null;
  const rim = m.rim ?? 0,
    outerWidth = width + 2 * rim,
    outerHeight = height + 2 * rim,
    back = depth + (m.backing ?? 0);
  const panel = prism(map, outerWidth, outerHeight, 0, back);
  const eq = geometry(c.equipment).parts;
  const image = eq.find((p) => p.role === 'image')?.points ?? [];
  const plug = eq.find((p) => p.owner === 'display' && p.label === 'Connector')?.points ?? [];
  const bracket = eq.find((p) => p.owner === 'display' && p.role === 'bracket')?.points ?? [];
  const service = m.service ? prism(map, outerWidth, outerHeight, back, back + m.service) : [];
  const { driveWidth, driveDepth, driveHeight, driveBehind } = m;
  const drive =
    driveWidth &&
    driveDepth &&
    driveHeight &&
    driveBehind !== null &&
    m.pivotX !== null &&
    m.pivotUp !== null &&
    m.pivotBehind !== null
      ? prism(
          (x, z, behind) => ({
            x: path.pivot.x + x,
            y: path.pivot.y - behind,
            z: path.pivot.z + z - (m.kind === 'lift' ? (m.travel ?? 0) / 2 : 0),
          }),
          driveWidth,
          driveHeight,
          driveBehind,
          driveBehind + driveDepth,
        )
      : [];
  const moving = [...panel, ...plug, ...bracket];
  const play = bounds(moving),
    stowed = bounds(moving.map((p) => path.at(p, 0))),
    swept = path.sweepOf(moving);
  return { panel, image, plug, bracket, service, drive, play, stowed, swept, ...path };
}
export type MotionLayout = NonNullable<ReturnType<typeof motionLayout>>;
export function movedImage(c: Cabinet, t: number): Point3[] | null {
  const scene = motionLayout(c);
  return scene?.image.length ? scene.image.map((p) => scene.at(p, t)) : null;
}
