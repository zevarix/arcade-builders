import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';

// Independent reader of the stored ZIP central directory and local records.
// Uses Node's CRC implementation, not the writer's.
export function readStoredZip(input: Buffer): Map<string, Buffer> {
  const end = input.length - 22;
  assert.ok(end >= 0);
  assert.equal(input.readUInt32LE(end), 0x06054b50);
  const count = input.readUInt16LE(end + 10);
  assert.equal(input.readUInt16LE(end + 8), count);
  assert.equal(input.readUInt16LE(end + 20), 0);
  const start = input.readUInt32LE(end + 16),
    size = input.readUInt32LE(end + 12);
  assert.equal(start + size, end);
  const entries = new Map<string, Buffer>();
  let cursor = start,
    nextLocal = 0;
  for (let i = 0; i < count; i++) {
    assert.equal(input.readUInt32LE(cursor), 0x02014b50);
    assert.equal(input.readUInt16LE(cursor + 10), 0);
    const crc = input.readUInt32LE(cursor + 16),
      compressed = input.readUInt32LE(cursor + 20),
      raw = input.readUInt32LE(cursor + 24);
    assert.equal(compressed, raw);
    const nameLength = input.readUInt16LE(cursor + 28),
      extra = input.readUInt16LE(cursor + 30),
      comment = input.readUInt16LE(cursor + 32);
    const local = input.readUInt32LE(cursor + 42);
    const name = input.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    assert.equal(local, nextLocal);
    assert.ok(!entries.has(name));
    assert.equal(input.readUInt32LE(local), 0x04034b50);
    assert.equal(input.readUInt16LE(local + 8), 0);
    assert.equal(input.readUInt32LE(local + 14), crc);
    assert.equal(input.readUInt32LE(local + 18), compressed);
    assert.equal(input.readUInt32LE(local + 22), raw);
    const localNameLength = input.readUInt16LE(local + 26),
      localExtra = input.readUInt16LE(local + 28);
    assert.equal(input.subarray(local + 30, local + 30 + localNameLength).toString('utf8'), name);
    const dataStart = local + 30 + localNameLength + localExtra;
    const data = input.subarray(dataStart, dataStart + raw);
    assert.equal(data.length, raw);
    assert.equal(crc32(data), crc);
    entries.set(name, data);
    nextLocal = dataStart + raw;
    cursor += 46 + nameLength + extra + comment;
  }
  assert.equal(nextLocal, start);
  assert.equal(cursor, end);
  return entries;
}
