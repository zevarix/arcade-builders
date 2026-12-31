import { exportSvg, hardwarePartsSummary } from '../exports.mjs';
import { undersideProjection, type Design } from '../model.mjs';
import type { ArtProject } from './art-model.mjs';
import { catalog } from './build-parts.mjs';
import { sharedProject, type Privacy } from './build-privacy.mjs';
import { componentRevisions } from './build-revisions.mjs';
import { sourceOf } from './dock-model.mjs';
import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';
import { inspectElectronics } from './electronics-project.mjs';
import { endpoint, limits } from './electronics-guide.mjs';
import { reviewKey } from './equipment-model.mjs';
import { diagram, guideNote } from './exploded-view.mjs';
import { fitMount } from './mount-fit.mjs';
import { escapeText, measurements, paragraph, type Unit } from './plan-document.mjs';
import { inspectReview } from './review-checks.mjs';
import { reviewRevision } from './review-model.mjs';
import { shellViews } from './sheet-views.mjs';
import { wirePanels, wiringChecks } from './wire-model.mjs';
import { reportTable as table, wireSchedule } from './wire-output.mjs';

interface Sheet {
  title: string;
  body: string;
}
interface Panel {
  role: string;
  design: Design;
  digest: string;
}

// Capture and redact once, before the first drawing or fingerprint. Every
// chapter and every file in a ZIP uses this one set of installed sources.
export async function documentSource(project: ArtProject, privacy: Privacy, unit: Unit) {
  const permissions = { ...privacy };
  const p = await sharedProject(project, permissions);
  const revisions = await componentRevisions(p);
  const revision = await enclosureDigest(canonicalJson(revisions));
  const c = p.cabinet;
  const title = c?.label ?? p.design.title ?? 'Controller';
  const digest = revisions.find((v) => v.id === 'controller')?.digest;
  if (!digest) throw Error('Missing current controller revision.');
  const panels: Panel[] = [];
  const alerts: string[] = [];
  if (!c) alerts.push('Cabinet absent. The controller is a separate panel.');
  const mount = c?.mount?.source;
  if (mount?.kind === 'arcade-builders-dock') {
    for (const slot of mount.slots) {
      const { source } = sourceOf(mount, slot);
      panels.push({ role: 'Dock · ' + slot.label, design: source.design, digest: source.sha256 });
    }
    if (!mount.slots.length) alerts.push('Dock has no assigned controllers.');
  } else if (mount)
    panels.push({
      role: 'Mounted enclosure',
      design: mount.source.design,
      digest: mount.source.sha256,
    });
  if (c?.source) {
    panels.push({ role: 'Cabinet snapshot', design: c.source.design, digest: c.source.sha256 });
    if (c.source.sha256 !== digest)
      alerts.push(
        'The cabinet snapshot differs from the current controller. Keep the pinned revision with the cabinet until the replacement is reviewed.',
      );
  }
  if (!panels.some((x) => x.digest === digest))
    panels.push({ role: c ? 'Separate controller draft' : 'Controller', design: p.design, digest });
  if (c && !c.players && !c.source && !mount)
    alerts.push('No controller or station installed on the shell.');
  if (c?.equipment) {
    if (!c.equipment.review) alerts.push('Equipment review absent.');
    else if (c.equipment.review !== (await reviewKey(c)))
      alerts.push('Stale equipment review. Recheck the installation.');
  } else if (c) alerts.push('No equipment plan.');
  const review = c
    ? inspectReview(
        c,
        c.mount ? fitMount(c.shell, c.mount, c.equipment, c) : null,
        await reviewRevision(c),
      )
    : null;
  if (c && !review?.evidence.length)
    alerts.push('No shared cabinet observations. Record checks on the physical build.');
  if (review?.evidence.some((e) => !e.current))
    alerts.push('Stale cabinet observations belong to an earlier revision.');
  const targets = wirePanels(p);
  const issues = p.wiring ? wiringChecks(p.wiring, targets) : [];
  if (!p.wiring?.links.length)
    alerts.push('No assigned control leads. Complete Wiring before connecting controls.');
  if (issues.some((i) => i.level === 'conflict'))
    alerts.push('Wiring conflicts remain. Check the lead and terminal assignments.');
  const parts = catalog(p, unit);
  return {
    p,
    unit,
    permissions,
    title,
    revision,
    revisions,
    panels,
    alerts,
    review,
    targets,
    issues,
    parts,
  };
}
export type DocumentSource = Awaited<ReturnType<typeof documentSource>>;

const css = `
*{box-sizing:border-box}
body{margin:0;color:#172c3c;background:#eff3f5;font:1rem/1.48 system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:64rem;margin:auto;padding:2rem}
article,header{background:white;padding:2rem;margin-bottom:1.5rem;border-top:4px solid #266b69}
header{border-color:#193446}
h1,h2,h3{line-height:1.1;margin:.6em 0 .35em;letter-spacing:-.025em}
h1{font-size:2.3rem}h2{font-size:1.65rem}
a{color:#075c68;text-underline-offset:.2em}
nav a{display:block;padding:.36rem 0}
small{font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#26605f}
ul,ol{padding-left:1.3em}
li{margin:.35em 0}
aside{padding:.8rem;border-inline-start:4px solid #a96923;background:#fff4dc}
table{width:100%;border-collapse:collapse;table-layout:fixed;margin:1rem 0;font-size:.9em}
caption{font-weight:bold;text-align:left;padding:.5rem 0}
td,th{text-align:left;border:1px solid #bdc9ce;padding:.42em;vertical-align:top}
thead{background:#e9f2f2}
tbody th{font-weight:550}
.record td{height:3.5em}
.views{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
figure{margin:1rem 0}
.reference polygon{stroke:#263f51;stroke-width:1.5}
.reference polyline{stroke:#748995;stroke-width:1;stroke-dasharray:3 3}
.reference [data-shape="mount"]{stroke:#904312;stroke-width:3;stroke-dasharray:6 2}
.reference [data-shape="play"],.reference [data-shape="ledge"]{stroke:#006659;stroke-width:3;stroke-dasharray:none}
.labels{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:.6rem}
.labels div{border:1px dashed;padding:.65rem;break-inside:avoid}.labels b{display:block}
svg{display:block;max-width:100%;width:100%;height:auto;max-height:33rem;margin:auto}
code{font-size:.9em}
@media screen and (max-width:650px){
main{padding:.5rem}
article,header{padding:1rem}
h1{font-size:1.75rem}
.views{display:block}
table:has([data-col]) thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
table:has([data-col]),table:has([data-col]) :is(tbody,caption,tr){display:block}
tr{margin:.75em 0}
[data-col]{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.8fr);gap:1em}
[data-col]::before{content:attr(data-col);font-weight:bold}
}
@page{margin:14mm;
@bottom-left{content:"Arcade Builders  /  Rev PRINT_REVISION";font:bold 8pt sans-serif;color:#26605f}
@bottom-right{content:"Page " counter(page) " / " counter(pages);font:8pt sans-serif;color:#193446}
}
@media print{
body{font:10pt/1.35 sans-serif;background:white}
main,header,article{padding:0;margin:0;max-width:none}
article{break-before:page}
small{display:block;margin:3mm 0}
h1{font-size:21pt}h2{font-size:16pt}
h2,h3,caption{break-after:avoid}
tr,figure,svg{break-inside:avoid}
svg{max-height:85mm}
thead{display:table-header-group}
nav a{padding:.1rem}
a{color:inherit}
}
`;
export function book(source: DocumentSource, name: string, intro: string, sheets: Sheet[]) {
  const t = escapeText(name + ' · ' + source.title);
  const rev = 'Rev ' + source.revision.slice(0, 12) + ' · ' + source.unit;
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';base-uri \'none\';form-action \'none\'"><title>' +
    t +
    '</title><style>' +
    css.replace('PRINT_REVISION', source.revision.slice(0, 12)) +
    '</style></head><body><main><header><small>Arcade Builders · ' +
    rev +
    '</small><h1>' +
    t +
    '</h1>' +
    intro +
    '<aside>Planning copy. Check physical fit, stock, fasteners, ratings and service access on the actual build. Drawings scale to the page. Never drill or cut from this printout.</aside>' +
    (sheets.length
      ? '<nav aria-label="Contents"><h2>Contents</h2>' +
        sheets
          .map((v, i) => '<a href="#s' + i + '">' + (i + 1) + ' · ' + escapeText(v.title) + '</a>')
          .join('') +
        '</nav>'
      : '') +
    '</header>' +
    sheets
      .map(
        (s, i) =>
          '<article id="s' +
          i +
          '"><small>' +
          rev +
          ' · Section ' +
          (i + 1) +
          ' of ' +
          sheets.length +
          '</small><h2>' +
          escapeText(s.title) +
          '</h2>' +
          s.body +
          '</article>',
      )
      .join('') +
    '</main></body></html>'
  );
}
export function sourceRegister(s: DocumentSource) {
  return (
    s.alerts.map(paragraph).join('') +
    paragraph(
      'This revision uses the components included after sharing choices. Match these identifiers before combining sheets.',
    ) +
    table(
      'Source revisions',
      ['Component', 'SHA-256'],
      s.revisions.map((v) => [v.label, v.digest]),
    ) +
    paragraph('Source register SHA-256 · ' + s.revision)
  );
}

function art(d: Design) {
  const drawing = exportSvg(d, 'clearance');
  const numbers = d.parts
    .map((q, i) => {
      const r = Math.min(q.diameter * 0.38, Math.max(d.panel.width, d.panel.depth) * 0.026);
      const size = r * (i < 9 ? 1.3 : i < 99 ? 1 : 0.78);
      return (
        '<g transform="translate(' +
        q.x +
        ' ' +
        q.y +
        ')"><title>' +
        escapeText(q.label) +
        '</title><circle r="' +
        r +
        '" fill="#193446"/><text y="' +
        size * 0.35 +
        '" text-anchor="middle" font-size="' +
        size +
        '" font-weight="bold" fill="white">' +
        (i + 1) +
        '</text></g>'
      );
    })
    .join('');
  return drawing.slice(drawing.indexOf('<svg'), drawing.lastIndexOf('</svg>')) + numbers + '</svg>';
}
export function stationSheets(s: DocumentSource): Sheet[] {
  const m = measurements(s.unit).length;
  return (s.p.cabinet?.players?.stations ?? []).map((station) => {
    const digest = s.revisions.find((r) => r.id === 'station:' + station.id)?.digest;
    return {
      title: 'Station · ' + station.label,
      body:
        paragraph(
          'Revision ' +
            (digest?.slice(0, 12) ?? 'unknown') +
            ' · station position X / up ' +
            m(station.x) +
            ' / ' +
            m(station.up) +
            ' · rotation ' +
            (station.angle === null ? 'unknown' : station.angle + '°'),
        ) +
        paragraph(
          'These are local control positions and control diameters. Confirm the station orientation, actual cutouts and clearances on the installed panel. The separate controller drill drawing does not apply to these controls.',
        ) +
        table(
          'Station controls',
          ['Control', 'Assignment', 'Local X / up', 'Diameter', 'Depth'],
          station.controls.map((q) => [
            q.label,
            q.assignment,
            m(q.x) + ' / ' + m(q.up),
            m(q.diameter),
            m(q.depth),
          ]),
        ),
    };
  });
}
export function panelSheet({ role, design, digest }: Panel, unit: Unit) {
  const m = measurements(unit).length;
  const p = design.panel;
  const hardware = hardwarePartsSummary(design);
  const projection = undersideProjection(design);
  return {
    title: role,
    body:
      paragraph('Panel revision · ' + digest) +
      paragraph(
        [m(p.width), m(p.depth), m(p.thickness)].join(' × ') +
          ' · Mark the player edge before turning the panel over. Check the part centers and underside against the actual hardware.',
      ) +
      '<figure>' +
      art(design) +
      '<figcaption>Panel from above. Numbered markers locate centers only. Unknown underside footprints · ' +
      projection.missing +
      '. Verify each opening before drilling.</figcaption></figure>' +
      projection.warnings.map(paragraph).join('') +
      table(
        'Control hardware',
        ['Control', 'Center X / Y', 'Opening', 'Hardware or type'],
        design.parts.map((q, i) => [
          i + 1 + ' · ' + q.label,
          m(q.x) + ' / ' + m(q.y),
          m(q.hole),
          q.hardwareProfileId ?? q.deckReference?.profileId ?? q.kind,
        ]),
      ) +
      table(
        'Hardware for profiled buttons',
        ['Part', 'Source', 'Count'],
        [
          ...hardware.printed.map((v) => [v.name, 'Print', String(v.qty)]),
          ...hardware.purchased.map((v) => [
            v.name,
            v.optional ? 'Optional' : 'Purchase',
            String(v.qty),
          ]),
        ],
      ),
  };
}

function assembly(s: DocumentSource) {
  const g = s.parts.drawing;
  const shell = g.parts.filter((q) => /^\d+$/.test(q.code));
  const steps: Sheet[] = [];
  for (const [index, step] of g.steps.entries()) {
    // Keep callouts and their key together. The plain shell provides context
    // without replicating every control and peripheral in every SVG.
    for (let at = 0; at < Math.max(1, step.parts.length); at += 7) {
      const group = step.parts.slice(at, at + 7);
      const parts = [...shell, ...group.filter((q) => !shell.includes(q))];
      steps.push({
        title: 'Step ' + (index + 1) + ' · ' + step.title + (at ? ' (continued)' : ''),
        body:
          paragraph(step.action) +
          diagram(
            { ...g, parts },
            84,
            index === g.steps.length - 1 ? 145 : 32,
            group.map((q) => q.code),
          ) +
          table(
            'Pair each drawing number with the physical part',
            ['Part', 'Fitting checks'],
            group.map((v) => [v.code + ' · ' + v.name, v.detail]),
          ) +
          (at ? '' : step.checks.map(paragraph).join('')),
      });
    }
  }
  return steps;
}

function connections(s: DocumentSource) {
  const w = s.p.wiring,
    e = s.p.cabinet?.electronics,
    c = s.p.cabinet;
  const rows = w ? wireSchedule(w, s.targets, s.unit) : [];
  return (
    paragraph(
      'Work with power disconnected. Label both ends of each lead. Match the physical terminal and connector to the board revision. Check continuity, grounds and polarity before testing each input.',
    ) +
    paragraph(limits) +
    (w
      ? table(
          'Installed encoders',
          ['Board', 'Revision', 'Firmware', 'Numbering'],
          w.boards.map((b) => [
            b.name,
            b.revision || 'Unknown',
            b.firmware || 'Unknown',
            b.order || 'Unknown',
          ]),
        )
      : '') +
    (rows.length
      ? table(
          'Connections · run plus slack in ' + s.unit,
          ['Lead', 'Panel and control', 'Destination', 'Total'],
          rows.map((r) => [
            '#' + r.n + ' · ' + r.link.tag,
            r.panel + ' · ' + r.control,
            r.destination + ' · ' + r.pin,
            r.total,
          ]),
        )
      : paragraph('No control leads assigned.')) +
    table(
      'Wiring review',
      ['Status', 'Follow-up'],
      s.issues.filter((i) => i.level !== 'note').map((i) => [i.level, i.message]),
    ) +
    (e && c
      ? table(
          'Cabinet leads',
          ['Lead', 'From', 'To', 'Connector'],
          e.leads.map((l) => [
            l.label,
            endpoint(e, l.from, l.fromPort),
            endpoint(e, l.to, l.toPort),
            l.connector || 'Unknown',
          ]),
        ) +
        table(
          'Electronics review',
          ['Status', 'Follow-up'],
          inspectElectronics(c, e, w)
            .filter((i) => i.level !== 'note')
            .map((i) => [i.level, i.message]),
        )
      : '')
  );
}

function inspection(s: DocumentSource) {
  const checks = [
    'Panel dimensions, orientation and material',
    'Control centers, fasteners and tool access',
    'Underside and moving hardware clearance',
    ...(s.p.cabinet
      ? [
          'Squareness, support, restraint and load',
          'Display and equipment travel',
          'Airflow and operating temperatures',
          'Connector access and removal paths',
        ]
      : []),
    'Continuity, polarity and interface checks',
    'Control mapping and play trial',
    'Corrections, retest and sign-off',
  ];
  return (
    paragraph(
      'Record the prototype, date, inspector and instruments. Mark unknowns and exclusions explicitly. Repeat these checks after replacing a part.',
    ) +
    '<div class="record">' +
    table(
      'Inspection sheet · ' + s.revision.slice(0, 12),
      ['Check', 'Measured result and units', 'Evidence and follow-up'],
      checks.map((name) => [name, '', '']),
    ) +
    '</div>'
  );
}
export function assemblyManual(s: DocumentSource) {
  const c = s.p.cabinet;
  const g = s.parts.drawing;
  const open =
    s.review?.findings.filter(
      (r) => r.status === 'conflict' || r.status === 'possible conflict' || r.status === 'unknown',
    ) ?? [];
  const sections: Sheet[] = [
    { title: 'Match the build', body: sourceRegister(s) },
    {
      title: 'Tools and preparation',
      body:
        paragraph(
          'Gather a square, tape measure, calipers, clamps and drivers that fit the selected hardware. Have labels, the matching connector tools and a continuity tester ready.',
        ) +
        paragraph(
          'Lay the parts out by drawing number. Mark inside faces and the player edge. Verify stock thickness, measure the actual hardware and dry-fit scrap before committing to a cut.',
        ) +
        paragraph('Outside dimensions · ' + g.outside) +
        paragraph(guideNote) +
        (c ? shellViews(c, s.unit) : ''),
    },
    {
      title: 'Hardware and parts',
      body: table(
        'Match the part code and revision to the drawing',
        ['Code · part', 'Quantity', 'Revision', 'Location or mount'],
        s.parts.parts.map((v) => [
          v.code + ' · ' + v.name,
          v.reference ? 'Reference' : String(v.quantity),
          v.revision,
          v.mount,
        ]),
      ),
    },
    ...assembly(s),
    ...stationSheets(s),
    ...s.panels.map((v) => panelSheet(v, s.unit)),
    { title: 'Wiring and checks', body: connections(s) },
    {
      title: 'Service and open checks',
      body:
        g.service.map(paragraph).join('') +
        paragraph(
          'Keep a copy of these sheets with the matching build. Log changes by part number and check the revision before reassembly.',
        ) +
        table(
          'Cabinet review',
          ['Status', 'Item', 'Follow-up'],
          open.map((v) => [v.status, v.pair, v.next]),
        ),
    },
    { title: 'Physical inspection', body: inspection(s) },
  ];
  return book(
    s,
    'Assembly manual',
    paragraph(
      'Use the numbered sequence for this build. Follow the fitted parts list and verify each printed section has the same revision. Mark up the inspection sheet during the physical trial.',
    ),
    sections,
  );
}
