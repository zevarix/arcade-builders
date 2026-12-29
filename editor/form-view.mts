import { installationGeometry } from './series-geometry.mjs';
import { showInstallation } from './series-view.mjs';
import { el } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { counter } from './form-geometry.mjs';
import { motionView } from './motion-view.mjs';
import { stationView } from './station-view.mjs';

export interface WorkspaceView {
  player: () => string;
  players: () => boolean;
  motion: () => boolean;
  fraction: () => number;
}
export function formView(
  c: Cabinet,
  state: WorkspaceView,
  hidden: boolean,
  rear: boolean,
  inspect: boolean,
) {
  const stations = c.players ? stationView(c, state.player(), state.players(), hidden) : null;
  const motion = c.motion && !hidden ? motionView(c, state.fraction(), state.motion()) : null;
  const base = counter(c);
  const geo = installationGeometry(c);
  const box = [
    ...geo.points,
    ...geo.marks,
    ...geo.wall,
    ...base,
    ...(stations?.box ?? []),
    ...(motion?.box ?? []),
  ];
  function behind(project: (p: Point3) => Point3) {
    const g = el('g', { 'pointer-events': 'none' });
    if (c.installation) {
      g.append(showInstallation(c, geo, project, 10, false, false));
      if (rear && c.installation.kind === 'driver')
        g.append(showInstallation(c, geo, project, 10, true, false));
    }
    if (base.length) {
      const points = base
        .map(project)
        .map((p) => p.x + ',' + p.y)
        .join(' ');
      g.append(el('polygon', { points, 'data-support': 'true', class: 'cab-bearing' }));
    }
    return g;
  }
  function draw(project: (p: Point3) => Point3, scale: number, includeStations = true) {
    const g = el('g');
    if (motion) g.append(motion.draw(project, scale));
    if (stations && includeStations) g.append(stations.draw(project, scale));
    if (c.installation && !(rear && c.installation.kind === 'driver'))
      g.append(
        showInstallation(
          c,
          geo,
          project,
          scale,
          true,
          c.installation.kind === 'roller'
            ? state.players()
            : inspect || (rear && c.installation.kind === 'wall'),
        ),
      );
    return g;
  }
  return { behind, draw, stations, box, moving: !!motion?.box.length };
}
