import type { ArtProject } from './art-model.mjs';
import { traceFigure } from './assembly-trace-figure.mjs';
import { leadName, pinName, type TraceLead } from './assembly-trace-model.mjs';
import {
  boundaries,
  connection,
  firmwareAction,
  firmwareSteps,
  guideReview,
  guideHtml,
  markLead,
  progress,
} from './controller-project.mjs';
import { download } from './downloads.mjs';
import { button, node } from './legend-elements.mjs';
import type { Unit } from './plan-document.mjs';
import type { Wiring } from './wire-model.mjs';

function picker(id: string, label: string) {
  const wrap = node('label', '', label),
    select = node('select');
  select.id = 'cs-' + id;
  wrap.append(select);
  return { wrap, select };
}
function firmware(leads: TraceLead[]) {
  const steps = node('ol', 'cs-steps'),
    list = node('div', 'cs-maps');
  for (const step of firmwareSteps) steps.append(node('li', '', step));
  const seen = new Set<string>();
  const boards = node('div', 'cs-board');
  for (const l of leads) {
    const b = l.board;
    if (b && !seen.has(b.id)) {
      seen.add(b.id);
      boards.append(
        node('strong', '', [b.name, b.revision, b.firmware].filter(Boolean).join(' · ')),
        node('p', '', b.order || 'Check terminal order.'),
        node('p', '', b.source || 'Source unknown'),
      );
    }
    const row = node('article');
    row.append(
      node('strong', '', leadName(l) + ' · ' + l.target.kind),
      node('span', '', [l.link?.tag, b?.name, pinName(l)].filter(Boolean).join(' · ')),
      node('span', '', l.pico ? 'Default · ' + l.pin?.label : 'No Pico default'),
      node('span', '', [l.link?.action, firmwareAction(l)].filter(Boolean).join(' → ')),
    );
    if (l.issues.length) row.append(node('small', '', l.issues.join(' ')));
    list.append(row);
  }
  return [steps, boards, list];
}
export function controllerGuide(
  project: ArtProject,
  unit: Unit,
  root: HTMLElement,
  save: (w: Wiring) => void,
  cursor: { contact: string },
  mode: 'install' | 'firmware',
  auto: () => void,
) {
  const { groups, holds } = guideReview(project);
  const removed = node('details', 'cs-note');
  if (holds.length) {
    removed.append(
      node(
        'summary',
        '',
        holds.length +
          ' disconnected lead' +
          (holds.length === 1 ? '' : 's') +
          ' · Review in Wiring',
      ),
    );
    for (const message of holds) removed.append(node('p', '', message));
  } else removed.hidden = true;
  const selected = groups.find((g) => g.targets.some((t) => t.id === cursor.contact)) ?? groups[0];
  if (!selected) {
    root.replaceChildren(removed, node('p', '', 'Add controls in the editor to begin.'));
    return;
  }
  const toolbar = node('div', 'cs-tools'),
    panel = picker('group', 'Controller'),
    view = node('div');
  for (const g of groups) panel.select.add(new Option(g.name, g.id, false, g === selected));
  const print = button('Save checklist', () =>
    download(
      guideHtml(groups, unit, holds),
      'text/html;charset=utf-8',
      'controller-checklist.html',
    ),
  );
  toolbar.append(panel.wrap, print);
  panel.select.onchange = render;
  root.replaceChildren(removed, toolbar, view);
  function render() {
    const group = groups.find((g) => g.id === panel.select.value);
    if (!group) return;
    const leads = group.leads;
    const current = group.targets.find((t) => t.id === cursor.contact);
    const index = current ? leads.findIndex((l) => l.target === current) : 0;
    const lead = leads[index];
    if (lead) cursor.contact = lead.target.id;
    const shortcut = node('div', 'cs-tools');
    if (leads.some((l) => !l.link))
      shortcut.append(
        node('span', '', 'Unassigned contacts · review Wiring or use'),
        button('Auto-wire', auto),
      );
    if (mode === 'firmware') {
      view.replaceChildren(node('h2', '', 'Firmware worksheet'), shortcut, ...firmware(leads));
      return;
    }
    const states = leads.map((l) => progress(group, l));
    const progressText =
      states.filter((s) => s === 'Recorded').length + ' of ' + leads.length + ' recorded';
    const title = node('h2', '', 'Guided wiring · ' + progressText),
      tools = node('div', 'cs-tools'),
      contact = picker('contact', 'Contact');
    const select = (l: TraceLead | undefined, focus: string) => {
      if (!l) return;
      cursor.contact = l.target.id;
      const key = document.activeElement?.getAttribute('data-trace-key');
      render();
      const target = key
        ? Array.from(root.querySelectorAll<HTMLElement | SVGElement>('[data-trace-key]')).find(
            (e) => e.dataset['traceKey'] === key,
          )
        : undefined;
      (
        target ??
        root.querySelector<HTMLButtonElement>('#' + focus + ':not(:disabled)') ??
        root.querySelector<HTMLSelectElement>('#cs-contact')
      )?.focus({ preventScroll: true });
    };
    for (const [i, l] of leads.entries())
      contact.select.add(
        new Option(
          i + 1 + ' · ' + leadName(l) + ' · ' + l.target.kind + ' · ' + states[i],
          l.target.id,
          false,
          lead === l,
        ),
      );
    contact.select.onchange = () => select(leads[contact.select.selectedIndex], 'cs-contact');
    tools.append(contact.wrap);
    if (!lead) {
      // Optional targets without a wire have no checklist entry.
      const choose = new Option('Choose a contact', '', false, true);
      choose.disabled = true;
      contact.select.add(choose);
      const name = current ? current.name + ' · ' + current.label : 'Contact';
      view.replaceChildren(
        title,
        tools,
        node(
          'p',
          'cs-note',
          name + ' is unassigned. Add the wire in Wiring or choose another contact.',
        ),
        shortcut,
      );
      return;
    }
    for (const delta of [-1, 1]) {
      const btn = button(delta < 0 ? 'Previous' : 'Next', () =>
        select(leads[index + delta], btn.id),
      );
      btn.id = delta < 0 ? 'cs-prev' : 'cs-next';
      btn.disabled = !leads[index + delta];
      tools.append(btn);
    }
    const status = states[index];
    const toggle = button(
      status === 'Recorded'
        ? 'Clear record'
        : status === 'Recheck'
          ? 'Clear old record'
          : 'Mark installed',
      () => {
        if (!project.wiring) return;
        save(markLead(project.wiring, group, lead, !lead.link?.installed));
        document.getElementById('cs-mark')?.focus({ preventScroll: true });
      },
    );
    toggle.id = 'cs-mark';
    toggle.disabled = status === 'On hold';
    const card = node('div', 'cs-info'),
      details = node('div');
    details.setAttribute('role', 'status');
    details.append(
      node(
        'strong',
        '',
        [
          status,
          leadName(lead),
          lead.target.kind,
          lead.link?.action,
          lead.board?.name,
          pinName(lead),
        ]
          .filter(Boolean)
          .join(' · '),
      ),
      node('p', '', connection(lead, unit)),
    );
    if (lead.issues.length) details.append(node('p', '', lead.issues.join(' ')));
    card.append(details, toggle);
    const graph = node(
        'div',
        'tr-studio cs-trace' + (lead.target.kind === 'ground' ? ' tr-return' : ''),
      ),
      figure = node('div', 'tr-main tr-sheets');
    figure.append(traceFigure(group, lead, 0, unit, (l) => select(l, 'cs-contact')));
    const detail = figure.querySelector<HTMLDetailsElement>('.tr-pins');
    if (detail && view.querySelector('.tr-pins[open]')) detail.open = true;
    graph.append(figure);
    view.replaceChildren(title, tools, card, shortcut, graph, node('p', 'cs-note', boundaries));
  }
  render();
}
