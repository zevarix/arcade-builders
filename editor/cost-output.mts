import {
  categoryLabel,
  knownAmount,
  knownSubtotal,
  money,
  type Budget,
  type CostLine,
  type Estimate,
} from './cost-model.mjs';
import { escapeText, facts, paragraph, section, table } from './plan-document.mjs';

function active(result: Estimate) {
  return result.lines.filter((line) => !line.removed && !line.orphan);
}

function status(line: CostLine, includePrivate: boolean) {
  const warnings: string[] = [];
  if (line.kit) warnings.push('Kit · ' + line.kit);
  if (line.covered) warnings.push(String(line.covered) + (line.kit ? ' in bundle' : ' from kit'));
  if (line.coverageIssue) warnings.push('Check match');
  if (line.overflow) warnings.push('Amount too large');
  if (line.stale) warnings.push('Review after design change');
  if (line.quantity === null) warnings.push('Unknown quantity');
  if (line.print?.mode === 'filament') {
    if (line.print.grams === null) warnings.push('Unknown weight');
    if (line.sharedWith) warnings.push('Stock and purchases under ' + line.sharedWith);
    else if (line.print.group) warnings.push('Stock and purchases for the group');
  }
  if (includePrivate && line.price === null && line.value === null) warnings.push('Unknown price');
  return warnings.join(' · ');
}

// Keep each item on one physical row. Quoting alone does not stop spreadsheets
// from evaluating a cell. Check its normalized prefix, including full-width signs.
type Cell = string | number | null;
function csvCell(value: Cell) {
  const text = String(value ?? 'Unknown').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ');
  const prefix = /^[=+\-@]/.test(text.normalize('NFKC').trimStart()) ? "'" : '';
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}

function csvItem(line: CostLine, includePrivate: boolean): Record<string, Cell> {
  const print = line.print;
  const spool = print?.mode === 'filament' ? print : null;
  const row: Record<string, Cell> = {
    Category: categoryLabel(line.category),
    Item: line.name,
    Quantity: line.quantity,
    Unit: line.unit,
    'Waste %': line.waste,
    Needed: line.needed,
    'Stock unit': line.unitNeeded,
    'On hand': line.sharedWith ? '' : line.owned,
    'Pack size': line.pack,
    'Packs to buy': line.sharedWith ? '' : line.packs,
    'Buy units': line.sharedWith ? '' : line.buy,
    'Print method': print?.mode ?? '',
    Material: print?.material ?? '',
    Grams: spool ? spool.grams : '',
    'Weight basis': spool?.basis ?? '',
    'Supports included': spool ? (spool.included ? 'Yes' : 'No') : '',
    'Extra supports g': spool && !spool.included ? spool.supports : '',
    Status: status(line, includePrivate),
  };
  if (!includePrivate) return row;
  return {
    ...row,
    'Pack price': line.price,
    Value: line.value,
    Purchase: line.sharedWith ? '' : line.cash,
    Vendor: line.vendor,
    URL: line.url,
    Date: line.date,
    Notes: line.notes,
    Source: line.source,
    Detail: line.hint,
    'Print source': spool?.source ?? '',
    'Spool group': spool?.group ?? '',
  };
}

export function costCsv(budget: Budget, result: Estimate, includePrivate = false) {
  const common = { Revision: result.revision, Scope: budget.scope };
  const rows: Record<string, Cell>[] = active(result).map((line) => ({
    Record: 'Item',
    ...common,
    ...csvItem(line, includePrivate),
  }));
  // Dedicated total columns make the item columns summable without double counting.
  const last: Record<string, Cell> = { Record: 'Summary', ...common, Items: rows.length };
  if (includePrivate) {
    Object.assign(last, {
      Status: result.incomplete ? 'Incomplete · known amounts only' : 'Complete',
      Currency: result.currency,
      'Build value': knownSubtotal(result, result.value, 'value'),
      Purchases: knownSubtotal(result, result.cash),
      'Tax %': budget.tax,
      Tax: knownSubtotal(result, result.tax),
      Shipping: result.shipping,
      'Contingency %': budget.contingency,
      Contingency: knownSubtotal(result, result.contingency),
      'Cash required': knownSubtotal(result, result.total),
    });
  }
  rows.push(last);
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const body = rows.map((row) => columns.map((key) => (row[key] === undefined ? '' : row[key])));
  return (
    '\ufeff' + [columns, ...body].map((cells) => cells.map(csvCell).join(',')).join('\r\n') + '\r\n'
  );
}

function amount(value: number | null, unit: string) {
  return (value === null ? 'Unknown' : String(value)) + ' ' + unit;
}

function printBasis(line: CostLine) {
  const print = line.print;
  if (!print) return '';
  if (print.mode === 'quote') return ['Outsourced', print.material].filter(Boolean).join(' · ');
  const support = print.included
    ? 'supports included'
    : amount(print.supports, 'g') + ' extra supports';
  return [print.material, amount(print.grams, 'g') + ' per ' + print.basis, support]
    .filter(Boolean)
    .join(' · ');
}

function shopping(line: CostLine) {
  if (line.sharedWith) return 'With ' + line.sharedWith;
  const unit = line.unitNeeded;
  const pack = line.print?.mode === 'filament' ? 'spool' : 'pack';
  const purchase = amount(line.buy, unit);
  if (line.pack === 1 || line.packs === null || !line.packs) return purchase;
  return (
    purchase +
    ' · ' +
    amount(line.packs, pack + (line.packs === 1 ? '' : 's')) +
    ' of ' +
    amount(line.pack, unit)
  );
}

function quantityTable(lines: CostLine[], includePrivate: boolean) {
  return table(
    'Materials and purchases',
    ['Item', 'Required', 'On hand', 'Buy'],
    lines.map((line) => {
      const original =
        line.print?.mode === 'filament' || line.waste ? amount(line.quantity, line.unit) : '';
      const detail = [line.name, status(line, includePrivate)].filter(Boolean).join(' · ');
      const need = [
        original,
        printBasis(line),
        line.waste ? line.waste + '% waste' : '',
        amount(line.needed, line.unitNeeded),
      ]
        .filter(Boolean)
        .join(' · ');
      return [
        detail,
        need,
        line.sharedWith ? 'Shared' : amount(line.owned, line.unitNeeded),
        shopping(line),
      ];
    }),
  );
}

function quoteTable(lines: CostLine[], currency: string) {
  const price = (n: number | null) => (n === null ? 'Unknown' : money(n, currency));
  return (
    table(
      'Costs in ' + currency,
      ['Item', 'Pack price', 'Value', 'Purchase'],
      lines.map((line) => [
        line.name,
        price(line.price) + ' per ' + amount(line.pack, line.unitNeeded),
        price(line.value),
        line.sharedWith ? 'With ' + line.sharedWith : price(line.cash),
      ]),
    ) +
    table(
      'Sources and notes',
      ['Item', 'Basis', 'Quote and notes'],
      lines.map((line) => [
        line.name,
        [line.source, line.hint, line.print?.mode === 'filament' ? line.print.source : '']
          .filter(Boolean)
          .join(' · '),
        [line.vendor, line.date, line.url, line.notes].filter(Boolean).join(' · '),
      ]),
    )
  );
}

function summary(budget: Budget, result: Estimate) {
  const price = (value: number) => money(value, result.currency);
  return (
    (result.incomplete
      ? '<aside>Incomplete estimate. Totals include known amounts only. Check missing inputs and changed quantities before buying.</aside>'
      : '') +
    facts([
      ['Full build value', knownAmount(result, result.value, 'value')],
      ['Purchases', knownAmount(result, result.cash)],
      ['Tax at ' + budget.tax + '%', knownAmount(result, result.tax)],
      ['Shipping', price(result.shipping)],
      ['Contingency at ' + budget.contingency + '%', knownAmount(result, result.contingency)],
      ['Cash required', knownAmount(result, result.total)],
    ]) +
    paragraph(
      'Value covers materials consumed. Purchases use whole packs after subtracting usable stock. Tax applies to purchases. Contingency applies to purchases, tax and shipping together.',
    ) +
    table(
      'Category totals in ' + result.currency,
      ['Category', 'Value', 'Purchases'],
      result.categories.map((group) => [
        categoryLabel(group.category) + (group.incomplete ? ' · Incomplete' : ''),
        knownAmount(result, group.value, 'value', group.category),
        knownAmount(result, group.cash, 'cash', group.category),
      ]),
    )
  );
}

const style = `
*{box-sizing:border-box}
body{max-width:62rem;margin:0 auto;padding:clamp(12px,3vw,32px);font:15px/1.45 system-ui,sans-serif;font-variant-numeric:tabular-nums;color:#172b39;background:white;overflow-wrap:anywhere}
header{border-top:5px solid #006659;padding-top:12px}
header strong{font-size:.82rem;letter-spacing:.09em;text-transform:uppercase;color:#005d52}
h1{margin:.4rem 0;font-size:clamp(1.5rem,4vw,2rem)}
h2{border-bottom:2px solid #426271;font-size:1.2rem;margin:1.4rem 0 .45rem}
p{margin:.5rem 0}
aside{border-left:4px solid #99560b;padding:.5rem .8rem;margin:.8rem 0}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:.4rem 1rem}
dl div{border-top:1px solid #bbcad0;padding:.4rem 0;min-width:0}
dt,caption{color:#264f5a;font-weight:650}
dd{font-size:1.1em;margin:0}
table{width:100%;border-collapse:collapse;table-layout:fixed;margin:.9rem 0;font-size:.92rem}
caption{text-align:left;padding-bottom:.3rem}
th,td{text-align:left;vertical-align:top;padding:.4rem;border-bottom:1px solid #bbcad0}
thead th{border-top:1px solid #426271;background:#e8f1f3}
tr>:first-child{width:31%}
@media screen and (max-width:520px){th,td{padding:.28rem .16rem}table{font-size:.82rem}}
@media print{
 @page{margin:14mm}
 body{padding:0;font-size:10pt;color:black}
 table{font-size:9pt}
 header,h2,caption,thead{break-after:avoid}
 tr,dl div,aside{break-inside:avoid}
}
`;

export function costHtml(budget: Budget, result: Estimate, includePrivate = false) {
  const lines = active(result);
  const title = includePrivate ? 'Build budget' : 'Bill of materials';
  const intro = includePrivate
    ? summary(budget, result)
    : paragraph('Quantities only. Prices, suppliers, sources and notes have been omitted.');
  const sections = [...new Set(lines.map((line) => line.category))].map((category) => {
    const items = lines.filter((line) => line.category === category);
    return (
      section(categoryLabel(category)) +
      quantityTable(items, includePrivate) +
      (includePrivate ? quoteTable(items, result.currency) : '')
    );
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title} · ${escapeText(result.revision)}</title><style>${style}</style></head>
<body><main><header><strong>Arcade Builders · ${escapeText(budget.scope)}</strong>
<h1>${title}</h1>${paragraph('Design revision ' + result.revision)}</header>
${intro}${paragraph('Area estimates depend on part layout and stock size. Verify sheet counts before ordering.')}
${sections.join('') || paragraph('No active items in this build.')}</main></body></html>`;
}
