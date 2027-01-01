import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import {
  assemblyPanelCodes,
  assemblyTraces,
  pinName,
} from '../../.build/editor/editor/assembly-trace-model.mjs';
import { guide } from '../../.build/editor/editor/exploded-model.mjs';
import { newEncoder, newLink } from '../../.build/editor/editor/wire-model.mjs';

const dock = () => buildLegend(required(legends.find((l) => l.id === 'dock-32')));

void test('The two Dock Compact harnesses trace every switch and every return to their own Pico', async () => {
  const c = await dock();
  const original = structuredClone(c);
  const model = assemblyTraces(c);
  assert.equal(model.preview, true);
  assert.deepEqual(model.holds, []);
  assert.equal(model.groups.length, 2);
  assert.equal(model.wiring.links.length, 42);
  assert.deepEqual(model, assemblyTraces(c));
  assert.deepEqual(c, original);
  for (const [i, g] of model.groups.entries()) {
    assert.deepEqual([g.panelCode, g.caseCode], i ? ['M3', 'M4'] : ['M1', 'M2']);
    const signals = g.leads.filter((l) => l.target.kind === 'signal');
    const returns = g.leads.filter((l) => l.target.kind === 'ground');
    const board = required(model.wiring.boards[i]);
    assert.deepEqual(
      signals.map((l) => l.pico),
      [4, 5, 6, 7, 14, 15, 16, 9, 10, 11, 21, 22],
    );
    assert.deepEqual(
      signals.map((l) => l.pin?.gpio),
      ['GP2', 'GP3', 'GP4', 'GP5', 'GP10', 'GP11', 'GP12', 'GP6', 'GP7', 'GP8', 'GP16', 'GP17'],
    );
    assert.equal(returns.length, 9);
    for (const [j, l] of returns.entries()) {
      assert.equal(l.pico, 3);
      assert.equal(l.chain.length, j + 1);
      assert.equal(l.chain.at(-1)?.pin, l.pin?.id);
      assert.ok(
        l.chain.every((h) => h.board === board.id && h.target.startsWith(g.panel.id + ':')),
      );
    }
    assert.ok(
      g.leads.every((l) => l.link?.plug === 'P' + (i + 1) && !l.issues.length && l.board === board),
    );
  }
});
void test('Manual assignments, lengths, unknowns and removed contacts survive without example substitutions', async () => {
  const c = await dock();
  const first = required(assemblyTraces(c).groups[0]?.leads[0]);
  const board = newEncoder(),
    pin = required(board.terminals[0]);
  Object.assign(pin, { label: 'J10', gpio: 'PA7', status: 'available' });
  const link = {
    ...newLink(first.target),
    board: board.id,
    pin: pin.id,
    tag: 'Original',
    action: 'North',
    length: 24,
    slack: 2,
    plug: 'Custom',
  };
  const current = { boards: [board], links: [link] };
  const copy = structuredClone(current);
  const result = assemblyTraces(c, current);
  assert.equal(result.preview, false);
  const actual = required(result.groups[0]?.leads[0]);
  assert.equal(actual.link?.id, link.id);
  assert.equal(actual.link?.length, 24);
  assert.equal(actual.pico, undefined);
  assert.equal(pinName(actual), 'J10 · PA7');
  assert.equal(result.groups.flatMap((g) => g.leads).filter((l) => l.link).length, 1);
  assert.deepEqual(current, copy);
  link.pin = 'missing';
  assert.match(
    required(assemblyTraces(c, current).groups[0]?.leads[0]).issues.join(' '),
    /Pin missing/,
  );
  link.target += ':removed';
  const stale = assemblyTraces(c, current);
  assert.equal(stale.preview, false);
  assert.match(stale.holds.join(' '), /Original.*removed/);
  assert.ok(stale.groups.every((g) => g.leads.every((l) => !l.link)));
});
void test('Edited pin maps, cyclic returns and cross-player jumps never create physical traces', async () => {
  const c = await dock();
  const model = assemblyTraces(c);
  const { wiring } = model;
  required(wiring.boards[0]).order = 'Custom header';
  const edited = assemblyTraces(c, wiring);
  assert.equal(edited.groups[0]?.leads[0]?.pico, undefined);
  assert.equal(edited.groups[1]?.leads[0]?.pico, 4);
  const a = required(model.groups[0]?.leads.at(-1)?.link);
  const b = required(model.groups[1]?.leads.at(-1)?.link);
  b.via = a.id;
  const crossed = required(assemblyTraces(c, wiring).groups[1]?.leads.at(-1));
  assert.equal(crossed.pin, undefined);
  assert.equal(crossed.chain.length, 1);
  assert.match(crossed.issues.join(' '), /Broken return/);
  b.via = b.id;
  const cycle = required(assemblyTraces(c, wiring).groups[1]?.leads.at(-1));
  assert.equal(cycle.pin, undefined);
  assert.match(cycle.issues.join(' '), /cycle/);
});
void test('Every preset maps back to existing guide pieces without adding assignments to the source', async () => {
  for (const legend of legends) {
    const c = await buildLegend(legend);
    const codes = new Set(guide(c, 'in').parts.map((p) => p.code));
    for (const g of assemblyPanelCodes(c)) {
      for (const code of [g.panelCode, g.caseCode, ...g.controlCodes.keys()])
        if (code) assert.ok(codes.has(code), legend.id + ' · ' + code);
    }
    const result = assemblyTraces(c);
    assert.ok(result.groups.every((g) => g.leads.every((l) => l.target.panel === g.panel.id)));
  }
});

void test('A loose controller occupying a cabinet pin is a conflict in either order, outside the cabinet drawing', async () => {
  const c = await dock();
  const { wiring } = assemblyTraces(c);
  const up = required(wiring.links[0]);
  const other = {
    ...up,
    id: 'outside',
    tag: 'Loose',
    plug: 'Loose',
    target: 'controller:stick:up',
  };
  for (const links of [
    [other, ...wiring.links],
    [...wiring.links, other],
  ]) {
    const current = { boards: wiring.boards, links };
    const before = structuredClone(current);
    const result = assemblyTraces(c, current);
    assert.deepEqual(current, before);
    assert.equal(result.groups.length, 2);
    assert.equal(result.wiring.links.length, 42);
    assert.deepEqual(result.holds, []);
    const [first, second] = result.groups;
    assert.match(required(first?.leads[0]).issues.join(' '), /Duplicate pin 4.*Loose/);
    assert.deepEqual(second?.leads[0]?.issues, []);
    assert.ok(result.groups.every((g) => g.leads.every((l) => l.link !== other)));
  }
});

void test('Every claimant of a duplicate signal pin needs review, while documented common grounds may share', async () => {
  const c = await dock();
  const { wiring } = assemblyTraces(c);
  const up = required(wiring.links[0]),
    down = required(wiring.links[1]);
  down.pin = up.pin;
  const conflicting = required(assemblyTraces(c, wiring).groups[0]);
  for (const lead of conflicting.leads.slice(0, 2)) {
    assert.match(lead.issues.join(' '), /Duplicate pin 4/);
  }
  const returns = conflicting.leads.filter((l) => l.target.kind === 'ground');
  const root = required(returns[0]?.link),
    second = required(returns[1]?.link);
  second.via = '';
  second.pin = root.pin;
  const shared = required(assemblyTraces(c, wiring).groups[0]);
  assert.ok(shared.leads.filter((l) => l.target.kind === 'ground').every((l) => !l.issues.length));
  required(wiring.boards[0]).common = false;
  const isolated = required(assemblyTraces(c, wiring).groups[0]);
  for (const lead of isolated.leads.filter((l) => l.target.kind === 'ground').slice(0, 2)) {
    assert.match(lead.issues.join(' '), /Duplicate pin 3/);
  }
});
