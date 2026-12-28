import { mapGeometry, writeDxf } from './dxf-model.mjs';
import { storeZip } from './archive.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import { corners, inspectPanel, type PanelCheck } from './construction-geometry.mjs';
import { structuralSchedule } from './structure-geometry.mjs';
import { trimSchedule } from './trim-geometry.mjs';
import { finishes } from './trim-model.mjs';
import { type Cabinet } from './cabinet-model.mjs';
import { types, directions } from './construction-model.mjs';
import { faces, names, type Face } from './surface-model.mjs';
import {
  documentHtml,
  measurements,
  paragraph,
  section,
  table,
  type Unit,
} from './plan-document.mjs';
import type { Point } from '../model.mjs';

export function drawing(p: PanelCheck) {
  if (!p.w || !p.h) return '';
  const stroke = Math.max(p.w, p.h) / 350,
    pad = 4 * stroke;
  // Only numeric geometry and controlled colors are interpolated.
  const marks = p.features
    .flatMap((f, i) =>
      f.marks.map((b) => {
        const tone = f.issues.length
          ? '#b23329'
          : b.shape === 'hardware'
            ? '#684590'
            : b.depth === null
              ? '#174463'
              : '#007360';
        const shape =
          b.shape === 'round'
            ? 'circle cx="' + (b.x + b.w / 2) + '" cy="' + (b.y + b.h / 2) + '" r="' + b.w / 2 + '"'
            : 'rect x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '"';
        return (
          '<' +
          shape +
          ' style="fill:' +
          tone +
          ';fill-opacity:0.32" stroke="' +
          tone +
          '" stroke-width="' +
          stroke +
          '"' +
          (b.shape === 'hardware' ? ' stroke-dasharray="' + stroke * 3 + '"' : '') +
          '><title>Item ' +
          (i + 1) +
          '</title></' +
          (b.shape === 'round' ? 'circle' : 'rect') +
          '>'
        );
      }),
    )
    .join('');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
    [-pad, -pad, p.w + pad * 2, p.h + pad * 2].join(' ') +
    '" role="img" aria-label="Panel and operation bounds. Measurements follow." style="display:block;width:100%;height:clamp(10rem,30vh,25rem);background:#f6f7f9"><g transform="translate(0 ' +
    p.h +
    ') scale(1 -1)"><path d="M' +
    p.outline.map((pt) => pt.join(' ')).join(' L') +
    ' Z" stroke="#23455a" fill="#e5eeef" stroke-width="' +
    stroke +
    '"/>' +
    marks +
    '<path d="M0 0h' +
    pad * 2 +
    ' M0 0v' +
    pad * 2 +
    '" stroke="#a63b17" stroke-width="' +
    stroke * 2 +
    '"/></g></svg>'
  );
}
export function detailRows(p: PanelCheck, u: Unit) {
  const m = measurements(u).length;
  return p.features.flatMap((f, i) =>
    f.marks.map((b) => {
      const round = b.shape === 'round';
      return [
        i + 1 + ' · ' + f.label,
        round
          ? 'Center ' + m(b.x + b.w / 2) + ' / ' + m(b.y + b.h / 2)
          : 'Corner ' + m(b.x) + ' / ' + m(b.y),
        round ? 'Ø ' + m(b.w) : m(b.w) + ' × ' + m(b.h),
        b.shape === 'hardware'
          ? 'Footprint only'
          : b.depth === null
            ? 'Through'
            : m(b.depth) +
              ' inside · ' +
              m(p.thickness === null ? null : p.thickness - b.depth) +
              ' left',
      ];
    }),
  );
}
export function holds(p: PanelCheck) {
  return [
    ...p.issues,
    ...p.features.flatMap((f, i) => f.issues.map((v) => i + 1 + ' · ' + f.label + ' · ' + v)),
  ];
}
export const limits =
  'Nominal shell panels and accessory cuts only. Check separate controller, display, front returns, inserts and moving parts. Cuts start at the inside face. Verify the actual orientation, tool radius, bit access, joint fit and installed hardware before machining.';
export function edgeSummary(c: Cabinet, u: Unit) {
  const m = measurements(u).length;
  const groups = new Map<string, { count: number; total: number; missing: number }>();
  const rows = trimSchedule(c)
    .filter((t) => t.run.finish !== 'bare')
    .map((t) => {
      const r = t.run;
      const key = [
        finishes[r.finish],
        r.color,
        m(r.width),
        r.piece ? m(r.piece) + ' stock' : 'continuous',
      ].join(' · ');
      const g = groups.get(key) ?? { count: 0, total: 0, missing: 0 };
      g.count++;
      if (t.purchase === null) g.missing++;
      else g.total += t.purchase;
      groups.set(key, g);
      const center = r.offset,
        kerf = r.slotWidth;
      const slot =
        t.groove && center && kerf && r.stock
          ? 'Slot ' +
            m(kerf) +
            ' × ' +
            m(r.slotDepth) +
            ' · center ' +
            m(center) +
            ' · skins ' +
            m(center - kerf / 2) +
            ' / ' +
            m(r.stock - center - kerf / 2)
          : r.finish === 'molding'
            ? 'Slot unverified'
            : 'No slot';
      return [
        t.name,
        key,
        m(t.net) + ' → ' + m(t.purchase),
        slot + (t.issues.length ? ' · ' + t.issues.join(' ') : ''),
      ];
    });
  return {
    rows,
    totals: [...groups].map(([k, g]) => [
      k,
      String(g.count),
      m(g.total) + ' known' + (g.missing ? ' + ' + g.missing + ' unresolved' : ''),
    ]),
  };
}
function materials(c: Cabinet, u: Unit) {
  const m = measurements(u).length,
    totals = new Map<string, number>();
  for (const o of c.construction?.operations ?? []) {
    const add = (s: string, n: number) => totals.set(s, (totals.get(s) ?? 0) + n);
    if (o.kind === 'bracket' || o.kind === 'cleat')
      add(
        types[o.kind] +
          ' · ' +
          m(o.length) +
          ' × ' +
          m(o.width) +
          (o.kind === 'cleat' ? ' × ' + m(o.depth) : ''),
        1,
      );
    if (o.count) add('Screws · pilot Ø ' + m(o.diameter) + ' × ' + m(o.depth) + ' deep', o.count);
  }
  return [...totals].map(([s, n]) => [s, String(n)]);
}
export function schedule(c: Cabinet, u: Unit, digest: string, only?: Face) {
  const m = measurements(u).length;
  const edge = edgeSummary(c, u);
  const panels = (only ? [only] : faces)
    .map((face) => {
      const p = inspectPanel(c, face);
      const ops = (c.construction?.operations ?? [])
        .filter((o) => o.panel === face)
        .map((o) => [
          o.label,
          types[o.kind],
          directions[o.direction],
          o.kind === 'cleat'
            ? m(o.depth) + ' projection'
            : o.count
              ? o.count + ' pilots · ' + m(o.pitch) + ' pitch'
              : m(o.depth) + ' deep',
        ]);
      return (
        '<article>' +
        section(
          names[face] +
            ' · ' +
            m(p.w || null) +
            ' × ' +
            m(p.h || null) +
            ' · stock ' +
            m(p.thickness),
        ) +
        paragraph('Panel coordinates · ' + p.origin) +
        drawing(p) +
        paragraph(
          p.ready
            ? 'Review geometry against the actual part.'
            : 'DXF withheld. ' + holds(p).join(' '),
        ) +
        table('Operations', ['Name', 'Type', 'Direction', 'Detail'], ops) +
        table('Local positions', ['Item', 'X / Y', 'Size', 'Cut'], detailRows(p, u)) +
        '</article>'
      );
    })
    .join('');
  return documentHtml(
    'cabinet',
    c.label + ' · ' + (only ? names[only] : 'Joinery and cuts'),
    digest,
    u,
    paragraph(limits) +
      structuralSchedule(c, u) +
      panels +
      section('Cabinet supplies') +
      table('Hardware and timber', ['Item', 'Count'], materials(c, u)) +
      table(
        'Edge treatment · individual run allowances included',
        ['Finish', 'Runs', 'Order'],
        edge.totals,
      ) +
      table('Trim runs', ['Edge', 'Finish', 'Net → order', 'Slot and checks'], edge.rows),
    false,
    'article{break-before:page}tr{break-inside:avoid}',
  );
}
function polygon(pts: Point[]) {
  return {
    kind: 'LWPOLYLINE' as const,
    vertices: pts.map(([x, y]): [number, number, number] => [x, y, 0]),
  };
}
// The existing R2000 writer supplies explicit units and a layer table.
// Put the actual blind depth in each layer name, replacing the decimal point.
export function panelDxf(p: PanelCheck, u: Unit) {
  if (!p.ready) throw Error('Resolve panel measurements and conflicts before DXF export.');
  const factor = u === 'mm' ? 25.4 : 1;
  const entries: Parameters<typeof writeDxf>[0] = [
    { geometry: mapGeometry(polygon(p.outline), factor), layer: 'PANEL_OUTLINE' },
  ];
  const depths = new Map<string, number>();
  for (const f of p.features)
    for (const b of f.marks) {
      if (b.shape === 'hardware') continue;
      const geometry = mapGeometry(
        b.shape === 'round'
          ? { kind: 'CIRCLE', center: [b.x + b.w / 2, b.y + b.h / 2], radius: b.w / 2 }
          : polygon(corners(b)),
        factor,
      );
      if (b.depth === null) entries.push({ geometry, layer: 'PRIMARY_OPENINGS' });
      else {
        const d = b.depth * factor;
        const [whole, fraction] = d.toFixed(10).split('.');
        const layer =
          `BLIND_${Number(whole)}_${(fraction ?? '0').replace(/(?!^)0+$/, '')}` as const;
        if (depths.has(layer) && depths.get(layer) !== d)
          throw Error('Recheck nearly identical depths.');
        depths.set(layer, d);
        entries.push({ geometry, layer });
      }
    }
  return { content: writeDxf(entries, u).content, depths: Object.fromEntries(depths) };
}
export async function packagePanel(c: Cabinet, face: Face, u: Unit) {
  const { doc, digest } = await cabinetSnapshot(c);
  const p = inspectPanel(doc, face);
  const { content, depths } = panelDxf(p, u);
  const enc = new TextEncoder();
  const data = JSON.stringify(
    {
      cabinet: digest,
      face,
      units: u,
      origin: p.origin,
      blindDepthFromInside: depths,
      limits,
      excluded:
        'Edge slots, hardware and cross rail footprints, separate control panels and display cutouts. See schedule.',
    },
    null,
    2,
  );
  return storeZip([
    { name: face + '-' + u + '.dxf', data: enc.encode(content) },
    { name: 'schedule.html', data: enc.encode(schedule(doc, u, digest, face)) },
    { name: 'layers.json', data: enc.encode(data) },
  ]);
}
