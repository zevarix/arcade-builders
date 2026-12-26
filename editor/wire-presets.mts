import type { Encoder, Terminal, WireKind } from './wire-model.mjs';

// Physical positions from Raspberry Pi's Pico R3 A4 pinout, cross-checked
// against OpenStickCommunity/GP2040-CE configs/Pico/BoardConfig.h at the
// handbook register's firmware pin. All action names are firmware defaults.
const revision = '9b20e3059fbb6e792ffac7ae1678c29fde9b32b7';
const roles = [
  'I2C SDA',
  'I2C SCL',
  'Up',
  'Down',
  'Right',
  'Left',
  'B1',
  'B2',
  'R2',
  'L2',
  'B3',
  'B4',
  'R1',
  'L1',
  'Turbo',
  'Turbo LED',
  'S1 · Coin',
  'S2 · Start',
  'L3',
  'R3',
  'A1',
  'A2',
];
const header = [
  0,
  1,
  'GND',
  2,
  3,
  4,
  5,
  'GND',
  6,
  7,
  8,
  9,
  'GND',
  10,
  11,
  12,
  13,
  'GND',
  14,
  15,
  16,
  17,
  'GND',
  18,
  19,
  20,
  21,
  'GND',
  22,
  'RUN',
  26,
  27,
  'AGND',
  28,
  'ADC VREF',
  '3V3 OUT',
  '3V3 EN',
  'GND',
  'VSYS',
  'VBUS',
];
function picoPin(pin: string | number, i: number): Terminal {
  let status: Terminal['status'] = 'available',
    kind: WireKind = 'signal';
  let label: string,
    gpio = '';
  if (typeof pin === 'number') {
    gpio = 'GP' + pin;
    label = roles[pin] ?? 'Unassigned';
    if (pin === 28) {
      kind = 'lighting';
      label = 'LED data';
    } else if (pin === 0 || pin === 1 || pin === 15) {
      status = 'reserved';
      if (pin === 15) kind = 'lighting';
    } else if (!roles[pin]) status = 'unknown';
  } else {
    label = pin;
    if (pin === 'GND') kind = 'ground';
    else {
      status = 'unavailable';
      if (pin === 'AGND') kind = 'ground';
      else if (pin !== 'RUN' && pin !== '3V3 EN') kind = 'power';
    }
  }
  return { id: crypto.randomUUID(), label: String(i + 1) + ' · ' + label, gpio, kind, status };
}
export function gpEncoder(): Encoder {
  return {
    id: crypto.randomUUID(),
    name: 'Raspberry Pi Pico',
    revision: 'Pico R3 · RP2040',
    firmware: 'GP2040-CE · Pico @ ' + revision.slice(0, 12),
    source:
      'https://github.com/OpenStickCommunity/GP2040-CE/blob/' +
      revision +
      '/configs/Pico/BoardConfig.h',
    order: 'Component side, USB at top. Left 1–20 down, right 21–40 up.',
    common: true,
    terminals: header.map(picoPin),
  };
}
