import type { Component } from '../model.mjs';
import type {
  LayerPlan,
  LayerReport,
  MeasuredLayer,
  TopFace,
  BottomFace,
  ClampRecord,
} from './enclosure-layers.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { validateMeasuredEnclosure } from './enclosure-measurements.mjs';

export function createClampEditor(
  unit: 'mm' | 'in',
  changed: () => void,
  inspected: (text: string) => void,
) {
  const scale = unit === 'mm' ? 25.4 : 1;
  const display = (n: number) => String(Number((n * scale).toFixed(8)));
  const measure = (n: number | null) => (n === null ? 'Unknown' : display(n) + ' ' + unit);
  const root = document.createElement('fieldset');
  root.className = 'enclosure-fields enclosure-stack';
  const title = document.createElement('legend');
  title.textContent = 'Mounting thickness';
  root.append(title);
  function field<K extends 'input' | 'select'>(
    parent: HTMLElement,
    key: string,
    text: string,
    kind: K,
  ) {
    const label = document.createElement('label'),
      element = document.createElement(kind);
    element.id = 'enclosure-clamp-' + key;
    if (kind === 'select') label.className = 'wide';
    label.append(text, element);
    parent.append(label);
    return element;
  }
  const picker = document.createElement('div');
  picker.className = 'fields';
  const control = field(picker, 'control', 'Control', 'select');
  const info = document.createElement('p');
  info.className = 'group-hint';
  const form = document.createElement('div');
  form.className = 'fields';
  const state = field(form, 'state', 'Retention', 'select');
  state.add(new Option('Unknown', 'unknown'));
  state.add(new Option('No clamp', 'absent'));
  state.add(new Option('Measured contact', 'measured'));
  const area = document.createElement('div');
  area.className = 'fields wide';
  form.append(area);
  const top = field(area, 'top', 'Upper contact', 'select');
  const bottom = field(area, 'bottom', 'Lower contact', 'select');
  const hint = document.createElement('p');
  hint.className = 'group-hint wide';
  hint.textContent =
    'Measure the rectangle enclosing the opening and contact area. X runs right and Y toward the player from the rear left of the panel.';
  area.append(hint);
  function dimension(key: string, label: string) {
    const input = field(area, key, label + ' (' + unit + ')', 'input');
    input.type = 'number';
    input.inputMode = 'decimal';
    input.step = 'any';
    let raw: number | undefined;
    return {
      set(n?: number) {
        raw = n;
        input.value = n === undefined ? '' : display(n);
      },
      read() {
        if (!input.value || !Number.isFinite(input.valueAsNumber))
          throw Error('Enter the measured ' + label.toLowerCase() + '.');
        return raw !== undefined && input.value === display(raw)
          ? raw
          : input.valueAsNumber / scale;
      },
    };
  }
  const width = dimension('width', 'Width'),
    depth = dimension('depth', 'Depth');
  const x = dimension('left', 'Left X'),
    y = dimension('rear', 'Rear Y');
  const center = document.createElement('button');
  center.type = 'button';
  center.id = 'enclosure-clamp-center';
  center.textContent = 'Center on opening';
  center.className = 'wide';
  area.append(center);
  const result = document.createElement('strong');
  result.id = 'enclosure-clamp-result';
  result.setAttribute('aria-live', 'polite');
  const detail = document.createElement('p');
  detail.id = 'enclosure-clamp-detail';
  detail.className = 'group-hint';
  root.append(picker, info, form, result, detail);
  let parts: readonly Component[] = [],
    plan: LayerPlan | null = null,
    report: LayerReport | null = null,
    readOnly = false;
  function selected() {
    return parts.find((p) => p.id === control.value);
  }
  function stale() {
    result.textContent = 'Preview changes to update local thickness';
    detail.textContent = '';
  }
  function changedContact() {
    area.hidden = state.value !== 'measured';
    stale();
    control.disabled = true;
    changed();
  }
  form.addEventListener('input', changedContact);
  form.addEventListener('change', changedContact);
  center.addEventListener('click', () => {
    const part = selected();
    if (!part) return;
    try {
      const w = width.read(),
        d = depth.read();
      if (w <= 0 || d <= 0) throw Error('Width and depth must be positive.');
      x.set(part.x - w / 2);
      y.set(part.y - d / 2);
      changedContact();
    } catch (error) {
      detail.textContent = error instanceof Error ? error.message : 'Check the contact dimensions.';
    }
  });
  const prefix = 'layer:';
  function faces(field: HTMLSelectElement, layers: MeasuredLayer[], face?: TopFace | BottomFace) {
    field.replaceChildren(new Option('Select surface', ''));
    if (field === top) field.add(new Option('Slab top', 'slab-top'));
    else {
      field.add(new Option('Slab underside', 'slab-underside'));
      field.add(new Option('Recess or pocket floor', 'recess-floor'));
    }
    layers.forEach((l, i) => field.add(new Option(i + 1 + ' · ' + l.label, prefix + l.id)));
    field.value = face?.kind === 'layer-outer' ? prefix + face.layerId : (face?.kind ?? '');
  }
  function show() {
    const part = selected();
    const record = plan?.clamps.find((c) => c.partId === part?.id);
    const path = record?.state === 'measured' ? record : null;
    const local = report?.clamps.find((c) => c.partId === part?.id);
    form.hidden = !part || !plan;
    info.textContent = part
      ? part.label +
        ' · Opening ' +
        measure(part.hole) +
        ' · X ' +
        measure(part.x) +
        ' · Y ' +
        measure(part.y) +
        (part.recess ? ' · Recess depth ' + measure(part.recess.depth) : '')
      : '';
    state.value = record?.state ?? 'unknown';
    area.hidden = !path;
    faces(top, plan?.above ?? [], path?.top);
    faces(bottom, plan?.below ?? [], path?.bottom);
    width.set(path?.region.width);
    depth.set(path?.region.depth);
    x.set(path?.region.x);
    y.set(path?.region.y);
    for (const el of [state, top, bottom, center, ...area.querySelectorAll('input')])
      el.disabled = readOnly;
    result.textContent =
      'Local thickness · ' +
      (local?.status === 'not-applicable'
        ? 'No clamp'
        : local?.status === 'conflict'
          ? 'Conflict'
          : measure(local?.effectiveThickness ?? null));
    detail.textContent = !parts.length
      ? 'The frozen panel has no controls.'
      : !plan
        ? 'Confirm a bare slab or add layers above, then preview measurements.'
        : !part
          ? 'Choose a control to check its contact surfaces.'
          : (readOnly ? 'Read-only measurements. ' : '') +
            (local?.status === 'measured-arithmetic'
              ? 'Remaining slab · ' +
                measure(local.structuralRemaining) +
                '. Check actual retention, material strength and fit.'
              : (local?.message ?? ''));
  }
  control.addEventListener('change', () => {
    show();
    inspected(result.textContent);
  });
  return {
    root,
    render(doc: MeasuredEnclosure, analysis: LayerReport | null) {
      const previous = control.value;
      parts = doc.source.design.parts;
      plan = doc.measurements.layers;
      report = analysis;
      readOnly = !!(doc.measurements.installation ?? doc.measurements.service);
      control.replaceChildren(new Option('Choose a control', ''));
      for (const [index, part] of parts.entries())
        control.add(new Option(index + 1 + ' · ' + part.label, part.id));
      control.disabled = !parts.length;
      if (previous && parts.some((p) => p.id === previous)) control.value = previous;
      else control.value = plan?.clamps[0]?.partId ?? '';
      show();
    },
    stale,
    summary: () => result.textContent,
    async preview(doc: MeasuredEnclosure) {
      const part = selected();
      if (!plan || !part || readOnly)
        throw Error('Choose an editable control and confirm the panel layers first.');
      const partId = part.id;
      const clamps = plan.clamps.filter((c) => c.partId !== partId);
      if (state.value === 'absent') clamps.push({ partId, state: 'absent' });
      if (state.value === 'measured') {
        if (!top.value || !bottom.value) throw Error('Select both measured contact surfaces.');
        const record: ClampRecord = {
          partId,
          state: 'measured',
          top:
            top.value === 'slab-top'
              ? { kind: 'slab-top' }
              : { kind: 'layer-outer', layerId: top.value.slice(prefix.length) },
          bottom:
            bottom.value === 'slab-underside' || bottom.value === 'recess-floor'
              ? { kind: bottom.value }
              : { kind: 'layer-outer', layerId: bottom.value.slice(prefix.length) },
          region: { x: x.read(), y: y.read(), width: width.read(), depth: depth.read() },
        };
        clamps.push(record);
      }
      return validateMeasuredEnclosure({
        ...doc,
        measurements: { ...doc.measurements, layers: { ...plan, clamps } },
      });
    },
  };
}
