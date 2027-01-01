import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inStudio } from '../legend-browser.mts';
import { studioChoice } from '../workspace.mts';
import { checkAccessibility } from '../accessibility.mts';
import {
  cabinetCodec,
  newCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { template } from '../../.build/editor/editor/construction-model.mjs';

void test('Workshop Ready keeps both mating ends independent and reports the planned fastener stack on a phone', () =>
  inStudio('phone', async (p) => {
    const original = await newCabinet(true);
    const c: Cabinet = {
      ...original,
      schemaVersion: 11,
      rails: [
        {
          label: 'Front bearer',
          y: 6,
          z: 8,
          depth: 1,
          height: 2,
          attachment: { method: 'screws', quantity: 4, note: '' },
        },
      ],
      shell: { ...original.shell, width: 31.5 },
      construction: {
        stock: { base: 0.75, back: 0.75 },
        operations: [
          { ...template('left', 'dado'), x: 0, y: 0, length: 28 },
          { ...template('right', 'rabbet'), length: 28 },
          { ...template('left', 'screw'), x: 4, y: 6 },
          { ...template('right', 'screw'), x: 4, y: 6 },
        ],
      },
    };
    await studioChoice(p, 'Cabinet');
    await p.locator('#cab-blank').press('Enter');
    await p.locator('#cab-front').waitFor();
    await p.locator('#cab-file').setInputFiles({
      name: 'joinery.json',
      mimeType: 'application/json',
      buffer: Buffer.from(await cabinetCodec.serialize(c)),
    });
    await p.locator('#cab-confirm').press('Enter');
    await studioChoice(p, 'Millimeters');
    await p.locator('#cab-ready').press('Enter');
    await p.locator('#ready-joints').press('Enter');
    const result = p.locator('#ready-joint-result');
    await result.waitFor();
    assert.ok(await p.isDisabled('#ready-joint-1-gap'));
    for (const n of [1, 2]) {
      await p.selectOption('#ready-joint-' + n, '2');
      await p.fill('#ready-joint-' + n + '-gap', '0');
    }
    assert.match(await result.innerText(), /blank width 774.7 mm/);
    await p.fill('#ready-joint-2-gap', '0.7');
    assert.match(await result.innerText(), /blank width 774 mm/);
    await p.fill('#ready-joint-2-gap', '6.35');
    assert.match(await result.innerText(), /no engagement/);
    assert.doesNotMatch(await result.innerText(), /blank width/);
    await p.fill('#ready-joint-2-gap', '0');
    const corner = p.locator('#ready-end-result');
    await p.selectOption('#ready-owner', 'previous');
    assert.match(await corner.innerText(), /blank 692.15 mm/);
    await p.fill('#ready-corner-depth', '6.35');
    assert.match(await corner.innerText(), /Measure the end gap/);
    await p.fill('#ready-corner-gap', '0');
    assert.match(await corner.innerText(), /blank 698.5 mm/);
    await p.fill('#ready-corner-trim', '2.54');
    await p.fill('#ready-corner-allowance', '1.27');
    assert.match(await corner.innerText(), /blank 697.23 mm/);
    await p.selectOption('#ready-corner', '3');
    assert.equal(await p.inputValue('#ready-owner'), 'review');
    await p.selectOption('#ready-corner', '2');
    assert.equal(await p.inputValue('#ready-corner-allowance'), '1.27');
    const feedback = p.locator('#ready-fastener-result');
    assert.equal(await feedback.getAttribute('aria-atomic'), 'true');
    assert.equal(await feedback.getAttribute('role'), 'status');
    const icon = feedback.locator('.glyph path');
    const unknown = await icon.getAttribute('d');
    assert.match(await feedback.innerText(), /^Unknown measurements/);
    await p.fill('#ready-fastener-length', '19.05');
    await p.fill('#ready-fastener-entry', '12.7');
    await p.fill('#ready-fastener-diameter', '4.8');
    assert.match(await feedback.innerText(), /^Tip and pilot within stock/);
    assert.match(await feedback.innerText(), /Penetration 6.35 mm.*Wood beyond tip 12.7 mm/);
    await p.fill('#ready-fastener-pilot', '5');
    const short = await icon.getAttribute('d');
    assert.match(
      await feedback.innerText(),
      /^Short pilot[\s\S]*Pilot ends before tip[\s\S]*Length/,
    );
    await p.fill('#ready-fastener-length', '38.1');
    const tip = await icon.getAttribute('d');
    assert.equal(new Set([unknown, short, tip]).size, 3);
    assert.match(
      await feedback.innerText(),
      /^Projecting tip[\s\S]*Pilot 3[\s\S]*projects by 6\.35 mm[\s\S]*Length/,
    );
    await p.fill('#ready-fastener-length', '19.05');
    await p.fill('#ready-fastener-entry', '0');
    assert.match(await feedback.innerText(), /Tip reaches/);
    await p.fill('#ready-fastener-entry', '-1');
    await p.selectOption('#ready-fastener', '1');
    assert.equal(await p.inputValue('#ready-fastener'), '0');
    assert.equal(await p.inputValue('#ready-fastener-entry'), '-1');
    assert.ok(
      await p.locator('#ready-fastener-entry').evaluate((el) => el === document.activeElement),
    );
    await p.fill('#ready-fastener-entry', '0');
    await p.selectOption('#ready-fastener', '1');
    await p.selectOption('#ready-fastener', '0');
    assert.equal(await p.inputValue('#ready-fastener-entry'), '0');
    assert.ok(await p.isHidden('#ready-fastener-proof'));
    await p.selectOption('#ready-fastener', '2');
    assert.ok(await p.isVisible('#ready-fastener-proof'));
    await p.fill('#ready-fastener-proof', 'Cross rail pilot map B.');
    assert.match(await feedback.innerText(), /Cross rail pilot map B/);
    await p.fill('#ready-fastener-entry', '5');
    assert.equal(await p.inputValue('#ready-fastener-proof'), '');
    assert.match(await feedback.innerText(), /Record pilot locations/);
    await checkAccessibility(p, 'Pairing and fastener checks on a phone');
    assert.ok(
      await p.locator('#ready-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  }));
