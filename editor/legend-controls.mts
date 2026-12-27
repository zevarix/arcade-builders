import { groupLayoutSlots, layoutDefaultSpacing } from '../layout-model.mjs';
import { PART_TYPES, defaultDesign, starterFightStick } from '../model.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { newDock, newSlot, pinEnclosure } from './dock-model.mjs';
import { createEnclosure } from './enclosure-model.mjs';
import { current } from './enclosure-measurements.mjs';
import type { Legend } from './legend-catalog.mjs';
import { mountSource } from './mount-model.mjs';
import {
  newControl,
  newStation,
  type PlayerLayout,
  type StationControl,
} from './station-model.mjs';

const actions = {
  none: 0,
  single: 1,
  pair: 2,
  trio: 3,
  four: 4,
  six: 6,
  eight: 8,
  block: 5,
  run: 6,
  ball: 2,
  spin: 2,
};

function arrangement(l: Legend, index: number) {
  if (l.controls === 'block' || l.controls === 'run') return 'mortal-kombat';
  if (l.controls === 'four') return 'four-row';
  if (l.id === 'sf2') return 'street-fighter';
  if (l.id === 'vewlix') return 'vewlix';
  if (l.style === 'seated') return index === 0 ? 'sega-p1' : 'sega-p2';
  return l.controls === 'six' || l.controls === 'eight' ? 'curved' : 'straight';
}
const fighterRoles = ['High punch', 'High kick', 'Block', 'Low punch', 'Low kick', 'Run'];

function start(x: number, up: number): StationControl {
  return {
    ...newControl('aux'),
    label: 'Start',
    assignment: 'Start',
    x,
    up,
    height: 0.35,
    depth: 1.6,
  };
}

function controls(l: Legend, index: number, color: string) {
  const layout = l.controls;
  if (layout === 'dock') throw Error('A dock uses pinned controllers.');
  const result: StationControl[] = [];
  function action(label: string, x: number, up: number) {
    result.push({
      ...newControl('button'),
      x,
      up,
      label,
      assignment: label,
      color,
      height: 0.35,
      depth: 1.6,
    });
  }
  if (layout === 'twin') {
    for (const [assignment, x] of [
      ['Move', -4],
      ['Fire', 4],
    ] as const) {
      result.push({
        ...newControl('stick'),
        label: assignment + ' stick',
        assignment,
        x,
        color,
        height: 2.6,
        depth: 1.8,
      });
    }
    result.push(start(0, -2.45));
    return result;
  }
  if (layout === 'wheel' || layout === 'nitro' || layout === 'brake') {
    // Reserve the full rim around the station anchor. Keep buttons to either
    // side and leave the shaft opening and installed depths for measurement.
    result.push({ ...newControl('wheel'), assignment: 'Steer', color });
    action('Gas', 7.25, layout === 'wheel' ? 0 : 1.25);
    if (layout !== 'wheel') action(layout === 'nitro' ? 'Nitro' : 'Brake', 7.25, -1.25);
    result.push(start(-7.25, 0));
    return result;
  }
  const kind = layout === 'ball' ? 'trackball' : layout === 'spin' ? 'spinner' : 'stick';
  const steering = newControl(kind);
  result.push({
    ...steering,
    x: layout === 'none' ? 0 : -3,
    up: 0,
    assignment: kind === 'stick' ? 'Direction' : steering.label,
    height: kind === 'stick' ? 2.6 : null,
    depth: kind === 'stick' ? 1.8 : null,
  });
  const count = actions[layout];
  if (count === 1) action(l.id === 'galaga' ? 'Fire' : l.id === 'kong' ? 'Jump' : 'Flap', 1.8, 0);
  if (count > 1) {
    const preset = arrangement(l, index);
    const spacing = layoutDefaultSpacing(preset, PART_TYPES.button.diameter);
    const points = groupLayoutSlots(preset, count, ...spacing);
    // Positive up runs from the display toward the player. Translate the
    // whole group without scaling pitches or mirroring the second station.
    const centerX = Math.max(...points.map(([x]) => x)) / 2;
    const centerY = Math.max(...points.map(([, y]) => y)) / 2;
    for (const [i, [x, y]] of points.entries()) {
      const role = preset === 'mortal-kombat' ? fighterRoles[i] : undefined;
      action(role ?? 'Action ' + (i + 1), x + 1.7 - centerX, y - centerY);
    }
  }
  result.push(start(-1.6, -2.45));
  return result;
}

export function legendPlayers(l: Legend, c: Cabinet): PlayerLayout {
  const { inside, length } = inspectShell(c.shell);
  if (!inside || !length) throw Error('A station deck needs a complete ledge and controls.');
  const stations = Array.from({ length: l.players }, (_, i) => {
    const station = newStation(i + 1, (inside * (i + 0.5)) / l.players, length * 0.55, 0);
    if (l.style === 'seated' || l.style === 'table') station.posture = 'seated';
    // Fan the example approaches out around the deck center. The controls
    // stay at their physical anchors even when a player stands to one side.
    const measures = station[station.posture];
    const pitch = inside / l.players;
    if (measures.width !== null && measures.width > pitch) {
      measures.offset = (i - (l.players - 1) / 2) * (measures.width - pitch);
    }
    if (l.players >= 4) station.angle = i === 0 ? 12 : i === l.players - 1 ? -12 : 0;
    if (l.players === 1) station.color = l.colors[2];
    station.controls = controls(l, i, station.color);
    return station;
  });
  return {
    mode: l.style === 'bartop' ? 'removable' : 'integrated',
    width: inside,
    depth: length,
    thickness: 0.75,
    rise: 0,
    lift: 0,
    travel: 0,
    stations,
  };
}

// Pin independent case and controller revisions. Unknown tolerances, contacts,
// retention and cable paths remain blank for inspection on the actual pair.
export async function legendDock(l: Legend) {
  const dock = newDock();
  dock.label = l.title;
  dock.receiver = { ...dock.receiver, width: 38, depth: 14, height: 6, between: 0.25 };
  for (const [index, x] of [0.5, 19.5].entries()) {
    const label = 'Player ' + (index + 1);
    const home = l.collection === 'Home arcade';
    const design = home ? starterFightStick() : defaultDesign();
    design.panel.color = index ? l.colors[2] : l.colors[0];
    design.panel.trim = l.colors[1];
    if (home) {
      for (const part of design.parts) {
        // Keep the wiring labels in sync with the six button faces.
        if (part.legend?.kind === 'text') part.label = part.legend.text;
        if (index === 1 && part.id === 'start')
          part.legend = { kind: 'icon', id: 'player-two', ink: 'auto' };
        if (index === 1 && part.kind === 'stick') part.color = l.colors[2];
      }
    }
    const { width, depth, thickness } = design.panel;
    const top = 3 + thickness;
    const enclosure = await createEnclosure(
      {
        id: crypto.randomUUID(),
        label: label + ' stick',
        mountingMode: 'dockable',
        accessStrategy: 'hinged-top',
        datumLabel: 'Case base',
        body: {
          kind: 'rectangular',
          width,
          depth,
          rearTop: 3,
          frontTop: 3,
          wallThickness: null,
          baseThickness: null,
          usableInterior: null,
        },
        pose: { x: 0, y: 0, zRear: top, zFront: top },
      },
      design,
    );
    const pinned = await pinEnclosure(await current(enclosure));
    dock.sources.push(pinned);
    const slot = newSlot(label, pinned.digest);
    slot.at = { x, y: 1, z: 0 };
    slot.path = { face: 'front', distance: 14 };
    dock.slots.push(slot);
  }
  return mountSource(dock, l.shell);
}
