import { pinballPlayfield } from './series-model.mjs';
import type { Legend } from './legend-catalog.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { examplePart, exampleParts } from './accessory-catalog.mjs';
import { newMarquee } from './equipment-model.mjs';
import { newRemoval } from './review-model.mjs';
import { start } from './legend-specialty.mjs';
import { playingWindow, sideways } from './series-window.mjs';
import { measurements, type Unit } from './plan-document.mjs';

export const tableLegends: readonly Legend[] = [
  {
    id: 'opposed',
    title: 'Crosscurrents',
    inspiration: 'Opposing-player cocktail table',
    maker: 'Arcade Builders',
    era: 'Modern',
    collection: 'Cabinet Legends II',
    description:
      'Two seated players face each other across a horizontal screen. Remove the overhanging panel to lift out the display.',
    players: 2,
    controls: 'pair',
    screen: 21.5,
    aspect: '16:9',
    style: 'table',
    door: false,
    shell: {
      width: 24,
      left: 0.75,
      right: 0.75,
      base: 25,
      height: 30.75,
      rearY: 3.25,
      rear: 30,
      run: 25,
      front: 30,
      rakeY: 3.25,
      rakeZ: 30.25,
      crownY: 3.25,
      crownZ: 30.5,
    },
    colors: ['#00565f', '#162e3c', '#ffb74a'],
  },
  {
    id: 'pinball',
    title: 'Gravity lane',
    inspiration: 'Virtual pinball',
    maker: 'Arcade Builders',
    era: 'Modern',
    collection: 'Cabinet Legends II',
    description:
      'A sloped portrait playfield meets a digital backbox. Edit the flippers, nudge pair and launch button in Parts, with Start and Credit on the apron.',
    players: 1,
    controls: 'none',
    screen: 43,
    aspect: '9:16',
    style: 'upright',
    door: false,
    shell: {
      width: 26,
      left: 0.75,
      right: 0.75,
      base: 49,
      height: 64,
      rearY: 9,
      rear: 41,
      run: 43,
      front: 36,
      rakeY: 8,
      rakeZ: 43,
      crownY: 8,
      crownZ: 46,
    },
    colors: ['#552278', '#251443', '#f26d49'],
  },
];

export function setupTable(l: Legend, c: Cabinet) {
  const pin = l.id === 'pinball';
  if (!pin && l.id !== 'opposed') return;
  const eq = c.equipment,
    d = eq?.display;
  const { pitch } = inspectShell(c.shell);
  const { width, rearY, rear } = c.shell;
  if (!eq || !d?.active.width || !d.active.height || !width || !rear || !rearY || pitch === null)
    throw Error('Complete the table shell and active image first.');
  // Position the display from a station along the actual playing surface.
  // Both screens use the same rear datum but the main display faces up.
  const t = (pitch * Math.PI) / 180,
    run = pin ? 20 : 12.5,
    recess = pin ? 1 : 0.25;
  d.body = {
    ...d.body,
    x: width / 2,
    y: rearY + run * Math.cos(t) - recess * Math.sin(t),
    z: rear - run * Math.sin(t) - recess * Math.cos(t),
    depth: 1.5,
    tilt: 90 - pitch,
  };
  d.model = pin ? 'Example · portrait playfield' : 'Example · horizontal tabletop';
  d.cover = {
    size: { x: 0, up: 0, width: d.active.width + 1, height: d.active.height + 1 },
    opening: { x: 0, up: 0, width: d.active.width + 0.25, height: d.active.height + 0.25 },
    thickness: 0.125,
    gap: 0.125,
    pull: 4,
    retention: c.source
      ? 'Clear the controller before lifting the bezel.'
      : 'Release the player panel before lifting the bezel.',
  };
  const panel = {
    ...examplePart(c, 'panel'),
    label: 'Rear electronics access',
    x: width / 2,
    up: 13,
    width: 14,
    height: 12,
    openingWidth: 12,
    openingHeight: 10,
    retention: 'Remove cover before reaching the display connectors.',
  };
  c.accessories = [panel];
  c.review?.removals.push({
    ...newRemoval('display', pin ? 'Playfield lift' : 'Table display lift'),
    direction: 'top',
    distance: 8,
    connector: c.source
      ? 'Disconnect video and power. Clear the controller and bezel before lifting.'
      : 'Disconnect video and power. Remove the player panel and bezel before lifting.',
  });
  if (!pin) {
    // The rear rail ends flush with the removable top. No upright sign.
    if (c.surfaces) {
      const f = c.surfaces.faces;
      f.marquee.color = f.underside.color = f.deck.color;
    }
    if (c.players) {
      c.players.width = 52;
      c.players.mode = 'removable';
      for (const [i, p] of c.players.stations.entries()) {
        p.x = i ? 47 : 5;
        p.up = 12.5;
        p.angle = i ? -90 : 90;
        p.seated = { ...p.seated, distance: 8, toeDepth: 12, offset: 0 };
      }
    }
    return;
  }
  const box = newMarquee();
  box.mode = 'screen';
  box.body = { x: width / 2, y: 7.75, z: 55, width: 23, height: 14, depth: 4.5, tilt: 0 };
  box.screen = {
    width: 21.5,
    height: 12,
    depth: 2,
    label: 'Backbox display',
    pull: 9,
    power: 1.25,
    air: 1,
    retention: 'Disconnect power and video before releasing the front stops.',
  };
  eq.marquee = box;
  c.review?.removals.push({
    ...newRemoval('marquee', 'Backbox screen removal'),
    direction: 'front',
    distance: 9,
    connector: 'Unplug video and power at the rear access point.',
  });
  if (c.players) c.players.mode = 'removable';
  const station = c.players?.stations[0];
  if (station) {
    station.up = 41.25;
    station.controls = [start(-7, 0), { ...start(-4.5, 0), label: 'Credit', assignment: 'Credit' }];
  }
  for (const p of exampleParts(c, 'pinball')) {
    if (p.kind === 'flipper') p.x = 46.25;
    if (p.kind === 'nudge') p.x = 43.75;
    p.up = p.kind === 'launch' ? 29.5 : 32;
    p.connector = p.label;
    c.accessories.push(p);
  }
}

export function tableChecks(c: Cabinet, unit: Unit = 'in'): string[] {
  const d = c.equipment?.display,
    box = c.equipment?.marquee;
  const stations = c.players?.stations ?? [];
  const pin = pinballPlayfield(c);
  const table = stations.some(sideways) && stations.length > 1;
  if (!pin && !table && (!d?.body.tilt || d.body.tilt < 60 || !d.cover || c.motion)) return [];
  const m = measurements(unit).length;
  const { pitch } = inspectShell(c.shell);
  const notes: string[] = [];
  if (pin) {
    const tilt = d?.body.tilt;
    notes.push(
      'Playfield slope ' +
        (pitch === null ? 'unknown' : Number(pitch.toFixed(2)) + '°') +
        ' · Display slope ' +
        (tilt == null ? 'unknown' : Number((90 - tilt).toFixed(2)) + '°') +
        '.',
    );
    if (pitch === null || tilt == null || Math.abs(pitch + tilt - 90) > 0.01)
      notes.push('Check playfield tilt against the deck after changing either slope.');
    if (box?.mode === 'screen')
      notes.push(
        'Digital backbox · ' +
          m(box.screen.width) +
          ' × ' +
          m(box.screen.height) +
          ' · Pull ' +
          m(box.screen.pull) +
          '.',
      );
    else notes.push('Set up the second display under Equipment → Marquee.');
    notes.push(
      'Edit each flipper, nudge button and launcher in Parts. Keep the rear cover and front screen removal paths clear.',
    );
  } else if (c.players) {
    const panel = c.players?.width,
      shell = c.shell.width;
    const over = panel && shell ? (panel - shell) / 2 : null;
    notes.push(
      'Side overhang · ' +
        m(over) +
        ' each. Verify support under both ends. Check approaches and center sightlines under Players.',
    );
    for (const p of stations.filter(sideways)) {
      const a = p[p.posture];
      const gap = (v: number | null) => m(v === null || over === null ? null : over - v);
      notes.push(
        p.label +
          ' · Depth remaining to shell · Knee ' +
          gap(a.kneeDepth) +
          ' · Toe ' +
          gap(a.toeDepth) +
          '.',
      );
    }
    if (
      stations.length !== 2 ||
      !stations.every(sideways) ||
      Math.sign(stations[0]?.angle ?? 0) === Math.sign(stations[1]?.angle ?? 0)
    )
      notes.push('For opposing seats place the two stations at +90° and −90° on opposite ends.');
    if (d?.body.tilt !== 90) notes.push('Check the horizontal display angle in Equipment.');
  }
  if (c.players && !playingWindow(c).length)
    notes.push(
      'Check the display, bezel opening and panel dimensions. The viewing window is unresolved.',
    );
  if (!c.players && c.source)
    notes.push(
      'Check the selected controller against the full image and lift path. The example player panel is omitted.',
    );
  notes.push(
    'Confirm the display orientation with its manufacturer. The window is a viewing reference. Measure the actual insert before cutting. Unplug and remove the controls before lifting the display.',
  );
  return notes;
}
