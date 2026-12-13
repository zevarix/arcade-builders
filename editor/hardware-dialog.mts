import type { Component, Design } from '../model.mjs';
import { inspectDesign, isButtonControl } from '../model.mjs';
import {
  buttonProfiles,
  getButtonProfile,
  profileName,
  referenceName,
  referenceNotes,
  thicknessNote,
  applyButtonProfile,
  clearButtonReference,
} from '../hardware/button-profiles.mjs';
import { $, shown, units, errorMessage } from './dom.mjs';

interface ProfileActions {
  getDesign: () => Design;
  getPart: () => Component | undefined;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}

export function renderHardwareReference(part: Component | undefined, design: Design): void {
  const available = part !== undefined && isButtonControl(part.kind);
  $('hardware-controls').hidden = !available;
  if (!available) return;
  const name = referenceName(part);
  $('hardware-current').textContent = name ? 'Reference: ' + name : 'Generic button geometry';
  $('hardware-notes').textContent = referenceNotes(part, design.panel.thickness).join(' ');
  $('hardware-notes').hidden = !name;
  $('hardware-clear').hidden = !part.hardwareProfileId;
}

export function initializeHardwareDialog({
  getDesign,
  getPart,
  commit,
  safe,
}: ProfileActions): void {
  const dialog = $('hardware-dialog');
  const select = $('hardware-profile');
  let draft: { source: Design; partId: string } | null = null;
  let candidate: Design | null = null;

  function preview(): void {
    candidate = null;
    $('hardware-apply').disabled = true;
    $('hardware-evidence').hidden = true;
    $('hardware-dimensions').hidden = true;
    const feedback = $('hardware-feedback');
    feedback.classList.remove('problem');
    const profile = getButtonProfile(select.value);
    const current = draft?.source.parts.find((p) => p.id === draft?.partId);
    if (!draft || !profile || current?.hole == null || !isButtonControl(current.kind)) {
      feedback.textContent =
        'Choose a manufacturer and model to preview its documented dimensions.';
      return;
    }
    $('hardware-evidence').hidden = false;
    $('hardware-source').href = profile.source.url;
    $('hardware-source').textContent = profile.source.title;
    $('hardware-evidence-note').textContent =
      (profile.source.page === null
        ? 'Official product specification'
        : 'Manufacturer drawing, page ' + profile.source.page) +
      (profile.source.revision ? ', document revision ' + profile.source.revision : '') +
      ' · ' +
      profile.mounting +
      ' · physical fit not tested.';
    $('hardware-dimensions').hidden = false;
    $('hardware-hole-preview').textContent =
      shown(current.hole) +
      ' → ' +
      shown(profile.holeDiameterMm / 25.4) +
      ' ' +
      units() +
      ' (nominal ' +
      profile.holeDiameterMm +
      ' mm' +
      (profile.holeToleranceMm === null ? '' : ' ± ' + profile.holeToleranceMm + ' mm') +
      ')';
    $('hardware-outer-preview').textContent =
      profile.flangeDiameterMm === null
        ? shown(current.diameter) + ' ' + units() + ' (retained; flange unknown)'
        : shown(current.diameter) +
          ' → ' +
          shown(profile.flangeDiameterMm / 25.4) +
          ' ' +
          units() +
          ' (' +
          profile.flangeDiameterMm +
          ' mm flange)';
    $('hardware-thickness-preview').textContent = thicknessNote(
      profile,
      draft.source.panel.thickness,
    );
    $('hardware-unresolved').textContent = profile.unresolved.join(' ');
    try {
      const next = applyButtonProfile(draft.source, draft.partId, profile.id);
      const before = new Set(inspectDesign(draft.source));
      const added = inspectDesign(next).filter((warning) => !before.has(warning));
      const notes = referenceNotes(
        next.parts.find((p) => p.id === draft?.partId) ?? current,
        next.panel.thickness,
      );
      // A warning never means a physical fit was established. Explicit Apply
      // permits provisional planning even when the full panel is too thick.
      feedback.textContent =
        (added.length ? added.join(' ') + ' ' : '') +
        notes.join(' ') +
        ' Apply only as a planning reference.';
      feedback.classList.add('problem');
      candidate = next;
      $('hardware-apply').disabled = false;
    } catch (error) {
      feedback.classList.add('problem');
      feedback.textContent = errorMessage(error) + ' Your design has not changed.';
    }
  }

  $('hardware-choose').addEventListener('click', () =>
    safe(() => {
      const current = getPart();
      if (!current || !isButtonControl(current.kind)) return;
      draft = { source: getDesign(), partId: current.id };
      $('hardware-context').textContent = current.label + ' · selected component only';
      const manufacturers = new Map<string, HTMLOptGroupElement>();
      for (const profile of buttonProfiles) {
        let group = manufacturers.get(profile.manufacturer);
        if (!group) {
          group = document.createElement('optgroup');
          group.label = profile.manufacturer;
          manufacturers.set(profile.manufacturer, group);
        }
        group.append(
          new Option(profile.model + ' · ' + profile.holeDiameterMm + ' mm hole', profile.id),
        );
      }
      select.replaceChildren(
        new Option('Choose a button reference', ''),
        ...manufacturers.values(),
      );
      select.value = getButtonProfile(current.hardwareProfileId)?.id ?? '';
      dialog.returnValue = '';
      preview();
      dialog.showModal();
    }),
  );
  select.addEventListener('change', preview);
  $('hardware-apply').addEventListener('click', () =>
    safe(() => {
      if (!draft || !candidate) return;
      if (getDesign() !== draft.source || getPart()?.id !== draft.partId) {
        $('hardware-feedback').textContent =
          'The design or selection changed. Close and reopen the hardware reference.';
        $('hardware-apply').disabled = true;
        return;
      }
      const next = candidate;
      const name = getButtonProfile(select.value);
      dialog.close('apply');
      commit(
        next,
        (name ? profileName(name) : 'Hardware reference') + ' applied. Undo is available.',
      );
    }),
  );
  dialog.addEventListener('close', () => {
    draft = null;
    candidate = null;
    dialog.returnValue = '';
  });
  $('hardware-clear').addEventListener('click', () =>
    safe(() => {
      const current = getPart();
      if (!current?.hardwareProfileId) return;
      commit(
        clearButtonReference(getDesign(), current.id),
        'Hardware reference cleared. Dimensions kept.',
      );
      $('hardware-choose').focus();
    }),
  );
}
