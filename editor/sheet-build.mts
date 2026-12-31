import { supportHeight } from './accessory-geometry.mjs';
import { accessoryFaces, casterBrakes, panelMounted } from './accessory-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import {
  measurements,
  paragraph,
  section,
  table,
  type Unit,
  type Measures,
} from './plan-document.mjs';
import { contactKinds } from './review-model.mjs';
import type { stockSchedule } from './sheet-plan.mjs';
import { degrees } from './sheet-views.mjs';
import { baseSupport } from './support-follow.mjs';
import { side } from './surface-model.mjs';

type Stock = ReturnType<typeof stockSchedule>;

// Keep exact dimensions until rendering. A common strip width says nothing
// about its material, grain, or thickness. Never combine sides on missing stock.
export function blankGroups(c: Cabinet, stock: Stock) {
  const groups: Stock[] = [];
  const held: Stock = [];
  for (const row of stock) {
    const { key, width, thickness } = row;
    if (
      row.disposition === 'unresolved' ||
      (key === 'deck' && (row.outline === 'box' || (!row.outline && (c.mount || c.players)))) ||
      (key === 'display' && c.equipment?.display) ||
      (key === 'marquee' && c.equipment?.marquee)
    ) {
      held.push(row);
      continue;
    }
    const match =
      width !== null &&
      (!side(key) || thickness !== null) &&
      groups.find(
        ([a]) => a && side(a.key) === side(key) && a.width === width && a.thickness === thickness,
      );
    if (match) match.push(row);
    else groups.push([row]);
  }
  const batches = groups.map((pieces) => {
    const first = pieces[0];
    if (!first) throw Error('Empty stock group');
    const run = pieces.reduce<number | null>(
      (sum, { span }) => (sum === null || span === null ? null : sum + span),
      0,
    );
    const area = run === null || first.width === null ? null : run * first.width;
    return { first, pieces, run, area };
  });
  return { batches, held };
}

export function assemblyChecks(c: Cabinet, m: Measures['length']) {
  const steps = [
    [
      '1 · Layout',
      'Side pair',
      'Mark inside faces and rear datums. Trace each return and check the ledge against the base.',
    ],
  ];
  for (const p of c.accessories ?? []) {
    if (!panelMounted(p) || (p.mount !== 'opening' && p.mount !== 'bore')) continue;
    const request =
      p.mount === 'opening'
        ? 'Opening ' + m(p.openingWidth) + ' × ' + m(p.openingHeight)
        : 'Bore Ø ' + m(p.diameter);
    steps.push([
      '1 · Layout',
      p.label + ' · ' + accessoryFaces[p.face],
      request +
        '. Check template and fasteners on scrap. Removal ' +
        p.removal +
        ' · ' +
        m(p.pull) +
        '.',
    ]);
  }
  steps.push([
    '2 · Dry fit',
    'Shell',
    'Clamp the base and cross-panels. Compare diagonals, check the ledge angle and leave service panels loose.',
  ]);
  for (const p of c.accessories ?? []) {
    if (!baseSupport(p)) continue;
    steps.push([
      '2 · Dry fit',
      'Parts · ' + p.label,
      'Loaded lift ' +
        m(supportHeight(p)) +
        '. ' +
        (p.kind === 'caster'
          ? 'Brake · ' +
            casterBrakes[p.brake ?? 'unknown'] +
            '. Verify swivel and restraint.' +
            (p.brake === 'none' ? '' : ' Brake access ' + m(p.lockSpace) + '.')
          : 'Check adjustment and contact.'),
    ]);
  }
  for (const p of c.review?.contacts ?? [])
    steps.push([
      '2 · Dry fit',
      'Review · ' + p.label,
      contactKinds[p.kind] +
        ' · height ' +
        m(p.height) +
        (p.kind === 'caster'
          ? p.locking
            ? '. Check lock and reach.'
            : '. Lock unconfirmed. Check restraint.'
          : '. Verify attachment and bearing.'),
    ]);
  const players = c.players;
  if (!players && !c.mount)
    steps.push([
      '3 · Fit out',
      'Control ledge',
      'Confirm the controller footprint, bearing and playing height with a mock-up.',
    ]);
  if (players) {
    const n = players.stations.length;
    steps.push([
      '3 · Fit out',
      n + (n === 1 ? ' station' : ' stations') + ' · ' + players.mode,
      'Deck ' +
        m(players.width) +
        ' × ' +
        m(players.depth) +
        ' × ' +
        m(players.thickness) +
        '. Check overhang, underside clearance and retention.',
    ]);
    for (const s of players.stations)
      steps.push([
        '3 · Fit out',
        s.label,
        'Check all controls (' +
          s.controls.length +
          '), hand room and sightlines with every player in place.',
      ]);
  }
  if (c.mount)
    steps.push([
      '3 · Fit out',
      'Controller mount',
      'Verify bearing, restraint and release with neighbors installed.',
    ]);
  if (c.equipment?.display || c.equipment?.marquee || c.motion)
    steps.push([
      '3 · Fit out',
      'Display and sign',
      'Check retention, sightlines and vent gaps.' +
        (c.motion
          ? ' Check stops and cable slack ' + m(c.motion.slack) + ' through full travel.'
          : ''),
    ]);
  for (const p of c.accessories ?? [])
    if (p.kind === 'coin' || p.kind === 'hatch' || (p.kind === 'panel' && p.swing !== null))
      steps.push([
        '4 · Service',
        'Parts · ' + p.label,
        'Clear player approaches before opening. Sweep ' +
          degrees(p.swing) +
          ' · lock access ' +
          m(p.lockSpace) +
          '.',
      ]);
  for (const d of c.review?.doors ?? [])
    steps.push([
      '4 · Service',
      d.label + ' · ' + d.face,
      (d.opening === 'hinged'
        ? d.hinge + ' hinge · sweep ' + degrees(d.swing)
        : d.opening + ' · travel ' + m(d.pull)) +
        '. Tool room ' +
        m(d.tool) +
        '. Support · ' +
        (d.support || 'Unknown'),
    ]);
  for (const r of c.review?.removals ?? [])
    steps.push([
      '4 · Service',
      r.label,
      'Check ' +
        r.direction +
        ' removal over ' +
        m(r.distance) +
        '. Connector plan · ' +
        (r.connector || 'Unknown'),
    ]);
  steps.push([
    '4 · Service',
    'Before closing',
    'Verify cable release, access, removal and ventilation. Recheck loaded contacts and restraint. Record results in Physical inspection.',
  ]);
  return table('Assembly checks', ['Stage', 'Item', 'Verify on the prototype'], steps);
}

export function buildSequence(c: Cabinet, stock: Stock, unit: Unit) {
  const { length: m, area } = measurements(unit);
  const { batches, held } = blankGroups(c, stock);
  return (
    section('Shop sequence') +
    paragraph(
      'Group blanks by width. Run adds the spans. Area includes side offcuts and openings. Separate grain, material and thickness before ordering. Allow for kerf, joinery, edging and waste. These are reference sizes only.',
    ) +
    table(
      'Blank groups',
      ['Width × thickness', 'Qty', 'Face and span', 'Total run', 'Gross area'],
      batches.map(({ first, pieces, run, area: gross }) => [
        (side(first.key) ? 'Side · ' : 'Strip · ') + m(first.width) + ' × ' + m(first.thickness),
        String(pieces.length),
        pieces.map((p) => p.label + ' ' + m(p.span)).join(' · '),
        m(run),
        area(gross),
      ]),
    ) +
    table(
      'Held faces',
      ['Excluded from groups', 'Width × span', 'Before adding stock'],
      held.map((p) => [
        p.label,
        m(p.width) + ' × ' + m(p.span),
        p.explanation ?? 'Confirm whether the fitted part replaces this face.',
      ]),
    ) +
    paragraph(
      'Check unknowns before cutting. Reconcile supports in Parts and Review by location to avoid double counting. Confirm the actual hardware and loaded heights.',
    ) +
    assemblyChecks(c, m)
  );
}
