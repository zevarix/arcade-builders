import { accessoryGeometry } from './accessory-geometry.mjs';
import { virtualPart } from './accessory-model.mjs';
import { inspectShell, spansAt, type Cabinet, type Shell, type Station } from './cabinet-model.mjs';
import {
  cabinetEquipment,
  standGeometry,
  type StandGeometry,
  type StandPart,
} from './display-stand-geometry.mjs';
import { standEvidenceMissing, type DisplayStand } from './display-stand-model.mjs';
import type { Attachment } from './electronics-model.mjs';
import type { Obstacle } from './electronics-geometry.mjs';
import type { Bounds3, Point3 } from './enclosure-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import type { Result } from './equipment-checks.mjs';
import { boxPoints, frame, physical, separation, type Part } from './equipment-geometry.mjs';
import type { Display, Equipment, Measurement } from './equipment-model.mjs';
import { blankForm } from './form-model.mjs';
import type { Fit } from './mount-fit.mjs';
import type { ReviewFinding, ReviewStatus } from './review-checks.mjs';
import type { Envelope } from './review-geometry.mjs';

const eps = 1e-8;
const r2 = (n: number) => Math.round(n * 100) / 100;
const standOf = (c: Cabinet) =>
  c.equipment?.display?.external ? c.equipment.display.stand : undefined;
const hasCover = (s: DisplayStand) =>
  s.coverWidth !== null || s.coverHeight !== null || s.coverDepth !== null;
const solidStandParts = (sg: StandGeometry) =>
  sg.parts.filter((p) => physical(p) && p.role !== 'space');

const EXAMPLE_MSG =
  'Example stand dimensions cannot establish load rating, stability, anchorage, fastener suitability, or physical clearance.';
const COVER_MSG =
  'Cable cover (non-structural) · cable concealment only, never structural support or anti-tip restraint.';
const PHYSICAL_MSG =
  'Verify load rating, stability/tipping, floor or wall anchorage, fasteners and actual clearances physically.';

export type AccessState = 'Play' | 'Service' | 'Extraction' | 'Transport';

export function standContext(shell: Shell, equipment?: Equipment, cabinet?: Cabinet): Cabinet {
  if (cabinet) return { ...cabinet, shell, ...(equipment ? { equipment } : {}) };
  return {
    kind: 'arcade-builders-cabinet',
    schemaVersion: 4,
    units: 'in',
    id: 'stand-context',
    label: '',
    shell,
    source: null,
    form: { ...blankForm('upright'), supportHeight: null },
    ...(equipment ? { equipment } : {}),
  };
}

function boxSep(a: Bounds3, b: Bounds3) {
  return Math.max(
    a.min.x - b.max.x,
    b.min.x - a.max.x,
    a.min.y - b.max.y,
    b.min.y - a.max.y,
    a.min.z - b.max.z,
    b.min.z - a.max.z,
  );
}

function boxHitsProfile(profile: Station[], width: number | null, b: Bounds3) {
  if (!profile.length || width === null || b.max.x <= eps || b.min.x >= width - eps) return false;
  const cuts = [b.min.z, b.max.z];
  for (const [i, p] of profile.entries()) {
    const q = profile.at(i - 1);
    if (!q) continue;
    cuts.push(p.z);
    for (const y of [b.min.y, b.max.y])
      if (p.y > y !== q.y > y) cuts.push(p.z + ((q.z - p.z) * (y - p.y)) / (q.y - p.y));
  }
  const levels = cuts.filter((z) => z >= b.min.z && z <= b.max.z).sort((a, z) => a - z);
  return levels.some((z, i) => {
    const prev = levels[i - 1];
    return (
      prev !== undefined &&
      z - prev > eps &&
      spansAt(profile, (z + prev) / 2).some(([lo, hi]) => hi > b.min.y + eps && lo < b.max.y - eps)
    );
  });
}

function routeHitsBox(route: Point3[], box: Bounds3) {
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i];
    if (!a || !b) continue;
    let lo = 0,
      hi = 1,
      hit = true;
    for (const k of ['x', 'y', 'z'] as const) {
      const d = b[k] - a[k];
      if (Math.abs(d) < 1e-12) {
        if (a[k] < box.min[k] - eps || a[k] > box.max[k] + eps) {
          hit = false;
          break;
        }
      } else {
        const s = (box.min[k] - a[k]) / d,
          t = (box.max[k] - a[k]) / d;
        lo = Math.max(lo, Math.min(s, t));
        hi = Math.min(hi, Math.max(s, t));
        if (lo > hi + eps) {
          hit = false;
          break;
        }
      }
    }
    if (hit) return true;
  }
  return false;
}

function floorSupports(c: Cabinet): { label: string; box: Bounds3 }[] {
  const out: { label: string; box: Bounds3 }[] = [];
  for (const a of c.accessories ?? []) {
    if (a.face !== 'base' || virtualPart(a.kind)) continue;
    const g = accessoryGeometry(c, a);
    const pts = g ? [...g.footprint, ...g.outside] : [];
    if (pts.length) out.push({ label: a.label, box: bounds(pts) });
  }
  for (const ct of c.review?.contacts ?? [])
    if (
      ct.x !== null &&
      ct.y !== null &&
      ct.width !== null &&
      ct.depth !== null &&
      ct.height !== null
    )
      out.push({
        label: ct.label,
        box: {
          min: { x: ct.x - ct.width / 2, y: ct.y - ct.depth / 2, z: -ct.height },
          max: { x: ct.x + ct.width / 2, y: ct.y + ct.depth / 2, z: 0 },
        },
      });
  return out;
}

function deckBox(c: Cabinet): Bounds3 | null {
  const l = c.players,
    { width: shellW, rearY, rear } = c.shell,
    { pitch } = inspectShell(c.shell);
  if (
    !l?.width ||
    !l.depth ||
    l.lift === null ||
    l.rise === null ||
    l.thickness === null ||
    shellW === null ||
    rearY === null ||
    rear === null ||
    pitch === null
  )
    return null;
  const x0 = (shellW - l.width) / 2,
    rad = (pitch * Math.PI) / 180,
    s = Math.sin(rad),
    v = Math.cos(rad),
    off = l.mode === 'integrated' ? 0 : l.thickness,
    z0 = rear + l.lift + l.rise,
    pts: Point3[] = [];
  for (const x of [x0, x0 + l.width])
    for (const u of [0, l.depth])
      for (const h of [-l.thickness, 0])
        pts.push({ x, y: rearY + u * v + (off + h) * s, z: z0 - u * s + (off + h) * v });
  return bounds(pts);
}

function evalStatus(
  n: number,
  limit: Measurement,
  tol: Measurement,
  ref: boolean,
): Result['status'] {
  if (n < (limit ?? 0) - eps) return 'conflict';
  if (limit === null || tol === null) return 'unknown';
  if (n - 2 * tol < limit - eps) return 'possible conflict';
  return ref ? 'unknown' : 'within entered limits';
}

function rearWallMetrics(c: Cabinet, sg: StandGeometry, stand: DisplayStand) {
  const backClear = c.form?.backClearance ?? null;
  const solidRear = sg.setupBox ? Math.max(0, -sg.setupBox.min.y) : null;
  const servicePart = sg.parts.find((p) => p.standRole === 'service');
  const serviceMinY = servicePart
    ? bounds(servicePart.points).min.y
    : sg.setupBox && stand.rearService !== null
      ? sg.setupBox.min.y - stand.rearService
      : null;
  return {
    solidMargin: backClear !== null && solidRear !== null ? backClear - solidRear : null,
    serviceMargin:
      backClear !== null && serviceMinY !== null ? backClear - Math.max(0, -serviceMinY) : null,
    serviceRef: servicePart ? servicePart.minimum === true : sg.incomplete,
    backClear,
  };
}

function screenWidthCheck(c: Cabinet, d: Display, sg: StandGeometry, stand: DisplayStand) {
  const displayPts = boxPoints(d.body);
  const attached = stand.arrangement === 'attached';
  const label = attached
    ? 'Screen width overhang / cabinet shell'
    : 'Screen width overhang / stand base';
  let sMinX: number, sMaxX: number, ref: boolean;
  if (attached) {
    if (!displayPts || d.body.width === null || c.shell.width === null)
      return { label, kind: 'unknown' as const, gap: null, over: 0, ref: true };
    sMinX = 0;
    sMaxX = c.shell.width;
    ref = false;
  } else {
    const baseParts: StandPart[] = sg.parts.filter((p) => p.standRole === 'base');
    if (!displayPts || d.body.width === null || !baseParts.length)
      return { label, kind: 'unknown' as const, gap: null, over: 0, ref: true };
    const sBox = bounds(baseParts.flatMap((p) => p.points));
    sMinX = sBox.min.x;
    sMaxX = sBox.max.x;
    ref = baseParts.some((p) => p.reference);
  }
  const dBox = bounds(displayPts),
    dcx = (dBox.min.x + dBox.max.x) / 2,
    sw = sMaxX - sMinX,
    over = Math.max(0, sMinX - dBox.min.x, dBox.max.x - sMaxX);
  if (dcx < sMinX - eps || dcx > sMaxX + eps || over > sw * 0.5 + eps)
    return { label, kind: 'conflict' as const, gap: -over, over, ref };
  if (over > eps) return { label, kind: 'possible conflict' as const, gap: -over, over, ref };
  return {
    label,
    kind: 'clear' as const,
    gap: Math.min(dBox.min.x - sMinX, sMaxX - dBox.max.x),
    over: 0,
    ref,
  };
}

export function inspectDisplayStand(
  c: Cabinet,
  e: Equipment,
  fit: Fit | null,
  eqParts: Part[],
): Result[] {
  const d = e.display,
    stand = standOf(c);
  if (!d || !stand) return [];
  const sg = standGeometry(c);
  if (!sg.active) return [];

  const result: Result[] = [];
  const isExample = stand.kind === 'example';
  const { gap, tolerance } = e;
  const unknown = (label: string) => result.push({ label, status: 'unknown' });
  const conflict = (label: string, n?: number, limit?: number) =>
    result.push({
      label,
      status: 'conflict',
      ...(n === undefined ? {} : { gap: n }),
      ...(limit === undefined ? {} : { limit }),
    });
  const flush = (label: string, n: number, ref: boolean) =>
    result.push({
      label,
      status:
        !isExample && !ref && gap !== null && tolerance !== null
          ? 'within entered limits'
          : 'unknown',
      gap: n,
      limit: 0,
    });
  function clearance(
    label: string,
    n: Measurement,
    limit: Measurement = gap,
    minimum = false,
    boards: string[] = [],
  ) {
    if (n === null) {
      unknown(label);
      return;
    }
    const worst = tolerance === null ? null : n - 2 * tolerance;
    result.push({
      label,
      status: evalStatus(n, limit, tolerance, minimum || isExample),
      gap: n,
      ...(boards.length ? { boards } : {}),
      ...(worst === null ? {} : { worst }),
      ...(limit === null ? {} : { limit }),
    });
  }

  for (const name of sg.missing) unknown('Stand · ' + name + ' · measurements');

  const solids = solidStandParts(sg);
  const { profile, width } = inspectShell(c.shell);
  const { height, base, rearY, run, rakeY, crownY } = c.shell;
  const maxDepth =
    base !== null && rearY !== null && run !== null && rakeY !== null && crownY !== null
      ? Math.max(base, rearY + run, rakeY, crownY, ...(c.shell.returns ?? []).map((p) => p.y))
      : null;
  const shellBox: Bounds3 | null =
    profile.length && width !== null && height !== null && maxDepth !== null
      ? { min: { x: 0, y: 0, z: 0 }, max: { x: width, y: maxDepth, z: height } }
      : null;

  // 1. Occupied solids vs shell, floor supports, deck, equipment and mount blocks.
  for (const p of solids) {
    const b = bounds(p.points);
    if (!shellBox || width === null || height === null) {
      unknown(p.label + ' / cabinet shell');
      continue;
    }
    const sep = boxSep(b, shellBox);
    if (p.standRole === 'attachment' || p.standRole === 'cover') {
      const lbl = p.label + ' / cabinet shell';
      if (b.max.y > eps && boxHitsProfile(profile, width, b)) conflict(lbl, -b.max.y, 0);
      else flush(lbl, Math.max(0, -b.max.y), p.reference);
      if (p.standRole === 'attachment') {
        const overFace = Math.max(-b.min.x, b.max.x - width, -b.min.z, b.max.z - height);
        if (overFace > eps) conflict('Shell rear attachment / shell back face', -overFace, 0);
        if (stand.attachDepth !== null && stand.setback !== null) {
          const reach = stand.attachDepth - stand.setback;
          if (reach < -eps) conflict('Shell rear attachment / stand post reach', reach, 0);
          else flush('Shell rear attachment / stand post reach', reach, p.reference);
        }
        if (
          stand.attachWidth !== null &&
          stand.postWidth !== null &&
          (stand.postCount === 1 || stand.postSpacing !== null)
        ) {
          const postSpan =
            stand.postCount === 2 && stand.postSpacing !== null
              ? stand.postSpacing + stand.postWidth
              : stand.postWidth;
          const spanDiff = stand.attachWidth - postSpan;
          if (spanDiff < -eps) conflict('Shell rear attachment / stand post span', spanDiff, 0);
          else flush('Shell rear attachment / stand post span', spanDiff, p.reference);
        }
      } else if (stand.coverDepth !== null && stand.setback !== null) {
        const span = stand.coverDepth - stand.setback;
        if (span < -eps) conflict('Cable cover (non-structural) / stand post span', span, 0);
      }
    } else if (boxHitsProfile(profile, width, b)) {
      conflict(p.label + ' / cabinet shell', sep < 0 ? sep : -eps, 0);
    } else if (p.standRole === 'base' && b.max.y > eps && b.min.x < width - eps && b.max.x > eps) {
      if (b.max.z > -eps) conflict('Stand floor base / cabinet shell', -b.max.z, 0);
      else clearance('Stand floor base / cabinet underside', -b.max.z, gap, p.minimum === true);
    } else {
      clearance(p.label + ' / cabinet shell', sep, gap, p.minimum === true);
    }
  }

  const supports = floorSupports(c),
    deck = deckBox(c),
    cabSolids = eqParts.filter(
      (p) => physical(p) && p.role !== 'space' && p.owner !== 'display' && p.owner !== 'cover',
    );
  for (const p of solids) {
    const pb = bounds(p.points);
    for (const sup of supports) {
      const sep = boxSep(pb, sup.box);
      if (sep < (gap ?? 0) + 2 * (tolerance ?? 0) - eps)
        clearance(p.label + ' / ' + sup.label, sep, gap, p.minimum === true);
    }
    if (deck) {
      const sep = boxSep(pb, deck);
      if (sep < -eps) conflict(p.label + ' / control deck', sep, 0);
    }
    for (const eq of cabSolids) {
      const sep = separation(p, eq);
      if (sep < (gap ?? 0) + 2 * (tolerance ?? 0) - eps)
        clearance(
          p.label + ' / ' + eq.label,
          sep,
          gap,
          p.minimum === true || eq.minimum === true,
          eq.board ? [eq.owner] : [],
        );
    }
    for (const blk of fit?.blocks ?? []) {
      const sep = boxSep(pb, bounds(blk.points));
      if (sep < -eps) conflict(p.label + ' / ' + blk.label, sep, 0);
    }
  }

  // 2. Bracket reach & alignment.
  const displayPts = boxPoints(d.body);
  const posts = sg.parts.filter((p) => p.standRole === 'post');
  const crossbar = sg.parts.find((p) => p.label === 'Stand crossbar');
  const tiltedBracket = sg.parts.find((p) => p.label === 'Display mounting bracket');
  const map = frame(d.body);
  if (
    !displayPts ||
    !posts.length ||
    sg.postFrontY === null ||
    sg.postRearY === null ||
    d.body.tilt === null
  ) {
    unknown('Bracket reach / stand post');
  } else {
    const displayPrism = { points: displayPts, tilt: d.body.tilt };
    const postSep = Math.min(
      ...posts.map((p) => separation(displayPrism, p)),
      ...(crossbar ? [separation(displayPrism, crossbar)] : []),
    );
    if (postSep < -eps) conflict('Display housing / stand post', postSep, 0);
    else
      clearance(
        'Display housing / stand post',
        postSep,
        0,
        posts.some((p) => p.minimum === true),
      );

    const postBoxes = posts.map((p) => bounds(p.points));
    const postMinZ = Math.min(...postBoxes.map((b) => b.min.z));
    const postMaxZ = Math.max(...postBoxes.map((b) => b.max.z));
    const mountZ =
      map && d.body.depth !== null
        ? map(d.datum.x ?? 0, d.datum.up ?? 0, d.body.depth).z
        : d.body.z;
    if (mountZ !== null && (mountZ > postMaxZ + eps || mountZ < postMinZ - eps))
      conflict(
        'Stand post height / display mount',
        mountZ > postMaxZ ? postMaxZ - mountZ : mountZ - postMinZ,
        0,
      );

    if (!tiltedBracket || stand.bracketDepth === null) unknown('Bracket reach / stand post');
    else {
      const bBox = bounds(tiltedBracket.points);
      const mountBackY =
        map && d.body.depth !== null
          ? map(d.datum.x ?? 0, d.datum.up ?? 0, d.body.depth + stand.bracketDepth).y
          : bBox.min.y;
      const cbGap = crossbar ? separation(tiltedBracket, crossbar) : mountBackY - sg.postFrontY;
      const pastRear = sg.postRearY - bBox.min.y;
      const cbBox = crossbar ? bounds(crossbar.points) : null;
      const sMinX = cbBox ? cbBox.min.x : Math.min(...postBoxes.map((b) => b.min.x));
      const sMaxX = cbBox ? cbBox.max.x : Math.max(...postBoxes.map((b) => b.max.x));
      const xGap = Math.max(sMinX - bBox.max.x, bBox.min.x - sMaxX);
      if (xGap > eps) conflict('Bracket alignment / stand crossbar', -xGap, 0);
      if (pastRear > eps) conflict('Bracket reach / stand post', -pastRear, 0);
      else if (cbGap > 0.5 + eps) conflict('Bracket reach / stand post', -cbGap, 0);
      else
        flush(
          'Bracket reach / stand post',
          Math.max(0, -cbGap),
          tiltedBracket.reference || posts.some((p) => p.reference),
        );
    }
  }

  // 3. Screen overhang (lateral past base/shell + front over control deck).
  const sw = screenWidthCheck(c, d, sg, stand);
  if (sw.kind === 'unknown') unknown(sw.label);
  else if (sw.kind === 'conflict') conflict(sw.label, sw.gap, 0);
  else if (sw.kind === 'possible conflict')
    result.push({ label: sw.label, status: 'possible conflict', gap: sw.gap, limit: 0 });
  else clearance(sw.label, sw.gap, 0, sw.ref);

  let deckRearY: number | null = rearY;
  for (const item of fit?.items ?? []) {
    const pts = item.envelope.length
      ? item.envelope
      : item.solids.filter((s) => s.kind !== 'footprint').flatMap((s) => s.points);
    if (pts.length) {
      const y0 = bounds(pts).min.y;
      deckRearY = deckRearY === null ? y0 : Math.min(deckRearY, y0);
    }
  }
  if (!displayPts || deckRearY === null) unknown('Screen front overhang / control deck');
  else clearance('Screen front overhang / control deck', deckRearY - bounds(displayPts).max.y, gap);

  // 4. Vents, plug, tool, button access & rear room wall (solid vs temporary service space).
  const displaySpaces = eqParts.filter((p) => p.owner === 'display' && p.role === 'space');
  const wall = rearWallMetrics(c, sg, stand);
  for (const zPart of displaySpaces) {
    if (!solids.length) unknown(zPart.label + ' space / stand solids');
    else {
      let minSep = Infinity,
        flagged = false;
      for (const s of solids) {
        const sep = separation(zPart, s);
        minSep = Math.min(minSep, sep);
        if (sep < 2 * (tolerance ?? 0) - eps) {
          flagged = true;
          clearance(
            zPart.label + ' space / ' + s.label,
            sep,
            0,
            zPart.minimum === true || s.minimum === true,
          );
        }
      }
      if (!flagged)
        clearance(
          zPart.label + ' space / stand solids',
          minSep,
          0,
          solids.some((s) => s.minimum === true),
        );
    }
    const zMinY = bounds(zPart.points).min.y;
    if (zMinY < -eps)
      clearance(
        zPart.label + ' space / rear wall',
        wall.backClear === null ? null : wall.backClear + zMinY,
        0,
        zPart.minimum === true,
      );
  }

  clearance('Stand solid depth / rear wall', wall.solidMargin, 0, sg.incomplete);
  clearance('Rear service space (temporary) / rear wall', wall.serviceMargin, 0, wall.serviceRef);

  // 5. Cable bend, channel section & post route down to pedestal rear.
  const postGap =
    sg.displayRearY !== null && sg.postFrontY !== null ? sg.displayRearY - sg.postFrontY : null;
  if (stand.cableBend === null || postGap === null) unknown('Cable bend / behind display');
  else if (d.plug.depth !== null)
    clearance('Plug + cable bend / rear post', postGap - d.plug.depth - stand.cableBend, 0);
  else clearance('Cable bend / behind display', postGap - stand.cableBend, 0, true);

  clearance(
    'Stand cable channel / post section',
    stand.channelWidth !== null &&
      stand.channelDepth !== null &&
      stand.postWidth !== null &&
      stand.postDepth !== null
      ? Math.min(stand.postWidth - stand.channelWidth, stand.postDepth - stand.channelDepth)
      : null,
    0,
  );

  const entry = sg.route.at(-1);
  if (!entry || width === null || height === null)
    unknown('Stand cable route / pedestal rear entry');
  else {
    const stockUnknown = c.shell.left === null || c.shell.right === null;
    clearance(
      'Stand cable route / pedestal rear entry',
      Math.min(
        entry.x - (c.shell.left ?? 0),
        width - (c.shell.right ?? 0) - entry.x,
        entry.z,
        height - entry.z,
      ),
      0,
      sg.incomplete || stockUnknown,
    );
    for (const item of fit?.items ?? []) {
      const pts = item.envelope.length
        ? item.envelope
        : item.solids.filter((s) => s.kind !== 'footprint').flatMap((s) => s.points);
      if (pts.length && routeHitsBox(sg.route, bounds(pts)))
        conflict('Stand cable route / ' + item.label);
    }
  }

  // 6. Non-structural cable cover & mandatory physical review carry-through.
  if (hasCover(stand)) unknown(COVER_MSG);

  if (d.mass === null || stand.loadRatingKg === null)
    unknown('Stand load rating / display mass · enter display mass and load rating (kg)');
  else if (d.mass > stand.loadRatingKg + eps)
    conflict(
      `Stand load rating / display mass · ${d.mass} kg exceeds ${stand.loadRatingKg} kg rated load`,
    );
  else if (isExample)
    unknown('Stand load rating / display mass · example stand cannot establish rated capacity');
  else
    result.push({
      label: `Stand load rating / display mass (${d.mass} / ${stand.loadRatingKg} kg)`,
      status: 'within entered limits',
    });

  if (isExample) unknown('Example display stand · ' + EXAMPLE_MSG);
  for (const item of standEvidenceMissing(stand))
    if (item !== 'Measured stand dimensions (example only)') unknown('Display stand · ' + item);
  if (!isExample) unknown('Display stand · physical review required · ' + PHYSICAL_MSG);

  return result;
}

export function standMountTargets(shell: Shell, equipment?: Equipment, cabinet?: Cabinet) {
  const sg = standGeometry(standContext(shell, equipment, cabinet));
  if (!sg.active) return { targets: [] as { label: string; box: Bounds3 }[], incomplete: false };
  return {
    targets: solidStandParts(sg).map((p) => ({
      label: 'Equipment · ' + p.label,
      box: bounds(p.points),
    })),
    incomplete: sg.missing.length > 0,
  };
}

export function sightObstacles(c: Cabinet): { name: string; box: Bounds3 }[] {
  if (!c.equipment) return [];
  const out: { name: string; box: Bounds3 }[] = [];
  for (const p of cabinetEquipment(c).allParts)
    if (physical(p) && p.role !== 'space' && p.owner !== 'display' && p.points.length)
      out.push({ name: p.label, box: bounds(p.points) });
  return out;
}

export function standReviewObstacles(doc: Cabinet) {
  const sg = standGeometry(doc);
  return sg.active
    ? solidStandParts(sg).map((p) => ({
        owner: 'stand',
        label: p.label,
        box: bounds(p.points),
        excl: false,
      }))
    : [];
}

export function standTransportEnvelope(
  doc: Cabinet,
  env: Envelope,
  extents?: Bounds3 | null,
): Envelope {
  const sg = standGeometry(doc);
  if (!sg.active || sg.arrangement !== 'attached') return env;
  const b = sg.cabinetTransportBox;
  const unk = sg.incomplete;
  if (!b)
    return unk
      ? {
          ...env,
          width: null,
          depth: null,
          height: null,
          maxZ: null,
        }
      : env;
  const minX = env.minX === null ? b.min.x : Math.min(env.minX, b.min.x);
  const maxX = env.maxX === null ? b.max.x : Math.max(env.maxX, b.max.x);
  const minY = env.minY === null ? b.min.y : Math.min(env.minY, b.min.y);
  const maxY = env.maxY === null ? b.max.y : Math.max(env.maxY, b.max.y);
  const lowZ = Math.min(-env.lift, b.min.z, extents?.min.z ?? -env.lift);
  const highZ = Math.max(b.max.z, extents?.max.z ?? b.max.z);
  const minW = Math.max(env.minWidth ?? 0, maxX - minX);
  const minD = Math.max(env.minDepth ?? 0, maxY - minY);
  const minH = Math.max(env.minHeight ?? 0, highZ - lowZ);
  return {
    ...env,
    width: unk || env.width === null ? null : Math.max(env.width, minW),
    depth: unk || env.depth === null ? null : Math.max(env.depth, minD),
    height: unk || env.height === null ? null : Math.max(env.height, minH),
    minWidth: minW,
    minDepth: minD,
    minHeight: minH,
    minX,
    maxX,
    minY,
    maxY,
    maxZ: unk || env.maxZ === null ? null : Math.max(env.maxZ, minH),
  };
}

export function standCabinetMass(doc: Cabinet): { add: number | null; attached: boolean } {
  const stand = standOf(doc);
  return stand?.arrangement === 'attached'
    ? { add: stand.standMassKg, attached: true }
    : { add: 0, attached: false };
}

export function standReviewFindings(
  doc: Cabinet,
  tol: number | null,
  src: string,
  fp: { minX: number; maxX: number; minY: number; maxY: number } | null,
): ReviewFinding[] {
  const d = doc.equipment?.display,
    stand = standOf(doc);
  if (!d || !stand) return [];
  const sg = standGeometry(doc);
  if (!sg.active) return [];

  const out: ReviewFinding[] = [];
  const isExample = stand.kind === 'example';
  const source = stand.source.trim() || src;
  const add = (
    id: string,
    area: ReviewFinding['area'],
    pair: string,
    status: ReviewStatus,
    next: string,
    g?: number,
  ) =>
    out.push({
      id,
      area,
      pair,
      status,
      source,
      next,
      ...(g === undefined
        ? {}
        : { gap: r2(g), ...(tol === null ? {} : { worst: r2(g - 2 * tol) }), limit: 0 }),
    });

  // 1. Rear stand overhang / lateral stability.
  if (stand.arrangement === 'attached') {
    const ov = sg.cabinetTransportBox ? Math.max(0, -sg.cabinetTransportBox.min.y) : null;
    if (ov === null)
      add(
        'stand-overhang',
        'support',
        'Attached stand rear overhang',
        'unknown',
        'Complete attached stand dimensions to check rear overhang.',
      );
    else if (ov > eps) {
      const fromFp = fp ? fp.minY + ov : ov;
      if (fromFp > eps)
        add(
          'stand-overhang',
          'support',
          'Attached stand rear overhang / support footprint',
          'possible conflict',
          `Projects ${r2(fromFp)} in behind support — run stability trial and verify anti-tip restraint.`,
          -fromFp,
        );
    }
  } else {
    const sw = screenWidthCheck(doc, d, sg, stand);
    if (sw.kind === 'unknown')
      add(
        'stand-overhang',
        'support',
        'Floor stand footprint / display',
        'unknown',
        'Measure floor base and display dimensions.',
      );
    else if (sw.kind !== 'clear')
      add(
        'stand-overhang',
        'support',
        'Floor stand lateral overhang',
        sw.kind,
        `Screen overhangs floor base by ${r2(sw.over)} in — verify stability physically.`,
        -sw.over,
      );
  }

  // 2. Rear room wall clearance (solid vs temporary service).
  const wall = rearWallMetrics(doc, sg, stand);
  const addWall = (
    id: string,
    area: ReviewFinding['area'],
    pair: string,
    margin: number | null,
    ref: boolean,
    okText: string,
  ) => {
    if (margin === null)
      add(
        id,
        area,
        pair,
        'unknown',
        'Measure rear wall clearance (Behind shell), stand depth and rear service room.',
      );
    else {
      const st = evalStatus(margin, 0, tol, ref || isExample);
      add(
        id,
        area,
        pair,
        st,
        st === 'conflict' ? `Short by ${r2(-margin)} in against rear wall.` : okText,
        margin,
      );
    }
  };
  addWall(
    'stand-rear-clear',
    'support',
    'Stand solid depth / rear wall',
    wall.solidMargin,
    sg.incomplete,
    'Confirm rear wall and baseboard clearance.',
  );
  addWall(
    'stand-service-clear',
    'access',
    'Rear service clearance (temporary) / rear wall',
    wall.serviceMargin,
    wall.serviceRef,
    'Verify rear plug, vent and fastener access without opening controls.',
  );

  // 3. Load rating & physical review carry-through (masses stay in kg prose, never inch gap fields).
  if (d.mass === null || stand.loadRatingKg === null)
    add(
      'stand-load',
      'support',
      'Display mass / stand load rating',
      'unknown',
      'Record both display mass and stand load rating (kg).',
    );
  else if (d.mass > stand.loadRatingKg + eps)
    add(
      'stand-load',
      'support',
      'Display mass / stand load rating',
      'conflict',
      `Display (${d.mass} kg) exceeds ${stand.loadRatingKg} kg rated load.`,
    );
  else
    add(
      'stand-load',
      'support',
      'Display mass / stand load rating',
      isExample ? 'unknown' : 'within entered limits',
      isExample
        ? EXAMPLE_MSG
        : `Display (${d.mass} kg) within ${stand.loadRatingKg} kg rated load — confirm VESA pattern and fastener rating physically.`,
    );

  const missingEv = standEvidenceMissing(stand);
  add(
    'stand-physical',
    'support',
    'Display stand physical review',
    'unknown',
    isExample
      ? EXAMPLE_MSG
      : (missingEv.length
          ? 'Missing: ' + missingEv.join(', ') + '. '
          : 'Stand evidence recorded. ') + PHYSICAL_MSG,
  );
  if (hasCover(stand))
    add('stand-cover', 'support', 'Cable cover (non-structural)', 'unknown', COVER_MSG);

  // 4. Transport weight & handling (separate vs attached).
  const totalSep =
    stand.standMassKg !== null && d.mass !== null ? r2(stand.standMassKg + d.mass) : null;
  if (stand.arrangement === 'floor') {
    const b = sg.separateTransportBox;
    add(
      'stand-transport',
      'transport',
      'Separate floor stand and display transport',
      totalSep !== null && b && !isExample ? 'within entered limits' : 'unknown',
      totalSep !== null && b
        ? `Floor stand + display travel separately (${totalSep} kg · ${r2(b.max.x - b.min.x)} × ${r2(b.max.y - b.min.y)} × ${r2(b.max.z - b.min.z)} in).`
        : 'Weigh floor stand and display (kg) and complete stand bounds for separate transport.',
    );
  } else {
    add(
      'stand-transport',
      'transport',
      'Attached stand transport and separate display handling',
      totalSep !== null && sg.cabinetTransportBox && !isExample
        ? 'within entered limits'
        : 'unknown',
      totalSep !== null && sg.cabinetTransportBox
        ? `Attached stand (${stand.standMassKg} kg) travels with cabinet; dismount display (${d.mass} kg) separately.`
        : 'Weigh attached stand and display (kg) and complete attached stand bounds.',
    );
  }
  return out;
}

export function standAttachments(c: Cabinet): Attachment[] {
  const sg = standGeometry(c);
  if (!sg.active) return [];
  const start = sg.route[0],
    end = sg.route.at(-1);
  return [
    {
      id: 'stand:entry',
      label: 'Stand · Display cable entry',
      x: start?.x ?? null,
      y: start?.y ?? null,
      z: start?.z ?? null,
    },
    {
      id: 'stand:pedestal',
      label: 'Stand · Pedestal cable entry',
      x: end?.x ?? null,
      y: end?.y ?? null,
      z: end?.z ?? null,
    },
  ];
}

export function standWireObstacles(c: Cabinet): { bodies: Obstacle[]; missing: string[] } {
  const sg = standGeometry(c);
  if (!sg.active) return { bodies: [], missing: [] };
  const bodies: Obstacle[] = solidStandParts(sg).map((p) => {
    const obs: Obstacle = { owner: 'stand:' + p.standRole, label: p.label, box: bounds(p.points) };
    if (p.tilt) {
      const t = (p.tilt * Math.PI) / 180,
        cos = Math.cos(t),
        sin = Math.sin(t);
      const map = ({ x, y, z }: Point3) => ({ x, y: y * cos + z * sin, z: z * cos - y * sin });
      obs.local = { map, box: bounds(p.points.map(map)) };
    }
    return obs;
  });
  return { bodies, missing: sg.missing.length ? ['Display stand'] : [] };
}

function pointOnSeg(p: Point3, a: Point3, b: Point3, tol = 1e-4) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z,
    l2 = dx * dx + dy * dy + dz * dz;
  if (l2 <= 1e-12) return Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) <= tol;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / l2;
  return (
    t >= -tol &&
    t <= 1 + tol &&
    Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy, p.z - a.z - t * dz) <= tol
  );
}

const samePt = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= 1e-4;

function segOnRoute(a: Point3, b: Point3, route: Point3[]) {
  for (let i = 1; i < route.length; i++) {
    const r0 = route[i - 1],
      r1 = route[i];
    if (r0 && r1 && pointOnSeg(a, r0, r1) && pointOnSeg(b, r0, r1)) return true;
  }
  return false;
}

function channelValid(s: DisplayStand | undefined) {
  return (
    s?.channelWidth != null &&
    s.channelDepth !== null &&
    s.postWidth !== null &&
    s.postDepth !== null &&
    s.channelWidth <= s.postWidth + eps &&
    s.channelDepth <= s.postDepth + eps
  );
}

export function standRouteAccess(c: Cabinet) {
  const sg = standGeometry(c),
    ok = sg.active && sg.route.length >= 2 && channelValid(standOf(c)),
    start = sg.route[0],
    next = sg.route[1],
    end = sg.route.at(-1),
    attPart = sg.parts.find((p) => p.standRole === 'attachment'),
    basePart = sg.parts.find((p) => p.standRole === 'base'),
    attBox = attPart ? bounds(attPart.points) : null,
    baseBox = basePart ? bounds(basePart.points) : null;
  const isEntry = (
    a: Point3,
    b: Point3,
    fp: string | undefined,
    tp: string | undefined,
    i: number,
    n: number,
  ) =>
    !!start &&
    ((i === 1 && fp === 'display' && samePt(b, start)) ||
      (i === n - 1 && tp === 'display' && samePt(a, start)));
  const isRearExit = (a: Point3, b: Point3) =>
    !!start &&
    !!next &&
    next.y <= start.y + eps &&
    segOnRoute(a, b, sg.route) &&
    (samePt(a, start) || samePt(b, start));
  const isPedestalExit = (a: Point3, b: Point3) =>
    !!end && ((samePt(a, end) && b.y >= -eps) || (samePt(b, end) && a.y >= -eps));
  const onAttBottom = (a: Point3, b: Point3) =>
    !!attBox && Math.abs(a.z - attBox.min.z) <= 1e-4 && Math.abs(b.z - attBox.min.z) <= 1e-4;
  const aboveBase = (a: Point3, b: Point3) =>
    !!baseBox && a.z >= baseBox.max.z - 1e-4 && b.z >= baseBox.max.z - 1e-4;
  return {
    active: sg.active,
    allowHit: (
      a: Point3,
      b: Point3,
      owner: string,
      fp: string | undefined,
      tp: string | undefined,
      i: number,
      n: number,
    ) =>
      ok &&
      ((['stand:post', 'stand:cover', 'stand:bracket'].includes(owner) &&
        segOnRoute(a, b, sg.route)) ||
        (owner === 'display' && isRearExit(a, b)) ||
        (owner === 'stand:cover' && isPedestalExit(a, b)) ||
        (owner === 'stand:attachment' &&
          ((segOnRoute(a, b, sg.route) && onAttBottom(a, b)) ||
            (isPedestalExit(a, b) &&
              !!end &&
              !!attBox &&
              Math.abs(end.z - attBox.min.z) <= 1e-4))) ||
        (owner === 'stand:base' &&
          ((segOnRoute(a, b, sg.route) && aboveBase(a, b)) ||
            (isPedestalExit(a, b) &&
              !!baseBox &&
              (aboveBase(a, b) ||
                (baseBox.max.y <= eps && !!end && Math.abs(end.z - baseBox.max.z) <= 1e-4))))) ||
        (owner === 'stand:bracket' && isEntry(a, b, fp, tp, i, n))),
    isStandExterior: (
      a: Point3,
      b: Point3,
      fp: string | undefined,
      tp: string | undefined,
      i: number,
      n: number,
    ) => ok && (segOnRoute(a, b, sg.route) || isEntry(a, b, fp, tp, i, n)),
  };
}

export function standRouteWaypoints(
  c: Cabinet,
  fp: string | undefined,
  tp: string | undefined,
  a: Point3,
  b: Point3,
): { waypoints: Point3[]; anchor: Point3; target: Point3; reverse: boolean } | null {
  const sg = standGeometry(c);
  if (!sg.active || sg.route.length < 2 || !channelValid(standOf(c))) return null;
  if (fp?.startsWith('panel:dock:') || tp?.startsWith('panel:dock:')) return null;
  const isD = (p: string | undefined) => p === 'display' || p === 'stand:entry';
  const fwd = isD(fp) && !isD(tp),
    rev = isD(tp) && !isD(fp);
  if (!fwd && !rev) return null;
  const first = sg.route[0],
    last = sg.route.at(-1);
  if (!first || !last) return null;
  let core = samePt(fwd ? a : b, first) ? sg.route.slice(1) : [...sg.route];
  if (samePt(fwd ? b : a, last)) core = core.slice(0, -1);
  return {
    waypoints: rev ? [...core].reverse() : core,
    anchor: last,
    target: fwd ? b : a,
    reverse: rev,
  };
}

const srcP = 'Record the measurement source, tolerance and clearance';
const resP = 'Record support, loads and restraint';
const sweepP = 'Measure hinge, travel and tool room';
const liftP = 'Measure the lift path and connector slack';
const mountP = 'Measure bearing, retention and alignment';
const ctrlP = 'Check positions, reach and control bodies';
const standSvcP = 'Measure display stand access, service and cable paths';
const standSupP = 'Verify display stand load, clearance and stability';

export function accessInstallation(name: string, slot?: string): [AccessState, string] {
  if (slot !== undefined) {
    if (/removal|exit/i.test(slot)) return ['Extraction', liftP];
    if (/space|retention|service/i.test(slot))
      return ['Service', 'Check connectors and latch access'];
    if (/grip|lever/i.test(slot)) return ['Play', ctrlP];
    return ['Play', mountP];
  }
  if (name.startsWith('Freestanding display'))
    return ['Transport', 'Measure separate screen and stand'];
  if (/^(Rear service|Stand cable|Cable bend|Plug \+ cable bend|Cable cover)/.test(name))
    return ['Service', standSvcP];
  if (
    /^(Stand |Display stand|Example display stand|Display mounting bracket|Shell rear attachment|Bracket reach|Bracket alignment|Screen width overhang|Screen front overhang|Display housing \/ stand)/.test(
      name,
    )
  )
    return ['Play', standSupP];
  if (/^(Measurement source|Required gap)/.test(name)) return ['Play', srcP];
  if (/^(Bracket|Display mass|Rated orientation|Attachment evidence|Mount datum)/.test(name))
    return ['Play', 'Verify display mass and mounting hardware'];
  if (/^(Vent|Intake|Exhaust)/.test(name)) return ['Play', 'Trace the ventilation path'];
  if (/^(Connector|Tool|Controls|Button access)/.test(name))
    return ['Service', 'Measure plug, tool and button access'];
  if (/removal|extraction| · remove$/i.test(name)) return ['Extraction', liftP];
  if (/lid|travel|service/i.test(name)) return ['Service', sweepP];
  if (/^(Display|Bezel|Opening|Active image)/.test(name))
    return ['Play', 'Measure screen, bezel and clearances'];
  if (
    /^(Support|Restraint|Mount|Ledge|Left rail|Right rail|Overall width|Between stations|Pitch)/.test(
      name,
    )
  )
    return ['Play', mountP];
  return ['Play', 'Check equipment and stock dimensions'];
}

export function accessReviewGroup(f: ReviewFinding): [AccessState, string] {
  if (f.id.startsWith('stand-'))
    return f.area === 'transport'
      ? ['Transport', 'Measure separate stand, screen and passage handling']
      : f.area === 'access'
        ? ['Service', standSvcP]
        : ['Play', standSupP];
  if (f.area === 'transport')
    return ['Transport', 'Measure the passage, orientation and handling allowance'];
  if (f.area === 'ventilation')
    return ['Play', f.id === 'v-meta' ? srcP : 'Trace the ventilation path'];
  if (f.area === 'support')
    return f.id === 's-open' ? ['Service', 'Check stability under open load'] : ['Play', resP];
  if (f.inspect?.kind === 'removal') return ['Extraction', liftP];
  return ['Service', sweepP];
}
