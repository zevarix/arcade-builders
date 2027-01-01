import { assessButtonHole, assessPanelThickness } from '../hardware/button-catalog.mjs';
import { getButtonProfile, profileName } from '../hardware/button-profiles.mjs';
import { deckOptions } from '../hardware/deck-profiles.mjs';
import { outlineDistance, rectangleCorners, type Point } from '../model.mjs';
import { customLayer } from './cabinet-geometry.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import type {
  ControlMachiningState,
  DeckConflict,
  DeckMachiningControlPlan,
  DeckMachiningPlan,
  DeckMachiningPlanOptions,
  DeckPocket,
  DeckResolvedMountHole,
  DeckResolvedPlate,
  ResolvedControlHardware,
} from './machining-deck-model.mjs';
import {
  deckControlKey,
  stationLocalToDeck,
  validateControlMachining,
  validateDeckPockets,
  wrapDeckAngle,
  type ControlHardwareRef,
  type ControlMachining,
} from './machining-deck-schema.mjs';
import { Geo } from './outline-math.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { stationScene } from './station-geometry.mjs';
import { controlKinds, type ControlKind } from './station-model.mjs';

const MM = 25.4;
const RAD = Math.PI / 180;
const EPS = 1e-9;
export const TOL = 1e-7;
export const FLUSH_PROBE = 0.01;
export const DEFAULT_PLATE_T = 0.0625;
const THIN_WEB = 0.125;

// Catalog-free lever ID -> label index kept in 1-for-1 parity with hardware/catalog.mts by test.
export const LEVER_LABELS: Readonly<Record<string, string>> = Object.fromEntries(
  (
    [
      [
        'seimitsu-',
        'Seimitsu ',
        [
          ['ls-32-se', 'LS-32'],
          ['ls-32-01-ss', 'LS-32-01'],
          ['ls-32-sc-se', 'LS-32-SC'],
          ['ls-40-se', 'LS-40'],
          ['ls-56-vf', 'LS-56'],
          ['ls-56-01-vf', 'LS-56-01'],
          ['ls-58-01-ss', 'LS-58-01'],
        ],
      ],
      [
        'il-',
        'Industrias Lorenzo ',
        [
          ['a03442', 'Eurojoystick/2 (P/E2, A03442)'],
          ['a03551', 'Magnetic Joystick (P/MI, A03551)'],
        ],
      ],
      [
        'sanwa-',
        'Sanwa Denshi ',
        [
          ['jlf-tp-8y', 'JLF-TP-8Y'],
          ['jlf-tp-8y-sk', 'JLF-TP-8Y-SK'],
          ['jlf-tp-8yt', 'JLF-TP-8YT'],
          ['jlf-tp-8yt-sk', 'JLF-TP-8YT-SK'],
          ['jlx2-tp-8yt-sk', 'JLX2-TP-8YT-SK'],
        ],
      ],
      [
        'ultimarc-',
        'Ultimarc ',
        [
          ['ultrastik-360-oval', 'UltraStik 360 standard oval top'],
          ['ultrastik-360-ball', 'UltraStik 360 standard ball top'],
          ['ultrastik-360-flight', 'UltraStik 360 flight stick'],
          ['servostik', 'ServoStik (with servo motor)'],
          ['mag-stik-plus', 'Mag-Stik Plus (illustrated grip)'],
        ],
      ],
      [
        'baolian-',
        'Baolian ',
        [
          ['bl-iron-base', 'BL iron-base (injected ball)'],
          ['hall-35-unlit-no-connector', 'Hall 35 unlit (no board connector)'],
          ['hall-43-unlit-no-connector', 'Hall 43 clear unlit (no board connector)'],
          ['hall-43-lit-connector', 'Hall 43 clear lit (board connector)'],
        ],
      ],
      [
        'ist-alpha-',
        'IST Solution Alpha ',
        [
          ['45r', '45R (ISL-45R Alpha)'],
          ['47c', '47C (ISL-47C-B Alpha)'],
          ['49s', '49S (ISL-49S-CAlpha)'],
          ['n', 'N (ISL-N Alpha)'],
        ],
      ],
      [
        'crown-',
        'Crown (Samducksa) CWL-',
        [
          ['309mj', '309MJ'],
          ['309fj', '309FJ Ver. Helpme'],
          ['309mj-dx', '309MJ-DX'],
          ['309fj-dx', '309FJ-DX'],
          ['303fj', '303FJ'],
          ['303fj-dx', '303FJ-DX'],
          ['309fj-plus', '309FJ-Plus Ver. Helpme'],
        ],
      ],
    ] as const
  ).flatMap(([kp, lp, rows]) => rows.map(([k, l]) => [kp + k, lp + l] as const)),
);

// Catalog-parity documented panel opening specs (mm); verified against hardware/catalog.mts.
export const LEVER_LIMITS: Readonly<Record<string, { min?: number; shaft?: number }>> = {
  'il-a03442': { shaft: 35 },
  'il-a03551': { shaft: 35 },
  'ist-alpha-45r': { min: 35 },
  'ist-alpha-47c': { min: 35 },
  'ist-alpha-49s': { min: 35 },
  'ist-alpha-n': { min: 35 },
};

export interface Rect2 {
  x: number;
  y: number;
  width: number;
  depth: number;
  angle: number;
}
export interface Capsule2 {
  a: Point;
  b: Point;
  radius: number;
}

export const toRect = (r: {
  x: number;
  u: number;
  width: number;
  depth: number;
  angle: number;
}): Rect2 => ({
  x: r.x,
  y: r.u,
  width: r.width,
  depth: r.depth,
  angle: r.angle,
});

export const mountCapsule = (h: DeckResolvedMountHole, ox = 0, oy = 0): Capsule2 => {
  const half = h.slot ? (h.slot.length - h.diameter) / 2 : 0;
  const a = (h.slot?.angle ?? 0) * RAD;
  const dx = half * Math.cos(a);
  const dy = half * Math.sin(a);
  const x = h.x - ox;
  const y = h.u - oy;
  return { a: [x - dx, y - dy], b: [x + dx, y + dy], radius: h.diameter / 2 };
};

export const ctrlTag = (ctrl: DeckMachiningControlPlan) => ctrl.stationLabel + ' · ' + ctrl.label;

export const deckThickness = (c: Cabinet): number | null =>
  (!c.mount && customLayer(c, 'top') ? c.geometry?.thickness : null) ??
  c.players?.thickness ??
  null;

// Exact pitched deck projection matching stationFrame(c) in station-geometry.mts.
export function deckProjector(c: Cabinet) {
  const l = c.players;
  const { rearY, rear, width: shellW } = c.shell;
  const { pitch } = inspectShell(c.shell);
  if (
    !l?.width ||
    !l.depth ||
    pitch === null ||
    shellW === null ||
    rearY === null ||
    rear === null ||
    l.lift === null ||
    l.rise === null
  )
    return null;
  const offset = l.mode === 'integrated' ? 0 : l.thickness;
  if (offset === null) return null;
  const center = (shellW - l.width) / 2;
  const z0 = rear + l.lift + l.rise;
  const s = Math.sin(pitch * RAD);
  const v = Math.cos(pitch * RAD);
  const panel = (x: number, u: number, h = 0): Point3 => ({
    x: center + x,
    y: rearY + u * v + (offset + h) * s,
    z: z0 - u * s + (offset + h) * v,
  });
  const axesFor = (angleDeg: number): [Point3, Point3, Point3] => {
    const a = angleDeg * RAD;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    return [
      { x: ca, y: sa * v, z: -sa * s },
      { x: -sa, y: ca * v, z: -ca * s },
      { x: 0, y: s, z: v },
    ];
  };
  const prismFromRect = (r: Rect2, hTop: number, hBot: number) => {
    const pts = rectangleCorners(r);
    return {
      points: [hTop, hBot].flatMap((h) => pts.map(([x, u]) => panel(x, u, h))),
      axes: axesFor(r.angle),
    };
  };
  return { panel, axesFor, prismFromRect, center, rearY, rear, z0, s, v };
}

export function deckBlankOffset(c: Cabinet): { ox: number; oy: number } | null {
  const l = c.players;
  if (!l || l.width === null) return null;
  if (customLayer(c, 'top') && !c.mount && l.mode !== 'removable' && c.geometry) {
    const b = Geo.bounds(c.geometry.top);
    return { ox: l.width / 2 + b.x, oy: b.y };
  }
  const { width: shellW, left } = c.shell;
  if (shellW === null || left === null) return { ox: 0, oy: 0 };
  return { ox: left - (shellW - l.width) / 2, oy: 0 };
}

export function lightHardware(
  ref: ControlHardwareRef,
  kind: ControlKind,
): ResolvedControlHardware | null {
  if (ref.catalog === 'button') {
    const bp = getButtonProfile(ref.id);
    if (!bp) return null;
    const h = bp.holeDiameterMm;
    return {
      ref,
      label: profileName(bp),
      manufacturer: bp.manufacturer,
      model: bp.model,
      hole: h !== null ? h / MM : null,
      plateThicknessIn: null,
      retainerOutsideRadiusIn: null,
      panelThicknessMm: bp.panelThicknessMm
        ? { min: bp.panelThicknessMm.min, max: bp.panelThicknessMm.max }
        : null,
      buttonProfile: bp,
      unresolved: [],
      disclosures: [],
    };
  }
  if (ref.catalog === 'deck') {
    if (kind !== 'trackball' && kind !== 'spinner') return null;
    const opt = deckOptions(kind).find((o) => o.profile.id + '/' + o.id === ref.id);
    if (!opt) return null;
    const mx = 'maxPanelThickness' in opt.profile ? opt.profile.maxPanelThickness : undefined;
    return {
      ref,
      label:
        opt.profile.manufacturer + ' ' + opt.profile.model + (opt.label ? ' · ' + opt.label : ''),
      manufacturer: opt.profile.manufacturer,
      model: opt.profile.model,
      hole: opt.hole ?? null,
      plateThicknessIn: null,
      retainerOutsideRadiusIn: null,
      panelThicknessMm: null,
      ...(mx ? { maxPanelThickness: mx } : {}),
      deckOption: opt,
      unresolved: [],
      disclosures: [],
    };
  }
  const label = Object.hasOwn(LEVER_LABELS, ref.id) ? LEVER_LABELS[ref.id] : undefined;
  if (!label) return null;
  return {
    ref,
    label,
    manufacturer: '',
    model: label,
    hole: null,
    plateThicknessIn: null,
    retainerOutsideRadiusIn: null,
    panelThicknessMm: null,
    unresolved: [],
    disclosures: [],
  };
}

const cfApplies = (cf: DeckConflict, sId: string, cId: string, key: string) =>
  (cf.controlId === cId && (!cf.stationId || cf.stationId === sId)) ||
  cf.controlId === key ||
  (!cf.pocketId && (cf.otherId === cId || cf.otherId === key));

const THIN = ' leaves remaining web under 0.125 in';
const DIFF = 'Entered opening differs from ';
const REQ_T = 'Deck thickness required for ';
const ROUNDING_IN = 0.000050001;

export function deckHardwareDisclosures(
  m: ControlMachining,
  hw: ResolvedControlHardware,
  localThickness: number | null,
): string[] {
  const out: string[] = [];
  const bp = hw.buttonProfile;
  if (bp) {
    if (m.hole !== null && assessButtonHole(bp, m.hole * MM) === 'outside')
      out.push(DIFF + 'reference.');
    if (localThickness !== null) {
      if (assessPanelThickness(bp, localThickness * MM) === 'outside-documented-range')
        out.push('Thickness outside documented range.');
      else if (
        bp.panelThicknessMm === null &&
        bp.geometricMaxPanelMm != null &&
        localThickness * MM > bp.geometricMaxPanelMm + 1e-6
      )
        out.push('Thickness exceeds ~' + bp.geometricMaxPanelMm + ' mm CAD thread ceiling.');
    }
  }
  if (m.hardware?.catalog === 'lever' && m.hole !== null) {
    const lp = hw.leverProfile;
    const lim = Object.hasOwn(LEVER_LIMITS, m.hardware.id)
      ? LEVER_LIMITS[m.hardware.id]
      : undefined;
    const minMm = lp?.alphaSpecification?.minimumPanelOpeningMm ?? lim?.min;
    const shaftMm = lp?.shaftOpeningDiameterMm ?? lim?.shaft;
    if (minMm !== undefined && m.hole * MM < minMm - EPS)
      out.push('Opening below ' + minMm + ' mm panel minimum.');
    else if (shaftMm !== undefined && Math.abs(m.hole - shaftMm / MM) > ROUNDING_IN)
      out.push(DIFF + shaftMm + ' mm callout.');
  }
  const opt = hw.deckOption;
  if (opt) {
    if (opt.hole !== undefined && m.hole !== null && Math.abs(m.hole - opt.hole) > ROUNDING_IN)
      out.push(DIFF + 'selected option.');
    if (opt.profile.kind === 'trackball' && localThickness !== null) {
      const mx = opt.profile.maxPanelThickness;
      const overIn = localThickness > mx.inches + EPS;
      const overMm = localThickness * MM > mx.mm + EPS;
      const lim = mx.mm + ' mm / ' + mx.inches + ' in';
      if (overIn && overMm) out.push('Thickness exceeds ' + lim + ' max.');
      else if (overIn !== overMm) out.push('Unit limits (' + lim + ') disagree; confirm stack.');
    }
  }
  return out;
}

export function coreDeckPlan(
  c: Cabinet,
  unit: Unit = 'in',
  options?: DeckMachiningPlanOptions,
): DeckMachiningPlan | null {
  const l = c.players;
  if (!l) return null;
  const fmt = measurements(unit).length;
  const pockets =
    options?.draft && Object.hasOwn(options.draft, 'pockets')
      ? (validateDeckPockets(options.draft.pockets, l.width, l.depth) ?? [])
      : (l.pockets ?? []);
  const thickness = deckThickness(c);
  const has3D = deckProjector(c) !== null;
  const allConflicts: DeckConflict[] = [...(options?.conflicts ?? [])];
  const badPocketIds = new Set(allConflicts.flatMap((cf) => (cf.pocketId ? [cf.pocketId] : [])));
  const tooDeep = (d: number) => thickness !== null && d >= thickness - EPS;
  const pocketDepthCf = new Map<string, DeckConflict>();
  const warnings: string[] = [];
  for (const p of pockets) {
    if (thickness === null) {
      warnings.push('Deck pocket ' + p.label + ' requires measured deck thickness.');
    } else if (tooDeep(p.depth)) {
      const cf: DeckConflict = {
        kind: 'thickness',
        pocketId: p.id,
        message: 'Deck pocket ' + p.label + ' depth reaches or exceeds deck thickness.',
      };
      pocketDepthCf.set(p.id, cf);
      allConflicts.push(cf);
      badPocketIds.add(p.id);
    } else if (thickness - p.depth < THIN_WEB - TOL) {
      warnings.push(p.label + THIN + '; verify stock strength on scrap.');
    }
  }
  const placed = new Map((stationScene(c)?.controls ?? []).map((item) => [item.control.id, item]));
  const controls: DeckMachiningControlPlan[] = [];
  const summary = { measured: 0, incomplete: 0, conflict: 0, unmeasured: 0, total: 0 };
  for (const s of l.stations) {
    for (const q of s.controls) {
      const key = deckControlKey(s.id, q.id);
      const raw =
        options?.previewControl?.key === key
          ? options.previewControl.machining
          : options?.draft
            ? Object.hasOwn(options.draft.controls, key)
              ? options.draft.controls[key]
              : undefined
            : q.machining;
      const m = validateControlMachining(raw, q.kind);
      const { recess: mr, plate: mp, mounts: mm, underside: mu } = m ?? {};
      const hw = m?.hardware ? lightHardware(m.hardware, q.kind) : null;
      const at = (dx: number, dy: number, a = 0) =>
        q.x !== null && q.up !== null ? stationLocalToDeck(s, q.x + dx, q.up + dy, a) : null;
      const rectAt = (
        src:
          | { width: number; depth: number; offsetX: number; offsetY: number; angle: number }
          | undefined,
      ) => {
        const pt = src ? at(src.offsetX, src.offsetY, src.angle) : null;
        return src && pt
          ? { x: pt.x, u: pt.u, width: src.width, depth: src.depth, angle: pt.angle }
          : null;
      };
      const origin = at(0, 0);
      const sc = placed.get(q.id);
      const x = sc?.x ?? origin?.x ?? null;
      const u = sc?.u ?? origin?.u ?? null;
      const rPt = mr ? at(mr.offsetX, mr.offsetY) : null;
      const recess =
        mr && rPt ? { x: rPt.x, u: rPt.u, diameter: mr.diameter, depth: mr.depth } : null;
      const pRect = rectAt(mp);
      const plate: DeckResolvedPlate | null =
        pRect && mp
          ? { ...pRect, ...(mp.thickness != null ? { thickness: mp.thickness } : {}) }
          : null;
      const mHoles: DeckResolvedMountHole[] = [];
      for (const [index, h] of (mm?.holes ?? []).entries()) {
        const pt = at(h.dx, h.dy, h.slot?.angle ?? 0);
        if (pt)
          mHoles.push({
            index,
            x: pt.x,
            u: pt.u,
            diameter: h.diameter,
            kind: h.kind,
            depth: h.depth,
            ...(h.slot ? { slot: { length: h.slot.length, angle: pt.angle } } : {}),
          });
      }
      const mounts = mm && mHoles.length ? { pattern: mm.pattern, holes: mHoles } : null;
      const uRect = rectAt(mu);
      const underside = uRect && mu ? { ...uRect, height: mu.height } : null;
      const itemConflicts = allConflicts.filter((cf) => cfApplies(cf, s.id, q.id, key));
      const addThick = (message: string) => {
        const cf: DeckConflict = { kind: 'thickness', stationId: s.id, controlId: q.id, message };
        itemConflicts.push(cf);
        allConflicts.push(cf);
      };
      const disclosures: string[] = [];
      const badRecess = mr !== undefined && tooDeep(mr.depth);
      if (badRecess) addThick('Blind recess depth reaches or exceeds deck thickness.');
      else if (mr && thickness !== null && thickness - mr.depth < THIN_WEB - TOL)
        disclosures.push('Recess' + THIN + '; verify retention on scrap.');
      const badMount = new Set<number>();
      for (const [index, h] of (mm?.holes ?? []).entries()) {
        if (h.kind === 'blind' && h.depth !== null) {
          if (tooDeep(h.depth)) {
            badMount.add(index);
            addThick('Blind mount ' + (index + 1) + ' depth reaches or exceeds deck thickness.');
          } else if (thickness !== null && thickness - h.depth < THIN_WEB - TOL) {
            disclosures.push('Blind mount ' + (index + 1) + THIN + '.');
          }
        }
      }
      let coveringPocket: DeckPocket | null = null;
      let pocketIssue = false;
      if (x !== null && u !== null && pockets.length) {
        if (recess) {
          pocketIssue = pockets.some(
            (p) => outlineDistance(p, [recess.x, recess.u]) <= recess.diameter / 2 + TOL,
          );
        } else {
          const r = (m?.hole ?? q.diameter ?? 0) / 2;
          const hit: [DeckPocket, number][] = [];
          for (const p of pockets) {
            const d = outlineDistance(p, [x, u]);
            if (d <= r + TOL) hit.push([p, d]);
          }
          if (hit.length === 1 && hit[0]) {
            const [p, d] = hit[0];
            if (m?.hole != null && d + m.hole / 2 < -TOL) {
              coveringPocket = p;
              const pcf = pocketDepthCf.get(p.id);
              if (pcf) itemConflicts.push({ ...pcf, stationId: s.id, controlId: q.id });
              if (badPocketIds.has(p.id)) pocketIssue = true;
            } else pocketIssue = true;
          } else if (hit.length > 1) pocketIssue = true;
        }
      }
      const hasPocketCf = pocketIssue || itemConflicts.some((cf) => cf.kind === 'pocket');
      const localThickness =
        thickness === null ||
        hasPocketCf ||
        badRecess ||
        (mr !== undefined && m?.hole === null) ||
        itemConflicts.some((cf) => cf.kind === 'thickness')
          ? null
          : mr
            ? thickness - mr.depth
            : coveringPocket
              ? thickness - coveringPocket.depth
              : thickness;
      if (m && hw) disclosures.push(...deckHardwareDisclosures(m, hw, localThickness));
      const unresolved: string[] = [];
      let blocking = badRecess || badMount.size > 0;
      if (x === null || u === null) {
        unresolved.push('Deck center coordinates incomplete.');
        if (m) blocking = true;
      }
      if (!m) unresolved.push('No hardware or measured opening assigned.');
      else {
        if (l.width === null || l.depth === null) {
          unresolved.push('Deck width and depth required.');
          blocking = true;
        }
        if (m.hardware && !hw) {
          unresolved.push('Reference unavailable (' + m.hardware.id + ').');
          blocking = true;
        }
        if (m.hole === null) {
          unresolved.push('Through-opening diameter required.');
          blocking = true;
        }
        if (!has3D) {
          unresolved.push(
            'Deck position, pitch or shell dimensions required for underside checks.',
          );
          blocking = true;
        } else if (thickness === null) {
          unresolved.push(
            REQ_T +
              (mr || coveringPocket || mm?.holes.some((h) => h.kind === 'blind')
                ? 'blind cuts.'
                : 'underside clearance checks.'),
          );
          blocking = true;
        }
      }
      const state: ControlMachiningState = itemConflicts.length
        ? 'conflict'
        : !m
          ? 'unmeasured'
          : blocking
            ? 'incomplete'
            : 'measured';
      const operations: string[] = [];
      if (m?.hole != null && x !== null && u !== null)
        operations.push('Through opening Ø ' + fmt(m.hole) + ' @ X ' + fmt(x) + ', Y ' + fmt(u));
      if (recess && !badRecess)
        operations.push('Underside recess Ø ' + fmt(recess.diameter) + ' × ' + fmt(recess.depth));
      if (coveringPocket && !hasPocketCf && !badPocketIds.has(coveringPocket.id))
        operations.push(
          'Uses pocket ' + coveringPocket.label + ' · Depth ' + fmt(coveringPocket.depth),
        );
      for (const h of mHoles) {
        if (badMount.has(h.index)) continue;
        operations.push(
          (h.kind === 'blind' ? 'Blind ' : 'Through ') +
            (h.slot
              ? 'slot ' + fmt(h.diameter) + ' × ' + fmt(h.slot.length)
              : 'mount Ø ' + fmt(h.diameter)) +
            (h.depth !== null ? ' × ' + fmt(h.depth) : ''),
        );
      }
      summary[state]++;
      summary.total++;
      controls.push({
        key,
        stationId: s.id,
        stationLabel: s.label,
        stationAngle: s.angle,
        controlId: q.id,
        label: q.label,
        kind: q.kind,
        kindLabel: controlKinds[q.kind],
        assignment: q.assignment,
        visibleDiameter: q.diameter,
        x,
        u,
        angle: origin?.angle ?? (s.angle === null ? null : wrapDeckAngle(s.angle)),
        machining: m,
        hardware: hw,
        provenance: !m ? 'none' : m.hardware ? 'variant' : 'manual',
        state,
        hole: m?.hole ?? null,
        recess,
        plate,
        mounts,
        underside,
        localThickness,
        coveringPocketId: hasPocketCf ? null : (coveringPocket?.id ?? null),
        unresolved,
        disclosures,
        conflicts: itemConflicts,
        operations,
      });
    }
  }
  const sShell = inspectShell(c.shell);
  const target = {
    kind: 'deck' as const,
    id: 'players' as const,
    label: l.mode === 'removable' ? 'Removable player deck' : 'Integrated player deck',
    mode: l.mode,
    width: l.width,
    depth: l.depth,
    thickness,
    stationCount: l.stations.length,
    controlCount: summary.total,
    pitch: sShell.pitch,
  };
  if (l.width === null || l.depth === null) warnings.push('Measure deck width and depth.');
  if (thickness === null) warnings.push('Deck thickness unknown.');
  warnings.push('Verify hardware revisions, stack, wiring and fit on scrap.');
  return { target, unit, controls, pockets, conflicts: allConflicts, summary, warnings };
}

export function deckFramingZones(c: Cabinet): { label: string; points: Point3[] }[] {
  if (c.mount || !c.players) return [];
  const plan = coreDeckPlan(c, 'in');
  const proj = deckProjector(c);
  const thickness = deckThickness(c);
  if (!plan || !proj || thickness === null) return [];
  const zones: { label: string; points: Point3[] }[] = [];
  for (const ctrl of plan.controls) {
    if (!ctrl.machining || ctrl.x === null || ctrl.u === null) continue;
    const tag = ctrlTag(ctrl);
    if (ctrl.hole !== null)
      zones.push({
        label: tag + ' opening',
        points: proj.prismFromRect(
          { x: ctrl.x, y: ctrl.u, width: ctrl.hole, depth: ctrl.hole, angle: ctrl.angle ?? 0 },
          FLUSH_PROBE,
          -thickness - FLUSH_PROBE,
        ).points,
      });
    if (ctrl.recess)
      zones.push({
        label: tag + ' recess',
        points: proj.prismFromRect(
          {
            x: ctrl.recess.x,
            y: ctrl.recess.u,
            width: ctrl.recess.diameter,
            depth: ctrl.recess.diameter,
            angle: ctrl.angle ?? 0,
          },
          -thickness + Math.min(ctrl.recess.depth, thickness),
          -thickness - FLUSH_PROBE,
        ).points,
      });
    if (ctrl.plate)
      zones.push({
        label: tag + ' mounting plate',
        points: proj.prismFromRect(
          toRect(ctrl.plate),
          -thickness,
          -thickness - (ctrl.plate.thickness ?? DEFAULT_PLATE_T),
        ).points,
      });
    if (ctrl.underside)
      zones.push({
        label: tag + ' underside',
        points: proj.prismFromRect(
          toRect(ctrl.underside),
          -thickness,
          -(thickness + ctrl.underside.height),
        ).points,
      });
    for (const h of ctrl.mounts?.holes ?? []) {
      const w = h.slot ? h.slot.length : h.diameter;
      const a = h.slot ? h.slot.angle : (ctrl.angle ?? 0);
      const hTop =
        h.kind === 'blind' && h.depth !== null
          ? -thickness + Math.min(h.depth, thickness)
          : FLUSH_PROBE;
      zones.push({
        label: tag + ' mount ' + (h.index + 1),
        points: proj.prismFromRect(
          { x: h.x, y: h.u, width: w, depth: h.diameter, angle: a },
          hTop,
          -thickness - FLUSH_PROBE,
        ).points,
      });
    }
  }
  for (const p of plan.pockets)
    zones.push({
      label: /\bpocket\b/i.test(p.label) ? p.label : p.label + ' pocket',
      points: proj.prismFromRect(
        { x: p.x, y: p.y, width: p.width, depth: p.height, angle: 0 },
        -thickness + Math.min(p.depth, thickness),
        -thickness - FLUSH_PROBE,
      ).points,
    });
  return zones;
}
