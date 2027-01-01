import type { Cabinet } from './cabinet-model.mjs';
import { types } from './construction-model.mjs';
import { choice, list, record } from './enclosure-input.mjs';
import { machiningTargets } from './machining-cabinet.mjs';
import { hardwarePlan } from './ready-hardware-plan.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { observationDay, short, validDate } from './qualification-record.mjs';
import { controlKey, hardwareStatus } from './ready-hardware.mjs';
import { jointReview } from './ready-joints.mjs';
import { effective, sameStock, type Workshop } from './ready-record.mjs';
import { deckSamplePlans } from './machining-deck-plan.mjs';

export const sampleOutcomes = ['Needs adjustment', 'Fits sample', 'Stopped'] as const;

export interface SampleResult {
  id: string;
  revision: string;
  date: string;
  outcome: (typeof sampleOutcomes)[number];
  note: string;
  scale: boolean;
}

export interface SamplePlan {
  id: string;
  slot: number | null;
  label: string;
  kind: 'Joint' | 'Pocket' | 'Mount';
  width: number;
  height: number;
  radius: number;
  depth: number | null;
  thickness: number | null;
  profile: 'edge' | 'surface' | 'internal';
  stock: string;
  hardware: string;
  instruction: string;
  holds: string[];
  printable: boolean;
}

// Witnesses isolate one operation. They never imply a safe scrap margin,
// cutter allowance or a pattern for transferring hole positions to a panel.
export function samplePlans(c: Cabinet, w: Workshop, unit: Unit = 'in'): SamplePlan[] {
  const plans: SamplePlan[] = [];
  function add(p: Omit<SamplePlan, 'printable'>) {
    const holds = p.holds.slice();
    if (p.thickness === null) holds.push('Measure the target stock.');
    const tooDeep =
      p.depth !== null && p.profile !== 'surface' && p.thickness !== null && p.depth >= p.thickness;
    if (tooDeep) holds.push('Blind cut reaches or passes the far face.');
    const fits = p.width <= 5.5 && p.height <= 4 && p.width > 0 && p.height > 0;
    if (!fits) holds.push('Outside the single-sheet area. No scaled substitute.');
    plans.push({ ...p, holds, printable: fits && !tooDeep });
  }
  const rows = effective(c, w);
  const operations = c.construction?.operations ?? [];
  const joints = operations.length ? jointReview(c, w.joints, unit, rows) : null;
  for (const [i, op] of operations.entries()) {
    const index = rows.findIndex((row) => row.key === op.panel && !row.separate);
    const row = rows[index],
      stock = w.parts[index];
    const holds: string[] = [];
    if (row?.disposition !== 'make') holds.push('Resolve the blank in Stock.');
    if (
      stock?.basis !== 'Measured' ||
      !stock.material.trim() ||
      !stock.source.trim() ||
      !stock.thickness
    )
      holds.push('Match measured sheet stock and source.');
    const pilot = op.kind === 'screw' || op.kind === 'bracket';
    const cleat = op.kind === 'cleat';
    const fastener = w.joints.screws.findIndex((s) => s.code === 'Pilot ' + (i + 1));
    const screw = w.joints.screws[fastener];
    const pair = w.joints.pairs.find((p) => p.operation === i);
    const mate =
      pair?.target !== null && pair?.target !== undefined ? w.parts[pair.target] : undefined;
    if (pair) {
      if (
        !mate?.thickness ||
        mate.basis !== 'Measured' ||
        !mate.material.trim() ||
        !mate.source.trim() ||
        pair.gap === null
      )
        holds.push('Review the mating scrap thickness and joint clearance.');
      // Isolate the sample's cross-section from unrelated panel layout holds.
      if (mate?.thickness && mate.thickness > op.width + 1e-7)
        holds.push('Mating stock is thicker than the recess width.');
      if (pair.gap !== null && pair.gap >= op.depth - 1e-7)
        holds.push('Clearance leaves no engagement.');
      if (pair.target !== null && joints?.blocked.includes(pair.target))
        holds.push('Resolve the mating blank in Joints & screws.');
    }
    if (pilot) {
      const review = joints?.fasteners[fastener];
      if (review) holds.push(...review.issues);
      if (
        !review ||
        !screw ||
        !sameStock(screw.pilot, op.depth) ||
        !sameStock(screw.stock, row?.thickness)
      )
        holds.push('Reconcile the pilot and actual screw in Joints & screws.');
    }
    add({
      id: 'J' + (i + 1),
      slot: null,
      kind: pilot ? 'Mount' : 'Joint',
      label: (row?.label ?? op.panel) + ' · ' + types[op.kind] + ' · ' + op.label,
      width: pilot ? op.diameter : op.width,
      height: pilot ? op.diameter : Math.min(op.length, 3),
      radius: pilot ? op.diameter / 2 : 0,
      depth: op.depth,
      thickness: row?.thickness ?? null,
      profile: cleat ? 'surface' : op.kind === 'rabbet' ? 'edge' : 'internal',
      stock: stock?.material.trim() ? stock.material : 'Unspecified',
      hardware: mate ? 'Mate ' + mate.id + ' · ' + mate.material : pilot ? 'Pilot ' + (i + 1) : '',
      instruction: pilot
        ? 'Single pilot only. Check engagement and tip clearance.'
        : cleat
          ? 'Dry-fit this cleat section against the face. No recess.'
          : op.kind === 'rabbet'
            ? 'Align left edge to scrap edge. Test the mating offcut.'
            : 'Test a short run on the working face with the mating offcut.',
      holds,
    });
  }
  const groups = hardwarePlan(c, w.cabinet, 'in');
  for (const [index, target] of machiningTargets(c).entries()) {
    const { design } = target;
    const panel = groups[index];
    const slot = c.mount?.source.kind === 'arcade-builders-dock' ? target.slot : null;
    const top = slot === null ? undefined : w.fabrication?.cases[slot]?.top;
    const stock = top?.material.trim() ? top.material : 'Controller top';
    const thickness = top?.thickness ?? design.panel.thickness;
    const holds: string[] = [];
    if (!top?.material.trim() || !top.source.trim() || !top.thickness)
      holds.push('Verify actual top stock against the design.');
    if (!sameStock(thickness, design.panel.thickness))
      holds.push('Entered stock differs from the controller top.');
    if (panel?.issues.length) holds.push('Review panel conflicts in Machining.');
    const prefix = 'T' + (index + 1);
    const base = { slot, stock, thickness, profile: 'internal' as const };
    for (const [i, p] of (design.pockets ?? []).entries()) {
      add({
        ...base,
        id: prefix + 'P' + (i + 1),
        kind: 'Pocket',
        label: target.label + ' · ' + p.label,
        width: p.width,
        height: p.height,
        radius: p.radius,
        depth: p.depth,
        instruction: 'Test the pocket alone from the underside. Check corners and remaining stock.',
        hardware: 'Shared pocket',
        holds: p.radius === 0 ? [...holds, 'Check square corners against the cutter.'] : holds,
      });
    }
    for (const [i, p] of design.parts.entries()) {
      const record = w.hardware?.find(
        (r) => r.key === controlKey(target, p.id) && r.cabinet === w.cabinet,
      );
      const ref = panel?.rows.find((row) => row.key === controlKey(target, p.id));
      const issues = holds.slice();
      if (!record || !ref || hardwareStatus(ref, record).hold)
        issues.push('Resolve hardware measurements against the plan.');
      if (record?.supply === 'Substitute')
        issues.push('Recheck the substitute against the saved geometry.');
      if (ref?.warnings.length) issues.push('Check control warnings in Machining.');
      const id = prefix + 'C' + (i + 1);
      const part = {
        ...base,
        hardware: record?.model.trim() ? record.model : (ref?.reference ?? 'Unknown'),
        holds: issues,
      };
      const label = target.label + ' · ' + p.label;
      if (p.hole !== null)
        add({
          ...part,
          id: id + 'B',
          kind: 'Mount',
          label: label + ' · Opening',
          width: p.hole,
          height: p.hole,
          radius: p.hole / 2,
          depth: null,
          instruction:
            'Test the through opening alone. Verify retention and any local recess separately.',
        });
      if (p.recess)
        add({
          ...part,
          id: id + 'R',
          kind: 'Pocket',
          label: label + ' · Recess',
          width: p.recess.diameter,
          height: p.recess.diameter,
          radius: p.recess.diameter / 2,
          depth: p.recess.depth,
          instruction:
            'Test the recess alone from the original underside. Verify offsets separately.',
        });
      for (const [j, m] of (p.mounts ?? []).entries())
        add({
          ...part,
          id: id + 'M' + (j + 1),
          kind: 'Mount',
          label: label + ' · ' + (m.slot ? 'Slot ' : 'Hole ') + (j + 1),
          width: m.slot?.length ?? m.diameter,
          height: m.diameter,
          radius: m.diameter / 2,
          depth: m.kind === 'blind' ? m.depth : null,
          instruction:
            'Test one fastener from the original underside. Slot shown along X. Check placement separately.',
        });
    }
  }
  plans.push(
    ...deckSamplePlans(c, w, rows, groups, (ref, rec) => Boolean(hardwareStatus(ref, rec).hold)),
  );
  return plans;
}

export function sampleMeasures(p: SamplePlan, unit: Unit) {
  const m = measurements(unit).length;
  return [
    'W ' + m(p.width) + ' · H ' + m(p.height) + (p.radius ? ' · R ' + m(p.radius) : ''),
    'Stock ' + m(p.thickness),
    p.profile === 'surface'
      ? 'Projection ' + m(p.depth)
      : p.depth === null
        ? 'Through'
        : 'Depth ' +
          m(p.depth) +
          (p.thickness !== null && p.thickness > p.depth
            ? ' · Remaining ' + m(p.thickness - p.depth)
            : ''),
  ];
}

export function readSamples(raw: unknown, c?: Cabinet, w?: Workshop): SampleResult[] {
  const ids = c && w ? new Set(samplePlans(c, w).map((p) => p.id)) : null;
  const latest = new Map<string, string>();
  const lastDay = new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10);
  return list(raw, 200).map((value) => {
    const { id, revision, date, outcome, note, scale } = record(value, [
      'id',
      'revision',
      'date',
      'outcome',
      'note',
      'scale',
    ]);
    if (
      typeof id !== 'string' ||
      !/^(?:J[1-9]\d{0,2}|(?:T[1-9]\d{0,2}|D)(?:P[1-9]\d{0,2}|C[1-9]\d{0,2}(?:B|R|M[1-9]\d{0,2})))$/.test(
        id,
      ) ||
      (ids && !ids.has(id)) ||
      typeof revision !== 'string' ||
      !/^[a-f0-9]{64}$/.test(revision) ||
      typeof date !== 'string' ||
      !validDate(date) ||
      date > lastDay ||
      date < (latest.get(id) ?? '') ||
      typeof scale !== 'boolean' ||
      !short(note, 240)
    )
      throw Error('Check the sample, revision, date and single-line observation.');
    if (!scale && outcome === 'Fits sample')
      throw Error('Measure both axes of the printed square before recording a fit.');
    latest.set(id, date);
    return { id, revision, date, outcome: choice(outcome, sampleOutcomes), note, scale };
  });
}

export function recordSample(w: Workshop, entry: SampleResult) {
  if (entry.date > observationDay()) throw Error('Use today or an earlier date.');
  if ((w.samples?.length ?? 0) >= 200) throw Error('This workshop holds up to 200 sample results.');
  w.samples = readSamples([...(w.samples ?? []), entry]);
}
