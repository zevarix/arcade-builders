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
import { spanLength } from './shell-spans.mjs';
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
import { panelStockFor } from './corner-model.mjs';
import {
  artHeldFaces,
  artSeamLinks,
  developCabinetSurfaces,
  makePose,
  trimSpanEnds,
  verticalSideSeam,
  type ArtDevelopmentKind,
  type ArtHeldFace,
  type ArtSeamLink,
  type SideSeam,
} from './artwork-develop.mjs';
import {
  layerLimit,
  placement,
  separate,
  validateLayer,
  type ArtLayer,
  type ArtProject,
} from './art-model.mjs';

export type { ArtDevelopmentKind, ArtHeldFace, ArtSeamLink, SideSeam };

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
  partId?: string;
  code?: string;
  development?: ArtDevelopmentKind;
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
  sideSeam?: SideSeam;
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
  development: ArtDevelopmentKind = 'planar',
): ArtFace {
  return {
    id,
    partId: id,
    development,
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
  const f = face(id, name, 'Rear at top · player at bottom', width, depth, 'controller');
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
    } else f.warnings.push('Complete enclosure pose and ledge for 3D preview.');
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
  } else f.warnings.push('Complete ledge, width and side stock for 3D controller preview.');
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
  const f = face('display', 'Display bezel', 'Front · top edge up', width, height, 'bezel');
  const pos = frame(display.body),
    outer = edges(cover.size),
    opening = edges(cover.opening);
  const { gap, thickness } = cover;
  if (pos && outer && gap !== null && thickness !== null) {
    f.pose = placed((x, y) => pos(outer.left + x, outer.high - y, -gap - thickness));
    f.stock = thickness;
  } else f.warnings.push('Complete display pose, bezel offsets, thickness and gap for 3D preview.');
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
  const f = face('marquee', 'Marquee insert', 'Front · top edge up', width, height, 'marquee');
  const pos = frame(marquee.body);
  if (pos) f.pose = placed((x, y) => pos(x - width / 2, height / 2 - y, 0));
  else f.warnings.push('Set marquee bay position and tilt for 3D preview.');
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
  } else f.warnings.push('Deck trim only; verify openings and access against actual controls.');
  if (!f.pose) f.warnings.push('Complete deck position for 3D preview.');
  return f;
}

function shellFaces(c: Cabinet) {
  const s = c.shell;
  const { profile, inside, depth, height } = inspectShell(s);
  const panels: ArtFace[] = [];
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
        f.warnings.push('Custom side outline. Check seams and trim before printing.');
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
        f.warnings.push('Custom front edge. Align artwork along finished seam before printing.');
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
  const developed = developCabinetSurfaces(c),
    spans = developed.spans;
  function strip(
    id: Face,
    a: Station | null,
    b: Station | null,
    orientation = 'Front · top edge up',
  ) {
    if (!a || !b || inside === null || s.left === null || s.right === null || s.width === null)
      return;
    const same = (u: Station, v: Station) => spanLength(u, v) < 1e-7;
    let adjusted = false;
    if (side && spans) {
      for (const [i, start] of profile.entries()) {
        const end = profile[(i + 1) % profile.length],
          span = spans[i];
        if (!end || !span) continue;
        const {
          start: p0,
          end: p1,
          trimmed,
        } = trimSpanEnds(
          span.start,
          span.end,
          developed.solution.byVertexIndex.get(i),
          developed.solution.byVertexIndex.get((i + 1) % profile.length),
        );
        if (same(a, start) && same(b, end)) {
          a = p0;
          b = p1;
        } else if (same(b, start) && same(a, end)) {
          a = p1;
          b = p0;
        } else continue;
        adjusted = trimmed || span.changed;
        break;
      }
    }
    const length = spanLength(a, b);
    if (!length) return;
    const f = face(id, names[id], orientation, inside, length);
    const stock = panelStockFor(c, id);
    if (stock !== null) f.stock = stock;
    if (side && (!spans || adjusted))
      f.warnings.push('Custom side · check mating ends and corner closure (planar strip only).');
    const rev = id === 'back';
    const pose = makePose(rev ? s.width - s.right : s.left, a, b, rev);
    if (pose) f.pose = pose;
    return f;
  }
  const eq = c.equipment,
    marquee = eq?.marquee ? sign(c) : strip('marquee', cap, crown),
    display = eq?.display?.cover ? bezel(c) : strip('display', rake, rear);
  if (display && !eq?.display?.cover) {
    const monitor = eq?.display;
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
    display.warnings.push(
      !rotated || !guide(display, rotated, 'Rotated active screen · guide only', false)
        ? 'Rotated image missing or outside face; measure aperture at both stops.'
        : 'Rotated guide is a clipped bounding box; verify exposure and travel.',
    );
  }
  const front = strip('front', s.returns?.[0] ?? player, floor);
  if (front) {
    if (s.returns)
      front.warnings.push(
        'Front kick panel ends at Return 1. Select returns individually or link across seams.',
      );
    front.name = 'Front · kick panel';
    front.warnings.push('No measured coin-door opening. Front trim only.');
  }
  const leftFace = panels.find((f) => f.id === 'left');
  if (developed.traceable && leftFace) {
    for (const f of [...developed.faces, ...(front ? [front] : [])]) {
      const seam = verticalSideSeam(f, leftFace);
      if (seam) f.sideSeam = seam;
    }
  }
  const orientation = 'Rear at top · player at bottom';
  const strips = [
    marquee,
    strip('underside', crown, rake, 'Player edge at top'),
    display,
    playingSurface(c, orientation) ?? strip('deck', rear, player, orientation),
    ...developed.faces,
    front,
    strip('back', back, zero, 'Rear · top edge up'),
    strip('top', back, cap, orientation),
    strip('base', floor, zero, 'Player edge at top'),
  ].filter((f) => f !== undefined);
  panels.push(...strips);
  for (const group of developed.closures) panels.push(...group.faces);
  for (const item of eq?.modules ?? []) {
    const box = boxPoints(item.body);
    if (!box) continue;
    for (const f of panels) {
      if (guide(f, box, item.label + ' · envelope only', true))
        f.warnings.push(item.label + ': projected envelope only. No mounting cut specified.');
    }
  }
  return { panels, developed };
}

export function artWarnings(c?: Cabinet): string[] {
  if (!c) return [];
  const { profile, inside } = inspectShell(c.shell),
    eq = c.equipment,
    marquee = eq?.marquee,
    cover = eq?.display?.cover,
    warnings: string[] = [];
  if (!profile.length) warnings.push('Complete the side profile. Only measured faces are shown.');
  if (inside === null)
    warnings.push('Enter outside width and both side thicknesses to size interior panels.');
  if (marquee?.mode === 'screen') warnings.push('Digital marquee selected. No printable insert.');
  else if (marquee && (marquee.printed.width === null || marquee.printed.height === null))
    warnings.push('Enter printed insert width and height for the marquee.');
  if (cover && (cover.size.width === null || cover.size.height === null))
    warnings.push('Enter bezel width and height for the display.');
  if (eq?.modules.length)
    warnings.push(
      'Speaker and accessory envelopes do not specify holes. Confirm openings separately.',
    );
  for (const held of artHeldFaces(c))
    warnings.push(`Withheld corner mask · ${held.partId} · ${held.reason}`);
  return warnings;
}

function placeSides(
  left: ArtFace | undefined,
  right: ArtFace | undefined,
  x: number,
  width: number,
  start: number,
) {
  if (left) left.y = start;
  if (right) {
    right.y = start;
    right.x = x + width;
  }
}

function placePeripherals(
  x: number,
  width: number,
  right: ArtFace | undefined,
  lower: number,
  controls: ArtFace[],
  extra: ArtFace[],
) {
  for (const f of controls) {
    f.x = Math.max(0, x + (width - f.width) / 2);
    f.y = lower + (lower ? 1 : 0);
    lower = f.y + f.height;
  }
  let shelf = 0;
  const spare = Math.max(x + width + (right?.width ?? 0), ...controls.map((f) => f.x + f.width));
  for (const f of extra) {
    f.x = spare + (spare ? 1 : 0);
    f.y = shelf;
    shelf += f.height + 1;
  }
}

const UPPER = ['marquee', 'underside', 'display', 'deck'] as const;
const EXTRA = ['back', 'top', 'base'] as const;

export function artDevelopment(
  design: Design,
  cabinet?: Cabinet,
): { faces: ArtFace[]; held: ArtHeldFace[]; seams: ArtSeamLink[] } {
  if (!cabinet) {
    const f = panel(design);
    f.pose = { origin: { ...zero, z: design.panel.thickness }, right: east, down: south };
    return { faces: [f], held: [], seams: [] };
  }
  const { panels: faces, developed } = shellFaces(cabinet),
    controls = controllers(cabinet),
    get = (id: string) => faces.find((f) => f.id === id),
    left = get('left'),
    right = get('right'),
    front = get('front'),
    used = new Set<string>(),
    pair = (x: string, y: string, a: string, b: string) =>
      (x === a && y === b) || (x === b && y === a),
    order = [
      ...UPPER,
      ...(cabinet.shell.returns ?? []).map((_, i, a) => 'return-' + (a.length - i)),
      ...(front ? [front.id] : []),
    ],
    width =
      front?.width ??
      developed.faces[0]?.width ??
      Math.max(0, ...UPPER.flatMap((id) => get(id)?.width ?? [])),
    extra = EXTRA.flatMap((id) => get(id) ?? []),
    spineFaces: ArtFace[] = [];
  for (const id of order) {
    const f = get(id);
    if (f) (f.width > width + 1e-6 ? extra : spineFaces).push(f);
  }
  const spine: { f: ArtFace; g: number }[] = [];
  for (let i = 0; i < spineFaces.length; i++) {
    const f = spineFaces[i],
      next = spineFaces[i + 1];
    if (!f) continue;
    if (!next) {
      spine.push({ f, g: 0 });
      continue;
    }
    const match = developed.closures.find(
      (c) => !used.has(c.id) && pair(c.next, c.prev, f.id, next.id),
    );
    if (match) {
      used.add(match.id);
      spine.push({ f, g: 0 }, ...match.faces.map((cf) => ({ f: cf, g: 0 })));
    } else {
      const idx = order.indexOf(f.id),
        join =
          idx >= 0 &&
          order.indexOf(next.id) === idx + 1 &&
          f.development === 'planar' &&
          next.development === 'planar' &&
          !developed.held.some((h) => pair(h.nextPartId, h.prevPartId, f.id, next.id));
      spine.push({ f, g: join ? 0 : 1 });
    }
  }
  for (const c of developed.closures) if (!used.has(c.id)) extra.push(...c.faces);
  const x = left?.width ?? 0,
    spineH = spine.reduce((s, r) => s + r.f.height + r.g, 0),
    leftH = left?.height ?? 0,
    start = Math.max(0, spineH - leftH);
  placeSides(left, right, x, width, start);
  let cy = Math.max(0, leftH - spineH);
  for (const r of spine) {
    r.f.x = x + (width - r.f.width) / 2;
    r.f.y = cy;
    cy += r.f.height + r.g;
  }
  placePeripherals(x, width, right, Math.max(start + leftH, cy), controls, extra);
  const all = [...faces, ...controls];
  return {
    faces: all,
    held: developed.held,
    seams: artSeamLinks(all, developed.held, developed.traceable),
  };
}

function legacyLayoutFaces(base: ArtFace[]): ArtFace[] {
  const faces = base.map((f) => {
    const c = { ...f };
    delete c.sideSeam;
    return c;
  });
  const get = (id: string) => faces.find((f) => f.id === id),
    left = get('left'),
    right = get('right'),
    front = get('front'),
    column = UPPER.flatMap((id) => get(id) ?? []),
    extra = EXTRA.flatMap((id) => get(id) ?? []),
    width = front?.width ?? Math.max(0, ...column.map((f) => f.width)),
    x = left?.width ?? 0;
  let y = 0;
  for (const f of column) {
    if (f.width > width) extra.push(f);
    else {
      f.x = x + (width - f.width) / 2;
      f.y = y;
      y += f.height + 1;
    }
  }
  const leftH = left?.height ?? 0,
    start = Math.max(0, y + (front?.height ?? 0) - leftH);
  placeSides(left, right, x, width, start);
  if (front) {
    front.x = x;
    front.y = Math.max(y, start + leftH - front.height);
  }
  placePeripherals(
    x,
    width,
    right,
    Math.max(y, start + leftH, (front?.y ?? 0) + (front?.height ?? 0)),
    faces.filter((f) => f.controller),
    extra,
  );
  return faces;
}

export function migrateArtworkLayout(project: ArtProject): ArtProject {
  if (!project.cabinet || project.artwork.layout === 2) return project;
  if (!project.artwork.layers.some((l) => l.faces.length > 1))
    return { ...project, artwork: { ...project.artwork, layout: 2 } };
  const next = artDevelopment(project.design, project.cabinet).faces,
    prev = legacyLayoutFaces(next),
    pm = new Map(prev.map((f) => [f.id, f])),
    nm = new Map(next.map((f) => [f.id, f])),
    layers: ArtLayer[] = [];
  let changed = false;
  for (const l of project.artwork.layers) {
    const shifted =
      l.faces.length > 1 &&
      l.faces.some((id) => {
        const a = pm.get(id),
          b = nm.get(id);
        if (!a || !b) return false;
        const p0 = placement(l, a, prev),
          p1 = placement(l, b, next);
        return Math.abs(p0.x - p1.x) > 1e-4 || Math.abs(p0.y - p1.y) > 1e-4 || p0.flip !== p1.flip;
      });
    if (!shifted) {
      layers.push(l);
      continue;
    }
    changed = true;
    const copies = l.faces.map((id, i) => {
      const f = pm.get(id),
        cid = i ? crypto.randomUUID() : l.id;
      return f
        ? separate(l, f, prev, cid)
        : validateLayer({ ...l, id: cid, faces: [id], mirror: false });
    });
    layers.push(...(layers.length + copies.length <= layerLimit ? copies : [l]));
  }
  return { ...project, artwork: { ...project.artwork, ...(changed ? { layers } : {}), layout: 2 } };
}

export function artFaces(design: Design, cabinet?: Cabinet): ArtFace[] {
  return artDevelopment(design, cabinet).faces;
}
