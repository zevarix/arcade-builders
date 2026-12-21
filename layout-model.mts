import { at, clamp, round, number, normalizeDesign, groupActionButtons } from './model.mjs';
import type { Design, Point } from './model.mjs';

type Axis = 'x' | 'y';
interface LayoutReference {
  url: string;
  pitchX: number;
  pitchY: number;
  top: Point[];
  bottom: Point[];
}
interface LayoutPreset {
  label: string;
  description: string;
  counts?: number[];
  reference?: LayoutReference;
  conceptSource?: { url: string; label: string; note: string };
  previewRoles?: readonly string[];
}
// Reference values are button-center coordinates in millimeters, independently
// transcribed from the dimension labels on Slagcoin's diagrams, not copied artwork.
// A six-button subset uses the first three columns of each row.
const reference = (
  diagram: string,
  pitchX: number,
  pitchY: number,
  top: Point[],
  bottom: Point[],
): LayoutReference => ({
  url: 'https://www.slagcoin.com/joystick/layout/' + diagram,
  pitchX,
  pitchY,
  top,
  bottom,
});
export const GROUP_LAYOUTS: Readonly<Record<string, LayoutPreset>> = Object.freeze({
  straight: { label: 'Straight', description: 'Evenly spaced rows of buttons.' },
  curved: { label: 'Curved', description: 'Rows follow a gentle rising curve.' },
  staggered: {
    label: 'Staggered',
    description: 'Six buttons in two gently staggered rows.',
    counts: [6],
  },
  'six-plus-two': {
    label: 'Six + outer and thumb',
    description:
      'Two rows of three. Measure both extra centers from the top left. Positive X goes right and positive Y goes down.',
    counts: [8],
  },
  'four-row': {
    label: 'Four-button row',
    description:
      'The last three buttons share a pitch. Set the first gap horizontally and drop the first button down. Use zero drop for a level row.',
    counts: [4],
  },
  'street-fighter': {
    label: 'Capcom USA Street Fighter',
    description:
      'Six buttons in straight rows: 1½-inch columns and 1⅜-inch rows at reference size.',
    counts: [6],
    reference: reference(
      'american_m.png',
      38.1,
      34.925,
      [
        [0, 0],
        [38.1, 0],
        [76.2, 0],
      ],
      [
        [0, 34.925],
        [38.1, 34.925],
        [76.2, 34.925],
      ],
    ),
  },
  'sega-p1': {
    label: 'Sega Japanese P1 (slanted)',
    description: 'Slanted Japanese arcade arrangement; six buttons use the first three columns.',
    counts: [6, 8],
    reference: reference(
      'sega1_m.png',
      36,
      38.5,
      [
        [7, 14],
        [40, 0],
        [75.5, 6],
        [109.5, 21],
      ],
      [
        [0, 52.5],
        [33, 38.5],
        [69, 44.5],
        [103, 59.5],
      ],
    ),
  },
  'sega-p2': {
    label: 'Sega Japanese P2',
    description: 'Non-slanted Japanese arcade arrangement with arched rows.',
    counts: [6, 8],
    reference: reference(
      'sega2_m.png',
      36,
      39,
      [
        [0, 20],
        [30.5, 0],
        [66.5, 0],
        [102, 9],
      ],
      [
        [0, 59],
        [30.5, 39],
        [66.5, 39],
        [102, 48],
      ],
    ),
  },
  'hori-transition': {
    label: 'Hori transition',
    description: 'Rising columns with a level third and fourth column.',
    counts: [6, 8],
    reference: reference(
      'hori36_m.png',
      36,
      36,
      [
        [0, 27],
        [31.25, 9],
        [66.25, 0],
        [102.25, 0],
      ],
      [
        [0, 63],
        [31.25, 45],
        [66.25, 36],
        [102.25, 36],
      ],
    ),
  },
  noir: {
    label: 'Noir-style (direct slant)',
    description:
      'Six or eight arched action buttons. Slagcoin direct-slant dimensions, not an exact OEM panel.',
    counts: [6, 8],
    reference: reference(
      'slant36_m.png',
      36,
      36,
      [
        [0, 18],
        [31.25, 0],
        [66.25, 9],
        [101.25, 18],
      ],
      [
        [0, 54],
        [31.25, 36],
        [66.25, 45],
        [101.25, 54],
      ],
    ),
  },
  vewlix: {
    label: 'Taito Vewlix',
    description:
      'Offset rows; seven buttons use four above and three below, and eight use the optional lower-right position. Some screw-in nuts may not fit.',
    counts: [6, 7, 8],
    reference: reference(
      'vewlix_m.png',
      36,
      39,
      [
        [7, 14],
        [40, 0],
        [76, 0],
        [112, 0],
      ],
      [
        [0, 52],
        [33, 39],
        [69, 39],
        [105, 39],
      ],
    ),
  },
  'mortal-kombat': {
    label: 'Mortal Kombat classic X',
    description:
      'Four corners and a center Block position; six buttons add a lower-left Run position.',
    counts: [5, 6],
    previewRoles: ['HP', 'HK', 'BL', 'LP', 'LK', 'RUN'],
  },
  'rectangular-x': {
    label: 'Rectangular X',
    description:
      'Block sits at the center. Measure Run from the upper-left button. Positive X moves right and positive Y moves down.',
    counts: [5, 6],
    previewRoles: ['HP', 'HK', 'BL', 'LP', 'LK', 'RUN'],
  },
  'mortal-kombat-six-row': {
    label: 'Mortal Kombat six-button rows',
    description:
      'Two rows of three: HP / Block / HK above LP / Run or second Block / LK. Suggested roles only.',
    counts: [6],
    previewRoles: ['HP', 'BL', 'HK', 'LP', 'RUN', 'LK'],
    conceptSource: {
      url: 'https://www.mkt-jcpenney.com/prod/mkt/images/user-manual-afdbf372-0ea9-4552-8d07-812779d5ce8d.pdf#page=4',
      label: 'Arcade1Up Collectorcade controls (p. 3)',
      note: 'Illustrated positions only; lower middle is Block in MK2 or Run in MK3/UMK3. Spacing is editable, not measured OEM geometry.',
    },
  },
  'mortal-kombat-seven-hybrid': {
    label: 'Mortal Kombat seven-button hybrid',
    description:
      'Two rows of three with both middle positions for Block, plus an offset lower-left Run. Suggested roles only.',
    counts: [7],
    previewRoles: ['HP', 'BL', 'HK', 'LP', 'BL', 'LK', 'RUN'],
    conceptSource: {
      url: 'https://xlarcade.com/products/mortal-kombat-style-7-button-metal-control-panel',
      label: 'XL Arcade seven-button panel',
      note: 'Reproduction panel shows the offset extra position; its seven-button overlay identifies Run. Editable conceptual spacing, not a machining template.',
    },
  },
});
export function supportsGroupLayout(preset: string, count: number): boolean {
  if (!Object.hasOwn(GROUP_LAYOUTS, preset) || !Number.isInteger(count)) return false;
  const entry = GROUP_LAYOUTS[preset];
  if (!entry) return false;
  return entry.counts ? entry.counts.includes(count) : count >= 2 && count <= 12;
}
export function layoutDefaultSpacing(preset: string, diameter: number): Point {
  const entry = GROUP_LAYOUTS[preset];
  if (!Object.hasOwn(GROUP_LAYOUTS, preset) || !entry) throw new Error('Unknown layout preset');
  if (entry.reference) return [entry.reference.pitchX / 25.4, entry.reference.pitchY / 25.4];
  if (preset === 'rectangular-x') return [Math.max(3, diameter * 2), Math.max(2.5, diameter * 1.6)];
  if (preset === 'four-row') return [Math.max(1.5, diameter + 0.15), 1.25];
  const horizontal =
    preset === 'mortal-kombat'
      ? Math.max(2, diameter * Math.SQRT2 + 0.12)
      : Math.max(1.7, diameter + 0.15);
  return [horizontal, preset === 'mortal-kombat' ? horizontal : Math.max(1.65, diameter + 0.12)];
}
export function rectangularRun(width: number, height: number): Point {
  return [-width / 2, height * 1.5];
}
interface LayoutOffsets {
  run?: Point;
  firstGap?: number;
  outer?: Point;
  thumb?: Point;
}
export function extraCenters(h: number, v: number): { outer: Point; thumb: Point } {
  return { outer: [3 * h, v / 2], thumb: [-h / 3, 2 * v] };
}
export function groupLayoutSlots(
  preset: string,
  count: number,
  horizontal: number,
  vertical: number,
  offsets: LayoutOffsets = {},
): Point[] {
  const entry = GROUP_LAYOUTS[preset];
  if (!Object.hasOwn(GROUP_LAYOUTS, preset) || !entry) throw new Error('Unknown layout preset');
  number(horizontal, 0.125, 12, 'horizontal spacing');
  number(vertical, preset === 'four-row' ? 0 : 0.125, 12, 'vertical spacing');
  if (preset === 'mortal-kombat') {
    if (count !== 5 && count !== 6)
      throw new Error('Mortal Kombat needs five or six action buttons.');
    if (Math.abs(horizontal - vertical) > 1e-8)
      throw new Error('Mortal Kombat uses equal square spacing.');
    const s = horizontal;
    const slots: Point[] = [
      [0, 0],
      [s, 0],
      [s / 2, s / 2],
      [0, s],
      [s, s],
    ];
    if (count === 6) slots.push([-0.8 * s, 1.5 * s]);
    return slots;
  }
  if (!supportsGroupLayout(preset, count)) {
    if (preset === 'street-fighter') throw new Error('Street Fighter needs six action buttons.');
    const counts = entry.counts;
    throw new Error(
      counts
        ? 'This preset needs ' + counts.join(' or ') + ' action buttons.'
        : 'This preset needs two to twelve action buttons.',
    );
  }
  if (preset === 'four-row') {
    const firstGap = offsets.firstGap ?? horizontal;
    number(firstGap, 0.125, 12, 'first gap');
    return [
      [0, vertical],
      [firstGap, 0],
      [firstGap + horizontal, 0],
      [firstGap + 2 * horizontal, 0],
    ];
  }
  if (preset === 'six-plus-two') {
    const defaults = extraCenters(horizontal, vertical);
    const outer = offsets.outer ?? defaults.outer,
      thumb = offsets.thumb ?? defaults.thumb;
    const slots = groupLayoutSlots('straight', 6, horizontal, vertical);
    for (const [x, y] of [outer, thumb]) {
      slots.push([number(x, -60, 60, 'extra X'), number(y, -60, 60, 'extra Y')]);
    }
    return slots;
  }
  if (preset === 'rectangular-x') {
    const slots: Point[] = [
      [0, 0],
      [horizontal, 0],
      [horizontal / 2, vertical / 2],
      [0, vertical],
      [horizontal, vertical],
    ];
    if (count === 6) {
      const [x, y] = offsets.run ?? rectangularRun(horizontal, vertical);
      number(x, -60, 60, 'Run X');
      number(y, -60, 60, 'Run Y');
      slots.push([x, y]);
    }
    return slots;
  }
  if (preset === 'mortal-kombat-six-row' || preset === 'mortal-kombat-seven-hybrid') {
    const slots: Point[] = [
      [0, 0],
      [horizontal, 0],
      [2 * horizontal, 0],
      [0, vertical],
      [horizontal, vertical],
      [2 * horizontal, vertical],
    ];
    // Explicit conceptual spacing for the extra Run position, not extracted
    // dimensions from a photograph. Counts are checked above.
    if (preset === 'mortal-kombat-seven-hybrid') slots.push([-horizontal, 1.75 * vertical]);
    return slots;
  }
  const ref = entry.reference;
  if (ref) {
    const topCount = count === 6 ? 3 : 4;
    const bottomCount = count - topCount;
    return [...ref.top.slice(0, topCount), ...ref.bottom.slice(0, bottomCount)].map(
      ([x, y]): Point => [(x / ref.pitchX) * horizontal, (y / ref.pitchY) * vertical],
    );
  }
  const cols = count <= 3 ? count : Math.ceil(count / 2);
  return Array.from({ length: count }, (_, i): Point => {
    const col = i % cols,
      row = Math.floor(i / cols),
      t = cols === 1 ? 0 : col / (cols - 1);
    const stagger =
      preset === 'staggered'
        ? at([0.21, 0, 0.09], col)
        : preset === 'curved'
          ? 0.3 * (1 - t) ** 2
          : 0;
    return [horizontal * col, round(vertical * row) + round(vertical * stagger)];
  });
}
// Center the new shape around the existing button centers. Fit by translating the whole
// shape, never by independently clamping its slots. The immutable part order gives a
// deterministic slot assignment independent of earlier presets and group-add order.
export function applyGroupLayout(
  raw: unknown,
  groupId: string,
  preset: string,
  horizontal: number,
  vertical: number,
  offsets: LayoutOffsets = {},
): Design {
  const design = normalizeDesign(raw),
    buttons = groupActionButtons(design, groupId);
  const slots = groupLayoutSlots(preset, buttons.length, horizontal, vertical, offsets).map(
    ([x, y]): Point => [round(x), round(y)],
  );
  const n = buttons.length,
    panel = design.panel;
  const placed = buttons.map((p, i) => {
    const [x, y] = at(slots, i);
    return { ...p, x, y };
  });
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const a = at(placed, i),
        b = at(placed, j);
      if (Math.hypot(a.x - b.x, a.y - b.y) < (a.diameter + b.diameter) / 2 - 1e-7)
        throw new Error('Buttons would overlap. Increase center spacing.');
    }
  const translate = (key: Axis, size: number): number => {
    const min = Math.max(...placed.map((p) => p.diameter / 2 - p[key]));
    const max = Math.min(...placed.map((p) => size - p.diameter / 2 - p[key]));
    const low = Math.ceil((min - 1e-9) * 10000) / 10000,
      high = Math.floor((max + 1e-9) * 10000) / 10000;
    if (low > high)
      throw new Error(
        'This layout does not fit the wood panel. Reduce spacing or enlarge the panel.',
      );
    const center = buttons.reduce((a, p) => a + p[key], 0) / n;
    const relative = placed.reduce((a, p) => a + p[key], 0) / n;
    return clamp(round(center - relative), low, high);
  };
  const dx = translate('x', panel.width),
    dy = translate('y', panel.depth);
  const mapped = new Map(
    placed.map((p) => [p.id, { ...p, x: round(p.x + dx), y: round(p.y + dy) }]),
  );
  for (const p of mapped.values()) {
    // Signed distance to the rounded rectangle, including the complete circular envelope.
    const qx = Math.abs(p.x - panel.width / 2) - (panel.width / 2 - panel.radius);
    const qy = Math.abs(p.y - panel.depth / 2) - (panel.depth / 2 - panel.radius);
    const distance =
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - panel.radius;
    if (distance + p.diameter / 2 > 1e-7)
      throw new Error(
        'This layout does not fit the rounded panel corners. Move the group inward or adjust spacing.',
      );
  }
  return normalizeDesign({ ...design, parts: design.parts.map((p) => mapped.get(p.id) ?? p) });
}

// Group presets preserve identity. Compare actual results, including any
// panel-edge translation, instead of counting the enabled options.
export function groupImpact(source: Design, next: Design, groupId: string) {
  const proposed = new Map(next.parts.map((p) => [p.id, p]));
  let positions = 0,
    legends = 0,
    colors = 0;
  for (const part of groupActionButtons(source, groupId)) {
    const after = proposed.get(part.id);
    if (!after) throw Error('A group preset cannot remove a control.');
    if (part.x !== after.x || part.y !== after.y) positions++;
    if (JSON.stringify(part.legend) !== JSON.stringify(after.legend)) legends++;
    if (part.color !== after.color) colors++;
  }
  return { positions, legends, colors };
}
