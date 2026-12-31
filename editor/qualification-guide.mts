import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { sourceOf } from './dock-model.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { fitMount } from './mount-fit.mjs';
import { Geo } from './outline-math.mjs';
import {
  documentHtml,
  facts,
  measurements,
  paragraph,
  section,
  table,
  type Unit,
} from './plan-document.mjs';
import { inspection, type Workshop } from './ready-record.mjs';
import { cabinetDimensions, reviewGeometry } from './review-geometry.mjs';
import { enclosureChecks, slotChecks } from './trial-workshop.mjs';

const paper = `
thead th:first-child{width:48%}
td{height:3.5rem;border-inline-start:1px solid #bbcad0}
tbody th{font-weight:450}
@media print{
  @page{margin:12mm}
  body{font-size:9.5pt;line-height:1.32}
  header{padding-top:1.5mm}
  h1{font-size:18pt}
  h2{font-size:13pt;margin:3mm 0 1mm}
  dl{grid-template-columns:repeat(3,1fr);margin:2mm 0}
  p,aside{margin:1.5mm 0}
  table{margin:2.5mm 0;font-size:8.5pt;line-height:1.3}
  th,td{padding:1.6mm}
  td{height:13mm}
  .position{break-inside:avoid}
}
`;

// Keep the paper and observation prompts together. The cabinet can specify
// a different withdrawal path from the path in the pinned dock.
export function positionChecks(c: Cabinet, unit: Unit, i: number) {
  const dock = c.mount?.source;
  if (dock?.kind !== 'arcade-builders-dock') return [];
  const plan = c.mount?.slots[i];
  const override =
    plan && plan.lift !== 'source'
      ? ' Cabinet lift override · ' +
        plan.lift +
        ' ' +
        measurements(unit).length(plan.distance) +
        '. Verify this path separately.'
      : '';
  return slotChecks(dock, unit)
    .filter((s) => s.id.startsWith('slot-' + i + '-'))
    .map((s) => s.detail + (s.id.endsWith('-lift') ? override : ''));
}

// Use only design information and record identities. A fresh worksheet stays
// blank even when this build has a private history of completed observations.
export function fitSheet(c: Cabinet, w: Workshop, unit: Unit, revision: string): string {
  const mount = c.mount;
  const fit = mount ? fitMount(c.shell, mount, c.equipment, c) : null;
  const shell = inspectShell(c.shell);
  const display = c.equipment?.display;
  const stamp = 'Workshop ' + revision.slice(0, 12);
  const m = (n: number | null) =>
    n === null ? 'Unknown' : Number((unit === 'in' ? n : n * 25.4).toFixed(3)) + ' ' + unit;
  const size = (...values: (number | null)[]) => values.map(m).join(' × ');
  const tilt = (n: number | null) => (n === null ? 'Unknown' : Number(n.toFixed(2)) + '°');
  const checks = (name: string, rows: string[]) =>
    table(
      name + ' · ' + stamp,
      ['Plan and test', 'Actual / evidence', 'Decision / next step'],
      rows.map((label) => [label, '', '']),
    );

  const displayRows = display
    ? [
        (display.external ? 'External display' : 'Display') +
          ' · ' +
          (display.model || 'Unknown model') +
          '. Body W × H × D ' +
          size(display.body.width, display.body.height, display.body.depth) +
          '. Confirm model, outer edges, tilt (' +
          tilt(display.body.tilt) +
          ') and controls.',
        'Active image ' +
          size(display.active.width, display.active.height) +
          '. Cover opening ' +
          size(display.cover?.opening.width ?? null, display.cover?.opening.height ?? null) +
          '. Check bezel overlap and sight lines.',
      ]
    : [
        'No display specified. Identify the unit, measure its body and active image, or document why this check does not apply.',
      ];
  displayRows.push(
    'Measure mounting points, bracket and plug clearance. Check cable bends, ventilation and the full removal path.',
  );

  const ledge = [
    'Between sides ' +
      m(shell.inside) +
      '. Along ledge ' +
      m(shell.length) +
      '. Check the clear span after rails, finish and trim.',
    'Ledge heights from shell base · rear ' +
      m(c.shell.rear) +
      ', front ' +
      m(c.shell.front) +
      '. Pitch ' +
      tilt(shell.pitch) +
      '. Check finished play height from the floor, reach and knee room.',
  ];
  if (c.players)
    ledge.push(
      'Player panel · ' +
        c.players.mode +
        ' · W × D × thickness ' +
        size(c.players.width, c.players.depth, c.players.thickness) +
        '. Measure overhangs and underside clearance.',
    );
  for (const key of ['top', 'box'] as const) {
    if (!c.geometry?.custom.includes(key)) continue;
    const b = Geo.bounds(c.geometry[key]);
    ledge.push(
      (key === 'top' ? 'Edited top · W × D × thickness ' : 'Edited box · W × D × height ') +
        size(b.w, b.h, key === 'top' ? c.geometry.thickness : c.geometry.height) +
        '. Check the entire perimeter against the mating parts.',
    );
  }
  ledge.push(
    'Try the assembled deck with all player positions occupied. Check restraint, bracing, access and control travel.',
  );
  const pages = [
    paragraph('Workshop revision · ' + revision),
    paragraph(
      'Blank fit record · Reference dimensions are rounded design values. Verify every example against the actual parts. Record units, tolerances, evidence and a decision for each check. Explain anything blocked or excluded.',
    ),
    facts(cabinetDimensions(c, reviewGeometry(c, fit).assembled, m)),
    checks('Bench setup', ['Record date, builder, prototype ID, measuring tools and conditions.']),
    checks('Display and service', displayRows),
    checks('Deck and cabinet', ledge),
  ];

  function caseDescription(e: MeasuredEnclosure) {
    const {
      body,
      source: {
        design: { panel },
      },
    } = e;
    return (
      (body.kind === 'rectangular'
        ? 'Case W × D ' +
          size(body.width, body.depth) +
          '. Rear / front body heights ' +
          m(body.rearTop) +
          ' / ' +
          m(body.frontTop)
        : 'Case dimensions unknown') +
      '. Panel W × D × thickness ' +
      size(panel.width, panel.depth, panel.thickness) +
      '. Measure the complete case including trim, feet and projecting hardware.'
    );
  }
  const source = mount?.source;
  if (source?.kind === 'arcade-builders-dock') {
    const r = source.receiver;
    pages.push(
      '<section class="sheet">' + section('Receiver and removable cases · ' + stamp),
      checks(source.label, [
        'Receiver W × D × H ' +
          size(r.width, r.depth, r.height) +
          '. Datum · ' +
          r.datum +
          '. Measure the actual opening after shelf, liners and rails.',
        'Planned between cases ' +
          m(r.between) +
          '. Measure each side gap and the narrowest separation with all cases seated. Verify bearing, locators and receiver restraint.',
      ]),
    );
    for (const [i, slot] of source.slots.entries()) {
      pages.push(
        '<div class="position">' +
          checks('Position ' + (i + 1) + ' · ' + slot.label, [
            'Offset X / Y / Z from datum · ' +
              [slot.at.x, slot.at.y, slot.at.z].map(m).join(' / ') +
              '. Verify this case independently. ' +
              caseDescription(sourceOf(source, slot)),
            ...positionChecks(c, unit, i),
          ]) +
          '</div>',
      );
    }
    pages.push('</section>');
  } else if (source) {
    pages.push(
      checks('Fixed enclosure · ' + source.label, [
        caseDescription(source),
        ...enclosureChecks().map((s) => s.detail),
      ]),
    );
  }
  pages.push(
    '<section class="sheet">' + section('Bench checklist · ' + stamp),
    paragraph(
      'Match these numbers to Physical check in Build qualification. Record observations there and confirm passed checks separately in Pre-cut review. Use Cabinet → Record trial for photos. Repeat affected checks after changes.',
    ),
    checks(
      c.label,
      inspection(c).map((text, i) => i + 1 + ' · ' + text),
    ),
    checks('Follow-up', ['Identify open issues, corrections, retest date and evidence reference.']),
    '</section>',
  );
  return documentHtml(
    'cabinet',
    'Fit worksheet · ' + c.label,
    w.cabinet,
    unit,
    pages.join(''),
    false,
    paper,
  );
}
