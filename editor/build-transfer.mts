import { componentRevisions } from './build-revisions.mjs';
import { estimate, knownAmount } from './cost-model.mjs';
import { recordCounts } from './build-records.mjs';
import type { ArtProject } from './art-model.mjs';
import { originalId } from './art-sources.mjs';

export async function buildIndex(p: ArtProject, json: string) {
  const components = (await componentRevisions(p)).map(({ id, digest }) => ({ id, digest }));
  return {
    kind: 'arcade-builders-project',
    sha256: await originalId(new TextEncoder().encode(json).buffer),
    components,
  };
}
const amount = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's');

export function projectSummary(p: ArtProject) {
  const m = p.cabinet?.mount?.source,
    counts = recordCounts(p.records);
  const title = p.design.title?.trim();
  const parts = [
    p.cabinet?.label,
    title && title.toLowerCase() !== 'controller'
      ? 'Controller · ' + title
      : p.cabinet
        ? 'Controller'
        : 'Controller only',
    m?.kind === 'arcade-builders-dock'
      ? amount(m.slots.length, 'dock slot') + ' · ' + amount(m.sources.length, 'pinned enclosure')
      : m
        ? 'Mounted enclosure'
        : '',
    amount(p.artwork.layers.length, 'artwork layer'),
    p.wiring
      ? amount(p.wiring.boards.length, 'encoder') + ' · ' + amount(p.wiring.links.length, 'lead')
      : 'No wiring',
    ...(p.workshop
      ? [
          'Workshop ' +
            p.workshop.revision.slice(0, 12) +
            ' · ' +
            p.workshop.record.pieces.length +
            ' parts',
        ]
      : []),
    p.workshop?.record.trials?.length
      ? amount(p.workshop.record.trials.length, 'workshop trial')
      : '',
    p.budget ? 'Budget in ' + p.budget.currency : 'No budget',
    amount(counts.parts, 'part note'),
    amount(counts.purchases, 'order'),
    amount(counts.service, 'service record'),
    p.records?.procurement?.quotes.length
      ? amount(p.records.procurement.quotes.length, 'supplier quote')
      : '',
    p.records?.procurement?.orders.length
      ? amount(p.records.procurement.orders.length, 'tracked order')
      : '',
    amount(p.cabinet?.review?.evidence.length ?? 0, 'review observation'),
  ];
  return parts.filter(Boolean).join(' · ');
}
// Version 4 stores the exported content, without a record of the privacy
// switches. Compare actual rows, including edits where the count is unchanged.
function changedRows(before: readonly unknown[] = [], incoming: readonly unknown[] = []) {
  const retained = new Set(incoming.map((row) => JSON.stringify(row)));
  return before.filter((row) => !retained.has(JSON.stringify(row))).length;
}
function recordChanges(p: ArtProject, before: ArtProject, currentCabinet: ArtProject['cabinet']) {
  // Trials form an ordered log. Even identical same-day retests are distinct attempts.
  const replacedTrials = (before.workshop?.record.trials ?? []).filter(
    (trial, i) => JSON.stringify(trial) !== JSON.stringify(p.workshop?.record.trials?.[i]),
  );
  const changes = [
    [changedRows(before.records?.parts, p.records?.parts), 'part note'],
    [changedRows(before.records?.purchases, p.records?.purchases), 'order'],
    [changedRows(before.records?.service, p.records?.service), 'service record'],
    [
      changedRows(before.records?.procurement?.quotes, p.records?.procurement?.quotes),
      'supplier quote',
    ],
    [
      changedRows(before.records?.procurement?.orders, p.records?.procurement?.orders),
      'tracked order',
    ],
    [
      // A cabinet import also replaces the separate cabinet of a standalone controller.
      p.cabinet ? changedRows(currentCabinet?.review?.evidence, p.cabinet.review?.evidence) : 0,
      'review observation',
    ],
    [replacedTrials.length, 'workshop trial'],
  ] as const;
  const affected = changes.filter(([n]) => n).map(([n, label]) => amount(n, label));
  return affected.length ? 'Records removed or replaced · ' + affected.join(', ') : '';
}
async function priceChanges(p: ArtProject, before: ArtProject) {
  const old = before.budget;
  if (!old && !p.budget) return '';
  const quotes = p.budget?.edits ?? [];
  const priced = quotes.filter((e) => e.changes.price != null);
  const wasPriced = old?.edits.filter((e) => e.changes.price != null) ?? [];
  const current = new Map(priced.map((e) => [e.id, e.changes.price]));
  const dropped = wasPriced.filter((e) => !current.has(e.id));
  const changed = wasPriced.filter(
    (e) =>
      current.has(e.id) &&
      (current.get(e.id) !== e.changes.price || old?.currency !== p.budget?.currency),
  );
  const rows = [
    priced.length
      ? 'Incoming budget · ' + amount(priced.length, 'saved price')
      : 'No prices in this copy.',
    dropped.length
      ? 'Opening removes ' +
        amount(dropped.length, 'saved price') +
        '. Unpriced items return to Unknown.'
      : '',
    changed.length ? 'Opening changes ' + amount(changed.length, 'saved price') + '.' : '',
  ];
  if (wasPriced.length || priced.length) {
    const { costItems, costRevision } = await import('./cost-items.mjs');
    const totals = (project: ArtProject) => {
      const b = project.budget;
      if (!b) return 'No budget';
      const result = estimate(
        b,
        costItems(project, project.cabinet ? b.scope : 'controller'),
        costRevision(project),
      );
      return (
        knownAmount(result, result.value, 'value') +
        ' value · ' +
        knownAmount(result, result.cash) +
        ' purchases' +
        (result.incomplete ? ' (partial)' : '')
      );
    };
    rows.push('Current · ' + totals(before), 'Incoming · ' + totals(p));
  }
  return rows.filter(Boolean).join('\n');
}
export async function previewSummary(
  p: ArtProject,
  before: ArtProject,
  currentCabinet = before.cabinet,
) {
  const components = await componentRevisions(p),
    current = await componentRevisions(before);
  const newer = components.filter(
    (row) => !current.some((old) => old.id === row.id && old.digest === row.digest),
  );
  const dropped = current.filter((row) => !components.some((n) => n.id === row.id));
  const list = (rows: typeof current) =>
    rows
      .slice(0, 5)
      .map((r) => r.label + ' ' + r.digest.slice(0, 8))
      .join(', ') + (rows.length > 5 ? '…' : '');
  return [
    await priceChanges(p, before),
    recordChanges(p, before, currentCabinet),
    projectSummary(p),
    newer.length ? 'New or changed · ' + list(newer) : 'Component revisions match.',
    dropped.length ? 'Absent in this project · ' + list(dropped) : '',
  ]
    .filter(Boolean)
    .join('\n');
}
