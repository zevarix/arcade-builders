import { TRANSFORM_OPERATIONS, transformSelection, transformBlockers } from './transform-model.mjs';
import { svgDocument } from '../svg-model.mjs';
import { clearanceReport } from '../hardware/planning-clearances.mjs';
import type { Design, DrawingMode } from '../model.mjs';
import { $, units, errorMessage, shown } from './dom.mjs';

interface Actions {
  source: Design;
  ids: readonly string[];
  isCurrent: () => boolean;
  commit: (next: Design, message?: string) => void;
}
export async function openTransformDialog({
  source,
  ids,
  isCurrent,
  commit,
}: Actions): Promise<void> {
  if (document.querySelector('dialog[open]')) return;
  const image = source.panelImage
    ? await (
        await import('./image-assets.mjs')
      )
        .resolveImage(source.panelImage)
        .catch(() => undefined)
    : undefined;
  if (!isCurrent() || document.querySelector('dialog[open]')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'transform-dialog';
  dialog.setAttribute('aria-labelledby', 'transform-title');
  const title = document.createElement('h1');
  title.id = 'transform-title';
  title.textContent = 'Transform selection';
  const context = document.createElement('p');
  context.className = 'group-hint';
  context.textContent =
    ids.length +
    ' selected controls: ' +
    source.parts
      .filter((p) => ids.includes(p.id))
      .map((p) => p.label)
      .join(', ') +
    '.';
  const note = document.createElement('p');
  note.className = 'group-hint';
  note.textContent =
    'Quarter-turn rotation and geometric mirror use the midpoint of selected control centers. Align and distribute use complete groups as rigid units. Measured offsets, slots, plates and owned pockets follow their controls; no scaling. Legends, input roles and artwork stay unchanged. Wiring and physical handedness are not modeled.';
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  const op = document.createElement('select'),
    opLabel = document.createElement('label');
  op.id = 'transform-operation';
  op.add(new Option('Current arrangement', ''));
  for (const [id, label] of TRANSFORM_OPERATIONS) op.add(new Option(label, id));
  op.style.minWidth = '0';
  op.style.width = '100%';
  opLabel.append('Operation', op);
  const view = document.createElement('select'),
    viewLabel = document.createElement('label');
  view.id = 'transform-view';
  for (const [id, label] of [
    ['layout', 'Appearance'],
    ['drill', 'Hole centers'],
    ['clearance', 'Underside clearance'],
  ] as const)
    view.add(new Option(label, id));
  view.style.minWidth = '0';
  view.style.width = '100%';
  viewLabel.append('Preview', view);
  fields.append(opLabel, viewLabel);
  const preview = document.createElement('div'),
    img = document.createElement('img');
  preview.className = 'layout-preview';
  img.id = 'transform-preview';
  img.alt = 'Measured transform preview';
  preview.append(img);
  const feedback = document.createElement('p'),
    details = document.createElement('ul'),
    warnings = document.createElement('p');
  feedback.id = 'transform-feedback';
  feedback.className = 'layout-feedback';
  feedback.setAttribute('role', 'status');
  warnings.className = 'group-hint';
  const actions = document.createElement('div');
  actions.className = 'actions layout-dialog-actions';
  const cancel = document.createElement('button'),
    apply = document.createElement('button');
  cancel.type = apply.type = 'button';
  cancel.textContent = 'Cancel';
  apply.textContent = 'Apply transform';
  apply.id = 'transform-apply';
  apply.className = 'primary';
  let url: string | undefined, candidate: Design | undefined;
  function release(): void {
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  }
  function render(): void {
    release();
    candidate = undefined;
    apply.disabled = true;
    details.replaceChildren();
    details.hidden = true;
    warnings.textContent = '';
    feedback.classList.remove('problem');
    try {
      const operation = TRANSFORM_OPERATIONS.find(([id]) => id === op.value)?.[0];
      const next = operation ? transformSelection(source, ids, operation) : source;
      const mode: DrawingMode =
        view.value === 'drill' || view.value === 'clearance' ? view.value : 'layout';
      url = URL.createObjectURL(
        new Blob([svgDocument(next, mode, [], image)], { type: 'image/svg+xml' }),
      );
      img.src = url;
      img.hidden = false;
      const blockers = operation ? transformBlockers(source, next) : [];
      const changed = JSON.stringify(next) !== JSON.stringify(source);
      const report = clearanceReport(next, units());
      const reviewWarnings = report.warnings.slice(0, 10);
      warnings.textContent =
        (report.summary ? report.summary + ' ' : '') +
        (source.panelImage && !image ? 'Local image missing; appearance preview omits it. ' : '') +
        'Physical fit is not qualified.';
      for (const p of next.parts.filter((p) => ids.includes(p.id))) {
        const li = document.createElement('li');
        li.textContent = p.label + ': X ' + shown(p.x) + ', Y ' + shown(p.y) + ' ' + units();
        details.append(li);
      }
      for (const warning of blockers.slice(0, 20)) {
        const li = document.createElement('li');
        li.textContent = warning;
        details.append(li);
      }
      for (const warning of reviewWarnings) {
        const li = document.createElement('li');
        li.textContent = 'Planning advisory: ' + warning;
        details.append(li);
      }
      if (blockers.length > 20) {
        const li = document.createElement('li');
        li.textContent = blockers.length - 20 + ' additional conflicts. Review the geometry.';
        details.append(li);
      }
      details.hidden = false;
      feedback.classList.toggle('problem', blockers.length > 0);
      feedback.textContent = !operation
        ? 'Choose an operation. The saved design is unchanged.'
        : blockers.length
          ? 'Cannot apply until geometry conflicts are resolved: ' +
            blockers.length +
            ' modeled geometry conflict(s). Review the preview.'
          : changed
            ? 'Review the preview before applying. Undo is available.'
            : 'No change to the selected geometry.';
      if (operation && changed && !blockers.length) {
        candidate = next;
        apply.disabled = false;
      }
    } catch (error) {
      img.hidden = true;
      img.removeAttribute('src');
      feedback.textContent = errorMessage(error);
      feedback.classList.add('problem');
    }
  }
  fields.addEventListener('change', render);
  cancel.addEventListener('click', () => dialog.close());
  apply.addEventListener('click', () => {
    if (!candidate || apply.disabled) return;
    if (!isCurrent()) {
      feedback.textContent = 'Design or selection changed. Close and reopen.';
      apply.disabled = true;
      return;
    }
    const next = candidate;
    dialog.close();
    commit(next, 'Transform applied. Undo is available.');
  });
  dialog.addEventListener(
    'close',
    () => {
      release();
      dialog.remove();
      $('transform-selection').focus();
    },
    { once: true },
  );
  actions.append(cancel, apply);
  dialog.append(title, context, note, fields, preview, feedback, details, warnings, actions);
  $('workspace').append(dialog);
  render();
  dialog.showModal();
  cancel.focus();
}
