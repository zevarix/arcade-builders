import type { Cabinet } from './cabinet-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { structuralMembers } from './structure-geometry.mjs';
import { railLimit } from './structure-model.mjs';
import { names, type Face } from './surface-model.mjs';
import {
  action,
  editMember,
  memberNames,
  openings,
  previewFraming,
  summary,
  type StructuralActions,
} from './woodworking-editor.mjs';
import { attachmentText, woodCode, woodLimit } from './woodworking-model.mjs';

export function structuralEditor(unit: Unit, actions: StructuralActions) {
  const section = document.createElement('section'),
    heading = document.createElement('h2'),
    content = document.createElement('div');
  section.id = 'cut-rails';
  section.className = 'mount-row';
  heading.textContent = 'Woodworking';
  section.append(heading, content);
  const m = measurements(unit).length;
  let cancel: (() => void) | null = null;

  function render(c: Cabinet, face: Face) {
    cancel = null;
    section.inert = section.hidden = false;
    function edit(kind: keyof typeof memberNames, index: number) {
      actions.begin();
      cancel = editMember(c, kind, index, face, unit, actions, content);
    }
    const hint = document.createElement('p');
    hint.textContent =
      'Cross rails span both sides. For a cleat, choose a panel and select Add operation → Cleat. Verify joints, clearances and loads before cutting.';
    const buttons = document.createElement('div');
    buttons.className = 'actions';
    const railCount = c.rails?.length ?? 0,
      count = c.woodworking?.length ?? 0;
    const suggest = action('cut-wood-suggest', 'Suggest framing', () => {
      actions.begin();
      cancel = previewFraming(c, unit, actions, content);
    });
    const rail = action('cut-rail-new', 'Add cross rail', () => edit('rail', railCount));
    rail.disabled = railCount >= railLimit;
    if (rail.disabled) hint.textContent += ' Limit reached · ' + railLimit + ' rails.';
    buttons.append(suggest, rail);
    if (count >= woodLimit)
      hint.textContent += ' Limit reached · ' + woodLimit + ' braces, blocks and frames.';
    for (const [kind, label] of [
      ['brace', 'Add brace'],
      ['block', 'Add corner block'],
      ['frame', 'Frame an opening'],
    ] as const) {
      const button = action('cut-wood-' + kind, label, () => edit(kind, count));
      button.disabled = count >= woodLimit;
      if (kind === 'frame' && !openings(c, count).length) {
        button.disabled = true;
        hint.textContent +=
          ' To add a frame, measure an unframed rectangular opening on the front, back or either side in Parts.';
      }
      buttons.append(button);
    }
    content.replaceChildren(buttons, hint);
    const members = structuralMembers(c);
    function row(button: HTMLButtonElement | null, lines: string[]) {
      const p = document.createElement('p');
      if (button) p.append(button, document.createElement('br'));
      p.append(lines.join(' · '));
      content.append(p);
    }
    for (const [i, r] of members.entries()) {
      if (r.kind === 'rail') {
        row(
          action('cut-rail-edit-' + i, 'Edit ' + r.code + ' · ' + r.label, () => edit('rail', i)),
          [
            'Rear / bottom · ' + m(r.y) + ' / ' + m(r.z),
            ...summary([r], unit),
            attachmentText(r.attachment),
          ],
        );
      } else if (r.kind === 'cleat' && r.issues.length) {
        row(null, [r.code, r.panel ? names[r.panel] + ' cleat' : 'Cleat', r.label, ...r.issues]);
      }
    }
    for (const [i, piece] of (c.woodworking ?? []).entries()) {
      const rows = members.filter((r) => r.wood === piece);
      const location =
        piece.kind === 'frame' ? 'Opening frame' : memberNames[piece.kind] + ' · ' + piece.side;
      row(
        action('cut-wood-edit-' + i, 'Edit ' + woodCode(i) + ' · ' + piece.label, () =>
          edit(piece.kind, i),
        ),
        [location, ...summary(rows, unit), attachmentText(piece.attachment)],
      );
    }
  }

  return {
    section,
    render,
    cancelDraft() {
      if (!cancel) return false;
      cancel();
      return true;
    },
  };
}
