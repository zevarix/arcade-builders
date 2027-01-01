import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  cabinetCodec,
  newCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { template } from '../../.build/editor/editor/construction-model.mjs';
import { kinds } from '../../.build/editor/editor/form-model.mjs';
import { startCabinet, type StarterKind } from '../../.build/editor/editor/form-presets.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { structuralMembers } from '../../.build/editor/editor/structure-geometry.mjs';
import { framingClearances } from '../../.build/editor/editor/woodworking-clearances.mjs';
import { suggestFraming } from '../../.build/editor/editor/woodworking-presets.mjs';
import { required } from '../tooling-helpers.mts';

const starters: StarterKind[] = [...kinds, 'rolling'];

async function verify(c: Cabinet) {
  assert.equal(c.schemaVersion, c.geometry ? 13 : c.installation ? 12 : 11, c.label);
  const members = structuralMembers(c);
  assert.equal(new Set(members.map((p) => p.code)).size, members.length);
  for (const part of members) {
    const context = c.label + ' · ' + part.code;
    assert.deepEqual(part.issues, [], context);
    assert.ok(part.attachment && part.length && part.length > 0, context);
    assert.equal(part.points.length, 8, context);
    assert.ok(
      part.points.every((p) => [p.x, p.y, p.z].every(Number.isFinite)),
      context,
    );
  }
  const rails = required(c.rails);
  const rear = required(rails[0]),
    front = required(rails[1]);
  const ledger = required(c.construction).operations;
  assert.deepEqual(
    ledger.map((p) => p.panel),
    ['left', 'right'],
  );
  for (const piece of ledger) {
    assert.equal(piece.kind, 'cleat');
    assert.equal(piece.x, rear.y + rear.depth);
    assert.equal(piece.x + piece.length, front.y);
    assert.equal(piece.y, rear.z);
  }
  const wood = required(c.woodworking);
  const shortShell = c.form?.kind === 'bartop' || c.form?.kind === 'wall',
    portable = c.form?.kind === 'case';
  for (const side of ['left', 'right']) {
    assert.ok(wood.some((w) => w.kind === 'block' && w.side === side));
    assert.equal(
      wood.some((w) => w.kind === 'brace' && w.side === side && w.endY !== w.y && w.endZ !== w.z),
      !(shortShell || portable),
    );
  }
  const doors = c.accessories?.filter((p) => p.mount === 'opening') ?? [];
  assert.deepEqual(
    wood.flatMap((w) => (w.kind === 'frame' ? [w.opening] : [])),
    doors.map((p) => p.id),
  );
  assert.equal(members.filter((p) => p.kind === 'frame').length, 4 * doors.length);
  if (c.accessories?.some((p) => p.kind === 'caster')) {
    assert.equal(rear.depth, 4.5);
    assert.equal(front.depth, 4.5);
  }
  assert.equal(suggestFraming(c).next, null, c.label);
  const changed = structuredClone(c);
  required(changed.rails?.[0]).label = 'My rail';
  required(changed.woodworking?.[0]).depth = 0.5;
  assert.deepEqual(await cabinetCodec.parse(await cabinetCodec.serialize(changed)), changed);
  assert.notEqual(rear.label, 'My rail');
}

void test('all 51 Legends and eight worked starts have editable, conflict-free example framing', async () => {
  assert.equal(legends.length, 51);
  assert.equal(starters.length, 8);
  for (const l of legends) {
    const c = await buildLegend(l);
    await verify(c);
    if (l.controls === 'dock') {
      assert.equal(c.mount?.slots.length, 2);
      assert.deepEqual(
        framingClearances(c)
          .filter((p) => p.label.endsWith(' removal'))
          .map((p) => p.label),
        ['Player 1 removal', 'Player 2 removal'],
      );
      assert.ok(c.rails?.some((p) => p.label === 'Receiver tie'));
    }
  }
  for (const kind of starters) await verify(await startCabinet(kind, true));
});

void test('substituting a controller retains framing, and all blank starts stay empty', async () => {
  const source = defaultDesign();
  for (const l of legends) {
    const bound = await buildLegend(l, source);
    assert.ok(bound.source && !bound.mount && !bound.players);
    await verify(bound);
  }
  for (const kind of starters) {
    await verify(await startCabinet(kind, true, source));
    const blank = await startCabinet(kind, false, source);
    assert.ok(blank.source);
    assert.equal(blank.construction, undefined);
    assert.equal(blank.woodworking, undefined);
    assert.equal(blank.rails, undefined);
    assert.equal(suggestFraming(blank).next, null);
  }
});

void test('legacy suggestions retain exact user work, skip conflicts and never reapply on import', async () => {
  const original = await newCabinet(true);
  const legacy: Cabinet = {
    ...original,
    schemaVersion: 8,
    construction: {
      stock: { back: 0.625 },
      operations: [{ ...template('left', 'dado'), x: 1, y: 1 }],
    },
  };
  const before = await cabinetCodec.serialize(legacy);
  const review = suggestFraming(await cabinetCodec.parse(before));
  const next = required(review.next);
  assert.match(review.notes.join(' '), /Skipped Rear base rail/);
  assert.equal(review.notes.filter((text) => text.includes('No rail supports')).length, 2);
  assert.ok(!next.woodworking?.some((p) => p.kind === 'block'));
  assert.deepEqual(next.construction?.stock, legacy.construction?.stock);
  assert.deepEqual(next.construction?.operations[0], legacy.construction?.operations[0]);
  assert.deepEqual(
    structuralMembers(next).flatMap((p) => p.issues),
    [],
  );
  assert.equal(suggestFraming(next).next, null);
  assert.equal(await cabinetCodec.serialize(legacy), before);
  const edited = structuredClone(next);
  const rail = required(edited.rails?.[0]);
  rail.label = 'Keep custom support';
  rail.depth = 0.625;
  edited.woodworking = required(edited.woodworking).slice(1);
  const restored = await cabinetCodec.parse(await cabinetCodec.serialize(edited));
  assert.deepEqual(restored, edited);
  const proposed = required(suggestFraming(restored).next);
  assert.deepEqual(proposed.rails, edited.rails);
  assert.deepEqual(proposed.woodworking?.slice(0, edited.woodworking.length), edited.woodworking);
});

void test('frame proposals need stock and keep their measured door, fasteners and supports', async () => {
  const c = await startCabinet('rolling', true);
  const prior = structuredClone(c);
  c.woodworking = required(c.woodworking).filter((p) => p.kind !== 'frame');
  const stock = required(c.construction).stock;
  delete stock.front;
  const blocked = suggestFraming(c);
  assert.equal(blocked.next, null);
  assert.match(blocked.notes.join(' '), /Measure Front stock/);
  stock.front = 0.75;
  const restored = required(suggestFraming(c).next);
  assert.deepEqual(restored, prior);
  assert.equal(suggestFraming(restored).next, null);
});

void test('reserve measured lift and controller travel, including intermediate positions', async () => {
  const c = await startCabinet('hideaway', true);
  c.rails = [{ label: 'Stowage conflict', y: 6, z: 22, depth: 1, height: 1 }];
  assert.match(required(structuralMembers(c)[0]).issues.join(' '), /Display travel/);
  const dock = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const first = required(framingClearances(dock).find((p) => p.label === 'Player 1 removal'));
  assert.ok(first.box.max.y > required(dock.shell.rearY) + required(dock.shell.run));
  const wide = await startCabinet('wide', true);
  wide.rails = [{ label: 'Deck conflict', y: 20, z: 35, depth: 1, height: 1 }];
  assert.match(required(structuralMembers(wide)[0]).issues.join(' '), /Shared panel/);
});

void test('rear blocks require a rail under the entire bottom at the intended height', async () => {
  const c = await newCabinet(true);
  const base = { label: 'My custom rail', y: 0.75, z: 0.75, depth: 1.5, height: 1.5 };
  for (const rail of [
    { ...base, y: 14, z: 20 },
    { ...base, depth: 1 },
    { ...base, z: 0.5 },
    { ...base, y: 1 },
    base,
  ]) {
    const proposal = suggestFraming({ ...c, schemaVersion: 10, rails: [rail] });
    const next = required(proposal.next);
    assert.deepEqual(next.rails, [rail]);
    assert.equal(next.woodworking?.filter((p) => p.kind === 'block').length, rail === base ? 2 : 0);
    assert.equal(
      proposal.notes.filter((text) => text.includes('No rail supports')).length,
      rail === base ? 0 : 2,
    );
    assert.equal(suggestFraming(next).next, null);
  }
});
