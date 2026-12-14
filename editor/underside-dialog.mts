import { setUndersideEnvelope, setRecessPocket, setMountingPlate } from '../model.mjs';
import type { Component, Design } from '../model.mjs';
import { $, shown, units } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  getPart: () => Component | undefined;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}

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

export function initializeUndersideDialog(actions: Actions): void {
  const { getDesign, getPart, commit, safe } = actions;
  const fail = (e: unknown) =>
    safe(() => {
      throw e;
    });
  $('plate-edit').addEventListener('click', () => {
    void import('./plate-dialog.mjs')
      .then(({ openPlateDialog }) => openPlateDialog(actions))
      .catch(fail);
  });
  $('recess-edit').addEventListener('click', () => {
    void import('./recess-dialog.mjs')
      .then(({ openRecessDialog }) => openRecessDialog(actions))
      .catch(fail);
  });
  $('mount-edit').addEventListener('click', () => {
    void import('./mount-dialog.mjs')
      .then(({ openMountDialog }) => openMountDialog(actions))
      .catch(fail);
  });
  let footprintOpener: Promise<() => void> | undefined;
  $('underside-edit').addEventListener('click', () => {
    footprintOpener ??= import('./footprint-dialog.mjs').then(({ initializeFootprintDialog }) =>
      initializeFootprintDialog(actions),
    );
    void footprintOpener
      .then((open) => open())
      .catch((error: unknown) => {
        footprintOpener = undefined;
        fail(error);
      });
  });
  for (const [key, set, clear, edit, message] of [
    [
      'plate',
      setMountingPlate,
      'plate-clear',
      'plate-edit',
      'Mounting plate cleared; cuts unchanged.',
    ],
    [
      'recess',
      setRecessPocket,
      'recess-clear',
      'recess-edit',
      'Recess cleared. Through-opening unchanged.',
    ],
    [
      'underside',
      setUndersideEnvelope,
      'underside-clear',
      'underside-edit',
      'Underside envelope cleared; footprint unknown.',
    ],
  ] as const)
    $(clear).addEventListener('click', () =>
      safe(() => {
        const part = getPart();
        if (!part?.[key]) return;
        commit(set(getDesign(), part.id, undefined), message);
        $(edit).focus();
      }),
    );
}
