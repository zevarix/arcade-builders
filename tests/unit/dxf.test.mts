import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPart, defaultDesign, normalizeDesign } from '../../.build/editor/model.mjs';
import type { Design } from '../../.build/editor/model.mjs';
import { buildDxfPackage } from '../../.build/editor/editor/dxf-model.mjs';
import { required } from '../tooling-helpers.mts';
import { dxfExample as example } from '../dxf-fixture.mts';

function tags(file: string): [number, string][] {
  const lines = file.trimEnd().split(/\r?\n/);
  assert.equal(lines.length % 2, 0);
  const pairs: [number, string][] = [];
  for (let i = 0; i < lines.length; i += 2)
    pairs.push([Number(required(lines[i])), required(lines[i + 1])]);
  return pairs;
}
function entities(file: string): [number, string][][] {
  const result: [number, string][][] = [];
  let current: [number, string][] | undefined,
    active = false;
  for (const pair of tags(file)) {
    if (pair[0] === 2 && pair[1] === 'ENTITIES') {
      active = true;
      continue;
    }
    if (!active) continue;
    if (pair[0] === 0) {
      if (current) result.push(current);
      if (pair[1] === 'ENDSEC') return result;
      current = [];
    }
    current?.push(pair);
  }
  throw Error('Missing ENTITIES section');
}
function field(e: [number, string][], code: number): string {
  return required(e.find(([k]) => k === code))[1];
}
function nums(e: [number, string][], code: number): number[] {
  return e.filter(([k]) => k === code).map(([, v]) => Number(v));
}
function close(a: number, b: number): void {
  assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);
}

void test('CAD package keeps through geometry, blind depths and reference evidence physically separate', () => {
  const design = example(),
    before = structuredClone(design);
  const result = buildDxfPackage(design, 'mm');
  assert.deepEqual(design, before);
  assert.deepEqual(buildDxfPackage(design, 'mm'), result);
  assert.equal(result.schedule.units, 'mm');
  assert.equal(result.schedule.origin, 'front-left; X right; Y toward rear; top-view XY');
  assert.equal(result.schedule.panel.thickness, 19.05);
  assert.deepEqual(result.schedule.omittedOpenings, [{ partId: 'c', label: 'Unknown bore' }]);
  assert.equal(result.files.length, 3);
  assert.equal(result.schedule.files.length, 3);
  const through = required(result.files[0]);
  assert.equal(through.name, 'through-mm.dxf');
  const e = entities(through.content);
  assert.equal(e.length, 5);
  assert.deepEqual(
    e.map((row) => field(row, 0)),
    ['LWPOLYLINE', 'CIRCLE', 'CIRCLE', 'LWPOLYLINE', 'CIRCLE'],
  );
  assert.deepEqual(
    e.map((row) => field(row, 8)),
    ['PANEL_OUTLINE', 'PRIMARY_OPENINGS', 'PRIMARY_OPENINGS', 'THROUGH_MOUNTS', 'THROUGH_MOUNTS'],
  );
  assert.equal(field(required(e[0]), 70), '1');
  assert.equal(nums(required(e[0]), 42).filter((n) => n > 0).length, 4);
  assert.equal(Math.max(...nums(required(e[0]), 10)), 457.2);
  assert.equal(Math.max(...nums(required(e[0]), 20)), 304.8);
  const first = required(e[1]);
  close(Number(field(first, 10)), 76.2);
  close(Number(field(first, 20)), 203.2);
  close(Number(field(first, 40)), (1.125 * 25.4) / 2);
  const slot = required(e[3]);
  assert.deepEqual(nums(slot, 42), [0, 1, 0, 1]);
  assert.equal(field(slot, 70), '1');
  assert.equal(new Set(e.map((row) => field(row, 5))).size, 5);
  const unitTag = tags(through.content).findIndex(([k, v]) => k === 9 && v === '$INSUNITS');
  assert.deepEqual(tags(through.content)[unitTag + 1], [70, '4']);
  assert.deepEqual(
    result.schedule.files.map((f) => f.depthFromUnderside),
    [null, 3.175, 6.35],
  );
  for (const [i, file] of result.files.entries()) {
    const rows = entities(file.content),
      schedule = required(result.schedule.files[i]);
    assert.equal(rows.length, schedule.operations.length);
    assert.deepEqual(
      rows.map((row) => field(row, 5)),
      schedule.operations.map((op) => op.handle),
    );
    assert.ok(
      rows.every(
        (row) => !['TEXT', 'MTEXT', 'LINE', 'IMAGE', 'HATCH', 'SPLINE'].includes(field(row, 0)),
      ),
    );
    if (i > 0) assert.ok(rows.every((row) => field(row, 8).startsWith('BLIND_')));
  }
  assert.match(result.schedule.fabricationReview, /Unknown openings omitted: 1/);
  assert.match(result.schedule.limitations.join(' '), /not.*toolpath/i);
});

void test('CAD output in inches and millimeters uses the same true rounded geometry', () => {
  const base = example();
  const i = buildDxfPackage(base, 'in'),
    m = buildDxfPackage(base, 'mm');
  for (const [n, file] of i.files.entries()) {
    const a = entities(file.content),
      b = entities(required(m.files[n]).content);
    for (const [j, entity] of a.entries()) {
      const other = required(b[j]);
      for (const code of [10, 20, 40]) {
        const av = nums(entity, code),
          bv = nums(other, code);
        assert.equal(av.length, bv.length);
        av.forEach((v, k) => close(v * 25.4, required(bv[k])));
      }
      assert.deepEqual(nums(entity, 42), nums(other, 42));
    }
  }
  // A circular outline, stadium and square must have no zero-length arcs.
  for (const [w, h, radius, count, kind] of [
    [8, 8, 4, 0, 'CIRCLE'],
    [12, 8, 4, 6, 'LWPOLYLINE'],
    [8, 12, 4, 6, 'LWPOLYLINE'],
    [8, 8, 0, 4, 'LWPOLYLINE'],
  ] as const) {
    const d = normalizeDesign({
      ...defaultDesign(),
      parts: [],
      groups: [],
      panel: { ...defaultDesign().panel, width: w, depth: h, radius },
    });
    const entity = required(entities(required(buildDxfPackage(d, 'in').files[0]).content)[0]);
    assert.equal(field(entity, 0), kind);
    if (count) {
      assert.equal(Number(field(entity, 90)), count);
      const xs = nums(entity, 10),
        ys = nums(entity, 20);
      for (let n = 0; n < count; n++)
        assert.ok(
          Math.hypot(
            required(xs[n]) - required(xs[(n + 1) % count]),
            required(ys[n]) - required(ys[(n + 1) % count]),
          ) > 1e-7,
        );
    }
  }
});

void test('CAD refuses conflicting actual cuts instead of clipping or adding guessed compensation', () => {
  const base = defaultDesign();
  const a = createPart('button', 'a', 4, 4, 'A');
  const b = { ...createPart('button', 'b', 5.125, 4, 'B') };
  const design = (parts: Design['parts']) =>
    normalizeDesign({ ...base, version: 6, parts, groups: [] });
  assert.throws(() => buildDxfPackage(design([a, b]), 'in'), /touch|overlap/i);
  assert.throws(
    () => buildDxfPackage(design([{ ...a, x: required(a.hole) / 2 }]), 'in'),
    /outline/i,
  );
  assert.throws(
    () =>
      buildDxfPackage(
        design([{ ...a, mounts: [{ kind: 'through', diameter: 0.25, offsetX: 0, offsetY: 0 }] }]),
        'in',
      ),
    /overlap|conflict/i,
  );
  assert.throws(
    () =>
      buildDxfPackage(
        design([
          {
            ...a,
            recess: { diameter: 2, depth: 0.2, offset: { x: 0.1, y: 0 } },
            mounts: [{ kind: 'blind', diameter: 0.2, offsetX: 0.8, offsetY: 0, depth: 0.1 }],
          },
        ]),
        'in',
      ),
    /overlap|conflict/i,
  );
  assert.throws(
    () =>
      buildDxfPackage(
        design([
          {
            ...a,
            mounts: [
              {
                kind: 'through',
                diameter: 0.25,
                offsetX: 2,
                offsetY: 0,
                slot: { length: 0.25000000001, angle: 12 },
              },
            ],
          },
        ]),
        'in',
      ),
    /precision/i,
  );
  assert.throws(() => buildDxfPackage({ ...base, version: 13 }, 'in'));
  // Visible flanges can overlap even when actual through contours don't.
  const advisory = buildDxfPackage(design([a, { ...b, x: 5.2 }]), 'in');
  assert.match(advisory.schedule.advisories.join(' '), /overlap/i);
});

void test('blind slot, pocket and label metadata never leak into through-cut DXF', () => {
  const base = defaultDesign();
  const part = {
    ...createPart('button', 'a', 4, 4, 'Slot title Ω 0 EOF'),
    mounts: [
      {
        kind: 'blind' as const,
        diameter: 0.25,
        offsetX: 3,
        offsetY: 1,
        depth: 0.125,
        slot: { length: 1, angle: 135 },
      },
    ],
  };
  const d = normalizeDesign({
    ...base,
    version: 6,
    parts: [part],
    groups: [],
    pockets: [
      {
        id: 'stadium',
        label: 'Off-center stadium',
        x: 12.13,
        y: 8.57,
        width: 2.2,
        height: 4,
        radius: 1.1,
        depth: 0.25,
      },
      {
        id: 'circle',
        label: 'Circle',
        x: 12.17,
        y: 3.43,
        width: 2,
        height: 2,
        radius: 1,
        depth: 0.375,
      },
    ],
  });
  const result = buildDxfPackage(d, 'in');
  assert.equal(entities(required(result.files[0]).content).length, 2);
  assert.equal(result.files.length, 4);
  assert.deepEqual(
    nums(required(entities(required(result.files[1]).content)[0]), 42),
    [0, 1, 0, 1],
  );
  const stadium = required(entities(required(result.files[2]).content)[0]);
  assert.equal(field(stadium, 90), '6');
  const circle = required(entities(required(result.files[3]).content)[0]);
  assert.equal(field(circle, 0), 'CIRCLE');
  assert.equal(Number(field(circle, 10)), 12.17);
  for (const file of result.files)
    assert.doesNotMatch(file.content, /Ω|Slot title|Off-center stadium/);
  assert.match(JSON.stringify(result.schedule), /Slot title Ω/);
  const almostThrough = normalizeDesign({
    ...d,
    pockets: [{ ...required(d.pockets?.[0]), depth: 0.74999999 }],
  });
  assert.throws(() => buildDxfPackage(almostThrough, 'in'), /precision/i);
});

void test('DXF rejects ambiguous precision, invalid units and conflicting rounded pocket geometry', () => {
  const base = defaultDesign();
  const panel = { ...base.panel, width: 8, depth: 8, radius: 4 - 1e-9 };
  assert.throws(
    () => buildDxfPackage({ ...base, panel, parts: [], groups: [] }, 'mm'),
    /precision/i,
  );
  assert.throws(() => buildDxfPackage(base, 'cm' as 'in'), /units/i);
  const d = normalizeDesign({
    ...base,
    version: 4,
    parts: [],
    groups: [],
    pockets: [
      { id: 'a', label: 'First', x: 4, y: 4, width: 2, height: 2, radius: 0.2, depth: 0.125 },
      {
        id: 'b',
        label: 'Second',
        x: 10,
        y: 8,
        width: 2,
        height: 2,
        radius: 0.2,
        depth: 0.12500000000001,
      },
    ],
  });
  assert.throws(() => buildDxfPackage(d, 'in'), /depth separation/i);
  const colliding = normalizeDesign({
    ...d,
    pockets: [required(d.pockets?.[0]), { ...required(d.pockets?.[1]), x: 5, y: 4, depth: 0.25 }],
  });
  assert.throws(() => buildDxfPackage(colliding, 'in'), /overlap|conflict/i);
});
