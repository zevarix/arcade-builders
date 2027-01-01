import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { examplePart } from '../../.build/editor/editor/accessory-catalog.mjs';
import { cabinetCodec, type Cabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { lockingCasters } from '../../.build/editor/editor/caster-set.mjs';
import {
  exampleAttachedStand,
  exampleFloorStand,
  type DisplayStand,
} from '../../.build/editor/editor/display-stand-model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { checkAccessibility } from '../accessibility.mts';
import { exportCabinet, inStudio } from '../legend-browser.mts';
import { required } from '../tooling-helpers.mts';
import { studioChoice } from '../workspace.mts';

async function legend(id: string): Promise<Cabinet> {
  return buildLegend(
    required(
      legends.find((l) => l.id === id),
      id,
    ),
  );
}

function measuredStand(c: Cabinet, arrangement: 'floor' | 'attached' = 'floor'): DisplayStand {
  const base = arrangement === 'floor' ? exampleFloorStand(c) : exampleAttachedStand(c);
  return {
    ...base,
    kind: arrangement === 'floor' ? 'purchased' : 'custom',
    source: 'Shop tape measurements · 2026-12',
    setback: 4.5,
    offsetX: 0,
    bracketDepth: 3.5,
    channelWidth: 2,
    channelDepth: 1.25,
    cableBend: 1.5,
    rearService: 6,
    vesaWidth: 15.75,
    vesaHeight: 15.75,
    fasteners: '4 × M8 × 25 mm steel bolts with washers',
    loadRatingKg: 50,
    standMassKg: 14,
    stabilityNote: '10 deg tilt check verified on level floor.',
    ...(base.coverDepth !== null ? { coverDepth: 4.5 } : {}),
    ...(arrangement === 'floor'
      ? { baseWidth: 40, baseDepth: 18, baseHeight: 0.75, baseFrontOffset: 3.5 }
      : {
          postWidth: 2.5,
          postDepth: 2.5,
          attachWidth: 22,
          attachHeight: 16,
          attachDepth: 4.5,
          attachBottom: 12,
          attachFasteners: '4 × 5/16-18 carriage bolts through backing plate',
        }),
  };
}

function clearPedestal(base: Cabinet, arrangement: 'floor' | 'attached' = 'floor'): Cabinet {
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
  d.plug = { width: 4, height: 2, depth: 1.25, x: -13, up: -6, behind: 2 };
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

async function importCabinet(page: Page, doc: Cabinet) {
  const json = await cabinetCodec.serialize(doc);
  await page.locator('#cab-file').setInputFiles({
    name: 'stand.json',
    mimeType: 'application/json',
    buffer: Buffer.from(json),
  });
  await page.locator('#cab-confirm').click();
  await page.locator('#cab-confirm').waitFor({ state: 'detached' });
  await page.waitForFunction(
    (expected) => document.querySelector<HTMLInputElement>('#cab-name')?.value === expected,
    doc.label,
  );
}

void test('live Equipment Review and Cabinet Review show actionable clear, blocked, unknown, rolling and attached stand findings', () =>
  inStudio('desktop', async (page) => {
    const pedestal = await legend('pedestal');
    const clearDoc = { ...clearPedestal(pedestal), label: 'Clear stand pedestal' };

    const blockedDoc = { ...clearPedestal(pedestal), label: 'Blocked stand pedestal' };
    const bDisplay = required(blockedDoc.equipment?.display);
    const bStand = required(bDisplay.stand);
    bStand.baseFrontOffset = 6.5;
    bStand.bracketDepth = 1;
    bStand.cableBend = 2.5;
    bDisplay.mass = 60;
    bDisplay.plug = { width: 4, height: 2, depth: 5, x: 0, up: 0, behind: 2 };
    if (blockedDoc.form) blockedDoc.form.backClearance = 15;

    const rollingDoc = { ...clearPedestal(pedestal), label: 'Rolling stand pedestal' };
    rollingDoc.accessories = lockingCasters(rollingDoc).added.map(
      ({ id, label, x, up, follow }) => ({
        ...examplePart(rollingDoc, 'caster'),
        id,
        label,
        x,
        up,
        ...(follow ? { follow } : {}),
        brake: 'total' as const,
        inset: 0,
      }),
    );
    required(rollingDoc.equipment?.display?.stand).baseFrontOffset = 9.5;
    if (rollingDoc.form) rollingDoc.form.backClearance = 10;

    const attachedDoc = {
      ...clearPedestal(pedestal, 'attached'),
      label: 'Attached stand pedestal',
    };

    const unknownDoc = { ...structuredClone(pedestal), label: 'Example stand pedestal' };
    required(unknownDoc.equipment?.display).stand = exampleFloorStand(unknownDoc);
    if (unknownDoc.form) unknownDoc.form.backClearance = null;

    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-blank').click();
    await page.locator('#cab-front').waitFor();

    // 1. Clear measured floor stand.
    await importCabinet(page, clearDoc);
    await page.locator('#cab-tab-cab-equipment').click();
    await page
      .locator('#cab-equipment')
      .getByRole('button', { name: 'Review', exact: true })
      .click();
    const eqTextClear = await page.locator('#cab-equipment').innerText();
    assert.match(eqTextClear, /0 conflicts · 0 possible/);
    // Expand Within entered limits and Unknowns groups.
    for (const group of await page.locator('#cab-equipment details').all())
      await group.evaluate((el) => el.setAttribute('open', ''));
    const eqAllClear = await page.locator('#cab-equipment').innerText();
    assert.match(eqAllClear, /Bracket reach \/ stand post · within entered limits/);
    assert.match(eqAllClear, /Stand floor base \/ cabinet shell · within entered limits/);
    assert.match(eqAllClear, /Plug \+ cable bend \/ rear post · within entered limits/);
    assert.match(eqAllClear, /Stand solid depth \/ rear wall · within entered limits/);
    assert.match(
      eqAllClear,
      /Stand load rating \/ display mass \(12 \/ 50 kg\) · within entered limits/,
    );
    assert.match(eqAllClear, /physical review required/);
    assert.match(eqAllClear, /Cable cover \(non-structural\)/);

    await page.locator('#cab-tab-cab-review').click();
    await page.locator('#cab-review').getByRole('button', { name: 'Support', exact: true }).click();
    const revSupportClear = await page.locator('#cab-review').innerText();
    assert.match(revSupportClear, /Display mass \/ stand load rating/);
    assert.match(revSupportClear, /Display \(12 kg\) within 50 kg rated load/);
    assert.match(revSupportClear, /Stand solid depth \/ rear wall/);
    assert.match(revSupportClear, /Display stand physical review/);
    await page.locator('#cab-review').getByRole('button', { name: 'Access', exact: true }).click();
    assert.match(
      await page.locator('#cab-review').innerText(),
      /Rear service clearance \(temporary\) \/ rear wall/,
    );
    await page
      .locator('#cab-review')
      .getByRole('button', { name: 'Transport', exact: true })
      .click();
    assert.match(await page.locator('#cab-review').innerText(), /26 kg/);
    await checkAccessibility(page, 'Clear display stand in Cabinet Review');

    // 2. Blocked stand with multiple conflicts.
    await importCabinet(page, blockedDoc);
    await page.locator('#cab-tab-cab-equipment').click();
    await page
      .locator('#cab-equipment')
      .getByRole('button', { name: 'Review', exact: true })
      .click();
    const eqBlocked = await page.locator('#cab-equipment').innerText();
    assert.match(eqBlocked, /Stand floor base \/ cabinet shell · conflict/);
    assert.match(eqBlocked, /Bracket reach \/ stand post · conflict/);
    assert.match(eqBlocked, /Plug \+ cable bend \/ rear post · conflict/);
    assert.match(
      eqBlocked,
      /Stand load rating \/ display mass · 60 kg exceeds 50 kg rated load · conflict/,
    );
    assert.match(eqBlocked, /Connector space \/ Stand post · conflict/);
    assert.match(eqBlocked, /Stand solid depth \/ rear wall · conflict/);
    await checkAccessibility(page, 'Blocked display stand in Equipment Review');

    await page.locator('#cab-tab-cab-review').click();
    await page.locator('#cab-review').getByRole('button', { name: 'Support', exact: true }).click();
    const revBlocked = await page.locator('#cab-review').innerText();
    assert.match(revBlocked, /Display \(60 kg\) exceeds 50 kg rated load/);
    assert.match(revBlocked, /Stand solid depth \/ rear wall/);
    assert.match(revBlocked, /✕ Conflict/);
    await page.locator('#cab-review').getByRole('button', { name: 'Access', exact: true }).click();
    assert.match(await page.locator('#cab-review').innerText(), /Short by/);

    // 3. Rolling pedestal (4 in locking casters) + backClearance conflict wired live into Equipment Review.
    await importCabinet(page, rollingDoc);
    await page.locator('#cab-tab-cab-equipment').click();
    await page
      .locator('#cab-equipment')
      .getByRole('button', { name: 'Review', exact: true })
      .click();
    const eqRolling = await page.locator('#cab-equipment').innerText();
    assert.match(eqRolling, /Stand floor base \/ Rear .*caster .*conflict/i);
    assert.match(eqRolling, /Stand solid depth \/ rear wall · conflict/);
    assert.match(eqRolling, /Rear service space \(temporary\) \/ rear wall · conflict/);

    // 4. Attached upright stand in live Equipment Review and Cabinet Review.
    await importCabinet(page, attachedDoc);
    await page.locator('#cab-tab-cab-equipment').click();
    await page
      .locator('#cab-equipment')
      .getByRole('button', { name: 'Review', exact: true })
      .click();
    assert.match(await page.locator('#cab-equipment').innerText(), /0 conflicts · 0 possible/);
    for (const group of await page.locator('#cab-equipment details').all())
      await group.evaluate((el) => el.setAttribute('open', ''));
    const eqAttached = await page.locator('#cab-equipment').innerText();
    assert.match(eqAttached, /Shell rear attachment \/ cabinet shell · within entered limits/);
    assert.match(eqAttached, /Shell rear attachment \/ stand post span · within entered limits/);
    assert.match(eqAttached, /Screen width overhang \/ cabinet shell · within entered limits/);
    assert.match(eqAttached, /Plug \+ cable bend \/ rear post · within entered limits/);

    await page.locator('#cab-tab-cab-review').click();
    await page.locator('#cab-review').getByRole('button', { name: 'Support', exact: true }).click();
    const revAttSupport = await page.locator('#cab-review').innerText();
    assert.match(revAttSupport, /Attached stand rear overhang \/ support footprint/);
    assert.match(revAttSupport, /Display \(12 kg\) within 50 kg rated load/);
    await page
      .locator('#cab-review')
      .getByRole('button', { name: 'Transport', exact: true })
      .click();
    assert.match(
      await page.locator('#cab-review').innerText(),
      /Attached stand \(14 kg\) travels with cabinet; dismount display \(12 kg\) separately\./,
    );
    await checkAccessibility(page, 'Attached display stand in Cabinet Review');

    // 5. Unknown / Example stand never passes physical suitability.
    await importCabinet(page, unknownDoc);
    await page.locator('#cab-tab-cab-equipment').click();
    await page
      .locator('#cab-equipment')
      .getByRole('button', { name: 'Review', exact: true })
      .click();
    for (const group of await page.locator('#cab-equipment details').all())
      await group.evaluate((el) => el.setAttribute('open', ''));
    const eqUnknown = await page.locator('#cab-equipment').innerText();
    assert.match(eqUnknown, /Example display stand/);
    assert.match(eqUnknown, /VESA mounting pattern/);
    assert.match(eqUnknown, /Physical stability verification/);

    await page.locator('#cab-tab-cab-review').click();
    await page.locator('#cab-review').getByRole('button', { name: 'Support', exact: true }).click();
    assert.match(
      await page.locator('#cab-review').innerText(),
      /Example stand dimensions cannot establish/,
    );
  }));

void test('editing one removable fight stick on an external-TV stand dock preserves the other stick and wiring', () =>
  inStudio('desktop', async (page) => {
    const dockBase = await legend('dock-32');
    const c = structuredClone(dockBase);
    c.shell = { ...c.shell, height: 36, rakeZ: 34, crownZ: 35 };
    const eq = required(c.equipment);
    const d = required(eq.display);
    d.external = true;
    d.body = { ...d.body, y: 1, z: 50, tilt: 0 };
    d.stand = measuredStand(c);
    eq.source = 'Measured dock stand · 2026-12';
    eq.gap = 0.25;
    eq.tolerance = 0.125;

    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-blank').click();
    await page.locator('#cab-front').waitFor();
    await importCabinet(page, c);

    const before = await exportCabinet(page);
    const beforeMount = required(before.mount);
    assert.equal(beforeMount.source.kind, 'arcade-builders-dock');

    // Wire BOTH removable sticks independently in Wiring Studio.
    await studioChoice(page, 'Wiring');
    await page.locator('#wire-auto').click();
    const groups = page.locator('#auto-wire-dialog[open] .aw-group[data-panel^="dock:"]');
    await groups.first().waitFor();
    assert.equal(await groups.count(), 2);
    for (const [i, g] of (await groups.all()).entries()) {
      await g.locator('.aw-board').selectOption('+pico');
      await g.locator('.aw-prefix').fill('Stick-' + (i + 1));
      await g.locator('.aw-chain').check();
    }
    await page.locator('#auto-wire-apply').click();
    await page.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();

    // Edit ONLY Player 1's extraction lift in Cabinet -> Mount.
    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-tab-cab-mount').click();
    const stationSelect = page.locator('#mount-station');
    await stationSelect.waitFor();
    await stationSelect.selectOption('0');
    await page.locator('#mount-lift').selectOption('vertical');
    await page.locator('#mount-distance').fill('10');
    await page.locator('#mount-distance').blur();

    // Export and verify Player 1 changed while Player 2's placement, source, and display stand stayed intact.
    const after = await exportCabinet(page);
    const afterMount = required(after.mount);
    assert.equal(afterMount.source.kind, 'arcade-builders-dock');
    assert.equal(afterMount.slots[0]?.lift, 'vertical');
    assert.equal(afterMount.slots[0]?.distance, 10);
    assert.deepEqual(afterMount.slots[1], beforeMount.slots[1]);
    assert.deepEqual(afterMount.source.slots[1], beforeMount.source.slots[1]);
    assert.deepEqual(after.equipment?.display?.stand, before.equipment?.display?.stand);

    // Return to Wiring and verify Player 2's independent harness (Stick-2, 42 total wires, 0 conflicts) stays intact!
    await studioChoice(page, 'Wiring');
    await page.locator('#art-status').filter({ hasText: '42 wires' }).waitFor();
    await page.selectOption('#wire-panel', { index: 2 });
    assert.equal(await page.inputValue('#wire-plug'), 'Stick-2');
    await page.locator('#wire-tab-checks').click();
    assert.doesNotMatch(await page.locator('#wire-pane-checks').innerText(), /Conflict|removed/i);
  }));

void test('mobile layout renders stand findings in Equipment Review and Cabinet Review without horizontal overflow', () =>
  inStudio('phone', async (page) => {
    const pedestal = await legend('pedestal');
    const doc = { ...clearPedestal(pedestal), label: 'Mobile stand pedestal' };
    required(doc.equipment?.display?.stand).bracketDepth = 1;

    await studioChoice(page, 'Cabinet');
    await page.locator('#cab-blank').tap();
    await page.locator('#cab-front').waitFor();
    await importCabinet(page, doc);

    await page.locator('#cab-tab-cab-equipment').tap();
    await page.locator('#cab-equipment').getByRole('button', { name: 'Review', exact: true }).tap();
    assert.match(await page.locator('#cab-equipment').innerText(), /Bracket reach \/ stand post/);
    assert.ok(
      await page.locator('#cab-pane').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'Equipment review fits narrow phone viewport',
    );
    await checkAccessibility(page, 'Phone Equipment Review stand findings');

    await page.locator('#cab-tab-cab-review').tap();
    await page.locator('#cab-review').getByRole('button', { name: 'Support', exact: true }).tap();
    assert.match(await page.locator('#cab-review').innerText(), /Display stand physical review/);
    assert.ok(
      await page.locator('#cab-pane').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'Cabinet review fits narrow phone viewport',
    );
    await checkAccessibility(page, 'Phone Cabinet Review stand findings');
  }));
