import type { Cabinet } from './cabinet-model.mjs';
import { attachedHardware } from './accessory-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { motionLayout } from './motion-path.mjs';
import { outlineObstacles } from './outline-solids.mjs';
import { stationSolids } from './station-geometry.mjs';

// Review uses the installed, playing position. Packed and intermediate
// positions are separate in Form and Motion. Never count the countertop.
export function installedHardware(c: Cabinet) {
  const h = attachedHardware(c);
  const outlines = outlineObstacles(c);
  h.bodies.push(...outlines.bodies);
  h.incomplete ||= outlines.incomplete;
  if (c.players)
    for (const s of stationSolids(c)) {
      if (s.id === 'deck' && outlines.replacesDeck) continue;
      if (s.unknown) h.incomplete = true;
      if (s.points.length)
        h.bodies.push({
          owner: '@station:' + s.id,
          label: s.label,
          box: bounds(s.points),
          excl: false,
        });
    }
  if (c.motion) {
    const scene = motionLayout(c);
    if (!scene?.drive.length || c.motion.rim === null || c.motion.backing === null)
      h.incomplete = true;
    if (scene) {
      h.bodies.push({
        owner: 'display',
        label: 'Moving display frame',
        box: scene.play,
        excl: false,
      });
      if (scene.drive.length)
        h.bodies.push({
          owner: '@drive',
          label: 'Display mechanism',
          box: bounds(scene.drive),
          excl: false,
        });
    }
  }
  return { ...h, outlines };
}
