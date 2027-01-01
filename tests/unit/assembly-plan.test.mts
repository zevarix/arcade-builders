import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import {
  previewEnclosureUpgrade,
  serializeMeasuredEnclosure,
} from '../../.build/editor/editor/enclosure-measurements.mjs';
import {
  newDock,
  newSlot,
  pinEnclosure,
  margins,
  serializeDock,
} from '../../.build/editor/editor/dock-model.mjs';
import { preparePlan } from '../../.build/editor/editor/assembly-plan.mjs';

async function assembly() {
  const base = await createEnclosure(
    {
      id: 'bench',
      label: 'Oak & <img src=x>',
      mountingMode: 'dockable',
      accessStrategy: 'hinged-top',
      datumLabel: 'Shelf <left>',
      body: {
        kind: 'rectangular',
        width: 20,
        depth: 14,
        frontTop: 2,
        rearTop: 5,
        wallThickness: 0.5,
        baseThickness: 0.5,
        usableInterior: null,
      },
      pose: { x: 1, y: 1, zRear: 6, zFront: 3 },
    },
    defaultDesign(),
  );
  return structuredClone((await previewEnclosureUpgrade(base)).after);
}
function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);
}
void test('sloped plan retains the exact reviewed JSON and projects the face and underside separately', async () => {
  const doc = await assembly();
  const source = await serializeMeasuredEnclosure(doc);
  const pending = preparePlan(doc, 'mm');
  doc.label = 'Later draft';
  const p = await pending;
  assert.equal(p.json, source);
  assert.equal(p.digest, createHash('sha256').update(source.trimEnd()).digest('hex'));
  assert.ok(p.html.includes(p.digest) && p.html.includes(doc.source.sha256));
  assert.match(p.html, /Oak &amp; &lt;img src=x&gt;/);
  assert.doesNotMatch(p.html, /<(?:script|img|form|iframe|object)\b|Later draft/i);
  assert.match(p.html, /457.2 mm/);
  const d = doc.source.design,
    part = d.parts[0];
  assert.ok(part);
  // A 3 in drop over the 12 in panel. Project independently of the editor transforms.
  const run = Math.sqrt(12 ** 2 - 3 ** 2);
  for (const [view, offset] of [
    ['top', 0],
    ['underside', d.panel.thickness],
  ] as const) {
    const svg = p.html.split('data-view="' + view + '"')[1]?.split('</svg>')[0];
    assert.ok(svg);
    const center = /<circle cx="([^"]+)" cy="([^"]+)"/.exec(svg);
    assert.ok(center);
    near(Number(center[1]), 1 + part.x);
    near(Number(center[2]), 1 + (part.y * run) / 12 - (offset * 3) / 12);
  }
  const side = p.html.split('data-view="side"')[1]?.split('</svg>')[0];
  const points = side
    ?.match(/data-shape="slab" points="([^"]+)"/)?.[1]
    ?.split(' ')
    .map((pair) => pair.split(',').map(Number));
  assert.ok(
    points?.some(
      ([x, y]) => x !== undefined && y !== undefined && Math.abs(x - (1 + run)) < 1e-9 && y === -3,
    ),
  );
  assert.match(p.html, /No layer measurements/);
  assert.match(p.html, /Physical inspection/);
});
void test('unplaced fixed deck keeps missing evidence unknown and rejects changed source identity', async () => {
  const base = await createEnclosure(
    {
      id: 'built-in',
      label: 'Fixed',
      mountingMode: 'cabinet-mounted',
      accessStrategy: 'unknown',
      datumLabel: 'Cabinet rail',
      body: { kind: 'cabinet-provided' },
      pose: null,
    },
    defaultDesign(),
  );
  const doc = (await previewEnclosureUpgrade(base)).after;
  const plan = await preparePlan(doc, 'in');
  assert.match(plan.html, /Cabinet rail/);
  assert.match(plan.html, /Panel placement unknown/);
  assert.doesNotMatch(plan.html, /data-shape="(slab|body|receiver)"|<circle /);
  assert.match(plan.html, /fixed deck/i);
  await assert.rejects(
    preparePlan({ ...doc, source: { ...doc.source, sha256: '0'.repeat(64) } }, 'in'),
  );
});
void test('inspection includes measured stock, rigid contact, service path and missing cable evidence', async () => {
  const d = await assembly();
  d.measurements.layers = {
    sourceSha256: d.source.sha256,
    slabInterpretation: 'structural-slab',
    construction: 'parallel-contiguous',
    slabMaterial: 'wood',
    above: [
      {
        id: 'clear',
        label: 'Clear cap',
        role: 'clear-cover',
        thickness: 0.125,
        coverage: { kind: 'full' },
      },
    ],
    below: [],
    clamps: [],
  };
  const face = { plane: 0, u: 2, v: 1, width: 3, depth: 2 };
  d.measurements.installation = {
    enclosureId: d.id,
    sourceSha256: d.source.sha256,
    datumLabel: d.datumLabel,
    allowance: 0,
    volumes: [],
    supports: [
      {
        kind: 'hard-contact',
        state: 'measured',
        id: 'foot',
        label: 'Fixed foot',
        role: 'load-bearing',
        axis: 'z',
        datum: face,
        mating: face,
      },
    ],
  };
  d.measurements.service = {
    bindings: [],
    closedSupportIds: ['foot'],
    motion: {
      kind: 'hinge',
      style: 'continuous',
      axis: 'x',
      pivotY: 1,
      pivotZ: 6,
      openDegrees: 90,
      stopDegrees: 105,
    },
    latchEngaged: 'unknown',
    holdOpen: 'unknown',
    pinchReview: 'unknown',
    cable: { state: 'unknown' },
  };
  const { html } = await preparePlan(d, 'in');
  for (const word of [
    'Clear cap',
    '0.875 in',
    'Fixed foot',
    '6 in²',
    '90°',
    'stop 105°',
    'Cable',
    'Unknown',
  ])
    assert.ok(html.includes(word), word);
});
void test('dock preserves repeated identities, measured gaps, obstruction and independent path conflicts', async () => {
  const dock = newDock();
  const d = await assembly();
  const source = await pinEnclosure(d);
  dock.sources.push(source);
  dock.receiver = {
    width: 41,
    depth: 16,
    height: 9,
    loss: margins(0),
    gap: margins(0),
    datum: 'Oak shelf',
    between: 0.5,
  };
  for (const x of [0.25, 20.75]) {
    const s = newSlot('Stick ' + x, source.digest);
    s.at.x = x;
    s.growth = margins(0);
    s.path = { face: 'front', distance: 16 };
    dock.slots.push(s);
  }
  dock.obstacles.push({
    id: 'rail',
    label: 'Front rail',
    box: { x: 1, y: 18, z: 1, width: 2, depth: 1, height: 1 },
  });
  const plan = await preparePlan(dock, 'in');
  assert.equal(plan.json, await serializeDock(dock));
  const metric = await preparePlan(dock, 'mm');
  assert.equal(metric.digest, plan.digest);
  assert.equal(metric.json, plan.json);
  assert.match(metric.html, /12\.7 mm/);
  for (const s of dock.slots) assert.ok(plan.html.includes(s.id));
  for (const word of [
    source.digest,
    d.source.sha256,
    'Front rail',
    '0.5 in',
    'Insertion and removal',
    'Conflict',
    'Stick 20.75',
  ])
    assert.ok(plan.html.includes(word), word);
  assert.match(plan.html, /data-shape="slot" points="0.25,0 20.25,0 20.25,14 0.25,14"/);
  assert.match(plan.html, /data-shape="path" points="0.25,0 20.25,0 20.25,30 0.25,30"/);
  assert.equal((await preparePlan(dock, 'in')).html, plan.html);
  await assert.rejects(preparePlan({ ...dock, sources: [] }, 'in'));
});
