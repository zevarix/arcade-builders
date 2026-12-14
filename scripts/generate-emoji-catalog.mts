import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

// Input: https://www.unicode.org/Public/17.0.0/emoji/emoji-test.txt
// The Unicode License V3 is retained beside the generated data.
const input = process.argv[2];
if (!input) throw Error('Pass the pinned Unicode 17.0 emoji-test.txt file.');
const bytes = await readFile(input);
if (
  createHash('sha256').update(bytes).digest('hex') !==
  '1d8a944f88d7952f7ef7c5167fef3c67995bcae24543949710231b03a201acda'
)
  throw Error('Unexpected Unicode source hash.');
const groups: { name: string; entries: [string, string][] }[] = [];
let group: (typeof groups)[number] | undefined;
for (const line of bytes.toString('utf8').split('\n')) {
  if (line.startsWith('# group: ')) {
    group = { name: line.slice(9).trim(), entries: [] };
    continue;
  }
  const match = /^([0-9A-F ]+);\s*fully-qualified\s*#\s+\S+\s+E[\d.]+\s+(.+)$/.exec(line);
  if (!match) continue;
  const [, points, name] = match;
  if (!group || !points || !name) throw Error('Invalid Unicode data.');
  group.entries.push([
    String.fromCodePoint(
      ...points
        .trim()
        .split(/\s+/)
        .map((p) => parseInt(p, 16)),
    ),
    name.trim(),
  ]);
  if (!groups.includes(group)) groups.push(group);
}
if (groups.reduce((n, g) => n + g.entries.length, 0) !== 3944)
  throw Error('Unexpected emoji count.');
await writeFile(
  new URL('../vendor/emoji-17.0.json', import.meta.url),
  JSON.stringify({ version: '17.0', groups }) + '\n',
);
