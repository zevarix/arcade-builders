import { virtualPart } from '../../.build/editor/editor/accessory-model.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { accessoryGeometry, floorLevel } from '../../.build/editor/editor/accessory-geometry.mjs';
import { artFaces } from '../../.build/editor/editor/art-masks.mjs';
import { emptyArtwork, type ArtProject } from '../../.build/editor/editor/art-model.mjs';
import {
  cabinetCodec,
  inspectShell,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { inspectEquipment } from '../../.build/editor/editor/equipment-checks.mjs';
import { formName, wallMounted } from '../../.build/editor/editor/series-model.mjs';
import {
  assembledLabels,
  cabinetDimensions,
  reviewGeometry,
  supportLift,
} from '../../.build/editor/editor/review-geometry.mjs';
import { inspection } from '../../.build/editor/editor/ready-record.mjs';
import { preflight } from '../../.build/editor/editor/ready-review.mjs';
import { formReview } from '../../.build/editor/editor/form-geometry.mjs';
import { formPlan } from '../../.build/editor/editor/form-plan.mjs';
import { followFront } from '../../.build/editor/editor/form-points.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { fitMount } from '../../.build/editor/editor/mount-fit.mjs';
import { inspectReview, studySourcePrefix } from '../../.build/editor/editor/review-checks.mjs';
import { cabinetPlan } from '../../.build/editor/editor/sheet-plan.mjs';
import { stationChecks, stationScene } from '../../.build/editor/editor/station-geometry.mjs';
import { followSupports } from '../../.build/editor/editor/support-follow.mjs';
import { wirePanels } from '../../.build/editor/editor/wire-targets.mjs';
import { required } from '../tooling-helpers.mts';

const example = (id: string) =>
  buildLegend(
    required(
      legends.find((l) => l.id === id),
      id,
    ),
  );
const project = (cabinet: Cabinet): ArtProject => ({
  version: 1,
  cabinet,
  design: defaultDesign(),
  artwork: emptyArtwork(),
});
const restore = async (c: Cabinet) => cabinetCodec.parse(await cabinetCodec.serialize(c));
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b);

void test('ten collections supply distinct, complete shells and true active diagonals', async () => {
  const minimum = new Map([
    ['Golden Age', 5],
    ['Specialty', 4],
    ['Fighting', 4],
    ['Japanese', 4],
    ['Multiplayer', 5],
    ['Home arcade', 9],
    ['Modern custom', 5],
    ['Twin stick', 2],
    ['Racing', 4],
    ['Cabinet Legends II', 9],
  ] as const);
  for (const [collection, count] of minimum)
    assert.ok(legends.filter((l) => l.collection === collection).length >= count, collection);
  assert.equal(new Set(legends.map((l) => l.id)).size, legends.length);
  const shapes = new Set<string>();
  for (const l of legends) {
    const c = await buildLegend(l);
    const { profile, inside } = inspectShell(c.shell);
    assert.ok(inside && profile.length >= 8, l.id);
    shapes.add(JSON.stringify([profile, inside]));
    const equipment = required(c.equipment);
    const { active, body } = required(equipment.display);
    const width = required(active.width),
      height = required(active.height);
    near(Math.hypot(width, height), l.screen);
    near(width / height, { '3:4': 3 / 4, '4:3': 4 / 3, '16:9': 16 / 9, '9:16': 9 / 16 }[l.aspect]);
    const conflicts = inspectEquipment(c.shell, equipment).filter((r) => r.status === 'conflict');
    if (l.style === 'pedestal') {
      assert.ok(required(body.z) - required(body.height) / 2 > required(c.shell.height));
      assert.equal(equipment.display?.external, true);
      assert.deepEqual(conflicts, []);
      const installed = structuredClone(equipment);
      delete required(installed.display).external;
      assert.ok(
        inspectEquipment(c.shell, installed).some(
          (r) => r.label === 'Display housing outside side profile' && r.status === 'conflict',
        ),
      );
    } else assert.deepEqual(conflicts, [], l.id);
    const door = c.accessories?.find((p) => p.kind === 'coin');
    assert.equal(!!door, l.door, l.id);
    if (door) near(required(accessoryGeometry(c, door)).tilt, 0);
    if (l.style === 'wall' || l.style === 'bartop') near(required(formReview(c).frontHeight), 34.5);
    if (l.style === 'bartop') assert.equal(c.players?.mode, 'removable');
  }
  assert.equal(shapes.size, legends.length);
});

void test('every editable example survives JSON and edits leave its catalog entry, neighbors and other copies intact', async () => {
  const before = JSON.stringify(legends);
  for (const l of legends) {
    const a = await buildLegend(l),
      b = await buildLegend(l);
    assert.notEqual(a.id, b.id);
    const untouched = await cabinetCodec.serialize(b);
    assert.deepEqual(await restore(a), a, l.id);
    a.label += ' custom';
    a.shell.width = required(a.shell.width) + 1;
    required(a.equipment?.display).model = 'Measured display';
    required(a.surfaces).faces.left.color = '#abcd01';
    const neighbors = structuredClone(a.players?.stations.slice(1));
    if (a.players) {
      const first = required(a.players.stations[0]);
      first.angle = 7;
      required(first.controls[0]).label = 'Edited';
      assert.notEqual(first.id, b.players?.stations[0]?.id);
    }
    const restored = await restore(a);
    assert.deepEqual(restored, a, l.id);
    assert.deepEqual(restored.players?.stations.slice(1), neighbors, l.id);
    assert.equal(await cabinetCodec.serialize(b), untouched, l.id);
  }
  assert.equal(JSON.stringify(legends), before);
});

void test('each player deck serves the station positions, artwork, budget and wiring of the same cabinet', async () => {
  const counts = {
    none: 0,
    single: 1,
    pair: 2,
    trio: 3,
    four: 4,
    six: 6,
    eight: 8,
    block: 5,
    run: 6,
    ball: 2,
    spin: 2,
    wheel: 1,
    twin: 0,
    nitro: 2,
    brake: 2,
  };
  for (const l of legends) {
    const c = await restore(await buildLegend(l));
    const p = project(c);
    const costs = costItems(p, 'cabinet');
    const panels = wirePanels(p);
    const faces = artFaces(p.design, c);
    assert.equal(required(faces.find((f) => f.id === 'left')).height, c.shell.height);
    assert.equal(
      required(faces.find((f) => f.id === 'deck')).width,
      c.players?.width ?? inspectShell(c.shell).inside,
    );
    assert.equal(costs.find((r) => r.id === 'display:main')?.quantity, 1);
    for (const part of c.accessories ?? [])
      if (!virtualPart(part.kind))
        assert.equal(costs.filter((r) => r.id === 'accessory:' + part.id).length, 1);
    if (l.controls === 'dock') continue;
    const { stations } = required(c.players);
    assert.equal(stations.length, l.players);
    const targets = required(panels.find((q) => q.id === 'players:' + c.id)).targets;
    // Door travel and service overlap are real warnings. Check physical control
    // spacing and seated envelopes independently of those operating zones.

    const checks = stationChecks(c);
    if (l.style === 'seated' && l.door)
      assert.ok(
        checks.some((q) => q.level === 'conflict' && /Knee room .*door swing/.test(q.message)),
        l.id,
      );
    const blocked = checks.filter(
      (q) =>
        q.level === 'conflict' &&
        !/Working coin door (service|swing)/.test(q.message) &&
        /panel edge|overlaps Player .* · |Knee room|Toe room|Sightline|Shoulder spacing|Approach overlaps|farthest control/.test(
          q.message,
        ),
    );
    assert.deepEqual(blocked, [], l.id);
    if (l.id === 'xmen') {
      assert.deepEqual(
        stations.map((s) => s.standing.width),
        [18, 18, 18, 18, 18, 18],
      );
      const left = required(stations.at(0));
      const right = required(stations.at(-1));
      const position = (s: typeof left) => required(s.x) + required(s.standing.offset);
      near(position(right) - position(left), 90);
    }
    if (l.players >= 4) {
      assert.ok(required(stations.at(0)?.angle) > 0);
      assert.ok(required(stations.at(-1)?.angle) < 0);
    }
    for (const station of stations) {
      const { controls } = station;
      assert.equal(
        station.posture,
        l.style === 'table' || l.style === 'seated' ? 'seated' : 'standing',
      );
      assert.equal(controls.filter((q) => q.kind === 'button').length, counts[l.controls], l.id);
      assert.equal(controls.filter((q) => q.assignment === 'Start').length, 1);
      const kind: 'stick' | 'trackball' | 'spinner' | 'wheel' =
        l.controls === 'ball'
          ? 'trackball'
          : l.controls === 'spin'
            ? 'spinner'
            : l.controls === 'wheel' || l.controls === 'nitro' || l.controls === 'brake'
              ? 'wheel'
              : 'stick';
      assert.equal(
        controls.filter((q) => q.kind === kind).length,
        l.controls === 'twin' ? 2 : l.id === 'pinball' || l.id === 'light-aim' ? 0 : 1,
      );
      for (const control of controls) {
        assert.equal(costs.filter((r) => r.id === 'station:' + control.id).length, 1);
        const expected = control.kind === 'wheel' ? 'external' : 'signal';
        const wires = targets.filter((t) => t.part === control.id && t.kind === expected);
        assert.equal(wires.length, control.kind === 'stick' ? 4 : 1);
        assert.ok(wires.every((t) => t.x !== null && t.y !== null));
      }
    }
  }
});

void test('classic X assigns the high row at the rear, Block centrally and optional Run below left', async () => {
  for (const id of ['mk2', 'umk3']) {
    for (const station of required((await example(id)).players).stations) {
      const locate = (action: string) =>
        required(station.controls.find((q) => q.assignment === action));
      const high = locate('High punch'),
        low = locate('Low kick'),
        block = locate('Block');
      assert.ok(required(high.x) < required(low.x) && required(high.up) < required(low.up));
      near(required(block.x), (required(high.x) + required(low.x)) / 2);
      near(required(block.up), (required(high.up) + required(low.up)) / 2);
      near(required(high.up), required(locate('High kick').up));
      near(required(low.up), required(locate('Low punch').up));
      if (id === 'umk3') {
        const run = locate('Run');
        assert.ok(required(run.x) < required(high.x) && required(run.up) > required(low.up));
      }
    }
  }
});

void test('rolling bodies keep the door and four total-lock casters attached during changes', async () => {
  for (const id of ['modern-32', 'dock']) {
    const c = await example(id);
    assert.equal(floorLevel(c).lift, 4);
    assert.equal(formReview(c).frontHeight, 34.5);
    const edited = await restore(
      followSupports(c, followFront(c.shell, { ...c.shell, base: 20, width: 40 })),
    );
    assert.equal(edited.shell.returns?.[0]?.y, 20);
    const wheels = required(edited.accessories).filter((p) => p.kind === 'caster');
    assert.deepEqual(
      wheels.map((p) => [p.x, p.up]),
      [
        [3, 3],
        [37, 3],
        [3, 17],
        [37, 17],
      ],
    );
    assert.ok(wheels.every((p) => p.follow && p.brake === 'total' && p.load === null));
  }
});

void test('two independently pinned sticks have separate signals, cabinet artwork faces, cost groups and removal paths', async () => {
  for (const l of legends.filter((l) => l.controls === 'dock')) await verifyDock(l.id);
});

async function verifyDock(id: string) {
  const c = structuredClone(await restore(await example(id)));
  assert.equal(c.players, undefined);
  const mount = required(c.mount);
  const dock = mount.source;
  assert.equal(dock.kind, 'arcade-builders-dock');
  assert.equal(dock.sources.length, 2);
  assert.equal(new Set(dock.slots.map((s) => s.digest)).size, 2);
  const fit = required(fitMount(c.shell, mount, c.equipment));
  assert.equal(fit.items.length, 2);
  assert.ok(required(fit.front) >= 0);
  assert.ok(fit.items.every((i) => i.remove && !i.hits.length && i.unknown.length));
  assert.equal(fit.width.spare, null);
  const p = project(c);
  const costs = costItems(p, 'combined'),
    panels = wirePanels(p),
    faces = artFaces(p.design, c);
  assert.equal(costs.find((r) => r.id === 'dock:receiver')?.quantity, 1);
  for (const slot of dock.slots) {
    assert.equal(slot.retained, 'unknown');
    const stock = required(costs.find((r) => r.id === 'stock:controller-' + slot.id));
    assert.equal(stock.unit, 'ft²');
    assert.equal(stock.quantity, (18 * 12) / 144);
    assert.ok(faces.find((f) => f.id === 'controller-' + slot.id)?.controller);
    const targets = required(panels.find((q) => q.id.includes(':' + slot.id + ':'))).targets;
    assert.equal(targets.filter((t) => t.kind === 'signal').length, 12);
  }
}

void test('including the current controller substitutes a single independent panel for any layout or dock', async () => {
  for (const l of legends) {
    const d = defaultDesign();
    const c = await restore(await buildLegend(l, d));
    assert.equal(c.players, undefined);
    assert.equal(c.mount, undefined);
    assert.equal(c.surfaces?.preview, true);
    assert.deepEqual(c.source?.design, d);
    d.panel.width = 23;
    assert.equal(c.source?.design.panel.width, 18);
    const panels = wirePanels(project(c));
    assert.equal(panels.filter((p) => p.id.startsWith('snapshot:')).length, 1);
    assert.ok(!panels.some((p) => /^(dock|players):/.test(p.id)));
  }
});

void test('plans label unverified starting dimensions and recover each editable project without treating a tolerance as proof', async () => {
  for (const l of legends) {
    const c = await buildLegend(l);
    const review = required(c.review);
    review.tolerance = 0.05;
    assert.ok(review.source.startsWith(studySourcePrefix));
    assert.ok(
      inspectReview(c, null).findings.some(
        (f) => f.id === 'v-meta' && f.source === 'Unspecified' && f.status === 'unknown',
      ),
    );
    const html = await cabinetPlan(c, 'in', formPlan(c, 'in'));
    assert.ok(html.includes(review.source));
    assert.match(html, /Starting dimensions only/);
    const json = required(/href="data:application\/json;charset=utf-8,([^"]+)"/.exec(html)?.[1]);
    assert.deepEqual(await cabinetCodec.parse(decodeURIComponent(json)), c);
  }
  const c = await example('mk2');
  required(c.review).source = studySourcePrefix + '<img src=x>';
  const html = await cabinetPlan(c, 'mm');
  assert.ok(html.includes('&lt;img src=x&gt;'));
  assert.ok(!html.includes('<img src=x>'));
});

void test('All 51 assembled projections share transport extents without moving the shell datum', async () => {
  assert.equal(legends.length, 51);
  for (const l of legends) {
    const c = await buildLegend(l);
    const fit = c.mount ? fitMount(c.shell, c.mount, c.equipment) : null;
    const { assembled, extents } = reviewGeometry(c, fit);
    const { min, max } = required(extents, l.title);
    near(max.x - min.x, required(assembled.minWidth));
    near(max.y - min.y, required(assembled.minDepth));
    near(max.z - min.z, required(assembled.minHeight));
    if (l.style === 'wide' && l.players === 4) assert.equal(formName(c), 'Wide four-player');
    if (l.id === 'pinball') assert.equal(formName(c), 'Virtual pinball');
    if (l.style === 'rolling') {
      assert.equal(supportLift(c), 4);
      assert.equal(assembled.height, required(c.shell.height) + 4);
    }
    if (l.id === 'split-pedestal') {
      assert.equal(supportLift(c), 28.5);
      assert.equal(min.z, -28.5);
      assert.equal(assembled.height, 56.5);
    }
    if (l.id === 'opposed') {
      assert.equal(c.shell.width, 24);
      assert.equal(assembled.width, 52);
      assert.equal(assembled.height, 33.35);
    }
  }
  const c = await example('modern-32');
  const wheels = required(c.accessories).filter((p) => p.kind === 'caster');
  for (const wheel of wheels) wheel.projection = null;
  assert.equal(supportLift(c), null);
  const { assembled } = reviewGeometry(c, null);
  assert.equal(assembled.height, null);
  assert.equal(assembledLabels(assembled, String).height, '≥ 68');
  c.accessories = required(c.accessories).filter((p) => p.kind !== 'caster');
  assert.equal(supportLift(c), 0);
  assert.equal(reviewGeometry(c, null).assembled.height, 68);
});

void test('Wall and tabletop studies keep their own installation instructions and evidence', async () => {
  for (const id of ['wall', 'wall-slim']) {
    const c = structuredClone(await restore(await example(id)));
    c.label = 'Custom';
    required(c.review).source = 'My measurements';
    assert.ok(wallMounted(c));
    assert.equal(formName(c), 'Wall mounted');
    const html = await cabinetPlan(c, 'in', formPlan(c, 'in'));
    assert.doesNotMatch(html, /tabletop|usable table|counter or floor|bearing width/i);
    assert.match(html, /wall backing/);
    assert.match(inspection(c).join(' '), /wall backing/);
    assert.ok(
      inspectReview(c, null).findings.some((f) => f.id === 'wall-mount' && f.status === 'unknown'),
    );
    required(c.form).supportHeight = null;
    assert.equal(formReview(c).frontHeight, null);
  }
  const old = await example('wall');
  required(old.form).kind = 'bartop';
  assert.ok(wallMounted(await restore(old)));
  const counter = await example('bartop');
  counter.label = 'Wall bar';
  assert.ok(!wallMounted(counter));
  assert.match(formPlan(counter, 'in'), /usable table/);
  assert.match(inspection(counter).join(' '), /tabletop/);
});

void test('Specialty stations, openings and clearances use the real deck and installation planes', async () => {
  const opposed = await example('opposed');
  const table = required(stationScene(opposed));
  const top = required(table.top[0]).z;
  assert.equal(top, 30.75);
  assert.ok(inspectShell(opposed.shell).profile.every((p) => p.z <= top));
  const aim = await example('light-aim');
  const playerEdge = Math.max(...required(stationScene(aim)).top.map((p) => p.y));
  const people = required(aim.accessories).filter((p) => p.kind === 'player');
  assert.equal(people.length, 2);
  for (const person of people) {
    const position = required(accessoryGeometry(aim, person));
    assert.ok(Math.min(...position.outside.map((p) => p.y)) > playerEdge);
    assert.equal(person.playerDistance, null);
  }
  const pin = await example('pinball');
  const [back, , edge] = required(stationScene(pin)).top;
  assert.ok(back && edge);
  near(
    (Math.atan2(back.z - edge.z, edge.y - back.y) * 180) / Math.PI,
    required(inspectShell(pin.shell).pitch),
  );
  const findings = await preflight(pin, 'in');
  assert.equal(findings.length, new Set(findings).size);
  assert.ok(findings.some((s) => s.startsWith('Playfield lift / Shared panel · conflict')));
  assert.equal(formName(await example('pedestal')), 'Pedestal');
  assert.equal(formName(await example('driver-seat')), 'Seated');
});

void test('Wall standoff belongs to playing space, surface height stays separate from transport height', async () => {
  for (const id of ['wall', 'wall-slim', 'bartop']) {
    const c = await example(id);
    const { assembled } = reviewGeometry(c, null);
    const summary = cabinetDimensions(c, assembled, String, 'in');
    assert.ok(
      summary.some(
        ([name, value]) =>
          name === (id === 'bartop' ? 'Surface height' : 'Base above floor') &&
          value === String(c.form?.supportHeight) + ' in',
      ),
    );
    assert.ok(!summary.some(([name]) => name === 'Support lift'));
    if (id === 'wall-slim') {
      const setup = formReview(c);
      assert.ok(setup.checks.some((row) => row.message.includes('Behind shell 3 in')));
      assert.equal(required(setup.playing).min.y, -3);
      assert.ok(c.installation?.kind === 'wall');
      c.installation.standoff = 5;
      assert.equal(required(formReview(c).playing).min.y, -5);
      assert.deepEqual(reviewGeometry(c, null).assembled, assembled);
    }
  }
});
