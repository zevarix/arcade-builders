import assert from 'node:assert/strict';
import { test } from 'node:test';
import { required } from '../tooling-helpers.mts';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { inspectShell, newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { transform } from '../../.build/editor/editor/mount-fit.mjs';
import { initialSurfaces } from '../../.build/editor/editor/surface-model.mjs';
import { inspectionRoutes } from '../../.build/editor/editor/assembly-inspect-model.mjs';
import { assemblyTraces } from '../../.build/editor/editor/assembly-trace-model.mjs';
import { newDevice, newLead } from '../../.build/editor/editor/electronics-model.mjs';
import { withElectronics } from '../../.build/editor/editor/electronics-project.mjs';
import { diagram } from '../../.build/editor/editor/exploded-view.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';

const dock = () => buildLegend(required(legends.find((l) => l.id === 'dock-32')));

void test('A standalone snapshot projects the controls at the ledge below the top surface', async () => {
  const c = await newCabinet(true, defaultDesign());
  const preview = { ...c, surfaces: { ...initialSurfaces(), preview: true } };
  const { drawing, routes } = inspectionRoutes(preview, 'in');
  const first = required(routes.find((r) => r.id.startsWith('contact:snapshot:')));
  const stop = required(first.stops[0]?.at);
  const control = required(c.source?.design.parts[0]);
  const origin = required(drawing.parts.find((p) => p.code === 'C')?.faces[1]?.[0]);
  assert.equal(origin.z, c.shell.rear);
  const expected = transform(origin, required(inspectShell(c.shell).pitch), {
    x: control.x,
    y: control.y,
    z: 0,
  });
  assert.ok(Math.hypot(stop.x - expected.x, stop.y - expected.y, stop.z - expected.z) < 1e-8);
});

void test('All 51 seated inspections use guide parts, retain the model and leave example wire lengths unknown', async () => {
  assert.equal(legends.length, 51);
  let sticks = 0;
  for (const l of legends) {
    const c = await buildLegend(l);
    const before = structuredClone(c);
    const { drawing, routes } = inspectionRoutes(c, 'in');
    assert.equal(new Set(routes.map((r) => r.id)).size, routes.length, l.id);
    assert.ok(routes.length, l.id);
    for (const r of routes) {
      assert.ok(r.suggested && !r.lengths.length, l.id);
      assert.ok(
        r.codes.every((code) => drawing.parts.some((p) => p.code === code)),
        l.id,
      );
    }
    const points = routes.flatMap((r) => r.stops.flatMap((s) => (s.at ? [s.at] : [])));
    assert.ok(points.length, l.id);
    const svg = diagram(drawing, 0, 35, [], false, {
      overlay: {
        points,
        project: (project) => {
          for (const pt of points) {
            const q = project(pt);
            assert.ok(q.x >= 0 && q.x <= 600 && q.y >= 0 && q.y <= 500, l.id);
          }
        },
      },
    });
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, l.id);
    if (c.mount?.source.kind === 'arcade-builders-dock') {
      const chains = routes.filter((r) => r.panel.startsWith('dock:') && r.id.startsWith('chain:'));
      assert.equal(chains.length, 2, l.id);
      for (const [i, r] of chains.entries()) {
        assert.equal(r.panel.split(':')[3], c.mount.source.slots[i]?.id);
        assert.deepEqual(r.codes, i ? ['M3', 'M4'] : ['M1', 'M2']);
        assert.equal(r.stops.length, 9);
        assert.ok(r.stops.every((s) => s.at));
        assert.match(r.checks.join(' '), /Removal travel/);
        sticks++;
      }
    }
    assert.deepEqual(c, before, l.id);
  }
  assert.equal(sticks, 6);
});

void test('Identical controllers keep distinct slot positions, cable states, recorded turns, and measured runs', async () => {
  const c = await dock();
  const source = structuredClone(required(c.mount).source);
  assert.equal(source.kind, 'arcade-builders-dock');
  const [left, right] = source.slots;
  assert.ok(left && right);
  right.digest = left.digest;
  source.sources = source.sources.filter((d) => d.digest === left.digest);
  left.cable = 'connected';
  right.cable = 'disconnected';
  c.mount = await mountSource(source, c.shell);
  const { wiring, groups } = assemblyTraces(c);
  const first = required(groups[0]?.leads[0]?.link),
    second = required(groups[1]?.leads[0]?.link);
  first.route = [{ x: 4, y: 7 }];
  first.length = 9;
  first.slack = 1;
  second.estimate = { x: 5, y: 3, loop: 2 };
  const before = structuredClone(wiring);
  const { routes } = inspectionRoutes(c, 'mm', wiring);
  const a = required(routes.find((r) => r.title.startsWith(first.tag + ' · ')));
  const b = required(routes.find((r) => r.title.startsWith(second.tag + ' · ')));
  assert.equal(a.source, 'Project wiring');
  assert.match(a.checks.join(' '), /stays connected/);
  assert.match(b.checks.join(' '), /Unplug before lifting/);
  assert.deepEqual(a.lengths, [
    ['Measured run', 9],
    ['Slack', 1],
  ]);
  assert.equal(a.stops.length, 3);
  assert.equal(a.stops.at(-1)?.at, null);
  assert.equal(b.lengths[0]?.[1], null);
  assert.ok(b.lengths[2]?.[1]);
  const x1 = required(a.stops[0]?.at).x,
    x2 = required(b.stops[0]?.at).x;
  assert.equal(x2 - x1, right.at.x - left.at.x);
  assert.equal(required(a.stops[1]?.at).z, required(a.stops[0]?.at).z);
  assert.deepEqual(wiring, before);
  first.route.unshift({ x: 1000, y: -1 });
  const invalid = required(inspectionRoutes(c, 'in', wiring).routes.find((r) => r.id === a.id));
  assert.match(invalid.checks.join(' '), /Route bends outside/);
  assert.equal(invalid.stops[1]?.at, null);
  assert.deepEqual(invalid.stops[2]?.at, a.stops[1]?.at);
});

void test('Cabinet routes preserve 3D turns, slack, short cuts, suggestions and gaps without inventing missing positions', async () => {
  const c = await dock();
  const a = { ...newDevice('host'), x: 2, y: 4, z: 6 };
  const b = { ...newDevice('plug'), x: 5, y: 4, z: 10 };
  const lead = {
    ...newLead('usb', a.id, b.id),
    slack: 2,
    cut: 8,
    points: [{ label: 'Brace', x: 5, y: 4, z: 6 }],
  };
  const read = () =>
    required(
      inspectionRoutes(withElectronics(c, { devices: [a, b], leads: [lead] }), 'in').routes[0],
    );
  const r = read();
  assert.equal(r.suggested, false);
  assert.deepEqual(
    r.lengths.map((p) => p[1]),
    [7, 2, 9, 8],
  );
  assert.deepEqual(
    r.stops.map((s) => s.at),
    [
      { x: 2, y: 4, z: 6 },
      { x: 5, y: 4, z: 6 },
      { x: 5, y: 4, z: 10 },
    ],
  );
  assert.match(r.checks.join(' '), /shorter than the route/);
  required(lead.points[0]).label = 'Proposed bend 1';
  assert.equal(read().suggested, true);
  const partial = { ...lead, points: [{ label: 'Corner', x: 5, y: null, z: 6 }] };
  const gap = required(
    inspectionRoutes(withElectronics(c, { devices: [a, b], leads: [partial] }), 'in').routes[0],
  );
  assert.deepEqual(
    gap.lengths.map((p) => p[1]),
    [null, 2, null, 8],
  );
  assert.equal(gap.stops[1]?.at, null);
  b.part = 'panel:dock:removed';
  assert.equal(read().stops[2]?.at, null);
  assert.equal(read().lengths[0]?.[1], null);
});

void test('Inspections warn about travel beyond a seated case and conflicting dock connections', async () => {
  const c = await dock();
  const { groups, wiring } = assemblyTraces(c);
  const left = required(groups[0]),
    right = required(groups[1]);
  const a = { ...newDevice('plug'), part: 'panel:' + left.panel.id, x: 2, y: 30, z: 26 };
  const b = {
    ...newDevice('encoder'),
    part: 'encoder:' + required(right.leads[0]?.board).id,
    x: 2,
    y: 30,
    z: 31,
  };
  const link = newLead('usb', a.id, b.id);
  const r = required(
    inspectionRoutes(withElectronics(c, { devices: [a, b], leads: [link] }), 'in', wiring)
      .routes[0],
  );
  assert.match(r.checks.join(' '), /travel envelope of M2/);
  assert.doesNotMatch(r.checks.join(' '), /travel envelope of M4/);
  assert.match(r.checks.join(' '), /spans detachable sticks/);
  assert.equal(r.panel, '');
  assert.deepEqual(r.codes, []);
});

void test('USB, Signal and Other identifiers follow the USB ledger despite mixed cable and airflow order', async () => {
  const leads = (['usb', 'air', 'signal', 'power', 'usb', 'audio'] as const).map((kind) =>
    newLead(kind),
  );
  const c = withElectronics(await dock(), { devices: [], leads });
  const { routes } = inspectionRoutes(c, 'in');
  assert.deepEqual(
    routes.filter((r) => r.space === 'cabinet').map((r) => r.title.split(' · ')[0]),
    ['USB 1', 'Airflow 1', 'Signal 1', 'Power 2', 'USB 2', 'Audio 3'],
  );
  assert.deepEqual(routes[1]?.lengths, [['Centerline', null]]);
});
