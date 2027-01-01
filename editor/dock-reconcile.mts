import type { ArtProject } from './art-model.mjs';
import { costItems } from './cost-items.mjs';
import type { CostItem } from './cost-model.mjs';
import {
  activeConfiguration,
  dockConfigurations,
  selectConfiguration,
} from './dock-config-model.mjs';
import { sourceOf, type Dock, type DockConfiguration } from './dock-model.mjs';
import { previewConfigurationSwap, type SwapPreview } from './dock-swap-checks.mjs';
import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';
import { escapeText, measurements, paragraph, type Unit } from './plan-document.mjs';

export interface ReconciledPurchaseItem {
  id: string;
  name: string;
  category: CostItem['category'];
  unit: string;
  quantity: number | null;
  ownership: 'shared-cabinet' | 'shared-across-configs' | 'configuration-only';
  configurations: string[];
  source: string;
}

export interface ConfigurationPurchaseBreakdown {
  configId: string;
  label: string;
  kind: DockConfiguration['kind'];
  slotCount: number;
  uniqueItems: ReconciledPurchaseItem[];
  reusedItems: ReconciledPurchaseItem[];
}

export interface ModularPurchaseReconciliation {
  sharedOnce: ReconciledPurchaseItem[];
  reusedAcrossConfigs: ReconciledPurchaseItem[];
  perConfiguration: ConfigurationPurchaseBreakdown[];
  combinedItems: ReconciledPurchaseItem[];
  sharedCount: number;
  reusedCount: number;
  uniqueTotalCount: number;
}

function isCabinetSharedItem(item: CostItem, cabinet: NonNullable<ArtProject['cabinet']>): boolean {
  if (item.id.includes(':controller-')) return false;
  if (item.id.startsWith('electronics:device:')) {
    const devId = item.id.slice('electronics:device:'.length);
    const dev = cabinet.electronics?.devices.find((d) => d.id === devId);
    if (dev && (dev.part.startsWith('panel:dock:') || dev.part.startsWith('encoder:')))
      return false;
  }
  if (item.id.startsWith('electronics:lead:')) {
    const leadId = item.id.slice('electronics:lead:'.length);
    const lead = cabinet.electronics?.leads.find((l) => l.id === leadId);
    const devs = cabinet.electronics?.devices ?? [];
    if (
      lead &&
      [lead.from, lead.to].some((id) => {
        const d = devs.find((x) => x.id === id);
        return d && (d.part.startsWith('panel:dock:') || d.part.startsWith('encoder:'));
      })
    )
      return false;
  }
  return (
    item.id === 'dock:receiver' ||
    item.id.startsWith('stock:') ||
    item.id.startsWith('trim:') ||
    item.id.startsWith('finish:') ||
    item.id.startsWith('hardware:') ||
    item.id.startsWith('fasteners:') ||
    item.id.startsWith('display:') ||
    item.id.startsWith('stand:') ||
    item.id.startsWith('accessory:') ||
    item.id.startsWith('electronics:device:') ||
    item.id.startsWith('electronics:lead:')
  );
}

function isPhysicalModuleAggregate(item: CostItem): boolean {
  return (
    item.id.startsWith('control:') ||
    item.id === 'wiring:wire' ||
    item.id === 'wiring:ends' ||
    item.id === 'wiring:plugs' ||
    item.id === 'art:media'
  );
}

/**
 * Reconcile purchases across all saved dock configurations on one cabinet:
 * - Cabinet shell, receiver, display, stand, fasteners, accessories & host equipment
 *   are counted EXACTLY ONCE regardless of how many play configurations are saved.
 * - Parts with identical physical identity shared across two or more configurations
 *   (e.g. a reused encoder board or shared slot) are flagged as reused once rather
 *   than double-counted.
 * - Configuration-specific controller enclosures, stock/trim/finish, installed controls,
 *   harnesses, plugs, and prints are attributed strictly to their owning configuration
 *   without under-counting separate physical builds via Math.max.
 */
export async function reconcileModularPurchases(
  project: ArtProject,
): Promise<ModularPurchaseReconciliation> {
  const cabinet = project.cabinet;
  const mount = cabinet?.mount;
  if (!cabinet || mount?.source.kind !== 'arcade-builders-dock')
    throw Error('Purchase reconciliation requires a docked cabinet.');
  const dock: Dock = mount.source;
  const configs = dockConfigurations(dock);

  const sharedOnceMap = new Map<string, ReconciledPurchaseItem>();
  const moduleItemMap = new Map<
    string,
    { item: CostItem; configLabels: Set<string>; configIds: Set<string> }
  >();
  const configUniqueLists = new Map<string, ReconciledPurchaseItem[]>();
  for (const cfg of configs) configUniqueLists.set(cfg.id, []);

  for (const cfg of configs) {
    const cfgDock = await selectConfiguration(dock, cfg.id);
    const cfgDigest = await enclosureDigest(canonicalJson(cfgDock));
    const cfgProject: ArtProject = {
      ...project,
      cabinet: {
        ...cabinet,
        mount: {
          ...mount,
          source: cfgDock,
          digest: cfgDigest,
          slots: Array.from(
            { length: cfgDock.slots.length },
            (_, i) =>
              mount.slots[i] ?? {
                service: 'unknown' as const,
                lift: 'source' as const,
                distance: null,
              },
          ),
        },
      },
    };
    const items = costItems(cfgProject, 'combined');

    for (const item of items) {
      if (isCabinetSharedItem(item, cabinet)) {
        const existing = sharedOnceMap.get(item.id);
        if (!existing) {
          sharedOnceMap.set(item.id, {
            id: item.id,
            name: item.name,
            category: item.category,
            unit: item.unit,
            quantity: item.quantity,
            ownership: 'shared-cabinet',
            configurations: configs.map((c) => c.label),
            source:
              item.id === 'dock:receiver'
                ? 'Cabinet · shared once across ' + configs.length + ' configurations'
                : item.source,
          });
        }
        continue;
      }
      if (isPhysicalModuleAggregate(item)) {
        // Physical parts installed in separate configuration enclosures cannot be
        // collapsed with Math.max; attribute them per configuration.
        configUniqueLists.get(cfg.id)?.push({
          id: cfg.id + ':' + item.id,
          name: item.name,
          category: item.category,
          unit: item.unit,
          quantity: item.quantity,
          ownership: 'configuration-only',
          configurations: [cfg.label],
          source: cfg.label + ' · ' + item.source,
        });
        continue;
      }
      const entry = moduleItemMap.get(item.id);
      if (entry) {
        entry.configLabels.add(cfg.label);
        entry.configIds.add(cfg.id);
        if (
          item.quantity !== null &&
          (entry.item.quantity === null || item.quantity > entry.item.quantity)
        ) {
          entry.item = { ...entry.item, quantity: item.quantity };
        }
      } else {
        moduleItemMap.set(item.id, {
          item,
          configLabels: new Set([cfg.label]),
          configIds: new Set([cfg.id]),
        });
      }
    }
  }

  const sharedOnce = [...sharedOnceMap.values()];
  const reusedAcrossConfigs: ReconciledPurchaseItem[] = [];
  const reusedByConfig = new Map<string, ReconciledPurchaseItem[]>();
  for (const cfg of configs) reusedByConfig.set(cfg.id, []);

  for (const { item, configLabels, configIds } of moduleItemMap.values()) {
    const isReused = configIds.size > 1;
    const row: ReconciledPurchaseItem = {
      id: item.id,
      name: item.name,
      category: item.category,
      unit: item.unit,
      quantity: item.quantity,
      ownership: isReused ? 'shared-across-configs' : 'configuration-only',
      configurations: [...configLabels],
      source: item.source,
    };
    if (isReused) {
      reusedAcrossConfigs.push(row);
      for (const cfgId of configIds) reusedByConfig.get(cfgId)?.push(row);
    } else {
      const onlyCfg = [...configIds][0];
      if (onlyCfg) configUniqueLists.get(onlyCfg)?.push(row);
    }
  }

  const perConfiguration: ConfigurationPurchaseBreakdown[] = configs.map((cfg) => ({
    configId: cfg.id,
    label: cfg.label,
    kind: cfg.kind,
    slotCount: cfg.slots.length,
    uniqueItems: configUniqueLists.get(cfg.id) ?? [],
    reusedItems: reusedByConfig.get(cfg.id) ?? [],
  }));

  const combinedItems: ReconciledPurchaseItem[] = [
    ...sharedOnce,
    ...reusedAcrossConfigs,
    ...perConfiguration.flatMap((c) => c.uniqueItems),
  ];

  return {
    sharedOnce,
    reusedAcrossConfigs,
    perConfiguration,
    combinedItems,
    sharedCount: sharedOnce.length,
    reusedCount: reusedAcrossConfigs.length,
    uniqueTotalCount: perConfiguration.reduce((sum, c) => sum + c.uniqueItems.length, 0),
  };
}

function slotPlugSummary(project: ArtProject, dock: Dock, slotId: string): string {
  const cabinetId = project.cabinet?.id;
  const slot = dock.slots.find((s) => s.id === slotId);
  if (!cabinetId || !slot) return 'No harness recorded';
  const enc = sourceOf(dock, slot);
  const prefix = ['dock', cabinetId, dock.id, slot.id, enc.id].join(':') + ':';
  const links = (project.wiring?.links ?? []).filter((l) => l.target.startsWith(prefix));
  if (!links.length) return 'No harness leads assigned yet';
  const plugs = [...new Set(links.map((l) => l.plug.trim()).filter(Boolean))];
  const boards = [
    ...new Set(
      links
        .map((l) => project.wiring?.boards.find((b) => b.id === l.board)?.name ?? '')
        .filter(Boolean),
    ),
  ];
  return (
    links.length +
    ' leads · Plug ' +
    (plugs.join(', ') || 'unspecified') +
    (boards.length ? ' · Encoder ' + boards.join(', ') : '')
  );
}

/**
 * Generate a standalone, offline, escaped printable HTML changeover sequence
 * between two saved configurations on the same receiver, including unplugging,
 * release/removal, receiver inspection, seating, reconnection, repeated live
 * tests, and reconciled shared vs configuration-specific purchase summary.
 */
export async function changeoverGuideHtml(
  project: ArtProject,
  fromConfigId: string,
  toConfigId: string,
  unit: Unit = 'in',
): Promise<string> {
  const cabinet = project.cabinet;
  const mount = cabinet?.mount;
  if (!cabinet || mount?.source.kind !== 'arcade-builders-dock')
    throw Error('Changeover guide requires a docked cabinet.');
  const dock = mount.source;
  const configs = dockConfigurations(dock);
  const fromCfg = configs.find((c) => c.id === fromConfigId) ?? activeConfiguration(dock);
  const toCfg = configs.find((c) => c.id === toConfigId);
  if (!toCfg) throw Error('Target configuration was not found.');

  const fromDock = await selectConfiguration(dock, fromCfg.id);
  const preview: SwapPreview = await previewConfigurationSwap(
    fromDock,
    toCfg.id,
    project.wiring,
    cabinet.id,
  );
  const purchases = await reconcileModularPurchases(project);
  const len = measurements(unit).length;

  const listHtml = (items: string[]) =>
    items.length
      ? '<ol>' + items.map((item) => '<li>' + escapeText(item) + '</li>').join('') + '</ol>'
      : paragraph('None required for this transition.');

  const unplugSteps = preview.outgoingSlots.map((slot) => {
    const harness = slotPlugSummary(project, fromDock, slot.slotId);
    const action =
      slot.cable === 'disconnected'
        ? 'Unplug harness and USB lead completely before moving.'
        : slot.cable === 'connected'
          ? 'Verify service slack clears ' +
            len(slot.removalDistance) +
            ' removal travel before lifting.'
          : slot.cable === 'absent'
            ? 'Confirm no cable is attached to this module.'
            : 'Cable state is unknown — inspect and disconnect power/USB before moving.';
    return slot.label + ' (' + slot.sourceLabel + ') · ' + harness + ' · ' + action;
  });

  const removeSteps = preview.outgoingSlots.map(
    (slot) =>
      'Release dock latch on ' +
      slot.label +
      ', verify finger clearance, and slide straight out through ' +
      slot.removalFace +
      ' (' +
      len(slot.removalDistance) +
      ' travel).',
  );

  const seatSteps = preview.incomingSlots.map(
    (slot) =>
      'Inspect receiver datum (' +
      dock.receiver.datum +
      '), guide ' +
      slot.label +
      ' (' +
      slot.sourceLabel +
      ') along reverse ' +
      slot.removalFace +
      ' insertion path (' +
      len(slot.removalDistance) +
      '), seat hard support & locating contacts, and engage positive latch.',
  );

  const reconnectSteps = preview.incomingSlots.map((slot) => {
    const harness = slotPlugSummary(project, preview.candidateDock, slot.slotId);
    return (
      'Reconnect ' +
      slot.label +
      ' (' +
      harness +
      '), check strain relief, and confirm mating plug halves match documented pin labels.'
    );
  });

  const checkSteps = [
    'Unplugging test: confirm every outgoing harness released cleanly without pulling on solder joints or crimps.',
    'Removal test: confirm every outgoing module cleared neighboring sticks, rails, and cabinet lips without contact.',
    'Replacement test: confirm every incoming module sits flat on rigid support, registers on locators, and locks under dock retention.',
    'Reconnection test: power on only after checking plugs, ground continuity, and USB path; test every direction and button live on the host.',
    ...(preview.conflicts.length
      ? preview.conflicts.map(
          (c) => 'BLOCKING CONFLICT · ' + c.slotLabel + ' (' + c.side + '): ' + c.detail,
        )
      : []),
    ...(preview.unknowns.length
      ? preview.unknowns.map(
          (u) => 'UNMEASURED · ' + u.slotLabel + ' (' + u.side + '): ' + u.detail,
        )
      : []),
  ];

  const purchaseRows = [
    'Shared once across cabinet & receiver: ' +
      purchases.sharedCount +
      ' line items (counted once).',
    'Reused across configurations: ' + purchases.reusedCount + ' line items.',
    ...purchases.perConfiguration.map(
      (c) =>
        c.label +
        ' (' +
        c.kind +
        ', ' +
        c.slotCount +
        ' slots): ' +
        c.uniqueItems.length +
        ' configuration-specific items.',
    ),
  ];

  const htmlSection = (title: string, inner: string) =>
    '<section><h2>' + escapeText(title) + '</h2>' + inner + '</section>';
  const body = [
    '<h1>Modular Changeover Guide · ' +
      escapeText(fromCfg.label) +
      ' → ' +
      escapeText(toCfg.label) +
      '</h1>',
    paragraph(
      'Cabinet: ' +
        cabinet.label +
        ' · Receiver: ' +
        dock.label +
        ' (' +
        dock.receiver.datum +
        ') · Swap preview status: ' +
        preview.verdict +
        '.',
    ),
    htmlSection('1. Power down and unplug outgoing harnesses', listHtml(unplugSteps)),
    htmlSection('2. Release latches and remove outgoing modules', listHtml(removeSteps)),
    htmlSection('3. Inspect receiver and seat incoming modules', listHtml(seatSteps)),
    htmlSection('4. Reconnect harnesses and verify retention', listHtml(reconnectSteps)),
    htmlSection('5. Repeat changeover and live checks', listHtml(checkSteps)),
    htmlSection('6. Shared vs configuration-specific purchases', listHtml(purchaseRows)),
    paragraph(
      'Evidence boundary: software clearances and changeover lists are planning references only and do not establish structural load capacity, latch strength, or electrical safety. Verify every physical fit, plug, and input test with power disconnected during mechanical work.',
    ),
  ].join('');

  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><title>' +
    escapeText('Changeover Guide · ' + fromCfg.label + ' to ' + toCfg.label) +
    '</title><style>:root{color-scheme:light dark}body{font:14px/1.5 system-ui,sans-serif;max-width:52rem;margin:1.5rem auto;padding:0 1rem;color:#183646;background:#fff}h1,h2{color:#0d2532}section{margin:1.25rem 0;padding:.85rem 1rem;border:1px solid #c8d6df;border-radius:8px}ol{margin:.5rem 0 0 1.25rem;padding:0}li{margin:.3rem 0}@media (prefers-color-scheme:dark){body{color:#dbe6ee;background:#0e171d}h1,h2{color:#f3f8fb}section{border-color:#2c4352;background:#14212a}}@media print{body{margin:0;max-width:none;color:#111;background:#fff}h1,h2{color:#000}section{break-inside:avoid;border-color:#999;background:#fff}}</style></head><body>' +
    body +
    '</body></html>\n'
  );
}
