import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import {
  newCabinet,
  validateCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { newAccessory, type Accessory } from '../../.build/editor/editor/accessory-model.mjs';
import { startCabinet } from '../../.build/editor/editor/form-presets.mjs';
import { inspectPanel } from '../../.build/editor/editor/construction-geometry.mjs';
import { template } from '../../.build/editor/editor/construction-model.mjs';
import { drawing, panelDxf, schedule } from '../../.build/editor/editor/construction-output.mjs';
import {
  structuralMembers,
  structuralSchedule,
} from '../../.build/editor/editor/structure-geometry.mjs';
import { frameOpening } from '../../.build/editor/editor/woodworking-geometry.mjs';
import type { WoodPiece } from '../../.build/editor/editor/woodworking-model.mjs';

const brace = {
  kind: 'brace',
  side: 'left',
  label: 'Diagonal <tie>',
  y: 6,
  z: 8,
  endY: 9,
  endZ: 12,
  width: 2,
  depth: 0.75,
  attachment: { method: 'bolts', quantity: 2, note: 'Access <nuts>' },
} satisfies WoodPiece;
async function pieces(...woodworking: WoodPiece[]): Promise<Cabinet> {
  return validateCabinet({ ...(await newCabinet(true)), schemaVersion: 11, woodworking });
}
function notes(c: Cabinet) {
  return structuralMembers(c)
    .flatMap((s) => s.issues)
    .join(' ');
}

void test('square-ended brace uses true length and measured width on its own wall, with non-cutting polygons', async () => {
  const c = await pieces(brace, { ...brace, kind: 'block', side: 'right' });
  const m = structuralMembers(c);
  assert.equal(notes(c), '');
  assert.equal(m[0]?.length, 5);
  assert.deepEqual(m[0]?.points[0], { x: 0.75, y: 6.8, z: 7.4 });
  assert.deepEqual(m[0]?.points[6], { x: 1.5, y: 8.2, z: 12.6 });
  assert.equal(m[1]?.points[0]?.x, 37);
  const panel = inspectPanel(c, 'left');
  assert.deepEqual(panel.features[0]?.marks[0]?.loop, [
    [6.8, 7.4],
    [9.8, 11.4],
    [8.2, 12.6],
    [5.2, 8.6],
  ]);
  assert.match(drawing(panel), /<polygon points="6.8,7.4 .*stroke-dasharray=/);
  assert.equal(
    panelDxf(panel, 'mm').content,
    panelDxf(inspectPanel(await newCabinet(true), 'left'), 'mm').content,
  );
  const print = structuralSchedule(c, 'mm');
  assert.match(print, /127 mm × 50.8 mm × 19.05 mm/);
  assert.match(print, /Bolts · 2 per piece · Access &lt;nuts&gt;/);
  assert.match(print, /Diagonal &lt;tie&gt;/);
  assert.doesNotMatch(print, /<tie>|<nuts>/);
  assert.match(notes({ ...c, shell: { ...c.shell, right: null } }), /side thicknesses/);
  assert.equal(
    structuralMembers({ ...c, shell: { ...c.shell, right: null } })[1]?.points.length,
    0,
  );
});

void test('contact is allowed between members, but overlaps use both rotated axes and panel cuts stay clear', async () => {
  const c = await pieces(brace);
  const rail = { y: 5.5, z: 11.5, depth: 0.5, height: 0.5, label: 'Rail in empty corner' };
  assert.equal(notes({ ...c, rails: [rail] }), '');
  const clash = { ...c, rails: [{ ...rail, y: 8.5 }] };
  assert.match(notes(clash), /W1/);
  assert.match(notes(clash), /R1/);
  assert.throws(() => panelDxf(inspectPanel(clash, 'left'), 'in'));
  const face = await pieces(brace, { ...brace, y: 9, z: 12, endY: 12, endZ: 16 });
  assert.equal(notes(face), '');
  const cross = await pieces(brace, { ...brace, y: 6, z: 12, endY: 9, endZ: 8 });
  assert.match(notes(cross), /W2/);
  const pair = await pieces(brace, { ...brace, side: 'right' });
  assert.equal(notes({ ...pair, shell: { ...pair.shell, width: 3 } }), '');
  assert.match(notes({ ...pair, shell: { ...pair.shell, width: 2.99 } }), /W2/);
  const groove = { ...template('left', 'groove'), x: 7, y: 9, length: 2 };
  assert.match(notes({ ...c, construction: { stock: {}, operations: [groove] } }), /Groove/);
});

void test('side corners alone do not certify a brace across a returned opening or tilted panel stock', async () => {
  const c = await pieces({ ...brace, y: 17, z: 2, endY: 18, endZ: 14, width: 0.5 });
  assert.match(
    notes({
      ...c,
      shell: {
        ...c.shell,
        returns: [
          { y: 12, z: 8 },
          { y: 28, z: 10 },
        ],
      },
    }),
    /outside the panel/,
  );
  const d = await pieces({ ...brace, y: 25, z: 20, endY: 26, endZ: 24, width: 0.5 });
  const partial = {
    ...c,
    shell: { ...c.shell, rear: null },
    construction: { stock: { base: 0.75, back: 0.625, top: 0.5 }, operations: [] },
    rails: [
      { label: 'Low', y: 0, z: 0, depth: 1, height: 1 },
      { label: 'High', y: 1, z: 71, depth: 1, height: 1 },
    ],
  };
  assert.match(notes(partial), /back stock.*base stock.*top stock/);
  const tilted = { ...d, shell: { ...d.shell, base: 23 } };
  assert.equal(notes(tilted), '');
  assert.match(
    notes({ ...tilted, construction: { stock: { front: 1 }, operations: [] } }),
    /front stock/,
  );
});

async function frame(face: 'left' | 'right' | 'front' | 'back' = 'front') {
  const a: Accessory = {
    ...newAccessory('panel'),
    face,
    mount: 'opening',
    x: 14,
    up: 16,
    width: 12,
    height: 15,
    depth: 1,
    projection: 0.5,
    inset: 0.25,
    openingWidth: 10,
    openingHeight: 13,
  };
  const surround = {
    kind: 'frame',
    opening: a.id,
    label: 'Service',
    width: 1.25,
    depth: 0.75,
    gap: 1.25,
    attachment: { method: 'screws', quantity: 4, note: 'Check bearing' },
  } satisfies WoodPiece;
  const c = await validateCabinet({
    ...(await newCabinet(true)),
    schemaVersion: 11,
    construction: { stock: { front: 0.75, back: 0.625 }, operations: [] },
    accessories: [a],
    woodworking: [surround],
  });
  return { c, a, surround };
}

void test('frames use the measured opening and panel stock for four unique parts, including on both side walls', async () => {
  for (const face of ['front', 'back', 'left', 'right'] as const) {
    const { c, a } = await frame(face);
    assert.equal(frameOpening(a), true);
    const members = structuralMembers(c),
      header = required(members[0]);
    assert.deepEqual(
      members.map((m) => m.code),
      ['W1-H', 'W1-S', 'W1-L', 'W1-R'],
    );
    assert.deepEqual(
      members.map((m) => m.length),
      [15, 15, 15.5, 15.5],
    );
    assert.equal(notes(c), '', face);
    const front = required(header.points[0]);
    assert.equal(front.z, 23.75);
    if (face === 'front' || face === 'back') {
      assert.equal(front.x, 6.5);
      assert.equal(front.y, face === 'front' ? 27.25 : 0.625);
      assert.equal(header.mark?.x, 5.75);
    } else {
      assert.equal(front.y, 6.5);
      assert.equal(front.x, face === 'left' ? 0.75 : 37);
      assert.equal(header.mark?.x, 6.5);
    }
    const panel = inspectPanel(c, face);
    assert.equal(panel.features.filter((f) => f.member).length, 4);
    const original = { ...c };
    delete original.woodworking;
    assert.equal(
      panelDxf(panel, 'in').content,
      panelDxf(inspectPanel(original, face), 'in').content,
    );
    assert.equal(structuralSchedule(c, 'in').match(/4 per piece/g)?.length, 4);
  }
});

void test('the frame follows a relocated opening and remains flush to a sloping front regardless of hardware inset', async () => {
  const { c, a } = await frame();
  const tilted = { ...c, shell: { ...c.shell, base: 25 } };
  assert.equal(notes(tilted), '');
  const pos = (doc: Cabinet) => required(structuralMembers(doc)[0]?.points[0]);
  const p = pos(tilted);
  const span = Math.hypot(3, 34.5);
  assert.ok(Math.abs((p.y - 25) * 34.5 - p.z * 3 + span * 0.75) < 1e-8);
  const moved = pos({ ...tilted, accessories: [{ ...a, x: 15, up: 17, inset: 0 }] });
  assert.equal(moved.x - p.x, 1);
  assert.ok(Math.abs(moved.y - p.y - 3 / span) < 1e-8);
  assert.ok(Math.abs(moved.z - p.z - 34.5 / span) < 1e-8);
  const through = {
    ...tilted,
    rails: [{ label: 'Conflict', y: p.y - 0.25, z: p.z, depth: 0.5, height: 1 }],
  };
  assert.match(notes(through), /W1-H/);
});

void test('incomplete and obstructed openings stay visible for repair without guessed geometry', async () => {
  const { c, a, surround } = await frame();
  const missing = { ...c, accessories: [] };
  assert.match(notes(missing), /Select a measured/);
  assert.equal(structuralMembers(missing)[0]?.length, null);
  assert.equal(frameOpening({ ...a, face: 'top' }), false);
  assert.equal(frameOpening({ ...a, mount: 'surface' }), false);
  assert.equal(frameOpening({ ...a, openingHeight: null }), false);
  const bare = { ...c, construction: { stock: {}, operations: [] } };
  assert.match(notes(bare), /stock/);
  assert.ok(structuralMembers(bare).every((s) => !s.points.length));
  assert.match(notes({ ...c, accessories: [{ ...a, clearance: 1 }] }), /clearance/);
  assert.match(notes({ ...c, woodworking: [{ ...surround, gap: 0.25 }] }), /inside/);
  assert.match(notes({ ...c, woodworking: [{ ...surround, depth: 30 }] }), /outside the shell/);
  assert.match(notes({ ...c, accessories: [{ ...a, x: 5 }] }), /outside the panel/);
});

void test('the joinery schedule counts attachment notes once for rails, side cleats and face-only cleats', async () => {
  const attachment = { method: 'glue', quantity: 0, note: 'Glue <test>' } as const;
  const c = await validateCabinet({
    ...(await newCabinet(true)),
    schemaVersion: 11,
    rails: [
      {
        label: 'Test',
        y: 5,
        z: 10,
        depth: 1,
        height: 1,
        attachment,
      },
    ],
    construction: {
      stock: { front: 0.75 },
      operations: [
        { ...template('left', 'cleat'), attachment },
        { ...template('front', 'cleat'), attachment },
      ],
    },
  });
  const page = schedule(c, 'in', 'a'.repeat(64));
  assert.equal(page.match(/Glue &lt;test&gt;/g)?.length, 3);
  assert.doesNotMatch(page, /<test>/);
});

void test('cabinet supplies count each timber once and separate member hardware from panel pilots', async () => {
  const supplies = (c: Cabinet) =>
    required(schedule(c, 'in', 'a'.repeat(64)).split('Cabinet supplies')[1]);
  const c = await startCabinet('upright', true);
  required(c.construction).operations.push(template('base', 'screw'));
  const html = supplies(c);
  for (const [label, count] of [
    ['Cross rail', 4],
    ['Cleat', 2],
    ['Brace', 2],
    ['Corner block', 2],
    ['Panel pilots', 2],
  ] as const) {
    const rows = html.split('<tr>').filter((row) => row.includes('>' + label + ' · '));
    assert.equal(rows.length, 1, label);
    assert.ok(required(rows[0]).includes('<td>' + count + '</td>'), label);
  }
  assert.ok(html.includes('Member screws</th><td>24</td>'));
  const { c: surround } = await frame();
  const framed = supplies(surround);
  assert.ok(framed.includes('Member screws</th><td>16</td>'));
  assert.equal(framed.match(/Opening frame · /g)?.length, 2);
  for (const unknown of [
    { ...surround, accessories: [] },
    { ...surround, construction: { stock: {}, operations: [] } },
  ]) {
    const partial = supplies(unknown);
    assert.match(partial, /Unresolved/);
    assert.doesNotMatch(partial, /Member screws|Opening frame · /);
  }
});
