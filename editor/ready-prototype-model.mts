import { close } from './blank-replay.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { sourceOf } from './dock-model.mjs';
import {
  caseLayout,
  caseStock,
  floors,
  joints,
  newFabrication,
  type CaseShape,
} from './ready-fabrication-model.mjs';
import type { Workshop } from './ready-record.mjs';

export const prototypeMounts = ['Dock receiver', 'Portable base', 'Raised feet'] as const;
export interface Prototype extends CaseShape {
  mount: (typeof prototypeMounts)[number];
  feet: number | null;
}

// A slot identifies the physical stick. Two slots may share a pinned source.
export function prototypeCases(c: Cabinet, w: Workshop) {
  const dock = c.mount?.source;
  if (dock?.kind !== 'arcade-builders-dock') return [];
  const f = w.fabrication ?? newFabrication(c);
  return dock.slots.map((s, index) => {
    const a = f.cases[index];
    if (a?.slot !== s.id || a.digest !== s.digest) throw Error('Check case revisions.');
    const e = sourceOf(dock, s);
    const { body, shape, mismatch, missing } = caseStock(e, a);
    const { panel } = e.source.design;
    const { pose } = e;
    // Keep the pinned slab at its original X/Y. Only a level slab seated
    // directly on a level case can follow a change of wall height.
    const reach =
      pose &&
      body.frontTop === body.rearTop &&
      pose.zRear === pose.zFront &&
      close(pose.zRear, body.rearTop + panel.thickness)
        ? pose.y + panel.depth
        : null;
    const current: Prototype = { ...shape, mount: 'Dock receiver', feet: null };
    const { depth, height, loss, gap } = dock.receiver;
    // A partial allowance can already expose a conflict. It can never
    // establish clearance when tolerance, growth or hardware is unknown.
    const knownAllowance = (face: 'front' | 'top') =>
      (loss[face] ?? 0) + (gap[face] ?? 0) + (s.growth[face] ?? 0);
    return {
      id: 'C' + (index + 1),
      slot: s.id,
      digest: s.digest,
      label: s.label,
      current,
      body: structuredClone(body),
      missing,
      mismatch,
      reach,
      thickness: panel.thickness,
      lift: s.at.z,
      frontLimit: depth === null ? null : depth - s.at.y,
      topLimit: height,
      frontReserve: knownAllowance('front'),
      topReserve: knownAllowance('top'),
    };
  });
}
export type PrototypeCase = ReturnType<typeof prototypeCases>[number];

export const prototypeMinimum = { depth: 0.125, height: 0.125, wall: 0.01, base: 0.01, feet: 0.01 };
export const prototypeMaximum = 120;
export function invalidSizes(t: Prototype) {
  return (['depth', 'height', 'wall', 'base', 'feet'] as const).filter((key) => {
    if (key === 'feet' && t.mount !== 'Raised feet') return false;
    const n = t[key];
    return n !== null && (!Number.isFinite(n) || n < prototypeMinimum[key] || n > prototypeMaximum);
  });
}

// Unit conversion can turn a flush edge into a sub-picometre overhang.
const difference = (a: number, b: number) => (close(a, b) ? 0 : a - b);

function dimensions(c: PrototypeCase, t: Prototype, active: boolean) {
  const { body, reach, thickness, frontLimit, topLimit } = c;
  const { depth, height, wall, base, mount } = t;
  if (
    (!active && invalidSizes(t).length) ||
    !joints.includes(t.joint) ||
    !floors.includes(t.floor) ||
    !prototypeMounts.includes(mount)
  )
    return null;
  const layout = caseLayout(body, t);
  const blanks = active && c.mismatch.length ? null : layout.blanks;
  const area = blanks
    ? 2 * (blanks.length + blanks.width) * blanks.height + blanks.floorWidth * blanks.floorDepth
    : null;
  const docked = mount === 'Dock receiver';
  const lift = docked ? c.lift : mount === 'Portable base' ? 0 : t.feet;
  const surface = lift === null || reach === null ? null : lift + height + thickness;
  const overhang = reach === null ? null : difference(reach, depth);
  const front =
    docked && frontLimit !== null && reach !== null
      ? difference(frontLimit, Math.max(depth, reach))
      : null;
  const top =
    docked && topLimit !== null && surface !== null ? difference(topLimit, surface) : null;
  const holds = layout.holds;
  if (c.mismatch.length) holds.push('Reconcile stock with the pinned case before cutting.');
  if (active && c.missing.length) holds.push('Verify stock for ' + c.missing.join(', ') + '.');
  if (reach === null) holds.push('Check panel seating and pitch. Slab extents unknown.');
  if (lift === null) holds.push('Measure the height of the feet.');
  if (overhang)
    holds.push(
      overhang > 0
        ? 'Panel projects past the front. Check edge support.'
        : 'Body extends past the panel. Check the open edge.',
    );
  if (docked && (front === null || top === null)) holds.push('Receiver margins incomplete.');
  if ((front !== null && front < 0) || (top !== null && top < 0))
    holds.push('Case or slab exceeds the receiver. Revisit placement.');
  else {
    if (front !== null && difference(front, c.frontReserve) < 0)
      holds.push('The front margin falls short of the recorded allowances.');
    if (top !== null && difference(top, c.topReserve) < 0)
      holds.push('The top margin falls short of the recorded allowances.');
  }
  const inside =
    blanks && wall && base ? [body.width - 2 * wall, depth - 2 * wall, height - base] : null;
  return { blanks, inside, area, surface, overhang, front, top, holds };
}

export function comparePrototype(c: PrototypeCase, trial: Prototype = c.current) {
  const current = dimensions(c, c.current, true);
  const alternate = dimensions(c, trial, false);
  const areaChange =
    current?.area != null && alternate?.area != null
      ? difference(alternate.area, current.area)
      : null;
  return { current, alternate, areaChange };
}
