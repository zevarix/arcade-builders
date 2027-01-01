import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wireCsv, wireReport } from '../../.build/editor/editor/wire-output.mjs';
import { harnessPlan, wireHarness } from '../../.build/editor/editor/wire-harness.mjs';
import { printDiagram, wireDiagram } from '../../.build/editor/editor/wire-view.mjs';
import {
  gpEncoder,
  validateWiring,
  wiringChecks,
  type WirePanel,
  type Wiring,
  type Link,
  type WireTarget,
} from '../../.build/editor/editor/wire-model.mjs';
import { required } from '../tooling-helpers.mts';

void test('a return on a second panel retains its wire number and parent in both views', () => {
  const { panel, wiring } = sample();
  const coin = required(panel.targets.pop());
  const target = { ...coin, id: 'p2:coin:ground', panel: 'p2' };
  const cabinet = { ...panel, id: 'p2', name: 'Cabinet', targets: [target] };
  required(wiring.links[2]).target = target.id;
  assert.deepEqual(wiringChecks(wiring, [panel, cabinet]), []);
  const active = wireDiagram(cabinet, wiring, {
    bottom: true,
    selected: target.id,
    board: '',
    pin: '',
  });
  assert.match(active, /data-link="c" data-wire-target="p2:coin:ground" data-trace="true"/);
  const report = wireReport(wiring, [panel, cabinet]);
  for (const drawing of [active, report]) {
    assert.match(drawing, /data-link="c"/);
    assert.match(drawing, /data-continuation="b"/);
    assert.ok(drawing.includes('>#3 via #2</text>'));
  }
  assert.match(report, /Cabinet .*Wires #3/);
});

void test('import rejects two assignments to the same control terminal with distinct wire IDs', () => {
  const { wiring, a } = sample();
  wiring.links.push({ ...a, id: 'other', tag: 'W04', pin: 'another-pin' });
  assert.throws(() => validateWiring(wiring), /Duplicate control terminal assignment/);
});

void test('out-of-panel bends stay editable and are flagged whenever omitted from the drawing', () => {
  const { panel, wiring, a } = sample();
  for (const point of [
    { x: 9999, y: 0 },
    { x: 0, y: -1 },
    { x: 1, y: 9 },
  ]) {
    a.route = [point];
    const loaded = validateWiring(wiring);
    assert.ok(
      wiringChecks(loaded, [panel]).some(
        (c) => c.link === a.id && c.level === 'conflict' && c.message.includes('outside the panel'),
      ),
    );
    const report = wireReport(loaded, [panel]);
    assert.match(report, /omitted from the diagram/);
    assert.doesNotMatch(report, /data-bend=/);
    assert.deepEqual(loaded.links[0]?.route, [point]);
  }
  a.route = [{ x: 20, y: 8 }];
  assert.deepEqual(wiringChecks(wiring, [panel]), []);
  assert.match(wireReport(wiring, [panel]), /data-bend="0"/);
});

function sample() {
  const s: WireTarget = {
    id: 'p1:start:signal',
    part: 'a',
    panel: 'p1',
    name: 'Start',
    label: 'Signal',
    kind: 'signal',
    x: 4,
    y: 3,
    diameter: 1.25,
  };
  const g: WireTarget = { ...s, id: 'p1:start:ground', kind: 'ground', label: 'Ground' };
  const panel: WirePanel = {
    id: 'p1',
    name: 'Panel <one>',
    width: 20,
    depth: 8,
    targets: [s, g, { ...g, part: 'b', id: 'p1:coin:ground', name: 'Coin', x: 15 }],
  };
  const a: Link = {
    id: 'a',
    target: s.id,
    board: 'pico',
    pin: 't1',
    via: '',
    action: 'Start',
    tag: 'W01',
    color: '#1b37d9',
    plug: 'J1',
    route: [{ x: 6, y: 5 }],
    length: 10,
    slack: 1.5,
  };
  const b: Link = {
    ...a,
    id: 'b',
    target: g.id,
    pin: 't2',
    action: '',
    tag: 'W02',
    route: [],
    length: null,
  };
  const wiring: Wiring = {
    boards: [
      {
        id: 'pico',
        name: 'P1',
        revision: 'A',
        firmware: 'v1',
        source: 'Measurement',
        order: 'Left to right',
        common: true,
        terminals: [
          { id: 't1', label: 'Header 14', kind: 'signal', gpio: '10', status: 'available' },
          { id: 't2', label: 'GND', kind: 'ground', gpio: '', status: 'available' },
        ],
      },
    ],
    links: [a, b, { ...b, id: 'c', target: 'p1:coin:ground', pin: '', via: 'b', tag: 'W03' }],
  };
  return { s, a, panel, wiring };
}
void test('wiring mirrors controls and bends around the same center without reversing board references', () => {
  const { panel, wiring } = sample();
  const draw = (bottom: boolean) =>
    wireDiagram(panel, wiring, { bottom, selected: '', board: '', pin: '' });
  const underside = draw(true),
    front = draw(false);
  const x = (svg: string, key: string) =>
    Number(required(new RegExp('data-' + key + '="[^"]+" data-x="([^"]+)"').exec(svg)?.[1]));
  for (const key of ['component', 'bend']) {
    assert.ok(x(front, key) < x(underside, key));
    assert.equal(x(front, key) + x(underside, key), 900);
  }
  for (const svg of [front, underside, printDiagram(panel, wiring, wiring.links)]) {
    assert.match(svg, /<text x="450" y="402.2"[^>]*>PLAYER EDGE<\/text>/);
    assert.doesNotMatch(svg, /rotate\(-90\)/);
    assert.match(svg, /Player edge below/);
  }
  assert.equal(x(front, 'pin'), x(underside, 'pin'));
  assert.match(underside, /data-junction="b"/);
  assert.match(underside, /Underside/);
  assert.match(front, /Front/);
});
void test('bench sheets retain wire numbers, provenance, orphaned leads and independent measured lengths', () => {
  const { panel, wiring, a } = sample();
  a.action = '  ＝SUM(1,2)';
  a.plug = '</td><script>alert(1)</script>';
  a.tag = '@TEST';
  wiring.links.push({ ...a, id: 'lost', target: 'removed', tag: 'old wire' });
  const csv = wireCsv(wiring, [panel]);
  assert.match(csv, /"' {2}＝SUM\(1,2\)"/);
  assert.match(csv, /"'@TEST"/);
  assert.match(csv, /"11.5"/);
  assert.match(csv, /"Unknown"/);
  assert.match(csv, /"Header 14","10"/);
  assert.match(csv, /"old wire"/);
  const html = wireReport(wiring, [panel], 'mm');
  assert.match(html, /292\.1 mm/);
  assert.match(html, /data-link="a"/);
  assert.match(html, /W03/);
  assert.match(html, /W02/);
  assert.match(html, /old wire/);
  assert.match(html, /Left to right/);
  assert.match(html, /Panel &lt;one&gt;/);
  assert.ok(!/<script|<iframe|<link\b|<img\b/i.test(html));
  assert.match(html, /scope="col"/);
});
void test('cut groups use measured length plus slack, exact harness identities and segment counts', () => {
  const { panel, wiring } = sample();
  const direct = required(wiring.links[1]),
    chained = required(wiring.links[2]);
  direct.length = 10;
  chained.length = 11.5;
  chained.slack = 0;
  const before = JSON.stringify(wiring);
  const result = harnessPlan(wiring, [panel]);
  assert.equal(result.total, 34.5);
  assert.equal(result.count, 3);
  assert.deepEqual(
    result.cuts.map((c) => c.wires),
    [['#1 · W01'], ['#2 · W02', '#3 · W03']],
  );
  assert.deepEqual(harnessPlan(wiring, [panel], 'mm'), result);
  const print = wireHarness(wiring, [panel], 'mm');
  assert.match(print, /3 cuts · 876.3 mm subtotal · 0 on hold/);
  assert.match(print, /584.2 mm/);
  assert.match(print, /Via #2 · W02.*Start \/ Ground → E1 · P1 · GND/);
  assert.equal(JSON.stringify(wiring), before);
  // Equal cut lengths still require separate bundles when a connector,
  // color, encoder identity or removable panel changes.
  const groups = () => harnessPlan(wiring, [panel]).cuts.length;
  chained.plug = 'J2';
  assert.equal(groups(), 3);
  chained.plug = direct.plug;
  chained.color = '#112233';
  assert.equal(groups(), 3);
  chained.color = direct.color;
  chained.pin = direct.pin;
  chained.via = '';
  const board = required(wiring.boards[0]);
  wiring.boards.push({ ...board, id: 'other' });
  chained.board = 'other';
  const isolated = harnessPlan(wiring, [panel]);
  assert.equal(isolated.cuts.length, 3);
  assert.match(required(isolated.cuts[2]).harness, /E2 · P1/);
  chained.board = board.id;
  panel.removalCable = 'disconnected';
  const coin = required(panel.targets.pop());
  const other = { ...panel, id: 'other-panel', targets: [{ ...coin, panel: 'other-panel' }] };
  const plan = harnessPlan(wiring, [panel, other]);
  assert.equal(plan.cuts.length, 3);
  assert.match(required(plan.cuts[2]).harness, /P2 · Panel <one> · removal cable disconnected/);
  chained.plug = '';
  const held = harnessPlan(wiring, [panel, other]);
  assert.equal(held.count, 2);
  assert.match(required(held.pairs[2]).holds.join(' '), /removable connector/);
});
void test('ambiguous physical labels and GPIOs hold every affected cut on that encoder', () => {
  const { panel, wiring, a, s } = sample();
  const board = required(wiring.boards[0]);
  const first = required(board.terminals[0]);
  const second = { ...first, id: 't2' };
  const other = { ...s, id: 'p1:fire:signal', part: 'fire', name: 'Fire' };
  panel.targets = [s, other];
  a.slack = 1;
  const b = { ...a, id: 'b', tag: 'W02', target: other.id, action: 'Fire', pin: second.id };
  wiring.links = [a, b];
  board.terminals = [first, second];
  for (const [label, gpio, reason] of [
    [' header 14 ', '11', /Repeated connector label/],
    ['Header 15', 'GP10', /Duplicate GPIO/],
    ['Header 14', 'gpio-010', /Duplicate GPIO/],
  ] as const) {
    Object.assign(second, { label, gpio });
    const validated = validateWiring(wiring);
    const plan = harnessPlan(validated, [panel]);
    assert.equal(plan.count, 0);
    assert.equal(plan.total, 0);
    assert.deepEqual(plan.cuts, []);
    assert.equal(plan.pairs.length, 2);
    for (const pair of plan.pairs) assert.match(pair.holds.join(' '), reason);
    assert.equal(wireHarness(validated, [panel]).match(/HOLD ·/g)?.length, 4);
  }
  // Same printed labels and pin numbers on separate boards are independent.
  board.terminals = [first];
  b.board = 'pico-2';
  b.pin = first.id;
  wiring.boards.push({ ...board, id: b.board });
  const separate = harnessPlan(validateWiring(wiring), [panel]);
  assert.equal(separate.count, 2);
  assert.equal(separate.total, 22);
  assert.equal(separate.cuts.length, 2);
  assert.ok(separate.pairs.every((pair) => !pair.holds.length));
});
void test('unresolved wiring keeps both labels on hold, without guessing lengths or inventing labels', () => {
  const { panel, wiring, a, s } = sample();
  panel.targets.push(
    { ...s, id: 'p1:other:input', name: 'Not wired' },
    { ...s, id: 'p1:wheel:external', name: 'Wheel', kind: 'external' },
    { ...s, id: 'p1:other:lighting', name: 'Optional', kind: 'lighting', optional: true },
  );
  a.slack = null;
  const first = harnessPlan(wiring, [panel]);
  assert.deepEqual(first.cuts, []);
  assert.equal(first.pairs.length, 3);
  assert.equal(first.unassigned.length, 2);
  assert.match(required(first.pairs[0]).holds.join(' '), /Missing slack/);
  const report = wireHarness(wiring, [panel]);
  for (const text of [
    'Missing measured run',
    'Not wired',
    'Verify separately',
    'HOLD · Control',
    'HOLD · Connection',
  ])
    assert.ok(report.includes(text), text);
  assert.doesNotMatch(report, /Optional/);
  a.slack = 0;
  const returnWire = required(wiring.links[1]),
    chained = required(wiring.links[2]);
  returnWire.length = 2;
  chained.length = 3;
  returnWire.pin = '';
  returnWire.via = chained.id;
  const cycle = harnessPlan(wiring, [panel]);
  assert.equal(cycle.count, 1);
  assert.equal(cycle.total, 10);
  assert.match(required(cycle.pairs[2]).holds.join(' '), /cycle/);
  returnWire.via = '';
  returnWire.pin = 'not-on-this-board';
  assert.equal(harnessPlan(wiring, [panel]).count, 1);
  returnWire.pin = 't2';
  chained.tag = ' w01 ';
  const repeated = harnessPlan(wiring, [panel]);
  assert.equal(repeated.count, 1);
  assert.equal(repeated.pairs.filter((p) => p.holds.includes('Repeated wire ID.')).length, 2);
  chained.tag = 'W03';
  wiring.links.push({ ...a, id: 'lost', tag: 'Detached', target: 'removed' });
  const stale = harnessPlan(wiring, [panel]);
  assert.equal(stale.count, 2);
  assert.ok(stale.pairs.filter((p) => p.holds.includes('Shared terminal conflict.')).length === 2);
  assert.match(required(stale.pairs[3]).control, /Removed/);
  assert.match(wireHarness({ boards: [], links: [] }, [panel]), /No wires assigned/);
});
void test('both printable ends retain full identity and escape imported wire data', () => {
  const { panel, wiring, a } = sample();
  const tag = 'A'.repeat(120);
  a.tag = tag;
  a.plug = '</span><img src=x>';
  const html = wireHarness(validateWiring(wiring), [panel]);
  const labels = required(html.split('<section class="labels">')[1]);
  assert.equal(labels.match(/class="end"/g)?.length, 6);
  const ends = required(labels.split('<div class="pair">')[1]).split('<div class="end">').slice(1);
  assert.equal(ends.length, 2);
  for (const end of ends) {
    for (const value of [
      tag,
      '#1',
      'E1 · P1 · Header 14 · GPIO 10',
      'Panel &lt;one&gt;',
      'Start / Signal',
      '&lt;img src=x&gt;',
      '#1B37D9',
    ])
      assert.ok(end.includes(value), value);
  }
  assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(html, /<img\b|<script|<iframe|https?:/i);
});

void test('a conflicted intermediate return holds every dependent segment', () => {
  const { panel, wiring } = sample();
  const g = required(panel.targets[1]);
  const extra = { ...g, id: 'p1:extra:ground', part: 'extra', name: 'Extra' };
  panel.targets.push(extra);
  const via = required(wiring.links[2]);
  via.pin = 't2';
  wiring.links.push({ ...via, id: 'd', target: extra.id, tag: 'W04', pin: '', via: via.id });
  for (const link of wiring.links) {
    link.length = 10;
    link.slack = 1;
  }
  const plan = harnessPlan(validateWiring(wiring), [panel]);
  assert.equal(plan.count, 2);
  assert.equal(plan.total, 22);
  assert.match(required(plan.pairs[3]).holds.join(' '), /return path/);
  via.pin = '';
  assert.equal(harnessPlan(validateWiring(wiring), [panel]).count, 4);
});

void test('Pico cells retain each function, physical number and GPIO on both encoders', () => {
  const { panel, wiring, a } = sample();
  const first = gpEncoder(),
    second = gpEncoder();
  const input = required(first.terminals[8]);
  wiring.boards = [first, second];
  wiring.links = [{ ...a, board: first.id, pin: input.id }];
  const svg = wireDiagram(panel, wiring, {
    bottom: true,
    selected: a.target,
    board: first.id,
    pin: input.id,
  });
  const cells = [...svg.matchAll(/data-pin="[^"]+"[^>]*>.*?<\/g>/gu)];
  assert.equal(cells.length, 80);
  for (const [i, cell] of cells.entries()) {
    const terminal = required(first.terminals[i % 40]);
    const labels = [...cell[0].matchAll(/<text [^>]*>([^<]*)<\/text>/gu)].map((match) =>
      match[1]?.trim(),
    );
    const status = terminal.status === 'available' ? '' : terminal.status === 'unknown' ? '?' : '!';
    assert.equal(labels[0], status + ((i % 40) + 1) + (terminal.gpio ? ' ' + terminal.gpio : ''));
    assert.equal(labels[1], terminal.label.replace(/^\d+ · /u, ''));
  }
  const print = wireReport(wiring, [panel]);
  assert.match(print, /9 · B1/);
  assert.match(print, /9 GP6/);
  assert.match(print, /player edge[^<]*(?:below|bottom)/i);
});

void test('Wires approach from outside both encoder header text areas on screen and in print', () => {
  const { panel, wiring, a } = sample();
  const board = required(wiring.boards[0]);
  board.order = 'Left 1-20 down';
  wiring.boards.push({ ...board, id: 'second' });
  a.board = 'second';
  for (const svg of [
    wireDiagram(panel, wiring, { bottom: true, selected: a.target, board: '', pin: '' }),
    printDiagram(panel, wiring, wiring.links),
  ]) {
    const headers = [...svg.matchAll(/<text x="28" y="([\d.]+)"[^>]*>E[12] · P1<\/text>/g)];
    assert.equal(headers.length, 2);
    assert.ok(svg.includes('>Left 1-20 down</text>'));
    const path = required(
      /data-link="a"[^>]*><title>[^<]*<\/title><path d="M([^"]+)"/.exec(svg)?.[1],
    );
    const points = path.split('L').map((p) => {
      const [x, y] = p.split(' ').map(Number);
      return { x: required(x), y: required(y) };
    });
    for (const header of headers) {
      const base = Number(header[1]);
      for (const [i, to] of points.entries()) {
        const from = points[i - 1];
        if (!from || Math.max(from.y, to.y) < base - 20 || Math.min(from.y, to.y) > base + 10)
          continue;
        assert.ok(Math.max(from.x, to.x) < 16 || Math.min(from.x, to.x) > 884);
      }
    }
  }
});
