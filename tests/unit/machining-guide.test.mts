import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { machiningTargets } from '../../.build/editor/editor/machining-cabinet.mjs';
import {
  cabinetMachining,
  controllerMachining,
} from '../../.build/editor/editor/machining-guide.mjs';
import { cabinetSnapshot } from '../../.build/editor/editor/sheet-plan.mjs';
import { dxfExample } from '../dxf-fixture.mts';
import { required } from '../tooling-helpers.mts';

const example = (id: string) => buildLegend(required(legends.find((l) => l.id === id)));

void test('Controller report keeps plate, through slot, shared seat and blind pilot distinct in metric', async () => {
  const design = dxfExample();
  required(design.parts[0]).label = '<img src=x>';
  const original = structuredClone(design);
  const draft = await controllerMachining(
    design,
    '</title><script>',
    'mm',
    true,
    new Map([['a', 'seimitsu-ps-14-g']]),
  );
  assert.match(draft, /UNAPPLIED PREVIEW/);
  assert.match(draft, /Temporary comparison/);
  assert.match(draft, /Panel SHA-256 · [0-9a-f]{64}/);
  assert.match(draft, /&lt;img src=x&gt;/);
  assert.doesNotMatch(draft, /<script|<img|<iframe|undefined|NaN/i);
  assert.match(draft, /Blind recess Ø 50.8 mm · X 79.375 mm \/ Y 104.775 mm/);
  assert.match(draft, /Through slot 6.35 mm × 38.1 mm overall at 30°/);
  assert.match(draft, /Blind hole Ø 5.08 mm .*Depth from underside 3.175 mm/);
  assert.match(
    draft,
    /plate 50.8 mm × 38.1 mm at 35° clockwise · X 79.375 mm \/ Y 101.6 mm · Thickness 2.54 mm/,
  );
  assert.match(draft, /Opening unknown. No through bore scheduled/);
  assert.equal(draft.match(/Panel pocket 1</g)?.length, 1);
  assert.match(draft, /Uses shared pocket 1/);
  const saved = await controllerMachining(design, 'Panel', 'in');
  assert.doesNotMatch(saved, /Temporary comparison|UNAPPLIED/);
  assert.deepEqual(design, original);
});

void test('Combined schedules bind both controller revisions to the cabinet and preserve unresolved station fields', async () => {
  const { doc, digest } = await cabinetSnapshot(await example('dock-32'));
  const html = cabinetMachining(doc, 'in', digest);
  assert.ok(html.includes(digest));
  const rows = html.split('<article>').slice(1);
  assert.equal(rows.length, 2);
  for (const [i, t] of machiningTargets(doc).entries()) {
    const row = required(rows[i]);
    assert.ok(row.includes(t.label));
    assert.ok(row.includes(t.revision.slice(0, 12)));
    assert.equal(row.match(/Through opening Ø/g)?.length, 9);
    assert.doesNotMatch(row, /Blind recess Ø|UNAPPLIED|Temporary comparison/);
  }
  const layout = await example('tmnt');
  required(layout.players?.stations[0]).angle = null;
  const form = cabinetMachining(layout, 'in', '<unsafe>');
  assert.match(form, /Outside diameters are not bore sizes/);
  assert.match(form, /Unknown \/ Unknown/);
  assert.doesNotMatch(form, /<unsafe>|Through opening Ø|<svg|\d+\.\d{5,} in/);
});
