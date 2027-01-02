import { drawingMode, drawingSizes } from './ready-presence.mjs';
import { outlinePlan } from './outline-plan.mjs';
import {
  cabinetCodec,
  inspectShell,
  profileNames,
  fields,
  isField,
  type Cabinet,
} from './cabinet-model.mjs';
import { enclosureDigest } from './enclosure-model.mjs';
import {
  documentHtml,
  facts,
  measurements,
  paragraph,
  section,
  table,
  type Unit,
} from './plan-document.mjs';
import { fitMount, transform, type Fit } from './mount-fit.mjs';
import { reviewGeometry, cabinetDimensions } from './review-geometry.mjs';
import { supportPrompt } from './series-model.mjs';
import { inspectReview, studySourcePrefix } from './review-checks.mjs';
import { reviewRevision } from './review-model.mjs';
import {
  boardSockets,
  boardRoutes,
  profiles,
  mountingCenters,
  socketLabel,
} from './pcb-profile.mjs';
import { inspectEquipment, stockConflicts } from './equipment-checks.mjs';
import { reviewKey, type Body } from './equipment-model.mjs';
import { textures } from './surface-model.mjs';
import { stockSchedule } from './construction-stock.mjs';
import { seriesPlan } from './series-fit.mjs';
import { structuralSchedule } from './structure-geometry.mjs';
import { standPlan } from './display-stand-plan.mjs';
import { assemblyChecks, buildSequence } from './sheet-build.mjs';
import { baseHeight, degrees, shellViews, slopeViews } from './sheet-views.mjs';

const style = `.recovery{display:inline-block;background:#005d52;color:white;line-height:1.4;font-weight:650;padding:.75rem 1rem;border-radius:.3rem;text-decoration:none}.recovery:hover,.recovery:focus{text-decoration:underline}.reference{margin-block:.75rem;display:block}.reference svg{height:auto;width:100%;max-width:29rem;margin-inline:auto;font-size:16px;fill:#172b39}.reference polyline{stroke:#748995;stroke-width:1;stroke-dasharray:3 3}.reference [data-shape="mount"]{stroke:#904312;stroke-width:3;stroke-dasharray:6 2}.reference :is([data-shape=play],[data-shape=ledge]){stroke:#006659;stroke-width:3;stroke-dasharray:none}@media print{.recovery{display:none}.reference{margin-block:1%;width:66%;break-inside:avoid}.views .reference{display:inline-block;width:48%}.reference svg{max-height:78mm}}`;

type Length = (n: number | null) => string;
const size = (m: Length, ...numbers: (number | null)[]) => numbers.map(m).join(' × ');
function basis(c: Cabinet, m: Length, fit: Fit | null) {
  const { profile, anchors, inside, pitch, length, run } = inspectShell(c.shell);
  const labels = profileNames(c.shell);
  const source = c.review?.source.trim();
  const baseFront = anchors[1],
    player = anchors[2];
  const floor = baseHeight(c);
  const missing = Object.entries(c.shell).flatMap(([key, v]) =>
    v === null && isField(key) ? [[fields[key], 'Unknown']] : [],
  );
  return (
    section('Shell and datums') +
    (source?.startsWith(studySourcePrefix)
      ? paragraph('Starting dimensions only. Measure before cutting. ' + source)
      : '') +
    facts([
      ['Cabinet ID', c.id],
      ['Schema', 'Cabinet v' + c.schemaVersion],
      ...cabinetDimensions(c, reviewGeometry(c, fit).assembled, m),
      ['Between side sheets', m(inside)],
      ['Base above floor', m(floor)],
      ['Ledge pitch', degrees(pitch)],
      ['Horizontal run', m(run)],
      ['Player edge beyond base front', m(player && baseFront ? player.y - baseFront.y : null)],
      ['Along the ledge', m(length)],
    ]) +
    paragraph(
      'Assembled in playing position with attached supports. ≥ marks a minimum. Origin at rear left under the shell. Floor heights include support and loaded lift. Positive pitch slopes down toward the player. Negative projection puts the player edge behind the base front.',
    ) +
    table('Missing shell dimensions', ['Field', 'Status'], missing) +
    table(
      'Side profile in perimeter order',
      ['Station', 'Y from rear', 'Z from base', 'Above floor'],
      profile.map(({ y, z }, i) => [
        i + 1 + ' · ' + labels[i],
        m(y),
        m(z),
        m(floor === null ? null : z + floor),
      ]),
    )
  );
}

export { stockSchedule };
function stock(
  c: Cabinet,
  fit: Fit | null,
  m: Length,
  schedule: ReturnType<typeof stockSchedule>,
  referenceOnly: boolean,
) {
  const rows = schedule.map(({ key, label, width, span, thickness }) => {
    const face = c.surfaces?.faces[key];
    return [
      label,
      '1',
      size(m, width, span),
      m(thickness),
      face ? textures[face.texture] + (face.color ? ' · ' + face.color : '') : 'Unspecified',
    ];
  });
  for (const item of fit?.items ?? []) {
    const p = item.e.source.design.panel;
    rows.push([
      item.label + ' · controller',
      '1',
      size(m, p.width, p.depth),
      m(p.thickness),
      item.finished ? 'Check layer schedule' : 'Layer stack unknown',
    ]);
  }
  const d = c.equipment?.display,
    cover = d?.cover,
    sign = c.equipment?.marquee;
  const openings: string[][] = [];
  if (d)
    openings.push([
      'Active image',
      size(m, d.active.width, d.active.height),
      m(d.active.x),
      m(d.active.up),
    ]);
  if (cover) {
    rows.push([
      'Bezel cover',
      '1',
      size(m, cover.size.width, cover.size.height),
      m(cover.thickness),
      'Confirm retention',
    ]);
    openings.push([
      'Bezel opening',
      size(m, cover.opening.width, cover.opening.height),
      m(cover.opening.x),
      m(cover.opening.up),
    ]);
  }
  if (sign) {
    const ins = sign[sign.mode];
    rows.push([
      sign.mode === 'screen' ? 'Marquee display' : 'Printed marquee',
      '1',
      size(m, ins.width, ins.height),
      m(ins.depth),
      'Insert depth',
    ]);
  }
  return (
    section('Nominal shell and opening references') +
    paragraph(
      'Sides use bounding dimensions. Finished stock depends on layers, joints and trim. Inserts can replace faces.',
    ) +
    (referenceOnly
      ? table('Drawing dimensions', ['Face or item', 'Nominal width × span'], drawingSizes(rows))
      : table(
          'Shell and fitted components',
          ['Face or item', 'Qty', 'Width × span', 'Thickness', 'Finish or basis'],
          rows,
        )) +
    table(
      'Display face · centers from housing center',
      ['Area', 'Width × height', 'Right', 'Up'],
      openings,
    ) +
    (d && !cover
      ? paragraph('Bezel and cutout unknown. An active image alone gives no opening size.')
      : '')
  );
}

function equipment(c: Cabinet, m: Length) {
  const e = c.equipment;
  if (!e)
    return paragraph(
      'No equipment measurements entered. Verify the display, marquee and internal clearances.',
    );
  const rows: string[][] = [];
  function row(name: string, id: string, b: Body) {
    rows.push([
      name,
      id,
      size(m, b.width, b.height, b.depth),
      [b.x, b.y, b.z].map(m).join(' / '),
      degrees(b.tilt),
    ]);
  }
  if (e.display)
    row(
      e.display.external ? 'Freestanding display' : 'Display',
      e.display.model || 'Unspecified',
      e.display.body,
    );
  if (e.marquee) row('Marquee', e.marquee.mode, e.marquee.body);
  for (const part of e.modules) row(part.label, part.id, part.body);
  const boards = e.boards ?? [];
  const xy = ({ x, y }: { x: number; y: number }) => '(' + m(x) + ', ' + m(y) + ')';
  const values = (...dimensions: (number | null)[]) => dimensions.map(m).join(' / ');
  return (
    table(
      'Equipment · shell coordinates',
      ['Item', 'Model or ID', 'W × H × D', 'Center X / Y / Z', 'Tilt'],
      rows,
    ) +
    paragraph(
      'Equipment source · ' +
        (e.source || 'Unspecified') +
        '. Dimensions locate the center of the front face.',
    ) +
    table(
      'Controller boards · shell coordinates',
      [
        'Board and clockwise turn',
        'Bare left / rear / underside',
        'Mount centers (X, Y)',
        'USB axes at bare edge (X, Y)',
      ],
      boards.map((b) => [
        b.label + ' · ' + profiles[b.profile].title + ' · ' + b.turn + '°',
        values(b.x, b.y, b.z),
        mountingCenters(b).map(xy).join(', ') || 'Unverified — measure physical PCB',
        boardSockets(b)
          .map((p) => socketLabel(p.type) + ' ' + p.side + ' ' + xy(p))
          .join(', ') || 'Solder pads / external breakout required',
      ]),
    ) +
    table(
      'Check the fitted board and connectors before drilling',
      [
        'Board',
        'Rise / drop',
        'Source overhangs L / R / rear / front',
        'Post height / diameter',
        'Plug / bend',
        'Lift',
      ],
      boards.map((b) => [
        b.label + ' · ' + b.id,
        values(b.rise, b.drop),
        values(b.left, b.right, b.rear, b.front),
        values(b.postHeight, b.postWidth),
        boardRoutes(b)
          .map((r) => r.port + ' ' + r.face + ' ' + values(r.plug, r.bend))
          .join(', ') || 'Solder pads / external breakout required',
        m(b.lift),
      ]),
    ) +
    standPlan(c, m)
  );
}

function controllers(c: Cabinet, fit: Fit | null, m: Length, unit: Unit) {
  const heading = section('Controller placement');
  const mount = c.mount;
  if (!mount) {
    if (!c.source || !c.surfaces?.preview)
      return (
        heading +
        paragraph(
          'No separately mounted controller or dock. Confirm contact, restraints and access before building.',
        )
      );
    const p = c.source.design.panel;
    const floor = baseHeight(c),
      { pitch } = inspectShell(c.shell),
      { rear } = c.shell;
    const height = (y: number) =>
      floor === null || pitch === null || rear === null
        ? null
        : floor + rear + transform({ x: 0, y: 0, z: 0 }, pitch, { x: 0, y, z: p.thickness }).z;
    return (
      heading +
      paragraph(
        'Visual snapshot only. The panel rests on the ledge in this preview. Its actual mount, supporting layers and playing height remain unverified.',
      ) +
      facts([
        ['Panel W × D × T', size(m, p.width, p.depth, p.thickness)],
        ['Pitch', degrees(pitch)],
        ['Horizontal run', m(pitch === null ? null : p.depth * Math.cos((pitch * Math.PI) / 180))],
        ['Rear / player edge above floor', m(height(0)) + ' / ' + m(height(p.depth))],
      ])
    );
  }
  if (!fit)
    return heading + paragraph('Controller placement unresolved. Complete the ledge dimensions.');
  const offset = baseHeight(c);
  const { origin, angle, depth } = fit;
  const other = depth === null ? null : transform(origin, angle, { x: 0, y: depth, z: 0 });
  return (
    heading +
    paragraph(
      'Station heights are vertical distances from the floor. The mount follows the contact face at each origin. True length follows the slope. Compare panel, finish and physical hand heights separately.',
    ) +
    facts([
      ['Mount origin X / Y / Z', [origin.x, origin.y, origin.z].map(m).join(' / ')],
      ['Mount pitch', degrees(angle)],
      ['True depth', m(depth)],
      ['Mount run', m(other ? other.y - origin.y : null)],
      ['Rear above floor', m(offset === null ? null : offset + origin.z)],
      ['Player edge above floor', m(offset === null || !other ? null : offset + other.z)],
      ['Support', mount.support],
      ['Restraint', mount.restraint],
      ['Target playing pitch', degrees(mount.target)],
      ['Available width', m(fit.width.available)],
      ['Required width', m(fit.width.needed)],
      ['Spare width', m(fit.width.spare)],
    ]) +
    slopeViews(c, fit, unit)
  );
}

export async function digitalReview(
  c: Cabinet,
  fit: Fit | null,
  m: Length,
  includeFindings = true,
) {
  const revision = await reviewRevision(c);
  const report = inspectReview(c, fit, revision);
  const items: string[][] = [];
  const versions: string[][] = [];
  const unresolved = (name: string, detail: string) => items.push([name, 'Unknown', detail]);
  if (c.source)
    versions.push(['Controller snapshot', c.source.design.title ?? 'Controller', c.source.sha256]);
  if (c.mount) {
    versions.push(['Mount', c.mount.source.kind, c.mount.digest]);
    if (c.mount.source.kind === 'arcade-builders-dock')
      for (const slot of c.mount.source.slots)
        versions.push(['Dock slot · ' + slot.label, slot.id, slot.digest]);
    if (!fit) unresolved('Mount', 'Finish the ledge placement.');
    if (c.mount.support !== 'measured')
      items.push(['Support', c.mount.support, 'Check bearing area on the actual rails.']);
    if (c.mount.restraint !== 'secured')
      items.push([
        'Restraint',
        c.mount.restraint,
        'Check retention and sliding at the installed pitch.',
      ]);
  }
  if (fit) {
    for (const [name, gap] of [
      ['Left rail', fit.width.left],
      ['Right rail', fit.width.right],
      ['Between stations', fit.width.between],
      ['Overall width', fit.width.spare],
      ['Ledge front', fit.front],
      ['Ledge rear', fit.rear],
    ] as const) {
      if (name === 'Between stations' && fit.items.length === 1) continue;
      if (gap === null) unresolved(name, 'Measure the opening and allowances.');
      else if (gap < -1e-8) items.push([name, 'Conflict', 'Short by ' + m(-gap)]);
    }
    if (fit.incompatible)
      items.push(['Pitch', 'Conflict', 'Different source slopes prevent a shared playing angle.']);
    for (const it of fit.items) {
      versions.push(['Mounted panel · ' + it.label, it.e.id, it.e.source.sha256]);
      for (const note of new Set(it.unknown)) unresolved(it.label, note);
      for (const note of new Set(it.warnings)) items.push([it.label, 'Check', note]);
      for (const hit of it.hits)
        items.push([
          it.label + ' · ' + hit.action,
          'Possible conflict',
          hit.part +
            ' / ' +
            hit.target +
            ' · ' +
            Number((hit.fraction * 100).toFixed(2)) +
            '% travel',
        ]);
    }
  }
  for (const issue of stockConflicts(c, c.shell))
    items.push([issue.name, 'Conflict', 'Width exceeds opening by ' + m(issue.short)]);
  if (c.equipment) {
    const key = await reviewKey(c);
    versions.push([
      'Equipment and placement',
      !c.equipment.review
        ? 'Unrecorded'
        : key === c.equipment.review
          ? 'Matches recorded geometry'
          : 'Changed since review',
      key,
    ]);
    for (const item of inspectEquipment(c.shell, c.equipment, fit, !!c.mount, c)) {
      if (item.status === 'within entered limits') continue;
      items.push([
        item.label,
        item.status,
        item.gap === undefined
          ? 'Check equipment and service dimensions.'
          : 'Gap ' + m(item.gap) + ' · limit ' + m(item.limit ?? null),
      ]);
    }
  }
  if (c.review) versions.push(['Review', 'Geometry and settings', revision]);
  if (includeFindings)
    for (const finding of report.findings) {
      if (finding.status === 'within entered limits' || finding.status === 'not applicable')
        continue;
      items.push([finding.pair, finding.status, finding.next]);
    }
  return { items, versions, report };
}
async function checks(c: Cabinet, fit: Fit | null, m: Length) {
  const { items, versions, report } = await digitalReview(c, fit, m);
  return (
    section('Digital checks') +
    paragraph('Inspect conflicts and unknowns. Missing checks cannot establish clearance.') +
    (items.length
      ? table('Items to verify', ['Component or pair', 'Status', 'Observation'], items)
      : paragraph('No warnings from the entered shell, equipment, mount and review data.')) +
    table(
      'Recorded observations · verify sources independently',
      ['Category', 'Record', 'Source', 'Revision'],
      report.evidence.map((e) => [
        e.item.category,
        e.item.summary,
        e.item.source,
        e.current ? 'Current' : 'Earlier revision',
      ]),
    ) +
    table('Source revisions', ['Component', 'ID or status', 'SHA-256'], versions)
  );
}

function inspection(digest: string, c: Cabinet) {
  const tasks = [
    'Date, inspector, project, prototype ID, units and instruments',
    'Side profile, control ledge, face sizes, thicknesses and openings',
    supportPrompt(c) || 'Floor support, overhang, restraint and loaded stability',
    'Mount contacts, rear and player-edge heights, pitch and grip reach',
    'Seat every controller and operate each release with neighbors installed',
    'Move screen, lid, panels and cables through full travel including stops',
    'Check tools, fasteners, ventilation, approach and service access',
    'Measure transport paths including the widest and tallest attached parts',
  ];
  return (
    '<section class="sheet">' +
    section('Physical inspection') +
    paragraph(
      'Blank record · ' +
        digest.slice(0, 12) +
        '. Log prototype measurements, limits, evidence and corrections. Mark untested or excluded items.',
    ) +
    table(
      'Field record',
      ['Check', 'Measurements and evidence', 'Result and follow-up'],
      tasks.map((t) => [t, '', '']),
    ) +
    '</section>'
  );
}

export async function cabinetSnapshot(c: Cabinet) {
  const json = await cabinetCodec.serialize(c);
  const doc = await cabinetCodec.parse(json);
  let hashed = json;
  if (doc.mount?.configurationPlans) {
    const cleanMount = { ...doc.mount };
    delete cleanMount.configurationPlans;
    hashed = await cabinetCodec.serialize({ ...doc, mount: cleanMount });
  }
  const digest = await enclosureDigest(hashed.trimEnd());
  return { json, doc, digest };
}

export async function cabinetPlan(c: Cabinet, unit: Unit, extra = '', includeEditable = true) {
  const { json, doc, digest } = await cabinetSnapshot(c);
  const fit = doc.mount ? fitMount(doc.shell, doc.mount, doc.equipment, doc) : null;
  const m = measurements(unit).length;
  const copy = includeEditable
    ? `<a class="recovery" download="cabinet-${digest.slice(0, 12)}.json" href="data:application/json;charset=utf-8,${encodeURIComponent(json)}">Save editable cabinet JSON</a>` +
      paragraph(
        'Keep the HTML and JSON. Use File → Open cabinet JSON and check the revision. Paper and PDF lose the embedded download.',
      ) +
      paragraph(
        'Includes face images and pinned measurements. Keep controller and Artwork archives for originals. History stays on this device.',
      )
    : '';
  const { referenceOnly, notice } = drawingMode(digest, includeEditable);
  const schedule = stockSchedule(doc);
  const content =
    copy +
    paragraph(notice) +
    basis(doc, m, fit) +
    shellViews(doc, unit) +
    outlinePlan(doc, unit) +
    stock(doc, fit, m, schedule, referenceOnly) +
    (referenceOnly ? '' : structuralSchedule(doc, unit)) +
    seriesPlan(doc, unit) +
    (referenceOnly ? assemblyChecks(doc, m) : buildSequence(doc, schedule, unit)) +
    equipment(doc, m) +
    controllers(doc, fit, m, unit) +
    extra +
    (await checks(doc, fit, m)) +
    inspection(digest, doc);
  return documentHtml('cabinet', doc.label, digest, unit, content, false, style);
}
export async function downloadCabinetPlan(c: Cabinet, unit: Unit, extra = '') {
  const { download } = await import('./downloads.mjs');
  download(await cabinetPlan(c, unit, extra), 'text/html;charset=utf-8', 'cabinet-plan.html');
}
