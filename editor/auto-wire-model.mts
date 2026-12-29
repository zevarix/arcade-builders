import {
  gpEncoder,
  wiringChecks,
  type Encoder,
  type Link,
  type Terminal,
  type WirePanel,
  type WireTarget,
  type Wiring,
} from './wire-model.mjs';

export interface WireGroup {
  id: string;
  name: string;
  panel: WirePanel;
  targets: WireTarget[];
}
export interface WireChoice {
  group: string;
  board: string;
  chain: boolean;
  prefix: string;
}
export interface WireProposal {
  wiring: Wiring;
  added: Link[];
  updated: Link[];
  planned: Link[];
  holds: string[];
}

// All four stick directions use one return. A two-mechanism door has
// separate returns, so each switch can go to a different player.
function contact(target: WireTarget) {
  return target.id.slice(0, target.id.lastIndexOf(':'));
}

export function wireGroups(panels: WirePanel[]): WireGroup[] {
  const groups = new Map<string, WireGroup>();
  for (const panel of panels) {
    for (const target of panel.targets) {
      let { id, name } = panel;
      if (target.station) {
        id += ':' + target.station.id;
        name += ' · ' + target.station.name;
      } else if (panel.id.startsWith('parts:')) {
        id = contact(target);
        name += ' · ' + target.name;
        if (target.label.startsWith('Coin switch ')) name += ' · ' + target.label;
      }
      const group: WireGroup = groups.get(id) ?? { id, name, panel, targets: [] };
      group.targets.push(target);
      groups.set(id, group);
    }
  }
  return [...groups.values()];
}

export function isLocked(link: Link): boolean {
  return (
    !!link.disconnect ||
    !!link.installed ||
    !link.auto ||
    !!link.route.length ||
    link.length !== null ||
    link.slack !== null
  );
}

const key = (text: string) => text.trim().toUpperCase();
const actions = ['B1', 'B2', 'B3', 'B4', 'R1', 'R2', 'L1', 'L2'];
const alias = new Map([
  ['LP', 'B3'],
  ['MP', 'B4'],
  ['HP', 'R1'],
  ['LK', 'B1'],
  ['MK', 'B2'],
  ['HK', 'R2'],
  ['COIN', 'S1'],
  ['START', 'S2'],
]);

function role(target: WireTarget) {
  if (target.unknownMechanisms || target.label === 'Interface') return '';
  if (/^(Up|Down|Left|Right)$/.test(target.label)) return target.label;
  if (/^Coin switch( [12])?$/.test(target.label)) return 'Coin';
  return target.role?.trim() ?? '';
}

// These are reviewable host-action suggestions. Never assign the next free
// GPIO just because a button has an unfamiliar legend.
export function picoAction(input: string) {
  const name = key(input);
  const number = /^(?:ACTION |BUTTON |B)([1-8])$/.exec(name);
  if (number) return actions[Number(number[1]) - 1];
  return (
    alias.get(name) ?? (/^(UP|DOWN|LEFT|RIGHT|[LR][123]|[AS][12])$/.test(name) ? name : undefined)
  );
}

function checkBoard(board: Encoder, reference: Encoder, chain: boolean) {
  if (chain && !board.common) return 'A chain requires documented common ground.';
  const issue = wiringChecks({ boards: [board], links: [] }, [])[0];
  if (issue) return issue.message;
  // A renamed Pico still uses the pinned map. A changed pin number, GPIO,
  // source or numbering order must not silently inherit the defaults.
  if (board.source === reference.source || board.firmware === reference.firmware) {
    if (
      board.source !== reference.source ||
      board.revision !== reference.revision ||
      board.firmware !== reference.firmware ||
      board.order !== reference.order ||
      board.common !== reference.common ||
      board.terminals.length !== reference.terminals.length ||
      !reference.terminals.every((expected, index) => {
        const pin = board.terminals[index];
        return (
          pin?.label === expected.label &&
          pin.gpio === expected.gpio &&
          pin.kind === expected.kind &&
          (expected.status === 'available' || pin.status === expected.status)
        );
      })
    )
      return 'Check the changed Pico pin map against its source.';
  }
  return '';
}

function inputPin(board: Encoder, target: WireTarget, pico: boolean) {
  const input = role(target);
  if (!input) return;
  const action = pico ? picoAction(input) : key(input);
  if (!action) return;
  const matches = board.terminals.filter(
    (pin) =>
      pin.kind === 'signal' &&
      (pico ? key(pin.label.split(' · ')[1] ?? '') : key(pin.label)) === action,
  );
  const pin = matches[0];
  return matches.length === 1 && pin?.status === 'available' ? pin : undefined;
}

function unique(base: string, used: Set<string>) {
  let value = base;
  let n = 1;
  while (used.has(value)) value = base + '-' + ++n;
  used.add(value);
  return value;
}

function newLead(
  target: WireTarget,
  plug: string,
  ids: Set<string>,
  tags: Set<string>,
): Omit<Link, 'board' | 'pin' | 'via' | 'action' | 'plug'> {
  const signal = target.kind === 'signal';
  return {
    id: unique('auto-' + target.id.replaceAll(':', '-').slice(-80), ids),
    auto: true,
    target: target.id,
    tag: unique(key(plug) + (signal ? '-S' : '-G'), tags),
    color: signal ? '#2467bb' : '#475569',
    route: [],
    length: null,
    slack: null,
  };
}

function isDock(group: WireGroup) {
  return group.panel.id.startsWith('dock:') || !!group.panel.removalCable;
}

function defaultPlug(group: WireGroup, groups: WireGroup[], choice: WireChoice) {
  return choice.prefix.trim() || 'J' + (groups.indexOf(group) + 1);
}

function groupInputs(
  group: WireGroup,
  board: Encoder,
  pico: boolean,
  byTarget: Map<string, Link>,
  hold: (message: string) => void,
) {
  const inputs = new Map<string, Terminal>();
  const contacts = new Map<string, WireTarget[]>();
  const claimed = new Set<string>(),
    ambiguous = new Set<string>();
  for (const target of group.targets) {
    if (target.kind !== 'ground' && target.kind !== 'signal') {
      if (!target.optional && !byTarget.has(target.id))
        hold(target.name + ' · Verify ' + target.label + ' separately.');
      continue;
    }
    const id = contact(target);
    const list = contacts.get(id) ?? [];
    list.push(target);
    contacts.set(id, list);
    if (target.kind !== 'signal') continue;
    const pin = inputPin(board, target, pico);
    if (!pin) continue;
    inputs.set(target.id, pin);
    if (claimed.has(pin.id)) ambiguous.add(pin.id);
    claimed.add(pin.id);
  }
  return { inputs, contacts, ambiguous };
}

export function proposeWiring(
  current: Wiring,
  panels: WirePanel[],
  choices: WireChoice[],
): WireProposal {
  const groups = wireGroups(panels);
  const wiring = structuredClone(current);
  const added: Link[] = [],
    updated: Link[] = [],
    planned: Link[] = [],
    holds: string[] = [];
  let byTarget = new Map(wiring.links.map((l) => [l.target, l]));
  let ids = new Set(wiring.links.flatMap((l) => [l.id, l.via]));
  let tags = new Set(wiring.links.map((l) => key(l.tag)));
  const owners = new Map<string, WireGroup>();
  const reference = gpEncoder();
  const checks = wiringChecks(current, panels);
  const blocked = new Set(checks.filter((c) => c.level !== 'note').map((c) => c.link));
  for (const group of groups) for (const target of group.targets) owners.set(target.id, group);
  for (const link of wiring.links) {
    if (!owners.has(link.target))
      holds.push(link.tag + ' · Control removed. Review the existing lead.');
  }
  for (const choice of choices) {
    if (!groups.some((g) => g.id === choice.group))
      holds.push('Control group removed. Refresh the selection.');
  }

  for (const group of groups) {
    const picks = choices.filter((choice) => choice.group === group.id);
    const pick = picks[0];
    if (!pick) continue;
    const hold = (message: string) => holds.push(group.name + ' · ' + message);
    const board = wiring.boards.find((b) => b.id === pick.board);
    if (picks.length !== 1 || !board) {
      hold('Select one existing encoder.');
      continue;
    }
    const issue = checkBoard(board, reference, pick.chain);
    if (issue) {
      hold(issue);
      continue;
    }
    const plug = defaultPlug(group, groups, pick);
    if (plug.length > 48 || key(plug).length > 96 || /[\p{Cc}\u2028\u2029]/u.test(plug)) {
      hold('Use a single-line plug label up to 48 characters.');
      continue;
    }
    const isolated = (other?: WireGroup) =>
      other !== group && (isDock(group) || (!!other && isDock(other)));
    if (
      choices.some((c) => c.board === board.id && isolated(groups.find((g) => g.id === c.group))) ||
      wiring.links.some((l) => l.board === board.id && isolated(owners.get(l.target)))
    ) {
      hold('Use a separate encoder for each detachable controller.');
      continue;
    }
    if (
      choices.some((c) => {
        const other = groups.find((g) => g.id === c.group);
        return other && isolated(other) && key(defaultPlug(other, groups, c)) === key(plug);
      }) ||
      wiring.links.some((l) => key(l.plug) === key(plug) && isolated(owners.get(l.target)))
    ) {
      hold('Use a distinct plug label for each detachable controller.');
      continue;
    }
    // A dock slot has one removable harness. Stage it independently because
    // locks, changed actions and exhausted returns can block a late contact.
    const checkpoint = isDock(group)
      ? {
          links: new Map(byTarget),
          ids: new Set(ids),
          tags: new Set(tags),
          added: added.length,
          updated: updated.length,
          planned: planned.length,
        }
      : undefined;
    const { inputs, contacts, ambiguous } = groupInputs(
      group,
      board,
      board.source === reference.source,
      byTarget,
      hold,
    );

    // Plan a switch together with its return. A held or unavailable contact
    // cannot leave an orphan lead or become part of another switch's chain.
    let parent = '';
    for (const targets of contacts.values()) {
      const ground = targets.find((t) => t.kind === 'ground');
      const signals = targets.filter((t) => t.kind === 'signal');
      if (!ground || !signals.length) continue;
      const warn = (reason: string) => hold(ground.name + ' · ' + reason);
      const old = targets.flatMap((t) => byTarget.get(t.id) ?? []);
      if (
        old.some(
          (l) =>
            (isLocked(l) && (l.board !== board.id || blocked.has(l.id))) ||
            (l.estimate && l.board !== board.id),
        )
      ) {
        warn('Review the existing manual, measured or anchored leads before changing connections.');
        continue;
      }
      const free = (pin: Terminal, target: WireTarget) =>
        ![...byTarget.values()].some(
          (l) => l.board === board.id && l.pin === pin.id && l.target !== target.id,
        );
      const connections = new Map<WireTarget, string>();
      for (const signal of signals) {
        const previous = byTarget.get(signal.id);
        if (previous && isLocked(previous)) continue;
        const pin = inputs.get(signal.id);
        if (!pin || ambiguous.has(pin.id) || !free(pin, signal)) {
          warn(
            (role(signal) || signal.label) +
              ' · Check the action and choose a unique, available signal terminal.',
          );
          break;
        }
        connections.set(signal, pin.id);
      }
      if (
        connections.size + old.filter((l) => isLocked(l) && l.target !== ground.id).length !==
        signals.length
      )
        continue;
      const previousGround = byTarget.get(ground.id);
      if (!previousGround || !isLocked(previousGround)) {
        if (!parent) {
          const returns = board.terminals.filter(
            (t) => t.kind === 'ground' && t.status === 'available' && free(t, ground),
          );
          if (
            !board.common &&
            returns.length > 1 &&
            !returns.some((t) => t.id === previousGround?.pin)
          ) {
            warn('Match the isolated return to its switch manually.');
            continue;
          }
          const pin = returns.find((t) => t.id === previousGround?.pin) ?? returns[0];
          if (!pin) {
            warn('No unused return. Check the board, ground terminals and chain option.');
            continue;
          }
          connections.set(ground, pin.id);
        } else connections.set(ground, '');
      }
      if (byTarget.size + targets.length - old.length > 2048) {
        warn('Wiring limit reached.');
        continue;
      }
      for (const [target, pin] of connections) {
        const previous = byTarget.get(target.id);
        const next: Link = {
          ...(previous ?? newLead(target, plug, ids, tags)),
          board: board.id,
          pin,
          via: pin ? '' : parent,
          action: target.kind === 'signal' ? role(target) : '',
          plug,
        };
        if (previous && previous.plug !== plug) {
          next.tag = unique(key(plug) + (target.kind === 'signal' ? '-S' : '-G'), tags);
        }
        if (!previous) added.push(next);
        else if (
          previous.board !== next.board ||
          previous.pin !== next.pin ||
          previous.via !== next.via ||
          previous.plug !== next.plug ||
          previous.action !== next.action
        )
          updated.push(next);
        planned.push(next);
        byTarget.set(target.id, next);
        if (target.kind === 'ground' && pick.chain) parent = next.id;
      }
    }
    if (
      checkpoint &&
      [...byTarget.values()].some(
        (l) =>
          (owners.get(l.target) === group || l.target.startsWith(group.panel.id + ':')) &&
          (l.board !== board.id || key(l.plug) !== key(plug) || (!pick.chain && !!l.via)),
      )
    ) {
      byTarget = checkpoint.links;
      ids = checkpoint.ids;
      tags = checkpoint.tags;
      added.length = checkpoint.added;
      updated.length = checkpoint.updated;
      planned.length = checkpoint.planned;
      hold(
        'Keep the whole detachable harness on one encoder and plug. Review existing leads and available returns before changing it.',
      );
    }
  }
  wiring.links = [...byTarget.values()];
  // A rerun can affect an existing lead outside the selection through a
  // ground chain. Never disconnect that lead as a side effect of Apply.
  if (
    updated.length &&
    wiringChecks(wiring, panels).some(
      (c) =>
        c.level === 'conflict' &&
        !checks.some(
          (before) =>
            before.level === c.level && before.link === c.link && before.message === c.message,
        ),
    )
  ) {
    holds.push('Review dependent connections before changing the existing wiring.');
    return { wiring: structuredClone(current), added: [], updated: [], planned: [], holds };
  }
  return { wiring, added, updated, planned, holds };
}
