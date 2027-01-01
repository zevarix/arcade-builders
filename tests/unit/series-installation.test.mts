import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accessoryChecks } from '../../.build/editor/editor/accessory-checks.mjs';
import {
  cabinetCodec,
  inspectShell,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { inspectPanel } from '../../.build/editor/editor/construction-geometry.mjs';
import { inspectEquipment } from '../../.build/editor/editor/equipment-checks.mjs';
import { formReview } from '../../.build/editor/editor/form-geometry.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import { reviewRevision } from '../../.build/editor/editor/review-model.mjs';
import { installationGeometry, pedals } from '../../.build/editor/editor/series-geometry.mjs';
import { installationLegends } from '../../.build/editor/editor/series-installation.mjs';
import { stationChecks } from '../../.build/editor/editor/station-geometry.mjs';
import { structuralMembers } from '../../.build/editor/editor/structure-geometry.mjs';
import { cabinetPanels } from '../../.build/editor/editor/wire-targets.mjs';
import { required } from '../tooling-helpers.mts';

const example = (id: string) =>
  buildLegend(
    required(
      installationLegends.find((l) => l.id === id),
      id,
    ),
  );
const restore = async (c: Cabinet) => cabinetCodec.parse(await cabinetCodec.serialize(c));

void test('installation examples retain framing and clear the modeled service and play envelopes', async () => {
  for (const l of installationLegends) {
    const c = await restore(await buildLegend(l));
    const members = structuralMembers(c);
    assert.ok(members.length > 0, l.id);
    assert.deepEqual(
      members.flatMap((m) => m.issues),
      [],
      l.id,
    );
    assert.deepEqual(
      stationChecks(c).filter((r) => r.level === 'conflict'),
      [],
      l.id,
    );
    assert.deepEqual(
      accessoryChecks(c).filter((r) => r.level === 'conflict'),
      [],
      l.id,
    );
    assert.deepEqual(
      inspectEquipment(c.shell, required(c.equipment)).filter((r) => r.status === 'conflict'),
      [],
      l.id,
    );
    assert.deepEqual(
      inspectReview(c, null).findings.filter((r) => r.status === 'conflict'),
      [],
      l.id,
    );
    assert.deepEqual(
      formReview(c).checks.filter((r) => r.level === 'conflict'),
      [],
      l.id,
    );
    assert.equal(installationGeometry(c).incomplete, false, l.id);
  }
});

void test('Mint arcade pairs its low seated ledge and inclined screen with two framed service openings', async () => {
  const c = await example('candy-low');
  assert.match(required(c.review).source, /illustrative, unverified/);
  assert.equal(formReview(c).frontHeight, 31);
  assert.ok(required(c.equipment?.display?.body.tilt) > 40);
  assert.deepEqual(
    c.players?.stations.map((p) => p.posture),
    ['seated', 'seated'],
  );
  for (const face of ['front', 'back'] as const) {
    const part = required(c.accessories?.find((a) => a.face === face && a.kind === 'panel'));
    assert.ok(required(part.pull) > 0);
    const report = inspectPanel(c, face);
    assert.equal(report.ready, true);
    assert.ok(report.features.some((f) => f.label === part.label));
    assert.equal(
      structuralMembers(c).filter((m) => m.wood?.kind === 'frame' && m.wood.opening === part.id)
        .length,
      4,
    );
  }
});

void test('Wall ribbon keeps mounting evidence open and checks cable space and display extraction separately', async () => {
  const c = await example('wall-slim');
  assert.ok(c.installation?.kind === 'wall');
  assert.deepEqual(
    installationGeometry(c).marks.map((p) => [p.x, p.z]),
    [
      [4, 4],
      [20, 4],
      [4, 21],
      [20, 21],
    ],
  );
  const review = required(c.review);
  assert.equal(review.restraint.ratedLoad, null);
  assert.deepEqual(review.evidence, []);
  const previous = await reviewRevision(c);
  c.installation.spacing = 15;
  assert.notEqual(await reviewRevision(c), previous);
  const form = required(c.form);
  assert.equal(form.backClearance, c.installation.standoff);
  form.cord = 4;
  assert.ok(
    formReview(c).checks.some(
      (r) => r.level === 'conflict' && r.message.includes('Rear clearance'),
    ),
  );
  const removal = required(review.removals.find((r) => r.target === 'display'));
  assert.equal(removal.direction, 'front');
  assert.ok(required(removal.distance) > 0);
  assert.equal(required(c.equipment?.modules[0]).body.depth, 1);
  const body = required(c.equipment?.display).body;
  body.z = required(body.z) - 1.25;
  assert.ok(
    inspectReview(c, null).findings.some(
      (r) =>
        r.status === 'conflict' && r.pair.includes(removal.label) && r.pair.includes('Joystick'),
    ),
  );
  assert.deepEqual(await restore(c), c);
});

void test('Lift-off duo shares alignment and connector positions at the joint and preserves the upper shell when the base changes', async () => {
  const c = await example('split-pedestal');
  assert.ok(c.installation?.kind === 'pedestal');
  const shell = inspectShell(c.shell);
  const initial = installationGeometry(c);
  assert.deepEqual(
    initial.marks.map((p) => [p.x, p.y]),
    [
      [4.75, 8],
      [26.75, 8],
      [15.75, 8],
    ],
  );
  assert.equal(c.installation.fasteners, 4);
  assert.equal(required(shell.height) - Math.min(...initial.points.map((p) => p.z)), 56.5);
  const part = required(c.accessories?.find((a) => a.face === 'back'));
  assert.match(part.connector, /Detachable/);
  assert.match(part.route, /before releasing/);
  required(c.form).supportHeight = 30;
  c.installation.offset = 7;
  c.installation.connector = 16;
  const edited = await restore(c);
  assert.deepEqual(inspectShell(edited.shell), shell);
  assert.equal(formReview(edited).frontHeight, 36);
  const geometry = installationGeometry(edited);
  assert.deepEqual(
    geometry.marks.map((p) => [p.x, p.y]),
    [
      [4.75, 7],
      [26.75, 7],
      [16, 7],
    ],
  );
  assert.equal(Math.min(...geometry.points.map((p) => p.z)), -30);
});

void test('Slipstream seat moves independently of both pedals and preserves external steering next to View and Start', async () => {
  const c = await example('driver-seat');
  assert.ok(c.installation?.kind === 'driver');
  const front = (d: Cabinet) => Math.min(...installationGeometry(d).points.map((p) => p.y));
  const positions = pedals(c).map((p) => required(p.box));
  assert.equal(positions.length, 2);
  assert.ok(positions.every((b) => b.min.y > required(c.shell.base) && b.max.y < front(c)));
  const before = front(c);
  c.installation.seatGap += 2;
  const edited = structuredClone(await restore(c));
  assert.equal(front(edited), before + 2);
  assert.deepEqual(
    pedals(edited).map((p) => p.box),
    positions,
  );

  const p = required(edited.players?.stations[0]);
  const wheel = required(p.controls.find((q) => q.kind === 'wheel'));
  assert.equal(wheel.depth, 3.25);
  const targets = cabinetPanels(edited).flatMap((p) => p.targets);
  const leads = (id: string) => targets.filter((t) => t.part === id).map((t) => t.kind);
  assert.deepEqual(leads(wheel.id), ['external']);
  const floor = required(edited.accessories).filter((a) => a.kind === 'pedal');
  assert.equal(floor.length, 2);
  for (const pedal of floor) assert.deepEqual(leads(pedal.id), ['external']);
  assert.equal(new Set(targets.filter((t) => t.kind === 'external').map((t) => t.id)).size, 3);
  for (const role of ['View', 'Start']) {
    const button = required(p.controls.find((q) => q.assignment === role));
    assert.ok(leads(button.id).includes('signal'));
    assert.ok(!leads(button.id).includes('external'));
  }
  p.seated.reach = 19;
  assert.ok(
    stationChecks(edited).some(
      (r) => r.level === 'conflict' && r.message.includes('farthest control'),
    ),
  );
  wheel.diameter = 15;
  assert.ok(
    stationChecks(edited).some(
      (r) => r.level === 'conflict' && r.message.includes('Steering wheel overlaps'),
    ),
  );
});
