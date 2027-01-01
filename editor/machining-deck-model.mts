import { assessButtonHole, assessPanelThickness } from '../hardware/button-catalog.mjs';
import { buttonProfiles, getButtonProfile, profileName } from '../hardware/button-profiles.mjs';
import { hardwareCatalog, type ButtonProfile, type LeverProfile } from '../hardware/catalog.mjs';
import type { PublishedPair } from '../hardware/deck-catalog.mjs';
import { deckOptions, type DeckOption } from '../hardware/deck-profiles.mjs';
import { outlineDistance } from '../model.mjs';
import { customLayer } from './cabinet-geometry.mjs';
import { cabinetStructure, cabinetVersion, inspectShell, type Cabinet } from './cabinet-model.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import {
  deckControlKey,
  expectedHardwareCatalog,
  stationLocalToDeck,
  validateControlMachining,
  validateDeckPockets,
  wrapDeckAngle as wrapAngle,
  type ControlHardwareCatalog,
  type ControlHardwareRef,
  type ControlMachining,
  type ControlMachiningState,
  type ControlMountHole,
  type ControlMountSlot,
  type ControlMounts,
  type ControlPlate,
  type ControlRecess,
  type ControlUnderside,
  type DeckConflict,
  type DeckConflictKind,
  type DeckMachiningDraft,
  type DeckMachiningTarget,
  type DeckPocket,
  type DeckPoint,
} from './machining-deck-schema.mjs';
import { machiningMeasure } from './machining-model.mjs';
import type { Unit } from './plan-document.mjs';
import { stationScene } from './station-geometry.mjs';
import {
  controlKinds,
  validatePlayers,
  type ControlKind,
  type PlayerLayout,
} from './station-model.mjs';

export {
  deckControlKey,
  expectedHardwareCatalog,
  stationLocalToDeck,
  validateControlMachining,
  validateDeckPockets,
};
export { isEmptyControlMachining } from './machining-deck-schema.mjs';
export type {
  ControlHardwareCatalog,
  ControlHardwareRef,
  ControlMachining,
  ControlMachiningState,
  ControlMountHole,
  ControlMountSlot,
  ControlMounts,
  ControlPlate,
  ControlRecess,
  ControlUnderside,
  DeckConflict,
  DeckConflictKind,
  DeckMachiningDraft,
  DeckMachiningTarget,
  DeckPocket,
  DeckPoint,
};

const MM = 25.4;
const EPS = 1e-9;
const TOL = 1e-7;
const ROUNDING_IN = 0.000050001;
const own = Object.hasOwn;
const mmIn = (v: number | null) => (v === null ? null : v / MM);
const notDoc = (what: string) => what + ' not documented.';
const OPEN = 'Through-opening';
const PLATE = 'Mounting plate ';
const MOUNT_PAT = 'Mounting hole pattern';
const NO_THICK = notDoc('Panel thickness');
const NO_UNDER = notDoc('Underside and connector envelope');
const TOO_DEEP = ' depth meets or exceeds deck stock.';
const DIFF_OPEN = 'Entered opening differs from ';
const THICK = 'thickness';
const POCKET = 'pocket';
const titleOf = (
  s: { readonly manufacturer: string; readonly model: string },
  tail?: string | null,
) => s.manufacturer + ' ' + s.model + (tail ? ' · ' + tail : '');
const levers: readonly LeverProfile[] = hardwareCatalog.profiles.filter(
  (p): p is LeverProfile => p.kind === 'lever',
);

export type ControlMachiningProvenance = 'none' | 'variant' | 'manual' | 'variant+manual';

export interface ControlHardwareOption {
  ref: ControlHardwareRef;
  label: string;
  manufacturer: string;
  model: string;
  hole: number | null;
  summary: string;
  unresolved: string[];
}

export interface ResolvedControlHardware {
  ref: ControlHardwareRef;
  label: string;
  manufacturer: string;
  model: string;
  hole: number | null;
  plate?: ControlPlate;
  plateThicknessIn: number | null;
  retainerOutsideRadiusIn: number | null;
  panelThicknessMm: { readonly min: number | null; readonly max: number | null } | null;
  maxPanelThickness?: PublishedPair;
  buttonProfile?: ButtonProfile;
  leverProfile?: LeverProfile;
  deckOption?: DeckOption;
  unresolved: string[];
  disclosures: string[];
}

export interface DeckMachiningPlanOptions {
  draft?: DeckMachiningDraft;
  previewControl?: { key: string; machining: ControlMachining | undefined };
  conflicts?: readonly DeckConflict[];
}

export interface DeckResolvedRecess {
  x: number;
  u: number;
  diameter: number;
  depth: number;
}

export interface DeckResolvedPlate {
  x: number;
  u: number;
  width: number;
  depth: number;
  angle: number;
  thickness?: number | null;
}

export interface DeckResolvedMountHole {
  index: number;
  x: number;
  u: number;
  diameter: number;
  kind: 'through' | 'blind';
  depth: number | null;
  slot?: ControlMountSlot;
}

export interface DeckResolvedUnderside {
  x: number;
  u: number;
  width: number;
  depth: number;
  height: number;
  angle: number;
}

export interface DeckMachiningControlPlan {
  key: string;
  stationId: string;
  stationLabel: string;
  stationAngle: number | null;
  controlId: string;
  label: string;
  kind: ControlKind;
  kindLabel: string;
  assignment: string;
  visibleDiameter: number | null;
  x: number | null;
  u: number | null;
  angle: number | null;
  state: ControlMachiningState;
  provenance: ControlMachiningProvenance;
  machining: ControlMachining | undefined;
  hardware: ResolvedControlHardware | null;
  hole: number | null;
  localThickness: number | null;
  coveringPocketId: string | null;
  recess: DeckResolvedRecess | null;
  plate: DeckResolvedPlate | null;
  mounts: { pattern: string; holes: DeckResolvedMountHole[] } | null;
  underside: DeckResolvedUnderside | null;
  unresolved: string[];
  disclosures: string[];
  conflicts: DeckConflict[];
  operations: string[];
}

export interface DeckMachiningSummary {
  measured: number;
  incomplete: number;
  conflict: number;
  unmeasured: number;
  total: number;
}

export interface DeckMachiningPlan {
  target: DeckMachiningTarget;
  unit: Unit;
  controls: DeckMachiningControlPlan[];
  pockets: DeckPocket[];
  conflicts: DeckConflict[];
  summary: DeckMachiningSummary;
  warnings: string[];
}

const deckId = (o: DeckOption) => o.profile.id + '/' + o.id;
const rnd = (v: number, d = 2) => Number(v.toFixed(d));
const ownControl = (controls: Record<string, ControlMachining | undefined>, key: string) =>
  own(controls, key) ? controls[key] : undefined;

function makeResolved(
  ref: ControlHardwareRef,
  label: string,
  src: { readonly manufacturer: string; readonly model: string },
  hole: number | null,
  unresolved: string[],
  disclosures: string[],
  extra: Partial<ResolvedControlHardware>,
): ResolvedControlHardware {
  return {
    ref,
    label,
    manufacturer: src.manufacturer,
    model: src.model,
    hole,
    plateThicknessIn: null,
    retainerOutsideRadiusIn: null,
    panelThicknessMm: null,
    unresolved,
    disclosures,
    ...extra,
  };
}

function buttonResolved(p: ButtonProfile): ResolvedControlHardware {
  const u: string[] = [];
  if (p.holeDiameterMm === null)
    u.push(
      p.holeRangeMm
        ? OPEN + ': ' + p.holeRangeMm.min + '–' + p.holeRangeMm.max + ' mm range.'
        : notDoc(OPEN),
    );
  if (p.panelThicknessMm === null) u.push(NO_THICK);
  if (p.retainerOutsideRadiusMm === null) u.push(notDoc('Retainer envelope'));
  u.push(NO_UNDER);
  return makeResolved(
    { catalog: 'button', id: p.id },
    profileName(p),
    p,
    mmIn(p.holeDiameterMm),
    u,
    [...p.unresolved],
    {
      retainerOutsideRadiusIn: mmIn(p.retainerOutsideRadiusMm),
      panelThicknessMm: p.panelThicknessMm,
      buttonProfile: p,
    },
  );
}

function leverResolved(p: LeverProfile): ResolvedControlHardware {
  const u: string[] = [];
  if (p.shaftOpeningDiameterMm === null)
    u.push(
      p.alphaSpecification
        ? OPEN +
            ': min ' +
            p.alphaSpecification.minimumPanelOpeningMm +
            ' mm (plate ' +
            p.alphaSpecification.plateBoreMm +
            ' mm).'
        : notDoc(OPEN + ' (shaft bore)'),
    );
  const pt = mmIn(p.plateThicknessMm);
  const plate: ControlPlate | undefined =
    p.plateWidthMm !== null && p.plateDepthMm !== null
      ? {
          width: p.plateWidthMm / MM,
          depth: p.plateDepthMm / MM,
          offsetX: 0,
          offsetY: 0,
          angle: 0,
          ...(pt !== null ? { thickness: pt } : {}),
        }
      : undefined;
  if (!plate) u.push(notDoc(PLATE + 'envelope'));
  if (pt === null) u.push(notDoc(PLATE + 'thickness'));
  u.push(notDoc(MOUNT_PAT), NO_UNDER);
  return makeResolved(
    { catalog: 'lever', id: p.id },
    titleOf(p, p.plate ? p.plate + ' base' : null),
    p,
    mmIn(p.shaftOpeningDiameterMm),
    u,
    [...p.unresolved],
    { ...(plate ? { plate } : {}), plateThicknessIn: pt, leverProfile: p },
  );
}

function deckResolved(o: DeckOption): ResolvedControlHardware {
  const u: string[] = [];
  let maxPanelThickness: PublishedPair | undefined;
  if (o.profile.kind === 'spinner') {
    u.push(
      OPEN + ' not documented (visible size is not a bore).',
      NO_THICK,
      notDoc(MOUNT_PAT),
      NO_UNDER,
    );
  } else {
    maxPanelThickness = o.profile.maxPanelThickness;
    const v = o.profile.variants.find((item) => o.id.startsWith(item.id + '-'));
    if (v?.opening.approximate && !o.id.includes('-alternate-'))
      u.push('Trim opening is approximate; verify bezel.');
    const m = o.profile.mounting;
    u.push(
      MOUNT_PAT +
        ': ' +
        m.fastenerCount +
        ' blind inserts (' +
        m.spacingMm.x +
        '×' +
        m.spacingMm.y +
        ' mm unsigned; coords/depth unknown).',
      NO_UNDER,
    );
  }
  return makeResolved(
    { catalog: 'deck', id: deckId(o) },
    titleOf(o.profile, o.label),
    o.profile,
    o.hole ?? null,
    u,
    [o.basis, ...o.profile.unresolved],
    { ...(maxPanelThickness ? { maxPanelThickness } : {}), deckOption: o },
  );
}

function toOption(r: ResolvedControlHardware): ControlHardwareOption {
  const inchBasis = r.deckOption?.id.endsWith('-in') ?? false;
  const parts = [
    r.hole !== null
      ? 'Ø ' + (inchBasis ? rnd(r.hole, 4) + ' in' : rnd(r.hole * MM) + ' mm') + ' bore'
      : 'Opening unverified',
  ];
  if (r.plate)
    parts.push('Plate ' + rnd(r.plate.width * MM, 1) + ' × ' + rnd(r.plate.depth * MM, 1) + ' mm');
  return {
    ref: r.ref,
    label: r.label,
    manufacturer: r.manufacturer,
    model: r.model,
    hole: r.hole,
    summary: parts.join(' · '),
    unresolved: r.unresolved,
  };
}

export function controlHardwareOptions(kind: ControlKind): ControlHardwareOption[] {
  const cat = expectedHardwareCatalog(kind);
  if (cat === 'button') return buttonProfiles.map((p) => toOption(buttonResolved(p)));
  if (cat === 'lever') return levers.map((p) => toOption(leverResolved(p)));
  return cat === 'deck' && (kind === 'trackball' || kind === 'spinner')
    ? deckOptions(kind).map((o) => toOption(deckResolved(o)))
    : [];
}

export function resolveControlHardware(
  ref: ControlHardwareRef | null | undefined,
  kind: ControlKind,
): ResolvedControlHardware | null {
  const cat = expectedHardwareCatalog(kind);
  if (ref?.catalog !== cat) return null;
  if (cat === 'button') {
    const p = getButtonProfile(ref.id);
    return p ? buttonResolved(p) : null;
  }
  if (cat === 'lever') {
    const p = levers.find((l) => l.id === ref.id);
    return p ? leverResolved(p) : null;
  }
  const o =
    kind === 'trackball' || kind === 'spinner'
      ? deckOptions(kind).find((item) => deckId(item) === ref.id)
      : undefined;
  return o ? deckResolved(o) : null;
}

const variantBaseline = (r: ResolvedControlHardware): ControlMachining => ({
  hardware: { catalog: r.ref.catalog, id: r.ref.id },
  hole: r.hole,
  ...(r.plate ? { plate: { ...r.plate } } : {}),
});

export function machiningFromHardware(
  ref: ControlHardwareRef,
  kind: ControlKind,
): { machining: ControlMachining; resolved: ResolvedControlHardware; unresolved: string[] } {
  const resolved = resolveControlHardware(ref, kind);
  if (!resolved) throw Error('Choose a documented hardware reference.');
  return { machining: variantBaseline(resolved), resolved, unresolved: [...resolved.unresolved] };
}

export function deckMachiningTarget(c: Cabinet): DeckMachiningTarget | null {
  const l = c.players;
  if (!l) return null;
  const thickness =
    (!c.mount && customLayer(c, 'top') ? c.geometry?.thickness : null) ?? l.thickness;
  return {
    kind: 'deck',
    id: 'players',
    label: 'Player deck (' + l.mode + ')',
    mode: l.mode,
    width: l.width,
    depth: l.depth,
    thickness,
    stationCount: l.stations.length,
    controlCount: l.stations.reduce((n, s) => n + s.controls.length, 0),
    pitch: inspectShell(c.shell).pitch,
  };
}

const conflictApplies = (c: DeckConflict, sId: string, cId: string, key: string) =>
  (c.controlId !== undefined &&
    (c.controlId === key || (c.controlId === cId && (!c.stationId || c.stationId === sId)))) ||
  (c.otherId !== undefined && (c.otherId === cId || c.otherId === key));

function provenanceOf(
  m: ControlMachining | undefined,
  r: ResolvedControlHardware | null,
): ControlMachiningProvenance {
  if (!m) return 'none';
  if (!m.hardware) return 'manual';
  return (
    r
      ? canonicalJson(m) === canonicalJson(variantBaseline(r))
      : m.hole === null && !m.recess && !m.plate && !m.mounts && !m.underside
  )
    ? 'variant'
    : 'variant+manual';
}

export function deckMachiningPlan(
  c: Cabinet,
  unit: Unit = 'in',
  options?: DeckMachiningPlanOptions,
): DeckMachiningPlan | null {
  const target = deckMachiningTarget(c);
  const l = c.players;
  if (!target || !l) return null;
  const thickness = target.thickness;
  const fmt = machiningMeasure(unit);
  const xyFmt = (px: number, py: number) => ' · X ' + fmt(px) + ' / Y ' + fmt(py);
  const dpFmt = (d: number) => ' · Depth ' + fmt(d);
  const tooDeep = (d: number) => thickness !== null && d >= thickness - EPS;
  const placed = new Map(stationScene(c)?.controls.map((item) => [item.control.id, item]));
  const allConflicts = [...(options?.conflicts ?? [])];
  const rawPockets =
    options?.draft && own(options.draft, 'pockets') ? options.draft.pockets : l.pockets;
  const pockets = validateDeckPockets(rawPockets, l.width, l.depth) ?? [];
  const badPocketIds = new Set<string>();
  const pocketDepthConflict = new Map<string, DeckConflict>();
  for (const cf of allConflicts)
    if (cf.pocketId !== undefined && (cf.kind === POCKET || cf.kind === THICK))
      badPocketIds.add(cf.pocketId);
  const pocketWarnings: string[] = [];
  for (const p of pockets) {
    if (thickness === null) {
      pocketWarnings.push('Deck pocket ' + p.label + ' requires measured deck thickness.');
    } else if (tooDeep(p.depth)) {
      badPocketIds.add(p.id);
      const cf: DeckConflict = { kind: THICK, pocketId: p.id, message: p.label + TOO_DEEP };
      pocketDepthConflict.set(p.id, cf);
      allConflicts.push(cf);
    } else if (thickness - p.depth < 0.125 - TOL) {
      pocketWarnings.push(
        p.label + ' leaves remaining web under 0.125 in; verify stock strength on scrap.',
      );
    }
  }
  const controls: DeckMachiningControlPlan[] = [];
  const summary: DeckMachiningSummary = {
    measured: 0,
    incomplete: 0,
    conflict: 0,
    unmeasured: 0,
    total: 0,
  };

  for (const s of l.stations) {
    for (const q of s.controls) {
      const key = deckControlKey(s.id, q.id);
      const raw =
        options?.previewControl?.key === key
          ? options.previewControl.machining
          : options?.draft
            ? ownControl(options.draft.controls, key)
            : q.machining;
      const m = validateControlMachining(raw, q.kind);
      const { recess: mr, plate: mp, mounts: mm, underside: mu } = m ?? {};
      const hw = m?.hardware ? resolveControlHardware(m.hardware, q.kind) : null;
      const at = (dx: number, dy: number, a = 0) =>
        q.x !== null && q.up !== null ? stationLocalToDeck(s, q.x + dx, q.up + dy, a) : null;
      const toRect = (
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
      const sceneItem = placed.get(q.id);
      const x = sceneItem?.x ?? origin?.x ?? null;
      const u = sceneItem?.u ?? origin?.u ?? null;

      const rPt = mr ? at(mr.offsetX, mr.offsetY) : null;
      const recess =
        mr && rPt ? { x: rPt.x, u: rPt.u, diameter: mr.diameter, depth: mr.depth } : null;
      const pRect = toRect(mp);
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
      const uRect = toRect(mu);
      const underside = uRect && mu ? { ...uRect, height: mu.height } : null;

      const itemConflicts = allConflicts.filter((cf) => conflictApplies(cf, s.id, q.id, key));
      const addThick = (message: string) => {
        const cf: DeckConflict = { kind: THICK, stationId: s.id, controlId: q.id, message };
        itemConflicts.push(cf);
        allConflicts.push(cf);
      };

      const badRecess = mr !== undefined && tooDeep(mr.depth);
      if (badRecess) addThick('Blind recess' + TOO_DEEP);
      const badMount = new Set<number>();
      for (const [index, h] of (mm?.holes ?? []).entries()) {
        if (h.kind === 'blind' && h.depth !== null && tooDeep(h.depth)) {
          badMount.add(index);
          addThick('Blind mount ' + (index + 1) + TOO_DEEP);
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
              const pcf = pocketDepthConflict.get(p.id);
              if (pcf) itemConflicts.push({ ...pcf, stationId: s.id, controlId: q.id });
              if (badPocketIds.has(p.id)) pocketIssue = true;
            } else pocketIssue = true;
          } else if (hit.length > 1) pocketIssue = true;
        }
      }

      const hasPocketConflict = pocketIssue || itemConflicts.some((cf) => cf.kind === POCKET);
      const localThickness =
        thickness === null ||
        hasPocketConflict ||
        badRecess ||
        (mr !== undefined && m?.hole === null) ||
        itemConflicts.some((cf) => cf.kind === THICK)
          ? null
          : mr
            ? thickness - mr.depth
            : coveringPocket
              ? thickness - coveringPocket.depth
              : thickness;

      const unresolved: string[] = [];
      const disclosures: string[] = [];
      if (mr && !badRecess && thickness !== null && thickness - mr.depth < 0.125 - TOL)
        disclosures.push('Recess leaves remaining web under 0.125 in; verify retention on scrap.');
      for (const [index, h] of (mm?.holes ?? []).entries()) {
        if (
          h.kind === 'blind' &&
          h.depth !== null &&
          !badMount.has(index) &&
          thickness !== null &&
          thickness - h.depth < 0.125 - TOL
        )
          disclosures.push('Blind mount ' + (index + 1) + ' leaves remaining web under 0.125 in.');
      }
      let blocking = badRecess || badMount.size > 0;
      if (x === null || u === null) {
        unresolved.push('Deck center coordinates incomplete.');
        if (m) blocking = true;
      }
      if (!m) {
        unresolved.push('No hardware or measured opening assigned.');
      } else {
        if (m.hardware && !hw) {
          unresolved.push('Reference unavailable (' + m.hardware.id + ').');
          blocking = true;
        }
        if (hw) {
          disclosures.push(...hw.disclosures);
          for (const item of hw.unresolved) {
            if (
              (m.hole !== null && item.startsWith(OPEN)) ||
              (mp && item.startsWith(PLATE + 'e')) ||
              (mp?.thickness != null && item.startsWith(PLATE + 't')) ||
              (mm && item.startsWith(MOUNT_PAT)) ||
              (mu && item === NO_UNDER)
            )
              continue;
            unresolved.push(item);
          }
          const bp = hw.buttonProfile;
          if (bp) {
            if (m.hole !== null && assessButtonHole(bp, m.hole * MM) === 'outside')
              disclosures.push(DIFF_OPEN + 'reference.');
            if (localThickness !== null) {
              if (assessPanelThickness(bp, localThickness * MM) === 'outside-documented-range')
                disclosures.push('Thickness outside documented range.');
              else if (
                bp.panelThicknessMm === null &&
                bp.geometricMaxPanelMm != null &&
                localThickness * MM > bp.geometricMaxPanelMm + 1e-6
              )
                disclosures.push(
                  'Thickness exceeds ~' + bp.geometricMaxPanelMm + ' mm CAD thread ceiling.',
                );
            }
          }
          const lp = hw.leverProfile;
          if (lp && m.hole !== null) {
            const a = lp.alphaSpecification;
            if (a && m.hole * MM < a.minimumPanelOpeningMm - EPS)
              disclosures.push('Opening below ' + a.minimumPanelOpeningMm + ' mm panel minimum.');
            else if (
              lp.shaftOpeningDiameterMm !== null &&
              Math.abs(m.hole - lp.shaftOpeningDiameterMm / MM) > ROUNDING_IN
            )
              disclosures.push(DIFF_OPEN + lp.shaftOpeningDiameterMm + ' mm callout.');
          }
          const opt = hw.deckOption;
          if (opt) {
            if (
              opt.hole !== undefined &&
              m.hole !== null &&
              Math.abs(m.hole - opt.hole) > ROUNDING_IN
            )
              disclosures.push(DIFF_OPEN + 'selected option.');
            if (opt.profile.kind === 'trackball' && localThickness !== null) {
              const mx = opt.profile.maxPanelThickness;
              const overIn = localThickness > mx.inches + EPS;
              const overMm = localThickness * MM > mx.mm + EPS;
              const lim = mx.mm + ' mm / ' + mx.inches + ' in';
              if (overIn && overMm) disclosures.push('Thickness exceeds ' + lim + ' max.');
              else if (overIn !== overMm)
                disclosures.push('Unit limits (' + lim + ') disagree; confirm stack.');
            }
          }
        } else if (m.hole === null) unresolved.push(OPEN + ' diameter required.');
        if (m.hole === null) blocking = true;
        if (l.width === null || l.depth === null) {
          unresolved.push('Deck width and depth required.');
          blocking = true;
        }
        if (
          (mr || coveringPocket || mm?.holes.some((h) => h.kind === 'blind')) &&
          thickness === null
        ) {
          unresolved.push('Deck thickness required for blind cuts.');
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
        operations.push('Through opening Ø ' + fmt(m.hole) + xyFmt(x, u));
      if (recess && !badRecess)
        operations.push(
          'Blind recess Ø ' +
            fmt(recess.diameter) +
            xyFmt(recess.x, recess.u) +
            dpFmt(recess.depth),
        );
      if (coveringPocket && !hasPocketConflict)
        operations.push('Uses pocket ' + coveringPocket.label + dpFmt(coveringPocket.depth));
      for (const h of mounts?.holes ?? []) {
        if (badMount.has(h.index)) continue;
        operations.push(
          (h.kind === 'blind' ? 'Blind' : 'Through') +
            (h.slot ? ' slot ' : ' mount ') +
            'Ø ' +
            fmt(h.diameter) +
            (h.slot ? ' × ' + fmt(h.slot.length) + ' @ ' + rnd(h.slot.angle, 4) + '°' : '') +
            xyFmt(h.x, h.u) +
            (h.depth !== null ? dpFmt(h.depth) : ''),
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
        angle: origin?.angle ?? (s.angle === null ? null : wrapAngle(s.angle)),
        state,
        provenance: provenanceOf(m, hw),
        machining: m,
        hardware: hw,
        hole: m?.hole ?? null,
        localThickness,
        coveringPocketId: coveringPocket?.id ?? null,
        recess,
        plate,
        mounts,
        underside,
        unresolved,
        disclosures,
        conflicts: itemConflicts,
        operations,
      });
    }
  }

  const warnings: string[] = [...pocketWarnings];
  if (l.width === null || l.depth === null) warnings.push('Measure deck width and depth.');
  if (thickness === null) warnings.push('Deck thickness unknown.');
  warnings.push('Verify hardware revisions, stack, wiring and fit on scrap.');
  return { target, unit, controls, pockets, conflicts: allConflicts, summary, warnings };
}

export function extractDeckMachiningDraft(c: Cabinet): DeckMachiningDraft {
  const controls: Record<string, ControlMachining | undefined> = {};
  const l = c.players;
  for (const s of l?.stations ?? [])
    for (const q of s.controls)
      if (q.machining) controls[deckControlKey(s.id, q.id)] = structuredClone(q.machining);
  return {
    controls,
    ...(l?.pockets?.length ? { pockets: structuredClone(l.pockets) } : {}),
  };
}

export function applyDeckMachiningDraft(c: Cabinet, draft: DeckMachiningDraft): Cabinet {
  const l = c.players;
  if (!l) throw Error('Cabinet has no player deck.');
  const validKeys = new Set<string>();
  for (const s of l.stations) for (const q of s.controls) validKeys.add(deckControlKey(s.id, q.id));
  for (const [key, value] of Object.entries(draft.controls))
    if (value !== undefined && !validKeys.has(key))
      throw Error('Player deck changed. Reopen machining.');

  const stations = l.stations.map((s) => ({
    ...s,
    controls: s.controls.map((q) => {
      const m = validateControlMachining(
        ownControl(draft.controls, deckControlKey(s.id, q.id)),
        q.kind,
      );
      const copy = { ...q };
      if (m) copy.machining = m;
      else delete copy.machining;
      return copy;
    }),
  }));
  const rawPockets = own(draft, 'pockets') ? draft.pockets : l.pockets;
  const pockets = validateDeckPockets(rawPockets, l.width, l.depth);
  const candidate: PlayerLayout = { ...l, stations };
  if (pockets) candidate.pockets = pockets;
  else delete candidate.pockets;
  const validated = validatePlayers(candidate);
  if (canonicalJson(validated) === canonicalJson(l)) return c;
  const next: Cabinet = { ...c, players: validated };
  next.schemaVersion = cabinetVersion(next);
  cabinetStructure(next);
  return next;
}
