import type { Design } from '../model.mjs';
import { getButtonProfile, matchesButtonDimensions } from './button-profiles.mjs';
import { getDeckOption, matchesDeckDimensions } from './deck-profiles.mjs';

// Describe evidence, not fit. Missing data stays unknown; no dimensions are inferred.
export function fabricationReview(design: Design): string {
  let generic = 0,
    missing = 0,
    modified = 0,
    incomplete = 0,
    unknown = 0;
  for (const part of design.parts) {
    if (part.hole === null) unknown++;
    if (part.hardwareProfileId) {
      const profile = getButtonProfile(part.hardwareProfileId);
      if (!profile) missing++;
      else if (!matchesButtonDimensions(part, profile)) modified++;
      else if (
        profile.flangeDiameterMm === null ||
        part.hole === null ||
        (profile.holeDiameterMm === null && !profile.holeRangeMm)
      )
        incomplete++;
    } else if (part.deckReference) {
      const option = getDeckOption(part);
      if (!option) missing++;
      else if (!matchesDeckDimensions(part, option)) modified++;
      else if (option.hole === undefined) incomplete++;
    } else generic++;
  }
  return (
    'Unreferenced controls: ' +
    generic +
    '; Unavailable references: ' +
    missing +
    '; Modified reference dimensions: ' +
    modified +
    '; Incomplete reference dimensions: ' +
    incomplete +
    (unknown
      ? '; Unknown openings omitted: ' + unknown + ' (drilling only).'
      : '; Unknown openings: 0.') +
    ' Verify actual bores, mounting thickness and clearance before cutting. Physical fit is not qualified.'
  );
}
