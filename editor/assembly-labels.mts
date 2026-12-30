import type { ArtProject } from './art-model.mjs';
import { calibration, labelPlan, labelSheet, type LabelPair } from './assembly-labels-model.mjs';
import { download } from './downloads.mjs';
import { button, node } from './legend-elements.mjs';
import type { Unit } from './plan-document.mjs';

function preview(p: LabelPair) {
  const row = node('li', 'al-pair');
  row.dataset['kind'] = p.kind;
  const title = node('div', 'al-title');
  title.append(node('span', '', p.kind), node('strong', '', p.title));
  const ends = node('div', 'al-ends');
  for (const [side, location] of [
    ['A', p.a],
    ['B', p.b],
  ] as const) {
    const end = node('div');
    end.append(node('b', '', side), node('span', '', location));
    ends.append(end);
  }
  row.append(title, ends, node('span', '', p.detail));
  return row;
}

export function assemblyLabels(
  project: ArtProject,
  unit: Unit,
  root: HTMLElement,
  locate: (code: string) => void,
) {
  const plan = labelPlan(project, unit);
  const tools = node('div', 'al-tools'),
    label = node('label', '', 'Label set'),
    select = node('select'),
    count = node('span'),
    list = node('ul', 'al-list'),
    holds = node('details'),
    jump = node('div', 'al-jump');
  select.id = 'al-group';
  count.id = 'al-count';
  count.setAttribute('role', 'status');
  holds.id = 'al-holds';
  select.add(new Option('All parts and cables', ''));
  for (const g of plan.groups) select.add(new Option(g.name, g.id));
  label.append(select);
  const current = () => {
    const group = plan.groups.find((g) => g.id === select.value);
    if (!group) return plan;
    return {
      ...plan,
      name: plan.name + ' · ' + group.name,
      pairs: plan.pairs.filter((p) => p.group === group.id),
      holds: plan.holds.filter((h) => h.group === group.id || h.related?.includes(group.id)),
    };
  };
  const save = button(
    'Save print sheet',
    () => download(labelSheet(current()), 'text/html;charset=utf-8', 'assembly-labels.html'),
    'primary',
  );
  save.id = 'al-save';
  tools.append(label, save, jump);
  const hint = node('p', 'assembly-note');
  const content = node('div', 'al-content');
  content.append(
    node('h2', '', 'Wire labels'),
    tools,
    count,
    hint,
    holds,
    list,
    node(
      'p',
      'assembly-note',
      'Edit contacts and plug IDs in Wiring. Record cable ports and connector details in Electronics. Panel X and Y follow the front-view Wiring diagram.',
    ),
  );
  root.replaceChildren(content);
  function show() {
    const { pairs, holds: issues } = current();
    const group = plan.groups.find((g) => g.id === select.value);
    jump.replaceChildren();
    if (group) {
      const code = group.codes[0];
      if (code) jump.append(button('Inspect part ' + code, () => locate(code)));
    }
    count.textContent =
      pairs.length +
      (pairs.length === 1 ? ' pair · ' : ' pairs · ') +
      pairs.length * 2 +
      ' labels · ' +
      issues.length +
      ' unresolved';
    hint.textContent = pairs.length
      ? calibration
      : 'No matching labels. Add controls or connections and resolve their assignments first. Save the sheet for a printable checklist.';
    save.disabled = !pairs.length && !issues.length;
    holds.hidden = !issues.length;
    holds.open = !pairs.length;
    const checks = node('ul');
    checks.append(...issues.map((h) => node('li', '', h.message)));
    holds.replaceChildren(
      node('summary', '', 'Unresolved · no labels (' + issues.length + ')'),
      checks,
    );
    list.replaceChildren(...pairs.map(preview));
  }
  let lastPart = '';
  select.onchange = show;
  show();
  return {
    focusPart(code: string) {
      if (code === lastPart) return;
      lastPart = code;
      const matches = plan.groups.filter((g) => g.codes.includes(code));
      select.value = matches.length === 1 ? (matches[0]?.id ?? '') : '';
      show();
    },
  };
}
