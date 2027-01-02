import type { ArtProject } from './art-model.mjs';
import { button, node } from './legend-elements.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { boardSockets, profiles, socketLabel } from './pcb-profile.mjs';
import { cableText } from './electronics-usb.mjs';
import { wirePanels, type Wiring, type WirePanel } from './wire-model.mjs';
import { adapters, widths, type Disconnect } from './controller-hardware-input.mjs';
import {
  disconnectCheck,
  disconnectRevision,
  hardwarePositions,
  matchBoard,
  mountEncoder,
  savedEncoderCosts,
  unlinkEncoder,
  type Position,
} from './controller-hardware-model.mjs';

function field(title: string, input: HTMLSelectElement) {
  const label = node('label', '', title);
  label.append(input);
  return label;
}
function select(id: string, items: [string, string][], value?: string) {
  const picker = node('select');
  picker.id = 'ch-' + id;
  for (const [key, label] of items) picker.add(new Option(label, key, false, key === value));
  return picker;
}
function notes(lines: string[], conflict = false) {
  const list = node('ul', conflict ? 'ch-hold' : 'ch-notes');
  for (const line of new Set(lines)) list.append(node('li', '', line));
  return list;
}

function mountCard(
  p: Position,
  project: ArtProject,
  w: Wiring,
  unit: Unit,
  save: (w: Wiring) => void,
) {
  const card = node('section', 'ch-board');
  const { panel, encoder, device, path } = p;
  const length = measurements(unit).length;
  card.dataset['panel'] = panel.id;
  card.append(
    node('h3', '', panel.name),
    node(
      'p',
      '',
      'Wiring · ' +
        (encoder?.name ?? 'Unassigned') +
        (encoder?.revision ? ' · ' + encoder.revision : ''),
    ),
    node('p', '', 'Electronics · ' + (device?.label ?? 'Encoder missing')),
  );
  const explain = node('div');
  const current = encoder?.mount?.panel === panel.id ? encoder.mount : undefined;
  const choices = select(
    'board-' + panel.id,
    p.boards.map((b) => [b.id, b.label + ' · ' + profiles[b.profile].title]),
    current?.placement,
  );
  if (choices.options.length) card.append(field('Installed PCB', choices));
  const devices = new Map(project.cabinet?.electronics?.devices.map((d) => [d.id, d.label]));
  const linked = p.boards.find((b) => b.id === current?.placement);
  const active = linked && matchBoard(p, linked, w).confirmed;
  const statusId = 'ch-status-' + panel.id;
  function commit(next: Wiring) {
    save(next);
    document.getElementById(statusId)?.focus();
  }
  function inspect() {
    const board = p.boards.find((b) => b.id === choices.value);
    const result = board ? matchBoard(p, board, w) : undefined;
    const confirmed = result?.confirmed;
    const status = node(
      'strong',
      'ch-status',
      confirmed
        ? 'Linked · one board in Combined'
        : active && linked
          ? linked.label + ' remains linked until you confirm the new board.'
          : current
            ? 'Review link · counted separately'
            : 'Unlinked',
    );
    status.tabIndex = -1;
    status.id = statusId;
    explain.replaceChildren(status);
    if (board) {
      explain.append(
        node(
          'p',
          '',
          'X / Y / Z · ' +
            [board.x, board.y, board.z].map(length).join(' / ') +
            ' · ' +
            board.turn +
            '°',
        ),
        node(
          'p',
          '',
          boardSockets(board)
            .map((s) => socketLabel(s.type) + ' · ' + s.side)
            .join('   /   '),
        ),
      );
    }
    if (path.length) {
      const route = node('ol', 'ch-path');
      for (const l of path) {
        const item = node('li');
        const end = (id: string, port: string) =>
          [devices.get(id) ?? 'Open', port].filter(Boolean).join(' / ');
        item.append(
          node('b', '', end(l.from, l.fromPort) + ' → ' + end(l.to, l.toPort)),
          node('p', '', cableText(l)),
          node(
            'p',
            '',
            [l.harness, l.connector, 'Slack ' + length(l.slack), 'Cut ' + length(l.cut)]
              .filter(Boolean)
              .join(' · '),
          ),
        );
        route.append(item);
      }
      explain.append(route);
    }
    if (current && !active)
      explain.append(
        node(
          'p',
          'ch-hold',
          'Board, assignment or USB path changed. Recheck this physical position.',
        ),
      );
    const problems = result?.stops ?? p.stops;
    if (problems.length) explain.append(notes(problems, true));
    const review = result?.review ?? p.review;
    if (review.length) {
      const detail = node('details');
      detail.append(node('summary', '', 'Check in the workshop'), notes(review));
      explain.append(detail);
    }
    if (encoder && savedEncoderCosts(project, encoder.id))
      explain.append(
        node(
          'p',
          'ch-hold',
          'The Wiring quote, kit match or purchase stays on its original row. Review it separately when the installed PCB takes its place in Combined Budget.',
        ),
      );
    if (board && result?.candidate && !confirmed) {
      const apply = button(
        current ? 'Confirm revised board' : 'Confirm same board',
        () => commit(mountEncoder(project, panel.id, board.id)),
        'primary',
      );
      apply.dataset['linkBoard'] = panel.id;
      explain.append(
        node(
          'p',
          '',
          'Confirm the installed PCB, encoder map and USB device describe the same physical board. Keep separate rows if unsure.',
        ),
        apply,
      );
    }
    if (encoder && current)
      explain.append(button('Unlink board', () => commit(unlinkEncoder(w, encoder.id))));
  }
  choices.onchange = inspect;
  card.append(explain);
  inspect();
  return card;
}

function switches(
  root: HTMLElement,
  cursor: { contact: string },
  panels: WirePanel[],
  w: Wiring,
  save: (w: Wiring) => void,
  project: ArtProject,
  unit: Unit,
) {
  const length = measurements(unit).length;
  const block = node('section', 'ch-switches');
  block.append(
    node('h3', '', 'Switch terminals'),
    node(
      'p',
      '',
      'Select the actual blade and mating connector for one lead. Leave unknown sizes open. Check harness pin order and returns in Electronics → Signal.',
    ),
  );
  const byTarget = new Map(w.links.map((l) => [l.target, l]));
  const groups = panels.map((panel) => {
    const wires = panel.targets.flatMap((t) => {
      const link = byTarget.get(t.id);
      return link && (t.kind === 'signal' || t.kind === 'ground') ? [{ t, link }] : [];
    });
    return { panel, wires };
  });
  if (!groups.some((g) => g.wires.length)) {
    block.append(
      node('p', 'ch-hold', 'Assign signal or ground leads in Wiring to record connector sizes.'),
    );
    return block;
  }
  const fields = node('div', 'ch-fields');
  const pick = select(
    'panel',
    groups.map((g) => [g.panel.id, g.panel.name]),
    panels.find((p) => p.targets.some((t) => t.id === cursor.contact))?.id,
  );
  const area = node('div');
  function draw() {
    const group = groups.find((g) => g.panel.id === pick.value);
    if (!group) return;
    const current = group.panel.targets.find((t) => t.id === cursor.contact);
    const selected = group.wires.find(({ t }) => t === current);
    const leads = select(
      'lead',
      group.wires.map(({ t, link }) => [link.id, link.tag + ' · ' + t.name + ' · ' + t.label]),
      selected?.link.id,
    );
    // Never silently substitute another wire when a selected contact has no switch lead.
    if (!selected && (current || !group.wires.length)) {
      const name = current ? current.name + ' · ' + current.label : 'No assigned leads';
      const missing = new Option(name, '', false, true);
      missing.disabled = true;
      leads.add(missing, 0);
      leads.value = '';
      leads.disabled = !group.wires.length;
    }
    const total = group.wires.filter(
      ({ link }) => link.disconnect?.revision === disconnectRevision(link),
    ).length;
    if (fields.childElementCount) fields.lastElementChild?.replaceWith(field('Wiring lead', leads));
    else fields.append(field('Controller', pick), field('Wiring lead', leads));
    function edit() {
      const l = group?.wires.find(({ link }) => link.id === leads.value)?.link;
      if (!l) {
        cursor.contact = current?.id ?? group?.panel.targets[0]?.id ?? '';
        area.replaceChildren(
          node(
            'p',
            'ch-hold',
            'Choose an assigned signal or ground lead in Wiring to edit its connector.',
          ),
        );
        return;
      }
      cursor.contact = l.target;
      const saved = l.disconnect;
      const revision = disconnectRevision(l);
      const size = (key: 'blade' | 'socket') =>
        select(
          key,
          widths.map((v) => [v, v]),
          saved?.[key],
        );
      const blade = size('blade'),
        socket = size('socket'),
        adapter = select(
          'adapter',
          adapters.map((a) => [a, a]),
          saved?.adapter,
        );
      const inputs = node('div', 'ch-fields');
      inputs.append(
        field('Switch tab', blade),
        field('Harness connector', socket),
        field('Adapter', adapter),
      );
      const message = node('p', 'ch-hold');
      message.role = 'status';
      const next = (): Disconnect => ({
        blade: widths[blade.selectedIndex] ?? 'unknown',
        socket: widths[socket.selectedIndex] ?? 'unknown',
        adapter: adapters[adapter.selectedIndex] ?? 'unknown',
        revision,
      });
      function sync() {
        if (l) message.textContent = disconnectCheck(l, next());
      }
      blade.onchange = socket.onchange = adapter.onchange = sync;
      if (saved) message.textContent = disconnectCheck(l, saved);
      else sync();
      const actions = node('div', 'ch-actions');
      const write = (d?: Disconnect) => {
        if (
          d &&
          saved?.revision === d.revision &&
          saved.blade === d.blade &&
          saved.socket === d.socket &&
          saved.adapter === d.adapter
        )
          return;
        const link = { ...l };
        delete link.installed;
        if (d) link.disconnect = d;
        else delete link.disconnect;
        save({ ...w, links: w.links.map((row) => (row.id === link.id ? link : row)) });
        root.querySelector<HTMLButtonElement>('#ch-save')?.focus({ preventScroll: true });
      };
      const apply = button('Save connector', () => write(next()), 'primary');
      apply.id = 'ch-save';
      actions.append(apply);
      if (saved) actions.append(button('Clear connector', () => write()));
      const associated =
        project.cabinet?.electronics?.leads.filter((a) => a.kind === 'signal' && a.link === l.id) ??
        [];
      area.replaceChildren(
        node(
          'p',
          '',
          total +
            ' of ' +
            group.wires.length +
            ' leads recorded · Wiring plug ' +
            (l.plug || 'unknown') +
            ' · Run ' +
            length(l.length) +
            ' · Slack ' +
            length(l.slack),
        ),
        ...(associated.length
          ? associated.map((a) =>
              node('p', '', [a.harness, a.connector, cableText(a)].filter(Boolean).join(' · ')),
            )
          : [node('p', '', 'Signal harness unknown in Electronics.')]),
        inputs,
        message,
        actions,
      );
    }
    leads.onchange = edit;
    edit();
  }
  pick.onchange = draw;
  block.append(fields, area);
  draw();
  return block;
}

const latest = new WeakMap<HTMLElement, ArtProject>();

export function controllerHardware(
  project: ArtProject,
  unit: Unit,
  root: HTMLElement,
  save: (w: Wiring) => void,
  cursor: { contact: string },
): void {
  latest.set(root, project);
  const live = () => latest.get(root) ?? project;
  const w = project.wiring ?? { boards: [], links: [] };
  const positions = hardwarePositions(project);
  const grid = node('div', 'ch-grid');
  for (const position of positions) grid.append(mountCard(position, project, w, unit, save));
  if (!positions.length)
    grid.append(
      node(
        'p',
        '',
        'Mount an enclosure or dock in Cabinet to compare installed PCBs and the USB path for each controller.',
      ),
    );
  const orphan = node('div');
  for (const b of w.boards) {
    const m = b.mount;
    if (!m || positions.some((p) => p.encoder === b && p.panel.id === m.panel)) continue;
    orphan.append(
      node(
        'p',
        'ch-hold',
        b.name + ' · Missing or changed controller position. Budget keeps this link separate.',
      ),
      button('Unlink ' + b.name, () => {
        save(unlinkEncoder(w, b.id));
        document.getElementById('controller-tab-hardware')?.focus();
      }),
    );
  }
  const panels = wirePanels(project).sort(
    (a, b) => Number(a.id === 'controller') - Number(b.id === 'controller'),
  );
  const notice = node('p', 'ch-hold');
  notice.id = 'ch-tool-status';
  notice.role = 'status';
  notice.hidden = true;
  const fail = (label: string, err: unknown) => {
    if (!root.isConnected || live() !== project) return;
    notice.textContent = `Could not open ${label}: ${err instanceof Error && err.message ? err.message : 'Try again.'}`;
    notice.hidden = false;
  };
  const catalog = button('Browse encoders & harnesses', () => {
    notice.hidden = true;
    void import('./catalog-browser.mjs')
      .then(({ openCatalogBrowser }) =>
        catalog.isConnected && root.isConnected && live() === project
          ? openCatalogBrowser({ category: 'encoder', trigger: catalog })
          : undefined,
      )
      .catch((err: unknown) => fail('Catalog Browser', err));
  });
  catalog.id = 'ch-catalog';
  const encoderStudio = button(
    'Encoder & harness…',
    () => {
      notice.hidden = true;
      void import('./encoder-studio.mjs')
        .then(({ openEncoderStudio }) =>
          encoderStudio.isConnected && root.isConnected && live() === project
            ? openEncoderStudio(
                live,
                (next) => {
                  if (root.isConnected && live() === project) save(next);
                },
                unit,
                panels[0]?.id ?? '',
                encoderStudio,
              )
            : undefined,
        )
        .catch((err: unknown) => fail('Encoder & Harness Studio', err));
    },
    'primary',
  );
  encoderStudio.id = 'hw-encoder-studio';
  const tools = node('div', 'ch-actions');
  tools.append(encoderStudio, catalog);
  root.replaceChildren(
    node('h2', '', 'Controller hardware'),
    node(
      'p',
      '',
      'Link only the boards you can identify. Edit the USB path in Electronics. Check actual pin order, connector fit and service travel before installation.',
    ),
    tools,
    notice,
    grid,
    orphan,
    switches(root, cursor, panels, w, save, project, unit),
  );
}
