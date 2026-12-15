import { $ } from './dom.mjs';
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
  const desktop = document.documentElement.classList.contains('desktop');
  if (desktop) {
    row('Save design JSON', 'save');
    row('Select tool', 'select');
    row('Measure tool', 'measure');
    row('Zoom around the pointer', 'wheel');
  }
  row('Undo', 'undo');
  row('Redo', 'redo', 'redoY');
  row('Nudge selection', 'nudge');
  row('Nudge four steps', 'larger');
  row('Select focused control', 'choose');
  row('Add to or remove from selection', 'shiftClick', 'toggle');
  row(desktop ? 'Exit selection, measure or pan' : 'Exit multi-selection', 'escape');
  row('Edit focused control', 'edit');
  row('Duplicate a single control', 'duplicate');
  row('Remove a single control', 'remove');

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
      if (desktop && opener instanceof HTMLElement && opener.closest('#menus')) opener.focus();
      else if (desktop) document.getElementById('d-help')?.focus();
      else $('keyboard-shortcuts').focus();
    },
    { once: true },
  );
  guide.append(link, close);
  dialog.append(title, intro, list, guide);
  $('workspace').append(dialog);
  dialog.showModal();
  close.focus({ preventScroll: true });
}
