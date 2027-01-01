import {
  gpEncoder,
  isDormantTarget,
  wiringChecks,
  type Encoder,
  type Link,
  type Terminal,
  type WirePanel,
  type WireTarget,
  type Wiring,
} from './wire-model.mjs';
import {
  holdNextStep,
  holdTargetsSummary,
  specialtyRequirement,
  twinStickPicoAction,
  type WireHoldCategory,
  type WireHoldRecord,
} from './auto-wire-catalog.mjs';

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
  details: WireHoldRecord[];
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
  if (target.role?.trim()) return target.role.trim();
  if (/^(Up|Down|Left|Right)$/.test(target.label)) return target.label;
  if (/^Coin switch( [12])?$/.test(target.label)) return 'Coin';
  return '';
}

// These are reviewable host-action suggestions. Never assign the next free
// GPIO just because a button has an unfamiliar legend.
export function picoAction(input: string) {
  const name = key(input);
  const number = /^(?:ACTION |BUTTON |B)([1-8])$/.exec(name);
  if (number) return actions[Number(number[1]) - 1];
  return (
    alias.get(name) ??
    twinStickPicoAction(name) ??
    (/^(UP|DOWN|LEFT|RIGHT|[LR][123]|[AS][12])$/.test(name) ? name : undefined)
  );
}

function checkBoard(board: Encoder, reference: Encoder, chain: boolean) {
  if (chain && !board.common)
    return {
      category: 'missing-evidence' as const,
      message: 'A chain requires documented common ground.',
    };
  const issue = wiringChecks({ boards: [board], links: [] }, [])[0];
  if (issue) {
    return {
      category:
        issue.level === 'conflict' ? ('real-conflict' as const) : ('missing-evidence' as const),
      message: issue.message,
    };
  }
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
      return {
        category: 'missing-evidence' as const,
        message: 'Check the changed Pico pin map against its source.',
      };
  }
  return undefined;
}

interface PinMatch {
  pin?: Terminal;
  category?: WireHoldCategory;
  reason?: string;
}

function inspectInputPin(board: Encoder, target: WireTarget, pico: boolean): PinMatch {
  const specialty = specialtyRequirement(target);
  if (specialty) {
    return { category: 'unsupported-interface', reason: specialty.reason };
  }
  if (target.unknownMechanisms) {
    return {
      category: 'missing-evidence',
      reason: 'Coin mechanism count is unknown. Record 1 or 2 switches before wiring.',
    };
  }
  const input = role(target);
  if (!input) {
    return {
      category: 'ambiguous-action',
      reason: 'Action is unspecified. Assign a documented action before wiring.',
    };
  }
  const action = pico ? picoAction(input) : key(input);
  if (!action) {
    return {
      category: 'ambiguous-action',
      reason: 'Check the action and choose a documented signal terminal.',
    };
  }
  const matches = board.terminals.filter(
    (pin) =>
      pin.kind === 'signal' &&
      (pico ? key(pin.label.split(' · ')[1] ?? '') : key(pin.label)) === action,
  );
  const pin = matches[0];
  if (matches.length > 1) {
    return {
      category: 'real-conflict',
      reason: 'Multiple signal terminals match ' + action + '. Resolve duplicate pin labels.',
    };
  }
  if (!pin) {
    return {
      category: 'unavailable-terminal',
      reason: 'No available signal terminal matches ' + action + ' on this encoder.',
    };
  }
  if (pin.status !== 'available') {
    return {
      category: 'unavailable-terminal',
      reason:
        'Terminal ' +
        pin.label +
        (pin.gpio ? ' (' + pin.gpio + ')' : '') +
        ' is ' +
        pin.status +
        '; never consume a reserved or unverified pin.',
    };
  }
  return { pin };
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
  recordHold: (
    category: WireHoldCategory,
    message: string,
    targets: WireTarget[],
    controlName: string,
    action: string,
    nextStep?: string,
  ) => void,
) {
  const inputs = new Map<string, Terminal>();
  const matches = new Map<string, PinMatch>();
  const contacts = new Map<string, WireTarget[]>();
  const claimed = new Set<string>(),
    ambiguous = new Set<string>();
  for (const target of group.targets) {
    if (target.kind !== 'ground' && target.kind !== 'signal') {
      if (!target.optional && !byTarget.has(target.id)) {
        const spec = specialtyRequirement(target);
        const category: WireHoldCategory = spec ? 'unsupported-interface' : 'missing-evidence';
        const detail = spec
          ? target.name + ' · ' + spec.label + ' · ' + spec.reason
          : target.name + ' · Verify ' + target.label + ' separately.';
        recordHold(
          category,
          detail,
          [target],
          target.name,
          target.label,
          spec?.nextStep ?? holdNextStep(category, target.name),
        );
      }
      continue;
    }
    const id = contact(target);
    const list = contacts.get(id) ?? [];
    list.push(target);
    contacts.set(id, list);
    if (target.kind !== 'signal') continue;
    const match = inspectInputPin(board, target, pico);
    matches.set(target.id, match);
    if (!match.pin) continue;
    inputs.set(target.id, match.pin);
    if (claimed.has(match.pin.id)) ambiguous.add(match.pin.id);
    claimed.add(match.pin.id);
  }
  return { inputs, matches, contacts, ambiguous };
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
    holds: string[] = [],
    details: WireHoldRecord[] = [];
  let byTarget = new Map(wiring.links.map((l) => [l.target, l]));
  let ids = new Set(wiring.links.flatMap((l) => [l.id, l.via]));
  let tags = new Set(wiring.links.map((l) => key(l.tag)));
  const owners = new Map<string, WireGroup>();
  const reference = gpEncoder();
  const checks = wiringChecks(current, panels);
  const blocked = new Set(checks.filter((c) => c.level !== 'note').map((c) => c.link));
  for (const group of groups) for (const target of group.targets) owners.set(target.id, group);

  const pushGlobalHold = (
    category: WireHoldCategory,
    message: string,
    controlName: string,
    targetIds: string[] = [],
    nextStep?: string,
  ) => {
    holds.push(message);
    details.push({
      groupId: '',
      groupName: 'Project',
      category,
      controlName,
      action: '',
      targetIds,
      wireCount: targetIds.length,
      externalCount: 0,
      message,
      nextStep: nextStep ?? holdNextStep(category, controlName),
    });
  };

  for (const link of wiring.links) {
    if (!owners.has(link.target) && !isDormantTarget(link.target, panels))
      pushGlobalHold(
        'missing-evidence',
        link.tag + ' · Control removed. Review the existing lead.',
        link.tag,
        [link.target],
        'Reassign or disconnect the removed lead in Wiring.',
      );
  }
  for (const choice of choices) {
    if (!groups.some((g) => g.id === choice.group))
      pushGlobalHold(
        'missing-evidence',
        'Control group removed. Refresh the selection.',
        choice.group,
        [],
        'Refresh Auto-wire and select an active control group.',
      );
  }

  for (const group of groups) {
    const picks = choices.filter((choice) => choice.group === group.id);
    const pick = picks[0];
    if (!pick) continue;
    const recordHold = (
      category: WireHoldCategory,
      message: string,
      targets: WireTarget[] = group.targets,
      controlName = group.name,
      action = '',
      nextStep?: string,
    ) => {
      const full = group.name + ' · ' + message;
      holds.push(full);
      const summary = holdTargetsSummary(targets);
      details.push({
        groupId: group.id,
        groupName: group.name,
        category,
        controlName,
        action,
        ...summary,
        message: full,
        nextStep: nextStep ?? holdNextStep(category, controlName),
      });
    };
    const board = wiring.boards.find((b) => b.id === pick.board);
    if (picks.length !== 1 || !board) {
      recordHold(
        'missing-evidence',
        'Select one existing encoder.',
        group.targets,
        group.name,
        '',
        'Select one existing encoder or choose Add a new Pico.',
      );
      continue;
    }
    const issue = checkBoard(board, reference, pick.chain);
    if (issue) {
      recordHold(issue.category, issue.message);
      continue;
    }
    const plug = defaultPlug(group, groups, pick);
    if (plug.length > 48 || key(plug).length > 96 || /[\p{Cc}\u2028\u2029]/u.test(plug)) {
      recordHold(
        'missing-evidence',
        'Use a single-line plug label up to 48 characters.',
        group.targets,
        group.name,
        '',
        'Enter a single-line plug label up to 48 characters without control characters.',
      );
      continue;
    }
    const belongsToGroup = (l: Link) =>
      owners.get(l.target) === group || l.target.startsWith(group.panel.id + ':');
    const isolatedChoice = (other?: WireGroup) =>
      other !== group && (isDock(group) || (!!other && isDock(other)));
    const isolatedLink = (l: Link) => {
      if (belongsToGroup(l)) return false;
      const other = owners.get(l.target);
      return isDock(group) || (!!other && isDock(other)) || l.target.startsWith('dock:');
    };
    if (
      choices.some(
        (c) => c.board === board.id && isolatedChoice(groups.find((g) => g.id === c.group)),
      ) ||
      wiring.links.some(
        (l) => !isDormantTarget(l.target, panels) && l.board === board.id && isolatedLink(l),
      )
    ) {
      recordHold('real-conflict', 'Use a separate encoder for each detachable controller.');
      continue;
    }
    if (
      choices.some((c) => {
        const other = groups.find((g) => g.id === c.group);
        return other && isolatedChoice(other) && key(defaultPlug(other, groups, c)) === key(plug);
      }) ||
      wiring.links.some(
        (l) => !isDormantTarget(l.target, panels) && key(l.plug) === key(plug) && isolatedLink(l),
      )
    ) {
      recordHold('real-conflict', 'Use a distinct plug label for each detachable controller.');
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
    const { inputs, matches, contacts, ambiguous } = groupInputs(
      group,
      board,
      board.source === reference.source,
      byTarget,
      recordHold,
    );

    // Plan a switch together with its return. A held or unavailable contact
    // cannot leave an orphan lead or become part of another switch's chain.
    let parent = '';
    for (const targets of contacts.values()) {
      const ground = targets.find((t) => t.kind === 'ground');
      const signals = targets.filter((t) => t.kind === 'signal');
      if (!ground || !signals.length) continue;
      const warn = (category: WireHoldCategory, reason: string, action = '', nextStep?: string) =>
        recordHold(category, ground.name + ' · ' + reason, targets, ground.name, action, nextStep);
      const old = targets.flatMap((t) => byTarget.get(t.id) ?? []);
      if (
        old.some(
          (l) =>
            (isLocked(l) && (l.board !== board.id || blocked.has(l.id))) ||
            (l.estimate && l.board !== board.id),
        )
      ) {
        warn(
          'real-conflict',
          'Review the existing manual, measured or anchored leads before changing connections.',
        );
        continue;
      }
      const free = (pin: Terminal, target: WireTarget) =>
        ![...byTarget.values()].some(
          (l) =>
            !isDormantTarget(l.target, panels) &&
            l.board === board.id &&
            l.pin === pin.id &&
            l.target !== target.id,
        );
      const connections = new Map<WireTarget, string>();
      for (const signal of signals) {
        const previous = byTarget.get(signal.id);
        if (previous && isLocked(previous)) continue;
        const pin = inputs.get(signal.id);
        const match = matches.get(signal.id);
        const actionName = role(signal) || signal.label;
        if (!pin) {
          const spec = specialtyRequirement(signal);
          const category = match?.category ?? 'ambiguous-action';
          const prefix = actionName && actionName !== ground.name ? actionName + ' · ' : '';
          warn(
            category,
            prefix +
              (match?.reason ?? 'Check the action and choose a unique, available signal terminal.'),
            actionName,
            spec?.nextStep ?? holdNextStep(category, ground.name),
          );
          break;
        }
        if (ambiguous.has(pin.id) || !free(pin, signal)) {
          const prefix = actionName && actionName !== ground.name ? actionName + ' · ' : '';
          warn(
            'real-conflict',
            prefix + 'Check the action and choose a unique, available signal terminal.',
            actionName,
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
            warn('ambiguous-action', 'Match the isolated return to its switch manually.', 'Ground');
            continue;
          }
          const pin = returns.find((t) => t.id === previousGround?.pin) ?? returns[0];
          if (!pin) {
            warn(
              'unavailable-terminal',
              'No unused return. Check the board, ground terminals and chain option.',
              'Ground',
            );
            continue;
          }
          connections.set(ground, pin.id);
        } else connections.set(ground, '');
      }
      if (byTarget.size + targets.length - old.length > 2048) {
        warn(
          'unavailable-terminal',
          'Wiring limit reached.',
          '',
          'Remove unused leads or split wiring across separate projects to stay within 2,048 wires.',
        );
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
      recordHold(
        'real-conflict',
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
    pushGlobalHold(
      'real-conflict',
      'Review dependent connections before changing the existing wiring.',
      'Project',
    );
    return {
      wiring: structuredClone(current),
      added: [],
      updated: [],
      planned: [],
      holds,
      details,
    };
  }
  return { wiring, added, updated, planned, holds, details };
}
