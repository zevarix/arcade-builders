import {
  applyGroupLayout,
  groupLayoutSlots,
  supportsGroupLayout,
  GROUP_LAYOUTS,
} from '../../.build/editor/layout-model.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import {
  normalizeDesign,
  defaultDesign,
  createPart,
  createGroup,
  deletePart,
  setGroupMember,
  movePart,
} from '../../.build/editor/model.mjs';
import { svgDocument } from '../../.build/editor/svg-model.mjs';
import type { Design, ComponentKind } from '../../.build/editor/model.mjs';
import { component, required } from '../tooling-helpers.mts';

// Reproduce failures with the seed/path printed by fast-check.
// Keep each property bounded; no external I/O or user collection data.
const seed = Number(process.env['FUZZ_SEED'] ?? 531216);
if (!Number.isSafeInteger(seed) || seed < -2147483648 || seed > 2147483647)
  throw Error('FUZZ_SEED must be a signed 32-bit integer');
const options = { numRuns: 300, seed };
const numberOf = (min: number, max: number) => fc.integer({ min, max }).map((n) => n / 100);
const kinds = fc.constantFrom<ComponentKind>('stick', 'button', 'auxiliary');
const labels = fc
  .string({ minLength: 1, maxLength: 24, unit: 'grapheme' })
  .map((s) => 'Part ' + s)
  .filter((s) => s.length <= 60);
const color = fc
  .integer({ min: 0, max: 0xffffff })
  .map((n) => '#' + n.toString(16).padStart(6, '0'));

const designs = fc
  .record({
    width: numberOf(400, 6000),
    depth: numberOf(400, 6000),
    radiusFraction: numberOf(0, 100),
    thickness: numberOf(13, 200),
    color,
    trim: color,
    parts: fc.array(
      fc.record({
        kind: kinds,
        label: labels,
        x: numberOf(-10000, 10000),
        y: numberOf(-10000, 10000),
        diameter: numberOf(25, 800),
        holeFraction: numberOf(0, 100),
        color,
        rim: color,
        group: fc.integer({ min: 0, max: 3 }),
      }),
      { maxLength: 20 },
    ),
  })
  .map((raw) => {
    const parts = raw.parts.map((p, i) => ({
      ...createPart(p.kind, 'part-' + i, p.x, p.y, p.label),
      diameter: p.diameter,
      hole: 0.125 + (p.diameter - 0.125) * p.holeFraction,
      color: p.color,
      rim: p.rim,
    }));
    const groups = [1, 2, 3].map((g) => ({
      id: 'group-' + g,
      label: 'Group ' + g,
      members: parts.filter((_, i) => raw.parts[i]?.group === g).map((p) => p.id),
    }));
    const design: Design = {
      version: 1,
      panel: {
        width: raw.width,
        depth: raw.depth,
        thickness: raw.thickness,
        radius: (Math.min(raw.width, raw.depth) / 2) * raw.radiusFraction,
        color: raw.color,
        trim: raw.trim,
      },
      parts,
      groups,
    };
    return design;
  });

void test('fuzz: valid designs survive JSON normalization without mutation', async () => {
  await fc.assert(
    fc.property(designs, (design) => {
      const original = structuredClone(design);
      const normalized = normalizeDesign(JSON.parse(JSON.stringify(design)) as unknown);
      assert.deepEqual(normalized, design);
      assert.deepEqual(normalizeDesign(normalized), normalized);
      assert.deepEqual(design, original);
      const ids = new Set(normalized.parts.map((p) => p.id));
      const members = normalized.groups.flatMap((g) => g.members);
      assert.equal(new Set(members).size, members.length);
      assert.ok(members.every((id) => ids.has(id)));
    }),
    options,
  );
});

void test('fuzz: arbitrary JSON is rejected or produces a canonical, round-trippable design', async () => {
  await fc.assert(
    fc.property(fc.jsonValue({ maxDepth: 4 }), (raw) => {
      let accepted: Design;
      try {
        accepted = normalizeDesign(raw);
      } catch (error) {
        assert.ok(error instanceof Error);
        return;
      }
      assert.equal(accepted.version, 1);
      assert.ok(accepted.parts.length <= 100 && accepted.groups.length <= 100);
      assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(accepted)) as unknown), accepted);
    }),
    options,
  );
});

void test('fuzz: malformed dimensions, IDs, memberships and colors fail closed', async () => {
  await fc.assert(
    fc.property(
      designs,
      fc.constantFrom(
        'width',
        'radius',
        'hole',
        'color',
        'duplicate',
        'missing-member',
        'duplicate-member',
        'kind',
      ),
      (design, defect) => {
        const base = normalizeDesign({
          ...design,
          parts: [createPart('button', 'probe', 2, 2)],
          groups: [],
        });
        let raw: unknown;
        switch (defect) {
          case 'width':
            raw = { ...base, panel: { ...base.panel, width: 61 } };
            break;
          case 'radius':
            raw = {
              ...base,
              panel: {
                ...base.panel,
                radius: Math.min(base.panel.width, base.panel.depth) / 2 + 1,
              },
            };
            break;
          case 'hole':
            raw = { ...base, parts: [{ ...required(base.parts[0]), hole: 8 }] };
            break;
          case 'color':
            raw = { ...base, parts: [{ ...required(base.parts[0]), color: '" onload="bad' }] };
            break;
          case 'duplicate':
            raw = { ...base, parts: [...base.parts, ...base.parts] };
            break;
          case 'missing-member':
            raw = { ...base, groups: [{ id: 'g', label: 'G', members: ['missing'] }] };
            break;
          case 'duplicate-member':
            raw = { ...base, groups: [{ id: 'g', label: 'G', members: ['probe', 'probe'] }] };
            break;
          case 'kind':
            raw = { ...base, parts: [{ ...required(base.parts[0]), kind: '__proto__' }] };
            break;
        }
        assert.throws(() => normalizeDesign(raw));
      },
    ),
    options,
  );
});

void test('fuzz: moving groups preserves rigid offsets and unrelated components', async () => {
  await fc.assert(
    fc.property(
      numberOf(-10000, 10000),
      numberOf(-10000, 10000),
      fc.constantFrom(0, 0.05, 0.125, 0.25),
      fc.constantFrom('b1', 'b2', 'b3', 'b4', 'b5', 'b6'),
      (x, y, snap, anchor) => {
        const ids = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'];
        const design = createGroup(defaultDesign(), 'actions', 'Actions', ids);
        const before = structuredClone(design);
        const moved = movePart(design, anchor, x, y, snap);
        const oldAnchor = component(design, anchor),
          newAnchor = component(moved, anchor);
        const dx = newAnchor.x - oldAnchor.x,
          dy = newAnchor.y - oldAnchor.y;
        for (const p of design.parts) {
          const q = component(moved, p.id);
          if (!ids.includes(p.id)) {
            assert.deepEqual(q, p);
            continue;
          }
          assert.deepEqual({ ...q, x: p.x, y: p.y }, p);
          assert.ok(Math.abs(q.x - p.x - dx) < 1e-8 && Math.abs(q.y - p.y - dy) < 1e-8);
          const radius = q.diameter / 2;
          assert.ok(q.x - radius >= -1e-8 && q.x + radius <= design.panel.width + 1e-8);
          assert.ok(q.y - radius >= -1e-8 && q.y + radius <= design.panel.depth + 1e-8);
        }
        assert.deepEqual(normalizeDesign(moved), moved);
        assert.deepEqual(design, before);
      },
    ),
    options,
  );
});

void test('fuzz: membership transfer and deletion leave no dangling group references', async () => {
  await fc.assert(
    fc.property(fc.constantFrom('b1', 'b2', 'b3'), fc.boolean(), (id, remove) => {
      const initial = createGroup(
        createGroup(defaultDesign(), 'a', 'A', ['b1', 'b2', 'b3']),
        'b',
        'B',
        [],
      );
      const moved = setGroupMember(initial, 'b', id, true);
      const result = remove ? deletePart(moved, id) : moved;
      assert.equal(
        result.groups.flatMap((g) => g.members).filter((member) => member === id).length,
        remove ? 0 : 1,
      );
      assert.equal(
        result.parts.some((p) => p.id === id),
        !remove,
      );
      assert.deepEqual(normalizeDesign(result), result);
    }),
    options,
  );
});

const presets = Object.keys(GROUP_LAYOUTS);
void test('fuzz: supported layouts preserve identities, membership and physical spacing', async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...presets),
      fc.integer({ min: 2, max: 12 }),
      numberOf(175, 350),
      (preset, count, spacing) => {
        fc.pre(supportsGroupLayout(preset, count));
        const original = defaultDesign();
        const buttons = Array.from({ length: count }, (_, i) => ({
          ...createPart('button', 'action-' + i, 20 + i, 20),
          diameter: 0.5,
          hole: 0.25,
        }));
        const design = createGroup(
          {
            ...original,
            panel: { ...original.panel, width: 60, depth: 60, radius: 0 },
            parts: [...buttons, component(original, 'stick')],
          },
          'actions',
          'Actions',
          buttons.map((p) => p.id),
        );
        const before = structuredClone(design);
        const result = applyGroupLayout(design, 'actions', preset, spacing, spacing);
        const slots = groupLayoutSlots(preset, count, spacing, spacing);
        assert.equal(slots.length, count);
        assert.deepEqual(result.groups, design.groups);
        assert.deepEqual(component(result, 'stick'), component(design, 'stick'));
        const first = required(slots[0]),
          anchor = component(result, 'action-0');
        for (const [i, button] of buttons.entries()) {
          const placed = component(result, button.id),
            slot = required(slots[i]);
          assert.deepEqual({ ...placed, x: button.x, y: button.y }, button);
          assert.ok(Math.abs(placed.x - anchor.x - (slot[0] - first[0])) < 0.00021);
          assert.ok(Math.abs(placed.y - anchor.y - (slot[1] - first[1])) < 0.00021);
          assert.ok(placed.x >= 0.25 && placed.x <= 59.75 && placed.y >= 0.25 && placed.y <= 59.75);
          for (const other of result.parts.filter((p) => p.id !== placed.id && p.kind === 'button'))
            assert.ok(Math.hypot(placed.x - other.x, placed.y - other.y) >= 0.5 - 1e-7);
        }
        assert.deepEqual(design, before);
      },
    ),
    options,
  );
});

// XML 1.0 excludes unpaired UTF-16 surrogates and U+FFFE/U+FFFF, even when
// valid JSON can represent them. Escape markup and keep exported XML parseable.
void test('fuzz: SVG labels are escaped and contain only legal XML characters', async () => {
  await fc.assert(
    fc.property(
      fc.oneof(
        fc.string({ unit: 'binary', maxLength: 12 }),
        fc.constantFrom('\uFFFE', '\uFFFF', '\uD800', '\uDFFF', '<script>&"', '🙂'),
      ),
      (text) => {
        const label = 'Control ' + text;
        fc.pre(
          label.length <= 60 &&
            !Array.from(label).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127),
        );
        const design = defaultDesign();
        design.parts = [{ ...required(design.parts[0]), label }];
        const canonical = normalizeDesign(design);
        assert.equal(required(canonical.parts[0]).label, label);
        for (const mode of ['layout', 'drill'] as const) {
          const svg = svgDocument(design, mode);
          assert.doesNotMatch(svg, /<script(?:>|\s)/i);
          assert.ok(
            Array.from(svg).every((c) => {
              const code = required(c.codePointAt(0));
              return (
                code === 9 ||
                code === 10 ||
                code === 13 ||
                (code >= 32 && code <= 0xd7ff) ||
                (code >= 0xe000 && code <= 0xfffd) ||
                (code >= 0x10000 && code <= 0x10ffff)
              );
            }),
            'SVG contains an invalid XML character',
          );
        }
      },
    ),
    options,
  );
});

void test('SVG export preserves valid Unicode and replaces only invalid XML label characters', () => {
  const design = defaultDesign();
  const label = 'Emoji 🙂 & <test> \uD800 \uFFFE \uFFFF \uDFFF';
  design.parts = [{ ...required(design.parts[0]), label }];
  for (const mode of ['layout', 'drill'] as const) {
    assert.ok(
      svgDocument(design, mode).includes(
        '<title>Emoji 🙂 &amp; &lt;test&gt; \uFFFD \uFFFD \uFFFD \uFFFD</title>',
      ),
    );
  }
  assert.equal(required(normalizeDesign(design).parts[0]).label, label);
});
