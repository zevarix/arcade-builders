import { showDialog, $ } from './dom.mjs';
import { shortcut, type Shortcut } from './keycaps.mjs';

export function openShortcutHelp(): void {
  if (document.getElementById('shortcuts-dialog')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'shortcuts-dialog';
  dialog.setAttribute('aria-labelledby', 'shortcuts-title');
  const title = document.createElement('h1');
  title.id = 'shortcuts-title';
  title.textContent = 'Keyboard shortcuts';
  const intro = document.createElement('p');
  intro.textContent =
    'Focus a control to move, edit, duplicate or remove it. Undo and redo work outside forms and dialogs.';
  const list = document.createElement('dl');
  function row(action: string, key: Shortcut | 'wheel', alternative?: Shortcut) {
    const pair = document.createElement('div');
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = action;
    description.append(key === 'wheel' ? 'Scroll wheel' : shortcut(key));
    if (alternative) {
      const other = document.createElement('span');
      other.append('or ', shortcut(alternative));
      description.append(other);
    }
    pair.append(term, description);
    list.append(pair);
  }
  row('Save design JSON', 'save');
  row('Select tool', 'select');
  row('Measure tool', 'measure');
  row('Zoom around the pointer', 'wheel');
  row('Undo', 'undo');
  row('Redo', 'redo', 'redoY');
  row('Nudge selection', 'nudge');
  row('Nudge four steps', 'larger');
  row('Select focused control', 'choose');
  row('Add to or remove from selection', 'shiftClick', 'toggle');
  row('Exit selection, measure or pan', 'escape');
  row('Edit focused control', 'edit');
  row('Duplicate a single control', 'duplicate');
  row('Remove a single control', 'remove');

  const viewHeading = document.createElement('h2');
  viewHeading.id = 'shortcuts-3d-title';
  viewHeading.textContent = '3D view (with the model focused)';
  const viewList = document.createElement('ul');
  viewList.className = 'shortcut-list';
  viewList.setAttribute('aria-labelledby', 'shortcuts-3d-title');
  function viewRow(action: string, keys: string | HTMLElement) {
    const item = document.createElement('li');
    const term = document.createElement('span');
    const description = document.createElement('span');
    description.className = 'shortcut-keys';
    term.textContent = action;
    description.append(keys);
    item.append(term, description);
    viewList.append(item);
  }
  const plusMinus = document.createElement('span');
  plusMinus.className = 'key-combo';
  const plus = document.createElement('kbd');
  plus.textContent = '+';
  const minus = document.createElement('kbd');
  minus.textContent = '−';
  plusMinus.append(plus, ' / ', minus);
  const home = document.createElement('kbd');
  home.textContent = 'Home';
  viewRow('Rotate camera (Navigate)', shortcut('nudge'));
  viewRow('Pan camera (Navigate)', shortcut('larger'));
  viewRow('Move selection (Move)', shortcut('nudge'));
  viewRow('Move four steps (Move)', shortcut('larger'));
  viewRow('Zoom in or out', plusMinus);
  viewRow('Reset 3D view', home);
  viewRow('Cancel active drag', shortcut('escape'));

  const guide = document.createElement('div');
  guide.className = 'shortcut-actions';
  const link = document.createElement('a');
  link.href = './docs/studio/components/#keyboard-shortcuts';
  link.textContent = 'Keyboard editing guide';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', () => dialog.close());
  const opener = document.activeElement;
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      if (opener instanceof HTMLElement && opener.closest('#menus')) opener.focus();
      else document.getElementById('d-help')?.focus();
    },
    { once: true },
  );
  guide.append(link, close);
  dialog.append(title, intro, list, viewHeading, viewList, guide);
  $('workspace').append(dialog);
  showDialog(dialog);
}
