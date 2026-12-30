import type { HistoryToolbar } from './desktop.mjs';
import {
  studioIcons,
  button,
  choiceField,
  element,
  glyph,
  inspectorTabs,
  announce,
} from './desktop-dom.mjs';
import { command, historyCommands, type Command } from './desktop-menu.mjs';
import { loadStyles, errorMessage } from './dom.mjs';
import { download } from './downloads.mjs';
import { node, group } from './art-layers.mjs';
import type { ArtState } from './art-state.mjs';
import { costItems, costRevision } from './cost-items.mjs';
import {
  estimate,
  emptyBudget,
  removeLine,
  resetLine,
  updateLine,
  type Budget,
  type CostLine,
  type Estimate,
  type Scope,
} from './cost-model.mjs';
import { costCsv, costHtml } from './cost-output.mjs';
import { kitsDialog, kitDetails } from './kit-fields.mjs';
import { costsDialog, itemDialog } from './cost-fields.mjs';
import {
  categoryDetails,
  chargeDetails,
  control,
  filters,
  itemList,
  lineDetails,
  matches,
  overview,
  type Filter,
} from './cost-view.mjs';

export interface Host {
  history: HistoryToolbar;
  projectPanel: (host: HTMLElement) => void;
  purchases: (id: string) => void;
  refresh: () => void;
  save: () => void;
  open: () => void;
  zip: Command;
  question: (title: string, detail: string, label: string, apply: () => void) => void;
  message: (s: string, problem?: boolean) => void;
}
const tabs = ['Item', 'Costs', 'Totals', 'Project'] as const;
type Tab = (typeof tabs)[number];
interface Snapshot {
  budget: Budget | undefined;
  selected: string;
}
function scope(b: Budget, state: ArtState): Scope {
  return state.project.cabinet ? b.scope : 'controller';
}
function calculate(b: Budget, state: ArtState) {
  return estimate(b, costItems(state.project, scope(b, state)), costRevision(state.project));
}

export async function installBudget(h: Host) {
  await loadStyles('./budget.css');
  const desk = element('desk'),
    stage = node('section'),
    nav = node('div', '', 'studio-tabs'),
    panels = node('div');
  stage.id = 'cost-stage';
  stage.ariaLabel = 'Build budget';
  nav.id = 'cost-tabs';
  nav.role = 'tablist';
  nav.ariaLabel = 'Budget inspector';
  panels.id = 'cost-panels';
  element('art-scene').insertBefore(stage, element('art-message'));
  element('art-inspector').append(nav, panels);
  const toolbar = element('art-toolbar'),
    history = node('div'),
    tools = node('div');
  history.id = 'cost-history';
  tools.id = 'cost-tools';
  toolbar.insertBefore(history, element('art-save'));
  toolbar.append(tools);
  const undo = control('undo', '', () => travel(true)),
    redo = control('redo', '', () => travel(false));
  h.history(history, undo, redo, 'Budget');
  const icons = [
    'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
    studioIcons.costs,
    'M4 3v17h17M8 16V9m5 7V4m5 12v-5',
    studioIcons.project,
  ];
  for (const [i, key] of tabs.entries()) {
    const b = node('button');
    b.type = 'button';
    b.id = 'cost-tab-' + key.toLowerCase();
    b.append(glyph(icons[i] ?? ''), node('span', key));
    nav.append(b);
    const p = node('div', '', 'pane inspector-body');
    p.id = 'cost-pane-' + key.toLowerCase();
    p.tabIndex = 0;
    panels.append(p);
  }
  let state: ArtState, result: Estimate, budget: Budget;
  let selected = '',
    filter: Filter = 'All items',
    current: Tab = 'Item';
  const back: Snapshot[] = [],
    forward: Snapshot[] = [];
  const tab = (key: Tab = current) => button('cost-tab-' + key.toLowerCase());
  const pane = (key: Tab) => element('cost-pane-' + key.toLowerCase());
  const show = inspectorTabs(tabs, tab, pane, (key, expand) => {
    current = key;
    if (expand && desk.classList.contains('closed')) button('d-inspector').click();
    pane(key).scrollTop = 0;
    renderPane();
  });
  const remember = (): Snapshot => ({ budget: state.project.budget, selected });
  function apply(snapshot: Snapshot) {
    const next = { ...state.project };
    if (snapshot.budget) next.budget = snapshot.budget;
    else delete next.budget;
    state.project = next;
    selected = snapshot.selected;
    filter = 'All items';
    h.refresh();
  }
  function commit(next: Budget, id = selected, after: Tab = current) {
    if (JSON.stringify(next) === JSON.stringify(budget)) return;
    current = after;
    back.push(remember());
    if (back.length > 80) back.shift();
    forward.length = 0;
    apply({ budget: next, selected: id });
    h.message('');
  }
  function travel(undo: boolean) {
    const snapshot = (undo ? back : forward).pop();
    if (!snapshot) return;
    (undo ? forward : back).push(remember());
    apply(snapshot);
    h.message(undo ? 'Undid budget edit.' : 'Redid budget edit.');
  }
  function edit(line?: CostLine, printed = false) {
    itemDialog(
      budget,
      result.revision,
      costItems(state.project, scope(budget, state)),
      (next, id) => {
        commit(next, id, 'Item');
        reveal();
      },
      line,
      printed,
    );
  }
  function reveal(block: ScrollLogicalPosition = 'nearest') {
    const row = stage.querySelector<HTMLButtonElement>('[aria-pressed="true"][data-item]');
    row?.scrollIntoView({ block });
    queueMicrotask(() => {
      if (document.querySelector('dialog[open]')) return;
      if (desk.classList.contains('closed')) (row ?? button('cost-filter-0')).focus();
      else tab().focus({ preventScroll: true });
    });
  }
  function remove(line: CostLine) {
    h.question(
      'Remove item from totals?',
      line.name +
        ' will move to Excluded. ' +
        (line.kit === 'bundle'
          ? 'Previously included components will need separate prices. '
          : '') +
        'Restore it there or use Undo.',
      'Remove',
      () => {
        commit(removeLine(budget, line));
        if (desk.classList.contains('closed')) reveal();
      },
    );
  }
  const add = control('add', 'Add item', () => edit()),
    print = control('print', '3D print', () => edit(undefined, true));
  function applyKit(next: Budget, id: string) {
    commit(next, id, 'Item');
    reveal('start');
  }
  const kits = control('kits', 'Arcade kits', () =>
    kitsDialog(budget, costItems(state.project, scope(budget, state)), result, applyKit),
  );
  const scopes = node('div');
  let styled = false;
  const shopping = control('shopping', 'Shopping list', () => {
    if (shopping.disabled) return;
    shopping.disabled = true;
    void Promise.all([
      import('./first-shopping-view.mjs'),
      styled ? undefined : loadStyles('./first-shopping.css'),
    ])
      .then(([{ shoppingDialog }]) => {
        styled = true;
        shopping.disabled = false;
        if (
          stage.inert ||
          !desk.classList.contains('budget') ||
          document.querySelector('dialog[open]')
        )
          return;
        shopping.focus({ preventScroll: true });
        shoppingDialog(state.project, h.purchases, (id) => {
          selected = id;
          filter = 'All items';
          renderStage();
          show('Item');
          reveal('center');
        });
      })
      .catch((error: unknown) => {
        shopping.disabled = false;
        h.message(errorMessage(error), true);
      });
  });
  tools.append(add, shopping, kits, print, scopes);
  function choose(line: CostLine) {
    if (
      current === 'Item' &&
      line.id === selected &&
      !line.orphan &&
      !line.removed &&
      !desk.classList.contains('closed')
    ) {
      edit(line);
      return;
    }
    selected = line.id;
    for (const row of stage.querySelectorAll<HTMLButtonElement>('[data-item]'))
      row.ariaPressed = String(row.dataset['item'] === selected);
    show('Item');
  }
  function renderPane() {
    const host = pane(current),
      line = result.lines.find((l) => l.id === selected);
    host.replaceChildren();
    if (current === 'Item') {
      if (!line) {
        host.append(
          node('h2', 'Item details'),
          node('p', 'Select an item to check its source, quantity and purchase price.', 'lead'),
        );
        return;
      }
      lineDetails(host, line, result, {
        edit: () => edit(line),
        reset: () =>
          h.question(
            'Reset this item?',
            line.kit
              ? 'This clears row overrides, price and notes. Supply and optional status stay. Check the match if the part changes. Undo restores the edits.'
              : 'This clears its saved changes, price and notes. Undo restores them.',
            'Reset',
            () => commit(resetLine(budget, line.id)),
          ),
        accept: () => commit(updateLine(budget, line, {})),
        remove: () => remove(line),
        restore: () => commit(updateLine(budget, line, { removed: false })),
      });
      if (line.kit) kitDetails(host, budget, line, h.question, applyKit);
    }
    if (current === 'Costs')
      chargeDetails(host, budget, result, () => costsDialog(budget, (b) => commit(b)));
    if (current === 'Totals') categoryDetails(host, result);
    if (current === 'Project') h.projectPanel(host);
  }
  function renderStage() {
    const scroll = stage.querySelector('.cost-list')?.scrollTop ?? 0;
    const title = node('div', '', 'cost-title');
    title.append(
      node('h2', budget.kit ? budget.kit.name + ' · ' + budget.kit.players + 'P' : 'Build budget'),
      node('span', 'Prices in ' + result.currency),
    );
    const options = node('div', '', 'cost-filters');
    options.role = 'group';
    options.ariaLabel = 'Filter items';
    for (const [i, key] of filters.entries()) {
      const count = result.lines.filter((l) => matches(l, key)).length;
      const b = control('filter-' + i, key + ' (' + count + ')', () => {
        filter = key;
        const line = result.lines.find((l) => matches(l, filter));
        selected = line?.id ?? '';
        renderStage();
        show('Item', false);
        button('cost-filter-' + i).focus({ preventScroll: true });
      });
      b.ariaPressed = String(key === filter);
      options.append(b);
    }
    const rows = itemList(result, selected, filter, choose, edit, remove);
    stage.replaceChildren(title, overview(result), options, rows);
    rows.scrollTop = scroll;
  }
  function refresh(next: ArtState, saved: string) {
    if (state !== next) {
      back.length = forward.length = 0;
      selected = '';
      filter = 'All items';
      current = 'Item';
      state = next;
    }
    budget = state.project.budget ?? emptyBudget();
    result = calculate(budget, state);
    undo.disabled = !back.length;
    redo.disabled = !forward.length;
    const focused = document.activeElement;
    const id = focused instanceof HTMLElement ? focused.id : '';
    const choices: readonly (readonly [Scope, string])[] = state.project.cabinet
      ? [
          ['combined', 'Combined'],
          ['controller', 'Controller'],
          ['cabinet', 'Cabinet'],
        ]
      : [['controller', 'Controller']];
    scopes.replaceChildren(
      choiceField('cost-scope', 'Scope', choices, scope(budget, state), (v) =>
        commit({ ...budget, scope: v }),
      ),
    );
    if (!result.lines.some((l) => l.id === selected && matches(l, filter)))
      selected = result.lines.find((l) => matches(l, filter))?.id ?? '';
    renderStage();
    const scroll = pane(current).scrollTop;
    show(current, false);
    pane(current).scrollTop = scroll;
    const count = result.lines.filter((l) => !l.removed && !l.orphan).length;
    announce(element('art-status'), saved + ' · ' + count + ' items');
    if (id && !focused?.isConnected) document.getElementById(id)?.focus({ preventScroll: true });
  }

  function output(kind: 'csv' | 'html', full = false) {
    try {
      const csv = kind === 'csv';
      const applied = { ...budget, scope: scope(budget, state) };
      const text = csv ? costCsv(applied, result, full) : costHtml(applied, result, full);
      download(
        text,
        csv ? 'text/csv;charset=utf-8' : 'text/html;charset=utf-8',
        'arcade-budget-' + result.revision + '.' + kind,
      );
      h.message(
        (csv ? 'CSV ready. ' : 'Open the downloaded sheet in your browser to print. ') +
          (full ? 'Includes private details.' : 'Prices and notes omitted.'),
      );
    } catch (e) {
      h.message(errorMessage(e), true);
    }
  }
  function outputs(host: HTMLElement, full: () => boolean) {
    host.append(
      group(
        control('csv', 'Export CSV', () => output('csv', full())),
        control('html', 'Print sheet', () => output('html', full())),
      ),
    );
  }
  const menus: Record<string, Command[]> = {
    File: [
      command('Save project', button('art-save')),
      { label: 'Open ZIP or JSON…', run: h.open },
      h.zip,
      { label: 'Export CSV', run: () => output('csv') },
      { label: 'Print sheet', run: () => output('html') },
    ],
    Edit: [
      ...historyCommands(undo, redo),
      command('Add item', add),
      command('Shopping list', shopping),
      command('Arcade kits', kits),
      command('Add 3D print', print),
    ],
    Help: [
      {
        label: 'Budget guide',
        run: () => window.open('./docs/studio/budget/', '_blank', 'noopener,noreferrer'),
      },
    ],
  };
  for (const commands of Object.values(menus))
    for (const entry of commands) {
      const enabled = entry.enabled;
      entry.enabled = () => !stage.inert && (enabled?.() ?? true);
    }
  return { stage, travel, tab, refresh, menus, outputs, shopping };
}
