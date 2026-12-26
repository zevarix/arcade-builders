import type { Component } from '../model.mjs';
import type { SampleMm } from './deck-measurements.mjs';

export function sampleFields(component: Component, container: HTMLElement, changed: () => void) {
  const ball = component.kind === 'trackball';
  const section = (id: string, title: string, hint: string) => {
    const label = document.createElement('label'),
      toggle = document.createElement('input'),
      note = document.createElement('p'),
      grid = document.createElement('div'),
      body = document.createElement('div');
    toggle.type = 'checkbox';
    toggle.id = 'deck-' + id;
    label.className = 'group-hint';
    label.style.display = 'block';
    label.style.paddingBlock = '6px';
    label.append(toggle, ' ' + title);
    note.className = 'group-hint';
    note.textContent = hint;
    grid.className = 'fields layout-spacing';
    body.append(note, grid);
    body.hidden = true;
    toggle.addEventListener('input', () => {
      body.hidden = !toggle.checked;
      changed();
    });
    container.append(label, body);
    function field(key: string, name: string) {
      const wrap = document.createElement('label'),
        input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.id = 'deck-' + key;
      input.addEventListener('input', changed);
      wrap.append(name + ' (mm)', input);
      grid.append(wrap);
      return () => {
        if (!Number.isFinite(input.valueAsNumber))
          throw Error('Enter ' + name + ' in mm. Include zero for a centered offset.');
        return input.valueAsNumber;
      };
    }
    return { toggle, field };
  };
  const pattern = ball
    ? section(
        'inserts',
        component.mounts?.length
          ? 'Replace all ' + component.mounts.length + ' mounts with four measured blind inserts'
          : 'Add four measured blind inserts',
        'Face the housing arrow toward the rear. Enter centers clockwise from the top view, relative to the ball. Positive X goes right and positive Y goes toward the player. Measure the actual insert. The listed 6 mm and ¼ inch (6.35 mm) differ. Measure blind depth from the underside.',
      )
    : undefined;
  const diameter = pattern?.field('bore', 'Insert bore'),
    depth = pattern?.field('blind', 'Blind depth');
  const points =
    pattern &&
    [1, 2, 3, 4].map((i) => ({
      x: pattern.field('x' + i, 'Insert ' + i + ' X'),
      y: pattern.field('y' + i, 'Insert ' + i + ' Y'),
    }));
  const bore = ball
    ? undefined
    : section(
        'opening',
        component.hole === null
          ? 'Add a measured spinner opening'
          : 'Replace the saved spinner opening',
        'Measure the mounting bore separately from the visible knob or wheel.',
      );
  const opening = bore?.field('hole', 'Panel bore');
  const keep = section(
    'envelope',
    (component.underside ? 'Replace' : 'Add') + ' measured underside footprint',
    'Include fasteners, moving parts and cable space. Measure height down from the panel underside. Offset the rectangle center from the control center. Positive X goes right and positive Y goes toward the player.',
  );
  const width = keep.field('width', 'Width'),
    run = keep.field('depth', 'Depth'),
    height = keep.field('height', 'Height'),
    x = keep.field('offset-x', 'Center X'),
    y = keep.field('offset-y', 'Center Y');
  return (): SampleMm => {
    const sample: SampleMm = {};
    if (pattern?.toggle.checked && diameter && depth && points)
      sample.inserts = {
        diameter: diameter(),
        depth: depth(),
        centers: points.map((p) => ({ x: p.x(), y: p.y() })),
      };
    if (bore?.toggle.checked && opening) sample.opening = opening();
    if (keep.toggle.checked)
      sample.envelope = {
        width: width(),
        depth: run(),
        height: height(),
        offsetX: x(),
        offsetY: y(),
      };
    return sample;
  };
}
