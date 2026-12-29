import { estimateHarness } from './auto-wire-estimates.mjs';
import { choiceField, decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { node, group } from './art-layers.mjs';
import { shown, units } from './dom.mjs';
import {
  gpEncoder,
  newEncoder,
  newLink,
  newTerminal,
  wireLength,
  type Wiring,
  type WireTarget,
  type Encoder,
  type Link,
  type Terminal,
  type WirePanel,
} from './wire-model.mjs';
import type { Host } from './cost-studio.mjs';

export function control(id: string, label: string, click: () => void, primary = false) {
  const b = node('button', label, primary ? 'wire-primary' : '');
  b.type = 'button';
  b.id = 'wire-' + id;
  b.onclick = click;
  return b;
}
function field(
  id: string,
  title: string,
  value: string,
  change: (s: string) => void,
  color = false,
) {
  const input = node('input');
  input.id = 'wire-' + id;
  input.value = value;
  input.maxLength = id === 'source' ? 512 : 120;
  if (color) input.type = 'color';
  input.onchange = () => change(input.value);
  return labeledField(title, input);
}
function measure(
  id: string,
  title: string,
  value: number | null,
  change: (n: number | null) => void,
) {
  const input = decimalInput();
  input.id = 'wire-' + id;
  input.value = value === null ? '' : shown(value);
  input.placeholder = 'Unknown';
  input.onchange = () => {
    const n = readDecimal(input, value);
    if (n === undefined) input.value = value === null ? '' : shown(value);
    else change(n);
  };
  return labeledField(title + ' (' + units() + ')', input);
}
export const targetName = (t: WireTarget) => t.name + ' · ' + t.label;
export const boardName = (b: Encoder, index: number) =>
  index + 1 + ' · ' + (b.name || 'Unnamed encoder');
export const pinName = (p: Terminal) =>
  [p.label || 'Unnamed', p.gpio, p.kind, p.status === 'available' ? '' : p.status]
    .filter(Boolean)
    .join(' · ');
export interface Selection {
  target: string;
  board: string;
  pin: string;
  via: string;
}
interface Actions {
  w: Wiring;
  sel: Selection;
  h: Host;
  save: (w: Wiring, next?: Selection) => void;
  choose: (s: Selection) => void;
}
function boards({ sel, w, choose }: Actions, edit: boolean) {
  return choiceField(
    edit ? 'wire-edit-board' : 'wire-board',
    'Encoder',
    w.boards.map((b, i) => [b.id, boardName(b, i)]),
    sel.board,
    (board) => choose({ ...sel, board, pin: '', via: '' }),
  );
}
export function encoders(host: HTMLElement, a: Actions) {
  const { sel, w, save, choose, h } = a;
  function add(board: Encoder) {
    save({ ...w, boards: [...w.boards, board] }, { ...sel, board: board.id, pin: '', via: '' });
  }
  host.append(
    node('h2', 'Encoder maps'),
    group(
      control('manual', 'Add manual', () => add(newEncoder())),
      control('pico', 'Add Pico', () => add(gpEncoder())),
    ),
    node(
      'p',
      'Pico uses the original R3 header and a GP2040-CE reference map. Check the board revision and firmware before connecting.',
    ),
  );
  const board = w.boards.find((b) => b.id === sel.board);
  if (!board) return;
  function patch(changes: Partial<Encoder>, next = sel) {
    save(
      { ...w, boards: w.boards.map((b) => (b.id === sel.board ? { ...b, ...changes } : b)) },
      next,
    );
  }
  const common = node('input');
  common.type = 'checkbox';
  common.id = 'wire-common';
  common.checked = board.common;
  common.onchange = () => patch({ common: common.checked });
  const note = node('label');
  note.append(common, ' Supports common ground');
  host.append(
    boards(a, true),
    field('name', 'Board name', board.name, (name) => patch({ name })),
    fieldGrid(
      field('revision', 'Board revision', board.revision, (revision) => patch({ revision })),
      field('firmware', 'Firmware version', board.firmware, (firmware) => patch({ firmware })),
    ),
    field('source', 'Map source', board.source, (source) => patch({ source })),
    field('order', 'Pin numbering direction', board.order, (order) => patch({ order })),
    note,
    node('h3', 'Physical terminals'),
  );
  const p = board.terminals.find((p) => p.id === sel.pin) ?? board.terminals[0];
  const attached = w.links.filter((l) => l.board === board.id);
  const impact = (links: Link[]) =>
    links.length +
    ' affected wire(s)' +
    (links.length
      ? ' · ' +
        links
          .map((l) => l.tag)
          .slice(0, 6)
          .join(', ')
      : '') +
    '. Existing links stay in Checks until remapped or removed.';
  if (p) {
    const update = (changes: Partial<Terminal>) => {
      patch(
        { terminals: board.terminals.map((t) => (t === p ? { ...t, ...changes } : t)) },
        { ...sel, pin: p?.id ?? '' },
      );
    };
    host.append(
      choiceField(
        'wire-edit-pin',
        'Terminal',
        board.terminals.map((t) => [t.id, pinName(t)]),
        p.id,
        (pin) => choose({ ...sel, pin, via: '' }),
      ),
      fieldGrid(
        field('physical', 'Physical label', p.label, (label) => update({ label })),
        field('gpio', 'GPIO ID', p.gpio, (gpio) => update({ gpio })),
      ),
      fieldGrid(
        choiceField(
          'wire-kind',
          'Purpose',
          [
            ['signal', 'Signal'],
            ['ground', 'Ground'],
            ['power', 'Power'],
            ['lighting', 'Lighting'],
          ] as const,
          p.kind,
          (kind) => update({ kind }),
        ),
        choiceField(
          'wire-status',
          'Status',
          [
            ['unknown', 'Unknown'],
            ['available', 'Available'],
            ['reserved', 'Reserved'],
            ['unavailable', 'Unavailable'],
          ] as const,
          p.status,
          (status) => update({ status }),
        ),
      ),
    );
  }
  const buttons = group(
    control('add-pin', 'Add terminal', () => {
      const t = newTerminal('signal');
      patch({ terminals: [...board.terminals, t] }, { ...sel, pin: t.id });
    }),
  );
  if (p)
    buttons.append(
      control('remove-pin', 'Remove terminal', () =>
        h.question(
          'Remove ' + (p.label || 'terminal') + '?',
          impact(attached.filter((l) => l.pin === p.id)),
          'Remove',
          () => patch({ terminals: board.terminals.filter((t) => t !== p) }, { ...sel, pin: '' }),
        ),
      ),
    );
  const replace = (next?: Encoder) => {
    h.question(
      next ? 'Replace this map?' : 'Remove this encoder?',
      (board.name || 'Encoder') + ' · ' + impact(attached),
      next ? 'Replace' : 'Remove',
      () => {
        if (next) patch({ ...next, id: board.id }, { ...sel, pin: '', via: '' });
        else
          save(
            { ...w, boards: w.boards.filter((b) => b !== board) },
            { ...sel, board: '', pin: '', via: '' },
          );
      },
    );
  };
  host.append(
    buttons,
    node('h3', 'Change encoder'),
    node(
      'p',
      attached.length + ' wire(s) assigned. Duplicate creates a separate map with no connections.',
    ),
    group(
      control('copy', 'Duplicate', () =>
        add({
          ...board,
          id: crypto.randomUUID(),
          name: (board.name + ' copy').slice(0, 120),
          terminals: board.terminals.map((t) => ({ ...t, id: crypto.randomUUID() })),
        }),
      ),
      control('swap', 'Replace with Pico', () => replace(gpEncoder())),
      control('reset', 'Replace with manual', () => replace(newEncoder())),
      control('remove', 'Remove encoder', () => replace()),
    ),
  );
}
export function disconnect(a: Actions, l: Link) {
  const dependents = a.w.links.filter((other) => other.via === l.id);
  const apply = () =>
    a.save(
      { ...a.w, links: a.w.links.filter((other) => other !== l) },
      { ...a.sel, pin: '', via: '' },
    );
  if (!dependents.length) apply();
  else
    a.h.question(
      'Disconnect ' + l.tag + '?',
      dependents.map((d) => d.tag).join(', ') + ' will lose their return. Remap them in Checks.',
      'Disconnect',
      apply,
    );
}
export function changeLink(a: Actions, l: Link, change: Partial<Link>) {
  const edited = { ...l, ...change };
  delete edited.auto;
  a.save({ ...a.w, links: a.w.links.map((old) => (old === l ? edited : old)) });
}
export function connect(
  host: HTMLElement,
  a: Actions,
  panel: WirePanel | undefined,
  pick: (t: string) => void,
  setup: () => void,
  bending: boolean,
  bend: () => void,
  draft: { action: string },
) {
  const { w, sel, h, choose } = a;
  const target = panel?.targets.find((t) => t.id === sel.target);
  if (!target || !panel) {
    host.append(node('p', 'Add a control to create a connection.'));
    return;
  }
  const link = w.links.find((l) => l.target === target.id);
  host.append(
    node(
      'h2',
      target.kind === 'external'
        ? target.label === 'Pedal interface'
          ? target.label
          : 'Steering interface'
        : link
          ? 'Edit connection'
          : 'New connection',
    ),
    choiceField(
      'wire-target',
      'Control terminal',
      panel.targets.map((t) => [t.id, targetName(t)]),
      target.id,
      pick,
    ),
  );
  if (target.kind === 'external') {
    host.append(
      node(
        'p',
        target.label === 'Pedal interface'
          ? 'Verify pedal travel, sensor and interface cable separately from switch leads.'
          : 'Check the wheel sensor, interface and cable against the actual hardware. Plan this connection separately.',
      ),
    );
    return;
  }
  const board = w.boards.find((b) => b.id === sel.board);
  if (!board) {
    host.append(
      node(
        'p',
        'Add a manual encoder or start from the Pico reference. Each player can have a separate board.',
      ),
      control('setup', 'Set up encoders', setup, true),
    );
  } else {
    const via =
      target.kind === 'ground'
        ? w.links.filter(
            (l) => l.board === board.id && l.target !== target.id && l.target.endsWith(':ground'),
          )
        : [];
    host.append(boards(a, false));
    if (via.length || sel.via)
      host.append(
        choiceField(
          'wire-via',
          'Return via',
          [['', 'Direct to encoder'], ...via.map((l) => [l.id, l.tag] as const)],
          sel.via,
          (v) => choose({ ...sel, via: v, pin: '' }),
        ),
      );
    if (!sel.via)
      host.append(
        choiceField(
          'wire-pin',
          'Terminal',
          [['', 'Choose terminal'], ...board.terminals.map((t) => [t.id, pinName(t)] as const)],
          sel.pin,
          (pin) => choose({ ...sel, pin, via: '' }),
        ),
      );
    const selected = board.terminals.find((t) => t.id === sel.pin);
    if (!sel.via && selected) {
      const detail = node('p', 'E' + (w.boards.indexOf(board) + 1) + ' · ' + pinName(selected));
      detail.id = 'wire-pin-detail';
      detail.role = 'status';
      host.append(detail);
    }
    const action = field('action', 'Action', draft.action, (v) => {
      draft.action = v;
    });
    const input = action.querySelector('input');
    if (input)
      input.oninput = () => {
        draft.action = input.value;
      };
    host.append(action);
    const submit = control(
      'connect',
      link ? 'Update wire' : 'Connect',
      () => {
        const entry = {
          ...(link ?? newLink(target)),
          board: sel.board,
          pin: sel.via ? '' : sel.pin,
          via: sel.via,
          action: draft.action,
        };
        delete entry.auto;
        const apply = () =>
          a.save({
            ...w,
            links: link ? w.links.map((l) => (l === link ? entry : l)) : [...w.links, entry],
          });
        if (
          link &&
          (link.board !== entry.board || link.pin !== entry.pin || link.via !== entry.via)
        )
          h.question(
            'Reassign ' + link.tag + '?',
            targetName(target) +
              ' will use ' +
              (board.name || 'this encoder') +
              '. Check any shared returns and remeasure the route.',
            'Reassign',
            () => {
              entry.length = null;
              delete entry.estimate;
              apply();
            },
          );
        else apply();
      },
      true,
    );
    submit.disabled = !(
      (sel.pin && board.terminals.some((p) => p.id === sel.pin)) ||
      (sel.via && via.some((l) => l.id === sel.via))
    );
    host.append(group(submit));
  }
  if (!link) return;
  host.append(control('disconnect', 'Disconnect', () => disconnect(a, link)));
  const edit = (change: Partial<Link>) => changeLink(a, link, change);
  const total = wireLength(link);
  const estimate = estimateHarness(link, w, [panel]);
  if (link.auto) host.append(control('lock', 'Lock from Auto-wire', () => edit({})));
  else host.append(node('p', 'Manual · protected from Auto-wire'));
  if (link.estimate && total === null)
    host.append(
      node(
        'p',
        estimate === null
          ? 'Estimate unavailable. Check the panel, return and measurements.'
          : 'Estimate · ' +
              shown(estimate) +
              ' ' +
              units() +
              ' including loop · measure before cutting.',
      ),
    );

  host.append(
    node('h3', 'Wire details'),
    fieldGrid(
      field('tag', 'Wire ID', link.tag, (tag) => edit({ tag })),
      field('color', 'Color', link.color, (color) => edit({ color }), true),
    ),
    field('plug', 'Connector', link.plug, (plug) => edit({ plug })),
    fieldGrid(
      measure('length', 'Measured length', link.length, (length) => edit({ length })),
      measure('slack', 'Slack', link.slack, (slack) => edit({ slack })),
    ),
    node(
      'p',
      total === null
        ? 'Enter both measurements to estimate a cut.'
        : 'Cut length · ' + shown(total) + ' ' + units(),
    ),
    node('h3', 'Route'),
    node(
      'p',
      bending
        ? 'Select a point on the diagram. Escape cancels.'
        : 'Bends are drawing guides. Measure actual wire separately. X and Y start at the rear left on the front view.',
    ),
  );
  const route = link.route;
  const drop = control('bend', bending ? 'Cancel bend' : 'Add bend', bend);
  const numeric = control('point', 'Add by value', () =>
    edit({ route: [...route, { x: target.x ?? 0, y: target.y ?? 0 }] }),
  );
  drop.disabled = numeric.disabled = route.length >= 48 || target.x === null || target.y === null;
  host.append(group(drop, numeric));
  if (route.length)
    host.append(
      group(
        control('undo-bend', 'Undo bend', () => edit({ route: route.slice(0, -1) })),
        control('clear', 'Clear route', () => edit({ route: [] })),
      ),
    );
  for (const [i, p] of route.entries()) {
    const axis = (key: 'x' | 'y') =>
      measure(key + i, key.toUpperCase() + ' ' + (i + 1), p[key], (v) => {
        if (v !== null) edit({ route: route.map((q) => (p === q ? { ...p, [key]: v } : q)) });
        else h.refresh();
      });
    host.append(fieldGrid(axis('x'), axis('y')));
  }
}
