import type { ArtProject } from './art-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { procurement, type CatalogPart, type PurchaseRow } from './build-parts.mjs';
import { mountedPieces } from './exploded-model.mjs';
import { structuralMembers } from './structure-geometry.mjs';
import { linkRecord } from './ready-storage.mjs';
import { workshopRecord, readDeviceRecord } from './ready-presence.mjs';
import { newWorkshop, readWorkshop } from './ready-record.mjs';
import { reviewWorkshop, dimensions } from './ready-review.mjs';
import { layoutSummary } from './blank-layout.mjs';
import { node, button } from './legend-elements.mjs';
import { deckAssemblyDetails, deckRowIndex } from './machining-deck-plan.mjs';

export interface Row {
  group: string;
  id: string;
  name: string;
  code: string;
  status: string;
  detail: string;
}
const join = (...items: (string | undefined)[]) => items.filter(Boolean).join(' · ');

// A read-only list must distinguish blocked storage from an absent job. A
// restored project still takes precedence over anything on this device.
async function linkSnapshot(c: Cabinet, digest: string) {
  const raw = workshopRecord(digest, readDeviceRecord);
  return raw === null ? undefined : linkRecord(c, readWorkshop(raw, c, digest));
}

export async function assemblyStock(
  project: ArtProject,
  c: Cabinet,
  digest: string,
  unit: Unit,
  parts: readonly CatalogPart[],
) {
  // Never fall back to an example order when a matching private record is unreadable.
  const workshop = await linkSnapshot(c, digest).catch(() => null);
  if (workshop === null) return null;
  const w = workshop?.record ?? newWorkshop(c, digest);
  const { layout, labels, rows, gates, fabrication, issues, manifest, purchase } = reviewWorkshop(
    c,
    w,
    unit,
    workshop?.revision,
  );
  const frame = structuralMembers(c);
  const deckInfo = deckAssemblyDetails(c, unit);
  const codes = new Set(parts.map((p) => p.code));
  const valid = (code: string) => (codes.has(code) ? code : '');
  const deckIdx = deckRowIndex(rows, c);
  const list: Row[] = labels.map((label, i) => {
    const part = w.parts[i],
      sheet = layout.sheets.findIndex((s) => s.parts.some((p) => p.index === i + 1));
    const panel = i < rows.length;
    const deckRow = panel && i === deckIdx;
    return {
      group: panel ? 'Cabinet' : 'Framing',
      id: label.id,
      name: label.name,
      code: valid(
        panel
          ? rows[i]?.outline === 'top'
            ? codes.has('GT')
              ? 'GT'
              : 'P1'
            : rows[i]?.outline === 'box'
              ? 'GB'
              : String(i + 1)
          : (frame[i - rows.length]?.code ?? ''),
      ),
      status: join(
        sheet >= 0 ? 'Sheet ' + (sheet + 1) : undefined,
        label.status,
        part?.basis,
        w.pieces[i]?.recheck ? 'Recheck' : undefined,
        deckRow && !label.status.includes('deck machining') ? deckInfo?.stockStatus : undefined,
      ),
      detail: join(
        dimensions(label, unit),
        part?.material,
        part?.source,
        deckRow ? deckInfo?.deckNote : undefined,
      ),
    };
  });
  const mount = c.mount?.source;
  if (mount?.kind === 'arcade-builders-dock') {
    const solids = mountedPieces(c);
    for (const r of fabrication.rows) {
      const match = /^C(\d+)-(.+)$/.exec(r.id);
      const slot = match ? mount.slots[Number(match[1]) - 1] : undefined;
      const code = match
        ? (solids.find(
            (s) => s.slotId === slot?.id && s.solid.kind === (match[2] === 'T' ? 'panel' : 'case'),
          )?.code ?? '')
        : 'D';
      const size =
        r.width && r.span
          ? [r.width, r.span, r.thickness].map(measurements(unit).length).join(' × ')
          : match
            ? 'Cut withheld'
            : 'Check supply method';
      list.push({
        group: match ? 'Controllers' : 'Receiver',
        id: r.id,
        name: r.label,
        code: valid(code),
        status: join(r.mark, r.count === 2 ? 'Pair' : undefined, ...r.holds),
        detail: join(size, r.stock.material, r.stock.source, r.note),
      });
    }
  }
  const purchases = procurement(workshop ? { ...project, workshop } : project);
  return {
    list,
    purchases,
    // Read the canonical part IDs before Budget adds a workshop revision prefix.
    sharedStock: new Map(
      purchase
        .filter((r) => /^shop:(sheet|linear):/.test(r.id))
        .map((r) => [r.id, r.source.split(', ')]),
    ),
    excluded: new Set(layout.excluded.map((row) => row.name)),
    fittings: manifest.fittings,
    screws: w.joints.screws,
    revision: workshop?.revision,
    layout: layoutSummary(layout),
    gates,
    issues,
  };
}

export type AssemblyStock = Awaited<ReturnType<typeof assemblyStock>>;
export function purchaseStatus({ line, state, missing }: PurchaseRow) {
  return join(
    state,
    (line.needed === null ? 'Unknown' : Number(line.needed.toPrecision(6))) + ' ' + line.unitNeeded,
    missing === null ? 'Check pack count' : missing + ' packs still needed',
    line.coverageIssue ? 'Check kit coverage' : undefined,
  );
}
export function stockView(
  stock: AssemblyStock,
  root: HTMLElement,
  selected: string,
  locate: (code: string) => void,
  orderId?: string,
) {
  root.replaceChildren(node('h2', '', 'Stock & bill of materials'));
  if (!stock) {
    root.append(
      node(
        'p',
        '',
        'Could not read the matching workshop. Check the saved record in Workshop Ready before using quantities.',
      ),
    );
    return;
  }
  const { revision, layout, gates, issues, purchases } = stock;
  const info = revision
    ? 'Workshop ' + revision.slice(0, 12)
    : 'Example layout · no workshop saved for this cabinet revision';
  const review = node('details');
  review.append(
    node('summary', '', 'Workshop checks · ' + gates.materials + ' · ' + gates.construction),
  );
  const checks = node('ul');
  for (const line of [...gates.missing, ...issues]) checks.append(node('li', '', line));
  review.append(checks);
  const tools = node('div', 'stock-tools'),
    search = node('input'),
    filter = node('select'),
    count = node('span');
  count.setAttribute('role', 'status');
  search.type = 'search';
  search.placeholder = 'Find a part or ID';
  search.setAttribute('aria-label', 'Search stock and bill of materials');
  filter.setAttribute('aria-label', 'Stock category');
  const bill = 'Bill of materials';
  for (const name of ['All stock', ...new Set(stock.list.map((r) => r.group)), bill])
    filter.add(new Option(name, name));
  const list = node('ul', 'stock-list');
  const orders = purchases.rows.map((row): Row => ({
    group: bill,
    id: row.line.id,
    name: row.line.name,
    code: '',
    status: purchaseStatus(row),
    detail: join(row.line.source, row.line.hint),
  }));
  const note = node('p', 'assembly-note');
  const sorted = stock.list
    .slice()
    .sort((a, b) => Number(b.code === selected) - Number(a.code === selected));
  function draw() {
    const order = filter.value === bill;
    const query = search.value.trim().toLowerCase();
    const rows = (order ? orders : sorted).filter(
      (r) =>
        (filter.selectedIndex === 0 || r.group === filter.value) &&
        join(r.id, r.code, r.name, r.status, r.detail).toLowerCase().includes(query),
    );
    count.textContent = rows.length + ' rows';
    note.textContent = order
      ? 'Budget scope · ' +
        purchases.scope +
        ' · ' +
        purchases.unmatched.length +
        ' unmatched purchase records. Check quantities, holds and current quotes in Budget before ordering.'
      : 'Dock pieces are separate from the sheet layout. Confirm material, clearances and joints in Workshop Ready before cutting.';
    list.replaceChildren(
      ...rows.map((r) => {
        const li = node('li');
        li.dataset['stockId'] = r.id;
        if (r.code && r.code === selected) li.dataset['selected'] = '';
        li.append(
          node('strong', '', join(order ? undefined : r.id, r.name)),
          node('div', '', r.status),
          node('span', '', r.detail),
        );
        if (r.code) li.append(button('Inspect part ' + r.code, () => locate(r.code)));
        else if (!order) li.append(node('span', '', 'No placed part'));
        return li;
      }),
    );
  }
  search.oninput = draw;
  const toggle = button('Show bill of materials', () => {
    filter.selectedIndex = filter.value === bill ? 0 : filter.options.length - 1;
    search.value = '';
    sync();
  });
  const sync = () => {
    toggle.textContent = filter.value === bill ? 'Show stock' : 'Show bill of materials';
    draw();
  };
  filter.onchange = sync;

  tools.append(filter, search, toggle, count);
  root.append(node('p', '', info), node('strong', '', layout), review, tools, note, list);
  if (orderId) {
    filter.value = bill;
    search.value = orderId;
  }
  sync();
}
