import { newControl, examplePlayers, type StationControl } from './station-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
export function start(x: number, up: number): StationControl {
  return {
    ...newControl('aux'),
    label: 'Start',
    assignment: 'Start',
    x,
    up,
    height: 0.35,
    depth: 1.6,
  };
}

export function specialtyControls(layout: 'twin' | 'wheel' | 'brake' | 'nitro', color: string) {
  const result: StationControl[] = [];
  function action(label: string, x: number, up: number) {
    result.push({
      ...newControl('button'),
      x,
      up,
      label,
      assignment: label,
      color,
      height: 0.35,
      depth: 1.6,
    });
  }
  if (layout === 'twin') {
    for (const [assignment, x] of [
      ['Move', -4],
      ['Fire', 4],
    ] as const) {
      result.push({
        ...newControl('stick'),
        label: assignment + ' stick',
        assignment,
        x,
        color,
        height: 2.6,
        depth: 1.8,
      });
    }
    result.push(start(0, -2.45));
    return result;
  }

  // Reserve the full rim around the station anchor. Keep buttons to either
  // side and leave the shaft opening and installed depths for measurement.
  result.push({ ...newControl('wheel'), assignment: 'Steer', color });
  action('Gas', 7.25, layout === 'wheel' ? 0 : 1.25);
  if (layout !== 'wheel') action(layout === 'nitro' ? 'Nitro' : 'Brake', 7.25, -1.25);
  result.push(start(-7.25, 0));
  return result;
}
export function specialtyPlayers(
  c: Cabinet,
  preset: 'twin1' | 'twin2' | 'race1' | 'race2' | 'race3',
) {
  const count = preset === 'race3' ? 3 : preset === 'twin2' || preset === 'race2' ? 2 : 1;
  const layout = examplePlayers(c, count);
  const kind = preset === 'twin1' || preset === 'twin2' ? 'twin' : 'brake';
  for (const station of layout.stations) {
    station.controls = specialtyControls(kind, station.color);
    // Keep each 10-inch wheel centered even on shallow ledges. Fit checks
    // still flag any projecting controls and missing mounting dimensions.
    if (kind === 'brake') station.up = layout.depth === null ? null : layout.depth / 2;
  }
  return layout;
}

export function stationPreset(
  c: Cabinet,
  key:
    'solo' | 'duo' | 'trio' | 'four' | 'access' | 'twin1' | 'twin2' | 'race1' | 'race2' | 'race3',
) {
  switch (key) {
    case 'solo':
      return examplePlayers(c, 1);
    case 'duo':
      return examplePlayers(c, 2);
    case 'trio':
      return examplePlayers(c, 3);
    case 'four':
      return examplePlayers(c, 4);
    case 'access':
      return examplePlayers(c, 2, true);
    default:
      return specialtyPlayers(c, key);
  }
}
