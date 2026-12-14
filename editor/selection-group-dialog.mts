import { groupForPart } from '../model.mjs';
import { groupSelection } from '../edit-model.mjs';
import type { Design } from '../model.mjs';
import { $, errorMessage } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  ids: readonly string[];
  apply: (next: Design, target: string) => void;
}
export function openSelectionGroupDialog({ getDesign, ids, apply }: Actions): void {
  if (document.getElementById('selection-group-dialog')) return;
  const source = getDesign(),
    newId = crypto.randomUUID();
  const dialog = document.createElement('dialog');
  dialog.id = 'selection-group-dialog';
  dialog.setAttribute('aria-labelledby', 'selection-group-title');
  const title = document.createElement('h1');
  title.id = 'selection-group-title';
  title.textContent = 'Group selected controls';
  const intro = document.createElement('p');
  intro.textContent = ids.length + ' selected. Grouping does not move controls or change artwork.';
  const target = document.createElement('select'),
    targetLabel = document.createElement('label');
  target.id = 'selection-group-target';
  target.add(new Option('Create named group', newId));
  for (const g of source.groups) target.add(new Option(g.label, g.id));
  if (source.groups.length >= 100) {
    const option = target.options[0];
    if (option) option.disabled = true;
    target.selectedIndex = 1;
  }
  targetLabel.className = 'layout-field';
  targetLabel.append('Destination group', target);
  const name = document.createElement('input'),
    nameLabel = document.createElement('label');
  name.id = 'selection-group-name';
  name.maxLength = 60;
  let n = 1;
  while (source.groups.some((g) => g.label === 'Group ' + n)) n++;
  name.value = 'Group ' + n;
  nameLabel.className = 'layout-field';
  nameLabel.append('New group name', name);
  const list = document.createElement('ul'),
    confirm = document.createElement('input'),
    confirmation = document.createElement('label');
  confirm.type = 'checkbox';
  confirm.id = 'selection-transfer';
  confirmation.className = 'check';
  confirmation.style.cssText = 'display:flex;align-items:center;gap:8px';
  confirm.style.flexShrink = '0';
  confirmation.append(
    confirm,
    ' Transfer controls from their current groups. Keep those groups and any owned pockets.',
  );
  const feedback = document.createElement('p');
  feedback.className = 'layout-feedback';
  feedback.setAttribute('role', 'status');
  const actions = document.createElement('div');
  actions.className = 'actions layout-dialog-actions';
  const cancel = document.createElement('button'),
    submit = document.createElement('button');
  cancel.type = submit.type = 'button';
  cancel.textContent = 'Cancel';
  submit.id = 'selection-group-apply';
  submit.textContent = 'Apply group';
  submit.className = 'primary';
  let candidate: Design | undefined;
  function refresh(): void {
    candidate = undefined;
    submit.disabled = true;
    list.replaceChildren();
    nameLabel.hidden = target.value !== newId;
    const transfers = ids.some((id) => {
      const g = groupForPart(source, id);
      return g && g.id !== target.value;
    });
    confirmation.hidden = !transfers;
    for (const p of source.parts.filter((p) => ids.includes(p.id))) {
      const g = groupForPart(source, p.id),
        li = document.createElement('li');
      li.textContent =
        p.label +
        (g
          ? ' · ' +
            g.label +
            (source.pockets?.some((p) => p.groupId === g.id)
              ? ' (owned pocket stays with group)'
              : '')
          : ' · ungrouped');
      list.append(li);
    }
    try {
      const next = groupSelection(source, ids, target.value, name.value, confirm.checked);
      if (JSON.stringify(next) === JSON.stringify(source)) {
        feedback.textContent = 'No membership changes.';
        return;
      }
      candidate = next;
      submit.disabled = false;
      feedback.textContent = 'Review the selected controls, then apply. Undo is available.';
    } catch (error) {
      feedback.textContent = errorMessage(error);
    }
  }
  target.addEventListener('change', () => {
    confirm.checked = false;
    refresh();
  });
  name.addEventListener('input', refresh);
  confirm.addEventListener('change', refresh);
  cancel.addEventListener('click', () => dialog.close());
  submit.addEventListener('click', () => {
    if (!candidate || submit.disabled) return;
    if (getDesign() !== source) {
      feedback.textContent = 'Design changed. Close and reopen.';
      submit.disabled = true;
      return;
    }
    const next = candidate,
      id = target.value;
    dialog.close();
    apply(next, id);
  });
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      if (!$('group-selection').hidden) $('group-selection').focus();
      else $('multi-select').focus();
    },
    { once: true },
  );
  actions.append(cancel, submit);
  dialog.append(title, intro, targetLabel, nameLabel, list, confirmation, feedback, actions);
  $('workspace').append(dialog);
  refresh();
  dialog.showModal();
  cancel.focus();
}
