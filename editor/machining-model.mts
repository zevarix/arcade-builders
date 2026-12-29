import {
  inspectDesign,
  isButtonControl,
  machiningProjection,
  mountingThickness,
  normalizeDesign,
  plateProjection,
  projectedMounts,
  undersideProjection,
  type Design,
  type Component,
  type ComponentKind,
  type MeasurementUnits,
} from '../model.mjs';
import { hardwareCatalog, type LeverProfile } from '../hardware/catalog.mjs';
import {
  assessPanelThickness,
  assessButtonHole,
  holeLabel,
  mountingLabel,
} from '../hardware/button-catalog.mjs';
import {
  buttonProfiles,
  getButtonProfile,
  matchesButtonDimensions,
  profileName,
  pocketRetainerConflict,
  retainerConflictWarnings,
  thicknessNote,
} from '../hardware/button-profiles.mjs';
import {
  deckOptions,
  getDeckOption,
  deckThicknessNote,
  matchesDeckDimensions,
  type DeckOption,
} from '../hardware/deck-profiles.mjs';
import { mountReview, plateReview, pocketCuts, roundCut } from './machining-contact.mjs';
import { compareCutter } from './pocket-tool.mjs';

export interface MachiningPart {
  id: string;
  label: string;
  reference: string;
  opening: number | null;
  thickness: number | null;
  limits: string;
  warnings: string[];
  operations: string[];
}

const levers: readonly LeverProfile[] = hardwareCatalog.profiles.filter((p) => p.kind === 'lever');
function leverName(p: LeverProfile) {
  return p.manufacturer + ' ' + p.model + (p.plate ? ' · ' + p.plate + ' base' : '');
}
function deckName(o: DeckOption) {
  return o.profile.manufacturer + ' ' + o.profile.model + ' · ' + o.label;
}
function deckId(o: DeckOption) {
  return o.profile.id + '/' + o.id;
}
export const machiningLevers = levers.map((p) => ({ id: p.id, label: leverName(p) }));
export const machiningButtons = buttonProfiles.map((p) => ({ id: p.id, label: profileName(p) }));
export function machiningDeck(kind: ComponentKind) {
  return deckOptions(kind).map((o) => ({ id: deckId(o), label: deckName(o) }));
}

// A comparison is a session-local lookup. Retainer checks see the selected
// variant on every control, while all bore and panel geometry stays unchanged.
function comparison(p: Component, id: string | undefined): Component {
  if (!id || p.kind === 'stick') return p;
  if (isButtonControl(p.kind)) return { ...p, hardwareProfileId: id };
  const selected = deckOptions(p.kind).find((o) => deckId(o) === id);
  return {
    ...p,
    deckReference: { profileId: selected?.profile.id ?? '', optionId: selected?.id ?? '' },
  };
}
function unverified(row: MachiningPart, unknown: boolean) {
  row.reference = unknown ? 'Reference unavailable' : 'Manual';
  row.limits = 'Opening and stack limits unverified';
  row.warnings.push(
    unknown
      ? 'Reference unavailable. Check the variant and saved dimensions.'
      : 'Match the actual hardware and verify the opening before cutting.',
  );
}

function leverReview(row: MachiningPart, p: Component, id: string | undefined) {
  const ref = levers.find((l) => l.id === id);
  if (!ref) {
    unverified(row, !!id);
    return;
  }
  row.reference = leverName(ref);
  const {
    plateWidthMm: w,
    plateDepthMm: d,
    plateThicknessMm: t,
    shaftOpeningDiameterMm: bore,
    alphaSpecification: alpha,
  } = ref;
  const notes: string[] = [];
  // Match only the displayed dimension, never declare a tolerance or
  // generate a hole center from unsigned dimensions on a reference drawing.
  const differs = (inches: number, mm: number) => Math.abs(inches - mm / 25.4) > 0.000050001;
  if (w !== null && d !== null) {
    notes.push('Plate ' + w + ' × ' + d + ' mm' + (t === null ? '' : ' · ' + t + ' mm thick'));
    if (!p.plate) row.warnings.push('Measure the actual plate, offset and angle.');
    else if (
      differs(p.plate.width, w) ||
      differs(p.plate.depth, d) ||
      (t !== null && p.plate.thickness !== null && differs(p.plate.thickness, t))
    )
      row.warnings.push(
        'Plate dimensions differ from this reference. Check the variant and orientation.',
      );
  } else notes.push('Plate envelope unknown');
  if (alpha) {
    notes.push(
      'Panel opening minimum ' +
        alpha.minimumPanelOpeningMm +
        ' mm · separate plate bore ' +
        alpha.plateBoreMm +
        ' mm',
    );
    if (p.hole !== null && p.hole * 25.4 < alpha.minimumPanelOpeningMm - 1e-9)
      row.warnings.push('Opening below panel minimum. The plate bore is a different feature.');
  } else if (bore !== null) {
    notes.push('Shaft opening Ø ' + bore + ' mm');
    if (p.hole !== null && differs(p.hole, bore))
      row.warnings.push('Opening differs from the shaft opening callout.');
  } else
    row.warnings.push('Panel bore unknown. Check full shaft travel and dust washer clearance.');
  if (ref.roundMountHoleDiameterMm !== null)
    notes.push('Plate hole Ø ' + ref.roundMountHoleDiameterMm + ' mm · panel pilot unknown');
  if (ref.mountingSpacingsMm) {
    const a = ref.mountingSpacingsMm;
    notes.push(
      (a.feature === 'round-holes' ? 'Round' : 'Slotted') + ' spacing ' + a.x + ' × ' + a.y + ' mm',
    );
  }
  row.limits = notes.join(' · ');
  row.warnings.push(
    'Verify the signed mounting pattern, shaft height, throw and fastener engagement on the installed stack.',
  );
}

function deckReview(row: MachiningPart, p: Component, local: boolean) {
  const option = getDeckOption(p);
  if (!option) {
    unverified(row, !!p.deckReference);
    return;
  }
  row.reference = deckName(option);
  row.limits = deckThicknessNote(option, row.thickness, local);
  if (!matchesDeckDimensions(p, option))
    row.warnings.push('Saved dimensions differ from the selected deck option.');
  if (option.profile.kind === 'spinner')
    row.warnings.push(
      'Only the visible accessory diameter is listed. Measure the spinner bore and flyweight clearance.',
    );
  else {
    const { maxPanelThickness: max, mounting } = option.profile;
    if (
      row.thickness !== null &&
      (row.thickness * 25.4 > max.mm + 1e-9 || row.thickness > max.inches + 1e-9)
    )
      row.warnings.push(
        'Above at least one published thickness limit. Verify the selected trim and unit basis.',
      );
    row.warnings.push(
      mounting.fastenerCount +
        ' blind inserts · Verify actual positions and depths separately from housing holes.',
    );
  }
}

function buttonReview(
  row: MachiningPart,
  p: Component,
  local: boolean,
  projection: ReturnType<typeof machiningProjection>,
) {
  const button = getButtonProfile(p.hardwareProfileId);
  if (!button) {
    unverified(row, !!p.hardwareProfileId);
    return;
  }
  row.reference = profileName(button);
  const seat = pocketRetainerConflict(p, projection);
  const prefix = mountingLabel(button) + ' · ' + holeLabel(button) + ' · ';
  if (seat) row.warnings.push(seat);
  row.limits =
    prefix +
    (seat
      ? 'Check retainer seating before comparing thickness.'
      : thicknessNote(button, row.thickness, local));
  if (!matchesButtonDimensions(p, button))
    row.warnings.push('Saved opening or outer diameter differs from the reference.');
  if (assessButtonHole(button, p.hole === null ? null : p.hole * 25.4) === 'not-documented')
    row.warnings.push('Opening is undocumented. Measure the fitted part independently.');
  if (
    !seat &&
    row.thickness !== null &&
    assessPanelThickness(button, row.thickness * 25.4) === 'outside-documented-range'
  )
    row.warnings.push(
      'Outside the documented panel thickness range. Check actual layers and retention.',
    );
  if (local && button.retainerOutsideRadiusMm === null)
    row.warnings.push('Retainer envelope unknown. Check the clip or nut against all walls.');
}

export function machiningMeasure(unit: MeasurementUnits) {
  return (inches: number | null) => {
    if (inches === null) return 'Unknown';
    const n = inches * (unit === 'mm' ? 25.4 : 1);
    const rounded = Number(n.toFixed(4));
    return (
      (rounded === 0 && n !== 0 ? (n < 0 ? '−' : '') + '<0.0001' : String(rounded)) + ' ' + unit
    );
  };
}
export function machiningPlan(
  input: Design,
  unit: MeasurementUnits = 'in',
  references?: ReadonlyMap<string, string>,
) {
  const design = normalizeDesign(input);
  design.parts = design.parts.map((p) => comparison(p, references?.get(p.id)));
  const m = machiningMeasure(unit);
  const projection = machiningProjection(design);
  const plates = plateProjection(design);
  const underside = undersideProjection(design);
  const mounts = projectedMounts(design);
  const cuts = pocketCuts(design);
  const warnings = Array.from(
    new Set([
      ...inspectDesign(design),
      ...projection.warnings,
      ...plates.warnings,
      ...underside.warnings,
      ...retainerConflictWarnings(design, projection),
    ]),
  );
  const edge = (cut: ReturnType<typeof pocketCuts>[number]) =>
    compareCutter(design.panel, cut, { diameter: null, reach: null, tip: null }, false, m).text;
  const pockets = (design.pockets ?? []).map((p, i) => {
    if (p.radius === 0)
      warnings.push(p.label + ' · A round cutter cannot form square inside corners.');
    return (
      'Pocket ' +
      (i + 1) +
      ' · ' +
      p.label +
      ' · X ' +
      m(p.x) +
      ' / Y ' +
      m(p.y) +
      ' · ' +
      m(p.width) +
      ' × ' +
      m(p.height) +
      ' · Radius ' +
      m(p.radius) +
      ' · Depth from underside ' +
      m(p.depth) +
      ' · ' +
      edge(p)
    );
  });
  const panelIssues = warnings.length;
  if (cuts.length || mounts.some((mount) => mount.hole.kind === 'blind'))
    warnings.push(
      'Blind dimensions start at the original underside. Check cutter diameter, corner access, usable reach and tip projection on scrap.',
    );
  warnings.push(
    'Verify contact, layers, wiring, retention and remaining material strength on real hardware. No minimum safe thickness is inferred.',
  );
  const parts = design.parts.map((p): MachiningPart => {
    const thickness = mountingThickness(design, p, projection);
    const row: MachiningPart = {
      id: p.id,
      label: p.label,
      reference: '',
      opening: p.hole,
      thickness,
      limits: '',
      warnings: [],
      operations: [],
    };
    const cut = roundCut(p);
    const shared = projection.coverage.get(p.id);
    if (thickness === null)
      row.warnings.push('Local thickness withheld. Resolve machining conflicts.');
    if (p.hole === null) row.warnings.push('Opening unknown. No through bore scheduled.');
    else
      row.operations.push('Through opening Ø ' + m(p.hole) + ' · X ' + m(p.x) + ' / Y ' + m(p.y));
    if (cut)
      row.operations.push(
        'Blind recess Ø ' +
          m(cut.width) +
          ' · X ' +
          m(cut.x) +
          ' / Y ' +
          m(cut.y) +
          ' · Depth from underside ' +
          m(cut.depth) +
          ' · ' +
          edge(cut),
      );
    if (shared)
      row.operations.push(
        'Uses shared pocket ' +
          ((design.pockets?.indexOf(shared) ?? -1) + 1) +
          ' · ' +
          shared.label +
          ' · Depth from underside ' +
          m(shared.depth),
      );
    const local = !!cut || !!shared;
    if (isButtonControl(p.kind)) buttonReview(row, p, local, projection);
    else if (p.kind === 'stick') leverReview(row, p, references?.get(p.id));
    else deckReview(row, p, local);
    const fasteners = mounts.filter((mount) => mount.partId === p.id);
    for (const mount of fasteners)
      row.operations.push(mountReview(mount, cuts, design, mounts, m, row.warnings));
    return row;
  });
  const rows = new Map(parts.map((row) => [row.id, row]));
  const warnOwner = (id: string, warning: string) => rows.get(id)?.warnings.push(warning);
  for (const plate of plates.plates) {
    const row = rows.get(plate.partId);
    if (row) row.operations.push(...plateReview(plate, cuts, mounts, m, row.warnings, warnOwner));
  }
  return { parts, pockets, warnings, panelIssues };
}
