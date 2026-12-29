// The CSV preserves the independent d8845357 runs. Each scenario cell is
// placements/sheets. kerfSheets counts sheets flagged by the old matched run.
// Never derive the reference figures from the implementation being checked.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { cabinetSnapshot } from '../.build/editor/editor/sheet-plan.mjs';
import { stockSchedule } from '../.build/editor/editor/construction-stock.mjs';
import { blankGroups } from '../.build/editor/editor/sheet-build.mjs';
import { inspectDock } from '../.build/editor/editor/dock-checks.mjs';
import {
  newWorkshop,
  inspection,
  readWorkshop,
  type Workshop,
} from '../.build/editor/editor/ready-record.mjs';
import { accessReview } from '../.build/editor/editor/ready-access.mjs';
import { reviewWorkshop } from '../.build/editor/editor/ready-review.mjs';
import { cutSequence } from '../.build/editor/editor/ready-sequence-model.mjs';
import { close, shortKerfs } from '../.build/editor/editor/blank-replay.mjs';
import type { Cabinet } from '../.build/editor/editor/cabinet-model.mjs';

const csv = new URL('workshop-baseline.csv', import.meta.url);
const output = new URL('../docs/WORKSHOP-READY-II.md', import.meta.url);
const [columns, ...records] = (await readFile(csv, 'utf8'))
  .trim()
  .split(/\r?\n/)
  .map((line) => line.split(','));
assert.ok(columns);
assert.equal(records.length, 51);
assert.equal(legends.length, records.length);

type Report = ReturnType<typeof reviewWorkshop>;
const total = (values: number[]) => values.reduce((n, v) => n + v, 0);
function check(r: Report, w: Workshop) {
  const { layout, rows } = r;
  const { sheets, stock, excluded, resolved } = layout;
  const { edge, kerf } = stock;
  const seen = new Set<number>();
  const replay = cutSequence(layout);
  for (const [i, sheet] of sheets.entries()) {
    const { width, length } = sheet.size ?? stock;
    const sequence = replay[i];
    assert.ok(sequence);
    assert.equal(sequence.blanks.size, sheet.parts.length);
    for (const p of sheet.parts) {
      const row = rows[p.index - 1];
      assert.ok(row?.width && row.span && sequence.blanks.has(p.index));
      assert.equal(row.label, p.name);
      assert.equal(row.disposition, 'make');
      assert.equal(row.thickness ?? stock.cross, sheet.thickness);
      assert.equal(row.material ?? '', sheet.material ?? '');
      assert.ok(!seen.has(p.index));
      seen.add(p.index);
      if (p.turned) assert.ok(row.grain === 'free' || (row.grain === undefined && stock.rotate));
      assert.ok(
        close(p.w, p.turned ? row.span : row.width) && close(p.h, p.turned ? row.width : row.span),
      );
      assert.ok(p.x >= edge - 1e-8 && p.y >= edge - 1e-8);
      assert.ok(p.x + p.w <= width - edge + 1e-8 && p.y + p.h <= length - edge + 1e-8);
      for (const q of sheet.parts) {
        if (q.index >= p.index) continue;
        const dx = Math.max(q.x - p.x - p.w, p.x - q.x - q.w);
        const dy = Math.max(q.y - p.y - p.h, p.y - q.y - q.h);
        assert.ok(Math.max(dx, dy) >= kerf - 1e-8);
      }
    }
  }
  for (const [i, row] of rows.entries()) {
    const off = excluded.filter((e) => e.name === row.label);
    const separate = resolved.filter((e) => e.name === row.label);
    assert.equal(off.length + separate.length + Number(seen.has(i + 1)), 1);
    assert.equal(separate.length, Number(row.disposition === 'resolved'));
    if (row.external || w.decisions[i] === 'Hold') assert.ok(!seen.has(i + 1));
  }
  const cuts = replay.flatMap((s) => s.cuts);
  assert.equal(shortKerfs(cuts, kerf).length, layout.shortCuts);
  assert.equal(
    total(r.purchase.filter((p) => p.id.startsWith('shop:sheet:')).map((p) => p.quantity ?? 0)),
    sheets.length,
  );
  assert.equal(
    r.purchase.some((p) => p.id === 'shop:excluded'),
    excluded.length > 0,
  );
  assert.equal(r.gates.materialReady, false);
  assert.ok(w.checks.every((v) => !v));
  return {
    placed: seen.size,
    sheets: sheets.length,
    cuts: cuts.length,
    short: layout.shortCuts,
    separate: resolved.length,
    unresolved: excluded.length,
    held: w.decisions.filter((d) => d === 'Hold').length,
  };
}

function scenarios(side: number, gross: number) {
  return [
    ['base', 'Original stock records', null],
    ['rotate', 'Original with rotation', null, 'Hold', 48, true],
    ['cross', 'Fill missing at 0.75', 0.75],
    ['include', 'All panels without filling', null, 'Include'],
    ['both', 'All panels at 0.75', 0.75, 'Include'],
    ['turn', 'All panels at 0.75 with rotation', 0.75, 'Include', 48, true],
    ['wide', 'All panels at 0.75 on 60', 0.75, 'Include', 60],
    ['wideTurn', 'All panels at 0.75 on 60 with rotation', 0.75, 'Include', 60, true],
    ['large', 'All panels at 0.75 on 72', 0.75, 'Include', 72],
    ['max', 'All panels at 0.75 on 96 × 120', 0.75, 'Include', 96, false, 120],
    ['insert', 'Separate inserts at 0.75', 0.75, 'Replaced'],
    ['insertTurn', 'Separate inserts at 0.75 with rotation', 0.75, 'Replaced', 48, true],
    ['mCross', 'Matched thickness only', side],
    ['mBoth', 'Matched all panels', side, 'Include'],
    ['mTurn', 'Matched all panels with rotation', side, 'Include', 48, true],
    ['mWide', 'Matched all panels on 60', side, 'Include', 60],
    ['mWideTurn', 'Matched all panels on 60 with rotation', side, 'Include', 60, true],
    ['mInsert', 'Matched separate inserts', side, 'Replaced'],
    ['mActual', 'Matched, wide enough unturned', side, 'Include', gross],
  ] as const;
}

function study(c: Cabinet, start: Workshop, scenario: ReturnType<typeof scenarios>[number]) {
  const [, , cross, choice = 'Hold', width = 48, rotate = false, length = 96] = scenario;
  const w = structuredClone(start);
  Object.assign(w.stock, { cross, width, length, rotate });
  const rows = stockSchedule(c);
  const { held } = blankGroups(c, rows);
  for (const [i, row] of rows.entries()) {
    const part = w.parts[i];
    assert.ok(part);
    const action = held.includes(row) ? choice : 'Include';
    w.decisions[i] = action;
    // Match the original shell-only schedule, excluding WR II defaults.
    // Inserts have hypothetical dimensions and never claim measured evidence.
    part.material = action === 'Replaced' ? 'Example insert' : 'Plywood';
    part.thickness = action === 'Replaced' ? cross : row.thickness;
    part.source = action === 'Replaced' ? 'Comparative study only' : '';
    part.basis = 'Example';
  }
  return check(reviewWorkshop(c, w, 'in'), w);
}

type Cell = string | number;
function table(columns: string[], rows: Cell[][]) {
  return [columns, columns.map(() => '---'), ...rows]
    .map((cells) => '| ' + cells.join(' | ') + ' |')
    .join('\n');
}
function homeDock(c: Cabinet, r: Report, w: Workshop, checks: string[]) {
  const source = c.mount?.source;
  assert.ok(source?.kind === 'arcade-builders-dock');
  const dock = inspectDock(source);
  assert.equal(dock.slots.length, 2);
  assert.equal(dock.qualification, 'not-qualified');
  const { parts } = r.manifest;
  assert.equal(parts.filter((p) => p.id === 'RX').length, 1);
  const rows = dock.slots.map((slot, i) => {
    const pieces = parts.filter((p) => p.id.startsWith('C' + (i + 1) + '-'));
    assert.equal(total(pieces.filter((p) => !p.id.endsWith('-H')).map((p) => p.count)), 6);
    assert.equal(pieces.filter((p) => p.id.endsWith('-H')).length, 1);
    assert.ok(checks.some((s) => s.includes(slot.label)));
    assert.ok(slot.seated.some((s) => s.name === dock.slots[1 - i]?.label));
    assert.ok(slot.path.length > 0 && slot.access.length > 0 && slot.service.length > 0);
    const states = [...slot.seated, ...slot.path, ...slot.access, ...slot.service, slot.exit];
    const counts = ['unknown', 'conflict'].map((k) => states.filter((s) => s.status === k).length);
    return [slot.label, slot.support.status, slot.locator.status, slot.exit.status, ...counts];
  });
  const panels = r.labels.slice(0, w.decisions.length).map((l, i) => {
    const n = r.layout.sheets.findIndex((s) => s.parts.some((p) => p.index === i + 1));
    return [
      l.id + ' · ' + l.name,
      size(l.width, l.span, l.thickness),
      n < 0 ? l.status : 'Sheet ' + (n + 1),
    ];
  });
  const actual = check(r, w);
  return [
    '### ' + c.label,
    'The ' +
      size(c.shell.width, c.shell.height) +
      ' shell has one shared receiver. Its nominal envelope is ' +
      size(dock.receiver.width, dock.receiver.depth, dock.receiver.height) +
      '. The sheet study replays ' +
      actual.cuts +
      ' cuts including trims for ' +
      actual.placed +
      ' shell blanks. The following dimensions are in inches. A dash means the dimension still needs a specification.',
    table(['Shell part', 'Width × span × stock', 'Default disposition'], panels),
    table(
      ['Assembly', 'Size or envelope', 'Count', 'Treatment'],
      parts.map((p) => [p.label, size(p.width, p.span, p.thickness), p.count, p.kind]),
    ),
    table(['Station', 'Bearing', 'Locator', 'Exit', 'Unknown', 'Conflict'], rows),
    'Station totals cover seating against the other case, extraction, final exit, access and service. Check both with the opposite station occupied. Verify ' +
      [...new Set(dock.slots.flatMap((s) => s.missing))].join(', ').toLowerCase() +
      '.',
    checks.map((caption) => '- [ ] ' + caption).join('\n'),
  ].join('\n\n');
}
function size(...values: (number | null)[]) {
  return values.map((v) => (v === null ? '—' : Number(v.toFixed(3)))).join(' × ');
}

type Result = ReturnType<typeof check>;
const tally = new Map<string, { name: string; was: number; stock: number; samples: Result[] }>();
const catalog: Cell[][] = [],
  matched: Cell[][] = [],
  undercounts: Cell[][] = [],
  plain: string[] = [],
  oversize: Cell[][] = [],
  docks: string[] = [];
const current: Result[] = [],
  inserts: Result[] = [],
  included: Result[] = [];
const reasons = { held: 0, thickness: 0, grain: 0, oversize: 0 };
let returns = 0,
  higherDefaults = 0,
  higherPanels = 0,
  higherInserts = 0;
let oldWarnings = 0,
  physical = 0,
  labeled = 0,
  oldHeld = 0;
for (const legend of legends) {
  const { doc, digest } = await cabinetSnapshot(await buildLegend(legend));
  const w = newWorkshop(doc, digest);
  assert.deepEqual(readWorkshop(JSON.stringify(w), doc, digest), w);
  const r = reviewWorkshop(doc, w, 'in');
  const a = await accessReview(doc, 'in');
  const checks = inspection(doc);
  const base = check(r, w);
  current.push(base);
  physical += checks.length;
  labeled += r.labels.length;
  const prior = records.find((row) => row[0] === legend.id);
  assert.ok(prior);
  function old(col: string) {
    const s = prior?.[columns?.indexOf(col) ?? -1];
    assert.ok(s, col);
    return s;
  }
  assert.equal(r.rows.length, Number(old('blanks')));
  assert.equal(r.labels.length - r.rows.length, Number(old('frame')));
  assert.equal(checks.length, Number(old('checks')));
  assert.ok(legend.workshop && checks.some((c) => c.includes(legend.workshop ?? '')));
  assert.equal(w.parts.filter((p) => p.basis === 'Measured').length, 0);
  const raw = stockSchedule(doc);
  const held = blankGroups(doc, raw).held;
  for (const [i, p] of raw.entries()) {
    if (held.includes(p)) reasons.held++;
    else if (!p.thickness) reasons.thickness++;
    else if ((p.width ?? 0) > 47.5) {
      if ((p.span ?? 0) > 47.5) reasons.oversize++;
      else reasons.grain++;
    }
    if (p.key === 'front' && !p.thickness) {
      if (i > 3) returns++;
      else plain.push(legend.title);
      assert.ok(r.rows[i]?.thickness);
      assert.equal(w.parts[i]?.basis, 'Example');
    }
  }
  if (legend.id === 'split-pedestal') {
    assert.equal(r.manifest.parts.find((p) => p.id === 'A1')?.thickness, 28.5);
    assert.ok(r.manifest.holds.some((h) => h.startsWith('A1')));
  }
  const side = Number(old('side'));
  assert.equal(side, doc.shell.left);
  const gross = Math.max(48, ...r.rows.map((row) => (row.width ?? 0) + w.stock.edge * 2));
  const choices = scenarios(side, gross);
  const cells: Cell[] = [legend.title];
  for (const scenario of choices) {
    const [key, name] = scenario;
    const result = study(doc, w, scenario);
    const pair = old(key);
    const [p, s] = pair.split('/').map(Number);
    assert.ok(p !== undefined && s !== undefined && Number.isFinite(p) && Number.isFinite(s));
    assert.equal(result.placed, p, legend.id + ' · ' + name);
    assert.equal(result.short, 0, legend.id + ' · ' + name);
    assert.ok(result.sheets <= s, legend.id + ' · ' + name);
    const entry = tally.get(key) ?? { name, was: 0, stock: 0, samples: [] };
    entry.was += p;
    entry.stock += s;
    entry.samples.push(result);
    tally.set(key, entry);
    if (key === 'base') {
      assert.equal(result.held, Number(old('held')));
      oldHeld += result.held;
    }
    if (key === 'mBoth') {
      oldWarnings += Number(old('kerfSheets'));
      if (Number(old('kerfSheets')) > 0) assert.equal(result.sheets, s);
      assert.equal(result.short, 0);
    }
    if (key === 'mActual') assert.equal(result.unresolved, 0);
    if (['mCross', 'mBoth', 'mTurn', 'mWide', 'mWideTurn', 'mInsert'].includes(key))
      cells.push(pair + ' → ' + result.placed + '/' + result.sheets);
  }
  matched.push(cells);
  const unresolved = structuredClone(w);
  for (const [i, v] of unresolved.decisions.entries())
    if (v === 'Hold') unresolved.decisions[i] = 'Replaced';
  const pending = check(reviewWorkshop(doc, unresolved, 'in'), unresolved);
  assert.equal(pending.unresolved, base.unresolved);
  assert.equal(pending.separate, 0);
  const filled = structuredClone(w);
  for (const [i, v] of filled.decisions.entries())
    if (v === 'Hold') {
      const part = filled.parts[i];
      assert.ok(part);
      part.material = 'Plywood';
      part.thickness = side;
      part.basis = 'Example';
      filled.decisions[i] = 'Include';
    }
  const panels = check(reviewWorkshop(doc, filled, 'in'), filled);
  included.push(panels);
  for (const [i, v] of unresolved.decisions.entries())
    if (v === 'Replaced') {
      const part = unresolved.parts[i];
      assert.ok(part);
      part.material = 'Example insert';
      part.thickness = side;
      part.basis = 'Example';
      part.source = 'Comparative study only';
    }
  const supplied = check(reviewWorkshop(doc, unresolved, 'in'), unresolved);
  inserts.push(supplied);
  const original = Number(old('base').split('/')[1]);
  if (Number(old('both').split('/')[1]) > original) {
    if (base.sheets > original) higherDefaults++;
    if (panels.sheets > original) higherPanels++;
    if (supplied.sheets > original) higherInserts++;
    undercounts.push([
      legend.title,
      old('base'),
      old('both'),
      ...[base, panels, supplied].map((item) => item.placed + '/' + item.sheets),
      supplied.unresolved,
    ]);
  }
  catalog.push([
    legend.title + ' (' + legend.id + ')',
    old('base'),
    base.placed + '/' + base.sheets,
    base.held,
    base.unresolved - base.held,
    base.cuts,
    r.issues.length,
    a.unknowns,
    a.conflicts,
    checks.length,
  ]);
  if (gross > 48) {
    const outsize = r.rows.filter((row) => (row.width ?? 0) > 47.5 && (row.span ?? 0) > 47.5);
    assert.ok(outsize.length);
    oversize.push([
      legend.title,
      outsize.map((row) => row.label + ' · ' + size(row.width, row.span)).join(', '),
      gross,
      gross <= 60 ? 'Yes' : 'No',
    ]);
  }
  if (legend.id === 'dock-32' || legend.id === 'dock-43') docks.push(homeDock(doc, r, w, checks));
}
assert.deepEqual(reasons, { held: 103, thickness: 199, grain: 24, oversize: 10 });
assert.equal(returns, 94);
assert.equal(plain.length, 4);
assert.equal(undercounts.length, 20);
assert.equal(oldWarnings, 3);
assert.equal(oversize.length, 9);
assert.equal(docks.length, 2);
const sum = (list: Result[], k: keyof Result) => total(list.map((r) => r[k]));
const runs = Array.from(tally.values());
const scenariosTable = runs.map(({ name, was, stock, samples }) => [
  name,
  was + '/' + stock,
  sum(samples, 'placed') + '/' + sum(samples, 'sheets'),
  sum(samples, 'separate'),
  sum(samples, 'unresolved'),
  sum(samples, 'cuts'),
  sum(samples, 'short'),
]);
const summary = [
  'Current presets',
  'All held faces as panels',
  'All held faces as specified inserts',
].map((name, i) => {
  const list = [current, included, inserts][i];
  assert.ok(list);
  return [
    name,
    sum(list, 'placed'),
    sum(list, 'sheets'),
    sum(list, 'held'),
    sum(list, 'separate'),
    sum(list, 'unresolved'),
    sum(list, 'cuts'),
    sum(list, 'short'),
  ];
});
const nPlaced = sum(current, 'placed'),
  nRequired = nPlaced + sum(current, 'unresolved');
const auditCount = legends.length * (runs.length + 4);
const headings = ['Scenario', 'Before', 'After', 'Separate', 'Unresolved', 'Cuts', 'Short kerfs'];
const text = [
  '# Workshop Ready II · 51 cabinet studies',
  'The initial sheet layouts now place **' +
    nPlaced +
    ' of ' +
    nRequired +
    ' shell blanks** across ' +
    sum(current, 'sheets') +
    ' sheets. Build d8845357 placed 268 blanks on 147 sheets. The remaining ' +
    sum(current, 'unresolved') +
    ' include ' +
    sum(current, 'held') +
    ' faces needing a decision and ' +
    (sum(current, 'unresolved') - sum(current, 'held')) +
    ' other blanks outside the usable sheet. **Every preset still requires physical checks.** A complete sheet layout alone cannot establish that a cabinet can be built.',
  '## What changed in the presets',
  'Current defaults use example material and thickness where the preset has a construction choice. An integrated top can fill the deck position. The shared receiver and two cases of a home dock are distinct from its shell. The stock list retains open face decisions until a builder specifies a panel, an insert, a purchase or an opening.',
  table(
    ['Current study', 'Placed', 'Sheets', 'Held', 'Separate', 'Unresolved', 'Cuts', 'Short kerfs'],
    summary,
  ),
  'Held is part of unresolved. Marking faces as replaced with no source still leaves ' +
    sum(current, 'unresolved') +
    ' unresolved. The insert study supplies a hypothetical source, material and thickness. These records remain examples. Their cost, fit and availability need confirmation.',
  'The catalog contains ' +
    labeled +
    ' labels including 656 framing members. Sheet counts cover rectangular shell blanks only. Check the linear stock list, fastener groups, receiver, controller cases and other separate assemblies before buying. Assembly references are outside the sheet count.',
  '## Reconciling the Geometry Studio handoff',
  'The [campaign handoff](https://github.com/zevarix/arcade-builders/issues/581) reports that Geometry Studio retained the d8845357 baseline. Replaying the first exclusion on each row yields 199 missing thicknesses, 103 held faces, 24 grain restrictions and 10 blanks too large even turned. A part can have several simultaneous blockers. The editor now lists them together.',
  'The 98 front blanks missing stock comprise **94 returns and four main fronts**. Forty-seven shells each have two returns. ' +
    plain.slice(0, -1).join(', ') +
    ' and ' +
    plain.at(-1) +
    ' have one front and no returns. All 98 now have example stock. Lift-off duo still needs a separate measured schedule or supplier for the 28.5 inch pedestal. Its envelope is outside the shell sheets.',
  '### Which counts were too low?',
  'Each pair reads **placed blanks / sheets**. The 20 flagged increases are reproducible when every nominal panel is included and missing thicknesses are filled at 0.75 inch. Compared with the same initial counts, ' +
    higherDefaults +
    ' of those 20 require more sheets under current defaults, ' +
    higherPanels +
    ' under current panels, and ' +
    higherInserts +
    ' with specified inserts. The last column counts unresolved shell blanks after supplying inserts. A repeated sheet count can still hide missing parts.',
  table(
    [
      'Preset',
      'Old default',
      'Old all 0.75',
      'Now default',
      'Now panels',
      'Now inserts',
      'Still open',
    ],
    undercounts,
  ),
  'The eight wide backs are a different set. A locked 48 inch sheet can leave nearly the whole shell off the layout. The original 0.75 inch study with rotation rises from two sheets for the sides to five or six sheets for the placeable parts. Each back still needs a solution. Every incomplete result is a lower bound.',
  '## Repeating the baseline',
  'The 12 original scenarios and seven matched variants replay the old inclusion rules with today’s geometry and packer. The original shell schedule withheld ' +
    oldHeld +
    ' faces. The first four rows test missing thickness or an undecided face. Filling a thickness only supplies absent values. The 0.75 group uses ¾ inch plywood. Matched uses each preset’s nominal side thickness, either ⅝ or ¾ inch. The all-panel study includes every nominal face, including placeholders for displays or controls. Actual openings and external parts require separate plans.',
  'All layouts start with 48 × 96 inches, 0.25 inch margin per edge and 0.125 inch kerf. Wider examples keep the 96 inch length unless shown. Rotation is locked except where explicitly allowed. The last row sizes each sheet for the widest unturned blank plus both margins, with a 48 inch minimum.',
  table(headings, scenariosTable),
  'Each candidate is replayed before scoring sheet use. Vector dial, Circuit pair and Crosscurrents previously had insufficient kerf on one sheet each in the matched, locked all-panel study. The new sequences have full kerf on the same 4, 4 and 2 sheets respectively. A different part or blade may still require another sheet. This is a deterministic search over rectangular split orders, without a guarantee of optimal yield.',
  '## Stock width limits',
  'Eight backs and the two Gravity lane sides exceed the 47.5 inch usable width even after turning. Changing the controller box independently cannot narrow the shell back. The minimum gross width below assumes the current back or side stays unturned. The 60 inch example leaves 59.5 usable inches. Dust rally and Six across still need wider stock or a revised design.',
  table(
    ['Preset', 'Oversized blank · width × span in', 'Minimum gross width in', 'Fits 60 in'],
    oversize,
  ),
  'Check supplier sizes, handling, grain and clearances. After changing shell dimensions, review the independent controller top, box, overhangs, display, hand room and framing together. No split seam is counted. A joint, its supporting members and a new panel schedule would be required.',
  '## Current preset results',
  'Before and after show placed blanks / sheets. Held and other exclusions are disjoint here. Cuts include edge trims. Construction counts include modeled holds and review prompts. Unknown and conflict are operating-state findings. A zero in those columns leaves the physical checklist open.',
  table(
    [
      'Preset',
      'Before',
      'After',
      'Held',
      'Other',
      'Cuts',
      'Construction',
      'Unknown',
      'Conflict',
      'Shop checks',
    ],
    catalog,
  ),
  '## Matched thickness by preset',
  'Each cell shows before → after, in placed blanks / sheets. The first column of counts preserves the original held faces. Insert assumes that each of those faces is separately specified. All remaining columns include all nominal faces.',
  table(
    ['Preset', 'Fill only', '48 locked', '48 turns', '60 locked', '60 turns', 'Insert'],
    matched,
  ),
  '## Home dock checks',
  'Each station has its own lid, pair of sides, front, rear, base and hardware checks. The nominal receiver appears once per cabinet. A reference identifies an interface to measure. It does not add a duplicate sheet blank or an available part to inventory.',
  ...docks,
  '## Reproduce and verify',
  'After installing dependencies, run `npm run build:editor`, then `node scripts/workshop-audit.mts`. To regenerate this report, append `--write`. The comparison reads the [archived d8845357 counts](../scripts/workshop-baseline.csv) independently of the current build. Each scenario cell contains placements/sheets. The kerfSheets column counts affected sheets in the matched all-panel, locked run.',
  'The [audit script](../scripts/workshop-audit.mts) checks ' +
    auditCount +
    ' layouts across 51 presets. It reopens every initial Workshop record, verifies one disposition per blank, grain and material grouping, dimensions, margins, pairwise kerf gaps and Budget quantities, then replays the saw sequence. It also checks unsourced replacements and both occupied dock positions.',
  'Follow the prototype records in [#224](https://github.com/zevarix/arcade-builders/issues/224), [#525](https://github.com/zevarix/arcade-builders/issues/525) and [#554](https://github.com/zevarix/arcade-builders/issues/554).',
  'All ' +
    physical +
    ' preset shop checks remain pending. Verify actual stock, tolerances, mounting and service access, physical print scale, trial joints, fastening and the assembled load path before cutting. The quantities above come from software studies.',
].join('\n\n');
const report = await format(text, { parser: 'markdown', printWidth: 100 });
if (process.argv.includes('--write')) await writeFile(output, report);
else
  assert.ok(
    (await readFile(output, 'utf8')).replaceAll('\r\n', '\n') === report,
    'Workshop audit changed. Regenerate and review docs/WORKSHOP-READY-II.md.',
  );
console.log(
  auditCount +
    ' layouts validated · ' +
    nPlaced +
    '/' +
    nRequired +
    ' default placements · ' +
    physical +
    ' physical checks open',
);
