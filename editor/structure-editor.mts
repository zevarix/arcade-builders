import { errorMessage } from './dom.mjs';
import { decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { structuralMembers, type StructuralMember } from './structure-geometry.mjs';
import { railLimit, validateRails, type CrossRail } from './structure-model.mjs';

interface RailActions {
  begin: () => void;
  preview: (draft: Cabinet | null) => void;
  finish: (next: Cabinet | null, notice: string) => void;
}

function action(key: string, text: string, click?: () => void) {
  const button = document.createElement('button');
  button.id = 'cut-rail-' + key;
  button.type = click ? 'button' : 'submit';
  if (click) button.onclick = click;
  button.textContent = text;
  button.style.cssText = 'white-space:normal;max-width:100%;overflow-wrap:anywhere';
  return button;
}

export function railEditor(unit: Unit, actions: RailActions) {
  const section = document.createElement('section'),
    heading = document.createElement('h2'),
    content = document.createElement('div');
  section.id = 'cut-rails';
  section.className = 'mount-row';
  heading.textContent = 'Structural members';
  section.append(heading, content);
  const m = measurements(unit).length;
  const scale = unit === 'mm' ? 25.4 : 1;
  let cancel: (() => void) | null = null;

  function summary(member: StructuralMember) {
    return [
      'Length ' + m(member.length),
      'Section ' + m(member.depth) + ' × ' + m(member.height),
      ...member.issues,
    ];
  }

  function edit(c: Cabinet, index: number) {
    actions.begin();
    const original = c.rails?.[index];
    const form = document.createElement('form'),
      hint = document.createElement('p'),
      result = document.createElement('p'),
      buttons = document.createElement('div'),
      name = document.createElement('input');
    hint.textContent =
      'Locate the lower rear corner in ' +
      unit +
      ' from the shell back and bottom. Depth runs toward the player. Length follows the inside width. Verify joints, equipment clearance and loads separately.';
    name.id = 'cut-rail-name';
    name.required = true;
    name.maxLength = 64;
    name.value = original?.label ?? 'Cross rail';
    const label = labeledField('Name', name);
    label.className = 'wide';
    const fields = fieldGrid(label);
    function dimension(key: Exclude<keyof CrossRail, 'label'>, title: string) {
      const input = decimalInput();
      input.id = 'cut-rail-' + key;
      input.required = true;
      input.min = key === 'y' || key === 'z' ? '0' : String(0.00001 * scale);
      input.max = String(1000 * scale);
      const value = original?.[key] ?? null;
      const displayed = value === null ? '' : String(Number((value * scale).toPrecision(12)));
      input.value = displayed;
      fields.append(labeledField(title, input));
      return () => {
        const n = readDecimal(input, value, displayed, scale);
        if (n === undefined || n === null || !input.validity.valid)
          throw Error('Check the “' + title + '” measurement.');
        return n;
      };
    }
    const fromRear = dimension('y', 'From rear'),
      fromBottom = dimension('z', 'From bottom'),
      depth = dimension('depth', 'Depth'),
      height = dimension('height', 'Height');
    function candidate(remove = false) {
      const rails = c.rails?.slice() ?? [];
      if (remove) rails.splice(index, 1);
      else {
        const label = name.value.trim();
        if (!label) throw Error('Give the rail a name.');
        rails[index] = { label, y: fromRear(), z: fromBottom(), depth: depth(), height: height() };
      }
      const next = { ...c };
      if (rails.length) next.rails = validateRails(rails);
      else delete next.rails;
      return next;
    }
    function finish(remove = false) {
      try {
        actions.finish(candidate(remove), remove ? 'Rail removed.' : 'Rail saved.');
        focus(remove ? -1 : index);
      } catch (e) {
        result.textContent = errorMessage(e);
      }
    }
    cancel = () => {
      actions.finish(null, 'Rail edit cancelled.');
      focus(index);
    };
    const apply = action('apply', original ? 'Update rail' : 'Add rail');
    apply.className = 'primary';
    buttons.className = 'actions';
    buttons.append(apply, action('cancel', 'Cancel', cancel));
    if (original) buttons.append(action('remove', 'Remove', () => finish(true)));
    result.id = 'cut-rail-result';
    result.role = 'status';
    form.append(hint, fields, result, buttons);
    content.replaceChildren(form);
    function preview() {
      try {
        const next = candidate();
        const member = structuralMembers(next)[index];
        if (!member) throw Error('Check the rail measurements.');
        actions.preview(next);
        result.textContent = 'Preview · ' + summary(member).join(' · ');
      } catch (e) {
        actions.preview(null);
        result.textContent = errorMessage(e);
      }
    }
    form.oninput = preview;
    form.onsubmit = (event) => {
      event.preventDefault();
      finish();
    };
    if (original) preview();
    else {
      actions.preview(null);
      result.textContent = 'Enter four measurements to preview the rail between both sides.';
    }
    name.focus();
    name.select();
  }

  function focus(index: number) {
    const edit = content.querySelector<HTMLButtonElement>('#cut-rail-edit-' + index);
    (edit ?? content.querySelector<HTMLButtonElement>('#cut-rail-new'))?.focus();
  }

  function render(c: Cabinet) {
    cancel = null;
    section.inert = section.hidden = false;
    const hint = document.createElement('p');
    hint.textContent =
      'Cross rails span both sides. For a side cleat, choose a side and select Add operation → Cleat.';
    const count = c.rails?.length ?? 0;
    const add = action('new', 'Add cross rail', () => edit(c, count));
    add.disabled = count >= railLimit;
    if (add.disabled)
      hint.textContent += ' The cabinet has reached its limit of ' + railLimit + ' rails.';
    content.replaceChildren(hint, add);
    if (count || c.construction) {
      for (const [i, member] of structuralMembers(c).entries()) {
        if (member.kind !== 'rail') {
          if (member.issues.length) {
            const warning = document.createElement('p');
            warning.textContent = [
              member.code,
              member.side === 'left' ? 'Left cleat' : 'Right cleat',
              member.label,
              ...member.issues,
            ].join(' · ');
            content.append(warning);
          }
          continue;
        }
        const row = document.createElement('p');
        const editButton = action('edit-' + i, 'Edit ' + member.code + ' · ' + member.label, () =>
          edit(c, i),
        );
        editButton.style.marginBottom = '8px';
        row.append(
          editButton,
          document.createElement('br'),
          'Rear / bottom · ' + m(member.y) + ' / ' + m(member.z),
          ...summary(member).flatMap((line) => [document.createElement('br'), line]),
        );
        content.append(row);
      }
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
