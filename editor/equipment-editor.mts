import { editCabinetBoard } from './cabinet-board-editor.mjs';
import { displayStandSection, inspectStandSection } from './display-stand-editor.mjs';
import { maxBoards, profiles, type BoardPlacement } from './pcb-profile.mjs';
import { fieldGrid as fields, inspectorFields } from './desktop-dom.mjs';
import { shown, units, errorMessage, readout } from './dom.mjs';
import { cabinetVersion, type Cabinet } from './cabinet-model.mjs';
import { inspectEquipment, stockConflicts, type Result } from './equipment-checks.mjs';
import {
  emptyEquipment,
  equipmentExample,
  newDisplay,
  newCover,
  newMarquee,
  newModule,
  moduleKinds,
  isModuleKind,
  maxModules,
  reviewKey,
  validateEquipment,
  type Equipment,
  type Size,
  type Body,
  type Rectangle,
  type Datum,
  type Zone,
  type Measurement,
} from './equipment-model.mjs';
import type { EquipmentView } from './equipment-view.mjs';
import type { Fit } from './mount-fit.mjs';

interface Actions {
  electronics: HTMLButtonElement;
  example: (data: Equipment, apply: () => void) => void;
  commit: (doc: Cabinet) => void;
  task: (fn: () => Promise<void>) => void;
  draw: () => void;
  say: (msg: string, bad: boolean) => void;
  inspect: (index: number, action: 'remove' | 'lid' | 'seated', t: number) => void;
}
function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function button(label: string, run: () => void, pressed?: boolean) {
  const b = node('button', label);
  b.type = 'button';
  b.onclick = run;
  if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
  return b;
}
function row(...elements: HTMLElement[]) {
  const group = node('div');
  group.className = 'eq-row';
  group.append(...elements);
  return group;
}
const distance = (n: number) => shown(n) + ' ' + units();
const titles = ['Display', 'Bezel', 'Marquee', 'Devices', 'Review'] as const;
const priority = { conflict: 0, 'possible conflict': 1, unknown: 2, 'within entered limits': 3 };

export function equipmentEditor(tab: HTMLElement, actions: Actions) {
  const settings: EquipmentView = {
    hidden: new Set(),
    boardAlerts: new Set(),
    spaces: false,
    inside: false,
    move: null,
    travel: 0,
  };
  const center = node('div'),
    stock = node('p'),
    status = node('div'),
    report = node('div'),
    record = node('p');
  stock.id = 'eq-stock';
  stock.setAttribute('role', 'status');
  const open = new Set<string>();
  type FocusKey = { selectId: string } | { label: string; section: string; device: string };
  function fieldKey(el: Element): FocusKey | undefined {
    if (el instanceof HTMLSelectElement && el.id) return { selectId: el.id };
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const label = el.closest('label')?.firstChild?.textContent?.trim();
      if (!label) return undefined;
      return {
        label,
        section:
          el.closest('details')?.querySelector(':scope > summary')?.textContent?.trim() ?? '',
        device: el.closest<HTMLElement>('[data-device]')?.dataset['device'] ?? '',
      };
    }
    return undefined;
  }
  let current: (typeof titles)[number] = 'Display',
    editing: Cabinet | undefined,
    lastEdited: FocusKey | undefined,
    standUpdate: ((doc: Cabinet) => void) | undefined,
    latest: Cabinet,
    latestFit: Fit | null,
    version = 0;
  tab.addEventListener(
    'change',
    (event) => {
      if (event.target instanceof Element) lastEdited = fieldKey(event.target);
    },
    true,
  );
  function move(owner: 'marquee' | 'cover', fraction: number) {
    settings.move = owner;
    settings.travel = fraction;
    settings.hidden.delete(owner);
    actions.draw();
  }
  function results(doc: Cabinet, fit: Fit | null) {
    const e = doc.equipment ?? emptyEquipment();
    const rev = ++version;
    if (e.review) {
      record.textContent = 'Checking measurements…';
      void reviewKey(doc)
        .then((key) => {
          if (version === rev)
            record.textContent =
              key === e.review
                ? 'Recorded dimensions are current.'
                : 'Dimensions changed · recheck measurements.';
        })
        .catch(() => {
          if (version === rev) record.textContent = 'Unable to check recorded dimensions.';
        });
    } else record.textContent = 'No dimensions recorded for comparison.';
    const results = inspectEquipment(doc.shell, e, fit, !!doc.mount, doc).sort(
      (a, b) => priority[a.status] - priority[b.status],
    );
    settings.boardAlerts = new Set(
      results.filter((r) => priority[r.status] < 2).flatMap((r) => r.boards ?? []),
    );
    const total = (p: number) => results.filter((r) => priority[r.status] === p).length;
    const summary = total(0) + ' conflicts · ' + total(1) + ' possible · ' + total(2) + ' unknown';
    status.replaceChildren(node('p', summary));
    if (e.review || current === 'Review') status.append(record);
    if (e.source.startsWith('Worked example')) status.append(node('p', e.source));
    status.classList.toggle('eq-warn', !!(total(0) || total(1)));
    if (current !== 'Review') return;
    report.replaceChildren();
    function show(r: Result) {
      const card = node('div');
      card.className = 'eq-result';
      const text = [r.label, r.status];
      if (r.gap !== undefined) text.push('gap ' + distance(r.gap));
      if (r.worst !== undefined) text.push('worst ' + distance(r.worst));
      if (r.limit !== undefined) text.push('required ' + distance(r.limit));
      const t = r.fraction;
      if (t !== undefined) {
        const label = 'Inspect ' + (r.action ?? 'removal') + ' at ' + Math.round(t * 100) + '%';
        card.append(
          button(label, () => {
            if (r.station !== undefined && r.action) actions.inspect(r.station, r.action, t);
            else if (r.owner === 'cover' || r.owner === 'marquee') move(r.owner, t);
          }),
        );
      }
      card.prepend(node('p', text.join(' · ')));
      if (priority[r.status] < 2) card.classList.add('eq-warn');
      return card;
    }
    for (const [index, title] of [
      'Conflicts',
      'Possible conflicts',
      'Unknowns',
      'Within entered limits',
    ].entries()) {
      const rows = results.filter((r) => priority[r.status] === index);
      if (!rows.length) continue;
      const group = node('details');
      group.open = index < 2;
      group.append(node('summary', title + ' · ' + rows.length), ...rows.map(show));
      report.append(group);
    }
  }
  function render(c: Cabinet, fit: Fit | null, rollback = false) {
    const messages = stockConflicts(c, c.shell).map(
      ({ name, short }) => name + ' exceeds the inside width by ' + distance(short) + '.',
    );
    stock.hidden = !messages.length;
    stock.textContent =
      messages.join(' ') + ' Check both stock thicknesses and support for any overhang.';
    if (latest?.id !== c.id) {
      settings.hidden.clear();
      settings.spaces = settings.inside = false;
      settings.move = null;
      current = 'Display';
      open.clear();
    }
    if (!c.equipment?.display) settings.hidden.delete('display');
    if (!c.equipment?.display?.stand) settings.hidden.delete('stand');
    if (!c.equipment?.display?.cover) {
      settings.hidden.delete('cover');
      if (settings.move === 'cover') settings.move = null;
    }
    if (!c.equipment?.marquee) {
      settings.hidden.delete('marquee');
      if (settings.move === 'marquee') settings.move = null;
    }
    latest = c;
    latestFit = fit;
    // Preserve focus and the next click when a measurement commits on blur.
    // v13 cabinets clone the shell wrapper in seedGeometry while keeping equipment identical.
    if (!rollback && editing && c.equipment === editing.equipment) {
      results(c, fit);
      standUpdate?.(c);
      return;
    }
    for (const group of tab.querySelectorAll('details')) {
      const title = group.querySelector(':scope > summary')?.textContent;
      if (!title) continue;
      if (group.open) open.add(title);
      else open.delete(title);
    }
    const active = document.activeElement;
    const restore =
      rollback &&
      lastEdited &&
      (active === document.body || (active instanceof Element && tab.contains(active)))
        ? lastEdited
        : active instanceof Element && tab.contains(active)
          ? fieldKey(active)
          : undefined;
    standUpdate = undefined;
    const scroll = tab.parentElement?.scrollTop ?? 0;
    const e = structuredClone(c.equipment ?? emptyEquipment());
    const d = e.display,
      m = e.marquee;
    function save(field = false) {
      try {
        const equipment = validateEquipment(e);
        const next: Cabinet = {
          ...latest,
          schemaVersion: cabinetVersion({ ...latest, equipment }),
          equipment,
        };
        editing = field ? next : undefined;
        actions.commit(next);
      } catch (err) {
        render(latest, latestFit, true);
        actions.say(errorMessage(err), true);
      } finally {
        editing = undefined;
      }
    }
    function refresh() {
      render(latest, latestFit);
      actions.draw();
    }
    function navigate(name: typeof current) {
      current = name;
      render(latest, latestFit);
      if (tab.parentElement) tab.parentElement.scrollTop = 0;
    }
    center.replaceChildren();
    if (c.surfaces?.preview && !c.mount)
      center.append(
        row(
          button(
            'Center in opening',
            () => {
              e.center = 'opening';
              save();
            },
            e.center === 'opening',
          ),
          button(
            'Center on cabinet',
            () => {
              e.center = 'cabinet';
              save();
            },
            e.center === 'cabinet',
          ),
        ),
      );
    const { amount, note } = inspectorFields(
      () => save(true),
      (label) => {
        render(latest, latestFit, true);
        actions.say('Check ' + label + '.', true);
      },
      true,
    );
    function size(s: Size) {
      return fields(
        amount('Width', s.width, (n) => (s.width = n)),
        amount('Height', s.height, (n) => (s.height = n)),
        amount('Depth', s.depth, (n) => (s.depth = n)),
      );
    }
    function body(b: Body) {
      const exact = node('details');
      const stored = node('p');
      exact.append(node('summary', 'Exact tilt'), stored);
      function showTilt() {
        exact.hidden = b.tilt === null || Number(readout(b.tilt)) === b.tilt;
        stored.textContent = b.tilt === null ? '' : b.tilt + '°';
      }
      showTilt();
      return [
        size(b),
        node(
          'p',
          'Front center from the outside left, rear and floor. Positive tilt tips the top back.',
        ),
        fields(
          amount('From left', b.x, (n) => (b.x = n)),
          amount('From rear', b.y, (n) => (b.y = n)),
          amount('From floor', b.z, (n) => (b.z = n)),
          amount(
            'Tilt (°)',
            b.tilt,
            (n) => {
              b.tilt = n;
              showTilt();
            },
            true,
          ),
        ),
        exact,
      ];
    }
    function rect(r: Rectangle) {
      return fields(
        amount('Width', r.width, (n) => (r.width = n)),
        amount('Height', r.height, (n) => (r.height = n)),
        amount('Right offset', r.x, (n) => (r.x = n)),
        amount('Up offset', r.up, (n) => (r.up = n)),
      );
    }
    function datum(r: Datum) {
      return fields(
        amount('Right offset', r.x, (n) => (r.x = n)),
        amount('Up offset', r.up, (n) => (r.up = n)),
        amount('Behind face', r.behind, (n) => (r.behind = n)),
      );
    }
    function details(title: string, ...items: HTMLElement[]) {
      const group = node('details');
      group.open = open.has(title);
      group.append(node('summary', title), ...items);
      group.ontoggle = () => {
        if (!group.isConnected) return;
        if (group.open) open.add(title);
        else open.delete(title);
      };
      return group;
    }
    function zone(title: string, z: Zone) {
      return details(
        title,
        node(
          'p',
          'Front center relative to the equipment face. Negative depth offset points toward the player.',
        ),
        size(z),
        datum(z),
      );
    }
    function visibility(owner: string) {
      return button(settings.hidden.has(owner) ? 'Show in view' : 'Hide in view', () => {
        if (settings.hidden.has(owner)) settings.hidden.delete(owner);
        else settings.hidden.add(owner);
        refresh();
      });
    }
    function travel(owner: 'marquee' | 'cover', length: Measurement) {
      const label = node('label'),
        range = node('input');
      range.type = 'range';
      range.min = '0';
      range.max = '100';
      range.step = '1';
      range.value = String(settings.move === owner ? Math.round(settings.travel * 100) : 0);
      const title = node('span', 'Removal · ' + range.value + '%');
      range.oninput = () => {
        title.textContent = 'Removal · ' + range.value + '%';
        move(owner, range.valueAsNumber / 100);
      };
      label.append(title, range);
      label.hidden = length === null;
      label.dataset['travel'] = owner;
      return label;
    }
    function pull(obj: { pull: Measurement }, owner: 'marquee' | 'cover') {
      return amount('Removal distance', obj.pull, (n) => {
        obj.pull = n;
        const el = tab.querySelector<HTMLElement>('[data-travel="' + owner + '"]');
        if (el) el.hidden = n === null;
      });
    }
    tab.replaceChildren(
      row(actions.electronics),
      row(...titles.map((title) => button(title, () => navigate(title), current === title))),
    );
    const hasGear = d ?? m ?? (e.modules.length || e.boards?.length);
    if (!hasGear) {
      settings.move = null;
    }
    if (!hasGear && current !== 'Review')
      tab.append(
        button('Look inside', toggleInside, settings.inside),
        node(
          'p',
          'Enter your own measurements or explore a 34 × 20 × 3 in display with a removable bezel and sign.',
        ),
        button('Try worked example', () =>
          actions.example(e, () => {
            const example = equipmentExample();
            e.display = example.display;
            e.marquee = example.marquee;
            e.source = example.source;
            settings.hidden.clear();
            current = 'Display';
            save();
          }),
        ),
      );
    else
      tab.append(
        row(
          button('Look inside', toggleInside, settings.inside),
          button(
            'Show spaces',
            () => {
              settings.spaces = !settings.spaces;
              refresh();
            },
            settings.spaces,
          ),
        ),
        status,
      );
    tab.append(node('p', 'Dimensions in ' + units() + ' · Blank means unknown.'));
    if (current === 'Display') {
      if (!d)
        tab.append(
          button('Add display', () => {
            e.display = newDisplay();
            save();
          }),
        );
      else {
        const model = note('Model', d.model, (n) => (d.model = n));
        model.dataset['displayHousing'] = '';
        const standUi = displayStandSection({
          cabinet: () => latest,
          display: d,
          open,
          amount,
          note,
          details,
          save,
          fallback: () => tab.querySelector<HTMLElement>('select, button, input') ?? tab,
        });
        standUpdate = standUi.update;
        tab.append(
          ...standUi.nodes,
          node('h2', 'Display housing'),
          model,
          ...body(d.body),
          node('p', 'Measure offsets from the center of the front face.'),
          details('Illuminated area', rect(d.active)),
          details('Mount datum', datum(d.datum)),
          zone('Bracket', d.bracket),
          zone('Plug and cable', d.plug),
          zone('Button access', d.button),
          zone('Vent space', d.vent),
          zone('Tool access', d.tool),
          details(
            'Mounting evidence',
            amount('Mass (kg)', d.mass, (n) => (d.mass = n), true),
            note('Bracket compatibility', d.compatibility, (n) => (d.compatibility = n)),
            note('Rated orientation', d.orientation, (n) => (d.orientation = n)),
            note('Attachment reference', d.attachment, (n) => (d.attachment = n)),
          ),
          row(
            visibility('display'),
            button(d.stand ? 'Remove display, bezel and stand' : 'Remove display and bezel', () => {
              e.display = null;
              save();
            }),
          ),
        );
      }
    }
    if (current === 'Bezel') {
      const cover = d?.cover;
      if (!d) tab.append(button('Set up display first', () => navigate('Display')));
      else if (!cover)
        tab.append(
          button('Add bezel', () => {
            d.cover = newCover();
            save();
          }),
        );
      else
        tab.append(
          node('h2', 'Removable bezel'),
          node(
            'p',
            'Both centers are offsets from the display center. The bezel follows the screen tilt.',
          ),
          rect(cover.size),
          node('h2', 'Opening'),
          rect(cover.opening),
          fields(
            amount('Thickness', cover.thickness, (n) => (cover.thickness = n)),
            amount('Face gap', cover.gap, (n) => (cover.gap = n)),
            pull(cover, 'cover'),
          ),
          travel('cover', cover.pull),
          note('Retention', cover.retention, (n) => (cover.retention = n)),
          row(
            visibility('cover'),
            button('Remove bezel', () => {
              d.cover = null;
              save();
            }),
          ),
        );
    }
    if (current === 'Marquee') {
      if (!m)
        tab.append(
          button('Add marquee', () => {
            e.marquee = newMarquee();
            save();
          }),
        );
      else {
        const i = m[m.mode];
        const insert = note('Insert name', i.label, (n) => (i.label = n));
        const power = amount('Power space', i.power, (n) => (i.power = n));
        insert.dataset['insert'] = 'true';
        power.dataset['power'] = 'true';
        tab.append(
          node('h2', 'Marquee bay'),
          ...body(m.body),
          node('h2', 'Centered insert'),
          row(
            ...(['printed', 'screen'] as const).map((k) =>
              button(
                k === 'printed' ? 'Printed' : 'Screen',
                () => {
                  m.mode = k;
                  settings.move = null;
                  save();
                },
                m.mode === k,
              ),
            ),
          ),
          insert,
          size(i),
          fields(
            power,
            amount('Air space', i.air, (n) => (i.air = n)),
            pull(i, 'marquee'),
          ),
          travel('marquee', i.pull),
          note('Retention', i.retention, (n) => (i.retention = n)),
          row(
            visibility('marquee'),
            button('Remove marquee', () => {
              e.marquee = null;
              save();
            }),
          ),
        );
      }
    }
    if (current === 'Devices') {
      tab.append(node('h2', 'Add equipment'));
      if (e.modules.length < maxModules)
        tab.append(
          row(
            ...Object.entries(moduleKinds).map(([key, label]) =>
              button(label, () => {
                if (!isModuleKind(key)) return;
                const part = newModule(key);
                e.modules.unshift(part);
                open.add(part.label + ' · 1');
                save();
              }),
            ),
          ),
        );
      function edit(board?: BoardPlacement) {
        const source = latest;
        editCabinetBoard(
          source.shell,
          e,
          board,
          (boards, id) => {
            if (source !== latest) {
              actions.say('Cabinet changed. Reopen the board to edit it.', true);
              return;
            }
            e.boards = boards;
            settings.inside = true;
            settings.hidden.delete(id);
            save();
            tab.querySelector<HTMLButtonElement>('[data-edit-board="' + id + '"]')?.focus();
          },
          source,
        );
      }
      tab.append(node('h2', 'Controller boards'));
      if ((e.boards?.length ?? 0) < maxBoards) tab.append(button('Add RP2040 board', () => edit()));
      if (e.boards?.length)
        tab.append(
          node(
            'p',
            'Dashed bodies show minimum bounds. A heavy red edge flags a board for review. Use Show spaces for measured plugs, cable bends and removal.',
          ),
        );
      for (const board of e.boards ?? []) {
        const action = button('Edit board', () => edit(board));
        action.dataset['editBoard'] = board.id;
        tab.append(
          node('h3', board.label),
          node(
            'p',
            profiles[board.profile].title +
              ' · ' +
              board.turn +
              '° · X / Y / Z ' +
              [board.x, board.y, board.z].map(distance).join(' / '),
          ),
          row(
            action,
            visibility(board.id),
            button('Remove board', () => {
              e.boards = e.boards?.filter((b) => b.id !== board.id) ?? [];
              if (!e.boards.length) delete e.boards;
              settings.hidden.delete(board.id);
              save();
            }),
          ),
        );
      }
      for (const [index, part] of e.modules.entries()) {
        const service = zone('Service space', part.service);
        service.dataset['serviceSpace'] = '';
        const device = details(
          part.label + ' · ' + (index + 1),
          note('Device name', part.label, (n) => (part.label = n)),
          ...body(part.body),
          service,
          row(
            visibility(part.id),
            button('Remove device', () => {
              e.modules.splice(index, 1);
              save();
            }),
          ),
        );
        device.dataset['device'] = part.id;
        tab.append(device);
      }
    }
    if (current === 'Review') {
      tab.append(
        node('h2', 'Measurements'),
        note('Measurement source', e.source, (n) => (e.source = n)),
        fields(
          amount('Required gap', e.gap, (n) => (e.gap = n)),
          amount('Per-face tolerance', e.tolerance, (n) => (e.tolerance = n)),
        ),
        button('Record dimensions', () =>
          actions.task(async () => {
            e.review = await reviewKey({ ...latest, equipment: e });
            save();
          }),
        ),
        node(
          'p',
          'Records changes for comparison. Hidden parts still count. Check hardware, retention and support separately.',
        ),
        report,
      );
    }
    results(c, fit);
    if (tab.parentElement) tab.parentElement.scrollTop = scroll;
    if (restore && !document.querySelector('dialog[open]')) {
      const target =
        'selectId' in restore
          ? document.getElementById(restore.selectId)
          : Array.from(tab.querySelectorAll<HTMLElement>('input, textarea')).find((el) => {
              const key = fieldKey(el);
              return (
                key !== undefined &&
                !('selectId' in key) &&
                key.label === restore.label &&
                key.section === restore.section &&
                key.device === restore.device
              );
            });
      if (target instanceof HTMLElement && tab.contains(target))
        target.focus({ preventScroll: true });
    }
  }
  function toggleInside() {
    settings.inside = !settings.inside;
    render(latest, latestFit);
    actions.draw();
  }

  // Resolve a stable owner after redrawing, even if another item has the
  // same visible name. The normal tabs and fields remain keyboard accessible.
  function inspect(owner: string, role: string, name: string) {
    current =
      owner === 'display' || owner === 'stand'
        ? 'Display'
        : owner === 'cover'
          ? 'Bezel'
          : owner === 'marquee'
            ? 'Marquee'
            : 'Devices';
    render(latest, latestFit);
    let group: HTMLElement = tab;
    if (current === 'Devices') {
      const board = tab.querySelector<HTMLButtonElement>('[data-edit-board="' + owner + '"]');
      if (board) {
        board.focus();
        board.click();
        return;
      }
      const device = tab.querySelector<HTMLDetailsElement>('[data-device="' + owner + '"]');
      if (!device) return;
      device.open = true;
      group = device;
      const service = device.querySelector<HTMLDetailsElement>('[data-service-space]');
      if (role === 'space' && service) {
        service.open = true;
        group = service;
      }
    } else if (current === 'Display') {
      const section =
        owner === 'stand'
          ? inspectStandSection(role, name)
          : new Map([
              ['Active image', 'Illuminated area'],
              ['Bracket', 'Bracket'],
              ['Connector', 'Plug and cable'],
              ['Controls', 'Button access'],
              ['Vent', 'Vent space'],
              ['Tool', 'Tool access'],
            ]).get(name);
      const detail = Array.from(tab.querySelectorAll('details')).find(
        (d) => d.querySelector('summary')?.textContent === section,
      );
      if (detail) {
        if (section) open.add(section);
        detail.open = true;
        group = detail;
      } else if (owner === 'display') {
        group = tab.querySelector<HTMLElement>('[data-display-housing]') ?? tab;
      }
    } else if (current === 'Marquee' && role !== 'bay') {
      group =
        tab.querySelector<HTMLElement>(role === 'space' ? '[data-power]' : '[data-insert]') ?? tab;
    }
    const input = group.querySelector('input');
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: 'nearest' });
  }
  return { settings, stock, center, render, toggleInside, inspect };
}
