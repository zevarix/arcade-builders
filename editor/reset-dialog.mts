import { starterFightStick } from '../model.mjs';
import type { Design } from '../model.mjs';
import { showConfirmation } from './confirmation.mjs';
import { $, shown, units } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  apply: (next: Design, blank: boolean) => void;
}
export function openResetDialog({ getDesign, apply }: Actions): void {
  if (document.getElementById('reset-dialog')) return;
  const source = getDesign();
  const dialog = document.createElement('dialog');
  dialog.id = 'reset-dialog';
  dialog.setAttribute('aria-labelledby', 'reset-title');
  const heading = document.createElement('div');
  heading.className = 'layout-dialog-heading';
  const title = document.createElement('h1');
  title.id = 'reset-title';
  title.textContent = 'Reset workspace';
  const context = document.createElement('p');
  context.className = 'group-hint';
  context.textContent =
    (source.title ?? 'Untitled layout') +
    ' · ' +
    source.parts.length +
    ' controls · ' +
    shown(source.panel.width) +
    ' × ' +
    shown(source.panel.depth) +
    ' ' +
    units();
  heading.append(title, context);
  const note = document.createElement('p');
  note.className = 'group-hint';
  note.textContent =
    'This replaces the active design and its autosave. Undo restores it during this session only. For a backup that includes local images, cancel and choose Export → Project archive. Stored image assets are not deleted.';
  const label = document.createElement('label'),
    choice = document.createElement('select');
  label.className = 'layout-field';
  choice.id = 'reset-kind';
  choice.add(new Option('Choose a starting point', ''));
  choice.add(new Option('Restore default example', 'default'));
  choice.add(new Option('Start with blank panel', 'blank'));
  label.append('Starting point', choice);
  const scope = document.createElement('p');
  scope.className = 'layout-feedback';
  scope.setAttribute('role', 'status');
  const prompt = 'Choose an option to review its scope. Nothing has changed.';
  scope.textContent = prompt;
  dialog.append(heading, note, label, scope);
  $('workspace').append(dialog);
  const confirm = showConfirmation(dialog, {
    confirmId: 'reset-apply',
    label: 'Restore default layout',
    fallback: () => document.getElementById('menu-File') ?? $('reset'),
    validate() {
      if (getDesign() === source) return true;
      scope.textContent = 'The design changed. Close and reopen Reset.';
      scope.classList.add('problem');
      confirm.disabled = true;
      return false;
    },
    apply() {
      const blank = choice.value === 'blank';
      const next: Design = blank
        ? { version: 1, panel: { ...source.panel }, parts: [], groups: [] }
        : starterFightStick();
      apply(next, blank);
    },
  });
  function refresh(): void {
    confirm.disabled = choice.value === '';
    confirm.textContent = choice.value === 'blank' ? 'Start blank panel' : 'Restore default layout';
    scope.textContent =
      choice.value === 'blank'
        ? 'Keep current panel dimensions and wood/trim colors. Clear title, controls, groups, pockets and artwork.'
        : choice.value === 'default'
          ? 'Restore the 18 × 12-inch fight stick with nine controls and diagonal bands. This replaces the current title, groups, pockets and artwork.'
          : prompt;
  }
  choice.addEventListener('change', refresh);
  refresh();
}
