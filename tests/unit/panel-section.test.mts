import assert from 'node:assert/strict';
import { test } from 'node:test';
import { at } from '../../.build/editor/model.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import {
  intersect,
  panelSection,
  sectionCenter,
} from '../../.build/editor/editor/panel-section-model.mjs';
import { dxfExample } from '../dxf-fixture.mts';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b);
for (const [unit, k] of [
  ['in', 1],
  ['mm', 25.4],
] as const) {
  void test(
    'Section separates floor, through opening, blind hole and grouped pocket in ' + unit,
    () => {
      const { schedule: s } = buildDxfPackage(dxfExample(), unit);
      const before = JSON.stringify(s);
      for (const [distance, expected] of [
        [5e-10, false],
        [5e-8, true],
      ] as const) {
        const slice = panelSection(s, 'x', (3 + distance) * k);
        assert.equal(
          slice.cuts.some((c) => c.label === 'Blind group pocket'),
          expected,
        );
      }
      const across = panelSection(s, 'x', 8 * k);
      assert.equal(across.cuts.length, 2);
      assert.deepEqual(
        across.bands.map((b) => Math.round((1000 * b.remaining) / k)),
        [750, 500, 0, 500, 750],
      );
      near(at(across.bands, 1).start / k, 3.125 - Math.sqrt(1 - 0.125 ** 2));
      near(at(across.bands, 3).end / k, 3.125 + Math.sqrt(1 - 0.125 ** 2));
      const along = panelSection(s, 'y', 3 * k);
      const bore = along.cuts.find((c) => c.depth !== null && Math.abs(c.depth / k - 0.125) < 1e-8);
      assert.ok(bore);
      near(bore.start / k, 4.9);
      near(bore.end / k, 5.1);
      assert.ok(along.bands.some((b) => Math.abs(b.remaining / k - 0.625) < 1e-8));
      const group = panelSection(s, 'x', 4 * k);
      near(at(group.cuts, 0).start / k, 8.625);
      near(at(group.cuts, 0).end / k, 11.625);
      assert.ok(group.bands.some((b) => b.remaining === 0));
      const edge = panelSection(s, 'x', 4.9 * k);
      near(at(edge.cuts, 0).end / k, 11.375 + 0.2);
      const corner = panelSection(s, 'x', 0.3 * k);
      near(corner.outline.start / k, 0.15);
      near(corner.outline.end / k, 17.85);
      assert.equal(corner.bands.length, 1);
      assert.equal(JSON.stringify(s), before);
    },
  );
  void test('Rotated slot ends and both center sections in ' + unit, () => {
    const { schedule: s } = buildDxfPackage(dxfExample(), unit);
    const slot = s.files
      .flatMap((f) => f.operations)
      .find((o) => o.source.kind === 'mount' && o.geometry.kind === 'LWPOLYLINE');
    assert.ok(slot);
    const g = slot.geometry;
    near(sectionCenter(g, 'x') / k, 9);
    near(sectionCenter(g, 'y') / k, 6);
    // A 30 degree slot crosses its minor diameter at oblique angles.
    const along = intersect(g, 'x', 9 * k),
      across = intersect(g, 'y', 6 * k);
    assert.ok(along && across);
    near((along.end - along.start) / k, 0.25 / Math.sin(Math.PI / 6));
    near((across.end - across.start) / k, 0.25 / Math.cos(Math.PI / 6));
    const high = 9 + 0.625 * 0.5;
    const cap = intersect(g, 'x', (high + 0.12) * k);
    assert.ok(cap);
    near((cap.end - cap.start) / k, 2 * 0.035);
    assert.equal(intersect(g, 'x', (high + 0.125) * k), undefined);
  });
}
void test('Sections reject invalid coordinates, handle circular panels and ignore grazing contours', () => {
  const design = dxfExample(),
    { schedule: s } = buildDxfPackage(design, 'in');
  for (const n of [Number.NaN, Infinity, -0.5, 0, 12])
    assert.throws(() => panelSection(s, 'x', n), /inside/);
  assert.equal(
    panelSection(s, 'x', 3).cuts.some((c) => c.label === 'Blind group pocket'),
    false,
  );
  const { schedule: c } = buildDxfPackage(
    {
      ...design,
      panel: { ...design.panel, width: 8, depth: 8, radius: 4 },
      groups: [],
      parts: [],
      pockets: [],
    },
    'in',
  );
  near(panelSection(c, 'x', 1).outline.start, 4 - Math.sqrt(7));
});
