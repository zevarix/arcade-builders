import { $, showDialog, errorMessage } from './dom.mjs';
import { labeledField, fieldGrid } from './desktop-dom.mjs';
import { download } from './downloads.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { cabinetSnapshot, stockSchedule } from './sheet-plan.mjs';
import type { Unit } from './plan-document.mjs';
import {
  layOutBlanks,
  diagram,
  comparison,
  yieldNote,
  offcuts,
  parts,
  heading,
  caution,
  layoutPage,
} from './blank-layout.mjs';
export async function openBlanks(c: Cabinet, unit: Unit, trigger: HTMLButtonElement) {
  const { doc, digest } = await cabinetSnapshot(c);
  if (document.getElementById('blank-editor') || !trigger.isConnected) return;
  const rows = stockSchedule(doc);
  const d = document.createElement('dialog'),
    title = document.createElement('h1'),
    body = document.createElement('div'),
    status = document.createElement('p'),
    results = document.createElement('div'),
    print = document.createElement('button');
  d.id = 'blank-editor';
  title.id = 'blank-title';
  title.textContent = 'Sheet layout';
  d.setAttribute('aria-labelledby', title.id);
  d.style.width = 'min(94vw, 42rem)';
  body.className = 'dialog-body';
  body.style.overflowWrap = 'anywhere';
  status.setAttribute('role', 'status');
  const scale = unit === 'mm' ? 25.4 : 1;
  function input(key: string, value: number | null) {
    const field = document.createElement('input');
    field.id = 'blank-' + key;
    field.type = 'number';
    field.step = 'any';
    field.min = '0';
    field.max = String(scale * 1000);
    field.inputMode = 'decimal';
    field.required = value !== null;
    if (value !== null) field.value = String(Number((value * scale).toPrecision(12)));
    return field;
  }
  const width = input('width', 48),
    length = input('length', 96),
    edge = input('edge', 0.25),
    kerf = input('kerf', 0.125),
    cross = input('cross', null);
  const rotate = document.createElement('input'),
    label = document.createElement('label');
  rotate.type = 'checkbox';
  rotate.id = 'blank-rotate';
  label.style.cssText = 'display:flex;align-items:center;gap:0.5rem;min-height:44px';
  label.append(rotate, 'Allow 90° turns across the grain');
  const note = document.createElement('p'),
    tips = document.createElement('p');
  note.textContent =
    'Enter stock dimensions in ' +
    (unit === 'mm' ? 'millimetres' : 'inches') +
    '. Cross-panel thickness fills missing cross-panel stock only. Values from Joinery & cuts take priority. Settings last until you close this window.';
  tips.textContent = 'Read width × length, then distances from the left and top edges. ' + caution;
  print.textContent = 'Save printable layout';
  print.id = 'blank-print';
  print.type = 'button';
  print.className = 'primary';
  body.append(
    note,
    fieldGrid(
      labeledField('Sheet width', width),
      labeledField('Sheet length', length),
      labeledField('Margin per edge', edge),
      labeledField('Saw kerf', kerf),
      labeledField('Cross-panel thickness', cross),
    ),
    label,
    status,
    print,
    tips,
    results,
  );
  d.append(title, body);
  function update() {
    print.disabled = true;
    print.onclick = null;
    results.replaceChildren();
    function read(field: HTMLInputElement) {
      if (!field.validity.valid)
        throw Error(
          'Check the sheet measurements. Use positive sizes and nonnegative kerf and margins.',
        );
      return field.valueAsNumber / scale;
    }
    try {
      const layout = layOutBlanks(rows, {
        width: read(width),
        length: read(length),
        kerf: read(kerf),
        edge: read(edge),
        cross: !cross.value && !cross.validity.badInput ? null : read(cross),
        rotate: rotate.checked,
      });
      status.textContent =
        layout.sheets.length +
        (layout.sheets.length === 1 ? ' sheet · ' : ' sheets · ') +
        (rows.length - layout.excluded.length) +
        (rows.length - layout.excluded.length === 1 ? ' blank · ' : ' blanks · ') +
        layout.excluded.length +
        ' excluded. ' +
        comparison(layout);
      for (const [i, sheet] of layout.sheets.entries()) {
        const h = document.createElement('h2');
        h.textContent = heading(sheet, unit, i);
        const svg = new DOMParser().parseFromString(
          diagram(sheet, layout.stock, i + 1),
          'image/svg+xml',
        ).documentElement;
        svg.setAttribute('style', 'display:block;width:100%;height:16rem');
        const list = document.createElement('ul');
        for (const info of parts(sheet, unit)) {
          const item = document.createElement('li');
          item.textContent = info.join(' · ');
          list.append(item);
        }
        const yieldLine = document.createElement('p');
        yieldLine.textContent = yieldNote(sheet, layout.stock, unit);
        results.append(h, yieldLine, svg, list);
        if (sheet.free.length) {
          const details = document.createElement('details'),
            summary = document.createElement('summary'),
            remaining = document.createElement('ul');
          summary.textContent = 'Possible offcuts · ' + sheet.free.length;
          for (const info of offcuts(sheet, unit)) {
            const li = document.createElement('li');
            li.textContent = info.join(' · ');
            remaining.append(li);
          }
          details.append(summary, remaining);
          results.append(details);
        }
      }
      if (layout.excluded.length) {
        const h = document.createElement('h2');
        h.textContent = 'Excluded blanks';
        const list = document.createElement('ul');
        for (const row of layout.excluded) {
          const item = document.createElement('li');
          item.textContent = row.name + ' · ' + row.reason;
          list.append(item);
        }
        results.append(h, list);
      }
      print.onclick = () =>
        download(layoutPage(layout, unit, doc.label, digest), 'text/html', 'sheet-layout.html');
      print.disabled = false;
    } catch (err) {
      status.textContent = errorMessage(err);
    }
  }
  body.addEventListener('input', update);
  d.addEventListener(
    'close',
    () => {
      d.remove();
      trigger.focus();
    },
    { once: true },
  );
  $('workspace').append(d);
  update();
  showDialog(d);
}
