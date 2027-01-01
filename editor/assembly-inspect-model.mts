import { assemblyTraces, leadName, pinName, type TraceGroup } from './assembly-trace-model.mjs';
import { assemblyConnectionTitles } from './assembly-usb.mjs';
import { dockBindings } from './auto-electronics.mjs';
import { estimateHarness } from './auto-wire-estimates.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { crosses, routePoints } from './electronics-geometry.mjs';
import type { Device } from './electronics-model.mjs';
import { inspectElectronics, references } from './electronics-project.mjs';
import { attachments } from './electronics-routes.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { segmentBounds } from './enclosure-service.mjs';
import { guide, mountedPieces, type Guide } from './exploded-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { doorSweepBounds, reviewGeometry } from './review-geometry.mjs';
import { stationScene } from './station-geometry.mjs';
import { wireLength, type WirePanel, type Wiring } from './wire-model.mjs';

interface Stop {
  label: string;
  at: Point3 | null;
}

export interface InspectionRoute {
  id: string;
  linkId?: string;
  wireLength?: number | null;
  contact?: string;
  chainContacts?: string[];
  space: 'panel' | 'cabinet';
  section: string;
  title: string;
  source: string;
  suggested: boolean;
  panel: string;
  codes: string[];
  stops: Stop[];
  lengths: [string, number | null][];
  checks: string[];
}

type Mounts = ReturnType<typeof mountedPieces>;
type Sweeps = { name: string; box: Bounds3 }[];

// Test centerlines against conservative swept bounds. A hit identifies a
// service trial to perform, and cannot establish actual contact or cable reach.
function serviceSweeps(c: Cabinet, mounts: Mounts) {
  const sweeps: Sweeps = [];
  for (const { item, solid, code } of mounts) {
    if (!solid.points.length) continue;
    if (item.remove)
      sweeps.push({
        name: code + ' · ' + item.label,
        box: segmentBounds(solid.points, item.remove, 0, 1),
      });
    if (item.lid && solid.moving)
      sweeps.push({
        name: code + ' · ' + item.label + ' lid',
        box: segmentBounds(solid.points, item.lid, 0, 1),
      });
  }
  if (c.review) {
    for (const p of reviewGeometry(c, null).parts) {
      if (p.role === 'removal' && p.travel)
        sweeps.push({ name: p.label, box: segmentBounds(p.points, p.travel, 0, 1) });
      if (p.role === 'door') {
        const door = c.review.doors.find((d) => d.id === p.id);
        if (door && (door.opening === 'hinged' ? door.swing : door.pull) !== null)
          sweeps.push({ name: p.label, box: doorSweepBounds(p.points, door) });
      }
    }
  }
  return sweeps;
}

function removal(panel: WirePanel, mounts: Mounts, unit: Unit) {
  const cable = panel.removalCable;
  if (!cable) return [];
  const item = mounts.find((m) => m.slotId === panel.id.split(':')[3])?.item;
  const travel = item?.remove;
  const move =
    travel?.kind === 'translation'
      ? measurements(unit).length(Math.hypot(travel.dx, travel.dy, travel.dz))
      : 'Unknown';
  const note = {
    connected: 'Cable stays connected. Check slack and strain relief through the full lift.',
    disconnected: 'Unplug before lifting. Check plug labels and release clearance.',
    absent: 'No cable recorded for removal. Check for attached leads before lifting.',
    unknown: 'Cable handling unknown. Check the plug and service loop before removal.',
  }[cable];
  return [panel.name + ' · Removal travel ' + move + '. ' + note];
}

function cableRoutes(
  c: Cabinet,
  unit: Unit,
  mounts: Mounts,
  groups: TraceGroup[],
  wiring?: Wiring,
) {
  const original = c.electronics;
  if (!original?.leads.length) return [];
  const refs = references(c, wiring);
  const positions = attachments(c);
  const sweeps = serviceSweeps(c, mounts);
  const bindings = dockBindings(c, wiring);
  // Deleted panels, controls and encoders can still have manually entered
  // port coordinates. Never carry them over to another slot or bridge the gap.
  const plan = {
    devices: original.devices.map((d) =>
      d.part && !refs.parts.has(d.part) ? { ...d, x: null, y: null, z: null } : d,
    ),
    leads: original.leads,
  };
  const findings = inspectElectronics(c, plan, wiring);
  const titles = assemblyConnectionTitles(plan);
  return plan.leads.map((lead): InspectionRoute => {
    const { points, source, target, from, to, distance, estimate } = routePoints(
      positions,
      plan,
      lead,
    );
    const link = wiring?.links.find((l) => l.id === lead.link);
    const endpoints = [from, to];
    const owners = groups.filter((g) =>
      endpoints.some(
        (d) =>
          d?.part === 'panel:' + g.panel.id ||
          g.targets.some((t) => d?.part === 'control:' + t.id || t.id === link?.target) ||
          bindings.some(
            (b) => b.board && b.panel.id === g.panel.id && d?.part === 'encoder:' + b.board.id,
          ),
      ),
    );
    const panels = new Map(owners.map((g) => [g.panel.id, g.panel]));
    const checks = findings
      .filter((f) => f.lead === lead.id || (f.device && endpoints.some((d) => d?.id === f.device)))
      .map((f) => f.message);
    if ([...panels.keys()].filter((k) => k.startsWith('dock:')).length > 1)
      checks.push('Connection spans detachable sticks. Check each plug against its encoder.');
    const air = lead.kind === 'air';
    if (!air) {
      for (const p of panels.values()) checks.push(...removal(p, mounts, unit));
      for (const { name, box } of sweeps) {
        if (
          points.some((b, i) => {
            const a = points[i - 1];
            return a && b && crosses(a, b, box);
          })
        )
          checks.push(
            'Check removal clearance · The route meets the travel envelope of ' + name + '.',
          );
      }
    }
    const suggested =
      lead.id.startsWith('auto-') ||
      lead.points.some((p) => p.label.startsWith('Proposed bend ')) ||
      [source, target].some((p) => p?.at && !p.manual);
    function endpoint(d: Device | undefined, port: string, pos: typeof source): Stop {
      const origin = pos?.at
        ? pos.manual
          ? 'entered position'
          : 'part datum'
        : 'position unknown';
      return {
        label: [d?.label ?? 'Open end', port, origin].filter(Boolean).join(' · '),
        at: pos?.at ?? null,
      };
    }
    return {
      id: lead.id,
      space: 'cabinet',
      section: 'Electronics · cabinet coordinates',
      title: titles.get(lead.id) ?? lead.label,
      source: suggested ? 'Suggested route or part datum' : 'Project route',
      suggested,
      panel: panels.size === 1 ? (owners[0]?.panel.id ?? '') : '',
      codes:
        owners.length === 1
          ? [owners[0]?.panelCode, owners[0]?.caseCode].filter((v): v is string => !!v)
          : [],
      stops: [
        endpoint(from, lead.fromPort, source),
        ...lead.points.map((p, i) => ({
          label: p.label || 'Waypoint ' + (i + 1),
          at: points[i + 1] ?? null,
        })),
        endpoint(to, lead.toPort, target),
      ],
      lengths: [
        ['Centerline', distance],
        ...(air
          ? []
          : ([
              ['Service loop', lead.slack],
              ['Estimate', estimate],
              ['Measured cut', lead.cut],
            ] satisfies [string, number | null][])),
      ],
      checks,
    };
  });
}

// Map panel X/Y into the underside of the actual seated slab. No connector
// depth follows from a 2D bend, a switch center or the schematic encoder.
function underside(c: Cabinet, drawing: Guide, group: TraceGroup) {
  const { width, depth } = group.panel;
  if (!width || !depth) return;
  if (group.panel.id.startsWith('players:')) {
    const frame = stationScene(c),
      thickness = c.players?.thickness;
    if (frame && thickness) return (x: number, y: number) => frame.panel(x, y, -thickness);
    return;
  }
  if (!/^(dock|mount|snapshot):/.test(group.panel.id)) return;
  const part = drawing.parts.find((p) => p.code === group.panelCode);
  // Both mounted slabs and controller previews store top then underside.
  const face = part?.faces[1];
  const a = face?.[0],
    b = face?.[1],
    d = face?.[3];
  if (!a || !b || !d) return;
  return (x: number, y: number) => {
    const axis = (key: keyof Point3) =>
      a[key] + ((b[key] - a[key]) * x) / width + ((d[key] - a[key]) * y) / depth;
    return { x: axis('x'), y: axis('y'), z: axis('z') };
  };
}

export function inspectionRoutes(
  c: Cabinet,
  unit: Unit,
  wiring?: Wiring,
): { drawing: Guide; routes: InspectionRoute[]; holds: string[] } {
  const drawing = guide(c, unit);
  const mounts = mountedPieces(c);
  const traces = assemblyTraces(c, wiring);
  const routes = cableRoutes(c, unit, mounts, traces.groups, wiring);
  for (const g of traces.groups) {
    const map = underside(c, drawing, g);
    const { width, depth } = g.panel;
    const at = ({ x, y }: { x: number | null; y: number | null }) =>
      map &&
      width !== null &&
      depth !== null &&
      x !== null &&
      y !== null &&
      x >= 0 &&
      x <= width &&
      y >= 0 &&
      y <= depth
        ? map(x, y)
        : null;
    const panelCodes = [g.panelCode, g.caseCode].filter(Boolean);
    const section = (panelCodes.join(' / ') || 'Unplaced') + ' · ' + g.name;
    const notes = removal(g.panel, mounts, unit);
    if (!map)
      notes.push(
        'Panel underside unavailable. Record connector positions in Electronics for a 3D route.',
      );
    const source = traces.preview ? 'Example wiring' : 'Project wiring';
    const common = { section, panel: g.panel.id, suggested: true, source, space: 'panel' as const };
    const longest = g.leads
      .filter((l) => l.target.kind === 'ground' && l.pin && !l.issues.length)
      .sort((a, b) => b.chain.length - a.chain.length)[0];
    if (longest && longest.chain.length >= 2) {
      const stops = longest.chain.flatMap((wire) => {
        const row = g.leads.find((l) => l.link === wire);
        if (!row || row.issues.length) return [];
        return [
          { label: leadName(row), at: at(row.target) },
          ...wire.route.map((p) => ({ label: 'Panel bend', at: at(p) })),
        ];
      });
      if (longest.chain.every((wire) => g.leads.some((l) => l.link === wire && !l.issues.length)))
        routes.push({
          ...common,
          id: 'chain:' + g.id,
          chainContacts: longest.chain.map((wire) => wire.target),
          title: 'Ground chain · ' + longest.chain.length + ' contacts',
          stops,
          codes: panelCodes,
          lengths: [],
          checks: notes,
        });
    }
    for (const [i, l] of g.leads.entries()) {
      const { target, link } = l;
      const control = [...g.controlCodes].find(([, id]) => id === target.part)?.[0];
      const codes = control ? [...panelCodes, control] : panelCodes;
      const estimate =
        link && wiring && !traces.preview && !l.issues.length
          ? estimateHarness(link, wiring, [g.panel])
          : null;
      const via = l.chain[1];
      const next =
        via && !l.issues.length
          ? g.leads.find((r) => r.link === via && !r.issues.length)
          : undefined;
      const anchor = estimate !== null && !via ? link?.estimate : undefined;
      const stops = [
        { label: leadName(l), at: at(target) },
        ...(link?.route ?? []).map((p) => ({ label: 'Panel bend', at: at(p) })),
        {
          label: next ? 'Via ' + leadName(next) : (anchor ? 'Panel estimate · ' : '') + pinName(l),
          at: next ? at(next.target) : anchor ? at(anchor) : null,
        },
      ];
      const lengths: InspectionRoute['lengths'] = traces.preview
        ? []
        : [
            ['Measured run', link?.length ?? null],
            ['Slack', link?.slack ?? null],
          ];
      if (estimate !== null) lengths.push(['Panel estimate with loop', estimate]);
      routes.push({
        ...common,
        id: 'contact:' + g.id + ':' + i,
        ...(link ? { linkId: link.id, wireLength: wireLength(link) } : {}),
        contact: target.id,
        title: [link?.tag, leadName(l), target.kind, link?.plug].filter(Boolean).join(' · '),
        codes,
        stops,
        lengths,
        checks: [...l.issues, ...notes],
      });
    }
  }
  return { drawing, routes, holds: traces.holds };
}
