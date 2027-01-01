import { proposeWiring, wireGroups, type WireGroup } from './auto-wire-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { inAssembly, mountedPieces } from './exploded-model.mjs';
import { cabinetPanels } from './wire-targets.mjs';
import {
  gpEncoder,
  isDormantTarget,
  wiringChecks,
  type Encoder,
  type Link,
  type Terminal,
  type WireTarget,
  type WirePanel,
  type Wiring,
} from './wire-model.mjs';

export interface TraceLead {
  target: WireTarget;
  link: Link | undefined;
  board: Encoder | undefined;
  pin: Terminal | undefined;
  /** Physical header number only for a recognized Pico map. */
  pico: number | undefined;
  chain: Link[];
  issues: string[];
}
export interface TraceGroup extends WireGroup {
  leads: TraceLead[];
  panelCode: string;
  caseCode: string;
  controlCodes: Map<string, string>;
}

function picoMap(board: Encoder, reference: Encoder) {
  return (
    board.source === reference.source &&
    board.order === reference.order &&
    board.firmware === reference.firmware &&
    board.revision === reference.revision &&
    board.terminals.length === reference.terminals.length &&
    board.terminals.every((t, i) => {
      const r = reference.terminals[i];
      return (
        r?.label === t.label &&
        r.kind === t.kind &&
        r.gpio === t.gpio &&
        (r.status === 'available' || t.status === r.status)
      );
    })
  );
}

// Match the actual solids counted by the assembly guide. An unplaced top,
// additional finish layers or a missing case can change every later M code.
function mountedCodes(c: Cabinet) {
  const codes = new Map<string, { panelCode: string; caseCode: string }>();
  for (const { code, slotId, item, solid } of mountedPieces(c)) {
    const key = slotId ?? item.e.id;
    const pair = codes.get(key) ?? { panelCode: '', caseCode: '' };
    if (solid.kind === 'panel') pair.panelCode = code;
    if (solid.kind === 'case') pair.caseCode = code;
    codes.set(key, pair);
  }
  return codes;
}

export function assemblyPanelCodes(c: Cabinet, groups = wireGroups(cabinetPanels(c))) {
  const codes = mountedCodes(c);
  const controls = c.players?.stations.flatMap((s) => s.controls) ?? [];
  return groups.map((group) => {
    const [kind, , , slot] = group.panel.id.split(':');
    const mapped = codes.get(slot ?? c.mount?.source.id ?? '');
    const accessory =
      c.accessories?.findIndex((a) => a.id === group.targets[0]?.part && inAssembly(c, a)) ?? -1;
    const panelCode =
      kind === 'dock' || kind === 'mount'
        ? (mapped?.panelCode ?? '')
        : kind === 'players'
          ? 'P1'
          : kind === 'snapshot' && c.surfaces?.preview
            ? 'C'
            : kind === 'parts' && accessory >= 0
              ? 'A' + (accessory + 1)
              : '';
    const caseCode = kind === 'dock' || kind === 'mount' ? (mapped?.caseCode ?? '') : '';
    const controlCodes = new Map<string, string>();
    if (kind === 'players') {
      for (const target of group.targets) {
        const index = controls.findIndex((t) => t.id === target.part);
        if (index >= 0) controlCodes.set('P' + (index + 2), target.part);
      }
    }
    return { id: group.id, panelCode, caseCode, controlCodes };
  });
}

function previewFor(groups: WireGroup[], reference: Encoder) {
  // Preview-only encoder identities stay deterministic across renders. No
  // example board, plug, pin or link is ever merged into project wiring.
  const boards: Encoder[] = [];
  const choices = groups.flatMap((g, i) => {
    if (!g.targets.some((t) => t.kind === 'signal')) return [];
    const id = 'example-' + (i + 1);
    boards.push({
      ...reference,
      id,
      terminals: reference.terminals.map((pin, j) => ({ ...pin, id: id + '-' + (j + 1) })),
    });
    return [{ group: g.id, board: id, prefix: 'P' + (i + 1), chain: true }];
  });
  return proposeWiring({ boards, links: [] }, [...new Set(groups.map((g) => g.panel))], choices);
}

// The view is cabinet-only, but an encoder terminal belongs to the entire
// project. Check both ends of a collision independent of saved link order.
function terminalClaims(links: Link[]) {
  const claims = new Map<string, Link[]>();
  const key = (l: Link) => l.board + ':' + l.pin;
  for (const link of links) {
    if (!link.board || !link.pin) continue;
    const list = claims.get(key(link)) ?? [];
    list.push(link);
    claims.set(key(link), list);
  }
  return (lead: Link, pin: Terminal, board: Encoder) => {
    const common = board.common && pin.kind === 'ground' && lead.target.endsWith(':ground');
    return claims
      .get(key(lead))
      ?.find((l) => l.id !== lead.id && !(common && l.target.endsWith(':ground')));
  };
}

export function assemblyTraces(c: Cabinet, current?: Wiring) {
  return traceModel(c, cabinetPanels(c), current, true);
}
export function traceModel(
  c: Cabinet | undefined,
  panels: WirePanel[],
  current: Wiring | undefined,
  assembly: boolean,
) {
  const raw = wireGroups(panels);
  const reference = gpEncoder();
  // All cabinet target namespaces put the cabinet ID second. A removed
  // slot still belongs to this cabinet and must suppress synthetic leads.
  const activeLinks = (current?.links ?? []).filter((l) => !isDormantTarget(l.target, panels));
  const saved = !assembly
    ? activeLinks
    : activeLinks.filter(
        (l) => !l.target.startsWith('controller:') && l.target.split(':')[1] === c?.id,
      );
  const example = !assembly || saved.length ? undefined : previewFor(raw, reference);
  const wiring = example?.wiring ?? { boards: current?.boards ?? [], links: saved };
  const preview = !!example?.added.length;
  const holds = new Set(example?.holds);
  const cabinetHolds = new Set<string>();
  const targets = new Map(raw.flatMap((g) => g.targets.map((t) => [t.id, g] as const)));
  const byId = new Map(wiring.links.map((l) => [l.id, l]));
  const byTarget = new Map<string, Link[]>();
  const picos = new Set(wiring.boards.filter((b) => picoMap(b, reference)));
  const checks = wiringChecks(wiring, panels);
  const conflict = terminalClaims(example?.wiring.links ?? activeLinks);
  const codes = c
    ? assemblyPanelCodes(c, raw)
    : raw.map((g) => ({
        id: g.id,
        panelCode: '',
        caseCode: '',
        controlCodes: new Map<string, string>(),
      }));
  for (const link of wiring.links) {
    const bucket = byTarget.get(link.target) ?? [];
    bucket.push(link);
    byTarget.set(link.target, bucket);
    if (!targets.has(link.target)) {
      const message = link.tag + ' · Control or panel removed. Review this assignment in Wiring.';
      holds.add(message);
      if (c && !link.target.startsWith('controller:') && link.target.split(':')[1] === c.id)
        cabinetHolds.add(message);
    }
  }

  function trace(group: WireGroup, target: WireTarget, link?: Link): TraceLead {
    const board = wiring.boards.find((b) => b.id === link?.board);
    const issues = new Set<string>();
    const chain: Link[] = [];
    let pin: Terminal | undefined;
    if (link) {
      let row = link;
      const seen = new Set<string>();
      while (!seen.has(row.id)) {
        seen.add(row.id);
        chain.push(row);
        if (!row.via) {
          pin = board?.terminals.find((t) => t.id === row.pin);
          if (board && pin) {
            const other = conflict(row, pin, board);
            if (other)
              issues.add(
                row.tag + ' · Duplicate pin ' + pin.label + ' also used by ' + other.tag + '.',
              );
          }
          break;
        }
        const next = byId.get(row.via);
        if (
          !next ||
          targets.get(next.target) !== group ||
          next.board !== row.board ||
          !board?.common ||
          row.pin ||
          target.kind !== 'ground' ||
          !next.target.endsWith(':ground')
        ) {
          issues.add('Broken return. Check the group, board and ground chain.');
          break;
        }
        row = next;
      }
      const plug = link.plug.trim().toUpperCase();
      const dock = group.panel.id.startsWith('dock:');
      if (dock && !link.plug.trim()) issues.add('Plug label unknown.');
      if (
        wiring.links.some((l) => {
          const owner = targets.get(l.target);
          return (
            owner &&
            owner !== group &&
            (dock || owner.panel.id.startsWith('dock:')) &&
            ((link.board && link.board === l.board) ||
              (plug && plug === l.plug.trim().toUpperCase()))
          );
        })
      )
        issues.add('Keep the detachable harness on an independent board and plug.');
      if ((byTarget.get(target.id)?.length ?? 0) > 1)
        issues.add('Multiple leads use this contact.');
    }
    for (const check of checks) {
      if (check.level === 'note') continue;
      if (
        check.target === target.id ||
        (check.link && chain.some((l) => l.id === check.link)) ||
        (board && !check.link && check.board === board.id && (!check.pin || check.pin === pin?.id))
      )
        issues.add(check.message);
    }
    if (!link && !issues.size) issues.add('Unassigned.');
    if (pin?.kind !== target.kind || pin.status !== 'available') pin = undefined;
    const pico = board && pin && picos.has(board) ? board.terminals.indexOf(pin) + 1 : undefined;
    return { target, link, board, pin, pico, chain, issues: [...issues] };
  }

  const groups: TraceGroup[] = [];
  for (const group of raw) {
    const leads = group.targets.flatMap((t) => {
      const links = byTarget.get(t.id);
      return links ? links.map((l) => trace(group, t, l)) : t.optional ? [] : [trace(group, t)];
    });
    if (!leads.length) continue;
    const code = codes.find((v) => v.id === group.id);
    if (code) groups.push({ ...group, ...code, leads });
  }
  return { groups, preview, holds: [...holds], cabinetHolds: [...cabinetHolds], wiring };
}

export function leadName({ target: t }: TraceLead) {
  const name = t.station ? t.name.slice(t.station.name.length + 3) : t.name;
  return name + (t.label === 'Ground' || t.label === 'Signal' ? '' : ' ' + t.label);
}
export function pinName(l: TraceLead) {
  const { pico, pin } = l;
  if (!pin) return l.link ? 'Unresolved' : 'Unassigned';
  return pico
    ? 'Pin ' + pico + ' / ' + (pin.gpio || 'GND')
    : [pin.label || 'Unnamed terminal', pin.gpio].filter(Boolean).join(' · ');
}
