import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cabinetCodec, newCabinet, setPitch } from '../../.build/editor/editor/cabinet-model.mjs';
import { createEnclosure, enclosureDigest } from '../../.build/editor/editor/enclosure-model.mjs';
import { newWorkshop } from '../../.build/editor/editor/ready-record.mjs';
import { useWorkshop } from '../../.build/editor/editor/ready-storage.mjs';
import {
  cabinetPlan,
  cabinetSnapshot,
  stockSchedule,
} from '../../.build/editor/editor/sheet-plan.mjs';
import { required } from '../tooling-helpers.mts';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { current } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { newDock, newSlot, pinEnclosure, margins } from '../../.build/editor/editor/dock-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { fitMount } from '../../.build/editor/editor/mount-fit.mjs';
import { blankForm } from '../../.build/editor/editor/form-model.mjs';
import { controllerSections } from '../../.build/editor/editor/sheet-views.mjs';
import { equipmentExample, newModule } from '../../.build/editor/editor/equipment-model.mjs';
import { emptyReview, newContact } from '../../.build/editor/editor/review-model.mjs';

void test('sheet pairs a safe inspection record with the exact editable design', async () => {
  const c = { ...(await newCabinet(true)), label: 'Rock & roll <test> "屋" 🔧' };
  const json = await cabinetCodec.serialize(c);
  const html = await cabinetPlan(c, 'mm');
  assert.ok(html.includes(await enclosureDigest(json.trimEnd())));
  assert.match(html, /Rock &amp; roll &lt;test&gt; &quot;屋&quot; 🔧/);
  assert.doesNotMatch(html, /<script\b/i);
  const href = required(/href="data:application\/json;charset=utf-8,([^"]+)"/.exec(html)?.[1]);
  const file = decodeURIComponent(href);
  assert.equal(file, json);
  assert.deepEqual(await cabinetCodec.parse(file), c);
  assert.match(html, /Physical inspection/);
  assert.match(html, /Finished stock/);
  assert.match(html, /977\.9 mm/);
  assert.match(html, /1828\.8 mm/);
  assert.ok(html.includes('1000 mm'));
});

const near = (a: number | null, b: number) =>
  assert.ok(Math.abs(required(a) - b) < 1e-7, String(a) + ' vs ' + String(b));
function drawnPitch(output: string, shape: 'mount' | 'play', index: number) {
  const segments = Array.from(
    output.matchAll(/<polyline points="([^"]+)" data-shape="(mount|play)"/g),
  ).filter((match) => match[2] === shape);
  const line = required(required(segments[index])[1]).split(/[ ,]/).map(Number);
  const run = required(line[2]) - required(line[0]);
  const drop = required(line[3]) - required(line[1]);
  assert.ok(run > 0);
  return (Math.atan2(drop, run) * 180) / Math.PI;
}

async function sloped(fixed: boolean) {
  const design = defaultDesign();
  const basic = await createEnclosure(
    {
      id: 'angled',
      label: 'Inclined deck',
      datumLabel: 'Rear left',
      mountingMode: fixed ? 'cabinet-mounted' : 'dockable',
      accessStrategy: 'hinged-top',
      body: fixed
        ? { kind: 'cabinet-provided' }
        : {
            kind: 'rectangular',
            width: 18,
            depth: 12,
            rearTop: 3,
            frontTop: 3,
            wallThickness: null,
            baseThickness: null,
            usableInterior: null,
          },
      pose: {
        x: 0,
        y: 0,
        zRear: 3.75,
        zFront: 3.75 - design.panel.depth * Math.sin((3 * Math.PI) / 180),
      },
    },
    design,
  );
  return current(basic);
}

void test('frozen fixed deck and independently seated stations retain true lengths, pitch and supporting height after JSON reload', async () => {
  const c = await newCabinet(true),
    alpha = (4.125 * Math.PI) / 180,
    beta = (3 * Math.PI) / 180,
    shell = setPitch(c.shell, 4.125);
  const pinned = await pinEnclosure(await sloped(false));
  const dock = newDock();
  dock.receiver = {
    datum: 'Receiver',
    width: 37,
    depth: 12,
    height: 5,
    loss: margins(0),
    gap: margins(0),
    between: 0.25,
  };
  dock.sources.push(pinned);
  for (const [label, x, y] of [
    ['A', 0.25, 0],
    ['B', 18.75, 0.5],
  ] as const) {
    const slot = newSlot(label, pinned.digest);
    slot.at.x = x;
    slot.at.y = y;
    slot.growth = margins(0);
    dock.slots.push(slot);
  }
  for (const source of [await sloped(true), dock]) {
    const mount = await mountSource(source, shell);
    const form = { ...blankForm('bartop'), supportHeight: 22 };
    const review = { ...emptyReview(), contacts: [{ ...newContact('foot'), height: 2 }] };
    const saved = await cabinetCodec.serialize({
      ...c,
      schemaVersion: 7,
      shell,
      mount,
      form,
      review,
    });
    const restored = await cabinetCodec.parse(saved);
    const geometry = required(fitMount(restored.shell, required(restored.mount)));
    const sections = controllerSections(restored, geometry);
    const docked = source.kind === 'arcade-builders-dock';
    assert.equal(sections.length, docked ? 2 : 1);
    const output = await cabinetPlan(restored, 'in');
    assert.ok(output.includes(mount.digest));
    if (docked) assert.ok(output.includes(pinned.digest));
    assert.match(output, /7\.125°/);
    assert.equal(output.split('data-view="controller"').length - 1, sections.length);
    for (const [index, section] of sections.entries()) {
      const { play, mount: face, pitch } = section;
      const rear = 24 + 36 - index * 0.5 * Math.sin(alpha);
      const depth = docked ? 12 : 12 * Math.cos(beta);
      near(face.rearHeight, rear);
      near(face.frontHeight, rear - depth * Math.sin(alpha));
      near(face.run, depth * Math.cos(alpha));
      near(face.length, depth);
      near(pitch, 7.125);
      near(drawnPitch(output, 'mount', index), 4.125);
      near(drawnPitch(output, 'play', index), 7.125);
      const top = required(play);
      near(top.rearHeight, rear + 3.75 * Math.cos(alpha));
      near(top.frontHeight, rear + 3.75 * Math.cos(alpha) - 12 * Math.sin(alpha + beta));
      near(top.run, 12 * Math.cos(alpha + beta));
      near(top.length, 12);
    }
    const noCounter = { ...restored, form: blankForm('bartop') };
    assert.equal(required(controllerSections(noCounter, geometry)[0]).mount.rearHeight, null);
  }
});

void test('finished spans respect independent side stock, face slopes, module identity and missing inputs', async () => {
  const c = await newCabinet(true);
  const shell = { ...c.shell, left: 0.875, right: 0.625 };
  const equipment = equipmentExample();
  const module = newModule('audio');
  module.label = 'Amplifier <A>';
  equipment.modules.push(module);
  const doc = { ...c, shell, equipment, schemaVersion: 4 as const };
  const stock = stockSchedule(doc);
  assert.equal(stock.length, 10);
  near(required(stock.find((row) => row.key === 'right')).thickness, 0.625);
  const deck = required(stock.find((row) => row.key === 'deck'));
  near(deck.width, 37);
  near(deck.span, Math.sqrt(144 + 2.25));
  const plan = await cabinetPlan(doc, 'in');
  assert.match(plan, /Amplifier &lt;A&gt;/);
  assert.ok(plan.includes(module.id));
  assert.match(plan, /Unknown/);
  assert.ok(plan.includes('points="0,72 28,72 28,37.5 16,36 12,10 18,8 18,0 0,0"'));
  assert.ok(plan.includes('points="0,0 38.5,0 38.5,28 0,28"'));
  const blank = await cabinetPlan(await newCabinet(false), 'in');
  assert.match(blank, /Missing shell dimensions/);
  assert.doesNotMatch(blank, /data-view=|NaN|undefined|Infinity/);
});

void test('Standalone drawings keep private stock decisions out and retire nominal counts only for the matching workshop', async () => {
  const { doc, digest } = await cabinetSnapshot(await newCabinet(true));
  const w = newWorkshop(doc, digest);
  required(w.parts[2]).source = 'Sensitive workshop supplier';
  useWorkshop(w);
  try {
    const drawing = await cabinetPlan(doc, 'in');
    assert.match(drawing, /Drawing dimensions/);
    assert.match(drawing, /Cabinet → Workshop Ready → Shop packet ZIP/);
    assert.doesNotMatch(
      drawing,
      /Sensitive workshop supplier|Blank groups|Held faces|Shell and fitted components/,
    );
    const other = await cabinetPlan({ ...doc, label: 'Another revision' }, 'in');
    assert.match(other, /Blank groups/);
    assert.doesNotMatch(other, /Sensitive workshop supplier/);
  } finally {
    useWorkshop();
  }
});
