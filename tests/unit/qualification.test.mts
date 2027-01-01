import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { qualificationAudit } from '../../scripts/qualification-audit.mts';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { newWorkshop, workshopDigest } from '../../.build/editor/editor/ready-record.mjs';
import { recordTrial } from '../../.build/editor/editor/qualification-record.mjs';
import { shopDocuments } from '../../.build/editor/editor/ready-packet.mjs';
import { required } from '../tooling-helpers.mts';

void test('The published 51-preset study replays placements, purchases and remaining checks', async () => {
  const doc = await readFile(
    new URL('../../docs/BUILD-QUALIFICATION-I.md', import.meta.url),
    'utf8',
  );
  assert.equal(await qualificationAudit(), doc.replaceAll('\r\n', '\n'));
});

void test('An out-of-date pass cannot count as confirmation in the bench report or cut list', async () => {
  const dock = required(legends.find((l) => l.id === 'dock-32'));
  const { doc, digest } = await cabinetSnapshot(await buildLegend(dock));
  const initial = newWorkshop(doc, digest);
  const old = await workshopDigest(initial);
  const w = recordTrial(initial, {
    check: 0,
    revision: old,
    outcome: 'Passed',
    date: '2025-12-28',
    observation: '<private note>',
    evidence: 'photo&1',
  });
  // An older client may retain a confirmation when revising the kerf.
  w.checks.fill(true);
  w.stock.kerf += 0.01;
  const revision = await workshopDigest(w);
  assert.notEqual(old, revision);
  const pages = await shopDocuments(doc, w, 'in', revision);
  assert.match(pages.bench(), /1 open checks/);
  assert.match(pages.bench(), /Previous revision/);
  assert.match(pages.bench(), /&lt;private note&gt;/);
  assert.match(pages.sequence(), /1 physical checks outstanding/);
  assert.doesNotMatch(pages.sequence(), /private note/);
});
