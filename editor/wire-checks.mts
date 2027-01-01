import {
  isDormantTarget,
  type Link,
  type WirePanel,
  type Wiring,
  type WiringCheck,
  type WireKind,
  type Terminal,
} from './wire-model.mjs';

function partId(link: Link) {
  return link.target.slice(0, link.target.lastIndexOf(':'));
}
function ground(link: Link) {
  return link.target.endsWith(':ground');
}

// Return paths stay on the selected board. An unrelated branch sharing a
// common terminal is not in series with this switch.
export function traceWire(w: Wiring, link: Link): string[] {
  const byId = new Map(w.links.map((row) => [row.id, row]));
  const ids = new Set([link.id]);
  const part = partId(link);
  for (const other of w.links) {
    if (other.board !== link.board || partId(other) !== part) continue;
    if (ground(link)) ids.add(other.id);
    if (!ground(other)) continue;
    let row: Link | undefined = other;
    const seen = new Set<string>();
    while (row?.board === link.board && ground(row) && !seen.has(row.id)) {
      ids.add(row.id);
      seen.add(row.id);
      row = byId.get(row.via);
    }
  }
  return [...ids];
}

function key(value: string) {
  return value.trim().toUpperCase();
}
function gpioKey(value: string) {
  return key(value).replace(/^(?:(?:GP(?:IO)?)[ _-]*)?0*(\d+)$/, '$1');
}
// Both ends of an ambiguous assignment need review, even when the first
// terminal is the only one wired. A different encoder has its own pin map.
function repeated(values: string[]) {
  const seen = new Set<string>(),
    duplicates = new Set<string>();
  for (const value of values) {
    if (!value) continue;
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }
  return duplicates;
}

export function wiringChecks(w: Wiring, panels: WirePanel[]): WiringCheck[] {
  const active = w.links.filter((l) => !isDormantTarget(l.target, panels));
  if (active.length !== w.links.length)
    return wiringChecks({ boards: w.boards, links: active }, panels);
  const result: WiringCheck[] = [];
  const targets = new Map(panels.flatMap((p) => p.targets.map((t) => [t.id, t] as const)));
  const boards = new Map(w.boards.map((b) => [b.id, b]));
  const terminals = new Map<string, Terminal>();
  const surfaces = new Map(panels.map((p) => [p.id, p]));
  const docks = new Map(panels.filter((p) => p.removalCable).map((p) => [p.id, p]));
  const wires = new Map(w.links.map((l) => [l.id, l]));
  const assigned = new Set<string>();
  const used = new Map<string, Link>();
  const pins = new Map<string, Link>();
  const tags = repeated(w.links.map((l) => key(l.tag)));
  const returns = new Map<string, Set<string>>();
  for (const b of w.boards) {
    const board = b.id;
    if (
      !b.revision.trim() ||
      !b.source.trim() ||
      !b.firmware.trim() ||
      !b.order.trim() ||
      !b.name.trim()
    )
      result.push({
        board,
        level: 'unknown',
        message:
          (b.name || 'Encoder') +
          ' · Check the board revision, firmware, source and numbering direction.',
      });
    const gpios = repeated(b.terminals.map((t) => gpioKey(t.gpio))),
      labels = repeated(b.terminals.map((t) => key(t.label)));
    for (const t of b.terminals) {
      terminals.set(board + ':' + t.id, t);
      const ref = { board, pin: t.id };
      const gpio = gpioKey(t.gpio),
        label = key(t.label);
      if (!label)
        result.push({
          ...ref,
          level: 'unknown',
          message: b.name + ' · Name the physical terminal.',
        });
      else if (labels.has(label))
        result.push({
          ...ref,
          level: 'conflict',
          message:
            b.name +
            ' · Repeated connector label ' +
            t.label +
            '. Give each terminal a distinct name.',
        });
      if (gpio && gpios.has(gpio))
        result.push({
          ...ref,
          level: 'conflict',
          message: b.name + ' · Duplicate GPIO ' + t.gpio + '. Check the physical pin map.',
        });
    }
  }
  for (const l of w.links) {
    assigned.add(l.target);
    if (ground(l)) {
      const id = partId(l);
      const set = returns.get(id) ?? new Set<string>();
      set.add(l.board);
      returns.set(id, set);
    }
  }
  for (const panel of panels) {
    if (panel.removalCable === 'connected' || panel.removalCable === 'disconnected') {
      const leads = w.links.filter((l) => targets.get(l.target)?.panel === panel.id);
      const first = leads[0];
      if (first) {
        const unnamed = leads.filter((l) => !l.plug.trim()).length;
        const review =
          panel.removalCable === 'connected'
            ? 'Cable stays attached during removal. Check slack through the entire lift.'
            : 'Unplug before removal. Check the harness labels before reconnecting.';
        result.push({
          level: 'note',
          target: first.target,
          link: first.id,
          message:
            panel.name +
            ' · ' +
            review +
            ' Check all ' +
            leads.length +
            ' assigned. Missing plug labels on ' +
            unnamed +
            '.',
        });
      }
    }
    for (const t of panel.targets) {
      if (t.kind === 'external') {
        result.push({
          target: t.id,
          level: 'unknown',
          message:
            panel.name +
            ' · ' +
            t.name +
            (t.label === 'Pedal interface'
              ? ' · Verify the pedal interface separately.'
              : ' · Verify the external steering interface separately.'),
        });
        continue;
      }
      if (t.unknownMechanisms)
        result.push({
          target: t.id,
          level: 'unknown',
          message:
            panel.name +
            ' · ' +
            t.name +
            ' · Confirm the mechanism count in Cabinet before relying on this coin switch.',
        });
      if (!t.optional && !assigned.has(t.id))
        result.push({
          target: t.id,
          level: 'unknown',
          message: panel.name + ' · ' + t.name + ' / ' + t.label + ' · Unconnected.',
        });
    }
  }
  for (const l of w.links) {
    const ref = { link: l.id, target: l.target, board: l.board, pin: l.pin };
    const add = (level: WiringCheck['level'], message: string) =>
      result.push({ ...ref, level, message: l.tag + ' · ' + message });
    const target = targets.get(l.target),
      board = boards.get(l.board);
    if (tags.has(key(l.tag)))
      add('conflict', 'Duplicate wire ID. Give every lead a distinct label.');
    const existing = used.get(l.target);
    if (existing) add('conflict', 'Control terminal also assigned to ' + existing.tag + '.');
    used.set(l.target, l);
    if (target?.kind === 'external') {
      add(
        'conflict',
        target.label === 'Pedal interface'
          ? 'A pedal interface cannot connect to a switch terminal.'
          : 'An external steering interface cannot connect to a switch terminal.',
      );
      continue;
    }
    if (!target) add('conflict', 'Control or panel removed. Reassign or disconnect this wire.');
    else {
      const panel = surfaces.get(target.panel);
      if (panel && l.route.length) {
        const { width, depth } = panel;
        if (
          l.route.some(
            (p) =>
              p.x < 0 ||
              p.y < 0 ||
              (width !== null && p.x > width) ||
              (depth !== null && p.y > depth),
          )
        )
          add(
            'conflict',
            'Route bends outside the panel are omitted from the diagram. Edit or clear the route.',
          );
        else if (width === null || depth === null)
          add('unknown', 'Enter the panel dimensions to check the route bends.');
      }
      if (target.x === null || target.y === null)
        add('unknown', 'Control location unknown. Check placement.');
      if (target.kind === 'signal' && !l.action.trim())
        add('unknown', 'Assign the logical action independently of the printed legend.');
      if (target.label === 'Interface')
        add(
          'unknown',
          'Verify the sensor interface and channel requirements. A row does not establish digital-switch compatibility.',
        );
    }
    if (!board) {
      add(
        l.board ? 'conflict' : 'unknown',
        l.board ? 'Encoder removed. Choose a replacement board.' : 'Select an encoder.',
      );
      continue;
    }
    if (
      target?.kind === 'signal' &&
      returns.has(partId(l)) &&
      !returns.get(partId(l))?.has(l.board)
    )
      add(
        'conflict',
        'The signal and its return use different encoders. Check the isolated harnesses.',
      );
    if (l.via) {
      if (l.pin)
        add('conflict', 'Select just one route through a direct terminal or a ground chain.');
      if (target?.kind !== 'ground' || !board.common)
        add(
          'conflict',
          'A shared ground chain requires a ground lead and a common-ground encoder.',
        );
      else {
        const seen = new Set([l.id]);
        let warned = false;
        let row: Link = l;
        while (row.via) {
          const parent = wires.get(row.via);
          if (!parent || targets.get(parent.target)?.kind !== 'ground') {
            add('conflict', 'Ground chain references a missing return or a non-ground wire.');
            break;
          }
          if (parent.board !== l.board) {
            add('conflict', 'Ground chain crosses encoders. Keep returns isolated.');
            break;
          }
          if (seen.has(parent.id)) {
            add('conflict', 'Ground chain has a cycle. Provide a path to a terminal.');
            break;
          }
          const id = targets.get(parent.target)?.panel;
          const dock = id && docks.get(id);
          if (dock && dock.id !== target.panel && !warned) {
            warned = true;
            add(
              'conflict',
              'Return goes through ' +
                dock.name +
                '. Unplugging that controller interrupts this path. Use an independent return.',
            );
          }
          seen.add(parent.id);
          row = parent;
        }
      }
      if (!l.pin) continue;
    }
    if (!l.pin) {
      add('unknown', 'Choose a terminal.');
      continue;
    }
    const id = l.board + ':' + l.pin,
      pin = terminals.get(id);
    if (!pin) {
      add('conflict', 'Pin missing on this board. Reassign the wire after a swap.');
      continue;
    }
    if (pin.status !== 'available')
      add(
        pin.status === 'unknown' ? 'unknown' : 'conflict',
        pin.label + ' is ' + pin.status + '. Confirm the pinout and firmware.',
      );
    if (target && target.kind !== pin.kind)
      add(
        'conflict',
        'Incompatible terminal. ' + target.label + ' needs ' + purpose[target.kind] + '.',
      );
    const other = pins.get(id);
    if (
      other &&
      !(board.common && pin.kind === 'ground' && target?.kind === 'ground' && ground(other))
    )
      add('conflict', 'Duplicate pin ' + pin.label + ' also used by ' + other.tag + '.');
    pins.set(id, l);
  }
  return result;
}
const purpose: Record<WireKind, string> = {
  signal: 'a signal input',
  ground: 'a return',
  power: 'a documented power terminal',
  lighting: 'a lighting terminal',
};
