import type { CostItem } from './cost-model.mjs';
import type { ArtProject } from './art-model.mjs';
import type { Link, Wiring } from './wire-model.mjs';
import { wirePanels } from './wire-targets.mjs';
import { estimateHarness } from './auto-wire-estimates.mjs';

export function harnessCosts(project: ArtProject, w: Wiring, leads: Link[], combined: boolean) {
  const panels = leads.some((l) => l.estimate) ? wirePanels(project) : [];
  const estimates = new Map<string, number>();
  const connectors = new Set<string>();
  const mapped = new Set(
    combined
      ? project.cabinet?.electronics?.leads.filter((l) => l.kind !== 'air').map((l) => l.link)
      : [],
  );
  const plugs = new Set<string>();
  let measured = 0,
    planned = 0,
    missing = 0;
  for (const lead of leads) {
    const plug = lead.plug.trim();
    if (plug) {
      const key = JSON.stringify([lead.board, plug]);
      plugs.add(key);
      if (mapped.has(lead.id)) connectors.add(key);
    }
    if (lead.length !== null && lead.slack !== null) measured += lead.length + lead.slack;
    else {
      const estimate = estimateHarness(lead, w, panels);
      if (estimate === null) missing++;
      else {
        planned += estimate;
        estimates.set(lead.id, estimate);
      }
    }
  }
  const items: CostItem[] = [
    {
      id: 'wiring:wire',
      name: estimates.size ? 'Hookup wire · estimate' : 'Hookup wire',
      category: 'electronics',
      unit: 'ft',
      quantity: missing ? null : (measured + planned) / 12,
      source:
        leads.length +
        ' leads · Wiring' +
        (estimates.size ? ' · ' + estimates.size + ' estimated · ' + missing + ' unknown' : ''),
      hint: 'Measured runs include slack. Panel estimates include the planned loop. Measure every lead and check gauges and colors before buying.',
    },
    {
      id: 'wiring:ends',
      name: 'Wire terminations · allowance',
      category: 'electronics',
      unit: 'ends',
      quantity: 2 * leads.length,
      source: 'Wiring · two ends per lead',
      hint: 'Check the terminal type at each end. Count shared crimps, soldered joints and supplied contacts separately before pricing.',
    },
  ];
  if (plugs.size > connectors.size)
    items.push({
      id: 'wiring:plugs',
      name: 'Harness connectors · allowance',
      category: 'electronics',
      unit: 'sets',
      quantity: plugs.size - connectors.size,
      source: 'Wiring · labeled plugs',
      hint: 'One set per connector label and encoder. Mapped connectors are in Electronics. Check mating halves, pin count and bundled connectors.',
    });
  return { items, estimates };
}
