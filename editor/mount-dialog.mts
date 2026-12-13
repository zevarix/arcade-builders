import { setMountingHoles, mountingProjection } from '../model.mjs';
import type { Design, Component, MountingHole } from '../model.mjs';
import { $, shown, units, factor, errorMessage } from './dom.mjs';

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
  $('mount-context').textContent =
    part.label +
    ' · measurements in ' +
    units() +
    ' · panel thickness ' +
    shown(source.panel.thickness) +
    ' ' +
    units();
  function preview(): void {
    candidate = null;
    $('mount-apply').disabled = true;
    $('mount-add-through').disabled = rows.length >= 16;
    $('mount-add-blind').disabled = rows.length >= 16;
    const feedback = $('mount-feedback');
    feedback.classList.remove('problem');
    for (const [i, row] of rows.entries()) {
      const heading = row.element.querySelector('legend');
      if (heading) heading.textContent = 'Mounting hole ' + (i + 1);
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
        ' measured mounting hole(s). ' +
        result.warnings.slice(0, 5).join(' ') +
        (result.warnings.length > 5 ? ' More conflicts in the main view. ' : ' ') +
        'No verified machining pattern. Blind depth is measured from the original underside, not a recess floor.';
      feedback.classList.toggle('problem', result.warnings.length > 0);
      candidate = next;
      $('mount-apply').disabled = false;
    } catch (e) {
      feedback.textContent = errorMessage(e);
      feedback.classList.add('problem');
    }
  }
  function add(kind: MountingHole['kind'], initial?: MountingHole): void {
    if (rows.length >= 16) return;
    const element = document.createElement('fieldset');
    element.className = 'mount-row';
    const legend = document.createElement('legend'),
      caption = document.createElement('p');
    caption.className = 'group-hint';
    caption.textContent = kind === 'blind' ? 'Blind from underside' : 'Through entire panel';
    element.append(legend, caption);
    const fields = document.createElement('div');
    fields.className = 'fields';
    const field = (label: string, key: string, value: number | undefined) => {
      const wrapper = document.createElement('label'),
        input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.dataset['field'] = key;
      input.value = value === undefined ? '' : shown(value);
      wrapper.append(label, input);
      fields.append(wrapper);
      input.addEventListener('input', preview, options);
      return () => {
        if (value !== undefined && input.value === shown(value)) return value;
        if (!Number.isFinite(input.valueAsNumber))
          throw Error('Enter all mounting hole measurements.');
        return input.valueAsNumber / conversion;
      };
    };
    const x = field('X offset', 'x', initial?.offsetX),
      y = field('Y offset', 'y', initial?.offsetY),
      diameter = field('Diameter', 'diameter', initial?.diameter);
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
    remove.textContent = 'Remove hole';
    const row = {
      element,
      read: (): MountingHole => {
        const base = { offsetX: x(), offsetY: y(), diameter: diameter() };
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
  for (const hole of part.mounts ?? []) add(hole.kind, hole);
  $('mount-add-through').addEventListener('click', () => add('through'), options);
  $('mount-add-blind').addEventListener('click', () => add('blind'), options);
  $('mount-apply').addEventListener(
    'click',
    () =>
      safe(() => {
        if (!candidate) return;
        if (getDesign() !== source || getPart()?.id !== part.id)
          throw Error('Design or selection changed. Close and reopen.');
        const next = candidate;
        dialog.close('apply');
        commit(next, 'Mounting holes saved. Undo is available.');
      }),
    options,
  );
  dialog.addEventListener('close', () => controller.abort(), { once: true });
  preview();
  dialog.showModal();
}
