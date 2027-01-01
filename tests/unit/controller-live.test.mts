import test from 'node:test';
import assert from 'node:assert/strict';
import {
  diagonalSteps,
  livePads,
  LiveSession,
  type Contact,
  type LivePad,
} from '../../.build/editor/editor/controller-live-model.mjs';

// Synthetic browser snapshots only. These checks cannot validate physical controls.
const make = (player: number, label: string): Contact => ({
  player,
  id: player + '-' + label,
  label,
  direction: label.split(' ').at(-1) ?? '',
});
const up = make(0, 'Stick Up');
const down = make(0, 'Stick Down');
const second = make(1, 'Stick Up');
const pad = (index: number, ...active: string[]): LivePad => ({
  index,
  signature: 'Same model',
  active,
});
const neutral = [pad(0), pad(3)];
const frame = (first: string[] = [], other: string[] = []) => [pad(0, ...first), pad(3, ...other)];
function arm(s: LiveSession, mode: 'pair' | 'learn' | 'check', ...steps: Contact[][]) {
  s.begin(mode, steps, 0);
  s.observe(neutral, 1);
}
function tap(s: LiveSession, readings: LivePad[]) {
  s.observe(readings, 2);
  s.observe(neutral, 3);
}
function paired() {
  const s = new LiveSession();
  arm(s, 'pair', [up]);
  tap(s, frame(['Button 1']));
  arm(s, 'pair', [second]);
  tap(s, frame([], ['Button 1']));
  return s;
}

void test('Live tester · sparse input, distinct axis signs, hysteresis and disconnect', () => {
  const report = (axis: number) => [
    null,
    {
      index: 1,
      connected: true,
      id: 'Test',
      mapping: '' as const,
      buttons: [{ value: 1, pressed: true, touched: true }],
      axes: [0, axis],
    },
  ];
  const pads = livePads(report(-0.7));
  assert.deepEqual(pads[0]?.active, ['Button 0', 'Axis 1−']);
  assert.equal(pads[0]?.index, 1);
  assert.deepEqual(livePads(report(-0.44), pads)[0]?.active, ['Button 0', 'Axis 1−']);
  assert.deepEqual(livePads(report(-0.25), pads)[0]?.active, ['Button 0']);
  assert.deepEqual(livePads(report(0.44), pads)[0]?.active, ['Button 0']);
  assert.deepEqual(livePads(report(0.75), pads)[0]?.active, ['Button 0', 'Axis 1+']);
  assert.deepEqual(livePads([null, null], pads), []);
});

void test('Live tester · wake, neutral, matched press and release, same-model players, no duplicate pairing', () => {
  const s = new LiveSession();
  s.begin('pair', [[up]], 0);
  s.observe([], 1);
  assert.match(s.message, /Wake/);
  s.observe(frame(['Button 1']), 5000);
  assert.match(s.notice, /held/);
  s.observe(neutral, 5100);
  assert.equal(s.pad(0), undefined);
  s.observe(frame(['Button 1']), 5200);
  assert.equal(s.pad(0), undefined);
  s.observe(neutral, 5300);
  assert.equal(s.pad(0)?.index, 0);
  arm(s, 'pair', [second]);
  tap(s, frame(['Button 0']));
  assert.equal(s.pad(1), undefined);
  assert.match(s.message, /already paired/);
  arm(s, 'pair', [second]);
  tap(s, frame([], ['Button 0']));
  assert.equal(s.pad(1)?.index, 3);
});

void test('Live tester · single-contact prompts reject multiple, duplicate, missing, stuck and wrong inputs', () => {
  const s = paired();
  arm(s, 'learn', [up]);
  tap(s, frame(['Axis 1−', 'Button 12']));
  assert.match(s.message, /Multiple inputs/);
  assert.equal(s.input(up), undefined);
  arm(s, 'learn', [up], [down]);
  tap(s, frame(['Axis 1−']));
  assert.equal(s.input(up), 'Axis 1−');
  s.observe(neutral, 4);
  tap(s, frame(['Axis 1−']));
  assert.match(s.message, /Duplicate input/);
  assert.equal(s.input(down), undefined);
  arm(s, 'check', [up]);
  tap(s, frame([], ['Axis 1−']));
  assert.match(s.message, /Wrong player/);
  arm(s, 'check', [up]);
  tap(s, frame(['Axis 1+']));
  assert.match(s.message, /Unexpected input/);
  arm(s, 'check', [up]);
  s.observe(neutral, 9000);
  assert.match(s.notice, /No complete response/);
  s.next('No response', 9100);
  assert.equal(s.players[0]?.results.get(up.id), 'No response');
  arm(s, 'check', [up]);
  s.observe(frame(['Axis 1−']), 2);
  s.observe(frame(['Axis 1−']), 4000);
  assert.match(s.notice, /stuck/);
  s.next('Stuck', 4100);
  assert.equal(s.players[0]?.results.get(up.id), 'Stuck');
  arm(s, 'check', [up]);
  tap(s, frame(['Axis 1−']));
  assert.equal(s.players[0]?.results.get(up.id), 'Released');
});

void test('Live tester · require overlapping inputs and full release, including identical codes on independent players', () => {
  const s = paired();
  arm(s, 'learn', [up]);
  tap(s, frame(['Button 2']));
  arm(s, 'learn', [second]);
  tap(s, frame([], ['Button 2']));
  arm(s, 'check', [up, second]);
  tap(s, frame(['Button 2']));
  assert.match(s.message, /Early release/);
  arm(s, 'check', [up, second]);
  s.observe(frame(['Button 2']), 2);
  s.observe(frame(['Button 2'], ['Button 2']), 3);
  assert.equal(s.active(up), true);
  assert.equal(s.active(second), true);
  s.observe(frame([], ['Button 2']), 4);
  assert.match(s.message, /Release /);
  s.observe(neutral, 5);
  assert.match(s.message, /Released .*P1.*P2/);
  s.swap();
  assert.equal(s.pad(0)?.index, 3);
  assert.equal(s.pad(1)?.index, 0);
  assert.equal(s.input(up), undefined);
  assert.equal(s.input(second), undefined);
});

void test('Live tester · losing a pad never counts as release, even with reused indices and silent replacement', () => {
  const s = paired();
  arm(s, 'learn', [up]);
  s.observe(frame(['Button 2']), 2);
  s.observe([pad(3)], 3);
  assert.match(s.message, /disconnected/);
  assert.equal(s.input(up), undefined);
  s.observe(neutral, 4);
  assert.equal(s.pad(0), undefined);
  assert.equal(s.pad(1)?.index, 3);
  s.observe([pad(0), { ...pad(3), signature: 'Changed' }], 5);
  assert.equal(s.pad(1), undefined);
  arm(s, 'pair', [up]);
  s.observe(frame(['Button 3']), 6);
  s.disconnect(0);
  s.observe(neutral, 7);
  assert.equal(s.pad(0), undefined);
});

void test('Live tester · diagonal checks need all learned directions, support skip without credit', () => {
  const s = paired();
  const directions = [up, down, make(0, 'Stick Left'), make(0, 'Stick Right')];
  const corners = diagonalSteps(directions);
  assert.equal(corners.length, 4);
  arm(s, 'check', ...corners);
  assert.match(s.message, /Learn each/);
  arm(s, 'learn', ...directions.map((c) => [c]));
  s.next('Skipped', 3);
  assert.equal(s.input(up), undefined);
  assert.equal(s.step[0], down);
  s.cancel();
  for (const [i, c] of directions.entries()) {
    arm(s, 'learn', [c]);
    tap(s, frame(['Button ' + i]));
  }
  arm(s, 'check', ...corners);
  for (const corner of corners) {
    s.observe(neutral, 1);
    tap(s, frame(corner.map((c) => 'Button ' + directions.indexOf(c))));
  }
  assert.match(s.message, /Released.*Down.*Right/);
  assert.equal(s.task, undefined);
});

void test('Live tester · waking a second gamepad never pairs an already held control', () => {
  const s = new LiveSession();
  s.begin('pair', [[second]], 0);
  s.observe([pad(0)], 1);
  s.observe(frame([], ['Button 3']), 2);
  s.observe(neutral, 3);
  assert.equal(s.pad(1), undefined);
  tap(s, frame([], ['Button 3']));
  assert.equal(s.pad(1)?.index, 3);
});
