import { required } from './tooling-helpers.mts';
import { defaultDesign } from '../.build/editor/model.mjs';
import { emptyArtwork, validateProject } from '../.build/editor/editor/art-model.mjs';
import { legends } from '../.build/editor/editor/legend-catalog.mjs';
import { buildLegend } from '../.build/editor/editor/legend-builder.mjs';
import { pinEnclosure } from '../.build/editor/editor/dock-model.mjs';
import { mountSource } from '../.build/editor/editor/mount-model.mjs';
import {
  boardDraft,
  boardVolumes,
  type BoardPlacement,
  type BoardProfile,
} from '../.build/editor/editor/pcb-profile.mjs';
import { assemblyTraces } from '../.build/editor/editor/assembly-trace-model.mjs';
import { draftPlan, withElectronics } from '../.build/editor/editor/electronics-project.mjs';
import { autoElectronics } from '../.build/editor/editor/auto-electronics.mjs';

// The exact same source and PCB ID occupy both slots. Board order is unrelated
// to player order and every USB leg has its own declared ends and measurement.
export async function hardwareFixture(profile: BoardProfile = 'pico-r3') {
  const c = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const dock = required(c.mount).source;
  if (dock.kind !== 'arcade-builders-dock') throw Error('Expected a dock');
  const enclosure = required(dock.sources[0]).enclosure;
  const board: BoardPlacement = {
    id: 'main',
    profile,
    label: 'Main',
    turn: '0',
    x: 1,
    y: 2,
    z: 1,
    ...boardDraft(profile),
  };
  const source = await pinEnclosure({
    ...enclosure,
    measurements: {
      ...enclosure.measurements,
      installation: {
        enclosureId: enclosure.id,
        sourceSha256: enclosure.source.sha256,
        datumLabel: enclosure.datumLabel,
        allowance: null,
        boards: [board],
        volumes: boardVolumes(board),
        supports: [],
      },
    },
  });
  const mount = await mountSource(
    { ...dock, slots: dock.slots.map((s) => ({ ...s, digest: source.digest })), sources: [source] },
    c.shell,
  );
  const current = { ...c, mount };
  const { wiring } = assemblyTraces(current);
  wiring.boards.reverse();
  const { plan } = autoElectronics(current, draftPlan(current, wiring), wiring);
  for (const [i, l] of plan.leads.entries()) {
    if (l.kind !== 'usb') continue;
    const to = plan.devices.find((d) => d.id === l.to);
    l.usb = {
      path: to?.kind === 'hub' ? 'hub' : to?.kind === 'encoder' ? 'detachable' : 'panel',
      fromEnd: to?.kind === 'encoder' ? 'cPlug' : 'aPlug',
      toEnd: to?.kind === 'encoder' ? 'microPlug' : to?.kind === 'hub' ? 'bPlug' : 'cPlug',
      data: 'data',
      relief: 'both',
    };
    l.fromPort = 'Out ' + i;
    l.toPort = 'Input';
    l.connector = 'USB ' + i;
    l.slack = 1;
    l.cut = 12;
  }
  const cabinet = withElectronics(current, plan);
  return structuredClone(
    await validateProject({
      version: 1,
      design: defaultDesign(),
      artwork: emptyArtwork(),
      cabinet,
      wiring,
    }),
  );
}
