import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { dxfExample } from '../tests/dxf-fixture.mts';
import { defaultDesign, normalizeDesign } from '../.build/editor/model.mjs';
import { panelSection } from '../.build/editor/editor/panel-section-model.mjs';
import { inspectionRows } from '../.build/editor/editor/inspection-model.mjs';
import { buildDxfPackage } from '../.build/editor/editor/dxf-model.mjs';

const destination = process.argv[2];
if (!destination)
  throw Error('Specify a new output directory for public synthetic DXF qualification fixtures.');
const root = resolve(destination);
await mkdir(root);
const cases: (readonly [string, ReturnType<typeof defaultDesign>])[] = [
  ['asymmetric', dxfExample()],
  ...(
    [
      [8, 8, 4, 'circle'],
      [12, 8, 4, 'wide-stadium'],
      [8, 12, 4, 'tall-stadium'],
      [8, 8, 0, 'square'],
    ] as const
  ).map(
    ([width, depth, radius, name]) =>
      [
        name,
        normalizeDesign({
          ...defaultDesign(),
          panel: { ...defaultDesign().panel, width, depth, radius },
          parts: [],
          groups: [],
        }),
      ] as const,
  ),
];
for (const [name, design] of cases) {
  const folder = join(root, name);
  await mkdir(folder);
  await writeFile(join(folder, 'design.json'), JSON.stringify(design, null, 2) + '\n');
  for (const unit of ['in', 'mm'] as const) {
    const dest = join(folder, unit);
    await mkdir(dest);
    const result = buildDxfPackage(design, unit);
    const sections = (['x', 'y'] as const).flatMap((axis) => {
      const positions =
        name === 'asymmetric'
          ? axis === 'x'
            ? [0.3, 4, 4.9, 5, 8, 9, 9.4325]
            : [0.3, 3, 3.8, 6, 10, 11.5, 12]
          : [0.3, 3.4];
      return positions.map((pos) =>
        panelSection(result.schedule, axis, pos * (unit === 'mm' ? 25.4 : 1)),
      );
    });
    await writeFile(join(dest, 'sections.json'), JSON.stringify(sections, null, 2) + '\n', {
      flag: 'wx',
    });
    await writeFile(
      join(dest, 'inspection.json'),
      JSON.stringify(inspectionRows(result), null, 2) + '\n',
      { flag: 'wx' },
    );
    for (const f of result.files) await writeFile(join(dest, f.name), f.content, { flag: 'wx' });
    await writeFile(
      join(dest, 'operations.json'),
      JSON.stringify(result.schedule, null, 2) + '\n',
      { flag: 'wx' },
    );
  }
}
console.log('Wrote 5 public synthetic cases, both units, to ' + root);
