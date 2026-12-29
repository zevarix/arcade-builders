import { choice, record } from './enclosure-input.mjs';

// Nominal connector families. Physical measurements stay on the source parts.
export const widths = ['unknown', '2.8 mm', '4.8 mm', '6.3 mm', 'Other', 'Multi-pin'] as const;
export const adapters = ['unknown', 'Direct', 'Needed', 'Fitted'] as const;
export interface Disconnect {
  blade: (typeof widths)[number];
  socket: (typeof widths)[number];
  adapter: (typeof adapters)[number];
  revision: string;
}
export interface EncoderMount {
  panel: string;
  placement: string;
  device: string;
  revision: string;
}
function field(value: unknown, pattern: RegExp) {
  if (typeof value !== 'string' || value.length > 512 || !pattern.test(value))
    throw Error('Check the controller hardware reference.');
  return value;
}
const revision = (value: unknown) => field(value, /^[a-f0-9]{8}$/);
export function readEncoderMount(raw: unknown): EncoderMount {
  const r = record(raw, ['panel', 'placement', 'device', 'revision']);
  return {
    panel: field(
      r['panel'],
      /^(?:dock:[\w-]{1,80}(?::[\w-]{1,64}){3}|mount:[\w-]{1,80}:[\w-]{1,64})$/,
    ),
    placement: field(r['placement'], /^[\w-]{1,40}$/),
    device: field(r['device'], /^[\w-]{1,80}$/),
    revision: revision(r['revision']),
  };
}
export function readDisconnect(raw: unknown): Disconnect {
  const r = record(raw, ['blade', 'socket', 'adapter', 'revision']);
  return {
    blade: choice(r['blade'], widths),
    socket: choice(r['socket'], widths),
    adapter: choice(r['adapter'], adapters),
    revision: revision(r['revision']),
  };
}
