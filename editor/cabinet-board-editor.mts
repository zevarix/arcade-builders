import { $, units, showDialog, errorMessage } from './dom.mjs';
import { boardEditor, placementDistance } from './pcb-editor.mjs';
import { boardVolumes, type BoardPlacement } from './pcb-profile.mjs';
import { validateEquipment, type Equipment } from './equipment-model.mjs';
import { inspectEquipment } from './equipment-checks.mjs';
import type { Cabinet, Shell } from './cabinet-model.mjs';

// Keep changes in the dialog until the entire placement is valid. A change
// of revision replaces the envelope and connector measurements as one edit.
export function editCabinetBoard(
  shell: Shell,
  equipment: Equipment,
  selected: BoardPlacement | undefined,
  commit: (boards: BoardPlacement[], id: string) => void,
  cabinet?: Cabinet,
) {
  const unit = units();
  const id = selected?.id ?? crypto.randomUUID();
  const others = (equipment.boards ?? []).filter((b) => b.id !== id);
  const dialog = document.createElement('dialog'),
    title = document.createElement('h1'),
    feedback = document.createElement('p'),
    actions = document.createElement('div'),
    apply = document.createElement('button'),
    cancel = document.createElement('button');
  dialog.id = 'cab-board-dialog';
  dialog.setAttribute('aria-labelledby', 'cab-board-title');
  title.id = 'cab-board-title';
  title.textContent = selected ? 'Edit controller board' : 'Add controller board';
  feedback.setAttribute('role', 'status');
  feedback.className = 'group-hint';
  const editor = boardEditor(
    unit,
    (parent, key, text) => {
      const input = document.createElement('input'),
        label = document.createElement('label'),
        caption = document.createTextNode('');
      input.id = 'cab-' + key;
      label.append(caption, input);
      parent.append(label);
      return placementDistance(unit, input, caption, text);
    },
    preview,
    true,
  );
  function candidate() {
    const replacement = editor.read(id);
    const boards = selected
      ? equipment.boards?.map((b) => (b.id === id ? replacement : b))
      : [replacement, ...others];
    if (!boards) throw Error('Reopen the board to edit it.');
    validateEquipment({ ...equipment, boards });
    return { boards, replacement };
  }
  function preview() {
    try {
      const { boards, replacement } = candidate();
      const issues = inspectEquipment(
        shell,
        { ...equipment, boards },
        null,
        false,
        cabinet ? { ...cabinet, equipment: { ...equipment, boards } } : undefined,
      ).filter((r) => r.boards?.includes(id));
      const hits = issues.filter((r) => r.status.includes('conflict'));
      feedback.textContent =
        'Shell and devices · ' +
        hits.length +
        ' conflicts or possible conflicts · ' +
        boardVolumes(replacement).filter((v) => v.state === 'unknown').length +
        ' incomplete board volumes. ' +
        (hits[0]?.label ?? '') +
        ' Check Equipment → Review after placing.';
      apply.disabled = false;
    } catch (error) {
      feedback.textContent = errorMessage(error);
      apply.disabled = true;
    }
  }
  editor.show(selected, false);
  if (!selected) {
    let i = 1;
    while (others.some((b) => b.label === 'Board ' + i)) i++;
    editor.label.value = 'Board ' + i;
  }
  actions.className = 'actions layout-dialog-actions';
  apply.type = cancel.type = 'button';
  apply.className = 'primary';
  apply.textContent = selected ? 'Apply board changes' : 'Place board';
  cancel.textContent = 'Cancel';
  cancel.onclick = () => dialog.close();
  apply.onclick = () => {
    const { boards } = candidate();
    dialog.close();
    commit(boards, id);
  };
  actions.append(cancel, apply);
  dialog.onclose = () => dialog.remove();
  dialog.append(title, editor.root, feedback, actions);
  $('workspace').append(dialog);
  preview();
  showDialog(dialog);
}
