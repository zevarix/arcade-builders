import { hardwareFigures } from './accessory-detail.mjs';
import { accessoryChecks } from './accessory-checks.mjs';
import {
  casterBrakes,
  accessoryCuts,
  accessoryFaces,
  accessoryLabels,
  mounting,
} from './accessory-model.mjs';
import { accessoryAnchor, accessoryGeometry } from './accessory-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { cabinetCodec, type Cabinet } from './cabinet-model.mjs';
import { enclosureDigest } from './enclosure-model.mjs';
import {
  documentHtml,
  paragraph,
  section,
  table,
  measurements,
  type Unit,
} from './plan-document.mjs';
import { trimSchedule } from './trim-geometry.mjs';
import { finishes } from './trim-model.mjs';

export function partsContent(c: Cabinet, unit: Unit) {
  const { length: m, box } = measurements(unit);
  const rows = c.accessories ?? [];
  const size = (a: number | null, b: number | null) => m(a) + ' × ' + m(b);
  const value = (n: number | null, u = '') => (n === null ? 'Unknown' : n + u);
  const names = new Map(rows.map((r, i) => [r.id, i + 1 + ' · ' + r.label]));
  const name = (id: string) => names.get(id) ?? 'Cabinet';
  const edges = trimSchedule(c);
  const intro =
    paragraph(
      'Editable examples and user measurements. Check against drawings and samples. Verify wiring, clearances and load ratings independently. The preview cannot qualify electrical safety or acoustic performance.',
    ) +
    paragraph(
      'Centers are across / up / inset, relative to the chosen face. Side faces measure from the rear. Floor locations measure forward from the front of the base. Deck and top locations measure from the rear edge. Interior positions use left / shell base / rear. The floor sits below the shell base by the surface height plus the tallest known loaded support height. Openings and holes are listed separately from appearance.',
    );
  const appearance = table(
    'Appearance and placement',
    ['Part', 'Kind and face', 'Center', 'Outer footprint', 'Out / in', 'Mount'],
    rows.map((p) => {
      const a = accessoryAnchor(c, p);
      return [
        name(p.id),
        accessoryLabels[p.kind] + ' · ' + accessoryFaces[p.face] + ' · ' + p.color,
        a ? [a.x, a.up, a.inset].map(m).join(' / ') : 'Unknown',
        size(p.width, p.height),
        m(p.projection) + ' / ' + m(p.depth),
        mounting[p.mount] + (p.owned ? ' · Owned' : ''),
      ];
    }),
  );
  const cuts = table(
    'Panel operations · measured requests only',
    ['Part', 'Feature', 'Center across / up', 'Size'],
    rows.flatMap((p) => {
      const a = accessoryAnchor(c, p);
      const features = accessoryCuts(p);
      const entries = features.map((f) => [
        name(p.id),
        f.kind,
        a ? m(a.x + f.x) + ' / ' + m(a.up + f.y) : 'Unresolved',
        f.kind === 'opening' ? size(f.width, f.height) : 'Ø ' + m(f.width),
      ]);
      if (!entries.length) entries.push([name(p.id), 'No measured cuts', '—', '—']);
      return entries;
    }),
  );
  const clear = table(
    'Body and access envelopes',
    ['Part', 'Region', 'World bounds'],
    rows.flatMap((p) => {
      const g = accessoryGeometry(c, p);
      if (!g) return [[name(p.id), 'Placement unknown', 'Unknown']];
      return [
        { role: 'Outside', points: g.outside },
        { role: 'Inside', points: g.inside },
        ...g.spaces,
      ].map((s) => [
        name(p.id),
        s.role,
        s.points.length
          ? box(bounds(s.points))
          : (s.role === 'Inside' ? p.depth : p.projection) === 0
            ? 'None · ' + m(0)
            : 'Unknown',
      ]);
    }),
  );
  const details = table(
    'Service and hardware',
    [
      'Part',
      'Clearance / cable / vent',
      'Removal / travel / swing',
      'Retention and route',
      'Additional measurements',
    ],
    rows.map((p) => [
      name(p.id),
      [p.clearance, p.cable, p.vent].map(m).join(' / '),
      p.removal + ' / ' + m(p.pull) + ' / ' + value(p.swing, '°'),
      [p.retention, p.connector, p.route].filter(Boolean).join(' · ') || 'Unknown',
      [
        ['Mechanisms', value(p.mechanisms)],
        ['Cash box', m(p.boxDepth)],
        ['Lock', m(p.kind === 'caster' ? null : p.lockSpace)],
        ['Active', size(p.activeWidth, p.activeHeight)],
        ['Bezel', m(p.bezel)],
        ['Border', m(p.border)],
        ['Player distance', m(p.playerDistance)],
        ['Eye height', m(p.eyeHeight)],
        ['Reach', m(p.reach)],
        ['Load', value(p.load, ' lb')],
        ['Rating', value(p.rating, ' lb')],
        ['Adjustment', m(p.adjust)],
      ]
        .filter(([, v]) => v !== 'Unknown' && v !== 'Unknown × Unknown')
        .map((pair) => pair.join(' '))
        .join(' · ') || '—',
    ]),
  );
  const casters = rows.filter((p) => p.kind === 'caster');
  const rolling = casters.length
    ? table(
        'Casters · verify swivel, brake action, access and loads in person',
        [
          'Part',
          'Brake type',
          'Loaded height / inset',
          'Swivel clearance / brake access',
          'Load evidence',
        ],
        casters.map((p) => [
          name(p.id),
          casterBrakes[p.brake ?? 'unknown'],
          m(p.projection) + ' / ' + m(p.inset),
          m(p.clearance) + ' / ' + (p.brake === 'none' ? 'Not applicable' : m(p.lockSpace)),
          p.loadNote?.trim() ? p.loadNote : 'Unknown',
        ]),
      )
    : '';
  const lights = table(
    'Lighting',
    [
      'Part',
      'Group / control',
      'Profile / software',
      'Length',
      'First channel / count',
      'Load / capacity',
    ],
    rows
      .filter((p) => p.lighting !== 'off' || ['led', 'driver', 'strip', 'supply'].includes(p.kind))
      .map((p) => [
        name(p.id),
        [p.group, p.control].filter(Boolean).join(' / ') || 'Unassigned',
        [p.lighting, p.profile, p.software, p.reducedMotion ? 'Reduced motion' : '']
          .filter(Boolean)
          .join(' · '),
        m(p.stripLength),
        value(p.channel) + ' / ' + value(p.channels),
        value(p.amps, ' A') + ' / ' + value(p.capacity, ' A'),
      ]),
  );
  const edgeRows = table(
    'Edge schedule',
    [
      'Edge',
      'Finish / width / stock',
      'Runs from start',
      'Straight / arc',
      'Joins / waste',
      'Purchase',
    ],
    edges.map((t) => {
      const r = t.run;
      return [
        t.name,
        finishes[r.finish] + ' ' + r.color + ' · ' + m(r.width) + ' / ' + m(r.stock),
        t.spans.map((s) => m(s.from) + ' → ' + m(s.to)).join(', ') || '—',
        m(t.straight) + ' / ' + m(t.arc),
        value(t.joins) + ' / ' + value(r.waste, '%'),
        m(t.purchase) + (t.count === null ? '' : ' · ' + t.count + ' × ' + m(r.piece)),
      ];
    }),
  );
  const grooves = table(
    'Requested slots',
    ['Edge', 'Width / depth', 'Center from outside'],
    edges
      .filter((t) => t.run.groove)
      .map((t) => [
        t.name,
        t.groove ? size(t.run.slotWidth, t.run.slotDepth) : 'Unresolved',
        m(t.run.offset),
      ]),
  );
  const checks = table(
    'Items to review',
    ['Part', 'Status', 'Observation'],
    [
      ...accessoryChecks(c).map((q) => [name(q.id), q.level, q.message]),
      ...edges.flatMap((t) => t.issues.map((issue) => [t.name, 'Review', issue])),
    ],
  );
  return (
    intro +
    appearance +
    cuts +
    section('Fit and service') +
    clear +
    details +
    rolling +
    hardwareFigures(rows, unit) +
    lights +
    edgeRows +
    grooves +
    checks
  );
}
export async function partsPlan(c: Cabinet, unit: Unit) {
  const digest = await enclosureDigest((await cabinetCodec.serialize(c)).trimEnd());
  return documentHtml('cabinet', c.label, digest, unit, partsContent(c, unit));
}
export async function downloadParts(c: Cabinet, unit: Unit) {
  const { download } = await import('./downloads.mjs');
  download(await partsPlan(c, unit), 'text/html;charset=utf-8', 'cabinet-parts.html');
}
