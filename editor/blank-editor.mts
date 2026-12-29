import { $, showDialog, errorMessage } from './dom.mjs';
import { labeledField, fieldGrid } from './desktop-dom.mjs';
import { download } from './downloads.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { cabinetSnapshot, stockSchedule } from './sheet-plan.mjs';
import type { Unit } from './plan-document.mjs';
import { alternate, secondSheet } from './blank-sizes.mjs';
import { stockOptions } from './ready-options.mjs';
import {
  layOutBlanks,
  layoutSummary,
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
  const { savedWorkshop, initialWorkshop } = await import('./ready-storage.mjs');
  let warning = '';
  const saved = await savedWorkshop(doc).catch(() => {
    warning = 'Cannot read the saved workshop. Check Workshop Ready before ordering. ';
    return null;
  });
  const source = saved ?? (doc.review?.source ? await initialWorkshop(doc) : null);
  if (document.getElementById('blank-editor') || !trigger.isConnected) return;
  const rows = source?.rows ?? stockSchedule(doc);
  const stock = source?.workshop.stock ?? {
    width: 48,
    length: 96,
    edge: 0.25,
    kerf: 0.125,
    cross: null,
    rotate: false,
  };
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
  status.tabIndex = -1;
  const scale = unit === 'mm' ? 25.4 : 1;
  const originals = new Map<HTMLInputElement, number>();
  function set(field: HTMLInputElement, inches: number) {
    originals.set(field, inches);
    field.defaultValue = field.value = String(Number((inches * scale).toPrecision(12)));
  }
  function input(key: string, value: number | null) {
    const field = document.createElement('input');
    field.id = 'blank-' + key;
    field.type = 'number';
    field.step = 'any';
    field.min = '0';
    field.max = String(scale * 1000);
    field.inputMode = 'decimal';
    field.required = key !== 'cross';
    if (value !== null) set(field, value);
    return field;
  }
  const width = input('width', stock.width),
    length = input('length', stock.length),
    edge = input('edge', stock.edge),
    kerf = input('kerf', stock.kerf),
    cross = input('cross', stock.cross);
  const extra = secondSheet('blank-alternate', stock, unit);
  const rotate = document.createElement('input'),
    label = document.createElement('label');
  rotate.type = 'checkbox';
  rotate.checked = stock.rotate;
  rotate.id = 'blank-rotate';
  label.style.cssText = 'display:flex;align-items:center;gap:0.5rem;min-height:44px';
  label.append(rotate, 'Allow 90° turns unless the part locks grain');
  const note = document.createElement('p'),
    tips = document.createElement('p');
  const origin =
    warning +
    (source
      ? (saved ? 'Saved Workshop revision ' : 'Workshop defaults · ') + source.revision.slice(0, 12)
      : 'Shell study');
  note.textContent =
    origin +
    '. Dimensions in ' +
    unit +
    '. Cross-panel thickness fills gaps only. Changes here are temporary. Save stock settings in Workshop Ready.';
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
      labeledField('Optional second sheet size', extra),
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
      const original = originals.get(field);
      return original !== undefined && field.defaultValue === field.value
        ? original
        : field.valueAsNumber / scale;
    }
    try {
      const settings = {
        width: read(width),
        length: read(length),
        kerf: read(kerf),
        edge: read(edge),
        cross: !cross.value && !cross.validity.badInput ? null : read(cross),
        rotate: rotate.checked,
        ...(extra.value ? { alternate: alternate(extra.value) } : {}),
      };
      const changed = (
        ['width', 'length', 'edge', 'kerf', 'cross', 'rotate', 'alternate'] as const
      ).some((k) => stock[k] !== settings[k]);
      const layout = source && !changed ? source.layout : layOutBlanks(rows, settings);
      const provenance = (changed ? 'Temporary preview · ' : '') + origin;
      status.textContent =
        (changed ? 'Temporary preview · ' : '') + layoutSummary(layout) + '. ' + comparison(layout);
      results.append(
        stockOptions(layout, unit, (next) => {
          set(width, next.width);
          set(length, next.length);
          rotate.checked = next.rotate;
          update();
          status.focus();
        }),
      );
      for (const [title, items] of [
        ['Excluded blanks', layout.excluded],
        ['Accounted for separately', layout.resolved],
      ] as const) {
        if (!items.length) continue;
        const heading = document.createElement('h2');
        heading.textContent = title;
        const list = document.createElement('ul');
        for (const row of items) {
          const item = document.createElement('li');
          item.textContent = row.name + ' · ' + row.reason;
          list.append(item);
        }
        results.append(heading, list);
      }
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
      print.onclick = () =>
        download(
          layoutPage(layout, unit, doc.label, digest, provenance),
          'text/html',
          'sheet-layout.html',
        );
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
      if (document.activeElement === document.body) trigger.focus();
    },
    { once: true },
  );
  $('workspace').append(d);
  update();
  showDialog(d);
}
