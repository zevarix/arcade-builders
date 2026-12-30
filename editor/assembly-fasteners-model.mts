import { mountingProjection, projectedMounts, type Design } from '../model.mjs';
import { accessoryCutIssues } from './accessory-checks.mjs';
import { accessoryCuts, accessoryFaces } from './accessory-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { stockSchedule } from './construction-stock.mjs';
import { mountedPieces, type Guide } from './exploded-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import {
  fastenerReview,
  fastenerSources,
  featuresByOperation,
  type Fastener,
} from './ready-fasteners.mjs';
import { structuralMembers } from './structure-geometry.mjs';

interface Center {
  x: number;
  y: number;
  note: string;
}
export interface FastenerGroup {
  id: string;
  code: string;
  label: string;
  count: number;
  bracket: boolean;
  fromAbove: boolean;
  datum: string;
  centers: Center[];
  review: string[];
}

// Follow Machining and Wiring on horizontal surfaces. Side and upright
// drawings use the shell's elevation axes, even on the opposite face.
function fromAbove(face: string) {
  return face === 'deck' || face === 'base' || face === 'top' || face === 'floor';
}

// A control can have a mix of through holes, slots and blind holes. Preserve
// the original panel coordinates and each individual operation's access side.
function controlGroups(design: Design, code: string, unit: Unit) {
  const m = measurements(unit).length;
  const holes = projectedMounts(design);
  const groups: FastenerGroup[] = [];
  if (!holes.length) return groups;
  const { affected } = mountingProjection(design);
  for (const [i, p] of design.parts.entries()) {
    if (!p.mounts?.length) continue;
    groups.push({
      id: code + ':' + p.id,
      code,
      label: 'Control ' + (i + 1) + ' · ' + (p.label || p.kind),
      count: p.mounts.length,
      bracket: false,
      fromAbove: true,
      datum: 'Rear left of panel. X right, Y toward player.',
      centers: holes
        .filter((h) => h.partId === p.id)
        .map(({ x, y, hole }) => ({
          x,
          y,
          note:
            (hole.slot
              ? 'Slot center · width ' +
                m(hole.diameter) +
                ' × ' +
                m(hole.slot.length) +
                ' at ' +
                hole.slot.angle +
                '°. Verify position along slot.'
              : 'Hole Ø ' + m(hole.diameter) + '.') +
            (hole.kind === 'blind'
              ? ' Blind · access from original underside · depth ' + m(hole.depth) + '.'
              : ' Through · head side unknown. Check both faces.'),
        })),
      review: [
        ...(affected.has(p.id) ? ['Check mounting conflicts in Machining.'] : []),
        'Confirm seating, layers and actual mounting hardware.',
      ],
    });
  }
  return groups;
}

export function fastenerGroups(c: Cabinet, g: Guide, screws?: Fastener[]) {
  const groups: FastenerGroup[] = [];
  const codes = new Set(g.parts.map((p) => p.code));
  const rows = stockSchedule(c);
  const members = structuralMembers(c);
  const features = featuresByOperation(c);
  const reports = screws && fastenerReview(c, screws, g.unit);
  const m = measurements(g.unit).length;
  for (const [i, s] of fastenerSources(c, members).entries()) {
    const op = s.index === null ? undefined : c.construction?.operations[s.index];
    const feature = s.index === null ? undefined : features[s.index];
    // Front returns share a key. Joinery uses the first face, never a return.
    const row = rows.findIndex((r) => r.key === op?.panel);
    const code = !op
      ? s.code
      : rows[row]?.outline === 'top'
        ? codes.has('GT')
          ? 'GT'
          : 'P1'
        : String(row + 1);
    const a = members.find((q) => q.code === code)?.attachment;
    const report = reports?.[i];
    const record = screws?.[i];
    const measured =
      record &&
      [record.length, record.diameter, record.stock, record.pilot, record.entry, record.proof].some(
        (v) => v != null,
      );
    const review = report
      ? [report.verdict, ...(measured ? [report.details] : []), ...report.issues]
      : [
          'Workshop measurements unavailable. Check Joints & screws.',
          ...s.issues,
          ...(feature?.check.issues ?? []),
          ...(feature?.feature?.issues ?? []),
        ];
    if (a?.method === 'glue-screws')
      review.push('Removing screws leaves the glued joint in place.');
    if (a?.method === 'brackets')
      review.push('Bracket count only. The number of screws per bracket is unknown.');
    groups.push({
      id: s.code,
      code,
      label: s.title,
      count: s.count,
      bracket: a?.method === 'brackets',
      fromAbove: !!op && fromAbove(op.panel),
      datum: feature?.check.origin ?? 'Count only. Pilot centers and head side unknown.',
      centers: op
        ? (feature?.feature?.marks ?? [])
            .filter((q) => q.shape === 'round')
            .map((q) => ({
              x: q.x + q.w / 2,
              y: q.y + q.h / 2,
              note:
                'Pilot from inside face · Ø ' +
                m(q.w) +
                ' · depth ' +
                m(q.depth) +
                '. Screw head side unknown.',
            }))
        : [],
      review,
    });
  }
  for (const [i, a] of (c.accessories ?? []).entries()) {
    const cuts = accessoryCuts(a).filter((q) => q.kind === 'fastener');
    if (!cuts.length) continue;
    const code = 'A' + (i + 1);
    groups.push({
      id: code,
      code,
      label: a.label,
      count: cuts.length,
      bracket: false,
      fromAbove: fromAbove(a.face),
      datum:
        accessoryFaces[a.face] +
        ' · offsets from accessory center in face axes.' +
        (a.face === 'left' || a.face === 'right' ? ' X toward player.' : ''),
      centers: cuts.map((q) => ({
        x: q.x,
        y: q.y,
        note: 'Hole Ø ' + m(q.width) + '. Head side unknown. Check both faces.',
      })),
      review: [
        ...accessoryCutIssues(a),
        'Verify the hole pattern, backing and retention in Parts.',
      ],
    });
  }
  if (c.installation?.kind === 'pedestal')
    groups.push({
      id: 'I1',
      code: 'I1',
      label: 'Detachable pedestal',
      count: c.installation.fasteners,
      bracket: false,
      fromAbove: false,
      datum: 'Count only. Fastener positions and head side unknown.',
      centers: [],
      review: ['Support both halves and unplug before release. Locating pins are separate.'],
    });
  for (const { code, item, solid } of mountedPieces(c))
    if (solid.kind === 'panel') groups.push(...controlGroups(item.e.source.design, code, g.unit));
  if (c.source && codes.has('C')) groups.push(...controlGroups(c.source.design, 'C', g.unit));
  return groups.filter((q) => codes.has(q.code));
}

// At a stop, keep the last fastener in view. During travel, show the moving
// one. Reversing the sequence preserves the original fastener numbers.
export function fastenerFrame(count: number, position: number, removing: boolean) {
  const completed = Math.floor(position);
  const index = Math.max(0, Math.ceil(position) - 1);
  const progress = position - index;
  return {
    number: removing ? count - index : index + 1,
    seated: removing ? 1 - progress : progress,
    completed,
  };
}
