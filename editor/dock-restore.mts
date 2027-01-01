import type { ArtProject } from './art-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import {
  activeConfiguration,
  dockConfigurations,
  selectConfiguration,
} from './dock-config-model.mjs';
import { sourceOf, type Dock } from './dock-model.mjs';
import { previewConfigurationSwap, type SwapPreview } from './dock-swap-checks.mjs';
import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';
import type { Mount, MountConfigurationPlan, StationPlan } from './mount-model.mjs';
import type { WorkshopLink } from './ready-storage.mjs';

export interface ConfigurationIdentitySnapshot {
  configId: string;
  configLabel: string;
  dockDigest: string;
  controllers: {
    slotId: string;
    label: string;
    enclosureId: string;
    digest: string;
    at: { x: number; y: number; z: number };
    hardwarePartIds: string[];
  }[];
  artworkLayerIds: string[];
  wireLinkIds: string[];
  wireTags: string[];
  wireRoutes: Record<string, { x: number; y: number }[]>;
  mountSupport: Mount['support'];
  mountRestraint: Mount['restraint'];
  workshopRevision: string | null;
}

export interface ConfigurationSwitchResult {
  ok: boolean;
  preview: SwapPreview;
  project: ArtProject;
  restoredWorkshopStatus: 'restored-current' | 'stale-needs-review' | 'none';
}

export function inactiveDockPanelIds(cabinet?: Cabinet): string[] {
  const source = cabinet?.mount?.source;
  if (!cabinet || source?.kind !== 'arcade-builders-dock' || source.schemaVersion !== 2) return [];
  const activeId = activeConfiguration(source).id;
  return dockConfigurations(source)
    .filter((cfg) => cfg.id !== activeId)
    .flatMap((cfg) =>
      cfg.slots.map((slot) =>
        ['dock', cabinet.id, source.id, slot.id, sourceOf(source, slot).id].join(':'),
      ),
    );
}

export function dormantDockPrefixes(c?: Cabinet): string[] {
  const source = c?.mount?.source;
  if (!c || source?.kind !== 'arcade-builders-dock' || source.schemaVersion !== 2) return [];
  return (source.configurations ?? [])
    .filter((cfg) => cfg.id !== source.activeConfigurationId)
    .flatMap((cfg) => cfg.slots.map((s) => ['dock', c.id, source.id, s.id, ''].join(':')));
}

export function isDormantTarget(
  target: string,
  panels: readonly { dormantPrefixes?: string[] }[],
): boolean {
  return panels.some((p) => p.dormantPrefixes?.some((prefix) => target.startsWith(prefix)));
}

export function resetMountChecks(mount: Mount): Mount {
  const plans = mount.configurationPlans
    ? Object.fromEntries(
        Object.entries(mount.configurationPlans).map(([id, plan]) => [
          id,
          { ...plan, support: 'unknown' as const, restraint: 'unknown' as const },
        ]),
      )
    : undefined;
  return {
    ...mount,
    support: 'unknown',
    restraint: 'unknown',
    ...(plans ? { configurationPlans: plans } : {}),
  };
}

function defaultStationPlans(count: number): StationPlan[] {
  return Array.from({ length: count }, () => ({
    service: 'unknown' as const,
    lift: 'source' as const,
    distance: null,
  }));
}

async function buildCabinetForConfig(cabinet: Cabinet, configId: string): Promise<Cabinet> {
  const mount = cabinet.mount;
  if (mount?.source.kind !== 'arcade-builders-dock')
    throw Error('Cabinet does not have a docked controller receiver.');
  const currentId = activeConfiguration(mount.source).id;
  const nextDock = await selectConfiguration(mount.source, configId);
  const nextDigest = await enclosureDigest(canonicalJson(nextDock));
  const plans: Record<string, MountConfigurationPlan> = {
    ...(mount.configurationPlans ?? {}),
    [currentId]: {
      slots: structuredClone(mount.slots),
      support: mount.support,
      restraint: mount.restraint,
    },
  };
  const restored = plans[configId];
  const nextSlots =
    restored?.slots.length === nextDock.slots.length
      ? structuredClone(restored.slots)
      : defaultStationPlans(nextDock.slots.length);
  const nextMount: Mount = {
    ...mount,
    source: nextDock,
    digest: nextDigest,
    slots: nextSlots,
    support: restored?.support ?? 'unknown',
    restraint: restored?.restraint ?? 'unknown',
    configurationPlans: plans,
  };
  return { ...cabinet, mount: nextMount };
}

const forbiddenKeys = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Validate inactiveWorkshops on project import/restore. Each inactive entry must
 * belong to a saved configuration on the dock. Matching cabinet snapshots link
 * normally with recreated purchase items; stale entries (recorded before a shell
 * or receiver edit) are structurally validated and preserved with empty items so
 * backups stay openable and recorded measurements are never lost.
 */
export async function validateInactiveWorkshops(
  cabinet: Cabinet,
  raw: Record<string, unknown>,
): Promise<Record<string, WorkshopLink>> {
  const source = cabinet.mount?.source;
  if (
    source?.kind !== 'arcade-builders-dock' ||
    source.schemaVersion !== 2 ||
    !source.configurations
  )
    throw Error('Inactive workshops require a multi-configuration dock.');
  const { linkWorkshop } = await import('./ready-storage.mjs');
  const { cabinetSnapshot } = await import('./sheet-plan.mjs');
  const { readWorkshop, workshopDigest } = await import('./ready-record.mjs');
  const valid: Record<string, WorkshopLink> = {};
  for (const [cfgId, entry] of Object.entries(raw)) {
    if (forbiddenKeys.has(cfgId) || !source.configurations.some((c) => c.id === cfgId))
      throw Error('Inactive workshop references an unknown dock configuration.');
    if (!entry || typeof entry !== 'object' || !('record' in entry))
      throw Error('Invalid inactive workshop backup.');
    const recRaw = entry.record;
    if (
      !recRaw ||
      typeof recRaw !== 'object' ||
      !('format' in recRaw) ||
      !('cabinet' in recRaw) ||
      (recRaw.format !== 'arcade-workshop-v1' && recRaw.format !== 'arcade-workshop-v2') ||
      typeof recRaw.cabinet !== 'string' ||
      !/^[a-f0-9]{64}$/.test(recRaw.cabinet)
    )
      throw Error('Invalid inactive workshop backup.');
    const cfgCabinet = await buildCabinetForConfig(cabinet, cfgId);
    const { doc, digest } = await cabinetSnapshot(cfgCabinet);
    if (recRaw.cabinet === digest) {
      const link = await linkWorkshop(cfgCabinet, entry);
      if (!link) throw Error('Inactive workshop record is unavailable.');
      valid[cfgId] = link;
    } else {
      const json = JSON.stringify(recRaw);
      if (new TextEncoder().encode(json).length > 1024 * 1024)
        throw Error('Workshop records must be under 1 MiB.');
      let record: WorkshopLink['record'];
      try {
        record = readWorkshop(json, doc, recRaw.cabinet);
      } catch {
        // Part count or shell topology also changed since this inactive workshop was saved.
        // Validate required envelope fields and keep the stale record read-only until re-reviewed.
        const r = recRaw as Record<string, unknown>;
        if (
          typeof r['saved'] !== 'string' ||
          !Array.isArray(r['pieces']) ||
          !Array.isArray(r['decisions'])
        )
          throw Error('Invalid inactive workshop backup.');
        record = structuredClone(recRaw) as WorkshopLink['record'];
      }
      valid[cfgId] = {
        record,
        revision: await workshopDigest(record),
        items: [],
      };
    }
  }
  return valid;
}

/**
 * Switch the active dock configuration on a full ArtProject losslessly:
 * - Previews the swap first and blocks any hard fit/release/connector/path conflict
 *   without mutating the active project.
 * - Saves the outgoing configuration's mount station plans & workshop evidence.
 * - Restores the target configuration's hardware, artwork face targets, wiring
 *   assignments/routes, mount plans, and revision-bound workshop checks.
 * - If the cabinet/receiver/enclosure changed after evidence was recorded, keeps
 *   that revision-bound check explicitly stale in inactiveWorkshops until reviewed
 *   (never destroying recorded workshop measurements or notes).
 */
export async function switchProjectConfiguration(
  project: ArtProject,
  targetConfigId: string,
  options: { allowUnknowns?: boolean } = { allowUnknowns: true },
): Promise<ConfigurationSwitchResult> {
  const cabinet = project.cabinet;
  const mount = cabinet?.mount;
  if (!cabinet || mount?.source.kind !== 'arcade-builders-dock')
    throw Error('Install a multi-configuration dock in Cabinet first.');
  const dock: Dock = mount.source;
  const current = activeConfiguration(dock);
  const preview = await previewConfigurationSwap(dock, targetConfigId, project.wiring, cabinet.id);
  if (!preview.canApply || (options.allowUnknowns === false && preview.unknowns.length > 0)) {
    return {
      ok: false,
      preview,
      project,
      restoredWorkshopStatus: 'none',
    };
  }
  if (current.id === targetConfigId) {
    return {
      ok: true,
      preview,
      project,
      restoredWorkshopStatus: project.workshop ? 'restored-current' : 'none',
    };
  }
  const nextCabinet = await buildCabinetForConfig(cabinet, targetConfigId);
  const nextInactive: Record<string, WorkshopLink> = { ...(project.inactiveWorkshops ?? {}) };
  if (project.workshop) nextInactive[current.id] = project.workshop;
  const candidateWorkshop = nextInactive[targetConfigId];

  let restoredWorkshop: WorkshopLink | undefined;
  let restoredWorkshopStatus: ConfigurationSwitchResult['restoredWorkshopStatus'] = 'none';
  if (candidateWorkshop) {
    const { cabinetSnapshot } = await import('./sheet-plan.mjs');
    const { digest } = await cabinetSnapshot(nextCabinet);
    if (candidateWorkshop.record.cabinet === digest) {
      delete nextInactive[targetConfigId];
      restoredWorkshop = candidateWorkshop;
      restoredWorkshopStatus = 'restored-current';
    } else {
      // Keep stale workshop preserved in inactiveWorkshops rather than deleting it,
      // and leave active project.workshop unset until re-reviewed on the edited geometry.
      restoredWorkshopStatus = 'stale-needs-review';
    }
  }

  const nextProject: ArtProject = {
    ...project,
    cabinet: nextCabinet,
    ...(restoredWorkshop ? { workshop: restoredWorkshop } : {}),
    ...(Object.keys(nextInactive).length ? { inactiveWorkshops: nextInactive } : {}),
  };
  if (!restoredWorkshop) delete nextProject.workshop;
  if (!Object.keys(nextInactive).length) delete nextProject.inactiveWorkshops;

  return {
    ok: true,
    preview,
    project: nextProject,
    restoredWorkshopStatus,
  };
}

/**
 * Capture an identity-based snapshot of the currently active configuration's
 * controllers, hardware parts, artwork layers, wire IDs/tags/routes, mount state,
 * and workshop revision so round-trip changeover fidelity can be verified directly.
 */
export function snapshotActiveConfiguration(project: ArtProject): ConfigurationIdentitySnapshot {
  const cabinet = project.cabinet;
  const mount = cabinet?.mount;
  if (!cabinet || mount?.source.kind !== 'arcade-builders-dock')
    throw Error('Active configuration snapshot requires a docked cabinet.');
  const dock = mount.source;
  const active = activeConfiguration(dock);
  const slotFaceIds = new Set(active.slots.map((s) => 'controller-' + s.id));
  const panelPrefixes = active.slots.map(
    (s) => ['dock', cabinet.id, dock.id, s.id, sourceOf(dock, s).id].join(':') + ':',
  );
  const activeLinks = (project.wiring?.links ?? []).filter((l) =>
    panelPrefixes.some((prefix) => l.target.startsWith(prefix)),
  );
  const wireRoutes: Record<string, { x: number; y: number }[]> = {};
  for (const link of activeLinks) wireRoutes[link.id] = structuredClone(link.route);

  return {
    configId: active.id,
    configLabel: active.label,
    dockDigest: mount.digest,
    controllers: active.slots.map((s) => {
      const enc = sourceOf(dock, s);
      return {
        slotId: s.id,
        label: s.label,
        enclosureId: enc.id,
        digest: s.digest,
        at: { ...s.at },
        hardwarePartIds: enc.source.design.parts.map((p) => p.id),
      };
    }),
    artworkLayerIds: project.artwork.layers
      .filter((layer) => layer.faces.some((f) => slotFaceIds.has(f)))
      .map((l) => l.id),
    wireLinkIds: activeLinks.map((l) => l.id),
    wireTags: activeLinks.map((l) => l.tag),
    wireRoutes,
    mountSupport: mount.support,
    mountRestraint: mount.restraint,
    workshopRevision: project.workshop?.revision ?? null,
  };
}
