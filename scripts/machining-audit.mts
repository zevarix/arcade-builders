// Exercise real catalog snapshots. Trial operations and profile comparisons
// below are test inputs on temporary copies, never preset machining defaults.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import { setPanelPockets } from '../.build/editor/edit-model.mjs';
import { setRecessPocket, starterFightStick, type Design } from '../.build/editor/model.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import {
  applyMachining,
  machiningTargets,
  stationSchedule,
  type MachiningTarget,
} from '../.build/editor/editor/machining-cabinet.mjs';
import { machiningPlan } from '../.build/editor/editor/machining-model.mjs';
import { cabinetSnapshot } from '../.build/editor/editor/sheet-plan.mjs';
import { newWorkshop, readWorkshop } from '../.build/editor/editor/ready-record.mjs';
import { required } from '../tests/tooling-helpers.mts';

function operation(design: Design, round: boolean) {
  const stick = required(design.parts.find((p) => p.kind === 'stick'));
  if (round)
    return setRecessPocket(design, stick.id, {
      diameter: 1.5,
      depth: 0.125,
      offset: { x: 0.0625, y: 0 },
    });
  return setPanelPockets(design, [
    {
      id: 'review',
      label: 'Review',
      x: stick.x,
      y: stick.y,
      width: 2,
      height: 2,
      radius: 0.125,
      depth: 0.25,
    },
  ]);
}

function check(t: MachiningTarget) {
  const { design } = t;
  const before = structuredClone(design);
  const plan = machiningPlan(design);
  assert.equal(plan.parts.length, 9);
  assert.equal(plan.pockets.length, 0);
  for (const [i, part] of plan.parts.entries()) {
    const actual = required(design.parts[i]);
    assert.equal(part.id, actual.id);
    assert.ok(part.opening);
    assert.equal(part.opening, actual.hole);
    assert.equal(part.thickness, design.panel.thickness);
    assert.equal(part.operations.length, 1);
    assert.ok(part.warnings.length);
    assert.equal(part.reference, 'Manual');
  }
  // An exact reference comparison may disagree with the preset. It must
  // never supply or overwrite an opening, a plate or a pocket.
  const right = t.slot === 1;
  const lever = required(design.parts.find((p) => p.kind === 'stick'));
  const button = required(design.parts.find((p) => p.kind === 'button'));
  const refs = new Map([
    [lever.id, right ? 'seimitsu-ls-32-01-ss' : 'seimitsu-ls-32-se'],
    [button.id, right ? 'seimitsu-ps-14-d' : 'seimitsu-ps-14-g'],
  ]);
  const comparison = machiningPlan(design, 'mm', refs).parts;
  assert.match(
    required(comparison.find((p) => p.id === lever.id)).reference,
    right ? /LS-32-01/ : /LS-32/,
  );
  assert.match(
    required(comparison.find((p) => p.id === button.id)).reference,
    right ? /PS-14-D/ : /PS-14-G/,
  );
  assert.deepEqual(
    comparison.map((p) => p.opening),
    plan.parts.map((p) => p.opening),
  );
  assert.deepEqual(design, before);
  assert.deepEqual(machiningPlan(design), plan);
  return design.parts.length;
}

function verifyEdit(after: MachiningTarget, before: MachiningTarget, round: boolean) {
  assert.notEqual(after.revision, before.revision);
  assert.deepEqual(after.design.panel, before.design.panel);
  const plan = machiningPlan(after.design);
  assert.deepEqual(
    plan.parts.map((p) => p.opening),
    before.design.parts.map((p) => p.hole),
  );
  const lever = required(plan.parts.find((p) => p.id === 'stick'));
  assert.equal(lever.thickness, round ? 0.625 : 0.5);
  assert.equal(lever.operations.length, 2);
  assert.equal(plan.pockets.length, round ? 0 : 1);
  assert.ok(plan.parts.filter((p) => p !== lever).every((p) => p.thickness === 0.75));
}

export async function machiningAudit(): Promise<string> {
  assert.equal(legends.length, 51);
  let stationPresets = 0,
    stations = 0,
    controls = 0,
    docks = 0,
    panels = 0,
    openings = 0,
    checks = 0;
  const rows = [
    '| Preset | Default layout | Station controls | Planned bores | Hardware pins | Separate panel test |',
    '|---|---|---:|---:|---:|---|',
  ];
  for (const l of legends) {
    const { doc, digest, json } = await cabinetSnapshot(await buildLegend(l));
    const workshop = newWorkshop(doc, digest);
    checks += workshop.checks.length;
    assert.ok(!workshop.checks.some(Boolean) && !workshop.trials?.length);
    const targets = machiningTargets(doc);
    const schedule = stationSchedule(doc);
    const positions = schedule.flatMap((s) => s.controls);
    let bores = 0;
    if (targets.length) {
      assert.equal(targets.length, 2, l.id);
      assert.equal(schedule.length, 0);
      const [left, right] = targets;
      assert.ok(left && right);
      assert.notEqual(left.id, right.id);
      assert.deepEqual(
        left.design.parts.map((p) => p.id),
        right.design.parts.map((p) => p.id),
      );
      let job = doc;
      for (const [slot, t] of targets.entries()) {
        bores += check(t);
        const other = 1 - slot;
        const prior = required(machiningTargets(job)[other]);
        const draft = operation(t.design, slot === 0);
        const next = await cabinetSnapshot(await applyMachining(job, t, draft));
        assert.notEqual(next.digest, digest);
        assert.throws(() => readWorkshop(JSON.stringify(workshop), next.doc, next.digest));
        const result = machiningTargets(next.doc);
        verifyEdit(required(result[slot]), t, slot === 0);
        assert.deepEqual(result[other], prior);
        assert.deepEqual(next.doc.shell, doc.shell);
        job = next.doc;
      }
      docks++;
      panels += targets.length;
      openings += bores;
    } else {
      assert.equal(schedule.length, l.players, l.id);
      assert.ok(positions.length);
      for (const p of positions) {
        assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), l.id);
        assert.ok(!('hole' in p) && !('recess' in p));
      }
      stationPresets++;
      stations += schedule.length;
      controls += positions.length;
    }
    assert.equal((await cabinetSnapshot(doc)).json, json);

    // Exercise a real linked panel independently of each preset's defaults.
    const linked = await cabinetSnapshot(await buildLegend(l, starterFightStick()));
    const pins = machiningTargets(linked.doc);
    assert.equal(pins.length, 1);
    const t = required(pins[0]);
    assert.equal(t.slot, null);
    check(t);
    const changed = await cabinetSnapshot(
      await applyMachining(linked.doc, t, operation(t.design, true)),
    );
    const edited = required(machiningTargets(changed.doc)[0]);
    verifyEdit(edited, t, true);
    const restored = await cabinetSnapshot(await applyMachining(changed.doc, edited, t.design));
    assert.equal(restored.json, linked.json, l.id);
    rows.push(
      [
        '',
        l.title,
        targets.length
          ? 'Two detachable panels'
          : schedule.length + ' player' + (schedule.length === 1 ? '' : 's'),
        positions.length,
        bores || 'Unknown',
        0,
        'Restored',
        '',
      ].join('|'),
    );
  }
  assert.deepEqual(
    { stationPresets, stations, controls, docks, panels, openings, checks },
    {
      stationPresets: 48,
      stations: 96,
      controls: 550,
      docks: 3,
      panels: 6,
      openings: 54,
      checks: 451,
    },
  );
  const text = [
    '# Hardware Machining I · Cabinet audit',
    '**All 51 presets were opened and round-tripped.** The default geometry and the reversible panel tests below are separate. The tests establish software behavior only. All 451 physical checks remain open.',
    '## What each preset provides',
    '- 48 presets describe 550 visible controls across 96 player stations. Their panel coordinates include each station’s rotation. A visible diameter does not establish a bore. These presets need measured openings and a controller panel before machining.',
    '- Three presets have two detachable panels each. Their six panels contain 54 planned openings and no linked hardware profiles. The manually dimensioned bores still require measurement. A zero in Hardware pins means no saved catalog match.',
    '## What the audit exercises',
    '1. For each dock, edit both sticks in succession on a temporary cabinet copy. Repeated control IDs must remain independent. Check the other slot after each application, reject the earlier workshop record and reopen the edited cabinet JSON.',
    '2. Compare a Seimitsu LS-32 SE and PS-14-G on the first panel, and an LS-32-01 SS and PS-14-D on the second. The comparison must leave all opening sizes and saved designs intact. These choices exercise variant handling and do not identify installed hardware.',
    '3. The test inputs use an offset round recess on the first panel and a rounded rectangular pocket on the second. With 0.75 in of stock, the two test depths of 0.125 and 0.25 in leave 0.625 and 0.5 in respectively. Neither value implies adequate strength, cutter access or a verified clamp path.',
    '4. In a second run, explicitly load each preset with the starter fight stick as its separate controller snapshot. Apply the round test recess, reopen the cabinet, restore the original panel and require byte-identical cabinet JSON. The example panel does not supply measurements for the preset’s station controls.',
    rows.join('\n'),
    '## Reproduce',
    'Run `npm run build:editor` and `node scripts/machining-audit.mts --check`. To regenerate this report, run `node scripts/machining-audit.mts` and review the change.',
  ].join('\n\n');
  return format(text, { parser: 'markdown', printWidth: 100 });
}

if (import.meta.main) {
  const path = new URL('../docs/HARDWARE-MACHINING-I.md', import.meta.url);
  const report = await machiningAudit();
  if (process.argv.includes('--check'))
    assert.equal(
      (await readFile(path, 'utf8')).replaceAll('\r\n', '\n'),
      report,
      'Review the cabinet machining audit.',
    );
  else await writeFile(path, report);
  console.log(
    '51 cabinet presets · 6 independent dock panels · 51 linked panel restores · 451 physical checks unverified',
  );
}
