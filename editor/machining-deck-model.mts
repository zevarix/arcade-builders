import { assessButtonHole, assessPanelThickness } from '../hardware/button-catalog.mjs';
import { buttonProfiles, getButtonProfile, profileName } from '../hardware/button-profiles.mjs';
import { hardwareCatalog, type ButtonProfile, type LeverProfile } from '../hardware/catalog.mjs';
import { deckOptions, type DeckOption } from '../hardware/deck-profiles.mjs';
import { cabinetStructure, cabinetVersion, inspectShell, type Cabinet } from './cabinet-model.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import {
  deckControlKey,
  expectedHardwareCatalog,
  isEmptyControlMachining,
  validateControlMachining,
  validateDeckPockets,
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
} from './machining-deck-schema.mjs';
import { machiningMeasure } from './machining-model.mjs';
import type { Unit } from './plan-document.mjs';
import { stationScene } from './station-geometry.mjs';
import {
  controlKinds,
  validatePlayers,
  type ControlKind,
  type PlayerLayout,
  type PlayerStation,
} from './station-model.mjs';

export {
  deckControlKey,
  expectedHardwareCatalog,
  isEmptyControlMachining,
  validateControlMachining,
  validateDeckPockets,
};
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
};

const MM = 25.4;
const RAD = Math.PI / 180;
const NO_THICK = 'Allowable panel thickness not documented.';
const NO_UNDER = 'Full underside and connector envelope not documented.';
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
  buttonProfile?: ButtonProfile;
  leverProfile?: LeverProfile;
  deckOption?: DeckOption;
  unresolved: string[];
  disclosures: string[];
}

export interface DeckPoint {
  x: number;
  u: number;
  angle: number;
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

const leverName = (p: LeverProfile) =>
  p.manufacturer + ' ' + p.model + (p.plate ? ' · ' + p.plate + ' base' : '');
const deckId = (o: DeckOption) => o.profile.id + '/' + o.id;
const wrapAngle = (deg: number) => {
  const w = ((((deg + 180) % 360) + 360) % 360) - 180;
  return w === -180 ? 180 : w === 0 ? 0 : w;
};

// Rigid station-local -> deck transform matching stationFrame(c) (#650).
export function stationLocalToDeck(
  station: Pick<PlayerStation, 'x' | 'up' | 'angle'>,
  localX: number,
  localU: number,
  localAngle = 0,
): DeckPoint | null {
  const { x, up, angle } = station;
  if (x === null || up === null || angle === null) return null;
  const c = Math.cos(angle * RAD);
  const s = Math.sin(angle * RAD);
  return {
    x: x + c * localX - s * localU,
    u: up + s * localX + c * localU,
    angle: wrapAngle(angle + localAngle),
  };
}

function buttonResolved(p: ButtonProfile): ResolvedControlHardware {
  const unresolved: string[] = [];
  if (p.holeDiameterMm === null) {
    unresolved.push(
      p.holeRangeMm
        ? 'Through-opening: ' +
            p.holeRangeMm.min +
            '–' +
            p.holeRangeMm.max +
            ' mm range; enter measured bore.'
        : 'Through-opening not documented; enter measured bore.',
    );
  }
  if (p.panelThicknessMm === null) unresolved.push(NO_THICK);
  if (p.retainerOutsideRadiusMm === null) unresolved.push('Retainer envelope not documented.');
  unresolved.push(NO_UNDER);
  return {
    ref: { catalog: 'button', id: p.id },
    label: profileName(p),
    manufacturer: p.manufacturer,
    model: p.model,
    hole: p.holeDiameterMm === null ? null : p.holeDiameterMm / MM,
    plateThicknessIn: null,
    retainerOutsideRadiusIn:
      p.retainerOutsideRadiusMm === null ? null : p.retainerOutsideRadiusMm / MM,
    panelThicknessMm: p.panelThicknessMm,
    buttonProfile: p,
    unresolved,
    disclosures: [...p.unresolved],
  };
}

function leverResolved(p: LeverProfile): ResolvedControlHardware {
  const unresolved: string[] = [];
  if (p.shaftOpeningDiameterMm === null) {
    unresolved.push(
      p.alphaSpecification
        ? 'Through-opening: min ' +
            p.alphaSpecification.minimumPanelOpeningMm +
            ' mm panel opening (plate bore ' +
            p.alphaSpecification.plateBoreMm +
            ' mm); enter measured bore.'
        : 'Through-opening (shaft bore) not documented; enter measured bore.',
    );
  }
  const plate: ControlPlate | undefined =
    p.plateWidthMm !== null && p.plateDepthMm !== null
      ? {
          width: p.plateWidthMm / MM,
          depth: p.plateDepthMm / MM,
          offsetX: 0,
          offsetY: 0,
          angle: 0,
        }
      : undefined;
  if (!plate) unresolved.push('Mounting plate envelope not documented.');
  if (p.plateThicknessMm === null) unresolved.push('Mounting plate thickness not documented.');
  unresolved.push('Mounting hole pattern (signed coordinates) not documented.', NO_UNDER);
  return {
    ref: { catalog: 'lever', id: p.id },
    label: leverName(p),
    manufacturer: p.manufacturer,
    model: p.model,
    hole: p.shaftOpeningDiameterMm === null ? null : p.shaftOpeningDiameterMm / MM,
    ...(plate ? { plate } : {}),
    plateThicknessIn: p.plateThicknessMm === null ? null : p.plateThicknessMm / MM,
    retainerOutsideRadiusIn: null,
    panelThicknessMm: null,
    leverProfile: p,
    unresolved,
    disclosures: [...p.unresolved],
  };
}

function deckResolved(o: DeckOption): ResolvedControlHardware {
  const unresolved: string[] = [];
  let panelThicknessMm: { readonly min: number | null; readonly max: number | null } | null = null;
  if (o.profile.kind === 'spinner') {
    unresolved.push(
      'Through-opening not documented; visible accessory diameter is not a bore.',
      NO_THICK,
      'Mounting hole pattern not documented.',
      NO_UNDER,
    );
  } else {
    panelThicknessMm = { min: null, max: o.profile.maxPanelThickness.mm };
    const v = o.profile.variants.find((item) => o.id.startsWith(item.id + '-'));
    if (v?.opening.approximate && !o.id.includes('-alternate-'))
      unresolved.push('Published trim opening is approximate; verify against bezel.');
    const m = o.profile.mounting;
    unresolved.push(
      'Mounting hole pattern: ' +
        m.fastenerCount +
        ' blind inserts (' +
        m.spacingMm.x +
        ' × ' +
        m.spacingMm.y +
        ' mm unsigned; signed positions and blind depth not documented).',
      NO_UNDER,
    );
  }
  return {
    ref: { catalog: 'deck', id: deckId(o) },
    label: o.profile.manufacturer + ' ' + o.profile.model + ' · ' + o.label,
    manufacturer: o.profile.manufacturer,
    model: o.profile.model,
    hole: o.hole ?? null,
    plateThicknessIn: null,
    retainerOutsideRadiusIn: null,
    panelThicknessMm,
    deckOption: o,
    unresolved,
    disclosures: [o.basis, ...o.profile.unresolved],
  };
}

function toOption(r: ResolvedControlHardware): ControlHardwareOption {
  const parts = [
    r.hole !== null ? 'Ø ' + Number((r.hole * MM).toFixed(2)) + ' mm bore' : 'Opening unverified',
  ];
  if (r.plate)
    parts.push(
      'Plate ' +
        Number((r.plate.width * MM).toFixed(1)) +
        ' × ' +
        Number((r.plate.depth * MM).toFixed(1)) +
        ' mm',
    );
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
  if (cat === 'deck' && (kind === 'trackball' || kind === 'spinner'))
    return deckOptions(kind).map((o) => toOption(deckResolved(o)));
  return [];
}

export function resolveControlHardware(
  ref: ControlHardwareRef | null | undefined,
  kind: ControlKind,
): ResolvedControlHardware | null {
  if (!ref) return null;
  const cat = expectedHardwareCatalog(kind);
  if (cat !== ref.catalog) return null;
  if (cat === 'button') {
    const p = getButtonProfile(ref.id);
    return p ? buttonResolved(p) : null;
  }
  if (cat === 'lever') {
    const p = levers.find((l) => l.id === ref.id);
    return p ? leverResolved(p) : null;
  }
  if (kind === 'trackball' || kind === 'spinner') {
    const o = deckOptions(kind).find((item) => deckId(item) === ref.id);
    return o ? deckResolved(o) : null;
  }
  return null;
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
  if (!resolved) throw Error('Choose a documented hardware reference for this control type.');
  return {
    machining: variantBaseline(resolved),
    resolved,
    unresolved: [...resolved.unresolved],
  };
}

export function deckMachiningTarget(c: Cabinet): DeckMachiningTarget | null {
  const l = c.players;
  if (!l) return null;
  return {
    kind: 'deck',
    id: 'players',
    label: l.mode === 'removable' ? 'Player deck (removable)' : 'Player deck (integrated)',
    mode: l.mode,
    width: l.width,
    depth: l.depth,
    thickness: l.thickness,
    stationCount: l.stations.length,
    controlCount: l.stations.reduce((n, s) => n + s.controls.length, 0),
    pitch: inspectShell(c.shell).pitch,
  };
}

const conflictApplies = (c: DeckConflict, sId: string, cId: string, key: string) =>
  c.controlId === key ||
  (c.controlId === cId && (!c.stationId || c.stationId === sId)) ||
  c.otherId === cId ||
  c.otherId === key;

function provenanceOf(
  m: ControlMachining | undefined,
  r: ResolvedControlHardware | null,
): ControlMachiningProvenance {
  if (!m) return 'none';
  if (!m.hardware) return 'manual';
  if (!r)
    return m.hole !== null || m.recess || m.plate || m.mounts || m.underside
      ? 'variant+manual'
      : 'variant';
  return canonicalJson(m) === canonicalJson(variantBaseline(r)) ? 'variant' : 'variant+manual';
}

export function deckMachiningPlan(
  c: Cabinet,
  unit: Unit = 'in',
  options?: DeckMachiningPlanOptions,
): DeckMachiningPlan | null {
  const target = deckMachiningTarget(c);
  const l = c.players;
  if (!target || !l) return null;
  const fmt = machiningMeasure(unit);
  const placed = new Map(stationScene(c)?.controls.map((item) => [item.control.id, item]));
  const allConflicts = [...(options?.conflicts ?? [])];
  const rawPockets =
    options?.draft && Object.hasOwn(options.draft, 'pockets') ? options.draft.pockets : l.pockets;
  const pockets = validateDeckPockets(rawPockets, l.width, l.depth) ?? [];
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
            ? options.draft.controls[key]
            : q.machining;
      const m = validateControlMachining(raw, q.kind);
      const hw = m?.hardware ? resolveControlHardware(m.hardware, q.kind) : null;
      const at = (dx: number, dy: number, a = 0) =>
        q.x !== null && q.up !== null ? stationLocalToDeck(s, q.x + dx, q.up + dy, a) : null;
      const origin = at(0, 0);
      const sceneItem = placed.get(q.id);
      const x = sceneItem?.x ?? origin?.x ?? null;
      const u = sceneItem?.u ?? origin?.u ?? null;

      const rPt = m?.recess ? at(m.recess.offsetX, m.recess.offsetY) : null;
      const recess =
        m?.recess && rPt
          ? { x: rPt.x, u: rPt.u, diameter: m.recess.diameter, depth: m.recess.depth }
          : null;
      const pPt = m?.plate ? at(m.plate.offsetX, m.plate.offsetY, m.plate.angle) : null;
      const plate =
        m?.plate && pPt
          ? { x: pPt.x, u: pPt.u, width: m.plate.width, depth: m.plate.depth, angle: pPt.angle }
          : null;
      const mHoles: DeckResolvedMountHole[] = [];
      for (const [index, h] of (m?.mounts?.holes ?? []).entries()) {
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
      const mounts =
        m?.mounts && mHoles.length ? { pattern: m.mounts.pattern, holes: mHoles } : null;
      const uPt = m?.underside
        ? at(m.underside.offsetX, m.underside.offsetY, m.underside.angle)
        : null;
      const underside =
        m?.underside && uPt
          ? {
              x: uPt.x,
              u: uPt.u,
              width: m.underside.width,
              depth: m.underside.depth,
              height: m.underside.height,
              angle: uPt.angle,
            }
          : null;

      const itemConflicts = allConflicts.filter((cf) => conflictApplies(cf, s.id, q.id, key));
      const localThickness =
        itemConflicts.some((cf) => cf.kind === 'thickness') || l.thickness === null
          ? null
          : m?.recess
            ? l.thickness - m.recess.depth > 1e-9
              ? l.thickness - m.recess.depth
              : null
            : l.thickness;

      const unresolved: string[] = [];
      const disclosures: string[] = [];
      let blocking = false;
      if (x === null || u === null) {
        unresolved.push('Deck center coordinates incomplete.');
        if (m) blocking = true;
      }
      if (!m) {
        unresolved.push('No hardware variant or measured opening assigned.');
      } else {
        if (m.hardware && !hw) {
          unresolved.push('Hardware reference unavailable (' + m.hardware.id + ').');
          blocking = true;
        }
        if (hw) {
          disclosures.push(...hw.disclosures);
          for (const item of hw.unresolved) {
            if (
              (m.hole !== null && item.startsWith('Through-opening')) ||
              (m.plate && item.startsWith('Mounting plate envelope')) ||
              (m.mounts && item.startsWith('Mounting hole pattern')) ||
              (m.underside && item === NO_UNDER)
            )
              continue;
            unresolved.push(item);
          }
          if (
            hw.buttonProfile &&
            m.hole !== null &&
            assessButtonHole(hw.buttonProfile, m.hole * MM) === 'outside'
          )
            disclosures.push('Entered opening differs from ' + hw.label + '.');
          if (
            hw.buttonProfile &&
            localThickness !== null &&
            assessPanelThickness(hw.buttonProfile, localThickness * MM) ===
              'outside-documented-range'
          )
            disclosures.push('Local thickness outside documented range for ' + hw.label + '.');
        } else if (m.hole === null) {
          unresolved.push('Through-opening diameter required.');
        }
        if (m.hole === null) blocking = true;
        if ((m.recess || m.mounts?.holes.some((h) => h.kind === 'blind')) && l.thickness === null) {
          unresolved.push('Deck thickness required for blind operations.');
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
        operations.push('Through opening Ø ' + fmt(m.hole) + ' · X ' + fmt(x) + ' / Y ' + fmt(u));
      if (recess)
        operations.push(
          'Blind recess Ø ' +
            fmt(recess.diameter) +
            ' · X ' +
            fmt(recess.x) +
            ' / Y ' +
            fmt(recess.u) +
            ' · Depth ' +
            fmt(recess.depth),
        );
      for (const h of mounts?.holes ?? []) {
        operations.push(
          (h.kind === 'blind' ? 'Blind' : 'Through') +
            (h.slot ? ' slot ' : ' mount ') +
            'Ø ' +
            fmt(h.diameter) +
            (h.slot ? ' × ' + fmt(h.slot.length) + ' @ ' + h.slot.angle + '°' : '') +
            ' · X ' +
            fmt(h.x) +
            ' / Y ' +
            fmt(h.u) +
            (h.depth !== null ? ' · Depth ' + fmt(h.depth) : ''),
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
        angle: origin?.angle ?? s.angle,
        state,
        provenance: provenanceOf(m, hw),
        machining: m,
        hardware: hw,
        hole: m?.hole ?? null,
        localThickness,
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

  const warnings: string[] = [];
  if (l.width === null || l.depth === null)
    warnings.push('Measure deck width and depth before cutting.');
  if (l.thickness === null) warnings.push('Deck thickness unknown; blind depths unverified.');
  warnings.push('Verify hardware revisions, stack, wiring clearance and physical fit on scrap.');
  return { target, unit, controls, pockets, conflicts: allConflicts, summary, warnings };
}

export function extractDeckMachiningDraft(c: Cabinet): DeckMachiningDraft {
  const controls: Record<string, ControlMachining | undefined> = {};
  for (const s of c.players?.stations ?? [])
    for (const q of s.controls)
      if (q.machining) controls[deckControlKey(s.id, q.id)] = structuredClone(q.machining);
  return {
    controls,
    ...(c.players?.pockets?.length ? { pockets: structuredClone(c.players.pockets) } : {}),
  };
}

export function applyDeckMachiningDraft(c: Cabinet, draft: DeckMachiningDraft): Cabinet {
  const l = c.players;
  if (!l) throw Error('Cabinet has no player deck.');
  const validKeys = new Set<string>();
  for (const s of l.stations) for (const q of s.controls) validKeys.add(deckControlKey(s.id, q.id));
  for (const [key, value] of Object.entries(draft.controls))
    if (value !== undefined && !validKeys.has(key))
      throw Error('Player deck changed. Reopen machining on the current layout.');

  const stations = l.stations.map((s) => ({
    ...s,
    controls: s.controls.map((q) => {
      const m = validateControlMachining(draft.controls[deckControlKey(s.id, q.id)], q.kind);
      const copy = { ...q };
      if (m) copy.machining = m;
      else delete copy.machining;
      return copy;
    }),
  }));
  const rawPockets = Object.hasOwn(draft, 'pockets') ? draft.pockets : l.pockets;
  const pockets = validateDeckPockets(rawPockets, l.width, l.depth);
  const candidate: PlayerLayout = {
    mode: l.mode,
    width: l.width,
    depth: l.depth,
    thickness: l.thickness,
    rise: l.rise,
    lift: l.lift,
    travel: l.travel,
    stations,
    ...(pockets ? { pockets } : {}),
  };
  const validated = validatePlayers(candidate);
  if (canonicalJson(validated) === canonicalJson(l)) return c;
  const next: Cabinet = { ...c, players: validated };
  next.schemaVersion = cabinetVersion(next);
  cabinetStructure(next);
  return next;
}
