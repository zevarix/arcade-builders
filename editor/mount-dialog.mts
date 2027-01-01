import {
  mountingProjection,
  mountingCapsule,
  mountingPath,
  recessCenter,
  projectedMounts,
} from '../model.mjs';
import { setMountingHoles } from '../edit-model.mjs';
import type { Design, Component, MountingHole } from '../model.mjs';
import { showDialog, $, shown, units, factor, errorMessage, el } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  getPart: () => Component | undefined;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}

export function openMountDialog({ getDesign, getPart, commit, safe }: Actions): void {
  const source = getDesign(),
    selected = getPart(),
    dialog = $('mount-dialog'),
    container = $('mount-rows');
  if (!selected || dialog.open) return;
  const part = selected,
    conversion = factor();
  const controller = new AbortController(),
    options = { signal: controller.signal };
  let candidate: Design | null = null;
  const rows: { element: HTMLFieldSetElement; read: () => MountingHole }[] = [];
  container.replaceChildren();
  const profileId = part.deckReference
    ? part.deckReference.profileId + '/' + part.deckReference.optionId
    : (part.catalogVariantId ?? part.hardwareProfileId);
  const baseContext =
    part.label +
    ' · measurements in ' +
    units() +
    ' · panel thickness ' +
    shown(source.panel.thickness) +
    ' ' +
    units();
  $('mount-context').textContent = profileId
    ? baseContext + ' · Catalog ID: ' + profileId
    : baseContext;
  if (profileId) {
    void import('./catalog-browser.mjs')
      .then(({ canonicalCatalogIdentity }) => {
        if (controller.signal.aborted) return;
        const id = canonicalCatalogIdentity(profileId);
        $('mount-context').textContent =
          baseContext +
          ' · Catalog ID: ' +
          (id.status === 'unknown' ? id.displayLabel : id.canonicalId);
      })
      .catch(() => undefined);
  }
  document.getElementById('mount-compare-catalog')?.remove();
  const catalogBtn = document.createElement('button');
  catalogBtn.type = 'button';
  catalogBtn.id = 'mount-compare-catalog';
  catalogBtn.textContent = 'Compare in catalog';
  catalogBtn.addEventListener(
    'click',
    () => {
      void import('./catalog-browser.mjs')
        .then(({ openCatalogBrowser }) =>
          safe(() => {
            void openCatalogBrowser({
              ...(profileId ? { profileId } : {}),
              kind: part.kind,
              trigger: catalogBtn,
            });
          }),
        )
        .catch(() => {
          $('mount-feedback').textContent = 'Unable to load the hardware catalog. Try again.';
        });
    },
    options,
  );
  $('mount-context').after(catalogBtn);
  function draw(next: Design): void {
    const drawing = $('mount-preview'),
      mounts = projectedMounts(next).filter((m) => m.partId === part.id);
    const r = Math.max(part.diameter / 2, (part.recess?.diameter ?? 0) / 2, (part.hole ?? 0) / 2);
    let left = part.x - r,
      right = part.x + r,
      top = part.y - r,
      bottom = part.y + r;
    if (part.recess) {
      const c = recessCenter(part),
        r = part.recess.diameter / 2;
      left = Math.min(left, c.x - r);
      right = Math.max(right, c.x + r);
      top = Math.min(top, c.y - r);
      bottom = Math.max(bottom, c.y + r);
    }
    for (const m of mounts) {
      const { a, b, radius } = mountingCapsule(m);
      left = Math.min(left, a[0] - radius, b[0] - radius);
      right = Math.max(right, a[0] + radius, b[0] + radius);
      top = Math.min(top, a[1] - radius, b[1] - radius);
      bottom = Math.max(bottom, a[1] + radius, b[1] + radius);
    }
    const pad = Math.max(0.2, (right - left) * 0.08, (bottom - top) * 0.08);
    drawing.setAttribute(
      'viewBox',
      [left - pad, top - pad, right - left + 2 * pad, bottom - top + 2 * pad].join(' '),
    );
    drawing.replaceChildren(
      el('rect', {
        width: source.panel.width,
        height: source.panel.depth,
        rx: source.panel.radius,
        fill: '#fff',
        stroke: '#64748b',
        'stroke-width': 0.035,
      }),
      el('circle', {
        cx: part.x,
        cy: part.y,
        r: part.diameter / 2,
        fill: 'none',
        stroke: '#64748b',
        'stroke-dasharray': '.08 .04',
        'stroke-width': 0.025,
      }),
    );
    if (part.hole !== null)
      drawing.append(
        el('circle', {
          cx: part.x,
          cy: part.y,
          r: part.hole / 2,
          fill: 'none',
          stroke: '#111',
          'stroke-width': 0.025,
        }),
      );
    if (part.recess)
      drawing.append(
        el('circle', {
          cx: recessCenter(part).x,
          cy: recessCenter(part).y,
          r: part.recess.diameter / 2,
          fill: 'none',
          stroke: '#92400e',
          'stroke-dasharray': '.14 .06',
          'stroke-width': 0.025,
        }),
      );
    const affected = mountingProjection(next).affected;
    for (const m of mounts) {
      const stroke = affected.has(m.partId)
        ? '#b91c1c'
        : m.hole.kind === 'blind'
          ? '#92400e'
          : '#111';
      const style = {
        stroke,
        fill: 'none',
        'stroke-width': 0.025,
        ...(m.hole.kind === 'blind' ? { 'stroke-dasharray': '.08 .04' } : {}),
      };
      const path = mountingPath(m);
      drawing.append(
        path === undefined
          ? el('circle', { cx: m.x, cy: m.y, r: m.hole.diameter / 2, ...style })
          : el('path', { d: path, ...style }),
      );
    }
  }
  function preview(): void {
    candidate = null;
    $('mount-apply').disabled = true;
    $('mount-add-through').disabled = rows.length >= 16;
    $('mount-add-blind').disabled = rows.length >= 16;
    $('mount-add-through-slot').disabled = rows.length >= 16;
    $('mount-add-blind-slot').disabled = rows.length >= 16;
    $('mount-preview').replaceChildren();
    const feedback = $('mount-feedback');
    feedback.classList.remove('problem');
    for (const [i, row] of rows.entries()) {
      const heading = row.element.querySelector('legend');
      if (heading) heading.textContent = 'Mounting feature ' + (i + 1);
    }
    try {
      const next = setMountingHoles(
        source,
        part.id,
        rows.map((row) => row.read()),
      );
      const result = mountingProjection(next);
      feedback.textContent =
        rows.length +
        ' measured mounting feature(s). ' +
        result.warnings.slice(0, 5).join(' ') +
        (result.warnings.length > 5 ? ' More conflicts in the main view. ' : ' ') +
        'No verified machining pattern. Blind depth is measured from the original underside, not a recess floor.';
      feedback.classList.toggle('problem', result.warnings.length > 0);
      draw(next);
      candidate = next;
      $('mount-apply').disabled = false;
    } catch (e) {
      feedback.textContent = errorMessage(e);
      feedback.classList.add('problem');
    }
  }
  function add(kind: MountingHole['kind'], slot = false, initial?: MountingHole): void {
    if (rows.length >= 16) return;
    const element = document.createElement('fieldset');
    element.className = 'mount-row';
    const legend = document.createElement('legend'),
      caption = document.createElement('p');
    caption.className = 'group-hint';
    caption.textContent =
      (kind === 'blind' ? 'Blind from underside' : 'Through entire panel') +
      (slot ? ' · round-ended slot' : ' · circular hole');
    element.append(legend, caption);
    const fields = document.createElement('div');
    fields.className = 'fields';
    const field = (label: string, key: string, value: number | undefined, degrees = false) => {
      const wrapper = document.createElement('label'),
        input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.dataset['field'] = key;
      input.value = value === undefined ? '' : degrees ? String(value) : shown(value);
      wrapper.append(label, input);
      fields.append(wrapper);
      input.addEventListener('input', preview, options);
      return () => {
        if (value !== undefined && input.value === (degrees ? String(value) : shown(value)))
          return value;
        if (!Number.isFinite(input.valueAsNumber))
          throw Error('Enter all mounting hole measurements.');
        return degrees ? input.valueAsNumber : input.valueAsNumber / conversion;
      };
    };
    const x = field('X offset', 'x', initial?.offsetX),
      y = field('Y offset', 'y', initial?.offsetY),
      diameter = field(slot ? 'Slot width' : 'Diameter', 'diameter', initial?.diameter);
    const length = slot ? field('Overall slot length', 'length', initial?.slot?.length) : undefined;
    const angle = slot
      ? field('Clockwise angle (degrees)', 'angle', initial?.slot?.angle ?? 0, true)
      : undefined;
    const depth =
      kind === 'blind'
        ? field(
            'Depth from underside',
            'depth',
            initial?.kind === 'blind' ? initial.depth : undefined,
          )
        : undefined;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = slot ? 'Remove slot' : 'Remove hole';
    const row = {
      element,
      read: (): MountingHole => {
        const base = {
          offsetX: x(),
          offsetY: y(),
          diameter: diameter(),
          ...(length && angle ? { slot: { length: length(), angle: angle() } } : {}),
        };
        return depth ? { ...base, kind: 'blind', depth: depth() } : { ...base, kind: 'through' };
      },
    };
    remove.addEventListener(
      'click',
      () => {
        rows.splice(rows.indexOf(row), 1);
        element.remove();
        preview();
        $('mount-add-through').focus();
      },
      options,
    );
    element.append(fields, remove);
    rows.push(row);
    container.append(element);
    preview();
    if (!initial) element.querySelector('input')?.focus();
  }
  for (const hole of part.mounts ?? []) add(hole.kind, hole.slot !== undefined, hole);
  $('mount-add-through').addEventListener('click', () => add('through'), options);
  $('mount-add-blind').addEventListener('click', () => add('blind'), options);
  $('mount-add-through-slot').addEventListener('click', () => add('through', true), options);
  $('mount-add-blind-slot').addEventListener('click', () => add('blind', true), options);
  $('mount-apply').addEventListener(
    'click',
    () =>
      safe(() => {
        if (!candidate) return;
        if (getDesign() !== source || getPart()?.id !== part.id)
          throw Error('Design or selection changed. Close and reopen.');
        const next = candidate;
        dialog.close('apply');
        commit(next, 'Mounting features saved. Undo is available.');
      }),
    options,
  );
  dialog.addEventListener(
    'close',
    () => {
      controller.abort();
      catalogBtn.remove();
    },
    { once: true },
  );
  preview();
  showDialog(dialog);
}
