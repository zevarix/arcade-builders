import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import {
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { ArtState, fromController } from '../../.build/editor/editor/art-state.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import {
  stageArtArchive,
  buildArtArchive,
  readArtZip,
  storeArtZip,
} from '../../.build/editor/editor/art-archive.mjs';
import { emptyBudget } from '../../.build/editor/editor/cost-model.mjs';
import {
  emptyWiring,
  newEncoder,
  newLink,
  wirePanels,
} from '../../.build/editor/editor/wire-model.mjs';
import { componentRevisions } from '../../.build/editor/editor/build-revisions.mjs';
import { emptyReview, reviewRevision } from '../../.build/editor/editor/review-model.mjs';
import { previewSummary } from '../../.build/editor/editor/build-transfer.mjs';
import { sharedProject, publicCopy } from '../../.build/editor/editor/build-privacy.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { newWorkshop, workshopDigest } from '../../.build/editor/editor/ready-record.mjs';
import { linkWorkshop } from '../../.build/editor/editor/ready-storage.mjs';
import { recordTrial } from '../../.build/editor/editor/qualification-record.mjs';
import { catalog, partIdentity } from '../../.build/editor/editor/build-parts.mjs';
import { emptyRecords } from '../../.build/editor/editor/build-records.mjs';
import { margins, pinEnclosure, sourceOf } from '../../.build/editor/editor/dock-model.mjs';
import {
  current,
  type MeasuredEnclosure,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import {
  boardDraft,
  boardVolumes,
  type BoardPlacement,
} from '../../.build/editor/editor/pcb-profile.mjs';
import { required } from '../tooling-helpers.mts';

const legacy = () => fromController(defaultDesign());
const backup = (p: ArtProject) => buildArtArchive(p, references(p), new ArtSources());
const stage = (file: Blob) => stageArtArchive(file, validateProject, references, fromController);
async function example() {
  const p: ArtProject = {
    ...legacy(),
    cabinet: await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
    budget: { ...emptyBudget(), shipping: 43 },
    wiring: { ...emptyWiring(), boards: [newEncoder(), newEncoder()] },
  };
  const part = partIdentity(required(catalog(p).parts[0]));
  const records = emptyRecords();
  records.parts.push({ ...part, note: 'Keep the short screws' });
  records.purchases.push({
    id: 'custom-fastener',
    revision: part.revision,
    supplier: 'Order desk',
    status: 'ordered',
    packs: 2,
  });
  records.service.push({
    ...part,
    id: 'srv1',
    date: '2026-12-27',
    symptoms: 'Binding',
    replacement: 'Plunger',
    checks: 'Moves freely',
  });
  return await validateProject({ ...p, records });
}
void test('A complete dock backup retains both pins, both boards, costs and records through staging and geometry changes', async () => {
  const input = await example();
  const before = structuredClone(input);
  const staged = await stage(await backup(input));
  assert.equal(staged.version, 4);
  assert.deepEqual(staged.project, before);
  const rows = await componentRevisions(staged.project);
  assert.equal(rows.filter((r) => r.id.startsWith('player:')).length, 2);
  for (const id of ['dock', 'cabinet', 'wiring', 'records', 'budget', 'artwork'])
    assert.ok(
      rows.some((r) => r.id === id),
      id,
    );
  assert.match(
    await previewSummary(staged.project, legacy()),
    /2 dock slots.*2 encoders.*1 service/,
  );
  assert.match(await previewSummary(legacy(), staged.project), /Absent in this project/);
  const state = new ArtState(staged.project);
  state.geometry(defaultDesign(), staged.project.cabinet);
  assert.deepEqual(state.project.records, before.records);
  const shared = await sharedProject(input, publicCopy());
  assert.equal(shared.budget?.shipping, 0);
  assert.deepEqual(shared.records, emptyRecords());
  const preview = await previewSummary(shared, input);
  assert.match(preview, /Records removed or replaced · 1 part note, 1 order, 1 service record/);
  assert.doesNotMatch(await previewSummary(input, input), /Records removed/);
  const edited = structuredClone(input);
  required(edited.records?.parts[0]).note = 'Revised';
  assert.match(await previewSummary(edited, input), /Records removed or replaced · 1 part note/);
  assert.doesNotMatch(await previewSummary(legacy(), legacy()), /Controller only · Controller/);
  assert.deepEqual(input, before);
  const complete = await sharedProject(input, { notes: true, costs: true, measurements: true });
  assert.deepEqual(complete, before);
});
async function trialProject() {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
  );
  const initial = newWorkshop(doc, digest);
  const record = recordTrial(initial, {
    check: 0,
    revision: await workshopDigest(initial),
    date: '2025-12-28',
    outcome: 'Needs correction',
    observation: 'PrivateTrialObservation',
    evidence: 'PrivateBenchPhoto.png',
  });
  const workshop = required(await linkWorkshop(doc, { record }));
  return { ...legacy(), cabinet: doc, workshop };
}

void test('Project restore preserves a private trial and flags lost attempts even at the same workshop revision', async () => {
  const project = await trialProject();
  const copy = await sharedProject(project, { notes: true, costs: true, measurements: true });
  const restored = (await stage(await backup(copy))).project;
  assert.deepEqual(restored.workshop, project.workshop);
  const same = await previewSummary(restored, project);
  assert.match(same, /1 workshop trial/);
  assert.doesNotMatch(same, /Records removed|PrivateTrialObservation|PrivateBenchPhoto/);

  const record = project.workshop.record;
  const entry = required(record.trials?.[0]);
  const repeated = recordTrial(record, entry);
  const updated = {
    ...project,
    workshop: required(await linkWorkshop(project.cabinet, { record: repeated })),
  };
  assert.equal(updated.workshop.revision, project.workshop.revision);
  assert.match(
    await previewSummary(restored, updated),
    /Records removed or replaced · 1 workshop trial/,
  );
  assert.doesNotMatch(await previewSummary(updated, restored), /Records removed/);
  const publicProject = await sharedProject(updated, publicCopy());
  assert.match(
    await previewSummary(publicProject, updated),
    /Records removed or replaced · 2 workshop trials/,
  );
});

void test('Workshop trials stay out of project JSON and ZIP unless every private group is selected', async () => {
  const project = await trialProject();
  const original = structuredClone(project);
  for (const notes of [false, true])
    for (const costs of [false, true])
      for (const measurements of [false, true]) {
        if (notes && costs && measurements) continue;
        const shared = await sharedProject(project, { notes, costs, measurements });
        assert.equal(shared.workshop, undefined);
        const privateText = /PrivateTrialObservation|PrivateBenchPhoto/;
        assert.doesNotMatch(JSON.stringify(shared), privateText);
        const zip = await backup(shared);
        const files = readArtZip(new Uint8Array(await zip.arrayBuffer()));
        for (const data of files.values())
          assert.doesNotMatch(new TextDecoder().decode(data), privateText);
        assert.equal((await stage(zip)).project.workshop, undefined);
      }
  assert.deepEqual(project, original);
});

void test('A controller-only restore preserves the separate cabinet’s review observations', async () => {
  const project = structuredClone(await example());
  const cabinet = required(project.cabinet);
  const review = (cabinet.review ??= emptyReview());
  review.evidence.push({
    id: 'opening',
    category: 'service',
    summary: 'Measured access opening',
    source: 'Workshop notes',
    revision: await reviewRevision(cabinet),
  });
  const controller = await previewSummary(legacy(), project);
  assert.match(controller, /1 service record/);
  assert.doesNotMatch(controller, /Records removed or replaced · .*review observation/);
  const incoming = await sharedProject(project, publicCopy());
  assert.match(await previewSummary(incoming, project), /1 review observation/);
  const standalone = legacy();
  assert.match(
    await previewSummary(incoming, standalone, cabinet),
    /Records removed or replaced · 1 review observation/,
  );
  assert.doesNotMatch(await previewSummary(project, standalone, cabinet), /Records removed/);
  assert.doesNotMatch(await previewSummary(legacy(), standalone, cabinet), /Records removed/);
});

void test('ZIP staging rejects edited, incomplete, inconsistent, oversized or downgraded data before replacement and reads v3', async () => {
  const input = await example();
  const zip = await backup(input);
  const files = readArtZip(new Uint8Array(await zip.arrayBuffer()));
  const header = new TextDecoder().decode(required(files.get('manifest.json')));
  const json = new TextDecoder().decode(required(files.get('project.json')));
  const file = (manifest: string, project?: string) =>
    storeArtZip([
      { name: 'manifest.json', data: new TextEncoder().encode(manifest) },
      ...(project === undefined
        ? []
        : [{ name: 'project.json', data: new TextEncoder().encode(project) }]),
    ]);
  for (const blob of [
    file(header),
    file(header, json.replace('Binding', 'Rattling')),
    file(header.replace('"id":"records"', '"id":"controller"'), json),
    file(header.replace('"archiveVersion":4', '"archiveVersion":3'), json),
    file(header, JSON.stringify({ ...input, records: {} })),
    file(header, ' '.repeat(4 * 1024 * 1024 + 1)),
    file(header + ' '.repeat(65536), json),
  ])
    await assert.rejects(stage(blob));
  const tooBig = new Blob();
  Object.defineProperty(tooBig, 'size', { value: 128 * 1024 * 1024 + 1 });
  await assert.rejects(stage(tooBig), /128 MiB/);
  const old = legacy();
  const accepted = await stage(
    file(
      JSON.stringify({ archiveVersion: 3, projectFile: 'project.json', embedded: {}, sources: [] }),
      JSON.stringify(old),
    ),
  );
  assert.equal(accepted.version, 3);
  assert.deepEqual(accepted.project, await validateProject(old));
});
void test('All cabinet families survive a privacy-filtered portable handoff', async () => {
  for (const preset of legends) {
    const p = await sharedProject(
      { ...legacy(), cabinet: await buildLegend(preset) },
      publicCopy(),
    );
    assert.deepEqual((await stage(await backup(p))).project, p, preset.id);
  }
});

function observed(e: MeasuredEnclosure, thickness: number) {
  const copy = structuredClone(e);
  const sourceSha256 = e.source.sha256;
  copy.measurements.layers = {
    sourceSha256,
    slabInterpretation: 'structural-slab',
    construction: 'parallel-contiguous',
    slabMaterial: 'wood',
    above: [
      {
        id: 'overlay',
        label: 'Overlay',
        role: 'clear-cover',
        thickness,
        coverage: { kind: 'full' },
      },
    ],
    below: [],
    clamps: [],
  };
  copy.measurements.installation = {
    enclosureId: e.id,
    sourceSha256,
    datumLabel: e.datumLabel,
    allowance: 0.135791,
    supports: [
      {
        id: 'pad',
        label: 'Foot',
        kind: 'pad',
        state: 'measured',
        presence: 'installed',
        thickness,
        compression: 0,
      },
    ],
    volumes: [
      {
        id: 'lip',
        label: 'Retainer',
        role: 'fixed-obstruction',
        purpose: 'occupied',
        location: 'inside',
        state: 'measured',
        geometry: { kind: 'assembly-box', x: 2, y: 1, z: 1, width: 1, depth: 1, height: thickness },
      },
    ],
  };
  copy.measurements.service = {
    bindings: [{ id: 'lip', role: 'fixed' }],
    closedSupportIds: [],
    motion: null,
    latchEngaged: 'yes',
    holdOpen: 'stay',
    pinchReview: 'reviewed',
    cable: {
      state: 'connected',
      availableSlack: 8.654321,
      requiredSlack: 2,
      minimumBend: null,
      routedBend: null,
      strainRelief: 'yes',
    },
  };
  return copy;
}
void test('Private dock observations disappear without merging the two wiring stations', async () => {
  const p = structuredClone(await example()),
    c = required(p.cabinet),
    original = required(c.mount).source;
  assert.equal(original.kind, 'arcade-builders-dock');
  const dock = structuredClone(original);
  const e = sourceOf(dock, required(dock.slots[0]));
  dock.receiver.loss = margins(0.135791);
  dock.sources = [];
  for (const [index, slot] of dock.slots.entries()) {
    const source = await pinEnclosure(observed(e, index ? 0.054321 : 0.065432));
    dock.sources.push(source);
    slot.digest = source.digest;
    slot.retained = 'yes';
    slot.cable = 'disconnected';
    slot.growth = margins(0.135791);
    const face = { plane: 0, u: 0, v: 0, width: 1, depth: 0.135791 };
    slot.support = { axis: 'z', dock: face, part: face };
    slot.locator = { axis: 'x', dock: face, part: face };
  }
  const m = await mountSource(dock, c.shell);
  c.mount = { ...m, support: 'measured', restraint: 'secured' };
  const targets = (p: ArtProject) =>
    wirePanels(p)
      .filter((panel) => panel.id.startsWith('dock:'))
      .map((panel) => required(panel.targets[0]));
  assert.equal(new Set(targets(p).map((t) => t.id)).size, 2);
  required(p.wiring).links = targets(p).map(newLink);
  const before = structuredClone(p);
  const file = await backup(await sharedProject(p, publicCopy()));
  assert.doesNotMatch(await file.text(), /0\.135791|0\.054321|0\.065432|8\.654321/);
  const shared = (await stage(file)).project;
  const mount = required(shared.cabinet?.mount),
    redacted = mount.source;
  assert.equal(redacted.kind, 'arcade-builders-dock');
  assert.equal(mount.support, 'unknown');
  assert.equal(mount.restraint, 'unknown');
  assert.notEqual(mount.digest, m.digest);
  assert.equal(redacted.sources.length, 1);
  assert.equal(redacted.slots.length, 2);
  assert.deepEqual(redacted.receiver.loss, margins(null));
  for (const [i, slot] of redacted.slots.entries()) {
    const prior = required(dock.slots[i]);
    assert.deepEqual(slot, {
      ...prior,
      digest: required(redacted.sources[0]).digest,
      growth: margins(null),
      support: null,
      locator: null,
      retained: 'unknown',
    });
    const { measurements } = sourceOf(redacted, slot);
    assert.equal(measurements.service, null);
    assert.equal(measurements.layers, null);
    assert.equal(measurements.installation?.supports[0]?.state, 'unknown');
    assert.equal(measurements.installation?.volumes[0]?.state, 'unknown');
  }
  assert.deepEqual(targets(shared), targets(before));
  assert.deepEqual(shared.wiring, before.wiring);
  const full = await sharedProject(p, { ...publicCopy(), measurements: true });
  assert.deepEqual(full.cabinet?.mount, before.cabinet?.mount);
  assert.deepEqual(p, before);
});

void test('Fixed deck export retains board placement and required PCB envelopes without private checks', async () => {
  const p = structuredClone(await example()),
    c = required(p.cabinet);
  const e = observed(
    await current(
      await createEnclosure(
        {
          id: 'fixed',
          label: 'Deck',
          datumLabel: 'Rear corner',
          mountingMode: 'cabinet-mounted',
          accessStrategy: 'hinged-top',
          body: { kind: 'cabinet-provided' },
          pose: { x: 0, y: 0, zRear: 3.75, zFront: 3.75 },
        },
        p.design,
      ),
    ),
    0.0625,
  );
  const board: BoardPlacement = {
    id: 'b1',
    label: 'Main',
    profile: 'advanced-56-pt',
    turn: '0',
    x: 2,
    y: 3,
    z: 1,
    ...boardDraft('advanced-56-pt'),
  };
  const plan = required(e.measurements.installation);
  plan.boards = [board];
  plan.volumes.push(...boardVolumes(board));
  e.measurements.service = null;
  c.mount = await mountSource(e, c.shell);
  c.mount.at.y = 2;
  const copy = (await stage(await backup(await sharedProject(p, publicCopy())))).project;
  const mount = required(copy.cabinet?.mount);
  assert.deepEqual(mount.at, c.mount.at);
  assert.equal(mount.source.kind, 'arcade-builders-enclosure');
  const installation = required(mount.source.measurements.installation);
  assert.deepEqual(installation.boards, plan.boards);
  assert.deepEqual(installation.volumes.slice(1), plan.volumes.slice(1));
  assert.equal(installation.allowance, null);
  assert.equal(installation.volumes[0]?.state, 'unknown');
});

void test('Opposed stations share their deck and controls without any of the three player profiles', async () => {
  const cabinet = structuredClone(
    await buildLegend(required(legends.find((l) => l.id === 'opposed'))),
  );
  const players = required(cabinet.players);
  assert.equal(players.stations.length, 2);
  const first = required(players.stations[0]);
  first.standing.eye = 62.13579;
  first.seated.offset = -1.35791;
  first.wheelchair.reach = 26.35791;
  const p = { ...legacy(), cabinet };
  const before = structuredClone(players);
  const file = await backup(await sharedProject(p, publicCopy()));
  assert.doesNotMatch(await file.text(), /62\.13579|-1\.35791|26\.35791/);
  const shared = required((await stage(file)).project.cabinet?.players);
  assert.equal(shared.stations.length, before.stations.length);
  for (const [i, station] of shared.stations.entries()) {
    const original = required(before.stations[i]);
    for (const profile of ['standing', 'seated', 'wheelchair'] as const)
      assert.ok(Object.values(station[profile]).every((v) => v === null));
    assert.deepEqual(
      {
        ...station,
        standing: original.standing,
        seated: original.seated,
        wheelchair: original.wheelchair,
      },
      original,
    );
  }
  assert.deepEqual({ ...shared, stations: before.stations }, before);
  const full = await sharedProject(p, { ...publicCopy(), measurements: true });
  assert.deepEqual(full.cabinet?.players, before);
  assert.deepEqual(players, before);
});
