import { componentRevisions } from './build-revisions.mjs';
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
export function projectSummary(p: ArtProject) {
  const m = p.cabinet?.mount?.source,
    counts = recordCounts(p.records);
  const amount = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's');
  const parts = [
    p.cabinet?.label ?? 'Controller only',
    p.design.title?.trim() ? p.design.title : 'Controller',
    m?.kind === 'arcade-builders-dock'
      ? amount(m.slots.length, 'dock slot') + ' · ' + amount(m.sources.length, 'pinned enclosure')
      : m
        ? 'Mounted enclosure'
        : '',
    amount(p.artwork.layers.length, 'artwork layer'),
    p.wiring
      ? amount(p.wiring.boards.length, 'encoder') + ' · ' + amount(p.wiring.links.length, 'lead')
      : 'No wiring',
    p.budget ? 'Budget in ' + p.budget.currency : 'No budget',
    amount(counts.parts, 'part note'),
    amount(counts.purchases, 'order'),
    amount(counts.service, 'service record'),
    amount(p.cabinet?.review?.evidence.length ?? 0, 'review observation'),
  ];
  return parts.filter(Boolean).join(' · ');
}
export async function previewSummary(p: ArtProject, before: ArtProject) {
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
    projectSummary(p),
    newer.length ? 'New or changed · ' + list(newer) : 'Component revisions match.',
    dropped.length ? 'Absent in this project · ' + list(dropped) : '',
  ]
    .filter(Boolean)
    .join('\n');
}
