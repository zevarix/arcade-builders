import type { Cabinet } from './cabinet-model.mjs';
import type { CostItem } from './cost-model.mjs';
import { standFloorZ, standGeometry } from './display-stand-geometry.mjs';
import { standEvidenceMissing, type DisplayStand } from './display-stand-model.mjs';
import type { Display } from './equipment-model.mjs';
import { facts, measurements, paragraph, section, table, type Unit } from './plan-document.mjs';
import type { FittedPart } from './ready-assemblies.mjs';
import type { HardwareRow } from './ready-hardware-plan.mjs';
import type { Face } from './surface-model.mjs';

type Length = (n: number | null) => string;

const SEP = ' · ';
const VESA_LABEL = 'Display VESA bracket and fasteners';
const ATTACH_LABEL = 'Rear upright shell attachment hardware';
const COVER_LABEL = 'Rear display cable cover (non-structural)';
const SHROUD = 'Non-structural cable shroud only';
const DXF_EX = 'excluded from cabinet panel DXFs';
const UNVERIFIED = 'Unverified allowance';
const CONFIRM_MANUAL = 'Confirm against display manual';
const VERIFY_PHYS = 'Verify load rating, stability and anchorage physically.';
const NO_SOURCE = 'Source unspecified';
const NO_VESA = 'VESA pattern unknown';
const NO_FAST = 'VESA fasteners unknown';
const NO_AF = 'Shell attachment fasteners unknown';
const EX_REF = 'Example reference';
const EX_WARN = 'Example reference only — replace with measured hardware before ordering.';

const sizeU = (m: Length, ...v: (number | null)[]) => v.map(m).join(' × ');
const kg = (n: number | null) => (n === null ? 'Unknown' : String(Number(n.toFixed(3))) + ' kg');
const join = (...parts: string[]) => parts.join(SEP);
const hasAll = (...v: (number | null)[]) => v.every((x) => x !== null);

const kindLabels = {
  example: EX_REF,
  purchased: 'Purchased assembly',
  custom: 'Builder-measured stock',
} as const;

const arrLabels = {
  floor: 'Independent rear floor stand',
  attached: 'Pedestal-attached rear upright',
} as const;

function activeStand(display?: Display | null): DisplayStand | undefined {
  return display?.external ? display.stand : undefined;
}

function inspectStand(s: DisplayStand) {
  const attached = s.arrangement === 'attached';
  const example = s.kind === 'example';
  const vesa = hasAll(s.vesaWidth, s.vesaHeight);
  const cover = s.coverWidth !== null || s.coverHeight !== null || s.coverDepth !== null;
  const fullCover = hasAll(s.coverWidth, s.coverHeight, s.coverDepth);
  const postsOk =
    hasAll(s.setback, s.postWidth, s.postDepth, s.postHeight) &&
    (s.postCount === 1 || s.postSpacing !== null) &&
    (attached || (s.baseHeight !== null && (s.postHeight ?? 0) > s.baseHeight));
  const supOk = attached
    ? hasAll(s.attachWidth, s.attachHeight, s.attachDepth, s.attachBottom)
    : hasAll(s.baseWidth, s.baseDepth, s.baseHeight, s.baseFrontOffset);
  const src = s.source.trim();
  const fast = s.fasteners.trim();
  const attachFast = s.attachFasteners.trim();
  return {
    attached,
    example,
    vesa,
    cover,
    fullCover,
    postsOk,
    supOk,
    standReady: !example && postsOk && supOk,
    vesaReady: !example && vesa && Boolean(fast),
    attachReady: attached && !example && supOk && Boolean(attachFast),
    src,
    fast,
    attachFast,
    datum: attached ? 'Shell rear datum' : 'Room floor datum',
    thing: attached ? 'upright' : 'floor stand',
  };
}

function standSummary(s: DisplayStand, m: Length): string {
  const p =
    s.postCount === 2
      ? '2 posts @ ' +
        m(s.postSpacing) +
        ' (' +
        sizeU(m, s.postWidth, s.postDepth, s.postHeight) +
        ')'
      : '1 post (' + sizeU(m, s.postWidth, s.postDepth, s.postHeight) + ')';
  const sup =
    s.arrangement === 'floor'
      ? 'Base ' + sizeU(m, s.baseWidth, s.baseDepth, s.baseHeight)
      : 'Plate ' +
        sizeU(m, s.attachWidth, s.attachHeight, s.attachDepth) +
        ' @ Z ' +
        m(s.attachBottom);
  return join(p, sup, 'Setback ' + m(s.setback));
}

function standTitle(s: DisplayStand): string {
  if (s.kind === 'example')
    return (
      (s.arrangement === 'floor' ? 'Rear floor TV stand' : arrLabels.attached) +
      ' · example reference'
    );
  return (
    (s.kind === 'purchased' ? 'Purchased ' : 'Custom ') +
    (s.arrangement === 'floor'
      ? 'rear floor TV stand'
      : s.kind === 'purchased'
        ? 'rear TV upright'
        : 'pedestal-attached rear upright')
  );
}

function vesaNote(vesa: boolean, s: DisplayStand, m: Length): string {
  return vesa ? 'VESA ' + sizeU(m, s.vesaWidth, s.vesaHeight) : NO_VESA;
}

function coverNote(example: boolean, full: boolean): string {
  return example ? EX_REF : full ? 'Confirm cable bend and fit' : 'Dimensions incomplete';
}

function costRow(
  id: string,
  name: string,
  category: CostItem['category'],
  ready: boolean,
  source: string,
  hint: string,
): CostItem {
  return { id, name, category, unit: 'each', quantity: ready ? 1 : null, source, hint };
}

export function standRevision(display?: Display | null): unknown[] {
  return !display || (!display.external && !display.stand) ? [] : [true, display.stand ?? null];
}

export function standCostItems(display?: Display | null): CostItem[] {
  const s = activeStand(display);
  if (!s) return [];
  const {
    attached,
    example,
    vesa,
    cover,
    fullCover,
    standReady,
    vesaReady,
    attachReady,
    src,
    fast,
    attachFast,
    datum,
    thing,
  } = inspectStand(s);
  const m = measurements('in').length;
  const standHint = example
    ? EX_WARN + ' ' + VERIFY_PHYS
    : (s.kind === 'purchased' ? 'Purchased ' : 'Builder-measured ') +
      thing +
      ' — confirm hardware, stock and model before ordering. ' +
      VERIFY_PHYS;
  const rows: CostItem[] = [
    costRow(
      attached ? 'display:stand-upright' : 'display:stand-floor',
      standTitle(s),
      'hardware',
      standReady,
      join(kindLabels[s.kind], datum, standSummary(s, m), src || NO_SOURCE),
      standHint,
    ),
    costRow(
      'display:vesa-hardware',
      VESA_LABEL,
      'hardware',
      vesaReady,
      join(
        vesaNote(vesa, s, m),
        fast || NO_FAST,
        'Bracket ' + sizeU(m, s.bracketWidth, s.bracketHeight, s.bracketDepth),
        example ? EX_REF : vesaReady ? CONFIRM_MANUAL : UNVERIFIED,
      ),
      vesaReady
        ? 'One bracket and fastener set (mark owned if included with stand). ' +
            CONFIRM_MANUAL +
            '.'
        : UNVERIFIED + ' — confirm VESA pattern, bracket and screw length. ' + CONFIRM_MANUAL + '.',
    ),
  ];
  if (attached) {
    rows.push(
      costRow(
        'display:stand-attachment',
        ATTACH_LABEL,
        'hardware',
        attachReady,
        join(
          'Plate ' + sizeU(m, s.attachWidth, s.attachHeight, s.attachDepth),
          'Z ' + m(s.attachBottom),
          attachFast || NO_AF,
          example ? EX_REF : attachReady ? 'Verify backing physically' : UNVERIFIED,
        ),
        (attachReady
          ? 'Rear plate, through-bolts and backing hardware (' + DXF_EX + '). '
          : UNVERIFIED + ' — specify plate, backing and bolts (' + DXF_EX + '). ') + VERIFY_PHYS,
      ),
    );
  }
  if (cover) {
    rows.push(
      costRow(
        'display:cable-cover',
        COVER_LABEL,
        'hardware',
        !example && fullCover,
        join(
          sizeU(m, s.coverWidth, s.coverHeight, s.coverDepth),
          SHROUD,
          coverNote(example, fullCover),
        ),
        SHROUD + ' — never structural display support. Confirm cable bend and fit.',
      ),
    );
  }
  return rows;
}

export function markStandReplaced(replaced: Set<string>, items: readonly CostItem[]): void {
  const listed = new Set(items.map((item) => item.id));
  if (listed.has('shop:part:V2')) {
    replaced.add('display:stand-floor');
    replaced.add('display:stand-upright');
  }
  if (listed.has('shop:part:V2-M')) replaced.add('display:vesa-hardware');
  if (listed.has('shop:part:V2-A')) replaced.add('display:stand-attachment');
  if (listed.has('shop:part:V2-C')) replaced.add('display:cable-cover');
}

export function displayAssemblyParts(
  d: Display,
  m: Length,
): { parts: FittedPart[]; holds: string[] } {
  const parts: FittedPart[] = [];
  const holds: string[] = [];
  const add = (
    id: string,
    label: string,
    size: [number | null, number | null, number | null],
    note: string,
    kind: FittedPart['kind'] = 'reference',
  ) => {
    const [width, span, thickness] = size;
    parts.push({ id, label, kind, width, span, thickness, count: 1, note });
  };

  const s = activeStand(d);
  if (!s) {
    const external = Boolean(d.external);
    add(
      'V1',
      external ? 'Freestanding display' : 'Main display',
      [d.body.width, d.body.height, d.body.depth],
      d.model + SEP + (external ? 'Separate from cabinet' : 'Body envelope'),
    );
    if (!external && d.model.startsWith('Freestanding example · ')) {
      holds.push(
        'V1 · Confirm placement. For a separate screen, choose Display support in Equipment.',
      );
    }
    if (external) {
      add(
        'V2',
        'Separate display stand or wall mount',
        [null, null, null],
        'One mounting set · verify loaded support and attachment',
        'hardware',
      );
      holds.push(
        'V2 · Verify freestanding screen support and stability separately from the cabinet.',
      );
    }
    return { parts, holds };
  }

  const {
    attached,
    example,
    vesa,
    cover,
    fullCover,
    postsOk,
    supOk,
    standReady,
    vesaReady,
    attachReady,
    src,
    fast,
    attachFast,
    datum,
    thing,
  } = inspectStand(s);
  const missing = standEvidenceMissing(s);
  add(
    'V1',
    'Freestanding display',
    [d.body.width, d.body.height, d.body.depth],
    join(d.model || 'Unspecified', arrLabels[s.arrangement], 'Counted once in Budget'),
  );
  add(
    'V2',
    standTitle(s),
    attached
      ? [s.attachWidth ?? s.postWidth, s.postHeight, s.attachDepth ?? s.postDepth]
      : [s.baseWidth ?? s.postWidth, s.postHeight, s.baseDepth ?? s.postDepth],
    join(
      kindLabels[s.kind],
      datum,
      standSummary(s, m),
      src || NO_SOURCE,
      'Load ' + kg(s.loadRatingKg),
      'Mass ' + kg(s.standMassKg),
    ),
    standReady ? 'hardware' : 'reference',
  );
  add(
    'V2-M',
    VESA_LABEL,
    [s.bracketWidth, s.bracketHeight, s.bracketDepth],
    join(
      vesaNote(vesa, s, m),
      fast || NO_FAST,
      example ? EX_REF : vesaReady ? CONFIRM_MANUAL : UNVERIFIED,
    ),
    vesaReady ? 'hardware' : 'reference',
  );
  if (attached) {
    add(
      'V2-A',
      ATTACH_LABEL,
      [s.attachWidth, s.attachHeight, s.attachDepth],
      join('Plate Z ' + m(s.attachBottom), attachFast || NO_AF, 'Holes ' + DXF_EX),
      attachReady ? 'hardware' : 'reference',
    );
  }
  if (cover) {
    add(
      'V2-C',
      COVER_LABEL,
      [s.coverWidth, s.coverHeight, s.coverDepth],
      join(
        SHROUD,
        attached ? 'Shell rear to upright' : 'Shell rear to stand base',
        coverNote(example, fullCover),
      ),
      !example && fullCover ? 'hardware' : 'reference',
    );
    if (!fullCover) holds.push('V2-C · Measure all cable cover dimensions.');
  }

  holds.push(
    'V2 · ' +
      (example
        ? EX_WARN
        : 'Confirm ' +
          (s.kind === 'purchased' ? 'purchased ' : 'builder-measured ') +
          thing +
          ' model, stock and hardware. ' +
          VERIFY_PHYS),
  );
  if (!postsOk || !supOk) holds.push('V2 · Complete missing rear TV stand geometry.');
  const vesaMiss: string[] = missing.filter(
    (e) => e === 'VESA mounting pattern' || e === 'VESA fasteners',
  );
  if (vesaMiss.length) holds.push('V2-M · Unverified: ' + vesaMiss.join(', ') + '.');
  if (attached) {
    holds.push(
      'V2-A · Rear upright attachment holes are ' +
        DXF_EX +
        '; verify shell backing, fasteners and stability physically.',
    );
  }
  const rest = missing.filter(
    (e) =>
      !vesaMiss.includes(e) &&
      e !== 'Shell attachment fasteners' &&
      e !== 'Measured stand dimensions (example only)',
  );
  if (rest.length) holds.push('V2 · Missing evidence: ' + rest.join(', ') + '.');
  return { parts, holds };
}

export function standHardwareRows(display: Display, m: Length): HardwareRow[] {
  const s = activeStand(display);
  if (!s) return [];
  const { attached, example, vesa, cover, postsOk, supOk, src, fast, attachFast } = inspectStand(s);
  const missing = standEvidenceMissing(s);
  const rows: HardwareRow[] = [
    {
      key: 'stand:' + s.arrangement,
      label: arrLabels[s.arrangement],
      reference: join(kindLabels[s.kind], src || NO_SOURCE),
      dimension: 'Post height',
      size: s.postHeight,
      clearance: s.rearService,
      operations: [
        standSummary(s, m),
        'Offset X ' + m(s.offsetX) + ' · Service ' + m(s.rearService),
        'Load ' + kg(s.loadRatingKg) + ' · Mass ' + kg(s.standMassKg),
      ],
      warnings: [
        ...(example ? [EX_WARN] : []),
        ...(missing.length ? ['Missing evidence: ' + missing.join(', ') + '.'] : []),
        VERIFY_PHYS,
      ],
      ...(example
        ? { conflict: EX_WARN }
        : !postsOk || !supOk
          ? { conflict: 'Complete missing stand dimensions in Equipment.' }
          : {}),
    },
    {
      key: 'stand:vesa',
      label: VESA_LABEL,
      reference: fast || NO_FAST,
      dimension: 'VESA width',
      size: s.vesaWidth,
      operations: [
        'VESA height ' + m(s.vesaHeight),
        'Bracket ' + sizeU(m, s.bracketWidth, s.bracketHeight, s.bracketDepth),
      ],
      warnings: [
        ...(vesa ? [] : [NO_VESA + '.']),
        ...(fast ? [] : [NO_FAST + '.']),
        CONFIRM_MANUAL + '.',
      ],
      ...(!vesa || !fast ? { conflict: 'Confirm VESA pattern and fasteners.' } : {}),
    },
  ];
  if (attached) {
    rows.push({
      key: 'stand:attachment',
      label: ATTACH_LABEL,
      reference: attachFast || NO_AF,
      dimension: 'Plate width',
      size: s.attachWidth,
      operations: [
        'H ' + m(s.attachHeight) + ' · D ' + m(s.attachDepth) + ' · Z ' + m(s.attachBottom),
      ],
      warnings: ['Holes are ' + DXF_EX + '. ' + VERIFY_PHYS],
      ...(!attachFast || !supOk
        ? { conflict: 'Specify attachment dimensions and fasteners.' }
        : {}),
    });
  }
  if (cover) {
    rows.push({
      key: 'stand:cover',
      label: COVER_LABEL,
      reference: SHROUD,
      dimension: 'Cover width',
      size: s.coverWidth,
      clearance: s.cableBend,
      operations: [
        'H ' + m(s.coverHeight) + ' · D ' + m(s.coverDepth),
        'Channel ' + sizeU(m, s.channelWidth, s.channelDepth) + ' · Bend ' + m(s.cableBend),
      ],
      warnings: [SHROUD + ' — never structural display support.'],
    });
  }
  return rows;
}

export function standPlan(c: Cabinet, m: Length): string {
  const s = activeStand(c.equipment?.display);
  if (!s) return '';
  const { attached, vesa, cover, src, fast, attachFast } = inspectStand(s);
  const floor = standFloorZ(c);
  const geo = standGeometry(c);
  const missing = standEvidenceMissing(s);
  const datum = attached
    ? 'Shell rear datum (Z = ' + m(s.attachBottom) + '; single lift with supports)'
    : floor.z !== null
      ? 'Room floor datum (Z = ' + m(floor.z) + ' in shell coordinates)'
      : 'Room floor datum unresolved (confirm support height)';
  const dims: string[][] = [
    ['Setback behind Y = 0', m(s.setback), 'Offset X ' + m(s.offsetX)],
    [
      s.postCount === 2 ? 'Paired posts' : 'Single post',
      sizeU(m, s.postWidth, s.postDepth, s.postHeight),
      s.postCount === 2 ? 'Spacing ' + m(s.postSpacing) : 'Single column',
    ],
    attached
      ? [
          'Shell rear plate',
          sizeU(m, s.attachWidth, s.attachHeight, s.attachDepth),
          'Z ' + m(s.attachBottom) + ' · Excluded from back panel DXF',
        ]
      : [
          'Floor base',
          sizeU(m, s.baseWidth, s.baseDepth, s.baseHeight),
          'Front offset ' + m(s.baseFrontOffset),
        ],
    [
      'Mounting bracket',
      sizeU(m, s.bracketWidth, s.bracketHeight, s.bracketDepth),
      'Behind display rear',
    ],
    [
      'Cable cover (non-structural)',
      cover ? sizeU(m, s.coverWidth, s.coverHeight, s.coverDepth) : 'Not modeled',
      cover ? SHROUD : 'Omitted',
    ],
    [
      'Channel & service',
      sizeU(m, s.channelWidth, s.channelDepth),
      'Bend ' + m(s.cableBend) + ' · Rear service ' + m(s.rearService),
    ],
  ];
  const ev: string[][] = [
    ['VESA mounting pattern', vesa ? sizeU(m, s.vesaWidth, s.vesaHeight) : 'Unknown'],
    ['VESA fasteners', fast || 'Unknown'],
    ...(attached ? [['Shell attachment fasteners', attachFast || 'Unknown']] : []),
    ['Load rating / mass', kg(s.loadRatingKg) + ' / ' + kg(s.standMassKg)],
    ['Stability check', s.stabilityNote.trim() || 'Unverified'],
    ['Open items', missing.length ? missing.join(', ') : 'All fields entered — verify physically'],
    [
      'Geometry',
      geo.missing.length ? 'Incomplete · ' + geo.missing.join(', ') : 'All solids placed',
    ],
  ];
  return (
    section('Rear TV stand') +
    facts([
      ['Arrangement', arrLabels[s.arrangement]],
      ['Source kind', kindLabels[s.kind]],
      ['Source', src || 'Unspecified'],
      ['Datum', datum],
      [
        'Transport',
        attached
          ? 'Upright travels with cabinet; display travels separately'
          : 'Floor stand and display travel separately',
      ],
    ]) +
    table('Rear TV stand dimensions', ['Element', 'Size', 'Notes'], dims) +
    table('Mounting and verification', ['Item', 'Status'], ev) +
    paragraph(
      'Planning geometry only — not a fabrication drawing. Rear TV stand, VESA and shell attachment holes are ' +
        DXF_EX +
        '. ' +
        VERIFY_PHYS,
    )
  );
}

export function standPanelHold(c: Cabinet, face: Face): string | null {
  const s = activeStand(c.equipment?.display);
  return face === 'back' && s?.arrangement === 'attached'
    ? 'Rear TV upright attaches to the back panel; unqualified stand, VESA and attachment holes are withheld from cabinet panel DXF export. ' +
        VERIFY_PHYS
    : null;
}

export function standExcludedNote(c: Cabinet): string {
  return activeStand(c.equipment?.display)
    ? ' Rear TV stand, VESA and shell attachment drilling are ' + DXF_EX + '.'
    : '';
}

export function standScheduleNote(c: Cabinet, u: Unit): string {
  const s = activeStand(c.equipment?.display);
  if (!s) return '';
  const m = measurements(u).length;
  return (
    section('Rear TV stand · outside DXF output') +
    paragraph(
      arrLabels[s.arrangement] +
        ' (' +
        kindLabels[s.kind] +
        '): ' +
        (s.arrangement === 'attached'
          ? 'plate ' +
            sizeU(m, s.attachWidth, s.attachHeight, s.attachDepth) +
            ' at Z ' +
            m(s.attachBottom) +
            ', fasteners: ' +
            (s.attachFasteners.trim() || 'unknown') +
            '. Back panel DXF export is withheld; verify reinforcement and holes physically.'
          : 'stands behind Y = 0 on the room floor. Stand, VESA and cover hardware are ' +
            DXF_EX +
            '.'),
    )
  );
}
