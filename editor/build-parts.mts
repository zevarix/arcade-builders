import type { ArtProject } from './art-model.mjs';
import { guide, mountedPieces, type Guide, type Piece } from './exploded-model.mjs';
import { stockSchedule } from './construction-stock.mjs';
import { standGeometry } from './display-stand-geometry.mjs';
import { geometry } from './equipment-geometry.mjs';
import { mounting } from './accessory-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { costItems, costRevision } from './cost-items.mjs';
import { costFingerprint, emptyBudget, estimate, type CostLine } from './cost-model.mjs';
import type { PartIdentity, Purchase } from './build-records.mjs';
import { deckAssemblyDetails } from './machining-deck-plan.mjs';

export interface CatalogPart extends PartIdentity {
  mount: string;
  step: string;
  quantity: number;
  reference: boolean;
  note: string;
}
const fingerprint = (data: unknown) => costFingerprint(JSON.stringify(data));

// A standalone controller has no cabinet assembly. Use the same exploded
// projection and picker with the panel datum and actual control centers.
function controller(p: ArtProject, unit: Unit): Guide {
  const { panel, parts: controls } = p.design;
  const { width, depth, thickness } = panel;
  const m = measurements(unit).length;
  const rectangle = (z: number) => [
    { x: 0, y: 0, z },
    { x: width, y: 0, z },
    { x: width, y: depth, z },
    { x: 0, y: depth, z },
  ];
  const outside = [width, depth, thickness].map(m).join(' × ');
  const parts: Piece[] = [
    {
      code: 'C',
      name: 'Controller panel',
      detail: outside,
      direction: [0, 0, -1],
      reference: false,
      faces: [rectangle(0), rectangle(-thickness)],
    },
  ];
  for (const [index, v] of controls.entries()) {
    const circle = Array.from({ length: 24 }, (_, i) => {
      const a = (i * Math.PI) / 12;
      return {
        x: v.x + (Math.cos(a) * v.diameter) / 2,
        y: v.y + (Math.sin(a) * v.diameter) / 2,
        z: 0,
      };
    });
    parts.push({
      code: 'C' + (index + 1),
      name: v.label || v.kind,
      detail: [
        v.kind,
        'Center ' + m(v.x) + ' × ' + m(v.y),
        'Diameter ' + m(v.diameter),
        'Hole ' + m(v.hole),
        v.mounts?.length ? v.mounts.length + ' mounting holes' : '',
        v.hardwareProfileId,
      ]
        .filter(Boolean)
        .join(' · '),
      direction: [0, 0, 1],
      reference: false,
      faces: [circle],
    });
  }
  return {
    unit,
    outside,
    parts,
    service: [],
    servicePlan: [],
    steps: [
      {
        stage: 'controls',
        title: 'Fit the controller',
        action: 'Verify mounting holes, plate and underside clearance.',
        checks: [],
        parts,
      },
    ],
  };
}
export function partIdentity({ part, code, revision, name }: PartIdentity): PartIdentity {
  return { part, code, revision, name };
}

export function catalog(
  p: ArtProject,
  unit: Unit = 'in',
): { drawing: Guide; parts: CatalogPart[] } {
  const c = p.cabinet;
  const make = (u: Unit) => (c ? guide(c, u) : controller(p, u));
  const drawing = make(unit);
  // Use the canonical inch description for revisions regardless of display units.
  const canonical = new Map((unit === 'in' ? drawing : make('in')).parts.map((v) => [v.code, v]));
  const keys = new Map<string, string>();
  const details = new Map<string, string>();
  const revisions = new Map<string, unknown>();
  const m = measurements(unit).length;
  if (c) {
    revisions.set('C', c.source?.sha256);
    stockSchedule(c).forEach((row, i) => keys.set(String(i + 1), 'sheet:' + row.label));
    c.accessories?.forEach((a, i) => {
      keys.set('A' + (i + 1), 'accessory:' + a.id);
      revisions.set('A' + (i + 1), [a.mount, a.diameter, a.fastener]);
      details.set(
        'A' + (i + 1),
        [
          mounting[a.mount],
          a.diameter ? 'Hole ' + m(a.diameter) : '',
          a.fastener ? 'Fastener ' + m(a.fastener) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
    });
    c.review?.doors.forEach((d, i) => keys.set('S' + (i + 1), 'door:' + d.id));
    const deckInfo = deckAssemblyDetails(c, unit);
    if (deckInfo?.deckRevision) revisions.set('P1', deckInfo.deckRevision);
    c.players?.stations
      .flatMap((v) => v.controls)
      .forEach((q, i) => {
        const code = 'P' + (i + 2);
        keys.set(code, 'control:' + q.id);
        const rev = deckInfo?.revisions.get(q.id);
        if (rev !== undefined) revisions.set(code, rev);
        details.set(
          code,
          [
            q.kind,
            'Diameter ' + m(q.diameter),
            'Installed depth ' + m(q.depth),
            deckInfo?.controls.get(q.id),
          ]
            .filter(Boolean)
            .join(' · '),
        );
      });
    if (c.equipment) {
      const counts = new Map<string, number>();
      geometry(c.equipment).parts.forEach((a, i) => {
        const id = 'equipment:' + a.owner + ':' + a.role;
        const n = (counts.get(id) ?? 0) + 1;
        counts.set(id, n);
        keys.set('E' + (i + 1), id + ':' + n);
      });
    }
    const stand = standGeometry(c);
    if (stand.active) {
      const counts = new Map<string, number>();
      const kind = stand.arrangement ?? '';
      stand.parts
        .filter((a) => a.role !== 'space')
        .forEach((a, i) => {
          const code = 'T' + (i + 1);
          const sub =
            a.standRole === 'bracket'
              ? a.label === 'Stand crossbar'
                ? 'crossbar'
                : 'bracket'
              : a.standRole;
          const id = 'stand:' + kind + ':' + sub;
          const n = (counts.get(id) ?? 0) + 1;
          counts.set(id, n);
          keys.set(code, id + ':' + n);
          const standCfg = c.equipment?.display?.stand;
          revisions.set(code, [
            stand.arrangement,
            a.standRole,
            a.structural,
            a.reference,
            a.travelsWithCabinet,
            standCfg?.vesaWidth,
            standCfg?.vesaHeight,
            standCfg?.fasteners,
            a.standRole === 'attachment' ? standCfg?.attachFasteners : '',
          ]);
        });
    }
    if (c.mount) {
      if (c.mount.source.kind === 'arcade-builders-dock')
        revisions.set('D', c.mount.source.receiver);
      for (const { item, solid, code } of mountedPieces(c)) {
        keys.set(code, 'mount:' + fingerprint([item.slot?.id ?? 'single', solid.kind, solid.id]));
        // Each stick keeps its own revision when its neighbor changes.
        revisions.set(code, item.slot?.digest ?? c.mount.digest);
        details.set(code, 'Enclosure ' + item.e.label + ' · ' + solid.kind);
      }
    }
  } else p.design.parts.forEach((v, i) => keys.set('C' + (i + 1), 'control:' + v.id));
  const notes = new Map(p.records?.parts.map((v) => [v.part, v]));
  const parts = drawing.steps.flatMap((step) =>
    step.parts.map((item): CatalogPart => {
      const { code, name, reference } = item;
      const part = (c ? c.id : 'controller') + ':' + (keys.get(code) ?? code);
      const index = Number(code.slice(1)) - 1;
      const extra = c ? revisions.get(code) : index >= 0 ? p.design.parts[index] : p.design.panel;
      const revision = fingerprint([part, name, canonical.get(code)?.detail, item.faces, extra]);
      const note = notes.get(part);
      return {
        code,
        name: name || code,
        part,
        revision,
        step: step.title,
        quantity: 1,
        reference,
        mount: [item.detail, details.get(code)].filter(Boolean).join(' · '),
        note: note?.revision === revision ? note.note : '',
      };
    }),
  );
  return { drawing, parts };
}

export interface PurchaseRow {
  line: CostLine;
  peers: CostLine[];
  needed: number | null;
  order: Purchase['status'] | undefined;
  revision: string;
  supplier: string;
  state: string;
  packs: number;
  missing: number | null;
  stale: boolean;
  budgetStale: boolean;
}

// Budget's first signature identifies the source item, including stock
// thickness or a display model even if no quote was ever saved. Its second
// signature covers the entire build, which may change independently.
function orderItem(line: CostLine) {
  return [
    line.id,
    line.base.split('|', 1)[0],
    line.name,
    line.quantity,
    line.needed,
    line.covered,
    line.print?.material,
    line.unitNeeded,
  ];
}

export function procurement(p: ArtProject) {
  const b = p.budget ?? emptyBudget();
  const scope = p.cabinet ? b.scope : 'controller';
  const report = estimate(b, costItems(p, scope), costRevision(p));
  const saved = new Map(p.records?.purchases.map((v) => [v.id, v]));
  // Budget books a shared spool against the first active item. Track
  // every contributor by group, since their display names may coincide.
  const shared = new Map<string, CostLine[]>();
  for (const line of report.lines) {
    if (!line.sharedWith || line.print?.mode !== 'filament' || line.removed || line.orphan)
      continue;
    const peers = shared.get(line.print.group) ?? [];
    peers.push(line);
    shared.set(line.print.group, peers);
  }
  const rows: PurchaseRow[] = [];
  for (const line of report.lines) {
    if (line.orphan || line.removed || line.sharedWith) continue;
    const current = saved.get(line.id);
    saved.delete(line.id);
    const peers = line.print?.mode === 'filament' ? (shared.get(line.print.group) ?? []) : [];
    // A shared spool has one purchase. Its demand is unknown if any contributor is unweighed.
    const needed = peers.reduce<number | null>(
      (sum, p) => (sum === null || p.needed === null ? null : sum + p.needed),
      line.needed,
    );
    const budgetStale = line.stale || peers.some((row) => row.stale);
    const revision = fingerprint([
      orderItem(line),
      peers.map(orderItem),
      line.pack,
      line.packs,
      line.owned,
      line.vendor,
      b.currency,
    ]);
    const stale = budgetStale || !!(current && current.revision !== revision);
    const packs = current?.packs ?? 0;
    const missing = line.packs === null ? null : Math.max(0, line.packs - (stale ? 0 : packs));
    const state = stale
      ? 'Review'
      : line.packs === 0
        ? 'Covered'
        : line.packs === null
          ? 'Check quantity'
          : current?.status === 'ordered'
            ? 'Ordered'
            : current?.status === 'received'
              ? 'Received'
              : current?.status === 'cancelled'
                ? 'Cancelled'
                : 'Planned';
    const supplier = current?.supplier ?? line.vendor;
    rows.push({
      line,
      peers,
      needed,
      revision,
      supplier,
      state,
      packs,
      order: current?.status,
      missing,
      stale,
      budgetStale,
    });
  }
  rows.sort(
    (a, b) =>
      a.supplier.localeCompare(b.supplier) ||
      a.state.localeCompare(b.state) ||
      a.line.name.localeCompare(b.line.name),
  );
  return {
    rows,
    unmatched: [...saved.values()],
    currency: b.currency,
    scope,
    revision: report.revision,
  };
}

function cell(value: string | number | null) {
  const text = String(value ?? 'Unknown').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ');
  const quote = /^[=+\-@]/.test(text.normalize('NFKC').trimStart()) ? "'" : '';
  return '"' + quote + text.replaceAll('"', '""') + '"';
}
export function missingCsv(p: ArtProject, privateCosts = false) {
  const { rows, currency } = procurement(p);
  const data: (string | number | null)[][] = [
    [
      'Item',
      'Unit',
      'Pack size',
      'Packs still needed',
      'Units still needed',
      'Status',
      'Source',
      ...(privateCosts ? ['Supplier', 'Currency', 'Pack price'] : []),
    ],
  ];
  for (const { line, supplier, missing, state } of rows) {
    if (missing === 0) continue;
    data.push([
      line.name,
      line.unitNeeded,
      line.pack,
      missing,
      missing === null ? null : Number((missing * line.pack).toPrecision(12)),
      missing === null ? 'Check quantity' : privateCosts ? state : 'To source',
      // Derived descriptions identify the player and stock. Custom and
      // kit sources may contain personal vendor information.
      privateCosts || (!line.custom && !line.kit) ? line.source : '',
      ...(privateCosts ? [supplier, currency, line.price] : []),
    ]);
  }
  return '\ufeff' + data.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
