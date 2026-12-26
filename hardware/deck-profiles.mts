import { controlDeckCatalog } from './deck-catalog.mjs';
import type { DeckProfile, PublishedPair } from './deck-catalog.mjs';
import {
  normalizeDesign,
  isDeckControl,
  mountingThickness,
  machiningProjection,
} from '../model.mjs';
import type { Component, ComponentKind, Design } from '../model.mjs';

const MM = 25.4;
const ROUNDING = 0.000050001;

export interface DeckOption {
  profile: DeckProfile;
  id: string;
  label: string;
  diameter: number;
  // Undefined means retain the user-entered opening, including null.
  hole: number | undefined;
  basis: string;
}

function pair(p: PublishedPair): string {
  return (p.approximate ? 'Approx. ' : '') + p.mm + ' mm / ' + p.inches + ' in (listed)';
}

export function deckOptions(kind: ComponentKind): DeckOption[] {
  const options: DeckOption[] = [];
  for (const p of controlDeckCatalog.profiles) {
    if (p.kind !== kind) continue;
    if (p.kind === 'trackball') {
      for (const v of p.variants) {
        const trim = v.trim ? 'With trim' : 'Without trim';
        for (const basis of ['mm', 'in'] as const) {
          const label =
            trim +
            ' — ' +
            (v.opening.approximate ? 'approx. ' : '') +
            (basis === 'mm' ? v.opening.mm + ' mm' : v.opening.inches + ' in');
          options.push({
            profile: p,
            id: v.id + '-' + basis,
            label,
            diameter: p.nominalBallDiameterIn,
            hole: basis === 'mm' ? v.opening.mm / MM : v.opening.inches,
            basis:
              'Selected published ' +
              basis +
              ' basis; source lists ' +
              pair(v.opening) +
              '. Mixed-unit labels are not exact conversions or tolerances.',
          });
        }
        if (v.alternateOpeningMm !== null)
          options.push({
            profile: p,
            id: v.id + '-alternate-mm',
            label: trim + ' — ' + v.alternateOpeningMm + ' mm alternate',
            diameter: p.nominalBallDiameterIn,
            hole: v.alternateOpeningMm / MM,
            basis:
              'Selected separate listed alternate opening; verify the actual trim and mounting stack.',
          });
        if (v.alternateOpeningInches !== null)
          options.push({
            profile: p,
            id: v.id + '-alternate-in',
            label: trim + ' — ' + v.alternateOpeningInches + ' in alternate',
            diameter: p.nominalBallDiameterIn,
            hole: v.alternateOpeningInches,
            basis:
              'Selected listed inch alternate. The metric alternate is a different diameter. Verify the actual trim and mounting stack.',
          });
      }
    } else {
      for (const a of p.attachments)
        options.push({
          profile: p,
          id: a.id,
          label:
            a.id.replaceAll('-', ' ') +
            ' — ' +
            a.diameterMm +
            ' mm' +
            (a.kind === 'wheel' ? ' (circular envelope only)' : ''),
          diameter: a.diameterMm / MM,
          hole: undefined,
          basis:
            'Visible accessory diameter only; mounting bore is undocumented. Any panel bore comes from the design. Flyweight, wheel shape and mounting clearances are not modeled.',
        });
    }
  }
  return options;
}

export function getDeckOption(part: Component): DeckOption | undefined {
  const ref = part.deckReference;
  return (
    ref &&
    deckOptions(part.kind).find((o) => o.profile.id === ref.profileId && o.id === ref.optionId)
  );
}

export function deckReferenceName(part: Component): string | undefined {
  if (!part.deckReference) return undefined;
  const o = getDeckOption(part);
  return o
    ? o.profile.manufacturer + ' ' + o.profile.model + ' — ' + o.label
    : 'Unknown control-deck reference (' +
        part.deckReference.profileId +
        ' / ' +
        part.deckReference.optionId +
        ')';
}

export function applyDeckReference(
  design: Design,
  id: string,
  profileId: string,
  optionId: string,
): Design {
  const source = normalizeDesign(design);
  const part = source.parts.find((p) => p.id === id);
  const option =
    part && deckOptions(part.kind).find((o) => o.profile.id === profileId && o.id === optionId);
  if (!part || !option || source.version === 1)
    throw Error('Choose a documented configuration for this control.');
  return normalizeDesign({
    ...source,
    parts: source.parts.map((p) =>
      p.id === id
        ? {
            ...p,
            diameter: option.diameter,
            hole: option.hole ?? p.hole,
            deckReference: { profileId, optionId },
          }
        : p,
    ),
  });
}

export function clearDeckReference(design: Design, id: string): Design {
  return normalizeDesign({
    ...design,
    parts: design.parts.map((p) => {
      if (p.id !== id) return p;
      const next = { ...p };
      delete next.deckReference;
      return next;
    }),
  });
}

export function deckThicknessNote(
  option: DeckOption,
  thickness: number | null,
  local = false,
): string {
  if (thickness === null)
    return 'Mounting thickness not assessed because planned mounting or recess operations conflict.';
  const p = option.profile;
  if (p.kind === 'spinner') return 'Allowable mounting thickness is not documented.';
  const max = p.maxPanelThickness;
  const mm = thickness * MM;
  const label =
    (local ? 'Planned local material thickness ' : 'Full panel thickness ') +
    Math.round(mm * 10000) / 10000 +
    ' mm. Listed maximum: ' +
    pair(max) +
    '. ';
  const withinIn = thickness <= max.inches + 1e-9,
    withinMm = mm <= max.mm + 1e-9;
  return (
    label +
    (withinIn !== withinMm
      ? 'Published unit limits disagree at this thickness; confirm the effective stack.'
      : withinIn
        ? 'Not above either listed maximum; actual fit untested.'
        : 'Above both listed maximums.')
  );
}

export function matchesDeckDimensions(part: Component, option: DeckOption): boolean {
  return (
    Math.abs(part.diameter - option.diameter) <= ROUNDING &&
    (option.hole === undefined ||
      (part.hole !== null && Math.abs(part.hole - option.hole) <= ROUNDING))
  );
}

export function deckReferenceNotes(
  part: Component,
  thickness: number,
  effective: number | null = part.recess ? null : thickness,
): string[] {
  if (!part.deckReference) return [];
  const o = getDeckOption(part);
  if (!o) return ['Reference unavailable; saved dimensions unchanged. Verify the actual hardware.'];
  const notes = [o.basis];
  if (!matchesDeckDimensions(part, o))
    notes.push('Saved dimensions differ from the selected reference; they have not been changed.');
  if (o.profile.kind === 'trackball') {
    const m = o.profile.mounting;
    notes.push(
      'Four blind insert fasteners; ' +
        m.spacingMm.x +
        ' × ' +
        m.spacingMm.y +
        ' mm unsigned spacing, blind depth unknown.' +
        (part.mounts?.length
          ? ' The ' +
            part.mounts.length +
            ' planned mounts are custom dimensions. Verify them separately.'
          : ' No fastener holes generated.'),
    );
    notes.push(
      'Housing holes ' +
        m.housingHoleDiameterMm +
        ' mm. Listed blind insert bores ' +
        pair(m.insertBore) +
        '. Verify depth and engagement.',
    );
    const variant = o.profile.variants.find((v) => o.id.startsWith(v.id + '-'));
    if (variant?.preferredThickness)
      notes.push(
        'Preferred trim thickness: ' + pair(variant.preferredThickness) + '. Confirm actual stack.',
      );
  } else if (o.id !== 'mini-wheel') {
    notes.push(
      'Using the accessory listing. The drawing labels small and large knobs 34 and 44 without units. Measure your knob.',
    );
  }
  if (part.underside)
    notes.push(
      'Underside dimensions are custom. Check cable and moving clearances against your assembly.',
    );
  notes.push(
    deckThicknessNote(
      o,
      effective,
      part.recess !== undefined || (effective !== null && effective < thickness),
    ),
  );
  notes.push(
    'Physical fit not tested; complete mounting pattern, underside and connector clearance remain unknown.',
  );
  return notes;
}

export function deckReferenceWarnings(design: Design): string[] {
  const projection = machiningProjection(design);
  return design.parts
    .filter((p) => isDeckControl(p.kind) && p.deckReference !== undefined)
    .map(
      (p) =>
        p.label +
        ' (' +
        deckReferenceName(p) +
        '): ' +
        deckReferenceNotes(
          p,
          design.panel.thickness,
          mountingThickness(design, p, projection),
        ).join(' '),
    );
}
