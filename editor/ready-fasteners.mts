import { segmentDistance, type Point } from '../model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { inspectPanel, type PanelCheck } from './construction-geometry.mjs';
import { stockSchedule } from './construction-stock.mjs';
import { types } from './construction-model.mjs';
import { structuralMembers } from './structure-geometry.mjs';
import { names, type Face } from './surface-model.mjs';
import { attachmentMethods } from './woodworking-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';

export interface Fastener {
  code: string;
  proof?: string;
  length: number | null;
  entry: number | null;
  stock: number | null;
  pilot: number | null;
  diameter: number | null;
}

export function fastenerSources(c: Cabinet, members = structuralMembers(c)) {
  const rows = stockSchedule(c);
  const positioned = (c.construction?.operations ?? []).flatMap((op, i) =>
    op.kind === 'screw' || op.kind === 'bracket'
      ? [
          {
            code: 'Pilot ' + (i + 1),
            title: names[op.panel] + ' · ' + types[op.kind] + ' · ' + op.label,
            count: op.count,
            stock: rows.find((r) => r.key === op.panel)?.thickness ?? null,
            index: i,
            pilot: op.depth,
            issues: [] as string[],
          },
        ]
      : [],
  );
  const attachments = members.flatMap((s) => {
    const a = s.attachment;
    if (!a?.quantity) return [];
    return [
      {
        code: s.code,
        title:
          s.label +
          ' · ' +
          (s.kind === 'rail'
            ? 'Left and right inside faces'
            : s.panel
              ? names[s.panel]
              : 'Confirm target face') +
          ' · ' +
          attachmentMethods[a.method],
        count: a.quantity,
        stock: null,
        pilot: null,
        index: null,
        issues: s.issues,
      },
    ];
  });
  return [...positioned, ...attachments];
}
type Source = ReturnType<typeof fastenerSources>[number];

export function newFastener(s: Source): Fastener {
  return {
    code: s.code,
    length: null,
    entry: null,
    stock: s.stock,
    pilot: s.pilot,
    diameter: null,
  };
}

// Match by panel-local operation index. Labels can repeat.
export function featuresByOperation(c: Cabinet) {
  const checks = new Map<Face, PanelCheck>();
  const counts = new Map<Face, number>();
  return (c.construction?.operations ?? []).map((op) => {
    const face = op.panel;
    const check = checks.get(face) ?? inspectPanel(c, face);
    checks.set(face, check);
    const i = counts.get(face) ?? 0;
    counts.set(face, i + 1);
    return { check, feature: check.features[i] };
  });
}

const epsilon = 1e-7;
function verdict(
  { stock, pilot, diameter }: Fastener,
  into: number | null,
  remaining: number | null,
) {
  if (remaining !== null && remaining <= epsilon)
    return remaining < -epsilon ? 'Projecting tip' : 'Tip at far face';
  if (pilot !== null && stock !== null && pilot >= stock - epsilon)
    return 'Pilot at or beyond far face';
  if (into !== null && into <= epsilon) return 'No penetration';
  if (pilot !== null && into !== null && pilot < into - epsilon) return 'Short pilot';
  if (into === null || stock === null || diameter === null || pilot === null)
    return 'Unknown measurements';
  return 'Tip and pilot within stock';
}
export function fastenerReview(c: Cabinet, data: Fastener[], unit: Unit) {
  const m = measurements(unit).length;
  const original = c.construction?.operations ?? [];
  const sources = fastenerSources(c);
  const byIndex = new Map(sources.map((s, i) => [s.index, data[i]]));
  // A separate drawing pass checks the larger of the shank and pilot envelope
  // at every known center. Never write these comparison diameters back to CAD.
  const operations = original.map((op, i) => {
    const item = byIndex.get(i);
    return !item
      ? op
      : {
          ...op,
          diameter: Math.max(op.diameter, item.diameter ?? 0),
          depth: Math.max(
            op.depth,
            item.pilot ?? 0,
            (item.length ?? 0) - (item.entry ?? item.length ?? 0),
          ),
        };
  });
  const features = featuresByOperation({
    ...c,
    construction: { ...c.construction, stock: c.construction?.stock ?? {}, operations },
  });
  return sources.map((source, i) => {
    const row = data[i];
    if (row?.code !== source.code) throw Error('Check the fastener list for this revision.');
    const { length, entry, stock, pilot, diameter } = row;
    const into = length === null || entry === null ? null : length - entry;
    const remaining = into === null || stock === null ? null : stock - into;
    const label = source.code + ' · ' + source.title + ' × ' + source.count;
    const issues: string[] = [];
    const details = [
      'Length ' + m(length),
      'Before target ' + m(entry),
      'Target stock ' + m(stock),
      'Major diameter ' + m(diameter),
      'Pilot depth ' + m(pilot),
    ];
    if (into !== null) {
      if (into <= epsilon) issues.push('Fastener does not enter the target.');
      else {
        details.push('Penetration ' + m(into));
        if (remaining !== null) {
          if (remaining <= epsilon)
            issues.push(
              remaining < -epsilon
                ? 'Tip projects by ' +
                    m(-remaining) +
                    '. Check the fastener length and head position.'
                : 'Tip reaches the far face.',
            );
          else details.push('Wood beyond tip ' + m(remaining));
        }
        if (pilot !== null && pilot < into - epsilon)
          issues.push('Pilot ends before tip. Check the specified pilot depth.');
      }
    }
    if (pilot !== null && stock !== null) {
      if (pilot >= stock - epsilon)
        issues.push(
          'Pilot reaches the far face' +
            (pilot > stock + epsilon ? ' and projects by ' + m(pilot - stock) : '') +
            '.',
        );
      else details.push('Wood beyond pilot ' + m(stock - pilot));
    }
    if (into === null || stock === null || diameter === null || pilot === null)
      issues.push('Measure the missing dimensions.');
    issues.push(...source.issues);
    if (source.index === null) {
      if (row.proof) details.push('Recorded manual pilot review · ' + row.proof);
      else
        issues.push(
          'Member attachment only. Record pilot locations, spacing, edge clearance and interference on the actual part.',
        );
    } else {
      const op = original[source.index],
        projection = features[source.index];
      if (op && projection?.feature) {
        const { check, feature } = projection;
        const marks = feature.marks.filter((mark) => mark.shape === 'round');
        const centers = marks.map((mark): Point => [mark.x + mark.w / 2, mark.y + mark.h / 2]);
        const border = centers.flatMap((p) =>
          check.outline.map((a, j) =>
            segmentDistance(
              { a: p, b: p, radius: 0 },
              { a, b: check.outline.at(j - 1) ?? a, radius: 0 },
            ),
          ),
        );
        const edge = Math.min(...border) - Math.max(diameter ?? 0, op.diameter) / 2;
        const first = centers[0],
          last = centers.at(-1);
        if (first && last) {
          details.push(
            'First X/Y ' + m(first[0]) + ' / ' + m(first[1]),
            'Last X/Y ' + m(last[0]) + ' / ' + m(last[1]),
            'Pitch ' + m(op.pitch),
            'Pilot diameter ' + m(op.diameter),
          );
          if (check.w && check.h && diameter !== null)
            details.push('Nearest outline gap ' + m(edge));
        }
        if (source.stock !== null && stock !== null && stock > source.stock + epsilon)
          issues.push('Target is thicker than the panel in Joinery & cuts.');
        if (pilot !== null && Math.abs(pilot - op.depth) > epsilon)
          issues.push(
            'Pilot differs from the panel drawing at ' +
              m(op.depth) +
              '. Update the operation separately.',
          );
        if (diameter !== null && op.diameter >= diameter - epsilon)
          issues.push(
            'Pilot at least as wide as fastener. Verify thread engagement or clearance-hole intent.',
          );
        issues.push(...check.issues, ...feature.issues);
      } else issues.push('Pilot position unavailable.');
    }
    return {
      label,
      verdict: verdict(row, into, remaining),
      details: details.join(' · '),
      issues: [...new Set(issues)],
    };
  });
}
