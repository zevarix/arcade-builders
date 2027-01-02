import {
  studioIcons,
  button,
  choiceField,
  element,
  glyph,
  inspectorTabs,
  announce,
} from './desktop-dom.mjs';
import { estimateHarness } from './auto-wire-estimates.mjs';
import { command, historyCommands, type Command } from './desktop-menu.mjs';
import { loadStyles, errorMessage, units, shown } from './dom.mjs';
import { node, group } from './art-layers.mjs';
import { download } from './downloads.mjs';
import type { ArtState } from './art-state.mjs';
import type { Trace } from './electronics-project.mjs';
import type { Host } from './cost-studio.mjs';
import {
  emptyWiring,
  validateWiring,
  wirePanels,
  wiringChecks,
  wireLength,
  traceWire,
  type Wiring,
  type WirePanel,
  type WiringCheck,
} from './wire-model.mjs';
import {
  connect,
  encoders,
  control,
  targetName,
  boardName,
  pinName,
  changeLink,
  disconnect,
  type Selection,
} from './wire-editor.mjs';
import { wireView, wirePoint } from './wire-view.mjs';
import { wireCsv, wireReport } from './wire-output.mjs';
import { wireHarness } from './wire-harness.mjs';
const tabs = ['Connect', 'Encoders', 'Checks', 'Project'] as const;
type Tab = (typeof tabs)[number];
interface Snapshot {
  wiring: Wiring | undefined;
  sel: Selection;
}
const blank = (): Selection => ({ target: '', board: '', pin: '', via: '' });
export async function installWiring(h: Host) {
  await Promise.all([loadStyles('./wiring.css'), loadStyles('./wire-view.css')]);
  const desk = element('desk'),
    stage = node('section'),
    nav = node('div', '', 'studio-tabs'),
    panels = node('div');
  stage.id = 'wire-stage';
  stage.ariaLabel = 'Controller wiring';
  nav.id = 'wire-tabs';
  nav.role = 'tablist';
  nav.ariaLabel = 'Wiring inspector';
  panels.id = 'wire-panels';
  element('art-scene').insertBefore(stage, element('art-message'));
  element('art-inspector').append(nav, panels);
  const toolbar = element('art-toolbar'),
    history = node('div'),
    tools = node('div');
  history.id = 'wire-history';
  tools.id = 'wire-tools';
  toolbar.insertBefore(history, element('art-save'));
  toolbar.append(tools);
  const undo = control('undo', '', () => travel(true)),
    redo = control('redo', '', () => travel(false));
  h.history(history, undo, redo, 'Wiring');
  const icons = [
    'M7 8V3m10 5V3M5 8h14v4a7 7 0 01-14 0zM12 19v3',
    studioIcons.encoders,
    'M5 12l4 4L19 6',
    studioIcons.project,
  ];
  for (const [i, key] of tabs.entries()) {
    const b = node('button');
    b.type = 'button';
    b.id = 'wire-tab-' + key.toLowerCase();
    b.append(glyph(icons[i] ?? ''), node('span', key));
    nav.append(b);
    const p = node('div', '', 'pane inspector-body');
    p.id = 'wire-pane-' + key.toLowerCase();
    p.tabIndex = 0;
    panels.append(p);
  }

  let state: ArtState,
    w: Wiring,
    all: WirePanel[],
    checks: WiringCheck[],
    panel: WirePanel | undefined;
  let sel = blank(),
    current: Tab = 'Connect',
    bottom = true,
    list = false,
    bending = false,
    zoom = 'Fit';
  let draft = { action: '' };
  const back: Snapshot[] = [],
    forward: Snapshot[] = [];
  const tab = (key: Tab = current) => button('wire-tab-' + key.toLowerCase());
  const pane = (key: Tab) => element('wire-pane-' + key.toLowerCase());
  const show = inspectorTabs(tabs, tab, pane, (key, expand) => {
    current = key;
    if (key !== 'Connect') bending = false;
    if (expand && desk.classList.contains('closed')) button('d-inspector').click();
    pane(key).scrollTop = 0;
    renderPane();
  });
  const remember = (): Snapshot => ({ wiring: state.project.wiring, sel });
  function apply(s: Snapshot, keepDraft = false) {
    const next = { ...state.project };
    if (s.wiring) next.wiring = s.wiring;
    else delete next.wiring;
    state.project = next;
    sel = s.sel;
    bending = false;
    if (!keepDraft)
      draft = { action: next.wiring?.links.find((l) => l.target === sel.target)?.action ?? '' };
    h.refresh();
  }
  const fail = (e: unknown) => h.message(errorMessage(e), true);
  function save(next: Wiring, selection = sel) {
    try {
      const wiring = validateWiring(next);
      if (JSON.stringify(wiring) === JSON.stringify(w)) return;
      back.push(remember());
      if (back.length > 50) back.shift();
      forward.length = 0;
      h.message('');
      // Independent field commits must not erase an action still awaiting Update.
      const previous = w.links.find((l) => l.target === sel.target);
      const kept =
        selection.target === sel.target &&
        wiring.links.some((l) => l.id === previous?.id && l.action === previous.action);
      apply({ wiring, sel: selection }, kept);
    } catch (e) {
      h.refresh();
      fail(e);
    }
  }
  function travel(undo: boolean) {
    const snap = (undo ? back : forward).pop();
    if (!snap) return;
    (undo ? forward : back).push(remember());
    apply(snap);
    h.message(undo ? 'Undid wiring edit.' : 'Redid wiring edit.');
  }
  function choose(s: Selection) {
    sel = s;
    bending = false;
    h.refresh();
  }
  function target(id: string) {
    panel = all.find((p) => p.targets.some((t) => t.id === id)) ?? panel;
    const item = w.links.find((l) => l.target === id);
    sel = {
      target: id,
      board: item?.board ?? sel.board,
      pin: item?.pin ?? '',
      via: item?.via ?? '',
    };
    draft = { action: item?.action ?? '' };
    bending = false;
  }
  function pick(id: string) {
    target(id);
    current = 'Connect';
    h.refresh();
    show('Connect');
  }
  async function modal(enc?: boolean) {
    const project = state.project;
    try {
      const open = enc
        ? (await import('./encoder-studio.mjs')).openEncoderStudio
        : (await import('./controller-studio.mjs')).openController;
      if (project === state.project && !stage.inert)
        await open(() => state.project, save, units(), enc ? (panel?.id ?? '') : sel.target);
    } catch (e) {
      fail(e);
    }
  }
  async function autoWire() {
    const snapshot = JSON.stringify([w, all]);
    const project = state.project;
    try {
      const { openAutoWire } = await import('./auto-wire-view.mjs');
      if (project !== state.project || stage.inert) return;
      await openAutoWire({
        wiring: w,
        panels: all,
        panelId: panel?.id ?? '',
        unit: units(),
        project,
        save(next) {
          if (
            project !== state.project ||
            snapshot !==
              JSON.stringify([state.project.wiring ?? emptyWiring(), wirePanels(state.project)])
          ) {
            h.message('The project changed. Reopen Auto-wire to review a fresh preview.', true);
            return;
          }
          const lead =
            next.links.find((l) => l.target === sel.target) ??
            next.links.find((l) => !w.links.some((old) => old.id === l.id));
          save(
            next,
            lead ? { target: lead.target, board: lead.board, pin: lead.pin, via: lead.via } : sel,
          );
        },
      });
    } catch (e) {
      fail(e);
    }
  }
  function actions() {
    return { w, sel, h, save, choose };
  }
  function bend() {
    bending = !bending;
    if (bending) list = false;
    h.refresh();
    if (bending) {
      stage.focus();
      h.message('Choose a bend on the panel. Press Escape to cancel.');
    } else h.message('');
  }
  stage.tabIndex = 0;
  // The viewer follows live IDs in this project. Inspecting a connection must
  // never submit the terminal form, change wiring history or rewrite a lead.
  function showInWiring(next: Trace) {
    if (!state.project.cabinet) {
      show('Project');
      tab().focus();
      h.message(
        'This project uses a standalone controller. Choose the matching cabinet build to trace its wiring.',
        true,
      );
      return;
    }
    // A board may also serve the standalone Controller. A cabinet trace must
    // stay with the installed panel even if its assignment was added later.
    const valid = (id: string) =>
      all.some((p) => p.id !== 'controller' && p.targets.some((t) => t.id === id));
    const lead = next.link
      ? w.links.find((l) => l.id === next.link)
      : next.target
        ? w.links.find((l) => l.target === next.target)
        : w.links.find((l) => l.board === next.board && valid(l.target));
    const id = lead?.target ?? next.target;
    const board = w.boards.find((b) => b.id === (lead?.board ?? next.board));
    if (id && valid(id) && (!lead || board)) {
      if (id !== sel.target || current === 'Encoders' || (board && board.id !== sel.board))
        pick(id);
      else show('Connect');
      element('wire-target').focus();
    } else if (!next.link && !next.target && board) {
      current = 'Encoders';
      choose({ ...sel, board: board.id, pin: '', via: '' });
      element('wire-edit-board').focus();
    } else {
      show('Checks');
      tab().focus();
      h.message('This cabinet connection or encoder is missing. Review the wiring checks.', true);
    }
  }
  async function trace(trigger: HTMLButtonElement) {
    const c = state.project.cabinet;
    if (!c?.electronics) return;
    const link = w.links.find((l) => l.target === sel.target);
    const selection =
      current === 'Encoders'
        ? { board: sel.board }
        : { target: sel.target, link: link?.id ?? '', board: link?.board ?? '' };
    try {
      const { openElectronics } = await import('./electronics-editor.mjs');
      if (!trigger.isConnected || state.project.cabinet !== c) return;
      await openElectronics(c, units(), trigger, null, w, selection, showInWiring);
    } catch (e) {
      fail(e);
    }
  }
  function renderPane() {
    const host = pane(current);
    host.replaceChildren();
    if (current === 'Project') h.projectPanel(host);
    if (current === 'Encoders') encoders(host, actions());
    if (current === 'Connect') {
      connect(
        host,
        actions(),
        panel,
        pick,
        () => {
          show('Encoders');
          tab().focus();
        },
        bending,
        bend,
        draft,
      );
      const link = w.links.find((l) => l.target === sel.target);
      for (const c of checks.filter(
        (c) => c.target === sel.target || (!!link && c.link === link.id),
      ))
        host.append(node('p', c.message, 'wire-' + c.level));
    }
    if ((current === 'Connect' || current === 'Encoders') && state.project.cabinet?.electronics) {
      const inspect = control(
        current === 'Connect' ? 'trace' : 'encoder-trace',
        'Trace in cabinet',
        () => void trace(inspect),
      );
      host.prepend(group(inspect));
    }
    if (current === 'Checks') {
      host.append(
        node('h2', 'Connection checks'),
        node(
          'p',
          'Review each panel and verify the physical pinout before assembly. Blank measurements stay unknown.',
        ),
      );
      if (!checks.length) host.append(node('p', 'No conflicts detected.'));
      for (const [i, c] of checks.entries()) {
        const l = c.link ? w.links.find((l) => l.id === c.link) : undefined;
        const id = c.target ?? l?.target;
        const row = node('div', '', 'wire-check wire-' + c.level);
        row.append(
          node(
            'strong',
            c.level === 'unknown' ? 'Check' : c.level === 'conflict' ? 'Conflict' : 'Note',
          ),
          node('p', c.message),
        );
        if (id && all.some((p) => p.targets.some((t) => t.id === id)))
          row.append(
            control('fix-' + i, 'Review connection', () => {
              pick(id);
              tab().focus();
            }),
          );
        else if (l)
          row.append(control('discard-' + i, 'Remove ' + l.tag, () => disconnect(actions(), l)));
        else if (c.board)
          row.append(
            control('inspect-' + i, 'Inspect encoder', () => {
              current = 'Encoders';
              choose({ ...sel, board: c.board ?? '', pin: c.pin ?? '', via: '' });
              tab().focus();
            }),
          );
        host.append(row);
      }
    }
  }
  function worksheet(p: WirePanel) {
    const table = node('table');
    table.className = 'wire-table';
    table.append(node('caption', p.name + ' · Connections'));
    const head = table.createTHead().insertRow();
    for (const title of [
      'Control terminal',
      'Action',
      'Encoder',
      'Terminal or return',
      'Wire ID',
      'Cut (' + units() + ')',
      'Estimate (' + units() + ')',
    ]) {
      const cell = node('th', title);
      cell.scope = 'col';
      head.append(cell);
    }
    const body = table.createTBody();
    const active = w.links.find((l) => l.target === sel.target);
    const path = active ? traceWire(w, active) : [];
    for (const [i, t] of p.targets.entries()) {
      const l = w.links.find((l) => l.target === t.id),
        b = w.boards.find((b) => b.id === l?.board),
        pin = b?.terminals.find((x) => x.id === l?.pin);
      const row = body.insertRow(),
        name = node('th');
      name.scope = 'row';
      const btn = control('row-' + i, targetName(t), () => pick(t.id));
      btn.ariaPressed = String(t.id === sel.target);
      name.append(btn);
      row.append(name);
      if (l && path.includes(l.id)) row.className = 'wire-path';
      const length = l ? wireLength(l) : null;
      const estimate = l ? estimateHarness(l, w, all) : null;
      for (const value of [
        l?.action ?? '—',
        t.kind === 'external'
          ? 'Verify separately'
          : b
            ? boardName(b, w.boards.indexOf(b))
            : l
              ? 'Missing'
              : 'Unconnected',
        l?.via
          ? 'Via ' + (w.links.find((x) => x.id === l.via)?.tag ?? 'missing')
          : pin
            ? pinName(pin)
            : '—',
        l?.tag ?? '—',
        length === null ? 'Unknown' : shown(length),
        estimate === null ? '—' : shown(estimate),
      ])
        row.insertCell().textContent = value;
    }
    return table;
  }
  function renderStage() {
    const left = stage.scrollLeft,
      top = stage.scrollTop;
    const body = node('div', '', 'wire-paper');
    if (panel) {
      if (list) body.append(worksheet(panel));
      else {
        if (zoom === 'Fit') body.classList.add('wire-fit');
        else if (zoom !== 'width') body.style.width = zoom === '100%' ? '900px' : '1350px';
        body.append(
          wireView(panel, w, { bottom, selected: sel.target, board: sel.board, pin: sel.pin }),
        );
      }
    }
    stage.replaceChildren(body);
    stage.scrollTop = top;
    stage.scrollLeft = left;
    stage.classList.toggle('placing', bending);
  }
  function activate(e: Event) {
    if (!(e.target instanceof Element)) return;
    if (bending && e instanceof MouseEvent) {
      const svg = stage.querySelector('svg'),
        l = w.links.find((l) => l.target === sel.target);
      if (!svg || !l) return;
      const point = wirePoint(svg, e.clientX, e.clientY);
      if (point) changeLink(actions(), l, { route: [...l.route, point] });
      else h.message('Place the bend inside the panel.', true);
      return;
    }
    const hit = e.target.closest<SVGElement>(
      '[data-target],[data-wire-target],[data-board][data-pin]',
    );
    if (!hit) return;
    const d = hit.dataset,
      id = d['target'] ?? d['wireTarget'],
      board = d['board'],
      pin = d['pin'];
    if (id) pick(id);
    else if (board && pin) {
      const link = w.links.find(
        (l) => l.board === board && l.pin === pin && panel?.targets.some((t) => t.id === l.target),
      );
      if (link && current !== 'Encoders' && (sel.target === link.target || !sel.pin))
        pick(link.target);
      else {
        if (current !== 'Encoders') current = 'Connect';
        choose({ ...sel, board, pin, via: '' });
        show(current);
      }
    }
    if (e instanceof KeyboardEvent) {
      const next = [
        ...stage.querySelectorAll<SVGElement>(
          '[data-target],[data-wire-target],[data-board][data-pin]',
        ),
      ].find((x) =>
        id ? x.dataset['target'] === id : x.dataset['board'] === board && x.dataset['pin'] === pin,
      );
      (next ?? tab()).focus({ preventScroll: true });
    }
  }
  stage.onclick = activate;
  stage.onkeydown = (e) => {
    if (e.key === 'Escape' && bending) {
      e.preventDefault();
      bend();
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof SVGElement) {
      e.preventDefault();
      activate(e);
    }
  };
  function refresh(next: ArtState, saved: string) {
    if (next !== state) {
      state = next;
      sel = blank();
      current = 'Connect';
      back.length = forward.length = 0;
      panel = undefined;
      bending = false;
      draft = { action: '' };
    }
    w = state.project.wiring ?? emptyWiring();
    all = wirePanels(state.project);
    checks = wiringChecks(w, all);
    panel =
      all.find((p) => p.targets.some((t) => t.id === sel.target)) ??
      all.find((p) => p.id === panel?.id) ??
      all[0];
    if (!panel?.targets.some((t) => t.id === sel.target)) target(panel?.targets[0]?.id ?? '');
    const board = w.boards.find((b) => b.id === sel.board) ?? w.boards[0];
    if (board?.id !== sel.board || (sel.pin && !board.terminals.some((t) => t.id === sel.pin)))
      sel = { ...sel, board: board?.id ?? '', pin: '', via: '' };
    // Keep broken links for Checks, but allow a direct return to be picked
    // when a previously selected upstream lead has since been removed.
    if (
      sel.via &&
      !w.links.some(
        (l) =>
          l.id === sel.via &&
          l.board === sel.board &&
          l.target !== sel.target &&
          l.target.endsWith(':ground'),
      )
    )
      sel = { ...sel, via: '', pin: '' };
    undo.disabled = !back.length;
    redo.disabled = !forward.length;
    const focused = document.activeElement;
    const id = focused instanceof HTMLElement ? focused.id : '';
    const side = control('side', bottom ? 'Underside' : 'Front', () => {
      bottom = !bottom;
      h.refresh();
    });
    side.title = bottom ? 'Show front' : 'Show underside';
    side.disabled = list;
    const mode = control('list', list ? 'Diagram' : 'Worksheet', () => {
      list = !list;
      bending = false;
      h.refresh();
    });
    tools.replaceChildren(
      control('controller-studio', 'Controller Studio', () => void modal()),
      control('encoder-studio', 'Encoder & harness…', () => void modal(true)),
      control('auto', 'Auto-wire', () => void autoWire(), true),
      mode,
      side,
      choiceField(
        'wire-panel',
        'Panel',
        all.map((p) => [p.id, p.name]),
        panel?.id ?? '',
        (id) => {
          panel = all.find((p) => p.id === id);
          pick(panel?.targets[0]?.id ?? '');
        },
      ),
    );
    if (!list)
      tools.append(
        choiceField(
          'wire-zoom',
          'Zoom',
          [
            ['Fit', 'Fit diagram'],
            ['width', 'Fit width'],
            ['100%', '100%'],
            ['150%', '150%'],
          ],
          zoom,
          (z) => {
            zoom = z;
            h.refresh();
          },
        ),
      );
    renderStage();
    const scroll = pane(current).scrollTop;
    show(current, false);
    pane(current).scrollTop = scroll;
    const conflicts = checks.filter((c) => c.level === 'conflict').length;
    announce(
      element('art-status'),
      saved +
        ' · ' +
        w.links.length +
        (w.links.length === 1 ? ' wire · ' : ' wires · ') +
        conflicts +
        ' conflicts · ' +
        checks.filter((c) => c.level === 'unknown').length +
        ' to check',
    );
    if (id && !focused?.isConnected) document.getElementById(id)?.focus({ preventScroll: true });
  }
  function output(kind: 'csv' | 'html' | 'harness') {
    try {
      const build = { csv: wireCsv, html: wireReport, harness: wireHarness }[kind];
      const csv = kind === 'csv';
      download(
        build(w, all, units()),
        csv ? 'text/csv;charset=utf-8' : 'text/html;charset=utf-8',
        kind === 'harness' ? 'arcade-wire-labels.html' : 'arcade-wiring.' + kind,
      );
      h.message(csv ? 'CSV ready.' : 'Open the downloaded wiring sheet to print.');
    } catch (e) {
      fail(e);
    }
  }
  function outputs(host: HTMLElement) {
    host.append(
      group(
        control('csv', 'Export CSV', () => output('csv')),
        control('html', 'Print wiring', () => output('html')),
        control('harness', 'Print cuts and labels', () => output('harness')),
      ),
    );
  }
  const menus: Record<string, Command[]> = {
    File: [
      command('Save project', button('art-save')),
      { label: 'Open ZIP or JSON…', run: h.open },
      h.zip,
      { label: 'Export CSV', run: () => output('csv') },
      { label: 'Print wiring', run: () => output('html') },
      { label: 'Print cuts and labels', run: () => output('harness') },
    ],
    Edit: [
      ...historyCommands(undo, redo),
      { label: 'Controller Studio…', run: () => void modal() },
      { label: 'Auto-wire…', run: () => void autoWire() },
    ],
    Help: [
      {
        label: 'Wiring guide',
        run: () => window.open('./docs/studio/wiring/', '_blank', 'noopener,noreferrer'),
      },
    ],
  };
  for (const commands of Object.values(menus))
    for (const entry of commands) {
      const enabled = entry.enabled;
      entry.enabled = () => !stage.inert && (enabled?.() ?? true);
    }
  return { stage, travel, tab, refresh, menus, outputs, showInWiring };
}
