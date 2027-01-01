import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { artworkSvg } from '../../.build/editor/exports.mjs';
import { svgDocument } from '../../.build/editor/svg-model.mjs';
import { pinstripe, brushed } from '../../.build/editor/editor/panel-pattern-presets.mjs';
import {
  items,
  newTrial,
  readTrial,
  trialPage,
  trialLimit,
} from '../../.build/editor/editor/trial-model.mjs';
import { setPanelDecals, setPanelPattern } from '../../.build/editor/edit-model.mjs';
import { newDock, newSlot, pinEnclosure } from '../../.build/editor/editor/dock-model.mjs';
import { current } from '../../.build/editor/editor/enclosure-measurements.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { modularCopy } from '../../.build/editor/editor/modular-copy.mjs';
import { costItems } from '../../.build/editor/editor/cost-items.mjs';
import { emptyArtwork } from '../../.build/editor/editor/art-model.mjs';
import { newCabinet } from '../../.build/editor/editor/cabinet-model.mjs';
import { mountSource } from '../../.build/editor/editor/mount-model.mjs';

void test('Bleed extends the decorative canvas without resizing the cut drawing', () => {
  const d = defaultDesign();
  const edge = setPanelDecals(d, [
    {
      id: 'edge',
      kind: 'shape',
      shape: 'square',
      x: 0,
      y: 6,
      size: 1,
      angle: 0,
      color: '#335577',
      opacity: 1,
    },
  ]);
  assert.match(
    artworkSvg(edge, undefined, 0.25),
    /panel-decal-clip"><rect x="-0.25" y="-0.25" width="18.5"/,
  );
  assert.match(artworkSvg(edge), /panel-decal-clip"><rect width="18"/);
  for (const sample of [pinstripe, brushed]) {
    const next = setPanelPattern(d, sample());
    assert.deepEqual(next.panelPattern, sample());
    assert.equal(artworkSvg(next, undefined, 0), artworkSvg(next));
    assert.ok(
      artworkSvg(next, undefined, 0.25).includes(
        'viewBox="-0.25 -0.25 ' + (d.panel.width + 0.5) + ' ' + (d.panel.depth + 0.5) + '"',
      ),
    );
    assert.equal(
      svgDocument(next, 'drill'),
      svgDocument(setPanelPattern(next, undefined), 'drill'),
    );
    for (const pad of [Infinity, -1, NaN, 2.1])
      assert.throws(() => artworkSvg(next, undefined, pad), /Bleed/);
  }
});

void test('Record binds to one plan and separates drafts, exclusions and unresolved failures', () => {
  const p = {
    digest: '1'.repeat(64),
    kind: 'dock',
    unit: 'mm' as const,
    positions: ['Left', 'Right', '<third>'],
  };
  const draft = newTrial(p);
  assert.equal(draft.checks.length, items([]).length + 3);
  const load = () => readTrial(JSON.stringify(draft), p);
  assert.deepEqual(load(), draft);
  for (const change of [{ kind: 'enclosure' }, { digest: '0'.repeat(64) }, { unit: 'in' as const }])
    assert.throws(() => readTrial(JSON.stringify(draft), { ...p, ...change }), /matching/);
  assert.throws(() => readTrial(JSON.stringify({ ...draft, extra: 1 }), p));
  assert.throws(() => readTrial(' '.repeat(trialLimit + 1), p));
  draft.details.approval = 'Operator, dated';
  assert.throws(load, /clear approval/);
  Object.assign(draft.details, {
    operator: '<script>1</script>',
    date: '2026-02-30',
    build: 'sample',
    conditions: 'setup',
    instrument: 'caliper 0.1',
  });
  assert.throws(load, /valid date/);
  draft.details.date = '2026-02-28';
  for (const row of draft.checks)
    Object.assign(row, { result: 'Excluded', observed: 'fixture unavailable', evidence: 'log' });
  const row = draft.checks.at(-1);
  assert.ok(row);
  row.result = 'Fail';
  row.limit = 'recorded';
  assert.throws(load, /clear approval/);
  row.retest = 'requires retest';
  const html = trialPage(load());
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script\b/i);
  assert.match(html, /Fail/);
  assert.match(html, /&lt;third&gt;/);
  assert.throws(() => readTrial(JSON.stringify(draft).replace('"Fail"', '"OK"'), p));
});

void test('Mounted modular configurations carry real post and bolt counts into the budget', async () => {
  const design = defaultDesign();
  const original = await current(
    await createEnclosure(
      {
        id: 'trial',
        label: 'Trial',
        datumLabel: 'Datum',
        mountingMode: 'dockable',
        accessStrategy: 'unknown',
        body: { kind: 'unknown' },
        pose: null,
      },
      design,
    ),
  );
  const c = await newCabinet(true);
  for (const key of ['osm', 'mini', 'slim'] as const) {
    const source = await modularCopy(original, key);
    const pin = await pinEnclosure(source),
      slot = newSlot('One', pin.digest);
    const rows = costItems(
      {
        version: 1,
        design,
        artwork: emptyArtwork(),
        cabinet: {
          ...c,
          schemaVersion: 2,
          mount: await mountSource({ ...newDock(), sources: [pin], slots: [slot] }, c.shell),
        },
      },
      'combined',
    );
    const number = key === 'mini' ? 4 : 8;
    for (const [suffix, qty] of [
      ['posts', number],
      ['bolts', 2 * number],
    ])
      assert.equal(
        rows.find((r) => r.id === 'modular:controller-' + slot.id + ':' + suffix)?.quantity,
        qty,
      );
  }
});
