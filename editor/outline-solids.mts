import { previewOffset } from './equipment-model.mjs';
import { cabinetGeometry, customLayer } from './cabinet-geometry.mjs';
import { inspectShell, type Cabinet, type Station } from './cabinet-model.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { transform } from './mount-fit.mjs';
import { Geo, signedArea, type Anchor } from './outline-math.mjs';

export interface OutlineSolid {
  top: Point3[];
  bottom: Point3[];
  extents: Bounds3;
  face: { origin: Point3; right: Point3; down: Point3; width: number; depth: number };
}
export interface OutlineSolids {
  side: Station[] | null;
  sideExtents: Bounds3 | null;
  box: OutlineSolid | null;
  top: OutlineSolid | null;
}

// The editor accepts both winding directions. Face culling and the shell
// edge renderer both require counterclockwise points in the working plane.
// Curves are tessellated only for drawing. Use their analytic extrema for fit.
function perimeter(path: Anchor[]) {
  const points = Geo.flatten(path, 0.008);
  return signedArea(path) < 0 ? points.reverse() : points;
}

function extrude(
  path: Anchor[],
  point: (x: number, y: number, h: number) => Point3,
  from: number,
  to: number,
): OutlineSolid {
  const edge = perimeter(path);
  const { x, y, w, h } = Geo.bounds(path);
  // The only rotation is pitch around X. For each world axis its extrema
  // occur at one of the (unrotated) plan limits and one of the two levels.
  const extrema = [from, to].flatMap((level) => [point(x, y, level), point(x + w, y + h, level)]);
  return {
    top: edge.map((p) => point(p.x, p.y, to)),
    bottom: edge.map((p) => point(p.x, p.y, from)),
    extents: bounds(extrema),
    face: {
      origin: point(x, y, to),
      right: point(x + w, y, to),
      down: point(x, y + h, to),
      width: w,
      depth: h,
    },
  };
}

// Local centerline measured from the left outside face and the rear of
// the sloping ledge, shared by the editor overlays and both projections.
export function outlineOrigin(c: Cabinet): { x: number; y: number } | null {
  const { width, left, right } = c.shell;
  if (width === null) return null;
  if (c.mount) {
    const { source, at } = c.mount;
    const receiver =
      source.kind === 'arcade-builders-dock'
        ? source.receiver.width
        : source.body.kind === 'rectangular'
          ? source.body.width
          : source.source.design.panel.width;
    return receiver === null ? null : { x: at.x + receiver / 2, y: at.y };
  }
  if (c.source && c.surfaces?.preview && left !== null && right !== null) {
    const panel = c.source.design.panel.width;
    return { x: previewOffset(c, width, left, right, panel) + panel / 2, y: 0 };
  }
  return { x: width / 2, y: 0 };
}

// The reference ledge remains the mating datum. A new perimeter never
// stretches or recenters the controls, dock, screen or inherited shell grips.
export function outlineSolids(c: Cabinet): OutlineSolids {
  const result: OutlineSolids = { side: null, sideExtents: null, box: null, top: null };
  if (!c.geometry?.custom.length) return result;
  const g = cabinetGeometry(c);
  if (!g) return result;
  const { width, rearY, rear } = c.shell;
  if (customLayer(c, 'side')) {
    result.side = perimeter(g.side).map(({ x, y }) => ({ y: x, z: y }));
    const { x, y, w, h } = Geo.bounds(g.side);
    if (width !== null)
      result.sideExtents = { min: { x: 0, y: x, z: y }, max: { x: width, y: x + w, z: y + h } };
  }
  const { pitch } = inspectShell(c.shell);
  if (width === null || pitch === null || rearY === null || rear === null) return result;
  const mount = c.mount;
  const players = mount ? undefined : c.players;
  const lift = players ? players.lift : 0;
  const rise = players ? players.rise : 0;
  if (lift === null || rise === null) return result;
  const origin = outlineOrigin(c);
  if (!origin) return result;
  const center = transform({ x: 0, y: rearY, z: rear + lift + rise }, pitch, {
    ...origin,
    z: mount?.at.z ?? 0,
  });
  const offset = players?.mode === 'removable' ? players.thickness : 0;
  if (offset === null) return result;
  const point = (x: number, y: number, h: number) =>
    transform(center, pitch, { x, y, z: h + offset });
  const lid = customLayer(c, 'top');
  const thickness = lid ? g.thickness : (players?.thickness ?? 0);
  if (customLayer(c, 'box'))
    result.box = extrude(g.box, point, -g.height, -Math.min(g.height, thickness));
  if (lid) result.top = extrude(g.top, point, -g.thickness, 0);
  return result;
}

// Reserve the full outline bounds when checking service and motion. A hit
// needs inspection: curved corners and an open box can leave usable space.
export function outlineObstacles(c: Cabinet) {
  const solids = outlineSolids(c);
  const bodies: { owner: string; label: string; box: Bounds3; excl: boolean }[] = [];
  let incomplete = false;
  for (const key of ['box', 'top'] as const) {
    if (!customLayer(c, key)) continue;
    const solid = solids[key];
    if (solid)
      bodies.push({
        owner: '@outline:' + key,
        label: 'Controller ' + key + ' envelope',
        box: solid.extents,
        excl: false,
      });
    else incomplete = true;
  }
  return {
    bodies,
    incomplete,
    side: solids.sideExtents,
    replacesDeck: !c.mount && customLayer(c, 'top'),
  };
}

// Shell stations remain part of the assembly even when the sheets shrink.
// Include projections beyond them in both passage and packed-size reviews.
export function outlineBounds(c: Cabinet) {
  const { sideExtents, box, top } = outlineSolids(c);
  return [sideExtents, box?.extents, top?.extents].filter((v): v is Bounds3 => !!v);
}
