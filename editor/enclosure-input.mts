export function invalid(): never {
  throw Error('Invalid or unsupported enclosure measurement.');
}
// Only plain, exact, data-only records; never invoke input accessors.
export function property(raw: unknown, key: string): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  const d = Object.getOwnPropertyDescriptor(raw, key);
  if (!d?.enumerable || !Object.hasOwn(d, 'value')) return invalid();
  const value: unknown = d.value;
  return value;
}
export function record(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  const prototype: unknown = Object.getPrototypeOf(raw);
  if (
    (prototype !== Object.prototype && prototype !== null) ||
    Reflect.ownKeys(raw).length !== keys.length
  )
    return invalid();
  return Object.fromEntries(keys.map((key) => [key, property(raw, key)]));
}
export function list(raw: unknown, max: number): unknown[] {
  if (!Array.isArray(raw) || raw.length > max || Reflect.ownKeys(raw).length !== raw.length + 1)
    return invalid();
  const values: unknown[] = [];
  for (let i = 0; i < raw.length; i++) {
    const d = Object.getOwnPropertyDescriptor(raw, String(i));
    if (!d?.enumerable || !Object.hasOwn(d, 'value')) return invalid();
    const value: unknown = d.value;
    values.push(value);
  }
  return values;
}
export function choice<T extends string>(value: unknown, allowed: readonly T[]): T {
  const result = allowed.find((candidate) => candidate === value);
  return result ?? invalid();
}
