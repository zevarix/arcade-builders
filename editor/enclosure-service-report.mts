import type { ServiceReport } from './enclosure-service.mjs';
import type { PairCheck } from './enclosure-installed.mjs';

const states = {
  conflict: 'Conflict',
  unknown: 'Unknown',
  'meets-modeled-condition': 'Meets measured condition',
  recorded: 'Recorded',
  'not-applicable': 'Not applicable',
};
const topics = {
  travel: 'Travel',
  hinge: 'Hinge leaves',
  latch: 'Latch',
  support: 'Closed support',
  release: 'Release access',
  service: 'Tool access',
  holdOpen: 'Hold open',
  pinch: 'Pinch review',
  cable: 'Cable',
};
type Key = keyof typeof topics;
function explain(key: Key, r: ServiceReport) {
  const { motion, cable } = r.plan;
  switch (key) {
    case 'travel':
      return motion?.kind === 'hinge'
        ? motion.stopDegrees === null
          ? 'Measure the opening stop.'
          : 'Requested ' + motion.openDegrees + '° · stop ' + motion.stopDegrees + '°.'
        : motion
          ? 'One straight lift or removal.'
          : 'Measure the path first.';
    case 'hinge':
      return 'Both hinge leaves need measured bounds.';
    case 'latch':
      return 'Check engagement and measure the latch and opposing keeper.';
    case 'support':
      return 'Select the load-bearing faces supporting the closed lid.';
    case 'release':
      return 'Compare release space against closed parts.';
    case 'service':
      return 'Compare tool space against open parts.';
    case 'holdOpen':
      return 'Review how the lid stays open.';
    case 'pinch':
      return 'Review closing and pinch points.';
    case 'cable': {
      if (cable.state !== 'connected') return 'Record the connection during travel.';
      const problems = [];
      if (cable.strainRelief === 'no') problems.push('No strain relief.');
      if (
        cable.availableSlack !== null &&
        cable.requiredSlack !== null &&
        cable.availableSlack < cable.requiredSlack
      )
        problems.push('Insufficient slack.');
      if (
        cable.minimumBend !== null &&
        cable.routedBend !== null &&
        cable.routedBend < cable.minimumBend
      )
        problems.push('Bend radius too small.');
      return problems.join(' ') || 'Check slack, bend radius and strain relief.';
    }
  }
}
export function createServiceReport(
  unit: 'in' | 'mm',
  inspect: (first: string, second: string, at: number, label: string) => void,
) {
  const id = 'enclosure-service-';
  const root = document.createElement('section');
  root.className = 'enclosure-stack';
  const title = document.createElement('h2');
  title.textContent = 'Lid checks';
  const overview = document.createElement('div');
  const checks = document.createElement('ul');
  checks.id = id + 'checks';
  checks.className = 'enclosure-checks';
  const pairs = document.createElement('div');
  pairs.id = id + 'pairs';
  const note = document.createElement('p');
  note.className = 'group-hint';
  note.textContent =
    'Each gap compares conservative bounds on the best separating axis. Review any negative gap or shortfall. Only measured items are checked. Case walls, layers and hardware need their own volumes. Verify the full path on a prototype.';
  root.append(title, overview, pairs, checks, note);
  let summary = '';
  function render(r: ServiceReport | null) {
    root.hidden = !r;
    summary = '';
    overview.replaceChildren();
    checks.replaceChildren();
    pairs.replaceChildren();
    if (!r) return;
    const names = new Map(r.plan.installation.volumes.map((v) => [v.id, v.label]));
    names.set('@panel', 'Panel');
    const lines: { text: string; status: PairCheck['status']; inspect: (() => void) | null }[] = [];
    const degrees = r.plan.motion?.kind === 'hinge' ? r.plan.motion.openDegrees : null;
    const value = (n: number) => Number(n.toPrecision(6));
    function add(stage: string, p: PairCheck, interval?: [number, number] | null) {
      const gap =
        p.axisGap === null
          ? ''
          : ' · ' +
            p.separationAxis?.toUpperCase() +
            ' gap ' +
            value(p.axisGap * (unit === 'mm' ? 25.4 : 1)) +
            ' ' +
            unit;
      const segment = interval
        ? ' · ' +
          interval
            .map((t) => (degrees === null ? value(100 * t) + '%' : value(degrees * t) + '°'))
            .join(' to ')
        : '';
      const label = names.get(p.firstId) + ' / ' + names.get(p.secondId);
      const jump =
        interval && p.status === 'conflict' && r?.paths[0]?.opened
          ? () => inspect(p.firstId, p.secondId, (interval[0] + interval[1]) / 2, label + segment)
          : null;
      lines.push({
        text: stage + ' · ' + states[p.status] + ' · ' + label + segment + gap,
        status: p.status,
        inspect: jump,
      });
    }
    for (const [key, label] of [
      ['closed', 'Closed'],
      ['sweep', 'In motion'],
      ['opened', 'Open'],
      ['release', 'Release'],
      ['service', 'Tool access'],
    ] as const) {
      const results = r[key];
      const conflicts = results.filter((p) => p.status === 'conflict').length;
      const unknown = results.filter((p) => p.status === 'unknown').length;
      const compared = results.filter((p) => p.status !== 'not-applicable').length;
      if (key === 'closed' || key === 'opened' || key === 'sweep') {
        const line = document.createElement('p');
        line.className = 'group-hint';
        line.id = id + key;
        line.textContent =
          label +
          ' · ' +
          (compared
            ? conflicts +
              ' conflict' +
              (conflicts === 1 ? '' : 's') +
              ' · ' +
              unknown +
              ' unknown · ' +
              compared +
              ' checked'
            : 'Unknown · no applicable pairs');
        overview.append(line);
        if (conflicts) line.classList.add('lid-conflict');
      }
      for (const p of results) add(label, p, 'interval' in p ? p.interval : null);
    }
    const conflicts = lines.filter((line) => line.status === 'conflict');
    const warnings = Object.values(r.checks).filter((v) => v === 'conflict').length;
    const count = conflicts.length + warnings;
    summary =
      count +
      (count === 1 ? ' conflict · ' : ' conflicts · ') +
      (lines.filter((line) => line.status === 'unknown').length +
        Object.values(r.checks).filter((v) => v === 'unknown').length) +
      ' unknown. Review Lid checks.';
    lines.sort((a, b) => Number(b.status === 'conflict') - Number(a.status === 'conflict'));
    const pageSize = 6;
    const list = document.createElement('ul');
    list.className = 'enclosure-checks';
    pairs.append(list);
    function show(start: number) {
      list.replaceChildren();
      for (const line of lines.slice(start, start + pageSize)) {
        const li = document.createElement('li');
        li.textContent = line.text;
        if (line.status === 'conflict') li.className = 'lid-conflict';
        if (line.inspect) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = 'Inspect motion';
          b.addEventListener('click', line.inspect);
          li.append(' ', b);
        }
        list.append(li);
      }
    }
    show(0);
    if (lines.length > pageSize) {
      const label = document.createElement('label');
      label.className = 'layout-field';
      const select = document.createElement('select');
      for (let i = 0; i < lines.length; i += pageSize)
        select.add(
          new Option(
            i + 1 + '–' + Math.min(i + pageSize, lines.length) + ' of ' + lines.length,
            String(i),
          ),
        );
      select.addEventListener('change', () => show(Number(select.value)));
      label.append('Comparisons · conflicts first', select);
      pairs.prepend(label);
    }
    const describe = (key: Key) => {
      const status = r.checks[key];
      const li = document.createElement('li');
      li.textContent =
        topics[key] +
        ' · ' +
        states[status] +
        (status === 'unknown' || status === 'conflict' || key === 'travel'
          ? ' — ' + explain(key, r)
          : '');
      if (status === 'conflict') li.className = 'lid-conflict';
      checks.append(li);
    };
    for (const key of [
      'travel',
      'hinge',
      'latch',
      'support',
      'release',
      'service',
      'holdOpen',
      'pinch',
      'cable',
    ] as const)
      describe(key);
  }
  return { root, render, summary: () => summary };
}
