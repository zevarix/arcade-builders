import type { ArtProject } from './art-model.mjs';
import { costFingerprint, type CostItem, type Scope } from './cost-model.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import { sourceOf } from './dock-model.mjs';
import { electronicsChecks, port as electronicsPort } from './electronics-checks.mjs';
import type { Electronics, Lead, Device } from './electronics-model.mjs';
import { reconcileEncoderBudgetLines } from './harness-reconcile.mjs';
import {
  encoderBoardMismatch,
  isPico,
  profiles,
  socketLabel,
  type BoardPlacement,
} from './pcb-profile.mjs';
import {
  gpEncoder,
  wiringChecks,
  wirePanels,
  type Encoder,
  type Link,
  type Wiring,
  type WirePanel,
} from './wire-model.mjs';
import type { Disconnect, EncoderMount } from './controller-hardware-input.mjs';

const revision = (input: unknown) => costFingerprint(canonicalJson(input));

export interface Position {
  panel: WirePanel;
  boards: BoardPlacement[];
  physical: string;
  origin: string;
  encoder: Encoder | undefined;
  device: Device | undefined;
  path: Lead[];
  stops: string[];
  review: string[];
}

// Walk only one upstream path. A common hub is fine, but sharing a
// detachable plug, a source port or a destination makes identity ambiguous.
function trace(plan: Electronics, p: Position, conflicts: Set<string>) {
  const { device, stops, review, path } = p;
  const removal = p.panel.removalCable;
  if (removal === 'absent') stops.push('The dock specifies no cable. Check the USB connection.');
  else if (removal === 'unknown')
    review.push('Check whether the cable stays connected during removal.');
  else if (removal === 'connected')
    review.push('Check slack through the entire lift with the cable attached.');
  else if (removal === 'disconnected')
    review.push('Check plug access and disconnect before removal.');
  const usb = plan.leads.filter((l) => l.kind === 'usb');
  const panelPlug = 'panel:' + p.panel.id;
  const plug = plan.devices.filter((d) => d.kind === 'plug' && d.part === panelPlug);
  const seen = new Set<string>();
  let end = device;
  while (end && end.kind !== 'host') {
    const id = end.id;
    if (seen.has(id)) {
      stops.push('USB cycle. Check connection direction.');
      break;
    }
    seen.add(id);
    const incoming = usb.filter((l) => l.to === id);
    const lead = incoming[0];
    if (!lead || incoming.length !== 1) {
      stops.push('Choose one USB input for ' + end.label + '.');
      break;
    }
    path.unshift(lead);
    const start = plan.devices.find((d) => d.id === lead.from);
    const cable = lead.usb;
    if (start?.quantity !== 1 || conflicts.has(lead.id) || conflicts.has(end.id))
      stops.push(lead.label + ' · Resolve USB endpoints and conflicts in Electronics.');
    if (
      start?.kind === 'plug' &&
      (usb.filter((l) => l.from === start.id).length !== 1 ||
        (start.part.startsWith('panel:') && start.part !== panelPlug))
    )
      stops.push('Check the plug assigned to this controller.');
    if (
      cable?.data !== 'data' ||
      cable.path === 'unknown' ||
      [cable.fromEnd, cable.toEnd].some((v) => v === 'unknown' || v === 'other')
    )
      stops.push(lead.label + ' · Verify the path, data capability and both USB ends.');
    if (
      cable &&
      start &&
      (start.kind === 'host' || start.kind === 'hub') &&
      cable.fromEnd.endsWith('Socket')
    )
      stops.push(lead.label + ' · Check the upstream plug or specify the adapter in Electronics.');
    if (cable && end.kind === 'hub' && cable.toEnd.endsWith('Socket'))
      stops.push(lead.label + ' · Check the hub input plug.');
    // Electronics flags the later duplicate. Recheck either owner here so
    // reordering leads cannot make the first conflicting board linkable.
    const port = electronicsPort(lead.fromPort);
    if (usb.some((l) => l !== lead && l.from === lead.from && electronicsPort(l.fromPort) === port))
      stops.push(lead.label + ' · Give each branch its own output port.');
    if (cable && ['adapter', 'extension'].includes(cable.path) && !lead.connector.trim())
      stops.push(lead.label + ' · Identify the adapter or extension in Connector.');
    if (cable && (cable.path === 'panel' || cable.path === 'detachable'))
      review.push('Check both sides of the detachable connector and any passthrough adapter.');
    if (!electronicsPort(lead.toPort) || !port || !lead.connector.trim())
      review.push(lead.label + ' · Record both ports and connector stock.');
    if (cable?.relief !== 'both') review.push(lead.label + ' · Verify strain relief at both ends.');
    if (!lead.slack) review.push(lead.label + ' · Check service slack through removal travel.');
    if (lead.cut === null)
      review.push(lead.label + ' · Measure the cable including the service loop.');
    end = start;
  }
  if (end?.kind !== 'host' || conflicts.has(end.id))
    stops.push('Complete the USB path to one host.');
  if (p.panel.id.startsWith('dock:') && (plug.length !== 1 || !plug[0] || !seen.has(plug[0].id)))
    stops.push('Route USB through one detachable plug attached to this dock panel.');
}

export function hardwarePositions(project: ArtProject): Position[] {
  const { cabinet: c, wiring: w } = project;
  const mount = c?.mount;
  if (!c || !mount) return [];
  const panels = wirePanels(project);
  const owners = new Map(
    panels.flatMap((panel) => panel.targets.map((t) => [t.id, panel] as const)),
  );
  const conflicts = new Set(
    w
      ? wiringChecks(w, panels)
          .filter((f) => f.level === 'conflict')
          .map((f) => f.board)
      : [],
  );
  const plan = c.electronics;
  const blockers = new Set(
    plan
      ? electronicsChecks(plan).flatMap((f) =>
          f.level === 'conflict' ? [f.lead ?? f.device ?? ''] : [],
        )
      : [],
  );
  return panels
    .filter((panel) => panel.id.startsWith('dock:') || panel.id.startsWith('mount:'))
    .map((panel) => {
      const source = mount.source;
      const slot =
        source.kind === 'arcade-builders-dock'
          ? source.slots.find((s) => s.id === panel.id.split(':')[3])
          : undefined;
      const box = source.kind === 'arcade-builders-dock' ? slot && sourceOf(source, slot) : source;
      const boards = box?.measurements.installation?.boards ?? [];
      const targets = new Map(panel.targets.map((t) => [t.id, t]));
      const assigned = w?.links.filter((l) => targets.has(l.target)) ?? [];
      const signal = assigned.find((l) => targets.get(l.target)?.kind === 'signal');
      const encoder = w?.boards.find((b) => b.id === signal?.board);
      const devices = encoder
        ? (plan?.devices.filter((d) => d.part === 'encoder:' + encoder.id) ?? [])
        : [];
      const device =
        devices.length === 1 && devices[0]?.kind === 'encoder' && devices[0].quantity === 1
          ? devices[0]
          : undefined;
      const stops: string[] = [];
      if (!boards.length)
        stops.push('Add a PCB placement to this enclosure and refresh the mounted source.');
      if (
        !encoder ||
        w?.links.some((l) => l.board === encoder.id && !targets.has(l.target)) ||
        assigned.some(
          (l) =>
            l.board !== encoder.id ||
            (targets.get(l.target)?.kind === 'signal' &&
              !encoder.terminals.some(
                (t) => t.id === l.pin && t.kind === 'signal' && t.status === 'available',
              )),
        )
      )
        stops.push('Assign one independent encoder to this panel in Wiring.');
      if (panel.id.startsWith('dock:')) {
        const plugs = new Set(assigned.map((l) => l.plug.trim().toUpperCase()));
        if (plugs.delete(''))
          stops.push('Plug label unknown. Label every detachable lead in Wiring.');
        if (
          w?.links.some((l) => {
            const owner = owners.get(l.target);
            return owner && owner !== panel && plugs.has(l.plug.trim().toUpperCase());
          })
        )
          stops.push('Keep the detachable harness on an independent board and plug.');
      }
      if (
        encoder &&
        (conflicts.has(encoder.id) ||
          ![encoder.name, encoder.revision, encoder.source, encoder.firmware, encoder.order].every(
            (v) => v.trim(),
          ))
      )
        stops.push(
          'Resolve encoder conflicts and document the board revision, source, firmware and numbering.',
        );
      if (!device) stops.push('Attach one Electronics encoder device to the Wiring board.');
      if (box?.source.design.boardReference)
        stops.push('Check the panel board reference before combining costs.');
      const result: Position = {
        panel,
        boards,
        encoder,
        device,
        stops,
        review: [],
        path: [],
        physical: 'controller' + (slot ? '-' + slot.id : ''),
        origin: revision([
          panel.id,
          mount.at,
          slot?.at ?? null,
          slot?.digest ?? mount.digest,
          slot?.cable ?? null,
        ]),
      };
      if (plan && device) {
        trace(plan, result, blockers);
        result.origin = revision([
          result.origin,
          result.path.map((l) => {
            const upstream = plan.devices.find((d) => d.id === l.from);
            return [upstream?.kind ?? null, upstream?.label ?? null, upstream?.part ?? null];
          }),
        ]);
      }
      return result;
    });
}

let reference: Encoder | undefined;
function picoMismatch(b: Encoder, p: BoardPlacement) {
  const ref = (reference ??= gpEncoder());
  const named =
    b.source === ref.source || b.firmware === ref.firmware || b.revision === ref.revision;
  if (!named) return false;
  return (
    !isPico(p.profile) ||
    ref.source !== b.source ||
    ref.firmware !== b.firmware ||
    ref.order !== b.order ||
    ref.revision !== b.revision ||
    ref.terminals.length !== b.terminals.length ||
    ref.terminals.some((t, i) => {
      const current = b.terminals[i];
      return (
        current?.gpio !== t.gpio ||
        current.label !== t.label ||
        current.kind !== t.kind ||
        (t.status !== 'available' && current.status !== t.status)
      );
    })
  );
}

export function matchBoard(p: Position, board: BoardPlacement, w: Wiring) {
  const { encoder, device, path, panel } = p;
  const stops = [...p.stops];
  if (encoder?.mount && encoder.mount.panel !== panel.id)
    stops.push('This encoder is linked to another position. Unlink it before moving the board.');
  if (p.boards.filter((b) => b.id === board.id).length !== 1)
    stops.push('Choose a unique PCB placement in this enclosure.');
  const picoStop = !!encoder && picoMismatch(encoder, board);
  if (picoStop)
    stops.push('The Pico map differs from this installed profile or its documented pin order.');
  const identityStop = encoder ? encoderBoardMismatch(encoder, board.profile, picoStop) : null;
  if (identityStop) stops.push(identityStop);
  const end = path.at(-1)?.usb?.toEnd;
  const sockets = profiles[board.profile].sockets.filter(([type]) => type !== 'A');
  if (!sockets.length)
    stops.push(
      'This board has no on-board USB socket (solder pads only). Verify an external USB breakout termination before linking.',
    );
  else if (
    !sockets.some(
      ([type]) =>
        end === ({ B: 'bPlug', C: 'cPlug', 'Micro-B': 'microPlug', A: 'aPlug' } as const)[type],
    )
  )
    stops.push(
      'Check the board end. It needs a matching plug for ' +
        sockets.map(([type]) => socketLabel(type)).join(' or ') +
        '. Record any adapter and its actual final plug.',
    );
  if (
    w.boards.some(
      (b) =>
        b !== encoder && b.mount && (b.mount.panel === panel.id || b.mount.device === device?.id),
    )
  )
    stops.push('Another encoder claims this position or USB device. Clear its link first.');
  const review = [...p.review];
  if (board.plug === null || board.bend === null)
    review.push('Measure the plug projection and cable bend at the PCB.');
  const current = encoder?.mount;
  let candidate: EncoderMount | undefined;
  if (!stops.length && encoder && device) {
    // A local change detector, never a proof of compatibility. Pin IDs and the
    // per-slot enclosure digest survive project transport. Adjacent slots,
    // price edits and test progress must not invalidate this board.
    const stamp = revision([
      p.origin,
      board,
      encoder.id,
      encoder.name,
      encoder.revision,
      encoder.firmware,
      encoder.source,
      encoder.order,
      encoder.common,
      ...(encoder.meta ? [encoder.meta] : []),
      encoder.terminals,
      w.links
        .filter((l) => l.board === encoder.id)
        .map((l) => [l.id, l.target, l.pin, l.via, l.plug]),
      device,
      path.map((l) => [
        l.id,
        l.from,
        l.to,
        electronicsPort(l.fromPort),
        electronicsPort(l.toPort),
        l.connector,
        l.usb ?? null,
      ]),
    ]);
    candidate = { panel: panel.id, placement: board.id, device: device.id, revision: stamp };
  }
  const confirmed =
    !!candidate &&
    current?.panel === candidate.panel &&
    current.placement === candidate.placement &&
    current.device === candidate.device &&
    current.revision === candidate.revision;
  return { candidate, confirmed, stops, review };
}

export function mountEncoder(project: ArtProject, panel: string, placement: string): Wiring {
  const w = project.wiring;
  const row = hardwarePositions(project).find((p) => p.panel.id === panel);
  const board = row?.boards.find((b) => b.id === placement);
  const next = w && row && board && matchBoard(row, board, w).candidate;
  if (!next || !row?.encoder || !w)
    throw Error('Review the controller, board and USB path before linking.');
  return { ...w, boards: w.boards.map((b) => (b === row.encoder ? { ...b, mount: next } : b)) };
}
export function unlinkEncoder(w: Wiring, id: string): Wiring {
  return {
    ...w,
    boards: w.boards.map((b) => {
      if (b.id !== id) return b;
      const next = { ...b };
      delete next.mount;
      return next;
    }),
  };
}
export function savedEncoderCosts(project: ArtProject, id: string) {
  const key = 'wiring:board:' + id;
  return [
    project.budget?.edits.some((e) => e.id === key),
    project.records?.purchases.some((row) => row.id === key),
    project.budget?.kit?.parts.some((p) => p.covers === key),
  ].some(Boolean);
}

// Only the combined bill contains both source rows. Keep the physical PCB
// identity and any quote attached to it. Never transfer prices between keys.
export function reconcileHardware(
  project: ArtProject,
  rows: CostItem[],
  scope: Scope = 'combined',
) {
  const w = project.wiring;
  if (scope === 'combined' && w?.boards.some((b) => b.mount)) {
    for (const p of hardwarePositions(project)) {
      const encoder = p.encoder,
        board = p.boards.find((b) => b.id === encoder?.mount?.placement);
      if (!encoder || !board || !matchBoard(p, board, w).confirmed) continue;
      const at = rows.findIndex((r) => r.id === 'wiring:board:' + encoder.id);
      const installed = rows.find((r) => r.id === 'pcb:' + p.physical + ':' + board.id);
      if (!installed || at < 0) continue;
      installed.hint =
        profiles[board.profile].note +
        ' Includes ' +
        encoder.name +
        ' and its Electronics encoder.' +
        (savedEncoderCosts(project, encoder.id)
          ? ' Review the inactive Wiring quote, kit or purchase separately.'
          : '');
      rows.splice(at, 1);
    }
  }
  reconcileEncoderBudgetLines(project, rows, scope);
}

export function disconnectRevision(link: Link) {
  return revision([link.id, link.target, link.board, link.pin, link.via, link.plug]);
}
export function mismatchedEnds(d: Disconnect) {
  return (
    d.adapter !== 'Fitted' &&
    d.blade !== d.socket &&
    [d.blade, d.socket].every((v) => v !== 'Other' && v !== 'unknown')
  );
}
export function disconnectCheck(l: Link, d: Disconnect) {
  if (disconnectRevision(l) !== d.revision)
    return 'Assignment changed. Recheck the switch and harness.';
  if (d.adapter === 'Needed') return 'Fit and check the required adapter.';
  if (mismatchedEnds(d)) return 'Mismatch. Change the connector or record the required adapter.';
  if ([d.blade, d.socket].some((v) => v === 'Other' || v === 'unknown') || d.adapter === 'unknown')
    return 'Verify both sizes and any adapter on the actual parts.';
  if (d.adapter === 'Fitted') return 'Check both adapter ends and continuity.';
  if (d.blade === 'Multi-pin') return 'Check pin count, keying and order on both plugs.';
  return 'Nominal widths agree. Verify blade thickness, retention and insulation.';
}
