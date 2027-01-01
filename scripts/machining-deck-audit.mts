// Exercise all 51 cabinet presets for Hardware Machining II player-deck planning,
// checks, downstream propagation, and dual-unit DXF/HTML reconciliation.
// Trial inputs run on temporary copies only and never alter preset defaults.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import { setRecessPocket } from '../.build/editor/model.mjs';
import { cabinetCodec, type Cabinet } from '../.build/editor/editor/cabinet-model.mjs';
import {
  exampleAttachedStand,
  exampleFloorStand,
} from '../.build/editor/editor/display-stand-model.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import {
  applyDeckMachining,
  applyMachining,
  deckMachiningTarget,
  machiningTargets,
} from '../.build/editor/editor/machining-cabinet.mjs';
import {
  deckMachiningConflicts,
  inspectDeckMachining,
} from '../.build/editor/editor/machining-deck-checks.mjs';
import {
  reconcileDeckFromPlan,
  reconcileDesignOperations,
  type OperationReconciliation,
} from '../.build/editor/editor/machining-deck-dxf.mjs';
import {
  deckControlKey,
  machiningFromHardware,
  type ControlMachining,
} from '../.build/editor/editor/machining-deck-model.mjs';
import {
  deckArtOpenings,
  deckAssemblyDetails,
  deckBudgetMap,
  deckWorkshopChecks,
} from '../.build/editor/editor/machining-deck-plan.mjs';
import { cabinetMachining } from '../.build/editor/editor/machining-guide.mjs';
import { cabinetSnapshot } from '../.build/editor/editor/sheet-plan.mjs';
import { assertParity254, parseDxf, type ParsedDxf } from '../tests/dxf-parse.mts';
import { required } from '../tests/tooling-helpers.mts';

const SPECIALTY_KINDS = new Set(['wheel', 'spinner', 'trackball']);

function dxfMap(rec: OperationReconciliation): Map<string, ParsedDxf> {
  const files = rec.deckPackage
    ? rec.deckPackage.dxfFiles
    : rec.designPackage
      ? rec.designPackage.files.filter((f) => f.name.endsWith('.dxf'))
      : [];
  return new Map(files.map((f) => [f.name, parseDxf(f.content)]));
}

function assertUnitRows(
  recIn: OperationReconciliation,
  recMm: OperationReconciliation,
  label: string,
) {
  assert.equal(recIn.exportedCount, recMm.exportedCount, label + ' exported count parity');
  assert.equal(recIn.withheldCount, recMm.withheldCount, label + ' withheld count parity');
  assert.deepEqual(recIn.controlIds, recMm.controlIds, label + ' control ID parity');
  assert.equal(recIn.rows.length, recMm.rows.length, label + ' row count parity');
  const inDxfs = dxfMap(recIn);
  const mmDxfs = dxfMap(recMm);
  assert.equal(inDxfs.size, mmDxfs.size, label + ' DXF file count parity');
  const inEntries = [...inDxfs.entries()];
  const mmEntries = [...mmDxfs.entries()];
  for (let i = 0; i < inEntries.length; i++) {
    const [inName, inParsed] = required(inEntries[i]);
    const [mmName, mmParsed] = required(mmEntries[i]);
    assert.equal(inName.replace('-in.dxf', ''), mmName.replace('-mm.dxf', ''), label + ' DXF name');
    assertParity254(inParsed, mmParsed, label + ' ' + inName);
  }
  for (let i = 0; i < recIn.rows.length; i++) {
    const a = required(recIn.rows[i]);
    const b = required(recMm.rows[i]);
    assert.equal(a.controlId, b.controlId, label + ' row controlId');
    assert.equal(a.operationType, b.operationType, label + ' row operationType');
    assert.equal(a.status, b.status, label + ' row status');
    assert.equal(a.handle, b.handle, label + ' row handle parity');
    assert.equal(Boolean(a.centerCad), Boolean(b.centerCad), label + ' CAD presence parity');
    if (a.centerCad && b.centerCad) {
      assert.ok(Math.abs(a.centerCad[0] * 25.4 - b.centerCad[0]) < 1e-3, label + ' CAD X scale');
      assert.ok(Math.abs(a.centerCad[1] * 25.4 - b.centerCad[1]) < 1e-3, label + ' CAD Y scale');
    }
    if (a.status === 'exported' && a.file && a.handle && b.file && b.handle) {
      const parsedIn = required(inDxfs.get(a.file), label + ' missing in DXF ' + a.file);
      const parsedMm = required(mmDxfs.get(b.file), label + ' missing mm DXF ' + b.file);
      assert.ok(parsedIn.handles.includes(a.handle), label + ' in handle ' + a.handle);
      assert.ok(parsedMm.handles.includes(b.handle), label + ' mm handle ' + b.handle);
    }
  }
}

function checkReconciledUnits(c: Cabinet, digest: string, label: string) {
  const planIn = required(inspectDeckMachining(c, 'in'), label + ' plan in');
  const planMm = required(inspectDeckMachining(c, 'mm'), label + ' plan mm');
  const recIn = reconcileDeckFromPlan(c, planIn, 'in');
  const recMm = reconcileDeckFromPlan(c, planMm, 'mm');
  assertUnitRows(recIn, recMm, label);
  const htmlIn = cabinetMachining(c, 'in', digest);
  const htmlMm = cabinetMachining(c, 'mm', digest);
  for (const id of recIn.controlIds) {
    assert.ok(htmlIn.includes(id), label + ' HTML in contains ' + id);
    assert.ok(htmlMm.includes(id), label + ' HTML mm contains ' + id);
  }
  return { recIn, recMm };
}

export async function machiningDeckAudit(): Promise<string> {
  assert.equal(legends.length, 51);
  let deckPresets = 0,
    stations = 0,
    controls = 0,
    specialtyControls = 0,
    docks = 0,
    dockPanels = 0,
    dockOpenings = 0,
    trialExported = 0,
    trialHeldConflict = 0;

  const rows = [
    '| Preset | Deck mode | Stations | Controls | Default DXF | Trial edit | Round-trip |',
    '|---|---|---:|---:|---|---|---|',
  ];

  for (const l of legends) {
    const { doc, digest, json } = await cabinetSnapshot(await buildLegend(l));
    const targets = machiningTargets(doc);
    const deckTarget = deckMachiningTarget(doc);

    if (targets.length) {
      assert.equal(targets.length, 2, l.id);
      assert.equal(deckTarget, null, l.id + ' dock stays on detachable controller panels');
      assert.equal(
        (await cabinetSnapshot(await cabinetCodec.parse(json))).json,
        json,
        l.id + ' baseline JSON round-trip',
      );
      const htmlIn = cabinetMachining(doc, 'in', digest);
      const htmlMm = cabinetMachining(doc, 'mm', digest);
      assert.match(htmlIn, /DXF &amp; print operation reconciliation/);
      assert.match(htmlMm, /DXF &amp; print operation reconciliation/);
      let panelOpenings = 0;
      for (const [slot, t] of targets.entries()) {
        const recIn = reconcileDesignOperations(t.design, 'in');
        const recMm = reconcileDesignOperations(t.design, 'mm');
        assertUnitRows(recIn, recMm, l.id + ' ' + t.label);
        for (const id of recIn.controlIds) {
          assert.ok(htmlIn.includes(id), l.id + ' HTML in contains ' + id);
          assert.ok(htmlMm.includes(id), l.id + ' HTML mm contains ' + id);
        }
        panelOpenings += t.design.parts.length;

        // Per-stick trial edit verifies Dock 1 / Dock 2 isolation, JSON reopen, and recess removal
        const stick = required(t.design.parts.find((p) => p.kind === 'stick'));
        const draft = setRecessPocket(t.design, stick.id, {
          diameter: 1.5,
          depth: 0.125,
          offset: { x: 0, y: 0 },
        });
        const edited = await cabinetSnapshot(await applyMachining(doc, t, draft));
        const reopened = await cabinetSnapshot(await cabinetCodec.parse(edited.json));
        assert.equal(reopened.json, edited.json, l.id + ' slot ' + slot + ' edited JSON reopen');
        const afterTargets = machiningTargets(reopened.doc);
        const other = 1 - slot;
        const editedSlot = required(afterTargets[slot]);
        assert.notEqual(editedSlot.revision, t.revision, l.id + ' slot ' + slot);
        assert.deepEqual(afterTargets[other], targets[other], l.id + ' sibling slot untouched');
        const cleared = await cabinetSnapshot(
          await applyMachining(
            reopened.doc,
            editedSlot,
            setRecessPocket(editedSlot.design, stick.id, undefined),
          ),
        );
        const clearedSlot = required(machiningTargets(cleared.doc)[slot]);
        assert.equal(
          clearedSlot.design.parts.find((p) => p.id === stick.id)?.recess,
          undefined,
          l.id + ' slot ' + slot + ' recess cleared',
        );
        assert.deepEqual(
          clearedSlot.design.parts.map((p) => p.hole),
          t.design.parts.map((p) => p.hole),
          l.id + ' slot ' + slot + ' bores preserved',
        );
        assert.deepEqual(
          machiningTargets(cleared.doc)[other],
          targets[other],
          l.id + ' sibling slot still untouched',
        );
      }
      docks++;
      dockPanels += targets.length;
      dockOpenings += panelOpenings;
      rows.push(
        [
          '',
          l.title,
          'Two detachable panels',
          0,
          panelOpenings,
          'Two independent panels',
          'Both sticks isolated (in + mm)',
          'JSON round-trip',
          '',
        ].join('|'),
      );
      continue;
    }

    assert.ok(deckTarget, l.id + ' player deck target');
    const basePlan = required(inspectDeckMachining(doc, 'in'));
    assert.equal(basePlan.summary.measured, 0, l.id + ' untouched baseline has 0 measured');
    assert.equal(basePlan.summary.incomplete, 0, l.id + ' untouched baseline has 0 incomplete');
    assert.equal(basePlan.summary.unmeasured, basePlan.controls.length, l.id);
    assert.equal(
      deckArtOpenings(doc).openings.filter((o) => o.verified).length,
      0,
      l.id + ' baseline verified art openings',
    );

    const { recIn: baseRec } = checkReconciledUnits(doc, digest, l.id + ' baseline');
    assert.equal(
      baseRec.rows
        .filter((r) => r.status === 'exported')
        .every((r) => r.operationType === 'deck-outline'),
      true,
      l.id + ' baseline exports deck outline only',
    );
    const withheldControls = baseRec.rows.filter((r) => r.status === 'withheld');
    assert.equal(
      withheldControls.length,
      basePlan.controls.length,
      l.id + ' all controls withheld',
    );

    for (const ctrl of basePlan.controls) {
      if (SPECIALTY_KINDS.has(ctrl.kind)) {
        specialtyControls++;
        assert.equal(ctrl.hole, null, l.id + ' specialty bore stays null');
        const row = required(withheldControls.find((w) => w.controlId === ctrl.controlId));
        assert.equal(row.reasonCode, 'visible-diameter-not-bore', l.id + ' specialty reason');
      }
    }

    // Trial edit on station 0 without creating a second controller
    const s0 = required(doc.players?.stations[0]);
    const btn = s0.controls.find((q) => q.kind === 'button');
    const pick = btn ?? required(s0.controls[0]);
    const trialMachining: ControlMachining = btn
      ? machiningFromHardware({ catalog: 'button', id: 'seimitsu-ps-14-gn' }, 'button').machining
      : { hole: 1.125 };
    const key = deckControlKey(s0.id, pick.id);
    const edited = await cabinetSnapshot(
      applyDeckMachining(doc, { controls: { [key]: trialMachining } }),
    );
    assert.equal(edited.doc.source, null, l.id + ' no source snapshot created');
    assert.equal(edited.doc.mount, undefined, l.id + ' no mount created');
    assert.deepEqual(
      edited.doc.players?.stations.slice(1),
      doc.players?.stations.slice(1),
      l.id + ' sibling stations untouched',
    );

    const editedPlan = required(inspectDeckMachining(edited.doc, 'in'));
    const editedCtrl = required(editedPlan.controls.find((r) => r.key === key));
    const { recIn: editRec } = checkReconciledUnits(edited.doc, edited.digest, l.id + ' trial');
    const verifiedArt = deckArtOpenings(edited.doc).openings.filter((o) => o.verified);
    let trialOutcome: string;
    if (editedCtrl.state === 'measured') {
      assert.ok(
        editRec.rows.some(
          (r) =>
            r.controlId === pick.id &&
            r.operationType === 'primary-opening' &&
            r.status === 'exported',
        ),
        l.id + ' measured control exported in DXF',
      );
      assert.equal(verifiedArt.length, 1, l.id + ' verified opening in Artwork');
      trialExported++;
      trialOutcome = '1 bore exported';
    } else {
      assert.equal(editedCtrl.state, 'conflict', l.id + ' non-measured trial must be conflict');
      assert.ok(
        editRec.rows.some(
          (r) => r.controlId === pick.id && r.status === 'withheld' && r.reasonCode === 'conflict',
        ),
        l.id + ' conflicting trial withheld in DXF',
      );
      assert.equal(verifiedArt.length, 0, l.id + ' conflict withheld from Artwork');
      trialHeldConflict++;
      trialOutcome = 'Conflict held';
    }

    // Undo / restore to clean deck must produce byte-identical cabinet JSON
    const restored = await cabinetSnapshot(
      applyDeckMachining(edited.doc, { controls: {}, pockets: [] }),
    );
    assert.equal(restored.json, json, l.id + ' byte-identical restore');

    deckPresets++;
    stations += deckTarget.stationCount;
    controls += basePlan.controls.length;
    rows.push(
      [
        '',
        l.title,
        deckTarget.mode === 'removable' ? 'Removable deck' : 'Integrated deck',
        deckTarget.stationCount,
        basePlan.controls.length,
        'Outline only (' + basePlan.controls.length + ' withheld)',
        trialOutcome,
        'Byte-identical',
        '',
      ].join('|'),
    );
  }

  // Deep checks: rotated 4P (tmnt), Open pedestal (#709 floor + attached stands), conflict hold
  const tmnt = await cabinetSnapshot(
    await buildLegend(required(legends.find((l) => l.id === 'tmnt'))),
  );
  const tmntS0 = required(tmnt.doc.players?.stations[0]);
  const tmntBtn = required(tmntS0.controls.find((q) => q.kind === 'button'));
  const tmntStick = required(tmntS0.controls.find((q) => q.kind === 'stick'));
  const dn = machiningFromHardware(
    { catalog: 'button', id: 'seimitsu-ps-14-dn' },
    'button',
  ).machining;
  const ls = machiningFromHardware(
    { catalog: 'lever', id: 'seimitsu-ls-32-se' },
    'stick',
  ).machining;
  const tmntEdited = await cabinetSnapshot(
    applyDeckMachining(tmnt.doc, {
      controls: {
        [deckControlKey(tmntS0.id, tmntBtn.id)]: {
          ...dn,
          recess: { diameter: 1.4, depth: 0.25, offsetX: 0, offsetY: 0 },
        },
        [deckControlKey(tmntS0.id, tmntStick.id)]: {
          ...ls,
          hole: 0.945,
          mounts: {
            pattern: 'SE-4',
            holes: [
              {
                kind: 'blind',
                dx: 1.5,
                dy: -0.75,
                diameter: 0.2,
                depth: 0.35,
                slot: { length: 0.45, angle: 15 },
              },
            ],
          },
        },
      },
    }),
  );
  const tmntRec = checkReconciledUnits(tmntEdited.doc, tmntEdited.digest, 'tmnt 4P');
  assert.ok(tmntRec.recIn.deckPackage && tmntRec.recIn.deckPackage.dxfFiles.length >= 3);
  assert.equal(deckArtOpenings(tmntEdited.doc).openings.filter((o) => o.verified).length, 2);
  assert.equal(required(deckAssemblyDetails(tmntEdited.doc, 'in')).controls.size, 2);
  const tmntShop = deckWorkshopChecks(tmntEdited.doc);
  assert.equal(tmntShop.holds.length, 0);
  assert.match(tmntShop.note, /^2\/16 verified openings/);
  assert.equal(deckBudgetMap(tmntEdited.doc).size, 2);
  assert.deepEqual(tmntEdited.doc.players?.stations.slice(1), tmnt.doc.players?.stations.slice(1));
  assert.equal(
    (await cabinetSnapshot(applyDeckMachining(tmntEdited.doc, { controls: {}, pockets: [] }))).json,
    tmnt.json,
  );

  // Open pedestal (#709 floor stand & attached upright)
  const pedBase = await buildLegend(required(legends.find((l) => l.id === 'pedestal')));
  const pedEq = required(pedBase.equipment);
  for (const [tag, stand] of [
    ['floor', exampleFloorStand(pedBase)],
    ['attached', exampleAttachedStand(pedBase)],
  ] as const) {
    const withStand: Cabinet = {
      ...pedBase,
      equipment: {
        ...pedEq,
        display: {
          ...required(pedEq.display),
          stand,
        },
      },
    };
    const ps0 = required(withStand.players?.stations[0]);
    const pbtn = required(ps0.controls.find((q) => q.kind === 'button'));
    const machinedPed = await cabinetSnapshot(
      applyDeckMachining(withStand, {
        controls: {
          [deckControlKey(ps0.id, pbtn.id)]: machiningFromHardware(
            { catalog: 'button', id: 'seimitsu-ps-14-gn' },
            'button',
          ).machining,
        },
      }),
    );
    assert.deepEqual(
      machinedPed.doc.equipment?.display?.stand,
      stand,
      'pedestal ' + tag + ' stand',
    );
    const pedRec = checkReconciledUnits(machinedPed.doc, machinedPed.digest, 'pedestal ' + tag);
    assert.ok(
      pedRec.recIn.rows.some(
        (r) =>
          r.controlId === pbtn.id &&
          r.operationType === 'primary-opening' &&
          r.status === 'exported',
      ),
      'pedestal ' + tag + ' button exported',
    );
  }

  // Conflict hold check: snap-in button on 0.75 in wood deck + off-deck pocket
  const pedS0 = required(pedBase.players?.stations[0]);
  const pedB0 = required(pedS0.controls.find((q) => q.kind === 'button'));
  const conflictCab = applyDeckMachining(pedBase, {
    controls: {
      [deckControlKey(pedS0.id, pedB0.id)]: machiningFromHardware(
        { catalog: 'button', id: 'seimitsu-ps-14-g' },
        'button',
      ).machining,
    },
    pockets: [
      {
        id: 'off-deck',
        label: 'Off-deck pocket',
        x: 100,
        y: 5,
        width: 3,
        height: 2,
        radius: 0.25,
        depth: 0.2,
      },
    ],
  });
  const badConflicts = deckMachiningConflicts(conflictCab);
  assert.ok(badConflicts.some((cf) => cf.kind === 'thickness'));
  assert.ok(badConflicts.some((cf) => cf.kind === 'edge' || cf.kind === 'outline'));
  assert.equal(deckArtOpenings(conflictCab).openings.filter((o) => o.verified).length, 0);
  const badShop = deckWorkshopChecks(conflictCab);
  assert.ok(badShop.holds.length >= 2);
  assert.equal(badShop.deckHold, 'Held · deck machining conflict');
  const badRec = reconcileDeckFromPlan(
    conflictCab,
    required(inspectDeckMachining(conflictCab, 'in')),
    'in',
  );
  assert.ok(
    badRec.rows.some(
      (r) => r.controlId === pedB0.id && r.status === 'withheld' && r.reasonCode === 'conflict',
    ),
  );
  assert.ok(
    badRec.rows.some(
      (r) => r.controlId === 'off-deck' && r.status === 'withheld' && r.reasonCode === 'conflict',
    ),
  );

  assert.deepEqual(
    { deckPresets, stations, controls, docks, dockPanels, dockOpenings },
    {
      deckPresets: 48,
      stations: 96,
      controls: 550,
      docks: 3,
      dockPanels: 6,
      dockOpenings: 54,
    },
  );
  assert.equal(trialExported + trialHeldConflict, 48);

  const text = [
    '# Hardware Machining II · Player deck audit',
    '**All 51 presets were opened, reconciled in both inches and millimetres, and round-tripped.** Trial inputs run on temporary copies only and never modify preset defaults. Software checks establish geometry and export reconciliation only; physical verification remains open in `#224`, `#525` and `#554`.',
    '## Summary',
    `- **48 player-deck presets** (${stations} stations, ${controls} controls including ${specialtyControls} specialty wheel/spinner/trackball controls): untouched baselines start 100% \`unmeasured\` with zero verified Artwork cuts and DXF output restricted to the deck outline.`,
    `- **Direct trial edit & hold enforcement:** applying a measured opening to station 1 leaves sibling stations untouched and creates no second controller (\`source: null\`, \`mount: undefined\`). ${
      trialHeldConflict === 0
        ? `All **${trialExported}** deck presets exported the trial bore cleanly in both inches and millimetres.`
        : `Across the 48 deck presets, **${trialExported}** exported the trial bore cleanly in both inches and millimetres and **${trialHeldConflict}** withheld it automatically due to real geometric deck/framing conflicts.`
    } Clearing the trial restored byte-identical cabinet JSON on all 48 presets.`,
    `- **3 detachable dock presets** (${dockPanels} independent controller panels, ${dockOpenings} planned openings): kept separate from player-deck editing, with both panels independently reconciled in inches and millimetres.`,
    '- **Deep campaign verification:** rotated 4-player `tmnt` deck (24 mm button + 0.25 in blind recess + LS-32 SE shaft bore & blind slotted mount propagated to DXF, HTML, Artwork, Assembly, Workshop and Budget), `#709` Open pedestal with both separate floor stand and attached rear upright, and explicit conflict holds for snap-in thickness mismatch and off-deck pockets.',
    rows.join('\n'),
    '## Reproduce',
    'Run `npm run build:editor` and `node scripts/machining-deck-audit.mts --check`. To regenerate this report, run `node scripts/machining-deck-audit.mts` and review the diff.',
  ].join('\n\n');
  return format(text, { parser: 'markdown', printWidth: 100 });
}

if (import.meta.main) {
  const path = new URL('../docs/HARDWARE-MACHINING-II.md', import.meta.url);
  const report = await machiningDeckAudit();
  if (process.argv.includes('--check'))
    assert.equal(
      (await readFile(path, 'utf8')).replaceAll('\r\n', '\n'),
      report,
      'Review docs/HARDWARE-MACHINING-II.md.',
    );
  else await writeFile(path, report);
  console.log(
    '51 presets · 48 player decks (550 controls) · 3 docks (6 independent panels) · dual-unit DXF & HTML reconciled',
  );
}
