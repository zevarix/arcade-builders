import { accessoryCuts, panelMounted, virtualPart, type Accessory } from './accessory-model.mjs';
import { bounds } from './enclosure-installed.mjs';
import type { Bounds3 } from './enclosure-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { frame } from './equipment-geometry.mjs';
import { previewOffset } from './equipment-model.mjs';

export interface AccessorySpace {
  role: 'service' | 'swing' | 'cable' | 'clearance' | 'lock' | 'box' | 'vent' | 'border' | 'adjust';
  points: Point3[];
}

interface Plane {
  point: (across: number, up: number, outward?: number) => Point3;
  span: number | null;
  tilt: number;
}

export interface AccessoryGeometry extends Plane {
  footprint: Point3[];
  outside: Point3[];
  inside: Point3[];
  spaces: AccessorySpace[];
}

// The shell origin is the underside of the base. Exterior floor items and
// sightlines use the floor below the tallest known loaded support. If some
// measurements are absent this is only the minimum lift, also used by transport.
export function supportHeight(p: Accessory) {
  return p.projection === null || p.inset === null ? null : p.projection - p.inset;
}
export function floorLevel(c: Cabinet) {
  const contacts = c.review?.contacts.map((p) => p.height) ?? [];
  for (const p of c.accessories ?? [])
    if (p.face === 'base' && (p.kind === 'caster' || p.kind === 'foot'))
      contacts.push(supportHeight(p));
  return {
    lift: Math.max(0, ...contacts.map((n) => n ?? 0)),
    incomplete: contacts.includes(null),
  };
}

// A light can reference the controller without moving the original control or
// losing the coordinates to restore when unlinked. Match visualController.
export function accessoryAnchor(c: Cabinet, p: Accessory) {
  const { x, up, inset } = p;
  if (inset === null) return null;
  if (p.kind === 'led' && p.face === 'deck' && p.control && !c.mount) {
    const design = c.source?.design,
      target = design?.parts.find((part) => part.id === p.control),
      { width, left, right } = c.shell;
    if (!design || !target || width === null || left === null || right === null) return null;
    return {
      x: previewOffset(c, width, left, right, design.panel.width) + target.x,
      up: target.y,
      inset: inset - design.panel.thickness,
    };
  }
  return x === null || up === null ? null : { x, up, inset };
}

// Generate an orthonormal frame from the two defining stations. Missing
// measurements on unrelated faces do not hide an otherwise measured part.
function plane(c: Cabinet, face: Accessory['face']): Plane | null {
  const { rearY, rear, run, front, base, rakeY, rakeZ, height, crownY, crownZ, width } = c.shell;
  function slope(y: number, z: number, dy: number, dz: number, sign = 1): Plane | null {
    const span = Math.hypot(dy, dz);
    if (!span) return null;
    const ny = (sign * dz) / span,
      nz = (-sign * dy) / span;
    return {
      span,
      tilt: (Math.atan2(nz, ny) * 180) / Math.PI,
      point: (x, u, d = 0) => ({
        x,
        y: y + (dy * u) / span + ny * d,
        z: z + (dz * u) / span + nz * d,
      }),
    };
  }
  switch (face) {
    case 'front':
      if (c.shell.returns?.[0] && base !== null) {
        const q = c.shell.returns[0];
        return slope(base, 0, q.y - base, q.z);
      }
      return base === null || rearY === null || run === null || front === null
        ? null
        : slope(base, 0, rearY + run - base, front);
    case 'display':
      return rearY === null || rear === null || rakeY === null || rakeZ === null
        ? null
        : slope(rearY, rear, rakeY - rearY, rakeZ - rear);
    case 'deck':
      return rearY === null || rear === null || run === null || front === null
        ? null
        : slope(rearY, rear, run, front - rear, -1);
    case 'marquee':
      return crownY === null || crownZ === null
        ? null
        : {
            point: (x, u, d = 0) => ({ x, y: crownY + d, z: crownZ + u }),
            span: height === null ? null : height - crownZ,
            tilt: 0,
          };
    case 'back':
    case 'inside':
      return { point: (x, z, d = 0) => ({ x, y: -d, z }), span: height, tilt: 0 };
    case 'right':
      return width === null
        ? null
        : { point: (y, z, d = 0) => ({ x: width + d, y, z }), span: null, tilt: 0 };
    case 'left':
      return { point: (y, z, d = 0) => ({ x: -d, y, z }), span: null, tilt: 0 };
    case 'base':
      return { point: (x, y, d = 0) => ({ x, y, z: -d }), span: base, tilt: 0 };
    case 'top':
      return height === null
        ? null
        : { point: (x, y, d = 0) => ({ x, y, z: height + d }), span: crownY, tilt: 0 };
    case 'floor': {
      if (base === null) return null;
      const { lift } = floorLevel(c);
      return {
        point: (x, u, z = 0) => ({ x, y: base + u, z: z - lift - (c.form?.supportHeight ?? 0) }),
        span: null,
        tilt: 0,
      };
    }
  }
}

export function activeScreen(c: Cabinet) {
  const d = c.equipment?.display;
  if (!d) return null;
  const { x, up, width, height } = d.active,
    map = frame(d.body);
  if (!map || x === null || up === null || width === null || height === null) return null;
  const center = map(x, up, 0);
  const corners = (border: number) => {
    const a = width / 2 + border,
      b = height / 2 + border;
    return [
      map(x - a, up + b, 0),
      map(x + a, up + b, 0),
      map(x + a, up - b, 0),
      map(x - a, up - b, 0),
    ];
  };
  return { center, corners };
}

// All quads use equipment order, upper left first. A prism starts with its
// outer quad. A known zero or an unknown thickness never creates a solid.
export function accessoryGeometry(c: Cabinet, p: Accessory): AccessoryGeometry | null {
  const anchor = accessoryAnchor(c, p),
    panel = plane(c, p.face);
  if (!anchor || !panel) return null;
  const { x, up, inset } = anchor;
  const point = (a: number, b: number, d = 0) => panel.point(x + a, up + b, d - inset);
  const spaces: AccessorySpace[] = [];
  const { width, height, projection, depth, removal, pull, clearance, swing } = p;
  const result: AccessoryGeometry = {
    ...panel,
    point,
    spaces,
    footprint: [],
    inside: [],
    outside: [],
  };
  if ((p.kind === 'sensor' || p.kind === 'bar') && p.border !== null) {
    const edge = activeScreen(c)?.corners(p.border);
    if (edge) spaces.push({ role: 'border', points: [...edge, ...edge] });
  }
  if (!width || !height) return result;
  const u = width / 2,
    v = height / 2;
  function quad(d: number, l = -u, r = u, b = -v, t = v) {
    return [point(l, t, d), point(r, t, d), point(r, b, d), point(l, b, d)];
  }
  function box(outer: number, inner: number, l = -u, r = u, b = -v, t = v) {
    return [...quad(outer, l, r, b, t), ...quad(inner, l, r, b, t)];
  }
  function add(role: AccessorySpace['role'], points: Point3[]) {
    spaces.push({ role, points });
  }
  result.footprint = quad(0);
  if (projection) result.outside = box(projection, 0);
  if (depth) result.inside = box(0, -depth);

  // Keep the cash box distinct from the mechanism. Cable and ventilation
  // allowances start at the innermost measured surface.
  const extra = p.kind === 'coin' ? p.boxDepth : 0;
  const rear = depth === null || extra === null ? null : -depth - extra;
  if (depth !== null && extra) add('box', box(-depth, -depth - extra));
  if (rear !== null) {
    if (p.cable && p.face !== 'floor') add('cable', box(rear, rear - p.cable));
    if (p.vent) add('vent', box(rear, rear - p.vent));
    if (pull && removal === 'in') add('service', box(rear, rear - pull));
  }
  if (projection !== null) {
    if (p.cable && p.face === 'floor') add('cable', box(projection, 0, -u, u, -v - p.cable, -v));
    if (p.kind === 'caster') {
      // A swivel and its brake need space around the body. Never extend
      // these allowances below the floor or include them as solid hardware.
      const margin = (role: 'lock' | 'clearance', gap: number, inner = 0) =>
        add(role, box(projection, inner, -u - gap, u + gap, -v - gap, v + gap));
      if (clearance) {
        // Keep the allowance around a measured inner body even when the
        // builder updates or copies the brake setting on a legacy caster.
        const inner = rear !== null ? rear - clearance : 0;
        margin('clearance', clearance, inner);
      }
      if (p.brake !== 'none' && p.lockSpace) margin('lock', (clearance ?? 0) + p.lockSpace);
    } else if (p.lockSpace) add('lock', box(projection + p.lockSpace, projection));
    if (p.adjust) add('adjust', box(projection + p.adjust, projection));
    if (pull && removal === 'out') add('service', box(projection + pull, projection));
    if (swing) {
      // Conservative left-edge sweep. Past 90° the door can also reach left.
      const angle = (Math.min(180, swing) * Math.PI) / 180;
      const reach = width * Math.sin(Math.min(Math.PI / 2, angle));
      const left = -u + Math.min(0, width * Math.cos(angle));
      add('swing', box(projection + reach, projection, left));
    }
    if (rear !== null) {
      if (clearance && p.kind !== 'caster')
        add(
          'clearance',
          box(
            projection + clearance,
            rear - clearance,
            -u - clearance,
            u + clearance,
            -v - clearance,
            v + clearance,
          ),
        );
      if (pull) {
        if (removal === 'left') add('service', box(projection, rear, -u - pull, -u));
        if (removal === 'right') add('service', box(projection, rear, u, u + pull));
        if (removal === 'up') add('service', box(projection, rear, -u, u, v, v + pull));
        if (removal === 'down') add('service', box(projection, rear, -u, u, -v - pull, -v));
      }
    }
  }
  return result;
}

// Physical obstacles and transport bounds share measured bodies, including
// the collection box. Clearance zones stay empty and floor items stay behind.
export function attachedHardware(c: Cabinet) {
  const bodies: { owner: string; label: string; box: Bounds3; excl: boolean }[] = [];
  let incomplete = false;
  for (const p of c.accessories ?? []) {
    if (virtualPart(p.kind) || p.face === 'floor') continue;
    const g = accessoryGeometry(c, p);
    if (
      !g?.footprint.length ||
      p.projection === null ||
      p.depth === null ||
      (p.kind === 'coin' && p.boxDepth === null)
    )
      incomplete = true;
    if (!g?.footprint.length) continue;
    const points = [
      ...g.footprint,
      ...g.outside,
      ...g.inside,
      ...g.spaces.filter((s) => s.role === 'box').flatMap((s) => s.points),
    ];
    bodies.push({ owner: '@part:' + p.id, label: p.label, box: bounds(points), excl: false });
  }
  return { bodies, incomplete, lift: floorLevel(c).lift };
}

// Top view. The axle trails the swivel axis. Rotating the far corner of
// each rectangular envelope gives the outer radius for a complete turn.
export function casterSweep(p: Accessory) {
  const { trail, wheelDiameter, wheelWidth, pedalTip, pedalWidth, pivotX, pivotY } = p;
  const wheel =
    trail != null && wheelDiameter && wheelWidth
      ? Math.hypot(trail + wheelDiameter / 2, wheelWidth / 2)
      : null;
  const pedal =
    p.brake !== 'none' && pedalTip && pedalWidth ? Math.hypot(pedalTip, pedalWidth / 2) : null;
  const access = pedal !== null && p.lockSpace !== null ? pedal + p.lockSpace : null;
  const pivot = pivotX != null && pivotY != null ? { x: pivotX, y: pivotY } : null;
  return { wheel, pedal, access, pivot };
}

export function coverFit(p: Accessory) {
  const cut = p.mount === 'opening' && panelMounted(p);
  const { width, height, openingWidth: w, openingHeight: h, depth, inset } = p;
  const horizontal = cut && width && w ? (width - w) / 2 : null;
  const vertical = cut && height && h ? (height - h) / 2 : null;
  const holes = accessoryCuts(p).filter((q) => q.kind === 'fastener');
  // Minimum intact web from a round hole rim to either the opening, cover
  // perimeter, or an adjacent fastener. Overlap is separately reported.
  let web: number | null = null;
  if (cut && width && height && w && h && holes.length) {
    web = Math.min(
      ...holes.map((q) => {
        const x = Math.abs(q.x),
          y = Math.abs(q.y);
        return (
          Math.min(
            width / 2 - x,
            height / 2 - y,
            Math.hypot(Math.max(0, x - w / 2), Math.max(0, y - h / 2)),
            ...holes
              .filter((o) => q !== o)
              .map((o) => Math.hypot(o.x - q.x, o.y - q.y) - o.width / 2),
          ) -
          q.width / 2
        );
      }),
    );
  }
  const travel = depth !== null && inset !== null ? depth + inset : null;
  return { horizontal, vertical, web, travel };
}
