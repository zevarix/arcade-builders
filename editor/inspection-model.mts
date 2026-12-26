import { at } from '../model.mjs';
import { enclosureDigest } from './enclosure-model.mjs';
import { escapeText } from './plan-document.mjs';
import type { DxfPackage } from './dxf-model.mjs';

type Operation = DxfPackage['schedule']['files'][number]['operations'][number];
interface Metric {
  label: string;
  target: number;
}
export interface InspectionRow {
  file: string;
  handle: string;
  layer: string;
  label: string;
  metrics: Metric[];
}
export interface Inspection {
  format: 'arcade-dxf-inspection-v1';
  digest: string;
  units: 'in' | 'mm';
  consumer: string;
  notes: string;
  tolerance: number | null;
  readings: (number | null)[][];
}
export const recordLimit = 1024 * 1024;
function precise(v: number) {
  return Number(v.toFixed(12));
}

function dimensions({ geometry: g }: Operation) {
  const metrics: Metric[] = [];
  const add = (label: string, n: number) => metrics.push({ label, target: precise(n) });
  if (g.kind === 'CIRCLE') {
    add('Center X', g.center[0]);
    add('Center Y', g.center[1]);
    add('Diameter', 2 * g.radius);
  } else {
    const v = g.vertices;
    // The writer emits only semicircle-ended slots, rectilinear outlines
    // and axis-aligned rounded rectangles with quarter-circle arcs.
    const caps = v.flatMap(([x, y, b], i) => {
      if (b !== 1) return [];
      const [u, w] = at(v, (i + 1) % v.length);
      return [{ x: (x + u) / 2, y: (y + w) / 2, d: Math.hypot(u - x, w - y) }];
    });
    if (caps.length === 2) {
      for (const [i, cap] of caps.entries()) {
        const prefix = i ? 'End B' : 'End A';
        add(prefix + ' center X', cap.x);
        add(prefix + ' center Y', cap.y);
      }
      add('Slot width', at(caps, 0).d);
    } else {
      const xs = v.map((p) => p[0]),
        ys = v.map((p) => p[1]),
        minX = Math.min(...xs),
        minY = Math.min(...ys),
        maxX = Math.max(...xs),
        maxY = Math.max(...ys);
      add('Center X', (minX + maxX) / 2);
      add('Center Y', (minY + maxY) / 2);
      add('Width', maxX - minX);
      add('Depth in plane', maxY - minY);
      const i = v.findIndex((p) => p[2] !== 0);
      if (i >= 0) {
        const [x, y] = at(v, i),
          [u, w] = at(v, (i + 1) % v.length);
        add('Corner radius', Math.hypot(u - x, w - y) / Math.SQRT2);
      }
    }
  }
  return metrics;
}
export function inspectionRows(pkg: DxfPackage): InspectionRow[] {
  return pkg.schedule.files.flatMap((f) =>
    f.operations.map((op) => {
      const metrics = dimensions(op);
      if (f.depthFromUnderside !== null)
        metrics.push({ label: 'Scheduled blind depth', target: f.depthFromUnderside });
      return { file: f.name, handle: op.handle, label: op.label, layer: op.layer, metrics };
    }),
  );
}
export async function blankInspection(pkg: DxfPackage): Promise<Inspection> {
  const readings = inspectionRows(pkg).map((r) => r.metrics.map(() => null));
  return {
    format: 'arcade-dxf-inspection-v1',
    digest: await enclosureDigest(JSON.stringify([pkg.schedule, pkg.files])),
    units: pkg.schedule.units,
    consumer: '',
    notes: '',
    tolerance: null,
    readings,
  };
}
export function comparison(target: number, reading: number | null, tolerance: number | null) {
  if (reading === null) return { delta: null, result: 'Unchecked' };
  const raw = reading - target,
    delta = precise(raw) === 0 ? raw : precise(raw);
  return {
    delta,
    result:
      tolerance === null
        ? 'Set tolerance'
        : Math.abs(delta) <= tolerance
          ? 'Within tolerance'
          : 'Outside tolerance',
  };
}
export function inspectionValue(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e6)
    throw Error('Enter a finite reading within ±1,000,000 or leave it blank.');
  if (precise(value) !== value)
    throw Error('Use at most 12 decimal places for measurements and tolerance.');
  return value;
}
export function readInspection(input: string, reference: Inspection): Inspection {
  if (new TextEncoder().encode(input).length > recordLimit)
    throw Error('Inspection file exceeds 1 MiB.');
  const raw: unknown = JSON.parse(input);
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).length !== Object.keys(reference).length ||
    !('format' in raw) ||
    raw.format !== reference.format ||
    !('digest' in raw) ||
    raw.digest !== reference.digest ||
    !('units' in raw) ||
    raw.units !== reference.units
  )
    throw Error('Open the matching CAD export and units before loading this inspection.');
  if (
    !('consumer' in raw) ||
    typeof raw.consumer !== 'string' ||
    raw.consumer.length > 160 ||
    !('notes' in raw) ||
    typeof raw.notes !== 'string' ||
    raw.notes.length > 512 ||
    /[\p{Cc}\ud800-\udfff\ufffe\uffff]/u.test(raw.consumer + raw.notes) ||
    !('tolerance' in raw) ||
    !('readings' in raw) ||
    !Array.isArray(raw.readings) ||
    raw.readings.length !== reference.readings.length
  )
    throw Error('Invalid inspection fields.');
  const tolerance = inspectionValue(raw.tolerance);
  if (tolerance !== null && tolerance < 0) throw Error('Enter zero or a positive tolerance.');
  const list: unknown[] = raw.readings;
  const readings = reference.readings.map((group, i) => {
    const row = list[i];
    if (!Array.isArray(row) || row.length !== group.length)
      throw Error('Wrong contour measurements.');
    return row.map(inspectionValue);
  });
  return { ...reference, consumer: raw.consumer, notes: raw.notes, tolerance, readings };
}
export function inspectionHtml(pkg: DxfPackage, record: Inspection) {
  const s = pkg.schedule;
  const parts = inspectionRows(pkg).map((row, i) => {
    const values = at(record.readings, i);
    return (
      '<section><h2>' +
      escapeText([row.file, row.layer, row.handle, row.label].join(' · ')) +
      '</h2><dl>' +
      row.metrics
        .map(({ label, target }, j) => {
          const v = at(values, j),
            c = comparison(target, v, record.tolerance);
          return (
            '<dt>' +
            label +
            '</dt><dd>Target ' +
            target +
            ' · Observed ' +
            (v ?? '—') +
            ' · Difference ' +
            (c.delta ?? '—') +
            ' · ' +
            c.result +
            '</dd>'
          );
        })
        .join('') +
      '</dl></section>'
    );
  });
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CAD inspection</title><style>body{font:100%/1.5 system-ui;margin:auto;padding:1rem;max-width:55rem;overflow-wrap:anywhere}section{break-inside:avoid}dt{font-weight:600}dd{margin:0 0 .5rem}</style><h1>CAD inspection · ' +
    s.units +
    '</h1><p>' +
    escapeText(record.consumer.trim() || 'Consumer unspecified') +
    ' · Tolerance ±' +
    (record.tolerance ?? 'unset') +
    ' ' +
    s.units +
    '</p><p>' +
    escapeText(record.notes) +
    '</p><p>Export SHA-256 ' +
    escapeText(record.digest) +
    '</p><p>Top view from front left. X right, Y toward rear. Blind depths come from the schedule. Compare the imported contours separately from cut settings. These entered checks cannot establish manufacturing readiness.</p><p>Omitted openings · ' +
    s.omittedOpenings.length +
    '</p>' +
    parts.join('') +
    '</html>'
  );
}
