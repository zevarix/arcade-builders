import type { ArtProject } from './art-model.mjs';
import { procurement, type PurchaseRow } from './build-parts.mjs';
import { hardwarePlan } from './ready-hardware-plan.mjs';
import { categoryLabel, costFingerprint } from './cost-model.mjs';
import { paragraph, table } from './plan-document.mjs';

export const shoppingStates = {
  review: 'Review changes',
  select: 'Still to select',
  buy: 'To buy',
  ordered: 'On order',
  owned: 'On hand or received',
  kit: 'Via kit plan',
  none: 'No demand',
};
type State = keyof typeof shoppingStates;

const packs = (n: number) => n + (n === 1 ? ' pack' : ' packs');
const units = (n: number | null, unit: string) =>
  n === null ? 'unknown' : String(Number(n.toPrecision(10))) + (unit === 'each' ? '' : ' ' + unit);

function classify(row: PurchaseRow, needed: number | null, provisional: boolean): State {
  const { line, missing, stale, state } = row;
  if (stale || line.coverageIssue || line.overflow || provisional) return 'review';
  if (
    missing === null ||
    line.id === 'shop:excluded' ||
    (line.id === 'dock:receiver' && missing > 0)
  )
    return 'select';
  if (missing > 0) return 'buy';
  if (!needed) return 'none';
  if (state === 'Ordered') return 'ordered';
  // Even a partial match depends on the supplying kit arriving.
  if (line.covered) return 'kit';
  return 'owned';
}

function action(row: PurchaseRow, state: State) {
  const { line, budgetStale, stale, missing } = row;
  if (budgetStale) return 'Check changed Budget items before confirming orders.';
  if (stale) return 'Confirm the earlier order in Purchases. No packs credited.';
  if (line.overflow) return 'Check quantities, pack sizes and prices in Budget.';
  if (line.coverageIssue) return 'Check supply, allowance and design match in Arcade kits.';
  if (state === 'review') return 'Final sheet count unknown. Complete the layout in Workshop.';
  if (line.id === 'shop:excluded') return 'Resolve missing pieces in Workshop and save it.';
  if (state === 'select' && line.id === 'dock:receiver')
    return 'Choose the shared receiver supply in Workshop.';
  if (line.kit === 'unknown') return 'Choose supply for this kit part in Budget.';
  if (missing === null) {
    if (line.id.startsWith('shop:')) return 'Resolve the specification in Workshop and save it.';
    if (line.print?.mode === 'filament')
      return 'Enter quantity and filament weight for every part.';
    return 'Choose the part and set its quantity in Budget.';
  }
  if (state === 'buy')
    return packs(missing) + ' left' + (line.price === null ? ' · Price unknown' : '');
  if (state === 'ordered') return 'Check delivery, then mark received in Purchases.';
  if (state === 'kit') return 'Check the supplying kit row before ordering extras.';
  return 'No more packs needed.';
}

function reconcile(row: PurchaseRow, partial: boolean) {
  const { line, peers } = row;
  // Shared spools have one purchasing row but each contributor has its own demand.
  const parts = [line, ...peers];
  const needed = parts.reduce<number | null>(
    (sum, p) => (sum === null || p.needed === null ? null : sum + p.needed),
    0,
  );
  const state = classify(row, needed, partial && line.id.startsWith('shop:sheet:'));
  const source = peers.length
    ? 'Shared spool · ' + parts.map((p) => p.name).join(', ')
    : line.custom || line.kit
      ? categoryLabel(line.category)
      : (line.positions ?? line.source);
  const amounts = [
    needed === null ? 'Quantity unknown' : 'Need ' + units(needed, line.unitNeeded),
    line.print?.material,
    'On hand ' + units(line.owned, line.unitNeeded),
    line.covered ? 'Kit credit ' + units(line.covered, line.unitNeeded) : '',
    'Pack of ' + units(line.pack, line.unitNeeded),
    row.packs
      ? (row.order === 'received' ? 'Received' : 'Ordered') +
        ' · ' +
        packs(row.packs) +
        (row.stale ? ' · Earlier order, no credit' : '')
      : row.state === 'Cancelled'
        ? 'Cancelled'
        : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const item = parts.find((p) => p.stale) ?? parts.find((p) => p.needed === null) ?? line;
  return {
    line,
    source,
    amounts,
    state,
    needed,
    missing: row.missing,
    next: action(row, state),
    item: item.id,
  };
}

// One decision per installation position. Never turn a Workshop observation
// into stock or add another order for an item already counted by Budget.
function decisions(p: ArtProject) {
  const shop = p.workshop?.record;
  if (!p.cabinet) return [];
  const records = new Map(
    shop?.hardware?.filter((r) => r.cabinet === shop.cabinet).map((r) => [r.key, r]),
  );
  return hardwarePlan(p.cabinet, shop?.cabinet ?? '', 'in').flatMap((g) =>
    g.rows.map((r) => {
      const choice = records.get(r.key);
      const decision =
        !choice || choice.supply === 'Pending' || !choice.model.trim()
          ? 'Select model'
          : choice.supply === 'Substitute'
            ? 'Review substitute'
            : 'As planned';
      return { group: g.label, position: r.label, decision, model: choice?.model.trim() ?? '' };
    }),
  );
}

export function shoppingPlan(p: ArtProject) {
  const { rows: purchases, unmatched, scope, revision } = procurement(p);
  const workshop = scope !== 'controller' ? p.workshop : undefined;
  const partial = !!workshop?.items.some((r) => r.id === 'shop:excluded');
  const holds = workshop?.record.parts
    .filter((_, i) => workshop.record.decisions[i] === 'Hold')
    .map((part) => part.id);
  const priority = Object.keys(shoppingStates);
  const rows = purchases
    .map((row) => reconcile(row, partial))
    .sort(
      (a, b) =>
        priority.indexOf(a.state) - priority.indexOf(b.state) ||
        a.line.name.localeCompare(b.line.name),
    );
  const hardware = scope === 'combined' ? decisions(p) : [];
  const notes = [
    'Check pack sizes. Record each delivery once in Purchases. Leave it out of On hand.',
    scope !== 'combined' && p.cabinet
      ? 'Choose Combined for the full build and hardware decisions.'
      : '',
    rows.some((r) => r.line.category === 'stock' && r.line.unit === 'ft²')
      ? 'Area allowances need a verified sheet layout before ordering.'
      : '',
    partial ? 'Partial sheet layout. Resolve missing stock in Workshop before ordering.' : '',
    holds?.length ? 'On hold · ' + holds.join(', ') : '',
    workshop?.record.fabrication?.receiver.mode === 'Use cabinet ledge'
      ? 'The shared receiver uses the cabinet ledge. Check its stock once.'
      : '',
    unmatched.length
      ? 'Outside this scope or excluded · ' +
        unmatched.length +
        ' purchase records. Recheck in Budget. No credit applied.'
      : '',
  ].filter(Boolean);
  const snapshot = costFingerprint(
    JSON.stringify([
      revision,
      scope,
      workshop?.revision,
      notes,
      hardware,
      rows.map((r) => [r.line.id, r.line.name, r.source, r.amounts, r.state, r.next]),
    ]),
  );
  return { rows, scope, revision, snapshot, notes, hardware };
}

export type ShoppingPlan = ReturnType<typeof shoppingPlan>;

export const hardwareNote =
  'Check each position in Workshop → Hardware. These decisions add no packs and do not confirm fit.';

export function shoppingSheet(plan: ShoppingPlan) {
  const { rows, notes, scope, revision, snapshot, hardware } = plan;
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shopping list</title>' +
    '<style>body{max-width:68rem;margin:auto;padding:1rem;font:15px/1.4 system-ui;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;table-layout:fixed}caption{text-align:left;font-weight:bold;margin:1rem 0}th,td{padding:.35rem;text-align:left;vertical-align:top;border-bottom:1px solid #999}tr{break-inside:avoid}@media print{body{font-size:10pt;padding:0}}</style>' +
    '<h1>Shopping list</h1>' +
    paragraph(['Private copy', scope, revision, 'List ' + snapshot].join(' · ')) +
    notes.map(paragraph).join('') +
    (rows.length ? '' : paragraph('No active items. Check Excluded in Budget.')) +
    table(
      'Active items · ' + rows.length,
      ['Item', 'Supply', 'Next step'],
      rows.map((r) => [
        r.line.name + ' · ' + r.source,
        r.amounts,
        shoppingStates[r.state] + ' · ' + r.next,
      ]),
    ) +
    (hardware.length
      ? paragraph(hardwareNote) +
        table(
          'Hardware decisions',
          ['Location', 'Position', 'Decision'],
          hardware.map((h) => [
            h.group,
            h.position,
            [h.decision, h.model].filter(Boolean).join(' · '),
          ]),
        )
      : '') +
    '</html>'
  );
}
