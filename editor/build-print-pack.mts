import { exportSvg } from '../exports.mjs';
import { storeZip, zipLimits, type ZipEntry } from './archive.mjs';
import type { ArtProject } from './art-model.mjs';
import { preparePlan } from './assembly-plan.mjs';
import {
  assemblyManual,
  book,
  documentSource,
  panelSheet,
  sourceRegister,
  stationSheets,
  type DocumentSource,
} from './build-manual.mjs';
import { procurement } from './build-parts.mjs';
import { privateFields, publicCopy, type Privacy } from './build-privacy.mjs';
import { costItems, costRevision } from './cost-items.mjs';
import { estimate } from './cost-model.mjs';
import { costHtml } from './cost-output.mjs';
import { sourceOf } from './dock-model.mjs';
import { buildDxfPackage, type DxfPackage } from './dxf-model.mjs';
import { electronicsGuide } from './electronics-guide.mjs';
import { enclosureDigest } from './enclosure-model.mjs';
import { escapeText, measurements, paragraph, type Unit } from './plan-document.mjs';
import { assemblyChecks } from './sheet-build.mjs';
import { cabinetPlan } from './sheet-plan.mjs';
import { shopRoute } from './ready-presence.mjs';
import { structuralSchedule } from './structure-geometry.mjs';
import { wireHarness } from './wire-harness.mjs';
import { reportTable as table, wireReport } from './wire-output.mjs';

export const options = [
  ['plans', 'Plans and wiring'],
  ['fabrication', 'Fabrication references'],
  ['labels', 'Part and wire labels'],
  ['manual', 'Assembly manual'],
  ['evidence', 'Evidence and workshop records'],
] as const;
export type DocKind = (typeof options)[number][0];

function labels(s: DocumentSource) {
  const job = s.p.workshop?.record;
  const reserved = new Set(
    job?.pieces.map((v, i) => (i < job.decisions.length ? String(i + 1) : v.id)),
  );
  if (job) reserved.add('GT');
  const cards = s.parts.parts
    .filter((v) => !v.reference && !reserved.has(v.code))
    .map(
      (v) =>
        '<div><b>' +
        escapeText(v.code + ' · ' + v.name) +
        '</b>' +
        escapeText(v.mount) +
        '<br>' +
        escapeText('Qty ' + v.quantity + ' · Part ' + v.revision) +
        '<br>Build ' +
        s.revision.slice(0, 12) +
        '</div>',
    );
  return book(
    s,
    'Part labels',
    paragraph(
      'Match component tags to the assembly drawing. These tags identify the design. Use Workshop Ready for cut sizes and stock labels.',
    ),
    [{ title: 'Parts', body: '<div class="labels">' + cards.join('') + '</div>' }],
  );
}

function evidence(s: DocumentSource, omissions: string[]) {
  const sections = [];
  const r = s.p.records;
  const c = s.p.cabinet;
  if (s.p.workshop)
    sections.push({
      title: 'Private workshop',
      body: paragraph('Workshop revision · ' + s.p.workshop.revision) + paragraph(shopRoute),
    });
  if (s.permissions.measurements) {
    const obs = s.review?.evidence ?? [];
    if (!obs.length) omissions.push('No cabinet observations recorded.');
    const devices = c?.electronics?.devices ?? [];
    if (!devices.length) omissions.push('No electronics records.');
    if (obs.length || devices.length)
      sections.push({
        title: 'Review records',
        body:
          table(
            'Cabinet observations',
            ['Category', 'Revision', 'Summary', 'Source'],
            obs.map(({ item, current }) => [
              item.category,
              (current ? 'Current' : 'Stale') + ' · ' + item.revision,
              item.summary,
              item.source,
            ]),
          ) +
          table(
            'Electronics',
            ['Device', 'Basis', 'Source'],
            devices.map((v) => [v.label, v.evidence, v.source]),
          ),
      });
  }
  if (s.permissions.notes) {
    const current = (v: { part: string; revision: string }) =>
      s.parts.parts.find((q) => q.part === v.part && q.revision === v.revision);
    const identity = (v: { part: string; revision: string; code: string; name: string }) => {
      const live = current(v);
      return live
        ? live.code +
            ' · ' +
            live.name +
            (live.code === v.code ? '' : ' (originally ' + v.code + ')')
        : 'Historical ' + v.code + ' · ' + v.name;
    };
    const status = (v: { part: string; revision: string }) =>
      current(v) ? 'Current' : 'Historical';
    if (!r?.parts.length && !r?.service.length)
      omissions.push('No part notes or service entries recorded.');
    else
      sections.push({
        title: 'Workshop log',
        body:
          table(
            'Part notes',
            ['Part', 'Revision', 'Note'],
            r.parts.map((v) => [identity(v), status(v) + ' · ' + v.revision, v.note]),
          ) +
          table(
            'Service',
            ['Date and part', 'Revision', 'Symptoms', 'Replacement', 'Checks'],
            r.service.map((v) => [
              v.date + ' · ' + identity(v),
              status(v) + ' · ' + v.revision,
              v.symptoms,
              v.replacement,
              v.checks,
            ]),
          ),
      });
  }
  if (s.permissions.costs) {
    if (!r?.purchases.length) omissions.push('No purchase records.');
    else {
      const { rows, unmatched } = procurement(s.p);
      const names = new Map(rows.map((v) => [v.line.id, v]));
      sections.push({
        title: 'Purchase records',
        body:
          table(
            'Orders',
            ['Item', 'Supplier', 'Status', 'Packs', 'Revision'],
            r.purchases.map((v) => {
              const live = names.get(v.id);
              return [
                live?.line.name ?? v.id,
                v.supplier,
                v.status,
                String(v.packs),
                (!live || live.stale ? 'Historical' : 'Current') + ' · ' + v.revision,
              ];
            }),
          ) +
          (unmatched.length
            ? paragraph('Check historical orders before applying them to a replacement part.')
            : ''),
      });
    }
  }
  return book(
    s,
    'Evidence',
    paragraph(
      'Source matches identify revisions only. Check physical evidence and repeat affected tests after changes.',
    ) +
      (!sections.length
        ? paragraph('No observations, notes or orders included. See omissions in the index.')
        : ''),
    [...sections, { title: 'Review and provenance', body: sourceRegister(s) }],
  );
}

type Add = (name: string, description: string, contents: string) => Promise<void>;

async function plans(s: DocumentSource, add: Add, omissions: string[], summary: string) {
  const { cabinet: c, wiring } = s.p;
  const unit = s.unit;
  await add(
    'panel-plans.html',
    'Controller plans',
    book(
      s,
      'Controller plans',
      paragraph('Keep each panel with the matching controller and station.'),
      [...stationSheets(s), ...s.panels.map((v) => panelSheet(v, unit))],
    ),
  );
  if (c) {
    await add('cabinet-plan.html', 'Cabinet plan', await cabinetPlan(c, unit, summary, false));
    const m = c.mount?.source;
    if (m) {
      const plan = await preparePlan(m, unit);
      await add(plan.kind + '-plan.html', m.label + ' · ' + plan.kind, plan.html);
      if (m.kind === 'arcade-builders-dock')
        for (const [i, slot] of m.slots.entries()) {
          const enclosed = await preparePlan(sourceOf(m, slot), unit);
          await add('slot-' + (i + 1) + '-plan.html', slot.label + ' · enclosure', enclosed.html);
        }
    } else omissions.push('No dock or enclosure fitted.');
    if (c.electronics) {
      const rev = s.revisions.find((v) => v.id === 'cabinet');
      if (!rev) throw Error('Missing cabinet revision.');
      await add(
        'electronics.html',
        'Electronics guide',
        electronicsGuide(c, unit, rev.digest, wiring),
      );
    } else omissions.push('No electronics plan.');
  } else omissions.push('No cabinet, electronics, dock or enclosure plans.');
  if (wiring) await add('wiring.html', 'Wiring plan', wireReport(wiring, s.targets, unit));
  else omissions.push('No wiring plan.');
}

async function fabrication(s: DocumentSource, add: Add, omissions: string[]) {
  const c = s.p.cabinet;
  if (!c) omissions.push('No cabinet stock schedule.');
  else if (!s.p.workshop)
    await add(
      'stock.html',
      'Cabinet assembly references',
      book(
        s,
        'Nominal assembly references',
        paragraph(
          'Stock decisions and cutting quantities are excluded from this drawing set. ' + shopRoute,
        ),
        [
          { title: 'Structure in the drawing', body: structuralSchedule(c, s.unit) },
          { title: 'Assembly checks', body: assemblyChecks(c, measurements(s.unit).length) },
        ],
      ),
    );
  if (c?.players?.stations.length)
    omissions.push(
      'Station drill files excluded. Use station control schedules in the plans or manual and verify mounting patterns on the actual deck. Controller drill files describe separate panels only.',
    );
  for (const [i, p] of s.panels.entries()) {
    const prefix = 'panel-' + (i + 1) + '-';
    const desc = p.role + ' · ' + p.digest.slice(0, 12);
    let pkg: DxfPackage;
    try {
      pkg = buildDxfPackage(p.design, s.unit);
    } catch (error) {
      omissions.push(
        desc +
          ' · Fabrication held. ' +
          (error instanceof Error ? error.message : 'Review geometry.'),
      );
      continue;
    }
    if (pkg.schedule.omittedOpenings.length)
      omissions.push(
        desc +
          ' · ' +
          pkg.schedule.omittedOpenings.length +
          ' unknown openings excluded. Check the schedule.',
      );
    await add(prefix + 'drill.svg', desc + ' · drill drawing', exportSvg(p.design, 'drill'));
    for (const file of pkg.files)
      await add(prefix + file.name, desc + ' · ' + file.name, file.content);
    const schedule = {
      ...pkg.schedule,
      role: p.role,
      revision: p.digest,
      files: pkg.schedule.files.map((v) => ({ ...v, name: prefix + v.name })),
    };
    await add(
      prefix + 'schedule.json',
      desc + ' · operation depths and advisories',
      JSON.stringify(schedule, null, 2),
    );
  }
}

export async function documentationPackage(
  p: ArtProject,
  privacy: Privacy,
  unit: Unit,
  selection: readonly DocKind[],
) {
  const chosen = new Set(selection);
  if (!chosen.size || options.filter(([key]) => chosen.has(key)).length !== chosen.size)
    throw Error('Select at least one valid section.');
  // Deselecting Evidence also excludes observations embedded in cabinet plans.
  const s = await documentSource(p, chosen.has('evidence') ? privacy : publicCopy(), unit);
  const omissions = [
    'Editable sources, original images, external trial files and local history stay outside this package.',
    ...options
      .filter(([key]) => !chosen.has(key))
      .map(([, title]) => title + ' excluded by choice.'),
  ];
  for (const key of ['notes', 'costs', 'measurements'] as const)
    if (!s.permissions[key]) omissions.push(privateFields[key] + ' withheld.');
  const entries: ZipEntry[] = [];
  const files: { name: string; description: string; sha256: string; bytes: number }[] = [];
  let bytes = 0;
  const encoder = new TextEncoder();
  const add: Add = async (name, description, contents) => {
    const data = encoder.encode(contents);
    bytes += data.length;
    if (bytes > zipLimits.print.bytes || entries.length >= zipLimits.print.entries)
      throw Error('Package too large. Select fewer sections.');
    entries.push({ name, data });
    files.push({ name, description, sha256: await enclosureDigest(contents), bytes: data.length });
  };
  const job = s.p.workshop;
  let summary = '';
  if (
    s.p.cabinet &&
    job &&
    (chosen.has('plans') || chosen.has('fabrication') || chosen.has('labels'))
  ) {
    const { shopDocuments } = await import('./ready-packet.mjs');
    const pages = await shopDocuments(s.p.cabinet, job.record, unit, job.revision);
    if (chosen.has('plans')) summary = pages.summary();
    if (chosen.has('fabrication')) {
      await add('stock.html', 'Private workshop · stock and assembly', pages.bench());
      await add('workshop-cuts.html', 'Private workshop · sheet cuts', pages.sequence());
    }
    if (chosen.has('labels'))
      await add('workshop-labels.html', 'Private workshop · stock labels', pages.sequence(true));
  }
  if (chosen.has('manual')) await add('assembly-manual.html', 'Assembly manual', assemblyManual(s));
  if (chosen.has('plans')) await plans(s, add, omissions, summary);
  if (chosen.has('fabrication')) await fabrication(s, add, omissions);
  if (chosen.has('labels')) {
    await add('labels.html', 'Part labels', labels(s));
    if (s.p.wiring?.links.length)
      await add(
        'wire-labels.html',
        'Harness and wire labels',
        wireHarness(s.p.wiring, s.targets, unit),
      );
    else omissions.push('No control leads to label.');
  }
  if (chosen.has('evidence')) {
    await add('evidence.html', 'Evidence and records', evidence(s, omissions));
    const b = s.p.budget;
    if (s.permissions.costs) {
      if (b)
        await add(
          'budget.html',
          'Budget',
          costHtml(b, estimate(b, costItems(s.p, b.scope), costRevision(s.p)), true),
        );
      else omissions.push('No budget recorded.');
    }
  }
  const links = files
    .map(
      (v) =>
        '<li><a href="' + v.name + '">' + escapeText(v.description) + '</a> · ' + v.name + '</li>',
    )
    .join('');
  await add(
    'index.html',
    'Package index',
    book(
      s,
      'Documentation package',
      paragraph(
        'Extract all files into one folder. Follow the links offline. Look up file sizes and SHA-256 digests in the manifest.',
      ) +
        (s.p.cabinet ? paragraph(shopRoute) : '') +
        '<ul>' +
        links +
        '<li><a href="manifest.json">Manifest</a></li></ul>',
      [
        { title: 'Omissions', body: omissions.map(paragraph).join('') },
        { title: 'Review and provenance', body: sourceRegister(s) },
      ],
    ),
  );
  await add(
    'manifest.json',
    'Manifest',
    JSON.stringify(
      {
        format: 'arcade-build-docs',
        version: 1,
        title: s.title,
        unit,
        revision: s.revision,
        revisions: s.revisions,
        selection: [...chosen],
        privacy: s.permissions,
        omissions,
        alerts: s.alerts,
        files,
      },
      null,
      2,
    ),
  );
  return storeZip(entries, 'print');
}
