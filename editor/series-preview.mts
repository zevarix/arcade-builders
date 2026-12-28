import type { Cabinet } from './cabinet-model.mjs';
import { accessoryGeometry } from './accessory-geometry.mjs';
import { frame } from './equipment-geometry.mjs';
import { installationGeometry } from './series-geometry.mjs';
import { outline, showInstallation, type Project } from './series-view.mjs';
import { stationSolids } from './station-geometry.mjs';
import { playingWindow } from './series-window.mjs';

export function previewDetails(
  c: Cabinet,
  project: Project,
  ca: number,
  sa: number,
  glass: string,
) {
  const geo = installationGeometry(c),
    i = c.installation;
  const points = [...geo.points, ...(c.players ? stationSolids(c).flatMap((p) => p.points) : [])];
  if (i?.kind === 'wall') for (const p of geo.marks) points.push({ ...p, y: -i.standoff });
  const window = playingWindow(c);
  const parts = [];
  for (const a of c.accessories ?? []) {
    if (
      !['pedal', 'bar', 'sensor', 'holster', 'flipper', 'launch', 'nudge', 'usb'].includes(a.kind)
    )
      continue;
    const g = accessoryGeometry(c, a);
    if (!g) continue;
    points.push(...g.footprint, ...g.outside);
    if (
      a.face === 'left'
        ? sa >= 0
        : a.face === 'right'
          ? sa <= 0
          : a.face === 'back'
            ? ca >= 0
            : ca <= 0
    )
      continue;
    const face = (g.outside.length ? g.outside.slice(0, 4) : g.footprint).map(project);
    const mark = outline(face, a.color, '#8ed4df', 0.13);
    mark.setAttribute('data-legend-part', a.kind);
    parts.push(mark);
  }
  const m = c.equipment?.marquee;
  if (m?.mode === 'screen' && m.screen && ca > 0) {
    const at = frame(m.body),
      w = m.screen.width,
      h = m.screen.height;
    if (at && w && h) {
      const q = [
        at(-w / 2, -h / 2, 0),
        at(w / 2, -h / 2, 0),
        at(w / 2, h / 2, 0),
        at(-w / 2, h / 2, 0),
      ];
      points.push(...q);
      const screen = outline(q.map(project), glass, '#93ccc9', 0.2);
      screen.setAttribute('data-legend-part', 'backbox');
      parts.push(screen);
    }
  }
  if (i)
    parts.push(
      showInstallation(
        c,
        geo,
        project,
        1,
        ca >= 0 || i.kind !== 'driver',
        i.kind === 'wall' && ca < 0,
      ),
    );
  return {
    points: points.map(project),
    window,
    parts,
    behind: i ? showInstallation(c, geo, project, 1, i.kind === 'driver' && ca < 0, false) : null,
  };
}
