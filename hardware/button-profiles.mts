import { hardwareCatalog, assessPanelThickness, assessButtonHole, holeLabel } from './catalog.mjs';
import type { ButtonProfile } from './catalog.mjs';
import {
  createPart,
  isButtonControl,
  normalizeDesign,
  mountingThickness,
  machiningProjection,
} from '../model.mjs';
import type { Component, Design } from '../model.mjs';

// The source catalog remains in millimeters. Store exact converted dimensions
// in the design, not a live link that can change a saved controller later.
const MM_PER_INCH = 25.4;
const DISPLAY_ROUNDING_IN = 0.000050001;

export const buttonProfiles: readonly ButtonProfile[] = hardwareCatalog.profiles.filter(
  (profile): profile is ButtonProfile => profile.kind === 'button',
);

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

export function applyButtonProfile(design: Design, partId: string, profileId: string): Design {
  const source = normalizeDesign(design);
  const part = source.parts.find((p) => p.id === partId);
  const profile = getButtonProfile(profileId);
  if (!part || !isButtonControl(part.kind) || !profile)
    throw Error('Choose a documented button reference for a button or auxiliary control.');
  const hole = profile.holeDiameterMm === null ? part.hole : profile.holeDiameterMm / MM_PER_INCH;
  const diameter =
    profile.flangeDiameterMm === null ? part.diameter : profile.flangeDiameterMm / MM_PER_INCH;
  if (hole !== null && hole > diameter)
    throw Error(
      profile.holeDiameterMm === null
        ? 'The saved hole is larger than the documented flange. Enter a measured opening before applying this reference.'
        : 'The documented hole is larger than the selected outer diameter. Set a measured outer diameter before applying this reference.',
    );
  return normalizeDesign({
    ...source,
    parts: source.parts.map((p) =>
      p.id === partId ? { ...p, hole, diameter, hardwareProfileId: profile.id } : p,
    ),
  });
}

export function clearButtonReference(design: Design, partId: string): Design {
  return normalizeDesign({
    ...design,
    parts: design.parts.map((p) => {
      if (p.id !== partId) return p;
      const next = { ...p };
      delete next.hardwareProfileId;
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
  if (range === null) return panel + '; allowable mounting thickness is not documented.';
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
export function matchesButtonDimensions(part: Component, profile: ButtonProfile): boolean {
  return (
    assessButtonHole(profile, part.hole === null ? null : part.hole * MM_PER_INCH) !== 'outside' &&
    (profile.flangeDiameterMm === null ||
      Math.abs(part.diameter - profile.flangeDiameterMm / MM_PER_INCH) <= DISPLAY_ROUNDING_IN)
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
  notes.push(
    'Physical fit is not tested; hidden hardware, retention and connector clearances are not checked.',
  );
  return notes;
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
  return warnings;
}
