import { floorLevel } from './accessory-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { DisplayStandArrangement } from './display-stand-model.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { boxPoints, frame, geometry, type Part } from './equipment-geometry.mjs';

export type StandRole = 'post' | 'base' | 'bracket' | 'attachment' | 'cover' | 'service';

export interface StandPart extends Part {
  owner: 'stand';
  role: 'stand' | 'bracket' | 'space';
  standRole: StandRole;
  structural: boolean;
  reference: boolean;
  travelsWithCabinet: boolean;
}

export interface StandFloor {
  z: number | null;
  lift: number;
  supportHeight: number | null;
  incomplete: boolean;
}

export type Box3 = Bounds3;

export interface StandGeometry {
  active: boolean;
  arrangement: DisplayStandArrangement | null;
  parts: StandPart[];
  missing: string[];
  route: Point3[];
  setupBox: Box3 | null;
  cabinetTransportBox: Box3 | null;
  separateTransportBox: Box3 | null;
  incomplete: boolean;
  displayRearY: number | null;
  postFrontY: number | null;
  postRearY: number | null;
  floorZ: number | null;
}

export interface CabinetEquipment extends ReturnType<typeof geometry> {
  stand: StandGeometry;
  allParts: Part[];
}

const clean = (n: number) => (n === 0 ? 0 : n);
const cleanPoint = (p: Point3): Point3 => ({ x: clean(p.x), y: clean(p.y), z: clean(p.z) });

function aabb(
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): Point3[] {
  const x0 = clean(minX),
    x1 = clean(maxX),
    y0 = clean(minY),
    y1 = clean(maxY),
    z0 = clean(minZ),
    z1 = clean(maxZ);
  return [
    { x: x0, y: y1, z: z1 },
    { x: x1, y: y1, z: z1 },
    { x: x1, y: y1, z: z0 },
    { x: x0, y: y1, z: z0 },
    { x: x0, y: y0, z: z1 },
    { x: x1, y: y0, z: z1 },
    { x: x1, y: y0, z: z0 },
    { x: x0, y: y0, z: z0 },
  ];
}

// Computes the room floor Z plane once in shell coordinates.
// Rear TV stands never feed back into floorLevel(c) or cabinet lift.
export function standFloorZ(c: Cabinet): StandFloor {
  const floor = floorLevel(c);
  const supportHeight = c.form ? c.form.supportHeight : 0;
  const incomplete = floor.incomplete || supportHeight === null;
  return {
    z: incomplete ? null : clean(-floor.lift - supportHeight),
    lift: clean(floor.lift),
    supportHeight,
    incomplete,
  };
}

function addRoute(route: Point3[], raw: Point3) {
  const p = cleanPoint(raw);
  const prev = route.at(-1);
  if (prev && Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) <= 1e-9) return;
  route.push(p);
}

export function standGeometry(c: Cabinet): StandGeometry {
  const d = c.equipment?.display;
  const stand = d?.external ? d.stand : undefined;
  if (!d || !stand) {
    return {
      active: false,
      arrangement: null,
      parts: [],
      missing: [],
      route: [],
      setupBox: null,
      cabinetTransportBox: null,
      separateTransportBox: null,
      incomplete: false,
      displayRearY: null,
      postFrontY: null,
      postRearY: null,
      floorZ: null,
    };
  }

  const {
    arrangement,
    kind,
    setback,
    offsetX,
    postCount,
    postSpacing,
    postWidth,
    postDepth,
    postHeight,
    baseWidth,
    baseDepth,
    baseHeight,
    baseFrontOffset,
    bracketWidth,
    bracketHeight,
    bracketDepth,
    attachWidth,
    attachHeight,
    attachDepth,
    attachBottom,
    coverWidth,
    coverHeight,
    coverDepth,
    channelWidth,
    channelDepth,
    cableBend,
    rearService,
  } = stand;

  const parts: StandPart[] = [];
  const missing: string[] = [];
  const floorZ = standFloorZ(c).z;
  const attached = arrangement === 'attached';
  const isExample = kind === 'example';
  const offsetRef = isExample || offsetX === null;

  const pushPart = (
    label: string,
    role: StandPart['role'],
    standRole: StandRole,
    points: Point3[],
    tilt: number,
    structural: boolean,
    reference: boolean,
    travelsWithCabinet: boolean,
  ) => {
    parts.push({
      owner: 'stand',
      label,
      role,
      standRole,
      points: points.map(cleanPoint),
      tilt: clean(tilt),
      travel: null,
      structural,
      reference,
      travelsWithCabinet,
      ...(reference ? { minimum: true } : {}),
    });
  };

  const displayPoints = boxPoints(d.body);
  const displayRearY = displayPoints ? clean(Math.min(...displayPoints.map((p) => p.y))) : null;
  const map = frame(d.body);
  const mountPoint =
    map && d.body.depth !== null
      ? cleanPoint(map(d.datum.x ?? 0, d.datum.up ?? 0, d.body.depth))
      : null;

  const requiredChecks: [unknown, string][] = [
    [d.body.x, 'Display X position'],
    [map && d.body.depth !== null ? 1 : null, 'Display housing position'],
    [setback, 'Stand setback'],
    [offsetX, 'Stand X offset'],
    [postWidth, 'Post width'],
    [postDepth, 'Post depth'],
    [postHeight, 'Post height'],
    [postCount === 2 ? postSpacing : 1, 'Post spacing'],
    [bracketWidth, 'Bracket width'],
    [bracketHeight, 'Bracket height'],
    [bracketDepth, 'Bracket depth'],
    [channelWidth, 'Cable channel width'],
    [channelDepth, 'Cable channel depth'],
    [cableBend, 'Cable bend allowance'],
    [rearService, 'Rear service clearance'],
    ...(attached
      ? ([
          [attachWidth, 'Shell attachment width'],
          [attachHeight, 'Shell attachment height'],
          [attachDepth, 'Shell attachment depth'],
          [attachBottom, 'Shell attachment bottom'],
        ] as [unknown, string][])
      : ([
          [floorZ, 'Room floor height'],
          [baseWidth, 'Floor base width'],
          [baseDepth, 'Floor base depth'],
          [baseHeight, 'Floor base height'],
          [baseFrontOffset, 'Floor base front offset'],
        ] as [unknown, string][])),
  ];
  for (const [val, label] of requiredChecks) if (val === null) missing.push(label);

  const cx = d.body.x !== null ? clean(d.body.x + (offsetX ?? 0)) : null;
  const postFrontY = setback !== null ? clean(-setback) : null;
  const postRearY = setback !== null && postDepth !== null ? clean(-setback - postDepth) : null;

  // Vertical bounds for posts: shell Z for 'attached', room floor Z for 'floor'.
  let postBottomZ: number | null = null;
  let postTopZ: number | null = null;
  if (attached) {
    if (attachBottom !== null && postHeight !== null) {
      postBottomZ = clean(attachBottom);
      postTopZ = clean(attachBottom + postHeight);
    }
  } else if (floorZ !== null && postHeight !== null) {
    postBottomZ = clean(floorZ + (baseHeight ?? 0));
    postTopZ = clean(floorZ + postHeight);
    if (postTopZ <= postBottomZ) {
      missing.push('Post height above floor base');
      postBottomZ = null;
      postTopZ = null;
    }
  }

  let postsEmitted = false;
  let supportEmitted = false;
  let crossbarEmitted = false;
  let bracketEmitted = false;

  // Posts (single or paired).
  if (
    cx !== null &&
    postFrontY !== null &&
    postRearY !== null &&
    postWidth !== null &&
    postBottomZ !== null &&
    postTopZ !== null &&
    (postCount === 1 || postSpacing !== null)
  ) {
    postsEmitted = true;
    const ref = offsetRef || (!attached && baseHeight === null);
    const hw = postWidth / 2;
    const rows: [string, number][] =
      postCount === 1 || postSpacing === null
        ? [['Stand post', cx]]
        : [
            ['Stand post · left', cx - postSpacing / 2],
            ['Stand post · right', cx + postSpacing / 2],
          ];
    for (const [label, x] of rows)
      pushPart(
        label,
        'stand',
        'post',
        aabb(x - hw, x + hw, postRearY, postFrontY, postBottomZ, postTopZ),
        0,
        true,
        ref,
        attached,
      );
  }

  // Floor base ('floor' only).
  if (
    !attached &&
    floorZ !== null &&
    cx !== null &&
    postFrontY !== null &&
    baseWidth !== null &&
    baseDepth !== null &&
    baseHeight !== null &&
    baseFrontOffset !== null
  ) {
    supportEmitted = true;
    const fy = clean(postFrontY + baseFrontOffset);
    pushPart(
      'Stand floor base',
      'stand',
      'base',
      aabb(cx - baseWidth / 2, cx + baseWidth / 2, fy - baseDepth, fy, floorZ, floorZ + baseHeight),
      0,
      true,
      offsetRef,
      false,
    );
  }

  // Shell rear attachment ('attached' only).
  if (
    attached &&
    cx !== null &&
    attachWidth !== null &&
    attachHeight !== null &&
    attachDepth !== null &&
    attachBottom !== null
  ) {
    supportEmitted = true;
    pushPart(
      'Shell rear attachment',
      'stand',
      'attachment',
      aabb(
        cx - attachWidth / 2,
        cx + attachWidth / 2,
        -attachDepth,
        0,
        attachBottom,
        attachBottom + attachHeight,
      ),
      0,
      true,
      offsetRef,
      true,
    );
  }

  // Crossbar across posts at display mount height.
  const mountZ = mountPoint ? mountPoint.z : d.body.z;
  if (
    cx !== null &&
    postFrontY !== null &&
    postWidth !== null &&
    postDepth !== null &&
    mountZ !== null &&
    (bracketWidth !== null || (postCount === 2 && postSpacing !== null))
  ) {
    crossbarEmitted = true;
    const span = postCount === 2 && postSpacing !== null ? postSpacing + postWidth : postWidth;
    const bw = Math.max(span, bracketWidth ?? span);
    const bh = bracketHeight !== null ? Math.min(3, Math.max(1.5, bracketHeight * 0.25)) : 2.5;
    pushPart(
      'Stand crossbar',
      'bracket',
      'bracket',
      aabb(
        cx - bw / 2,
        cx + bw / 2,
        postFrontY - Math.min(postDepth, 1.5),
        postFrontY,
        mountZ - bh / 2,
        mountZ + bh / 2,
      ),
      0,
      true,
      offsetRef || bracketWidth === null || bracketHeight === null,
      attached,
    );
  }

  // Tilted TV mounting bracket in the display's local frame behind d.body.depth.
  if (
    map &&
    d.body.depth !== null &&
    d.body.tilt !== null &&
    bracketWidth !== null &&
    bracketHeight !== null &&
    bracketDepth !== null
  ) {
    bracketEmitted = true;
    const dx = d.datum.x ?? 0,
      dup = d.datum.up ?? 0,
      hw = bracketWidth / 2,
      hh = bracketHeight / 2;
    const quad = (behind: number) => [
      map(dx - hw, dup + hh, behind),
      map(dx + hw, dup + hh, behind),
      map(dx + hw, dup - hh, behind),
      map(dx - hw, dup - hh, behind),
    ];
    pushPart(
      'Display mounting bracket',
      'bracket',
      'bracket',
      [...quad(d.body.depth), ...quad(d.body.depth + bracketDepth)],
      d.body.tilt,
      true,
      isExample,
      attached,
    );
  }

  // Optional non-structural cable cover from shell rear Y = 0 to Y = -coverDepth.
  const anyCover = coverWidth !== null || coverHeight !== null || coverDepth !== null;
  let coverBottomZ: number | null = null;
  if (anyCover) {
    if (coverWidth === null) missing.push('Cable cover width');
    if (coverHeight === null) missing.push('Cable cover height');
    if (coverDepth === null) missing.push('Cable cover depth');
    const z0 = attached
      ? 0
      : floorZ !== null
        ? clean(Math.max(0, floorZ + (baseHeight ?? 0)))
        : null;
    if (
      z0 !== null &&
      cx !== null &&
      coverWidth !== null &&
      coverHeight !== null &&
      coverDepth !== null
    ) {
      coverBottomZ = z0;
      pushPart(
        'Cable cover (non-structural)',
        'stand',
        'cover',
        aabb(
          cx - coverWidth / 2,
          cx + coverWidth / 2,
          -coverDepth,
          0,
          coverBottomZ,
          coverBottomZ + coverHeight,
        ),
        0,
        false,
        offsetRef || (!attached && baseHeight === null),
        false,
      );
    }
  }

  const setupSolids = parts.filter((p) => p.role !== 'space');
  const setupPoints = [...(displayPoints ?? []), ...setupSolids.flatMap((p) => p.points)];
  const setupBox = setupPoints.length ? bounds(setupPoints) : null;

  // Rear service clearance zone behind rearmost stand/display Y plane.
  const setupComplete =
    !!displayPoints &&
    postsEmitted &&
    supportEmitted &&
    crossbarEmitted &&
    bracketEmitted &&
    (!anyCover || coverBottomZ !== null) &&
    (attached || floorZ !== null);
  if (rearService !== null && rearService > 0 && setupBox) {
    pushPart(
      'Rear service clearance',
      'space',
      'service',
      aabb(
        setupBox.min.x,
        setupBox.max.x,
        setupBox.min.y - rearService,
        setupBox.min.y,
        setupBox.min.z,
        setupBox.max.z,
      ),
      0,
      false,
      offsetRef || !setupComplete || setupSolids.some((p) => p.reference),
      false,
    );
  }

  const travelPoints = attached
    ? parts.filter((p) => p.travelsWithCabinet && p.structural).flatMap((p) => p.points)
    : [];
  const cabinetTransportBox = travelPoints.length ? bounds(travelPoints) : null;
  const separateTransportBox = attached ? (displayPoints ? bounds(displayPoints) : null) : setupBox;

  // Canonical 3D cable route polyline: display rear connector/datum -> post -> pedestal rear Y = 0.
  const route: Point3[] = [];
  const routeStart =
    map && d.body.depth !== null
      ? d.plug.x !== null && d.plug.up !== null && d.plug.behind !== null
        ? map(d.plug.x, d.plug.up, d.plug.behind)
        : d.datum.x !== null && d.datum.up !== null && d.datum.behind !== null
          ? map(d.datum.x, d.datum.up, d.datum.behind)
          : map(0, 0, d.body.depth)
      : null;
  if (
    routeStart &&
    cx !== null &&
    postFrontY !== null &&
    postWidth !== null &&
    postDepth !== null &&
    postBottomZ !== null &&
    postTopZ !== null &&
    (postCount === 1 || postSpacing !== null)
  ) {
    const px =
      postCount === 2 && postSpacing !== null
        ? clean(routeStart.x <= cx ? cx - postSpacing / 2 : cx + postSpacing / 2)
        : cx;
    const cy = clean(postFrontY - postDepth / 2);
    const entryZ = clean(Math.min(postTopZ, Math.max(postBottomZ, routeStart.z)));
    const shellH = c.shell.height;
    let pedZ =
      coverBottomZ !== null && coverHeight !== null
        ? clean(coverBottomZ + coverHeight / 2)
        : shellH !== null
          ? clean(Math.min(shellH * 0.35, Math.max(2, postBottomZ)))
          : clean(Math.max(0, postBottomZ));
    if (shellH !== null) pedZ = clean(Math.min(shellH, Math.max(0, pedZ)));
    const exitZ = clean(Math.max(postBottomZ, Math.min(pedZ, entryZ)));
    const entryX =
      coverBottomZ !== null &&
      coverWidth !== null &&
      coverHeight !== null &&
      Math.abs(px - cx) > coverWidth / 2
        ? cx
        : px;

    addRoute(route, routeStart);
    addRoute(route, { x: px, y: cy, z: entryZ });
    addRoute(route, { x: px, y: cy, z: exitZ });
    if (Math.abs(exitZ - pedZ) > 1e-8) addRoute(route, { x: px, y: cy, z: pedZ });
    if (Math.abs(entryX - px) > 1e-8) addRoute(route, { x: entryX, y: cy, z: pedZ });
    addRoute(route, { x: entryX, y: 0, z: pedZ });
  }

  return {
    active: true,
    arrangement,
    parts,
    missing,
    route,
    setupBox,
    cabinetTransportBox,
    separateTransportBox,
    incomplete: missing.length > 0,
    displayRearY,
    postFrontY,
    postRearY,
    floorZ,
  };
}

export function cabinetEquipment(c: Cabinet): CabinetEquipment {
  const base = c.equipment
    ? geometry(c.equipment)
    : { parts: [], missing: [], datum: null, boardBodyUnknown: false, boardIncomplete: false };
  const stand = standGeometry(c);
  return { ...base, stand, allParts: [...base.parts, ...stand.parts] };
}
