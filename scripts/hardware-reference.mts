import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hardwareCatalog, validateCatalog, assessPanelThickness } from '../hardware/catalog.mts';
import type { ButtonProfile, LeverProfile } from '../hardware/catalog.mts';

const reference = fileURLToPath(
  new URL('../handbook/src/content/docs/reference/hardware-profiles.md', import.meta.url),
);
const label = (p: ButtonProfile | LeverProfile): string =>
  '[' +
  p.manufacturer +
  ' ' +
  p.model +
  (p.kind === 'lever' ? ' (' + p.plate + ' base)' : '') +
  '](' +
  p.source.url +
  ')';
const missing = (value: number | null): string => (value === null ? 'Unknown' : String(value));

export function renderHardwareReference(): string {
  validateCatalog(hardwareCatalog);
  const buttons = hardwareCatalog.profiles.filter((p) => p.kind === 'button');
  const levers = hardwareCatalog.profiles.filter((p) => p.kind === 'lever');
  const buttonRows = buttons.map((p) =>
    [
      label(p),
      p.mounting,
      p.holeDiameterMm,
      p.flangeDiameterMm,
      p.capDiameterMm,
      p.bodyCalloutDiameterMm,
      p.aboveFlangeSeatMm,
      p.flangeSeatToTerminalTipMm,
      p.retainerOutsideRadiusMm === null ? 'Unknown' : 'R' + p.retainerOutsideRadiusMm,
      missing(p.retainerThicknessMm),
      p.panelThicknessMm ? p.panelThicknessMm.min + '–' + p.panelThicknessMm.max : 'Unknown',
    ].join(' | '),
  );
  const leverRows = levers.map((p) =>
    [
      label(p),
      p.plateWidthMm + ' × ' + p.plateDepthMm,
      p.plateThicknessMm,
      p.roundMountHoleDiameterMm,
      p.upperShaftReferenceHeightMm + ' (' + p.upperShaftReference + ')',
      p.plateTopToBottomMm,
      p.shaftThread,
    ].join(' | '),
  );
  const example = buttons.find((p) => p.id === 'seimitsu-ps-14-g');
  if (!example) throw Error('Missing worked example');
  if (assessPanelThickness(example, 19.05) !== 'outside-documented-range')
    throw Error('Invalid worked example');
  return [
    '---',
    'title: "Manufacturer hardware profiles"',
    'description: "Traceable model-specific dimensions, mounting references and qualification gaps."',
    'sidebar:',
    '  order: 7',
    '---',
    '',
    'These are drawing-reviewed reference records for the exact named Seimitsu parts and plate variants, not qualified drilling templates. Each model links to the manufacturer drawing, page 1. The drawings were reviewed on December 12, 2026; no revision number was printed. An upload-directory date does not identify a production revision.',
    '',
    ':::caution[Do not cut from this table alone]',
    'All profiles are physically untested. The current editor still uses generic circular geometry. These records do not change a saved design, choose a drilling diameter automatically, or verify underside collisions. Measure the actual hardware and mounting stack before machining.',
    ':::',
    '',
    '## Buttons',
    '',
    'All dimensions below are in millimeters. Hole means nominal mounting hole; flange is the visible outer diameter. Body is the specific diameter callout in the drawing, not an envelope over retaining hardware. Above seat is the cap top above the flange underside. Depth runs from the flange underside to the bare terminal tip, **not** from the panel underside and not to the end of a plugged-in connector.',
    '',
    '| Drawing / model | Fixing | Hole | Flange | Cap | Body | Above seat | Seat to terminal | Nut radius | Nut thickness | Panel range |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    ...buttonRows.map((row) => '| ' + row + ' |'),
    '',
    'The threaded drawings call out the outer nut radius. A GN nut therefore occupies a nominal 35 mm diameter (2 × 17.5); it extends beyond the 33 mm visible flange. The DN nut occupies a nominal 28.4 mm diameter. That is not the total underside clearance: the switch, terminals, connectors, tool access and wiring remain to measure. Unknown is not zero.',
    '',
    '### Worked example: a 3/4-inch wood panel',
    '',
    'A 0.75-inch panel is 19.05 mm thick. The PS-14-G and PS-14-D drawings specify a 1.2–3.0 mm mounting plate. A full-thickness 19.05 mm mounting location is outside that documented range. Do not assume a threaded alternative fits either: the reviewed GN and DN drawings do not specify an allowable panel thickness. Determine a safe mounting method and test a sample of the actual panel stack.',
    '',
    '## Joystick levers',
    '',
    'The base plate designation is part of the profile. These are dimensions of the indicated plate and round mounting-hole callout, not a full bolt/slot template. Vertical values reference the upper central plate plane in the drawing; they are not installed protrusion or depth below the finished panel.',
    '',
    '| Drawing / model | Plate width × depth (mm) | Plate thickness (mm) | Round hole (mm) | Upper shaft reference (mm) | Plate top to bottom (mm) | Shaft thread |',
    '| --- | --- | ---: | ---: | --- | ---: | --- |',
    ...leverRows.map((row) => '| ' + row + ' |'),
    '',
    'The LS-32 SE drawing measures to the exposed thread tip; the LS-32-01 SS drawing uses the shaft shoulder. Do not subtract these values as though their upper reference were identical. A flat and stepped plate are different installation conditions. The exact shaft opening, complete slot geometry, mounted depth and cable envelope remain unknown. Seimitsu also [announced an LS-32 family retaining-ring change on August 25, 2023](https://seimitsu.co.jp/post-2391/); confirm the actual unit revision.',
    '',
    '## Next evidence required',
    '',
    'Record the exact SKU and revision of the physical part, instrument resolution, measured flange/retainer and plate pattern, effective panel thickness, connector and wiring space, and an actual sample fit. Keep independent measurements separate from manufacturer callouts. See [hardware selection](../../build/hardware/) and [mounting clearances](../../build/panel-and-mounting/).',
    '',
    'The public machine-readable catalog uses millimeters and explicit null values for unknown dimensions. The editable design format continues to use inches. The catalog is available at [hardware-catalog.json](../../../hardware-catalog.json). No manufacturer drawings or photographs are redistributed here.',
    '',
    'Sanwa, Industrias Lorenzo, SUZOHAPP, Ultimarc and other variants remain research work. See the [source register](../sources/) and [issue #16](https://github.com/zevarix/arcade-builders/issues/16).',
    '',
  ].join('\n');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const rendered = renderHardwareReference();
  if (process.argv.includes('--write')) await writeFile(reference, rendered);
  else if ((await readFile(reference, 'utf8')) !== rendered)
    throw Error('Hardware reference is stale; run node scripts/hardware-reference.mts --write');
}
