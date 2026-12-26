import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wireCsv, wireReport } from './.build/editor/editor/wire-output.mjs';
import { wireDiagram } from './.build/editor/editor/wire-view.mjs';
import {
  validateWiring,
  wiringChecks,
  type WirePanel,
  type Wiring,
  type Link,
  type WireTarget,
} from './.build/editor/editor/wire-model.mjs';
import { required } from './tests/tooling-helpers.mts';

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
