import type { Cabinet } from './cabinet-model.mjs';
import type { EnclosureBody } from './enclosure-model.mjs';
import { inspectDock } from './dock-checks.mjs';
import { sourceOf, type Dock, type Slot } from './dock-model.mjs';
import { choice, list, record } from './enclosure-input.mjs';
import { short } from './qualification-record.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import type { Workshop } from './ready-record.mjs';
import { close } from './blank-replay.mjs';
import { stockSchedule } from './construction-stock.mjs';
import type { CostItem } from './cost-model.mjs';

export const joints = ['Undecided', 'Sides through', 'Ends through'] as const;
export const floors = ['Undecided', 'Inset', 'Under walls'] as const;
export const bases = ['Undecided', 'Use cabinet ledge', 'Separate base', 'Buy receiver'] as const;
export const supports = ['Undecided', 'Cut pair', 'Buy set', 'Included in receiver'] as const;
export const stages = ['Pending', 'Prepared', 'Dry-fitted', 'Installed', 'Recheck'] as const;
type Stage = (typeof stages)[number];
type Length = number | null;
interface Stock {
  material: string;
  thickness: Length;
  source: string;
}
interface Supply<T extends string> {
  mode: T;
  stock: Stock;
  width: Length;
  span: Length;
  hardware: string;
  mark: Stage;
}
interface Case {
  slot: string;
  digest: string;
  joint: (typeof joints)[number];
  floor: (typeof floors)[number];
  top: Stock;
  walls: Stock;
  base: Stock;
  marks: Stage[];
  support: Supply<(typeof supports)[number]>;
}
export interface Fabrication {
  cases: Case[];
  receiver: Supply<(typeof bases)[number]>;
}

const empty = (): Stock => ({ material: '', thickness: null, source: '' });
const supply = (): Supply<'Undecided'> => ({
  mode: 'Undecided',
  stock: empty(),
  width: null,
  span: null,
  hardware: '',
  mark: 'Pending',
});
function mounted(c: Cabinet) {
  const dock = c.mount?.source;
  if (dock?.kind !== 'arcade-builders-dock') throw Error('Choose a dock with removable cases.');
  return dock;
}
export function newFabrication(c: Cabinet): Fabrication {
  return {
    cases: mounted(c).slots.map((s) => ({
      slot: s.id,
      digest: s.digest,
      joint: 'Undecided',
      floor: 'Undecided',
      top: empty(),
      walls: empty(),
      base: empty(),
      marks: Array.from({ length: 6 }, (): Stage => 'Pending'),
      support: supply(),
    })),
    receiver: supply(),
  };
}

function invalid(): never {
  throw Error('Check the dock, case revisions and stock measurements.');
}
function text(v: unknown, n: number) {
  return v === '' || short(v, n) ? v : invalid();
}
function length(v: unknown) {
  return v === null || (typeof v === 'number' && v >= 0.000001 && v <= 1000) ? v : invalid();
}
function readStock(raw: unknown): Stock {
  const x = record(raw, ['material', 'thickness', 'source']);
  return {
    material: text(x['material'], 70),
    thickness: length(x['thickness']),
    source: text(x['source'], 160),
  };
}
function readSupply<T extends string>(raw: unknown, modes: readonly T[]): Supply<T> {
  const x = record(raw, ['mode', 'stock', 'width', 'span', 'hardware', 'mark']);
  return {
    mode: choice(x['mode'], modes),
    stock: readStock(x['stock']),
    width: length(x['width']),
    span: length(x['span']),
    hardware: text(x['hardware'], 160),
    mark: choice(x['mark'], stages),
  };
}
export function readFabrication(raw: unknown, c: Cabinet): Fabrication {
  const x = record(raw, ['cases', 'receiver']);
  const { slots } = mounted(c);
  const cases = list(x['cases'], slots.length).map((r, i): Case => {
    const a = record(r, [
      'slot',
      'digest',
      'joint',
      'floor',
      'top',
      'walls',
      'base',
      'marks',
      'support',
    ]);
    const s = slots[i];
    const marks = list(a['marks'], 6).map((m) => choice(m, stages));
    if (!s || a['slot'] !== s.id || a['digest'] !== s.digest || marks.length !== 6)
      return invalid();
    return {
      slot: s.id,
      digest: s.digest,
      joint: choice(a['joint'], joints),
      floor: choice(a['floor'], floors),
      top: readStock(a['top']),
      walls: readStock(a['walls']),
      base: readStock(a['base']),
      marks,
      support: readSupply(a['support'], supports),
    };
  });
  if (cases.length !== slots.length) return invalid();
  return { cases, receiver: readSupply(x['receiver'], bases) };
}

// Work marks describe progress. They cannot change the plan or verify the fit.
const edited = (stock: Stock) => stock.thickness !== null || !!stock.material || !!stock.source;
const bodyEdited = (a: Case) =>
  a.joint !== 'Undecided' || a.floor !== 'Undecided' || edited(a.walls) || edited(a.base);
function supplyEdited(a: Supply<string>) {
  return (
    a.mode !== 'Undecided' || a.width !== null || a.span !== null || !!a.hardware || edited(a.stock)
  );
}
export function fabricationRevision(w: Workshop) {
  const f = w.fabrication;
  if (
    !f ||
    (!supplyEdited(f.receiver) &&
      !f.cases.some((a) => bodyEdited(a) || edited(a.top) || supplyEdited(a.support)))
  )
    return [];
  return [fabricationKey(f)];
}
function fabricationKey(f: Fabrication) {
  const stock = (s: Stock) => [s.material, s.thickness, s.source];
  const spec = (x: Supply<string>) => [x.mode, stock(x.stock), x.width, x.span, x.hardware];
  return [
    f.cases.map((s) => [
      s.slot,
      s.digest,
      s.joint,
      s.floor,
      stock(s.top),
      stock(s.walls),
      stock(s.base),
      spec(s.support),
    ]),
    spec(f.receiver),
  ];
}
export function resetFabrication(w: Workshop) {
  const f = w.fabrication;
  if (!f) return;
  const reset = (s: Stage) => (s === 'Pending' ? 'Pending' : 'Recheck');
  for (const a of f.cases) {
    a.marks = a.marks.map(reset);
    a.support.mark = reset(a.support.mark);
  }
  f.receiver.mark = reset(f.receiver.mark);
}
export function carryFabrication(from: Workshop, to: Workshop, c: Cabinet, slots: string[]) {
  const saved = from.fabrication;
  if (!saved || c.mount?.source.kind !== 'arcade-builders-dock') return;
  const f = to.fabrication ?? newFabrication(c);
  for (const a of f.cases) {
    const match = saved.cases.find(
      (x) => x.slot === a.slot && x.digest === a.digest && slots.includes(a.slot),
    );
    if (!match) continue;
    // Ledge, receiver and bearings belong to the cabinet, even when the
    // controller, its location ID and its revision have not changed.
    a.joint = match.joint;
    a.floor = match.floor;
    a.top = { ...match.top };
    a.base = { ...match.base };
    a.walls = { ...match.walls };
    a.marks.fill('Pending');
    to.fabrication = f;
  }
}

interface Row {
  id: string;
  label: string;
  width: Length;
  span: Length;
  thickness: Length;
  note: string;
  stock: Stock;
  count: number;
  mark: Stage;
  holds: string[];
}
export interface Plan {
  rows: Row[];
  missing: string[];
  holds: string[];
  purchase: CostItem[];
}
const sep = ' · ';
const needs = (s: Stock) => !s.material.trim() || !s.thickness || !s.source.trim();
function add(plan: Plan, r: Row) {
  if (r.mark === 'Recheck') r.holds.push('Review earlier work against the changed plan.');
  plan.rows.push(r);
  for (const h of r.holds) plan.holds.push(r.id + sep + h);
}
function order(plan: Plan, r: Row, kind: 'case' | 'receiver', buy = false) {
  const m = measurements('in').length;
  const known = buy
    ? !!r.stock.source.trim()
    : !!r.width &&
      !!r.span &&
      !needs(r.stock) &&
      !!r.thickness &&
      close(r.stock.thickness ?? 0, r.thickness);
  plan.purchase.push({
    id: 'shop:' + kind + ':' + r.id,
    name: r.id + sep + r.label,
    category: buy ? 'hardware' : 'stock',
    unit: buy ? 'set' : 'each',
    quantity: known ? r.count : null,
    source: [
      r.stock.material,
      buy ? 'Purchased set' : [r.width, r.span, r.thickness].map(m).join(' × '),
      r.stock.source,
    ]
      .filter(Boolean)
      .join(sep),
    hint: 'Separate from cabinet sheets. Check unresolved cuts, hardware, kerf and waste before buying.',
  });
}
export interface CaseShape {
  depth: number;
  height: number;
  wall: Length;
  base: Length;
  joint: Case['joint'];
  floor: Case['floor'];
}
type Body = Extract<EnclosureBody, { kind: 'rectangular' }>;

export function caseStock(e: ReturnType<typeof sourceOf>, a: Case) {
  const b = e.body;
  if (b.kind !== 'rectangular') return invalid();
  const shape: CaseShape = {
    depth: b.depth,
    height: b.rearTop,
    wall: a.walls.thickness ?? b.wallThickness,
    base: a.base.thickness ?? b.baseThickness,
    joint: a.joint,
    floor: a.floor,
  };
  const missing: string[] = [];
  const mismatch: { name: string; model: number }[] = [];
  for (const [name, stock, model] of [
    ['top', a.top, e.source.design.panel.thickness],
    ['walls', a.walls, b.wallThickness],
    ['floor', a.base, b.baseThickness],
  ] as const) {
    if (needs(stock)) missing.push(name);
    if (stock.thickness && model && !close(stock.thickness, model)) mismatch.push({ name, model });
  }
  return { body: b, shape, missing, mismatch };
}

// Fabrication and the temporary comparison share one rectangular layout.
export function caseLayout(b: Body, shape: CaseShape) {
  const { depth, height, wall, base, joint, floor } = shape;
  const holds: string[] = [];
  if (joint === 'Undecided' || floor === 'Undecided')
    holds.push('Choose the through walls and floor seating.');
  if (!base || !wall) holds.push('Measure both wall stock and floor stock.');
  const level = b.rearTop === b.frontTop;
  if (!level)
    holds.push(
      'Sloping body · lay out the pitch and end bevels separately. Rectangular cuts withheld.',
    );
  if (
    (wall && 2 * wall >= Math.min(b.width, depth)) ||
    (base && base >= (level ? height : Math.min(b.rearTop, b.frontTop)))
  )
    holds.push('Stock leaves no internal clearance.');
  const i = b.usableInterior;
  // Match the enclosure reader’s numerical tolerance after unit conversion.
  const epsilon = 1e-9;
  if (
    i &&
    base &&
    wall &&
    (i.x + epsilon < wall ||
      i.y + epsilon < wall ||
      i.z + epsilon < base ||
      i.x + i.width > b.width - wall + epsilon ||
      i.y + i.depth > depth - wall + epsilon ||
      (level && i.z + i.height > height + epsilon))
  )
    holds.push('Measured stock intrudes into the recorded usable interior.');
  if (holds.length || !wall || !base) return { holds, blanks: null };
  const inset = floor === 'Inset' ? 2 * wall : 0;
  const blanks = {
    length: depth - (joint === 'Sides through' ? 0 : 2 * wall),
    width: b.width - (joint === 'Ends through' ? 0 : 2 * wall),
    height: height - (floor === 'Inset' ? 0 : base),
    floorWidth: b.width - inset,
    floorDepth: depth - inset,
  };
  return { holds, blanks };
}

function caseRows(plan: Plan, dock: Dock, s: Slot, a: Case, id: string, unit: Unit) {
  const e = sourceOf(dock, s);
  const p = e.source.design.panel;
  const { body, shape, missing, mismatch } = caseStock(e, a);
  const { wall, base } = shape;
  for (const name of missing)
    plan.missing.push(id + sep + name + ' · Record material, measured thickness and source.');
  const m = measurements(unit).length;
  const layout = caseLayout(body, shape);
  const setup = [
    ...mismatch.map(
      ({ name, model }) =>
        name + ' stock differs from the pinned case (' + m(model) + '). Reconcile the case first.',
    ),
    ...layout.holds,
  ];
  const blanks = mismatch.length ? null : layout.blanks;
  const length = blanks?.length ?? null;
  const width = blanks?.width ?? null;
  const height = blanks?.height ?? null;
  const join = a.joint + sep + a.floor;
  const rows: [string, string, Length, Length, Length, Stock, string][] = [
    [
      'T',
      'Top',
      p.width,
      p.depth,
      p.thickness,
      a.top,
      e.accessStrategy + ' · Check the panel stack and hinges.',
    ],
    ['L', 'Left wall', length, height, wall, a.walls, join],
    ['Rt', 'Right wall', length, height, wall, a.walls, join],
    ['F', 'Front wall', width, height, wall, a.walls, join],
    ['R', 'Rear wall', width, height, wall, a.walls, join],
    ['B', 'Floor', blanks?.floorWidth ?? null, blanks?.floorDepth ?? null, base, a.base, join],
  ];
  for (const reason of setup) plan.holds.push(id + sep + reason);
  for (const [i, [key, name, w, h, t, stock, note]] of rows.entries()) {
    const row: Row = {
      id: id + '-' + key,
      label: s.label + sep + name,
      width: w,
      span: h,
      thickness: t,
      note,
      stock,
      count: 1,
      mark: a.marks[i] ?? 'Pending',
      holds: [],
    };
    add(plan, row);
    if (i === 0 ? edited(a.top) : bodyEdited(a)) order(plan, row, 'case');
  }
}

function receiverRows(plan: Plan, c: Cabinet, w: Workshop, dock: Dock, f: Fabrication, unit: Unit) {
  const m = measurements(unit).length;
  const mount = c.mount;
  const r = dock.receiver;
  const envelope = [r.width, r.depth, r.height].map(m).join(' × ');
  const cabinetRows = stockSchedule(c);
  const deck = cabinetRows.findIndex((x) => x.key === 'deck' && !x.separate);
  const panel = cabinetRows[deck];
  const ledge = w.parts[deck];
  const mode = f.receiver.mode;
  function supplyRow(id: string, label: string, a: Supply<string>, note: string) {
    const cut = a.mode === 'Cut pair' || a.mode === 'Separate base';
    const buy = a.mode === 'Buy set' || a.mode === 'Buy receiver';
    const count = a.mode === 'Cut pair' ? 2 : 1;
    const row: Row = {
      id,
      label,
      width: cut ? a.width : null,
      span: cut ? a.span : null,
      thickness: cut ? a.stock.thickness : null,
      note: [a.mode, note, a.hardware].filter(Boolean).join(sep),
      stock: cut ? a.stock : { ...empty(), source: buy ? a.hardware : '' },
      count,
      mark: a.mark,
      holds: [],
    };
    if (a.mode === 'Undecided') plan.missing.push(id + sep + 'Select a supply method.');
    if (cut && (needs(a.stock) || !a.width || !a.span))
      plan.missing.push(
        id + sep + 'Enter measured rectangular stock, both blank dimensions and source.',
      );
    if (!a.hardware.trim()) row.holds.push('Specify the attachment hardware or kit reference.');
    if (cut)
      row.holds.push(
        'Verify the measured blank against its seat. Profiles, fastener holes and joints need a separate layout.',
      );
    if (buy && !a.hardware.trim()) plan.missing.push(id + sep + 'Identify the purchased set.');
    if (buy || cut) order(plan, row, 'receiver', !cut);
    return row;
  }
  const rx = supplyRow(
    'RX',
    'Shared receiver',
    f.receiver,
    'Usable envelope ' +
      envelope +
      ' · Cabinet ledge ' +
      (ledge?.id ?? 'unknown') +
      ' · ' +
      (w.decisions[deck] ?? 'unknown'),
  );
  if (
    !ledge ||
    !w.decisions[deck] ||
    w.decisions[deck] === 'Hold' ||
    w.decisions[deck] === 'Opening'
  )
    rx.holds.push('Resolve the supporting ledge in Stock. Its blank is counted there once.');
  if (!r.width || !r.depth || !r.height) rx.holds.push('Measure the finished receiver envelope.');
  if (!panel?.width || !panel.span) rx.holds.push('Establish the available ledge width and depth.');
  else if ((r.width && r.width > panel.width) || (r.depth && r.depth > panel.span))
    rx.holds.push('The receiver extends beyond the ledge. Review the overhang and load path.');
  if (mode === 'Separate base') {
    if ((rx.width && r.width && rx.width < r.width) || (rx.span && r.depth && rx.span < r.depth))
      rx.holds.push(
        'The separate base is smaller than the usable receiver. Verify bearing and overhang.',
      );
    if (
      (rx.width && panel?.width && rx.width > panel.width) ||
      (rx.span && panel?.span && rx.span > panel.span)
    )
      rx.holds.push('The separate base exceeds the cabinet ledge. Check support at the edges.');
  }
  if (mount?.support !== 'measured' || mount.restraint !== 'secured')
    rx.holds.push('Verify support and restraint at the cabinet.');
  if (r.width && c.shell.width && c.shell.left !== null && c.shell.right !== null && mount) {
    const left = c.shell.left + (mount.leftRail ?? 0),
      right = c.shell.width - c.shell.right - (mount.rightRail ?? 0);
    if (mount.at.x < left || mount.at.x + r.width > right)
      rx.holds.push('Receiver overlaps the cabinet sides or rails.');
    if (mount.leftRail === null || mount.rightRail === null)
      rx.holds.push('Measure both rail intrusions.');
  }
  add(plan, rx);
  for (const [i, s] of inspectDock(dock).slots.entries()) {
    const a = f.cases[i];
    if (!a) return invalid();
    const row = supplyRow(
      'RX-' + (i + 1),
      s.label + ' support',
      a.support,
      'Check the bearing face, locator and release.',
    );
    if (
      a.support.mode === 'Cut pair' &&
      ((r.width && row.width && 2 * row.width > r.width) ||
        (r.depth && row.span && row.span > r.depth))
    )
      row.holds.push(
        'The support pair exceeds the usable receiver footprint. Verify orientation and projection.',
      );
    if (a.support.mode === 'Included in receiver' && mode !== 'Buy receiver') {
      plan.missing.push(row.id + sep + 'Choose a valid source for these supports.');
      row.holds.push(
        'A bundled support needs a purchased receiver. Select a separate support or change the receiver.',
      );
    }
    if (s.support.status !== 'meets' || s.locator.status !== 'meets')
      row.holds.push('Check contact at the bearing and locator.');
    const checks = [
      ...Object.values(s.sides),
      ...s.seated,
      ...s.path,
      s.exit,
      ...s.access,
      ...s.service,
    ];
    for (const state of ['conflict', 'unknown'] as const) {
      const issues = new Set(checks.filter((x) => x.status === state).map((x) => x.name));
      if (issues.size) row.holds.push('Clearance ' + state + sep + [...issues].join(', ') + '.');
    }
    if (s.missing.length) row.holds.push('Measure ' + s.missing.join(', ') + '.');
    add(plan, row);
  }
}

export function fabricationPlan(c: Cabinet, w: Workshop, unit: Unit): Plan {
  const plan: Plan = { rows: [], missing: [], holds: [], purchase: [] };
  const dock = c.mount?.source;
  if (dock?.kind !== 'arcade-builders-dock') return plan;
  const f = w.fabrication ?? newFabrication(c);
  for (const [i, s] of dock.slots.entries()) {
    const a = f.cases[i];
    if (a?.slot !== s.id || a.digest !== s.digest) return invalid();
    caseRows(plan, dock, s, a, 'C' + (i + 1), unit);
  }
  receiverRows(plan, c, w, dock, f, unit);
  return plan;
}
