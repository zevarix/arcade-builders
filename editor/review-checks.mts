import { outlineReview } from './cabinet-geometry.mjs';
import { structuralMembers } from './structure-geometry.mjs';
import { wallMounted } from './series-model.mjs';
import { studySourcePrefix } from './form-model.mjs';
import { baseSupport } from './support-follow.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { boxPoints, geometry, physical, profileContains, section } from './equipment-geometry.mjs';
import { inspectPath, type Fit } from './mount-fit.mjs';
import {
  standCabinetMass,
  standReviewFindings,
  standReviewObstacles,
  standTransportEnvelope,
} from './display-stand-checks.mjs';
import {
  doorSegmentBounds,
  passageDimensions,
  reviewGeometry,
  type Envelope,
} from './review-geometry.mjs';
import type { FaceSide, Observation, Passage, ServiceDoor } from './review-model.mjs';
import type { Face } from './surface-model.mjs';

export { studySourcePrefix };

export type ReviewArea = 'ventilation' | 'access' | 'support' | 'transport';
export type ReviewStatus =
  'within entered limits' | 'conflict' | 'possible conflict' | 'unknown' | 'not applicable';
export interface ReviewFinding {
  id: string;
  area: ReviewArea;
  pair: string;
  status: ReviewStatus;
  source: string;
  removablePanel?: true;
  gap?: number;
  worst?: number;
  limit?: number;
  fraction?: number;
  inspect?: {
    kind: 'vent' | 'door' | 'removal' | 'contact' | 'passage';
    id: string;
    fraction?: number;
  };
  next: string;
}
export interface EvidenceStatus {
  item: Observation;
  current: boolean;
}

const eps = 1e-6;
const notice =
  'Digital checks never certify structural, tipping, thermal, electrical, or transport safety.';
const sFace: Partial<Record<FaceSide, Face>> = {
  rear: 'back',
  front: 'front',
  left: 'left',
  right: 'right',
  top: 'top',
  bottom: 'base',
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const gapOf = (a: Bounds3, b: Bounds3) =>
  Math.max(
    a.min.x - b.max.x,
    b.min.x - a.max.x,
    a.min.y - b.max.y,
    b.min.y - a.max.y,
    a.min.z - b.max.z,
    b.min.z - a.max.z,
  );
const hit = (a: Bounds3, b: Bounds3) => gapOf(a, b) < -eps;
const pad = (b: Bounds3, d: number): Bounds3 => ({
  min: { x: b.min.x - d, y: b.min.y - d, z: b.min.z - d },
  max: { x: b.max.x + d, y: b.max.y + d, z: b.max.z + d },
});
const stat = (
  g: number,
  lim: number,
  tol: number | null,
): Exclude<ReviewStatus, 'not applicable'> =>
  g < lim - eps
    ? 'conflict'
    : tol === null
      ? 'unknown'
      : g - 2 * tol < lim - eps
        ? 'possible conflict'
        : 'within entered limits';

// Report the total gap after handling allowances. A known minimum can
// establish a shortage, but never spare room for an unmeasured projection.
export function passageClearance(
  env: Envelope,
  p: Pick<Passage, 'width' | 'height' | 'allowance' | 'orientation' | 'stripped'>,
  tol: number | null,
) {
  const [ew, eh] = passageDimensions(env, p.orientation);
  const [mw, mh] = p.stripped
    ? [ew, eh]
    : passageDimensions(
        {
          ...env,
          width: env.minWidth ?? env.width,
          depth: env.minDepth ?? env.depth,
          height: env.minHeight ?? env.height,
        },
        p.orientation,
      );
  if (p.width === null || p.height === null || p.allowance === null || mw === null || mh === null)
    return {
      across: null,
      above: null,
      gap: null,
      status: 'unknown' as const,
      missing: 'Measure opening, supports, envelope.',
    };
  const x = p.width - 2 * p.allowance - mw;
  const y = p.height - 2 * p.allowance - mh;
  const margin = (value: number, dimension: number | null) =>
    dimension === null && value >= -eps ? null : Math.abs(value) <= eps ? 0 : value;
  const across = margin(x, ew);
  const above = margin(y, eh);
  const gap = Math.min(x, y);
  if ((ew === null || eh === null) && gap >= -eps)
    return {
      across,
      above,
      gap: null,
      status: 'unknown' as const,
      missing: 'Measure supports and projecting parts.',
    };
  return { across, above, gap, status: stat(gap, 0, tol) };
}

function sweepDoor(pts: Point3[], d: ServiceDoor, test: (b: Bounds3) => boolean): number | null {
  if (test(bounds(pts))) return 0;
  const go = (a: number, b: number, n: number): number | null => {
    if (!test(doorSegmentBounds(pts, d, a, b))) return null;
    const m = (a + b) / 2;
    return n ? (go(a, m, n - 1) ?? go(m, b, n - 1)) : m;
  };
  return go(0, 1, 8);
}

export function inspectReview(doc: Cabinet, fit: Fit | null, currentRevision?: string) {
  const findings: ReviewFinding[] = [],
    rv = doc.review,
    geom = reviewGeometry(doc, fit),
    info = inspectShell(doc.shell),
    tol = rv?.tolerance ?? null,
    note = rv?.source.trim() ?? '',
    study = note.startsWith(studySourcePrefix),
    src = study || !note ? 'Unspecified' : note;
  const add = (
    id: string,
    area: ReviewArea,
    pair: string,
    status: ReviewStatus,
    next: string,
    extra: Partial<
      Pick<
        ReviewFinding,
        'gap' | 'worst' | 'limit' | 'fraction' | 'inspect' | 'source' | 'removablePanel'
      >
    > = {},
  ) => findings.push({ id, area, pair, status, source: src, next, ...extra });
  const gapExtra = (g: number, lim: number, ins?: ReviewFinding['inspect']) => ({
    gap: r2(g),
    ...(tol === null ? {} : { worst: r2(g - 2 * tol) }),
    limit: lim,
    ...(ins ? { inspect: ins } : {}),
  });

  for (const [i, detail] of outlineReview(doc).entries())
    add('outline-' + i, 'support', 'Geometry Studio', 'unknown', detail);
  if (!rv) {
    add(
      'no-rv',
      'ventilation',
      'Review plan',
      'unknown',
      'Add review measurements or load the editable worked example.',
    );
    findings.push(...standReviewFindings(doc, tol, src, null));
    return {
      findings,
      evidence: [] as EvidenceStatus[],
      assembled: standTransportEnvelope(doc, geom.assembled, geom.extents),
      totalMassKg: null,
      physicalNotice: notice,
    };
  }
  const evidence: EvidenceStatus[] = rv.evidence.map((item) => ({
    item,
    current: currentRevision !== undefined && item.revision === currentRevision,
  }));
  const missingOutline = geom.hardware.outlines.incomplete;
  if (missingOutline) {
    for (const area of ['access', 'ventilation'] as const)
      add(
        'outline-' + area,
        area,
        'Controller outline',
        'unknown',
        'Measure the controller outline placement.',
      );
  }
  const obs: { owner: string; label: string; box: Bounds3; excl: boolean }[] = [
    ...geom.hardware.bodies,
  ];
  for (const m of structuralMembers(doc))
    if (m.points.length)
      obs.push({
        owner: '@' + m.code,
        label: m.code + ' · ' + m.label,
        box: bounds(m.points),
        excl: false,
      });
  if (doc.equipment)
    for (const p of geometry(doc.equipment).parts.filter(physical))
      obs.push({ owner: p.owner, label: p.label, box: bounds(p.points), excl: false });
  obs.push(...standReviewObstacles(doc));
  if (fit) {
    for (const b of fit.blocks)
      obs.push({ owner: '@mount', label: b.label, box: bounds(b.points), excl: false });
    for (const it of fit.items) {
      if (it.envelope.length)
        obs.push({ owner: '@mount', label: it.label, box: bounds(it.envelope), excl: false });
      for (const s of it.solids)
        if (s.kind !== 'footprint')
          obs.push({
            owner: '@mount',
            label: it.label + ' · ' + s.label,
            box: bounds(s.points),
            excl: false,
          });
      for (const z of it.zones)
        obs.push({ owner: '@mount', label: z.label, box: bounds(z.points), excl: false });
    }
  }
  for (const p of geom.parts)
    if (p.role === 'exclusion')
      obs.push({ owner: p.owner, label: p.label, box: bounds(p.points), excl: true });

  // 1. Ventilation
  if (!rv.vents.some((v) => v.kind === 'intake'))
    add('v-in', 'ventilation', 'Intake', 'unknown', 'Add an intake.');
  if (!rv.vents.some((v) => v.kind === 'exhaust'))
    add('v-ex', 'ventilation', 'Exhaust', 'unknown', 'Add an exhaust.');
  if (tol === null || !note || study)
    add(
      'v-meta',
      'ventilation',
      'Tolerance / source',
      'unknown',
      study
        ? 'Replace the example or published size with your measurement source and check the tolerance.'
        : 'Enter tolerance and source.',
    );
  const doorBoxes = rv.doors.flatMap((d) => {
    const p = boxPoints(d.body);
    return p ? [{ d, box: bounds(p) }] : [];
  });
  for (const v of rv.vents) {
    const pts = boxPoints(v.body),
      ins = { kind: 'vent' as const, id: v.id };
    if (!pts) {
      add('v-' + v.id, 'ventilation', v.label, 'unknown', 'Measure body.', { inspect: ins });
      continue;
    }
    if (v.kind === 'exclusion') continue;
    let flag = false;
    if (v.clearance === null || v.path === null) {
      flag = true;
      add(
        'vg-' + v.id,
        'ventilation',
        v.label + ' clearance / path',
        'unknown',
        'Enter clearance and path depth.',
        { inspect: ins },
      );
    }
    const vBox = bounds(pts),
      ap = geom.parts.find((p) => p.id === v.id + ':path'),
      apBox = ap ? bounds(ap.points) : null;
    for (const o of obs) {
      if (o.owner === v.id) continue;
      if (apBox) {
        const g = gapOf(apBox, o.box),
          st = stat(g, 0, tol);
        if (st === 'conflict' || st === 'possible conflict') {
          flag = true;
          add(
            `vb-${v.id}-${o.label}`,
            'ventilation',
            `${v.label} air path / ${o.label}`,
            o.owner.startsWith('@outline:') ? 'possible conflict' : st,
            `Clear ${o.label}.`,
            gapExtra(g, 0, ins),
          );
        }
      }
      if (o.excl && v.clearance !== null) {
        const g = gapOf(vBox, o.box),
          st = stat(g, v.clearance, tol);
        if (st === 'conflict' || st === 'possible conflict') {
          flag = true;
          add(
            `ve-${v.id}-${o.label}`,
            'ventilation',
            `${v.label} / ${o.label}`,
            st,
            `Keep ${v.clearance} in from ${o.label}.`,
            gapExtra(g, v.clearance, ins),
          );
        }
      }
    }
    for (const { d, box } of doorBoxes)
      if (d.face === v.face && hit(vBox, box)) {
        flag = true;
        add(
          `vc-${v.id}-${d.id}`,
          'ventilation',
          `${v.label} / ${d.label}`,
          'conflict',
          'Panel covers vent — cutout or move.',
          { gap: r2(gapOf(vBox, box)), limit: 0, inspect: ins },
        );
      }
    const sf = sFace[v.face];
    if (sf && doc.surfaces?.faces[sf].visible) {
      flag = true;
      add(
        'vsf-' + v.id,
        'ventilation',
        `${v.label} / closed ${sf} surface`,
        'possible conflict',
        'Face closed in preview; confirm cutout.',
        { inspect: ins },
      );
    }
    if (
      ap &&
      info.profile.length &&
      doc.shell.left !== null &&
      doc.shell.right !== null &&
      info.width !== null
    ) {
      const b = bounds(ap.points);
      if (
        b.min.x < doc.shell.left - eps ||
        b.max.x > info.width - doc.shell.right + eps ||
        !profileContains(info.profile, section(ap.points))
      ) {
        flag = true;
        add(
          'vw-' + v.id,
          'ventilation',
          `${v.label} air path / shell wall`,
          'conflict',
          'Move vent or shorten path inside shell.',
          { inspect: ins },
        );
      }
    }
    if (!missingOutline && !flag && v.clearance !== null && v.path !== null && tol !== null)
      add(
        'vo-' + v.id,
        'ventilation',
        v.label + ' air path',
        'within entered limits',
        'Run closed-case thermal test.',
        { limit: v.clearance, inspect: ins },
      );
  }

  // 2. Service & Access
  const checkMotion = (
    kind: 'door' | 'removal',
    id: string,
    label: string,
    skip: (o: (typeof obs)[number]) => boolean,
    probe: (fn: (b: Bounds3) => boolean) => number | null,
    miss: boolean,
    okNext: string,
  ) => {
    let found = false;
    for (const o of obs) {
      if (skip(o)) continue;
      const f = probe((b) => hit(b, o.box)),
        n = f === null && tol ? probe((b) => hit(b, pad(o.box, tol))) : null,
        fr = f ?? n;
      if (fr !== null) {
        found = true;
        add(
          `${kind}-${id}-${o.label}`,
          'access',
          `${label} / ${o.label}`,
          f !== null && !o.owner.startsWith('@outline:') ? 'conflict' : 'possible conflict',
          `Clear ${o.label} or adjust ${label}.`,
          {
            fraction: r2(fr),
            inspect: { kind, id, fraction: fr },
            ...(kind === 'removal' &&
            doc.players?.mode === 'removable' &&
            (o.owner.startsWith('@station:') || (!doc.mount && o.owner === '@outline:top'))
              ? { removablePanel: true }
              : {}),
          },
        );
      }
    }
    if (!missingOutline && !found && !miss)
      add(`${kind}-ok-${id}`, 'access', label, 'within entered limits', okNext, {
        inspect: { kind, id },
      });
  };

  for (const d of rv.doors) {
    const pts = boxPoints(d.body),
      miss =
        !pts ||
        (d.opening === 'hinged' ? d.swing : d.pull) === null ||
        d.tool === null ||
        !d.support;
    if (miss)
      add('dm-' + d.id, 'access', d.label, 'unknown', 'Enter body, travel, tool, stay.', {
        inspect: { kind: 'door', id: d.id },
      });
    if (pts && (d.opening === 'hinged' ? d.swing : d.pull) !== null)
      checkMotion(
        'door',
        d.id,
        d.label + ' sweep',
        () => false,
        (fn) => sweepDoor(pts, d, fn),
        miss,
        'Verify reach, pinch, latch, stay.',
      );
  }
  for (const rm of rv.removals) {
    const p = geom.parts.find((x) => x.role === 'removal' && x.id === rm.id),
      miss = !p?.travel || rm.distance === null || !rm.connector;
    if (miss)
      add(
        'rm-' + rm.id,
        'access',
        rm.label,
        'unknown',
        'Enter target body, travel, and connector access.',
        {
          inspect: { kind: 'removal', id: rm.id },
        },
      );
    const mv = p?.travel;
    if (p && mv)
      checkMotion(
        'removal',
        rm.id,
        rm.label,
        (o) => o.owner === rm.target || (rm.target === 'display' && o.owner === 'cover'),
        (fn) => inspectPath(p.points, mv, fn),
        miss,
        'Verify cable slack, lift handling, and tool room.',
      );
  }
  if (!fit) {
    if (doc.mount)
      add('mt-none', 'access', 'Mount travel', 'unknown', 'Check the measured mount placement.');
  } else
    for (const it of fit.items) {
      const h = it.hits.find((x) => x.action === 'lid' || x.action === 'remove');
      if (h)
        add(
          'mt-' + it.label,
          'access',
          `${it.label} (${h.action}) / ${h.target}`,
          'conflict',
          'Inspect controller travel in Mount tab.',
          { source: 'Measured mount', fraction: r2(h.fraction) },
        );
      else
        add(
          'mt-' + it.label,
          'access',
          it.label + ' mount travel',
          it.lid || it.remove ? 'within entered limits' : 'unknown',
          it.lid || it.remove
            ? 'Confirm cable slack and hold-open catch.'
            : 'Define lid or extraction motion in Mount tab.',
          { source: 'Measured mount' },
        );
    }

  // 3. Support & Stability
  if (doc.accessories?.some(baseSupport))
    add(
      's-parts',
      'support',
      'Supports in Parts',
      'unknown',
      'Check the supports in Parts. Installed heights count toward transport. Verify actual floor contacts, restraint and stability in person.',
    );
  else if (!rv.contacts.length && !wallMounted(doc))
    add('s-none', 'support', 'Contacts', 'unknown', 'Add feet, casters, pads, or anchors.');
  for (const c of rv.contacts) {
    const ins = { kind: 'contact' as const, id: c.id };
    if (c.x === null || c.y === null || c.width === null || c.depth === null || c.height === null) {
      add('sd-' + c.id, 'support', c.label, 'unknown', 'Enter contact center, size, and height.', {
        inspect: ins,
      });
      continue;
    }
    if (info.width !== null && doc.shell.base !== null) {
      const out = Math.max(
        c.width / 2 - c.x,
        c.x + c.width / 2 - info.width,
        c.depth / 2 - c.y,
        c.y + c.depth / 2 - doc.shell.base,
      );
      if (out > eps)
        add(
          'se-' + c.id,
          'support',
          `${c.label} / cabinet base`,
          'conflict',
          `Move inside [0..${info.width}] × [0..${doc.shell.base}] in.`,
          { gap: r2(-out), limit: 0, inspect: ins },
        );
    }
    if (c.kind === 'caster' && !c.locking)
      add(
        'sc-' + c.id,
        'support',
        `${c.label} / unlocked caster`,
        !rv.restraint.method || !rv.restraint.play ? 'possible conflict' : 'unknown',
        'Use locking casters or verify loaded restraint.',
        { inspect: ins },
      );
  }
  const fp = geom.footprint,
    env = geom.assembled;
  if (fp && info.width !== null && info.depth !== null) {
    const ov = Math.max(
      fp.minX + env.overhangLeft,
      info.width + env.overhangRight - fp.maxX,
      info.depth + env.overhangFront - fp.maxY,
      env.overhangLeft,
      env.overhangRight,
      env.overhangFront,
    );
    if (ov > eps)
      add(
        's-ov',
        'support',
        'Projecting load / support footprint',
        'possible conflict',
        `Overhang ${r2(ov)} in — run stability trial.`,
        { gap: r2(-ov), limit: 0 },
      );
  }
  if (
    rv.doors.some((d) => d.opening === 'hinged' && (d.swing ?? 0) > 0) ||
    rv.removals.some((r) => (r.distance ?? 0) > 0 && r.direction === 'front')
  ) {
    const ok =
      rv.restraint.service &&
      !!fp &&
      rv.restraint.method &&
      rv.restraint.location &&
      rv.restraint.ratedLoad;
    add(
      's-open',
      'support',
      'Open-service configuration load',
      ok ? 'within entered limits' : 'possible conflict',
      ok
        ? 'Confirm stability during open service.'
        : 'Check service restraint, support and load with the door or drawer open.',
    );
  }
  const rs = rv.restraint,
    missS = (['play', 'removal', 'service'] as const).filter((k) => !rs[k]);
  if (!rs.method || !rs.location || rs.ratedLoad === null || missS.length)
    add(
      's-res',
      'support',
      'Restraint plan' + (missS.length ? ` (${missS.join(', ')})` : ''),
      'unknown',
      'Record method, location, load (kg), and states.',
    );
  else
    add(
      's-res',
      'support',
      'Restraint plan',
      'within entered limits',
      'Verify anchor and pull physically.',
      { limit: rs.ratedLoad },
    );
  if (wallMounted(doc)) {
    const missing = ['support', 'restraint'].filter(
      (category) =>
        !evidence.some(
          (e) =>
            e.current &&
            e.item.category === category &&
            e.item.source.trim() &&
            e.item.source.trim().toLowerCase() !== 'unspecified' &&
            e.item.summary.trim(),
        ),
    );
    add(
      'wall-mount',
      'support',
      'Wall attachment',
      'unknown',
      missing.length
        ? 'Record current ' +
            missing.join(' and ') +
            ' evidence with a source for the actual wall, brackets and anchors.'
        : 'Mounting evidence recorded. Check the actual wall, anchors and loaded bracket with a qualified installer. Capacity is not calculated.',
    );
  }
  const dMass =
      doc.equipment?.display && !doc.equipment.display.external ? doc.equipment.display.mass : 0,
    standMass = standCabinetMass(doc),
    { cabinet: mc, controller: mp, other: mo } = rv.masses,
    totalMassKg =
      mc !== null && mp !== null && mo !== null && dMass !== null && standMass.add !== null
        ? r2(mc + mp + mo + dMass + standMass.add)
        : null;
  if (totalMassKg === null)
    add(
      's-mass',
      'support',
      'Mass record (kg)',
      'unknown',
      standMass.attached
        ? 'Weigh cabinet, controller, attached display stand and other attached loads (kg). Weigh the separate display for handling.'
        : doc.equipment?.display?.external
          ? 'Weigh cabinet, controller and other attached loads (kg). Weigh the separate display for handling.'
          : 'Weigh cabinet, controller, display, other (kg).',
    );
  else
    add(
      's-mass',
      'support',
      'Recorded total mass (kg)',
      'within entered limits',
      'Mass/footprint cannot certify tipping resistance.',
      { gap: totalMassKg },
    );

  // 4. Transport
  if (!rv.passages.length)
    add('t-none', 'transport', 'Transport passages', 'unknown', 'Add doorways or openings.');
  const transportEnv = standTransportEnvelope(doc, env, geom.extents);
  const stripEnv: Envelope = {
    ...env,
    width: rv.strip.width,
    depth: rv.strip.depth,
    height: rv.strip.height,
  };
  for (const p of rv.passages) {
    const ins = { kind: 'passage' as const, id: p.id };
    if (p.orientation === 'tilted') {
      add('tu-' + p.id, 'transport', `${p.label} (tilted)`, 'unknown', 'Tilt angle unmeasured.', {
        inspect: ins,
      });
      continue;
    }
    const {
      gap: mg,
      status: st,
      missing,
    } = passageClearance(p.stripped ? stripEnv : transportEnv, p, tol);
    if (mg === null) {
      add('tu-' + p.id, 'transport', p.label, 'unknown', missing, { inspect: ins });
      continue;
    }
    add(
      't-' + p.id,
      'transport',
      `${p.label} (${p.orientation}${p.stripped ? ', stripped' : ''})`,
      st,
      st === 'conflict'
        ? `Short ${r2(-mg)} in — rotate or strip.`
        : st === 'possible conflict'
          ? 'Within tolerance — measure trim.'
          : 'Straight opening only; turns, stairs, thresholds unresolved.',
      gapExtra(mg, 0, ins),
    );
  }
  findings.push(...standReviewFindings(doc, tol, src, fp));
  return { findings, evidence, assembled: transportEnv, totalMassKg, physicalNotice: notice };
}
