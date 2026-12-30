import { discrepancyReport } from './first-discrepancies.mjs';
import { list, record } from './enclosure-input.mjs';
import { short } from './qualification-record.mjs';
import { outstanding } from './qualification-checks.mjs';
import { paragraph, section, table } from './plan-document.mjs';
import type { Workshop } from './ready-record.mjs';
import type { reviewWorkshop } from './ready-review.mjs';

export const stages = [
  'Purchasing',
  'Mockup',
  'Pre-cut',
  'Assembly',
  'Wiring',
  'Final inspection',
] as const;
export interface Journey {
  revision: string;
  reviewed: boolean[];
  handoff: string;
}
export function readJourney(raw: unknown): Journey {
  const { revision, reviewed, handoff } = record(raw, ['revision', 'reviewed', 'handoff']);
  const flags = list(reviewed, stages.length).map((v) => {
    if (typeof v !== 'boolean') throw Error('Invalid review.');
    return v;
  });
  if (
    typeof revision !== 'string' ||
    !/^[a-f0-9]{64}$/.test(revision) ||
    flags.length !== stages.length ||
    (handoff !== '' && !short(handoff, 360))
  )
    throw Error('Invalid first build.');
  return { revision, reviewed: flags, handoff };
}
export function journey(w: Workshop, revision: string): Journey {
  if (w.journey?.revision === revision) return w.journey;
  return { revision, reviewed: stages.map(() => false), handoff: w.journey?.handoff ?? '' };
}
export function unreview(w: Workshop) {
  w.journey?.reviewed.fill(false);
}
type Plan = ReturnType<typeof reviewWorkshop>;
export function buildSteps(w: Workshop, plan: Plan, revision: string, findings: string[]) {
  const { hardware, fabrication, gates } = plan;
  const pending = outstanding(w, revision);
  const remaining = hardware.total - hardware.installed;
  const rework = w.pieces.filter((p) => p.recheck).length;
  const unfinished = w.pieces.filter(
    (p, i) =>
      !['Buy', 'Replaced', 'Opening'].includes(w.decisions[i] ?? '') && p.marks.includes('Pending'),
  ).length;
  const dock = fabrication.rows.length > 0;
  const details = [
    [
      `Check the list in Stock against the quotes. Confirm each purchased model and any substitutions in Hardware.`,
      gates.materials + ' · ' + hardware.holds.length + ' hardware or machining holds',
    ],
    [
      dock
        ? 'Fit each case with the other seated. Check the latches, cable exits and removal paths. Record observations in Build qualification.'
        : 'Fit the panel, display and frame at full size. Check reach and service clearance. Use Build qualification to record observations.',
      findings.length + ' design findings · ' + pending + ' physical checks open',
    ],
    [
      'Check paper scale both ways. Try joints and mounting features on scrap. Resolve holds and confirm the physical checks before using Cuts & labels.',
      gates.construction + ' · ' + pending + ' physical checks open',
    ],
    [
      dock
        ? 'Dry-fit the receiver, supports and both cases separately. Track cabinet pieces in Progress and case pieces in Dock.'
        : 'Dry-fit the frame and panels. Check the diagonals and record each fit or replacement in Progress.',
      unfinished +
        ' cabinet pieces pending · ' +
        rework +
        ' to recheck' +
        (dock ? ' · ' + fabrication.holds.length + ' dock holds' : ''),
    ],
    [
      dock
        ? 'Save the workshop, then open Wiring → Auto-wire. Check each stick’s encoder, plug labels, slack and route separately before measuring wire.'
        : 'Save the workshop, then open Wiring → Auto-wire. Check the selected encoder, plugs and routes against the actual parts before measuring wire.',
      remaining + ' installations to verify · Review the actual connections with power off.',
    ],
    [
      'Inspect retention, fasteners, clearance and service access. Record corrections and retests. Hand over the matching cabinet and private workshop files together.',
      pending +
        ' physical checks open · ' +
        remaining +
        ' installations to verify · ' +
        plan.issues.length +
        ' build checks',
    ],
  ] as const;
  return stages.map((name, i) => ({
    name,
    action: details[i]?.[0] ?? '',
    status: details[i]?.[1] ?? '',
  }));
}
export function journeyReport(w: Workshop, plan: Plan, revision: string, findings: string[]) {
  const j = journey(w, revision);
  return (
    section('First build') +
    paragraph('Reviewed steps are reminders only. Resolve open checks separately.') +
    table(
      'Build order',
      ['Stage', 'Next action', 'Check before proceeding', 'Reviewed'],
      buildSteps(w, plan, revision, findings).map((s, i) => [
        s.name,
        s.action,
        s.status,
        j.reviewed[i] ? 'Yes' : 'No',
      ]),
    ) +
    paragraph(
      (w.journey && w.journey.revision !== revision ? 'Earlier handoff · ' : 'Handoff · ') +
        (j.handoff || 'No note'),
    ) +
    discrepancyReport(w, revision)
  );
}
