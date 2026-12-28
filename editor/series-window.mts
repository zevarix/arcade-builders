import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { frame, margins } from './equipment-geometry.mjs';
import type { Point3, Bounds3 } from './enclosure-geometry.mjs';
import type { PlayerStation, Posture } from './station-model.mjs';

// Work in the real deck plane. The bezel opening is a viewing reference,
// not a machining contour. Compare all four projected edges to the deck.
export function aperture(c: Cabinet) {
  const d = c.equipment?.display,
    l = c.players;
  const { rearY, rear, width } = c.shell;
  const { pitch } = inspectShell(c.shell);
  if (
    !l?.width ||
    !l.depth ||
    !l.thickness ||
    l.lift === null ||
    l.rise === null ||
    !d?.cover ||
    d.body.tilt === null ||
    d.body.tilt < 60 ||
    rearY === null ||
    rear === null ||
    width === null ||
    pitch === null
  )
    return null;
  const { opening, thickness, gap } = d.cover;
  const border = margins(d.cover.size, opening);
  if (!border || border.some((value) => value < 0)) return null;
  const { x, up, width: w, height: h } = opening;
  const point = frame(d.body);
  if (!point || !w || !h || x === null || up === null || thickness === null || gap === null)
    return null;
  const t = (pitch * Math.PI) / 180,
    cs = Math.cos(t),
    sn = Math.sin(t);
  const left = (width - l.width) / 2;
  const z = rear + l.lift + l.rise,
    top = l.mode === 'integrated' ? 0 : l.thickness;
  const u = (p: Point3) => (p.y - rearY) * cs - (p.z - z) * sn;
  const v = (p: Point3) => (p.y - rearY) * sn + (p.z - z) * cs - top;
  const from = (x: number, s: number) => ({
    x,
    y: rearY + s * cs + top * sn,
    z: z - s * sn + top * cs,
  });
  const a = point(x - w / 2, up + h / 2, -gap - thickness),
    b = point(x + w / 2, up - h / 2, -gap - thickness);
  const first = u(a),
    last = u(b);
  if (
    a.x < left ||
    b.x > left + l.width ||
    first < 0 ||
    last > l.depth ||
    last <= first ||
    v(a) > 1e-6 ||
    v(b) > 1e-6
  )
    return null;
  return {
    a,
    b,
    u,
    v,
    first,
    last,
    offset: l.thickness,
    overlaps(x: number, s: number, r: number) {
      // Nearest point on the projected rectangle, in deck coordinates.
      const dx = Math.max(a.x - left - x, x + left - b.x, 0),
        ds = Math.max(first - s, s - last, 0);
      return Math.hypot(dx, ds) < r - 1e-6;
    },
    points: [from(a.x, first), from(b.x, first), from(b.x, last), from(a.x, last)],
  };
}
export function playingWindow(c: Cabinet): Point3[] {
  return aperture(c)?.points ?? [];
}

// To clear the viewing window the sightline must pass through the opening
// on both faces of the deck. This also catches an offset or undersized bezel.
export function sightThrough(f: ReturnType<typeof aperture>, eye: Point3, target: Point3) {
  if (!f) return false;
  const first = f.v(eye),
    last = f.v(target);
  if (first <= 0 || last > 0) return false;
  return [0, -f.offset].every((depth) => {
    const t = Math.min(1, (first - depth) / (first - last)),
      x = eye.x + t * (target.x - eye.x),
      s = f.u(eye) + t * (f.u(target) - f.u(eye));
    return x > f.a.x && x < f.b.x && s > f.first && s < f.last;
  });
}

export function sideways(p: PlayerStation) {
  const angle = Math.abs(p.angle ?? 0);
  return angle > 45 && angle < 135;
}

// Approach dimensions are measured from the nearest facing deck edge.
// Facing +90° puts the player on the left, facing −90° on the right.
// Small fan angles still approach the front edge as before.
export function seatSpace(
  p: PlayerStation,
  mode: Posture,
  anchor: Point3,
  top: Point3[],
  floor: number | null,
) {
  const m = p[mode],
    angle = p.angle ?? 0;
  const side = sideways(p),
    rear = Math.abs(angle) >= 135;
  const sign = side ? (angle > 0 ? -1 : 1) : rear ? -1 : 1;
  const edge = top[side ? (sign === 1 ? 1 : 0) : rear ? 0 : 2];
  const areas: { name: string; box: Bounds3 }[] = [];
  if (!edge || floor === null || m.offset === null) return { areas, eye: null, shoulder: null };
  const center = side ? anchor.y - sign * m.offset : anchor.x + sign * m.offset;
  const xy = (distance: number, offset: number) =>
    side
      ? { x: edge.x + sign * distance, y: center + offset }
      : { x: center + offset, y: edge.y + sign * distance };
  const point = (height: number | null) =>
    height === null || m.distance === null ? null : { ...xy(m.distance, 0), z: floor + height };
  function area(name: string, from: number | null, to: number | null, height: number | null) {
    if (!m.width || !height || from === null || to === null || from >= to || floor === null) return;
    const min = xy(sign === 1 ? from : to, -m.width / 2),
      max = xy(sign === 1 ? to : from, m.width / 2);
    areas.push({ name, box: { min: { ...min, z: floor }, max: { ...max, z: floor + height } } });
  }
  area('Approach', 0, m.approach, m.shoulder);
  area('Knee room', m.kneeDepth ? -m.kneeDepth : null, 0, m.kneeHeight);
  area('Toe room', m.toeDepth ? -m.toeDepth : null, 0, m.toeHeight);
  return { areas, eye: point(m.eye), shoulder: point(m.shoulder) };
}

export function shoulderWidth(p: PlayerStation, shoulder: Point3) {
  const half = (p[p.posture].span ?? 0) / 2;
  return [-half, half].map((s) =>
    sideways(p) ? { ...shoulder, y: shoulder.y + s } : { ...shoulder, x: shoulder.x + s },
  );
}
