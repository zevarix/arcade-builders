import type { Component, Design } from '../model.mjs';
import {
  inspectDesign,
  isButtonControl,
  isDeckControl,
  mountingThickness,
  machiningProjection,
} from '../model.mjs';
import {
  buttonProfiles,
  getButtonProfile,
  referenceName,
  referenceNotes,
  thicknessNote,
  applyButtonProfile,
  clearButtonReference,
} from '../hardware/button-profiles.mjs';
import {
  deckOptions,
  getDeckOption,
  deckReferenceName,
  deckReferenceNotes,
  deckThicknessNote,
  applyDeckReference,
  clearDeckReference,
} from '../hardware/deck-profiles.mjs';
import type { DeckOption } from '../hardware/deck-profiles.mjs';
import { $, shown, units, errorMessage } from './dom.mjs';

const optionKey = (option: DeckOption): string => option.profile.id + '/' + option.id;

interface ProfileActions {
  getDesign: () => Design;
  getPart: () => Component | undefined;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}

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

  function previewDeck(source: Design, current: Component, option: DeckOption): void {
    const feedback = $('hardware-feedback');
    $('hardware-evidence').hidden = false;
    $('hardware-source').href = option.profile.source.url;
    $('hardware-source').textContent = option.profile.source.title;
    $('hardware-evidence-note').textContent =
      'Manufacturer evidence · selected configuration · physical fit not tested.';
    $('hardware-unresolved').textContent = option.profile.unresolved.join(' ');
    $('hardware-dimensions').hidden = false;
    const measure = (value: number | null): string =>
      value === null ? 'Unknown' : shown(value) + ' ' + units();
    $('hardware-hole-preview').textContent =
      measure(current.hole) +
      (option.hole === undefined ? ' (retained; bore undocumented)' : ' → ' + measure(option.hole));
    $('hardware-outer-preview').textContent =
      measure(current.diameter) + ' → ' + measure(option.diameter) + ' (visible size)';
    $('hardware-thickness-preview').textContent = deckThicknessNote(option, source.panel.thickness);
    try {
      const next = applyDeckReference(source, current.id, option.profile.id, option.id);
      const before = new Set(inspectDesign(source));
      const added = inspectDesign(next).filter((w) => !before.has(w));
      const selected = next.parts.find((p) => p.id === current.id);
      if (!selected) throw Error('Selected component unavailable.');
      const effective = mountingThickness(next, selected);
      $('hardware-thickness-preview').textContent = deckThicknessNote(
        option,
        effective,
        selected.recess !== undefined,
      );
      feedback.textContent = [
        ...added,
        ...machiningProjection(next).warnings,
        ...deckReferenceNotes(selected, source.panel.thickness, effective),
        'Apply only as a planning reference.',
      ].join(' ');
      feedback.classList.add('problem');
      candidate = next;
      $('hardware-apply').disabled = false;
    } catch (error) {
      feedback.textContent = errorMessage(error) + ' Your design has not changed.';
      feedback.classList.add('problem');
    }
  }

  function preview(): void {
    candidate = null;
    $('hardware-apply').disabled = true;
    $('hardware-evidence').hidden = true;
    $('hardware-dimensions').hidden = true;
    const feedback = $('hardware-feedback');
    feedback.classList.remove('problem');
    const profile = getButtonProfile(select.value);
    const current = draft?.source.parts.find((p) => p.id === draft?.partId);
    if (draft && current && isDeckControl(current.kind)) {
      const option = deckOptions(current.kind).find((o) => optionKey(o) === select.value);
      if (option) previewDeck(draft.source, current, option);
      else feedback.textContent = 'Choose a documented configuration to preview its dimensions.';
      return;
    }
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
      const selected = next.parts.find((p) => p.id === current.id) ?? current;
      const effective = mountingThickness(next, selected);
      $('hardware-thickness-preview').textContent = thicknessNote(
        profile,
        effective,
        selected.recess !== undefined,
      );
      const notes = [
        ...machiningProjection(next).warnings,
        ...referenceNotes(selected, next.panel.thickness, effective),
      ];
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
      if (!current || (!isButtonControl(current.kind) && !isDeckControl(current.kind))) return;
      draft = { source: getDesign(), partId: current.id };
      $('hardware-context').textContent = current.label + ' · selected component only';
      if (isDeckControl(current.kind)) {
        const options = deckOptions(current.kind);
        const group = document.createElement('optgroup');
        group.label = options[0]
          ? options[0].profile.manufacturer + ' ' + options[0].profile.model
          : 'Documented configurations';
        for (const option of options) group.append(new Option(option.label, optionKey(option)));
        select.replaceChildren(new Option('Choose a configuration', ''), group);
        const saved = getDeckOption(current);
        select.value = saved ? optionKey(saved) : '';
        dialog.returnValue = '';
        preview();
        dialog.showModal();
        return;
      }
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
      const selected = next.parts.find((p) => p.id === draft?.partId);
      const name =
        selected &&
        (isDeckControl(selected.kind) ? deckReferenceName(selected) : referenceName(selected));
      dialog.close('apply');
      commit(next, (name ?? 'Hardware reference') + ' applied. Undo is available.');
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
