import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { buildArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import {
  emptyArtwork,
  references,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { readStoredArchive } from '../../.build/editor/editor/archive-import.mjs';
import { assemblyManual, documentSource } from '../../.build/editor/editor/build-manual.mjs';
import { documentationPackage, options } from '../../.build/editor/editor/build-print-pack.mjs';
import { publicCopy, sharedProject } from '../../.build/editor/editor/build-privacy.mjs';
import { catalog, partIdentity } from '../../.build/editor/editor/build-parts.mjs';
import { emptyRecords } from '../../.build/editor/editor/build-records.mjs';
import { emptyBudget } from '../../.build/editor/editor/cost-model.mjs';
import { draftPlan } from '../../.build/editor/editor/electronics-project.mjs';
import { enclosureDigest } from '../../.build/editor/editor/enclosure-model.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import {
  newWorkshop,
  replacePiece,
  workshopDigest,
} from '../../.build/editor/editor/ready-record.mjs';
import { linkWorkshop, useWorkshop } from '../../.build/editor/editor/ready-storage.mjs';
import { recordTrial } from '../../.build/editor/editor/qualification-record.mjs';
import { shopDocuments } from '../../.build/editor/editor/ready-packet.mjs';
import { kitCatalog } from '../../.build/editor/editor/kit-catalog.mjs';
import { kitFrom } from '../../.build/editor/editor/kit-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { emptyReview } from '../../.build/editor/editor/review-model.mjs';
import { gpEncoder, newLink, wirePanels } from '../../.build/editor/editor/wire-model.mjs';
import { array, record, required } from '../tooling-helpers.mts';

const all = options.map(([key]) => key);
const include = { costs: true, notes: true, measurements: true };
const decoder = new TextDecoder();
const standalone = (): ArtProject => ({
  version: 1,
  design: defaultDesign(),
  artwork: emptyArtwork(),
});
async function open(blob: Blob) {
  const entries = readStoredArchive(new Uint8Array(await blob.arrayBuffer()), 'print');
  const get = (name: string) => decoder.decode(required(entries.get(name), name));
  return { entries, get, text: [...entries.keys()].map(get).join('\n') };
}

void test('printable manual captures one panel revision, real wiring, inspection and absent cabinet without active markup', async () => {
  const p = standalone();
  const board = gpEncoder();
  const target = required(wirePanels(p)[0]?.targets.find((v) => v.kind === 'signal'));
  const lead = newLink(target);
  Object.assign(lead, {
    board: board.id,
    pin: required(board.terminals.find((v) => v.kind === 'signal')).id,
    tag: 'Run <script>42</script>',
    length: 3,
    slack: 1,
  });
  p.wiring = { boards: [board], links: [lead] };
  const promise = documentSource(p, publicCopy(), 'mm');
  p.design.title = 'After the snapshot';
  const source = await promise;
  const html = assemblyManual(source);
  for (const expected of [
    'Tools and preparation',
    'break-before:page',
    'Step 1',
    'Hardware and parts',
    'Cabinet absent',
    'Physical inspection',
    board.name,
    'Run &lt;script&gt;42&lt;/script&gt;',
    '101.6',
    source.revision,
    required(source.panels[0]).digest,
  ])
    assert.ok(html.includes(expected), expected);
  assert.doesNotMatch(html, /<script|After the snapshot|data:application\/json|<img\b|<link\b/i);
  const { get } = await open(
    await documentationPackage(p, publicCopy(), 'mm', ['plans', 'labels']),
  );
  assert.match(get('wire-labels.html'), /Run &lt;script&gt;/);
  assert.match(get('wiring.html'), /Run &lt;script&gt;/);
});

async function workshop() {
  const cabinet = await buildLegend(required(legends.find((v) => v.id === 'dock-32')));
  const p = { ...standalone(), cabinet };
  const r = (cabinet.review ??= emptyReview());
  r.evidence.push({
    id: 'probe',
    category: 'service',
    revision: 'a'.repeat(64),
    summary: 'ProbeMeasurement',
    source: 'ProbeInstrument',
  });
  cabinet.electronics = draftPlan(cabinet);
  Object.assign(required(cabinet.electronics.devices[0]), {
    evidence: 'measured',
    source: 'ProbeDevice',
    amps: 1.2345,
  });
  const part = { part: 'former-device', name: 'Legacy device', revision: 'abcde123', code: 'Z1' };
  p.records = {
    parts: [{ ...part, note: 'ProbePartNote' }],
    service: [
      {
        ...part,
        id: 'reset',
        date: '2025-12-12',
        symptoms: 'ProbeService',
        replacement: 'Switch',
        checks: 'OK',
      },
    ],
    purchases: [
      {
        id: 'former-supply',
        supplier: 'ProbeSupplier',
        revision: 'abcde123',
        status: 'ordered',
        packs: 2,
      },
    ],
  };
  p.budget = emptyBudget();
  p.budget.edits.push({
    id: 'control:button',
    base: '00000000|00000000',
    changes: {
      price: 6789.12,
      vendor: 'ProbeVendor',
      url: 'https://example.org/ProbeQuote',
      notes: 'ProbeCostNote',
    },
  });
  return p;
}

void test('offline package covers separate dock slots and matches every indexed file hash, size and drawing revision', async () => {
  const p = await workshop();
  const { get, entries, text } = await open(await documentationPackage(p, publicCopy(), 'mm', all));
  assert.ok(!text.includes('Probe'));
  assert.ok(!text.includes('6789.12'));
  assert.ok(!get('cabinet-plan.html').includes('data:application/json'));
  const manifest = record(JSON.parse(get('manifest.json')));
  const files = array(manifest['files']).map(record);
  assert.equal(files.length, entries.size - 1);
  for (const file of files) {
    const name = String(file['name']);
    assert.equal(file['sha256'], await enclosureDigest(get(name)));
    assert.equal(file['bytes'], entries.get(name)?.length);
    if (name !== 'index.html') assert.ok(get('index.html').includes('href="' + name + '"'), name);
  }
  const source = await documentSource(p, publicCopy(), 'mm');
  assert.equal(manifest['revision'], source.revision);
  assert.deepEqual(manifest['revisions'], source.revisions);
  assert.equal(get('assembly-manual.html'), assemblyManual(source));
  for (const n of [1, 2]) {
    const prefix = 'panel-' + n;
    const panel = required(source.panels[n - 1]);
    assert.ok(get('slot-' + n + '-plan.html').includes('Physical inspection'));
    assert.ok(get('panel-plans.html').includes(panel.role));
    assert.ok(get('assembly-manual.html').includes(panel.digest));
    const schedule = record(JSON.parse(get(prefix + '-schedule.json')));
    assert.equal(schedule['revision'], panel.digest);
    for (const f of array(schedule['files'])) assert.ok(entries.has(String(record(f)['name'])));
  }
  for (const name of [
    'electronics.html',
    'stock.html',
    'dock-plan.html',
    'labels.html',
    'evidence.html',
  ])
    assert.ok(entries.has(name), name);
});

void test('a ZIP with no sections fails, unselected evidence is excluded even if private options were enabled', async () => {
  const p = await workshop();
  await assert.rejects(documentationPackage(p, include, 'in', []), /Select/);
  const { entries, get, text } = await open(
    await documentationPackage(p, include, 'in', ['labels']),
  );
  assert.deepEqual([...entries.keys()], ['labels.html', 'index.html', 'manifest.json']);
  assert.ok(!text.includes('Probe'));
  assert.match(get('index.html'), /Assembly manual excluded by choice/);
  const { text: plans } = await open(await documentationPackage(p, include, 'in', ['plans']));
  assert.ok(!plans.includes('Probe'));
});

void test('notes, orders and stale measured evidence are independent opt-ins and leave the project unchanged', async () => {
  const p = await workshop();
  const before = structuredClone(p);
  for (const key of ['measurements', 'costs', 'notes'] as const) {
    const sharing = { ...publicCopy(), [key]: true };
    const { text, get } = await open(await documentationPackage(p, sharing, 'in', ['evidence']));
    for (const token of ['ProbePartNote', 'ProbeService'])
      assert.equal(text.includes(token), sharing.notes, token);
    for (const token of ['ProbeSupplier', 'ProbeVendor', 'ProbeQuote'])
      assert.equal(text.includes(token), sharing.costs, token);
    for (const token of ['ProbeMeasurement', 'ProbeInstrument', 'ProbeDevice'])
      assert.equal(text.includes(token), sharing.measurements, token);
    if (sharing.measurements) assert.match(get('evidence.html'), /Stale/);
    assert.ok(!text.includes('ProbeCostNote'));
  }
  const complete = await open(await documentationPackage(p, include, 'in', ['evidence']));
  assert.ok(complete.get('budget.html').includes('ProbeCostNote'));
  assert.deepEqual(p, before);
});

void test('shared editable copy applies privacy choices before packing project and manifest', async () => {
  const p = await workshop();
  const kit = kitFrom(required(kitCatalog[0]));
  kit.source = 'ProbeKitVendor';
  kit.url = 'https://example.org/ProbeStore';
  const row = required(kit.parts[0]);
  row.source = 'ProbePartSource';
  row.hint = 'ProbeKitNotes';
  row.url = 'https://example.org/ProbeInventory';
  required(p.budget).kit = kit;
  const device = required(p.cabinet.electronics?.devices[0]);
  device.evidence = 'unknown';
  const redacted = await sharedProject(p, publicCopy());
  const archive = await buildArtArchive(redacted, references(redacted), new ArtSources());
  const { text } = await open(archive);
  assert.deepEqual([...new Set(text.match(/Probe\w+/g))], []);
  assert.ok(!text.includes('6789.12'));
});
void test('Station schedules distinguish built-in controls from separate controller drill files', async () => {
  const cabinet = await buildLegend(required(legends.find((v) => v.id === 'opposed')));
  const first = required(cabinet.players?.stations[0]);
  const p = { ...standalone(), cabinet };
  const d = await open(
    await documentationPackage(p, publicCopy(), 'in', ['plans', 'manual', 'fabrication']),
  );
  for (const file of ['panel-plans.html', 'assembly-manual.html'])
    assert.ok(d.get(file).includes('Station · ' + first.label));
  assert.match(d.get('manifest.json'), /Station drill files excluded/);
});
void test('Renumbered parts use their current drawing code in evidence while retaining the original code', async () => {
  const cabinet = await buildLegend(required(legends.find((v) => v.id === 'driver-seat')));
  const p = { ...standalone(), cabinet, records: emptyRecords() };
  const before = required(catalog(p).parts.find((v) => v.name === 'Brake pedal'));
  p.records.parts.push({ ...partIdentity(before), note: 'Match connector' });
  const a = required(cabinet.accessories);
  a.push(required(a.shift()));
  const after = required(catalog(p).parts.find((v) => v.part === before.part));
  assert.notEqual(before.code, after.code);
  const d = await open(await documentationPackage(p, include, 'in', ['evidence']));
  assert.ok(
    d.get('evidence.html').includes(after.code + ' · Brake pedal (originally ' + before.code + ')'),
  );
});

void test('Private fabrication captures the projected Dock compact 32 workshop, not the device copy, and redaction never substitutes older counts', async () => {
  const { doc, digest } = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'dock-32'))),
  );
  const device = newWorkshop(doc, digest);
  required(device.parts[2]).source = 'DeviceConfidential';
  const job = structuredClone(device);
  const base = required(job.parts[2]);
  base.source = 'ProjectConfidential';
  base.thickness = 0.625;
  base.material = 'Birch';
  base.basis = 'Measured';
  const glazing = required(job.parts[7]);
  job.decisions[7] = 'Replaced';
  glazing.source = 'PrivateAcrylic';
  glazing.material = 'Acrylic';
  glazing.thickness = 0.125;
  glazing.basis = 'Measured';
  replacePiece(job, 2, '2026-01-11', 'Recheck base', await workshopDigest(job), 'Spare blank');
  const record = recordTrial(job, {
    check: 0,
    revision: await workshopDigest(job),
    outcome: 'Blocked',
    date: '2025-12-28',
    observation: 'PrivateTrialObservation <inspect>',
    evidence: 'PrivateBenchPhoto & detail.png',
  });
  const link = required(await linkWorkshop(doc, { record }));
  const project = { ...standalone(), cabinet: doc, workshop: link };
  useWorkshop(device);
  try {
    const sections = ['plans', 'fabrication', 'labels', 'evidence'] as const;
    const privateDocs = await open(await documentationPackage(project, include, 'mm', sections));
    const pages = await shopDocuments(doc, link.record, 'mm', link.revision);
    assert.equal(privateDocs.get('stock.html'), pages.bench());
    assert.equal(privateDocs.get('workshop-cuts.html'), pages.sequence());
    assert.equal(privateDocs.get('workshop-labels.html'), pages.sequence(true));
    assert.match(privateDocs.get('workshop-labels.html'), /P03-R1/);
    assert.match(privateDocs.get('stock.html'), /ProjectConfidential/);
    assert.match(privateDocs.get('stock.html'), /PrivateAcrylic/);
    assert.match(privateDocs.get('stock.html'), /PrivateTrialObservation &lt;inspect&gt;/);
    assert.match(privateDocs.get('stock.html'), /PrivateBenchPhoto &amp; detail.png/);
    assert.ok(privateDocs.get('evidence.html').includes(link.revision));
    assert.ok(privateDocs.get('cabinet-plan.html').includes(link.revision));
    assert.match(
      privateDocs.get('cabinet-plan.html'),
      /10 of 11 blanks placed · 1 excluded · [0-9]+ sheets · 1 accounted for separately/,
    );
    assert.doesNotMatch(privateDocs.text, /DeviceConfidential|Blank groups|Held faces/);
    assert.doesNotMatch(privateDocs.get('cabinet-plan.html'), /ProjectConfidential/);
    assert.match(privateDocs.get('index.html'), /Workshop Ready → Shop packet ZIP/);
    for (const omit of ['costs', 'measurements', 'notes', 'evidence']) {
      const settings = { ...include, ...(omit !== 'evidence' ? { [omit]: false } : {}) };
      const redacted = await open(
        await documentationPackage(
          project,
          settings,
          'mm',
          sections.filter((s) => s !== omit),
        ),
      );
      assert.doesNotMatch(
        redacted.text,
        /ProjectConfidential|PrivateAcrylic|DeviceConfidential|PrivateTrialObservation|PrivateBenchPhoto|P03-R1|Blank groups|Held faces/,
      );
      assert.ok(!redacted.text.includes(link.revision));
      assert.match(redacted.get('stock.html'), /Nominal assembly references/);
      assert.ok(!redacted.entries.has('workshop-cuts.html'));
      assert.ok(!redacted.entries.has('workshop-labels.html'));
    }
    const unlinked = await open(
      await documentationPackage({ ...standalone(), cabinet: doc }, include, 'in', sections),
    );
    assert.doesNotMatch(unlinked.text, /DeviceConfidential/);
    assert.ok(!unlinked.entries.has('workshop-cuts.html'));
    const wrong = structuredClone(project);
    wrong.workshop.record.cabinet = '0'.repeat(64);
    await assert.rejects(documentationPackage(wrong, include, 'in', sections));
  } finally {
    useWorkshop();
  }
});
