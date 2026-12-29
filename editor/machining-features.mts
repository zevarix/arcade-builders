import { setMountingHoles, setPanelPockets } from '../edit-model.mjs';
import {
  normalizeDesign,
  setMountingPlate,
  setRecessPocket,
  type Component,
  type Design,
  type MeasurementUnits,
  type MountingHole,
  type PanelPocket,
} from '../model.mjs';
import { node } from './legend-elements.mjs';

export function inputLabel(name: string, control: HTMLElement) {
  const label = node('label', 'mc-field');
  label.append(node('span', '', name), control);
  return label;
}

export function selectField(id: string, choices: readonly (readonly [string, string])[]) {
  const input = node('select');
  input.id = 'machining-' + id;
  for (const [value, name] of choices) input.add(new Option(name, value));
  return input;
}

export function featureEditor(
  d: Design,
  p: Component | undefined,
  mode: string,
  initialUnit: MeasurementUnits,
  onEdit: () => void,
) {
  const root = node('div', 'mc-feature');
  const fields = node('div', 'mc-grid');
  const mount = selectField('mount', [
    ...(p?.mounts ?? []).map((m, i): [string, string] => [
      String(i),
      i + 1 + ' · ' + m.kind + (m.slot ? ' slot' : ' hole'),
    ]),
    ['new', 'New fastener'],
  ]);
  if (mode === 'mounts') root.append(inputLabel('Fastener', mount));
  const hint = node('p', 'group-hint');
  root.append(fields, hint);
  let unit = initialUnit;
  const scale = () => (unit === 'mm' ? 25.4 : 1);
  let measureFields: (() => void)[] = [];
  let changes: (() => boolean)[] = [];
  let apply: () => Design = () => d;
  let remove: (() => Design) | undefined;
  let section = () => p?.y ?? d.panel.depth / 2;
  let invalid: HTMLInputElement[] = [];
  const dirty = () => changes.some((fn) => fn());
  const refresh = () => {
    mount.disabled = dirty();
    onEdit();
  };
  // The display is derived from the measured value in inches. Re-rendering
  // the same number in a different unit must not rewrite the operation.
  function number(id: string, name: string, original?: number | null, angle = false) {
    const input = node('input');
    input.type = 'number';
    input.inputMode = 'decimal';
    input.step = 'any';
    input.id = 'machining-' + id;
    const title = node('span');
    const holder = node('label', 'mc-field');
    holder.append(title, input);
    fields.append(holder);
    let raw = original ?? null;
    let shift = 0;
    const factor = () => (angle ? 1 : scale());
    const display = () => {
      title.textContent = name + ' (' + (angle ? '°' : unit) + ')';
      input.value = raw === null ? '' : String(Number(((raw - shift) * factor()).toPrecision(13)));
    };
    measureFields.push(display);
    changes.push(() => !holder.hidden && (input.validity.badInput || raw !== (original ?? null)));
    invalid.push(input);
    display();
    input.oninput = () => {
      raw = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber / factor() + shift : null;
      refresh();
    };
    return {
      holder,
      value() {
        if (input.validity.badInput || raw === null)
          throw Error('Enter ' + name.toLowerCase() + '.');
        return raw;
      },
      optional() {
        if (input.validity.badInput) throw Error('Check ' + name.toLowerCase() + '.');
        return raw;
      },
      offset(n: number) {
        shift = n;
        display();
      },
    };
  }
  function choice(id: string, title: string, opts: [string, string][], initial: string) {
    const el = selectField(id, opts);
    el.value = initial;
    fields.append(inputLabel(title, el));
    changes.push(() => el.value !== initial);
    el.onchange = refresh;
    return el;
  }
  function panel() {
    const orig =
      mode === 'new-panel' ? undefined : d.pockets?.find((o) => mode === 'panel:' + o.id);
    if (!orig && mode !== 'new-panel') throw Error('Panel pocket not found.');
    const id = orig?.id ?? crypto.randomUUID();
    const name = node('input');
    name.id = 'machining-name';
    name.maxLength = 60;
    name.value = orig?.label ?? 'Panel pocket';
    const initial = name.value;
    changes.push(() => name.value !== initial);
    name.oninput = refresh;
    fields.append(inputLabel('Pocket name', name));
    const datum = selectField('coordinates', [
      ['absolute', 'Rear left of panel'],
      ['relative', 'Selected control'],
    ]);
    if (p) fields.append(inputLabel('Center measured from', datum));
    const x = number('x', 'Center X', orig?.x ?? p?.x ?? d.panel.width / 2);
    const y = number('y', 'Center Y', orig?.y ?? p?.y ?? d.panel.depth / 2);
    const width = number('width', 'Width', orig?.width);
    const height = number('height', 'Front to back', orig?.height);
    const radius = number('radius', 'Corner radius', orig?.radius);
    const depth = number('depth', 'Depth from underside', orig?.depth);
    section = () => y.value();
    const owner = d.groups.find((group) => group.id === orig?.groupId);
    hint.textContent =
      (owner ? 'Moves with ' + owner.label + '. ' : 'Independent of control moves. ') +
      'Enter the measured outline. Use zero for square corners. A round cutter leaves a radius.';
    const center = () => {
      const relative = datum.value === 'relative';
      x.offset(relative && p ? p.x : 0);
      y.offset(relative && p ? p.y : 0);
    };
    datum.onchange = () => {
      if (badInput()) {
        datum.value = datum.value === 'relative' ? 'absolute' : 'relative';
        return;
      }
      center();
      refresh();
    };
    if (orig)
      remove = () =>
        setPanelPockets(
          d,
          (d.pockets ?? []).filter((q) => q.id !== id),
        );
    apply = () => {
      if (!name.value.trim()) throw Error('Give this pocket a name.');
      const next: PanelPocket = {
        ...orig,
        id,
        label: name.value.trim(),
        x: x.value(),
        y: y.value(),
        width: width.value(),
        height: height.value(),
        radius: radius.value(),
        depth: depth.value(),
      };
      return setPanelPockets(
        d,
        orig
          ? (d.pockets ?? []).map((q) => (q.id === id ? next : q))
          : [...(d.pockets ?? []), next],
      );
    };
  }
  function badInput() {
    return invalid.some((el) => el.validity.badInput && !el.closest('[hidden]'));
  }
  function build() {
    fields.replaceChildren();
    changes = [];
    measureFields = [];
    invalid = [];
    remove = undefined;
    if (mode === 'new-panel' || mode.startsWith('panel:')) {
      panel();
      return;
    }
    if (!p) throw Error('Select a control.');
    if (mode === 'opening') {
      const diameter = number('diameter', 'Opening diameter', p.hole);
      apply = () =>
        normalizeDesign({
          ...d,
          parts: d.parts.map((o) => (o.id === p.id ? { ...o, hole: diameter.value() } : o)),
        });
      hint.textContent =
        'Through the full panel. Use the confirmed bore, not the visible rim. Unknown bores stay out of cut files.';
      return;
    }
    if (mode === 'recess') {
      const before = p.recess;
      const diameter = number('diameter', 'Recess diameter', before?.diameter);
      const depth = number('depth', 'Depth from underside', before?.depth);
      const x = number('x', 'X offset', before?.offset?.x ?? 0);
      const y = number('y', 'Y offset', before?.offset?.y ?? 0);
      if (before) remove = () => setRecessPocket(d, p.id, undefined);
      apply = () =>
        setRecessPocket(d, p.id, {
          diameter: diameter.value(),
          depth: depth.value(),
          ...(x.value() || y.value() ? { offset: { x: x.value(), y: y.value() } } : {}),
        });
      hint.textContent =
        p.hole === null
          ? 'First enter a measured through opening for this control.'
          : 'Offsets from control center. Leave both zero for a centered recess. Depth is measured up from the underside.';
      return;
    }
    if (mode === 'plate') {
      const before = p.plate;
      const w = number('width', 'Plate width', before?.width);
      const h = number('height', 'Front to back', before?.depth);
      const x = number('x', 'X offset', before?.offsetX ?? 0);
      const y = number('y', 'Y offset', before?.offsetY ?? 0);
      const angle = number('angle', 'Clockwise angle', before?.angle ?? 0, true);
      const thickness = number('thickness', 'Thickness if known', before?.thickness);
      if (before) remove = () => setMountingPlate(d, p.id, undefined);
      apply = () =>
        setMountingPlate(d, p.id, {
          width: w.value(),
          depth: h.value(),
          offsetX: x.value(),
          offsetY: y.value(),
          thickness: thickness.optional(),
          angle: angle.value(),
        });
      hint.textContent =
        'Reference outline only. Offsets are from control center. Start at zero along X and stay below 180°. Add fasteners separately.';
      return;
    }
    const list = p.mounts ?? [];
    const idx = mount.value === 'new' ? list.length : Number(mount.value);
    const before = list[idx];
    const kind = choice(
      'kind',
      'Operation',
      [
        ['through', 'Through'],
        ['blind', 'Blind'],
      ],
      before?.kind ?? 'through',
    );
    const shape = choice(
      'shape',
      'Shape',
      [
        ['round', 'Hole'],
        ['slot', 'Slot'],
      ],
      before?.slot ? 'slot' : 'round',
    );
    const diameter = number('diameter', 'Diameter or slot width', before?.diameter);
    const depth = number(
      'depth',
      'Depth from underside',
      before?.kind === 'blind' ? before.depth : null,
    );
    const x = number('x', 'X offset', before?.offsetX);
    const y = number('y', 'Y offset', before?.offsetY);
    const length = number('length', 'Overall length', before?.slot?.length);
    const angle = number('angle', 'Clockwise angle', before?.slot?.angle ?? 0, true);
    const toggle = () => {
      length.holder.hidden = angle.holder.hidden = shape.value !== 'slot';
      depth.holder.hidden = kind.value !== 'blind';
    };
    toggle();
    kind.onchange = shape.onchange = () => {
      toggle();
      refresh();
    };
    if (before)
      remove = () =>
        setMountingHoles(
          d,
          p.id,
          list.filter((_, i) => i !== idx),
        );
    section = () => p.y + (y.optional() ?? 0);
    apply = () => {
      const base = {
        diameter: diameter.value(),
        offsetX: x.value(),
        offsetY: y.value(),
        ...(shape.value === 'slot'
          ? { slot: { length: length.value(), angle: angle.value() } }
          : {}),
      };
      const target: MountingHole =
        kind.value === 'blind'
          ? { ...base, kind: 'blind', depth: depth.value() }
          : { ...base, kind: 'through' };
      const next = list.slice();
      next[idx] = target;
      return setMountingHoles(d, p.id, next);
    };
    hint.textContent =
      'Offsets are from control center to fastener center. Slot length includes both ends. Measure clockwise from X, below 180°.';
  }
  mount.onchange = () => {
    build();
    refresh();
  };
  build();
  return {
    root,
    dirty,
    badInput,
    section: () => section(),
    apply: () => apply(),
    removable: () => !!remove,
    remove: () => remove?.(),
    convert: (next: MeasurementUnits) => {
      unit = next;
      for (const update of measureFields) update();
    },
  };
}
