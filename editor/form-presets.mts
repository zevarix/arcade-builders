import { framedStarter } from './woodworking-presets.mjs';
import { emptyEquipment, newDisplay } from './equipment-model.mjs';
import { newCabinet, type Cabinet, type Shell } from './cabinet-model.mjs';
import { examplePart } from './accessory-catalog.mjs';
import { lockingCasters } from './caster-set.mjs';
import { initialSurfaces } from './surface-model.mjs';
import { squareFront } from './form-points.mjs';
import { examplePlayers } from './station-model.mjs';
import { exampleMotion } from './motion-model.mjs';
import { forms, blankForm, type FormKind } from './form-model.mjs';
import type { Design } from '../model.mjs';

export type StarterKind = FormKind | 'rolling';
export const rollingLabel = 'Rolling two-player upright';
export const descriptions: Record<StarterKind, string> = {
  rolling:
    '38.5 × 28 × 68 in shell plus 4 in of caster lift. Two sticks with six buttons each, an example display, a flat coin door under a 6 in overhang and four wheel and swivel locks. Clear both player positions before opening the door. Start blank gives you an empty upright.',
  upright: '38.5 × 28 × 72 in. A 12-inch run with 1.5 inches of fall.',
  bartop:
    '30 × 19 × 26 in on a 32-inch counter. A removable two-player deck and an editable display.',
  wide: '58 × 32 × 73 in. Four independently editable stations and a widescreen display.',
  accessible: '48 × 28 × 65 in. Compare two approaches to the adjustable deck.',
  hideaway: '32 × 26 × 37 in. Raise the screen from a low chest or compare a hinge.',
  case: '26 × 16 × 5.25 in base. Fold the lid above the controls and compare packed space.',
  rotating: '32 × 26 × 70 in. Turn the screen between landscape and portrait.',
};
const shapes: Record<Exclude<FormKind, 'upright'>, Shell> = {
  bartop: {
    width: 30,
    left: 0.625,
    right: 0.625,
    base: 19,
    height: 26,
    rearY: 9,
    rear: 6,
    run: 10,
    front: 5,
    rakeY: 6,
    rakeZ: 21,
    crownY: 9,
    crownZ: 22,
  },
  wide: {
    width: 58,
    left: 0.75,
    right: 0.75,
    base: 32,
    height: 73,
    rearY: 17,
    rear: 36,
    run: 15,
    front: 34.5,
    rakeY: 12,
    rakeZ: 64,
    crownY: 18,
    crownZ: 65,
  },
  accessible: {
    width: 48,
    left: 0.75,
    right: 0.75,
    base: 26,
    height: 65,
    rearY: 16,
    rear: 30,
    run: 12,
    front: 29,
    rakeY: 12,
    rakeZ: 56,
    crownY: 17,
    crownZ: 58,
  },
  hideaway: {
    width: 32,
    left: 0.75,
    right: 0.75,
    base: 26,
    height: 37,
    rearY: 16,
    rear: 33,
    run: 10,
    front: 33,
    rakeY: 14,
    rakeZ: 35,
    crownY: 13,
    crownZ: 36,
  },
  case: {
    width: 26,
    left: 0.5,
    right: 0.5,
    base: 16,
    height: 5.25,
    rearY: 2.4,
    rear: 4.5,
    run: 13.6,
    front: 4.5,
    rakeY: 2.4,
    rakeZ: 4.75,
    crownY: 1.5,
    crownZ: 5,
  },
  rotating: {
    width: 32,
    left: 0.75,
    right: 0.75,
    base: 26,
    height: 70,
    rearY: 15,
    rear: 35,
    run: 11,
    front: 34,
    rakeY: 12,
    rakeZ: 64,
    crownY: 15,
    crownZ: 65,
  },
};
// All dimensions are editable, illustrative measurements in inches.
function display(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  tilt: number,
) {
  const d = newDisplay();
  d.model = 'Example housing';
  d.body = { width, height, depth, x, y, z, tilt };
  d.active = { width: width - 1, height: height - 1, x: 0, up: 0 };
  d.datum = { x: 0, up: 0, behind: depth };
  d.plug = { width: 2, height: 1, depth: 1, x: 0, up: 0, behind: depth };
  return d;
}
// Keep the finished front edge at 34.5 in with the example lift.
// Only ordinary, editable upright measurements travel with the project.
function rollingCabinet(legacy: Cabinet): Cabinet {
  const c = squareFront({
    ...legacy,
    label: rollingLabel,
    shell: { ...legacy.shell, base: 22, height: 68, rear: 32, front: 30.5, rakeZ: 58, crownZ: 60 },
    form: blankForm('upright'),
  });
  const equipment = emptyEquipment();
  equipment.display = display(28, 16, 2.25, 19.25, 11.5, 45, 8);
  const surfaces = initialSurfaces();
  for (const face of Object.values(surfaces.faces)) face.visible = true;
  const casters = lockingCasters(c).added.map(({ id, label, x, up, follow }) => ({
    ...examplePart(c, 'caster'),
    id,
    label,
    x,
    up,
    ...(follow ? { follow } : {}),
    brake: 'total' as const,
    inset: 0,
  }));
  return {
    ...c,
    equipment,
    surfaces,
    accessories: [{ ...examplePart(c, 'coin'), up: 14 }, ...casters],
    ...(!c.source ? { players: examplePlayers(c, 2) } : {}),
  };
}
export async function startCabinet(
  kind: StarterKind,
  worked: boolean,
  controller?: Design,
): Promise<Cabinet> {
  const legacy = await newCabinet(worked, controller);
  if (kind === 'rolling') return worked ? framedStarter(rollingCabinet(legacy)) : legacy;
  if (kind === 'upright') return worked ? framedStarter(legacy) : legacy;
  const form = blankForm(kind);
  const c: Cabinet = {
    ...legacy,
    label: forms[kind] + (worked ? ' example' : ' draft'),
    schemaVersion: 7,
    form,
  };
  if (!worked) return c;
  c.shell = { ...shapes[kind] };
  const equipment = emptyEquipment();
  c.equipment = equipment;
  if (kind === 'bartop' || kind === 'case') {
    const compact = kind === 'case';
    Object.assign(form, {
      supportHeight: compact ? 29 : 32,
      supportWidth: compact ? 30 : 34,
      supportDepth: compact ? 18 : 21,
      overhang: 0,
      tableWidth: 36,
      tableDepth: 24,
      backClearance: 5,
      cord: 2,
      vent: 3,
      service: 6,
    });
  }
  switch (kind) {
    case 'bartop':
      equipment.display = display(22, 13, 2, 15, 7, 13.5, 10);
      equipment.display.cover = {
        size: { width: 24, height: 14, x: 0, up: 0 },
        opening: { width: 21, height: 12, x: 0, up: 0 },
        thickness: 0.25,
        gap: 0.25,
        pull: 4,
        retention: '',
      };
      c.accessories = [2, 28].map((x, i) => ({
        ...examplePart(c, 'speaker'),
        label: i ? 'Right speaker' : 'Left speaker',
        face: 'marquee' as const,
        x,
        up: 2,
        width: 3,
        height: 3,
        diameter: 2.5,
        depth: 2,
        pitchX: 2.6,
        pitchY: 2.6,
      }));
      break;
    case 'case':
      equipment.display = display(22, 12, 1.5, 13, 1, 14.5, 0);
      c.accessories = [
        {
          ...examplePart(c, 'handle'),
          face: 'front',
          x: 13,
          up: 2.25,
          width: 6,
          height: 1.5,
          pitchX: 5,
          pitchY: 0,
          projection: 1.5,
          depth: 0.5,
          mount: 'surface',
        },
        ...[3, 23].map((x, i) => ({
          ...examplePart(c, 'latch'),
          label: i ? 'Right latch' : 'Left latch',
          face: 'front' as const,
          x,
          up: 3.5,
          height: 1.5,
          width: 1.25,
          pitchX: 0,
          pitchY: 1,
        })),
      ];
      break;
    case 'wide':
      equipment.display = display(43, 25, 3, 29, 12, 50, 10);
      break;
    case 'accessible':
      equipment.display = display(32, 19, 2, 24, 11, 44, 8);
      break;
    case 'hideaway':
      equipment.display = display(24, 14, 2, 16, 8, 49, 0);
      break;
    case 'rotating':
      equipment.display = display(20, 12, 2, 16, 10, 49, 0);
      break;
  }
  if (!controller) {
    c.players = examplePlayers(
      c,
      kind === 'wide' ? 4 : kind === 'rotating' || kind === 'case' ? 1 : 2,
      kind === 'accessible',
    );
    if (kind === 'bartop') c.players.mode = 'removable';
  }
  if (kind === 'case' || kind === 'hideaway' || kind === 'rotating')
    c.motion = exampleMotion(
      c,
      kind === 'rotating' ? 'rotation' : kind === 'hideaway' ? 'lift' : 'case',
    );
  if (c.motion && kind === 'hideaway') {
    c.motion.pivotUp = -13;
    c.motion.driveBehind = 3.5;
  }
  return framedStarter(c);
}
