import { resizePanel } from '../model.mjs';
import type { Panel } from '../model.mjs';
import { createEnclosure } from './enclosure-model.mjs';
import type { Volume } from './enclosure-installed.mjs';
import { current, validateMeasuredEnclosure } from './enclosure-measurements.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { modularProfiles, modularDatum, modularKey } from './modular-model.mjs';
import type { ModularKey } from './modular-model.mjs';

type Top = Pick<Panel, 'width' | 'depth' | 'thickness'>;
const inches = (mm: number) => mm / 25.4;
const plate = inches(5);

export function modularPanel(key: ModularKey): Top {
  const p = modularProfiles[key];
  return { width: inches(p.width), depth: inches(p.depth), thickness: plate };
}

export function panelCopy(e: MeasuredEnclosure, top: Top) {
  const design = e.source.design;
  return resizePanel(
    { ...design, panel: { ...design.panel, thickness: top.thickness } },
    top.width,
    top.depth,
  );
}

function hardware(key: ModularKey): Volume[] {
  const p = modularProfiles[key];
  const prefix = 'osm-' + key + '-';
  const port = p.port;
  const volumes: Volume[] = [
    {
      id: prefix + 'port',
      label: 'Rear connector opening · bounds',
      purpose: 'required-empty',
      role: 'connector-access',
      state: 'measured',
      location: 'unrestricted',
      geometry: {
        kind: 'assembly-box',
        x: inches(port.centerX - port.width / 2),
        y: inches(port.y),
        z: inches(port.centerZ - port.height / 2),
        width: inches(port.width),
        depth: inches(port.depth),
        height: inches(port.height),
      },
    },
    {
      id: prefix + 'cable',
      label: 'Plug and cable bend',
      purpose: 'required-empty',
      role: 'cable-bend',
      state: 'unknown',
    },
  ];
  // These squares bound the bore projections. Their actual hardware can be
  // wider. Leave the usable cavity and separation allowance unknown.
  const diameter = 4.5;
  for (const [row, y] of p.y.entries())
    for (const [col, x] of p.x.entries()) {
      volumes.push({
        id: prefix + 'post-' + (row * p.x.length + col + 1),
        label: 'M4 axis gauge · ' + (row === 0 ? 'rear ' : 'front ') + (col + 1),
        purpose: 'occupied',
        role: 'fixed-obstruction',
        state: 'measured',
        location: 'unrestricted',
        geometry: {
          kind: 'assembly-box',
          x: inches(x - diameter / 2),
          y: inches(y - diameter / 2),
          z: plate,
          width: inches(diameter),
          depth: inches(diameter),
          height: inches(p.bodyTop - 5),
        },
      });
    }
  return volumes;
}

export async function modularCopy(
  e: MeasuredEnclosure,
  key: ModularKey,
  panel: Top = modularPanel(key),
  includeHardware = true,
): Promise<MeasuredEnclosure> {
  const p = modularProfiles[key],
    width = inches(p.width),
    depth = inches(p.depth),
    height = inches(p.bodyTop);
  const z = height + panel.thickness;
  const base = await current(
    await createEnclosure(
      {
        id: e.id,
        label: p.name + ' · custom plan',
        mountingMode: e.mountingMode,
        accessStrategy: 'removable-top',
        datumLabel: modularDatum(key),
        body: {
          kind: 'rectangular',
          width,
          depth,
          rearTop: height,
          frontTop: height,
          baseThickness: plate,
          wallThickness: null,
          usableInterior: null,
        },
        pose: { x: (width - panel.width) / 2, y: (depth - panel.depth) / 2, zRear: z, zFront: z },
      },
      panelCopy(e, panel),
    ),
  );
  if (!includeHardware) return base;
  return validateMeasuredEnclosure({
    ...base,
    measurements: {
      ...base.measurements,
      installation: {
        enclosureId: base.id,
        sourceSha256: base.source.sha256,
        datumLabel: base.datumLabel,
        allowance: null,
        supports: [],
        volumes: hardware(key),
      },
    },
  });
}

// An extra position has no source coordinates. It counts as planned hardware
// while the installation editor still requires the builder to supply its bounds.
export async function addModularPost(e: MeasuredEnclosure) {
  const key = modularKey(e);
  if (!key || e.measurements.service)
    throw Error('Choose a modular case and clear lid measurements before adding a post.');
  const plan = e.measurements.installation ?? {
    enclosureId: e.id,
    sourceSha256: e.source.sha256,
    datumLabel: e.datumLabel,
    allowance: null,
    supports: [],
    volumes: [],
  };
  const taken = new Set([...plan.volumes, ...plan.supports].map((v) => v.id));
  const prefix = 'osm-' + key + '-post-';
  let position = modularProfiles[key].x.length * modularProfiles[key].y.length + 1;
  while (taken.has(prefix + position)) position++;
  const post: Volume = {
    id: prefix + position,
    label: 'Custom M4 post ' + position,
    role: 'fixed-obstruction',
    purpose: 'occupied',
    state: 'unknown',
  };
  const next = await validateMeasuredEnclosure({
    ...e,
    measurements: {
      ...e.measurements,
      installation: { ...plan, volumes: [...plan.volumes, post] },
    },
  });
  return { next, id: post.id };
}
