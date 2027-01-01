import { normalizeDesign, type Design } from '../model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';
import { escapeText, paragraph, facts, section, table, type Unit } from './plan-document.mjs';
import { machiningTargets } from './machining-cabinet.mjs';
import { reconcileDesignOperations, type DeckDxfOptions } from './machining-deck-dxf.mjs';
import {
  deckPacketAssets,
  deckReconciliationSummary,
  renderDeckMachiningArticle,
  renderReconciliationTable,
} from './machining-deck-report.mjs';
import { machiningDrawing } from './machining-drawing.mjs';
import { machiningMeasure, machiningPlan } from './machining-model.mjs';

const style = `
*{box-sizing:border-box}body{font:15px/1.42 system-ui,sans-serif;color:#162f41;padding:18px;max-width:68rem;margin:auto;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
header{border-top:5px solid #006659;padding-top:8px}
header strong{color:#005849;letter-spacing:.08em;font-size:.85rem}
h1{font-size:1.65rem;margin:.25rem 0}h2{font-size:1.22rem;border-bottom:2px solid #395a6e;margin:1.1rem 0 .4rem}
p,figure,dl{margin:.45rem 0}aside{background:#fff2d3;border-left:4px solid #ac6100;padding:.55rem}
dl{display:flex;flex-wrap:wrap;gap:1rem}dt,figcaption,small{color:#345065;font-size:.87em}
dd{font-weight:650;margin:0}table{width:100%;table-layout:fixed;border-collapse:collapse;margin:.55rem 0 1rem}
th,td{padding:.4rem;text-align:left;vertical-align:top;border-bottom:1px solid #adc3cc}
tbody th{font-weight:550}caption{font-weight:bold;text-align:left;padding:.2rem 0}
thead th{background:#e2eef2;border-top:1px solid #405c6a}
figure svg{display:block;width:100%;height:auto;max-height:16rem;margin:.5rem auto}
code{font-size:.9em}.record td{height:3rem;border-left:1px solid #adc3cc}
.checks th:first-child{width:30%}
@media screen and (max-width:520px){body{padding:10px}table{font-size:.83rem}td,th{padding:.32rem .18rem}}
@media print{
 @page{margin:12mm}body{padding:0;font-size:9pt;line-height:1.32}
 h1{font-size:15pt}h2{font-size:12pt;margin:3mm 0 1.5mm}h1,h2,thead,caption{break-after:avoid}
 figure,dl,tr,aside,.checks table,.record table{break-inside:avoid}figure svg{height:55mm}th,td{padding:1.25mm}
 p,figure,dl{margin:1.5mm 0}table{font-size:8.5pt;margin:2.5mm 0}
 article+article{break-before:page}.record td{height:10mm}
}`;

function page(title: string, revision: string, unit: Unit, content: string, preview = false) {
  const label = escapeText(title);
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';base-uri \'none\';form-action \'none\'"><title>' +
    label +
    '</title><style>' +
    style +
    '</style></head><body><main><header><strong>ARCADE BUILDERS · ' +
    (preview ? 'UNAPPLIED PREVIEW' : 'MACHINING REVIEW') +
    '</strong><h1>' +
    label +
    '</h1><small>' +
    escapeText(revision) +
    '</small></header><aside><b>Inspection only.</b> Scaled diagrams and rounded dimensions. Do not use as a cutting or drilling template. Check the actual hardware, stock, tool access and support before cutting.</aside>' +
    paragraph(
      'Display units · ' +
        unit +
        '. Look down from above. X runs right and Y toward the player from the rear left. Mark both edges before turning the panel over. All blind depths start at the original underside.',
    ) +
    content +
    '</main></body></html>'
  );
}
function checklist(tag = '') {
  return (
    '<div class="record">' +
    table(
      tag + 'Bench record · leave untested items blank',
      ['Verify on this workpiece', 'Actual / units', 'Result and evidence'],
      [
        ['Hardware revision, plate, nut or clips and opening', '', ''],
        ['Stock, recess depth, remaining web and layer contact', '', ''],
        ['Tool reach, fasteners, wiring and removal with the other controls installed', '', ''],
      ],
    ) +
    '</div>'
  );
}

function panel(
  design: Design,
  name: string,
  unit: Unit,
  digest: string,
  references?: ReadonlyMap<string, string>,
) {
  const plan = machiningPlan(design, unit, references);
  const rec = reconcileDesignOperations(design, unit);
  const m = machiningMeasure(unit);
  const numbers = plan.parts.map((p, i) => String(i + 1) + ' · ' + p.label + ' [' + p.id + ']');
  const operations = plan.parts.flatMap((p, i) =>
    p.operations.map((op) => [numbers[i] ?? p.label, op]),
  );
  const compare = plan.parts.map((p, i) => [
    numbers[i] ?? p.label,
    p.reference + (references?.has(p.id) ? ' · Temporary comparison' : ''),
    m(p.opening) + ' / ' + m(p.thickness),
    p.limits,
  ]);
  const tag = name + ' · ' + digest.slice(0, 12) + ' · ';
  const shared = plan.pockets.map((cut, i) => ['Panel pocket ' + (i + 1), cut]);
  const checks = plan.parts.flatMap((p, i) => p.warnings.map((s) => [numbers[i] ?? p.label, s]));
  const { width, depth, thickness } = design.panel;
  const factRows: [string, string][] = [
    ['Panel revision', digest.slice(0, 12)],
    ['Use', 'Inspection only'],
    ['Width × depth', m(width) + ' × ' + m(depth)],
    ['Full thickness', m(thickness)],
    ['Controls', String(plan.parts.length)],
    ['DXF reconciliation', rec.exportedCount + ' exported · ' + rec.withheldCount + ' withheld'],
  ];
  if (rec.exportBlockedReason) factRows.push(['DXF export blocked', rec.exportBlockedReason]);
  return (
    '<article>' +
    section(name) +
    facts(factRows) +
    '<figure>' +
    machiningDrawing(design) +
    '<figcaption>Top view · Amber pockets · Blue dashed plates · Violet blind fasteners · White through cuts · Dashed openings unknown. Numbers match the schedule below.</figcaption></figure>' +
    (references?.size
      ? paragraph(
          'Temporary comparisons apply to this sheet only. They do not change saved references or geometry.',
        )
      : '') +
    table(
      'Control review · local web excludes added layers',
      ['Control', 'Reference', 'Opening Ø / local web', 'Reference limits'],
      compare,
    ) +
    '<div class="checks">' +
    table(
      tag + 'Panel operations · shared pockets are single cuts',
      ['Location', 'Geometry and operation'],
      [...shared, ...operations],
    ) +
    renderReconciliationTable(rec, tag + 'DXF & print operation reconciliation') +
    table(
      tag + 'Check before machining',
      ['Location', 'Unresolved or physical check'],
      [
        ...(rec.exportBlockedReason ? [['Panel DXF', rec.exportBlockedReason]] : []),
        ...plan.warnings.map((s) => ['Panel', s]),
        ...checks,
      ],
    ) +
    '</div>' +
    checklist(tag) +
    '</article>'
  );
}

export async function controllerMachining(
  design: Design,
  name: string,
  unit: Unit,
  preview = false,
  references?: ReadonlyMap<string, string>,
) {
  const normalized = normalizeDesign(design);
  const digest = await enclosureDigest(canonicalJson(normalized));
  return page(
    name + ' · Controller machining',
    'Panel SHA-256 · ' + digest,
    unit,
    panel(normalized, (preview ? 'Preview · ' : '') + name, unit, digest, references),
    preview,
  );
}

export function cabinetMachining(
  c: Cabinet,
  unit: Unit,
  digest: string,
  workshop?: string,
  options?: DeckDxfOptions,
  preview = false,
) {
  const panels = machiningTargets(c).map((t) => panel(t.design, t.label, unit, t.revision));
  const deck = renderDeckMachiningArticle(c, unit, digest, options);
  if (deck) panels.push(deck);
  if (!panels.length)
    panels.push(
      paragraph(
        'No linked panel or station layout. Measure a controller and attach it in Cabinet before planning cuts.',
      ),
    );
  return page(
    c.label + ' · Controller machining',
    'Cabinet SHA-256 · ' + digest + (workshop ? ' · Workshop ' + workshop : ''),
    unit,
    panels.join(''),
    preview,
  );
}

export function machiningReconciliationSummary(c: Cabinet, unit: Unit): string | null {
  return deckReconciliationSummary(c, unit);
}

export function machiningPacketAssets(c: Cabinet, unit: Unit) {
  return deckPacketAssets(c, unit);
}
