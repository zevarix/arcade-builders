import { machiningProjection } from '../model.mjs';
import { accessoryFaces, mounting, virtualPart } from './accessory-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { sourceOf } from './dock-model.mjs';
import { deviceKinds } from './electronics-model.mjs';
import { machiningTargets, stationSchedule, type MachiningTarget } from './machining-cabinet.mjs';
import { machiningPlan } from './machining-model.mjs';
import { profiles, type BoardPlacement } from './pcb-profile.mjs';
import { standHardwareRows } from './display-stand-plan.mjs';
import { measurements, type Unit } from './plan-document.mjs';

export interface HardwareRow {
  key: string;
  label: string;
  reference: string;
  dimension: string;
  size: number | null;
  // Omitted for equipment. A player station has no modeled pocket depth.
  recess?: number | null;
  clearance?: number | null;
  operations: string[];
  warnings: string[];
  conflict?: string;
}
export interface HardwareGroup {
  label: string;
  revision: string;
  rows: HardwareRow[];
  notes: string[];
  issues: string[];
}

export function controlKey(target: MachiningTarget, partId: string) {
  return target.id + ':control:' + partId;
}

export function hardwarePlan(c: Cabinet, cabinet: string, unit: Unit) {
  const m = measurements(unit).length;
  const groups: HardwareGroup[] = [];
  function board(b: BoardPlacement, prefix: string): HardwareRow {
    const ref = profiles[b.profile];
    return {
      key: prefix + ':board:' + b.id,
      label: b.label,
      reference: ref.title,
      dimension: 'Board width',
      size: ref.width,
      operations: [
        'X ' +
          m(b.x) +
          ' · Y ' +
          m(b.y) +
          ' · Z ' +
          m(b.z) +
          ' · ' +
          b.turn +
          '° · Post height ' +
          m(b.postHeight),
      ],
      warnings: [ref.note],
    };
  }
  for (const target of machiningTargets(c)) {
    const { design, label, revision, slot } = target;
    const plan = machiningPlan(design, unit);
    const coverage = machiningProjection(design).coverage;
    const rows = plan.parts.map((p, i): HardwareRow => {
      const part = design.parts[i];
      if (part?.id !== p.id) throw Error('Machining part unavailable.');
      return {
        key: controlKey(target, p.id),
        label: i + 1 + ' · ' + p.label,
        reference: p.reference,
        dimension: 'Opening Ø',
        size: p.opening,
        recess: part.recess?.depth ?? coverage.get(p.id)?.depth ?? 0,
        operations: ['Local stock ' + m(p.thickness), ...p.operations, p.limits],
        warnings: p.warnings,
        ...(p.thickness === null
          ? { conflict: 'Resolve the local stock conflict in Machining.' }
          : p.opening === null
            ? { conflict: 'Set the measured opening in Machining.' }
            : {}),
      };
    });
    const source = c.mount?.source;
    if (source && slot !== null) {
      const position = source.kind === 'arcade-builders-dock' ? source.slots[slot] : undefined;
      const box =
        source.kind !== 'arcade-builders-dock' ? source : position && sourceOf(source, position);
      const fit = box?.measurements.installation;
      for (const b of fit?.boards ?? []) rows.push(board(b, target.id));
      for (const v of fit?.volumes ?? []) {
        if (v.state === 'absent' || v.role !== 'installed-part') continue;
        rows.push({
          key: target.id + ':installed:' + v.id,
          label: v.label,
          reference: 'Installed part',
          dimension: 'Body width',
          size: v.state === 'measured' ? v.geometry.width : null,
          operations:
            v.state === 'measured'
              ? ['Depth ' + m(v.geometry.depth) + ' · Height ' + m(v.geometry.height)]
              : [],
          warnings: [],
        });
      }
    }
    groups.push({
      label,
      revision,
      rows,
      notes: [...plan.pockets, ...plan.warnings.slice(plan.panelIssues)],
      issues: plan.warnings.slice(0, plan.panelIssues),
    });
  }
  const schedule = stationSchedule(c);
  for (const [i, s] of (c.players?.stations ?? []).entries()) {
    const rows = s.controls.map((part, j): HardwareRow => {
      const control = schedule[i]?.controls[j];
      if (!control) throw Error('Station control unavailable.');
      return {
        key: 'station:' + part.id,
        label: j + 1 + ' · ' + part.label,
        reference: control.kind,
        dimension: 'Opening Ø',
        size: null,
        recess: null,
        operations: [
          'Center X ' +
            m(control.x) +
            ' · Y ' +
            m(control.y) +
            ' · Visible Ø ' +
            m(control.diameter),
        ],
        warnings: [
          'Measure the bore independently. The visible diameter only describes the control.',
        ],
        ...(control.x === null || control.y === null
          ? { conflict: 'Locate this control on the deck.' }
          : {}),
      };
    });
    groups.push({
      label: s.label,
      revision: cabinet,
      rows,
      notes: ['Player top · ' + m(c.players?.thickness ?? null) + ' stock'],
      issues: [],
    });
  }
  const rows: HardwareRow[] = [];
  for (const a of c.accessories ?? []) {
    if (virtualPart(a.kind)) continue;
    const bore = a.mount === 'bore',
      cutout = a.mount === 'opening';
    rows.push({
      key: 'accessory:' + a.id,
      label: a.label,
      reference: a.profile || mounting[a.mount],
      dimension: bore ? 'Opening Ø' : cutout ? 'Opening width' : 'Body width',
      size: bore ? a.diameter : cutout ? a.openingWidth : a.width,
      clearance: a.clearance,
      operations: [
        accessoryFaces[a.face] + ' · X ' + m(a.x) + ' · Up ' + m(a.up),
        ...(cutout ? ['Opening height ' + m(a.openingHeight)] : []),
        'Fastener Ø ' + m(a.fastener) + ' · Pitch ' + m(a.pitchX) + ' × ' + m(a.pitchY),
      ],
      warnings: [],
    });
  }
  const equipment = c.equipment;
  const display = equipment?.display;
  const marquee = equipment?.marquee;
  if (display) {
    rows.push({
      key: 'display',
      label: display.external ? 'External display' : 'Display',
      reference: display.model || 'Display body',
      dimension: 'Body width',
      size: display.body.width,
      operations: [
        'Height ' + m(display.body.height) + ' · Depth ' + m(display.body.depth),
        display.attachment,
      ].filter(Boolean),
      warnings: [],
    });
    if (display.cover)
      rows.push({
        key: 'cover',
        label: 'Display cover',
        reference: display.cover.retention || 'Display surround',
        dimension: 'Opening width',
        size: display.cover.opening.width,
        operations: ['Opening height ' + m(display.cover.opening.height)],
        warnings: [],
      });
    rows.push(...standHardwareRows(display, m));
  }
  if (marquee) {
    const insert = marquee[marquee.mode];
    rows.push({
      key: 'marquee',
      label: 'Marquee',
      reference: insert.label || marquee.mode,
      dimension: 'Insert width',
      size: insert.width,
      operations: ['Height ' + m(insert.height) + ' · Depth ' + m(insert.depth)],
      warnings: [],
    });
  }
  for (const b of equipment?.boards ?? []) rows.push(board(b, 'cabinet'));
  for (const mod of equipment?.modules ?? [])
    rows.push({
      key: 'module:' + mod.id,
      label: mod.label,
      reference: mod.kind,
      dimension: 'Body width',
      size: mod.body.width,
      operations: ['Height ' + m(mod.body.height) + ' · Depth ' + m(mod.body.depth)],
      warnings: [],
    });
  for (const d of c.electronics?.devices ?? [])
    rows.push({
      key: 'device:' + d.id,
      label: d.label,
      reference: d.part || deviceKinds[d.kind],
      dimension: 'Length',
      size: d.length,
      clearance: d.clearance,
      operations: [
        'Quantity ' + d.quantity + ' · X ' + m(d.x) + ' · Y ' + m(d.y) + ' · Z ' + m(d.z),
      ],
      warnings: [],
    });
  if (rows.length)
    groups.push({
      label: 'Cabinet equipment',
      revision: cabinet,
      rows,
      notes: [
        'Match repeated equipment and electronics entries to the same physical unit before ordering.',
      ],
      issues: [],
    });
  return groups;
}
