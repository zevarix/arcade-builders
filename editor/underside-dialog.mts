import {
  setUndersideEnvelope,
  undersideProjection,
  undersideCoverage,
  setRecessPocket,
  setMountingPlate,
} from '../model.mjs';
import type { Component, Design, UndersideEnvelope } from '../model.mjs';
import { $, shown, units, factor, errorMessage } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  getPart: () => Component | undefined;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}
const fields = [
  ['underside-width', 'width'],
  ['underside-depth', 'depth'],
  ['underside-x', 'offsetX'],
  ['underside-y', 'offsetY'],
  ['underside-height', 'height'],
] as const;

export function renderUndersideControls(part: Component | undefined, design: Design): void {
  $('underside-controls').hidden = !part;
  if (!part) return;
  const u = part.underside;
  $('underside-summary').textContent = u
    ? shown(u.width) +
      ' × ' +
      shown(u.depth) +
      ' ' +
      units() +
      ' footprint; height ' +
      (u.height === null ? 'unknown' : shown(u.height) + ' ' + units()) +
      '.'
    : 'Footprint unknown. Measure the actual housing and required clearance.';
  $('underside-clear').hidden = !u;
  const plate = part.plate;
  $('plate-summary').textContent = plate
    ? shown(plate.width) +
      ' × ' +
      shown(plate.depth) +
      ' ' +
      units() +
      ' plate, ' +
      plate.angle +
      '°, thickness ' +
      (plate.thickness === null ? 'unknown' : shown(plate.thickness) + ' ' + units()) +
      '.'
    : 'Mounting plate not measured.';
  $('plate-clear').hidden = !plate;
  const r = part.recess;
  $('recess-summary').textContent = r
    ? 'Blind pocket: ' +
      shown(r.diameter) +
      ' ' +
      units() +
      ' diameter × ' +
      shown(r.depth) +
      ' ' +
      units() +
      ' depth; ' +
      (r.offset
        ? 'offset X ' + shown(r.offset.x) + ', Y ' + shown(r.offset.y) + ' ' + units() + '; '
        : '') +
      'remaining material ' +
      shown(design.panel.thickness - r.depth) +
      ' ' +
      units() +
      '.'
    : 'No measured recess. Review thickness advisory before planning one.';
  $('recess-edit').disabled = part.hole === null;
  $('recess-clear').hidden = !r;
  $('mount-summary').textContent = (part.mounts?.length ?? 0) + ' measured mounting features.';
}

export function initializeUndersideDialog({ getDesign, getPart, commit, safe }: Actions): void {
  $('plate-edit').addEventListener('click', () => {
    void import('./plate-dialog.mjs')
      .then(({ openPlateDialog }) => openPlateDialog({ getDesign, getPart, commit, safe }))
      .catch((e: unknown) =>
        safe(() => {
          throw e;
        }),
      );
  });
  $('plate-clear').addEventListener('click', () =>
    safe(() => {
      const part = getPart();
      if (!part?.plate) return;
      commit(
        setMountingPlate(getDesign(), part.id, undefined),
        'Mounting plate cleared; cuts unchanged.',
      );
      $('plate-edit').focus();
    }),
  );
  $('recess-edit').addEventListener('click', () => {
    void import('./recess-dialog.mjs')
      .then(({ openRecessDialog }) => openRecessDialog({ getDesign, getPart, commit, safe }))
      .catch((e: unknown) =>
        safe(() => {
          throw e;
        }),
      );
  });
  $('recess-clear').addEventListener('click', () =>
    safe(() => {
      const part = getPart();
      if (!part?.recess) return;
      commit(
        setRecessPocket(getDesign(), part.id, undefined),
        'Recess cleared. Through-opening unchanged.',
      );
      $('recess-edit').focus();
    }),
  );
  $('mount-edit').addEventListener('click', () => {
    void import('./mount-dialog.mjs')
      .then(({ openMountDialog }) => openMountDialog({ getDesign, getPart, commit, safe }))
      .catch((e: unknown) =>
        safe(() => {
          throw e;
        }),
      );
  });
  const dialog = $('underside-dialog');
  let draft: {
    source: Design;
    partId: string;
    factor: number;
    initial: UndersideEnvelope | undefined;
  } | null = null;
  let candidate: Design | null = null;
  function preview(): void {
    candidate = null;
    $('underside-apply').disabled = true;
    const feedback = $('underside-feedback');
    feedback.classList.remove('problem');
    if (!draft) return;
    const current = draft;
    try {
      const read = (
        id: (typeof fields)[number][0],
        key: (typeof fields)[number][1],
      ): number | null => {
        const input = $(id);
        const original = current.initial?.[key];
        if (original !== undefined && input.value === (original === null ? '' : shown(original)))
          return original;
        if (key === 'height' && input.value === '' && !input.validity.badInput) return null;
        if (!Number.isFinite(input.valueAsNumber))
          throw Error('Enter a valid width, depth and both offsets; height may remain blank.');
        return input.valueAsNumber / current.factor;
      };
      const width = read('underside-width', 'width'),
        depth = read('underside-depth', 'depth'),
        offsetX = read('underside-x', 'offsetX'),
        offsetY = read('underside-y', 'offsetY');
      if (width === null || depth === null || offsetX === null || offsetY === null)
        throw Error('Missing footprint dimensions.');
      const next = setUndersideEnvelope(current.source, current.partId, {
        width,
        depth,
        offsetX,
        offsetY,
        height: read('underside-height', 'height'),
      });
      const projection = undersideProjection(next);
      feedback.textContent = undersideCoverage(next) + ' ' + projection.warnings.join(' ');
      feedback.classList.toggle(
        'problem',
        projection.warnings.length > 0 || projection.missing > 0 || projection.unknownHeight > 0,
      );
      candidate = next;
      $('underside-apply').disabled = false;
    } catch (error) {
      feedback.textContent = errorMessage(error);
      feedback.classList.add('problem');
    }
  }
  $('underside-edit').addEventListener('click', () =>
    safe(() => {
      const part = getPart();
      if (!part) return;
      draft = { source: getDesign(), partId: part.id, factor: factor(), initial: part.underside };
      $('underside-context').textContent = part.label + ' · measurements in ' + units();
      for (const [id, key] of fields) {
        const v = part.underside?.[key];
        $(id).value = v == null ? (key === 'offsetX' || key === 'offsetY' ? '0' : '') : shown(v);
      }
      dialog.returnValue = '';
      preview();
      dialog.showModal();
    }),
  );
  for (const [id] of fields) $(id).addEventListener('input', preview);
  $('underside-apply').addEventListener('click', () =>
    safe(() => {
      if (!draft || !candidate) return;
      if (getDesign() !== draft.source || getPart()?.id !== draft.partId) {
        $('underside-feedback').textContent = 'Design or selection changed. Close and reopen.';
        $('underside-apply').disabled = true;
        return;
      }
      const next = candidate;
      dialog.close('apply');
      commit(next, 'Measured underside envelope saved. Undo is available.');
    }),
  );
  dialog.addEventListener('close', () => {
    draft = null;
    candidate = null;
    dialog.returnValue = '';
  });
  $('underside-clear').addEventListener('click', () =>
    safe(() => {
      const part = getPart();
      if (!part?.underside) return;
      commit(
        setUndersideEnvelope(getDesign(), part.id, undefined),
        'Underside envelope cleared; footprint unknown.',
      );
      $('underside-edit').focus();
    }),
  );
}
