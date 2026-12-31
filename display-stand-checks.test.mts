import assert from 'node:assert/strict';
import { test } from 'node:test';
import { examplePart } from './.build/editor/editor/accessory-catalog.mjs';
import { autoElectronics } from './.build/editor/editor/auto-electronics.mjs';
import { suggestRoute } from './.build/editor/editor/auto-electronics-routes.mjs';
import { proposeWiring, wireGroups } from './.build/editor/editor/auto-wire-model.mjs';
import { type Cabinet } from './.build/editor/editor/cabinet-model.mjs';
import { lockingCasters } from './.build/editor/editor/caster-set.mjs';
import { standGeometry } from './.build/editor/editor/display-stand-geometry.mjs';
import {
  blankDisplayStand,
  exampleAttachedStand,
  exampleFloorStand,
  type DisplayStand,
} from './.build/editor/editor/display-stand-model.mjs';
import { newDevice, newLead } from './.build/editor/editor/electronics-model.mjs';
import { attachments, obstacles } from './.build/editor/editor/electronics-geometry.mjs';
import { draftPlan } from './.build/editor/editor/electronics-project.mjs';
import { routeInfo, routeScene } from './.build/editor/editor/electronics-routes.mjs';
import { inspectEquipment, type Result } from './.build/editor/editor/equipment-checks.mjs';
import { newModule } from './.build/editor/editor/equipment-model.mjs';
import { buildLegend } from './.build/editor/editor/legend-builder.mjs';
import { legends } from './.build/editor/editor/legend-catalog.mjs';
import { fitMount } from './.build/editor/editor/mount-fit.mjs';
import { accessReview } from './.build/editor/editor/ready-access.mjs';
import { inspectReview } from './.build/editor/editor/review-checks.mjs';
import { newPassage } from './.build/editor/editor/review-model.mjs';
import { stationChecks } from './.build/editor/editor/station-geometry.mjs';
import { examplePlayers } from './.build/editor/editor/station-model.mjs';
import { gpEncoder, wiringChecks } from './.build/editor/editor/wire-model.mjs';
import { cabinetPanels } from './.build/editor/editor/wire-targets.mjs';
import { required } from './tests/tooling-helpers.mts';

async function legend(id: string): Promise<Cabinet> {
  return buildLegend(
    required(
      legends.find((l) => l.id === id),
      id,
    ),
  );
}

function measuredStand(c: Cabinet, arrangement: 'floor' | 'attached'): DisplayStand {
  const base = arrangement === 'floor' ? exampleFloorStand(c) : exampleAttachedStand(c);
  return {
    ...base,
    kind: arrangement === 'floor' ? 'purchased' : 'custom',
    source: 'Shop tape measurements · 2026-12',
    setback: 3,
    offsetX: 0,
    bracketDepth: 2,
    channelWidth: 2,
    channelDepth: 1.75,
    cableBend: 1.25,
    rearService: 6,
    vesaWidth: 15.75,
    vesaHeight: 15.75,
    fasteners: '4 × M8 × 25 mm steel bolts with washers',
    loadRatingKg: 50,
    standMassKg: 14,
    stabilityNote: '10 deg tilt check verified on level floor.',
    ...(arrangement === 'floor'
      ? { baseWidth: 40, baseDepth: 18, baseHeight: 0.75, baseFrontOffset: 2 }
      : {
          postWidth: 2.5,
          postDepth: 2.5,
          attachWidth: 40,
          attachHeight: 16,
          attachDepth: 3,
          attachBottom: 12,
          attachFasteners: '4 × 5/16-18 carriage bolts through backing plate',
        }),
  };
}

function readyCabinet(base: Cabinet, arrangement: 'floor' | 'attached'): Cabinet {
  const c = structuredClone(base);
  const eq = required(c.equipment);
  const d = required(eq.display);
  eq.source = 'Measured hardware · 2026-12';
  eq.gap = 0.25;
  eq.tolerance = 0.125;
  d.external = true;
  d.mass = 12;
  d.model = 'Measured 43 in LED display';
  d.compatibility = 'VESA 400 × 400 mm';
  d.orientation = 'Landscape';
  d.attachment = '4 × M8 into VESA plate';
  d.datum = { x: 0, up: 0, behind: 2 };
  d.bracket = { width: 16, height: 12, depth: 1.7, x: 0, up: 0, behind: 2.3 };
  // Place service zones clear of central post / VESA bracket and inside backClearance.
  d.plug = { width: 4, height: 2, depth: 1.75, x: -13, up: -6, behind: 2 };
  d.vent = { width: 14, height: 2, depth: 1.5, x: 0, up: 8, behind: 2 };
  d.tool = { width: 3, height: 3, depth: 1.5, x: 13, up: -6, behind: 2 };
  d.button = { width: 2, height: 1, depth: 1, x: 15, up: -9, behind: 2 };
  d.stand = measuredStand(c, arrangement);
  if (c.form) c.form.backClearance = 30;
  if (c.review) {
    c.review.tolerance = 0.125;
    c.review.source = 'Shop tape measurements · 2026-12';
    c.review.masses = { cabinet: 24, controller: 6, other: 2 };
  }
  return c;
}

const findResult = (rows: Result[], needle: string) => rows.filter((r) => r.label.includes(needle));

void test('clear floor and attached stands pass geometric checks while retaining mandatory physical review', async () => {
  const pedestal = await legend('pedestal');
  for (const arrangement of ['floor', 'attached'] as const) {
    const c = readyCabinet(pedestal, arrangement);
    const eq = required(c.equipment);
    const rows = inspectEquipment(c.shell, eq, null, false, c);

    // Zero conflicts or possible conflicts on fully aligned measured stand.
    assert.deepEqual(
      rows.filter((r) => r.status === 'conflict' || r.status === 'possible conflict'),
      [],
      arrangement,
    );

    // Core stand geometric checks explicitly report within entered limits.
    for (const label of [
      'Display housing / stand post',
      'Bracket reach / stand post',
      'Screen front overhang / control deck',
      'Vent space / stand solids',
      'Connector space / stand solids',
      'Tool space / stand solids',
      'Controls space / stand solids',
      'Stand solid depth / rear wall',
      'Rear service space (temporary) / rear wall',
      'Cable bend / available clearance',
      'Stand cable channel / post section',
      'Stand cable route / pedestal rear entry',
      'Stand load rating / display mass',
      'Cable cover (non-structural) / cabinet shell',
    ]) {
      assert.ok(
        rows.some((r) => r.label.includes(label) && r.status === 'within entered limits'),
        arrangement + ' missing clear check: ' + label,
      );
    }

    if (arrangement === 'floor') {
      assert.ok(
        rows.some(
          (r) =>
            r.label === 'Stand floor base / cabinet shell' && r.status === 'within entered limits',
        ),
      );
      assert.ok(
        rows.some(
          (r) =>
            r.label === 'Screen width overhang / stand base' &&
            r.status === 'within entered limits',
        ),
      );
    } else {
      assert.ok(
        rows.some(
          (r) =>
            r.label === 'Shell rear attachment / cabinet shell' &&
            r.status === 'within entered limits',
        ),
      );
      assert.ok(
        rows.some(
          (r) =>
            r.label === 'Shell rear attachment / stand post reach' &&
            r.status === 'within entered limits',
        ),
      );
      assert.ok(
        rows.some(
          (r) =>
            r.label === 'Screen width overhang / stand crossbar' &&
            r.status === 'within entered limits',
        ),
      );
    }

    // Mandatory physical review and non-structural cable cover boundary stay unknown.
    assert.ok(
      rows.some(
        (r) =>
          r.status === 'unknown' &&
          r.label.includes('physical review required') &&
          r.label.includes('anchorage'),
      ),
      arrangement,
    );
    assert.ok(
      rows.some(
        (r) =>
          r.status === 'unknown' &&
          r.label.includes('Cable cover (non-structural)') &&
          r.label.includes('never structural support or anti-tip restraint'),
      ),
      arrangement,
    );

    // 4-arg backward-compatible call without cabinet still runs stand checks cleanly.
    const fourArg = inspectEquipment(c.shell, eq, null, false);
    assert.ok(
      fourArg.some(
        (r) => r.label === 'Bracket reach / stand post' && r.status === 'within entered limits',
      ),
    );
    assert.ok(
      fourArg.some((r) => r.label === 'Stand solid depth / rear wall' && r.status === 'unknown'),
    );
  }
});

void test('floor base protrusion, caster interference, and attached plate limits report exact conflicts', async () => {
  const pedestal = await legend('pedestal');

  // Floor base protruding forward into pedestal shell -> conflict.
  const hitShell = readyCabinet(pedestal, 'floor');
  required(hitShell.equipment?.display?.stand).baseFrontOffset = 5;
  assert.ok(
    findResult(
      inspectEquipment(hitShell.shell, required(hitShell.equipment), null, false, hitShell),
      'Stand floor base / cabinet shell',
    ).some((r) => r.status === 'conflict'),
  );

  // Rolling pedestal with 4 in casters: floor base sliding into rear casters -> conflict.
  const rolling = readyCabinet(pedestal, 'floor');
  rolling.accessories = lockingCasters(rolling).added.map(({ id, label, x, up, follow }) => ({
    ...examplePart(rolling, 'caster'),
    id,
    label,
    x,
    up,
    ...(follow ? { follow } : {}),
    brake: 'total' as const,
    inset: 0,
  }));
  required(rolling.equipment?.display?.stand).baseFrontOffset = 8;
  assert.ok(
    inspectEquipment(rolling.shell, required(rolling.equipment), null, false, rolling).some(
      (r) => r.label.startsWith('Stand floor base / ') && r.status === 'conflict',
    ),
  );

  // Attached plate taller than shell back or too shallow to reach post -> conflict.
  const badAttach = readyCabinet(pedestal, 'attached');
  const attStand = required(badAttach.equipment?.display?.stand);
  attStand.attachHeight = 35;
  attStand.attachDepth = 1.5;
  const attRows = inspectEquipment(
    badAttach.shell,
    required(badAttach.equipment),
    null,
    false,
    badAttach,
  );
  assert.ok(
    attRows.some(
      (r) => r.label === 'Shell rear attachment / shell back face' && r.status === 'conflict',
    ),
  );
  assert.ok(
    attRows.some(
      (r) => r.label === 'Shell rear attachment / stand post reach' && r.status === 'conflict',
    ),
  );
});

void test('bracket reach, post penetration, screen overhang, load rating and example boundaries work for floor and attached', async () => {
  const pedestal = await legend('pedestal');

  // Bracket too short to span horizontal gap -> conflict.
  const shortBracket = readyCabinet(pedestal, 'floor');
  required(shortBracket.equipment?.display?.stand).bracketDepth = 1;
  assert.ok(
    inspectEquipment(
      shortBracket.shell,
      required(shortBracket.equipment),
      null,
      false,
      shortBracket,
    ).some((r) => r.label === 'Bracket reach / stand post' && r.status === 'conflict'),
  );

  // Display housing penetrating post (setback too small) -> conflict.
  const hitPost = readyCabinet(pedestal, 'floor');
  required(hitPost.equipment?.display?.stand).setback = 0.5;
  assert.ok(
    inspectEquipment(hitPost.shell, required(hitPost.equipment), null, false, hitPost).some(
      (r) => r.label === 'Display housing / stand post' && r.status === 'conflict',
    ),
  );

  // Bracket depth blank -> unknown.
  const blankBracket = readyCabinet(pedestal, 'attached');
  required(blankBracket.equipment?.display?.stand).bracketDepth = null;
  assert.ok(
    inspectEquipment(
      blankBracket.shell,
      required(blankBracket.equipment),
      null,
      false,
      blankBracket,
    ).some((r) => r.label === 'Bracket reach / stand post' && r.status === 'unknown'),
  );

  // Tilted display (15 deg): aligned clears, short bracket flags conflict.
  const tilted = readyCabinet(pedestal, 'floor');
  required(tilted.equipment?.display).body.tilt = 15;
  required(tilted.equipment?.display?.stand).setback = 4.25;
  required(tilted.equipment?.display?.stand).bracketDepth = 2;
  assert.ok(
    inspectEquipment(tilted.shell, required(tilted.equipment), null, false, tilted).some(
      (r) => r.label === 'Bracket reach / stand post' && r.status === 'within entered limits',
    ),
  );
  required(tilted.equipment?.display?.stand).bracketDepth = 0.5;
  assert.ok(
    inspectEquipment(tilted.shell, required(tilted.equipment), null, false, tilted).some(
      (r) => r.label === 'Bracket reach / stand post' && r.status === 'conflict',
    ),
  );

  // Screen lateral overhang (narrow base -> conflict; moderate -> possible conflict; null -> unknown) & front overhang over deck.
  const overhang = readyCabinet(pedestal, 'floor');
  required(overhang.equipment?.display?.stand).baseWidth = 12;
  required(overhang.equipment?.display).body.y = 11;
  const ovRows = inspectEquipment(
    overhang.shell,
    required(overhang.equipment),
    null,
    false,
    overhang,
  );
  assert.ok(
    ovRows.some((r) => r.label === 'Screen width overhang / stand base' && r.status === 'conflict'),
  );
  assert.ok(
    ovRows.some(
      (r) => r.label === 'Screen front overhang / control deck' && r.status === 'conflict',
    ),
  );
  required(overhang.equipment?.display?.stand).baseWidth = 28;
  assert.ok(
    inspectEquipment(overhang.shell, required(overhang.equipment), null, false, overhang).some(
      (r) => r.label === 'Screen width overhang / stand base' && r.status === 'possible conflict',
    ),
  );
  required(overhang.equipment?.display?.stand).baseWidth = null;
  assert.ok(
    inspectEquipment(overhang.shell, required(overhang.equipment), null, false, overhang).some(
      (r) => r.label === 'Screen width overhang / stand base' && r.status === 'unknown',
    ),
  );

  // Display mass exceeding load rating -> conflict; missing mass/rating -> unknown.
  const heavy = readyCabinet(pedestal, 'attached');
  required(heavy.equipment?.display).mass = 60;
  required(heavy.equipment?.display?.stand).loadRatingKg = 50;
  assert.ok(
    inspectEquipment(heavy.shell, required(heavy.equipment), null, false, heavy).some(
      (r) => r.label.includes('Stand load rating / display mass') && r.status === 'conflict',
    ),
  );
  assert.ok(
    inspectReview(heavy, null).findings.some(
      (f) => f.id === 'stand-load' && f.status === 'conflict',
    ),
  );
  required(heavy.equipment?.display?.stand).loadRatingKg = null;
  assert.ok(
    inspectEquipment(heavy.shell, required(heavy.equipment), null, false, heavy).some(
      (r) => r.label.includes('Stand load rating / display mass') && r.status === 'unknown',
    ),
  );

  // Example stand NEVER passes physical suitability even if numeric evidence fields are populated.
  for (const arrangement of ['floor', 'attached'] as const) {
    const ex = readyCabinet(pedestal, arrangement);
    required(ex.equipment?.display?.stand).kind = 'example';
    const exRows = inspectEquipment(ex.shell, required(ex.equipment), null, false, ex);
    assert.ok(
      exRows.some(
        (r) =>
          r.status === 'unknown' &&
          r.label.includes('Example display stand') &&
          r.label.includes('load rating') &&
          r.label.includes('stability') &&
          r.label.includes('anchorage'),
      ),
      arrangement,
    );
    assert.ok(
      !exRows.some(
        (r) =>
          (r.label.startsWith('Stand ') || r.label.startsWith('Bracket reach')) &&
          r.status === 'within entered limits',
      ),
      arrangement + ' example must never report within entered limits on stand checks',
    );
    const rev = inspectReview(ex, null);
    assert.ok(
      rev.findings.some(
        (f) =>
          f.id === 'stand-physical' &&
          f.status === 'unknown' &&
          f.next.includes('Example stand dimensions'),
      ),
    );
  }

  // Blank stand keeps all missing measurements and evidence explicitly unknown.
  const blank = structuredClone(pedestal);
  required(blank.equipment?.display).stand = blankDisplayStand('floor');
  const blankRows = inspectEquipment(blank.shell, required(blank.equipment), null, false, blank);
  assert.ok(
    blankRows.some((r) => r.label.includes('Stand · Stand setback') && r.status === 'unknown'),
  );
  assert.ok(
    blankRows.some(
      (r) => r.label.includes('Display stand · VESA mounting pattern') && r.status === 'unknown',
    ),
  );
});

void test('vents, plugs, tool, button, temporary rear service space, cable bend, channel and non-structural cover', async () => {
  const pedestal = await legend('pedestal');
  const c = readyCabinet(pedestal, 'floor');
  const eq = required(c.equipment);
  const d = required(eq.display);
  const stand = required(d.stand);

  // Occupied solid depth is 19 in (fy = -1, baseDepth = 18 -> minY = -19); rearService = 6 -> serviceMinY = -25.
  // With backClearance = 22: occupied solids FIT (+3 in), while temporary rear service space is BLOCKED (-3 in)!
  required(c.form).backClearance = 22;
  let rows = inspectEquipment(c.shell, eq, null, false, c);
  assert.ok(
    rows.some(
      (r) => r.label === 'Stand solid depth / rear wall' && r.status === 'within entered limits',
    ),
  );
  assert.ok(
    rows.some(
      (r) => r.label === 'Rear service space (temporary) / rear wall' && r.status === 'conflict',
    ),
  );

  // With backClearance = 15: BOTH occupied solids AND temporary rear service space are blocked!
  required(c.form).backClearance = 15;
  rows = inspectEquipment(c.shell, eq, null, false, c);
  assert.ok(
    rows.some((r) => r.label === 'Stand solid depth / rear wall' && r.status === 'conflict'),
  );
  assert.ok(
    rows.some(
      (r) => r.label === 'Rear service space (temporary) / rear wall' && r.status === 'conflict',
    ),
  );

  // With backClearance = null: both report unknown.
  required(c.form).backClearance = null;
  rows = inspectEquipment(c.shell, eq, null, false, c);
  assert.ok(
    rows.some((r) => r.label === 'Stand solid depth / rear wall' && r.status === 'unknown'),
  );
  assert.ok(
    rows.some(
      (r) => r.label === 'Rear service space (temporary) / rear wall' && r.status === 'unknown',
    ),
  );

  // Block vent and plug with stand post & rear wall.
  required(c.form).backClearance = 4;
  d.plug = { width: 4, height: 2, depth: 3.5, x: 0, up: 0, behind: 2 };
  d.vent = { width: 6, height: 4, depth: 3.5, x: 0, up: 1, behind: 2 };
  d.tool = { width: 3, height: 3, depth: 3.5, x: 0, up: -2, behind: 2 };
  rows = inspectEquipment(c.shell, eq, null, false, c);
  assert.ok(
    rows.some((r) => r.label === 'Connector space / Stand post' && r.status === 'conflict'),
  );
  assert.ok(rows.some((r) => r.label === 'Vent space / Stand post' && r.status === 'conflict'));
  assert.ok(rows.some((r) => r.label === 'Tool space / Stand post' && r.status === 'conflict'));
  assert.ok(rows.some((r) => r.label === 'Connector space / rear wall' && r.status === 'conflict'));
  assert.ok(rows.some((r) => r.label === 'Vent space / rear wall' && r.status === 'conflict'));

  // Cable bend exceeding available depth -> conflict; blank -> unknown.
  const bend = readyCabinet(pedestal, 'floor');
  const bStand = required(bend.equipment?.display?.stand);
  bStand.cableBend = 2.5;
  assert.ok(
    inspectEquipment(bend.shell, required(bend.equipment), null, false, bend).some(
      (r) => r.label === 'Cable bend / available clearance' && r.status === 'conflict',
    ),
  );
  bStand.cableBend = null;
  assert.ok(
    inspectEquipment(bend.shell, required(bend.equipment), null, false, bend).some(
      (r) => r.label === 'Cable bend / available clearance' && r.status === 'unknown',
    ),
  );

  // Channel wider than post -> conflict.
  bStand.cableBend = 1.25;
  bStand.channelWidth = 5;
  assert.ok(
    inspectEquipment(bend.shell, required(bend.equipment), null, false, bend).some(
      (r) => r.label === 'Stand cable channel / post section' && r.status === 'conflict',
    ),
  );

  // Non-structural cable cover never satisfies missing shell attachment on attached stand.
  const coverOnly = readyCabinet(pedestal, 'attached');
  const cStand = required(coverOnly.equipment?.display?.stand);
  cStand.attachFasteners = '';
  cStand.attachWidth = null;
  const sgCover = standGeometry(coverOnly);
  const coverPart = required(sgCover.parts.find((p) => p.standRole === 'cover'));
  assert.equal(coverPart.structural, false);
  assert.equal(coverPart.travelsWithCabinet, false);
  const covRows = inspectEquipment(
    coverOnly.shell,
    required(coverOnly.equipment),
    null,
    false,
    coverOnly,
  );
  assert.ok(
    covRows.some(
      (r) =>
        r.label.includes('Cable cover (non-structural)') &&
        r.label.includes('never structural support or anti-tip restraint') &&
        r.status === 'unknown',
    ),
  );
  assert.ok(
    covRows.some(
      (r) =>
        r.label.includes('Display stand · Shell attachment fasteners') && r.status === 'unknown',
    ),
  );
  assert.ok(
    covRows.some(
      (r) => r.label.includes('Stand · Shell attachment width') && r.status === 'unknown',
    ),
  );
  void stand;
});

void test('electronics obstacles, stand cable route verification, and suggestRoute work cleanly', async () => {
  const pedestal = await legend('pedestal');
  const c = readyCabinet(pedestal, 'floor');
  const pcMod = newModule('computer');
  pcMod.label = 'Pedestal PC';
  pcMod.body = { width: 8, height: 4, depth: 6, x: 21, y: 10, z: 12, tilt: 0 };
  required(c.equipment).modules.push(pcMod);

  // Attachments expose stand cable entry and pedestal entry only when stand is active.
  const refs = attachments(c);
  assert.ok(refs.some((a) => a.id === 'stand:entry'));
  assert.ok(refs.some((a) => a.id === 'stand:pedestal'));
  assert.ok(!attachments(pedestal).some((a) => a.id.startsWith('stand:')));

  // Obstacles include physical stand solids, excluding temporary rear service space.
  const obs = obstacles(c);
  assert.ok(obs.bodies.some((b) => b.owner === 'stand:post'));
  assert.ok(obs.bodies.some((b) => b.owner === 'stand:base'));
  assert.ok(!obs.bodies.some((b) => b.label.includes('Rear service')));

  // A stray wire slashing through the solid stand post is flagged as a conflict.
  const leftDev = { ...newDevice('load'), label: 'Left probe', x: 10, y: -4.25, z: 30 };
  const rightDev = { ...newDevice('load'), label: 'Right probe', x: 32, y: -4.25, z: 30 };
  const strayLead = newLead('signal', leftDev.id, rightDev.id);
  const strayInfo = routeInfo(c, { devices: [leftDev, rightDev], leads: [strayLead] }, strayLead);
  assert.ok([...strayInfo.hits].some((h) => h.owner === 'stand:post'));
  assert.ok(
    strayInfo.findings.some((f) => f.level === 'conflict' && f.message.includes('Stand post')),
  );

  // Display-to-PC route proposed by suggestRoute follows standGeometry(c).route down the post channel with 0 hits.
  const tvDev = { ...newDevice('load'), label: 'Display', part: 'display' };
  const pcDev = { ...newDevice('host'), label: 'Pedestal PC', part: 'module:' + pcMod.id };
  const tvLead = newLead('signal', tvDev.id, pcDev.id);
  const plan = { devices: [tvDev, pcDev], leads: [tvLead] };
  const scene = routeScene(c);
  const suggested = suggestRoute(c, plan, tvLead, scene, 3);
  assert.ok(!('reason' in suggested), 'reason' in suggested ? suggested.reason : '');
  assert.ok(suggested.points.length >= 4);
  const verified = routeInfo(c, { devices: [tvDev, pcDev], leads: [suggested] }, suggested, scene);
  assert.equal(verified.hits.size, 0);
  assert.ok(verified.distance !== null && verified.distance > 30);
  assert.equal(verified.estimate, verified.distance + 3);
  assert.ok(
    verified.findings.some(
      (f) => f.level === 'note' && f.message.includes('follows the display stand cable route'),
    ),
  );
  assert.ok(!verified.findings.some((f) => f.message.includes('Path leaves the shell')));

  // Reverse direction (interior PC -> stand:entry) with an interior cross rail blocking straight entry detours cleanly.
  const withRail: Cabinet = {
    ...c,
    rails: [{ label: 'Rear rail', y: 4, z: 12, depth: 1.5, height: 2 }],
  };
  const entryDev = { ...newDevice('load'), label: 'Stand entry', part: 'stand:entry' };
  const revLead = newLead('signal', pcDev.id, entryDev.id);
  const revPlan = { devices: [pcDev, entryDev], leads: [revLead] };
  const revScene = routeScene(withRail);
  const revSug = suggestRoute(withRail, revPlan, revLead, revScene, 2);
  assert.ok(!('reason' in revSug), 'reason' in revSug ? revSug.reason : '');
  const revInfo = routeInfo(
    withRail,
    { devices: [pcDev, entryDev], leads: [revSug] },
    revSug,
    revScene,
  );
  assert.equal(revInfo.hits.size, 0);
  assert.ok(!revInfo.findings.some((f) => f.message.includes('Path leaves the shell')));

  // Removing channelWidth stops silently routing down an unmeasured post.
  const noChannel = structuredClone(c);
  required(noChannel.equipment?.display?.stand).channelWidth = null;
  const blocked = suggestRoute(noChannel, plan, tvLead, routeScene(noChannel), 3);
  assert.ok('reason' in blocked);
});

void test('2-player and 4-player sightlines clear properly positioned rear stands and catch misplaced stand solids', async () => {
  // 2-player Open pedestal with floor & attached stands.
  const pedestal = await legend('pedestal');
  for (const arrangement of ['floor', 'attached'] as const) {
    const c = readyCabinet(pedestal, arrangement);
    assert.deepEqual(
      stationChecks(c, true).filter(
        (s) => s.level === 'conflict' && s.message.includes('Sightline'),
      ),
      [],
      '2P ' + arrangement,
    );
  }

  // Misplaced stand post between eye and screen on 2P deck -> sightline conflict!
  const blocked2P = readyCabinet(pedestal, 'floor');
  required(blocked2P.equipment?.display).body.y = -6;
  required(blocked2P.equipment?.display?.stand).setback = 1;
  assert.ok(
    stationChecks(blocked2P, true).some(
      (s) =>
        s.level === 'conflict' &&
        s.message.includes('Sightline') &&
        s.message.includes('Stand post'),
    ),
  );

  // 4-player wide deck with external TV + rear stand: clear when properly positioned, conflict when post blocks sightline.
  const wide4P = readyCabinet(pedestal, 'attached');
  wide4P.shell = { ...wide4P.shell, width: 64 };
  wide4P.players = examplePlayers(wide4P, 4);
  required(wide4P.equipment?.display).body.x = 32;
  assert.equal(wide4P.players.stations.length, 4);
  assert.deepEqual(
    stationChecks(wide4P, true).filter(
      (s) => s.level === 'conflict' && s.message.includes('Sightline'),
    ),
    [],
    '4P clear sightlines',
  );

  const blocked4P = structuredClone(wide4P);
  required(blocked4P.equipment?.display).body.y = -6;
  required(blocked4P.equipment?.display?.stand).setback = 1;
  const hits4P = stationChecks(blocked4P, true).filter(
    (s) => s.level === 'conflict' && s.message.includes('Sightline') && s.message.includes('Stand'),
  );
  assert.ok(hits4P.length >= 2, 'Multiple 4P stations catch misplaced stand post');
});

void test('dual removable fight sticks check seated, lid and removal independently while keeping the other stick and wiring intact', async () => {
  for (const presetId of ['dock', 'dock-32', 'dock-43'] as const) {
    const base = await legend(presetId);
    const c = structuredClone(base);
    // Low pedestal-height shell with external TV + rear stand alongside the two removable fight sticks.
    c.shell = {
      ...c.shell,
      height: 36,
      rakeZ: 34,
      crownZ: 35,
    };
    const eq = required(c.equipment);
    const d = required(eq.display);
    d.external = true;
    d.body = { ...d.body, y: 1, z: 50, tilt: 0 };
    d.stand = measuredStand(c, presetId === 'dock-43' ? 'attached' : 'floor');
    eq.source = 'Measured dock pedestal · 2026-12';
    eq.gap = 0.25;
    eq.tolerance = 0.125;

    // Wire both removable sticks independently with GP2040 encoders.
    const panels = cabinetPanels(c);
    const dockPanels = panels.filter((p) => p.id.startsWith('dock:'));
    assert.equal(dockPanels.length, 2, presetId);
    const groups = wireGroups(panels);
    const boards = groups.map(() => gpEncoder());
    const choices = groups.map((g, i) => ({
      group: g.id,
      board: required(boards[i]).id,
      prefix: 'P' + (i + 1),
      chain: true,
    }));
    const { wiring } = proposeWiring({ boards, links: [] }, panels, choices);
    assert.deepEqual(
      wiringChecks(wiring, panels).filter((w) => w.level === 'conflict'),
      [],
      presetId,
    );

    // Properly positioned rear stand clears BOTH sticks' seated, lid and removal sweeps!
    const mount = required(c.mount);
    const clearFit = required(fitMount(c.shell, mount, eq, c));
    assert.equal(clearFit.items.length, 2);
    for (const item of clearFit.items) {
      assert.ok(
        !item.hits.some((h) => h.target.includes('Stand')),
        presetId + ' · ' + item.label + ' should clear rear stand',
      );
    }

    // Add a hinged-top lid motion to Player 1 and shift a stand post behind Player 1 only,
    // plus give Player 1 a vertical lift colliding with a low overhanging bracket, keeping Player 2 clear!
    const blocked = structuredClone(c);
    const bMount = required(blocked.mount);
    assert.equal(bMount.source.kind, 'arcade-builders-dock');
    const p2Before = structuredClone(bMount.source.slots[1]);
    const p2SourceBefore = structuredClone(bMount.source.sources);
    // Give Player 1 an upward vertical lift and put display + stand bracket forward on Player 1's X side only!
    required(bMount.slots[0]).lift = 'vertical';
    required(bMount.slots[0]).distance = 12;
    const bDisplay = required(blocked.equipment?.display);
    bDisplay.body = { ...bDisplay.body, x: 10, y: 23, z: 42, height: 10 };
    const bStand = required(bDisplay.stand);
    bStand.postCount = 1;
    bStand.postSpacing = null;
    bStand.offsetX = 0;
    bStand.setback = 0;
    bStand.bracketWidth = 10;
    bStand.bracketHeight = 8;
    bStand.bracketDepth = 21;

    const blockedFit = required(
      fitMount(blocked.shell, bMount, required(blocked.equipment), blocked),
    );
    const p1 = required(blockedFit.items[0]);
    const p2 = required(blockedFit.items[1]);
    assert.ok(
      p1.hits.some((h) => h.action === 'remove' && h.target.includes('Display mounting bracket')),
      presetId + ' Player 1 vertical removal must catch stand bracket',
    );
    assert.ok(
      !p2.hits.some(
        (h) => h.target.includes('Stand') || h.target.includes('Display mounting bracket'),
      ),
      presetId + ' Player 2 must stay completely clear',
    );

    // Also verify seated and hinged-lid sweeps catch stand solids on Player 1 only!
    const lidTest = structuredClone(blocked);
    const lMount = required(lidTest.mount);
    assert.equal(lMount.source.kind, 'arcade-builders-dock');
    const p1Doc = required(lMount.source.sources[0]).enclosure;
    p1Doc.measurements.installation = {
      enclosureId: p1Doc.id,
      sourceSha256: p1Doc.source.sha256,
      datumLabel: p1Doc.datumLabel,
      allowance: 0,
      volumes: [],
      supports: [],
    };
    p1Doc.measurements.service = {
      bindings: [],
      closedSupportIds: [],
      motion: {
        kind: 'hinge',
        axis: 'x',
        style: 'continuous',
        pivotY: 0,
        pivotZ: 3.75,
        openDegrees: 90,
        stopDegrees: 90,
      },
      latchEngaged: 'unknown',
      holdOpen: 'unknown',
      pinchReview: 'unknown',
      cable: { state: 'unknown' },
    };
    required(lMount.slots[0]).service = 'installed';
    const lidFit = required(fitMount(lidTest.shell, lMount, required(lidTest.equipment), lidTest));
    assert.ok(
      required(lidFit.items[0]).hits.some(
        (h) => h.action === 'lid' && h.target.includes('Display mounting bracket'),
      ),
      presetId + ' Player 1 hinged lid must catch overhanging stand bracket',
    );
    assert.ok(
      !required(lidFit.items[1]).hits.some(
        (h) => h.target.includes('Stand') || h.target.includes('Display mounting bracket'),
      ),
      presetId + ' Player 2 lid/seated must stay clear',
    );
    // Seated hit when bracket drops down into Player 1's seated box only.
    const seatedTest = structuredClone(blocked);
    required(seatedTest.equipment?.display).body.z = required(seatedTest.shell.rear) + 2;
    const seatedFit = required(
      fitMount(
        seatedTest.shell,
        required(seatedTest.mount),
        required(seatedTest.equipment),
        seatedTest,
      ),
    );
    assert.ok(
      required(seatedFit.items[0]).hits.some(
        (h) => h.action === 'seated' && h.target.includes('Display mounting bracket'),
      ),
      presetId + ' Player 1 seated check must catch stand bracket',
    );
    assert.ok(
      !required(seatedFit.items[1]).hits.some((h) => h.target.includes('Display mounting bracket')),
      presetId + ' Player 2 seated check must stay clear',
    );

    // Equipment & Review surface Player 1 hit while preserving Player 2 placement and both sticks' independent wiring!
    const eqRes = inspectEquipment(
      blocked.shell,
      required(blocked.equipment),
      blockedFit,
      true,
      blocked,
    );
    assert.ok(
      eqRes.some(
        (r) =>
          r.station === 0 && r.action === 'remove' && r.label.includes('Display mounting bracket'),
      ),
    );
    assert.ok(!eqRes.some((r) => r.station === 1 && r.label.includes('Display mounting bracket')));
    assert.deepEqual(bMount.source.slots[1], p2Before);
    assert.deepEqual(bMount.source.sources, p2SourceBefore);

    // Auto electronics keeps both independent dock:* USB harnesses intact even with a display stand present.
    const draft = draftPlan(c, wiring);
    const auto = autoElectronics(c, draft, wiring, 2);
    assert.equal(auto.added.length, 2, presetId);
    assert.deepEqual(
      wiringChecks(wiring, cabinetPanels(blocked)).filter((w) => w.level === 'conflict'),
      [],
      presetId + ' wiring stays intact after stand edit',
    );
  }
});

void test('review-checks transport, mass, overhang, accessReview and legacy freestanding behavior', async () => {
  const pedestal = await legend('pedestal');

  // Legacy freestanding (external: true, no stand): preserves exact unknown and zero stand findings.
  const legacyEq = inspectEquipment(
    pedestal.shell,
    required(pedestal.equipment),
    null,
    false,
    pedestal,
  );
  assert.ok(
    legacyEq.some(
      (r) =>
        r.label === 'Freestanding display · check stand, cables and transport separately' &&
        r.status === 'unknown',
    ),
  );
  const legacyRev = inspectReview(pedestal, null);
  assert.ok(!legacyRev.findings.some((f) => f.id.startsWith('stand-')));

  // Floor stand: cabinet totalMassKg excludes stand & display; transport finding reports separate weight & envelope.
  const floorDoc = readyCabinet(pedestal, 'floor');
  const floorRev = inspectReview(floorDoc, null);
  assert.equal(floorRev.totalMassKg, 32); // 24 + 6 + 2
  const floorTrans = required(floorRev.findings.find((f) => f.id === 'stand-transport'));
  assert.equal(floorTrans.area, 'transport');
  assert.equal(floorTrans.status, 'within entered limits');
  assert.match(floorTrans.next, /26 kg/); // 14 stand + 12 display

  // Attached stand: cabinet totalMassKg INCLUDES standMassKg, and non-stripped passage checks include rear projection!
  const attDoc = readyCabinet(pedestal, 'attached');
  const doorway = newPassage();
  doorway.label = 'Hall doorway';
  doorway.width = 24;
  doorway.height = 80;
  doorway.allowance = 0.5;
  doorway.orientation = 'rotated';
  required(attDoc.review).passages.push(doorway);
  // Shell depth is 22 in (passes 23 in net doorway), but attached stand projects 5 in behind Y=0 -> depth 27 in (conflict!).
  const attRev = inspectReview(attDoc, null);
  assert.equal(attRev.totalMassKg, 46); // 24 + 6 + 2 + 14 attached stand
  assert.ok(
    attRev.findings.some((f) => f.id === 't-' + doorway.id && f.status === 'conflict'),
    'Attached rear stand depth exceeds rotated doorway',
  );
  assert.ok(
    attRev.findings.some((f) => f.id === 'stand-overhang' && f.status === 'possible conflict'),
  );
  // Missing standMassKg on attached stand leaves cabinet totalMassKg unknown!
  required(attDoc.equipment?.display?.stand).standMassKg = null;
  assert.equal(inspectReview(attDoc, null).totalMassKg, null);

  // accessReview classifies stand access, service, support and transport findings cleanly.
  const access = await accessReview(floorDoc, 'in');
  assert.ok(access.groups.some((g) => g.state === 'Service' && g.input.includes('display stand')));
  assert.ok(access.groups.some((g) => g.state === 'Play' && g.input.includes('display stand')));
});
