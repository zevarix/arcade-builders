import { deriveEnclosureGeometry } from './enclosure-geometry.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { analyzeLayerStack } from './enclosure-layers.mjs';
import {
  analyzeInstalledGeometry,
  bounds,
  comparePair,
  contactCheck,
  volumeCorners,
} from './enclosure-installed.mjs';
import { analyzeServiceAccess, segmentBounds } from './enclosure-service.mjs';
import { faces, sourceOf, accessKeys } from './dock-model.mjs';
import type { Box, Contact, Dock, Slot, Receiver, Face, Margins } from './dock-model.mjs';

export type Result = 'unknown' | 'conflict' | 'meets' | 'recorded' | 'not applicable';
export interface Check {
  name: string;
  status: Result;
  gap: number | null;
  required: number | null;
  axis: string;
}
const axes = [
  ['x', 'left', 'right', 'width'],
  ['y', 'rear', 'front', 'depth'],
  ['z', 'bottom', 'top', 'height'],
] as const;
const epsilon = 1e-9;
const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function extent(b: Box): Bounds3 {
  const { x, y, z, width, depth, height } = b;
  return { min: { x, y, z }, max: { x: x + width, y: y + depth, z: z + height } };
}
export function shift(b: Bounds3, p: Point3): Bounds3 {
  const move = (v: Point3) => ({ x: v.x + p.x, y: v.y + p.y, z: v.z + p.z });
  return { min: move(b.min), max: move(b.max) };
}
function envelope(boxes: Bounds3[]) {
  return bounds(boxes.flatMap((b) => [b.min, b.max]));
}
function expand(b: Bounds3, m: Margins) {
  const out = { min: { ...b.min }, max: { ...b.max } };
  for (const [axis, lo, hi] of axes) {
    out.min[axis] -= m[lo] ?? 0;
    out.max[axis] += m[hi] ?? 0;
  }
  return out;
}
function check(
  name: string,
  gap: number | null,
  required: number | null,
  known = true,
  axis = '',
): Check {
  const status =
    gap === null
      ? 'unknown'
      : gap + epsilon < (required ?? 0)
        ? 'conflict'
        : known && required !== null
          ? 'meets'
          : 'unknown';
  return { name, gap, required, status, axis };
}
function evidence(name: string, status: Result): Check {
  return { name, status, gap: null, required: null, axis: '' };
}
function sideChecks(box: Bounds3, r: Receiver, growth: Margins): Record<Face, Check> {
  function low(axis: keyof Point3, f: Face) {
    return check(
      label(f),
      box.min[axis] - (r.loss[f] ?? 0),
      r.gap[f],
      growth[f] !== null && r.loss[f] !== null,
      axis,
    );
  }
  function high(axis: keyof Point3, f: Face, n: number | null) {
    return check(
      label(f),
      n === null ? null : n - (r.loss[f] ?? 0) - box.max[axis],
      r.gap[f],
      growth[f] !== null && r.loss[f] !== null,
      axis,
    );
  }
  return {
    left: low('x', 'left'),
    right: high('x', 'right', r.width),
    rear: low('y', 'rear'),
    front: high('y', 'front', r.depth),
    bottom: low('z', 'bottom'),
    top: high('z', 'top', r.height),
  };
}
interface Target {
  label: string;
  box: Bounds3;
  growth?: Margins;
}
function against(
  a: Bounds3,
  growth: Margins | undefined,
  b: Target,
  gap: number | null,
  prefix = '',
): Check {
  const pair = comparePair(
    { id: 'a', state: 'measured', bounds: a },
    { id: 'b', state: 'measured', bounds: b.box },
    gap,
  );
  // A separating axis only needs the two facing uncertainties. Never infer
  // clearance on a missing face from the tolerance on the opposite face.
  let known = false;
  for (const [axis, lo, hi] of axes) {
    if (axis !== pair.separationAxis) continue;
    const right = b.box.min[axis] - a.max[axis] >= a.min[axis] - b.box.max[axis];
    known = growth?.[right ? hi : lo] !== null && b.growth?.[right ? lo : hi] !== null;
  }
  return check(prefix + b.label, pair.axisGap, gap, known, pair.separationAxis ?? '');
}
function contact(input: Contact | null, at: Point3) {
  if (!input) return { status: 'unknown' as const, area: null, gap: null };
  const { axis, part } = input;
  const mating = {
    ...part,
    plane: part.plane + at[axis],
    u: part.u + (axis === 'x' ? at.y : at.x),
    v: part.v + (axis === 'z' ? at.y : at.z),
  };
  const result = contactCheck({
    id: 'contact',
    label: 'Dock contact',
    kind: 'hard-contact',
    role: axis === 'z' ? 'load-bearing' : 'locator',
    state: 'measured',
    axis,
    datum: input.dock,
    mating,
  });
  return {
    status: result.status === 'conflict' ? ('conflict' as const) : ('meets' as const),
    area: result.overlapArea,
    gap: result.planeGap,
  };
}
function removal(slot: Slot, box: Bounds3, r: Receiver) {
  const offset = { x: 0, y: 0, z: 0 };
  const move = slot.path;
  if (move)
    for (const [axis, lo, hi, dim] of axes) {
      if (move.face !== lo && move.face !== hi) continue;
      const positive = move.face === hi;
      offset[axis] = positive ? move.distance : -move.distance;
      const size = r[dim];
      const end = shift(box, offset);
      const gap = positive ? (size === null ? null : end.min[axis] - size) : -end.max[axis];
      return {
        offset,
        swept: envelope([box, end]),
        exit: check(
          'Clear of ' + move.face + ' edge',
          gap,
          0,
          slot.growth[positive ? lo : hi] !== null,
          axis,
        ),
      };
    }
  return { offset, swept: null, exit: evidence('Removal direction and distance', 'unknown') };
}
function geometry(dock: Dock, slot: Slot) {
  const doc = sourceOf(dock, slot);
  const { measurements } = doc;
  const base = { ...doc, schemaVersion: 1 as const };
  const g = deriveEnclosureGeometry(base);
  if (!g.bodyBounds) throw Error('A measured case is required.');
  const { layers, installation, service } = measurements;
  const stack = layers ? analyzeLayerStack(base, layers).fullStack : null;
  const installed = installation ? analyzeInstalledGeometry(base, installation) : null;
  const lid =
    installation && service ? analyzeServiceAccess(base, { installation, ...service }) : null;
  const solids = [g.bodyBounds],
    swing: Bounds3[] = [];
  const missing: string[] = [];
  if (g.slab) solids.push(g.slab.bounds);
  else missing.push('Panel placement');
  if (stack?.status === 'measured-arithmetic') {
    for (const layer of stack.boundaries) {
      if (layer.bounds) solids.push(layer.bounds);
      if (!g.frame || !lid?.effective || layer.layerId === 'slab') continue;
      const corners = volumeCorners(
        {
          kind: 'panel-prism',
          x: 0,
          y: 0,
          belowTop: layer.topBelow,
          width: g.panelDimensions.width,
          depth: g.panelDimensions.depth,
          height: layer.bottomBelow - layer.topBelow,
        },
        g.frame,
      );
      if (corners) swing.push(segmentBounds(corners, lid.effective, 0, 1));
    }
  } else missing.push('Complete layer thickness');
  if (!installed?.volumes.some((v) => v.purpose === 'occupied' && v.bounds))
    missing.push('Installed hardware and projections');
  for (const v of installed?.volumes ?? []) {
    if (v.state === 'absent') continue;
    if (!v.bounds) missing.push(v.label + ' bounds');
    else if (v.purpose === 'occupied') solids.push(v.bounds);
  }
  for (const p of lid?.paths ?? []) if (p.swept) swing.push(p.swept);
  if (doc.source.design.panelImage) missing.push('Artwork bytes · reference only');
  const nominal = shift(envelope(solids), slot.at);
  const box = expand(nominal, slot.growth);
  const path = removal(slot, box, dock.receiver);
  const travel =
    lid?.effective && g.slab && swing.length
      ? expand(shift(envelope(swing), slot.at), slot.growth)
      : null;
  return { slot, doc, nominal, box, missing, travel, lid, installed, ...path };
}

function status(value: string): Result {
  if (value === 'meets-modeled-condition') return 'meets';
  if (value === 'not-applicable') return 'not applicable';
  if (value === 'conflict' || value === 'recorded') return value;
  return 'unknown';
}
export function inspectDock(dock: Dock) {
  const receiver = dock.receiver;
  const placed = dock.slots.map((s) => geometry(dock, s));
  const obstacles: Target[] = dock.obstacles.map((o) => ({ label: o.label, box: extent(o.box) }));
  const targets: Target[] = placed.map(({ slot, box }) => ({
    label: slot.label,
    box,
    growth: slot.growth,
  }));
  const slots = placed.map((entry, index) => {
    const { slot, doc, box, nominal, swept, offset, exit, travel, missing, installed, lid } = entry;
    const others = [...targets.filter((_, i) => i !== index), ...obstacles];
    const sides = sideChecks(box, receiver, slot.growth);
    const compare = (a: Bounds3, b: Target, prefix = '') =>
      against(a, slot.growth, b, b.growth ? receiver.between : 0, prefix);
    const seated = others.map((b) => compare(box, b));
    const path = swept ? others.map((b) => compare(swept, b)) : [];
    if (slot.path) for (const f of faces) if (f !== slot.path.face) path.push(sides[f]);
    const access: Check[] = [
      evidence(
        'Dock retention',
        slot.retained === 'yes' ? 'recorded' : slot.retained === 'no' ? 'conflict' : 'unknown',
      ),
      evidence('Cable during removal', slot.cable === 'unknown' ? 'unknown' : 'recorded'),
    ];
    for (const key of accessKeys) {
      const zone = slot[key];
      if (!zone) {
        access.push(
          evidence(
            label(key) + ' space',
            key === 'connector' && slot.cable === 'absent' ? 'not applicable' : 'unknown',
          ),
        );
        continue;
      }
      for (const target of [...targets, ...obstacles])
        access.push(against(extent(zone), undefined, target, 0, label(key) + ' / '));
    }
    for (const v of installed?.volumes ?? []) {
      if (v.purpose !== 'required-empty' || v.state === 'absent') continue;
      if (!v.bounds) {
        access.push(evidence(v.label, 'unknown'));
        continue;
      }
      const reserved = expand(shift(v.bounds, slot.at), slot.growth);
      for (const target of others) access.push(compare(reserved, target, v.label + ' / '));
      if (
        swept &&
        slot.cable === 'connected' &&
        (v.role === 'connector-access' || v.role === 'cable-bend')
      ) {
        const cableSweep = envelope([reserved, shift(reserved, offset)]);
        for (const target of others) path.push(compare(cableSweep, target, v.label + ' / '));
        const limits = sideChecks(cableSweep, receiver, slot.growth);
        for (const f of faces)
          if (f !== slot.path?.face)
            path.push({ ...limits[f], name: v.label + ' / ' + limits[f].name });
      }
    }
    const service: Check[] = [];
    if (travel) {
      service.push(
        ...others.map((b) => compare(travel, b, 'Lid / ')),
        ...Object.values(sideChecks(travel, receiver, slot.growth)),
      );
    } else service.push(evidence('Lid travel', 'unknown'));
    if (lid) {
      for (const [name, value] of Object.entries(lid.checks))
        service.push(evidence('Enclosure ' + name, status(value)));
      for (const [key, pairs] of [
        ['closed', lid.closed],
        ['open', lid.opened],
        ['in motion', lid.sweep],
      ] as const) {
        if (pairs.some((p) => p.status === 'conflict'))
          service.push(evidence('Enclosure conflict ' + key, 'conflict'));
        if (pairs.some((p) => p.status === 'unknown'))
          service.push(evidence('Enclosure pairs ' + key, 'unknown'));
      }
    } else service.push(evidence('Lid latch, hold-open and cable review', 'unknown'));
    if (slot.cable === 'unknown') path.push(evidence('Cable during removal', 'unknown'));
    if (
      slot.cable === 'connected' &&
      !installed?.volumes.some((v) => v.role === 'cable-bend' && v.bounds)
    )
      path.push(evidence('Connected cable bend path', 'unknown'));
    if (faces.some((f) => slot.growth[f] === null)) missing.push('Case tolerance');
    if (faces.some((f) => receiver.loss[f] === null)) missing.push('Receiver tolerance');
    if (faces.some((f) => receiver.gap[f] === null) || receiver.between === null)
      missing.push('Requested gaps');
    return {
      id: slot.id,
      label: slot.label,
      digest: slot.digest,
      source: doc.label,
      datum: doc.datumLabel,
      nominal,
      box,
      sides,
      seated,
      path,
      swept,
      offset,
      exit,
      travel,
      service,
      access,
      support: contact(slot.support, slot.at),
      locator: contact(slot.locator, slot.at),
      missing,
    };
  });
  return {
    kind: 'arcade-builders-dock-report',
    dockId: dock.id,
    label: dock.label,
    units: 'in',
    qualification: 'not-qualified',
    receiver,
    obstacles: dock.obstacles,
    slots,
  };
}
export type DockReport = ReturnType<typeof inspectDock>;
