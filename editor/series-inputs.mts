import { segmentDistance, type Point } from '../model.mjs';
import { examplePart } from './accessory-catalog.mjs';
import { accessoryChecks } from './accessory-checks.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { margins } from './equipment-geometry.mjs';
import type { Legend } from './legend-catalog.mjs';
import { start } from './legend-specialty.mjs';
import type { Unit } from './plan-document.mjs';
import { newDoor } from './review-model.mjs';
import { stationScene } from './station-geometry.mjs';
import { newControl } from './station-model.mjs';
import { footprintContact } from './woodworking-geometry.mjs';

const series = {
  collection: 'Cabinet Legends II',
  maker: 'Arcade Builders',
  era: 'Modern',
  style: 'upright',
  door: false,
} as const;
const stock = { left: 0.75, right: 0.75 };
export const inputLegends: readonly Legend[] = [
  {
    ...series,
    id: 'light-aim',
    title: 'Beacon pair',
    inspiration: 'Optical light-gun cabinet',
    description:
      'Two non-projectile optical controllers with separate holsters, cable exits and start buttons. Compare the tracking bar with the display border.',
    players: 2,
    controls: 'pair',
    screen: 40,
    aspect: '16:9',
    colors: ['#233250', '#182136', '#ff8764'],
    shell: {
      ...stock,
      width: 44,
      base: 25,
      height: 77,
      rearY: 22,
      rear: 36,
      run: 8,
      front: 35,
      rakeY: 19,
      rakeZ: 67,
      crownY: 23,
      crownZ: 69,
    },
  },
  {
    ...series,
    id: 'ball-deck',
    title: 'Long roll',
    inspiration: 'Dedicated trackball',
    description:
      'A long single-player deck with room to roll the ball toward the display. Check the plate and hand path independently of the action buttons.',
    players: 1,
    controls: 'ball',
    screen: 27,
    aspect: '16:9',
    colors: ['#164a41', '#142f32', '#ffb743'],
    shell: {
      ...stock,
      width: 34,
      base: 26,
      height: 73,
      rearY: 14,
      rear: 36.5,
      run: 16,
      front: 35,
      rakeY: 10,
      rakeZ: 64,
      crownY: 21,
      crownZ: 66,
    },
  },
  {
    ...series,
    id: 'dial-deck',
    title: 'Counterspin',
    inspiration: 'Dedicated twin spinner deck',
    description:
      'Independent left and right rotary dials, each with its own interface, two actions and Start. Check finger room around both knobs.',
    players: 2,
    controls: 'spin',
    screen: 24,
    aspect: '4:3',
    colors: ['#412656', '#261a3e', '#57dfdc'],
    shell: {
      ...stock,
      width: 39.5,
      base: 25,
      height: 70,
      rearY: 18,
      rear: 35.5,
      run: 11.25,
      front: 34.5,
      rakeY: 13.75,
      rakeZ: 60,
      crownY: 20,
      crownZ: 62,
    },
  },
];

function optical(c: Cabinet) {
  const display = c.equipment?.display;
  if (display) {
    display.cover = {
      size: { width: 39, height: 24, x: 0, up: 0 },
      opening: { width: 36.5, height: 21, x: 0, up: 0 },
      thickness: 0.125,
      gap: 0.125,
      pull: 6,
      retention: 'Unclip the trim before lifting out the bezel.',
    };
  }
  const parts = (c.accessories ??= []);
  parts.push({
    ...examplePart(c, 'bar'),
    up: 29,
    border: null,
    label: 'Optical tracking bar',
    connector: 'USB',
    retention: 'Removable strip',
    route: 'Route above the bezel to the rear service door.',
    clearance: 0.25,
  });
  for (const [i, face] of (['left', 'right'] as const).entries()) {
    const x = i ? 32.625 : 11.375;
    const label = 'Player ' + (i + 1);
    parts.push(
      {
        ...examplePart(c, 'holster'),
        face,
        label: label + ' holster',
        x: 20,
        up: 25,
        pull: 8,
        cable: 0.5,
        connector: 'Controller tether',
        retention: 'Side bracket',
        route: 'Leave a service loop to the matching front socket.',
        clearance: 0.125,
        reach: 34,
      },
      {
        ...examplePart(c, 'usb'),
        label: label + ' cable exit',
        x: i ? 39 : 5,
        up: 23,
        mount: 'bore',
        openingWidth: null,
        openingHeight: null,
        diameter: 0.625,
        retention: 'Panel nut',
        route: 'Separate USB input to host.',
        clearance: 0.125,
        reach: 34,
      },
      {
        ...examplePart(c, 'player'),
        label: label + ' optical position',
        // A separate, editable aiming position farther out than the
        // button reach at the ledge. Sensor limits remain unmeasured.
        up: 48,
        x,
        playerDistance: null,
      },
    );
  }
}

export function setupInputs(l: Legend, c: Cabinet): void {
  if (!inputLegends.some((entry) => entry.id === l.id)) return;
  const aim = l.id === 'light-aim',
    ball = l.id === 'ball-deck';
  if (aim) optical(c);
  c.review?.doors.push({
    ...newDoor(),
    label: 'Rear service cover',
    opening: 'removable',
    body: { width: 20, height: 16, depth: 0.75, x: (l.shell.width ?? 0) / 2, y: 0, z: 19, tilt: 0 },
    pull: 12,
    tool: 2,
    support: 'Power down, release the cable clips, then support the cover while removing it.',
  });
  if (!c.players) return;
  if (!aim)
    c.installation = ball
      ? { kind: 'roller', plateWidth: 6, plateDepth: 5.5, handRadius: 2.5, travel: 5 }
      : { kind: 'roller', plateWidth: 2.75, plateDepth: 2.75, handRadius: 1.75, travel: 0 };
  for (const [i, p] of c.players.stations.entries()) {
    const button = (assignment: string, x: number, up: number) => ({
      ...newControl('button'),
      label: assignment,
      assignment,
      x,
      up,
      color: p.color,
      height: 0.35,
      depth: 1.6,
    });
    if (aim) {
      p.controls = [button('Select', -1.75, 0), button('Confirm', 0, 0), start(1.75, 0)];
    } else {
      p.up = ball ? 9 : 6;
      const name = ball ? 'Trackball' : 'Spinner';
      p.controls = [
        {
          ...newControl(ball ? 'trackball' : 'spinner'),
          assignment: 'P' + (i + 1) + ' ' + name,
          label: name,
          x: ball ? 0 : -2,
          up: 0,
          height: ball ? 1.2 : 1,
          depth: ball ? 3 : 2,
        },
        button('Action 1', ball ? 5 : 1.5, 0),
        button('Action 2', ball ? 6.75 : 3.25, 0),
        start(ball ? -6 : 0, -2.75),
      ];
    }
  }
}

// All clearances here live in true deck inches. Rotate the rectangular plate
// and the hand's follow-through with the station, independent of deck pitch.
type Placed = NonNullable<ReturnType<typeof stationScene>>['controls'][number];
const rotary = (v: Placed) => v.control.kind === 'trackball' || v.control.kind === 'spinner';
type Roller = Extract<NonNullable<Cabinet['installation']>, { kind: 'roller' }>;
function envelope(v: Placed, r: Roller) {
  const angle = ((v.p.angle ?? 0) * Math.PI) / 180,
    cs = Math.cos(angle),
    sn = Math.sin(angle);
  const local = (x: number, y: number): Point => [v.x + cs * x - sn * y, v.u + sn * x + cs * y];
  const w = r.plateWidth / 2,
    h = r.plateDepth / 2;
  const plate = [local(-w, -h), local(w, -h), local(w, h), local(-w, h)];
  const hand = { a: local(0, 0), b: local(0, -r.travel), radius: r.handRadius };
  function plateGap(x: number, y: number, radius: number) {
    const dx = x - v.x,
      dy = y - v.u;
    return (
      Math.hypot(
        Math.max(0, Math.abs(dx * cs + dy * sn) - w),
        Math.max(0, Math.abs(dy * cs - dx * sn) - h),
      ) - radius
    );
  }
  return { plate, hand, plateGap };
}

function rolling(c: Cabinet, r: Roller, unit: Unit) {
  const scene = stationScene(c),
    deck = c.players;
  if (!scene || !deck?.width || !deck.depth)
    return ['Measure the shell and player panel before checking the rotary controls.'];
  const { width, depth } = deck;
  const placed = scene.controls.filter(rotary);
  const checks: string[] = [];
  const total = deck.stations.reduce((n, p) => n + p.controls.length, 0);
  if (scene.controls.length !== total || scene.controls.some((q) => !q.control.diameter))
    checks.push(
      'Complete all control centers, station angles and diameters to check the whole panel.',
    );
  if (!placed.length) return [...checks, 'No positioned trackball or spinner on the player panel.'];
  const scale = unit === 'mm' ? 25.4 : 1;
  const m = (n: number) => Number((n * scale).toFixed(3)) + ' ' + unit;
  const edge = ([x, y]: Point) => Math.min(x, width - x, y, depth - y);
  const eps = 1e-7;
  for (const [i, v] of placed.entries()) {
    const { plate, hand, plateGap } = envelope(v, r);
    const title = v.p.label + ' · ' + v.control.label + ' · ';
    const plateMargin = Math.min(...plate.map(edge));
    const handMargin = Math.min(edge(hand.a), edge(hand.b)) - hand.radius;
    checks.push(
      title + 'Plate edge margin ' + m(plateMargin) + ' · Hand edge margin ' + m(handMargin) + '.',
    );
    if (plateMargin < -eps) checks.push(title + 'Plate extends beyond the panel.');
    if (handMargin < -eps) checks.push(title + 'Hand path extends beyond the panel.');
    const { diameter, height, depth: installed, assignment } = v.control;
    if (!height || !installed) checks.push(title + 'Measure the height and installed depth.');
    if (diameter && diameter > Math.min(r.plateDepth, r.plateWidth) + eps)
      checks.push(title + 'Compare the moving diameter with the smaller plate dimension.');
    if (diameter && diameter > 2 * r.handRadius + eps)
      checks.push(title + 'Hand radius is smaller than the control radius.');
    if (
      !assignment.trim() ||
      placed.slice(0, i).some((o) => o.control.assignment.trim() === assignment.trim())
    )
      checks.push(title + 'Give each rotary interface a distinct assignment.');
    for (const other of scene.controls) {
      if (v === other) continue;
      const label = other.p.label + ' · ' + other.control.label;
      if (rotary(other)) {
        if (placed.indexOf(other) >= i) continue;
        const b = envelope(other, r);
        if (footprintContact(plate, b.plate, true))
          checks.push(title + 'Plate overlaps ' + label + '.');
        if (segmentDistance(hand, b.hand) < 2 * hand.radius - eps)
          checks.push(title + 'Hand paths overlap ' + label + '.');
      } else if (other.control.diameter) {
        const radius = other.control.diameter / 2;
        const center: Point = [other.x, other.u];
        if (plateGap(...center, radius) < -eps)
          checks.push(title + 'Plate overlaps ' + label + '.');
        if (segmentDistance(hand, { a: center, b: center, radius }) < hand.radius + radius - eps)
          checks.push(title + 'Hand path reaches ' + label + '.');
      }
    }
  }
  return [
    ...checks,
    'Check housing depth, fastening pattern, cable room and actual hand motion with the chosen hardware.',
  ];
}

export function inputChecks(c: Cabinet, unit: Unit = 'in'): string[] {
  const checks = c.installation?.kind === 'roller' ? rolling(c, c.installation, unit) : [];
  const parts = c.accessories ?? [];
  const tracking = parts.filter((p) => p.kind === 'bar' || p.kind === 'sensor');
  const holsters = parts.filter((p) => p.kind === 'holster');
  if (!tracking.length && !holsters.length) return checks;
  checks.push(
    'Non-projectile optical controllers only. Confirm the tracking method, display compatibility, calibration and player distance with the system maker.',
  );
  const d = c.equipment?.display,
    cover = d?.cover;
  const border = cover && d ? margins(cover.opening, d.active) : null;
  if (!border)
    checks.push('Enter the active image and bezel opening to check the tracking border.');
  if (!tracking.length) checks.push('Confirm whether a sensor or tracking bar is required.');
  for (const v of tracking) {
    if (v.border === null)
      checks.push(
        v.label + ' · Enter the required screen border in Parts, including zero if none is needed.',
      );
    else if (border && Math.min(...border) + 1e-7 < v.border)
      checks.push(v.label + ' · Bezel opening leaves too little tracking border.');
  }
  const players = parts.filter((p) => p.kind === 'player');
  if (
    !players.length ||
    players.length < holsters.length ||
    players.some((p) => p.playerDistance === null || p.eyeHeight === null)
  )
    checks.push(
      'Enter the minimum screen distance and eye height for each optical player under Parts.',
    );
  if (
    holsters.length < players.length ||
    parts.filter((p) => p.kind === 'usb').length < players.length
  )
    checks.push('Check each player’s holster and cable exit.');
  const identified = new Map(parts.map((p) => [p.id, p.label]));
  for (const issue of accessoryChecks(c))
    if (issue.level === 'conflict')
      checks.push((identified.get(issue.id) ?? 'Parts') + ' · ' + issue.message);
  return checks;
}
