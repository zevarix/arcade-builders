// Full-size Brook header map and validation of saved board contacts.
// Keep model-specific electrical data separate from generic encoder inspection.
import type { DocumentedTerminalSpec, EncoderProfile, TerminalRole } from './encoder-profiles.mjs';
import type { Encoder, Terminal } from './wire-model.mjs';

export const FULL_UNVERIFIED_REASON =
  '20-pin harness support alone cannot establish the pinout. Confirm the exact PCB and revision before wiring.';
export const FULL_UNVERIFIED_REVIEW = 'Confirm physical PCB silkscreen and pinout before wiring.';
export const GEN5_HEADER_NOTE =
  'J9 pins 1–2 are Up and Down. Keep switches and ground off pins 19–20 (+5 V). Match pin 1 on the physical board before connecting the harness.';
export const GEN5_FRONT =
  'USB-B right. J9 pin 1 (Up) at top right, 2 below. Top row 19 to 1, bottom 20 to 2. J4 starts with TP on the left.';
export const GEN5_UNDERSIDE =
  'Underside, USB-B left. J9 pin 1 (Up) is at top left, 2 below. The top row runs 1 to 19, the bottom 2 to 20. J4 starts with ground on the left.';
const MODE_AL = 'Active-low digital ';
const MODE_DIR = `${MODE_AL}switch (LS/DPAD/RS)`;
const MODE_ACT = `${MODE_AL}action switch`;
const MODE_OPT = `${MODE_AL}option switch`;
const LABEL_GND = 'GND (Common)';
const MODE_GND = 'Common ground';
const MODE_VCC = 'Reserved +5V supply rail';
const LABEL_VCC = 'VCC (+5V Reserved)';
const REASON_VCC = `Reserved +5V VCC pin; never assign switches.`;
const REVIEW_VCC = 'Leave unused for passive switches or verify +5V limits physically.';
// Full-size Gen-5 only. Manual 202508V4 p. 2, component side, USB-B right.
// J9 pin 1 is the top right pad. J4 pin 1 is the left pad.
// Compact tuple specs: [pin, label, canonicalAction, role?, mode?]
const BROOK_20PIN: readonly (readonly [number, string, string | null, TerminalRole?, string?])[] = [
  [1, 'Up', 'UP', 'signal', MODE_DIR],
  [2, 'Down', 'DOWN', 'signal', MODE_DIR],
  [3, 'Right', 'RIGHT', 'signal', MODE_DIR],
  [4, 'Left', 'LEFT', 'signal', MODE_DIR],
  [5, 'Select / Share', 'SELECT', 'signal', MODE_OPT],
  [6, 'Home / PS', 'HOME', 'signal', MODE_OPT],
  [7, 'Start / Options', 'START', 'signal', MODE_OPT],
  [8, '1P (Square / X / Y)', '1P'],
  [9, '2P (Triangle / Y / X)', '2P'],
  [10, '3P (R1 / RB / R)', '3P'],
  [11, '4P (L1 / LB / L)', '4P'],
  [12, LABEL_GND, null, 'ground', MODE_GND],
  [13, '1K (Cross / A / B)', '1K'],
  [14, '2K (Circle / B / A)', '2K'],
  [15, '3K (R2 / RT / ZR)', '3K'],
  [16, '4K (L2 / LT / ZL)', '4K'],
  [17, LABEL_GND, null, 'ground', MODE_GND],
  [18, LABEL_GND, null, 'ground', MODE_GND],
  [19, LABEL_VCC, null, 'power', MODE_VCC],
  [20, LABEL_VCC, null, 'power', MODE_VCC],
];

const BROOK_4PIN: readonly (readonly [number, string, string | null, TerminalRole?])[] = [
  [1, 'TP / Touchpad', 'TP'],
  [2, 'L3', 'L3'],
  [3, 'R3', 'R3'],
  [4, 'GND (Aux)', null, 'ground'],
];

export function brookHeaderContacts(
  verified: boolean,
  sourceRevision: string,
  firmwareAssumption: string,
): DocumentedTerminalSpec[] {
  const rows: DocumentedTerminalSpec[] = [];
  for (const [header, contacts] of [
    ['J9', BROOK_20PIN],
    ['J4', BROOK_4PIN],
  ] as const) {
    const main = header === 'J9';
    const connectorId = main ? 'j-20pin' : 'j-4pin-aux';
    for (const contact of contacts) {
      const [pinNumber, signalLabel, action, rawRole] = contact;
      const id = header.toLowerCase() + '-' + pinNumber;
      const base = { id, connectorId, pinNumber, sourceRevision, firmwareAssumption };
      if (!verified) {
        const name = main ? '20-pin' : '4-pin';
        rows.push({
          ...base,
          connectorLabel: 'Unverified ' + name + ' header',
          pinCode: name + ' #' + pinNumber,
          signalLabel: 'Unverified contact',
          role: 'unknown',
          wireKind: 'signal',
          status: 'unknown',
          mode: 'Confirm pin order',
          autoAssignable: false,
          reason: FULL_UNVERIFIED_REASON,
          manualReviewPath: FULL_UNVERIFIED_REVIEW,
        });
        continue;
      }
      const role = rawRole ?? 'signal';
      const power = role === 'power';
      rows.push({
        ...base,
        connectorLabel: main ? 'J9 · 2×10 header (2.54 mm)' : 'J4 · 4-pin JST PH header (2.0 mm)',
        pinCode: header + '-' + pinNumber,
        signalLabel,
        role,
        wireKind: role === 'ground' || power ? role : 'signal',
        status: power ? 'reserved' : 'documented',
        autoAssignable: !power,
        mode:
          contact[4] ?? (main ? MODE_ACT : role === 'ground' ? MODE_GND : MODE_AL + 'aux switch'),
        ...(action !== null ? { canonicalAction: action } : {}),
        ...(main ? { headerRow: pinNumber % 2 === 1 ? 1 : 2 } : {}),
        ...(power ? { reason: REASON_VCC, manualReviewPath: REVIEW_VCC } : {}),
      });
    }
  }
  return rows;
}

export function matchesBrookContact(term: Terminal, spec: DocumentedTerminalSpec): boolean {
  return term.id === spec.id && term.gpio === spec.pinCode && term.kind === spec.wireKind;
}

export function isLegacyBrookPin(id: string): boolean {
  return id.startsWith('j-20pin-') || id.startsWith('j-4pin-aux-');
}

// Edits and imports both pass through here before cut lists, tracing and
// wiring checks read the saved status. Never infer a new destination for an
// installed lead. Keep its ID, action, route and lock for manual review.
export function protectBrookContacts(board: Encoder, profile: EncoderProfile) {
  if (profile.kind !== 'brook') return;
  const contacts = new Map(profile.terminals.map((s) => [s.id, s]));
  for (const pin of board.terminals) {
    if (isLegacyBrookPin(pin.id)) {
      board.order =
        'HOLD · Legacy Brook numbering. Review J9 and J4 in Encoder Studio before wiring.';
      pin.status = 'unavailable';
      pin.gpio = '';
      pin.label = 'HOLD · Legacy ' + pin.id;
      continue;
    }
    const spec = contacts.get(pin.id);
    const headerCodes = (pin.label + ' ' + pin.gpio).match(/\bJ(?:4|9|20)[-_ ]\d+\b/gi) ?? [];
    // A custom alias must not bypass the documented header contact.
    if (!spec) {
      if (headerCodes.length || /^j[49]-/i.test(pin.id)) {
        pin.status = 'unavailable';
        pin.gpio = '';
        pin.label = 'HOLD · Unknown header contact';
      }
      continue;
    }
    const mismatch =
      !matchesBrookContact(pin, spec) ||
      headerCodes.some((code) => code.toUpperCase() !== spec.pinCode);
    if (
      mismatch ||
      spec.status === 'reserved' ||
      (spec.status !== 'documented' && pin.status === 'available')
    ) {
      // Keep supply markings explicit even if a saved label calls a rail GND.
      pin.status = spec.status === 'reserved' ? 'reserved' : 'unavailable';
      pin.kind = spec.wireKind;
      pin.gpio = spec.pinCode;
      pin.label = spec.pinCode + ' · ' + spec.signalLabel;
    }
  }
}
