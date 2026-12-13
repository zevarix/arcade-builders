import type { Component, Design } from '../model.mjs';
import { isButtonControl, isDeckControl, mountingThickness } from '../model.mjs';
import {
  referenceName,
  referenceNotes,
  clearButtonReference,
} from '../hardware/button-profiles.mjs';
import {
  deckReferenceName,
  deckReferenceNotes,
  clearDeckReference,
} from '../hardware/deck-profiles.mjs';
import { $ } from './dom.mjs';
import type { ProfileActions } from './hardware-dialog.mjs';

export function renderHardwareReference(part: Component | undefined, design: Design): void {
  const available = part !== undefined && (isButtonControl(part.kind) || isDeckControl(part.kind));
  $('hardware-controls').hidden = !available;
  if (!available) return;
  const deck = isDeckControl(part.kind);
  const name = deck ? deckReferenceName(part) : referenceName(part);
  $('hardware-current').textContent = name
    ? 'Reference: ' + name
    : deck
      ? 'Generic control geometry'
      : 'Generic button geometry';
  $('hardware-notes').textContent = (
    deck
      ? deckReferenceNotes(part, design.panel.thickness, mountingThickness(design, part))
      : referenceNotes(part, design.panel.thickness, mountingThickness(design, part))
  ).join(' ');
  $('hardware-notes').hidden = !name;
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
