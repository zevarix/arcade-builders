import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cabinetCodec, newCabinet } from './.build/editor/editor/cabinet-model.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { stockSchedule } from './.build/editor/editor/sheet-plan.mjs';
import { reviewExample } from './.build/editor/editor/review-model.mjs';
import { guide } from './.build/editor/editor/exploded-model.mjs';
import { diagram, guidePage } from './.build/editor/editor/exploded-view.mjs';
import { required } from './tests/tooling-helpers.mts';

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
  assert.equal(g.parts.filter((p) => p.name.includes('caster')).length, 4);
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
