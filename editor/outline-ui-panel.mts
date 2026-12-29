import { node, button } from './legend-elements.mjs';
import { decimalInput, glyph, labeledField, readDecimal } from './desktop-dom.mjs';
import { factor, readout, shown, units } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { referenceGeometry } from './cabinet-geometry.mjs';
import { offsetTolerance } from './outline-ops.mjs';
import { Geo } from './outline-math.mjs';
import {
  active,
  editAnchors,
  layers,
  point,
  primary,
  resizeOutline,
  symmetric,
  type Operation,
} from './outline-ui-model.mjs';
import { operations, type OutlineSession } from './outline-ui-session.mjs';
import { size } from './outline-ui-scene.mjs';

export function action(id: string, title: string, run: () => void, d?: string) {
  const b = button(title, run);
  b.id = 'outline-' + id;
  if (d) b.prepend(glyph(d));
  return b;
}
export function row(...elements: HTMLElement[]) {
  const r = node('div', 'ol-row');
  r.append(...elements);
  return r;
}
function pair(...elements: HTMLElement[]) {
  const r = node('div', 'ol-pair');
  r.append(...elements);
  return r;
}
function section(title: string, ...children: HTMLElement[]) {
  const root = node('section');
  root.append(node('h2', '', title), ...children);
  return root;
}
function hint(message: string) {
  return node('p', 'ol-hint', message);
}
function check(id: string, label: string, run: (b: boolean) => void, on = false) {
  const field = node('input');
  field.type = 'checkbox';
  field.id = 'outline-' + id;
  field.checked = on;
  field.onchange = () => run(field.checked);
  const wrap = node('label', 'ol-check');
  wrap.append(field, label);
  return { field, wrap };
}
function option<T extends string>(
  id: string,
  title: string,
  labels: Record<T, string>,
  run: (v: T) => void,
) {
  const control = node('select');
  control.id = 'outline-' + id;
  control.setAttribute('aria-label', title);
  const keys = Object.keys(labels) as T[];
  for (const name of keys) control.add(new Option(labels[name], name));
  control.onchange = () => run(point(keys, control.selectedIndex));
  return control;
}
export function outlinePanel(session: OutlineSession, cabinet: Cabinet) {
  const root = node('div', 'ol-panel'),
    ref = referenceGeometry(cabinet) ?? session.original;
  root.id = 'outline-properties';
  const map = new Map<HTMLInputElement, () => number>();
  function number(id: string, get: () => number, set: (v: number) => void) {
    const input = decimalInput();
    input.id = 'outline-' + id;
    input.onchange = () => {
      const current = get(),
        v = readDecimal(input, current);
      if (v == null || !Number.isFinite(v)) session.show('Enter a complete measurement.', true);
      else if (v !== current) set(v);
      input.value = shown(get());
    };
    map.set(input, get);
    return input;
  }
  const pointList = node('select');
  pointList.id = 'outline-anchor';
  pointList.setAttribute('aria-label', 'Selected anchor');
  pointList.onchange = () => session.select(pointList.selectedIndex);
  const count = node('span', 'ol-count');
  const selectAll = action('select-all', 'Select all', () => {
    session.state.selected = session.points.map((_, i) => i);
    session.tool('multi');
  });
  function coord(axis: 'x' | 'y') {
    const input = number(
      axis,
      () => session.current[axis],
      (v) => {
        const d = v - session.current[axis];
        session.move({ x: axis === 'x' ? d : 0, y: axis === 'y' ? d : 0 });
      },
    );
    return labeledField(axis.toUpperCase() + ' (' + units() + ')', input);
  }
  function align(axis: 'x' | 'y') {
    const b = action('align-' + axis, 'Align ' + axis.toUpperCase(), () => {
      session.edit('Align ' + axis.toUpperCase(), (s) => {
        const n = session.current[axis];
        editAnchors(active(s), s.selected, session.mirrors(), (p) => {
          p[axis] = n;
        });
      });
    });
    b.title = 'Match the last selected anchor’s ' + axis.toUpperCase() + ' coordinate';
    return b;
  }
  const alignments = pair(align('x'), align('y'));
  const smooth = action(
    'smooth',
    'Smooth',
    () => session.smooth(true),
    'M3 18C7 0 17 24 21 6M10 10h4v4h-4z',
  );
  const sharp = action(
    'corner',
    'Corner',
    () => session.smooth(false),
    'M3 19 12 5l9 14M10 3h4v4h-4z',
  );
  const add = action('insert', 'Add after', () => session.add(primary(session.state)));
  const remove = action('delete', 'Remove', () => session.remove());
  const corner = decimalInput();
  corner.id = 'outline-setback';
  corner.value = shown(0.5);
  function trim(kind: 'round' | 'chamfer') {
    session.round(kind, corner.valueAsNumber / factor());
  }
  const angle = pair(
    action('round', 'Round', () => trim('round'), 'M4 20V13Q4 4 13 4h7'),
    action('chamfer', 'Chamfer', () => trim('chamfer'), 'M4 20v-8l8-8h8'),
  );
  const where = hint('');
  const controls = section(
    'Anchors',
    row(pointList, count),
    pair(coord('x'), coord('y')),
    where,
    pair(smooth, sharp),
    pair(add, remove),
    alignments,
    selectAll,
  );
  const corners = section(
    'Shape corners',
    labeledField('Radius or setback (' + units() + ')', corner),
    angle,
    hint('Use straight adjacent edges. Rounds approximate a circular arc.'),
  );
  const dims = hint('');
  const width = number(
    'width',
    () => Geo.bounds(session.points).w,
    (n) => session.edit('Resize width', (s) => resizeOutline(active(s), s.layer, 'x', n), true),
  );
  const height = number(
    'span',
    () => Geo.bounds(session.points).h,
    (n) => session.edit('Resize span', (s) => resizeOutline(active(s), s.layer, 'y', n), true),
  );
  const lockX = check('lock-width', 'Lock width', (v) => {
    session.locks[session.state.layer].width = v;
    session.show();
  });
  const lockY = check('lock-span', 'Lock span', (v) => {
    session.locks[session.state.layer].height = v;
    session.show();
  });
  const labelX = labeledField('', width),
    labelY = labeledField('', height);
  const labelA = node('span'),
    labelB = node('span');
  labelX.prepend(labelA);
  labelY.prepend(labelB);
  const dimensions = section(
    'Bounds · ' + units(),
    pair(labelX, labelY),
    pair(lockX.wrap, lockY.wrap),
    dims,
  );
  const height3 = number(
    'height',
    () => session.state.geometry.height,
    (n) =>
      session.edit('Box height', (s) => {
        s.geometry.height = n;
      }),
  );
  const top = number(
    'thickness',
    () => session.state.geometry.thickness,
    (n) =>
      session.edit('Top thickness', (s) => {
        s.geometry.thickness = n;
      }),
  );
  const box = section(
    'Controller assembly · ' + units(),
    pair(labeledField('Box height', height3), labeledField('Top thickness', top)),
    hint('The box height includes the top. Check actual wall clearance and supports separately.'),
  );
  const offset = decimalInput();
  offset.id = 'outline-distance';
  offset.value = shown(0.25);
  const changeOffset = action('offset', 'Offset', () =>
    session.offset(offset.valueAsNumber / factor()),
  );
  const op = option<Operation>('operation', 'Pen operation', operations, (kind) => {
    session.operation = kind;
    session.tool('pen');
  });
  const draw = action('draw', 'Draw', () => {
    session.operation = point(operationKeys, op.selectedIndex);
    session.tool('pen');
    session.scene.svg.focus();
  });
  const operationKeys: Operation[] = ['replace', 'union', 'subtract', 'intersect'];
  const combine = section(
    'Combine paths',
    row(op, draw),
    hint(
      'Draw a second shape across the edge. The result must have one closed perimeter without holes.',
    ),
    row(labeledField('Distance (' + units() + ')', offset), changeOffset),
    hint(
      'Positive expands, negative insets. Curves are sampled to ' +
        size(offsetTolerance) +
        ' for offsetting.',
    ),
  );
  const restore = action('restore', 'Restore generated outline', () => {
    session.edit(
      'Restore ' + layers[session.state.layer],
      (s) => {
        s.geometry[s.layer] = structuredClone(ref[s.layer]);
        if (s.layer === 'top') s.geometry.thickness = ref.thickness;
        if (s.layer === 'box') s.geometry.height = ref.height;
        s.selected = [0];
      },
      true,
    );
  });
  const draftText = hint('');
  const draft = section(
    'Pen draft',
    draftText,
    hint(
      'Click to add corners or drag to shape a curve. Return to the first anchor or press Enter to close. Undo and History include each point.',
    ),
  );
  const edit = node('div');
  edit.append(
    dimensions,
    controls,
    corners,
    combine,
    box,
    section(
      'Reset',
      restore,
      hint(
        'Restore only this outline and its layer measurement. Undo brings back the previous edit.',
      ),
    ),
  );
  const mirror = check('mirror', 'Mirror edits', (v) => {
    if (v && !symmetric(session.points)) {
      session.show('Mirror needs matching points across X = 0.', true);
      return;
    }
    session.mirrorEnabled = v;
    session.show(v ? 'Matching left and right anchors now move together.' : 'Mirror edits off.');
  });
  const guides = check(
    'guides',
    'Guides',
    (v) => {
      session.overlay.guides = v;
      session.show();
    },
    true,
  );
  const hardware = check(
    'hardware',
    'Controls',
    (v) => {
      session.overlay.controls = v;
      session.show();
    },
    true,
  );
  const snap = node('select');
  snap.id = 'outline-snap';
  snap.setAttribute('aria-label', 'Snap interval');
  const scale = factor();
  for (const n of scale === 1 ? [0, 0.0625, 0.125, 0.25, 0.5, 1] : [0, 0.5, 1, 2.5, 5, 10])
    snap.add(new Option(n ? readout(n, 4) + ' ' + units() : 'Off', String(n / scale)));
  snap.value = String(session.snap);
  snap.onchange = () => {
    session.snap = Number(snap.value);
    session.show();
  };
  const options = section(
    'Precision',
    row(labeledField('Grid snap', snap), mirror.wrap),
    row(guides.wrap, hardware.wrap),
  );
  const short = node('details', 'ol-shortcuts');
  short.append(
    node('summary', '', 'Keyboard and gestures'),
    hint('A Select · M Multi · P Pen · + Add · − Remove · C Curve · R Measure · H Pan · F Fit.'),
    hint(
      'Shift-click to add to a selection. Double-click an edge to insert a point. Shift locks a drag to one axis. Alt or Option moves a single tangent.',
    ),
    hint(
      'Arrows nudge points. Shift multiplies by four. Undo with Ctrl or Command Z. Add Shift to redo. Escape cancels a drag, then a Pen stroke, then the editor.',
    ),
  );
  root.append(options, draft, edit, short);
  function update() {
    const { state, points } = session,
      { layer, selected } = state,
      side = layer === 'side';
    draft.hidden = !state.draft;
    edit.hidden = !!state.draft;
    mirror.field.disabled = side || !!state.draft;
    mirror.field.checked = session.mirrors();
    hardware.field.disabled = side;
    if (state.draft) {
      draftText.textContent = session.hint;
      return;
    }
    op.value = session.operation;
    if (pointList.options.length !== points.length) {
      pointList.replaceChildren();
      points.forEach((_, i) => pointList.add(new Option('Point ' + (i + 1), String(i))));
    }
    pointList.selectedIndex = primary(state);
    count.textContent = selected.length > 1 ? selected.length + ' selected' : 'of ' + points.length;
    const lock = session.locks[layer];
    width.disabled = lockX.field.checked = lock.width;
    height.disabled = lockY.field.checked = lock.height;
    labelA.textContent = side ? 'Depth' : 'Width';
    labelB.textContent = side ? 'Height' : 'Depth';
    if (lockX.wrap.lastChild) lockX.wrap.lastChild.textContent = side ? 'Lock depth' : 'Lock width';
    if (lockY.wrap.lastChild)
      lockY.wrap.lastChild.textContent = side ? 'Lock height' : 'Lock depth';
    dims.textContent =
      readout(Geo.area(points) * scale * scale, 2) +
      ' ' +
      units() +
      '² · ' +
      points.length +
      ' points';
    for (const [input, get] of map)
      if (document.activeElement !== input || session.dragging) input.value = shown(get());
    box.hidden = side;
    const origin = cabinet.mount
      ? cabinet.mount.source.kind === 'arcade-builders-dock'
        ? 'receiver'
        : 'mounted case'
      : cabinet.source && cabinet.surfaces?.preview
        ? 'controller'
        : 'cabinet';
    where.textContent = side
      ? 'X goes forward from the back. Y is height above the floor. The dashed profile marks the shell stations.'
      : 'X starts at the ' +
        origin +
        ' center. Y goes forward from the rear ' +
        (cabinet.mount ? 'of the ' + origin + '.' : 'ledge.') +
        ' Dashes show the shell sides and the other outline.';
    alignments.hidden = selected.length < 2;
  }
  return { root, update };
}
