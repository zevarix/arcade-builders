import { reconcileHardware } from './controller-hardware-model.mjs';
import { harnessCosts } from './auto-wire-cost.mjs';
import { outlineCosts } from './outline-cost.mjs';
import { cabinetGeometry, customLayer } from './cabinet-geometry.mjs';
import { Geo } from './outline-math.mjs';
import { installationCosts } from './series-cost.mjs';
import { PART_TYPES, type Component, type Design } from '../model.mjs';
import {
  getButtonProfile,
  matchesButtonDimensions,
  referenceName,
} from '../hardware/button-profiles.mjs';
import {
  deckReferenceName,
  getDeckOption,
  matchesDeckDimensions,
} from '../hardware/deck-profiles.mjs';
import { artArea, artFaces, type ArtFace } from './art-masks.mjs';
import type { ArtProject } from './art-model.mjs';
import { printLayout } from './art-print-layout.mjs';
import { artHeldFaces, type ArtHeldFace } from './artwork-develop.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { panelStockFor } from './corner-model.mjs';
import { cornerBudgetRows, returnPropagatedSpan } from './corner-plan.mjs';
import { costFingerprint, type Category, type CostItem, type Scope } from './cost-model.mjs';
import { sourceOf } from './dock-model.mjs';
import { deckBudgetMap } from './machining-deck-plan.mjs';
import { profiles, type BoardPlacement } from './pcb-profile.mjs';
import { modularMaterials } from './modular-model.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import {
  accessoryFaces,
  accessoryLabels,
  isPC,
  virtualPart,
  accessoryCuts,
  type AccessoryKind,
} from './accessory-model.mjs';
import { trimSchedule } from './trim-geometry.mjs';
import { finishes } from './trim-model.mjs';
import { motionKinds } from './motion-model.mjs';
import { controlKinds } from './station-model.mjs';
import { moduleKinds } from './equipment-model.mjs';
import { faces as shellKeys, names } from './surface-model.mjs';
import { includeElectronics } from './electronics-budget.mjs';
import { markStandReplaced, standCostItems, standRevision } from './display-stand-plan.mjs';

const squareFeet = (area: number) => area / 144;
const dimension = (value: number) => String(Number(value.toFixed(4)));

// A local change detector for slicer estimates. Ignore UI labels, prices,
// artwork bytes and print layout. No user data is needed in a revision label.
export function costRevision(project: ArtProject): string {
  function geometry({ panel, parts, pockets, boardReference }: Design) {
    return [
      [panel.width, panel.depth, panel.thickness, panel.radius],
      parts.map((p) => [
        p.id,
        p.kind,
        p.x,
        p.y,
        p.diameter,
        p.hole,
        p.plate,
        p.mounts,
        p.recess,
        p.underside,
        p.hardwareProfileId,
        ...(p.catalogVariantId ? [p.catalogVariantId] : []),
        p.deckReference,
      ]),
      pockets?.map((p) => [p.id, p.width, p.depth, p.height, p.radius, p.x, p.y]),
      boardReference,
    ];
  }
  const c = project.cabinet;
  const equipment = c?.equipment;
  const marquee = equipment?.marquee;
  const insert = marquee?.[marquee.mode];
  const shape = JSON.stringify([
    geometry(project.design),
    ...(project.wiring
      ? [
          project.wiring.boards.map((b) => [
            b.id,
            b.name,
            b.revision,
            ...(b.mount ? [b.mount] : []),
          ]),
          project.wiring.links.map((l) => [
            l.target,
            l.board,
            l.length,
            l.slack,
            ...(l.estimate || l.plug ? [l.plug, l.estimate, l.pin, l.via, l.route] : []),
          ]),
        ]
      : []),
    ...(project.workshop ? [project.workshop.revision] : []),
    c?.shell,
    ...(c?.geometry?.custom.length ? [cabinetGeometry(c)] : []),
    ...(c?.construction?.returnStock ? [c.construction.returnStock] : []),
    ...(c?.installation ? [c.installation] : []),
    ...(c?.form || c?.players || c?.motion
      ? [
          c.form,
          c.players && [
            c.players.mode,
            c.players.width,
            c.players.depth,
            c.players.thickness,
            c.players.rise,
            c.players.lift,
            c.players.travel,
            c.players.stations.map((p) => [
              p.id,
              p.x,
              p.up,
              p.angle,
              p.controls.map((q) => [
                q.id,
                q.kind,
                q.x,
                q.up,
                q.diameter,
                q.height,
                q.depth,
                ...(q.machining ? [q.machining] : []),
              ]),
            ]),
            ...(c.players.pockets?.length ? [c.players.pockets] : []),
          ],
          c.motion,
        ]
      : []),
    c?.source ? geometry(c.source.design) : null,
    c?.mount?.digest,
    c?.mount?.at,
    equipment?.display?.body,
    equipment?.display?.active,
    equipment?.display?.cover?.size,
    equipment?.display?.cover?.opening,
    equipment?.display?.cover?.thickness,
    ...standRevision(equipment?.display),
    marquee?.body,
    marquee?.mode,
    insert?.width,
    insert?.height,
    insert?.depth,
    ...(c?.accessories?.length
      ? [
          c.accessories.map(
            ({
              id,
              kind,
              face,
              mount,
              x,
              up,
              inset,
              width,
              height,
              depth,
              projection,
              pitchX,
              pitchY,
              diameter,
              openingWidth,
              openingHeight,
              fastener,
            }) => [
              id,
              kind,
              face,
              mount,
              x,
              up,
              inset,
              width,
              height,
              depth,
              projection,
              pitchX,
              pitchY,
              diameter,
              openingWidth,
              openingHeight,
              fastener,
            ],
          ),
        ]
      : []),
    ...(c?.trim?.length
      ? [
          c.trim.map((r) => [
            r.edge,
            r.width,
            r.stock,
            r.gapStart,
            r.gapLength,
            r.groove,
            r.slotWidth,
            r.slotDepth,
            r.offset,
          ]),
        ]
      : []),
    equipment?.modules.map(({ id, kind, body }) => [id, kind, body]),
    ...(equipment?.boards ?? []).map((b) => [
      b.id,
      b.profile,
      b.turn,
      b.x,
      b.y,
      b.z,
      b.rise,
      b.drop,
      b.left,
      b.right,
      b.rear,
      b.front,
      b.postHeight,
      b.postWidth,
      b.plug,
      b.bend,
      b.passPlug,
      b.passBend,
      b.lift,
    ]),
  ]);
  return 'geom-' + costFingerprint(shape);
}

// A dock may pin a single enclosure once and physically seat it several times.
// Always follow its slots. A mounted build takes precedence over the draft.
interface Station {
  id: string;
  wireId: string;
  name: string;
  design: Design;
  enclosure?: MeasuredEnclosure;
}
function stations(design: Design, c?: Cabinet): Station[] {
  const source = c?.mount?.source;
  if (source?.kind === 'arcade-builders-dock')
    return source.slots.map((slot) => {
      const enclosure = sourceOf(source, slot);
      return {
        id: 'controller-' + slot.id,
        wireId: ['dock', c?.id, source.id, slot.id, enclosure.id].join(':'),
        name: 'Dock · ' + slot.label,
        design: enclosure.source.design,
        enclosure,
      };
    });
  if (source)
    return [
      {
        id: 'controller',
        wireId: ['mount', c?.id, source.id].join(':'),
        name: 'Mounted deck',
        design: source.source.design,
        enclosure: source,
      },
    ];
  if (c?.source)
    return [
      {
        id: 'controller',
        wireId: 'snapshot:' + c.id,
        name: 'Cabinet snapshot',
        design: c.source.design,
      },
    ];
  return [
    { id: 'controller', wireId: 'controller', name: c ? 'Loose controller' : 'Controller', design },
  ];
}

function controlIdentity(part: Component, design: Design) {
  const ref = part.deckReference;
  const label = referenceName(part) ?? deckReferenceName(part);
  const type = PART_TYPES[part.kind];
  const key = ref
    ? ref.profileId + ':' + ref.optionId
    : (part.catalogVariantId ?? part.hardwareProfileId);
  const prefix = 'control:' + part.kind;
  // Only labels round. Different mounting dimensions need separate quotes
  // even if both names display the same size.
  const size = ':size:' + part.diameter + ':' + (part.hole ?? 'unknown');
  const bore = part.hole === null ? 'bore unspecified' : dimension(part.hole) + ' in bore';
  const dimensions = ' · Ø' + dimension(part.diameter) + ' in · ' + bore;
  if (key && label) {
    const id = prefix + ':' + key;
    const name =
      type.label +
      ' · ' +
      label +
      (!ref && part.catalogVariantId ? ' (' + part.catalogVariantId + ')' : '');
    // Use the same comparison as Hardware. Keep the existing key for
    // matching references, including openings the catalog doesn't specify.
    const option = ref && getDeckOption(part);
    const profile = !ref && getButtonProfile(part.hardwareProfileId);
    const custom = option
      ? !matchesDeckDimensions(part, option)
      : profile && !matchesButtonDimensions(part, profile);
    return custom
      ? { id: id + size, name: name + ' · Custom dimensions' + dimensions }
      : { id, name };
  }
  const board = design.boardReference;
  const pcb = board && (part.kind === 'button' || part.kind === 'auxiliary');
  const boardKey = pcb ? ':pcb:' + board.id + ':' + board.revision : '';
  const name = pcb
    ? part.kind === 'button'
      ? 'Board switch'
      : 'Auxiliary board switch'
    : type.label;
  const standard = part.diameter === type.diameter && part.hole === type.hole;
  return {
    id: prefix + boardKey + (standard ? '' : size),
    name: name + dimensions,
  };
}

function controlItems(panels: Station[]): CostItem[] {
  const groups = new Map<
    string,
    { name: string; parts: string[]; positions: Map<string, string[]>; category: Category }
  >();
  function count(
    id: string,
    name: string,
    location: string,
    category: Category,
    position?: { panel: string; label: string },
  ) {
    const row = groups.get(id) ?? {
      name,
      parts: [],
      positions: new Map<string, string[]>(),
      category,
    };
    if (position) {
      const labels = row.positions.get(position.panel) ?? [];
      labels.push(position.label);
      row.positions.set(position.panel, labels);
    }
    row.parts.push(location);
    groups.set(id, row);
  }
  for (const { design, name } of panels) {
    for (const part of design.parts) {
      const identity = controlIdentity(part, design);
      count(identity.id, identity.name, name + ' / ' + part.id, 'controls', {
        panel: name,
        label: part.label,
      });
    }
    const board = design.boardReference;
    if (board) {
      count(
        'board:' + board.id + ':' + board.revision,
        board.id + ' · ' + board.revision,
        name,
        'electronics',
      );
    }
  }
  const rows: CostItem[] = [];
  for (const [id, { name, parts, category, positions }] of groups) {
    const labels = parts.sort().join(', ');
    const display = [...positions]
      .map(([panel, names]) => panel + ' / ' + names.sort().join(', '))
      .sort()
      .join(' · ');
    // A replaced part beyond the visible source excerpt must still mark a
    // saved quote stale, even when the count stays the same.
    const source =
      labels.length <= 2048
        ? labels
        : labels.slice(0, 1999) +
          '… (' +
          parts.length +
          ' parts · ' +
          costFingerprint(labels) +
          ')';
    rows.push({
      id,
      name,
      category,
      unit: 'each',
      quantity: parts.length,
      source,
      ...(display ? { positions: display } : {}),
      hint:
        category === 'controls'
          ? 'One per position. Exclude any controls supplied with a board or kit. Count switches once.'
          : 'One board per referenced panel. Exclude switch rows if bundled with the board.',
    });
  }
  return rows;
}

function boardItem(id: string, name: string, board: BoardPlacement): CostItem {
  // A wiring assignment or a panel reference does not identify a specific
  // physical placement. Keep each instance visible for reconciliation.

  const profile = profiles[board.profile];
  return {
    id: 'pcb:' + id + ':' + board.id,
    name: 'Installed PCB · ' + profile.title,
    category: 'electronics',
    unit: 'each',
    quantity: 1,
    source: name + ' · ' + board.label + ' · ' + profile.title,
    hint:
      profile.note +
      ' No verified link to wiring or panel boards. Check for the same board in other rows and remove any duplicate.',
  };
}
function panelItems(station: Station, assigned: boolean): CostItem[] {
  const { id, name, design, enclosure } = station;
  const { width, depth, thickness, radius } = design.panel;
  const panel = `${dimension(width)} × ${dimension(depth)} × ${dimension(thickness)} in`;
  const rows: CostItem[] = [
    {
      id: 'stock:' + id,
      name: 'Controller panel stock',
      category: 'stock',
      quantity: squareFeet(width * depth),
      unit: 'ft²',
      source: name + ' · ' + panel,
      hint: 'Rectangular blank before cuts. Estimate only, not a nested sheet count.',
    },
    {
      id: 'trim:' + id,
      name: 'Controller edge trim',
      category: 'trim',
      unit: 'ft',
      quantity: (2 * (width + depth) - (8 - 2 * Math.PI) * radius) / 12,
      source: name + ' · full perimeter',
      hint: 'All four edges including corner arcs. Adjust for exposed edges or remove if untrimmed.',
    },
    {
      id: 'finish:' + id,
      name: 'Controller finish',
      category: 'finishes',
      unit: 'ft²',
      quantity: squareFeet(width * depth - (4 - Math.PI) * radius * radius),
      source: name + ' · one face',
      hint: 'Gross coverage before bores. Adjust for coat count or remove if included with stock.',
    },
  ];
  const mounting = design.parts.reduce((count, part) => count + (part.mounts?.length ?? 0), 0);
  rows.push({
    id: 'mounts:' + id,
    name: 'Control fasteners',
    category: 'hardware',
    unit: 'each',
    quantity: mounting === 0 ? null : mounting,
    source: name + ' · ' + mounting + ' mounting holes',
    hint: 'Allowance of one per mounting hole. Verify inserts, mounting method and hardware supplied with each control.',
  });
  if (enclosure)
    for (const part of modularMaterials(enclosure)) {
      rows.push({
        ...part,
        id: 'modular:' + id + ':' + part.id,
        unit: 'each',
        category: 'hardware',
        source: name + ' · ' + part.source,
      });
    }
  const boards = enclosure?.measurements.installation?.boards ?? [];
  for (const board of boards) rows.push(boardItem(id, name, board));
  if (!boards.length && !assigned && !design.boardReference && design.parts.length)
    rows.push({
      id: 'electronics:' + id,
      name: 'Encoder or controller board',
      category: 'electronics',
      unit: 'each',
      quantity: null,
      source: name + ' · no board specified',
      hint: 'Enter the number required. Remove if included in another assembly.',
    });
  const body = enclosure?.body;
  if (body?.kind === 'rectangular') {
    const area =
      2 * body.depth * Math.max(body.frontTop, body.rearTop) +
      body.width * (body.frontTop + body.rearTop);
    rows.push(
      {
        id: 'walls:' + id,
        name: 'Case wall stock',
        category: 'stock',
        unit: 'ft²',
        quantity: squareFeet(area),
        source: name + ' · rectangular case',
        hint: 'Four outside blanks before joinery. Verify wall thickness and nesting.',
      },
      {
        id: 'base:' + id,
        name: 'Case bottom stock',
        category: 'stock',
        unit: 'ft²',
        quantity: squareFeet(body.width * body.depth),
        source: name + ' · case bottom',
        hint: 'Outside footprint estimate before joinery. Verify base thickness.',
      },
    );
  } else if (body?.kind === 'unknown') {
    rows.push({
      id: 'walls:' + id,
      name: 'Case stock',
      category: 'stock',
      unit: 'ft²',
      quantity: null,
      source: name + ' · case dimensions missing',
      hint: 'Enter the total measured blank area.',
    });
  }
  return rows;
}

function partCategory(kind: AccessoryKind): Category {
  if (
    isPC(kind) ||
    [
      'led',
      'strip',
      'driver',
      'supply',
      'speaker',
      'amp',
      'volume',
      'sub',
      'usb',
      'power',
      'headphone',
      'bar',
      'sensor',
    ].includes(kind)
  )
    return 'electronics';
  if (
    ['flipper', 'nudge', 'launch', 'aux', 'spinner', 'trackball', 'fourWay', 'pedal'].includes(kind)
  )
    return 'controls';
  if (['caster', 'foot', 'hinge', 'lock', 'latch', 'handle', 'panel'].includes(kind))
    return 'hardware';
  if (['kick', 'lightbox'].includes(kind)) return 'display';
  return kind === 'graphic' ? 'artwork' : 'accessories';
}
function cabinetItems(c: Cabinet, faces: ArtFace[]): CostItem[] {
  const { rows, ledge, finish: coverage } = outlineCosts(c);
  let finish = coverage;
  const deck = c.players;
  const { profile, inside } = inspectShell(c.shell);
  if (deck) {
    const labels = deckBudgetMap(c);
    for (const p of deck.stations)
      for (const q of p.controls) {
        rows.push({
          id: 'station:' + q.id,
          name: p.label + ' · ' + q.label,
          unit: 'each',
          quantity: 1,
          category: 'controls',
          source: [
            controlKinds[q.kind],
            q.assignment,
            (q.diameter ?? '?') + ' in',
            labels.get(q.id) ?? '',
          ]
            .filter(Boolean)
            .join(' · '),
          hint:
            q.kind === 'wheel'
              ? 'Outside rim diameter. Check whether the sensor, interface and mounting hardware are included.'
              : 'One per position. Exclude controls supplied with a kit.',
        });
      }
  }
  const m = c.motion;
  if (m) {
    const spec =
      [m.driveWidth, m.driveHeight, m.driveDepth]
        .map((n) => (n === null ? '?' : dimension(n)))
        .join(' × ') +
      ' in · travel ' +
      (m.travel ?? '?') +
      (m.kind === 'lift' ? ' in' : '°');
    rows.push({
      id: 'motion:' + m.kind,
      category: 'hardware',
      name: motionKinds[m.kind] + ' mechanism',
      unit: 'each',
      quantity: 1,
      source: spec,
      hint: 'Frame, guides or hinge and stops. Check sizes and hardware separately.',
    });
    if (m.powered)
      rows.push({
        id: 'motion:motor',
        category: 'electronics',
        name: 'Display motor and drive',
        quantity: 1,
        unit: 'each',
        source: motionKinds[m.kind] + ' · ' + spec,
        hint: 'Omit if bundled. Verify load and power requirements separately.',
      });
  }
  const equipment = c.equipment;
  for (const key of shellKeys) {
    if (key === 'deck') {
      if (ledge) rows.push(ledge);
      continue;
    }
    if (key === 'marquee' && equipment?.marquee?.mode === 'screen') continue;
    const face = faces.find((f) => f.id === key);
    const thickness = key === 'display' ? equipment?.display?.cover?.thickness : face?.stock;
    const size = face
      ? `${dimension(face.width)} × ${dimension(face.height)} in`
      : 'Measurements missing';
    const material = thickness ? ` · ${dimension(thickness)} in stock` : '';
    const glazing =
      (key === 'display' && !!equipment?.display?.cover) ||
      (key === 'marquee' && !!equipment?.marquee);
    rows.push({
      id: 'stock:' + key,
      name: (face?.name ?? names[key]) + ' stock',
      category: 'stock',
      unit: 'ft²',
      quantity: face ? squareFeet(face.width * face.height) : null,
      source: 'Cabinet · ' + size + material,
      hint: glazing
        ? 'Rectangular backing or cover before openings. Excludes ink and display hardware.'
        : 'Rectangular blank before cutting. Confirm thickness and nesting to buy whole sheets.',
    });
    if (!glazing) finish = face && finish !== null ? finish + artArea(face) : null;
  }
  for (const [i] of (c.shell.returns ?? []).entries()) {
    const span = returnPropagatedSpan(c, i);
    const area = span !== null && inside ? inside * span : null;
    const stock = panelStockFor(c, 'return-' + (i + 1));
    rows.push({
      id: 'stock:return-' + (i + 1),
      name: 'Front step ' + (i + 1) + ' stock',
      unit: 'ft²',
      category: 'stock',
      quantity: area === null ? null : squareFeet(area),
      source: 'Cabinet · extra front segment' + (stock ? ` · ${dimension(stock)} in stock` : ''),
      hint: 'Inside span along the finished slope. Confirm stock and joinery.',
    });
    finish = finish !== null && area !== null ? finish + area : null;
  }
  const corners = cornerBudgetRows(c);
  rows.push(...corners.rows);
  if (finish !== null) finish += corners.finishSqIn;
  let perimeter = 0;
  const edge =
    c.geometry && customLayer(c, 'side')
      ? Geo.flatten(c.geometry.side, 0.002).map((p) => ({ y: p.x, z: p.y }))
      : profile;
  for (const [i, a] of edge.entries()) {
    const b = edge[(i + 1) % edge.length];
    if (b) perimeter += Math.hypot(b.y - a.y, b.z - a.z);
  }
  rows.push(
    {
      id: 'trim:sides',
      name: 'Cabinet edge trim',
      category: 'trim',
      unit: 'ft',
      quantity: perimeter ? (2 * perimeter) / 12 : null,
      source: 'Cabinet · both side profiles',
      hint:
        edge === profile
          ? 'Full perimeter including the back and bottom. Adjust to the edges you plan to cover.'
          : 'Approximate custom perimeter including the back and bottom. Confirm the actual edges to cover.',
    },
    {
      id: 'finish:shell',
      name: 'Cabinet finish',
      category: 'finishes',
      unit: 'ft²',
      quantity: finish === null ? null : squareFeet(finish),
      source: 'Cabinet · one coat on outside faces',
      hint: 'Profile area including uncut panel faces. Excludes separate bezel covers and marquee inserts.',
    },
    {
      id: 'hardware:shell',
      name: 'Cabinet fasteners',
      category: 'hardware',
      unit: 'each',
      quantity: null,
      source: 'Cabinet · no joint schedule',
      hint: 'Enter the planned count or remove if supplied with the cabinet.',
    },
  );
  if (c.mount?.source.kind === 'arcade-builders-dock') {
    rows.push({
      id: 'dock:receiver',
      name: 'Dock receiver',
      category: 'accessories',
      quantity: 1,
      unit: 'each',
      source: 'Cabinet · shared by ' + c.mount.source.slots.length + ' stations',
      hint: 'Receiver assembly only. Docked controllers are separate in Combined.',
    });
  }
  const display = equipment?.display;
  if (display) {
    rows.push({
      id: 'display:main',
      name: 'Main display',
      category: 'display',
      unit: 'each',
      quantity: 1,
      source: display.model.trim() ? display.model : 'Cabinet · display',
      hint: 'Add brackets separately if needed. Enter one owned to reuse a display.',
    });
    rows.push(...standCostItems(display));
  }
  const marquee = equipment?.marquee;
  if (marquee?.mode === 'screen') {
    rows.push({
      id: 'display:marquee',
      name: 'Marquee screen',
      category: 'display',
      unit: 'each',
      quantity: 1,
      source: marquee.screen.label.trim() ? marquee.screen.label : 'Cabinet · digital marquee',
    });
  }
  const detailed = c.accessories?.some((p) => isPC(p.kind) && p.kind !== 'tray');
  for (const p of c.accessories ?? []) {
    if (virtualPart(p.kind)) continue;
    const id = 'accessory:' + p.id;
    const source =
      accessoryFaces[p.face] +
      ' · ' +
      accessoryLabels[p.kind] +
      ' · ' +
      p.mount +
      ' · ' +
      p.color +
      (p.owned ? ' · Owned' : '');
    rows.push({
      id,
      name: p.label,
      category: partCategory(p.kind),
      unit: 'each',
      quantity: 1,
      source,
      have: p.owned ? 1 : 0,
      hint:
        isPC(p.kind) && detailed
          ? 'Individual components replace whole-computer budget rows. Verify supplied hardware.'
          : 'Check supplied hardware and kit contents before ordering.',
    });
    const holes = accessoryCuts(p).filter((c) => c.kind === 'fastener').length;
    if (holes)
      rows.push({
        id: 'fasteners:' + p.id,
        name: p.label + ' fasteners',
        category: 'hardware',
        unit: 'each',
        quantity: holes,
        source,
        hint: 'One per measured hole. Remove this allowance if supplied.',
      });
  }
  for (const board of equipment?.boards ?? []) rows.push(boardItem('cabinet', 'Cabinet', board));
  for (const module of equipment?.modules ?? []) {
    if (detailed && module.kind === 'computer') continue;
    const accessory = module.kind === 'other' || module.kind === 'filter';
    rows.push({
      id: 'module:' + module.id,
      name: module.label,
      category: accessory ? 'accessories' : 'electronics',
      unit: 'each',
      quantity: 1,
      source: 'Cabinet · ' + moduleKinds[module.kind] + ' · ' + module.id,
    });
  }
  return rows;
}

function printStock(
  project: ArtProject,
  faces: ArtFace[],
  standalone = false,
  held: readonly ArtHeldFace[] = [],
): CostItem[] {
  const { layers, print } = project.artwork;
  const hasInk = faces.some(
    ({ id, controller }) =>
      !!controller?.panelImage ||
      !!controller?.panelPattern ||
      !!controller?.decals?.length ||
      layers.some((l) => !l.hidden && l.opacity > 0 && l.faces.includes(id)),
  );
  if (!hasInk) return [];
  const roll = print.mode === 'roll';
  const row: CostItem = {
    id: (standalone ? 'artwork:controller:' : 'artwork:') + (roll ? 'roll' : 'sheets'),
    name: (roll ? 'Artwork roll' : 'Artwork sheets') + (standalone ? ' · controller' : ''),
    category: 'artwork',
    unit: roll ? 'in' : 'sheets',
    quantity: null,
    source:
      (standalone ? 'Standalone controller · ' : 'Cabinet artwork · ') +
      (roll
        ? dimension(print.width) + ' in wide'
        : dimension(print.width) + ' × ' + dimension(print.height) + ' in'),
  };
  try {
    const { quantities } = printLayout(faces, print);
    row.quantity = quantities.rollLengthIn ?? quantities.sheetCount;
    const heldNote = held.length
      ? ` ${held.length} held closure${held.length === 1 ? '' : 's'} excluded.`
      : '';
    row.hint = `${faces.length} faces including blanks · ${dimension(squareFeet(quantities.purchasedSqIn))} ft². Layout waste and margins already included.${heldNote}`;
  } catch (error) {
    row.hint = error instanceof Error ? error.message : 'Check the Artwork print settings.';
  }
  return [row];
}

export function costItems(project: ArtProject, scope: Scope): CostItem[] {
  const cabinet = scope === 'controller' ? undefined : project.cabinet;
  if (scope === 'cabinet' && !cabinet) return [];
  const faces = artFaces(project.design, cabinet);
  const panels =
    scope === 'cabinet' || (cabinet?.players && !cabinet.mount && !cabinet.source)
      ? []
      : stations(project.design, cabinet);
  // The shell's Artwork print layout has no controller surface until a panel
  // is attached. Price the loose panel's standalone print job separately.
  const loose =
    scope === 'combined' && cabinet && !cabinet.mount && !cabinet.source && !cabinet.players;
  // Cabinet covers the shell and player stations. A mounted, docked or
  // snapshot controller contributes its harness only in Combined.
  const harness: CostItem[] = [];
  let estimates = new Map<string, number>();
  const assigned = new Set<Station>();
  const referenced = new Set<string>();
  const w = project.wiring;
  const src = cabinet?.mount?.source;
  const dormant =
    cabinet && src?.kind === 'arcade-builders-dock' && src.schemaVersion === 2
      ? (src.configurations ?? [])
          .filter((cfg) => cfg.id !== src.activeConfigurationId)
          .flatMap((cfg) => cfg.slots.map((s) => ['dock', cabinet.id, src.id, s.id, ''].join(':')))
      : [];
  const leads = w?.links.filter(({ target }) => {
    if (dormant.some((p) => target.startsWith(p))) return false;
    if (target.startsWith('controller:')) return !cabinet || loose;
    return (
      !!cabinet &&
      (scope === 'combined' || target.startsWith('parts:') || target.startsWith('players:'))
    );
  });
  if (w && leads?.length) {
    // An encoder replaces only the allowances of its own stations. Count a
    // shared encoder once, giving a physical reference on its map precedence.
    const mapped = new Set<string>();
    for (const lead of leads) {
      if (!w.boards.some((b) => b.id === lead.board)) continue;
      mapped.add(lead.board);
      const panel = panels.find((p) => lead.target.startsWith(p.wireId + ':'));
      if (panel) {
        assigned.add(panel);
        if (panel.design.boardReference) referenced.add(lead.board);
      }
    }
    const costs = harnessCosts(project, w, leads, !!cabinet);
    harness.push(...costs.items);
    estimates = costs.estimates;
    for (const b of w.boards)
      if (mapped.has(b.id) && !referenced.has(b.id))
        harness.push({
          id: 'wiring:board:' + b.id,
          name: b.name || 'Encoder',
          category: 'electronics',
          unit: 'each',
          quantity: 1,
          source: 'Wiring · ' + (b.revision || 'Revision unknown'),
          hint: 'One assigned encoder. Check against supplied hardware and kits.',
        });
  }
  const trim = cabinet ? trimSchedule(cabinet) : [];
  const replaced = new Set(
    trim.map(({ run }) => {
      const key = run.edge.split(':')[0];
      return 'trim:' + (key === 'left' || key === 'right' ? 'sides' : key);
    }),
  );
  const measured: CostItem[] = trim
    .filter(({ run }) => run.finish !== 'bare')
    .map((t) => ({
      id: 'edge:' + t.run.edge,
      name: t.name + ' · ' + finishes[t.run.finish],
      category: 'trim',
      unit: 'ft',
      quantity: t.purchase === null ? null : t.purchase / 12,
      source:
        t.run.color +
        ' · ' +
        (t.run.width ? dimension(t.run.width) + ' in' : 'Width unknown') +
        ' · ' +
        (t.run.waste ?? 'Unknown') +
        '% waste',
      hint: 'Explicit edge paths replace full perimeter allowances. Includes entered waste and joins. Check shared offcuts before purchase.',
    }));
  // The workshop supplies separate dock blanks. Retain the gross allowances
  // for projects without a dock plan, and keep loose controllers independent.
  const dockPlan =
    cabinet?.mount?.source.kind === 'arcade-builders-dock' && project.workshop?.record.fabrication;
  if (dockPlan) {
    const listed = new Set(project.workshop?.items.map((item) => item.id));
    if (dockPlan.receiver.mode === 'Use cabinet ledge' || listed.has('shop:receiver:RX'))
      replaced.add('dock:receiver');
    for (const [i, slot] of dockPlan.cases.entries()) {
      const id = 'shop:case:C' + (i + 1) + '-';
      if (listed.has(id + 'T')) replaced.add('stock:controller-' + slot.slot);
      if (listed.has(id + 'B')) replaced.add('base:controller-' + slot.slot);
      if (listed.has(id + 'L')) replaced.add('walls:controller-' + slot.slot);
    }
  }
  if (project.workshop) markStandReplaced(replaced, project.workshop.items);
  const held = artHeldFaces(cabinet);
  const rows = [
    ...harness,
    ...measured,
    ...controlItems(panels),
    ...panels.flatMap((p) => panelItems(p, assigned.has(p))).filter((row) => !replaced.has(row.id)),
    ...(cabinet ? installationCosts(cabinet) : []),
    ...(cabinet
      ? cabinetItems(cabinet, faces).filter((row) => {
          if (replaced.has(row.id)) return false;
          if (!project.workshop) return true;
          if (row.category === 'stock') return false;
          return (
            row.id !== 'hardware:shell' ||
            !project.workshop.items.some((i) => i.id.startsWith('shop:fitting:'))
          );
        })
      : []),
    ...(cabinet && project.workshop
      ? project.workshop.items.filter((r) => scope === 'combined' || !r.id.startsWith('shop:case:'))
      : []),
    ...printStock(
      project,
      scope === 'cabinet' ? faces.filter((f) => !f.controller) : faces,
      !cabinet,
      held,
    ),
    ...(loose ? printStock(project, artFaces(project.design), true) : []),
  ];
  if (cabinet?.electronics)
    includeElectronics(rows, cabinet, w, leads ?? [], referenced, estimates);
  if (scope === 'combined') reconcileHardware(project, rows);
  return rows;
}
