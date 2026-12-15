import { $ } from './dom.mjs';

export function openShortcutHelp(): void {
  if (document.getElementById('shortcuts-dialog')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'shortcuts-dialog';
  dialog.setAttribute('aria-labelledby', 'shortcuts-title');
  const title = document.createElement('h1');
  title.id = 'shortcuts-title';
  title.textContent = 'Keyboard shortcuts';
  const intro = document.createElement('p');
  intro.className = 'group-hint';
  intro.textContent =
    'History shortcuts work in the studio outside form fields and dialogs. Focus a drawing component for movement, duplication, editing and removal.';
  const list = document.createElement('dl');
  for (const [key, action] of [
    ...(document.documentElement.classList.contains('desktop')
      ? ([
          ['V / M', 'Select or measure'],
          ['Scroll wheel', 'Zoom around the pointer'],
          ['Ctrl / Cmd + S', 'Save design JSON'],
        ] as const)
      : []),
    ['Ctrl / Cmd + Z', 'Undo'],
    ['Ctrl / Cmd + Shift + Z or Ctrl + Y', 'Redo'],
    [
      'Arrow keys / Shift + arrows',
      'Move focused control, group or temporary selection / larger step',
    ],
    ['Enter / Space', 'Select focused control'],
    ['Shift + click / Shift + Space', 'Toggle temporary selection membership'],
    ['Escape', 'Exit temporary multi-selection'],
    ['F2', 'Edit focused control'],
    ['D', 'Duplicate focused control in single-select mode'],
    ['Delete / Backspace', 'Remove focused control in single-select mode'],
  ] as const) {
    const term = document.createElement('dt'),
      description = document.createElement('dd');
    const keyboard = document.createElement('kbd');
    keyboard.textContent = key;
    term.append(keyboard);
    description.textContent = action;
    list.append(term, description);
  }
  const guide = document.createElement('p'),
    link = document.createElement('a');
  link.href = './docs/studio/components/#keyboard-shortcuts';
  link.textContent = 'Read the keyboard editing guide';
  link.style.color = 'var(--ink)';
  guide.append(link);
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      $('keyboard-shortcuts').focus();
    },
    { once: true },
  );
  dialog.append(title, intro, list, guide, close);
  $('workspace').append(dialog);
  dialog.showModal();
  close.focus();
}
