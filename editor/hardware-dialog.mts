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
  retainerConflictWarnings,
  thicknessNote,
  applyButtonProfile,
} from '../hardware/button-profiles.mjs';
import {
  deckOptions,
  getDeckOption,
  deckReferenceName,
  deckReferenceNotes,
  deckThicknessNote,
  applyDeckReference,
} from '../hardware/deck-profiles.mjs';
import type { DeckOption } from '../hardware/deck-profiles.mjs';
import { showDialog, $, shown, units, errorMessage } from './dom.mjs';

import { measureDeck, type SampleMm } from './deck-measurements.mjs';
import { sampleFields } from './deck-measurements-editor.mjs';
import { holeLabel, mountingLabel } from '../hardware/button-catalog.mjs';

const optionKey = (option: DeckOption): string => option.profile.id + '/' + option.id;

export interface ProfileActions {
  getDesign: () => Design;
  getPart: () => Component | undefined;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}

export function initializeHardwareDialog({
  getDesign,
  getPart,
  commit,
  safe,
}: ProfileActions): () => void {
  const dialog = $('hardware-dialog');
  const select = $('hardware-profile');
  const compare = document.createElement('button');
  compare.type = 'button';
  compare.id = 'hardware-compare';
  compare.textContent = 'Compare a sample';
  compare.onclick = () => {
    void import('./sample-editor.mjs')
      .then(({ openSample }) => safe(() => openSample(compare)))
      .catch(() => {
        $('hardware-feedback').textContent = 'Unable to load the sample worksheet. Try again.';
      });
  };
  const canonicalNote = document.createElement('p');
  canonicalNote.id = 'hardware-canonical-id';
  canonicalNote.className = 'group-hint';
  canonicalNote.hidden = true;
  $('hardware-context').after(canonicalNote);
  let canonicalToken = 0;
  function showCanonicalId(rawId: string | undefined): void {
    const token = ++canonicalToken;
    const key = rawId?.trim() ?? '';
    if (!key) {
      canonicalNote.hidden = true;
      canonicalNote.textContent = '';
      return;
    }
    canonicalNote.hidden = false;
    canonicalNote.textContent = 'Canonical ID: ' + key;
    void import('./catalog-browser.mjs')
      .then(({ canonicalCatalogIdentity }) => {
        if (token !== canonicalToken) return;
        const id = canonicalCatalogIdentity(key);
        canonicalNote.textContent =
          'Canonical ID: ' + (id.status === 'unknown' ? id.displayLabel : id.canonicalId);
      })
      .catch(() => undefined);
  }
  const catalogBtn = document.createElement('button');
  catalogBtn.type = 'button';
  catalogBtn.id = 'hardware-browse-catalog';
  catalogBtn.textContent = 'Browse supplier catalog…';
  catalogBtn.onclick = () => {
    const current = draft?.source.parts.find((p) => p.id === draft?.partId);
    const initialProfileId =
      keepSavedVariant &&
      current?.catalogVariantId &&
      (!select.value || select.value === current.hardwareProfileId)
        ? current.catalogVariantId
        : select.value ||
          (current?.deckReference
            ? current.deckReference.profileId + '/' + current.deckReference.optionId
            : current?.hardwareProfileId);
    void import('./catalog-browser.mjs')
      .then(({ openCatalogBrowser }) =>
        safe(() => {
          void openCatalogBrowser({
            getDesign,
            getPart,
            commit,
            safe,
            initialProfileId,
            kind: current?.kind,
            trigger: catalogBtn,
            onSelectProfile: (id) => {
              if (Array.from(select.options).some((option) => option.value === id)) {
                keepSavedVariant = false;
                select.value = id;
                measured.value = '';
                preview();
              }
            },
            onApplied: () => {
              if (dialog.open) dialog.close('catalog');
            },
          });
        }),
      )
      .catch(() => {
        $('hardware-feedback').textContent = 'Unable to load the hardware catalog. Try again.';
      });
  };
  $('hardware-feedback').before(compare, catalogBtn);
  // Range-only evidence cannot supply a unique drill size. Let the builder
  // provide a measurement in the source units as part of the same preview.
  const measured = document.createElement('input');
  measured.type = 'number';
  measured.inputMode = 'decimal';
  measured.step = 'any';
  measured.placeholder = 'Keep saved opening';
  measured.setAttribute('aria-describedby', 'hardware-hole-preview');
  const field = document.createElement('label');
  field.className = 'layout-field';
  field.append('Measured opening (mm, optional)', measured);
  const samples = document.createElement('div');
  let readSample: (() => SampleMm) | undefined;
  $('hardware-dimensions').before(field, samples);
  let draft: { source: Design; partId: string } | null = null;
  let candidate: Design | null = null;
  let keepSavedVariant = true;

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
      const proposed = applyDeckReference(source, current.id, option.profile.id, option.id);
      const sample = readSample?.() ?? {};
      const { design: next, notes } = measureDeck(proposed, current.id, sample);
      const before = new Set(inspectDesign(source));
      const added = inspectDesign(next).filter((w) => !before.has(w));
      const selected = next.parts.find((p) => p.id === current.id);
      if (!selected) throw Error('Selected component unavailable.');
      if (sample.opening !== undefined)
        $('hardware-hole-preview').textContent =
          measure(current.hole) + ' → ' + measure(selected.hole) + ' (measured)';
      const effective = mountingThickness(next, selected);
      $('hardware-thickness-preview').textContent = deckThicknessNote(
        option,
        effective,
        selected.recess !== undefined || (effective !== null && effective < next.panel.thickness),
      );
      feedback.textContent = [
        ...notes,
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
    field.hidden = !profile?.holeRangeMm;
    samples.hidden = !readSample || !select.value;
    const current = draft?.source.parts.find((p) => p.id === draft?.partId);
    showCanonicalId(
      keepSavedVariant &&
        current?.catalogVariantId &&
        (!select.value || select.value === current.hardwareProfileId)
        ? current.catalogVariantId
        : select.value ||
            (current?.deckReference
              ? current.deckReference.profileId + '/' + current.deckReference.optionId
              : current?.hardwareProfileId),
    );
    if (draft && current && isDeckControl(current.kind)) {
      const option = deckOptions(current.kind).find((o) => optionKey(o) === select.value);
      if (option) previewDeck(draft.source, current, option);
      else feedback.textContent = 'Choose a documented configuration to preview its dimensions.';
      return;
    }
    if (!draft || !profile || !current || !isButtonControl(current.kind)) {
      feedback.textContent =
        'Choose a manufacturer and model to preview its documented dimensions.';
      return;
    }
    $('hardware-evidence').hidden = false;
    $('hardware-source').href = profile.source.url;
    $('hardware-source').textContent = profile.source.title;
    const bom = profile.billOfMaterials;
    $('hardware-evidence-note').textContent =
      (profile.evidence === 'community-cad'
        ? 'Community CAD extraction'
        : profile.evidence === 'manufacturer-specification'
          ? 'Official product specification'
          : profile.source.page === null
            ? 'Manufacturer drawing'
            : 'Manufacturer drawing, page ' + profile.source.page) +
      (profile.source.revision ? ', document revision ' + profile.source.revision : '') +
      ' · ' +
      mountingLabel(profile) +
      ' · physical fit not tested' +
      (bom
        ? ' · ' +
          bom.printedParts.reduce((s, i) => s + i.qty, 0) +
          ' printed / ' +
          bom.purchasedParts.reduce((s, i) => s + i.qty, 0) +
          ' purchased parts per button'
        : '') +
      (profile.ordering
        ? ' · Listed SKUs: ' + profile.ordering.variants.map((v) => v.sku).join(', ')
        : '') +
      '.';
    $('hardware-dimensions').hidden = false;
    const opening = current.hole === null ? 'Unknown' : shown(current.hole) + ' ' + units();
    $('hardware-hole-preview').textContent =
      profile.holeDiameterMm === null
        ? opening + ' (retained; ' + holeLabel(profile) + ')'
        : opening +
          ' → ' +
          shown(profile.holeDiameterMm / 25.4) +
          ' ' +
          units() +
          ' (' +
          holeLabel(profile) +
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
      const override =
        profile.holeRangeMm && (measured.value || measured.validity.badInput)
          ? measured.valueAsNumber
          : undefined;
      const next = applyButtonProfile(draft.source, draft.partId, profile.id, override);
      if (override !== undefined) {
        $('hardware-hole-preview').textContent =
          opening + ' → ' + override + ' mm (measured, ' + holeLabel(profile) + ')';
      }
      const before = new Set(inspectDesign(draft.source));
      const added = inspectDesign(next).filter((warning) => !before.has(warning));
      const selected = next.parts.find((p) => p.id === current.id) ?? current;
      const effective = mountingThickness(next, selected);
      $('hardware-thickness-preview').textContent = thicknessNote(
        profile,
        effective,
        selected.recess !== undefined || (effective !== null && effective < next.panel.thickness),
      );
      const notes = [
        ...machiningProjection(next).warnings,
        ...referenceNotes(selected, next.panel.thickness, effective),
        ...retainerConflictWarnings(next),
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

  const open = () =>
    safe(() => {
      if (dialog.open) return;
      const current = getPart();
      if (!current || (!isButtonControl(current.kind) && !isDeckControl(current.kind))) return;
      draft = { source: getDesign(), partId: current.id };
      measured.value = '';
      $('hardware-context').textContent = current.label + ' · selected component only';
      samples.replaceChildren();
      readSample = undefined;
      if (isDeckControl(current.kind)) {
        readSample = sampleFields(current, samples, preview);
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
        showDialog(dialog);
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
        group.append(new Option(profile.model + ' · ' + holeLabel(profile), profile.id));
      }
      select.replaceChildren(
        new Option('Choose a button reference', ''),
        ...manufacturers.values(),
      );
      keepSavedVariant = true;
      select.value = getButtonProfile(current.hardwareProfileId)?.id ?? '';
      dialog.returnValue = '';
      preview();
      showDialog(dialog);
    });
  select.addEventListener('change', () => {
    keepSavedVariant = false;
    measured.value = '';
    preview();
  });
  measured.addEventListener('input', preview);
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
    canonicalToken += 1;
    draft = null;
    candidate = null;
    dialog.returnValue = '';
  });
  return open;
}
