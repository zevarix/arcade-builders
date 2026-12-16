import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';
import { property } from './enclosure-input.mjs';
import { validateMeasuredEnclosure } from './enclosure-measurements.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { deriveEnclosureGeometry } from './enclosure-geometry.mjs';
import { analyzeInstalledGeometry } from './enclosure-installed.mjs';
import type { PairCheck } from './enclosure-installed.mjs';
import { analyzeLayerStack } from './enclosure-layers.mjs';
import { analyzeServiceAccess } from './enclosure-service.mjs';
import { validateDock, faces } from './dock-model.mjs';
import type { Dock } from './dock-model.mjs';
import { inspectDock, extent } from './dock-checks.mjs';
import type { Check, DockReport } from './dock-checks.mjs';
import {
  measurements,
  documentHtml,
  facts,
  table,
  paragraph,
  section,
  outcome,
} from './plan-document.mjs';
import type { Measures, Unit } from './plan-document.mjs';
import { enclosureViews, dockViews } from './plan-views.mjs';

function sourceFacts(doc: MeasuredEnclosure, m: Measures) {
  const { width, depth, thickness } = doc.source.design.panel;
  return facts([
    ['Enclosure ID', doc.id],
    ['Datum', doc.datumLabel],
    ['Mounting', doc.mountingMode === 'cabinet-mounted' ? 'Fixed deck' : doc.mountingMode],
    ['Access', doc.accessStrategy],
    ['Panel along its face', [width, depth].map(m.length).join(' × ')],
    ['Panel thickness', m.length(thickness)],
    ['Frozen controller', doc.source.design.title ?? 'Untitled controller'],
    ['Panel SHA-256', doc.source.sha256],
  ]);
}
function layers(doc: MeasuredEnclosure, m: Measures) {
  const data = doc.measurements.layers;
  if (!data)
    return paragraph('No layer measurements. Total stack and local contact thickness are unknown.');
  const r = analyzeLayerStack({ ...doc, schemaVersion: 1 }, data);
  const list = [
    ...data.above.map((l) => ['Above', l.label, l.role, m.length(l.thickness), l.coverage.kind]),
    ...data.below.map((l) => ['Below', l.label, l.role, m.length(l.thickness), l.coverage.kind]),
  ];
  return (
    facts([
      ['Panel basis', data.slabInterpretation],
      ['Material', data.slabMaterial],
      ['Construction', data.construction],
      ['Full stack', m.length(r.fullStack.thickness)],
    ]) +
    paragraph(r.fullStack.message) +
    table('Layers from the slab outward', ['Side', 'Layer', 'Role', 'Stock', 'Coverage'], list) +
    table(
      'Local mounting checks',
      ['Part', 'Path', 'Remaining slab', 'Result'],
      r.clamps.map((c) => [
        c.partId,
        m.length(c.effectiveThickness),
        m.length(c.structuralRemaining),
        outcome(c.status),
      ]),
    )
  );
}
function installation(doc: MeasuredEnclosure, m: Measures) {
  const { installation: hardware, service } = doc.measurements;
  if (!hardware)
    return paragraph('Hardware, required clearance, supports and service travel unknown.');
  const base = { ...doc, schemaVersion: 1 as const };
  const r = analyzeInstalledGeometry(base, hardware);
  function pairs(title: string, items: PairCheck[]) {
    if (!items.length) return '';
    const concerns = items.filter((p) => p.status === 'unknown' || p.status === 'conflict');
    const conflicts = concerns.filter((p) => p.status === 'conflict');
    const unknown = concerns.length - conflicts.length;
    return (
      paragraph(
        title +
          ' · ' +
          items.length +
          ' comparisons · ' +
          conflicts.length +
          ' potential conflicts · ' +
          unknown +
          ' unknown.',
      ) +
      table(
        'Potential conflicts · ' + title,
        ['First ID', 'Second ID', 'Axis gap'],
        conflicts
          .slice(0, 32)
          .map((p) => [
            p.firstId,
            p.secondId,
            (p.separationAxis?.toUpperCase() ?? '') + ' ' + m.length(p.axisGap),
          ]),
      ) +
      (conflicts.length > 32
        ? paragraph(
            'Showing the first 32 conflicts here. Review the full set in the enclosure planner.',
          )
        : '')
    );
  }
  let s =
    paragraph(
      'Installation allowance · ' +
        m.length(r.allowance) +
        '. Bounds include measured equipment and clearance zones only. A negative gap indicates overlapping bounds. Pads do not establish a rigid bearing plane.',
    ) +
    (r.volumes.length
      ? table(
          'Installed bounds',
          ['Item / ID', 'Purpose', 'X / Y / Z bounds', 'Interior'],
          r.volumes.map((v) => [
            v.label + ' / ' + v.id,
            v.role + ' · ' + v.purpose,
            v.state === 'absent' ? 'Absent' : m.box(v.bounds),
            outcome(v.interior.status),
          ]),
        )
      : paragraph('No installed volumes recorded.')) +
    (r.supports.length
      ? table(
          'Support and location',
          ['Contact', 'Evidence', 'Plane gap', 'Overlap', 'Result'],
          r.supports.map((c) => [
            c.evidence.label + ' / ' + c.id,
            c.kind + ' · ' + c.evidence.state,
            m.length(c.planeGap),
            m.area(c.overlapArea),
            outcome(c.status),
          ]),
        )
      : paragraph('Rigid support unknown.')) +
    pairs('Installation', r.pairs);
  if (!service) return s + paragraph('Service motion, latch and cable evidence unknown.');
  const lid = analyzeServiceAccess(base, { installation: hardware, ...service });
  const motion = service.motion,
    c = service.cable;
  s +=
    section('Service access') +
    facts([
      [
        'Requested motion',
        !motion
          ? 'Unknown'
          : motion.kind === 'hinge'
            ? motion.style +
              ' hinge · ' +
              motion.openDegrees +
              '° about X · Y ' +
              m.length(motion.pivotY) +
              ' / Z ' +
              m.length(motion.pivotZ) +
              ' · stop ' +
              (motion.stopDegrees === null ? 'Unknown' : motion.stopDegrees + '°')
            : 'Translation · ' + [motion.dx, motion.dy, motion.dz].map(m.length).join(' / '),
      ],
      ['Latch engaged', outcome(service.latchEngaged)],
      ['Hold-open', outcome(service.holdOpen)],
      ['Pinch review', outcome(service.pinchReview)],
      ['Cable', c.state],
      ['Closed support IDs', service.closedSupportIds.join(', ') || 'Unknown'],
    ]);
  if (c.state === 'connected')
    s += facts([
      [
        'Available / required slack',
        m.length(c.availableSlack) + ' / ' + m.length(c.requiredSlack),
      ],
      ['Routed / minimum bend', m.length(c.routedBend) + ' / ' + m.length(c.minimumBend)],
      ['Strain relief', c.strainRelief],
    ]);
  return (
    s +
    table(
      'Service checks',
      ['Condition', 'Result'],
      Object.entries(lid.checks).map(([key, v]) => [
        key === 'holdOpen' ? 'Hold-open' : outcome(key),
        outcome(v),
      ]),
    ) +
    table(
      'Motion bounds',
      ['Part ID', 'Swept X / Y / Z'],
      lid.paths.map((p) => [p.id, m.box(p.swept)]),
    ) +
    pairs('Closed', lid.closed) +
    pairs('In motion', lid.sweep) +
    pairs('Open', lid.opened) +
    pairs('Release', lid.release) +
    pairs('Service', lid.service)
  );
}
function enclosurePlan(doc: MeasuredEnclosure, m: Measures) {
  const g = deriveEnclosureGeometry({ ...doc, schemaVersion: 1 });
  const body = doc.body,
    pose = doc.pose;
  let s = sourceFacts(doc, m);
  if (body.kind === 'rectangular')
    s += facts([
      ['Case width × depth', m.length(body.width) + ' × ' + m.length(body.depth)],
      ['Rear / front height', m.length(body.rearTop) + ' / ' + m.length(body.frontTop)],
      ['Wall / base', m.length(body.wallThickness) + ' / ' + m.length(body.baseThickness)],
      ['Usable interior', m.box(g.interiorBounds)],
    ]);
  else
    s += paragraph(
      body.kind === 'cabinet-provided'
        ? 'Cabinet-provided support. Cabinet geometry unknown.'
        : 'Case geometry unknown.',
    );
  if (g.frame && pose)
    s += facts([
      ['Rear left of panel', m.point(g.frame.origin)],
      ['Front Z', m.length(pose.zFront)],
      ['Horizontal run', m.length(g.frame.horizontalRun)],
      ['Panel slope', Number(g.frame.slopeDegrees.toPrecision(7)) + '°'],
    ]);
  else s += paragraph('Panel placement unknown. No projected panel or assembly centers.');
  s +=
    enclosureViews(g) +
    table(
      'Case and panel checks',
      ['Condition', 'Result', 'Scope'],
      [
        ['Footprint', outcome(g.checks.footprint.status), g.checks.footprint.message],
        ['Mounting plane', outcome(g.checks.mountingPlane.status), g.checks.mountingPlane.message],
      ],
    );
  const positions = (i: number, side: 'top' | 'underside') => {
    const p = g.views[side].controlCenters[i]?.position;
    return p ? m.length(p.x) + ' / ' + m.length(p.y) : 'Unknown';
  };
  return (
    s +
    section('Panel references') +
    paragraph(
      'Centers are projected into the assembly axes. Rounded corners, bores, pockets, artwork, mounting contours and hardware solids are omitted from the outlines. Hole sizes are measured in the panel plane.',
    ) +
    table(
      'Projected centers',
      ['Control / ID', 'Top X / Y', 'Under X / Y', 'Hole'],
      doc.source.design.parts.map((part, i) => [
        part.label + ' / ' + part.id,
        positions(i, 'top'),
        positions(i, 'underside'),
        m.length(part.hole),
      ]),
    ) +
    section('Layers and contacts') +
    layers(doc, m) +
    section('Installation and support') +
    installation(doc, m)
  );
}
function comparisons(title: string, checks: Check[], m: Measures) {
  return table(
    title,
    ['Check', 'Result', 'Gap', 'Target'],
    checks.map((c) => [
      c.name,
      outcome(c.status),
      c.gap === null ? '—' : c.axis.toUpperCase() + ' ' + m.length(c.gap),
      c.gap === null && c.required === null ? '—' : m.length(c.required),
    ]),
  );
}
function slotPlan(doc: Dock, s: DockReport['slots'][number], m: Measures) {
  const slot = doc.slots.find((item) => item.id === s.id);
  if (!slot) throw Error('Missing dock position.');
  const contact = (x: typeof s.support) =>
    outcome(x.status) + ' · gap ' + m.length(x.gap) + ' · area ' + m.area(x.area);
  return (
    section(s.label) +
    facts([
      ['Slot ID', s.id],
      ['Enclosure', s.source],
      ['Enclosure SHA-256', s.digest],
      ['Origin X / Y / Z', m.point(slot.at)],
      ['Nominal bounds', m.box(s.nominal)],
      ['Seated bounds', m.box(s.box)],
      ['Removal', slot.path ? slot.path.face + ' · ' + m.length(slot.path.distance) : 'Unknown'],
      ['Case sweep', m.box(s.swept)],
      ['Lid sweep', m.box(s.travel)],
      ['Hard support', contact(s.support)],
      ['Locator', contact(s.locator)],
      ['Dock latch', slot.retained],
      ['Cable during removal', slot.cable],
    ]) +
    (s.missing.length ? paragraph('Missing or incomplete · ' + s.missing.join(', ')) : '') +
    table(
      'Outward allowance per face',
      ['Face', 'Growth'],
      faces.map((f) => [outcome(f), m.length(slot.growth[f])]),
    ) +
    comparisons('Seated', [...Object.values(s.sides), ...s.seated], m) +
    comparisons('Insertion and removal', [s.exit, ...s.path], m) +
    comparisons('Access', s.access, m) +
    comparisons('Lid and service', s.service, m)
  );
}
function dockPlan(doc: Dock, m: Measures) {
  const report = inspectDock(doc),
    r = doc.receiver;
  return (
    facts([
      ['Dock ID', doc.id],
      ['Shelf datum', r.datum],
      ['Width × depth', [r.width, r.depth].map(m.length).join(' × ')],
      ['Headroom', m.length(r.height)],
      ['Between cases', m.length(r.between)],
      ['Positions', String(doc.slots.length)],
    ]) +
    dockViews(report) +
    table(
      'Receiver allowances',
      ['Face', 'Inward loss', 'Required gap'],
      faces.map((f) => [outcome(f), m.length(r.loss[f]), m.length(r.gap[f])]),
    ) +
    table(
      'Fixed obstructions',
      ['Item', 'X / Y / Z bounds'],
      doc.obstacles.map((o) => [o.label, m.box(extent(o.box))]),
    ) +
    paragraph(
      'Only known dimensions contribute to the outlines. Missing tolerance or hardware measurements can make the actual case larger. Negative gaps indicate potential interference. A seated comparison does not establish removal clearance. Contact area and plane gaps use nominal rigid faces. Verify load, retention and release separately.',
    ) +
    (report.slots.length
      ? report.slots.map((s) => slotPlan(doc, s, m)).join('')
      : paragraph('No cases placed. Seated and removal checks unavailable.')) +
    doc.sources
      .map(
        (src) =>
          section('Frozen case · ' + src.enclosure.label) +
          paragraph('Enclosure SHA-256 · ' + src.digest) +
          sourceFacts(src.enclosure, m) +
          layers(src.enclosure, m) +
          paragraph(
            'Case internals and control geometry are omitted from the dock drawings. Inspect the matching enclosure plan for the individual case.',
          ),
      )
      .join('')
  );
}
export async function preparePlan(input: unknown, unit: Unit) {
  const doc =
    property(input, 'kind') === 'arcade-builders-dock'
      ? await validateDock(input)
      : await validateMeasuredEnclosure(input);
  const canonical = canonicalJson(doc);
  const digest = await enclosureDigest(canonical);
  const m = measurements(unit);
  const dock = doc.kind === 'arcade-builders-dock';
  const kind = dock ? 'dock' : 'enclosure';
  const content = dock ? dockPlan(doc, m) : enclosurePlan(doc, m);
  return {
    kind,
    html: documentHtml(
      kind,
      doc.label,
      digest,
      unit,
      content,
      !dock && doc.mountingMode === 'cabinet-mounted',
    ),
    json: canonical + '\n',
    digest,
  };
}
