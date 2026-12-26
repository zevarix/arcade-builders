import type { Category } from './cost-model.mjs';

// Inventory evidence reviewed 2026-12-26. See the Arcade kit inventories guide.
// Keep prices, compatibility decisions and physical dimensions out of retail presets.
export type KitStatus = 'included' | 'separate' | 'owned' | 'unknown';

export interface KitPart {
  readonly id: string;
  readonly name: string;
  readonly category: Category;
  /** Units per player when perPlayer is true, otherwise units for the build. */
  readonly quantity: number | null;
  readonly perPlayer: boolean;
  readonly status: KitStatus;
  readonly optional: boolean;
  readonly source: string;
  readonly url: string;
  readonly hint: string;
}

export interface KitPreset {
  readonly id: string;
  readonly name: string;
  readonly players: number;
  readonly source: string;
  readonly url: string;
  readonly parts: readonly KitPart[];
}

const diy = 'DIY Arcade';
const happ =
  'https://diyarcade.com/collections/all-diy-arcade/products/ultimate-60-in-1-happ-kit-yellow-red';
const monster = 'https://www.monsterarcades.com/';
const shop = monster + 'product-page/';
const cabinet = monster + 'cabinet-parts';
const monsterParts = { source: 'Monster Arcades', url: cabinet };
const included = { source: diy, url: happ, status: 'included' } as const;

function part(
  id: string,
  name: string,
  category: Category,
  quantity: number | null,
  details: Pick<KitPart, 'source' | 'url'> &
    Partial<Pick<KitPart, 'status' | 'optional' | 'perPlayer' | 'hint'>>,
): KitPart {
  return Object.freeze<KitPart>({
    id,
    name,
    category,
    quantity,
    perPlayer: false,
    optional: false,
    status: 'separate',
    hint: '',
    ...details,
  });
}

export const decorativeDoor = part('door', 'HAPP false coin door', 'accessories', 1, {
  ...monsterParts,
  url: shop + 'happ-false-coin-door',
  optional: true,
  hint: 'Decorative only. No coin mechanism or holder. Verify mounting separately.',
});

export const workingDoor = part('door', 'Suzo Happ working coin door', 'accessories', 1, {
  source: 'Arcade Renovations',
  url: 'https://www.arcaderenovations.com/suzo-happ-double-entry-arcade-coin-door-with-coin-mechs.html',
  optional: true,
  hint: '40-0055-00 with US quarter mechanisms. Check the variant, collection box and service space.',
});

const happParts: readonly KitPart[] = Object.freeze([
  part('joystick', 'Happ joystick', 'controls', 1, {
    ...included,
    perPlayer: true,
    hint: 'Two in the kit. Verify the exact model and mounting plate.',
  }),
  part('button', 'Action button', 'controls', 6, {
    ...included,
    perPlayer: true,
    hint: 'Twelve in the kit. Confirm button size and switch fit.',
  }),
  part('start', 'Player start button', 'controls', 1, {
    ...included,
    perPlayer: true,
    hint: 'One white P1 and one white P2 button. Check legends for extra players.',
  }),
  part('spare', 'Spare black button', 'controls', 2, { ...included, optional: true }),
  part('switch', 'Button microswitch', 'controls', 10, {
    ...included,
    hint: 'Only ten switches are listed for sixteen buttons. Check installed switches before ordering more.',
  }),
  part('board', '60-in-1 JAMMA board', 'electronics', 1, {
    ...included,
    hint: 'Allow for a cabinet and a vertical CGA or VGA display separately. Verify inputs and player support.',
  }),
  part('supply', 'Arcade power supply', 'electronics', 1, included),
  part('amplifier', 'Amplifier', 'electronics', 1, included),
  part('harness', 'JAMMA harness', 'electronics', 1, {
    ...included,
    hint: 'Check the board pinout and available button connections.',
  }),
  part('door', 'Coin mechanism', 'accessories', 1, {
    ...included,
    optional: true,
    hint: 'The listing specifies a mechanism only. Confirm the door, holder and collection box separately.',
  }),
  part('fan', 'Cooling fan', 'accessories', 1, included),
  part('speaker', 'Speaker', 'electronics', 2, included),
  part('grille', 'Speaker grille', 'accessories', 2, included),
  part('feet', 'Board mounting foot', 'hardware', 4, included),
  part('lock', 'Cam lock', 'hardware', 1, included),
  part('cord', 'Power cord', 'electronics', 1, { ...included, status: 'separate' }),
]);

// This is an editable control plan assembled from individual components.
// There is no supplier bundle or quoted price for the four-player example.
const buttons = { ...monsterParts, url: shop + 'happ-buttons' };
const customParts: readonly KitPart[] = Object.freeze([
  part('joystick', 'HAPP Competition joystick', 'controls', 1, {
    ...monsterParts,
    url: shop + 'happ-competition-joysticks',
    perPlayer: true,
    hint: 'Check the plate pattern and shaft height against the actual panel.',
  }),
  part('button', 'HAPP action button', 'controls', 6, {
    ...buttons,
    perPlayer: true,
    hint: 'Confirm the switch option and mounting depth.',
  }),
  part('start', 'Player start button', 'controls', 1, {
    ...monsterParts,
    url: shop + 'player-1-4-buttons',
    perPlayer: true,
    hint: 'Choose the player legends. Count each supplied switch once.',
  }),
  part('spare', 'Spare HAPP button', 'controls', 2, { ...buttons, optional: true }),
  part('switch', 'Extra button microswitch', 'controls', null, {
    ...buttons,
    status: 'unknown',
    hint: 'Check the switches supplied with the buttons before setting a quantity.',
  }),
  part('encoder', 'I-PAC4 encoder', 'electronics', 1, {
    source: 'Ultimarc',
    url: 'https://www.ultimarc.com/control-interfaces/i-pacs/i-pac4-board/',
    hint: 'Check board revision, switch assignments and grounds. No GPIO map assumed.',
  }),
  part('harness', 'Encoder wiring set', 'electronics', 1, {
    ...monsterParts,
    hint: 'Quote the wire and terminals for this layout. Check connector sizes and lengths.',
  }),
  part('feet', 'Board mounting feet and screws', 'hardware', 1, {
    ...monsterParts,
    url: shop + 'pcb-hold-down-feet',
    hint: 'One set of four feet and four screws. Verify the mounting holes.',
  }),
  workingDoor,
]);

export const kitCatalog: readonly KitPreset[] = Object.freeze([
  Object.freeze({
    id: 'happ',
    name: 'Happ 60-in-1 · Yellow/Red',
    players: 2,
    source: diy,
    url: happ,
    parts: happParts,
  }),
  Object.freeze({
    id: 'custom-four',
    name: 'Four-player parts plan',
    players: 4,
    source: 'Arcade Builders · individual parts',
    url: cabinet,
    parts: customParts,
  }),
]);
