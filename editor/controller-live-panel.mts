import { traceFigure } from './assembly-trace-figure.mjs';
import { leadName, pinName, type TraceGroup, type TraceLead } from './assembly-trace-model.mjs';
import { button, node } from './legend-elements.mjs';
import {
  diagonalSteps,
  type Contact,
  type LiveSession,
  type Player,
} from './controller-live-model.mjs';
import type { Unit } from './plan-document.mjs';

export function signalGroups(groups: TraceGroup[]) {
  // One prompt per physical contact, even if imported wiring assigns it twice.
  return groups
    .map((g) => {
      const seen = new Set<string>();
      return {
        ...g,
        leads: g.leads.filter((l) => {
          if (l.target.kind !== 'signal' || l.target.label === 'Interface' || seen.has(l.target.id))
            return false;
          seen.add(l.target.id);
          return true;
        }),
      };
    })
    .filter((g) => g.leads.length);
}

const hint = (lead: TraceLead) =>
  [lead.link?.tag, lead.link?.action, pinName(lead), lead.link?.plug].filter(Boolean).join(' · ');

interface PanelOptions {
  group: TraceGroup;
  number: number;
  player: Player;
  session: LiveSession;
  unit: Unit;
  run: (mode: 'pair' | 'learn' | 'check', steps: Contact[][]) => void;
  refresh: () => void;
}

export function livePanel({ group, number, player, session, unit, run, refresh }: PanelOptions) {
  const contacts = group.leads.map((lead) => ({
    id: lead.target.id,
    label: leadName(lead),
    direction: lead.target.label,
    player: number,
  }));
  let selected = contacts[0];
  const box = node('section', 'cl-player');
  const title = 'P' + (number + 1);
  box.setAttribute('aria-label', title + ' · ' + group.name);
  const name = node('strong', '', title + ' · ' + group.name);
  const device = node('span', 'cl-device');
  const head = node('div', 'cl-head');
  head.append(name, device);
  const pair = button(
    'Pair ' + title,
    () => run('pair', [[{ id: '', label: 'pairing button', player: number }]]),
    'cl-pair',
  );
  const skip = node('input');
  skip.type = 'checkbox';
  const filter = node('label', 'cl-filter');
  filter.append(skip, 'Skip unassigned');
  skip.onchange = refresh;
  const eligible = (_: Contact, i: number) => !skip.checked || !!group.leads[i]?.link;
  const learn = button('Learn panel', () =>
    run(
      'learn',
      contacts.filter(eligible).map((c) => [c]),
    ),
  );
  const test = button('Check learned', () =>
    run(
      'check',
      contacts.filter((c, i) => eligible(c, i) && session.input(c)).map((c) => [c]),
    ),
  );
  const diagonal = button('8-way diagonals', () => run('check', diagonals()));
  function diagonals() {
    return [...new Set(group.leads.map((l) => l.target.part))].flatMap((id) =>
      diagonalSteps(
        contacts.filter((c, i) => group.leads[i]?.target.part === id && eligible(c, i)),
      ),
    );
  }
  const tools = node('div', 'cl-actions');
  tools.append(pair, learn, test);
  if (diagonals().length) tools.append(diagonal);
  if (group.leads.some((l) => !l.link)) tools.append(filter);
  const progress = node('span', 'cl-progress');
  const sheet = node('div', 'tr-sheets');
  const route = node('div', 'cl-route');
  const plan = node('strong');
  const issues = node('span', 'cl-issues');
  const inspect = node('span');
  route.append(plan, issues, inspect);
  const learnOne = button('Learn selected', () => selected && run('learn', [[selected]]));
  const testOne = button('Check selected', () => selected && run('check', [[selected]]));
  const actions = node('div', 'cl-actions');
  actions.append(learnOne, testOne);
  const chord = node('div', 'cl-actions');
  const partner = node('select');
  partner.setAttribute('aria-label', title + ' second control for combination');
  partner.append(new Option('Combine selected with…', ''));
  for (const c of contacts) partner.append(new Option(c.label, c.id));
  partner.onchange = refresh;
  const combine = button('Check combination', () => {
    const other = contacts.find((c) => c.id === partner.value);
    if (selected && other && selected !== other) run('check', [[selected, other]]);
  });
  chord.append(partner, combine);
  const manualNotes = new Map<string, string>();
  const manual = node('label', 'cl-manual', 'Host utility');
  const result = node('select');
  result.setAttribute('aria-label', title + ' manual observation');
  for (const choice of [
    'Unknown',
    'Manual · press and release',
    'Manual · no response',
    'Manual · stuck',
    'Manual · wrong input',
  ]) {
    result.append(node('option', '', choice));
  }
  result.onchange = () => {
    if (selected) {
      if (result.selectedIndex === 0) manualNotes.delete(selected.id);
      else manualNotes.set(selected.id, result.value);
      refresh();
    }
  };
  manual.append(result);
  const grid = node('div', 'cl-grid');
  const tiles = contacts.map((c) => {
    const tile = button(
      '',
      () => {
        selected = c;
        refresh();
      },
      'cl-contact',
    );
    const code = node('span');
    const state = node('span');
    tile.append(node('strong', '', c.label), code, state);
    grid.append(tile);
    return { c, tile, code, state };
  });
  box.append(head, tools, progress, sheet, route, actions, chord, manual, grid);
  let visible: TraceLead | undefined;
  const index = number + 40;
  function renderSheet(lead: TraceLead, down: Contact[]) {
    if (lead !== visible) {
      const focus = sheet.contains(document.activeElement)
        ? document.activeElement?.getAttribute('data-trace-key')
        : undefined;
      const opened = sheet.querySelector('details')?.open;
      const figure = traceFigure(group, lead, index, unit, (l) => {
        selected = contacts.find((c) => c.id === l.target.id);
        refresh();
      });
      sheet.replaceChildren(figure);
      const details = figure.querySelector('details');
      if (opened && details) details.open = true;
      if (focus)
        [...figure.querySelectorAll<SVGElement | HTMLElement>('[data-trace-key]')]
          .find((el) => el.dataset['traceKey'] === focus)
          ?.focus({ preventScroll: true });
      visible = lead;
    }
    sheet.classList.toggle('cl-sensing', !!down.length);
    const keys = new Set(
      down.flatMap((c) =>
        ['control', 'dir', 'pin', 'terminal'].map((kind) => kind + '-' + index + '-' + c.id),
      ),
    );
    for (const el of sheet.querySelectorAll('[data-trace-key]')) {
      el.classList.toggle('cl-down', keys.has(el.getAttribute('data-trace-key') ?? ''));
    }
  }
  function update(live: boolean, isManual: boolean) {
    const pad = session.pad(number);
    const busy = !!session.task;
    const down = contacts.filter((c) => session.active(c));
    const prompt = session.step.find((c) => c.player === number && c.id);
    if (prompt) selected = contacts.find((c) => c.id === prompt.id) ?? selected;
    const current = down[0] ?? selected;
    const lead = group.leads.find((l) => l.target.id === current?.id);
    const learned = contacts.filter((c) => session.input(c));
    const released = contacts.filter((c) => player.results.get(c.id) === 'Released');
    const skipped = contacts.filter((_, i) => !group.leads[i]?.link).length;
    progress.textContent = isManual
      ? manualNotes.size + ' / ' + contacts.length + ' manual observations'
      : learned.length +
        ' / ' +
        contacts.length +
        ' learned · ' +
        released.length +
        ' rechecked' +
        (skipped ? ' · ' + skipped + ' unassigned' : '');
    device.textContent = pad
      ? 'Pad ' + (pad.index + 1) + ' · ' + (pad.active.join(' + ') || 'Neutral')
      : isManual
        ? 'Manual'
        : 'Unpaired';
    device.classList.toggle('cl-active', !!pad?.active.length);
    tools.hidden = actions.hidden = !live;
    chord.hidden = !live || learned.length < 2;
    partner.disabled = busy;
    for (const option of partner.options) {
      option.disabled =
        !!option.value && !learned.some((c) => c.id === option.value && c !== selected);
    }
    if (partner.selectedOptions[0]?.disabled) partner.value = '';
    combine.disabled = busy || !selected || !session.input(selected) || !partner.value;
    manual.hidden = !isManual;
    result.value = manualNotes.get(selected?.id ?? '') ?? 'Unknown';
    pair.textContent = (pad ? 'Re-pair ' : 'Pair ') + title;
    pair.disabled = busy;
    skip.disabled = busy;
    learn.disabled = busy || !pad || !contacts.some(eligible);
    test.disabled = busy || !pad || !contacts.some((c, i) => eligible(c, i) && session.input(c));
    diagonal.disabled = busy || !pad || !diagonals().length;
    learnOne.disabled = busy || !pad;
    testOne.disabled = busy || !pad || !selected || !session.input(selected);
    if (lead && current) {
      renderSheet(lead, down);
      plan.textContent =
        (down.length ? 'Active · ' : 'Selected · ') + current.label + ' · ' + hint(lead);
      issues.textContent = lead.link
        ? lead.issues.join(' ')
        : 'No planned route. Check the physical wiring separately.';
      const unknown =
        pad?.active.filter((name) => !learned.some((c) => session.input(c) === name)) ?? [];
      inspect.textContent = [
        ...down.slice(1).map((c) => {
          const other = group.leads.find((l) => l.target.id === c.id);
          return (
            'Also held · ' +
            c.label +
            (other ? ' · ' + hint(other) + ' ' + other.issues.join(' ') : '')
          );
        }),
        unknown.length ? 'Unlearned · ' + unknown.join(' + ') : '',
      ]
        .filter(Boolean)
        .join(' / ');
    }
    for (const { tile, c, code, state } of tiles) {
      const held = down.includes(c);
      tile.setAttribute('aria-pressed', String(c === selected));
      tile.classList.toggle('cl-down', held);
      code.textContent = isManual
        ? (manualNotes.get(c.id) ?? 'Unknown')
        : (session.input(c) ?? 'Unknown');
      state.textContent = isManual ? '' : held ? 'Held' : (player.results.get(c.id) ?? '');
    }
  }
  return { box, update, selection: () => selected };
}
