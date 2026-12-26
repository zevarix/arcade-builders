import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { rectangle, toAssembly } from './enclosure-geometry.mjs';
import { previewOffset } from './equipment-model.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { segmentBounds } from './enclosure-service.mjs';
import { edges, geometry, physical } from './equipment-geometry.mjs';
import { motionKinds } from './motion-model.mjs';
import { stationSolids } from './station-geometry.mjs';
import { accessoryGeometry } from './accessory-geometry.mjs';
import { virtualPart } from './accessory-model.mjs';
import { boxCorners, doorSweepBounds, reviewGeometry } from './review-geometry.mjs';
import { fitMount, transform, type Fit } from './mount-fit.mjs';
import { table, section, paragraph, measurements, type Unit } from './plan-document.mjs';

import { motionLayout, type MotionLayout } from './motion-path.mjs';
export { motionLayout, movedImage } from './motion-path.mjs';
const radians = Math.PI / 180;
const eps = 1e-7;
const near = (n: number) => Number(n.toFixed(3));
const sub = (a: Point3, b: Point3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Point3, b: Point3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Point3, b: Point3) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const norm = (p: Point3) => Math.hypot(p.x, p.y, p.z);
const overlap = (a: Bounds3, b: Bounds3) =>
  (['x', 'y', 'z'] as const).every((k) => a.max[k] > b.min[k] + eps && a.min[k] < b.max[k] - eps);

// Test all 15 separating axes for two rectangular prisms. For a swept
// interval, any projection separating both ends plus the arc sagitta is
// sufficient to exclude that entire interval. Only measured poses qualify
// as a hit. A remaining narrow interval is explicitly unresolved.
function axes(points: Point3[]) {
  const [a, b, , d, e] = points;
  return a && b && d && e ? [sub(b, a), sub(d, a), sub(e, a)] : [];
}
function apart(a: Point3[], b: Point3[], padding = 0, more: Point3[] = []) {
  const u = axes(a),
    v = axes(b);
  for (const n of [...u, ...v, ...u.flatMap((x) => v.map((y) => cross(x, y)))]) {
    const mag = norm(n);
    if (mag < eps) continue;
    const left = [...a, ...more].map((p) => dot(p, n)),
      right = b.map((p) => dot(p, n));
    const delta = (padding - eps) * mag;
    if (
      Math.max(...left) + delta <= Math.min(...right) ||
      Math.min(...left) - delta >= Math.max(...right)
    )
      return true;
  }
  return false;
}
type Hit = 'stowed' | 'playing' | 'between stops' | 'possible' | null;
function encounter(scene: MotionLayout, points: Point3[], fixed: Point3[]): Hit {
  if (!points.length || !fixed.length) return null;
  const target = bounds(fixed);
  if (!overlap(scene.swept, target)) return null;
  const at = (t: number) => points.map((p) => scene.at(p, t));
  const end = at(0);
  if (!apart(end, fixed)) return 'stowed';
  if (!apart(points, fixed)) return 'playing';
  const r = Math.max(...points.map(scene.radius));
  function span(a: number, b: number, start: Point3[], finish: Point3[], depth: number): Hit {
    const pad = r * (1 - Math.cos((scene.angle * (b - a)) / 2));
    if (apart(start, fixed, pad, finish)) return null;
    const mid = (a + b) / 2,
      pose = at(mid);
    if (!apart(pose, fixed)) return 'between stops';
    if (!depth) return 'possible';
    const left = span(a, mid, start, pose, depth - 1);
    if (left === 'between stops') return left;
    return span(mid, b, pose, finish, depth - 1) ?? left;
  }
  return span(0, 1, end, points, 7);
}

export interface MotionCheck {
  level: 'unknown' | 'note' | 'conflict';
  message: string;
}
type Report = (level: MotionCheck['level'], message: string) => void;
interface Obstacle {
  label: string;
  points: Point3[];
  reserve: boolean;
  selfRemoval: boolean;
}

// The bundle height is measured vertically above each installed playing
// surface. Keep separate footprints for a shared deck and a dock's panels.
function cableLayers(c: Cabinet, fit: Fit | null, deck: Point3[], height: number, add: Report) {
  const tops: Point3[][] = [];
  let unknown = false;
  if (c.players) {
    if (deck.length >= 4) tops.push(deck.slice(0, 4));
    else unknown = true;
  }
  if (c.mount) {
    if (!fit?.items.length) unknown = true;
    if (fit)
      for (const pack of fit.items) {
        const frame = pack.assembly.geometry.frame;
        if (!frame || !pack.finished) unknown = true;
        if (!frame) continue;
        const panel = pack.e.source.design.panel;
        tops.push(
          rectangle(panel.width, panel.depth).map((p) =>
            transform(pack.origin, fit.angle, toAssembly(frame, { ...p, belowTop: -pack.finish })),
          ),
        );
      }
  } else if (c.source && c.surfaces?.preview) {
    const { width, left, right, rearY, rear } = c.shell;
    const { pitch } = inspectShell(c.shell);
    const panel = c.source.design.panel;
    if (
      width !== null &&
      left !== null &&
      right !== null &&
      rearY !== null &&
      rear !== null &&
      pitch !== null
    ) {
      const origin = { x: previewOffset(c, width, left, right, panel.width), y: rearY, z: rear };
      tops.push(
        rectangle(panel.width, panel.depth).map((p) =>
          transform(origin, pitch, { ...p, z: panel.thickness }),
        ),
      );
    }
    unknown = true; // A visual snapshot has no measured mount.
  }
  if (unknown || !tops.length)
    add(
      'unknown',
      'Stored cable clearance needs the installed deck position and finished top height.',
    );
  return tops.map((top) => [...top.map((p) => ({ ...p, z: p.z + height })), ...top]);
}

function obstacles(c: Cabinet, scene: MotionLayout, add: Report) {
  const out: Obstacle[] = [];
  const item = (label: string, points: Point3[], reserve = false, selfRemoval = false) => {
    if (points.length) out.push({ label, points, reserve, selfRemoval });
  };
  const { width, rearY, run, rear, front, left, right } = c.shell;
  const m = c.motion;
  const fit = c.mount ? fitMount(c.shell, c.mount, c.equipment) : null;
  const review = reviewGeometry(c, fit);
  if (c.equipment) {
    const eq = geometry(c.equipment);
    for (const part of eq.parts) {
      if (part.owner === 'display' || !physical(part)) continue;
      item(part.label, part.points, part.role === 'space');
      if (part.travel)
        item(
          part.label + ' service path',
          boxCorners(segmentBounds(part.points, part.travel, 0, 1)),
          true,
        );
    }
    if (eq.missing.some((name) => name.startsWith('Bezel')))
      add('unknown', 'Finish the stationary bezel and opening measurements.');
    if (
      c.equipment.modules.some(
        (p) => !eq.parts.some((v) => v.owner === p.id && v.role === 'module'),
      )
    )
      add('unknown', 'Measure fixed equipment before comparing its position.');
  }
  for (const part of review.parts) {
    if (part.role === 'passage' || part.role === 'contact') continue;
    if (part.role === 'door') {
      const door = c.review?.doors.find((d) => d.id === part.id);
      if (door) item(part.label + ' sweep', boxCorners(doorSweepBounds(part.points, door)), true);
    }
    if (part.travel) {
      const selfRemoval =
        part.role === 'removal' &&
        c.review?.removals.some((r) => r.id === part.id && r.target === 'display');
      item(
        part.label + ' travel',
        boxCorners(segmentBounds(part.points, part.travel, 0, 1)),
        true,
        selfRemoval,
      );
    } else item(part.label, part.points, part.role === 'airpath' || part.role === 'exclusion');
  }
  if (review.missing.length)
    add('unknown', 'Complete the measurements in Review for opening panels and service checks.');
  for (const p of c.accessories ?? []) {
    if (virtualPart(p.kind) || p.face === 'floor') continue;
    const g = accessoryGeometry(c, p);
    if (!g?.footprint.length || p.depth === null || p.projection === null)
      add('unknown', 'Confirm the full envelope of ' + p.label + '.');
    if (!g) continue;
    item(p.label, g.inside);
    item(p.label, g.outside);
    for (const s of g.spaces)
      if (s.role !== 'border') item(p.label + ' ' + s.role, s.points, s.role !== 'box');
  }
  const stations = stationSolids(c);
  for (const p of stations) {
    if (p.unknown) add('unknown', 'Measure ' + p.label + ' before assessing closure.');
    item(p.label, p.points);
  }
  for (const block of fit?.blocks ?? []) item(block.label, boxCorners(bounds(block.points)), true);
  for (const pack of fit?.items ?? []) {
    if (pack.unknown.length)
      add('unknown', 'Complete ' + pack.label + ' and its removal measurements.');
    if (pack.envelope.length) item(pack.label, boxCorners(bounds(pack.envelope)), true);
    for (const solid of pack.solids) {
      if (solid.kind === 'footprint' || !solid.points.length) continue;
      if (solid.moving && pack.lid)
        item(pack.label + ' lid', boxCorners(segmentBounds(solid.points, pack.lid, 0, 1)), true);
    }
  }
  if (
    width !== null &&
    left !== null &&
    right !== null &&
    run !== null &&
    rearY !== null &&
    rear !== null &&
    front !== null
  ) {
    const deck = (offset: number) => [
      { x: left, y: rearY, z: rear + offset },
      { x: width - right, y: rearY, z: rear + offset },
      { x: width - right, y: rearY + run, z: front + offset },
      { x: left, y: rearY + run, z: front + offset },
    ];
    // Thin reference surface. Do not assume a particular deck stock.
    item('Control ledge', [...deck(0), ...deck(-0.0001)]);
  }
  if (m?.bundle) {
    const panel = stations.find((p) => p.id === 'deck');
    for (const layer of cableLayers(c, fit, panel?.points ?? [], m.bundle, add))
      item('Stored cable', layer, true);
  }
  item('Fixed mechanism', scene.drive);
  return out;
}
function inspectSurroundings(c: Cabinet, scene: MotionLayout, add: Report) {
  const moving: [string, Point3[]][] = [
    ['Frame', scene.panel],
    ['Connector', scene.plug],
    ['Bracket', scene.bracket],
  ];
  const seen = new Set<string>();
  for (const ob of obstacles(c, scene, add)) {
    if (scene.drive.length && ob.points !== scene.drive && !apart(scene.drive, ob.points))
      add('conflict', 'Fixed mechanism / ' + ob.label + ' overlap.');
    // The display's own extraction starts inside its frame. The fixed drive still matters.
    if (ob.selfRemoval) continue;
    for (const [label, part] of moving) {
      const hit = encounter(scene, part, ob.points);
      if (!hit) continue;
      const desc = label + ' / ' + ob.label;
      if (seen.has(desc)) break;
      seen.add(desc);
      if (hit === 'possible')
        add(
          'unknown',
          desc + ' · possible intersection between modeled positions. Inspect the full travel.',
        );
      else
        add(
          'conflict',
          desc + ' · ' + (ob.reserve ? 'envelopes overlap ' : 'interference ') + hit + '.',
        );
      break;
    }
    if (scene.service.length && !apart(scene.service, ob.points))
      add('conflict', 'Playing service access / ' + ob.label + ' overlap.');
  }
}
function aperture(c: Cabinet, scene: MotionLayout, add: Report) {
  const d = c.equipment?.display;
  if (!d?.cover) return;
  const opening = edges(d.cover.opening),
    { tilt, x, y, z } = d.body;
  if (!opening || tilt === null || x === null || y === null || z === null || !scene.image.length) {
    add('unknown', 'Confirm the active image against the fixed bezel opening.');
    return;
  }
  const angle = tilt * radians;
  for (const t of c.motion?.kind === 'rotation' ? [1, 0] : [1]) {
    const clipped = scene.image.some((p) => {
      const v = scene.at(p, t),
        u = v.x - x,
        h = (v.z - z) * Math.cos(angle) - (v.y - y) * Math.sin(angle);
      return (
        u < opening.left - eps ||
        u > opening.right + eps ||
        h < opening.low - eps ||
        h > opening.high + eps
      );
    });
    if (clipped)
      add(
        'conflict',
        'Fixed bezel clips the active image ' + (t ? 'in play.' : 'at the rotated stop.'),
      );
  }
}
export function motionChecks(c: Cabinet): MotionCheck[] {
  const warnings: MotionCheck[] = [];
  const m = c.motion;
  if (!m) return warnings;
  const add: Report = (level, message) => {
    warnings.push({ level, message });
  };
  const scene = motionLayout(c);
  if (!scene) {
    add(
      'unknown',
      'Measure the display housing, location and tilt in Equipment. Complete travel and pivot coordinates to see movement.',
    );
    return warnings;
  }
  const { shell: s } = c;
  const full = bounds([...boxCorners(scene.swept), ...scene.drive]);
  const { width, left, right } = s;
  if (left === null || right === null || width === null)
    add('unknown', 'Complete the side stock and width.');
  else if (full.min.x < left - eps || full.max.x > width - right + eps)
    add('conflict', 'Check side walls. The travel or mechanism exceeds the inside width.');
  if (full.min.z < -eps) add('conflict', 'Travel or mechanism reaches below the shell base.');
  if (m.shelf === null)
    add('unknown', 'Measure the shelf underside from the shell base, if present.');
  else if (full.max.z > m.shelf + eps)
    add('conflict', 'Shelf clearance short by ' + near(full.max.z - m.shelf) + ' in.');
  if (m.wall === null) add('unknown', 'Measure any rear wall gap from the back of the shell.');
  else if (full.min.y < -m.wall - eps)
    add('conflict', 'Rear wall clearance short by ' + near(-full.min.y - m.wall) + ' in.');
  if (scene.service.length) {
    const space = bounds(scene.service);
    if (
      left !== null &&
      right !== null &&
      width !== null &&
      (space.min.x < left - eps || space.max.x > width - right + eps)
    )
      add('conflict', 'Playing service access exceeds the inside width between side walls.');
    if (space.min.z < -eps) add('conflict', 'Playing service access extends below the shell base.');
    if (m.shelf !== null && space.max.z > m.shelf + eps)
      add(
        'conflict',
        'Playing service access / shelf clearance short by ' + near(space.max.z - m.shelf) + ' in.',
      );
    if (m.wall !== null && space.min.y < -m.wall - eps)
      add(
        'conflict',
        'Playing service access / rear wall clearance short by ' +
          near(-space.min.y - m.wall) +
          ' in.',
      );
  }
  if (m.rim === null || m.backing === null)
    add('unknown', 'Measure the frame border and backing. Preview uses only known sizes.');
  if (!scene.image.length) add('unknown', 'Measure the active image in Equipment.');
  if (!scene.drive.length)
    add(
      'unknown',
      'Enter the ' +
        (m.powered ? 'motor' : 'manual mechanism') +
        ' envelope and its mounting offset.',
    );
  if (m.stop === null) add('unknown', 'Enter the measured stop limit.');
  else if (m.travel !== null && Math.abs(m.travel) > m.stop + eps)
    add('conflict', 'Requested travel exceeds the stop limit.');
  if (!m.service) add('unknown', 'Measure service access behind the moving frame in play.');
  if (!scene.plug.length || m.slack === null)
    add(
      'unknown',
      'Enter the display connector dimensions in Equipment and available cable slack here.',
    );
  else {
    const need = Math.max(...scene.plug.map(scene.length));
    if (m.slack + eps < need)
      add(
        'conflict',
        'Cable slack falls below the conservative connector path of ' + near(need) + ' in.',
      );
    else
      add(
        'note',
        'Longest connector travel ' +
          near(need) +
          ' in. Check routing, strain relief and snag points.',
      );
  }
  if (m.bend === null || m.routed === null)
    add('unknown', 'Measure the minimum and routed cable bend radii.');
  else if (m.routed + eps < m.bend)
    add('conflict', 'Cable bend is tighter than the minimum radius.');
  if (m.kind === 'case') {
    if (m.bundle === null)
      add('unknown', 'Measure the stored cable height over the deck. Use zero for an empty deck.');
    const tilt = c.equipment?.display?.body.tilt;
    if (tilt != null && m.travel !== null && Math.abs(m.travel - 90 - tilt) > eps)
      add('conflict', 'The lid does not close parallel to the base at this angle.');
    const depth = s.base;
    if (
      width !== null &&
      depth !== null &&
      (scene.stowed.min.x < -eps ||
        scene.stowed.max.x > width + eps ||
        scene.stowed.min.y < -eps ||
        scene.stowed.max.y > depth + eps)
    )
      add('conflict', 'Closed lid overhangs the base footprint.');
    add(
      'unknown',
      'Verify the hinge gap, skirt depth, latch engagement, lid stop and seal on the physical case.',
    );
  }
  if (m.kind === 'rotation' && m.travel !== null && Math.abs(Math.abs(m.travel) - 90) > eps)
    add('note', 'This turn does not exchange landscape and portrait exactly.');
  aperture(c, scene, add);
  inspectSurroundings(c, scene, add);
  add(
    'note',
    'Check every position on a physical mock-up. The sweep cannot certify load capacity, motor torque, wiring or pinch protection.',
  );
  return warnings;
}

export function motionPlan(c: Cabinet, unit: Unit): string {
  const m = c.motion;
  if (!m) return '';
  const scene = motionLayout(c),
    { length, box, point } = measurements(unit);
  const travel = (n: number | null) =>
    n === null ? 'Unknown' : m.kind === 'lift' ? length(n) : n + '°';
  return (
    section('Display motion · ' + motionKinds[m.kind]) +
    paragraph(
      'Coordinates are relative to the shell base. The stored Equipment pose is the playing position. The moving envelope includes measured connector and bracket extents. Confirm the actual frame, service route and cable attachments.',
    ) +
    table(
      'Mount and travel',
      ['Feature', 'Measurement'],
      [
        ['Travel / stop', travel(m.travel) + ' / ' + travel(m.stop)],
        ['Pivot or guide center in play', scene ? point(scene.pivot) : 'Unknown'],
        ['Frame border / backing', length(m.rim) + ' / ' + length(m.backing)],
        [
          m.powered ? 'Powered mechanism' : 'Manual mechanism',
          box(scene?.drive.length ? bounds(scene.drive) : null),
        ],
        ['Shelf height / wall gap', length(m.shelf) + ' / ' + length(m.wall)],
        ['Cable slack / service space', length(m.slack) + ' / ' + length(m.service)],
        ['Minimum / routed bend', length(m.bend) + ' / ' + length(m.routed)],
        ...(m.kind === 'case' ? [['Stored cable height', length(m.bundle)]] : []),
      ],
    ) +
    table(
      'Screen assembly travel',
      ['Position', 'Measured bounds'],
      [
        [m.kind === 'rotation' ? 'Rotated' : 'Stowed', box(scene?.stowed ?? null)],
        ['Playing', box(scene?.play ?? null)],
        ['Entire sweep', box(scene?.swept ?? null)],
      ],
    ) +
    table(
      'Motion checks',
      ['Status', 'Observation'],
      motionChecks(c).map((f) => [f.level, f.message]),
    )
  );
}
