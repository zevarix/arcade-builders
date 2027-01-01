import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { guide, mountedPieces } from '../../.build/editor/editor/exploded-model.mjs';
import {
  assemblyLayer,
  assemblyScene,
  diagram,
} from '../../.build/editor/editor/exploded-view.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { required } from '../tooling-helpers.mts';

void test('All 51 guided assemblies seat earlier groups, introduce only the current group and preserve their source revision', async () => {
  assert.equal(legends.length, 51);
  for (const legend of legends) {
    const cabinet = await buildLegend(legend);
    const g = guide(cabinet, 'in');
    const source = structuredClone({ cabinet, g });
    const seen = new Set<string>();
    for (const [phase, step] of g.steps.entries()) {
      const current = step.parts.filter((p) => p.faces.length).map((p) => p.code);
      const key = current.slice(0, 1);
      const scene = assemblyScene(g, key, false, { phase });
      assert.deepEqual(
        scene.filter((row) => row.prior).map((row) => row.p.code),
        [...seen],
        legend.id,
      );
      assert.deepEqual(
        scene.filter((row) => !row.prior).map((row) => row.p.code),
        current,
        legend.id,
      );
      for (const code of current) seen.add(code);
      const picture = diagram(g, 70, 32, key, false, { phase, tilt: 19 });
      assert.doesNotMatch(picture, /NaN|undefined|Infinity/, legend.id);
      assert.deepEqual(
        new Set([...picture.matchAll(/data-piece="([^"]+)"/g)].map((m) => m[1])),
        seen,
        legend.id,
      );
      assert.ok(
        [...picture.matchAll(/data-callout="([^"]+)"/g)].every((m) =>
          current.includes(required(m[1])),
        ),
        legend.id,
      );
    }
    assert.equal(seen.size, g.parts.filter((p) => p.faces.length).length, legend.id);
    assert.deepEqual({ cabinet, g }, source, legend.id);
  }
});

void test('Every paired dock maps two independent panels and cases to the source slot, even when both slots share an enclosure', async () => {
  for (const id of ['dock', 'dock-32', 'dock-43']) {
    const c = await buildLegend(required(legends.find((l) => l.id === id)));
    const dock = structuredClone(required(c.mount).source);
    assert.equal(dock.kind, 'arcade-builders-dock');
    const [left, right] = dock.slots;
    assert.ok(left && right);
    right.digest = left.digest;
    dock.sources = dock.sources.filter((s) => s.digest === left.digest);
    c.mount = await mountSource(dock, c.shell);
    const g = guide(c, 'mm');
    const rows = mountedPieces(c);
    assert.equal(new Set(rows.map((row) => row.slotId)).size, 2);
    assert.deepEqual(
      rows.map((row) => row.code),
      g.parts.filter((p) => p.code.startsWith('M')).map((p) => p.code),
    );
    for (const [index, slot] of dock.slots.entries()) {
      const mounted = rows.filter((row) => row.slotId === slot.id);
      assert.deepEqual(
        mounted.map((row) => row.solid.kind),
        ['panel', 'case'],
      );
      for (const { slotIndex, code, item, solid } of mounted) {
        assert.equal(slotIndex, index);
        const part = required(g.parts.find((p) => p.code === code));
        assert.equal(part.name, item.label + ' · ' + solid.label);
        assert.deepEqual(part.faces.slice(0, 2).flat(), solid.points);
        const isolated = diagram(g, 0, 0, [code], true, { tilt: 90 });
        assert.match(isolated, new RegExp('data-callout="' + code + '"'));
        assert.deepEqual(
          new Set([...isolated.matchAll(/data-piece="([^"]+)"/g)].map((m) => m[1])),
          new Set([code]),
        );
        assert.equal(
          isolated.match(/data-symbol="control"/g)?.length ?? 0,
          solid.kind === 'panel' ? item.e.source.design.parts.length : 0,
        );
      }
    }
  }
});

void test('Orthographic projections use the original inch coordinates at zero separation regardless of display units', async () => {
  const c = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const g = guide(c, 'in');
  const flags = { tilt: 0, callouts: false };
  const front = diagram(g, 0, 0, ['1'], false, flags);
  assert.equal(front, diagram(guide(c, 'mm'), 0, 0, ['1'], false, flags));
  const atHome = {
    ...g,
    parts: g.parts.map((p) => ({ ...p, direction: [0, 0, 0] as [number, number, number] })),
  };
  assert.equal(front, diagram(atHome, 100, 0, ['1'], false, flags));
  assert.notEqual(front, diagram(g, 100, 0, ['1'], false, flags));
  assert.notEqual(front, diagram(g, 0, 0, ['1'], false, { ...flags, tilt: 90 }));
  assert.doesNotMatch(front, /data-callout/);
  const refs = g.parts.filter((p) => assemblyLayer(p) === 'References');
  assert.deepEqual(
    refs.map((p) => p.code),
    ['7', '8', 'D'],
  );
  const hidden = diagram(g, 86, 32, ['D'], false, { hidden: new Set(['References']) });
  assert.doesNotMatch(hidden, /data-(?:piece|callout)="(?:7|8|D)"/);
  const detail = diagram(g, 86, 32, ['D'], true, {});
  assert.match(detail, /stroke-dasharray="6 4"/);
  assert.equal(required(refs.find((p) => p.code === 'D')).faces.length, 1);
});

void test('Missing measurements never acquire a position, and imported part names cannot insert SVG', async () => {
  const empty = guide(await newCabinet(false), 'in');
  assert.match(diagram(empty, 86, 32, ['1'], false, {}), /No positioned parts/);
  const g = guide(await newCabinet(true), 'in');
  required(g.parts[0]).name = '</title><script>alert(1)</script>';
  const drawing = diagram(g, 86, 32, ['1'], true, {});
  assert.doesNotMatch(drawing, /<script/);
  assert.match(drawing, /&lt;script&gt;/);
});
