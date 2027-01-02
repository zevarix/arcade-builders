import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BROOK_BOARD_VARIANT_IDS,
  brookBoardSpecs,
} from '../../.build/editor/hardware/brook-encoders.mjs';
import {
  ENCODER_PROFILE_IDS,
  canonicalizeControlAction,
  checkPlatformCompatibility,
  createCatalogEncoder,
  detectEncoderProfileId,
  encoderProfiles,
  getEncoderCatalogMeta,
  getEncoderProfile,
  inspectEncoderTerminals,
  isEncoderProfileId,
  listEncoderProfiles,
  mapControlsToProfile,
  previewEncoderProfileSwap,
  validateEncoderMeta,
  type ControlMappingRequest,
} from '../../.build/editor/editor/encoder-profiles.mjs';
import {
  validateWiring,
  wiringChecks,
  type Encoder,
  type Link,
  type WirePanel,
  type WireTarget,
  type Wiring,
} from '../../.build/editor/editor/wire-model.mjs';
import { required } from '../tooling-helpers.mts';

function makeTarget(
  panelId: string,
  part: string,
  suffix: string,
  name: string,
  label: string,
  kind: WireTarget['kind'],
  role?: string,
): WireTarget {
  return {
    id: `${panelId}:${part}:${suffix}`,
    panel: panelId,
    part,
    name,
    label,
    kind,
    x: 2,
    y: 2,
    diameter: 1.18,
    ...(role !== undefined ? { role } : {}),
  };
}

function buildStandardSixButtonControls(panelId: string): {
  readonly panel: WirePanel;
  readonly requests: readonly ControlMappingRequest[];
} {
  const targets: WireTarget[] = [
    makeTarget(panelId, 'stick', 'up', 'Joystick', 'Up', 'signal', 'Up'),
    makeTarget(panelId, 'stick', 'down', 'Joystick', 'Down', 'signal', 'Down'),
    makeTarget(panelId, 'stick', 'left', 'Joystick', 'Left', 'signal', 'Left'),
    makeTarget(panelId, 'stick', 'right', 'Joystick', 'Right', 'signal', 'Right'),
    makeTarget(panelId, 'stick', 'ground', 'Joystick', 'Ground', 'ground'),
    makeTarget(panelId, 'b1', 'input', 'LP', 'Signal', 'signal', 'LP'),
    makeTarget(panelId, 'b1', 'ground', 'LP', 'Ground', 'ground'),
    makeTarget(panelId, 'b2', 'input', 'MP', 'Signal', 'signal', 'MP'),
    makeTarget(panelId, 'b2', 'ground', 'MP', 'Ground', 'ground'),
    makeTarget(panelId, 'b3', 'input', 'HP', 'Signal', 'signal', 'HP'),
    makeTarget(panelId, 'b3', 'ground', 'HP', 'Ground', 'ground'),
    makeTarget(panelId, 'b4', 'input', 'LK', 'Signal', 'signal', 'LK'),
    makeTarget(panelId, 'b4', 'ground', 'LK', 'Ground', 'ground'),
    makeTarget(panelId, 'b5', 'input', 'MK', 'Signal', 'signal', 'MK'),
    makeTarget(panelId, 'b5', 'ground', 'MK', 'Ground', 'ground'),
    makeTarget(panelId, 'b6', 'input', 'HK', 'Signal', 'signal', 'HK'),
    makeTarget(panelId, 'b6', 'ground', 'HK', 'Ground', 'ground'),
    makeTarget(panelId, 'start', 'input', 'Start', 'Signal', 'signal', 'Start'),
    makeTarget(panelId, 'start', 'ground', 'Start', 'Ground', 'ground'),
    makeTarget(panelId, 'coin', 'input', 'Coin', 'Signal', 'signal', 'Coin'),
    makeTarget(panelId, 'coin', 'ground', 'Coin', 'Ground', 'ground'),
    makeTarget(panelId, 'home', 'input', 'Home', 'Signal', 'signal', 'Home'),
    makeTarget(panelId, 'home', 'ground', 'Home', 'Ground', 'ground'),
    makeTarget(panelId, 'l3', 'input', 'L3', 'Signal', 'signal', 'L3'),
    makeTarget(panelId, 'l3', 'ground', 'L3', 'Ground', 'ground'),
    makeTarget(panelId, 'r3', 'input', 'R3', 'Signal', 'signal', 'R3'),
    makeTarget(panelId, 'r3', 'ground', 'R3', 'Ground', 'ground'),
    makeTarget(panelId, 'tp', 'input', 'Touchpad', 'Signal', 'signal', 'Touchpad'),
    makeTarget(panelId, 'tp', 'ground', 'Touchpad', 'Ground', 'ground'),
  ];
  const requests: ControlMappingRequest[] = targets.map((t) => ({
    targetId: t.id,
    action: t.kind === 'signal' ? (t.role ?? t.label) : '',
    kind: t.kind === 'external' ? 'signal' : t.kind,
  }));
  return {
    panel: { id: panelId, name: panelId, width: 14, depth: 9, targets },
    requests,
  };
}

void test('#784 catalog covers all 5 Brook models + Pico + manual and round-trips strictly through validateWiring', () => {
  assert.deepEqual(
    [...ENCODER_PROFILE_IDS],
    [...BROOK_BOARD_VARIANT_IDS, 'gp2040-pico-r3', 'manual-encoder'],
  );
  assert.equal(listEncoderProfiles().length, 7);
  assert.equal(isEncoderProfileId('brook-gen5-full'), true);
  assert.equal(isEncoderProfileId('bogus-board'), false);
  assert.equal(getEncoderProfile('bogus-board'), undefined);

  for (const profileId of ENCODER_PROFILE_IDS) {
    const profile = required(getEncoderProfile(profileId));
    assert.equal(profile.id, profileId);
    assert.equal(encoderProfiles[profileId], profile);

    const enc = createCatalogEncoder(profileId, {
      id: `enc-${profileId}`,
      player: 'P1',
    });
    const meta = required(getEncoderCatalogMeta(enc));
    assert.equal(meta.variantId, profileId);
    // observedPlatforms must NEVER be auto-populated from vendor documentation.
    assert.equal(meta.observedPlatforms, undefined);

    // Valid under wire-model.mts directly AND after full JSON save/reload round-trip.
    const direct = validateWiring({ boards: [enc], links: [] });
    const reloaded = validateWiring(JSON.parse(JSON.stringify(direct)));
    const reloadedBoard = required(reloaded.boards[0]);
    assert.equal(detectEncoderProfileId(enc), profileId);
    assert.equal(detectEncoderProfileId(reloadedBoard), profileId);

    // Zero conflicts in wire-checks.mts across every catalog board.
    const checks = wiringChecks(reloaded, []);
    assert.deepEqual(
      checks.filter((c) => c.level === 'conflict'),
      [],
      `${profileId} should produce zero wiring conflicts`,
    );
    if (profileId !== 'manual-encoder') {
      assert.deepEqual(checks, [], `${profileId} should carry complete board metadata`);
    }
  }

  // Strict layout drawing & wireless connector isolation across Brook models.
  assert.ok(encoderProfiles['brook-gen5-full'].sourceRevision.includes('ev-brook-gen5-layout'));
  for (const other of [
    'brook-gen5-mini',
    'brook-gen5x-full',
    'brook-gen5x-mini',
    'brook-gen5w-full',
  ] as const) {
    assert.ok(
      !encoderProfiles[other].sourceRevision.includes('ev-brook-gen5-layout'),
      `${other} must never inherit gen-5-layout.png`,
    );
  }
  for (const wired of [
    'brook-gen5-full',
    'brook-gen5-mini',
    'brook-gen5x-full',
    'brook-gen5x-mini',
  ] as const) {
    const cids = encoderProfiles[wired].terminals.map((t) => t.connectorId);
    assert.ok(!cids.includes('j-battery'), `${wired} must not include j-battery`);
    assert.ok(!cids.includes('j-antenna'), `${wired} must not include j-antenna`);
  }
  const gen5wBattery = required(
    encoderProfiles['brook-gen5w-full'].terminals.find((t) => t.connectorId === 'j-battery'),
  );
  assert.equal(gen5wBattery.role, 'power');
  assert.equal(gen5wBattery.status, 'reserved');
  assert.equal(gen5wBattery.autoAssignable, false);
  assert.ok(required(gen5wBattery.reason).includes('polarity'));
  assert.ok(
    required(gen5wBattery.reason).includes(
      required(brookBoardSpecs['brook-gen5w-full'].conflicts[0]),
    ),
  );
});

void test('#784 full-size Gen-5 uses exact Brook/OSC 20-pin pinout, silkscreen screw terminals, and maps standard controls cleanly', () => {
  const gen5 = encoderProfiles['brook-gen5-full'];
  const j20Rows = gen5.terminals.filter((t) => t.connectorId === 'j-20pin');
  const expected20Pin: readonly (readonly [number, string | undefined, string])[] = [
    [1, undefined, 'power'],
    [2, undefined, 'power'],
    [3, undefined, 'ground'],
    [4, undefined, 'ground'],
    [5, '4K', 'signal'],
    [6, '3K', 'signal'],
    [7, '2K', 'signal'],
    [8, '1K', 'signal'],
    [9, undefined, 'ground'],
    [10, '4P', 'signal'],
    [11, '3P', 'signal'],
    [12, '2P', 'signal'],
    [13, '1P', 'signal'],
    [14, 'START', 'signal'],
    [15, 'HOME', 'signal'],
    [16, 'SELECT', 'signal'],
    [17, 'LEFT', 'signal'],
    [18, 'RIGHT', 'signal'],
    [19, 'DOWN', 'signal'],
    [20, 'UP', 'signal'],
  ];
  assert.equal(j20Rows.length, 20);
  expected20Pin.forEach(([pin, action, role], idx) => {
    const row = required(j20Rows[idx]);
    assert.equal(row.pinNumber, pin);
    assert.equal(row.canonicalAction, action);
    assert.equal(row.role, role);
    assert.equal(row.autoAssignable, role !== 'power');
  });

  // Confirm 20-pin Brook/OSC vs Focus Attack numbering caveat and USB-B right short edge orientation.
  const j20Conn = required(gen5.connectors.find((c) => c.id === 'j-20pin'));
  assert.ok(j20Conn.notes.includes('Pins 1–2') && j20Conn.notes.includes('Focus Attack'));
  assert.ok(j20Conn.notes.includes('19–20'));
  assert.equal(
    gen5.pinOrderFront,
    'Component side, USB-B on right short edge (matching gen-5-layout.png; verify orientation on physical PCB)',
  );
  assert.ok(!gen5.pinOrderFront.includes('USB-B left'));

  // Confirm silkscreen-labeled screw terminals (pinNumber === null, zero fabricated ST-1..ST-21).
  const expectedScrewCodes = [
    'ST-VCC',
    'ST-GND',
    'ST-UP',
    'ST-DOWN',
    'ST-LEFT',
    'ST-RIGHT',
    'ST-1P',
    'ST-2P',
    'ST-3P',
    'ST-4P',
    'ST-1K',
    'ST-2K',
    'ST-3K',
    'ST-4K',
    'ST-START',
    'ST-SELECT',
    'ST-HOME',
    'ST-TURBO',
    'ST-L3',
    'ST-R3',
    'ST-TP',
  ];
  for (const id of ['brook-gen5-full', 'brook-gen5x-full'] as const) {
    const profile = encoderProfiles[id];
    const screwRows = profile.terminals.filter((t) => t.connectorId === 'j-screw-terminals');
    assert.deepEqual(
      screwRows.map((t) => t.pinCode),
      expectedScrewCodes,
    );
    for (const row of screwRows) {
      assert.equal(row.pinNumber, null);
      assert.ok(
        !/^ST-\d+$/.test(row.pinCode),
        `${row.pinCode} must not use sequential ST-1..ST-21`,
      );
    }
    const screwConn = required(profile.connectors.find((c) => c.id === 'j-screw-terminals'));
    assert.ok(screwConn.notes.includes('Match PCB silkscreen label directly'));
    assert.ok(screwConn.notes.includes('not numbered 1..21'));
  }

  const { panel, requests } = buildStandardSixButtonControls('players:p1');
  const mapped = mapControlsToProfile('brook-gen5-full', requests, {
    id: 'enc-p1',
    player: 'P1',
    plug: 'P1',
  });

  assert.equal(mapped.held.length, 0);
  assert.equal(mapped.mapped.length, requests.length);

  // Verify exact verified Brook/OSC 20-pin and 4-pin aux pin assignments.
  const pinByAction = new Map(
    mapped.mapped.filter((m) => m.kind === 'signal').map((m) => [m.action, required(m.terminal)]),
  );
  assert.equal(pinByAction.get('Up')?.id, 'j-20pin-20');
  assert.equal(pinByAction.get('Down')?.id, 'j-20pin-19');
  assert.equal(pinByAction.get('Left')?.id, 'j-20pin-17');
  assert.equal(pinByAction.get('Right')?.id, 'j-20pin-18');
  assert.equal(pinByAction.get('LP')?.id, 'j-20pin-13');
  assert.equal(pinByAction.get('MP')?.id, 'j-20pin-12');
  assert.equal(pinByAction.get('HP')?.id, 'j-20pin-11');
  assert.equal(pinByAction.get('LK')?.id, 'j-20pin-8');
  assert.equal(pinByAction.get('MK')?.id, 'j-20pin-7');
  assert.equal(pinByAction.get('HK')?.id, 'j-20pin-6');
  assert.equal(pinByAction.get('Start')?.id, 'j-20pin-14');
  assert.equal(pinByAction.get('Home')?.id, 'j-20pin-15');
  assert.equal(pinByAction.get('Coin')?.id, 'j-20pin-16');
  assert.equal(pinByAction.get('L3')?.id, 'j-4pin-aux-4');
  assert.equal(pinByAction.get('R3')?.id, 'j-4pin-aux-3');
  assert.equal(pinByAction.get('Touchpad')?.id, 'j-4pin-aux-2');

  // Verify no reserved/power/lighting pins were consumed.
  for (const link of mapped.links) {
    assert.ok(
      !['j-20pin-1', 'j-20pin-2', 'j-screw-vcc', 'j-rgb-led-1', 'j-oled-1', 'j-usb-b-1'].includes(
        link.pin,
      ),
    );
  }

  // Round-trip through validateWiring & wiringChecks with zero conflicts/unknowns.
  const validated = validateWiring(JSON.parse(JSON.stringify(mapped.wiring)));
  const checks = wiringChecks(validated, [panel]);
  assert.deepEqual(checks, []);

  // Turbo maps to silkscreen screw terminal on Gen-5, but is HELD on Gen-5X and Gen-5W.
  const turboReq: readonly ControlMappingRequest[] = [
    { targetId: 'p:turbo:input', action: 'Turbo', kind: 'signal' },
    { targetId: 'p:led:power', action: 'Power', kind: 'power' },
  ];
  const gen5Turbo = mapControlsToProfile('brook-gen5-full', turboReq, { id: 'enc-g5' });
  assert.equal(required(gen5Turbo.mapped[0]?.terminal).id, 'j-screw-turbo');
  assert.equal(required(gen5Turbo.mapped[0]?.terminal).pinCode, 'ST-TURBO');
  assert.equal(required(gen5Turbo.mapped[0]?.terminal).pinNumber, null);
  assert.equal(gen5Turbo.held.length, 1);
  assert.equal(gen5Turbo.held[0]?.kind, 'power');

  const gen5xTurbo = mapControlsToProfile('brook-gen5x-full', turboReq, { id: 'enc-g5x' });
  assert.equal(gen5xTurbo.mapped.length, 0);
  assert.equal(gen5xTurbo.held.length, 2);

  const gen5wTurbo = mapControlsToProfile('brook-gen5w-full', turboReq, { id: 'enc-g5w' });
  assert.equal(gen5wTurbo.mapped.length, 0);
  assert.equal(gen5wTurbo.held.length, 2);
  assert.ok(required(gen5wTurbo.held[0]?.heldReason).includes('Gen-5W'));
});

void test('#784 front vs reversed/underside orientation mirrors dual-row headers, reverses numeric single-row headers, and annotates unnumbered silkscreen blocks', () => {
  const front = inspectEncoderTerminals('brook-gen5-full', 'front');
  const underside = inspectEncoderTerminals('brook-gen5-full', 'underside');

  assert.equal(front.orientation, 'front');
  assert.equal(front.reversedNotice, null);
  assert.equal(front.conflicts.length, 0);
  assert.equal(front.unknowns.length, 0);
  assert.equal(front.holdCount, 0);
  assert.equal(front.autoAssignableCount, 42); // 18 j-20pin + 4 j-4pin-aux + 20 j-screw-terminals

  assert.equal(underside.orientation, 'underside');
  assert.ok(underside.reversedNotice?.includes('mirrored'));
  assert.equal(underside.autoAssignableCount, front.autoAssignableCount);

  // Dual-row 20-pin header: front [odd left, even right] vs underside [even left, odd right].
  assert.equal(front.dualRowPairs.length, 10);
  assert.equal(underside.dualRowPairs.length, 10);

  const frontRow1 = required(front.dualRowPairs[0]);
  const underRow1 = required(underside.dualRowPairs[0]);
  assert.equal(frontRow1.left.pinNumber, 1);
  assert.equal(frontRow1.right.pinNumber, 2);
  assert.equal(underRow1.left.pinNumber, 2);
  assert.equal(underRow1.right.pinNumber, 1);
  assert.equal(frontRow1.left.autoAssignable, false);
  assert.equal(frontRow1.right.autoAssignable, false);

  const frontRow9 = required(front.dualRowPairs[8]);
  const underRow9 = required(underside.dualRowPairs[8]);
  assert.equal(frontRow9.left.signalLabel, 'Left');
  assert.equal(frontRow9.right.signalLabel, 'Right');
  assert.equal(underRow9.left.signalLabel, 'Right');
  assert.equal(underRow9.right.signalLabel, 'Left');

  const frontRow10 = required(front.dualRowPairs[9]);
  const underRow10 = required(underside.dualRowPairs[9]);
  assert.equal(frontRow10.left.pinNumber, 19);
  assert.equal(frontRow10.right.pinNumber, 20);
  assert.equal(underRow10.left.pinNumber, 20);
  assert.equal(underRow10.right.pinNumber, 19);
  assert.equal(frontRow10.left.signalLabel, 'Down');
  assert.equal(frontRow10.right.signalLabel, 'Up');
  assert.equal(underRow10.left.signalLabel, 'Up');
  assert.equal(underRow10.right.signalLabel, 'Down');
  assert.equal(frontRow10.left.autoAssignable, true);
  assert.equal(frontRow10.right.autoAssignable, true);

  // Single-row 4-pin aux header reverses left-to-right on underside view.
  const frontAux = front.rows.filter((r) => r.connectorId === 'j-4pin-aux').map((r) => r.pinNumber);
  const underAux = underside.rows
    .filter((r) => r.connectorId === 'j-4pin-aux')
    .map((r) => r.pinNumber);
  assert.deepEqual(frontAux, [1, 2, 3, 4]);
  assert.deepEqual(underAux, [4, 3, 2, 1]);

  // Any other single-row connector with numeric pinNumber !== null ALSO reverses on underside.
  const customNumbered: Encoder = {
    ...createCatalogEncoder('manual-encoder', { id: 'enc-single-row' }),
    terminals: [1, 2, 3, 4, 5].map((n) => ({
      id: `sr-${n}`,
      label: `${n} · Pin ${n}`,
      gpio: `PIN-${n}`,
      kind: n === 1 ? 'ground' : 'signal',
      status: 'available',
    })),
  };
  const customFront = inspectEncoderTerminals(customNumbered, 'front').rows.map((r) => r.pinNumber);
  const customUnder = inspectEncoderTerminals(customNumbered, 'underside').rows.map(
    (r) => r.pinNumber,
  );
  assert.deepEqual(customFront, [1, 2, 3, 4, 5]);
  assert.deepEqual(customUnder, [5, 4, 3, 2, 1]);

  // Unnumbered screw-terminal blocks (pinNumber === null) keep order and carry underside silkscreen guidance.
  const frontScrew = front.rows
    .filter((r) => r.connectorId === 'j-screw-terminals')
    .map((r) => r.pinCode);
  const underScrewRows = underside.rows.filter((r) => r.connectorId === 'j-screw-terminals');
  assert.deepEqual(
    underScrewRows.map((r) => r.pinCode),
    frontScrew,
  );
  for (const row of underScrewRows) {
    assert.equal(row.pinNumber, null);
    assert.ok(required(row.manualReviewPath).includes('silkscreen'));
  }

  // Pico 2×20 header also mirrors left/right columns between front and underside.
  const picoFront = inspectEncoderTerminals('gp2040-pico-r3', 'front');
  const picoUnder = inspectEncoderTerminals('gp2040-pico-r3', 'underside');
  assert.equal(required(picoFront.dualRowPairs[0]).left.pinNumber, 1);
  assert.equal(required(picoFront.dualRowPairs[0]).right.pinNumber, 40);
  assert.equal(required(picoUnder.dualRowPairs[0]).left.pinNumber, 40);
  assert.equal(required(picoUnder.dualRowPairs[0]).right.pinNumber, 1);
});

void test('#784 per-model pinout verification isolates Gen-5 from Gen-5X, Gen-5W, and Mini boards', () => {
  // Full-size Gen-5 is the only Brook model with ev-brook-gen5-layout verified pinout.
  assert.equal(encoderProfiles['brook-gen5-full'].hasVerifiedPinout, true);
  assert.equal(inspectEncoderTerminals('brook-gen5-full', 'front').hasVerifiedPinout, true);

  for (const miniId of ['brook-gen5-mini', 'brook-gen5x-mini'] as const) {
    const inspected = inspectEncoderTerminals(miniId, 'front');
    assert.equal(encoderProfiles[miniId].hasVerifiedPinout, false);
    assert.equal(inspected.hasVerifiedPinout, false);
    assert.equal(inspected.autoAssignableCount, 0);
    assert.ok(inspected.rows.length > 0);
    for (const row of inspected.rows) {
      assert.equal(row.connectorId, 'pads-main');
      assert.equal(row.status, 'unknown');
      assert.equal(row.autoAssignable, false);
      assert.ok(required(row.reason).includes('Mini solder-pad pinout'));
      assert.ok(required(row.manualReviewPath).length > 0);
    }
    assert.ok(inspected.unknowns.some((u) => u.code === 'missing-pinout'));
    assert.ok(inspected.unknowns.some((u) => u.code === 'unknown-pin'));
    assert.ok(inspected.holdCount >= 3);

    const { requests } = buildStandardSixButtonControls('players:mini');
    const attempt = mapControlsToProfile(miniId, requests, { id: `enc-${miniId}` });
    assert.equal(attempt.mapped.length, 0);
    assert.equal(attempt.held.length, requests.length);
  }

  // Gen-5X and Gen-5W full-size keep standard Brook 20-pin/4-pin rows inspectable but NEVER silently inherit gen-5-layout.png.
  for (const unverifiedFull of ['brook-gen5x-full', 'brook-gen5w-full'] as const) {
    const profile = encoderProfiles[unverifiedFull];
    assert.equal(profile.hasVerifiedPinout, false);
    assert.ok(profile.pinOrderFront.includes('USB-B on right short edge'));
    assert.ok(!profile.pinOrderFront.includes('gen-5-layout.png'));

    const inspected = inspectEncoderTerminals(unverifiedFull, 'front');
    assert.equal(inspected.hasVerifiedPinout, false);
    assert.equal(inspected.autoAssignableCount, 0);
    const j20 = inspected.rows.filter((r) => r.connectorId === 'j-20pin');
    assert.equal(j20.length, 20);
    assert.equal(required(j20[0]).status, 'reserved');
    assert.equal(required(j20[19]).signalLabel, 'Up');
    assert.equal(required(j20[19]).status, 'unknown');
    assert.equal(required(j20[19]).autoAssignable, false);
    const missingIssue = required(inspected.unknowns.find((u) => u.code === 'missing-pinout'));
    assert.ok(missingIssue.message.includes('20-pin'));
    assert.ok(!missingIssue.message.includes('Mini solder-pad'));

    const { requests } = buildStandardSixButtonControls('players:unverified');
    const attempt = mapControlsToProfile(unverifiedFull, requests, { id: `enc-${unverifiedFull}` });
    assert.equal(attempt.mapped.length, 0);
    assert.equal(attempt.held.length, requests.length);
  }

  // Gen-5W screw terminals must remain unknown & non-auto-assignable without invented screw pinout.
  const gen5w = inspectEncoderTerminals('brook-gen5w-full', 'front');
  const screwRows = gen5w.rows.filter((r) => r.connectorId === 'j-screw-terminals');
  assert.equal(screwRows.length, 1);
  assert.equal(required(screwRows[0]).status, 'unknown');
  assert.equal(required(screwRows[0]).autoAssignable, false);
  assert.ok(required(screwRows[0]?.reason).length > 0);
  assert.ok(required(screwRows[0]?.manualReviewPath).length > 0);
  assert.ok(gen5w.unknowns.some((u) => u.code === 'unverified-connector'));
});

void test('#784 strict per-model platform isolation, prerequisites, and documented vs user-observed trial separation', () => {
  // Gen-5 full & Mini: PS5/PS4/Switch 2/Switch/PC; excludes Xbox Series X|S & Steam Deck.
  for (const id of ['brook-gen5-full', 'brook-gen5-mini'] as const) {
    const ps5 = checkPlatformCompatibility(id, 'ps5');
    assert.equal(ps5.compatible, true);
    assert.equal(ps5.documentationClaim, 'vendor-claimed-supported');
    assert.equal(ps5.physicalHostTrial, 'not-tested');
    assert.equal(ps5.firmwareModified, false);
    assert.ok(ps5.prerequisites.some((p) => p.includes('Google Chrome')));
    assert.ok(ps5.prerequisites.some((p) => p.includes('Use USB Cable')));
    const hasMiniBt = ps5.prerequisites.some((p) => p.includes('Bluetooth'));
    assert.equal(hasMiniBt, id === 'brook-gen5-mini');

    assert.equal(checkPlatformCompatibility(id, 'ps4').compatible, true);
    const xbox = checkPlatformCompatibility(id, 'xbox-series-xs');
    assert.equal(xbox.compatible, false);
    assert.equal(xbox.documentationClaim, 'excluded-by-vendor');
    const deck = checkPlatformCompatibility(id, 'steam-deck');
    assert.equal(deck.compatible, false);
    assert.equal(deck.documentationClaim, 'excluded-by-vendor');
  }

  // Gen-5X full & Mini: PS5/Xbox Series X|S/Switch 2/Switch/PC; excludes PS4 & Steam Deck; beta firmware note.
  for (const id of ['brook-gen5x-full', 'brook-gen5x-mini'] as const) {
    const xbox = checkPlatformCompatibility(id, 'xbox-series-xs');
    assert.equal(xbox.compatible, true);
    assert.equal(xbox.documentationClaim, 'vendor-claimed-supported');
    assert.ok(xbox.warnings.some((w) => w.includes('v1.6.2.0 BETA')));
    assert.ok(xbox.prerequisites.some((p) => p.includes('Google Chrome')));

    const ps4 = checkPlatformCompatibility(id, 'ps4');
    assert.equal(ps4.compatible, false);
    assert.equal(ps4.documentationClaim, 'excluded-by-vendor');
    assert.equal(checkPlatformCompatibility(id, 'steam-deck').compatible, false);
    const ps5 = checkPlatformCompatibility(id, 'ps5');
    assert.equal(
      ps5.prerequisites.some((p) => p.includes('Bluetooth')),
      id === 'brook-gen5x-mini',
    );
  }

  // Gen-5W: PS5/PC/Steam Deck ONLY; excludes PS4, Xbox Series X|S, Switch, Switch 2; battery conflict preserved.
  const gen5wPs5 = checkPlatformCompatibility('brook-gen5w-full', 'ps5');
  assert.equal(gen5wPs5.compatible, true);
  assert.ok(gen5wPs5.conflicts.length > 0);
  assert.ok(gen5wPs5.conflicts.some((c) => c.includes('3.7 V')));
  assert.ok(gen5wPs5.warnings.some((w) => w.includes('polarity')));
  assert.ok(gen5wPs5.prerequisites.some((p) => p.includes('Google Chrome')));
  assert.ok(gen5wPs5.prerequisites.some((p) => p.includes('Use USB Cable')));
  assert.equal(checkPlatformCompatibility('brook-gen5w-full', 'pc').compatible, true);
  assert.equal(checkPlatformCompatibility('brook-gen5w-full', 'steam-deck').compatible, true);
  for (const excluded of ['ps4', 'xbox-series-xs', 'switch', 'switch-2'] as const) {
    const res = checkPlatformCompatibility('brook-gen5w-full', excluded);
    assert.equal(res.compatible, false);
    assert.equal(res.documentationClaim, 'excluded-by-vendor');
  }

  // Pico & Manual platform isolation.
  assert.equal(checkPlatformCompatibility('gp2040-pico-r3', 'pc').compatible, true);
  assert.equal(
    checkPlatformCompatibility('gp2040-pico-r3', 'pc').documentationClaim,
    'community-firmware-mode',
  );
  assert.equal(checkPlatformCompatibility('gp2040-pico-r3', 'ps5').compatible, 'hold');
  assert.equal(checkPlatformCompatibility('manual-encoder', 'pc').compatible, 'hold');

  // Documented mode vs user-observed host trial stay strictly separated.
  const linuxUntested = checkPlatformCompatibility('brook-gen5-full', 'linux');
  assert.equal(linuxUntested.compatible, 'hold');
  assert.equal(linuxUntested.documentationClaim, 'unverified');
  assert.equal(linuxUntested.physicalHostTrial, 'not-tested');

  const linuxObserved = checkPlatformCompatibility('brook-gen5-full', 'linux', {
    observedHostTrial: true,
  });
  assert.equal(linuxObserved.compatible, 'hold');
  assert.equal(linuxObserved.documentationClaim, 'unverified');
  assert.equal(linuxObserved.physicalHostTrial, 'user-observed');
  assert.equal(linuxObserved.firmwareModified, false);

  const ps5ObservedList = checkPlatformCompatibility('brook-gen5-full', 'ps5', {
    observedPlatforms: ['ps5'],
  });
  assert.equal(ps5ObservedList.documentationClaim, 'vendor-claimed-supported');
  assert.equal(ps5ObservedList.physicalHostTrial, 'user-observed');
});

void test('#784 analog emulation (LS/DPAD/RS) cannot establish simultaneous twin-stick, wheel, or pedal support', () => {
  for (const role of ['twin-stick', 'wheel', 'pedal'] as const) {
    for (const brookId of BROOK_BOARD_VARIANT_IDS) {
      const res = checkPlatformCompatibility(brookId, 'ps5', { multiStickRole: role });
      assert.equal(res.compatible, false, `${brookId} must reject ${role}`);
      assert.equal(res.verdict, 'unsupported');
      assert.equal(res.analogEmulationBlocked, true);
      assert.ok(res.explanation.includes('LS/DPAD/RS'));
    }
  }

  for (const nonBrook of ['gp2040-pico-r3', 'manual-encoder'] as const) {
    const wheel = checkPlatformCompatibility(nonBrook, 'pc', { multiStickRole: 'wheel' });
    assert.equal(wheel.compatible, false);
    assert.equal(wheel.analogEmulationBlocked, true);

    const pedal = checkPlatformCompatibility(nonBrook, 'pc', { multiStickRole: 'pedal' });
    assert.equal(pedal.compatible, false);
    assert.equal(pedal.analogEmulationBlocked, true);

    const twin = checkPlatformCompatibility(nonBrook, 'pc', { multiStickRole: 'twin-stick' });
    assert.equal(twin.compatible, 'hold');
    assert.equal(twin.analogEmulationBlocked, true);
  }
});

void test('#784 inspection catches duplicate terminals, reserved pin misuse, and missing pinouts', () => {
  // Duplicate terminal code & label detection.
  const dupBoard = createCatalogEncoder('brook-gen5-full', { id: 'enc-dup' });
  dupBoard.terminals.push({
    id: 'j-20pin-dup-up',
    label: 'J20-20 · Up',
    gpio: 'J20-20',
    kind: 'signal',
    status: 'available',
  });
  const dupCheck = inspectEncoderTerminals(dupBoard, 'front');
  assert.ok(dupCheck.conflicts.some((c) => c.code === 'duplicate-terminal'));
  const dupRows = dupCheck.rows.filter((r) => r.pinCode === 'J20-20');
  assert.equal(dupRows.length, 2);
  for (const row of dupRows) assert.equal(row.autoAssignable, false);

  // Reserved pin misuse (overriding VCC Pin 1 to available OR linking a wire to VCC Pin 2).
  const misuseBoard = createCatalogEncoder('brook-gen5-full', { id: 'enc-vcc' });
  const vcc = required(misuseBoard.terminals.find((t) => t.id === 'j-20pin-1'));
  vcc.status = 'available';
  const badLink: Link = {
    id: 'w-bad-vcc',
    target: 'p1:btn:input',
    board: misuseBoard.id,
    pin: 'j-20pin-2',
    via: '',
    action: 'LP',
    tag: 'P1-BAD',
    color: '#2467bb',
    plug: 'P1',
    route: [],
    length: null,
    slack: null,
  };
  const misuseCheck = inspectEncoderTerminals(misuseBoard, 'front', [badLink]);
  const reservedConflicts = misuseCheck.conflicts.filter((c) => c.code === 'reserved-pin-misuse');
  assert.equal(reservedConflicts.length, 2);
  const vccRow = required(misuseCheck.rows.find((r) => r.id === 'j-20pin-1'));
  assert.equal(vccRow.status, 'reserved');
  assert.equal(vccRow.autoAssignable, false);

  // Missing pinout hold on board with blank source / empty terminals.
  const blankBoard: Encoder = {
    ...createCatalogEncoder('manual-encoder', { id: 'enc-empty' }),
    terminals: [],
  };
  const missingCheck = inspectEncoderTerminals(blankBoard, 'front');
  assert.equal(missingCheck.hasVerifiedPinout, false);
  assert.equal(missingCheck.autoAssignableCount, 0);
  assert.ok(missingCheck.unknowns.some((u) => u.code === 'missing-pinout'));
});

void test('#784 previewEncoderProfileSwap covers all board transitions, preserves locks, metadata & user tags, emits platform-incompatible conflicts, isolates P2 sibling, and never mutates input', () => {
  const p1Build = buildStandardSixButtonControls('players:p1');
  const p2Build = buildStandardSixButtonControls('players:p2');
  const p1Requests: ControlMappingRequest[] = [
    ...p1Build.requests,
    { targetId: 'players:p1:turbo:input', action: 'Turbo', kind: 'signal', tag: 'P1-TURBO' },
  ];
  const p1Panel: WirePanel = {
    ...p1Build.panel,
    targets: [
      ...p1Build.panel.targets,
      makeTarget('players:p1', 'turbo', 'input', 'Turbo', 'Signal', 'signal', 'Turbo'),
    ],
  };

  const p1Mapped = mapControlsToProfile('brook-gen5-full', p1Requests, {
    id: 'enc-p1',
    player: 'P1',
    plug: 'P1',
    meta: { harnessIds: ['brook-fighting-board-cable'] },
  });
  const p2Mapped = mapControlsToProfile('gp2040-pico-r3', p2Build.requests, {
    id: 'enc-p2',
    player: 'P2',
    plug: 'P2',
    meta: { usbPassThroughId: 'neutrik-nausb-w' },
  });

  // Customize user labels and lock P1's Up lead (installed + measured length + route).
  const p1Up = required(p1Mapped.links.find((l) => l.action === 'Up'));
  p1Up.tag = 'P1-LOCKED-UP';
  p1Up.installed = 'a1b2c3d4';
  p1Up.length = 14;
  p1Up.slack = 2;
  p1Up.route = [{ x: 3, y: 4 }];

  const p1Start = required(p1Mapped.links.find((l) => l.action === 'Start'));
  p1Start.tag = 'P1-CUSTOM-START';

  const current: Wiring = {
    boards: [p1Mapped.board, p2Mapped.board],
    links: [...p1Mapped.links, ...p2Mapped.links],
  };
  const originalSnapshot = structuredClone(current);
  const panels = [p1Panel, p2Build.panel];
  const p2LinkIds = p2Mapped.links.map((l) => l.id);

  // 1. Gen-5 -> Mini: holds all unlocked leads with missing-pinout, preserves locked lead & metadata, P2 untouched.
  const toMini = previewEncoderProfileSwap(current, panels, 'enc-p1', 'brook-gen5-mini');
  assert.equal(toMini.fromProfileId, 'brook-gen5-full');
  assert.equal(toMini.toProfileId, 'brook-gen5-mini');
  assert.equal(toMini.firmwareModified, false);
  assert.deepEqual(toMini.preservedLockedIds, [p1Up.id]);
  assert.equal(toMini.remappedIds.length, 0);
  assert.ok(toMini.conflictIds.includes(p1Up.id));
  assert.ok(toMini.conflictIds.includes(p1Start.id));
  assert.ok(toMini.holdReasons.some((h) => h.includes('Mini solder-pad')));
  assert.deepEqual(toMini.siblingIdsUntouched, p2LinkIds);
  assert.deepEqual(
    toMini.after.boards.find((b) => b.id === 'enc-p2'),
    originalSnapshot.boards.find((b) => b.id === 'enc-p2'),
  );
  assert.equal(
    required(toMini.after.links.find((l) => l.id === p1Up.id)).pin,
    'j-20pin-20',
    'Locked lead pin stays untouched for manual review',
  );
  assert.equal(
    required(toMini.after.links.find((l) => l.id === p1Start.id)).tag,
    'P1-CUSTOM-START',
  );
  assert.equal(
    getEncoderCatalogMeta(required(toMini.after.boards[0]))?.variantId,
    'brook-gen5-mini',
  );
  assert.deepEqual(getEncoderCatalogMeta(required(toMini.after.boards[1])), {
    variantId: 'gp2040-pico-r3',
    usbPassThroughId: 'neutrik-nausb-w',
  });
  assert.deepEqual(getEncoderCatalogMeta(required(toMini.before.boards[0])), {
    variantId: 'brook-gen5-full',
    harnessIds: ['brook-fighting-board-cable'],
  });
  validateWiring(toMini.after);

  // 2. Gen-5 -> Gen-5X with PS4 target: holds unverified Gen-5X leads, emits platform-incompatible conflict, preserves metadata!
  const toGen5x = previewEncoderProfileSwap(current, panels, 'enc-p1', 'brook-gen5x-full', {
    targetPlatform: 'ps4',
    meta: { harnessIds: ['brook-fighting-board-cable'] },
  });
  assert.equal(toGen5x.targetInspection.hasVerifiedPinout, false);
  assert.deepEqual(toGen5x.preservedLockedIds, [p1Up.id]);
  assert.equal(toGen5x.remappedIds.length, 0);
  assert.equal(toGen5x.conflictIds.length, p1Mapped.links.length);
  assert.equal(required(toGen5x.platformCheck).compatible, false);
  assert.ok(
    toGen5x.conflicts.some((c) => c.kind === 'platform-incompatible' && c.reason.includes('ps4')),
  );
  assert.ok(toGen5x.holdReasons.some((h) => h.includes('ps4')));
  assert.deepEqual(getEncoderCatalogMeta(required(toGen5x.after.boards[0])), {
    variantId: 'brook-gen5x-full',
    harnessIds: ['brook-fighting-board-cable'],
  });
  assert.deepEqual(getEncoderCatalogMeta(required(toGen5x.after.boards[1])), {
    variantId: 'gp2040-pico-r3',
    usbPassThroughId: 'neutrik-nausb-w',
  });
  assert.deepEqual(toGen5x.siblingIdsUntouched, p2LinkIds);
  validateWiring(toGen5x.after);

  // 3. Gen-5 -> Gen-5W with Switch target: holds unverified Gen-5W leads, flags Turbo, battery & Switch platform-incompatible!
  const toGen5w = previewEncoderProfileSwap(current, panels, 'enc-p1', 'brook-gen5w-full', {
    targetPlatform: 'switch',
  });
  const turboLink = required(p1Mapped.links.find((l) => l.action === 'Turbo'));
  assert.equal(toGen5w.targetInspection.hasVerifiedPinout, false);
  assert.deepEqual(toGen5w.preservedLockedIds, [p1Up.id]);
  assert.equal(toGen5w.remappedIds.length, 0);
  assert.ok(
    toGen5w.conflicts.some(
      (c) => c.kind === 'platform-incompatible' && c.reason.includes('switch'),
    ),
  );
  assert.ok(
    toGen5w.conflicts.some(
      (c) =>
        c.linkId === turboLink.id && c.kind === 'unknown-terminal' && c.reason.includes('Gen-5W'),
    ),
  );
  assert.equal(required(toGen5w.platformCheck).compatible, false);
  assert.ok(toGen5w.holdReasons.some((h) => h.includes('3.7 V')));
  assert.ok(toGen5w.holdReasons.some((h) => h.includes('switch')));
  assert.equal(
    getEncoderCatalogMeta(required(toGen5w.after.boards[0]))?.variantId,
    'brook-gen5w-full',
  );
  assert.equal(
    getEncoderCatalogMeta(required(toGen5w.after.boards[1]))?.usbPassThroughId,
    'neutrik-nausb-w',
  );
  assert.deepEqual(toGen5w.siblingIdsUntouched, p2LinkIds);
  validateWiring(toGen5w.after);

  // 4. Gen-5 -> Pico: unlocked leads remap to Pico pins preserving user tags; locked Brook pin preserved & flagged.
  const toPico = previewEncoderProfileSwap(current, panels, 'enc-p1', 'gp2040-pico-r3');
  assert.deepEqual(toPico.preservedLockedIds, [p1Up.id]);
  assert.deepEqual(toPico.conflictIds, [p1Up.id]);
  assert.equal(toPico.remappedIds.length, p1Mapped.links.length - 1);
  const remappedStart = required(toPico.after.links.find((l) => l.id === p1Start.id));
  assert.equal(remappedStart.tag, 'P1-CUSTOM-START');
  const picoBoardAfter = required(toPico.after.boards.find((b) => b.id === 'enc-p1'));
  assert.equal(
    required(picoBoardAfter.terminals.find((t) => t.id === remappedStart.pin)).gpio,
    'GP17',
  );
  assert.equal(getEncoderCatalogMeta(picoBoardAfter)?.variantId, 'gp2040-pico-r3');
  assert.deepEqual(toPico.siblingIdsUntouched, p2LinkIds);
  validateWiring(toPico.after);

  // 5. Pico -> Gen-5 (swapping P2 while keeping P1 completely untouched!).
  const p2ToGen5 = previewEncoderProfileSwap(current, panels, 'enc-p2', 'brook-gen5-full');
  assert.equal(p2ToGen5.fromProfileId, 'gp2040-pico-r3');
  assert.equal(p2ToGen5.toProfileId, 'brook-gen5-full');
  assert.equal(p2ToGen5.conflictIds.length, 0);
  assert.equal(p2ToGen5.remappedIds.length, p2Mapped.links.length);
  assert.deepEqual(
    p2ToGen5.siblingIdsUntouched,
    p1Mapped.links.map((l) => l.id),
  );
  assert.deepEqual(
    p2ToGen5.after.boards.find((b) => b.id === 'enc-p1'),
    originalSnapshot.boards.find((b) => b.id === 'enc-p1'),
  );
  assert.deepEqual(getEncoderCatalogMeta(required(p2ToGen5.after.boards[0])), {
    variantId: 'brook-gen5-full',
    harnessIds: ['brook-fighting-board-cable'],
  });
  assert.equal(
    getEncoderCatalogMeta(required(p2ToGen5.after.boards[1]))?.variantId,
    'brook-gen5-full',
  );
  const p2StartAfter = required(
    p2ToGen5.after.links.find((l) => l.board === 'enc-p2' && l.action === 'Start'),
  );
  assert.equal(p2StartAfter.pin, 'j-20pin-14');
  validateWiring(p2ToGen5.after);

  // 6. Gen-5 -> Manual: holds every unlocked lead, preserves locked lead & tags, P2 untouched.
  const toManual = previewEncoderProfileSwap(current, panels, 'enc-p1', 'manual-encoder');
  assert.deepEqual(toManual.preservedLockedIds, [p1Up.id]);
  assert.equal(toManual.remappedIds.length, 0);
  assert.equal(toManual.conflictIds.length, p1Mapped.links.length);
  assert.deepEqual(toManual.siblingIdsUntouched, p2LinkIds);
  validateWiring(toManual.after);

  // 7. fromProfileId reads from original board WeakMap metadata even if revision/source are customized.
  const customRevBoard = createCatalogEncoder('brook-gen5x-full', { id: 'enc-meta-only' });
  customRevBoard.revision = 'custom-rev';
  customRevBoard.source = 'https://example.invalid/custom';
  customRevBoard.terminals = [];
  const metaSwap = previewEncoderProfileSwap(
    { boards: [customRevBoard], links: [] },
    [],
    'enc-meta-only',
    'brook-gen5-full',
  );
  assert.equal(metaSwap.fromProfileId, 'brook-gen5x-full');
  assert.equal(
    getEncoderCatalogMeta(required(metaSwap.before.boards[0]))?.variantId,
    'brook-gen5x-full',
  );
  assert.equal(
    getEncoderCatalogMeta(required(metaSwap.after.boards[0]))?.variantId,
    'brook-gen5-full',
  );

  // Clean cancel: original currentWiring must be completely unmutated across all previews.
  assert.deepEqual(current, originalSnapshot);

  // Undo / redo / JSON reload round-trip.
  const applied = structuredClone(p2ToGen5.after);
  const undone = structuredClone(p2ToGen5.before);
  const redone = structuredClone(p2ToGen5.after);
  assert.deepEqual(undone, originalSnapshot);
  assert.deepEqual(redone, applied);
  const reloadedAfter = validateWiring(JSON.parse(JSON.stringify(redone)));
  assert.equal(
    detectEncoderProfileId(required(reloadedAfter.boards.find((b) => b.id === 'enc-p2'))),
    'brook-gen5-full',
  );
  assert.equal(
    detectEncoderProfileId(required(reloadedAfter.boards.find((b) => b.id === 'enc-p1'))),
    'brook-gen5-full',
  );
});

void test('#784 Pico mapControlsToProfile resolves ground terminals and long encoder IDs avoid link ID collisions', () => {
  const { panel, requests } = buildStandardSixButtonControls('players:pico');

  // Chained common ground: every ground entry resolves a defined Pico GND DocumentedTerminalSpec.
  const chained = mapControlsToProfile('gp2040-pico-r3', requests, {
    id: 'enc-pico-chain',
    player: 'P1',
  });
  assert.equal(chained.held.length, 0);
  const chainedGrounds = chained.mapped.filter((m) => m.kind === 'ground');
  assert.ok(chainedGrounds.length > 1);
  for (const entry of chainedGrounds) {
    const term = required(entry.terminal);
    assert.equal(term.role, 'ground');
    assert.equal(term.pinNumber, 3);
  }
  assert.deepEqual(wiringChecks(validateWiring(chained.wiring), [panel]), []);

  // Unchained direct grounds: every ground entry resolves its exact Pico physical GND pin.
  const direct = mapControlsToProfile('gp2040-pico-r3', requests, {
    id: 'enc-pico-direct',
    commonGroundChain: false,
  });
  const directGrounds = direct.mapped.filter((m) => m.kind === 'ground');
  assert.equal(directGrounds.length, chainedGrounds.length);
  const expectedPicoGnds = [3, 8, 13, 18, 23, 28, 38];
  directGrounds.forEach((entry, idx) => {
    const term = required(entry.terminal);
    assert.equal(term.role, 'ground');
    assert.equal(term.pinNumber, expectedPicoGnds[idx] ?? 3);
  });

  // Maximum-length (96-char) encoder ID must never truncate the -${i + 1} suffix or collide.
  const longId = 'e'.repeat(96);
  const longMapped = mapControlsToProfile('brook-gen5-full', requests, { id: longId });
  assert.equal(longMapped.held.length, 0);
  assert.equal(longMapped.links.length, requests.length);
  const ids = longMapped.links.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    assert.ok(id.length <= 96, `link id ${id} exceeds 96 chars`);
  }
  validateWiring(longMapped.wiring);
});

void test('#784 validateEncoderMeta accepts valid metadata and rejects malformed IDs, HTML/script, duplicates, unknown keys, and oversized arrays', () => {
  const minimal = validateEncoderMeta({ variantId: 'brook-gen5-full' });
  assert.deepEqual(minimal, { variantId: 'brook-gen5-full' });

  const full = validateEncoderMeta({
    variantId: 'brook-gen5-mini',
    harnessIds: ['brook-fighting-board-cable', 'fa-usa-wire-bundle'],
    adapterIds: ['fa-187-to-5pin-adapter'],
    usbPassThroughId: 'neutrik-nausb-w',
    observedPlatforms: ['ps5', 'pc'],
    breakoutNote: 'Verified on 20-pin breakout rev 2 with multimeter.',
  });
  assert.equal(full.variantId, 'brook-gen5-mini');
  assert.deepEqual(full.harnessIds, ['brook-fighting-board-cable', 'fa-usa-wire-bundle']);
  assert.deepEqual(full.observedPlatforms, ['ps5', 'pc']);

  const invalidCases: readonly unknown[] = [
    null,
    'brook-gen5-full',
    [],
    {},
    { variantId: 'unknown-board' },
    { variantId: 'brook-gen5-full', extraKey: 'nope' },
    { variantId: 'brook-gen5-full', harnessIds: ['BAD_UPPER'] },
    { variantId: 'brook-gen5-full', harnessIds: ['<script>alert(1)</script>'] },
    { variantId: 'brook-gen5-full', harnessIds: ['dup-id', 'dup-id'] },
    { variantId: 'brook-gen5-full', harnessIds: Array.from({ length: 17 }, (_, i) => `h-${i}`) },
    { variantId: 'brook-gen5-full', adapterIds: 'not-an-array' },
    { variantId: 'brook-gen5-full', usbPassThroughId: 'javascript:alert(1)' },
    { variantId: 'brook-gen5-full', observedPlatforms: ['ps5', 'ps5'] },
    { variantId: 'brook-gen5-full', breakoutNote: '<img src=x onerror=alert(1)>' },
    { variantId: 'brook-gen5-full', breakoutNote: 'javascript:void(0)' },
    { variantId: 'brook-gen5-full', breakoutNote: '   ' },
    { variantId: 'brook-gen5-full', breakoutNote: 123 },
  ];

  for (const sample of invalidCases) {
    assert.throws(() => validateEncoderMeta(sample));
  }

  // Reject getter accessors and mismatched createCatalogEncoder metadata.
  const withGetter = Object.defineProperty({ variantId: 'brook-gen5-full' }, 'breakoutNote', {
    enumerable: true,
    get: () => 'tricky',
  });
  assert.throws(() => validateEncoderMeta(withGetter));
  assert.throws(() =>
    createCatalogEncoder('brook-gen5-full', {
      id: 'enc-mismatch',
      meta: { variantId: 'brook-gen5x-full' },
    }),
  );

  // Sanity check action canonicalization helper.
  assert.equal(canonicalizeControlAction('LP'), '1P');
  assert.equal(canonicalizeControlAction('Action 1'), '1K');
  assert.equal(canonicalizeControlAction('Coin'), 'SELECT');
  assert.equal(canonicalizeControlAction('Touchpad'), 'TP');
  assert.equal(canonicalizeControlAction('Unknown Action'), undefined);
});

void test('#784 review #6: Encoder.meta persists losslessly through structuredClone, validateWiring, and JSON save/reload', () => {
  const fullMeta = {
    harnessIds: ['brook-fighting-board-cable', 'fa-usa-wire-bundle'],
    adapterIds: ['fa-187-to-5pin-adapter'],
    usbPassThroughId: 'neutrik-nausb-w',
    observedPlatforms: ['ps5', 'pc'],
    breakoutNote: 'Verified on 20-pin breakout rev 2 with multimeter.',
  } as const;

  const enc = createCatalogEncoder('brook-gen5-mini', {
    id: 'enc-meta-roundtrip',
    name: 'P1 · Mini Deck',
    meta: fullMeta,
  });
  const expectedMeta = { variantId: 'brook-gen5-mini' as const, ...fullMeta };
  assert.deepEqual(enc.meta, expectedMeta);
  assert.deepEqual(getEncoderCatalogMeta(enc), expectedMeta);

  // Customize revision/source to confirm detectEncoderProfileId relies on persisted meta after reload.
  enc.revision = 'custom-rev';
  enc.source = 'https://example.invalid/custom';
  enc.terminals = [];

  const cloned = structuredClone(enc);
  assert.deepEqual(cloned.meta, expectedMeta);
  assert.deepEqual(getEncoderCatalogMeta(cloned), expectedMeta);
  assert.equal(detectEncoderProfileId(cloned), 'brook-gen5-mini');

  const validated = validateWiring({ boards: [enc], links: [] });
  const reloaded = validateWiring(JSON.parse(JSON.stringify(validated)));
  const reloadedBoard = required(reloaded.boards[0]);
  assert.deepEqual(reloadedBoard.meta, expectedMeta);
  assert.deepEqual(getEncoderCatalogMeta(reloadedBoard), expectedMeta);
  assert.equal(detectEncoderProfileId(reloadedBoard), 'brook-gen5-mini');

  // validateWiring rejects invalid board.meta payloads at the read/save boundary.
  const badMetaBoard = JSON.parse(JSON.stringify(enc)) as Record<string, unknown>;
  assert.throws(() =>
    validateWiring({
      boards: [{ ...badMetaBoard, meta: { variantId: 'brook-gen5-mini', bogus: true } }],
      links: [],
    }),
  );
  assert.throws(() =>
    validateWiring({
      boards: [
        {
          ...badMetaBoard,
          meta: { variantId: 'brook-gen5-mini', breakoutNote: '<script>alert(1)</script>' },
        },
      ],
      links: [],
    }),
  );
  const sparseHarness: unknown[] = [];
  sparseHarness[1] = 'brook-fighting-board-cable';
  assert.throws(() =>
    validateEncoderMeta({ variantId: 'brook-gen5-full', harnessIds: sparseHarness }),
  );
});

void test('#784 review #7: inspectEncoderTerminals blocks undocumented user terminals and cleared source/order provenance', () => {
  // Undocumented user-added terminal on verified Brook board must be unknown and non-auto-assignable.
  const brookWithCustom = createCatalogEncoder('brook-gen5-full', { id: 'enc-custom-brook' });
  brookWithCustom.terminals.push({
    id: 'user-extra-pad',
    label: 'User Aux 99',
    gpio: 'AUX-99',
    kind: 'signal',
    status: 'available',
  });
  const brookInspected = inspectEncoderTerminals(brookWithCustom, 'front');
  const customRow = required(brookInspected.rows.find((r) => r.id === 'user-extra-pad'));
  assert.equal(customRow.status, 'unknown');
  assert.equal(customRow.autoAssignable, false);
  assert.ok(
    brookInspected.unknowns.some(
      (u) => u.code === 'unknown-pin' && u.terminalId === 'user-extra-pad',
    ),
  );

  // Undocumented user-added terminal on Pico must also be unknown and non-auto-assignable.
  const picoWithCustom = createCatalogEncoder('gp2040-pico-r3', { id: 'enc-custom-pico' });
  picoWithCustom.terminals.push({
    id: 'pico-user-extra',
    label: 'Solder Pad Extra',
    gpio: 'AUX-41',
    kind: 'signal',
    status: 'available',
  });
  const picoCustomRow = required(
    inspectEncoderTerminals(picoWithCustom, 'front').rows.find((r) => r.id === 'pico-user-extra'),
  );
  assert.equal(picoCustomRow.status, 'unknown');
  assert.equal(picoCustomRow.autoAssignable, false);

  // Cleared source on brook-gen5-full downgrades all terminals to unknown and autoAssignable: false.
  const clearedSource = createCatalogEncoder('brook-gen5-full', { id: 'enc-no-source' });
  clearedSource.source = '';
  const sourceCheck = inspectEncoderTerminals(clearedSource, 'front');
  assert.equal(sourceCheck.hasVerifiedPinout, false);
  assert.equal(sourceCheck.autoAssignableCount, 0);
  assert.ok(sourceCheck.unknowns.some((u) => u.code === 'missing-pinout'));
  for (const row of sourceCheck.rows) {
    assert.equal(row.autoAssignable, false);
    assert.equal(row.status, 'unknown');
  }

  // Cleared pin order on gp2040-pico-r3 downgrades all terminals to unknown and autoAssignable: false.
  const clearedOrder = createCatalogEncoder('gp2040-pico-r3', { id: 'enc-no-order' });
  clearedOrder.order = '   ';
  const orderCheck = inspectEncoderTerminals(clearedOrder, 'front');
  assert.equal(orderCheck.hasVerifiedPinout, false);
  assert.equal(orderCheck.autoAssignableCount, 0);
  assert.ok(orderCheck.unknowns.some((u) => u.code === 'missing-pinout'));
  for (const row of orderCheck.rows) {
    assert.equal(row.autoAssignable, false);
    assert.equal(row.status, 'unknown');
  }
});

void test('#784 review #8 & #19: Pico platform check rejects prototype keys and bare Pico R3 marks 40-pin rows solder-pads-only', () => {
  // #8: Object.prototype properties must never report Pico compatibility.
  for (const protoKey of ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty']) {
    const check = checkPlatformCompatibility('gp2040-pico-r3', protoKey);
    assert.equal(check.compatible, 'hold', `${protoKey} must hold on Pico`);
    assert.equal(check.verdict, 'hold');
    assert.equal(check.documentationClaim, 'unverified');
  }

  // #19: Bare Raspberry Pi Pico R3 has unpopulated pin rows (matching pcb-profile.mts:248-251).
  const pico = encoderProfiles['gp2040-pico-r3'];
  assert.equal(pico.breakoutOrSolderingRequired, true);
  const header = required(pico.connectors.find((c) => c.id === 'pico-header'));
  assert.equal(header.installed, 'solder-pads-only');
  assert.ok(header.notes.includes('unpopulated'));
  assert.ok(header.notes.includes('Pico H'));
});

void test('#784 review #9: long encoder IDs sharing 80-char prefix produce unique deterministic link IDs <= 96 chars', () => {
  const sharedPrefix = 'enc-' + 'a'.repeat(76);
  const idP1 = `${sharedPrefix}-player-01`;
  const idP2 = `${sharedPrefix}-player-02`;
  assert.equal(idP1.length, 90);
  assert.equal(idP2.length, 90);
  assert.equal(idP1.slice(0, 80), idP2.slice(0, 80));

  const p1 = buildStandardSixButtonControls('players:p1');
  const p2 = buildStandardSixButtonControls('players:p2');
  const map1 = mapControlsToProfile('brook-gen5-full', p1.requests, { id: idP1, plug: 'P1' });
  const map2 = mapControlsToProfile('brook-gen5-full', p2.requests, { id: idP2, plug: 'P2' });
  const map1Again = mapControlsToProfile('brook-gen5-full', p1.requests, { id: idP1, plug: 'P1' });

  // Deterministic across repeated runs.
  assert.deepEqual(
    map1.links.map((l) => l.id),
    map1Again.links.map((l) => l.id),
  );
  // Zero link ID collisions when combining both boards into one Wiring.
  const combinedLinks = [...map1.links, ...map2.links];
  const ids = combinedLinks.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const linkId of ids) {
    assert.ok(linkId.length <= 96, `link id ${linkId} exceeds 96 chars`);
  }
  const combined = validateWiring({
    boards: [map1.board, map2.board],
    links: combinedLinks,
  });
  assert.deepEqual(wiringChecks(combined, [p1.panel, p2.panel]), []);
});

void test('#784 review #10: mapControlsToProfile isolates ground roots across detachable panels/plugs and holds when ground pins exhaust', () => {
  const dock1Id = 'dock:cab1:d1:slot1:enc1';
  const dock2Id = 'dock:cab1:d1:slot2:enc2';
  const dock1Panel: WirePanel = {
    id: dock1Id,
    name: 'Dock · Slot 1',
    width: 12,
    depth: 8,
    removalCable: 'disconnected',
    targets: [
      makeTarget(dock1Id, 'stick', 'up', 'Joystick', 'Up', 'signal', 'Up'),
      makeTarget(dock1Id, 'stick', 'ground', 'Joystick', 'Ground', 'ground'),
      makeTarget(dock1Id, 'b1', 'input', 'LP', 'Signal', 'signal', 'LP'),
      makeTarget(dock1Id, 'b1', 'ground', 'LP', 'Ground', 'ground'),
    ],
  };
  const dock2Panel: WirePanel = {
    id: dock2Id,
    name: 'Dock · Slot 2',
    width: 12,
    depth: 8,
    removalCable: 'disconnected',
    targets: [
      makeTarget(dock2Id, 'b2', 'input', 'MP', 'Signal', 'signal', 'MP'),
      makeTarget(dock2Id, 'b2', 'ground', 'MP', 'Ground', 'ground'),
      makeTarget(dock2Id, 'b3', 'input', 'HP', 'Signal', 'signal', 'HP'),
      makeTarget(dock2Id, 'b3', 'ground', 'HP', 'Ground', 'ground'),
    ],
  };

  const mixedRequests: readonly ControlMappingRequest[] = [
    { targetId: `${dock1Id}:stick:up`, action: 'Up', kind: 'signal', plug: 'P1' },
    { targetId: `${dock1Id}:stick:ground`, action: '', kind: 'ground', plug: 'P1' },
    { targetId: `${dock1Id}:b1:input`, action: 'LP', kind: 'signal', plug: 'P1' },
    { targetId: `${dock1Id}:b1:ground`, action: '', kind: 'ground', plug: 'P1' },
    { targetId: `${dock2Id}:b2:input`, action: 'MP', kind: 'signal', plug: 'P2' },
    { targetId: `${dock2Id}:b2:ground`, action: '', kind: 'ground', plug: 'P2' },
    { targetId: `${dock2Id}:b3:input`, action: 'HP', kind: 'signal', plug: 'P2' },
    { targetId: `${dock2Id}:b3:ground`, action: '', kind: 'ground', plug: 'P2' },
  ];

  const mapped = mapControlsToProfile('brook-gen5-full', mixedRequests, {
    id: 'enc-shared-docks',
    plug: 'P1',
  });
  assert.equal(mapped.held.length, 0);

  const d1g1 = required(mapped.links.find((l) => l.target === `${dock1Id}:stick:ground`));
  const d1g2 = required(mapped.links.find((l) => l.target === `${dock1Id}:b1:ground`));
  const d2g1 = required(mapped.links.find((l) => l.target === `${dock2Id}:b2:ground`));
  const d2g2 = required(mapped.links.find((l) => l.target === `${dock2Id}:b3:ground`));

  // Each detachable dock has its own independent physical ground pin & chain root.
  assert.ok(d1g1.pin.length > 0 && d1g1.via === '');
  assert.equal(d1g2.via, d1g1.id);
  assert.ok(d2g1.pin.length > 0 && d2g1.via === '');
  assert.notEqual(d2g1.pin, d1g1.pin);
  assert.equal(d2g2.via, d2g1.id);
  assert.notEqual(d2g2.via, d1g1.id);

  // Zero ground-chain conflicts in wire-checks.mts even with removalCable: 'disconnected'.
  const checks = wiringChecks(validateWiring(mapped.wiring), [dock1Panel, dock2Panel]);
  assert.deepEqual(
    checks.filter((c) => c.level === 'conflict'),
    [],
  );

  // Explicit panelId also isolates ground roots; exceeding available board ground pins holds overflow scope.
  const sixScopes: ControlMappingRequest[] = [1, 2, 3, 4, 5, 6].map((n) => ({
    targetId: `controller:s${n}:ground`,
    action: '',
    kind: 'ground',
    panelId: `panel-${n}`,
  }));
  const overflow = mapControlsToProfile('brook-gen5-full', sixScopes, { id: 'enc-overflow' });
  assert.equal(overflow.mapped.length, 5); // Brook Gen-5 has 5 documented GND pins
  assert.equal(overflow.held.length, 1);
  assert.equal(overflow.held[0]?.targetId, 'controller:s6:ground');
  assert.ok(required(overflow.held[0]?.heldReason).includes('separate detachable panels/players'));
});

void test('#784 review #11, #20 & #21: previewEncoderProfileSwap preserves Pico terminal IDs, carries forward meta without cross-board observedPlatforms, and preserves user board name', () => {
  const { panel, requests } = buildStandardSixButtonControls('players:p1');
  const picoMapped = mapControlsToProfile('gp2040-pico-r3', requests, {
    id: 'enc-pico-p1',
    name: 'P1 · Left Fightstick Deck',
    plug: 'P1',
    meta: {
      harnessIds: ['discrete-leads'],
      adapterIds: ['fa-187-to-5pin-adapter'],
      usbPassThroughId: 'neutrik-nausb-w',
      observedPlatforms: ['pc', 'linux'],
      breakoutNote: '20-pin screw breakout on standoffs.',
    },
  });

  // Lock Up signal, Start signal, and root ground on Pico.
  const lockedUp = required(picoMapped.links.find((l) => l.action === 'Up'));
  const lockedStart = required(picoMapped.links.find((l) => l.action === 'Start'));
  const lockedGnd = required(picoMapped.links.find((l) => l.target === 'players:p1:stick:ground'));
  for (const l of [lockedUp, lockedStart, lockedGnd]) {
    l.installed = 'deadbeef';
    l.length = 12;
    l.slack = 2;
  }

  // #11 + #20 + #21: Pico -> Pico without overrides preserves terminal IDs, name, and all meta including observedPlatforms.
  const picoToPico = previewEncoderProfileSwap(
    picoMapped.wiring,
    [panel],
    'enc-pico-p1',
    'gp2040-pico-r3',
  );
  assert.deepEqual(picoToPico.preservedLockedIds, [lockedUp.id, lockedGnd.id, lockedStart.id]);
  assert.deepEqual(picoToPico.conflictIds, []);
  assert.deepEqual(picoToPico.conflicts, []);
  const rebuiltPico = required(picoToPico.after.boards[0]);
  assert.equal(rebuiltPico.name, 'P1 · Left Fightstick Deck');
  assert.deepEqual(
    rebuiltPico.terminals.map((t) => t.id),
    picoMapped.board.terminals.map((t) => t.id),
  );
  assert.deepEqual(getEncoderCatalogMeta(rebuiltPico), {
    variantId: 'gp2040-pico-r3',
    harnessIds: ['discrete-leads'],
    adapterIds: ['fa-187-to-5pin-adapter'],
    usbPassThroughId: 'neutrik-nausb-w',
    observedPlatforms: ['pc', 'linux'],
    breakoutNote: '20-pin screw breakout on standoffs.',
  });
  assert.deepEqual(wiringChecks(validateWiring(picoToPico.after), [panel]), []);

  // #20 + #21: Cross-profile swap (Pico -> Brook Gen-5) without options.meta or name/player:
  // preserves user board name & installation metadata, and drops hardware-specific observedPlatforms.
  const picoToBrook = previewEncoderProfileSwap(
    picoMapped.wiring,
    [panel],
    'enc-pico-p1',
    'brook-gen5-full',
  );
  const swappedBrook = required(picoToBrook.after.boards[0]);
  assert.equal(swappedBrook.name, 'P1 · Left Fightstick Deck');
  assert.deepEqual(getEncoderCatalogMeta(swappedBrook), {
    variantId: 'brook-gen5-full',
    harnessIds: ['discrete-leads'],
    adapterIds: ['fa-187-to-5pin-adapter'],
    usbPassThroughId: 'neutrik-nausb-w',
    breakoutNote: '20-pin screw breakout on standoffs.',
  });
  assert.equal(getEncoderCatalogMeta(swappedBrook)?.observedPlatforms, undefined);

  // Explicit name or player override still takes precedence over existing.name.
  const renamedSwap = previewEncoderProfileSwap(
    picoMapped.wiring,
    [panel],
    'enc-pico-p1',
    'brook-gen5-full',
    { name: 'P1 · Upgraded Gen-5' },
  );
  assert.equal(required(renamedSwap.after.boards[0]).name, 'P1 · Upgraded Gen-5');

  const playerSwap = previewEncoderProfileSwap(
    picoMapped.wiring,
    [panel],
    'enc-pico-p1',
    'brook-gen5-full',
    { player: 'P2' },
  );
  assert.equal(required(playerSwap.after.boards[0]).name, 'P2 · Brook Gen-5 Fighting Board');
});
