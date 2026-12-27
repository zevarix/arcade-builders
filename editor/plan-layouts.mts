import type { Cabinet } from './cabinet-model.mjs';
import { measurements, paragraph, section, table, type Unit } from './plan-document.mjs';
import { bounds } from './enclosure-installed.mjs';
import { motionKinds } from './motion-model.mjs';
import { motionLayout, motionChecks } from './motion-geometry.mjs';
import { stationChecks } from './station-geometry.mjs';
import { postures } from './station-model.mjs';

export function stationPlan(c: Cabinet, unit: Unit) {
  const l = c.players;
  if (!l) return '';
  const { length: m } = measurements(unit);
  const collision = stationChecks(c);
  const byId = new Map(l.stations.map((p) => [p.id, p.label]));
  const dimensions = (a: number | null, b: number | null) => m(a) + ' × ' + m(b);
  const pair = (a: number | null, b: number | null) => m(a) + ' / ' + m(b);
  return (
    section('Player stations') +
    paragraph(
      `${l.mode === 'integrated' ? 'Integrated' : 'Removable'} deck · ${dimensions(l.width, l.depth)} · stock ${m(l.thickness)} · fixed rise ${m(l.rise)} · lift ${m(l.lift)} of ${m(l.travel)}. Anchors measure right and forward from the rear left panel corner. Control offsets rotate clockwise with the station. Checks use inches. Verify with players, supports and sample controls.`,
    ) +
    table(
      'Position and approach',
      [
        'Player / artwork',
        'Anchor / angle',
        'Position',
        'Shoulder / eye',
        'Width × approach',
        'Knee and toe height × depth',
      ],
      l.stations.map((p) => {
        const v = p[p.posture];
        return [
          p.label + ' · ' + p.artwork + ' · ' + p.color,
          pair(p.x, p.up) + ' · ' + (p.angle === null ? 'Unknown' : p.angle + '°'),
          postures[p.posture] + ' · center offset / distance ' + pair(v.offset, v.distance),
          pair(v.shoulder, v.eye),
          dimensions(v.width, v.approach),
          dimensions(v.kneeHeight, v.kneeDepth) + ' · ' + dimensions(v.toeHeight, v.toeDepth),
        ];
      }),
    ) +
    table(
      'Control assignments',
      ['Player', 'Control', 'Assignment', 'Right / forward', 'Diameter', 'Above / below'],
      l.stations.flatMap((p) =>
        p.controls.map((q) => [
          p.label,
          q.label + ' · ' + q.kind + ' · ' + q.color,
          q.assignment || 'Unassigned',
          pair(q.x, q.up),
          m(q.diameter) + (q.kind === 'wheel' ? ' (rim)' : ''),
          pair(q.height, q.depth),
        ]),
      ),
    ) +
    table(
      'Player checks',
      ['Player', 'Finding', 'Observation'],
      collision.map((v) => [byId.get(v.id) ?? 'Panel', v.level, v.message]),
    )
  );
}

export function motionPlan(c: Cabinet, unit: Unit): string {
  const m = c.motion;
  if (!m) return '';
  const scene = motionLayout(c),
    { length, box, point } = measurements(unit);
  const travel = (n: number | null) =>
    n === null ? 'Unknown' : m.kind === 'lift' ? length(n) : n + '°';
  return (
    section('Display motion · ' + motionKinds[m.kind]) +
    paragraph(
      'Coordinates are relative to the shell base. The stored Equipment pose is the playing position. The moving envelope includes measured connector and bracket extents. Confirm the actual frame, service route and cable attachments.',
    ) +
    table(
      'Mount and travel',
      ['Feature', 'Measurement'],
      [
        ['Travel / stop', travel(m.travel) + ' / ' + travel(m.stop)],
        ['Pivot or guide center in play', scene ? point(scene.pivot) : 'Unknown'],
        ['Frame border / backing', length(m.rim) + ' / ' + length(m.backing)],
        [
          m.powered ? 'Powered mechanism' : 'Manual mechanism',
          box(scene?.drive.length ? bounds(scene.drive) : null),
        ],
        ['Shelf height / wall gap', length(m.shelf) + ' / ' + length(m.wall)],
        ['Cable slack / service space', length(m.slack) + ' / ' + length(m.service)],
        ['Minimum / routed bend', length(m.bend) + ' / ' + length(m.routed)],
        ...(m.kind === 'case' ? [['Stored cable height', length(m.bundle)]] : []),
      ],
    ) +
    table(
      'Screen assembly travel',
      ['Position', 'Measured bounds'],
      [
        [m.kind === 'rotation' ? 'Rotated' : 'Stowed', box(scene?.stowed ?? null)],
        ['Playing', box(scene?.play ?? null)],
        ['Entire sweep', box(scene?.swept ?? null)],
      ],
    ) +
    table(
      'Motion checks',
      ['Status', 'Observation'],
      motionChecks(c).map((f) => [f.level, f.message]),
    )
  );
}
