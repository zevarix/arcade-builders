import {
  at,
  mountingCapsule,
  outlineCore,
  outlineDistance,
  recessCenter,
  segmentDistance,
  type Component,
  type Design,
  type PanelPocket,
  type Point,
  type ProjectedMount,
  type ProjectedPlate,
} from '../model.mjs';

type Cut = Pick<PanelPocket, 'width' | 'height' | 'radius' | 'x' | 'y' | 'depth' | 'label'>;
type Measure = (n: number) => string;
const epsilon = 1e-7;

export function roundCut(p: Component) {
  if (!p.recess) return;
  const { diameter, depth } = p.recess;
  return {
    ...recessCenter(p),
    width: diameter,
    height: diameter,
    radius: diameter / 2,
    depth,
    label: p.label + ' recess',
  };
}

export function pocketCuts(design: Design): Cut[] {
  const cuts: Cut[] = [...(design.pockets ?? [])];
  for (const p of design.parts) {
    const cut = roundCut(p);
    if (cut) cuts.push(cut);
  }
  return cuts;
}

// An offset or rotated plate can touch a pocket even if none of its corners
// enter it. Test the plate edges against the rounded outline's swept core.
function touches(
  cut: Pick<Cut, 'x' | 'y' | 'width' | 'height' | 'radius'>,
  a: Point,
  b: Point,
  radius: number,
) {
  if (outlineDistance(cut, a) <= radius + epsilon || outlineDistance(cut, b) <= radius + epsilon)
    return true;
  const core = outlineCore(cut);
  return core.some(
    (p, i) =>
      segmentDistance({ a, b, radius }, { a: p, b: at(core, (i + 1) % core.length), radius: 0 }) <=
      cut.radius + radius + epsilon,
  );
}

function local(plate: ProjectedPlate, point: Point): Point {
  const t = (plate.angle * Math.PI) / 180,
    dx = point[0] - plate.x,
    dy = point[1] - plate.y;
  return [dx * Math.cos(t) + dy * Math.sin(t), dy * Math.cos(t) - dx * Math.sin(t)];
}

export function plateReview(
  plate: ProjectedPlate,
  cuts: Cut[],
  mounts: ProjectedMount[],
  m: Measure,
  warnings: string[],
  warnOwner: (id: string, warning: string) => void,
) {
  const notes = [
    'Entered plate ' +
      m(plate.width) +
      ' × ' +
      m(plate.depth) +
      ' at ' +
      plate.angle +
      '° clockwise · X ' +
      m(plate.x) +
      ' / Y ' +
      m(plate.y) +
      ' · Thickness ' +
      (plate.thickness === null ? 'unknown' : m(plate.thickness)),
  ];
  if (plate.conflict) warnings.push('Resolve mounting plate interference in the panel view.');
  if (plate.thickness === null)
    warnings.push('Measure plate thickness and check its bearing face.');
  const face = { width: plate.width, height: plate.depth, x: 0, y: 0, radius: 0 };
  for (const mount of mounts) {
    const { a, b, radius } = mountingCapsule(mount);
    const start = local(plate, a),
      end = local(plate, b);
    // Owned fasteners need full containment. Another control's fastener
    // must clear the entire footprint, including the middle of a slot.
    if (mount.partId !== plate.partId) {
      if (touches(face, start, end, radius)) {
        const message =
          mount.label +
          ' touches or overlaps the projected plate of ' +
          plate.label +
          '. Check fastener access and clearance.';
        warnings.push(message);
        warnOwner(mount.partId, message);
      }
      continue;
    }
    if ([start, end].some((p) => outlineDistance(face, p) + radius >= -epsilon))
      warnings.push(
        'Mount ' +
          (mount.index + 1) +
          ' reaches or crosses the projected plate edge. Verify its location and bearing.',
      );
  }
  for (const cut of cuts) {
    const gap = -Math.max(...plate.points.map((p) => outlineDistance(cut, p)));
    if (gap <= epsilon) {
      const coversCenter = outlineDistance(face, local(plate, [cut.x, cut.y])) <= epsilon;
      if (
        coversCenter ||
        plate.points.some((p, i) => touches(cut, p, at(plate.points, (i + 1) % 4), 0))
      )
        warnings.push(
          cut.label +
            ' · Plate touches or crosses a pocket wall. Verify if it bridges the cut or needs a full seat.',
        );
      continue;
    }
    // Convexity makes the furthest corner decisive. A planar projection
    // cannot confirm the contact path, an offset base or a stepped flange.
    notes.push(cut.label + ' · Nearest projected plate corner to wall ' + m(gap));
    if (plate.thickness !== null) {
      const delta = plate.thickness - cut.depth;
      notes.push(
        'If flat on this floor, plate face ' +
          (Math.abs(delta) <= epsilon
            ? 'flush with underside'
            : m(Math.abs(delta)) +
              (delta > 0 ? ' proud of underside' : ' recessed from underside')),
      );
    }
  }
  return notes;
}

export function mountReview(
  mount: ProjectedMount,
  cuts: Cut[],
  design: Design,
  mounts: ProjectedMount[],
  m: Measure,
  warnings: string[],
) {
  const { hole, x, y, index } = mount;
  const capsule = mountingCapsule(mount);
  const { a, b, radius } = capsule;
  const label = 'Mount ' + (index + 1);
  const notes = [
    label +
      ' · ' +
      (hole.kind === 'blind' ? 'Blind' : 'Through') +
      (hole.slot
        ? ' slot ' +
          m(hole.diameter) +
          ' × ' +
          m(hole.slot.length) +
          ' overall at ' +
          hole.slot.angle +
          '°'
        : ' hole Ø ' + m(hole.diameter)) +
      ' · X ' +
      m(x) +
      ' / Y ' +
      m(y),
  ];
  if (hole.kind === 'blind') {
    notes.push('Depth from underside ' + m(hole.depth));
    const { width, depth, thickness, radius: corner } = design.panel;
    const panel = { x: width / 2, y: depth / 2, width, height: depth, radius: corner };
    // A nominal web above a blind cut only exists if its whole sweep lies
    // in the panel and clears every bore and other mounting operation.
    if (
      [a, b].some((point) => outlineDistance(panel, point) + radius >= -epsilon) ||
      design.parts.some((p) => {
        if (p.id === mount.partId && p.hole === null) return true;
        const center: Point = [p.x, p.y];
        return (
          segmentDistance(capsule, { a: center, b: center, radius: 0 }) <=
          radius + (p.hole ?? p.diameter) / 2 + epsilon
        );
      }) ||
      mounts.some(
        (other) =>
          other !== mount &&
          segmentDistance(capsule, mountingCapsule(other)) <=
            radius + other.hole.diameter / 2 + epsilon,
      )
    ) {
      warnings.push(
        label + ' · Check panel edge, openings and other mounts. Local depth withheld.',
      );
      return notes.join(' · ');
    }
    const hit = cuts.filter((c) => touches(c, a, b, radius));
    if (!hit.length)
      notes.push(
        'Nominal stock above tip ' + m(thickness - hole.depth) + ' before tool point allowance',
      );
    else {
      const only = hit.length === 1 ? hit[0] : undefined;
      // A capsule is the convex hull of its two end discs. If either disc
      // is on the wall, there is no single floor for the blind operation.
      if (!only || [a, b].some((p) => outlineDistance(only, p) + radius >= -epsilon))
        warnings.push(
          label +
            ' · Pocket wall or multiple floors intersect the blind operation. Local depth withheld.',
        );
      else {
        const below = hole.depth - only.depth;
        if (below <= epsilon)
          warnings.push(
            label +
              ' · Blind depth does not reach beyond the pocket floor. No distinct pilot remains.',
          );
        else
          warnings.push(
            label +
              ' · Overlap with ' +
              only.label +
              '. Only ' +
              m(below) +
              ' beyond that floor. Check depth from the original underside and verify engagement.',
          );
      }
    }
  }
  return notes.join(' · ');
}
