import { decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import type { Unit } from './plan-document.mjs';
import { attachmentMethods, validateAttachment, type Attachment } from './woodworking-model.mjs';

export function wideField(title: string, control: HTMLInputElement | HTMLSelectElement) {
  const field = labeledField(title, control);
  field.className = 'wide';
  control.style.minWidth = '0';
  return field;
}

export function measurementFields(grid: HTMLElement, unit: Unit, prefix: string) {
  const scale = unit === 'mm' ? 25.4 : 1;
  return (key: string, label: string, current?: number, positive = false) => {
    const input = decimalInput();
    input.id = prefix + key;
    input.required = true;
    input.min = String((positive ? 0.00001 : 0) * scale);
    input.max = String(1000 * scale);
    let displayed = '';
    let fixed = current !== undefined;
    function show(value?: number) {
      current = value;
      displayed = value === undefined ? '' : String(Number((value * scale).toPrecision(12)));
      input.value = displayed;
    }
    show(current);
    input.oninput = () => {
      fixed = true;
    };
    grid.append(labeledField(label, input));
    function read() {
      const value = readDecimal(input, current ?? null, displayed, scale);
      if (value === undefined || value === null || !input.validity.valid)
        throw Error('Check the “' + label + '” measurement.');
      return value;
    }
    read.suggest = (value: number) => {
      if (!fixed) show(value);
    };
    return read;
  };
}

// A shop choice documents one piece. It never creates pilot or through holes.
export function attachmentFields(prefix: string, current?: Attachment) {
  const method = document.createElement('select'),
    quantity = decimalInput(),
    note = document.createElement('input');
  method.id = prefix + 'method';
  method.add(new Option('Decide later', ''));
  for (const [key, title] of Object.entries(attachmentMethods)) method.add(new Option(title, key));
  method.value = current?.method ?? '';
  quantity.id = prefix + 'quantity';
  quantity.min = quantity.step = '1';
  quantity.max = '999';
  quantity.inputMode = 'numeric';
  quantity.value = current?.quantity ? String(current.quantity) : '';
  note.id = prefix + 'note';
  note.maxLength = 160;
  note.value = current?.note ?? '';
  const countField = wideField('Quantity per piece', quantity);
  const noteField = wideField('Shop note (optional)', note);
  const grid = fieldGrid(wideField('Attachment', method), countField, noteField);
  const hint = document.createElement('p');
  hint.className = 'wide';
  hint.textContent = 'Record hardware per piece. Mark and verify any holes separately.';
  function sync() {
    const counted = !!method.value && method.value !== 'glue' && method.value !== 'joinery';
    quantity.required = counted;
    quantity.disabled = !counted;
    note.disabled = !method.value;
    countField.style.display = counted ? '' : 'none';
    noteField.style.display = method.value ? '' : 'none';
    hint.hidden = !counted;
  }
  grid.append(hint);
  method.oninput = method.onchange = sync;
  sync();
  return {
    grid,
    read(): { attachment?: Attachment } {
      if (!method.value) return {};
      if (!quantity.disabled && !quantity.validity.valid)
        throw Error('Enter a whole number of fasteners or brackets per piece from 1 to 999.');
      return {
        attachment: validateAttachment({
          method: method.value,
          quantity: quantity.disabled ? 0 : quantity.valueAsNumber,
          note: note.value.trim(),
        }),
      };
    },
  };
}
