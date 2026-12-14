import {
  at,
  normalizeDesign,
  outlineDistance,
  planningDiameter,
  rectangleCorners,
  platesTouch,
  segmentDistance,
  round,
} from '../model.mjs';
import type { Design, MeasurementUnits, Point, PlanningClearances } from '../model.mjs';

interface Envelope {
  partId: string;
  label: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  angle: number;
  points: Point[];
}
export interface ClearanceReport {
  summary: string;
  warnings: string[];
  count: number;
}
const EPSILON = 1e-7;
const MAX_DETAILS = 40;

function envelopes(design: Design): Envelope[] {
  const results: Envelope[] = [];
  for (const part of design.parts) {
    for (const [label, shape] of [
      ['footprint', part.underside],
      ['plate', part.plate],
    ] as const) {
      if (!shape) continue;
      const rect = {
        x: part.x + shape.offsetX,
        y: part.y + shape.offsetY,
        width: shape.width,
        depth: shape.depth,
        angle: 'angle' in shape ? shape.angle : 0,
      };
      results.push({
        partId: part.id,
        label: part.label + ' ' + label,
        ...rect,
        points: rectangleCorners(rect),
      });
    }
  }
  return results;
}

function rectangleGap(a: Envelope, b: Envelope): number {
  if (platesTouch(a, b)) return 0;
  let distance = Infinity;
  for (const [i, p] of a.points.entries())
    for (const [j, q] of b.points.entries())
      distance = Math.min(
        distance,
        segmentDistance(
          { a: p, b: at(a.points, (i + 1) % 4), radius: 0 },
          { a: q, b: at(b.points, (j + 1) % 4), radius: 0 },
        ),
      );
  return distance;
}

export function clearanceReport(design: Design, units: MeasurementUnits = 'in'): ClearanceReport {
  const settings = design.clearances;
  if (!settings) return { summary: '', warnings: [], count: 0 };
  const measure = (n: number) => round(n * (units === 'mm' ? 25.4 : 1)) + ' ' + units;
  const panel = {
    x: design.panel.width / 2,
    y: design.panel.depth / 2,
    width: design.panel.width,
    height: design.panel.depth,
    radius: design.panel.radius,
  };
  const warnings: string[] = [];
  let count = 0;
  function check(label: string, gap: number, required: number | null): void {
    if (required === null || (gap > EPSILON && gap + EPSILON >= required)) return;
    count++;
    if (warnings.length < MAX_DETAILS)
      warnings.push(
        label +
          ': ' +
          (gap <= EPSILON ? 'contact/overlap or outside outline' : measure(gap)) +
          '; requested ' +
          measure(required) +
          '.',
      );
  }
  if (settings.surfaceGap !== null || settings.surfaceEdge !== null) {
    for (const [i, a] of design.parts.entries()) {
      const r = planningDiameter(a) / 2;
      check(
        a.label + ' surface edge',
        -outlineDistance(panel, [a.x, a.y]) - r,
        settings.surfaceEdge,
      );
      if (settings.surfaceGap !== null)
        for (const b of design.parts.slice(i + 1))
          check(
            a.label + ' / ' + b.label + ' surface gap',
            Math.hypot(a.x - b.x, a.y - b.y) - r - planningDiameter(b) / 2,
            settings.surfaceGap,
          );
    }
  }
  if (settings.undersideGap !== null || settings.undersideEdge !== null) {
    const measured = envelopes(design);
    for (const [i, a] of measured.entries()) {
      check(
        a.label + ' underside edge',
        -Math.max(...a.points.map((p) => outlineDistance(panel, p))),
        settings.undersideEdge,
      );
      if (settings.undersideGap !== null)
        for (const b of measured.slice(i + 1))
          if (a.partId !== b.partId)
            check(
              a.label + ' / ' + b.label + ' underside gap',
              rectangleGap(a, b),
              settings.undersideGap,
            );
    }
  }
  if (count > MAX_DETAILS)
    warnings.push(count - MAX_DETAILS + ' additional clearance warnings; review the layout.');
  const labels: [keyof PlanningClearances, string][] = [
    ['surfaceGap', 'surface gap'],
    ['surfaceEdge', 'surface edge'],
    ['undersideGap', 'underside gap'],
    ['undersideEdge', 'underside edge'],
  ];
  const active = labels.flatMap(([key, label]) =>
    settings[key] === null ? [] : [label + ' ' + measure(settings[key])],
  );
  const missing = design.parts.filter((p) => !p.underside).length;
  const height = design.parts.filter((p) => p.underside?.height === null).length;
  const openings = design.parts.filter((p) => p.hole === null).length;
  return {
    summary:
      'Planning clearance checks: ' +
      active.join('; ') +
      '. ' +
      count +
      ' warning(s). ' +
      openings +
      ' opening unknown; ' +
      missing +
      ' footprint unknown; ' +
      height +
      ' footprint height unknown. ' +
      'Surface uses visible/opening envelopes, not cut ligaments. Underside uses measured footprints and plates only; same-control features are not compared. Retainer, throw, connector, enclosure and vertical fit remain unverified.',
    warnings,
    count,
  };
}
export function clearanceReviewText(design: Design, units: MeasurementUnits = 'in'): string {
  const report = clearanceReport(design, units);
  return [report.summary, ...report.warnings].filter(Boolean).join(' ');
}

export function setPlanningClearances(
  design: Design,
  clearances: PlanningClearances | undefined,
): Design {
  const next = { ...design };
  if (clearances && Object.values(clearances).some((v) => v !== null)) {
    next.version = 11;
    next.clearances = clearances;
  } else delete next.clearances;
  return normalizeDesign(next);
}
