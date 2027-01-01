import { cabinetSpans, spanLength } from './shell-spans.mjs';
import { outlineSolids } from './outline-solids.mjs';
import { installationGeometry } from './series-geometry.mjs';
import { familyChecks } from './series-fit.mjs';
import { bounds } from './enclosure-installed.mjs';
import { footprint } from './form-geometry.mjs';
import { memberDetail } from './woodworking-geometry.mjs';
import type { Design } from '../model.mjs';
import { accessoryGeometry, supportHeight } from './accessory-geometry.mjs';
import { accessoryFaces, casterBrakes, virtualPart, type Accessory } from './accessory-model.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { rectangle, toAssembly, type Point3 } from './enclosure-geometry.mjs';
import { standGeometry, type StandPart } from './display-stand-geometry.mjs';
import { boxPoints, geometry } from './equipment-geometry.mjs';
import { previewOffset } from './equipment-model.mjs';
import { fitMount, transform } from './mount-fit.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { shellSchedule, stockSchedule } from './construction-stock.mjs';
import { stationSolids } from './station-geometry.mjs';
import { structuralMembers } from './structure-geometry.mjs';
import { names, side } from './surface-model.mjs';
import { deckAssemblyDetails } from './machining-deck-plan.mjs';

type Direction = [number, number, number];
export interface Piece {
  code: string;
  name: string;
  detail: string;
  // One displacement vector per rigid part. Only the projection uses it.
  direction: Direction;
  faces: Point3[][];
  reference: boolean;
  // Trailing faces are visible control symbols, never drill diameters.
  symbols?: number;
}
export type AssemblyStage =
  'sides' | 'base' | 'supports' | 'frame' | 'equipment' | 'controls' | 'close';
interface Step {
  stage: AssemblyStage;
  title: string;
  action: string;
  checks: string[];
  parts: Piece[];
}
function step(stage: AssemblyStage, title: string, action: string): Step {
  return { stage, title, action, checks: [], parts: [] };
}
// A flat face stays flat if the corresponding thickness is unknown.
function prism(points: Point3[], count = 4): Point3[][] {
  if (!count || !points.length) return [];
  if (points.length === count) return [points];
  const front = points.slice(0, count),
    back = points.slice(count);
  const faces = [front, back];
  for (const [i, p] of front.entries()) {
    const q = front.at(i - 1),
      r = back.at(i - 1),
      s = back[i];
    if (q && r && s) faces.push([p, q, r, s]);
  }
  return faces;
}
function piece(
  s: Step,
  code: string,
  name: string,
  detail: string,
  direction: Direction,
  faces: Point3[][],
  reference = false,
  symbols = 0,
) {
  s.parts.push({
    code,
    name,
    detail: faces.length ? detail : 'Not drawn · ' + detail,
    direction,
    faces,
    reference,
    ...(symbols ? { symbols } : {}),
  });
}
function shellParts(c: Cabinet, unit: Unit) {
  const sides = step(
    'sides',
    'Mark the sides',
    'Pair the side sheets. Mark the inside faces, rear datum, base and each front return. Check both outlines against the same profile.',
  );
  const base = step(
    'base',
    'Locate the base',
    'Check the width between the sides at both ends. Mark support positions and confirm access to their fasteners before closing the shell.',
  );
  const frame = step(
    'frame',
    'Dry-fit the shell',
    'Clamp the face spans between the sides. Compare both diagonals, the control slope and the display opening. Keep removable faces and the back loose.',
  );
  const equipment = step(
    'equipment',
    'Fit equipment',
    'Confirm attachment points, ventilation and tool access. Check plugs and cable bends with the display and sign in place.',
  );
  const controls = step(
    'controls',
    'Seat the controls',
    'Check the ledge against the playing surface. Verify bearing, reach, wiring slack and release clearance for each player.',
  );
  const close = step(
    'close',
    'Check access and close',
    'Label removable connections. Rehearse opening and removal before fitting the back. Check retention and restraint with all panels in place.',
  );
  const { profile, width, height, depth } = inspectShell(c.shell);
  const { left, right } = c.shell;
  const m = measurements(unit).length;
  const outside = [width, depth, height].map(m).join(' × ');
  const sheet = outlineSolids(c).side ?? profile;
  const stock = stockSchedule(c);
  const spans = cabinetSpans(c);
  const sidesAt = (x: number) => sheet.map((p) => ({ x, ...p }));
  for (const [i, row] of shellSchedule(c).entries()) {
    const { key, label, span, thickness } = row;
    const code = String(i + 1);
    // Keep the original station index for all other spans. The custom top
    // is drawn with the controls, so only retain a separate support ledge.
    const dimensions = stock[i];
    if (!dimensions) continue;
    const detail = m(dimensions.width) + ' × ' + m(dimensions.span);
    if (side(key)) {
      const dir = key === 'left' ? -1 : 1;
      const x = dir < 0 ? 0 : width;
      const points =
        x === null ? [] : sidesAt(x).concat(thickness === null ? [] : sidesAt(x - dir * thickness));
      piece(
        sides,
        code,
        label,
        detail + ' · stock ' + m(thickness),
        [dir * 1.65, 0, 0],
        prism(points, sheet.length),
      );
      continue;
    }
    const face = spans?.[i - 2];
    const a = face?.start ?? profile[i - 2],
      b = face?.end ?? profile[(i - 1) % profile.length];
    const points =
      a && b && width !== null && left !== null && right !== null
        ? [
            { x: left, ...a },
            { x: width - right, ...a },
            { x: width - right, ...b },
            { x: left, ...b },
          ]
        : [];
    // Outward normal of the actual perimeter segment, including horizontal returns.
    const length = a && b ? spanLength(a, b) : span;
    const d: Direction =
      a && b && length ? [0, (b.z - a.z) / length, (a.y - b.y) / length] : [0, 0, 0];
    const held =
      (key === 'deck' && !!(c.mount ?? c.players)) ||
      (key === 'display' && !!c.equipment?.display) ||
      (key === 'marquee' && !!c.equipment?.marquee);
    const stage = key === 'base' ? base : key === 'back' ? close : frame;
    if (thickness !== null)
      points.push(
        ...points.map((p) => ({ x: p.x, y: p.y - d[1] * thickness, z: p.z - d[2] * thickness })),
      );
    if (dimensions.outline !== 'top')
      piece(
        stage,
        code,
        label,
        detail +
          ' · stock ' +
          m(thickness) +
          ' · ' +
          (dimensions.explanation ??
            (held ? 'check whether the fitted part replaces this face' : 'nominal span')),
        d,
        prism(points),
        held || dimensions.disposition === 'unresolved',
      );
    if (face?.transition.length && width !== null && left !== null && right !== null) {
      const r = width - right;
      const facets = face.transition.flatMap((a, j) => {
        const b = face.transition[j + 1];
        return b
          ? [
              [
                { x: left, ...a },
                { x: r, ...a },
                { x: r, ...b },
                { x: left, ...b },
              ],
            ]
          : [];
      });
      piece(
        stage,
        'GC' + code,
        'Corner closure · ' + label,
        'Reference only · specify material, bent or segmented construction and joints.',
        d,
        facets,
        true,
      );
    }
  }
  for (const op of c.construction?.operations ?? []) {
    const stage = side(op.panel)
      ? sides
      : op.panel === 'base'
        ? base
        : op.panel === 'back'
          ? close
          : frame;
    stage.checks.push(
      names[op.panel] +
        ' · ' +
        op.label +
        (op.count ? ' · ' + op.count + ' pilots' : '') +
        '. Check the position in Joinery & cuts.',
    );
  }
  if (c.trim?.length)
    sides.checks.push(
      'Check ' + c.trim.length + ' trim runs against the edge schedule before making slots.',
    );
  return { sides, base, frame, equipment, controls, close, outside };
}
function supportParts(c: Cabinet, unit: Unit) {
  const supports = step(
    'supports',
    'Dry-fit the supports',
    'Mark positions from the outside left, rear and base. Check bearing at each end, fastener access and diagonals with the service panel removed. Verify loads and joints on the actual build.',
  );
  for (const member of structuralMembers(c)) {
    const { code, label, points, y, depth, side, issues } = member;
    const detail = memberDetail(member, unit);
    // Pull side stock outward and opening frames toward their panel.
    const direction: Direction = side
      ? [side === 'right' ? 0.85 : -0.85, 0, 0]
      : [0, y + depth / 2 > (c.shell.base ?? 0) / 2 ? 0.75 : -0.75, 0];
    piece(supports, code, label, detail, direction, prism(points));
    for (const issue of issues) supports.checks.push(code + ' · ' + issue);
  }
  return supports;
}
function controlRings(d: Design, point: (x: number, y: number) => Point3) {
  return d.parts.map((p) =>
    Array.from({ length: 16 }, (_, i) => {
      const a = (i * Math.PI) / 8;
      return point(p.x + (Math.cos(a) * p.diameter) / 2, p.y + (Math.sin(a) * p.diameter) / 2);
    }),
  );
}
type MountedItem = NonNullable<ReturnType<typeof fitMount>>['items'][number];
interface MountedPiece {
  code: string;
  slotId: string | null;
  slotIndex: number;
  item: MountedItem;
  solid: MountedItem['solids'][number];
}
// Keep labels in one order across the guide, part catalog and wiring. Extra
// layers, missing cases and unpositioned slots all affect the later codes.
function mountedRows(items: MountedItem[]): MountedPiece[] {
  const rows: MountedPiece[] = [];
  for (const [slotIndex, item] of items.entries()) {
    for (const solid of item.solids) {
      if (solid.kind === 'footprint' || solid.kind === 'required-empty') continue;
      rows.push({
        code: 'M' + (rows.length + 1),
        slotId: item.slot?.id ?? null,
        slotIndex,
        item,
        solid,
      });
    }
  }
  return rows;
}
export function mountedPieces(c: Cabinet): MountedPiece[] {
  return mountedRows(c.mount ? (fitMount(c.shell, c.mount, c.equipment, c)?.items ?? []) : []);
}

function playerParts(c: Cabinet, s: Step, unit: Unit) {
  const m = measurements(unit).length;
  const { width, left, right, rearY, rear } = c.shell;
  const { pitch } = inspectShell(c.shell);
  const groups = stationSolids(c);
  const { box, top } = outlineSolids(c);
  if (box)
    piece(
      s,
      'GB',
      'Controller box',
      'Body envelope · verify wall construction and service access',
      [0, 1.45, 0.4],
      prism([...box.top, ...box.bottom], box.top.length),
      true,
    );
  if (top && (!groups.length || c.mount))
    piece(
      s,
      'GT',
      'Controller top',
      'Custom outline · verify seating and clearances',
      [0, 1.6, 0.8],
      prism([...top.top, ...top.bottom], top.top.length),
    );
  const deckInfo = deckAssemblyDetails(c, unit);
  for (const [i, p] of groups.entries()) {
    const extra = i === 0 ? deckInfo?.deckNote : deckInfo?.controls.get(p.id);
    piece(
      s,
      'P' + (i + 1),
      p.label,
      [
        i === 0 ? 'Player deck' : 'Control envelope',
        p.unknown ? 'incomplete measurements' : '',
        extra,
      ]
        .filter(Boolean)
        .join(' · '),
      [0, 1.6, i ? 1.2 : 0.8],
      top && !c.mount && p.id === 'deck'
        ? prism([...top.top, ...top.bottom], top.top.length)
        : prism(p.points),
    );
  }
  if (deckInfo?.checks.length) s.checks.push(...deckInfo.checks);
  const mount = c.mount;
  if (mount) {
    const fit = fitMount(c.shell, mount, c.equipment, c);
    if (!fit) {
      s.checks.push('Mount not drawn. Complete the ledge position and slope.');
      return;
    }
    if (mount.source.kind === 'arcade-builders-dock') {
      const r = mount.source.receiver;
      piece(
        s,
        'D',
        'Dock receiver',
        m(r.width) + ' × ' + m(r.depth) + ' · seating plane only',
        [0, 1.35, 0.55],
        r.width && r.depth
          ? [
              rectangle(r.width, r.depth).map((p) =>
                transform(fit.origin, fit.angle, { ...p, z: 0 }),
              ),
            ]
          : [],
        true,
      );
    }
    for (const { slotIndex: i, item, solid, code } of mountedRows(fit.items)) {
      const frame = item.assembly.geometry.frame;
      const offset = (i - (fit.items.length - 1) / 2) * 0.75;
      const design = item.e.source.design;
      const panel = solid.kind === 'panel';
      const faces = prism(solid.points);
      if (panel && frame)
        faces.push(
          ...controlRings(design, (x, y) =>
            transform(item.origin, fit.angle, toAssembly(frame, { x, y, belowTop: -item.finish })),
          ),
        );
      piece(
        s,
        code,
        item.label + ' · ' + solid.label,
        panel
          ? design.parts.length +
              ' controls · ' +
              m(design.panel.width) +
              ' × ' +
              m(design.panel.depth)
          : 'Mounted ' + solid.kind,
        [offset, 2, solid.moving ? 1.48 : 0.75],
        faces,
        false,
        panel && frame ? design.parts.length : 0,
      );
    }
    for (const [i, item] of fit.items.entries()) {
      const frame = item.assembly.geometry.frame;
      const slot = mount.slots[i];
      if (item.slot && slot)
        s.checks.push(
          item.label +
            ' · service ' +
            slot.service +
            ' · ' +
            (item.remove?.kind === 'translation'
              ? 'removal travel ' + m(Math.hypot(item.remove.dx, item.remove.dy, item.remove.dz))
              : 'removal travel unknown') +
            '.',
        );
      if (!frame) s.checks.push(item.label + ' · panel not drawn. Check its measured pose.');
      if (item.hits.length || item.warnings.length || item.unknown.length)
        s.checks.push(
          item.label +
            ' · review Mount for ' +
            item.hits.length +
            ' possible collisions, ' +
            item.warnings.length +
            ' warnings and ' +
            item.unknown.length +
            ' unknowns.',
        );
    }
  } else if (c.source && c.surfaces?.preview) {
    const d = c.source.design,
      panel = d.panel;
    const faces: Point3[][] = [];
    if (
      width !== null &&
      left !== null &&
      right !== null &&
      rearY !== null &&
      rear !== null &&
      pitch !== null
    ) {
      const origin = { x: previewOffset(c, width, left, right, panel.width), y: rearY, z: rear };
      const at = (x: number, y: number, z: number) => transform(origin, pitch, { x, y, z });
      faces.push(
        ...prism(
          [panel.thickness, 0].flatMap((z) =>
            rectangle(panel.width, panel.depth).map((p) => at(p.x, p.y, z)),
          ),
        ),
        ...controlRings(d, (x, y) => at(x, y, panel.thickness)),
      );
    }
    piece(
      s,
      'C',
      'Controller preview',
      m(panel.width) + ' × ' + m(panel.depth) + ' · ' + d.parts.length + ' controls',
      [0, 1.7, 1],
      faces,
      true,
      faces.length ? d.parts.length : 0,
    );
  }
}
export function inAssembly(c: Cabinet, p: Accessory) {
  return (
    !virtualPart(p.kind) &&
    (p.face !== 'floor' || (p.kind === 'pedal' && c.installation?.kind === 'driver'))
  );
}
export function guide(c: Cabinet, unit: Unit) {
  const { sides, base, frame, equipment, controls, close, outside } = shellParts(c, unit);
  const m = measurements(unit).length;
  for (const [index, item] of installationGeometry(c).parts.entries()) {
    const stand = c.installation?.kind === 'pedestal';
    piece(
      stand ? base : controls,
      'I' + (index + 1),
      item.name,
      footprint(bounds(item.points), unit),
      stand ? [0, 0, -1] : [0, 1, 0],
      prism(item.points),
    );
  }
  for (const [i, p] of (c.accessories ?? []).entries()) {
    if (!inAssembly(c, p)) continue;
    const g = accessoryGeometry(c, p);
    const start = g?.point(0, 0),
      end = g?.point(0, 0, 2);
    const direction: Direction =
      start && end ? [end.x - start.x, end.y - start.y, end.z - start.z] : [0, 0, 0];
    const faces = g
      ? [
          ...prism(g.outside),
          ...prism(g.inside),
          ...g.spaces.filter((x) => x.role === 'box').flatMap((x) => prism(x.points)),
        ]
      : [];
    if (!faces.length && g?.footprint.length) faces.push(g.footprint);
    const onBase = p.kind === 'caster' || p.kind === 'foot';
    const stage = onBase ? base : p.face === 'inside' ? equipment : close;
    let detail = accessoryFaces[p.face] + ' · ' + m(p.width) + ' × ' + m(p.height);
    if (p.depth === null || p.projection === null) detail += ' · incomplete depth';
    if (onBase) detail += ' · lift ' + m(supportHeight(p));
    if (p.kind === 'caster') detail += ' · ' + casterBrakes[p.brake ?? 'unknown'];
    if (p.swing !== null) detail += ' · swing ' + p.swing + '°';
    if (p.pull !== null || p.kind === 'panel' || p.kind === 'coin' || p.kind === 'hatch')
      detail += ' · ' + p.removal + ' travel ' + m(p.pull);
    piece(stage, 'A' + (i + 1), p.label, detail, direction, faces);
  }
  if (c.equipment) {
    const { parts, missing } = geometry(c.equipment);
    for (const [i, p] of parts.entries()) {
      if (p.role === 'space' || p.role === 'bay' || p.role === 'image') continue;
      const dy =
        p.role === 'cover' ? 1.95 : p.role === 'module' ? -1.65 : p.role === 'bracket' ? -0.8 : 0.5;
      piece(
        equipment,
        'E' + (i + 1),
        p.label,
        p.minimum ? 'Minimum known bounds' : 'Equipment · ' + p.role,
        [0, dy, 0],
        prism(p.points),
      );
    }
    const cover = c.equipment.display?.cover,
      sign = c.equipment.marquee;
    if (cover)
      equipment.checks.push(
        'Bezel withdrawal · ' + m(cover.pull) + '. Check retention and support.',
      );
    if (sign)
      equipment.checks.push(
        'Sign withdrawal · ' + m(sign[sign.mode].pull) + '. Check retention and cable release.',
      );
    if (missing.length)
      equipment.checks.push('Check missing equipment measurements · ' + missing.join(', ') + '.');
  }
  const stand = standGeometry(c);
  if (stand.active) {
    const physicalStand = stand.parts.filter((p) => p.role !== 'space');
    const posts = physicalStand.filter((p) => p.standRole === 'post');
    const direction = (p: StandPart): Direction => {
      if (p.standRole === 'post') {
        const idx = posts.indexOf(p);
        const dx = posts.length === 2 ? (idx === 0 ? -0.55 : 0.55) : 0;
        return [dx, -1.9, 0.35];
      }
      if (p.standRole === 'base') return [0, -1.9, -0.75];
      if (p.standRole === 'attachment') return [0, -1.0, 0];
      if (p.standRole === 'cover') return [0, -0.75, -0.55];
      return p.label === 'Stand crossbar' ? [0, -1.35, 0.45] : [0, -0.8, 0.55];
    };
    for (const [i, p] of physicalStand.entries()) {
      piece(
        equipment,
        'T' + (i + 1),
        p.label,
        footprint(bounds(p.points), unit) +
          ' · ' +
          (p.structural ? 'stand ' + p.standRole : 'non-structural cable cover') +
          (p.reference ? ' · reference only' : ''),
        direction(p),
        prism(p.points),
        p.reference,
      );
    }
    if (stand.missing.length)
      equipment.checks.push(
        'Check missing display stand measurements · ' + stand.missing.join(', ') + '.',
      );
  }
  playerParts(c, controls, unit);
  for (const p of c.review?.contacts ?? [])
    base.checks.push('Review contact · ' + p.label + ' · height ' + m(p.height) + '.');
  for (const [i, d] of (c.review?.doors ?? []).entries())
    piece(
      close,
      'S' + (i + 1),
      d.label,
      d.face +
        ' · ' +
        (d.opening === 'hinged'
          ? d.hinge + ' hinge · ' + (d.swing === null ? 'unknown sweep' : d.swing + '°')
          : d.opening + ' · ' + m(d.pull)) +
        ' · tool space ' +
        m(d.tool) +
        ' · support ' +
        (d.support || 'Unknown'),
      [0, 0, 0],
      prism(boxPoints(d.body) ?? []),
      true,
    );
  // Group service work by the fittings it needs, without parsing display text.
  const servicePlan: { stage: AssemblyStage; title: string; action: string; target?: string }[] = [
    {
      stage: 'close',
      title: 'Prepare for access',
      action:
        'Match the revision. Disconnect power and support each removable assembly before releasing it. Check the service opening, tool space and cable release in Review.',
    },
    ...(!c.review?.removals.length
      ? [
          {
            stage: 'equipment' as const,
            title: 'Plan equipment removal',
            action:
              'Removal paths unknown. Add the equipment, direction, distance and connector plan in Review.',
          },
        ]
      : []),
    ...(c.review?.removals ?? []).map((r) => ({
      stage: 'equipment' as const,
      target: r.target,
      title: r.label,
      action:
        r.label +
        ' · ' +
        r.direction +
        ' removal ' +
        m(r.distance) +
        ' · connector plan ' +
        (r.connector || 'Unknown') +
        '.',
    })),
    ...(c.mount?.source.kind === 'arcade-builders-dock'
      ? [
          {
            stage: 'controls' as const,
            title: 'Release and refit the sticks',
            action:
              'Record each controller slot and plug label. Verify release and travel with neighbors in place. Refit each controller to its original slot.',
          },
        ]
      : []),
    {
      stage: 'close',
      title: 'Refit and check',
      action:
        'Restore fasteners and retention. Match wire IDs to both ends, restore cable slack and recheck panel travel, ventilation and loaded supports. Record the physical trial.',
    },
  ];
  for (const action of familyChecks(c, unit))
    servicePlan.push({
      stage: c.installation?.kind === 'pedestal' ? 'base' : 'controls',
      title: 'Installation check',
      action,
    });
  const service = servicePlan.map((entry) => entry.action);
  const steps = [sides, base, supportParts(c, unit), frame, equipment, controls, close].filter(
    (x) => x.parts.length || x.checks.length,
  );
  return { unit, outside, service, servicePlan, steps, parts: steps.flatMap((x) => x.parts) };
}
export type Guide = ReturnType<typeof guide>;
