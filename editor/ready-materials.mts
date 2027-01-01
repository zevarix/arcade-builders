import { costFingerprint, type CostItem } from './cost-model.mjs';
import type { Layout } from './blank-layout.mjs';
import type { ReadyLabel } from './ready-sequence-model.mjs';
import type { fabricationPlan } from './ready-fabrication-model.mjs';
import type { Workshop } from './ready-record.mjs';
import type { workshopManifest } from './ready-assemblies.mjs';
import { table, measurements, type Unit } from './plan-document.mjs';

type Manifest = ReturnType<typeof workshopManifest>;
const dim = (n: number) => Number(n.toFixed(4)) + ' in';
export function readiness(
  w: Workshop,
  layout: Layout,
  labels: ReadyLabel[],
  construction: string[],
  additional: string[] = [],
) {
  const missing = [...additional];
  for (const [i, part] of w.parts.entries()) {
    const l = labels[i],
      decision = w.decisions[i];
    if (!l) continue;
    if (decision === 'Hold') missing.push(l.id + ' · Decide how to supply this part.');
    else if (decision === 'Opening') {
      if (!part.source.trim()) missing.push(l.id + ' · Document the opening.');
    } else if (
      !part.material.trim() ||
      !l.thickness ||
      part.basis !== 'Measured' ||
      (decision !== undefined && !part.thickness)
    ) {
      missing.push(
        l.id +
          ' · ' +
          (part.basis === 'Example' ? 'Example stock' : 'Stock unverified') +
          ' · Confirm material and measure thickness or section.',
      );
    }
    if (/^Held · (?:incomplete )?deck/.test(l.status)) missing.push(l.id + ' · ' + l.status + '.');
  }
  const shortfall = layout.excluded.length;
  const materials =
    shortfall +
    ' unresolved · ' +
    layout.resolved.length +
    ' separate · ' +
    missing.length +
    ' to confirm';
  return {
    missing,
    materials,
    materialReady: !shortfall && !missing.length,
    construction: construction.length
      ? construction.length + ' checks or holds'
      : 'No modeled holds · verify assembly',
    constructionReady: !construction.length,
  };
}

// The same quantities drive Budget, the printed packet and the on-screen list.
// A partial sheet count is a lower bound. Keep a distinct unknown in Budget.
export function purchaseRows(
  w: Workshop,
  layout: Layout,
  manifest: Manifest,
  labels: ReadyLabel[],
  fabrication: ReturnType<typeof fabricationPlan>,
  cornerPurchase: CostItem[] = [],
) {
  const groups = new Map<string, { name: string; ids: string[]; count: number }>();
  for (const sheet of layout.sheets) {
    // Keep a quote with its original material and size when the groups reorder.
    // Only normalize display-unit roundoff in the key, never in the cuts.
    const { width, length } = sheet.size ?? w.stock;
    const key = JSON.stringify([
      sheet.material,
      ...[sheet.thickness, width, length].map((n) => n.toPrecision(14)),
    ]);
    const row = groups.get(key) ?? {
      count: 0,
      ids: [],
      name:
        (sheet.material?.trim() ? sheet.material : 'Unknown material') +
        ' · ' +
        [width, length, sheet.thickness].map(dim).join(' × '),
    };
    row.count++;
    for (const part of sheet.parts) row.ids.push(labels[part.index - 1]?.id ?? part.name);
    groups.set(key, row);
  }
  const rows: CostItem[] = [];
  const partial = layout.excluded.length > 0;
  for (const [key, { name, count, ids }] of groups) {
    rows.push({
      id: 'shop:sheet:' + costFingerprint(key),
      name: (partial ? 'Placed only · ' : 'Sheet · ') + name,
      category: 'stock',
      quantity: count,
      unit: 'sheets',
      source: ids.join(', '),
      hint: 'Workshop layout estimate. Confirm material, grain, grade and waste before buying.',
    });
  }
  if (partial)
    rows.push({
      id: 'shop:excluded',
      name: 'Missing stock and sourcing decisions',
      quantity: null,
      category: 'stock',
      unit: 'allowance',
      source: layout.excluded.length + ' unresolved · see Workshop Ready',
      hint: 'The placed sheet count excludes these parts. Resolve them before ordering.',
    });
  for (const [k, d] of w.decisions.entries()) {
    const l = labels[k],
      p = w.parts[k];
    if (!l || !p || (d !== 'Replaced' && d !== 'Buy')) continue;
    const verified = layout.resolved.some((r) => r.name.startsWith(l.id + ' · '));
    rows.push({
      id: 'shop:insert:' + p.id,
      category: 'stock',
      name: l.id + ' · ' + l.name + ' · ' + (d === 'Buy' ? 'Bought part' : 'Insert'),
      unit: 'each',
      quantity: verified ? 1 : null,
      source: verified ? p.material + ' · ' + p.source : 'Missing purchase specification',
    });
  }
  for (const group of manifest.linear) {
    rows.push({
      id:
        'shop:linear:' + costFingerprint(JSON.stringify([group.material, group.face, group.depth])),
      name:
        (group.material || 'Unknown material') + ' · ' + dim(group.face) + ' × ' + dim(group.depth),
      category: 'stock',
      quantity: group.total === null ? null : group.total / 12,
      unit: 'ft',
      source: group.ids.join(', '),
      hint: 'Linear stock including separating kerfs. Check lengths available, stock defects and extra trimming.',
    });
  }
  for (const part of manifest.parts) {
    if (part.kind === 'reference') continue;
    rows.push({
      id: 'shop:part:' + part.id,
      category: part.kind === 'hardware' ? 'hardware' : 'stock',
      name: part.id + ' · ' + part.label,
      quantity: part.count,
      unit: 'each',
      source:
        [part.width, part.span, part.thickness].map((n) => (n ? dim(n) : '—')).join(' × ') +
        ' · ' +
        part.note,
    });
  }
  for (const f of manifest.fittings)
    rows.push({
      id: 'shop:fitting:' + f.id,
      name: f.label,
      category: 'hardware',
      quantity: f.count,
      unit: 'each',
      source: f.id + ' · ' + f.note,
    });
  if (w.fabrication) rows.push(...fabrication.purchase);
  if (cornerPurchase.length) rows.push(...cornerPurchase);
  return rows;
}
export function amountText(row: CostItem, unit: Unit) {
  if (row.quantity === null) return 'Unknown';
  if (row.unit === 'ft') return measurements(unit).length(row.quantity * 12);
  return (
    String(row.quantity) + ' ' + (row.unit === 'sheets' && row.quantity === 1 ? 'sheet' : row.unit)
  );
}
export function sourcingTable(w: Workshop, labels: ReadyLabel[], items: CostItem[], unit: Unit) {
  return (
    table(
      'Purchasing estimate · resolve exclusions before ordering',
      ['Material or item', 'Planned', 'Parts and source'],
      items.map((row) => [row.name, amountText(row, unit), row.source]),
    ) +
    table(
      'Material and sourcing by part',
      ['Part', 'Decision', 'Material and grain', 'Basis', 'Specification or source'],
      w.parts.map((p, i) => [
        labels[i]?.id ?? p.id,
        w.decisions[i] ?? 'Linear',
        [p.material || 'Unknown', ...(i < w.decisions.length ? [p.grain] : [])].join(' · '),
        !p.thickness && w.decisions[i] === 'Include' && w.stock.cross && i >= 2
          ? 'Check thickness · layout fallback only'
          : p.basis,
        p.source || '—',
      ]),
    )
  );
}
