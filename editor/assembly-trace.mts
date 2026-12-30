import type { Cabinet } from './cabinet-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { button, node } from './legend-elements.mjs';
import type { Wiring } from './wire-model.mjs';
import {
  assemblyTraces,
  leadName,
  pinName,
  type TraceLead,
  type TraceGroup,
} from './assembly-trace-model.mjs';
import { traceFigure } from './assembly-trace-figure.mjs';

function title(group: TraceGroup) {
  return group.name.replace(/^(Dock|Cabinet · Player deck) · /, '');
}
function toggle(text: string, active: boolean, click: () => void, key: string) {
  const b = button(text, click);
  b.setAttribute('aria-pressed', String(active));
  b.dataset['traceKey'] = key;
  return b;
}

function peer(group: TraceGroup, lead: TraceLead) {
  const t = lead.target;
  // Compare by contact, never by a wire ID or a board borrowed from another panel.
  return (
    group.leads.find(
      (l) => l.target.kind === t.kind && l.target.part === t.part && l.target.label === t.label,
    ) ?? group.leads.find((l) => l.target.kind === t.kind && leadName(l) === leadName(lead))
  );
}
function resultList(
  group: TraceGroup,
  lead: TraceLead,
  groups: TraceGroup[],
  query: string,
  choose: (g: TraceGroup, l: TraceLead) => void,
) {
  const items: HTMLButtonElement[] = [];
  for (const g of groups)
    for (const l of g.leads) {
      const { target, link, pin } = l;
      const match = [
        title(g),
        leadName(l),
        link?.plug,
        link?.tag,
        link?.action,
        pinName(l),
        pin?.label,
        l.board?.name,
        target.kind === 'ground' ? 'ground return' : target.kind,
      ]
        .join(' ')
        .toLowerCase();
      if (query ? !match.includes(query) : target.kind !== lead.target.kind) continue;
      const b = toggle(
        '',
        l === lead && g === group,
        () => choose(g, l),
        'lead-' + (link?.id ?? target.id),
      );
      const main = node('span');
      main.append(
        node('b', '', leadName(l)),
        node(
          'small',
          '',
          [link?.plug ?? title(g), link?.tag, target.kind].filter(Boolean).join(' · '),
        ),
      );
      b.append(main, node('span', 'tr-terminal-name', pinName(l).replace(/^Pin /, '')));
      if (link) b.dataset['lead'] = link.id;
      items.push(b);
    }
  return items;
}
function readout(
  group: TraceGroup,
  lead: TraceLead,
  unit: Unit,
  locate: (code: string) => void,
  select: (l: TraceLead) => void,
) {
  const { link, board, pin, target, chain } = lead;
  const info = node('div', 'tr-summary');
  const fact = node('div', 'tr-fact'),
    main = node('div');
  const heading = node(
    'strong',
    '',
    [link?.plug.trim() ? link.plug : title(group), leadName(lead)].join(' · '),
  );
  heading.append(node('span', 'tr-value', ' → ' + pinName(lead)));
  const facts = [
    link?.tag,
    link?.action,
    pin?.label,
    board?.firmware,
    link?.length === null ? 'Length unknown' : '',
  ].filter(Boolean);
  main.append(heading, node('small', '', facts.join(' / ')));
  const locateButtons = node('div', 'tr-actions');
  if (group.panelCode)
    locateButtons.append(
      button(group.panel.id.startsWith('parts:') ? 'Part in 3D' : 'Panel in 3D', () =>
        locate(group.panelCode),
      ),
    );
  if (group.caseCode) locateButtons.append(button('Case in 3D', () => locate(group.caseCode)));
  fact.append(main, locateButtons);
  info.append(fact);
  if (target.kind === 'ground' && chain.length) {
    const path = node('div', 'tr-chain');
    path.setAttribute('role', 'group');
    path.ariaLabel = 'Return to ground';
    for (const hop of chain) {
      const next = group.leads.find((l) => l.link === hop);
      if (next)
        path.append(
          toggle(leadName(next), next === lead, () => select(next), 'hop-' + hop.id),
          ' → ',
        );
    }
    path.append(pinName(lead));
    info.append(path);
  }
  for (const issue of lead.issues) info.append(node('p', 'tr-warning', issue));
  if (
    link &&
    (!link.auto ||
      link.route.length ||
      link.length !== null ||
      link.slack !== null ||
      link.estimate)
  ) {
    const m = measurements(unit);
    info.append(
      node(
        'p',
        'tr-route',
        [
          link.plug ? 'Plug ' + link.plug : 'Plug unknown',
          'Length ' + m.length(link.length),
          'Slack ' + m.length(link.slack),
          link.route.length ? link.route.length + ' recorded bend(s)' : 'No recorded bends',
          link.estimate ? 'Estimate only' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      ),
    );
  }
  return info;
}
const kindLabels = {
  signal: 'Signals',
  ground: 'Ground chain',
  lighting: 'Lighting',
  power: 'Power',
  external: 'External',
};
export function assemblyTrace(
  c: Cabinet,
  unit: Unit,
  root: HTMLElement,
  locate: (code: string) => void,
  wiring?: Wiring,
  onSelect?: (group: TraceGroup, lead: TraceLead) => void,
) {
  const { groups, preview, holds } = assemblyTraces(c, wiring);
  const studio = node('div', 'tr-studio');
  root.append(studio);
  const first = groups[0];
  const initial = first?.leads[0];
  if (!first || !initial) {
    studio.append(
      node(
        'p',
        '',
        'No controller contacts in this cabinet. Add a player deck, mounted controller or switch in Cabinet.',
      ),
    );
    for (const hold of holds) studio.append(node('p', 'tr-warning', hold));
    return { focusPart: () => undefined };
  }
  let group: TraceGroup = first,
    lead: TraceLead = initial,
    both = false;
  const pair = groups.filter(
    (g) => g.panel.id.startsWith('dock:') || g.panel.id.startsWith('players:'),
  );
  const list = node('div', 'tr-list'),
    search = node('input'),
    rows = node('div', 'tr-rows'),
    count = node('span');
  search.type = 'search';
  search.ariaLabel = 'Find a wire or pin';
  search.placeholder = 'Find a wire or pin…';
  search.oninput = () => drawList();
  list.append(count, search, rows);
  const main = node('div', 'tr-main'),
    tools = node('div', 'tr-tools'),
    sheets = node('div', 'tr-sheets'),
    summary = node('div');
  const track = node('div', 'tr-track'),
    range = node('input'),
    index = node('span');
  range.type = 'range';
  range.min = '1';
  range.step = '1';
  range.ariaLabel = 'Trace wire';
  range.oninput = () => move(range.valueAsNumber - 1);
  const prev = button('←', () => move(range.valueAsNumber - 2));
  const next = button('→', () => move(range.valueAsNumber));
  prev.ariaLabel = 'Previous wire';
  next.ariaLabel = 'Next wire';
  track.append(node('span', '', 'Trace wire'), prev, range, next, index);
  const hint = node('p', 'tr-hint');
  const source = preview
    ? 'Auto-wire preview · unsaved'
    : groups.some((g) => g.leads.some((l) => l.link))
      ? 'Current project wiring'
      : 'Unassigned contacts';
  hint.append(
    'Lines show connectivity only. Verify the board, plug and physical routing before wiring.',
  );
  const directions = node('div', 'tr-directions');
  main.append(tools, sheets, track, directions, summary, hint);
  if (holds.length) {
    const checks = node('details'),
      ul = node('ul');
    ul.append(...holds.map((h) => node('li', '', h)));
    checks.append(
      node(
        'summary',
        '',
        'Review ' + holds.length + ' wiring hold' + (holds.length === 1 ? '' : 's'),
      ),
      ul,
    );
    main.append(checks);
  }
  studio.append(main, list);
  function select(g: TraceGroup, l: TraceLead, keepQuery = false) {
    if (!keepQuery) search.value = '';
    group = g;
    lead = l;
    onSelect?.(group, lead);
    draw();
  }
  function setGroup(g: TraceGroup) {
    const next =
      peer(g, lead) ?? g.leads.find((l) => l.target.kind === lead.target.kind) ?? g.leads[0];
    if (next) select(g, next);
  }
  function shown() {
    return both ? pair : [group];
  }
  function bank() {
    return group.leads.filter((l) => l.target.kind === lead.target.kind);
  }
  function move(i: number) {
    const l = bank()[i];
    if (l) select(group, l);
  }
  function drawList() {
    const q = search.value.trim().toLowerCase();
    const items = resultList(group, lead, shown(), q, (g, l) => select(g, l, true));
    count.textContent =
      (q ? 'Search results' : kindLabels[lead.target.kind]) + ' · ' + items.length;
    rows.replaceChildren(...items);
    if (!items.length) rows.append(node('p', '', 'No matching connections.'));
    const hit = rows.querySelector('button[aria-pressed=true]');
    if (hit && rows.scrollHeight > rows.clientHeight) {
      const box = rows.getBoundingClientRect(),
        r = hit.getBoundingClientRect();
      if (r.top < box.top) rows.scrollTop += r.top - box.top - 4;
      else if (r.bottom > box.bottom) rows.scrollTop += r.bottom - box.bottom + 4;
    }
  }
  function drawTools() {
    const panels = node('div', 'tr-actions'),
      kinds = node('div', 'tr-actions');

    if (groups.length > 3) {
      const picker = node('select');
      picker.dataset['traceKey'] = 'picker';
      picker.ariaLabel = 'Wiring panel';
      for (const g of groups) picker.add(new Option(g.name, g.id, false, g === group));
      picker.onchange = () => {
        both = false;
        const g = groups.find((v) => v.id === picker.value);
        if (g) setGroup(g);
      };
      panels.append(picker);
    } else
      for (const g of groups)
        panels.append(
          toggle(
            title(g),
            !both && g === group,
            () => {
              both = false;
              setGroup(g);
            },
            'group-' + g.id,
          ),
        );
    if (pair.length === 2 && pair.includes(group))
      panels.append(
        toggle(
          'Both',
          both,
          () => {
            if (both) {
              both = false;
              draw();
            } else {
              both = true;
              select(group, lead);
            }
          },
          'both',
        ),
      );
    for (const kind of new Set(group.leads.map((l) => l.target.kind))) {
      const leads = group.leads.filter((l) => l.target.kind === kind);
      kinds.append(
        toggle(
          kindLabels[kind],
          lead.target.kind === kind,
          () => {
            const l = leads.find((v) => v.target.part === lead.target.part) ?? leads[0];
            if (l) select(group, l);
          },
          'kind-' + kind,
        ),
      );
    }
    tools.replaceChildren(panels, node('strong', 'tr-source', source), kinds);
  }
  function draw() {
    const active = document.activeElement;
    const key = active && studio.contains(active) ? active.getAttribute('data-trace-key') : null;
    studio.classList.toggle('tr-return', lead.target.kind === 'ground');
    drawTools();
    const opened = new Set(
      [...sheets.querySelectorAll<HTMLDetailsElement>('.tr-pins[open]')].map(
        (e) => e.dataset['group'],
      ),
    );
    sheets.replaceChildren();
    for (const g of shown()) {
      const l = g === group ? lead : peer(g, lead);
      if (!l) {
        sheets.append(node('p', '', title(g) + ' · No matching contact'));
        continue;
      }
      const fig = traceFigure(g, l, groups.indexOf(g), unit, (k) => select(g, k));
      const detail = fig.querySelector<HTMLDetailsElement>('.tr-pins');
      if (detail && opened.has(g.id)) detail.open = true;
      if (both) {
        const inspect = node('div', 'tr-inspect', l.link?.tag ?? 'Unassigned');
        inspect.append(
          toggle('Inspect ' + title(g), g === group, () => select(g, l), 'inspect-' + g.id),
        );
        fig.append(inspect);
      }
      sheets.append(fig);
    }
    const values = bank(),
      i = values.indexOf(lead);
    range.max = String(values.length);
    range.value = String(i + 1);
    range.setAttribute('aria-valuetext', [title(group), leadName(lead), pinName(lead)].join(' · '));
    index.textContent = i + 1 + ' / ' + values.length;
    prev.disabled = i <= 0;
    next.disabled = i === values.length - 1;
    directions.replaceChildren();
    for (const item of values.filter((l) =>
      ['Up', 'Down', 'Right', 'Left'].includes(l.target.label),
    )) {
      directions.append(
        toggle(
          leadName(item),
          lead === item,
          () => select(group, item),
          'direction-' + item.target.id,
        ),
      );
    }
    summary.replaceChildren(readout(group, lead, unit, locate, (l) => select(group, l)));
    drawList();
    if (key) {
      const focus =
        Array.from(studio.querySelectorAll<HTMLElement | SVGElement>('[data-trace-key]')).find(
          (e) => e.dataset['traceKey'] === key,
        ) ?? range;
      const details = focus.closest('details');
      if (details) details.open = true;
      focus.focus({ preventScroll: true });
    } else if ((active === prev && prev.disabled) || (active === next && next.disabled))
      range.focus({ preventScroll: true });
  }
  draw();
  return {
    focusPart(code: string, contact?: string) {
      const matches = groups.filter(
        (g) => g.controlCodes.has(code) || g.caseCode === code || g.panelCode === code,
      );
      const g = matches.find((m) => m.targets.some((t) => t.id === contact)) ?? matches[0];
      if (!g || !code) return;
      both = false;
      const control = g.controlCodes.get(code);
      const specific =
        g.leads.find((l) => l.target.id === contact && (!control || l.target.part === control)) ??
        (control ? g.leads.find((l) => l.target.part === control) : undefined);
      if (specific) select(g, specific);
      else if (g.panelCode === group.panelCode && g.panelCode === code) select(group, lead);
      else setGroup(g);
    },
  };
}
