// Local X runs right, Y runs down the finished artwork. Sheet placement and
// physical installation are separate, so nesting never changes the assembly.
import {
  at,
  mountingCapsule,
  mountingPath,
  projectedMounts,
  segmentDistance,
  type Design,
  type Point,
} from '../model.mjs';
import { inspectShell, type Cabinet, type Station } from './cabinet-model.mjs';
import { cabinetGeometry, customLayer } from './cabinet-geometry.mjs';
import { Geo, type Anchor } from './outline-math.mjs';
import { cabinetSpans, spanLength } from './shell-spans.mjs';
import { outlineSolids } from './outline-solids.mjs';
import { stationSolids } from './station-geometry.mjs';
import { names, type Face } from './surface-model.mjs';
import { createPanelFrame, toAssembly, type Point3 } from './enclosure-geometry.mjs';
import { analyzeLayerStack } from './enclosure-layers.mjs';
import { reference, type MeasuredEnclosure } from './enclosure-measurements.mjs';
import { boxPoints, edges, frame, margins } from './equipment-geometry.mjs';
import { previewOffset } from './equipment-model.mjs';
import { sourceOf } from './dock-model.mjs';
import { deckArtOpenings } from './machining-deck-plan.mjs';

interface Pose {
  origin: Point3;
  right: Point3;
  down: Point3;
}
type Capsule = ReturnType<typeof mountingCapsule>;
interface Window {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface ArtOpening {
  name: string;
  path: string;
  // A complete, non-conflicting through contour in the supplied drawing.
  // This says nothing about suitability for a particular piece of hardware.
  verified: boolean;
  bore?: Capsule;
  window?: Window;
}
export interface ArtFace {
  id: string;
  name: string;
  orientation: string;
  width: number;
  height: number;
  x: number;
  y: number;
  path: string;
  openings: ArtOpening[];
  warnings: string[];
  pose?: Pose;
  controller?: Design;
  outline?: Anchor[];
  profile?: Point[];
  radius?: number;
  stock?: number;
}
const east = { x: 1, y: 0, z: 0 };
const south = { x: 0, y: 1, z: 0 };
const down = { x: 0, y: 0, z: -1 };
const zero = { x: 0, y: 0, z: 0 };
const sub = (a: Point3, b: Point3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Point3, b: Point3) => a.x * b.x + a.y * b.y + a.z * b.z;
function placed(point: (x: number, y: number) => Point3): Pose {
  const origin = point(0, 0);
  return { origin, right: sub(point(1, 0), origin), down: sub(point(0, 1), origin) };
}

function rectangle(width: number, height: number, radius = 0, x = 0, y = 0) {
  if (!radius) return `M${x} ${y}h${width}v${height}H${x}Z`;
  const arc = `A${radius} ${radius} 0 0 1`;
  return `M${radius} 0H${width - radius}${arc} ${width} ${radius}V${height - radius}${arc} ${width - radius} ${height}H${radius}${arc} 0 ${height - radius}V${radius}${arc} ${radius} 0Z`;
}
function circle(x: number, y: number, r: number) {
  const arc = `a${r} ${r} 0 1 0`;
  return `M${x - r} ${y}${arc} ${2 * r} 0${arc} ${-2 * r} 0Z`;
}
function face(
  id: string,
  name: string,
  orientation: string,
  width: number,
  height: number,
): ArtFace {
  return {
    id,
    name,
    orientation,
    width,
    height,
    path: rectangle(width, height),
    x: 0,
    y: 0,
    openings: [],
    warnings: [],
  };
}
function edgeDistance(face: ArtFace, [x, y]: Point) {
  const { width, height, radius = 0 } = face;
  const dx = Math.abs(x - width / 2) - width / 2 + radius,
    dy = Math.abs(y - height / 2) - height / 2 + radius;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(0, Math.max(dx, dy)) - radius;
}
export function artContains(face: ArtFace, x: number, y: number) {
  if (edgeDistance(face, [x, y]) > 1e-8) return false;
  if (face.outline) {
    if (!Geo.inside(face.outline, { x, y })) return false;
  } else if (face.profile) {
    let inside = false;
    for (const [i, a] of face.profile.entries()) {
      const b = at(face.profile, (i + 1) % face.profile.length);
      const cross = (x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0]);
      if (Math.abs(cross) < 1e-8 && (x - a[0]) * (x - b[0]) <= 0 && (y - a[1]) * (y - b[1]) <= 0)
        return true;
      if (a[1] > y !== b[1] > y && cross / (b[1] - a[1]) < 0) inside = !inside;
    }
    if (!inside) return false;
  }
  const point: Capsule = { a: [x, y], b: [x, y], radius: 0 };
  return !face.openings.some(
    ({ verified, bore, window: w }) =>
      verified &&
      ((bore !== undefined && segmentDistance(bore, point) <= bore.radius) ||
        (w && x >= w.x && x <= w.x + w.width && y >= w.y && y <= w.y + w.height)),
  );
}
export function artArea(face: ArtFace) {
  const { width, height, radius = 0, profile } = face;
  let area = width * height - (4 - Math.PI) * radius * radius;
  if (face.outline) area = Geo.area(face.outline);
  else if (profile)
    area =
      Math.abs(
        profile.reduce((sum, a, i) => {
          const b = at(profile, (i + 1) % profile.length);
          return sum + a[0] * b[1] - a[1] * b[0];
        }, 0),
      ) / 2;
  for (const { verified, bore, window: w } of face.openings) {
    if (!verified) continue;
    if (w) area -= w.width * w.height;
    if (bore) {
      const { a, b, radius: r } = bore;
      area -= Math.PI * r * r + 2 * r * Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
  }
  return area;
}

function panel(design: Design, id = 'controller', name = 'Controller panel') {
  const { width, depth, radius, thickness } = design.panel;
  const f = face(id, name, 'Rear at top · player at bottom', width, depth);
  f.path = rectangle(width, depth, radius);
  f.controller = design;
  f.radius = radius;
  f.stock = thickness;
  const holes: { name: string; path: string; bore: Capsule; verified: boolean }[] = [];
  for (const p of design.parts) {
    const { x, y, hole, label } = p;
    if (hole === null) {
      f.openings.push({
        name: label + ' · visible size only',
        path: circle(x, y, p.diameter / 2),
        verified: false,
      });
      f.warnings.push(label + ': opening unknown. Visible size is a guide only.');
    } else {
      holes.push({
        name: label,
        path: circle(x, y, hole / 2),
        bore: { a: [x, y], b: [x, y], radius: hole / 2 },
        verified: true,
      });
    }
  }
  for (const m of projectedMounts(design)) {
    if (m.hole.kind !== 'through') continue;
    holes.push({
      name: m.label,
      path: mountingPath(m) ?? circle(m.x, m.y, m.hole.diameter / 2),
      bore: mountingCapsule(m),
      verified: true,
    });
  }
  // Overlapping paths in an even-odd mask would put artwork back in a hole.
  for (const [i, op] of holes.entries()) {
    const { a, b, radius: r } = op.bore;
    if (Math.max(edgeDistance(f, a), edgeDistance(f, b)) + r >= -1e-7) op.verified = false;
    for (let j = 0; j < i; j++) {
      const other = at(holes, j);
      if (segmentDistance(op.bore, other.bore) <= r + other.bore.radius + 1e-7)
        op.verified = other.verified = false;
    }
  }
  for (const op of holes) {
    if (!op.verified)
      f.warnings.push(op.name + ': touches another opening or panel trim. Cut omitted.');
    f.openings.push(op);
  }
  return f;
}

function ledge(s: Cabinet['shell']) {
  const { rearY, rear } = s;
  const { run, drop, length, pitch } = inspectShell(s);
  if (
    rearY === null ||
    rear === null ||
    run === null ||
    drop === null ||
    length === null ||
    pitch === null
  )
    return null;
  const support = {
    origin: { x: 0, y: rearY, z: rear },
    depth: length,
    horizontalRun: run,
    slopeDegrees: pitch,
    sine: drop / length,
    cosine: run / length,
  };
  return ({ x, y, z }: Point3) => toAssembly(support, { x, y, belowTop: -z });
}

function controllers(c: Cabinet) {
  const { shell: s, mount: m } = c;
  const { width, left, right } = s;
  const seat = ledge(s);
  function installed(enclosure: MeasuredEnclosure, at: Point3, id?: string, name?: string) {
    const f = panel(enclosure.source.design, id, name);
    if (seat && enclosure.pose) {
      const local = createPanelFrame(f.height, enclosure.pose);
      const layers = enclosure.measurements.layers;
      const stack = layers
        ? analyzeLayerStack(reference(enclosure), layers).fullStack.boundaries
        : [];
      const belowTop = Math.min(0, ...stack.map((l) => l.topBelow));
      f.pose = placed((x, y) => {
        const p = toAssembly(local, { x, y, belowTop });
        return seat({ x: at.x + p.x, y: at.y + p.y, z: at.z + p.z });
      });
    } else f.warnings.push('Complete the enclosure pose and ledge to view this panel in 3D.');
    return f;
  }
  if (m) {
    const source = m.source;
    if (source.kind === 'arcade-builders-enclosure') return [installed(source, m.at)];
    return source.slots.map((slot) =>
      installed(
        sourceOf(source, slot),
        {
          x: m.at.x + slot.at.x,
          y: m.at.y + slot.at.y,
          z: m.at.z + slot.at.z,
        },
        'controller-' + slot.id,
        'Controller · ' + slot.label,
      ),
    );
  }
  if (!c.source) return [];
  const f = panel(c.source.design);
  if (seat && width !== null && left !== null && right !== null) {
    const offset = previewOffset(c, width, left, right, f.width);
    const thickness = c.source.design.panel.thickness;
    f.pose = placed((x, y) => seat({ x: x + offset, y, z: thickness }));
  } else
    f.warnings.push(
      'Complete the ledge, outside width and side stock for a 3D controller preview.',
    );
  return [f];
}

// Use the actual cover and insert sizes when present. Their local coordinate
// system is measured from the equipment center, with positive offsets up.
function bezel(c: Cabinet) {
  const display = c.equipment?.display,
    cover = display?.cover;
  if (!display || !cover) return;
  const { width, height } = cover.size;
  if (width === null || height === null) return;
  const f = face('display', 'Display bezel', 'Front · top edge up', width, height);
  const pos = frame(display.body),
    outer = edges(cover.size),
    opening = edges(cover.opening);
  const { gap, thickness } = cover;
  if (pos && outer && gap !== null && thickness !== null) {
    f.pose = placed((x, y) => pos(outer.left + x, outer.high - y, -gap - thickness));
    f.stock = thickness;
  } else
    f.warnings.push(
      'Complete display position, tilt, bezel offsets, thickness and gap to preview in 3D.',
    );
  const border = margins(cover.size, cover.opening);
  if (outer && opening && border && Math.min(...border) > 0) {
    const w = {
      x: opening.left - outer.left,
      y: outer.high - opening.high,
      width: opening.right - opening.left,
      height: opening.high - opening.low,
    };
    f.openings.push({
      name: 'Bezel aperture',
      path: rectangle(w.width, w.height, 0, w.x, w.y),
      window: w,
      verified: true,
    });
  } else
    f.warnings.push('Bezel aperture missing or not enclosed by the bezel. Screen cut omitted.');
  const screen = edges(display.active);
  if (outer && screen)
    f.openings.push({
      name: 'Active screen · guide only',
      path: rectangle(
        screen.right - screen.left,
        screen.high - screen.low,
        0,
        screen.left - outer.left,
        outer.high - screen.high,
      ),
      verified: false,
    });
  return f;
}
function sign(c: Cabinet) {
  const marquee = c.equipment?.marquee;
  if (marquee?.mode !== 'printed') return;
  const { width, height } = marquee.printed;
  if (width === null || height === null) return;
  const f = face('marquee', 'Marquee insert', 'Front · top edge up', width, height);
  const pos = frame(marquee.body);
  if (pos) f.pose = placed((x, y) => pos(x - width / 2, height / 2 - y, 0));
  else f.warnings.push('Position the marquee bay and set tilt to preview the insert in 3D.');
  return f;
}

// Right × down is the outward normal for all of the developed faces.
export function artNormal({ right: r, down: d }: Pose): Point3 {
  return { x: r.y * d.z - r.z * d.y, y: r.z * d.x - r.x * d.z, z: r.x * d.y - r.y * d.x };
}

// Equipment dimensions describe envelopes, not mounting bores. Only include
// a box that reaches the sheet. A screen guide can project across an air gap.
function guide(f: ArtFace, box: Point3[], name: string, contact: boolean) {
  const pose = f.pose;
  if (!pose) return false;
  const points = box.map((p) => sub(p, pose.origin));
  const projected = (v: Point3) => points.map((p) => dot(p, v));
  if (contact) {
    const offsets = projected(artNormal(pose));
    if (Math.min(...offsets) > 1e-7 || Math.max(...offsets) < -(f.stock ?? 0) - 1e-7) return false;
  }
  const xs = projected(pose.right),
    ys = projected(pose.down);
  const x = Math.max(0, Math.min(...xs)),
    y = Math.max(0, Math.min(...ys));
  const w = Math.min(f.width, Math.max(...xs)) - x,
    h = Math.min(f.height, Math.max(...ys)) - y;
  if (w <= 0 || h <= 0) return false;
  f.openings.push({ name, path: rectangle(w, h, 0, x, y), verified: false });
  return true;
}
import { movedImage } from './motion-path.mjs';

// Place each edited path in its own measured print rectangle. Relative
// Bézier handles follow the reflections, never the translation. Keep the
// cubic for masks, trim, hit tests and area. Only stock edges need chords.
function shaped(f: ArtFace, path: Anchor[], x: number, y: number, u = 1, v = 1) {
  const outline = path.map((p): Anchor => {
    const a: Anchor = { x: (p.x - x) * u, y: (p.y - y) * v };
    if (p.i) a.i = [p.i[0] * u, p.i[1] * v];
    if (p.o) a.o = [p.o[0] * u, p.o[1] * v];
    return a;
  });
  f.outline = outline;
  f.profile = Geo.flatten(outline, 0.002).map(({ x, y }) => [x, y]);
  f.path = Geo.path(outline);
}

// The artwork ID for the playing surface remains deck. The top ID is the
// cabinet roof and each mounted controller owns a separate drilling mask.
function playingSurface(c: Cabinet, orientation: string) {
  const custom = customLayer(c, 'top') ? cabinetGeometry(c) : null;
  const player = c.mount ? undefined : c.players;
  const bounds = custom && Geo.bounds(custom.top);
  const width = bounds?.w ?? player?.width;
  const height = bounds?.h ?? player?.depth;
  if (!width || !height) return;
  const f = face('deck', names.deck, orientation, width, height);
  const stock = custom?.thickness ?? player?.thickness;
  if (stock) f.stock = stock;
  const pose = (origin: Point3, right: Point3, down: Point3) => {
    const unit = (p: Point3, size: number) => {
      const d = sub(p, origin);
      return { x: d.x / size, y: d.y / size, z: d.z / size };
    };
    f.pose = { origin, right: unit(right, width), down: unit(down, height) };
  };
  if (custom && bounds) {
    shaped(f, custom.top, bounds.x, bounds.y);
    const corners = outlineSolids(c).top?.face;
    if (corners) pose(corners.origin, corners.right, corners.down);
  } else {
    const [origin, right, , down] = stationSolids(c).find((s) => s.id === 'deck')?.points ?? [];
    if (origin && right && down) pose(origin, right, down);
  }
  if (player) {
    const deck = deckArtOpenings(c);
    f.openings.push(...deck.openings);
    f.warnings.push(...deck.warnings);
  } else f.warnings.push('Deck trim only. Verify openings and access against the actual controls.');
  if (!f.pose) f.warnings.push('Complete the deck position to see it in the assembled preview.');
  return f;
}

function shellFaces(c: Cabinet) {
  const s = c.shell;
  const { profile, inside, depth, height } = inspectShell(s);
  const panels: ArtFace[] = [];
  const spans = cabinetSpans(c);
  const side = customLayer(c, 'side') ? cabinetGeometry(c)?.side : undefined;
  const size = side && Geo.bounds(side);
  const sideDepth = size?.w ?? depth;
  const sideHeight = size?.h ?? height;
  if ((side || profile.length) && sideHeight && sideDepth) {
    for (const id of ['left', 'right'] as const) {
      const left = id === 'left';
      const f = face(
        id,
        names[id],
        left ? 'Player edge on right' : 'Player edge on left',
        sideDepth,
        sideHeight,
      );
      const y = (size?.x ?? 0) + (left ? 0 : sideDepth);
      const z = (size?.y ?? 0) + sideHeight;
      if (side) {
        shaped(f, side, y, z, left ? 1 : -1, -1);
        f.warnings.push('Custom side outline. Check the seams and trim before printing.');
      } else {
        const points = profile.map<Point>((p) => [left ? p.y : sideDepth - p.y, sideHeight - p.z]);
        f.profile = points;
        f.path = 'M' + points.map((p) => p.join(' ')).join('L') + 'Z';
      }
      if (s.width !== null)
        f.pose = {
          origin: { x: left ? 0 : s.width, y, z },
          right: { x: 0, y: left ? 1 : -1, z: 0 },
          down,
        };
      const stock = s[id];
      if (stock !== null) f.stock = stock;
      if (
        !side &&
        s.rearY !== null &&
        s.run !== null &&
        (s.rearY + s.run !== s.base || s.base !== depth)
      )
        f.warnings.push(
          'Custom front edge. Align artwork along the finished seam before printing.',
        );
      panels.push(f);
    }
  }
  const p = (y: number | null, z: number | null) => (y === null || z === null ? null : { y, z });
  const floor = p(s.base, 0),
    player = p(s.rearY === null || s.run === null ? null : s.rearY + s.run, s.front);
  const rear = p(s.rearY, s.rear),
    rake = p(s.rakeY, s.rakeZ),
    crown = p(s.crownY, s.crownZ),
    cap = p(s.crownY, height),
    back = p(0, height);
  function strip(
    id: Face,
    a: Station | null,
    b: Station | null,
    orientation = 'Front · top edge up',
  ) {
    if (!a || !b || inside === null || s.left === null || s.right === null || s.width === null)
      return;
    const same = (p: Station, q: Station) => spanLength(p, q) < 1e-7;
    let adjusted = false;
    if (side && spans) {
      for (const [i, start] of profile.entries()) {
        const end = profile[(i + 1) % profile.length];
        const span = spans[i];
        if (!end || !span) continue;
        if (same(a, start) && same(b, end)) {
          a = span.start;
          b = span.end;
        } else if (same(b, start) && same(a, end)) {
          a = span.end;
          b = span.start;
        } else continue;
        adjusted = span.changed;
        break;
      }
    }
    const length = spanLength(a, b);
    if (!length) return;
    const f = face(id, names[id], orientation, inside, length);
    if (side && (!spans || adjusted))
      f.warnings.push(
        'Custom side · verify mating ends and corner closure; this mask covers only the planar strip.',
      );
    const reverse = id === 'back';
    f.pose = {
      origin: { x: reverse ? s.width - s.right : s.left, ...a },
      right: reverse ? { x: -1, y: 0, z: 0 } : east,
      down: { x: 0, y: (b.y - a.y) / length, z: (b.z - a.z) / length },
    };
    return f;
  }
  const marquee = c.equipment?.marquee ? sign(c) : strip('marquee', cap, crown);
  const display = c.equipment?.display?.cover ? bezel(c) : strip('display', rake, rear);
  if (display && !c.equipment?.display?.cover) {
    const monitor = c.equipment?.display;
    if (monitor) {
      const active = edges(monitor.active),
        pos = frame(monitor.body);
      if (active && pos)
        guide(
          display,
          [pos(active.left, active.high, 0), pos(active.right, active.low, 0)],
          'Projected screen · guide only',
          false,
        );
    }
    display.name = 'Display panel';
    display.warnings.push('No measured bezel aperture. Screen cut omitted.');
  }
  if (display && c.motion?.kind === 'rotation') {
    const rotated = movedImage(c, 0);
    if (!rotated || !guide(display, rotated, 'Rotated active screen · guide only', false))
      display.warnings.push(
        'Rotated image missing or outside this face. Measure the aperture at both stops.',
      );
    else
      display.warnings.push(
        'Rotated outline is a projected bounding box clipped to the display. Verify exposure and intermediate travel.',
      );
  }
  const front = strip('front', s.returns?.[0] ?? player, floor);
  if (front && s.returns)
    front.warnings.push(
      'Front artwork ends at the first extra point. Measure the step and controller box faces separately.',
    );
  if (front) {
    front.name = 'Front · kick panel';
    front.warnings.push('No measured coin-door opening. Front trim only.');
  }
  const orientation = 'Rear at top · player at bottom';
  const strips = [
    marquee,
    strip('underside', crown, rake, 'Player edge at top'),
    display,
    playingSurface(c, orientation) ?? strip('deck', rear, player, orientation),
    front,
    strip('back', back, zero, 'Rear · top edge up'),
    strip('top', back, cap, orientation),
    strip('base', floor, zero, 'Player edge at top'),
  ].filter((f) => f !== undefined);
  panels.push(...strips);
  for (const item of c.equipment?.modules ?? []) {
    const box = boxPoints(item.body);
    if (!box) continue;
    for (const f of panels) {
      if (guide(f, box, item.label + ' · envelope only', true))
        f.warnings.push(item.label + ': projected envelope only. No mounting cut specified.');
    }
  }
  return panels;
}

export function artWarnings(c?: Cabinet): string[] {
  if (!c) return [];
  const { profile, inside } = inspectShell(c.shell);
  const warnings: string[] = [];
  if (!profile.length) warnings.push('Complete the side profile. Only measured faces are shown.');
  if (inside === null)
    warnings.push('Enter outside width and both side thicknesses to size the panels between them.');
  const marquee = c.equipment?.marquee;
  if (marquee?.mode === 'screen') warnings.push('Digital marquee selected. No printable insert.');
  else if (marquee && (marquee.printed.width === null || marquee.printed.height === null))
    warnings.push('Enter printed insert width and height for the marquee.');
  const cover = c.equipment?.display?.cover;
  if (cover && (cover.size.width === null || cover.size.height === null))
    warnings.push('Enter bezel width and height for the display.');
  if (c.equipment?.modules.length)
    warnings.push(
      'Speaker and accessory envelopes do not specify holes. Confirm their openings separately.',
    );
  return warnings;
}

export function artFaces(design: Design, cabinet?: Cabinet): ArtFace[] {
  if (!cabinet) {
    const f = panel(design);
    f.pose = { origin: { ...zero, z: design.panel.thickness }, right: east, down: south };
    return [f];
  }
  const faces = shellFaces(cabinet),
    controls = controllers(cabinet);
  const get = (id: string) => faces.find((f) => f.id === id);
  const left = get('left'),
    right = get('right'),
    front = get('front');
  const column = ['marquee', 'underside', 'display', 'deck'].flatMap((id) => get(id) ?? []);
  const extra = ['back', 'top', 'base'].flatMap((id) => get(id) ?? []);
  const gap = 1;
  // Align a vertical front flush with the player edges of both sides.
  // Wider inserts move to a separate column instead of overlapping the sides.
  const width = front?.width ?? Math.max(0, ...column.map((f) => f.width));
  const center = column.filter((f) => f.width <= width);
  extra.push(...column.filter((f) => f.width > width));
  let y = 0;
  const x = left?.width ?? 0;
  for (const f of center) {
    f.x = x + (width - f.width) / 2;
    f.y = y;
    y += f.height + gap;
  }
  const start = Math.max(0, y + (front?.height ?? 0) - (left?.height ?? 0));
  if (left) left.y = start;
  if (right) {
    right.y = start;
    right.x = x + width;
  }
  if (front) {
    front.x = x;
    front.y = Math.max(y, start + (left?.height ?? 0) - front.height);
  }
  const edge = x + width + (right?.width ?? 0);
  let lower = Math.max(y, start + (left?.height ?? 0), (front?.y ?? 0) + (front?.height ?? 0));
  for (const f of controls) {
    f.x = Math.max(0, x + (width - f.width) / 2);
    f.y = lower + (lower ? gap : 0);
    lower = f.y + f.height;
  }
  let shelf = 0;
  const spare = Math.max(edge, ...controls.map((f) => f.x + f.width));
  for (const f of extra) {
    f.x = spare + (spare ? gap : 0);
    f.y = shelf;
    shelf += f.height + gap;
  }
  return [...faces, ...controls];
}
