import type { Component, Design } from '../model.mjs';
import { isButtonControl, isDeckControl, mountingThickness } from '../model.mjs';
import {
  getButtonProfile,
  matchesButtonDimensions,
  referenceName,
  referenceNotes,
  clearButtonReference,
  raisedButtonDimensions,
} from '../hardware/button-profiles.mjs';
import {
  getDeckOption,
  matchesDeckDimensions,
  deckReferenceName,
  deckReferenceNotes,
  clearDeckReference,
} from '../hardware/deck-profiles.mjs';
import { $, shown, units } from './dom.mjs';
import type { ProfileActions } from './hardware-dialog.mjs';

export function renderHardwareReference(part: Component | undefined, design: Design): void {
  $('hardware-controls').hidden = !part;
  if (!part) return;
  const deck = isDeckControl(part.kind);
  $('hardware-choose').hidden = !isButtonControl(part.kind) && !deck;
  const name = deck ? deckReferenceName(part) : referenceName(part);
  const option = deck ? getDeckOption(part) : undefined;
  const profile = getButtonProfile(part.hardwareProfileId);
  const custom = option
    ? !matchesDeckDimensions(part, option)
    : profile && !matchesButtonDimensions(part, profile);
  $('hardware-current').textContent = name
    ? (custom ? 'Custom dimensions · Reference: ' : 'Reference: ') + name
    : 'Generic/custom dimensions - no documented reference';
  $('hardware-notes').textContent = name
    ? (deck
        ? deckReferenceNotes(part, design.panel.thickness, mountingThickness(design, part))
        : referenceNotes(part, design.panel.thickness, mountingThickness(design, part))
      ).join(' ')
    : 'Saved opening: ' +
      (part.hole === null ? 'Unknown (not cut)' : shown(part.hole) + ' ' + units()) +
      '; outer size: ' +
      shown(part.diameter) +
      ' ' +
      units() +
      '. Verify actual hardware and mounting thickness before cutting.';
  if (isButtonControl(part.kind) && name) {
    const { evidence } = raisedButtonDimensions(part);
    const mode =
      evidence === 'documented'
        ? 'documented dimensions'
        : evidence === 'partial'
          ? 'documented where available; illustrative otherwise'
          : 'illustrative';
    $('hardware-notes').textContent += ' Raised 3D preview: ' + mode + '.';
  }
  $('hardware-notes').hidden = false;
  $('hardware-clear').hidden = deck ? !part.deckReference : !part.hardwareProfileId;
}

export function initializeHardwareControls(actions: ProfileActions): void {
  const { getDesign, getPart, commit, safe } = actions;
  let opener: Promise<() => void> | undefined;
  $('hardware-choose').addEventListener('click', () => {
    opener ??= import('./hardware-dialog.mjs').then(({ initializeHardwareDialog }) =>
      initializeHardwareDialog(actions),
    );
    void opener
      .then((open) => open())
      .catch((error: unknown) => {
        opener = undefined;
        safe(() => {
          throw error;
        });
      });
  });
  $('hardware-clear').addEventListener('click', () =>
    safe(() => {
      const current = getPart();
      if (!current || (!current.hardwareProfileId && !current.deckReference)) return;
      commit(
        isDeckControl(current.kind)
          ? clearDeckReference(getDesign(), current.id)
          : clearButtonReference(getDesign(), current.id),
        'Hardware reference cleared. Dimensions kept.',
      );
      $('hardware-choose').focus();
    }),
  );
}
