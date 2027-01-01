import type { MeasurementUnits, Point } from '../model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { deckMachiningConflicts } from './machining-deck-checks.mjs';
import {
  reconcileDeckFromPlan,
  reconcileDeckOperations,
  type DeckDxfOptions,
  type OperationReconciliation,
  type ReconciledOperationRow,
} from './machining-deck-dxf.mjs';
import { deckMachiningPlan } from './machining-deck-model.mjs';
import { machiningMeasure } from './machining-model.mjs';
import { facts, paragraph, section, table, type Unit } from './plan-document.mjs';
import { stationChecks } from './station-geometry.mjs';

const DECK_ID = 'deck';
const POCKET_KIND = 'pocket';
const OP_POCKET = 'blind-pocket';
const OP_MOUNT_PAT = 'mount-pattern';

const OP_LABELS: Readonly<Record<string, string>> = {
  'panel-outline': 'Panel outline',
  'deck-outline': 'Deck outline',
  'primary-opening': 'Primary opening',
  'blind-recess': 'Blind recess',
  'through-mount': 'Through mount',
  'through-slot': 'Through slot',
  'blind-mount': 'Blind mount',
  'blind-slot': 'Blind slot',
  [OP_POCKET]: 'Blind pocket',
  [OP_MOUNT_PAT]: 'Mount pattern',
  'control-machining': 'Control machining',
};

const sep = (...items: string[]) => items.filter(Boolean).join(' · ');

function pocketDesc(
  m: (v: number | null) => string,
  pk: { width: number; height: number; radius: number; depth: number },
): string {
  return sep(
    m(pk.width) + ' × ' + m(pk.height),
    pk.radius > 0 ? 'R ' + m(pk.radius) : '',
    'Depth ' + m(pk.depth),
  );
}

function formatDualCoords(centerInches: Point | null, units: MeasurementUnits): string {
  if (!centerInches) return 'Unknown / Unknown';
  const primary = machiningMeasure(units);
  const alt = machiningMeasure(units === 'mm' ? 'in' : 'mm');
  return (
    primary(centerInches[0]) +
    ' / ' +
    primary(centerInches[1]) +
    ' (' +
    alt(centerInches[0]) +
    ' / ' +
    alt(centerInches[1]) +
    ')'
  );
}

function benchRecord(tag: string): string {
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

export function renderReconciliationTable(
  reconciliation: OperationReconciliation,
  caption = 'DXF & print operation reconciliation',
): string {
  const m = machiningMeasure(reconciliation.units);
  const scale = reconciliation.scale;
  return (
    paragraph(
      'CAD origin: ' +
        reconciliation.origin +
        '. Center (X / Y) uses rear-left top view (+Y toward player); CAD X / Y uses front-left (+Y toward rear).',
    ) +
    table(
      caption,
      ['Control ID', 'Operation', 'Center (X / Y)', 'Status', 'DXF target / reason'],
      reconciliation.rows.map((r) => [
        reconciliation.kind === DECK_ID
          ? sep(r.controlId, r.stationLabel + ' [' + r.stationId + ']', r.controlLabel)
          : sep(r.controlId, r.controlLabel),
        sep(
          OP_LABELS[r.operationType] ?? r.operationType,
          r.geometrySummary === '—' ? '' : r.geometrySummary,
        ),
        formatDualCoords(r.centerInches, reconciliation.units),
        r.status === 'exported' ? 'Exported' : 'Withheld',
        r.status === 'exported'
          ? sep(
              r.file ?? '',
              r.layer ?? '',
              'handle ' + (r.handle ?? ''),
              r.centerCad
                ? 'CAD ' + m(r.centerCad[0] / scale) + ' / ' + m(r.centerCad[1] / scale)
                : '',
            )
          : sep(r.reasonCode ?? '', r.detail),
      ]),
    )
  );
}

export function renderDeckMachiningArticle(
  c: Cabinet,
  unit: Unit,
  digest: string,
  options?: DeckDxfOptions,
): string {
  if (c.mount) return '';
  const checked: DeckDxfOptions = options?.conflicts
    ? options
    : { ...options, conflicts: deckMachiningConflicts(c, options) };
  const plan = deckMachiningPlan(c, unit, checked);
  if (!plan) return '';
  const rec = reconcileDeckFromPlan(c, plan, unit);
  const m = machiningMeasure(unit);
  const { target } = plan;
  const tag = c.label + ' · ' + digest.slice(0, 12) + ' · ';
  const withheldByKey = new Map<string, ReconciledOperationRow[]>();
  for (const row of rec.rows) {
    if (row.status !== 'withheld' || row.controlKind === POCKET_KIND) continue;
    const key = row.stationId + ':' + row.controlId;
    const list = withheldByKey.get(key) ?? [];
    list.push(row);
    withheldByKey.set(key, list);
  }
  const counts = { measured: 0, incomplete: 0, conflict: 0, unmeasured: 0 };
  const extraChecks: string[][] = [];
  const packageBlocked = rec.exportBlockedReason !== null;
  const controlRows = plan.controls.map((row) => {
    const list = withheldByKey.get(row.stationId + ':' + row.controlId) ?? [];
    const blocked = list.filter((w) => w.operationType !== OP_MOUNT_PAT);
    const mountNotes = list.filter((w) => w.operationType === OP_MOUNT_PAT);
    const state =
      !packageBlocked && blocked.some((w) => w.reasonCode === 'conflict') ? 'conflict' : row.state;
    counts[state]++;
    if (!packageBlocked && state === 'conflict' && row.state !== 'conflict') {
      const seen = new Set<string>();
      for (const w of blocked) {
        if (seen.has(w.detail)) continue;
        seen.add(w.detail);
        extraChecks.push([sep(row.controlId, row.stationLabel, row.label), w.detail]);
      }
    }
    const scheduled =
      blocked.length === 0 && row.state === 'measured' && row.operations.length
        ? [
            ...row.operations,
            ...mountNotes.map((w) => 'Mount pattern withheld · ' + w.detail),
          ].join('; ')
        : blocked.length
          ? [
              ...new Set(
                blocked.map((w) => 'Withheld (' + (w.reasonCode ?? state) + ') · ' + w.detail),
              ),
            ].join('; ')
          : 'Withheld (' + state + ') · ' + (row.unresolved.join(' ') || 'Unmeasured.');
    return [
      sep(row.controlId, row.stationLabel + ' [' + row.stationId + ']', row.label, row.kindLabel),
      sep(
        state,
        row.hardware ? row.hardware.label : row.provenance === 'manual' ? 'Manual' : 'None',
      ),
      formatDualCoords(row.x !== null && row.u !== null ? [row.x, row.u] : null, unit),
      m(row.visibleDiameter),
      scheduled,
    ];
  });

  const pocketRows = plan.pockets.map((pk) => {
    const match = rec.rows.find((r) => r.controlId === pk.id && r.operationType === OP_POCKET);
    if (
      !packageBlocked &&
      match?.status === 'withheld' &&
      !plan.conflicts.some((cf) => cf.pocketId === pk.id)
    )
      extraChecks.push([sep(pk.id, pk.label), match.detail]);
    return [
      sep(pk.id, pk.label),
      formatDualCoords([pk.x, pk.y], unit),
      pocketDesc(m, pk),
      match?.status === 'exported'
        ? sep('Exported', match.file ?? '', 'handle ' + (match.handle ?? ''))
        : sep('Withheld', match?.detail ?? 'Blocked.'),
    ];
  });

  const layoutChecks = stationChecks(c)
    .filter((sc) => sc.level === 'conflict')
    .map((sc) => ['Layout (visible envelope)', sc.message]);
  const checks: string[][] = [
    ...(rec.exportBlockedReason ? [['Deck DXF', rec.exportBlockedReason]] : []),
    ...plan.warnings.map((w) => ['Deck', w]),
    ...layoutChecks,
    ...plan.conflicts.map((cf) => [
      cf.controlId ?? cf.pocketId ?? 'Deck',
      sep(cf.kind, cf.message),
    ]),
    ...extraChecks,
    ...plan.controls.flatMap((row) =>
      [...row.unresolved, ...row.disclosures].map((note) => [
        sep(row.controlId, row.stationLabel, row.label),
        note,
      ]),
    ),
  ];

  const factRows: [string, string][] = [
    ['Deck revision', digest.slice(0, 12)],
    ['Mode', target.mode],
    ['Width × depth', m(target.width) + ' × ' + m(target.depth)],
    ['Full thickness', m(target.thickness)],
    ['Stations / controls', target.stationCount + ' / ' + target.controlCount],
    [
      'Machining state',
      sep(
        counts.measured + ' measured',
        counts.incomplete + ' incomplete',
        counts.conflict + ' conflict',
        counts.unmeasured + ' unmeasured',
      ),
    ],
    [
      'DXF reconciliation',
      rec.exportedCount + ' exported · ' + rec.withheldCount + ' withheld operations',
    ],
  ];
  if (rec.exportBlockedReason) factRows.push(['DXF export blocked', rec.exportBlockedReason]);

  return (
    '<article>' +
    section('Player deck machining · ' + target.mode) +
    facts(factRows) +
    paragraph(
      'Centers include station rotations. Outside diameters are not bore sizes. Unmeasured, incomplete, conflicting or specialty controls stay withheld until verified.',
    ) +
    table(
      tag + 'Player deck control schedule',
      ['Control ID', 'State · hardware', 'Center (X / Y)', 'Outside Ø', 'Scheduled / withheld'],
      controlRows,
    ) +
    (pocketRows.length
      ? table(
          tag + 'Shared deck pockets',
          ['Pocket ID', 'Center (X / Y)', 'Geometry & depth', 'DXF status'],
          pocketRows,
        )
      : '') +
    '<div class="checks">' +
    renderReconciliationTable(rec, tag + 'DXF & print operation reconciliation') +
    table(tag + 'Check before machining', ['Location', 'Check'], checks) +
    '</div>' +
    benchRecord(tag) +
    '</article>'
  );
}

function summaryLine(rec: OperationReconciliation, unit: Unit): string {
  return (
    '05-machining.html · Player deck reconciliation (' +
    unit +
    '): ' +
    rec.exportedCount +
    ' exported · ' +
    rec.withheldCount +
    ' withheld operations across ' +
    rec.controlCount +
    ' controls.' +
    (rec.exportBlockedReason ? ' Blocked: ' + rec.exportBlockedReason : '')
  );
}

export function deckReconciliationSummary(c: Cabinet, unit: Unit): string | null {
  if (c.mount || !c.players) return null;
  return summaryLine(
    reconcileDeckOperations(c, unit, { conflicts: deckMachiningConflicts(c) }),
    unit,
  );
}

export function deckPacketAssets(
  c: Cabinet,
  unit: Unit,
): { summary: string; files: { name: string; content: string }[] } | null {
  if (c.mount || !c.players) return null;
  const rec = reconcileDeckOperations(c, unit, { conflicts: deckMachiningConflicts(c) });
  return {
    summary: summaryLine(rec, unit),
    files: rec.deckPackage ? rec.deckPackage.files : [],
  };
}
