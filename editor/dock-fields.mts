import { accessKeys, faces, margins, sourceOf, syncActiveConfiguration } from './dock-model.mjs';
import type { Dock, Box, Contact, Slot } from './dock-model.mjs';
import { choice } from './enclosure-input.mjs';

export function note(parent: HTMLElement, text: string) {
  const p = document.createElement('p');
  p.className = 'group-hint';
  p.textContent = text;
  parent.append(p);
  return p;
}
export function button(parent: HTMLElement, id: string, text: string, click: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.id = 'dock-' + id;
  b.textContent = text;
  b.addEventListener('click', click);
  parent.append(b);
  return b;
}
export function section(parent: HTMLElement, name: string) {
  const group = document.createElement('fieldset');
  group.className = 'enclosure-fields';
  const title = document.createElement('legend');
  title.textContent = name;
  group.append(title);
  parent.append(group);
  return group;
}
function grid(parent: HTMLElement) {
  const row = document.createElement('div');
  row.className = 'fields';
  parent.append(row);
  return row;
}
function input<K extends 'input' | 'select'>(
  parent: HTMLElement,
  key: string,
  title: string,
  tag: K,
  wide = false,
) {
  const label = document.createElement('label'),
    field = document.createElement(tag);
  if (wide) label.className = 'wide';
  label.append(title, field);
  parent.append(label);
  field.id = 'dock-' + key;
  return field;
}
function select<T extends string>(
  parent: HTMLElement,
  key: string,
  title: string,
  value: T,
  options: readonly T[],
) {
  const field = input(parent, key, title, 'select', true);
  for (const v of options) field.add(new Option(v.charAt(0).toUpperCase() + v.slice(1), v));
  field.value = value;
  return { field, read: () => choice(field.value, options) };
}
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function createDockFields(unit: 'in' | 'mm', changed: () => void) {
  const factor = unit === 'mm' ? 25.4 : 1;
  const root = document.createElement('div');
  root.className = 'dock-fields';
  const display = (n: number) => String(Number((n * factor).toPrecision(12)));
  let draft: Dock;
  const collect: (() => void)[] = [];
  const disclosures = new Set<string>();
  function group(parent: HTMLElement, key: string, title: string) {
    const more = document.createElement('details'),
      summary = document.createElement('summary');
    summary.textContent = title;
    more.append(summary);
    parent.append(more);
    more.open = disclosures.has(key);
    more.addEventListener('toggle', () => {
      if (more.isConnected) {
        if (more.open) disclosures.add(key);
        else disclosures.delete(key);
      }
    });
    return more;
  }
  function distance(parent: HTMLElement, key: string, title: string, initial: number | null) {
    const field = input(parent, key, title + ' (' + unit + ')', 'input');
    field.type = 'number';
    field.step = 'any';
    field.value = initial === null ? '' : display(initial);
    function read() {
      if (!Number.isFinite(field.valueAsNumber)) {
        for (let node = field.parentElement; node; node = node.parentElement)
          if (node instanceof HTMLDetailsElement) node.open = true;
        field.focus();
        throw Error('Enter ' + title.toLowerCase() + ' in ' + unit + '.');
      }
      return initial !== null && field.value === display(initial)
        ? initial
        : field.valueAsNumber / factor;
    }
    return {
      field,
      read,
      optional: () => (field.value === '' && !field.validity.badInput ? null : read()),
    };
  }
  function nameField(parent: HTMLElement, key: string, title: string, value: string) {
    const text = input(parent, key, title, 'input', true);
    text.maxLength = 80;
    text.value = value;
    return () => text.value.trim();
  }
  function limits(
    parent: HTMLElement,
    key: string,
    title: string,
    info: string,
    values: ReturnType<typeof margins>,
    between?: number | null,
  ) {
    const panel = group(parent, key, title);
    note(panel, info + ' Leave unknown measurements blank.');
    const row = grid(panel);
    for (const face of faces) {
      const d = distance(row, key + '-' + face, upper(face), values[face]);
      collect.push(() => {
        values[face] = d.optional();
      });
    }
    if (between !== undefined) {
      const gap = distance(row, 'between', 'Between sticks', between);
      collect.push(() => {
        draft.receiver.between = gap.optional();
      });
    }
    button(panel, key + '-zero', 'Set blanks here to zero', () => {
      for (const f of row.querySelectorAll('input'))
        if (!f.value && !f.validity.badInput) f.value = '0';
      changed();
    });
  }
  function box(parent: HTMLElement, key: string, prior: Box | null) {
    const row = grid(parent);
    const x = distance(row, key + '-x', 'Left X', prior?.x ?? null),
      y = distance(row, key + '-y', 'Rear Y', prior?.y ?? null),
      z = distance(row, key + '-z', 'Bottom Z', prior?.z ?? null);
    const width = distance(row, key + '-width', 'Width', prior?.width ?? null),
      depth = distance(row, key + '-depth', 'Depth', prior?.depth ?? null),
      height = distance(row, key + '-height', 'Height', prior?.height ?? null);
    return () => ({
      x: x.read(),
      y: y.read(),
      z: z.read(),
      width: width.read(),
      depth: depth.read(),
      height: height.read(),
    });
  }
  function toggle(parent: HTMLElement, key: string, title: string, visible: boolean) {
    const field = document.createElement('input');
    field.type = 'checkbox';
    field.id = 'dock-' + key;
    field.checked = visible;
    const label = document.createElement('label');
    label.className = 'dock-check';
    label.append(field, title);
    const body = document.createElement('div');
    body.hidden = !visible;
    parent.append(label, body);
    field.addEventListener('input', () => {
      body.hidden = !field.checked;
    });
    return { field, body };
  }
  function contact(parent: HTMLElement, key: 'support' | 'locator', slot: Slot) {
    const seat = key === 'support';
    const source = slot[key];
    const panel = group(parent, key, seat ? 'Rigid shelf support' : 'Locating faces');
    const { body, field } = toggle(
      panel,
      key,
      seat ? 'Measure a hard support pair' : 'Measure a locator pair',
      !!source,
    );
    const normal = select(
      grid(body),
      key + '-axis',
      'Face normal',
      source?.axis ?? (seat ? 'z' : 'x'),
      seat ? ['z'] : ['x', 'y'],
    );
    normal.field.disabled = seat;
    const hint = note(body, '');
    function explain() {
      const n = normal.field.value;
      hint.textContent =
        'Plane along ' +
        n.toUpperCase() +
        '. U along ' +
        (n === 'x' ? 'Y' : 'X') +
        ', V along ' +
        (n === 'z' ? 'Y' : 'Z') +
        '. Use minimum coordinates and positive spans.';
    }
    normal.field.addEventListener('input', explain);
    explain();
    function face(side: 'dock' | 'part') {
      const prior = source?.[side];
      note(
        body,
        side === 'dock' ? 'Dock face · receiver coordinates' : 'Stick face · enclosure coordinates',
      );
      const row = grid(body),
        id = key + '-' + side + '-';
      const plane = distance(row, id + 'plane', 'Plane', prior?.plane ?? null);
      const u = distance(row, id + 'u', 'Start U', prior?.u ?? null),
        v = distance(row, id + 'v', 'Start V', prior?.v ?? null);
      const width = distance(row, id + 'width', 'Span U', prior?.width ?? null),
        depth = distance(row, id + 'depth', 'Span V', prior?.depth ?? null);
      return () => ({
        plane: plane.read(),
        u: u.read(),
        v: v.read(),
        width: width.read(),
        depth: depth.read(),
      });
    }
    const dock = face('dock'),
      part = face('part');
    collect.push(() => {
      const c: Contact | null = field.checked
        ? { axis: normal.read(), dock: dock(), part: part() }
        : null;
      slot[key] = c;
    });
  }
  function placement(slot: Slot) {
    const part = sourceOf(draft, slot);
    const panel = section(root, 'Selected stick');
    const body = part.body;
    if (body.kind === 'rectangular')
      note(
        panel,
        part.label +
          ' · ' +
          display(body.width) +
          ' × ' +
          display(body.depth) +
          ' ' +
          unit +
          ' · ' +
          part.datumLabel,
      );
    const digest = note(panel, 'Enclosure SHA-256 · ' + slot.digest);
    digest.id = 'dock-digest';
    const row = grid(panel);
    const label = nameField(row, 'slot-name', 'Slot name', slot.label);
    const x = distance(row, 'x', 'Left X', slot.at.x),
      y = distance(row, 'y', 'Rear Y', slot.at.y),
      z = distance(row, 'z', 'Base Z', slot.at.z);
    const path = select(row, 'exit', 'Remove through', slot.path?.face ?? 'unknown', [
      'unknown',
      'front',
      'rear',
      'left',
      'right',
      'top',
    ] as const);
    const dist = distance(row, 'distance', 'Travel', slot.path?.distance ?? null);
    function pathState() {
      dist.field.disabled = path.field.value === 'unknown';
    }
    path.field.addEventListener('input', pathState);
    pathState();
    note(
      panel,
      'Straight translation from the seated position. Insertion follows the same path in reverse.',
    );
    collect.push(() => {
      slot.label = label();
      slot.at = { x: x.read(), y: y.read(), z: z.read() };
      const face = path.read();
      slot.path = face === 'unknown' ? null : { face, distance: dist.read() };
    });
    limits(
      panel,
      'growth',
      'Stick tolerances',
      'Maximum outward change of each finished face, including position uncertainty.',
      slot.growth,
    );
    contact(panel, 'support', slot);
    contact(panel, 'locator', slot);
    const access = group(panel, 'access', 'Retention, USB and service');
    const fields = grid(access);
    const retained = select(fields, 'retained', 'Dock latch engages', slot.retained, [
      'unknown',
      'yes',
      'no',
    ] as const);
    const cable = select(fields, 'cable', 'Cable during removal', slot.cable, [
      'unknown',
      'connected',
      'disconnected',
      'absent',
    ] as const);
    collect.push(() => {
      slot.retained = retained.read();
      slot.cable = cable.read();
    });
    note(
      access,
      'Dock-side space to keep clear, in receiver coordinates. The lid latch and its wiring are reviewed separately.',
    );
    for (const key of accessKeys) {
      const area = toggle(access, key, upper(key) + ' space', !!slot[key]);
      const read = box(area.body, key, slot[key]);
      collect.push(() => {
        slot[key] = area.field.checked ? read() : null;
      });
    }
  }

  function render(doc: Dock, selected: string) {
    root.replaceChildren();
    draft = structuredClone(doc);
    collect.length = 0;
    const r = draft.receiver;
    const panel = section(root, 'Usable receiver');
    const row = grid(panel);
    const label = nameField(row, 'name', 'Dock name', draft.label);
    const datum = nameField(row, 'datum', 'Reference point', r.datum);
    const width = distance(row, 'width', 'Width', r.width),
      depth = distance(row, 'depth', 'Depth', r.depth),
      height = distance(row, 'height', 'Headroom', r.height);
    collect.push(() => {
      draft.label = label();
      r.datum = datum();
      r.width = width.optional();
      r.depth = depth.optional();
      r.height = height.optional();
    });
    limits(
      panel,
      'gap',
      'Required gaps',
      'Minimum space at each face and between sticks. Zero permits touching.',
      r.gap,
      r.between,
    );
    limits(
      panel,
      'loss',
      'Receiver tolerances',
      'Maximum inward change of each finished receiver face.',
      r.loss,
    );
    const selectedSlot = draft.slots.find((s) => s.id === selected);
    if (selectedSlot) placement(selectedSlot);
    const obstacles = section(root, 'Fixed obstructions');
    note(
      obstacles,
      'Include rails, brackets and overhangs along the path, even outside the receiver.',
    );
    const rows = document.createElement('div');
    obstacles.append(rows);
    const readBoxes: (() => Dock['obstacles'])[] = [];
    function add(existing?: Dock['obstacles'][number]) {
      const n = readBoxes.length,
        id = existing?.id ?? crypto.randomUUID();
      const block = document.createElement('div');
      rows.append(block);
      const name = nameField(
        grid(block),
        'obstacle-' + n + '-name',
        'Obstruction name',
        existing?.label ?? '',
      );
      const read = box(block, 'obstacle-' + n, existing?.box ?? null);
      readBoxes.push(() => (block.isConnected ? [{ id, label: name(), box: read() }] : []));
      button(block, 'remove-obstacle-' + n, 'Remove obstruction', () => {
        block.remove();
        changed();
      });
      if (!existing) {
        changed();
        block.querySelector('input')?.focus();
      }
    }
    for (const obstacle of draft.obstacles) add(obstacle);
    button(obstacles, 'add-obstacle', 'Add obstruction', () => add());
    collect.push(() => {
      draft.obstacles = readBoxes.flatMap((read) => read());
    });
  }
  root.addEventListener('input', changed);
  return {
    root,
    render,
    read() {
      for (const collectField of collect) collectField();
      return syncActiveConfiguration(draft);
    },
  };
}
