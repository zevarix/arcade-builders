import assert from 'node:assert/strict';
import { test } from 'node:test';
import { template } from '../../.build/editor/editor/construction-model.mjs';
import {
  cabinetCodec,
  cabinetVersion,
  newCabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { stockSchedule } from '../../.build/editor/editor/sheet-plan.mjs';
import { reviewExample } from '../../.build/editor/editor/review-model.mjs';
import { guide } from '../../.build/editor/editor/exploded-model.mjs';
import { diagram, guidePage } from '../../.build/editor/editor/exploded-view.mjs';
import { required } from '../tooling-helpers.mts';

void test('guide uses perimeter order, return points and measured side stock at the original datums', async () => {
  const c = structuredClone(await newCabinet(true));
  c.shell = {
    ...c.shell,
    base: 22,
    returns: [
      { y: 22, z: 30 },
      { y: 28, z: 30 },
    ],
    right: 0.5,
  };
  const initial = structuredClone(c);
  const g = guide(c, 'in');
  const part = (code: string) => required(g.parts.find((p) => p.code === code));
  assert.equal(part('1').name, 'Left side');
  assert.equal(part('2').faces[1]?.[0]?.x, 38);
  assert.equal(part('1').faces[0]?.length, 10);
  assert.equal(part('1').faces[0]?.[2]?.y, 22);
  assert.equal(part('1').faces[0]?.[3]?.y, 28);
  assert.equal(part('5').name, 'Front return 1');
  assert.match(part('5').detail, /37.25 in × 6 in/);
  assert.deepEqual(part('5').faces[0]?.[0], { x: 0.75, y: 22, z: 30 });
  assert.equal(g.parts.length, stockSchedule(c).length);
  assert.notEqual(diagram(g, 0, 30, ['5']), diagram(g, 100, 30, ['5']));
  assert.notEqual(diagram(g, 100, 30, ['5']), diagram(g, 100, -30, ['5']));
  assert.deepEqual(c, initial);
});

void test('incomplete geometry stays off the drawing and the guide still lists the measurements needed', async () => {
  const g = guide(await newCabinet(false), 'mm');
  assert.ok(g.parts.every((p) => !p.faces.length));
  assert.match(g.parts[0]?.detail ?? '', /Unknown/);
  const html = guidePage(g, 'Blank', 'b'.repeat(64));
  assert.match(html, /not drawn/i);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

void test('paired docks retain their independent solids, support labels, service records and revision in the offline guide', async () => {
  const c = await buildLegend(required(legends.find((l) => l.id === 'dock-43')));
  const g = guide(c, 'mm');
  assert.equal(
    g.parts.filter((p) => p.code.startsWith('A') && p.name.includes('caster')).length,
    4,
  );
  assert.equal(
    g.parts.filter((p) => p.code.startsWith('R') && p.name.includes('caster backing')).length,
    2,
  );
  for (const id of ['Player 1', 'Player 2']) {
    assert.ok(
      g.parts.some((p) => p.name.startsWith(id) && p.name.includes('Case') && p.faces.length),
    );
    assert.ok(
      g.parts.some((p) => p.name.startsWith(id) && p.name.includes('slab') && p.faces.length),
    );
  }
  assert.ok(g.parts.some((p) => p.name === 'Display housing' && p.faces.length));
  assert.equal(g.parts.length, new Set(g.parts.map((p) => p.code)).size);
  assert.deepEqual(guide(await cabinetCodec.parse(await cabinetCodec.serialize(c)), 'mm'), g);
  c.review = reviewExample();
  const first = required(c.accessories?.[0]);
  first.label = '<img onerror=alert(1)>';
  const page = guidePage(guide(c, 'mm'), '<script>', 'a'.repeat(64));
  assert.match(page, /&lt;img onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(page, /<script|<img|<iframe|NaN|undefined|Infinity/);
  assert.match(page, /aaaaaaaaaaaaaaaaaaaa/);
  // The first mounted item belongs to a single printed key, even when a
  // revision has additional controller and service pages.
  assert.equal(
    page.match(/data-piece="M1"/g)?.length,
    required(g.parts.find((p) => p.code === 'M1')).faces.length,
  );
  assert.match(page, /1155.7 mm/);
  assert.match(page, /95°/);
  assert.ok((page.match(/<svg /g) ?? []).length >= 5);
});

void test('every Legend provides finite diagrams and uniquely identified controls or mounted assemblies', async () => {
  for (const l of legends) {
    const g = guide(await buildLegend(l), 'in');
    assert.equal(g.parts.length, new Set(g.parts.map((p) => p.code)).size, l.title);
    const d = diagram(g, 72, -33, ['1']);
    assert.doesNotMatch(d, /NaN|Infinity|undefined/, l.title);
    assert.match(d, /data-piece="1"/, l.title);
    if (l.controls !== 'none' && l.controls !== 'dock')
      assert.ok(
        g.parts.some((p) => p.name === 'Shared panel' && p.faces.length),
        l.title,
      );
  }
});

void test('support parts use the inside width and the true cleat orientation in the guide and print', async () => {
  const c = structuredClone(await newCabinet(true));
  const cleat = template('right', 'cleat');
  cleat.direction = 'along';
  c.construction = { stock: {}, operations: [cleat] };
  c.rails = [{ label: 'Rear <tie>', y: 2, z: 20, depth: 0.75, height: 2.5 }];
  c.schemaVersion = cabinetVersion(c);
  const g = guide(await cabinetCodec.parse(await cabinetCodec.serialize(c)), 'in');
  const step = required(g.steps.find((s) => s.title === 'Dry-fit the supports'));
  assert.equal(step.parts.length, 2);
  const rail = required(step.parts.find((p) => p.detail.includes('Cross rail')));
  const vertical = required(step.parts.find((p) => p.detail.includes('Side cleat')));
  assert.match(rail.detail, /37 in × 0.75 in × 2.5 in/);
  assert.match(vertical.detail, /0.75 in × 1.5 in × 8 in/);
  assert.deepEqual(rail.faces[0]?.[0], { x: 0.75, y: 2, z: 20 });
  assert.deepEqual(rail.faces[1]?.[2], { x: 37.75, y: 2.75, z: 22.5 });
  assert.deepEqual(vertical.faces[0]?.[0], { x: 37, y: 1, z: 1 });
  assert.equal(rail.faces.length, 6);
  assert.equal(vertical.faces.length, 6);
  assert.equal(g.parts.length, new Set(g.parts.map((p) => p.code)).size);
  const page = guidePage(g, 'Test', 'a'.repeat(64));
  assert.match(page, /Rear &lt;tie&gt;/);
  assert.doesNotMatch(page, /<tie>/);
  assert.ok(page.includes('data-piece="' + rail.code + '"'));
  c.shell.width = 40;
  assert.match(required(guide(c, 'mm').parts.find((p) => p.code === rail.code)).detail, /977.9 mm/);
  c.shell.left = null;
  const incomplete = guide(c, 'in');
  const unplaced = required(incomplete.parts.find((p) => p.code === rail.code));
  assert.equal(unplaced.faces.length, 0);
  assert.match(unplaced.detail, /Not drawn.*Unknown/);
  assert.ok(
    incomplete.steps.some((s) => s.checks.some((check) => check.startsWith(rail.code + ' · '))),
  );
  assert.doesNotMatch(guidePage(incomplete, 'Test', 'b'.repeat(64)), /NaN|Infinity|undefined/);
});
