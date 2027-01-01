import type { CabinetHistory } from './cabinet-history.mjs';
import { $, errorMessage, showDialog, shown, setDialogBusy } from './dom.mjs';
import { decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { cabinetStructure, cabinetVersion, type Cabinet } from './cabinet-model.mjs';
import { faces, names, isFace, side, type Face } from './surface-model.mjs';
import {
  directions,
  directionsFor,
  types,
  template,
  isKind,
  validateConstruction,
  type Operation,
  type Construction,
} from './construction-model.mjs';
import { inspectPanel } from './construction-geometry.mjs';
import { cornerEditor } from './corner-editor.mjs';
import { structuralEditor } from './structure-editor.mjs';
import { attachmentFields } from './woodworking-fields.mjs';
import { attachmentText } from './woodworking-model.mjs';
import {
  detailRows,
  drawing,
  edgeSummary,
  holds,
  limits,
  packagePanel,
  schedule,
} from './construction-output.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { cabinetSnapshot, stockSchedule } from './sheet-plan.mjs';
import { download } from './downloads.mjs';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, key = '', text = '') {
  const n = document.createElement(tag);
  if (key) n.id = 'cut-' + key;
  n.textContent = text;
  return n;
}
function button(key: string, text: string, click: () => void) {
  const b = node('button', key, text);
  b.type = 'button';
  b.onclick = click;
  b.style.cssText = 'min-height:38px;white-space:normal';
  return b;
}
function bar(...items: HTMLElement[]) {
  const n = node('div');
  n.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0';
  n.append(...items);
  return n;
}
function select(key: string) {
  const s = node('select', key);
  s.style.cssText = 'width:100%;min-width:0';
  return s;
}
export function openConstruction(
  c: Cabinet,
  unit: Unit,
  trigger: HTMLButtonElement,
  commit: (c: Cabinet) => void,
  history: CabinetHistory,
  jump: (index: number) => void,
) {
  if (!trigger.isConnected || document.getElementById('cut-dialog')) return;
  const m = measurements(unit).length;
  const dialog = node('dialog', 'dialog'),
    title = node('h1', 'title', 'Joinery & cuts');
  dialog.setAttribute('aria-labelledby', title.id);
  dialog.style.width = 'min(94vw,58rem)';
  const body = node('div', 'body');
  body.className = 'dialog-body';
  body.style.overflowWrap = 'anywhere';
  const grid = node('div');
  grid.style.cssText =
    'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr));gap:18px';
  const left = node('div'),
    right = node('div');
  left.style.minWidth = right.style.minWidth = '0';
  grid.append(left, right);
  const panel = select('panel'),
    kind = select('kind'),
    direction = select('direction');
  for (const face of faces) panel.add(new Option(names[face], face));
  for (const [k, v] of Object.entries(types)) kind.add(new Option(v, k));
  let face: Face = 'left',
    current = c;
  const thickness = decimalInput(node('input', 'stock'));
  const origin = node('p', 'origin');
  const message = node('p', 'message');
  message.role = 'status';
  const preview = node('div', 'preview'),
    checks = node('div', 'checks'),
    ops = node('div', 'operations');
  const bodyForm = node('form', 'form'),
    fields = node('div'),
    name = node('input', 'name');
  const cancel = button('cancel', 'Cancel', () => {
    render();
    add.focus();
  });
  const apply = button('apply', 'Add operation', () => bodyForm.requestSubmit());
  apply.className = 'primary';
  const remove = button('remove', 'Remove', () => {
    save(undefined);
    add.focus();
  });
  const add = button('new', 'Add operation', () => start(-1));
  const stockSave = button('save-stock', 'Set stock', () => changeStock());
  const setStock = bar(stockSave);
  const savePlan = button('plan', 'Save schedule', () => output(false));
  const saveCad = button('cad', 'Panel DXF ZIP', () => output(true));
  const exports = bar(savePlan, saveCad);
  const label = labeledField('Name', name);
  label.className = 'wide';
  name.maxLength = 64;
  name.required = true;
  bodyForm.append(
    fieldGrid(labeledField('Operation', kind), labeledField('Direction or edge', direction), label),
    fields,
    bar(apply, cancel, remove),
  );
  const trim = node('details', 'trim');
  const panelControls = node('div');
  const subHooks = (other: () => HTMLElement) => ({
    begin() {
      back.disabled = true;
      panelControls.hidden = exports.hidden = trim.hidden = other().hidden = true;
      message.textContent = '';
    },
    preview(draft: Cabinet | null, target?: Face) {
      if (draft) draw(draft, target);
      else {
        preview.replaceChildren();
        checks.replaceChildren();
      }
    },
    finish(next: Cabinet | null, notice: string, target?: Face) {
      if (next) applyCabinet(next);
      if (target) face = panel.value = target;
      render();
      message.textContent = notice;
    },
  });
  const framing = structuralEditor(
    unit,
    subHooks(() => corners.section),
  );
  const corners = cornerEditor(
    unit,
    subHooks(() => framing.section),
  );
  panelControls.append(
    fieldGrid(labeledField('Panel', panel), labeledField('Stock (' + unit + ')', thickness)),
    setStock,
    origin,
    ops,
    add,
    bodyForm,
  );
  left.append(panelControls, corners.section, framing.section, message);
  right.append(preview, checks, exports, trim);
  body.append(
    node(
      'p',
      'caption',
      c.label +
        ' · ' +
        unit +
        ' · Changes apply to this cabinet. Undo here steps back through edits made since opening this dialog.',
    ),
    grid,
    node('p', 'limits', limits),
  );
  // Compare entries, not document identity. Reapplying the same measurement
  // changes the draft object but must never undo a prior studio edit.
  const initial = history.entries[history.index];
  const canStep = () => history.canUndo && history.entries[history.index] !== initial;
  let originalStock = '';
  const back = button('undo', 'Undo joinery edit', () => {
    if (busy || !canStep() || !bodyForm.hidden || panelControls.hidden) return;
    if (thickness.validity.badInput || thickness.value !== originalStock) {
      message.textContent = 'Set the edited stock or restore its previous value before undoing.';
      thickness.focus();
      return;
    }
    const previous = history.index;
    jump(previous - 1);
    const next = history.entries[history.index];
    if (!next || previous === history.index) return;
    current = next.doc;
    render();
    message.textContent = 'Last joinery edit undone.';
  });
  body.prepend(bar(back));
  dialog.append(title, body);
  let editing = -1;
  let read = () => template(face, 'dado');
  let busy = false;
  const state = (): Construction => current.construction ?? { stock: {}, operations: [] };
  function adopt(next: Construction) {
    const updated = { ...current };
    if (
      next.operations.length ||
      Object.keys(next.stock).length ||
      Object.keys(next.returnStock ?? {}).length
    )
      updated.construction = validateConstruction(next);
    else delete updated.construction;
    applyCabinet(updated);
  }
  function applyCabinet(updated: Cabinet) {
    updated.schemaVersion = cabinetVersion(updated);
    cabinetStructure(updated);
    commit(updated);
    current = updated;
  }
  function changeStock() {
    try {
      const value = readDecimal(thickness, state().stock[face] ?? null);
      if (
        value === undefined ||
        (value !== null && (value < 0.00001 || value > 1000)) ||
        !thickness.validity.valid
      )
        throw Error('Check the measured stock thickness.');
      const stock = { ...state().stock };
      if (value === null) delete stock[face];
      else stock[face] = value;
      adopt({ ...state(), stock });
      render();
      message.textContent = 'Stock updated.';
    } catch (e) {
      message.textContent = errorMessage(e);
    }
  }
  function candidate(op?: Operation) {
    const operations = state().operations.slice();
    if (editing < 0 && op) operations.push(op);
    else if (op) operations.splice(editing, 1, op);
    else operations.splice(editing, 1);
    return { ...state(), operations };
  }
  function save(op?: Operation) {
    try {
      adopt(candidate(op));
      render();
      message.textContent = op ? 'Operation saved.' : 'Operation removed.';
    } catch (e) {
      message.textContent = errorMessage(e);
    }
  }
  function start(index: number) {
    editing = index;
    const op = state().operations[index] ?? template(face, 'dado');
    panel.disabled = thickness.disabled = add.disabled = true;
    setStock.hidden = ops.hidden = add.hidden = exports.hidden = true;
    framing.section.hidden = corners.section.hidden = true;
    back.disabled = true;
    bodyForm.hidden = false;
    kind.value = op.kind;
    name.value = op.label;
    apply.textContent = index < 0 ? 'Add to panel' : 'Update operation';
    remove.hidden = index < 0;
    message.textContent = 'Preview only until applied.';
    setup(op);
    kind.focus();
  }
  function setup(value: Operation) {
    const op = { ...value };
    direction.replaceChildren();
    for (const k of directionsFor(op.kind)) direction.add(new Option(directions[k], k));
    direction.value = op.direction;
    const inputs: HTMLElement[] = [],
      getters: (() => void)[] = [];
    function amount(
      key: Exclude<keyof Operation, 'panel' | 'label' | 'kind' | 'direction' | 'attachment'>,
      title: string,
    ) {
      const input = decimalInput(node('input', key));
      const count = key === 'count',
        n = op[key];
      const value = count ? String(n) : shown(n);
      input.value = value;
      input.required = true;
      input.min = count ? '1' : key === 'x' || key === 'y' ? '0' : '0.00001';
      if (count) {
        input.step = '1';
        input.max = '32';
      }
      inputs.push(labeledField(title, input));
      getters.push(() => {
        const v = readDecimal(input, n, value, count ? 1 : unit === 'mm' ? 25.4 : 1);
        if (v === undefined || v === null || !input.validity.valid)
          throw Error('Check ' + title + '.');
        op[key] = v;
      });
    }
    const row = op.kind === 'screw';
    if (op.kind !== 'rabbet') {
      amount('x', row ? 'First center X' : 'Corner X');
      amount('y', row ? 'First center Y' : 'Corner Y');
    }
    if (!row) {
      amount('length', 'Length');
      amount('width', 'Width');
    }
    amount('depth', op.kind === 'cleat' ? 'Projection' : op.count ? 'Pilot depth' : 'Depth');
    if (op.count) {
      amount('count', 'Screws');
      amount('pitch', 'Center spacing');
      amount('diameter', 'Pilot diameter');
    }
    const hint =
      op.kind === 'dado'
        ? 'A dado is a flat-bottomed slot across the grain. A shelf or divider can sit in it. Measure from the lower left of the slot.'
        : op.kind === 'rabbet'
          ? 'Starts at the low end of the selected bounding edge. Check the actual profile.'
          : row
            ? 'Start at the first center and advance along the selected axis.'
            : op.kind === 'bracket'
              ? 'Locate the lower left of the footprint. Pilots are centered in one row.'
              : 'Measure from the lower left of the operation. Length follows the selected axis.';
    fields.replaceChildren(node('p', 'hint', hint), fieldGrid(...inputs));
    const fix = op.kind === 'cleat' ? attachmentFields('cut-cleat-', op.attachment) : null;
    if (fix) fields.append(fix.grid);
    delete op.attachment;
    read = () => {
      const axis = directionsFor(op.kind).find((v) => v === direction.value);
      if (!axis || !name.value.trim()) throw Error('Give the operation a name and direction.');
      for (const get of getters) get();
      return { ...op, label: name.value.trim(), direction: axis, ...fix?.read() };
    };
    update();
  }
  function update() {
    try {
      const construction = validateConstruction(candidate(read()));
      draw({ ...current, construction });
      message.textContent = 'Preview only until applied.';
    } catch (e) {
      message.textContent = errorMessage(e);
      preview.replaceChildren();
      checks.replaceChildren();
    }
  }
  function draw(doc: Cabinet, target = face) {
    const p = inspectPanel(doc, target),
      issues = holds(p);
    origin.textContent = p.origin;
    preview.replaceChildren(
      node('h2', 'dimensions', p.label + ' · ' + m(p.w || null) + ' × ' + m(p.h || null)),
    );
    const svg = drawing(p);
    if (svg) {
      const figure = node('figure');
      figure.className = 'drawing-preview';
      figure.append(
        node('figcaption', '', 'Print preview'),
        new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement,
      );
      preview.append(figure);
    }
    checks.replaceChildren(
      node(
        'p',
        'status',
        p.ready
          ? 'Review positions and depths before cutting.'
          : 'DXF withheld · ' + issues.join(' '),
      ),
    );
    const rows = detailRows(p, unit);
    if (rows.length) {
      const list = node('details', 'positions');
      list.append(node('summary', '', 'Positions and depths (' + rows.length + ')'));
      for (const row of rows) list.append(node('p', '', row.join(' · ')));
      checks.append(list);
    }
    saveCad.disabled = !p.ready;
  }
  function render() {
    back.disabled = !canStep();
    panelControls.hidden = trim.hidden = false;
    corners.render(current, face);
    framing.render(current, face);
    bodyForm.hidden = true;
    ops.hidden = exports.hidden = add.hidden = false;
    ops.inert = savePlan.disabled = false;
    const row = stockSchedule(current).find((r) => r.key === face);
    const lid = row?.outline === 'top';
    stockSave.disabled = lid;
    setStock.hidden = thickness.disabled = side(face) || lid;
    panel.disabled = add.disabled = false;
    const stock = row?.thickness;
    originalStock = thickness.value = stock ? shown(stock) : '';
    thickness.placeholder = 'Unknown';
    message.textContent = '';
    if (lid) message.textContent = 'Edit the top thickness in Geometry Studio → Top.';
    ops.replaceChildren();
    for (const [i, op] of state().operations.entries())
      if (op.panel === face) {
        const b = button('edit-' + i, 'Edit ' + op.label, () => start(i));
        b.style.overflowWrap = 'anywhere';
        b.style.maxWidth = '100%';
        ops.append(
          bar(
            b,
            node(
              'span',
              '',
              types[op.kind] +
                ' · ' +
                directions[op.direction] +
                (op.attachment ? ' · ' + attachmentText(op.attachment) : ''),
            ),
          ),
        );
      }
    const edges = edgeSummary(current, unit);
    trim.replaceChildren(node('summary', '', 'Edge treatment · ' + edges.rows.length + ' runs'));
    for (const row of [...edges.totals, ...edges.rows]) trim.append(node('p', '', row.join(' · ')));
    if (!edges.rows.length) trim.append(node('p', '', 'Add a run in Parts → Edge trim.'));
    draw(current);
  }
  function output(cad: boolean) {
    if (busy) return;
    busy = true;
    setDialogBusy(dialog, true);
    grid.inert = true;
    const source = current,
      key = face;
    void (async () => {
      if (cad)
        download(
          await packagePanel(source, key, unit),
          'application/zip',
          key + '-panel-' + unit + '.zip',
        );
      else {
        const { doc, digest } = await cabinetSnapshot(source);
        download(schedule(doc, unit, digest), 'text/html', 'cabinet-cuts.html');
      }
    })()
      .catch((e: unknown) => {
        message.textContent = errorMessage(e);
      })
      .finally(() => {
        grid.inert = false;
        busy = false;
        setDialogBusy(dialog, false);
        (cad ? saveCad : savePlan).focus();
      });
  }
  panel.onchange = () => {
    if (isFace(panel.value)) face = panel.value;
    render();
  };
  thickness.oninput = () => {
    panel.disabled = add.disabled = savePlan.disabled = saveCad.disabled = true;
    ops.inert = framing.section.inert = corners.section.inert = true;
    checks.replaceChildren();
    message.textContent = 'Set stock to apply the new thickness.';
  };
  kind.onchange = () => {
    if (!isKind(kind.value)) return;
    if (Object.values(types).includes(name.value)) name.value = types[kind.value];
    setup(template(face, kind.value));
  };
  bodyForm.oninput = () => update();
  bodyForm.onsubmit = (e) => {
    e.preventDefault();
    try {
      save(read());
      if (bodyForm.hidden) add.focus();
    } catch (err) {
      message.textContent = errorMessage(err);
    }
  };
  dialog.oncancel = (e) => {
    if (busy || corners.cancelDraft() || framing.cancelDraft()) e.preventDefault();
    else if (!bodyForm.hidden) {
      e.preventDefault();
      cancel.click();
    }
  };
  dialog.onclose = () => {
    dialog.remove();
    trigger.focus();
  };
  $('workspace').append(dialog);
  render();
  showDialog(dialog);
}
