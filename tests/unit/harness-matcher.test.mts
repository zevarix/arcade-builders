import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HARNESS_OPTION_IDS,
  derivePanelTerminalRequirements,
  evaluateHarnessCombination,
  harnessBudgetItems,
  isHarnessOptionId,
  recommendHarnesses,
  type HarnessOptionId,
} from '../../.build/editor/editor/harness-matcher.mjs';
import {
  createPart,
  defaultDesign,
  type Component,
  type Design,
} from '../../.build/editor/model.mjs';
import { required } from '../tooling-helpers.mts';

const VERIFIED_REACH = { groundReachVerified: true } as const;

function makeDesign(parts: Component[], groups: Design['groups'] = []): Design {
  const base = defaultDesign();
  return {
    ...base,
    version: 12,
    parts,
    groups,
  };
}

function makePart(
  kind: Component['kind'],
  id: string,
  label: string,
  catalogVariantId?: string,
  extra?: Partial<Component>,
): Component {
  const base = createPart(kind, id, 4, 4, label);
  return {
    ...base,
    ...(catalogVariantId !== undefined ? { catalogVariantId } : {}),
    ...extra,
  };
}

function buildJapaneseDesign(options?: {
  readonly leverVariant?: string;
  readonly actionCount?: number;
  readonly includeFourPinAux?: boolean;
}): Design {
  const leverVariant = options?.leverVariant ?? 'sanwa-jlf-tp-8yt-5pin';
  const actionCount = options?.actionCount ?? 8;
  const parts: Component[] = [makePart('stick', 'stick', 'Joystick', leverVariant)];
  for (let i = 1; i <= actionCount; i++) {
    parts.push(makePart('button', `b${i}`, `Button ${i}`, 'sanwa-obsf-30-110'));
  }
  parts.push(
    makePart('auxiliary', 'start', 'Start', 'sanwa-obsf-24-110'),
    makePart('auxiliary', 'select', 'Select', 'sanwa-obsf-24-110'),
    makePart('auxiliary', 'home', 'Home', 'sanwa-obsf-24-110'),
  );
  if (options?.includeFourPinAux === true) {
    parts.push(
      makePart('auxiliary', 'l3', 'L3', 'sanwa-obsf-24-110'),
      makePart('auxiliary', 'r3', 'R3', 'sanwa-obsf-24-110'),
      makePart('auxiliary', 'touchpad', 'Touchpad', 'sanwa-obsf-24-110', {
        legend: { kind: 'icon', id: 'touchpad', ink: 'auto' },
      }),
    );
  }
  return makeDesign(parts);
}

function buildAmericanSixButtonDesign(options?: {
  readonly leverVariant?: string;
  readonly buttonVariant?: string;
  readonly auxVariant?: string;
  readonly includeFourPinAux?: boolean;
}): Design {
  const leverVariant = options?.leverVariant ?? 'il-eurojoystick-2-d44x-187';
  const buttonVariant = options?.buttonVariant ?? 'il-psl-l-d44x-187';
  const auxVariant = options?.auxVariant ?? 'sanwa-obsf-24-110';
  const parts: Component[] = [makePart('stick', 'stick', 'IL Eurojoystick 2', leverVariant)];
  for (let i = 1; i <= 6; i++) {
    parts.push(makePart('button', `b${i}`, `Action ${i}`, buttonVariant));
  }
  parts.push(
    makePart('auxiliary', 'start', 'Start', auxVariant),
    makePart('auxiliary', 'select', 'Select', auxVariant),
    makePart('auxiliary', 'home', 'Home', auxVariant),
  );
  if (options?.includeFourPinAux === true) {
    parts.push(
      makePart('auxiliary', 'l3', 'L3', auxVariant),
      makePart('auxiliary', 'r3', 'R3', auxVariant),
      makePart('auxiliary', 'tp', 'Touchpad', auxVariant),
    );
  }
  return makeDesign(parts);
}

void test('HARNESS_OPTION_IDS and isHarnessOptionId validate exact option identifiers', () => {
  assert.deepEqual(
    [...HARNESS_OPTION_IDS],
    [
      'brook-fighting-board-cable',
      'fa-ufb20pin-harness',
      'fa-usa-wire-bundle',
      'fa-187-to-5pin-lever-adapter',
      'neutrik-nausb-w-ab',
      'discrete-leads',
    ],
  );
  assert.equal(isHarnessOptionId('fa-usa-wire-bundle'), true);
  assert.equal(isHarnessOptionId('unknown-harness'), false);
});

void test('derivePanelTerminalRequirements distinguishes .110", .187", .250", 5-pin, bare/optional, deck and generic controls', () => {
  const design = makeDesign([
    makePart('stick', 'jlf', 'Sanwa JLF', 'sanwa-jlf-tp-8yt-5pin'),
    makePart('stick', 'ls32', 'Seimitsu LS-32-01', 'seimitsu-ls-32-01-5pin'),
    makePart('stick', 'il-lever', 'IL Eurojoystick 2', 'il-eurojoystick-2-d44x-187'),
    makePart('stick', 'crown-lever', 'Crown 309MJ', 'crown-309mj-187'),
    makePart('stick', 'ist-lever', 'IST Alpha 49S', 'ist-alpha-49s-187'),
    makePart('stick', 'happ-bare-lever', 'Happ Bare Stick', 'suzohapp-competition-50-6070-101'),
    makePart('button', 'obsf', 'Sanwa OBSF-30', 'sanwa-obsf-30-110'),
    makePart('button', 'ps14', 'Seimitsu PS-14-G', 'seimitsu-ps-14-g-110'),
    makePart('button', 'gravity', 'Qanba Gravity KS', 'qanba-gravity-ks-30-110'),
    makePart('button', 'sdb', 'Crown SDB-203', 'crown-sdb-203-30-110'),
    makePart('button', 'baolian', 'Baolian III', 'baolian-locking-iii-30-110'),
    makePart('button', 'il187', 'IL PSL-L .187', 'il-psl-l-d44x-187'),
    makePart('button', 'happ187', 'Happ Competition', 'suzohapp-competition-convex-58-9610-l'),
    makePart('button', 'happ-opt', 'Happ Ultimate Opt', 'suzohapp-ultimate-concave-h-187'),
    makePart('button', 'd44x-250', 'Cherry D44X .250', 'cherry-d44x-250'),
    makePart('button', 'il-bare', 'IL Bare Body', 'il-psl-l-bare'),
    makePart('button', 'il-a0211-explicit', 'IL Explicit Body', 'il-psl-l-a0211-body'),
    makePart('button', 'il-body-prof', 'IL Profile Only', undefined, {
      hardwareProfileId: 'il-a0211',
    }),
    makePart('button', 'generic-btn', 'Generic Button'),
    makePart('trackball', 'tb', 'Trackball'),
    makePart('spinner', 'sp', 'Spinner'),
  ]);

  const reqs = derivePanelTerminalRequirements(design);
  const byId = new Map(reqs.map((r) => [r.partId, r]));

  const jlf = required(byId.get('jlf'));
  assert.equal(jlf.terminalType, '5-pin-jst-ph');
  assert.equal(jlf.contactCount, 5);
  assert.equal(jlf.role, 'lever-direction');
  assert.equal(jlf.sharedGroundEligible, true);

  const ls32 = required(byId.get('ls32'));
  assert.equal(ls32.terminalType, '5-pin-jst-ph');
  assert.equal(ls32.contactCount, 5);
  assert.ok(ls32.matingNotes.some((n) => /flipped/i.test(n)));

  for (const leverId of ['il-lever', 'crown-lever', 'ist-lever'] as const) {
    const lever = required(byId.get(leverId));
    assert.equal(lever.terminalType, '.187-quick-disconnect');
    assert.equal(lever.contactCount, 8);
    assert.equal(lever.switchIncluded, 'included');
  }

  for (const btnId of ['obsf', 'ps14', 'gravity', 'sdb', 'baolian'] as const) {
    const btn = required(byId.get(btnId));
    assert.equal(btn.terminalType, '.110-quick-disconnect');
    assert.equal(btn.contactCount, 2);
    assert.equal(btn.unknowns.length, 0);
  }

  for (const btnId of ['il187', 'happ187'] as const) {
    const btn = required(byId.get(btnId));
    assert.equal(btn.terminalType, '.187-quick-disconnect');
    assert.equal(btn.contactCount, 2);
    assert.equal(btn.switchIncluded, 'included');
  }

  const happOpt = required(byId.get('happ-opt'));
  assert.equal(happOpt.terminalType, '.187-quick-disconnect');
  assert.equal(happOpt.switchIncluded, 'optional');
  assert.ok(happOpt.unknowns.length > 0);

  const d44x250 = required(byId.get('d44x-250'));
  assert.equal(d44x250.terminalType, '.250-quick-disconnect');
  assert.equal(d44x250.contactCount, 2);
  assert.ok(d44x250.matingNotes.some((n) => n.includes('D449-V3AA') && n.includes('.250"')));

  const ilBare = required(byId.get('il-bare'));
  assert.equal(ilBare.terminalType, 'unknown');
  assert.equal(ilBare.contactCount, 0);
  assert.equal(ilBare.switchIncluded, 'excluded');
  assert.ok(ilBare.unknowns.some((u) => /No switch installed/i.test(u)));

  const happBare = required(byId.get('happ-bare-lever'));
  assert.equal(happBare.terminalType, 'unknown');
  assert.equal(happBare.contactCount, 0);
  assert.equal(happBare.switchIncluded, 'excluded');
  assert.ok(happBare.unknowns.length > 0);

  // Explicit multi-switch variant il-psl-l-a0211-body (optional, .187" vs .250") never guesses a width.
  const ilExplicitBody = required(byId.get('il-a0211-explicit'));
  assert.equal(ilExplicitBody.variantId, 'il-psl-l-a0211-body');
  assert.equal(ilExplicitBody.terminalType, 'unknown');
  assert.equal(ilExplicitBody.switchIncluded, 'optional');
  assert.ok(ilExplicitBody.unknowns.length > 0);

  // Bare mechanical hardwareProfileId (il-a0211) without explicit catalogVariantId stays electrically unknown.
  const ilBodyProf = required(byId.get('il-body-prof'));
  assert.equal(ilBodyProf.variantId, null);
  assert.equal(ilBodyProf.terminalType, 'unknown');
  assert.equal(ilBodyProf.switchIncluded, 'unknown');
  assert.ok(
    ilBodyProf.unknowns.some((u) => /Mechanical profile reference.*does not establish/i.test(u)),
  );

  const generic = required(byId.get('generic-btn'));
  assert.equal(generic.variantId, null);
  assert.equal(generic.terminalType, 'unknown');
  assert.ok(generic.unknowns.length > 0);

  for (const deckId of ['tb', 'sp'] as const) {
    const deck = required(byId.get(deckId));
    assert.equal(deck.role, 'deck-control');
    assert.equal(deck.sharedGroundEligible, false);
    assert.equal(deck.terminalType, 'unknown');
    assert.equal(deck.contactCount, 0);
    assert.ok(deck.unknowns.some((u) => /not eligible for shared pushbutton ground/i.test(u)));
  }

  // Overrides and player group filtering work deterministically.
  const grouped = makeDesign(
    [
      makePart('button', 'p1-b1', 'P1 B1', 'sanwa-obsf-30-110'),
      makePart('button', 'p2-b1', 'P2 B1', 'il-psl-l-d44x-187'),
    ],
    [{ id: 'p1', label: 'Player 1', members: ['p1-b1'] }],
  );
  const p1Only = derivePanelTerminalRequirements(grouped, {
    playerId: 'p1',
    partVariantOverrides: { 'p1-b1': 'cherry-d44x-250' },
  });
  assert.equal(p1Only.length, 1);
  assert.equal(required(p1Only[0]).partId, 'p1-b1');
  assert.equal(required(p1Only[0]).terminalType, '.250-quick-disconnect');
});

void test('rejects .110" socket on .187" switch with TERMINAL_SIZE_MISMATCH and no silent conversion', () => {
  const reqs = derivePanelTerminalRequirements(buildAmericanSixButtonDesign());
  const evalBrook = evaluateHarnessCombination('brook-gen5-full', reqs, [
    'brook-fighting-board-cable',
  ]);

  assert.equal(evalBrook.status, 'incompatible');
  const mismatches = evalBrook.issues.filter((i) => i.code === 'TERMINAL_SIZE_MISMATCH');
  assert.ok(mismatches.length >= 7); // 1 lever + 6 action buttons
  assert.ok(mismatches.every((i) => i.severity === 'blocker'));
  assert.ok(evalBrook.uncoveredPartIds.includes('stick'));
  assert.ok(evalBrook.uncoveredPartIds.includes('b1'));

  // Reverse direction: .187" American main bundle on .110" Japanese action buttons is also rejected.
  const jpReqs = derivePanelTerminalRequirements(buildJapaneseDesign());
  const evalUsaOnJp = evaluateHarnessCombination('brook-gen5-full', jpReqs, ['fa-usa-wire-bundle']);
  assert.equal(evalUsaOnJp.status, 'incompatible');
  assert.ok(
    evalUsaOnJp.issues.some((i) => i.code === 'TERMINAL_SIZE_MISMATCH' && i.severity === 'blocker'),
  );
});

void test('rejects .250" Cherry D44X (D449-V3AA) on both .110" and .187" harnesses; accepts discrete leads', () => {
  const design = makeDesign([
    makePart('stick', 'stick', 'IL Lever', 'il-eurojoystick-2-d44x-187'),
    makePart('button', 'b1', 'Cherry .250 Button', 'cherry-d44x-250'),
  ]);
  const reqs = derivePanelTerminalRequirements(design);

  const onBrook = evaluateHarnessCombination('brook-gen5-full', reqs, [
    'brook-fighting-board-cable',
  ]);
  assert.equal(onBrook.status, 'incompatible');
  assert.ok(
    onBrook.issues.some(
      (i) => i.code === 'TERMINAL_SIZE_MISMATCH' && i.affectedPartIds.includes('b1'),
    ),
  );

  const onUsa = evaluateHarnessCombination('brook-gen5-full', reqs, ['fa-usa-wire-bundle']);
  assert.equal(onUsa.status, 'incompatible');
  assert.ok(
    onUsa.issues.some(
      (i) => i.code === 'TERMINAL_SIZE_MISMATCH' && i.affectedPartIds.includes('b1'),
    ),
  );
  assert.ok(onUsa.uncoveredPartIds.includes('b1'));

  const onDiscrete = evaluateHarnessCombination('brook-gen5-full', reqs, ['discrete-leads'], {
    groundChainLengthIn: 24,
    panelWidthIn: 14,
    groundReachVerified: true,
  });
  assert.equal(onDiscrete.status, 'compatible');
  assert.deepEqual(onDiscrete.uncoveredPartIds, []);
  const discrete250 = onDiscrete.budgetLines.find(
    (l) => l.key === 'discrete:.250-quick-disconnect',
  );
  assert.ok(discrete250);
  assert.equal(discrete250.quantity, 2);
});

void test('fa-187-to-5pin-lever-adapter checks BOTH ends: accepted for .187" lever + 20-pin, rejected for pushbuttons or missing 5-pin source', () => {
  // 1. Valid hybrid: .187" lever + .110" Japanese buttons + 20-pin cable + lever adapter.
  const hybridDesign = makeDesign([
    makePart('stick', 'stick', 'Crown 309MJ', 'crown-309mj-187'),
    makePart('button', 'b1', 'LP', 'sanwa-obsf-30-110'),
    makePart('button', 'b2', 'MP', 'sanwa-obsf-30-110'),
    makePart('button', 'b3', 'HP', 'sanwa-obsf-30-110'),
    makePart('button', 'b4', 'LK', 'sanwa-obsf-30-110'),
    makePart('button', 'b5', 'MK', 'sanwa-obsf-30-110'),
    makePart('button', 'b6', 'HK', 'sanwa-obsf-30-110'),
    makePart('auxiliary', 'start', 'Start', 'sanwa-obsf-24-110'),
    makePart('auxiliary', 'select', 'Select', 'sanwa-obsf-24-110'),
  ]);
  const hybridReqs = derivePanelTerminalRequirements(hybridDesign);
  const valid = evaluateHarnessCombination(
    'brook-gen5-full',
    hybridReqs,
    ['brook-fighting-board-cable', 'fa-187-to-5pin-lever-adapter'],
    VERIFIED_REACH,
  );
  assert.equal(valid.status, 'compatible-with-adapter');
  assert.deepEqual(valid.uncoveredPartIds, []);
  assert.equal(valid.adapterChecks.length, 1);
  const check = required(valid.adapterChecks[0]);
  assert.equal(check.adapterId, 'fa-187-to-5pin-lever-adapter');
  assert.equal(check.sourceEndType, '5-pin-jst-ph');
  assert.equal(check.sourceEndMatched, true);
  assert.equal(check.targetEndType, '.187-quick-disconnect');
  assert.equal(check.targetEndMatched, true);
  assert.deepEqual(check.allowedRoles, ['lever-direction']);
  assert.deepEqual(check.rejectedReasons, []);
  assert.equal(valid.returnCheck.needed, 12); // 4 lever + 6 action + 2 aux
  assert.equal(valid.returnCheck.available, 18); // 14 button taps + 4 lever adapter taps

  // 2. Rejected when used for .187" pushbuttons (no .187" lever).
  const buttons187With5PinLever = makeDesign([
    makePart('stick', 'stick', 'Sanwa JLF', 'sanwa-jlf-tp-8yt-5pin'),
    makePart('button', 'b1', 'IL Action 1', 'il-psl-l-d44x-187'),
    makePart('button', 'b2', 'IL Action 2', 'il-psl-l-d44x-187'),
  ]);
  const btnRejected = evaluateHarnessCombination(
    'brook-gen5-full',
    derivePanelTerminalRequirements(buttons187With5PinLever),
    ['brook-fighting-board-cable', 'fa-187-to-5pin-lever-adapter'],
  );
  assert.equal(btnRejected.status, 'incompatible');
  assert.ok(
    btnRejected.issues.some(
      (i) => i.code === 'LEVER_ADAPTER_BUTTON_REJECTED' && i.severity === 'blocker',
    ),
  );
  assert.ok(
    btnRejected.issues.some(
      (i) => i.code === 'ADAPTER_TARGET_UNMATCHED' && i.severity === 'blocker',
    ),
  );
  assert.equal(required(btnRejected.adapterChecks[0]).targetEndMatched, false);
  assert.ok(required(btnRejected.adapterChecks[0]).rejectedReasons.length >= 2);

  // 3. Rejected when missing 5-pin harness source (adapter alone or with FA-USA-WIRE-BUNDLE).
  const noSource = evaluateHarnessCombination('brook-gen5-full', hybridReqs, [
    'fa-187-to-5pin-lever-adapter',
  ]);
  assert.equal(noSource.status, 'incompatible');
  assert.equal(required(noSource.adapterChecks[0]).sourceEndMatched, false);
  assert.equal(required(noSource.adapterChecks[0]).targetEndMatched, true);
  assert.ok(
    noSource.issues.some((i) => i.code === 'ADAPTER_SOURCE_UNMATCHED' && i.severity === 'blocker'),
  );

  // 4. Rejected when target lever uses .250" microswitches.
  const lever250Reqs = derivePanelTerminalRequirements(
    makeDesign([makePart('stick', 'stick', 'Lever .250', 'cherry-d44x-250')]),
  );
  const badTarget = evaluateHarnessCombination('brook-gen5-full', lever250Reqs, [
    'brook-fighting-board-cable',
    'fa-187-to-5pin-lever-adapter',
  ]);
  assert.equal(badTarget.status, 'incompatible');
  assert.equal(required(badTarget.adapterChecks[0]).targetEndMatched, false);
  assert.ok(badTarget.issues.some((i) => i.code === 'ADAPTER_TARGET_UNMATCHED'));
});

void test('reconciles 6-button American .187" + .110" aux on brook-gen5-full with fa-usa-wire-bundle, spares and single-counted Budget', () => {
  const reqs = derivePanelTerminalRequirements(buildAmericanSixButtonDesign());
  const evUnmeasured = evaluateHarnessCombination('brook-gen5-full', reqs, ['fa-usa-wire-bundle']);
  assert.equal(evUnmeasured.status, 'review-required');
  assert.equal(evUnmeasured.returnCheck.reachStatus, 'unmeasured-length');

  const ev = evaluateHarnessCombination(
    'brook-gen5-full',
    reqs,
    ['fa-usa-wire-bundle'],
    VERIFIED_REACH,
  );

  assert.equal(ev.status, 'compatible');
  assert.equal(ev.coveredPartIds.length, 10);
  assert.deepEqual(ev.uncoveredPartIds, []);
  assert.equal(ev.returnCheck.needed, 13); // 4 lever + 6 action + 3 aux
  assert.equal(ev.returnCheck.available, 34); // 30 .187" + 3 .110" opt + 1 .110" 4-pin
  assert.equal(ev.returnCheck.reachStatus, 'verified');
  assert.equal(ev.returnCheck.crossPlayerGroundAllowed, false);

  const spare187Sig = ev.unusedExtras.find(
    (e) => e.terminalType === '.187-quick-disconnect' && /signal/i.test(e.label),
  );
  const spare187Gnd = ev.unusedExtras.find(
    (e) => e.terminalType === '.187-quick-disconnect' && /ground/i.test(e.label),
  );
  assert.equal(spare187Sig?.quantity, 6); // 16 - 10
  assert.equal(spare187Gnd?.quantity, 20); // 30 - 10

  const budget = harnessBudgetItems(ev);
  assert.equal(budget.length, 1);
  assert.equal(required(budget[0]).key, 'harness:fa-usa-wire-bundle');
  assert.equal(required(budget[0]).variantId, 'fa-usa-wire-bundle');
  assert.equal(required(budget[0]).replacesDiscreteWire, true);
  assert.equal(required(budget[0]).coveredLeadCount, 26); // 10*2 + 3*2
});

void test('reconciles Japanese .110" + 5-pin Sanwa JLF on brook-fighting-board-cable vs fa-ufb20pin-harness (missing 4-pin L3/R3/TP)', () => {
  const fullJpReqs = derivePanelTerminalRequirements(
    buildJapaneseDesign({ actionCount: 8, includeFourPinAux: true }),
  );

  const brookEval = evaluateHarnessCombination(
    'brook-gen5-full',
    fullJpReqs,
    ['brook-fighting-board-cable'],
    VERIFIED_REACH,
  );
  assert.equal(brookEval.status, 'compatible');
  assert.equal(brookEval.coveredPartIds.length, 15);
  assert.deepEqual(brookEval.uncoveredPartIds, []);
  assert.equal(brookEval.returnCheck.needed, 15);
  assert.equal(brookEval.returnCheck.available, 15);
  assert.deepEqual(brookEval.unusedExtras, []);

  const fa20Eval = evaluateHarnessCombination(
    'brook-gen5-full',
    fullJpReqs,
    ['fa-ufb20pin-harness'],
    VERIFIED_REACH,
  );
  assert.equal(fa20Eval.status, 'review-required');
  assert.equal(fa20Eval.coveredPartIds.length, 12);
  assert.deepEqual(fa20Eval.uncoveredPartIds, ['l3', 'r3', 'touchpad']);
  const missingAux = fa20Eval.issues.find((i) => i.code === 'MISSING_AUX_HARNESS');
  assert.ok(missingAux);
  assert.deepEqual(missingAux.affectedPartIds, ['l3', 'r3', 'touchpad']);
  assert.ok(fa20Eval.budgetLines.some((l) => l.key === 'accessory:4-pin-aux-harness'));

  // Without L3/R3/TP, FA-UFB20PIN-HARNESS is fully compatible once reach is verified.
  const baseJpReqs = derivePanelTerminalRequirements(
    buildJapaneseDesign({ actionCount: 6, includeFourPinAux: false }),
  );
  const fa20Base = evaluateHarnessCombination(
    'brook-gen5-full',
    baseJpReqs,
    ['fa-ufb20pin-harness'],
    VERIFIED_REACH,
  );
  assert.equal(fa20Base.status, 'compatible');
  assert.deepEqual(fa20Base.uncoveredPartIds, []);
});

void test('preserves Seimitsu LS-32-01 5-pin flipped orientation warning while remaining compatible', () => {
  const reqs = derivePanelTerminalRequirements(
    buildJapaneseDesign({ leverVariant: 'seimitsu-ls-32-01-5pin', actionCount: 6 }),
  );
  const stickReq = required(reqs.find((r) => r.partId === 'stick'));
  assert.ok(stickReq.matingNotes.some((n) => /flipped/i.test(n)));

  const ev = evaluateHarnessCombination(
    'brook-gen5-full',
    reqs,
    ['brook-fighting-board-cable'],
    VERIFIED_REACH,
  );
  assert.equal(ev.status, 'compatible');
  const flipWarn = ev.issues.find((i) => i.code === 'SEIMITSU_5PIN_FLIP_REQUIRED');
  assert.ok(flipWarn);
  assert.equal(flipWarn.severity, 'warning');
  assert.deepEqual(flipWarn.affectedPartIds, ['stick']);
});

void test('detects too few returns on mixed .187" + 6x .110" aux pack and too few signal leads on overflow', () => {
  // 6x .110" aux buttons on FA-USA-WIRE-BUNDLE: 6 .110" signals exist, only 4 .110" returns exist (2 short!).
  const sixAuxReqs = derivePanelTerminalRequirements(
    buildAmericanSixButtonDesign({ includeFourPinAux: true }),
  );
  const shortReturns = evaluateHarnessCombination('brook-gen5-full', sixAuxReqs, [
    'fa-usa-wire-bundle',
  ]);
  assert.equal(shortReturns.status, 'incompatible');
  assert.equal(shortReturns.returnCheck.reachStatus, 'insufficient');
  const retIssue = shortReturns.issues.find((i) => i.code === 'INSUFFICIENT_RETURNS');
  assert.ok(retIssue);
  assert.equal(retIssue.severity, 'blocker');
  assert.equal(retIssue.affectedPartIds.length, 2);

  // Adding discrete-leads supplies ONLY the 2 missing .110" return taps (zero duplicate signal/harness allowances).
  const fixedWithDiscrete = evaluateHarnessCombination(
    'brook-gen5-full',
    sixAuxReqs,
    ['fa-usa-wire-bundle', 'discrete-leads'],
    VERIFIED_REACH,
  );
  assert.equal(fixedWithDiscrete.status, 'compatible');
  assert.deepEqual(fixedWithDiscrete.uncoveredPartIds, []);
  const budget = harnessBudgetItems(fixedWithDiscrete);
  const returnLine = budget.find((l) => l.key === 'discrete-return:.110-quick-disconnect');
  assert.ok(returnLine);
  assert.equal(returnLine.quantity, 2);
  const usaLine = required(budget.find((l) => l.key === 'harness:fa-usa-wire-bundle'));
  assert.equal(usaLine.coveredLeadCount + returnLine.coveredLeadCount, 32); // 1 lever(8)+6 act(12)+6 aux(12)=32

  // Signal overflow: 10 .110" action buttons on 8-action 20-pin cable leaves only b9/b10 uncovered
  // without stealing ground taps from start/select/home or emitting a false INSUFFICIENT_RETURNS.
  const tenActionReqs = derivePanelTerminalRequirements(buildJapaneseDesign({ actionCount: 10 }));
  const overflow = evaluateHarnessCombination('brook-gen5-full', tenActionReqs, [
    'brook-fighting-board-cable',
  ]);
  assert.equal(overflow.status, 'incompatible');
  assert.deepEqual(overflow.uncoveredPartIds, ['b9', 'b10']);
  const sigIssue = overflow.issues.find(
    (i) => i.code === 'INSUFFICIENT_SIGNAL_LEADS' && i.severity === 'blocker',
  );
  assert.ok(sigIssue);
  assert.deepEqual(sigIssue.affectedPartIds, ['b9', 'b10']);
  assert.equal(
    overflow.issues.some((i) => i.code === 'INSUFFICIENT_RETURNS'),
    false,
  );
});

void test('holds unknown harness lengths, wide unmeasured panels, bare/switch-excluded buttons, and deck controls cleanly', () => {
  const americanReqs = derivePanelTerminalRequirements(buildAmericanSixButtonDesign());

  // Omitted (undefined) and explicit null groundChainLengthIn are treated identically as unmeasured holds.
  const omittedLen = evaluateHarnessCombination('brook-gen5-full', americanReqs, [
    'fa-usa-wire-bundle',
  ]);
  const explicitNullLen = evaluateHarnessCombination(
    'brook-gen5-full',
    americanReqs,
    ['fa-usa-wire-bundle'],
    { groundChainLengthIn: null },
  );
  assert.equal(omittedLen.status, 'review-required');
  assert.equal(omittedLen.returnCheck.reachStatus, 'unmeasured-length');
  assert.equal(explicitNullLen.status, 'review-required');
  assert.equal(explicitNullLen.returnCheck.reachStatus, 'unmeasured-length');
  assert.deepEqual(omittedLen.issues, explicitNullLen.issues);
  assert.deepEqual(omittedLen.unresolvedItems, explicitNullLen.unresolvedItems);
  assert.ok(
    explicitNullLen.issues.some(
      (i) => i.code === 'UNKNOWN_HARNESS_LENGTH' && i.severity === 'unknown',
    ),
  );

  // Measured short chain length blocks with INSUFFICIENT_GROUND_REACH.
  const tooShort = evaluateHarnessCombination(
    'brook-gen5-full',
    americanReqs,
    ['fa-usa-wire-bundle'],
    { panelWidthIn: 24, groundChainLengthIn: 12 },
  );
  assert.equal(tooShort.status, 'incompatible');
  assert.equal(tooShort.returnCheck.reachStatus, 'insufficient');
  assert.ok(tooShort.issues.some((i) => i.code === 'INSUFFICIENT_GROUND_REACH'));

  // Total chain length alone without explicit route/tap verification remains unmeasured-length.
  const unconfirmedLen = evaluateHarnessCombination(
    'brook-gen5-full',
    americanReqs,
    ['fa-usa-wire-bundle'],
    { panelWidthIn: 16, groundChainLengthIn: 24 },
  );
  assert.equal(unconfirmedLen.status, 'review-required');
  assert.equal(unconfirmedLen.returnCheck.reachStatus, 'unmeasured-length');
  assert.ok(
    unconfirmedLen.issues.some(
      (i) => i.code === 'UNKNOWN_HARNESS_LENGTH' && i.severity === 'unknown',
    ),
  );

  // Measured adequate chain length with explicit route verification verifies cleanly without UNKNOWN_HARNESS_LENGTH.
  const verifiedLen = evaluateHarnessCombination(
    'brook-gen5-full',
    americanReqs,
    ['fa-usa-wire-bundle'],
    {
      panelWidthIn: 16,
      groundChainLengthIn: 24,
      requiredGroundSpanIn: 22,
      groundReachVerified: true,
    },
  );
  assert.equal(verifiedLen.status, 'compatible');
  assert.equal(verifiedLen.returnCheck.reachStatus, 'verified');
  assert.equal(
    verifiedLen.issues.some((i) => i.code === 'UNKNOWN_HARNESS_LENGTH'),
    false,
  );

  // Bare IL PSL-L body + trackball held cleanly (never guessed or covered).
  const bareAndDeck = derivePanelTerminalRequirements(
    makeDesign([
      makePart('stick', 'stick', 'IL Lever', 'il-eurojoystick-2-d44x-187'),
      makePart('button', 'b1', 'IL Bare', 'il-psl-l-bare'),
      makePart('trackball', 'tb', 'Center Trackball'),
    ]),
  );
  const held = evaluateHarnessCombination('brook-gen5-full', bareAndDeck, ['fa-usa-wire-bundle']);
  assert.equal(held.status, 'review-required');
  assert.deepEqual(held.coveredPartIds, ['stick']);
  assert.deepEqual(held.uncoveredPartIds, ['b1', 'tb']);
  assert.ok(held.issues.some((i) => i.code === 'SWITCH_NOT_INSTALLED'));
  assert.ok(held.issues.some((i) => i.code === 'SHARED_GROUND_INELIGIBLE'));
});

void test('surfaces missing internal/external USB plug halves and optional Neutrik SCDP cover', () => {
  const reqs = derivePanelTerminalRequirements(buildJapaneseDesign({ actionCount: 6 }));

  const missingHalves = evaluateHarnessCombination('brook-gen5-full', reqs, [
    'brook-fighting-board-cable',
    'neutrik-nausb-w-ab',
  ]);
  assert.equal(missingHalves.status, 'review-required');
  const plugIssues = missingHalves.issues.filter((i) => i.code === 'MISSING_PLUG_HALF');
  assert.equal(plugIssues.length, 2);
  assert.ok(
    plugIssues.some((i) =>
      i.message.includes('Internal USB-A to USB-B cable (Neutrik NAUSB-W to encoder)'),
    ),
  );
  assert.ok(missingHalves.issues.some((i) => i.code === 'OPTIONAL_PART_UNSPECIFIED'));
  const internalBudget = missingHalves.budgetLines.find(
    (l) => l.key === 'usb:internal-cable:usb-b',
  );
  assert.ok(internalBudget);
  assert.equal(internalBudget.optional, false);
  assert.equal(internalBudget.label, 'Internal USB-A to USB-B cable (Neutrik NAUSB-W to encoder)');
  assert.ok(missingHalves.budgetLines.some((l) => l.key === 'usb:external-cable' && !l.optional));
  assert.ok(
    missingHalves.budgetLines.some((l) => l.key === 'usb:neutrik-scdp-cover' && l.optional),
  );

  const completeUsb = evaluateHarnessCombination(
    'brook-gen5-full',
    reqs,
    ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
    {
      internalUsbCableIncluded: true,
      externalUsbCableIncluded: true,
      usbSealingCoverIncluded: true,
      usbFinishSpecified: true,
      groundReachVerified: true,
    },
  );
  assert.equal(completeUsb.status, 'compatible');
  assert.equal(
    completeUsb.issues.some((i) => i.code === 'MISSING_PLUG_HALF'),
    false,
  );
  assert.equal(
    completeUsb.issues.some((i) => i.code === 'OPTIONAL_PART_UNSPECIFIED'),
    false,
  );
  assert.equal(
    completeUsb.budgetLines.some((l) => l.key.startsWith('usb:internal-cable:')),
    false,
  );
});

void test('enforces brook-gen5-mini breakout blocker and brook-gen5x/gen5w unverified pinout and screw terminal holds', () => {
  const jpReqs = derivePanelTerminalRequirements(buildJapaneseDesign({ actionCount: 6 }));
  const usReqs = derivePanelTerminalRequirements(buildAmericanSixButtonDesign());

  // Gen-5 Mini & Gen-5X Mini reject direct plug-in harnesses without breakout.
  const miniCable = evaluateHarnessCombination('brook-gen5-mini', jpReqs, [
    'brook-fighting-board-cable',
  ]);
  assert.equal(miniCable.status, 'incompatible');
  assert.ok(
    miniCable.issues.some((i) => i.code === 'MINI_BREAKOUT_REQUIRED' && i.severity === 'blocker'),
  );

  const miniUsa = evaluateHarnessCombination('brook-gen5x-mini', usReqs, ['fa-usa-wire-bundle']);
  assert.equal(miniUsa.status, 'incompatible');
  assert.ok(
    miniUsa.issues.some((i) => i.code === 'MINI_BREAKOUT_REQUIRED' && i.severity === 'blocker'),
  );

  // Gen-5W holds FA-USA-WIRE-BUNDLE due to unknown screw terminals and unverified pinout.
  const gen5wUsa = evaluateHarnessCombination(
    'brook-gen5w-full',
    usReqs,
    ['fa-usa-wire-bundle'],
    VERIFIED_REACH,
  );
  assert.equal(gen5wUsa.status, 'review-required');
  assert.ok(
    gen5wUsa.issues.some(
      (i) => i.code === 'UNVERIFIED_SCREW_TERMINALS' && i.severity === 'unknown',
    ),
  );
  assert.ok(
    gen5wUsa.issues.some((i) => i.code === 'UNVERIFIED_ENCODER_PINOUT' && i.severity === 'unknown'),
  );

  // Gen-5W and Gen-5X Full lack model-specific pinout drawings and must hold even when reach is verified.
  const gen5wCable = evaluateHarnessCombination(
    'brook-gen5w-full',
    jpReqs,
    ['brook-fighting-board-cable'],
    VERIFIED_REACH,
  );
  assert.equal(gen5wCable.status, 'review-required');
  assert.deepEqual(gen5wCable.uncoveredPartIds, []);
  assert.ok(
    gen5wCable.issues.some(
      (i) => i.code === 'UNVERIFIED_ENCODER_PINOUT' && i.severity === 'unknown',
    ),
  );

  const gen5xUsa = evaluateHarnessCombination(
    'brook-gen5x-full',
    usReqs,
    ['fa-usa-wire-bundle'],
    VERIFIED_REACH,
  );
  assert.equal(gen5xUsa.status, 'review-required');
  assert.deepEqual(gen5xUsa.uncoveredPartIds, []);
  assert.equal(
    gen5xUsa.issues.some((i) => i.code === 'UNVERIFIED_SCREW_TERMINALS'),
    false,
  );
  assert.ok(
    gen5xUsa.issues.some((i) => i.code === 'UNVERIFIED_ENCODER_PINOUT' && i.severity === 'unknown'),
  );
});

void test('enforces zero cross-player ground chain invariant across multi-player evaluations', () => {
  const reqs = derivePanelTerminalRequirements(buildJapaneseDesign({ actionCount: 6 }));

  const twoPlayer = evaluateHarnessCombination(
    'brook-gen5-full',
    reqs,
    ['brook-fighting-board-cable'],
    { playerCount: 2, groundReachVerified: true },
  );
  assert.equal(twoPlayer.returnCheck.crossPlayerGroundAllowed, false);
  assert.equal(twoPlayer.status, 'compatible');
  assert.ok(
    twoPlayer.issues.some(
      (i) => i.code === 'CROSS_PLAYER_GROUND_FORBIDDEN' && i.severity === 'warning',
    ),
  );

  const combinedAttempt = evaluateHarnessCombination(
    'brook-gen5-full',
    reqs,
    ['brook-fighting-board-cable'],
    { playerCount: 2, combinedCrossPlayerGround: true },
  );
  assert.equal(combinedAttempt.returnCheck.crossPlayerGroundAllowed, false);
  assert.equal(combinedAttempt.status, 'incompatible');
  assert.ok(
    combinedAttempt.issues.some(
      (i) => i.code === 'CROSS_PLAYER_GROUND_FORBIDDEN' && i.severity === 'blocker',
    ),
  );
});

void test('harnessBudgetItems produces zero duplicate allowances across bundled harnesses and discrete extra leads', () => {
  // Mixed panel: 1 .187" lever + 6 .187" action + 2 .110" aux + 1 .250" Cherry D44X button.
  const mixedDesign = makeDesign([
    makePart('stick', 'stick', 'IL Lever', 'il-eurojoystick-2-d44x-187'),
    makePart('button', 'b1', 'IL 1', 'il-psl-l-d44x-187'),
    makePart('button', 'b2', 'IL 2', 'il-psl-l-d44x-187'),
    makePart('button', 'b3', 'IL 3', 'il-psl-l-d44x-187'),
    makePart('button', 'b4', 'IL 4', 'il-psl-l-d44x-187'),
    makePart('button', 'b5', 'IL 5', 'il-psl-l-d44x-187'),
    makePart('button', 'b6', 'IL 6', 'il-psl-l-d44x-187'),
    makePart('button', 'b7', 'Cherry .250', 'cherry-d44x-250'),
    makePart('auxiliary', 'start', 'Start', 'sanwa-obsf-24-110'),
    makePart('auxiliary', 'select', 'Select', 'sanwa-obsf-24-110'),
  ]);
  const mixedReqs = derivePanelTerminalRequirements(mixedDesign);

  // Even with duplicate option IDs passed in, budget keys are unique and covered leads sum exactly once.
  const dupOptions: HarnessOptionId[] = [
    'fa-usa-wire-bundle',
    'fa-usa-wire-bundle',
    'discrete-leads',
    'discrete-leads',
  ];
  const ev = evaluateHarnessCombination('brook-gen5-full', mixedReqs, dupOptions, VERIFIED_REACH);
  assert.equal(ev.status, 'compatible');
  assert.equal(ev.coveredPartIds.length, 10);

  const lines = harnessBudgetItems(ev);
  const keys = lines.map((l) => l.key);
  assert.equal(keys.length, new Set(keys).size);
  assert.deepEqual(keys, ['harness:fa-usa-wire-bundle', 'discrete:.250-quick-disconnect']);

  const usaLine = required(lines.find((l) => l.key === 'harness:fa-usa-wire-bundle'));
  const discrete250 = required(lines.find((l) => l.key === 'discrete:.250-quick-disconnect'));
  assert.equal(usaLine.coveredLeadCount, 24); // lever(8) + 6 action(12) + 2 aux(4)
  assert.equal(discrete250.quantity, 2); // ONLY the 1 .250" button (1 signal + 1 return)
  assert.equal(discrete250.coveredLeadCount, 2);
  assert.equal(usaLine.coveredLeadCount + discrete250.coveredLeadCount, 26); // Exact panel lead total!

  // Selecting both 20-pin harnesses on one board is flagged as a header conflict.
  const dual20 = evaluateHarnessCombination('brook-gen5-full', mixedReqs, [
    'brook-fighting-board-cable',
    'fa-ufb20pin-harness',
  ]);
  assert.equal(dual20.status, 'incompatible');
  assert.ok(dual20.issues.some((i) => i.code === 'DUPLICATE_HEADER_CONFLICT'));
});

void test('recommendHarnesses deterministically ranks Japanese, American, hybrid lever-adapter, .250", and Mini builds', () => {
  // 1. Japanese .110" + 5-pin -> brook-fighting-board-cable #1
  const jpReqs = derivePanelTerminalRequirements(
    buildJapaneseDesign({ actionCount: 8, includeFourPinAux: true }),
  );
  const jpUnmeasuredRecs = recommendHarnesses('brook-gen5-full', jpReqs);
  assert.deepEqual(required(jpUnmeasuredRecs[0]).options, ['brook-fighting-board-cable']);
  assert.equal(required(jpUnmeasuredRecs[0]).evaluation.status, 'review-required');

  const jpRecs = recommendHarnesses('brook-gen5-full', jpReqs, VERIFIED_REACH);
  assert.deepEqual(required(jpRecs[0]).options, ['brook-fighting-board-cable']);
  assert.equal(required(jpRecs[0]).evaluation.status, 'compatible');

  // Verify determinism across repeated calls.
  const jpRecsAgain = recommendHarnesses('brook-gen5-full', jpReqs, VERIFIED_REACH);
  assert.deepEqual(
    jpRecs.map((r) => r.options),
    jpRecsAgain.map((r) => r.options),
  );

  // 2. American .187" + .110" aux on Gen-5 Full -> fa-usa-wire-bundle #1
  const usReqs = derivePanelTerminalRequirements(buildAmericanSixButtonDesign());
  const usRecs = recommendHarnesses('brook-gen5-full', usReqs, VERIFIED_REACH);
  assert.deepEqual(required(usRecs[0]).options, ['fa-usa-wire-bundle']);
  assert.equal(required(usRecs[0]).evaluation.status, 'compatible');

  // 3. American .187" lever + .110" buttons on Gen-5 Full -> brook-fighting-board-cable + fa-187-to-5pin-lever-adapter #1
  const hybridReqs = derivePanelTerminalRequirements(
    makeDesign([
      makePart('stick', 'stick', 'IL Eurojoystick 2', 'il-eurojoystick-2-d44x-187'),
      makePart('button', 'b1', 'LP', 'sanwa-obsf-30-110'),
      makePart('button', 'b2', 'MP', 'sanwa-obsf-30-110'),
      makePart('button', 'b3', 'HP', 'sanwa-obsf-30-110'),
      makePart('button', 'b4', 'LK', 'sanwa-obsf-30-110'),
      makePart('button', 'b5', 'MK', 'sanwa-obsf-30-110'),
      makePart('button', 'b6', 'HK', 'sanwa-obsf-30-110'),
      makePart('auxiliary', 'start', 'Start', 'sanwa-obsf-24-110'),
    ]),
  );
  const hybridRecs = recommendHarnesses('brook-gen5-full', hybridReqs, VERIFIED_REACH);
  assert.deepEqual(required(hybridRecs[0]).options, [
    'brook-fighting-board-cable',
    'fa-187-to-5pin-lever-adapter',
  ]);
  assert.equal(required(hybridRecs[0]).evaluation.status, 'compatible-with-adapter');

  // 4. All .250" panel -> discrete-leads #1 (no catalog harness supports .250")
  const d250Reqs = derivePanelTerminalRequirements(
    makeDesign([makePart('button', 'b1', 'Cherry .250', 'cherry-d44x-250')]),
  );
  const d250Recs = recommendHarnesses('brook-gen5-full', d250Reqs, VERIFIED_REACH);
  assert.deepEqual(required(d250Recs[0]).options, ['discrete-leads']);
  assert.equal(required(d250Recs[0]).evaluation.status, 'compatible');

  // 5. Gen-5 Mini -> discrete-leads #1 (review-required), plug-in harnesses incompatible
  const miniRecs = recommendHarnesses('brook-gen5-mini', jpReqs, VERIFIED_REACH);
  assert.deepEqual(required(miniRecs[0]).options, ['discrete-leads']);
  assert.equal(required(miniRecs[0]).evaluation.status, 'review-required');
  assert.ok(
    miniRecs
      .filter((r) => r.options.includes('brook-fighting-board-cable'))
      .every((r) => r.evaluation.status === 'incompatible'),
  );
});

void test('holds unknown encoders, optional-switch listings, and required USB pass-through without assuming pinouts', () => {
  const jpReqs = derivePanelTerminalRequirements(buildJapaneseDesign({ actionCount: 6 }));

  // Unknown encoder must hold with UNKNOWN_ENCODER_SPEC and never assume a pinout.
  const unknownEnc = evaluateHarnessCombination('custom-unknown-encoder', jpReqs, [
    'brook-fighting-board-cable',
  ]);
  assert.equal(unknownEnc.status, 'review-required');
  assert.ok(
    unknownEnc.issues.some((i) => i.code === 'UNKNOWN_ENCODER_SPEC' && i.severity === 'unknown'),
  );

  // Switch-optional listing (suzohapp-ultimate-concave-h-187) holds on FA-USA-WIRE-BUNDLE and blocks on .110".
  const optSwitchReqs = derivePanelTerminalRequirements(
    makeDesign([makePart('button', 'b1', 'Happ Ultimate', 'suzohapp-ultimate-concave-h-187')]),
  );
  const optOnUsa = evaluateHarnessCombination(
    'brook-gen5-full',
    optSwitchReqs,
    ['fa-usa-wire-bundle'],
    VERIFIED_REACH,
  );
  assert.equal(optOnUsa.status, 'review-required');
  assert.ok(
    optOnUsa.issues.some(
      (i) => i.code === 'SWITCH_OPTIONAL_UNCONFIRMED' && i.severity === 'unknown',
    ),
  );
  const optOn110 = evaluateHarnessCombination('brook-gen5-full', optSwitchReqs, [
    'brook-fighting-board-cable',
  ]);
  assert.equal(optOn110.status, 'incompatible');
  assert.ok(optOn110.issues.some((i) => i.code === 'TERMINAL_SIZE_MISMATCH'));

  // Required USB pass-through without Neutrik flags MISSING_PLUG_HALF; recommendHarnesses includes Neutrik.
  const missingUsb = evaluateHarnessCombination(
    'brook-gen5-full',
    jpReqs,
    ['brook-fighting-board-cable'],
    { requireUsbPassThrough: true },
  );
  assert.equal(missingUsb.status, 'review-required');
  assert.ok(missingUsb.issues.some((i) => i.code === 'MISSING_PLUG_HALF'));

  const withUsbRecs = recommendHarnesses('brook-gen5-full', jpReqs, {
    requireUsbPassThrough: true,
    internalUsbCableIncluded: true,
    externalUsbCableIncluded: true,
    groundReachVerified: true,
  });
  assert.deepEqual(required(withUsbRecs[0]).options, [
    'brook-fighting-board-cable',
    'neutrik-nausb-w-ab',
  ]);
  assert.equal(required(withUsbRecs[0]).evaluation.status, 'compatible');
});

void test('reconciles pure .187" American panel (including .187" aux buttons) and reports unused .110" bundle spares', () => {
  const pure187Reqs = derivePanelTerminalRequirements(
    buildAmericanSixButtonDesign({ auxVariant: 'il-psl-l-d44x-187' }),
  );
  const ev = evaluateHarnessCombination(
    'brook-gen5-full',
    pure187Reqs,
    ['fa-usa-wire-bundle'],
    VERIFIED_REACH,
  );
  assert.equal(ev.status, 'compatible');
  assert.deepEqual(ev.uncoveredPartIds, []);
  // 1 lever (4) + 6 action (6) + 3 aux (3) = 13 .187" leads -> 3 spare .187" signal leads, 17 spare .187" ground taps.
  assert.equal(
    ev.unusedExtras.find(
      (e) => e.terminalType === '.187-quick-disconnect' && /signal/i.test(e.label),
    )?.quantity,
    3,
  );
  assert.equal(
    ev.unusedExtras.find(
      (e) => e.terminalType === '.187-quick-disconnect' && /ground/i.test(e.label),
    )?.quantity,
    17,
  );
  // All .110" aux leads in the mixed bundle remain unused extras.
  assert.equal(
    ev.unusedExtras.find(
      (e) => e.terminalType === '.110-quick-disconnect' && /option leads/i.test(e.label),
    )?.quantity,
    3,
  );
  // Width-separated returnCheck counts ONLY matching .187" ground taps (30), not mixed .110" taps.
  assert.equal(ev.returnCheck.needed, 13);
  assert.equal(ev.returnCheck.available, 30);
  assert.deepEqual(ev.returnCheck.availableByTerminal, {
    '.187-quick-disconnect': 30,
    '.110-quick-disconnect': 4,
  });
});

void test('High #2: signal overflow with discrete-leads emits zero duplicate discrete-return rows and preserves unused ground taps', () => {
  // Exact reproducer: 12x .110" action buttons + 5-pin Sanwa JLF with FA-UFB20PIN + discrete-leads.
  const parts: Component[] = [makePart('stick', 'stick', 'Sanwa JLF', 'sanwa-jlf-tp-8yt-5pin')];
  for (let i = 1; i <= 12; i++) {
    parts.push(makePart('button', `b${i}`, `Button ${i}`, 'sanwa-obsf-30-110'));
  }
  const reqs = derivePanelTerminalRequirements(makeDesign(parts));
  const ev = evaluateHarnessCombination(
    'brook-gen5-full',
    reqs,
    ['fa-ufb20pin-harness', 'discrete-leads'],
    VERIFIED_REACH,
  );

  assert.equal(ev.status, 'compatible');
  assert.equal(ev.coveredPartIds.length, 13);
  assert.deepEqual(ev.uncoveredPartIds, []);

  const budget = harnessBudgetItems(ev);
  assert.deepEqual(
    budget.map((l) => l.key),
    ['harness:fa-ufb20pin-harness', 'discrete:.110-quick-disconnect'],
  );
  assert.equal(
    budget.some((l) => l.key === 'discrete-return:.110-quick-disconnect'),
    false,
  );
  const fa20Line = required(budget.find((l) => l.key === 'harness:fa-ufb20pin-harness'));
  const discreteLine = required(budget.find((l) => l.key === 'discrete:.110-quick-disconnect'));
  assert.equal(fa20Line.coveredLeadCount, 21); // 5-pin JLF + 8x .110" action (16)
  assert.equal(discreteLine.quantity, 8); // 4 uncovered buttons x (1 signal + 1 return)
  assert.equal(discreteLine.coveredLeadCount, 8);
  assert.equal(fa20Line.coveredLeadCount + discreteLine.coveredLeadCount, 29);

  // Unused .110" option leads (3) and unused .110" ground taps (11 - 8 = 3) are accurately preserved.
  assert.equal(
    ev.unusedExtras.find(
      (e) => e.terminalType === '.110-quick-disconnect' && /option leads/i.test(e.label),
    )?.quantity,
    3,
  );
  assert.equal(
    ev.unusedExtras.find(
      (e) => e.terminalType === '.110-quick-disconnect' && /ground/i.test(e.label),
    )?.quantity,
    3,
  );

  // Also verify .187" signal overflow on FA-USA-WIRE-BUNDLE preserves unused .187" ground taps.
  const usaOverflowParts: Component[] = [
    makePart('stick', 'stick', 'IL Lever', 'il-eurojoystick-2-d44x-187'),
  ];
  for (let i = 1; i <= 14; i++) {
    usaOverflowParts.push(makePart('button', `b${i}`, `Action ${i}`, 'il-psl-l-d44x-187'));
  }
  const usaEv = evaluateHarnessCombination(
    'brook-gen5-full',
    derivePanelTerminalRequirements(makeDesign(usaOverflowParts)),
    ['fa-usa-wire-bundle', 'discrete-leads'],
    VERIFIED_REACH,
  );
  assert.equal(usaEv.status, 'compatible');
  const usaBudget = harnessBudgetItems(usaEv);
  assert.equal(
    usaBudget.some((l) => l.key === 'discrete-return:.187-quick-disconnect'),
    false,
  );
  assert.equal(
    usaBudget.find((l) => l.key === 'discrete:.187-quick-disconnect')?.quantity,
    4, // 2 uncovered .187" buttons x 2 leads
  );
  assert.equal(
    usaEv.unusedExtras.find(
      (e) => e.terminalType === '.187-quick-disconnect' && /ground/i.test(e.label),
    )?.quantity,
    14, // 30 - 16 covered .187" leads
  );

  // Verify 7x .110" aux buttons on FA-USA-WIRE-BUNDLE + discrete-leads: 6 signals covered (2 ground short) + 1 signal overflow.
  const sevenAuxDesign = makeDesign([
    makePart('auxiliary', 'start', 'Start', 'sanwa-obsf-24-110'),
    makePart('auxiliary', 'select', 'Select', 'sanwa-obsf-24-110'),
    makePart('auxiliary', 'home', 'Home', 'sanwa-obsf-24-110'),
    makePart('auxiliary', 'l3', 'L3', 'sanwa-obsf-24-110'),
    makePart('auxiliary', 'r3', 'R3', 'sanwa-obsf-24-110'),
    makePart('auxiliary', 'tp', 'Touchpad', 'sanwa-obsf-24-110'),
    makePart('auxiliary', 'coin', 'Coin', 'sanwa-obsf-24-110'),
  ]);
  const sevenAuxEv = evaluateHarnessCombination(
    'brook-gen5-full',
    derivePanelTerminalRequirements(sevenAuxDesign),
    ['fa-usa-wire-bundle', 'discrete-leads'],
    VERIFIED_REACH,
  );
  assert.equal(sevenAuxEv.status, 'compatible');
  const sevenBudget = harnessBudgetItems(sevenAuxEv);
  const sevenUsa = required(sevenBudget.find((l) => l.key === 'harness:fa-usa-wire-bundle'));
  const sevenRet = required(
    sevenBudget.find((l) => l.key === 'discrete-return:.110-quick-disconnect'),
  );
  const sevenDisc = required(sevenBudget.find((l) => l.key === 'discrete:.110-quick-disconnect'));
  assert.equal(sevenUsa.coveredLeadCount, 10); // 6 signals + 4 grounds
  assert.equal(sevenRet.quantity, 2); // 2 missing grounds for signal-covered aux buttons
  assert.equal(sevenDisc.quantity, 2); // 1 overflow aux button (1 signal + 1 return)
  assert.equal(
    sevenUsa.coveredLeadCount + sevenRet.coveredLeadCount + sevenDisc.coveredLeadCount,
    14,
  );
});

void test('High #3: filterPlayerParts returns empty list instead of leaking Player 1 parts when playerId matches nothing', () => {
  const p1OnlyGrouped = makeDesign(
    [
      makePart('stick', 'p1-stick', 'P1 Stick', 'sanwa-jlf-tp-8yt-5pin'),
      makePart('button', 'p1-b1', 'P1 B1', 'sanwa-obsf-30-110'),
    ],
    [{ id: 'p1', label: 'Player 1', members: ['p1-stick', 'p1-b1'] }],
  );
  assert.deepEqual(derivePanelTerminalRequirements(p1OnlyGrouped, { playerId: 'p2' }), []);

  const unprefixed = makeDesign([
    makePart('stick', 'stick', 'Stick', 'sanwa-jlf-tp-8yt-5pin'),
    makePart('button', 'b1', 'B1', 'sanwa-obsf-30-110'),
  ]);
  assert.deepEqual(derivePanelTerminalRequirements(unprefixed, { playerId: 'p2' }), []);
  assert.equal(derivePanelTerminalRequirements(unprefixed, { playerId: '' }).length, 2);
});

void test('Medium #9: supports gp2040-pico-r3 & manual-encoder, 5-pin board header adapter coverage, and unknown 4-pin aux check', () => {
  const jpReqs = derivePanelTerminalRequirements(buildJapaneseDesign({ actionCount: 6 }));

  // 1. gp2040-pico-r3: recognized GPIO board, discrete leads compatible once reach is verified, 20-pin/USA blocked without breakout.
  const picoDiscrete = evaluateHarnessCombination(
    'gp2040-pico-r3',
    jpReqs,
    ['discrete-leads'],
    VERIFIED_REACH,
  );
  assert.equal(picoDiscrete.status, 'compatible');
  assert.deepEqual(picoDiscrete.uncoveredPartIds, []);
  assert.equal(
    picoDiscrete.issues.some((i) => i.code === 'UNKNOWN_ENCODER_SPEC'),
    false,
  );
  assert.ok(
    picoDiscrete.issues.some(
      (i) => i.code === 'GPIO_DISCRETE_TERMINATION' && i.severity === 'warning',
    ),
  );
  assert.equal(picoDiscrete.returnCheck.crossPlayerGroundAllowed, false);

  const picoBrook = evaluateHarnessCombination('gp2040-pico-r3', jpReqs, [
    'brook-fighting-board-cable',
  ]);
  assert.equal(picoBrook.status, 'incompatible');
  assert.ok(
    picoBrook.issues.some((i) => i.code === 'ENCODER_HEADER_MISSING' && i.severity === 'blocker'),
  );
  assert.equal(
    picoBrook.issues.some((i) => i.code === 'UNKNOWN_ENCODER_SPEC'),
    false,
  );

  const picoBrookBreakout = evaluateHarnessCombination(
    'gp2040-pico-r3',
    jpReqs,
    ['brook-fighting-board-cable'],
    { breakoutBoardInstalled: true },
  );
  assert.equal(picoBrookBreakout.status, 'review-required');
  assert.deepEqual(picoBrookBreakout.uncoveredPartIds, []);
  assert.ok(
    picoBrookBreakout.issues.some(
      (i) => i.code === 'UNVERIFIED_BREAKOUT_HEADER' && i.severity === 'unknown',
    ),
  );

  const picoUsa = evaluateHarnessCombination('gp2040-pico-r3', jpReqs, ['fa-usa-wire-bundle']);
  assert.equal(picoUsa.status, 'incompatible');
  assert.ok(
    picoUsa.issues.some((i) => i.code === 'ENCODER_HEADER_MISSING' && i.severity === 'blocker'),
  );

  const picoRecs = recommendHarnesses('gp2040-pico-r3', jpReqs, VERIFIED_REACH);
  assert.deepEqual(required(picoRecs[0]).options, ['discrete-leads']);
  assert.equal(required(picoRecs[0]).evaluation.status, 'compatible');

  // 2. manual-encoder: explicit MANUAL_ENCODER_UNVERIFIED review notes rather than UNKNOWN_ENCODER_SPEC.
  for (const opt of [
    'discrete-leads',
    'brook-fighting-board-cable',
    'fa-usa-wire-bundle',
  ] as const) {
    const manualEv = evaluateHarnessCombination('manual-encoder', jpReqs, [opt]);
    assert.equal(
      manualEv.issues.some((i) => i.code === 'UNKNOWN_ENCODER_SPEC'),
      false,
    );
    assert.ok(
      manualEv.issues.some(
        (i) => i.code === 'MANUAL_ENCODER_UNVERIFIED' && i.severity === 'unknown',
      ),
    );
  }
  const manualDiscrete = evaluateHarnessCombination('manual-encoder', jpReqs, ['discrete-leads']);
  assert.equal(manualDiscrete.status, 'review-required');

  // 3. Explicit 5-pin board header (via encoderHas5PinLeverHeader) + fa-187-to-5pin-lever-adapter exercises board5PinLeft,
  // while non-encoder kit rac-sanwa-diy-kit is held as UNKNOWN_ENCODER_SPEC instead of inferring board headers.
  const single187Lever = derivePanelTerminalRequirements(
    makeDesign([makePart('stick', 'stick', 'IL Eurojoystick 2', 'il-eurojoystick-2-d44x-187')]),
  );
  const kitRejected = evaluateHarnessCombination('rac-sanwa-diy-kit', single187Lever, [
    'fa-187-to-5pin-lever-adapter',
  ]);
  assert.equal(kitRejected.status, 'incompatible');
  assert.ok(
    kitRejected.issues.some((i) => i.code === 'UNKNOWN_ENCODER_SPEC' && i.severity === 'unknown'),
  );
  assert.equal(required(kitRejected.adapterChecks[0]).sourceEndMatched, false);

  const board5PinAdapter = evaluateHarnessCombination(
    'manual-encoder',
    single187Lever,
    ['fa-187-to-5pin-lever-adapter'],
    { encoderHas5PinLeverHeader: true, groundReachVerified: true },
  );
  assert.equal(board5PinAdapter.status, 'review-required');
  assert.deepEqual(board5PinAdapter.coveredPartIds, ['stick']);
  assert.deepEqual(board5PinAdapter.uncoveredPartIds, []);
  assert.equal(required(board5PinAdapter.adapterChecks[0]).sourceEndMatched, true);
  assert.equal(required(board5PinAdapter.adapterChecks[0]).targetEndMatched, true);
  assert.equal(board5PinAdapter.returnCheck.needed, 4);
  assert.equal(board5PinAdapter.returnCheck.available, 4);
  assert.deepEqual(board5PinAdapter.returnCheck.availableByTerminal, {
    '.187-quick-disconnect': 4,
  });
  const adapterLine = required(
    harnessBudgetItems(board5PinAdapter).find(
      (l) => l.key === 'adapter:fa-187-to-5pin-lever-adapter',
    ),
  );
  assert.equal(adapterLine.coveredLeadCount, 8);

  // 4. fa-usa-wire-bundle checks has4PinAuxHeader === 'unknown' when panel needs L3/R3/TP aux channels.
  const usWith4PinAux = derivePanelTerminalRequirements(
    buildAmericanSixButtonDesign({ includeFourPinAux: true }),
  );
  const unknown4PinCheck = evaluateHarnessCombination(
    'custom-screw-encoder',
    usWith4PinAux,
    ['fa-usa-wire-bundle', 'discrete-leads'],
    { screwTerminalsVerified: true, groundChainLengthIn: 24, groundReachVerified: true },
  );
  assert.equal(unknown4PinCheck.status, 'review-required');
  assert.ok(
    unknown4PinCheck.issues.some(
      (i) =>
        i.severity === 'unknown' &&
        i.optionId === 'fa-usa-wire-bundle' &&
        /4-pin JST PH aux header/i.test(i.message),
    ),
  );

  const manual4PinCheck = evaluateHarnessCombination(
    'manual-encoder',
    usWith4PinAux,
    ['fa-usa-wire-bundle', 'discrete-leads'],
    { screwTerminalsVerified: true, groundChainLengthIn: 24, groundReachVerified: true },
  );
  assert.equal(manual4PinCheck.status, 'review-required');
  assert.ok(
    manual4PinCheck.issues.some(
      (i) =>
        i.code === 'MANUAL_ENCODER_UNVERIFIED' &&
        i.optionId === 'fa-usa-wire-bundle' &&
        /4-pin JST PH aux header/i.test(i.message),
    ),
  );
});

void test('Medium #10: recommends hybrid brook-fighting-board-cable + discrete-leads for mixed .110" + .187" panels', () => {
  // Hybrid panel: 5-pin Sanwa JLF + 10x .110" buttons + 2x .187" Start/Coin.
  const hybridParts: Component[] = [
    makePart('stick', 'stick', 'Sanwa JLF', 'sanwa-jlf-tp-8yt-5pin'),
  ];
  for (let i = 1; i <= 10; i++) {
    hybridParts.push(makePart('button', `b${i}`, `Action ${i}`, 'sanwa-obsf-30-110'));
  }
  hybridParts.push(
    makePart('auxiliary', 'start', 'Start', 'il-psl-l-d44x-187'),
    makePart('auxiliary', 'coin', 'Coin', 'il-psl-l-d44x-187'),
  );
  const hybridReqs = derivePanelTerminalRequirements(makeDesign(hybridParts));
  const recs = recommendHarnesses('brook-gen5-full', hybridReqs, VERIFIED_REACH);

  const brookHybrid = recs.find(
    (r) =>
      r.options.length === 2 &&
      r.options[0] === 'brook-fighting-board-cable' &&
      r.options[1] === 'discrete-leads',
  );
  assert.ok(brookHybrid);
  assert.equal(brookHybrid.evaluation.status, 'compatible');
  assert.deepEqual(brookHybrid.evaluation.uncoveredPartIds, []);
  assert.deepEqual(required(recs[0]).options, ['brook-fighting-board-cable', 'discrete-leads']);

  const budget = harnessBudgetItems(brookHybrid.evaluation);
  assert.equal(
    budget.find((l) => l.key === 'discrete:.110-quick-disconnect')?.quantity,
    4, // 2 overflow .110" action buttons x 2 leads
  );
  assert.equal(
    budget.find((l) => l.key === 'discrete:.187-quick-disconnect')?.quantity,
    4, // 2 .187" Start/Coin buttons x 2 leads
  );

  // Hybrid .187" lever + 8x .110" action buttons + 2x .187" Start/Coin -> recommends Brook + lever adapter + discrete.
  const leverHybridParts: Component[] = [
    makePart('stick', 'stick', 'IL Eurojoystick 2', 'il-eurojoystick-2-d44x-187'),
  ];
  for (let i = 1; i <= 8; i++) {
    leverHybridParts.push(makePart('button', `b${i}`, `Action ${i}`, 'sanwa-obsf-30-110'));
  }
  leverHybridParts.push(
    makePart('auxiliary', 'start', 'Start', 'il-psl-l-d44x-187'),
    makePart('auxiliary', 'coin', 'Coin', 'il-psl-l-d44x-187'),
  );
  const leverHybridRecs = recommendHarnesses(
    'brook-gen5-full',
    derivePanelTerminalRequirements(makeDesign(leverHybridParts)),
    VERIFIED_REACH,
  );
  assert.deepEqual(required(leverHybridRecs[0]).options, [
    'brook-fighting-board-cable',
    'fa-187-to-5pin-lever-adapter',
    'discrete-leads',
  ]);
  assert.equal(required(leverHybridRecs[0]).evaluation.status, 'compatible-with-adapter');
  assert.deepEqual(required(leverHybridRecs[0]).evaluation.uncoveredPartIds, []);
});

void test('Low #13: separates returnCheck.available by terminal width without mixing incompatible .187" and .110" taps', () => {
  // 0x .187" + 6x .110" aux buttons on FA-USA-WIRE-BUNDLE: only 4 matching .110" returns exist (not 34!).
  const six110Aux = derivePanelTerminalRequirements(
    makeDesign([
      makePart('auxiliary', 'start', 'Start', 'sanwa-obsf-24-110'),
      makePart('auxiliary', 'select', 'Select', 'sanwa-obsf-24-110'),
      makePart('auxiliary', 'home', 'Home', 'sanwa-obsf-24-110'),
      makePart('auxiliary', 'l3', 'L3', 'sanwa-obsf-24-110'),
      makePart('auxiliary', 'r3', 'R3', 'sanwa-obsf-24-110'),
      makePart('auxiliary', 'tp', 'Touchpad', 'sanwa-obsf-24-110'),
    ]),
  );
  const usaOn110 = evaluateHarnessCombination('brook-gen5-full', six110Aux, ['fa-usa-wire-bundle']);
  assert.equal(usaOn110.status, 'incompatible');
  assert.equal(usaOn110.returnCheck.needed, 6);
  assert.equal(usaOn110.returnCheck.available, 4);
  assert.deepEqual(usaOn110.returnCheck.availableByTerminal, {
    '.187-quick-disconnect': 30,
    '.110-quick-disconnect': 4,
  });
  assert.equal(usaOn110.returnCheck.reachStatus, 'insufficient');

  // .250" panel on Brook Fighting Board Cable has 0 matching .250" returns (not 15!).
  const single250 = derivePanelTerminalRequirements(
    makeDesign([makePart('button', 'b1', 'Cherry .250', 'cherry-d44x-250')]),
  );
  const brookOn250 = evaluateHarnessCombination('brook-gen5-full', single250, [
    'brook-fighting-board-cable',
  ]);
  assert.equal(brookOn250.returnCheck.needed, 1);
  assert.equal(brookOn250.returnCheck.available, 0);
  assert.deepEqual(brookOn250.returnCheck.availableByTerminal, {
    '.110-quick-disconnect': 14,
    '5-pin-jst-ph': 1,
  });
});

void test('PR #803 #12: mechanical hardwareProfileId (il-a0213) and bare part IDs stay electrically unknown unless an explicit variant or exact offer is selected', () => {
  const design = makeDesign([
    makePart('button', 'il-convex-prof', 'IL A0213 Profile', undefined, {
      hardwareProfileId: 'il-a0213',
    }),
    makePart('button', 'sanwa-prof', 'Sanwa Profile Only', undefined, {
      hardwareProfileId: 'sanwa-obsf-30',
    }),
    makePart('button', 'bare-part-id', 'Bare Part Ref', 'il-psl-lcv'),
    makePart('button', 'opt-offer', 'Option-Dependent Offer', 'fa-suzohapp-concave-p1-white'),
    makePart('button', 'exact-offer', 'Exact Offer', 'fa-il-psl-l-blue-d44x-187'),
  ]);

  const reqs = derivePanelTerminalRequirements(design);
  const byId = new Map(reqs.map((r) => [r.partId, r]));

  for (const unknownId of ['il-convex-prof', 'sanwa-prof', 'bare-part-id', 'opt-offer'] as const) {
    const req = required(byId.get(unknownId));
    assert.equal(req.variantId, null);
    assert.equal(req.terminalType, 'unknown');
    assert.equal(req.switchIncluded, 'unknown');
    assert.ok(req.unknowns.length > 0);
  }

  // Exact offer resolves deterministically to its exact switch variant.
  const exactOffer = required(byId.get('exact-offer'));
  assert.equal(exactOffer.variantId, 'il-psl-l-d44x-187');
  assert.equal(exactOffer.terminalType, '.187-quick-disconnect');
  assert.equal(exactOffer.switchIncluded, 'included');

  // Evaluating a panel with mechanical-only il-a0213 holds as review-required (never compatible).
  const ilProfileOnlyReqs = derivePanelTerminalRequirements(
    makeDesign([
      makePart('button', 'b1', 'IL Convex', undefined, { hardwareProfileId: 'il-a0213' }),
    ]),
  );
  const held = evaluateHarnessCombination(
    'brook-gen5-full',
    ilProfileOnlyReqs,
    ['fa-usa-wire-bundle'],
    VERIFIED_REACH,
  );
  assert.equal(held.status, 'review-required');
  assert.deepEqual(held.uncoveredPartIds, ['b1']);
  assert.ok(
    held.issues.some((i) => i.code === 'UNKNOWN_SWITCH_TERMINAL' && i.severity === 'unknown'),
  );

  // Explicit partVariantOverrides resolves il-a0213 cleanly to the user's chosen switch variant.
  const overriddenReqs = derivePanelTerminalRequirements(
    makeDesign([
      makePart('button', 'b1', 'IL Convex', undefined, { hardwareProfileId: 'il-a0213' }),
    ]),
    { partVariantOverrides: { b1: 'il-psl-lcv-d44x-187' } },
  );
  assert.equal(required(overriddenReqs[0]).variantId, 'il-psl-lcv-d44x-187');
  assert.equal(required(overriddenReqs[0]).terminalType, '.187-quick-disconnect');
});

void test('PR #803 #13: brook-gen5x-full and brook-gen5w-full propagate UNVERIFIED_ENCODER_PINOUT into review-required (never compatible or compatible-with-adapter)', () => {
  const jpReqs = derivePanelTerminalRequirements(buildJapaneseDesign({ actionCount: 6 }));
  const hybridReqs = derivePanelTerminalRequirements(
    makeDesign([
      makePart('stick', 'stick', 'IL Lever', 'il-eurojoystick-2-d44x-187'),
      makePart('button', 'b1', 'Sanwa 1', 'sanwa-obsf-30-110'),
    ]),
  );

  for (const boardId of ['brook-gen5x-full', 'brook-gen5w-full'] as const) {
    const cableEv = evaluateHarnessCombination(
      boardId,
      jpReqs,
      ['brook-fighting-board-cable'],
      VERIFIED_REACH,
    );
    assert.equal(cableEv.status, 'review-required');
    assert.deepEqual(cableEv.uncoveredPartIds, []);
    assert.ok(
      cableEv.issues.some(
        (i) => i.code === 'UNVERIFIED_ENCODER_PINOUT' && i.severity === 'unknown',
      ),
    );

    const adapterEv = evaluateHarnessCombination(
      boardId,
      hybridReqs,
      ['brook-fighting-board-cable', 'fa-187-to-5pin-lever-adapter'],
      VERIFIED_REACH,
    );
    assert.equal(adapterEv.status, 'review-required');
    assert.deepEqual(adapterEv.uncoveredPartIds, []);
    assert.ok(
      adapterEv.issues.some(
        (i) => i.code === 'UNVERIFIED_ENCODER_PINOUT' && i.severity === 'unknown',
      ),
    );
  }

  // Verified layout drawing on brook-gen5-full does not emit UNVERIFIED_ENCODER_PINOUT.
  const gen5Ev = evaluateHarnessCombination(
    'brook-gen5-full',
    jpReqs,
    ['brook-fighting-board-cable'],
    VERIFIED_REACH,
  );
  assert.equal(gen5Ev.status, 'compatible');
  assert.equal(
    gen5Ev.issues.some((i) => i.code === 'UNVERIFIED_ENCODER_PINOUT'),
    false,
  );
});

void test('PR #803 #14: restricts catalog encoder inference to category === encoder and keeps kit/control variants unresolved', () => {
  const single187Lever = derivePanelTerminalRequirements(
    makeDesign([makePart('stick', 'stick', 'IL Lever', 'il-eurojoystick-2-d44x-187')]),
  );
  const jpReqs = derivePanelTerminalRequirements(buildJapaneseDesign({ actionCount: 6 }));

  // Kit variant rac-sanwa-diy-kit (category: 'kit') and lever variant sanwa-jlf-tp-8yt-5pin (category: 'lever')
  // must NEVER be treated as encoders with a 5-pin board header.
  for (const nonEncoderId of ['rac-sanwa-diy-kit', 'sanwa-jlf-tp-8yt-5pin'] as const) {
    const adapterOnly = evaluateHarnessCombination(
      nonEncoderId,
      single187Lever,
      ['fa-187-to-5pin-lever-adapter'],
      VERIFIED_REACH,
    );
    assert.equal(adapterOnly.status, 'incompatible');
    assert.ok(
      adapterOnly.issues.some((i) => i.code === 'UNKNOWN_ENCODER_SPEC' && i.severity === 'unknown'),
    );
    assert.ok(
      adapterOnly.issues.some(
        (i) => i.code === 'ADAPTER_SOURCE_UNMATCHED' && i.severity === 'blocker',
      ),
    );
    assert.equal(required(adapterOnly.adapterChecks[0]).sourceEndMatched, false);

    const discreteEv = evaluateHarnessCombination(
      nonEncoderId,
      jpReqs,
      ['discrete-leads'],
      VERIFIED_REACH,
    );
    assert.equal(discreteEv.status, 'review-required');
    assert.ok(
      discreteEv.issues.some((i) => i.code === 'UNKNOWN_ENCODER_SPEC' && i.severity === 'unknown'),
    );
  }

  // Two .187" levers against a single board 5-pin header cover only the first lever and flag the second.
  const twoLevers = derivePanelTerminalRequirements(
    makeDesign([
      makePart('stick', 'stick1', 'Lever 1', 'il-eurojoystick-2-d44x-187'),
      makePart('stick', 'stick2', 'Lever 2', 'il-eurojoystick-2-d44x-187'),
    ]),
  );
  const twoLeverEv = evaluateHarnessCombination(
    'manual-encoder',
    twoLevers,
    ['fa-187-to-5pin-lever-adapter'],
    { encoderHas5PinLeverHeader: true, groundReachVerified: true },
  );
  assert.equal(twoLeverEv.status, 'incompatible');
  assert.deepEqual(twoLeverEv.coveredPartIds, ['stick1']);
  assert.deepEqual(twoLeverEv.uncoveredPartIds, ['stick2']);
  assert.ok(
    twoLeverEv.issues.some(
      (i) => i.code === 'INSUFFICIENT_SIGNAL_LEADS' && i.severity === 'blocker',
    ),
  );
});

void test('PR #803 #15: enforces documented encoder signal input limits on discrete-leads and hybrid builds', () => {
  const twentyFourButtons: Component[] = [];
  for (let i = 1; i <= 24; i++) {
    twentyFourButtons.push(makePart('button', `b${i}`, `Button ${i}`, 'sanwa-obsf-30-110'));
  }
  const twentyFourReqs = derivePanelTerminalRequirements(makeDesign(twentyFourButtons));

  // 24 action buttons on 19-input brook-gen5-full must block overflow buttons b20..b24.
  const gen5Discrete = evaluateHarnessCombination(
    'brook-gen5-full',
    twentyFourReqs,
    ['discrete-leads'],
    VERIFIED_REACH,
  );
  assert.equal(gen5Discrete.status, 'incompatible');
  assert.equal(gen5Discrete.coveredPartIds.length, 19);
  assert.deepEqual(gen5Discrete.uncoveredPartIds, ['b20', 'b21', 'b22', 'b23', 'b24']);
  const gen5Overflow = gen5Discrete.issues.find(
    (i) => i.code === 'EXCEEDS_ENCODER_INPUTS' && i.severity === 'blocker',
  );
  assert.ok(gen5Overflow);
  assert.deepEqual(gen5Overflow.affectedPartIds, ['b20', 'b21', 'b22', 'b23', 'b24']);
  // Budget counts only the 19 covered buttons (38 leads), never the 5 uncovered overflow controls.
  const discreteLine = required(
    harnessBudgetItems(gen5Discrete).find((l) => l.key === 'discrete:.110-quick-disconnect'),
  );
  assert.equal(discreteLine.quantity, 38);

  // recommendHarnesses never reports any compatible option for 24 buttons on one 19-input Gen-5.
  const gen5Recs = recommendHarnesses('brook-gen5-full', twentyFourReqs, VERIFIED_REACH);
  assert.ok(gen5Recs.every((r) => r.evaluation.status === 'incompatible'));

  // 24 buttons fit within Pico R3's 26 GPIO inputs; 28 buttons overflow by 2.
  const pico24 = evaluateHarnessCombination(
    'gp2040-pico-r3',
    twentyFourReqs,
    ['discrete-leads'],
    VERIFIED_REACH,
  );
  assert.equal(pico24.status, 'compatible');
  assert.deepEqual(pico24.uncoveredPartIds, []);

  const twentyEightButtons = [
    ...twentyFourButtons,
    makePart('button', 'b25', 'Button 25', 'sanwa-obsf-30-110'),
    makePart('button', 'b26', 'Button 26', 'sanwa-obsf-30-110'),
    makePart('button', 'b27', 'Button 27', 'sanwa-obsf-30-110'),
    makePart('button', 'b28', 'Button 28', 'sanwa-obsf-30-110'),
  ];
  const pico28 = evaluateHarnessCombination(
    'gp2040-pico-r3',
    derivePanelTerminalRequirements(makeDesign(twentyEightButtons)),
    ['discrete-leads'],
    VERIFIED_REACH,
  );
  assert.equal(pico28.status, 'incompatible');
  assert.equal(pico28.coveredPartIds.length, 26);
  assert.deepEqual(pico28.uncoveredPartIds, ['b27', 'b28']);
  assert.ok(
    pico28.issues.some((i) => i.code === 'EXCEEDS_ENCODER_INPUTS' && i.severity === 'blocker'),
  );

  // Hybrid harness + discrete overflow: 1 lever (4 signals) + 16 action buttons (16 signals) = 20 > 19 on Gen-5.
  const hybridOverflowParts: Component[] = [
    makePart('stick', 'stick', 'Sanwa JLF', 'sanwa-jlf-tp-8yt-5pin'),
  ];
  for (let i = 1; i <= 16; i++) {
    hybridOverflowParts.push(makePart('button', `b${i}`, `Button ${i}`, 'sanwa-obsf-30-110'));
  }
  const hybridOverflow = evaluateHarnessCombination(
    'brook-gen5-full',
    derivePanelTerminalRequirements(makeDesign(hybridOverflowParts)),
    ['brook-fighting-board-cable', 'discrete-leads'],
    VERIFIED_REACH,
  );
  assert.equal(hybridOverflow.status, 'incompatible');
  assert.deepEqual(hybridOverflow.uncoveredPartIds, ['b16']);
  assert.ok(
    hybridOverflow.issues.some(
      (i) =>
        i.code === 'EXCEEDS_ENCODER_INPUTS' &&
        i.severity === 'blocker' &&
        i.affectedPartIds.includes('b16'),
    ),
  );

  // Unverified encoder input count (manual-encoder / mini) emits UNVERIFIED_ENCODER_INPUT_CAPACITY hold.
  const miniDiscrete = evaluateHarnessCombination(
    'brook-gen5-mini',
    twentyFourReqs.slice(0, 6),
    ['discrete-leads'],
    VERIFIED_REACH,
  );
  assert.equal(miniDiscrete.status, 'review-required');
  assert.ok(
    miniDiscrete.issues.some(
      (i) => i.code === 'UNVERIFIED_ENCODER_INPUT_CAPACITY' && i.severity === 'unknown',
    ),
  );
});

void test('PR #803 #16 & #17: treats undefined and null groundChainLengthIn identically and refuses to verify reach from panel width alone', () => {
  const usReqs = derivePanelTerminalRequirements(buildAmericanSixButtonDesign());

  const undefEv = evaluateHarnessCombination('brook-gen5-full', usReqs, ['fa-usa-wire-bundle'], {
    panelWidthIn: 14,
  });
  const nullEv = evaluateHarnessCombination('brook-gen5-full', usReqs, ['fa-usa-wire-bundle'], {
    panelWidthIn: 14,
    groundChainLengthIn: null,
  });
  assert.equal(undefEv.status, 'review-required');
  assert.equal(nullEv.status, 'review-required');
  assert.equal(undefEv.returnCheck.reachStatus, 'unmeasured-length');
  assert.equal(nullEv.returnCheck.reachStatus, 'unmeasured-length');
  assert.deepEqual(undefEv.issues, nullEv.issues);
  assert.deepEqual(undefEv.unresolvedItems, nullEv.unresolvedItems);

  // Deep panel with total groundChainLengthIn > panelWidthIn still stays unmeasured-length without explicit route confirmation.
  const deepUnverified = evaluateHarnessCombination(
    'brook-gen5-full',
    usReqs,
    ['fa-usa-wire-bundle'],
    { panelWidthIn: 14, panelDepthIn: 24, groundChainLengthIn: 20 },
  );
  assert.equal(deepUnverified.status, 'review-required');
  assert.equal(deepUnverified.returnCheck.reachStatus, 'unmeasured-length');
  assert.ok(
    deepUnverified.issues.some(
      (i) =>
        i.code === 'UNKNOWN_HARNESS_LENGTH' &&
        i.severity === 'unknown' &&
        /per-tap spacing|control positions and panel depth/i.test(i.message),
    ),
  );

  // Measured route span exceeding chain length blocks with INSUFFICIENT_GROUND_REACH even if groundReachVerified is true.
  const deepInsufficient = evaluateHarnessCombination(
    'brook-gen5-full',
    usReqs,
    ['fa-usa-wire-bundle'],
    {
      panelWidthIn: 14,
      panelDepthIn: 24,
      groundChainLengthIn: 20,
      requiredGroundSpanIn: 28,
      groundReachVerified: true,
    },
  );
  assert.equal(deepInsufficient.status, 'incompatible');
  assert.equal(deepInsufficient.returnCheck.reachStatus, 'insufficient');
  assert.ok(
    deepInsufficient.issues.some(
      (i) => i.code === 'INSUFFICIENT_GROUND_REACH' && i.severity === 'blocker',
    ),
  );

  // Adequate measured chain + measured route span + explicit confirmation verifies cleanly.
  const deepVerified = evaluateHarnessCombination(
    'brook-gen5-full',
    usReqs,
    ['fa-usa-wire-bundle'],
    {
      panelWidthIn: 14,
      panelDepthIn: 24,
      groundChainLengthIn: 30,
      requiredGroundSpanIn: 28,
      groundReachVerified: true,
    },
  );
  assert.equal(deepVerified.status, 'compatible');
  assert.equal(deepVerified.returnCheck.reachStatus, 'verified');
});

void test('PR #803 #22: derives Neutrik NAUSB-W internal USB cable connector from selected encoder (USB Micro-B for Pico, USB-B for full Brook, unresolved for unknown/Mini)', () => {
  const jpReqs = derivePanelTerminalRequirements(buildJapaneseDesign({ actionCount: 6 }));

  // 1. Pico R3 + Neutrik NAUSB-W -> USB-A to USB Micro-B (never USB-B!).
  const picoUsb = evaluateHarnessCombination(
    'gp2040-pico-r3',
    jpReqs,
    ['discrete-leads', 'neutrik-nausb-w-ab'],
    VERIFIED_REACH,
  );
  assert.equal(picoUsb.status, 'review-required');
  const picoInternalIssue = picoUsb.issues.find(
    (i) => i.code === 'MISSING_PLUG_HALF' && /internal/i.test(i.message),
  );
  assert.ok(picoInternalIssue);
  assert.ok(
    picoInternalIssue.message.includes(
      'Internal USB-A to USB Micro-B cable (Neutrik NAUSB-W to Pico R3)',
    ),
  );
  assert.equal(/USB-B\b/.test(picoInternalIssue.message), false);

  const picoInternalBudget = required(
    harnessBudgetItems(picoUsb).find((l) => l.key === 'usb:internal-cable:usb-micro-b'),
  );
  assert.equal(
    picoInternalBudget.label,
    'Internal USB-A to USB Micro-B cable (Neutrik NAUSB-W to Pico R3)',
  );

  // 2. Full-size Brook Gen-5 + Neutrik NAUSB-W -> USB-A to USB-B.
  const brookUsb = evaluateHarnessCombination(
    'brook-gen5-full',
    jpReqs,
    ['brook-fighting-board-cable', 'neutrik-nausb-w-ab'],
    VERIFIED_REACH,
  );
  const brookInternalBudget = required(
    harnessBudgetItems(brookUsb).find((l) => l.key === 'usb:internal-cable:usb-b'),
  );
  assert.equal(
    brookInternalBudget.label,
    'Internal USB-A to USB-B cable (Neutrik NAUSB-W to encoder)',
  );

  // 3. Unverified board-side USB connector (brook-gen5-mini / manual-encoder) keeps breakout USB port unresolved.
  for (const unverifiedEnc of ['brook-gen5-mini', 'manual-encoder'] as const) {
    const unknownUsb = evaluateHarnessCombination(
      unverifiedEnc,
      jpReqs,
      ['discrete-leads', 'neutrik-nausb-w-ab'],
      VERIFIED_REACH,
    );
    assert.equal(unknownUsb.status, 'review-required');
    assert.ok(
      unknownUsb.issues.some(
        (i) =>
          i.code === 'UNVERIFIED_ENCODER_USB_PORT' &&
          i.severity === 'unknown' &&
          i.optionId === 'neutrik-nausb-w-ab',
      ),
    );
    const unknownBudget = required(
      harnessBudgetItems(unknownUsb).find((l) => l.key === 'usb:internal-cable:unknown'),
    );
    assert.equal(
      unknownBudget.label,
      'Internal USB cable (board-side USB connector unverified — confirm breakout/encoder port)',
    );
  }
});

void test('derivePanelTerminalRequirements ignores Object.prototype keys in partVariantOverrides without crashing', () => {
  const design = makeDesign([
    makePart('button', 'toString', 'Proto Button 1', 'sanwa-obsf-30-110'),
    makePart('button', 'constructor', 'Proto Button 2', 'il-psl-l-d44x-187'),
  ]);
  const reqs = derivePanelTerminalRequirements(design, { partVariantOverrides: {} });
  assert.equal(reqs.length, 2);
  assert.equal(
    required(reqs.find((r) => r.partId === 'toString')).terminalType,
    '.110-quick-disconnect',
  );
  assert.equal(
    required(reqs.find((r) => r.partId === 'constructor')).terminalType,
    '.187-quick-disconnect',
  );
});
