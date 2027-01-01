import type { Design } from '../model.mjs';
import { emptyArtwork, type ArtProject } from './art-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { type TraceGroup, pinName } from './assembly-trace-model.mjs';
import { guideReview, connection, progress } from './controller-project.mjs';
import { hardwarePositions, matchBoard, type Position } from './controller-hardware-model.mjs';
import { machiningTargets } from './machining-cabinet.mjs';
import {
  blankHardware,
  controlKey,
  hardwareReview,
  hardwareStatus,
  plannedHardware,
} from './ready-hardware.mjs';
import {
  documentHtml,
  measurements,
  paragraph,
  section,
  table,
  type Unit,
} from './plan-document.mjs';
import { detachableHarnessPlans, harnessBoundarySummary } from './auto-wire-harness.mjs';
import { cableText } from './electronics-usb.mjs';
import { costFingerprint } from './cost-model.mjs';
import type { Workshop } from './ready-record.mjs';

function boardChecks(position: Position, project: ArtProject) {
  const { encoder, boards, path } = position;
  const board = boards.find((b) => b.id === encoder?.mount?.placement);
  const review = board && project.wiring ? matchBoard(position, board, project.wiring) : undefined;
  return [
    'Encoder · ' + (encoder?.name.trim() ? encoder.name : 'Unassigned'),
    review?.confirmed
      ? 'Board link recorded · verify the actual installation.'
      : encoder?.mount
        ? 'Board link changed · recheck placement and USB path.'
        : 'Link the mounted board in Controller Studio → Hardware.',
    'USB · ' +
      (path.map((l) => l.label + ' · ' + cableText(l)).join(' → ') ||
        'Trace the data cable and plug to the host in Electronics.'),
    ...(review ?? position).stops,
    ...(review ?? position).review,
  ];
}

// Slot and part identity survive renames. Never join two copies by a shared
// design digest, their location on screen or matching display names.
export function compatibility(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  design: Design,
  prior?: ArtProject,
) {
  const saved = prior?.cabinet?.id === c.id ? prior.wiring : undefined;
  const project: ArtProject = {
    version: 1,
    design,
    cabinet: c,
    artwork: emptyArtwork(),
    ...(saved ? { wiring: saved } : {}),
  };
  const targets = machiningTargets(c);
  function owner(panel: string) {
    const [kind, , , slot] = panel.split(':');
    const source = c.mount?.source;
    if (kind === 'dock' && source?.kind === 'arcade-builders-dock')
      return targets.find((t) => t.slot !== null && source.slots[t.slot]?.id === slot);
    if (kind === 'mount') return targets.find((t) => t.slot === 0);
    if (kind === 'snapshot') return targets.find((t) => t.slot === null);
    return undefined;
  }
  const leads = new Map<string, string[]>();
  function collect(g: TraceGroup) {
    const id = g.panel.id;
    const target = owner(id);
    for (const l of g.leads) {
      const part = l.target.part;
      const key = target
        ? controlKey(target, part)
        : id.startsWith('players:')
          ? 'station:' + part
          : id.startsWith('parts:')
            ? 'accessory:' + part
            : '';
      if (!key) continue;
      const row = [
        l.target.label,
        l.link && 'Assigned action · ' + (l.link.action || 'Unknown'),
        connection(l, unit),
        l.board?.name,
        l.pin && pinName(l),
        'Wire · ' + progress(g, l),
        ...l.issues,
      ]
        .filter(Boolean)
        .join(' · ');
      const rows = leads.get(key) ?? [];
      rows.push(row);
      leads.set(key, rows);
    }
  }
  const { groups, cabinetHolds } = guideReview(project);
  for (const g of groups) collect(g);
  const positions = hardwarePositions(project);
  const boundaries = new Map(detachableHarnessPlans(project).map((b) => [b.panelId, b]));
  const evidence = new Map(
    w.hardware?.filter((r) => r.cabinet === w.cabinet).map((r) => [r.key, r]),
  );
  const m = measurements(unit).length;
  // hardwarePlan emits one group per machining target before stations and equipment.
  const review = hardwareReview(c, w, unit).groups.map((g, i) => {
    const target = targets[i];
    const p = target && positions.find((p) => owner(p.panel.id) === target);
    const boundary = p ? boundaries.get(p.panel.id) : undefined;
    const checks = [
      ...g.issues,
      ...g.notes,
      ...(p ? boardChecks(p, project) : []),
      ...(boundary ? harnessBoundarySummary(boundary, unit) : []),
    ];
    const rows = g.rows.map((part) => {
      const r = evidence.get(part.key) ?? blankHardware(part.key, w.cabinet);
      const status = hardwareStatus(part, r);
      const actual = [
        r.supply,
        r.model,
        part.dimension + ' ' + m(r.size),
        ...(part.recess !== undefined ? ['Recess ' + m(r.recess)] : []),
        'Clearance ' + m(r.clearance),
        r.fastener,
        r.note,
      ]
        .filter(Boolean)
        .join(' · ');
      const follow = [
        status.hold,
        status.measured ? 'Measured' : 'Measurements pending',
        status.installed ? 'Installation recorded' : 'Check installation',
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        key: part.key,
        label: part.label,
        plan: [...plannedHardware(part, unit), ...part.warnings].join(' · '),
        actual,
        follow,
        wires: leads.get(part.key) ?? [],
      };
    });
    return { label: g.label, checks, rows, slot: target?.slot, panel: p?.panel.id };
  });
  if (cabinetHolds.length)
    review.push({
      label: 'Removed cabinet contacts',
      checks: cabinetHolds,
      rows: [],
      slot: undefined,
      panel: undefined,
    });
  return review;
}
export const guidance =
  'Match the model, opening and clearance in Hardware. Check each assignment, harness and adapter in Wiring → Controller Studio → Hardware. Recorded work cannot establish fit or electrical compatibility.';
export function comparisonId(groups: ReturnType<typeof compatibility>) {
  return costFingerprint(JSON.stringify(groups));
}
export function compatibilityReport(
  groups: ReturnType<typeof compatibility>,
  revision: string,
  unit: Unit,
) {
  return documentHtml(
    'cabinet',
    'Hardware compatibility',
    revision,
    unit,
    section('Private hardware compatibility review') +
      paragraph('Workshop revision · ' + revision + ' · Review ' + comparisonId(groups)) +
      paragraph(guidance) +
      groups
        .map(
          (g) =>
            section(g.label) +
            g.checks.map(paragraph).join('') +
            table(
              'Mounting and wiring',
              ['Position', 'Plan', 'Actual', 'Follow-up', 'Project wiring'],
              g.rows.map((r) => [
                r.label,
                r.plan,
                r.actual,
                r.follow,
                r.wires.join(' / ') || 'No mapped contacts',
              ]),
            ),
        )
        .join(''),
  );
}
