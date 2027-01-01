import {
  buttonCatalog,
  assessPanelThickness,
  assessButtonHole,
  holeLabel,
} from './button-catalog.mjs';
import type { ButtonProfile } from './catalog.mjs';
import {
  createPart,
  faceScale,
  isButtonControl,
  normalizeDesign,
  mountingThickness,
  machiningProjection,
  outlineDistance,
} from '../model.mjs';
import type { Component, Design } from '../model.mjs';

// The source catalog remains in millimeters. Store exact converted dimensions
// in the design, not a live link that can change a saved controller later.
const MM_PER_INCH = 25.4;
const DISPLAY_ROUNDING_IN = 0.000050001;

export const buttonProfiles: readonly ButtonProfile[] = buttonCatalog;

export function getButtonProfile(id: string | undefined): ButtonProfile | undefined {
  return buttonProfiles.find((profile) => profile.id === id);
}

// Explicit compact creation uses documented flange and bore, not a
// guessed reduction of the ordinary auxiliary button.
export function createCompactAuxiliary(id: string, x: number, y: number): Component {
  const profile = getButtonProfile('seimitsu-ps-14-dn');
  if (profile?.flangeDiameterMm == null || profile.holeDiameterMm === null)
    throw Error('Compact auxiliary reference is unavailable.');
  return {
    ...createPart('auxiliary', id, x, y, 'Compact auxiliary'),
    diameter: profile.flangeDiameterMm / MM_PER_INCH,
    hole: profile.holeDiameterMm / MM_PER_INCH,
    hardwareProfileId: profile.id,
  };
}

export function profileName(profile: ButtonProfile): string {
  return profile.manufacturer + ' ' + profile.model;
}

export function referenceName(part: Component): string | undefined {
  if (!part.hardwareProfileId) return undefined;
  const profile = getButtonProfile(part.hardwareProfileId);
  return profile ? profileName(profile) : 'Unknown reference (' + part.hardwareProfileId + ')';
}

export function applyButtonProfile(
  design: Design,
  partId: string,
  profileId: string,
  measuredMm?: number,
): Design {
  const source = normalizeDesign(design);
  const part = source.parts.find((p) => p.id === partId);
  const profile = getButtonProfile(profileId);
  if (!part || !isButtonControl(part.kind) || !profile)
    throw Error('Choose a documented button reference for a button or auxiliary control.');
  if (
    measuredMm !== undefined &&
    (!profile.holeRangeMm ||
      !Number.isFinite(measuredMm) ||
      measuredMm <= 0 ||
      assessButtonHole(profile, measuredMm) !== 'within')
  )
    throw Error('Enter a measured opening within the documented range or leave it blank.');
  const opening = measuredMm ?? profile.holeDiameterMm;
  const hole = opening === null ? part.hole : opening / MM_PER_INCH;
  const diameter =
    profile.flangeDiameterMm === null ? part.diameter : profile.flangeDiameterMm / MM_PER_INCH;
  if (hole !== null && hole > diameter)
    throw Error(
      profile.holeDiameterMm === null
        ? 'The saved hole is larger than the documented flange. Enter a measured opening before applying this reference.'
        : 'The documented hole is larger than the current outer diameter. Set a measured outer diameter before applying this reference.',
    );
  return normalizeDesign({
    ...source,
    parts: source.parts.map((p) => {
      if (p.id !== partId) return p;
      const next = { ...p, hole, diameter, hardwareProfileId: profile.id };
      delete next.catalogVariantId;
      return next;
    }),
  });
}

export function clearButtonReference(design: Design, partId: string): Design {
  return normalizeDesign({
    ...design,
    parts: design.parts.map((p) => {
      if (p.id !== partId) return p;
      const next = { ...p };
      delete next.hardwareProfileId;
      delete next.catalogVariantId;
      return next;
    }),
  });
}

function mmText(value: number): string {
  return String(Math.round(value * 10000) / 10000) + ' mm';
}

export function thicknessNote(
  profile: ButtonProfile,
  thicknessInches: number | null,
  local = false,
): string {
  if (thicknessInches === null)
    return 'Mounting thickness not assessed because planned mounting or recess operations conflict.';
  const thickness = thicknessInches * MM_PER_INCH;
  const range = profile.panelThicknessMm;
  const assessment = assessPanelThickness(profile, thickness);
  const panel =
    (local ? 'Planned local material thickness ' : 'Full panel thickness ') + mmText(thickness);
  if (range === null)
    return profile.geometricMaxPanelMm != null && thickness > profile.geometricMaxPanelMm + 1e-6
      ? panel +
          '; allowable mounting thickness is not documented, and thickness exceeds the CAD thread-engagement ceiling (~' +
          mmText(profile.geometricMaxPanelMm) +
          ').'
      : panel + '; allowable mounting thickness is not documented.';
  const limit =
    range.max === null && range.min !== null
      ? 'minimum ' + mmText(range.min)
      : range.min === null && range.max !== null
        ? 'maximum ' + mmText(range.max)
        : range.min !== null && range.max !== null
          ? mmText(range.min) + ' to ' + mmText(range.max)
          : 'unknown mounting thickness';
  switch (assessment) {
    case 'outside-documented-range':
      return panel + ' is outside the documented ' + limit + '.';
    case 'within-documented-range':
      return panel + ' is within the documented range (' + limit + '); actual fit is untested.';
    case 'not-above-documented-maximum':
      return panel + ' is not above the documented ' + limit + '; minimum thickness is unknown.';
    case 'not-below-documented-minimum':
      return panel + ' is not below the documented ' + limit + '; maximum thickness is unknown.';
    case 'not-documented':
      return panel + '; allowable mounting thickness is not documented.';
  }
}

// Reference checks deliberately never assert hardware fit. A catalog update or
// manual dimension edit can make the stored geometry differ; report it, do not
// recalculate it. A half-unit of the editor's four-decimal inch display is
// allowed for display rounding only, not as a machining tolerance.
function matchesFlange(part: Component, profile: ButtonProfile): boolean {
  return (
    profile.flangeDiameterMm === null ||
    Math.abs(part.diameter - profile.flangeDiameterMm / MM_PER_INCH) <= DISPLAY_ROUNDING_IN
  );
}

// Above-panel illustration only. The stored visible diameter stays canonical.
// A hole/thickness conflict does not change the reference's visible geometry;
// a conflicting saved flange does, so use a custom illustration in that case.
export function raisedButtonDimensions(part: Component) {
  const r = part.diameter / 2;
  const fallback = { cap: r * faceScale(part.kind), base: r * 0.16, rise: r * 0.35 };
  const p = isButtonControl(part.kind) ? getButtonProfile(part.hardwareProfileId) : undefined;
  if (!p || !matchesFlange(part, p)) return { ...fallback, evidence: 'illustrative' as const };
  const cap = p.capDiameterMm === null ? null : p.capDiameterMm / (2 * MM_PER_INCH);
  const measuredCap = cap !== null && cap <= r ? cap : null;
  const rise = p.aboveFlangeSeatMm === null ? null : p.aboveFlangeSeatMm / MM_PER_INCH;
  const base = p.flangeSeatToRimTopMm == null ? null : p.flangeSeatToRimTopMm / MM_PER_INCH;
  const flange = p.flangeDiameterMm !== null;
  const evidence =
    flange && measuredCap !== null && rise !== null && base !== null
      ? 'documented'
      : flange || measuredCap !== null || rise !== null || base !== null
        ? 'partial'
        : 'illustrative';
  return {
    cap: measuredCap ?? fallback.cap,
    // A rim-only drawing does not establish the cap top. Keep the illustrative
    // cap height above the documented rim rather than intersecting the two.
    rise: rise ?? (base === null ? fallback.rise : base + fallback.rise - fallback.base),
    // When the total height is known but the rim height is not, use the
    // existing illustrative proportions within that height, not another model.
    base: base ?? (rise === null ? fallback.base : rise * (0.16 / 0.35)),
    evidence,
  };
}

export function matchesButtonDimensions(part: Component, profile: ButtonProfile): boolean {
  return (
    assessButtonHole(profile, part.hole === null ? null : part.hole * MM_PER_INCH) !== 'outside' &&
    matchesFlange(part, profile)
  );
}

export function referenceNotes(
  part: Component,
  thicknessInches: number,
  effective: number | null = part.recess ? null : thicknessInches,
): string[] {
  if (!part.hardwareProfileId) return [];
  const profile = getButtonProfile(part.hardwareProfileId);
  if (!profile)
    return [
      'This hardware reference is not in the current catalog. Saved dimensions are unchanged. Verify the actual hardware.',
    ];
  const notes: string[] = [];
  if (!matchesButtonDimensions(part, profile))
    notes.push('Saved dimensions differ from the current reference. They have not been changed.');
  if (profile.holeDiameterMm === null || part.hole === null) {
    const opening =
      part.hole === null
        ? 'Saved opening is unspecified'
        : 'Saved opening ' + mmText(part.hole * MM_PER_INCH);
    const match = assessButtonHole(profile, part.hole === null ? null : part.hole * MM_PER_INCH);
    const comparison =
      match === 'within'
        ? ' is within the documented ' + holeLabel(profile)
        : match === 'outside'
          ? ' is outside the documented ' + holeLabel(profile)
          : profile.holeRangeMm
            ? '; documented ' + holeLabel(profile)
            : '; no measured opening comparison available';
    notes.push(opening + comparison + '. Measure the actual opening before cutting.');
  }
  if (profile.flangeDiameterMm === null)
    notes.push('Manufacturer flange diameter is unknown; the outer diameter is user-supplied.');
  notes.push(
    thicknessNote(
      profile,
      effective,
      part.recess !== undefined || (effective !== null && effective < thicknessInches),
    ),
  );
  if (
    part.underside?.height !== null &&
    part.underside?.height !== undefined &&
    profile.flangeSeatToBodyEndMm !== null &&
    part.underside.height * MM_PER_INCH < profile.flangeSeatToBodyEndMm - 1e-6
  ) {
    notes.push(
      'Entered underside height ' +
        mmText(part.underside.height * MM_PER_INCH) +
        ' is shallower than the CAD body depth (' +
        mmText(profile.flangeSeatToBodyEndMm) +
        ') before terminals or wiring.',
    );
  }
  notes.push(
    'Physical fit is not tested; hidden hardware, retention and connector clearances are not checked.',
  );
  return notes;
}

// Diameter of the largest circle centered on the opening that reaches
// the nearest wall. Equality leaves no radial clearance. All values in inches.
export function pocketSeatDiameter(
  part: Component,
  projection: ReturnType<typeof machiningProjection>,
): number | null {
  if (part.hole === null || projection.affected.has(part.id)) return null;
  if (part.recess) {
    const { diameter, offset } = part.recess;
    return diameter - 2 * Math.hypot(offset?.x ?? 0, offset?.y ?? 0);
  }
  const shared = projection.coverage.get(part.id);
  return shared ? -2 * outlineDistance(shared, [part.x, part.y]) : null;
}

export function pocketRetainerConflict(
  part: Component,
  projection: ReturnType<typeof machiningProjection>,
): string | null {
  const radius = getButtonProfile(part.hardwareProfileId)?.retainerOutsideRadiusMm;
  if (radius == null) return null;
  const seat = pocketSeatDiameter(part, projection);
  if (seat === null || seat * MM_PER_INCH > 2 * radius + 1e-6) return null;
  return (
    'Reference retainer diameter ' +
    mmText(2 * radius) +
    ' touches or crosses the nearest pocket wall (centered limit ' +
    mmText(seat * MM_PER_INCH) +
    '). Check the actual contact area.'
  );
}

export function retainerConflictWarnings(
  design: Design,
  projection = machiningProjection(design),
): string[] {
  const warnings: string[] = [];
  const buttons = design.parts.filter((p) => isButtonControl(p.kind));
  for (let i = 0; i < buttons.length; i++) {
    const a = buttons[i];
    if (!a) continue;
    const profA = getButtonProfile(a.hardwareProfileId);
    const conflict = pocketRetainerConflict(a, projection);
    if (conflict) warnings.push(a.label + ' · ' + conflict);
    for (let j = i + 1; j < buttons.length; j++) {
      const b = buttons[j];
      if (!b) continue;
      const profB = getButtonProfile(b.hardwareProfileId);
      if (profA?.retainerOutsideRadiusMm == null && profB?.retainerOutsideRadiusMm == null)
        continue;
      const rA =
        profA?.retainerOutsideRadiusMm ?? (a.hole !== null ? (a.hole * MM_PER_INCH) / 2 : null);
      const rB =
        profB?.retainerOutsideRadiusMm ?? (b.hole !== null ? (b.hole * MM_PER_INCH) / 2 : null);
      if (rA === null || rB === null) continue;
      const dist = Math.hypot(a.x - b.x, a.y - b.y) * MM_PER_INCH;
      const need = rA + rB;
      if (dist < need - 1e-6) {
        const isStdOsc = (p: ButtonProfile | undefined): boolean =>
          p !== undefined &&
          p.id.startsWith('osc-') &&
          !p.id.endsWith('-thin') &&
          !p.id.includes('sitong');
        const thinHint = isStdOsc(profA) || isStdOsc(profB);
        warnings.push(
          a.label +
            ' / ' +
            b.label +
            ': retainer nut conflict — center spacing ' +
            mmText(dist) +
            ' is less than combined clearance ' +
            mmText(need) +
            ' (overlap ' +
            mmText(need - dist) +
            ').' +
            (thinHint ? ' Consider the Thin Nut variant for tighter spacing.' : ''),
        );
      }
    }
  }
  return warnings;
}

export function hardwareReferenceWarnings(design: Design): string[] {
  const warnings: string[] = [];
  const projection = machiningProjection(design);
  for (const part of design.parts) {
    const reference = referenceName(part);
    if (reference)
      warnings.push(
        part.label +
          ' (' +
          reference +
          '): ' +
          referenceNotes(
            part,
            design.panel.thickness,
            mountingThickness(design, part, projection),
          ).join(' '),
      );
  }
  warnings.push(...retainerConflictWarnings(design, projection));
  return warnings;
}
