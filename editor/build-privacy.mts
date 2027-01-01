import { validateProject, type ArtProject } from './art-model.mjs';
import { shareRecords } from './build-records.mjs';
import { redactBudget } from './cost-model.mjs';
import type { Shell } from './cabinet-model.mjs';
import { margins, pinEnclosure } from './dock-model.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { mountSource, type Mount } from './mount-model.mjs';
import { assemblyMap } from './pcb-profile.mjs';
import { emptyReview } from './review-model.mjs';
import type { PlayerMeasures } from './station-model.mjs';

export interface Privacy {
  notes: boolean;
  costs: boolean;
  measurements: boolean;
}
export const privateFields = {
  notes: 'Service history and private notes',
  costs: 'Prices, suppliers and orders',
  measurements: 'Measurements and review evidence',
};
export const publicCopy = (): Privacy => ({ notes: false, costs: false, measurements: false });

// Body offsets describe the player relative to an anchor. The station anchor,
// deck and control placements live outside these three posture profiles.
function blankMeasures(): PlayerMeasures {
  return {
    offset: null,
    distance: null,
    eye: null,
    shoulder: null,
    span: null,
    reach: null,
    width: null,
    approach: null,
    kneeHeight: null,
    kneeDepth: null,
    toeHeight: null,
    toeDepth: null,
  };
}

// Keep the hardware list and PCB routing envelopes. Each board generates a
// required set of volumes which must still agree with its placement on import.
function clearMeasurements(e: MeasuredEnclosure) {
  const { installation } = e.measurements;
  e.measurements.layers = null;
  e.measurements.service = null;
  if (!installation) return;
  const boardVolumes = assemblyMap(installation.boards);
  installation.allowance = null;
  installation.volumes = installation.volumes.map((v) =>
    boardVolumes.has(v.id) || v.state !== 'measured'
      ? v
      : { id: v.id, label: v.label, purpose: v.purpose, role: v.role, state: 'unknown' },
  );
  installation.supports = installation.supports.map(({ id, label, kind }) => ({
    id,
    label,
    kind,
    state: 'unknown',
  }));
}

async function clearMountChecks(mount: Mount, shell: Shell) {
  const source = mount.source;
  if (source.kind === 'arcade-builders-dock') {
    // Two saved revisions may differ only in the observations being removed.
    // Share one sanitized pin but keep both slot IDs, positions and wire paths.
    const revisions = new Map<string, string>();
    const pins = await Promise.all(
      source.sources.map(async ({ enclosure, digest }) => {
        clearMeasurements(enclosure);
        const pin = await pinEnclosure(enclosure);
        revisions.set(digest, pin.digest);
        return pin;
      }),
    );
    source.sources = [...new Map(pins.map((pin) => [pin.digest, pin])).values()];
    source.receiver.loss = margins(null);
    const sanitizeSlot = (slot: (typeof source.slots)[number]) => {
      const digest = revisions.get(slot.digest);
      if (!digest) throw Error('No matching enclosure for the selected slot.');
      slot.digest = digest;
      slot.growth = margins(null);
      slot.support = slot.locator = null;
      slot.retained = 'unknown';
    };
    for (const slot of source.slots) sanitizeSlot(slot);
    if (source.schemaVersion === 2 && source.configurations) {
      for (const cfg of source.configurations) {
        if (cfg.id === source.activeConfigurationId) cfg.slots = source.slots;
        else for (const slot of cfg.slots) sanitizeSlot(slot);
        if (cfg.racing) {
          cfg.racing.rigidSupport = 'unknown';
          cfg.racing.restraint = 'unknown';
        }
      }
    }
  } else clearMeasurements(source);
  const fresh = await mountSource(source, shell);
  mount.source = fresh.source;
  mount.digest = fresh.digest;
  mount.support = mount.restraint = 'unknown';
  if (mount.configurationPlans) {
    for (const plan of Object.values(mount.configurationPlans)) {
      plan.support = 'unknown';
      plan.restraint = 'unknown';
    }
  }
}

// Keep the build geometry, original images, artwork, routing and component names.
// Never redact in place. Printed documents and editable copies use the same rules.
export async function sharedProject(input: ArtProject, options: Privacy) {
  const p = structuredClone(input);
  // Stock specifications may contain suppliers, notes and physical observations.
  if (!options.measurements || !options.costs || !options.notes) {
    delete p.workshop;
    delete p.inactiveWorkshops;
  }
  if (p.records) p.records = shareRecords(p.records, options);
  if (p.budget) {
    if (!options.costs) {
      const edits = p.budget.edits;
      p.budget = redactBudget(p.budget);
      if (options.notes)
        p.budget.edits.forEach((e, i) => {
          const note = edits[i]?.changes.notes;
          if (note) e.changes.notes = note;
        });
    }
    if (p.budget.kit) {
      const kit = p.budget.kit;
      if (!options.costs)
        for (const row of [kit, ...kit.parts]) {
          row.url = '';
          row.source = '';
        }
      if (!options.notes) for (const row of kit.parts) row.hint = '';
    }
    if (!options.notes) for (const e of p.budget.edits) delete e.changes.notes;
  }
  const c = p.cabinet;
  if (c) {
    if (!options.notes) {
      for (const row of [
        ...(c.woodworking ?? []),
        ...(c.rails ?? []),
        ...(c.construction?.operations ?? []),
      ])
        if (row.attachment) row.attachment.note = '';
      for (const part of c.accessories ?? []) if (part.loadNote !== undefined) part.loadNote = '';
      for (const corner of c.geometry?.corners ?? []) if (corner.bent) corner.bent.note = '';
    }
    if (!options.measurements) {
      for (const station of c.players?.stations ?? []) {
        station.standing = blankMeasures();
        station.seated = blankMeasures();
        station.wheelchair = blankMeasures();
      }
      if (c.mount) await clearMountChecks(c.mount, c.shell);
      const r = c.review;
      if (r) {
        const empty = emptyReview();
        r.masses = empty.masses;
        r.strip = empty.strip;
        r.passages = [];
        r.evidence = [];
        r.tolerance = null;
        r.source = '';
        r.restraint = empty.restraint;
      }
      if (c.equipment) {
        c.equipment.review = null;
        c.equipment.source = '';
        c.equipment.tolerance = null;
      }
      for (const device of c.electronics?.devices ?? []) {
        if (device.evidence === 'unknown') device.source = '';
        if (device.evidence !== 'measured') continue;
        device.evidence = 'unknown';
        device.source = '';
        device.inputV =
          device.amps =
          device.watts =
          device.outputV =
          device.limitA =
          device.limitW =
            null;
      }
    }
  }
  return validateProject(p);
}
