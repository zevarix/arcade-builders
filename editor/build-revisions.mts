import type { Design } from '../model.mjs';
import type { ArtProject } from './art-model.mjs';
import { sourceOf } from './dock-model.mjs';
import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';

export interface ComponentRevision {
  id: string;
  label: string;
  digest: string;
}

export type RevisionInput = 'controller' | 'enclosure' | 'dock' | 'cabinet';
interface Component {
  id: string;
  label: string;
  value: unknown;
  input?: RevisionInput;
  design?: Design;
  description?: string;
}

// Keep the lookup key independent of mutable names, order and revision. Two slots
// sharing the same enclosure still have separate panel and wiring identities.
export function components(p: ArtProject) {
  const items: Component[] = [];
  const panel = (id: string, label: string, design: Design) => {
    const d = design.panel;
    items.push({
      id,
      label,
      design,
      value: design,
      input: 'controller',
      description:
        [d.width, d.depth, d.thickness].join(' × ') + ' in · ' + design.parts.length + ' controls',
    });
  };
  panel('controller', 'Current controller', p.design);
  const c = p.cabinet;
  if (c) {
    items.push({
      id: 'cabinet',
      label: 'Cabinet · ' + c.label,
      input: 'cabinet',
      value: c,
      description:
        'Shell width ' +
        (c.shell.width ?? 'unknown') +
        ' · height ' +
        (c.shell.height ?? 'unknown') +
        ' in',
    });
    if (c.source) panel('snapshot', 'Cabinet snapshot', c.source.design);
    for (const s of c.players?.stations ?? [])
      items.push({
        id: 'station:' + s.id,
        label: 'Station · ' + s.label,
        input: 'cabinet',
        value: s,
        description: s.controls.length + ' controls · ' + s.posture,
      });
    const m = c.mount?.source;
    if (m?.kind === 'arcade-builders-dock') {
      items.push({
        id: 'dock',
        label: 'Dock · ' + m.label,
        input: 'dock',
        value: m,
        description: m.slots.length + ' stations',
      });
      for (const s of m.slots) {
        const e = sourceOf(m, s);
        items.push({
          id: 'slot:' + s.id,
          label: s.label + ' · enclosure',
          input: 'enclosure',
          value: e,
          description: e.label,
        });
        panel('player:' + s.id, s.label + ' · panel', e.source.design);
      }
    } else if (m) {
      items.push({
        id: 'enclosure',
        label: 'Fixed enclosure · ' + m.label,
        input: 'enclosure',
        value: m,
      });
      panel('mounted-panel', 'Fixed deck panel', m.source.design);
    }
    if (c.electronics)
      items.push({ id: 'electronics', label: 'Electronics', value: c.electronics });
  }
  items.push({ id: 'artwork', label: 'Artwork', value: p.artwork });
  if (p.wiring) items.push({ id: 'wiring', label: 'Wiring', value: p.wiring });
  if (p.workshop) items.push({ id: 'workshop', label: 'Workshop Ready', value: p.workshop.record });
  if (p.budget) items.push({ id: 'budget', label: 'Budget', value: p.budget });
  if (p.records) items.push({ id: 'records', label: 'Workshop records', value: p.records });
  return items;
}

export function revisionTargets(p: ArtProject) {
  return components(p).flatMap((c) =>
    c.input ? [{ id: c.id, label: c.label, input: c.input }] : [],
  );
}
export async function componentRevisions(p: ArtProject): Promise<ComponentRevision[]> {
  return Promise.all(
    components(p).map(async ({ id, label, value }) => ({
      id,
      label,
      digest: await enclosureDigest(canonicalJson(value, 64 * 1024 * 1024)),
    })),
  );
}
