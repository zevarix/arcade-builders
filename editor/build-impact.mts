import type { Design } from '../model.mjs';
import { references, type ArtProject } from './art-model.mjs';
import { artFaces } from './art-masks.mjs';
import { distinctSources, panelImages, panelSource } from './art-sources.mjs';
import { cabinetCodec, validateCabinet, type Cabinet } from './cabinet-model.mjs';
import { applyControls, controlTargets } from './cabinet-controls.mjs';
import { costItems, costRevision } from './cost-items.mjs';
import { estimate } from './cost-model.mjs';
import { bindSlot, parseDock, pinEnclosure, sourceOf } from './dock-model.mjs';
import { current, parseEnclosureFile } from './enclosure-measurements.mjs';
import { canonicalJson, readEnclosureJson, snapshot } from './enclosure-model.mjs';
import { mountSource, type MountedSource } from './mount-model.mjs';
import { wirePanels } from './wire-targets.mjs';

import { componentRevisions, components, revisionTargets } from './build-revisions.mjs';

async function replacePanel(c: Cabinet, id: string, design: Design) {
  const m = c.mount?.source;
  const targets = controlTargets(c);
  const i = targets.findIndex((t) =>
    t.kind === 'snapshot'
      ? id === 'snapshot'
      : t.kind === 'mounted' &&
        (m?.kind === 'arcade-builders-dock' ? 'player:' + m.slots[t.slot]?.id : 'mounted-panel') ===
          id,
  );
  const t = targets[i];
  if (!t || t.kind === 'player') throw Error('Choose a pinned controller.');
  targets[i] = { ...t, design };
  return applyControls(c, targets);
}
function sameId(left: { id: string }, right: { id: string }) {
  if (left.id !== right.id)
    throw Error('Choose a revision of the same component. Its identity changed.');
}

async function replaceMount(c: Cabinet, id: string, text: string) {
  const mount = c.mount;
  if (!mount) throw Error('No installed source to update.');
  const old = mount.source;
  let next: MountedSource;
  if (id === 'dock' && old.kind === 'arcade-builders-dock') {
    next = await parseDock(text);
    sameId(old, next);
  } else {
    const e = await current(await parseEnclosureFile(text));
    if (old.kind === 'arcade-builders-dock') {
      const slot = old.slots.find((s) => 'slot:' + s.id === id);
      if (!slot) throw Error('Select an installed enclosure.');
      sameId(sourceOf(old, slot), e);
      next = await bindSlot(old, await pinEnclosure(e), slot.id);
    } else {
      sameId(old, e);
      next = e;
    }
  }
  const fresh = await mountSource(next, c.shell);
  if (fresh.digest === mount.digest) return c;
  // Receiving geometry changes invalidate placement evidence. A source-only
  // change in one slot must not clear the other player's removal settings.
  if (
    old.kind === 'arcade-builders-dock' &&
    next.kind === 'arcade-builders-dock' &&
    canonicalJson(old.receiver) === canonicalJson(next.receiver) &&
    canonicalJson(old.obstacles) === canonicalJson(next.obstacles)
  ) {
    for (const [index, slot] of next.slots.entries()) {
      const j = old.slots.findIndex((s) => s.id === slot.id);
      const previous = old.slots[j],
        plan = mount.slots[j];
      if (previous && plan && canonicalJson(previous) === canonicalJson(slot))
        fresh.slots[index] = plan;
    }
  }
  return validateCabinet({
    ...c,
    mount: {
      ...mount,
      source: fresh.source,
      digest: fresh.digest,
      slots: fresh.slots,
      support: 'unknown',
      restraint: 'unknown',
    },
  });
}

async function proposedProject(p: ArtProject, id: string, text: string): Promise<ArtProject> {
  const target = revisionTargets(p).find((t) => t.id === id);
  if (!target) throw Error('Select a component to compare.');
  const c = p.cabinet;
  if (target.input === 'controller') {
    const { design } = await snapshot(readEnclosureJson(text));
    if (id === 'controller') return { ...p, design };
    if (c) return { ...p, cabinet: await replacePanel(c, id, design) };
  }
  if (!c) throw Error('Open the corresponding cabinet first.');
  if (target.input === 'cabinet') {
    const candidate = await cabinetCodec.parse(text);
    sameId(c, candidate);
    if (id === 'cabinet') return { ...p, cabinet: candidate };
    const station = candidate.players?.stations.find((s) => 'station:' + s.id === id);
    if (!station || !c.players) throw Error('That cabinet revision has no matching station.');
    const players = {
      ...c.players,
      stations: c.players.stations.map((s) => (s.id === station.id ? station : s)),
    };
    return { ...p, cabinet: await validateCabinet({ ...c, players }) };
  }
  return { ...p, cabinet: await replaceMount(c, id, text) };
}

function checkOriginals(p: ArtProject, next: ArtProject) {
  const refs = (q: ArtProject) =>
    distinctSources([
      ...references(q),
      ...panelImages(q.design, q.cabinet).map(({ panel }) => panelSource(panel)),
    ]);
  const originals = refs(p);
  for (const ref of refs(next)) {
    if (
      !originals.some(
        (s) =>
          s.id === ref.id &&
          s.pixelHeight === ref.pixelHeight &&
          s.pixelWidth === ref.pixelWidth &&
          s.type === ref.type,
      )
    )
      throw Error(
        'That panel requires a different image original. Open the complete build with its artwork first.',
      );
  }
}

function impact(p: ArtProject, next: ArtProject) {
  // Compare by stable ID. Renaming a control never retargets an existing wire.
  function changes<T extends { id: string }>(before: T[], after: T[]) {
    const old = new Map(before.map((item) => [item.id, item]));
    const fresh = new Map(after.map((item) => [item.id, item]));
    const removed = before.filter((t) => !fresh.has(t.id));
    const added = after.filter((t) => !old.has(t.id));
    const changed = after.filter(
      (t) => old.has(t.id) && JSON.stringify(old.get(t.id)) !== JSON.stringify(t),
    );
    const ids = new Set([...removed, ...added, ...changed].map((t) => t.id));
    return {
      ids,
      removed,
      summary:
        added.length + ' added, ' + changed.length + ' changed, ' + removed.length + ' removed',
    };
  }
  const wires = (q: ArtProject) => wirePanels(q).flatMap((panel) => panel.targets);
  const targets = changes(wires(p), wires(next));
  const affected = p.wiring?.links.filter((l) => targets.ids.has(l.target)) ?? [];
  const disconnected = affected.filter((l) => targets.removed.some((t) => t.id === l.target));
  const faces = (q: ArtProject) => artFaces(q.design, q.cabinet);
  const artwork = changes(faces(p), faces(next));
  const layers = p.artwork.layers.filter((l) => l.faces.some((id) => artwork.ids.has(id)));
  const scope = p.budget?.scope ?? 'combined';
  const updated = costItems(next, scope);
  const costs = changes(costItems(p, scope), updated);
  const stale = p.budget
    ? estimate(p.budget, updated, costRevision(next)).lines.filter((l) => l.stale || l.orphan)
    : [];
  const notes = [
    'Wiring · ' +
      targets.summary +
      ' terminals. Recheck ' +
      affected.length +
      ' linked leads. ' +
      disconnected.length +
      ' lose their terminal.',
    'Artwork · ' +
      artwork.summary +
      ' faces. Check ' +
      layers.length +
      ' affected layers before printing.',
    'Budget · ' +
      costs.summary +
      ' items in ' +
      scope +
      '. ' +
      stale.length +
      ' saved lines need review.',
  ];
  if (disconnected.length)
    notes.push(
      'Disconnected leads stay in Wiring for repair · ' +
        disconnected
          .slice(0, 6)
          .map((l) => l.tag || l.action || l.target)
          .join(', '),
    );
  if (p.cabinet !== next.cabinet) {
    notes.push(
      'Review the changed cabinet, fit, access, mounting evidence and fabrication plans before using them.',
    );
    if (p.cabinet?.mount?.digest !== next.cabinet?.mount?.digest)
      notes.push(
        'The mounted source changes. Recheck support, restraint and affected station clearances.',
      );
  }
  if (p.records)
    notes.push('Existing service and purchase records keep their original revision references.');
  return notes;
}

export async function previewRevision(p: ArtProject, id: string, text: string) {
  const before = structuredClone(p);
  const proposed = await proposedProject(before, id, text);
  checkOriginals(before, proposed);
  const [prior, after] = await Promise.all([
    componentRevisions(before),
    componentRevisions(proposed),
  ]);
  const describe = (q: ArtProject) => components(q).find((item) => item.id === id);
  const a = describe(before),
    b = describe(proposed);
  const notes = impact(before, proposed);
  const installed = prior.find((v) => v.id === id),
    replacement = after.find((v) => v.id === id);
  if (!installed || !replacement) throw Error('The selected component is no longer available.');
  const changed = installed.digest !== replacement.digest;
  if (a?.description && b?.description) notes.unshift(a.description + ' → ' + b.description);
  if (a?.design && b?.design) {
    const old = a.design.parts,
      updated = b.design.parts;
    const revisions = updated.filter((t) => {
      const prior = old.find((o) => o.id === t.id);
      return !prior || canonicalJson(prior) !== canonicalJson(t);
    });
    const removed = old.filter((o) => !updated.some((t) => t.id === o.id));
    if (revisions.length || removed.length)
      notes.unshift(
        'Controls to review · ' + [...revisions, ...removed].map((t) => t.label || t.id).join(', '),
      );
  }
  if (id === 'cabinet')
    notes.unshift(
      'This replaces the entire cabinet and its included measurements with the chosen revision.',
    );
  if (id.startsWith('player:') || id === 'mounted-panel')
    notes.unshift(
      'The changed panel clears enclosure measurements and the affected mounting checks. Record them again after fitting.',
    );
  if (id.startsWith('slot:'))
    notes.unshift(
      'The revised case keeps its slot position. Measure the release, connector, retention and service path again.',
    );
  const dependents = [...new Set([...prior, ...after].map((t) => t.id))]
    .filter(
      (k) =>
        k !== id && prior.find((v) => v.id === k)?.digest !== after.find((v) => v.id === k)?.digest,
    )
    .map((k) => (after.find((v) => v.id === k) ?? prior.find((v) => v.id === k))?.label);
  if (dependents.length) notes.unshift('Other revisions affected · ' + dependents.join(', '));
  return {
    installed,
    replacement,
    changed,
    notes,
    async apply(active: ArtProject) {
      if (!changed) throw Error('This revision is already installed.');
      if (JSON.stringify(prior) !== JSON.stringify(await componentRevisions(active)))
        throw Error('The build changed. Compare again before applying.');
      return proposed;
    },
  };
}
