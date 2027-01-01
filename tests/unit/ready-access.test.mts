import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cabinetCodec,
  cabinetVersion,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { inspectEquipment, stockConflicts } from '../../.build/editor/editor/equipment-checks.mjs';
import {
  newModule,
  reviewKey,
  validateEquipment,
} from '../../.build/editor/editor/equipment-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { accessReview, accessReport } from '../../.build/editor/editor/ready-access.mjs';
import { inspectReview } from '../../.build/editor/editor/review-checks.mjs';
import { reviewGeometry } from '../../.build/editor/editor/review-geometry.mjs';
import { reviewRevision } from '../../.build/editor/editor/review-model.mjs';
import { stationChecks } from '../../.build/editor/editor/station-geometry.mjs';
import { required } from '../tooling-helpers.mts';

const example = (id: string) =>
  buildLegend(
    required(
      legends.find((l) => l.id === id),
      id,
    ),
  );
const keys = (c: Cabinet) => Promise.all([reviewKey(c), reviewRevision(c)]);

void test('All 51 studies retain the installed conflicts and isolate simultaneous player and service space', async () => {
  let intersections = 0,
    withService = 0,
    allConflicts = 0;
  const extraction: string[] = [],
    openLoads: string[] = [],
    external: string[] = [];
  assert.equal(legends.length, 51);
  for (const l of legends) {
    const c = await buildLegend(l);
    const r = await accessReview(c, 'in');
    const service = stationChecks(c).filter((x) => x.service && x.level === 'conflict');
    assert.equal(stationChecks(c, true).filter((x) => x.level === 'conflict').length, 0, l.id);
    assert.equal(
      r.groups.reduce((n, g) => n + g.items.length, 0),
      r.findings.length,
      l.id,
    );
    assert.equal(
      r.findings.filter((x) => x.includes('During service')).length,
      service.length,
      l.id,
    );
    if (service.length) {
      ++withService;
      intersections += service.length;
      const g = required(r.groups.find((x) => x.input === 'Clear the player area before opening'));
      assert.equal(g.state, 'Service');
      assert.equal(g.items.length, service.length);
      assert.ok(
        g.items.every((x) => x.includes('Working coin door') && x.includes(' · conflict · ')),
      );
    }
    if (!c.mount)
      assert.doesNotMatch(r.findings.join('\n'), /Mount travel|Controller travel|measured mount/);
    if (c.equipment?.display?.external) {
      external.push(l.id);
      assert.ok(
        r.groups.some((x) => x.state === 'Transport' && x.input.includes('separate screen')),
      );
    }
    if (r.findings.some((x) => x.includes('with player top removed'))) {
      extraction.push(l.id);
      assert.ok(
        r.findings.some((x) => x.includes('Shared panel · conflict') && x.includes('Extraction →')),
      );
      assert.ok(r.findings.some((x) => x.includes('with player top removed · unknown')));
    }
    if (r.findings.some((x) => x.includes('Open-service configuration load · possible conflict')))
      openLoads.push(l.id);
    if (l.id === 'light-aim') {
      // The optical aiming marks are separate from the nearer button stance.
      // Preserve the warning to approach the cabinet to dock or unplug.
      const distant = r.findings.filter((x) => x.includes('horizontal reach'));
      assert.equal(distant.length, 4);
      for (const n of [1, 2])
        for (const part of ['holster', 'cable exit'])
          assert.ok(distant.some((x) => x.startsWith('Player ' + n + ' ' + part + ' · conflict')));
    }
    allConflicts += r.conflicts;
  }
  assert.deepEqual([withService, intersections, allConflicts], [30, 100, 108]);
  assert.deepEqual(extraction.sort(), ['opposed', 'pinball']);
  assert.deepEqual(openLoads.sort(), ['pinball', 'wall-slim']);
  assert.deepEqual(external, ['pedestal']);
});

void test('Changing the service sweep leaves fixed hardware active in play even with renamed parts', async () => {
  const c = await example('mk2'),
    coin = required(c.accessories?.find((a) => a.kind === 'coin'));
  const previous = await keys(c);
  coin.label = 'Private door';
  coin.pull = coin.swing = 0;
  assert.ok(!stationChecks(c).some((x) => x.service));
  coin.projection = 15;
  assert.ok(
    stationChecks(c, true).some(
      (x) => x.level === 'conflict' && x.message.includes('Private door'),
    ),
  );
  const r = await accessReview(c, 'mm');
  assert.ok(
    r.groups.some((g) => g.state === 'Play' && g.items.some((x) => x.includes('Private door'))),
  );
  const updated = await keys(c);
  assert.ok(previous.every((k, i) => k !== updated[i]));
  required(c.players).mode = 'removable';
  assert.notDeepEqual(await keys(c), updated);
});

void test('Removing a top never erases a separate obstruction in the same extraction path', async () => {
  const c = await example('opposed'),
    e = required(c.equipment);
  const fan = newModule('fan');
  fan.label = 'Fan · Service → <img>';
  fan.body = { ...required(e.display).body, z: 34 };
  e.modules.push(fan);
  const { findings } = await accessReview(c, 'in');
  assert.ok(
    findings.some((x) => x.includes('with player top removed · conflict') && x.includes(fan.label)),
  );
  assert.doesNotMatch(accessReport(findings), /<img>|Fan/);
  required(c.players).mode = 'integrated';
  const fixed = await accessReview(c, 'in');
  assert.ok(fixed.findings.some((x) => x.includes('Shared panel · conflict')));
  assert.ok(!fixed.findings.some((x) => x.includes('with player top removed')));
});

void test('Freestanding screens have their own handling needs, preserve collisions, and invalidate cabinet evidence', async () => {
  const c = await example('pedestal'),
    e = required(c.equipment),
    d = required(e.display);
  const version = cabinetVersion(c);
  const roundtrip = await cabinetCodec.parse(await cabinetCodec.serialize(c));
  assert.equal(roundtrip.equipment?.display?.external, true);
  assert.throws(() => validateEquipment({ ...e, display: { ...d, external: false } }));
  assert.throws(() => validateEquipment({ ...e, display: { ...d, external: 'true' } }));
  Object.assign(required(c.review).masses, { cabinet: 20, controller: 5, other: 1 });
  d.mass = 10;
  d.body.width = 50;
  const separate = await keys(c);
  assert.equal(inspectReview(c, null).totalMassKg, 26);
  assert.equal(stockConflicts(c, c.shell).length, 0);
  assert.equal(reviewGeometry(c, null).assembled.height, c.shell.height);
  delete d.external;
  assert.equal(cabinetVersion(c), version);
  const legacy = await cabinetCodec.parse(await cabinetCodec.serialize(c));
  assert.ok(!Object.hasOwn(required(legacy.equipment?.display), 'external'));
  assert.deepEqual(await keys(c), await keys(legacy));
  const integrated = await keys(c);
  assert.ok(separate.every((k, i) => k !== integrated[i]));
  assert.equal(inspectReview(c, null).totalMassKg, 36);
  assert.ok(stockConflicts(c, c.shell).some((x) => x.name === 'Display'));
  assert.ok(required(reviewGeometry(c, null).assembled.height) > required(c.shell.height));
  d.external = true;
  Object.assign(d.body, { z: 16, y: 10 });
  assert.ok(
    inspectEquipment(c.shell, e).some(
      (x) => x.label.includes('cabinet envelope') && x.status === 'possible conflict',
    ),
  );
});

void test('Open service needs restraint evidence, and each detachable case keeps its own lift and latch questions', async () => {
  for (const id of ['pinball', 'wall-slim']) {
    const c = await example(id);
    required(c.review).restraint.service = true;
    assert.equal(
      inspectReview(c, null).findings.find((x) => x.id === 's-open')?.status,
      'possible conflict',
    );
  }
  for (const id of ['dock-32', 'dock-43']) {
    const r = await accessReview(await example(id), 'in');
    if (id === 'dock-43') assert.equal(r.unknowns, 134);
    for (const p of ['Player 1', 'Player 2']) {
      assert.ok(
        r.groups.some(
          (g) =>
            g.state === 'Service' &&
            g.items.some((x) => x.startsWith(p) && x.includes('Dock retention')),
        ),
      );
      assert.ok(
        r.groups.some(
          (g) =>
            g.state === 'Extraction' &&
            g.items.some((x) => x.startsWith(p) && x.includes('Clear of front edge')),
        ),
      );
    }
  }
});
