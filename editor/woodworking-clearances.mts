import type { Cabinet } from './cabinet-model.mjs';
import { bounds } from './enclosure-installed.mjs';
import { segmentBounds } from './enclosure-service.mjs';
import type { Point3, Bounds3 } from './enclosure-geometry.mjs';
import { motionLayout } from './motion-path.mjs';
import { fitMount, type Motion } from './mount-fit.mjs';
import { stationSolids } from './station-geometry.mjs';
import { deckFramingZones } from './machining-deck-core.mjs';

// Reserve the full measured envelopes, including the sweep between end stops.
// A box overlap is a prompt to inspect the fit, not a claim of contact.
export function framingClearances(c: Cabinet) {
  const zones: { label: string; box: Bounds3 }[] = [];
  function add(label: string, points: Point3[], motion?: Motion | null) {
    if (points.length)
      zones.push({ label, box: motion ? segmentBounds(points, motion, 0, 1) : bounds(points) });
  }
  for (const part of stationSolids(c)) add(part.label, part.points);
  for (const zone of deckFramingZones(c)) add(zone.label, zone.points);
  const moving = motionLayout(c);
  if (moving) {
    zones.push({ label: 'Display travel', box: moving.swept });
    add('Display drive', moving.drive);
    if (moving.service.length)
      zones.push({ label: 'Display service', box: moving.sweepOf(moving.service) });
  }
  const mount = c.mount && fitMount(c.shell, c.mount, c.equipment, c);
  for (const block of mount?.blocks ?? []) add(block.label, block.points);
  for (const item of mount?.items ?? []) {
    add(item.label + (item.remove ? ' removal' : ''), item.envelope, item.remove);
    for (const zone of item.zones) add(item.label + ' · ' + zone.label, zone.points);
    for (const solid of item.solids) {
      if (solid.kind === 'footprint') continue;
      if (!item.envelope.length || solid.kind === 'required-empty')
        add(item.label + ' · ' + solid.label, solid.points, item.remove);
      if (solid.moving && item.lid) add(item.label + ' lid', solid.points, item.lid);
    }
  }
  return zones;
}
