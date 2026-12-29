import { customLayer } from './cabinet-geometry.mjs';
import { Geo } from './outline-math.mjs';
import { inspectShell, type Cabinet, type Station } from './cabinet-model.mjs';
import { type Fit, transform } from './mount-fit.mjs';
import { toAssembly } from './enclosure-geometry.mjs';
import { floorLevel } from './accessory-geometry.mjs';
import { escapeText, measurements, paragraph, table, type Unit } from './plan-document.mjs';

export function baseHeight(c: Cabinet) {
  const supports = floorLevel(c);
  const counter = c.form ? c.form.supportHeight : 0;
  return counter === null || supports.incomplete ? null : counter + supports.lift;
}
export function degrees(n: number | null) {
  return n === null ? 'Unknown' : Number(n.toFixed(5)) + '°';
}

function sectionLine(rear: Station, front: Station | null, floor: number | null) {
  const run = front ? front.y - rear.y : null;
  const length = front ? Math.hypot(front.y - rear.y, front.z - rear.z) : null;
  return {
    rear,
    front,
    run,
    length,
    rearHeight: floor === null ? null : floor + rear.z,
    frontHeight: floor === null || !front ? null : floor + front.z,
  };
}

// Mount contact length belongs to the case (or the projection of a
// cabinet-supported panel), not necessarily to the ledge or dock shelf.
export function controllerSections(c: Cabinet, fit: Fit) {
  const floor = baseHeight(c);
  return fit.items.map((item) => {
    const frame = item.assembly.geometry.frame,
      panel = item.e.source.design.panel;
    const local = (x: number, y: number, z: number) =>
      transform(item.origin, fit.angle, { x, y, z });
    const contact =
      item.e.body.kind === 'rectangular'
        ? item.e.body.depth
        : item.e.body.kind === 'cabinet-provided'
          ? (frame?.horizontalRun ?? null)
          : null;
    const mount = sectionLine(item.origin, contact === null ? null : local(0, contact, 0), floor);
    const top = (y: number) =>
      frame
        ? transform(item.origin, fit.angle, toAssembly(frame, { x: 0, y, belowTop: -item.finish }))
        : null;
    const start = top(0);
    const play = start ? sectionLine(start, top(panel.depth), floor) : null;
    return {
      label: item.label,
      mount,
      play,
      mountPitch: fit.angle,
      sourcePitch: frame?.slopeDegrees ?? null,
      pitch: item.pitch,
      layer: item.finished,
    };
  });
}

interface Shape {
  kind: 'outline' | 'seam' | 'ledge' | 'mount' | 'play';
  points: [number, number][];
}
type View = 'front' | 'side' | 'plan' | 'controller';
function figure(title: string, view: View, shapes: Shape[], unit: Unit) {
  const xs = shapes.flatMap((s) => s.points.map((q) => q[0]));
  const ys = shapes.flatMap((s) => s.points.map((q) => q[1]));
  const x = Math.min(...xs),
    y = Math.min(...ys);
  const width = Math.max(...xs) - x,
    height = Math.max(...ys) - y;
  const scale = Math.min(312 / (width || 1), 190 / (height || 1));
  const w = width * scale,
    h = height * scale;
  const left = 188 - w / 2,
    top = 118 - h / 2;
  const factor = unit === 'mm' ? 25.4 : 1;
  const dim = (n: number) => Number((n * factor).toFixed(4)) + ' ' + unit;
  // Pick a 1/2/5 scale interval that fits the same axis transform as the drawing.
  const size = (120 * factor) / scale;
  const decade = 10 ** Math.floor(Math.log10(size));
  const bar = ((size / decade >= 5 ? 5 : size / decade >= 2 ? 2 : 1) * decade) / factor;
  const label = escapeText(title);
  const paths = shapes
    .map((shape) => {
      const tag = shape.kind === 'outline' ? 'polygon' : 'polyline';
      const points = shape.points.map(([u, v]) => u + ',' + v).join(' ');
      return `<${tag} points="${points}" data-shape="${shape.kind}" fill="none" vector-effect="non-scaling-stroke"/>`;
    })
    .join('');
  const dimensions =
    view === 'controller'
      ? ''
      : `<path stroke="#476170" d="M${left} 224v12m0 -6h${w}m0 -6v12 M354 ${top}h12m-6 0v${h}m-6 0h12"/>
 <text x="188" y="251" text-anchor="middle">${dim(width)}</text>
 <text transform="translate(382 118) rotate(-90)" text-anchor="middle">${dim(height)}</text>`;
  return `<figure class="reference"><figcaption>${label}</figcaption>
 <svg data-view="${view}" role="img" aria-label="${label}" viewBox="0 0 400 294" xmlns="http://www.w3.org/2000/svg">
 <g data-scale="${scale}" transform="translate(${left} ${top}) scale(${scale}) translate(${-x} ${-y})">${paths}</g>
 ${dimensions}
 <path data-bar="${bar}" stroke="#263f51" stroke-width="2" d="M32 272v10m0 -5h${bar * scale}m0 -5v10"/>
 <text x="${42 + bar * scale}" y="282">${dim(bar)} reference</text>
 </svg></figure>`;
}

export function shellViews(c: Cabinet, unit: Unit) {
  const { width, height, depth, profile, anchors, pitch } = inspectShell(c.shell);
  const { left, right } = c.shell;
  if (!width || !height || !depth || !profile.length)
    return paragraph(
      'Complete the shell and all side stations to draw measured projections. No dimensions are inferred.',
    );
  const box = (h: number): Shape => ({
    kind: 'outline',
    points: [
      [0, 0],
      [width, 0],
      [width, h],
      [0, h],
    ],
  });
  const seams = (h: number): Shape[] => {
    return [left, right === null ? null : width - right].flatMap((edge): Shape[] =>
      edge === null
        ? []
        : [
            {
              kind: 'seam',
              points: [
                [edge, 0],
                [edge, h],
              ],
            },
          ],
    );
  };
  const front: Shape[] = [box(height), ...seams(height)],
    plan: Shape[] = [box(depth), ...seams(depth)];
  const side: Shape[] = [
    {
      kind: 'outline',
      points:
        c.geometry && customLayer(c, 'side')
          ? Geo.flatten(c.geometry.side, 0.008).map((p) => [p.x, height - p.y])
          : profile.map((p) => [p.y, height - p.z]),
    },
  ];
  const playerIndex = 2 + (profile.length - anchors.length);
  for (const [i, p] of profile.entries()) {
    const kind = i === playerIndex || i === playerIndex + 1 ? 'ledge' : 'seam';
    if (left !== null && right !== null) {
      front.push({
        kind,
        points: [
          [left, height - p.z],
          [width - right, height - p.z],
        ],
      });
      plan.push({
        kind,
        points: [
          [left, p.y],
          [width - right, p.y],
        ],
      });
    }
  }
  const player = anchors[2],
    rear = anchors[3];
  if (player && rear)
    side.push({
      kind: 'ledge',
      points: [
        [player.y, height - player.z],
        [rear.y, height - rear.z],
      ],
    });
  return (
    paragraph(
      'Shell reference only. Dashed lines project station and stock boundaries. Teal marks both ends of the control ledge. Each view has its own scale bar and equal scale on both axes. Read the labeled dimensions, since printers can resize the page.',
    ) +
    '<div class="views">' +
    figure('Front · width × height', 'front', front, unit) +
    figure('Side · rear at left · ledge pitch ' + degrees(pitch), 'side', side, unit) +
    figure('Plan · player at bottom', 'plan', plan, unit) +
    '</div>'
  );
}

export function slopeViews(c: Cabinet, fit: Fit, unit: Unit) {
  const m = measurements(unit).length;
  return controllerSections(c, fit)
    .map(({ label, mount, play, mountPitch, sourcePitch, pitch, layer }, i) => {
      const shapes: Shape[] = [];
      if (mount.front)
        shapes.push({
          kind: 'mount',
          points: [
            [mount.rear.y, -mount.rear.z],
            [mount.front.y, -mount.front.z],
          ],
        });
      if (play?.front)
        shapes.push({
          kind: 'play',
          points: [
            [play.rear.y, -play.rear.z],
            [play.front.y, -play.front.z],
          ],
        });
      const title = 'Station ' + (i + 1) + ' · ' + label;
      const rows = [
        [
          'Mount contact',
          m(mount.rearHeight),
          m(mount.frontHeight),
          m(mount.run),
          m(mount.length),
          degrees(mountPitch),
        ],
        [
          layer ? 'Playing surface' : 'Panel top',
          m(play?.rearHeight ?? null),
          m(play?.frontHeight ?? null),
          m(play?.run ?? null),
          m(play?.length ?? null),
          degrees(pitch),
        ],
      ];
      return (
        table(
          title,
          [
            'Reference',
            'Rear height',
            'Player edge height',
            'Horizontal run',
            'True length',
            'Pitch',
          ],
          rows,
        ) +
        paragraph(
          'Source pitch ' +
            degrees(sourcePitch) +
            '. ' +
            (layer
              ? 'Measurements include the top layer.'
              : 'Layer stack unconfirmed. Verify actual hand height.'),
        ) +
        (shapes.length
          ? figure(
              title + ' · side section, rear at left. Rust shows the mount. Teal shows the panel.',
              'controller',
              shapes,
              unit,
            )
          : paragraph('No measured contact or playing surface available.'))
      );
    })
    .join('');
}
