import { showDialog } from './dom.mjs';

interface Confirmation {
  confirmId: string;
  cancelId?: string;
  label: string;
  validate?: () => boolean;
  apply: () => void;
  returnTo?: Element | null;
  fallback: () => HTMLElement;
}

// Use the same one-shot action row for simple questions and dialogs with
// editable content. The owner controls validation, wording and history.
export function showConfirmation(dialog: HTMLDialogElement, options: Confirmation) {
  const trigger = options.returnTo ?? document.activeElement;
  const actions = document.createElement('div');
  actions.className = 'actions layout-dialog-actions';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  if (options.cancelId) cancel.id = options.cancelId;
  cancel.textContent = 'Cancel';
  cancel.autofocus = true;
  cancel.onclick = () => dialog.close();
  const confirm = document.createElement('button');
  confirm.type = 'button';
  confirm.id = options.confirmId;
  confirm.className = 'primary';
  confirm.textContent = options.label;
  confirm.onclick = () => {
    if (!dialog.open || confirm.disabled || options.validate?.() === false) return;
    dialog.close();
    options.apply();
  };
  actions.append(cancel, confirm);
  dialog.append(actions);
  dialog.onclose = () => {
    dialog.remove();
    // Native restoration may already have succeeded, or the action may
    // have moved focus. Only rescue it when the original control vanished.
    if (document.activeElement !== document.body) return;
    if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    if (document.activeElement === document.body) options.fallback().focus();
  };
  showDialog(dialog);
  return confirm;
}
