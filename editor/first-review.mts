import { node, button } from './legend-elements.mjs';
import { download } from './downloads.mjs';
import {
  compatibility,
  compatibilityReport,
  guidance,
  comparisonId,
} from './first-compatibility.mjs';
import { showMeasures } from './ready-panels.mjs';

export function firstReview(revision: string, ...args: Parameters<typeof compatibility>) {
  const groups = compatibility(...args);
  const unit = args[2];
  const result = node('div');
  const print = button('Print review (HTML)', () => {
    download(
      compatibilityReport(groups, revision, unit),
      'text/html;charset=utf-8',
      'hardware-' + revision.slice(0, 12) + '-' + comparisonId(groups) + '.html',
    );
  });
  print.id = 'ready-fit-print';
  result.append(node('p', '', guidance + ' Review ' + comparisonId(groups)), print);
  if (!groups.length)
    result.append(
      node(
        'p',
        '',
        'No hardware positions in this cabinet. Choose controls or equipment in Cabinet.',
      ),
    );
  for (const g of groups) {
    const group = node('details');
    group.className = 'wr-fit-group';
    if (g.slot != null && g.panel?.startsWith('dock:')) group.id = 'ready-fit-C' + (g.slot + 1);
    group.append(node('summary', '', g.label + ' · ' + g.rows.length + ' parts'));
    for (const check of g.checks) group.append(node('p', '', check));
    for (const r of g.rows) {
      const row = node('details');
      row.className = 'wr-fit-part';
      row.append(node('summary', '', r.label + ' · ' + r.follow));
      for (const text of [
        'Plan · ' + r.plan,
        'Actual · ' + r.actual,
        ...(r.wires.length ? r.wires : ['No mapped contacts']),
      ]) {
        const line = node('p');
        showMeasures(line, text);
        row.append(line);
      }
      group.append(row);
    }
    result.append(group);
  }
  return result;
}
