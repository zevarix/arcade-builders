import { memberDetail, structuralMembers } from './structure-geometry.mjs';
import { types } from './construction-model.mjs';
import { measurements } from './plan-document.mjs';
import { slotChecks, enclosureChecks } from './trial-workshop.mjs';
import type { TrialStep } from './trial-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import type { TrialPlan } from './trial-model.mjs';

export async function cabinetTrial(c: Cabinet, unit: TrialPlan['unit']): Promise<TrialPlan> {
  const { doc, digest } = await cabinetSnapshot(c);
  const positions = (doc.players?.stations ?? []).map(
    (s) => 'Player reach and clearance · ' + s.label + ' (' + s.id + ')',
  );
  const source = doc.mount?.source;
  if (source?.kind === 'arcade-builders-dock') {
    for (const slot of source.slots)
      positions.push(
        'Seat and release · ' +
          slot.label +
          ' (' +
          slot.id +
          ')' +
          (source.slots.length > 1 ? ' with neighbors seated' : ''),
      );
  } else if (source) positions.push('Mounted enclosure · retention and service access');
  const m = measurements(unit).length;
  const steps: TrialStep[] = [
    {
      id: 'stock',
      title: 'Measure actual stock and fastening',
      detail:
        'Left and right sides planned at ' +
        m(doc.shell.left) +
        ' and ' +
        m(doc.shell.right) +
        '. Record measured thickness, fasteners, attachment method and access to both sides.',
    },
    {
      id: 'coupon',
      title: 'Matching scrap · dado and screw trial',
      detail:
        'A dado is a flat-bottomed channel across the grain that seats another part. Record the sample stock, width, depth, engagement, remaining material and screw position. Record any splitting, breakthrough or interference.',
    },
    {
      id: 'square',
      title: 'Squareness with the back fitted',
      detail:
        'Record both diagonals from the same four corners, their difference and the agreed tolerance. Check again with the service opening accessible.',
    },
    {
      id: 'access',
      title: 'Display, electronics and service paths',
      detail:
        'Check installation and removal, cable paths and air passages with actual equipment and bracing in place. Identify the tightest point.',
    },
    {
      id: 'limits',
      title: 'Support, restraint and load assessment',
      detail:
        'Reference the assessment of the actual materials, fasteners, anchorage, casters, loads and stability. Record unresolved limits. No software rating is provided.',
    },
  ];
  for (const part of structuralMembers(doc))
    steps.push({
      id: 'member-' + part.code,
      title: part.code + ' · ' + part.label,
      detail:
        memberDetail(part, unit) +
        ' · Dry-fit the piece. Record bearing, attachment, access and interference.',
    });
  for (const [i, op] of (doc.construction?.operations ?? []).entries()) {
    if (op.kind === 'cleat') continue;
    const mount = op.kind === 'screw' || op.kind === 'bracket';
    const plan = mount
      ? op.count + ' fasteners · diameter ' + m(op.diameter) + ' · pitch ' + m(op.pitch)
      : 'Width ' + m(op.width) + ' · depth ' + m(op.depth) + ' · length ' + m(op.length);
    steps.push({
      id: 'joint-' + i,
      title: types[op.kind] + ' · ' + op.panel + ' · ' + op.label,
      detail: plan + '. Confirm actual placement on matching stock, joint engagement and access.',
    });
  }
  for (const [i, part] of (doc.accessories ?? []).entries())
    if (part.mount === 'opening')
      steps.push({
        id: 'opening-' + i,
        title: 'Opening · ' + part.label,
        detail:
          part.face +
          ' · ' +
          m(part.openingWidth) +
          ' × ' +
          m(part.openingHeight) +
          '. Record frame offsets, full hinge swing, clear passage and removal with adjacent parts fitted.',
      });
  if (source?.kind === 'arcade-builders-dock') steps.push(...slotChecks(source, unit));
  else if (source) steps.push(...enclosureChecks());
  return { kind: 'cabinet', digest, unit, positions, steps };
}
