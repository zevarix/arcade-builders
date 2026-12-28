import type { Cabinet } from './cabinet-model.mjs';
import { examplePart } from './accessory-catalog.mjs';
import { newModule } from './equipment-model.mjs';
import type { Legend } from './legend-catalog.mjs';
import { newRemoval } from './review-model.mjs';

const design = {
  maker: 'Arcade Builders',
  era: 'Modern',
  collection: 'Cabinet Legends II',
  door: false,
} as const;

// Independent design studies. Panel stations describe the example shell,
// including the recess for a seated player, in inches.
export const installationLegends: readonly Legend[] = [
  {
    ...design,
    id: 'candy-low',
    title: 'Mint arcade',
    inspiration: 'Japanese seated candy cabinet',
    description:
      'Two low six-button stations face a deeply inclined screen. A recessed kick panel leaves room for knees. Service covers open at the front and rear.',
    style: 'seated',
    players: 2,
    controls: 'six',
    screen: 27,
    aspect: '4:3',
    colors: ['#e4f6ee', '#27616a', '#17d4a7'],
    shell: {
      width: 35,
      base: 22,
      height: 55,
      left: 0.75,
      right: 0.75,
      rearY: 27,
      rear: 31.5,
      run: 12,
      front: 31,
      rakeY: 11,
      rakeZ: 49,
      crownY: 18,
      crownZ: 50.5,
    },
  },
  {
    ...design,
    id: 'wall-slim',
    title: 'Wall ribbon',
    inspiration: 'Front-service wall cabinet',
    description:
      'A slim landscape screen pulls out toward the player. Compare the four mount points and rear plug space. Obtain mounting evidence before installation.',
    style: 'wall',
    players: 1,
    controls: 'six',
    screen: 21.5,
    aspect: '16:9',
    colors: ['#2d365e', '#162441', '#ff9261'],
    shell: {
      width: 24,
      base: 9.5,
      height: 25,
      left: 0.625,
      right: 0.625,
      rearY: 6,
      rear: 5.5,
      run: 8.5,
      front: 5,
      rakeY: 5,
      rakeZ: 22.5,
      crownY: 6.75,
      crownZ: 23.5,
    },
  },
  {
    ...design,
    id: 'split-pedestal',
    title: 'Lift-off duo',
    inspiration: 'Bartop with detachable pedestal',
    description:
      'Lift the two-player bartop off a separate base. Inspect the matching pin locations, removable fasteners and disconnect before moving the two halves.',
    style: 'bartop',
    players: 2,
    controls: 'six',
    screen: 24,
    aspect: '16:9',
    colors: ['#2d2752', '#594780', '#f9d359'],
    shell: {
      width: 31.5,
      base: 19,
      height: 28,
      left: 0.625,
      right: 0.625,
      rearY: 11,
      rear: 7,
      run: 11,
      front: 6,
      rakeY: 8,
      rakeZ: 22,
      crownY: 12,
      crownZ: 23,
    },
  },
  {
    ...design,
    id: 'driver-seat',
    title: 'Slipstream seat',
    inspiration: 'Seated driving cabinet',
    description:
      'Check the rim and shaft housing on an inclined control deck, then compare the adjustable seat and two floor pedals. Steering stays separate from button signals.',
    style: 'seated',
    players: 1,
    controls: 'wheel',
    screen: 27,
    aspect: '16:9',
    colors: ['#233942', '#152329', '#f5543d'],
    shell: {
      width: 29.5,
      base: 20,
      height: 56,
      left: 0.75,
      right: 0.75,
      rearY: 26,
      rear: 36,
      run: 10,
      front: 28,
      rakeY: 21,
      rakeZ: 52,
      crownY: 26,
      crownZ: 53.5,
    },
  },
];

function cover(c: Cabinet, face: 'front' | 'back', up: number, width: number, height: number) {
  return {
    ...examplePart(c, 'panel'),
    face,
    label: face === 'front' ? 'Front service cover' : 'Rear service cover',
    up,
    width,
    height,
    openingWidth: width - 2,
    openingHeight: height - 2,
    retention: 'Removable cover. Verify the fastener pattern and access.',
    seatMin: 0.5,
    pull: face === 'front' ? 3 : 5,
    depth: 0.5,
    projection: 0.25,
  };
}

function wall(c: Cabinet) {
  const display = c.equipment?.display;
  if (!display || !c.equipment || !c.review || !c.form)
    throw Error('Set the wall cabinet display, support and review first.');
  c.installation = { kind: 'wall', spacing: 16, lower: 4, upper: 21, standoff: 3 };
  c.form.backClearance = c.installation.standoff;
  c.form.cord = 2.5;
  c.form.vent = 1.5;
  c.form.service = 0;
  c.review.restraint.method =
    'Check wall structure, brackets and fasteners with a qualified installer.';
  c.review.restraint.location =
    'Back panel. Verify both rows against the actual attachment points.';
  display.body.depth = 1.25;
  display.attachment = 'Removable front carrier. Verify housing and bracket clearance.';
  display.plug = { width: 2, height: 1.5, depth: 1, x: 3, up: 0, behind: 1.25 };
  const computer = newModule('computer');
  computer.label = 'Shallow computer';
  computer.body = { width: 5, height: 3.5, depth: 1, x: 7, y: 2.75, z: 14, tilt: 0 };
  computer.service = { width: 2, height: 1, depth: 0.75, x: 0, up: 0, behind: 1 };
  c.equipment.modules.push(computer);
  c.review.removals.push({
    ...newRemoval('display', 'Screen carrier to front'),
    distance: 8,
    connector:
      'Release the front carrier, support it and disconnect its cables before accessing the computer.',
  });
}

function pedestal(c: Cabinet) {
  if (!c.form || !c.review) throw Error('Set the pedestal support and review first.');
  c.installation = { kind: 'pedestal', spacing: 22, offset: 8, connector: 15.75, fasteners: 4 };
  c.form.supportHeight = 28.5;
  c.form.supportWidth = 31.5;
  c.form.supportDepth = 19;
  c.form.backClearance = 6;
  c.form.cord = 2;
  c.form.vent = 2;
  c.form.service = 5.25;
  c.review.restraint.method =
    'Removable fasteners and locating pins. Verify stability on the base and on a counter.';
  c.review.restraint.location =
    'Through the base joint. Disconnect the signal plug behind the rear cover before separating the units.';
  c.accessories = [
    {
      ...cover(c, 'back', 14.5, 16, 7),
      connector: 'Detachable USB signal lead to pedestal',
      route: 'Access the plug through the cover before releasing the base fasteners.',
    },
  ];
}

function driver(c: Cabinet) {
  c.installation = {
    kind: 'driver',
    seatWidth: 18,
    seatDepth: 18,
    seatHeight: 15.5,
    seatGap: 23,
    backHeight: 20,
  };
  c.accessories = [
    cover(c, 'back', 13, 14, 10),
    ...['Brake', 'Accelerator'].map((role, i) => ({
      ...examplePart(c, 'pedal'),
      label: role + ' pedal',
      x: i === 0 ? 11.5 : 18,
      up: 5,
      height: 6,
      connector: role + ' input on wheel interface',
      route: 'Route to the steering interface clear of pedal travel.',
    })),
  ];
  // Retain the user's substituted controller and leave the standalone
  // control design untouched. Only the example includes a wheel station.
  const p = c.players?.stations[0];
  if (!p) return;
  const wheel = p.controls.find((q) => q.kind === 'wheel');
  if (!wheel) throw Error('Missing steering station.');
  wheel.label = 'Steering wheel';
  wheel.depth = 3.25;
  wheel.height = 2.5;
  const button = p.controls.find((q) => q.kind === 'button');
  if (button) button.label = button.assignment = 'View';
  p.seated.distance = 16;
  p.seated.eye = 43;
  p.seated.shoulder = 35;
  p.seated.kneeHeight = 22;
  p.seated.kneeDepth = 6;
  p.seated.toeDepth = 7;
}

export function setupInstallation(l: Legend, c: Cabinet): void {
  switch (l.id) {
    case 'candy-low':
      c.accessories = [cover(c, 'front', 13, 12, 9), cover(c, 'back', 13, 16, 11)];
      break;
    case 'wall-slim':
      wall(c);
      break;
    case 'split-pedestal':
      pedestal(c);
      break;
    case 'driver-seat':
      driver(c);
      break;
  }
}
