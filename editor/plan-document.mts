import type { Bounds3, Point3 } from './enclosure-geometry.mjs';

export type Unit = 'mm' | 'in';

// Imported names are text. Only fixed markup and numeric geometry go into attributes.
export function escapeText(text: string) {
  return text
    .replace(/[\p{Cc}\ud800-\udfff\ufffe\uffff]/gu, '\ufffd')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
export function measurements(unit: Unit) {
  const scale = unit === 'mm' ? 25.4 : 1;
  function value(n: number | null, area = false) {
    if (n === null) return 'Unknown';
    const x = n * (area ? scale ** 2 : scale);
    return Number(x.toPrecision(10)) + ' ' + unit + (area ? '²' : '');
  }
  const length = (n: number | null) => value(n);
  const point = (p: Point3) => [p.x, p.y, p.z].map(length).join(' / ');
  const box = (b: Bounds3 | null) => (b ? point(b.min) + ' → ' + point(b.max) : 'Unknown');
  return { length, point, box, area: (n: number | null) => value(n, true) };
}
export type Measures = ReturnType<typeof measurements>;
export function facts(items: [string, string][]) {
  return (
    '<dl>' +
    items
      .map(
        ([key, value]) =>
          '<div><dt>' + escapeText(key) + '</dt><dd>' + escapeText(value) + '</dd></div>',
      )
      .join('') +
    '</dl>'
  );
}
export function table(caption: string, columns: string[], rows: string[][]) {
  if (!rows.length) return '';
  return (
    '<table><caption>' +
    escapeText(caption) +
    '</caption><thead><tr>' +
    columns.map((c) => '<th scope="col">' + escapeText(c) + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        (row) =>
          '<tr>' +
          row
            .map((cell, i) =>
              i === 0
                ? '<th scope="row">' + escapeText(cell) + '</th>'
                : '<td>' + escapeText(cell) + '</td>',
            )
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table>'
  );
}
export const paragraph = (s: string) => '<p>' + escapeText(s) + '</p>';
export const section = (title: string) => '<h2>' + escapeText(title) + '</h2>';
export function outcome(s: string) {
  if (s === 'meets-modeled-condition' || s === 'meets') return 'Meets entered limits';
  return (s.charAt(0).toUpperCase() + s.slice(1)).replaceAll('-', ' ');
}

const style = `
*{box-sizing:border-box}
body{max-width:60rem;margin:0 auto;padding:clamp(12px,3vw,34px);font:15px/1.46 system-ui,sans-serif;font-variant-numeric:tabular-nums;color:#172b39;background:#fff;overflow-wrap:anywhere}
header{border-top:5px solid #006659;padding-top:12px}
header strong{font-size:.83rem;letter-spacing:.09em;text-transform:uppercase;color:#005d52}
h1{font-size:clamp(1.5rem,4vw,2.2rem);line-height:1.1;margin:.5rem 0}
h2{font-size:1.16rem;border-bottom:2px solid #426271;margin:1.4rem 0 .45rem;padding-bottom:.25rem}
p{margin:.5rem 0}
aside{padding:.65rem .85rem;background:#fff5dc;border-left:4px solid #99560b;color:#54350c;margin:.8rem 0}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:.4rem 1rem;margin:.7rem 0}
dl div{border-top:1px solid #bbcad0;padding:.4rem 0;min-width:0}
dt,figcaption{color:#264f5a;font-size:.84rem;font-weight:650}
dd{margin:.2rem 0 0}
table{width:100%;border-collapse:collapse;table-layout:fixed;margin:.9rem 0;font-size:.9rem}
caption{text-align:left;font-weight:700;color:#264f5a;padding-bottom:.3rem}
th,td{text-align:left;padding:.4rem;vertical-align:top;border-bottom:1px solid #bbcad0}
thead th{background:#e8f1f3;border-top:1px solid #426271}
.views{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.65rem}
figure{margin:0;padding:.6rem;border:1px solid #bbcad0;border-radius:5px}
svg{display:block;width:100%;height:clamp(8rem,22vw,15rem)}
polygon{stroke:#263f51;stroke-width:1.5;fill:none;vector-effect:non-scaling-stroke}
[data-shape=slab],[data-shape=slot]{stroke:#006659;fill:#008571;fill-opacity:.1}
[data-shape=face],[data-shape=path]{stroke:#904312;stroke-dasharray:6 3}
[data-shape=interior]{stroke-dasharray:2 3}
[data-shape=obstacle]{fill:#263f51;fill-opacity:.55}
circle{fill:#122b43}
footer{margin-top:1rem;font-size:.8rem;color:#264f5a;border-top:1px solid;padding-top:.5rem}
.sheet td{height:3.2rem}
@media screen and (max-width:520px){.views{grid-template-columns:1fr}th,td{padding:.3rem .18rem}table{font-size:.83rem}}
@media print{
 @page{margin:14mm}
 body{margin:0;padding:0;font-size:10pt}
 table{font-size:9pt}
 header,h1,h2,caption,thead,figcaption{break-after:avoid}
 dl div,figure,tr,aside{break-inside:avoid}
 .views{display:block}
 figure{display:inline-block;width:48%;vertical-align:top;margin:0 1% 1% 0}
 svg{height:36mm}
 .sheet{break-before:page}
 .sheet td{height:13mm}
}
`;
function worksheet(dock: boolean, fixed: boolean, revision: string) {
  const checks = [
    'Record date, inspector, actual units, instruments, revision and prototype ID.',
    'Measure finished stock, layer stack and full envelope including feet, trim and fasteners.',
    fixed
      ? 'Check cabinet rails, bearing faces and stability with the deck installed.'
      : 'Check hard supports, pads, location and stability under play.',
    'Check positive lid closure, retention and release separately.',
    'Observe full opening, intermediate clearances, hold-open support and pinch points.',
    'Check access to controls, fasteners, plugs and tools with the case installed.',
    'Record cable slack, bend, strain relief and reconnection through the full motion.',
  ];
  if (dock)
    checks.push(
      'Measure shelf, locators, gaps and each dock latch independently of its lid.',
      'Insert and withdraw each stick with its neighbor seated. Record obstructions and cable state.',
      'Check retention, release, loaded stability and repeatable seating for each position.',
    );
  return (
    '<section class="sheet">' +
    section('Physical inspection') +
    paragraph(
      'Blank record · ' +
        revision +
        ' · Complete separately for each actual build. Record measured values, expected limits, result, evidence and corrections. Mark untested items and explain exclusions.',
    ) +
    table(
      'Prototype record',
      ['Inspection', 'Measurement / evidence', 'Result / follow-up'],
      checks.map((s) => [s, '', '']),
    ) +
    '</section>'
  );
}
export function documentHtml(
  kind: 'enclosure' | 'dock' | 'cabinet',
  label: string,
  digest: string,
  unit: Unit,
  content: string,
  fixed = false,
  referenceStyle = '',
) {
  const title =
    kind === 'cabinet'
      ? referenceStyle
        ? 'Cabinet'
        : 'Cabinet parts'
      : kind === 'dock'
        ? 'Dock'
        : 'Enclosure';
  const tag = title + ' plan · ' + digest.slice(0, 12);
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>' +
    escapeText(label) +
    ' · ' +
    tag +
    '</title><style>' +
    style +
    referenceStyle +
    '</style></head><body><main><header><strong>Arcade Builders · ' +
    tag +
    '</strong><h1>' +
    escapeText(label) +
    '</h1></header>' +
    '<aside><b>Inspection only.</b> Verify on a physical prototype. The drawings are scaled to the page. Do not use as drilling or cutting templates. No fit, strength or stability qualification.</aside>' +
    paragraph(
      'Dimensions in ' +
        unit +
        '. X runs right, Y toward the player and Z up. Bounds give minimum → maximum X / Y / Z. Comparisons use unrounded measurements. Blank inputs stay unknown.',
    ) +
    content +
    section('Revision') +
    paragraph(
      'SHA-256 of normalized ' +
        kind +
        ' JSON in inches, excluding the final newline. Reopen the matching JSON in the planner to edit the measurements.',
    ) +
    '<p><code>' +
    digest +
    '</code></p>' +
    (kind === 'cabinet' ? '' : worksheet(kind === 'dock', fixed, tag)) +
    '</main><footer>Arcade Builders · ' +
    tag +
    ' · Inspection copy</footer></body></html>'
  );
}
