import type { Journey } from './ready-journey.mjs';
import type { SampleResult } from './ready-sample-model.mjs';
import type { HardwareRecord } from './ready-hardware.mjs';
import type { Fabrication } from './ready-fabrication-model.mjs';
import { planInputs, reopenChecks, restoreEvidence } from './ready-evidence.mjs';
import { readTrials, validDate, short, type Trial } from './qualification-record.mjs';
import { alternate, narrowest } from './blank-sizes.mjs';
import { close } from './blank-replay.mjs';
import { outlineReview } from './cabinet-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Stock } from './blank-layout.mjs';
import { stockSchedule, type Blank } from './construction-stock.mjs';
import { structuralMembers } from './structure-geometry.mjs';
import { blankGroups } from './sheet-build.mjs';
import { newJoints, readJoints, type JointData } from './ready-joints.mjs';
import { choice, record, list } from './enclosure-input.mjs';
import { enclosureDigest } from './enclosure-model.mjs';
import { legends } from './legend-catalog.mjs';
import { supportPrompt } from './series-model.mjs';
import { studySourcePrefix } from './review-checks.mjs';

export const steps = ['Cut', 'Drilled', 'Dry-fitted', 'Finished', 'Installed'];
export const states = ['Pending', 'Done', 'Skipped'] as const;
export const decisions = ['Include', 'Hold', 'Replaced', 'Buy', 'Opening'] as const;
type Mark = (typeof states)[number];
type Decision = (typeof decisions)[number];
export const evidence = ['Example', 'Measured', 'Unknown'] as const;
export const grains = ['sheet', 'locked', 'free'] as const;
export interface PartStock {
  id: string;
  material: string;
  thickness: number | null;
  grain: (typeof grains)[number];
  basis: (typeof evidence)[number];
  source: string;
}
interface Attempt {
  date: string;
  reason: string;
  revision: string;
  marks: Mark[];
  dimensions: string;
}
interface Piece {
  id: string;
  marks: Mark[];
  previous: Attempt[];
  recheck: boolean;
  recorded: string | null;
}
export interface Workshop {
  format: 'arcade-workshop-v2';
  parts: PartStock[];
  cabinet: string;
  stock: Stock;
  decisions: Decision[];
  joints: JointData;
  checks: boolean[];
  pieces: Piece[];
  trials?: Trial[];
  fabrication?: Fabrication;
  hardware?: HardwareRecord[];
  samples?: SampleResult[];
  journey?: Journey;
  discrepancies?: import('./first-discrepancies.mjs').Discrepancy[];
  corners?: import('./corner-plan.mjs').WorkshopCornerRecord[];
}
export const fileLimit = 1024 * 1024;
const empty = () => steps.map((): Mark => 'Pending');
function piece(id: string): Piece {
  return { id, marks: empty(), previous: [], recheck: false, recorded: null };
}
export const kerfCheck =
  'Measure the saw kerf on matching scrap and confirm margins, grain and available sheet sizes.';
const presetOf = (c: Cabinet) =>
  legends.find((l) => c.review?.source.startsWith(studySourcePrefix + l.title + ' · '));
export function inspection(c: Cabinet, onDock?: (check: number, slot: number) => void) {
  const support = supportPrompt(c);
  const checks = [
    'Measure the actual sheet thickness and both side profiles. Verify the front returns and panel ends.',
    kerfCheck,
    'Check both print axes, registration and orientation against known dimensions.',
    'Test a representative joint and screw on scrap. Check bearing, edge clearance and remaining stock.',
    'Compare openings with the actual hardware, mounting layers, plugs and moving parts.',
    'Mock up the deck and cabinet. Check diagonals, restraints and access with the planned framing.' +
      (support ? ' ' + support : ''),
  ];
  const legend = presetOf(c);
  if (legend?.workshop) checks.unshift(legend.title + ' · ' + legend.workshop);
  if (c.equipment?.display)
    checks.push('Confirm the actual display body, bezel overlap, mount, connectors and lift path.');
  for (const p of c.accessories ?? [])
    if (p.mount === 'opening')
      checks.push(p.label + ' · Verify the cutout, surround, hinge and removal.');
  if (c.mount?.source.kind === 'arcade-builders-dock')
    for (const [index, slot] of c.mount.source.slots.entries()) {
      onDock?.(checks.length, index);
      checks.push(
        slot.label +
          ' · Seat, latch, unplug and remove this case with all other positions occupied.',
      );
    }
  return [...checks, ...outlineReview(c)];
}
// The part ID belongs to this exact cabinet. Recut suffixes track copies,
// never the material record. Old workshop imports retain their own decisions.
export function newWorkshop(c: Cabinet, cabinet: string): Workshop {
  const rows = stockSchedule(c);
  const { held } = blankGroups(c, rows);
  const preset = presetOf(c);
  const pieces = [
    ...rows.map((_, i) => piece('P' + String(i + 1).padStart(2, '0'))),
    ...structuralMembers(c).map((s) => piece(s.code)),
  ];
  const parts = pieces.map(({ id }, i): PartStock => {
    const row = rows[i];
    const example = !!preset && !row?.separate;
    const face = row?.key;
    const integrated = face === 'deck' && !row?.outline && c.players?.mode === 'integrated';
    const separateFace =
      row && held.includes(row) && !(face === 'deck' && c.players && !row.separate);
    const size =
      row && !separateFace && example
        ? (row.thickness ??
          (integrated ? c.players?.thickness : null) ??
          c.construction?.stock.base ??
          c.shell.left)
        : (row?.thickness ?? null);
    return {
      id,
      material: example && !separateFace ? (row ? 'Plywood' : 'Timber') : '',
      thickness: size,
      grain: 'sheet',
      basis: example && !separateFace ? 'Example' : 'Unknown',
      source: '',
    };
  });
  return {
    format: 'arcade-workshop-v2',
    parts,
    cabinet,
    stock: { width: 48, length: 96, edge: 0.25, kerf: 0.125, cross: null, rotate: false },
    decisions: rows.map((r) =>
      r.disposition === 'unresolved' ||
      (held.includes(r) && !(preset && r.key === 'deck' && c.players && !r.separate))
        ? 'Hold'
        : 'Include',
    ),
    joints: newJoints(c),
    checks: inspection(c).map(() => false),
    pieces,
  };
}

export function progress(p: Piece) {
  if (p.recheck) return 'Recheck';
  const next = p.marks.indexOf('Pending');
  return next < 0
    ? p.marks.every((x) => x === 'Skipped')
      ? 'Skipped'
      : 'Complete'
    : 'Next · ' + steps[next];
}
export const copyId = (p: Piece, n = p.previous.length) => p.id + (n ? '-R' + n : '');
export function revise(w: Workshop, hardwareEdit = false) {
  reopenChecks(w, hardwareEdit);
  for (const p of w.pieces) if (p.marks.some((v) => v !== 'Pending')) p.recheck = true;
}
export function replacePiece(
  w: Workshop,
  index: number,
  date: string,
  reason: string,
  revision: string,
  dimensions: string,
) {
  const p = w.pieces[index];
  if (!p || p.previous.length >= 20 || w.pieces.reduce((n, x) => n + x.previous.length, 0) >= 200)
    throw Error('Keep up to 20 replacements per part and 200 in one record.');
  if (!validDate(date) || !short(reason, 240))
    throw Error('Enter a date and a single-line reason for replacement.');
  p.previous.push({
    date,
    reason,
    revision,
    dimensions: p.recorded ?? dimensions,
    marks: p.marks.slice(),
  });
  p.recorded = null;
  p.recheck = false;
  p.marks = empty();
  reopenChecks(w);
}
export function workshopDigest(w: Workshop) {
  return enclosureDigest(
    JSON.stringify([
      w.format,
      w.cabinet,
      w.stock,
      w.decisions,
      w.parts,
      w.joints,
      w.pieces.map((p) => copyId(p)),
      ...planInputs(w),
    ]),
  );
}
function wrong(): never {
  throw Error('Invalid workshop record. Check the part list, measurements and progress.');
}
function exactList(v: unknown, count: number) {
  const a = list(v, count);
  return a.length === count ? a : wrong();
}
function readMarks(v: unknown) {
  return exactList(v, steps.length).map((m) => choice(m, states));
}
function flag(v: unknown) {
  return typeof v === 'boolean' ? v : wrong();
}
function measure(v: unknown, zero = false) {
  return typeof v === 'number' && Number.isFinite(v) && v <= 1000 && (zero ? v >= 0 : v > 0)
    ? v
    : wrong();
}
export function sameStock(a: number | null | undefined, b: number | null | undefined) {
  return a === b || (typeof a === 'number' && typeof b === 'number' && close(a, b));
}
export function effective(c: Cabinet, w: Workshop): Blank[] {
  return stockSchedule(c).map((row, i): Blank => {
    const part = w.parts[i],
      decision = w.decisions[i];
    if (!part || !decision) return wrong();
    const external = decision === 'Replaced' || decision === 'Buy' || decision === 'Opening';
    const supplied =
      !!part.source.trim() &&
      !!row.width &&
      !!row.span &&
      (decision === 'Opening' || (!!part.material.trim() && !!part.thickness));
    let disposition: Blank['disposition'] = row.disposition ?? 'make';
    let explanation = row.explanation ?? '';
    if (external) {
      disposition = supplied ? 'resolved' : 'unresolved';
      explanation =
        (decision === 'Replaced' ? 'Replaced by insert' : decision) +
        ' · ' +
        (supplied
          ? part.source
          : decision === 'Opening'
            ? 'Record the opening specification'
            : 'Specify material, thickness and source');
    } else if (decision === 'Hold') {
      disposition = 'unresolved';
      explanation = row.explanation ?? 'Held · choose stock, insert or opening';
    }
    const label =
      row.key === 'deck' && !row.outline && c.players
        ? c.players.mode === 'integrated'
          ? 'Player top'
          : 'Cabinet ledge'
        : row.label;
    const thickness =
      decision === 'Opening' ? null : (part.thickness ?? (external ? null : row.thickness));
    return {
      ...row,
      external,
      label,
      thickness,
      material: part.material.trim(),
      ...(part.grain === 'sheet' ? {} : { grain: part.grain }),
      disposition,
      explanation,
    };
  });
}
function stockText(v: unknown, n: number) {
  if (v === '' || short(v, n)) return v;
  return wrong();
}
function restore(data: unknown, w: Workshop, c: Cabinet) {
  const legacy =
    !!data && typeof data === 'object' && 'format' in data && data.format === 'arcade-workshop-v1';
  const fields = Object.keys(w).filter((k) => !legacy || k !== 'parts');
  if (!legacy && data && typeof data === 'object')
    for (const key of 'trials fabrication hardware samples journey discrepancies corners'.split(
      ' ',
    ))
      if (Object.hasOwn(data, key)) fields.push(key);
  const root = record(data, fields);
  if ((!legacy && root['format'] !== w.format) || root['cabinet'] !== w.cabinet) wrong();
  if (legacy) {
    const rows = stockSchedule(c);
    w.parts = w.pieces.map(({ id }, i) => ({
      id,
      material: '',
      thickness: rows[i]?.thickness ?? null,
      grain: 'sheet',
      basis: 'Unknown',
      source: '',
    }));
  } else {
    w.parts = exactList(root['parts'], w.pieces.length).map((entry, i) => {
      const item = record(entry, ['id', 'material', 'thickness', 'grain', 'basis', 'source']);
      const id = w.pieces[i]?.id;
      if (!id || item['id'] !== id) return wrong();
      const thickness = item['thickness'] === null ? null : measure(item['thickness']);
      const grain = choice(item['grain'], grains);
      if (i >= w.decisions.length && (thickness !== null || grain !== 'sheet')) return wrong();
      return {
        id,
        material: stockText(item['material'], 70),
        thickness,
        grain,
        basis: choice(item['basis'], evidence),
        source: stockText(item['source'], 160),
      };
    });
  }
  const rawStock = root['stock'];
  const keys = Object.keys(w.stock);
  if (!legacy && rawStock && typeof rawStock === 'object' && Object.hasOwn(rawStock, 'alternate'))
    keys.push('alternate');
  const s = record(rawStock, keys);
  w.stock = {
    width: measure(s['width']),
    length: measure(s['length']),
    edge: measure(s['edge'], true),
    kerf: measure(s['kerf'], true),
    cross: s['cross'] === null ? null : measure(s['cross']),
    rotate: flag(s['rotate']),
  };
  if (keys.includes('alternate')) w.stock.alternate = alternate(s['alternate']);
  if (2 * w.stock.edge >= narrowest(w.stock)) wrong();
  w.decisions = exactList(root['decisions'], w.decisions.length).map((d) => choice(d, decisions));
  w.checks = exactList(root['checks'], w.checks.length).map(flag);
  if (fields.includes('trials')) w.trials = readTrials(root['trials'], w.checks);
  w.joints = readJoints(root['joints'], c, effective(c, w));
  const rows = exactList(root['pieces'], w.pieces.length);
  let total = 0;
  for (const [i, p] of w.pieces.entries()) {
    const item = record(rows[i], Object.keys(p));
    if (item['id'] !== p.id) wrong();
    p.marks = readMarks(item['marks']);
    p.recheck = flag(item['recheck']);
    const registered = item['recorded'];
    if (registered !== null && !short(registered, 180)) wrong();
    p.recorded = registered;
    p.previous = list(item['previous'], 20).map((x) => {
      const { date, reason, revision, dimensions, marks } = record(x, [
        'date',
        'reason',
        'revision',
        'dimensions',
        'marks',
      ]);
      if (
        ++total > 200 ||
        typeof date !== 'string' ||
        !validDate(date) ||
        !short(reason, 240) ||
        !short(dimensions, 180) ||
        typeof revision !== 'string' ||
        !/^[a-f0-9]{64}$/.test(revision)
      )
        return wrong();
      return { date, reason, revision, dimensions, marks: readMarks(marks) };
    });
  }
  restoreEvidence(root, c, w);
  return w;
}
export function readWorkshop(json: string, c: Cabinet, digest: string) {
  if (new TextEncoder().encode(json).length > fileLimit)
    throw Error('Workshop records must be under 1 MiB.');
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return wrong();
  }
  if (
    raw &&
    typeof raw === 'object' &&
    'format' in raw &&
    (raw.format === 'arcade-workshop-v1' || raw.format === 'arcade-workshop-v2') &&
    'cabinet' in raw &&
    raw.cabinet !== digest
  ) {
    const id = (value: unknown) =>
      typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value.slice(0, 12) : 'unknown';
    throw Error(
      'Open the matching cabinet revision first. This workshop needs cabinet ' +
        id(raw.cabinet) +
        ' · Current cabinet ' +
        id(digest) +
        '. Restore the original cabinet file or saved revision, then reopen this workshop. A fresh preset has a different ID. Current records unchanged.',
    );
  }
  try {
    return restore(raw, newWorkshop(c, digest), c);
  } catch {
    return wrong();
  }
}
