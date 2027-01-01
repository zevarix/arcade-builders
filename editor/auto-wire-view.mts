import type { MeasurementUnits } from '../model.mjs';
import type { ArtProject } from './art-model.mjs';
import { $, errorMessage, loadStyles, readout, showDialog } from './dom.mjs';
import { decimalInput, labeledField, readDecimal } from './desktop-dom.mjs';
import { button, node } from './legend-elements.mjs';
import { boardName } from './wire-editor.mjs';
import { wireSchedule } from './wire-output.mjs';
import {
  gpEncoder,
  validateWiring,
  wiringChecks,
  type Encoder,
  type Wiring,
  type WirePanel,
  type Link,
} from './wire-model.mjs';
import {
  isLocked,
  proposeWiring,
  wireGroups,
  type WireChoice,
  type WireGroup,
} from './auto-wire-model.mjs';
import { wireHoldCategoryLabels } from './auto-wire-catalog.mjs';
import { estimateHarness } from './auto-wire-estimates.mjs';
import { panelBoundaryPreview } from './auto-wire-harness.mjs';

interface Actions {
  wiring: Wiring;
  panels: WirePanel[];
  panelId: string;
  unit: MeasurementUnits;
  project?: ArtProject;
  save: (w: Wiring) => void;
}
type Estimate = NonNullable<Link['estimate']>;
const scale = (unit: MeasurementUnits) => (unit === 'mm' ? 25.4 : 1);
const matches = (a: Estimate | undefined, b: Estimate | undefined) =>
  a?.x === b?.x && a?.y === b?.y && a?.loop === b?.loop;

function estimateFields(group: WireGroup, unit: MeasurementUnits) {
  const root = node('details', 'aw-estimates');
  const grid = node('div', 'aw-coordinates');
  const factor = scale(unit);
  const field = (key: string, label: string) => {
    const input = decimalInput();
    input.className = 'aw-' + key;
    input.min = '0';
    grid.append(labeledField(label + ' (' + unit + ')', input));
    return input;
  };
  const x = field('x', 'X'),
    y = field('y', 'Y'),
    loop = field('loop', 'Loop');
  const { width, depth } = group.panel;
  root.append(
    node('summary', '', 'Estimate lengths · ' + unit),
    node(
      'p',
      '',
      'Encoder entry from rear left. X runs right and Y toward the player. Allow a loop per lead. Leave all blank to keep existing estimates.',
    ),
    width === null || depth === null
      ? node(
          'p',
          'aw-alert',
          'Panel dimensions are incomplete. Check the entry location and measure the route by hand.',
        )
      : node(
          'p',
          '',
          'Panel · ' + readout(width * factor) + ' × ' + readout(depth * factor) + ' ' + unit,
        ),
    grid,
  );
  let saved: Estimate | undefined;
  function load(links: Link[]) {
    const values = links.flatMap((l) => (l.estimate ? [l.estimate] : []));
    saved = values.every((e) => matches(e, values[0])) ? values[0] : undefined;
    x.value = saved ? readout(saved.x * factor) : '';
    y.value = saved ? readout(saved.y * factor) : '';
    loop.value = saved ? readout(saved.loop * factor) : '';
  }
  function read() {
    const amount = (input: HTMLInputElement, value?: number) =>
      readDecimal(input, value ?? null, value === undefined ? '' : readout(value * factor), factor);
    const a = amount(x, saved?.x),
      b = amount(y, saved?.y),
      c = amount(loop, saved?.loop);
    if (a === null && b === null && c === null) return;
    if (a == null || b == null || c == null || Math.min(a, b, c) < 0)
      throw Error(
        group.name + ' · Enter X, Y and loop as nonnegative numbers, or leave all three blank.',
      );
    if (a > (width ?? 10000) || b > (depth ?? 10000))
      throw Error(group.name + ' · Keep the encoder entry inside the panel.');
    return { x: a, y: b, loop: c };
  }
  return { root, load, read };
}

interface Selection {
  choice: WireChoice;
  targets: Set<string>;
  estimate: Estimate | undefined;
  pico: Encoder | undefined;
}

function groupEditor(group: WireGroup, { wiring, unit, panelId }: Actions, refresh: () => void) {
  const root = node('fieldset', 'aw-group');
  root.dataset['panel'] = group.panel.id;
  root.dataset['group'] = group.id;
  const targets = new Set(group.targets.map((t) => t.id));
  const prior = wiring.links.filter((l) => targets.has(l.target) && !isLocked(l));
  const board = node('select', 'aw-board');
  board.add(new Option('Skip this group', ''));
  wiring.boards.forEach((b, i) => board.add(new Option(boardName(b, i), b.id)));
  if (wiring.boards.length < 16) board.add(new Option('Add a new Pico · GP2040-CE', '+pico'));
  const options = node('div', 'aw-settings');
  const prefix = node('input', 'aw-prefix');
  prefix.maxLength = 48;
  prefix.placeholder = 'Automatic';
  const chain = node('input', 'aw-chain');
  chain.type = 'checkbox';
  const ground = node('label', 'aw-ground');
  ground.append(chain, 'Chain returns on common ground');
  const capacity = node('p', 'aw-capacity');
  const estimate = estimateFields(group, unit);
  options.append(labeledField('Plug and wire prefix', prefix), ground, capacity, estimate.root);
  const legend = node('legend', '', group.name);
  if (panelId === group.panel.id) legend.append(node('span', 'aw-current', 'Current panel'));
  root.append(legend, labeledField('Encoder', board), options);
  let pico: Encoder | undefined;
  let selected: Encoder | undefined;
  function select() {
    if (board.value === '+pico' && !pico)
      pico = { ...gpEncoder(), name: ('Pico · ' + group.name).slice(0, 120) };
    selected = board.value === '+pico' ? pico : wiring.boards.find((b) => b.id === board.value);
    options.hidden = !selected;
    const existing = prior.filter((l) => l.board === selected?.id);
    const returns = existing.filter((l) => l.target.endsWith(':ground'));
    chain.disabled = !selected?.common;
    chain.checked = !chain.disabled && returns.some((l) => l.via);
    const available =
      selected?.terminals.filter((t) => t.kind === 'ground' && t.status === 'available').length ??
      0;
    const needed = group.targets.filter((t) => t.kind === 'ground').length;
    capacity.hidden = !selected?.common || needed <= available;
    capacity.textContent =
      needed +
      ' returns · ' +
      available +
      ' ground pins. Enable chaining only if your harness supports it.';
    prefix.value = existing.every((l) => l.plug === existing[0]?.plug)
      ? (existing[0]?.plug ?? '')
      : '';
    estimate.load(existing);
  }
  select();
  board.onchange = () => {
    select();
    refresh();
  };
  options.oninput = refresh;
  function read(): Selection | undefined {
    if (!selected) return;
    const choice: WireChoice = {
      group: group.id,
      board: selected.id,
      prefix: prefix.value.trim(),
      chain: chain.checked,
    };
    return {
      choice,
      targets,
      estimate: estimate.read(),
      pico: selected === pico ? pico : undefined,
    };
  }
  return { root, board, read };
}

function draft({ wiring, panels }: Actions, selections: Selection[]) {
  const newBoards = selections.flatMap((s) => (s.pico ? [s.pico] : []));
  if (wiring.boards.length + newBoards.length > 16)
    throw Error(
      'A project supports up to 16 encoders. Reuse an existing board or select fewer groups.',
    );
  const proposal = proposeWiring(
    { ...wiring, boards: [...wiring.boards, ...newBoards] },
    panels,
    selections.map((s) => s.choice),
  );
  const planned = new Set(proposal.planned.map((l) => l.id));
  const added = new Set(proposal.added.map((l) => l.id));
  const updated = new Set(proposal.updated.map((l) => l.id));
  // Keep the saved project immutable even when an unchanged link acquires an estimate.
  const links = proposal.wiring.links.map((link) => {
    if (!planned.has(link.id) || isLocked(link)) return link;
    const value = selections.find(
      (s) => s.choice.board === link.board && s.targets.has(link.target),
    )?.estimate;
    if (!value || matches(value, link.estimate)) return link;
    if (!added.has(link.id)) updated.add(link.id);
    return { ...link, estimate: value };
  });
  // A held or unsupported group must never leave an empty board behind.
  const created = newBoards.filter((b) => links.some((l) => l.board === b.id));
  const next = validateWiring({ links, boards: [...wiring.boards, ...created] });
  return {
    next,
    added,
    updated,
    created,
    holds: proposal.holds,
    details: proposal.details,
    selections,
  };
}

function review(title: string, entries: string[], open = false) {
  const details = node('details');
  const lines = node('ul');
  for (const entry of entries) lines.append(node('li', '', entry));
  details.append(node('summary', '', title + ' · ' + entries.length), lines);
  details.open = open && entries.length > 0;
  details.hidden = !entries.length;
  return details;
}
function renderPreview(root: HTMLElement, actions: Actions, result: ReturnType<typeof draft>) {
  const { next, added, updated, created, holds, details, selections } = result;
  const { wiring, panels, unit } = actions;
  const rows = wireSchedule(next, panels, unit);
  const original = new Map(wireSchedule(wiring, panels, unit).map((r) => [r.link.id, r]));
  const length = (n: number) => readout(n * scale(unit), 2) + ' ' + unit;
  function route(row: (typeof rows)[number], estimate: number | null) {
    const source = [
      row.link.tag,
      row.link.plug && 'Plug ' + row.link.plug,
      row.action && row.action !== row.source?.target.label && 'Action ' + row.action,
    ]
      .filter(Boolean)
      .join(' · ');
    const destination = [
      row.destination,
      row.link.via ? row.pin : 'Pin ' + row.pin,
      row.gpio,
      estimate !== null
        ? 'Est. ' + length(estimate)
        : row.link.estimate
          ? 'Estimate unavailable'
          : '',
    ]
      .filter(Boolean)
      .join(' · ');
    return source + ' → ' + destination;
  }
  const changed = node('ul', 'aw-changes');
  let total = 0,
    estimated = 0;
  for (const row of rows) {
    const id = row.link.id;
    if (!added.has(id) && !updated.has(id)) continue;
    const item = node('li', added.has(id) ? 'aw-add' : 'aw-update');
    item.append(
      node(
        'strong',
        '',
        (added.has(id) ? 'Add' : 'Update') + ' · ' + row.panel + ' · ' + row.control,
      ),
    );
    const before = original.get(id);
    if (before)
      item.append(
        node('p', '', 'Was ' + route(before, estimateHarness(before.link, wiring, panels))),
      );
    const n = estimateHarness(row.link, next, panels);
    item.append(node('div', '', route(row, n)));
    changed.append(item);
    if (n !== null) {
      total += n;
      estimated++;
    }
  }
  const heldEntries = details.length
    ? details.map((d) => {
        const count = [
          d.wireCount ? d.wireCount + (d.wireCount === 1 ? ' wire' : ' wires') : '',
          d.externalCount
            ? d.externalCount + (d.externalCount === 1 ? ' external' : ' externals')
            : '',
        ]
          .filter(Boolean)
          .join(', ');
        return (
          '[' +
          wireHoldCategoryLabels[d.category] +
          (count ? ' · ' + count : '') +
          '] ' +
          d.message +
          ' Next: ' +
          d.nextStep
        );
      })
    : holds;
  const held = review('Needs manual review', heldEntries, true);
  held.id = 'auto-wire-holds';
  held.className = 'aw-alert';
  const replacementEntries: string[] = [];
  for (const sel of selections) {
    const priorBoards = [
      ...new Set(
        wiring.links
          .filter((l) => sel.targets.has(l.target))
          .map((l) => l.board)
          .filter(Boolean),
      ),
    ];
    for (const oldId of priorBoards) {
      if (oldId === sel.choice.board) continue;
      const oldBoard = wiring.boards.find((b) => b.id === oldId)?.name ?? oldId;
      const newBoard =
        next.boards.find((b) => b.id === sel.choice.board)?.name ??
        sel.pico?.name ??
        sel.choice.board;
      const fromOld = new Set(
        wiring.links.filter((l) => sel.targets.has(l.target) && l.board === oldId).map((l) => l.id),
      );
      const moved = next.links.filter(
        (l) => fromOld.has(l.id) && l.board === sel.choice.board && updated.has(l.id),
      ).length;
      const keptLocked = wiring.links.filter(
        (l) => sel.targets.has(l.target) && l.board === oldId && isLocked(l),
      ).length;
      const untouchedSiblings = wiring.links.filter(
        (l) => !sel.targets.has(l.target) && !updated.has(l.id),
      ).length;
      replacementEntries.push(
        oldBoard +
          ' → ' +
          newBoard +
          ' · ' +
          moved +
          ' remapped · ' +
          keptLocked +
          (keptLocked === 1 ? ' locked lead' : ' locked leads') +
          ' preserved for manual review' +
          (untouchedSiblings
            ? ' · ' +
              untouchedSiblings +
              (untouchedSiblings === 1 ? ' sibling lead untouched' : ' sibling leads untouched')
            : '') +
          ' · Live firmware is never modified.',
      );
    }
  }
  const replacement = review('Encoder replacement impact', replacementEntries, true);
  replacement.id = 'auto-wire-replacement';
  const boundaryEntries = panels
    .map((panel) => panelBoundaryPreview(panel, panels, next, unit, actions.project))
    .filter((entry): entry is string => Boolean(entry));
  const boundaries = review('Detachable harness boundaries', boundaryEntries);
  boundaries.id = 'auto-wire-boundaries';
  const locked = rows
    .filter((r) => isLocked(r.link))
    .map((r) => r.link.tag + ' · ' + r.panel + ' · ' + (r.source ? r.control : 'Removed control'));
  const conflicts = wiringChecks(next, panels)
    .filter((c) => c.level === 'conflict')
    .map((c) => c.message);
  const summary = node(
    'strong',
    '',
    added.size + ' new · ' + updated.size + ' updated · ' + locked.length + ' locked',
  );
  root.replaceChildren(summary);
  if (created.length)
    root.append(node('p', '', 'New encoders · ' + created.map((b) => b.name).join(', ')));
  if (estimated)
    root.append(
      node(
        'p',
        'aw-estimate',
        'Estimated ' +
          length(total) +
          ' across ' +
          estimated +
          ' of ' +
          changed.childElementCount +
          ' changed leads. Measure each route before cutting.',
      ),
    );
  root.append(
    held,
    replacement,
    boundaries,
    review('Project conflicts', conflicts),
    review('Locked across project', locked),
    changed,
  );
}

let styled = false;
export async function openAutoWire(actions: Actions): Promise<void> {
  if (!styled) {
    await loadStyles('./auto-wire.css');
    styled = true;
  }
  if (document.getElementById('auto-wire-dialog')) return;
  const dialog = node('dialog');
  dialog.id = 'auto-wire-dialog';
  const title = node('h1', '', 'Auto-wire');
  title.id = 'auto-wire-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const body = node('div', 'dialog-body');
  const setup = node('section', 'aw-setup');
  const fields = node('div', 'aw-fields');
  setup.append(
    node('h2', '', 'Assign encoders'),
    node(
      'p',
      '',
      'Choose a board for each group to include. Use a separate encoder for each detachable stick.',
    ),
    fields,
  );
  const preview = node('section', 'aw-preview');
  const heading = node('h2', '', 'Preview');
  preview.tabIndex = 0;
  preview.setAttribute('aria-label', 'Wiring preview');
  const changes = node('div');
  changes.id = 'auto-wire-preview';
  preview.append(
    heading,
    node(
      'p',
      '',
      'Manual leads, bends and measured lengths stay locked. Verify switch actions, board revision, pin order and firmware before wiring.',
    ),
    changes,
  );
  body.append(setup, preview);
  const status = node('p');
  status.id = 'auto-wire-status';
  status.role = 'status';
  const foot = node('div', 'aw-footer');
  const reset = button('Reset', load);
  reset.id = 'auto-wire-reset';
  const jump = button(
    'Review',
    () => {
      preview.focus();
      preview.scrollIntoView({ block: 'start' });
    },
    'aw-jump',
  );
  const cancel = button('Cancel', () => dialog.close());
  cancel.id = 'auto-wire-cancel';
  let candidate: Wiring | undefined;
  const apply = button(
    'Apply',
    () => {
      if (!candidate || !dialog.open) return;
      actions.save(candidate);
      dialog.close();
    },
    'primary',
  );
  apply.id = 'auto-wire-apply';
  foot.append(status, reset, jump, cancel, apply);
  dialog.append(title, body, foot);
  const groups = wireGroups(actions.panels);
  let editors: ReturnType<typeof groupEditor>[];
  function refresh() {
    candidate = undefined;
    apply.disabled = true;
    status.classList.remove('aw-alert');
    preview.scrollTop = 0;
    try {
      const selected = editors.map((e) => e.read()).filter((s) => s !== undefined);
      if (!selected.length) {
        changes.replaceChildren(
          node(
            'p',
            '',
            'Auto-wire matches switch signals and returns. Check power, lighting and external interfaces separately.',
          ),
        );
        status.textContent = groups.length
          ? 'Select an encoder to preview.'
          : 'Add controls to start wiring.';
        return;
      }
      const result = draft(actions, selected);
      renderPreview(changes, actions, result);
      const count = result.added.size + result.updated.size;
      status.textContent =
        (count ? count + (count === 1 ? ' change' : ' changes') : 'No changes') +
        ' · ' +
        result.holds.length +
        ' held';
      if (count) {
        candidate = result.next;
        apply.disabled = false;
      }
    } catch (error) {
      status.textContent = errorMessage(error);
      status.classList.add('aw-alert');
      changes.replaceChildren(node('p', 'aw-alert', status.textContent));
    }
  }
  function load() {
    editors = groups.map((group) => groupEditor(group, actions, refresh));
    fields.replaceChildren(...editors.map((e) => e.root));
    body.scrollTop = setup.scrollTop = 0;
    refresh();
    if (dialog.open) editors[0]?.board.focus();
  }
  load();
  $('workspace').append(dialog);
  return new Promise((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      // Applying redraws the toolbar, which removes the original focus target.
      if (document.activeElement === document.body) document.getElementById('wire-auto')?.focus();
      resolve();
    };
    showDialog(dialog);
    editors[0]?.board.focus();
  });
}
