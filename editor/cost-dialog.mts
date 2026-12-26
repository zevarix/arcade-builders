import { $, errorMessage, showDialog } from './dom.mjs';
import { decimalInput } from './desktop-dom.mjs';
import { node } from './art-layers.mjs';

export function input(id: string, value: string, type = 'text') {
  const el = node('input');
  el.id = 'cost-' + id;
  el.type = type;
  el.value = value;
  el.maxLength = 2048;
  return el;
}
export function amount(id: string, value: number | null, optional = false) {
  const el = decimalInput();
  el.id = 'cost-' + id;
  el.min = '0';
  el.required = !optional;
  el.value = value === null ? '' : String(value);
  if (optional) el.placeholder = 'Unknown';
  return el;
}
export const maybe = (field: HTMLInputElement) => (field.value === '' ? null : field.valueAsNumber);

export function editor(title: string) {
  const d = node('dialog');
  d.id = 'cost-dialog';
  const heading = node('h1', title);
  heading.id = 'cost-heading';
  d.setAttribute('aria-labelledby', heading.id);
  const form = node('form');
  const error = node('p', '', 'cost-error');
  error.role = 'alert';
  const actions = node('div', '', 'actions');
  const cancel = node('button', 'Cancel'),
    apply = node('button', 'Apply', 'primary');
  cancel.type = 'button';
  cancel.id = 'cost-cancel';
  cancel.onclick = () => d.close();
  apply.type = 'submit';
  apply.id = 'cost-apply';
  apply.setAttribute('form', 'cost-form');
  form.id = 'cost-form';
  actions.append(cancel, apply);
  const body = node('div', '', 'dialog-body');
  body.append(form);
  d.append(heading, body, error, actions);
  d.onclose = () => d.remove();
  function present(first: HTMLInputElement | HTMLSelectElement, save: () => void) {
    form.onsubmit = (e) => {
      e.preventDefault();
      try {
        save();
        d.close();
      } catch (e) {
        error.textContent = errorMessage(e);
      }
    };
    $('workspace').append(d);
    showDialog(d);
    first.focus();
    if (first instanceof HTMLInputElement) first.select();
  }
  return { form, present, apply };
}
