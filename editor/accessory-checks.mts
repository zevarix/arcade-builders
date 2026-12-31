import {
  casterSweep,
  coverFit,
  accessoryAnchor,
  accessoryGeometry,
  activeScreen,
  floorLevel,
  supportHeight,
  type AccessoryGeometry,
  type AccessorySpace,
} from './accessory-geometry.mjs';
import { accessoryCuts, isPC, virtualPart, type Accessory } from './accessory-model.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { cabinetEquipment } from './display-stand-geometry.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { profileContains, section, separation, type Part } from './equipment-geometry.mjs';
import { fitMount, inspectPath, type Motion } from './mount-fit.mjs';
import {
  boxCorners,
  doorSweepBounds,
  passageDimensions,
  reviewGeometry,
} from './review-geometry.mjs';

export interface AccessoryCheck {
  id: string;
  level: 'conflict' | 'unknown' | 'note';
  message: string;
}
type Add = (p: Accessory, level: AccessoryCheck['level'], message: string) => void;
const eps = 1e-7;
const rounded = (n: number) => Math.round(n * 100) / 100;
const controls = ['flipper', 'nudge', 'launch', 'fourWay', 'spinner', 'trackball', 'aux'];
const ports = ['usb', 'power', 'headphone', 'volume'];
const supports = (p: Accessory) => p.kind === 'caster' || p.kind === 'foot';
const electronic = (p: Accessory) =>
  p.lighting !== 'off' ||
  (isPC(p.kind) && p.kind !== 'tray') ||
  [
    ...controls,
    ...ports,
    'coin',
    'bar',
    'sensor',
    'pedal',
    'speaker',
    'amp',
    'sub',
    'kick',
    'lightbox',
    'driver',
    'supply',
  ].includes(p.kind);

function measurements(p: Accessory, g: AccessoryGeometry | null, add: Add) {
  const missing: string[] = [];
  const { kind, width, height, activeWidth, activeHeight, bezel } = p;
  if (!g) missing.push('position or reference face');
  if (!width || !height) missing.push('footprint');
  if (p.projection === null) missing.push('projection');
  if (!virtualPart(kind)) {
    if (p.depth === null) missing.push('inside depth');
    if (p.clearance === null)
      missing.push(kind === 'caster' ? 'swivel clearance' : 'edge and body clearance');
    if (kind === 'panel' && p.mount === 'opening') {
      const f = coverFit(p);
      if (f.horizontal === null || f.vertical === null || p.seatMin == null)
        missing.push('opening and required overlap');
      if (p.removal === 'in' && Math.max(f.horizontal ?? 0, f.vertical ?? 0) > eps)
        add(p, 'conflict', 'An overlapping cover cannot pass inward through the opening.');
      if (f.web !== null && p.webMin == null) missing.push('minimum fastener web');
      if (p.removal === 'out') {
        if (f.travel === null) missing.push('withdrawal depth');
        else if (p.pull !== null && (!p.pull || p.pull + eps < f.travel))
          add(p, 'conflict', 'Cover withdrawal stops before the back clears the face.');
      } else if (p.removal !== 'in') {
        if (f.travel && f.travel > eps)
          add(p, 'conflict', 'Withdraw the recessed portion before sliding the cover.');
        const run = p.removal === 'up' || p.removal === 'down' ? height : p.width;
        const opening =
          p.removal === 'up' || p.removal === 'down' ? p.openingHeight : p.openingWidth;
        if (run && opening && p.pull !== null && p.pull + eps < (run + opening) / 2)
          add(p, 'conflict', 'Sliding cover still blocks the opening.');
      }
    }
    if (kind === 'caster') {
      const sweep = casterSweep(p);
      if (!sweep.pivot || !sweep.wheel || p.face !== 'base')
        missing.push('bottom pivot and wheel sweep');
      if (p.brake !== 'none' && !sweep.pedal) missing.push('pedal sweep');
      if (p.wheelDiameter && p.projection !== null && p.wheelDiameter > p.projection + eps)
        add(p, 'conflict', 'Wheel diameter exceeds the loaded caster height.');
      if (
        sweep.pivot &&
        ((width && Math.abs(sweep.pivot.x) > width / 2 + eps) ||
          (height && Math.abs(sweep.pivot.y) > height / 2 + eps))
      )
        add(p, 'note', 'Check the pivot location outside the mounting footprint.');

      if (!p.brake || p.brake === 'unknown') missing.push('brake type');
      if (p.brake === 'none')
        add(p, 'note', 'No lock recorded. Verify restraint for play and service.');
      else if (p.lockSpace === null) missing.push('brake access');
      if (!p.loadNote?.trim()) missing.push('load evidence');
      if (p.mount === 'surface' && !p.fastener) missing.push('caster mounting pattern');
      add(
        p,
        'note',
        'Check actual swivel travel, brake access where fitted, loading, restraint and stability. Geometry alone cannot verify them.',
      );
    }
    if (!p.retention.trim() && p.face !== 'floor') missing.push('retention');
    if (electronic(p) || kind === 'holster') {
      if (p.cable === null) missing.push('cable space');
      if (!p.connector.trim()) missing.push('connector');
      if (!p.route.trim()) missing.push('route');
    }
    if (
      (isPC(kind) ||
        [
          ...controls,
          ...ports,
          'coin',
          'hatch',
          'holster',
          'stand',
          'kick',
          'lightbox',
          'panel',
          'cup',
          'speaker',
          'amp',
          'sub',
        ].includes(kind)) &&
      p.pull === null
    )
      missing.push('service travel');
    if (['coin', 'hatch', 'hinge'].includes(kind) && p.swing === null) missing.push('hinge swing');
    if (p.swing !== null && p.swing > 180) missing.push('hinge sweep beyond 180°');
    if (['coin', 'hatch', 'lock'].includes(kind) && p.lockSpace === null)
      missing.push('lock access');
    if (kind === 'coin') {
      if (p.mechanisms === null) missing.push('mechanism count');
      if (p.mechanisms === 0)
        add(p, 'conflict', 'A working coin door needs one or two mechanisms.');
      if (!p.boxDepth) missing.push('cash-box depth');
      if (
        p.removal === 'out' &&
        p.depth !== null &&
        p.boxDepth !== null &&
        p.pull !== null &&
        p.pull < p.depth + p.boxDepth - eps
      )
        add(p, 'conflict', 'Removal falls short of the mechanism and cash-box depth.');
    }
    if (
      isPC(kind) &&
      p.face === 'inside' &&
      p.removal === 'out' &&
      p.inset !== null &&
      p.depth !== null &&
      p.pull !== null &&
      p.pull < p.inset + p.depth - eps
    )
      add(p, 'note', 'Pull stops inside the shell. Check the full swap path and rear opening.');
    if (['kick', 'lightbox', 'graphic'].includes(kind)) {
      if (kind !== 'graphic' || activeWidth !== null || activeHeight !== null) {
        if (!activeWidth || !activeHeight || bezel === null) missing.push('active area or bezel');
        if (
          (width && activeWidth && activeWidth + 2 * (bezel ?? 0) > width + eps) ||
          (height && activeHeight && activeHeight + 2 * (bezel ?? 0) > height + eps)
        )
          add(p, 'conflict', 'Visible area and bezel exceed the footprint.');
      }
    }
    if (
      ((isPC(kind) && kind !== 'tray') || ['kick', 'lightbox', 'amp', 'supply'].includes(kind)) &&
      p.vent === null
    )
      missing.push('ventilation space');
    if (supports(p) || kind === 'handle') {
      if (p.load === null || p.rating === null) missing.push('load or rating');
      else if (p.load > p.rating + eps)
        add(p, 'conflict', 'Entered load exceeds the individual rating.');
      if (kind === 'foot' && p.adjust === null) missing.push('adjustment range');
    }
  } else if (p.face !== 'floor' || !p.projection)
    missing.push('floor position and reserved height');
  if (missing.length) add(p, 'unknown', 'Check ' + missing.join(', ') + '.');
}

function machining(p: Accessory, add: Add) {
  if (virtualPart(p.kind) || p.mount === 'free') return;
  if (p.face === 'floor' || p.face === 'inside') {
    if (p.mount !== 'surface' || p.fastener) add(p, 'unknown', 'No panel to receive these cuts.');
    return;
  }
  const cuts = accessoryCuts(p);
  const holes = cuts.filter((t) => t.kind === 'fastener');
  if (p.kind === 'panel' && p.mount === 'opening') {
    const f = coverFit(p);
    if (
      [f.horizontal, f.vertical].some((v) => v !== null && (v <= 0 || v + eps < (p.seatMin ?? 0)))
    )
      add(p, 'conflict', 'Cover overlap is missing or below the required minimum.');
    if (f.web !== null && (f.web <= eps || f.web + eps < (p.webMin ?? 0)))
      add(p, 'conflict', 'Insufficient fastener web at an opening, outer edge or hole.');
    if ((p.webMin != null || holes.length) && f.web === null)
      add(p, 'unknown', 'Measure cover, fasteners and opening for web check.');
    if ((p.seatMin != null || holes.length) && (f.horizontal === null || f.vertical === null))
      add(p, 'unknown', 'Measure cover and opening for overlap check.');
  }
  if ((p.mount === 'opening' || p.mount === 'bore') && !cuts.some((t) => t.kind === p.mount))
    add(p, 'unknown', 'Measure the selected opening or bore before cutting.');
  if ((p.fastener || p.pitchX || p.pitchY) && !holes.length)
    add(p, 'unknown', 'Measure fastener diameter and spacing.');
  for (const cut of cuts) {
    const margin = cut.kind === 'fastener' ? eps : -eps;
    if (
      (p.width && Math.abs(cut.x) + cut.width / 2 + margin >= p.width / 2) ||
      (p.height && Math.abs(cut.y) + cut.height / 2 + margin >= p.height / 2)
    ) {
      add(p, 'conflict', 'Cut beyond flange or fastener too close to its edge.');
      break;
    }
  }
  if (
    holes.some((a) =>
      cuts.some((b) => {
        if (a === b) return false;
        const x = Math.abs(a.x - b.x),
          y = Math.abs(a.y - b.y);
        return b.kind === 'opening'
          ? Math.hypot(Math.max(0, x - b.width / 2), Math.max(0, y - b.height / 2)) <=
              a.width / 2 + eps
          : Math.hypot(x, y) <= (a.width + b.width) / 2 + eps;
      }),
    )
  )
    add(p, 'conflict', 'Fastener holes touch or overlap another cut.');
}

// Use the same check for the part inspector and the panel's DXF release.
export function accessoryCutIssues(p: Accessory): string[] {
  const issues: string[] = [];
  machining(p, (_part, _level, message) => issues.push(message));
  return issues;
}

const names: Record<AccessorySpace['role'], string> = {
  box: 'cash box',
  service: 'removal path',
  clearance: 'clearance',
  cable: 'cable space',
  swing: 'swing envelope',
  vent: 'ventilation space',
  adjust: 'adjustment range',
  lock: 'lock access',
  border: 'screen border',
};
interface Volume extends Part {
  box: Bounds3;
}
interface Located {
  p: Accessory;
  g: AccessoryGeometry;
  body: Volume[];
  spaces: Volume[];
}
function volume(label: string, points: Point3[], tilt = 0, space = false): Volume {
  return {
    label,
    points,
    tilt,
    owner: label,
    role: space ? 'space' : 'module',
    travel: null,
    box: bounds(points),
  };
}

function locate(p: Accessory, g: AccessoryGeometry): Located {
  const body: Volume[] = [],
    spaces: Volume[] = [];
  if (g.outside.length) body.push(volume('projection', g.outside, g.tilt));
  if (g.inside.length) body.push(volume('inside body', g.inside, g.tilt));
  if (!body.length && g.footprint.length) body.push(volume('footprint', g.footprint, g.tilt));
  for (const { role, points } of g.spaces) {
    if (role === 'border') continue;
    const physical = role === 'box';
    (physical ? body : spaces).push(volume(names[role], points, g.tilt, !physical));
  }
  return { p, g, body, spaces };
}

function shellChecks(
  c: Cabinet,
  profile: ReturnType<typeof inspectShell>['profile'],
  item: Located,
  add: Add,
) {
  const { p, g } = item,
    anchor = accessoryAnchor(c, p);
  if (!anchor || !p.width || !p.height || p.face === 'floor') return;
  const { width, left, right } = c.shell,
    side = p.face === 'left' || p.face === 'right';
  const gap = p.clearance ?? 0;
  if (side) {
    if (!profile.length) add(p, 'unknown', 'Measure the side profile to check the edge.');
    else {
      const u = p.width / 2 + gap,
        v = p.height / 2 + gap;
      if (
        !profileContains(profile, [g.point(-u, v), g.point(u, v), g.point(u, -v), g.point(-u, -v)])
      )
        add(p, 'conflict', 'Footprint or clearance crosses the side edge.');
    }
  } else if (p.face !== 'inside') {
    const design =
      p.kind === 'led' && p.face === 'deck' && p.control && !c.mount ? c.source?.design : null;
    // Shell faces fit between the side sheets. A bound LED instead uses
    // the independent panel coordinates of its controller snapshot.
    const x = design?.parts.find((t) => t.id === p.control)?.x ?? anchor.x,
      up = anchor.up,
      minX = design ? 0 : left,
      maxX = design ? design.panel.width : width === null || right === null ? null : width - right,
      span = design?.panel.depth ?? g.span;
    if (minX === null || maxX === null || span === null)
      add(p, 'unknown', 'Measure the panel edges and side stock.');
    if (
      x < (minX ?? 0) + p.width / 2 + gap - eps ||
      up < p.height / 2 + gap - eps ||
      (maxX !== null && x + p.width / 2 + gap > maxX + eps) ||
      (span !== null && up + p.height / 2 + gap > span + eps)
    )
      add(p, 'conflict', 'Footprint or clearance crosses the panel edge.');
  }
  const inward = [
    ...item.body.filter((b) => p.face === 'inside' || b.label !== 'projection'),
    ...item.spaces.filter((v) => v.label === names.cable || v.label === names.vent),
  ];
  if (!inward.length) return;
  if (!profile.length || left === null || right === null || width === null)
    add(p, 'unknown', 'Complete the shell and side stock to check internal space.');
  for (const part of inward) {
    const { min, max } = part.box;
    let yz = side ? part.points.slice(0, 4) : section(part.points);
    // A linked control sits on the snapshot panel above the ledge. Only
    // the part of its body or wiring below that plane enters the shell.
    if (p.face === 'deck' && anchor.inset < 0) {
      const origin = g.point(0, 0, anchor.inset),
        t = (g.tilt * Math.PI) / 180,
        ny = Math.cos(t),
        nz = Math.sin(t);
      const offset = (v: Point3) => (v.y - origin.y) * ny + (v.z - origin.z) * nz;
      if (yz.every((v) => offset(v) >= -eps)) continue;
      yz = yz.map((v) => {
        const d = Math.max(0, offset(v));
        return { x: v.x, y: v.y - d * ny, z: v.z - d * nz };
      });
    }
    if (
      (p.face !== 'left' && left !== null && min.x < left - eps) ||
      (p.face !== 'right' && width !== null && right !== null && max.x > width - right + eps) ||
      (profile.length && !profileContains(profile, yz))
    ) {
      add(p, 'conflict', 'Check ' + part.label + ' against the shell profile and side stock.');
      break;
    }
  }
}

function overlap(a: Bounds3, b: Bounds3) {
  return (
    a.min.x < b.max.x - eps &&
    a.max.x > b.min.x + eps &&
    a.min.y < b.max.y - eps &&
    a.max.y > b.min.y + eps &&
    a.min.z < b.max.z - eps &&
    a.max.z > b.min.z + eps
  );
}
function hit(a: Volume, b: Volume) {
  return overlap(a.box, b.box) && ((a.tilt === 0 && b.tilt === 0) || separation(a, b) < -eps);
}
function pair(a: Located, b: Located, add: Add) {
  // Reserved spaces may be shared unless one is a modeled floor area.
  for (const u of [...a.body, ...a.spaces]) {
    const others = u.role === 'space' ? b.body : [...b.body, ...b.spaces];
    for (const v of others) {
      if (!hit(u, v)) continue;
      const note =
        (a.p.kind === 'grille' && b.p.kind === 'speaker') ||
        (b.p.kind === 'grille' && a.p.kind === 'speaker');
      const level = note ? 'note' : 'conflict';
      add(a.p, level, `Check ${u.label} against ${b.p.label} (${v.label}).`);
      add(b.p, level, `Check ${v.label} against ${a.p.label} (${u.label}).`);
      return;
    }
  }
  // Coplanar outlines can coincide when one part has no thickness.
  if (a.p.face !== b.p.face || !a.p.width || !b.p.width || !a.p.height || !b.p.height) return;
  const origin = a.g.point(0, 0),
    other = b.g.point(0, 0);
  const along = (end: Point3) =>
    Math.abs(
      (end.x - origin.x) * (other.x - origin.x) +
        (end.y - origin.y) * (other.y - origin.y) +
        (end.z - origin.z) * (other.z - origin.z),
    );
  if (
    along(a.g.point(0, 0, 1)) < eps &&
    along(a.g.point(1, 0)) < (a.p.width + b.p.width) / 2 - eps &&
    along(a.g.point(0, 1)) < (a.p.height + b.p.height) / 2 - eps
  ) {
    add(a.p, 'note', 'Footprint shares the mounting face with ' + b.p.label + '.');
    add(b.p, 'note', 'Footprint shares the mounting face with ' + a.p.label + '.');
  }
}

interface Travel {
  label: string;
  points: Point3[];
  motion: Motion;
}
function surroundings(c: Cabinet) {
  const fit = c.mount ? fitMount(c.shell, c.mount, c.equipment, c) : null;
  const review = reviewGeometry(c, fit);
  const equip = c.equipment ? cabinetEquipment(c) : null;
  const fixed: Volume[] = [],
    electrical: Volume[] = [],
    travel: Travel[] = [];
  const missing = new Set<string>();
  if (equip?.missing.length || equip?.stand.incomplete) missing.add('equipment dimensions');
  for (const part of equip?.allParts ?? []) {
    if (part.role === 'image') continue;
    const v = volume(
      part.label,
      part.points,
      part.tilt,
      part.role === 'space' || part.role === 'bay',
    );
    if (part.role === 'body') v.role = 'body';
    fixed.push(v);
    if (['module', 'body', 'screen'].includes(part.role)) electrical.push(v);
    if (part.travel)
      travel.push({ label: part.label + ' removal', points: part.points, motion: part.travel });
  }
  if (review.missing.length) missing.add('review dimensions');
  if (c.review?.vents.some((v) => v.kind !== 'exclusion' && v.path === null))
    missing.add('air paths');
  for (const part of review.parts) {
    const { points, label, role, tilt } = part;
    if (role === 'passage') continue;
    if (role === 'contact') {
      // Review draws contacts upward from floor zero. Here zero is the underside of the base.
      fixed.push(
        volume(
          label,
          points.map(({ x, y, z }) => ({ x, y, z: -z })),
        ),
      );
      continue;
    }
    if (role === 'removal') {
      if (part.travel) travel.push({ label: label + ' removal', points, motion: part.travel });
      continue;
    }
    fixed.push(volume(label, points, tilt, role === 'airpath' || role === 'exclusion'));
    if (role === 'door') {
      const door = c.review?.doors.find((d) => d.id === part.id);
      if (!door || (door.opening === 'hinged' ? door.swing : door.pull) === null)
        missing.add('door travel');
      else
        fixed.push(
          volume(label + ' sweep envelope', boxCorners(doorSweepBounds(points, door)), 0, true),
        );
    }
  }
  if (c.mount && !fit) missing.add('controller mount');
  for (const block of fit?.blocks ?? [])
    fixed.push(volume(block.label, boxCorners(bounds(block.points))));
  for (const item of fit?.items ?? []) {
    if (item.unknown.length) missing.add('controller mount or motion');
    if (item.envelope.length) {
      fixed.push(volume(item.label, boxCorners(bounds(item.envelope))));
      if (item.remove)
        travel.push({ label: item.label + ' removal', points: item.envelope, motion: item.remove });
    }
    for (const solid of item.solids) {
      if (solid.kind === 'footprint' || !solid.points.length) continue;
      const label = item.label + ' · ' + solid.label;
      if (!item.envelope.length || solid.kind === 'required-empty')
        fixed.push(
          volume(label, boxCorners(bounds(solid.points)), 0, solid.kind === 'required-empty'),
        );
      if (solid.moving && item.lid)
        travel.push({ label: label + ' lid motion', points: solid.points, motion: item.lid });
    }
    for (const zone of item.zones)
      fixed.push(volume(zone.label, boxCorners(bounds(zone.points)), 0, true));
  }
  return { fixed, travel, electrical, missing, assembled: review.assembled };
}
type Context = ReturnType<typeof surroundings>;

function conflicts(item: Located, ctx: Context, add: Add) {
  const { p, body, spaces } = item;
  const issues = new Set<string>();
  for (const other of ctx.fixed) {
    const target =
      body.find((b) => hit(b, other)) ??
      (other.role !== 'space' ? spaces.find((b) => hit(b, other)) : undefined);
    if (target) issues.add('Check ' + target.label + ' against ' + other.label + '.');
  }
  for (const move of ctx.travel) {
    if (
      body.some((b) => inspectPath(move.points, move.motion, (box) => overlap(b.box, box)) !== null)
    )
      issues.add('Check ' + move.label + ' path against the part envelope.');
  }
  for (const issue of issues) add(p, 'conflict', issue);
  if (ctx.missing.size)
    add(p, 'unknown', 'Incomplete checks for ' + [...ctx.missing].join(', ') + '.');
}

// Rotation is a circular envelope in plan. Use the full loaded height as
// a conservative bound because the exact pedal elevation may be unknown.
function rotations(items: Located[], ctx: Context, add: Add) {
  const disks = items.flatMap(({ p, g }) => {
    if (p.kind !== 'caster' || p.face !== 'base' || !p.projection) return [];
    const { pivot, wheel, pedal, access } = casterSweep(p);
    if (!pivot || (!wheel && !pedal)) return [];
    const center = g.point(pivot.x, pivot.y);
    return [
      {
        p,
        center,
        bottom: center.z - p.projection,
        wheel,
        pedal,
        access,
        radius: Math.max(wheel ?? 0, pedal ?? 0),
      },
    ];
  });
  for (const { p, center, bottom, wheel, pedal, access } of disks) {
    function compare(label: string, d: number, q?: Accessory) {
      const zone =
        wheel !== null && d + eps < wheel
          ? 'Wheel sweep'
          : pedal !== null && d + eps < pedal
            ? 'Pedal sweep'
            : access !== null && d + eps < access
              ? 'Brake access'
              : '';
      if (!zone) return;
      add(p, 'conflict', zone + ' envelope overlaps ' + label + '.');
      if (q) add(q, 'conflict', 'Check ' + zone.toLowerCase() + ' of ' + p.label + '.');
    }
    function gap({ box: { min, max } }: Volume) {
      if (min.z >= center.z - eps || max.z <= bottom + eps) return Infinity;
      return Math.hypot(
        Math.max(0, min.x - center.x, center.x - max.x),
        Math.max(0, min.y - center.y, center.y - max.y),
      );
    }
    for (const other of items)
      if (other.p !== p) compare(other.p.label, Math.min(...other.body.map(gap)), other.p);
    for (const other of ctx.fixed) if (other.role !== 'space') compare(other.label, gap(other));
    for (const other of disks)
      if (other.p !== p && bottom < other.center.z - eps && center.z > other.bottom + eps) {
        const d = Math.hypot(center.x - other.center.x, center.y - other.center.y) - other.radius;
        compare(other.p.label + ' sweep', d);
      }
  }
}

function proximity(item: Located, items: Located[], ctx: Context, add: Add) {
  const electronics = [
    ...ctx.electrical,
    ...items.flatMap((v) =>
      v !== item && electronic(v.p) ? v.body.map((b) => ({ label: v.p.label, box: b.box })) : [],
    ),
  ];
  let gap = Infinity,
    label = '';
  for (const { box: a } of item.body)
    for (const { box: b, label: other } of electronics) {
      const distance = Math.hypot(
        ...(['x', 'y', 'z'] as const).map((k) =>
          Math.max(0, a.min[k] - b.max[k], b.min[k] - a.max[k]),
        ),
      );
      if (distance < gap) {
        gap = distance;
        label = other;
      }
    }
  if (Number.isFinite(gap))
    add(
      item.p,
      'note',
      `Nearest electronics envelope · ${label}, ${rounded(gap)} in. Review liquid exposure.`,
    );
  else add(item.p, 'unknown', 'Locate electronics to review cup proximity.');
}

// Clip a sightline to the measured prism in its own tilted coordinates.
function sightline(a: Point3, b: Point3, target: Volume) {
  const angle = (target.tilt * Math.PI) / 180,
    cs = Math.cos(angle),
    sn = Math.sin(angle);
  const local = (p: Point3) => ({ x: p.x, y: p.y * cs + p.z * sn, z: p.z * cs - p.y * sn });
  const start = local(a),
    end = local(b),
    box = bounds(target.points.map(local));
  let from = 0,
    to = 1;
  for (const k of ['x', 'y', 'z'] as const) {
    const d = end[k] - start[k];
    if (Math.abs(d) < eps) {
      if (start[k] < box.min[k] - eps || start[k] > box.max[k] + eps) return false;
      continue;
    }
    const lo = (box.min[k] - start[k]) / d,
      hi = (box.max[k] - start[k]) / d;
    from = Math.max(from, Math.min(lo, hi));
    to = Math.min(to, Math.max(lo, hi));
    if (from > to + eps) return false;
  }
  return from < 1 - eps && to > eps;
}

function stations(c: Cabinet, items: Located[], ctx: Context, add: Add) {
  const screen = activeScreen(c);
  const players = items.filter((i) => i.p.kind === 'player' && i.p.face === 'floor');
  const distance = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y);
  for (const item of items) {
    const { p, g } = item,
      center = g.point(0, 0);
    if (p.kind === 'player' && p.face === 'floor') {
      if (!screen || p.eyeHeight === null || p.playerDistance === null)
        add(p, 'unknown', 'Measure the active image, player distance and eye height.');
      if (!screen) continue;
      const gap = distance(center, screen.center);
      if (p.playerDistance !== null && gap < p.playerDistance - eps)
        add(p, 'conflict', `Player distance to screen center is only ${rounded(gap)} in.`);
      if (p.eyeHeight === null) continue;
      const eye = { ...center, z: center.z + p.eyeHeight };
      const rays = [screen.center, ...screen.corners(0)];
      const blocks = (v: Volume) => rays.some((r) => sightline(eye, r, v));
      for (const other of items) {
        if (virtualPart(other.p.kind) || !other.body.some(blocks)) continue;
        add(p, 'conflict', 'Screen sightline intersects ' + other.p.label + '.');
        add(other.p, 'conflict', 'Intersects a sightline from ' + p.label + '.');
      }
      for (const v of ctx.fixed)
        if (v.role !== 'space' && v.role !== 'body' && blocks(v))
          add(p, 'conflict', 'Screen sightline intersects ' + v.label + '.');
      continue;
    }
    if (p.kind === 'sensor' || p.kind === 'bar') {
      // Orthographic view of the hardware on the active image plane.
      const corners = screen?.corners(p.border ?? 0),
        tilt = c.equipment?.display?.body.tilt;
      if (!corners || p.border === null)
        add(p, 'unknown', 'Measure the active image and tracking border.');
      if (corners && typeof tilt === 'number') {
        const t = (tilt * Math.PI) / 180;
        const planeBounds = (points: Point3[]) =>
          bounds(
            points.map((v) => ({
              x: v.x,
              y: 0,
              z: v.z * Math.cos(t) - v.y * Math.sin(t),
            })),
          );
        const a = planeBounds(corners);
        if (
          item.body.some((v) => {
            const b = planeBounds(v.points);
            return (
              a.min.x < b.max.x - eps &&
              a.max.x > b.min.x + eps &&
              a.min.z < b.max.z - eps &&
              a.max.z > b.min.z + eps
            );
          })
        )
          add(p, 'conflict', 'Tracking hardware projects over the active image or its border.');
      }
    }
    if (p.reach === null && ![...controls, ...ports, 'holster', 'handle', 'cup'].includes(p.kind))
      continue;
    if (!players.length || p.reach === null) {
      add(p, 'unknown', 'Enter reach and locate a player station.');
      continue;
    }
    const nearest = Math.min(...players.map((s) => distance(s.g.point(0, 0), center)));
    if (nearest > p.reach + eps)
      add(p, 'conflict', `Nearest player needs ${rounded(nearest)} in of horizontal reach.`);
  }
}

function lighting(c: Cabinet, parts: Accessory[], add: Add) {
  const groups = new Map<string, Accessory[]>();
  for (const p of parts) {
    if (
      p.kind === 'led' &&
      p.control &&
      !c.source?.design.parts.some((part) => part.id === p.control)
    )
      add(p, 'unknown', 'The linked control is missing from the controller snapshot.');
    if (p.kind === 'strip' && !p.stripLength) add(p, 'unknown', 'Measure the strip length.');
    if (p.lighting === 'off' && p.kind !== 'driver' && p.kind !== 'supply') continue;
    const group = p.group.trim();
    if (!group) {
      add(p, 'unknown', 'Assign a lighting group to check loads and channels.');
      continue;
    }
    const members = groups.get(group) ?? [];
    members.push(p);
    groups.set(group, members);
  }
  for (const members of groups.values()) {
    const drivers = members.filter((p) => p.kind === 'driver'),
      supplies = members.filter((p) => p.kind === 'supply');
    const loads = members.filter((p) => p.kind !== 'driver' && p.kind !== 'supply');
    const addressed = loads.filter((p) => p.lighting === 'addressed');
    const total = loads.reduce((sum, p) => sum + (p.amps ?? 0), 0);
    const partial = loads.some((p) => p.amps === null);
    for (const load of loads) {
      if (load.amps === null) add(load, 'unknown', 'Measure the lighting load.');
      if (supplies.length !== 1)
        add(load, 'unknown', 'Use one measured supply per lighting group to compare load.');
      if (drivers.length > 1 || (drivers.length === 0 && load.lighting === 'addressed'))
        add(load, 'unknown', 'Assign one controller to the group for channel and load checks.');
    }
    for (const unit of [...drivers, ...supplies]) {
      const unique = (unit.kind === 'driver' ? drivers : supplies).length === 1;
      if (!unique || partial || unit.capacity === null)
        add(unit, 'unknown', 'Check group assignment, loads and current capacity.');
      if (unique && unit.capacity !== null && total > unit.capacity + eps) {
        add(unit, 'conflict', `Lighting load of at least ${rounded(total)} A exceeds capacity.`);
        for (const load of loads)
          add(load, 'conflict', 'Group load exceeds ' + unit.label + ' capacity.');
      }
      if (unit.kind === 'driver' && addressed.length && !unit.channels)
        add(unit, 'unknown', 'Enter controller channel capacity.');
    }
    const ranges: { p: Accessory; first: number; last: number }[] = [];
    for (const light of addressed) {
      const { channel, channels } = light;
      if (!channel || !channels) {
        add(light, 'unknown', 'Enter the first channel (1 or higher) and channel count.');
        continue;
      }
      const last = channel + channels - 1;
      const driver = drivers.length === 1 ? drivers[0] : undefined;
      if (!driver?.channels) add(light, 'unknown', 'Controller channel capacity is unresolved.');
      else if (last > driver.channels) {
        add(light, 'conflict', 'Channel range exceeds ' + driver.label + ' capacity.');
        add(driver, 'conflict', light.label + ' needs channel ' + last + '.');
      }
      for (const r of ranges)
        if (channel <= r.last && last >= r.first) {
          add(light, 'conflict', 'Channel range overlaps ' + r.p.label + '.');
          add(r.p, 'conflict', 'Channel range overlaps ' + light.label + '.');
        }
      ranges.push({ p: light, first: channel, last });
    }
  }
}

function transport(c: Cabinet, items: Located[], ctx: Context, add: Add) {
  const attached = items.filter((v) => v.p.face !== 'floor' && !virtualPart(v.p.kind));
  const contacts = attached.filter((v) => supports(v.p) && v.p.face === 'base');
  const env = ctx.assembled;
  const { lift, incomplete: unknownFloor } = floorLevel(c);
  if (unknownFloor)
    for (const { p } of items)
      if (p.face === 'floor')
        add(p, 'unknown', 'Measure all support heights. Floor placement uses minimum known lift.');
  for (const v of contacts) {
    const h = supportHeight(v.p);
    if (h === null) continue;
    if (h <= 0) add(v.p, 'conflict', 'Loaded height does not project below the base.');
    if (h < lift - eps) {
      if (v.p.adjust === null && v.p.kind === 'foot')
        add(v.p, 'unknown', 'Measure adjustment to compare loaded heights.');
      else if (h + (v.p.adjust ?? 0) < lift - eps)
        add(v.p, 'conflict', 'Loaded height falls short of the other floor contacts.');
      else add(v.p, 'note', `Adjust by ${rounded(lift - h)} in to match the tallest contact.`);
    }
  }
  const targets = attached.filter(
    (v) => supports(v.p) || ['handle', 'panel', 'latch', 'hinge', 'lock'].includes(v.p.kind),
  );
  const passages = c.review?.passages.filter((p) => !p.stripped) ?? [];
  for (const v of attached) {
    if (!supports(v.p) && v.body.some(({ box }) => box.min.z < -lift - eps))
      add(v.p, 'conflict', 'Projection extends below the modeled floor clearance.');
  }
  if (!targets.length && !passages.length) return;
  // Review uses these same lower bounds for a definite conflict even when
  // a different dimension remains unmeasured.
  const size = {
    ...env,
    width: env.minWidth ?? env.width,
    depth: env.minDepth ?? env.depth,
    height: env.minHeight ?? env.height,
  };
  const incomplete =
    unknownFloor || env.height === null || env.depth === null || env.width === null;
  for (const { p } of targets.length ? targets : attached) {
    if (incomplete)
      add(p, 'unknown', 'Measure the shell and all attached projections for transport.');
    if (size.width !== null && size.depth !== null && size.height !== null)
      add(
        p,
        'note',
        `Modeled transport minimum · ${rounded(size.width)} × ${rounded(size.depth)} × ${rounded(size.height)} in. Floor lift · ${rounded(lift)} in.`,
      );
    for (const passage of passages) {
      const [w, h] = passageDimensions(size, passage.orientation);
      const { width, height, allowance, label } = passage;
      if (w === null || h === null || width === null || height === null || allowance === null)
        add(
          p,
          'unknown',
          'Measure transport opening, allowance and orientation for ' + label + '.',
        );
      else if (w + 2 * allowance > width + eps || h + 2 * allowance > height + eps)
        add(p, 'conflict', 'Assembled transport envelope exceeds ' + label + '.');
    }
  }
}

export function accessoryChecks(c: Cabinet): AccessoryCheck[] {
  const parts = c.accessories ?? [];
  if (!parts.length) return [];
  const results: AccessoryCheck[] = [];
  const add: Add = (p, level, message) => results.push({ id: p.id, level, message });
  const ctx = surroundings(c),
    { profile } = inspectShell(c.shell);
  const items: Located[] = [];
  for (const p of parts) {
    const g = accessoryGeometry(c, p);
    measurements(p, g, add);
    machining(p, add);
    if (!g) continue;
    const item = locate(p, g);
    shellChecks(c, profile, item, add);
    conflicts(item, ctx, add);
    for (const other of items) pair(item, other, add);
    items.push(item);
  }
  for (const item of items) if (item.p.kind === 'cup') proximity(item, items, ctx, add);
  rotations(items, ctx, add);
  stations(c, items, ctx, add);
  transport(c, items, ctx, add);
  lighting(c, parts, add);
  return results;
}
