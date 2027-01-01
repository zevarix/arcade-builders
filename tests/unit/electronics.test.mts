import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { newDevice, newLead } from '../../.build/editor/editor/electronics-model.mjs';
import { withElectronics } from '../../.build/editor/editor/electronics-project.mjs';
import { electronicsGuide, branches } from '../../.build/editor/editor/electronics-guide.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { lockingCasters } from '../../.build/editor/editor/caster-set.mjs';

void test('Export a revision-bound electronics guide with escaped notes, measured lengths and a visible open path', async () => {
  const supply = {
    ...newDevice('supply'),
    label: '12 V <source>',
    source: '</td><script>ignore()</script>',
    outputV: 12,
    limitA: 2,
    evidence: 'published' as const,
    x: 2,
    y: 4,
    z: 6,
  };
  const device = {
    ...newDevice('strip'),
    label: 'Top lights',
    quantity: 2,
    length: 12,
    amps: 0.4,
    inputV: 12,
    evidence: 'measured' as const,
    source: 'Bench notes',
    x: 5,
    y: 8,
    z: 6,
  };
  const lead = {
    ...newLead('power', supply.id, device.id),
    points: [{ x: 5, y: 4, z: 6, label: 'Corner & tie' }],
    cut: 8,
    slack: 2,
    connector: 'Removable pair',
  };
  const open = newLead('lighting', '', device.id);
  const plan = { devices: [supply, device], leads: [lead, open] };
  const c = withElectronics(await newCabinet(true), plan);
  const { doc, digest } = await cabinetSnapshot(lockingCasters(c).next);
  assert.equal(doc.schemaVersion, 9);
  assert.deepEqual(doc.electronics, plan);
  const html = electronicsGuide(doc, 'in', digest);
  for (const term of [
    digest,
    'Open end',
    'Corner &amp; tie',
    '0.8 A',
    'Route 7 in',
    'Estimated 9 in',
    'Cut 8 in',
    'Difference -1 in',
    '&lt;script&gt;',
    'Removable pair',
    '<svg',
  ])
    assert.ok(html.includes(term), term);
  assert.doesNotMatch(html, /<script|<source>/i);
  assert.match(electronicsGuide(doc, 'mm', digest), /Estimated 228.6 mm/);
});
void test('Branch drawing includes every path once under shared loads, an open branch and a feedback loop', () => {
  const a = newDevice('supply'),
    b = newDevice('fan'),
    d = newDevice('filter');
  const plan = {
    devices: [a, b, d],
    leads: [
      newLead('power', a.id, b.id),
      newLead('air', b.id, d.id),
      newLead('air', d.id, b.id),
      newLead('signal', '', b.id),
      newLead('power', a.id, ''),
    ],
  };
  for (const kind of ['', 'power', 'air', 'signal']) {
    const got = branches(plan, kind).flatMap((r) => (r.lead ? [r.lead.id] : []));
    assert.deepEqual(
      got.sort(),
      plan.leads
        .filter((l) => !kind || l.kind === kind)
        .map((l) => l.id)
        .sort(),
    );
  }
});
