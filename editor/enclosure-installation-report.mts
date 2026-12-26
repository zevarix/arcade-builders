import type { InstalledReport } from './enclosure-installed.mjs';
import type { OrthographicView } from './enclosure-geometry.mjs';

type Volumes = InstalledReport['volumes'];
const statuses = {
  unknown: 'Unknown',
  'not-applicable': 'Not applicable',
  conflict: 'Conflict',
  'meets-modeled-condition': 'Meets modeled condition',
};

export function installationOutlines(view: OrthographicView, volumes: Volumes) {
  return volumes.flatMap(({ bounds, purpose, label, conflict }) => {
    if (!bounds) return [];
    const u = view.horizontalAxis === 'X' ? 'x' : 'y',
      v = view.verticalAxis === 'Y' ? 'y' : 'z';
    const x = bounds.min[u],
      y = bounds.min[v],
      right = bounds.max[u],
      bottom = bounds.max[v];
    return [
      {
        purpose,
        label,
        conflict,
        points: [
          { x, y },
          { x: right, y },
          { x: right, y: bottom },
          { x, y: bottom },
        ],
      },
    ];
  });
}

export function installationSummary(report: InstalledReport | null) {
  const conflicts = new Set<string>();
  let count = 0,
    unknown = 0;
  function check(status: keyof typeof statuses, ...ids: string[]) {
    if (status === 'unknown') unknown++;
    if (status !== 'conflict') return;
    count++;
    for (const id of ids) conflicts.add(id);
  }
  if (report) {
    for (const v of report.volumes) check(v.interior.status, v.id);
    for (const s of report.supports) check(s.status, s.id);
    for (const p of report.pairs) check(p.status, p.firstId, p.secondId);
  }
  const tally = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's');
  const text =
    report && (report.volumes.length || report.supports.length)
      ? [
          tally(report.volumes.length, 'volume'),
          tally(report.pairs.length, 'pair'),
          tally(report.supports.length, 'support'),
          tally(count, 'conflict'),
          unknown + ' unknown',
        ].join(' · ')
      : 'No installed hardware, clearances or supports recorded.';
  return { conflicts, text };
}

export function showInstallationDetail(
  root: HTMLElement,
  report: InstalledReport | null,
  id: string,
  unit: 'mm' | 'in',
) {
  root.replaceChildren();
  if (!report || !id) return;
  const scale = unit === 'mm' ? 25.4 : 1;
  const format = (n: number, square = false) =>
    Number((n * (square ? scale * scale : scale)).toPrecision(7)) +
    ' ' +
    unit +
    (square ? '²' : '');
  function line(text: string) {
    const item = document.createElement('li');
    item.textContent = text;
    root.append(item);
  }
  const support = report.supports.find((s) => s.id === id);
  if (support) {
    const { planeGap, overlapArea, status, message } = support;
    const metrics =
      planeGap !== null && overlapArea !== null
        ? ' · Mating minus datum ' + format(planeGap) + ' · Overlap ' + format(overlapArea, true)
        : '';
    line(statuses[status] + metrics + ' — ' + message);
    return;
  }
  const volume = report.volumes.find((v) => v.id === id);
  if (!volume) return;
  const { bounds, interior } = volume;
  if (bounds)
    line(
      'Assembly bounds · ' +
        (['x', 'y', 'z'] as const)
          .map(
            (a) => a.toUpperCase() + ' ' + format(bounds.min[a]) + ' to ' + format(bounds.max[a]),
          )
          .join(' · '),
    );
  else if (volume.state === 'measured')
    line('Assembly bounds unknown. Measure the panel placement first.');
  line('Interior · ' + statuses[interior.status] + ' — ' + interior.message);
  const names = new Map(report.volumes.map((v) => [v.id, v.label]));
  for (const pair of report.pairs) {
    if (pair.firstId !== id && pair.secondId !== id) continue;
    const other = pair.firstId === id ? pair.secondId : pair.firstId;
    const { axisGap, separationAxis } = pair;
    const metric =
      axisGap !== null && separationAxis !== null
        ? ' · ' +
          separationAxis.toUpperCase() +
          ' gap ' +
          format(axisGap) +
          (axisGap === 0 ? ' (bounds touch)' : '')
        : '';
    line(statuses[pair.status] + ' · ' + names.get(other) + metric + ' — ' + pair.message);
  }
}
