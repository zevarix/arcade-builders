import type { Cabinet } from './cabinet-model.mjs';
import { fieldGrid, labeledField } from './desktop-dom.mjs';
import { errorMessage } from './dom.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { structuralMembers, type StructuralMember } from './structure-geometry.mjs';
import { railCode, validateRails } from './structure-model.mjs';
import { names, isFace, side, type Face } from './surface-model.mjs';
import { frameOpening, memberDetail } from './woodworking-geometry.mjs';
import { attachmentFields, measurementFields, wideField } from './woodworking-fields.mjs';
import { validateWoodworking, type WoodPiece } from './woodworking-model.mjs';
import { frameGap, suggestFraming } from './woodworking-presets.mjs';

export interface StructuralActions {
  begin: () => void;
  preview: (draft: Cabinet | null, face?: Face) => void;
  finish: (next: Cabinet | null, notice: string, face?: Face) => void;
}

export const memberNames = {
  rail: 'Cross rail',
  brace: 'Brace',
  block: 'Corner block',
  frame: 'Opening frame',
};
type MemberKind = keyof typeof memberNames;
const prefix = (kind: MemberKind) => (kind === 'rail' ? 'cut-rail-' : 'cut-wood-');

export function action(id: string, title: string, click?: () => void) {
  const button = document.createElement('button');
  button.id = id;
  button.type = click ? 'button' : 'submit';
  if (click) button.onclick = click;
  button.textContent = title;
  button.style.cssText = 'white-space:normal;max-width:100%;overflow-wrap:anywhere;min-height:44px';
  return button;
}

export function openings(c: Cabinet, index: number) {
  const used = new Set(
    (c.woodworking ?? []).flatMap((piece, i) =>
      i !== index && piece.kind === 'frame' ? [piece.opening] : [],
    ),
  );
  return (c.accessories ?? []).filter((part) => frameOpening(part) && !used.has(part.id));
}

function entryId(kind: MemberKind, index: number) {
  return prefix(kind) + (index >= 0 ? 'edit-' + index : kind === 'rail' ? 'new' : kind);
}

function locationFields(
  c: Cabinet,
  index: number,
  kind: WoodPiece['kind'],
  face: Face,
  grid: HTMLElement,
  amount: ReturnType<typeof measurementFields>,
) {
  const current = c.woodworking?.[index];
  const select = document.createElement('select');
  if (kind === 'frame') {
    const original = current?.kind === 'frame' ? current : undefined;
    const parts = openings(c, index);
    select.id = 'cut-wood-opening';
    for (const [i, p] of parts.entries())
      if (isFace(p.face))
        select.add(new Option(i + 1 + ' · ' + names[p.face] + ' · ' + p.label, p.id));
    if (original) {
      if (!parts.some((p) => p.id === original.opening))
        select.add(new Option('Unresolved · ' + original.opening, original.opening));
      select.value = original.opening;
    }
    grid.append(wideField('Opening', select));
    const gap = amount('gap', 'Gap', original?.gap);
    function suggestGap() {
      const part = parts.find((p) => p.id === select.value);
      if (part) gap.suggest(frameGap(part));
    }
    select.oninput = suggestGap;
    suggestGap();
    return () => ({ kind, opening: select.value, gap: gap() });
  }
  const original = current?.kind === 'frame' ? undefined : current;
  select.id = 'cut-wood-side';
  select.add(new Option(names.left, 'left'));
  select.add(new Option(names.right, 'right'));
  select.value = original?.side ?? (side(face) ? face : 'left');
  grid.append(wideField('Inside face', select));
  const y = amount('y', 'Start from rear', original?.y),
    z = amount('z', 'Start from bottom', original?.z),
    endY = amount('endY', 'End from rear', original?.endY),
    endZ = amount('endZ', 'End from bottom', original?.endZ);
  return () => {
    const coords = { y: y(), z: z(), endY: endY(), endZ: endZ() };
    if (Math.hypot(coords.endY - coords.y, coords.endZ - coords.z) < 0.00001)
      throw Error('Choose two distinct endpoints.');
    return { kind, side: select.value, ...coords };
  };
}

function draft(
  c: Cabinet,
  index: number,
  kind: MemberKind,
  face: Face,
  grid: HTMLElement,
  unit: Unit,
  name: HTMLInputElement,
) {
  const key = prefix(kind);
  const amount = measurementFields(grid, unit, key);
  if (kind === 'rail') {
    const original = c.rails?.[index],
      y = amount('y', 'From rear', original?.y),
      z = amount('z', 'From bottom', original?.z),
      depth = amount('depth', 'Depth', original?.depth, true),
      height = amount('height', 'Height', original?.height, true);
    const fix = attachmentFields(key, original?.attachment);
    return {
      fields: fix.grid,
      read(remove = false) {
        const next = { ...c },
          rails = c.rails?.slice() ?? [];
        if (remove) rails.splice(index, 1);
        else
          rails[index] = {
            label: name.value.trim(),
            y: y(),
            z: z(),
            depth: depth(),
            height: height(),
            ...fix.read(),
          };
        if (rails.length) next.rails = validateRails(rails);
        else delete next.rails;
        const target: Face = side(face) ? face : 'left';
        return { next, target };
      },
    };
  }
  const original = c.woodworking?.[index],
    position = locationFields(c, index, kind, face, grid, amount),
    width = amount('width', 'Width', original?.width, true),
    depth = amount('depth', 'Projection', original?.depth, true);
  const fix = attachmentFields(key, original?.attachment);
  return {
    fields: fix.grid,
    read(remove = false) {
      const next = { ...c },
        pieces: unknown[] = c.woodworking?.slice() ?? [];
      if (remove) pieces.splice(index, 1);
      else
        pieces[index] = {
          ...position(),
          label: name.value.trim(),
          width: width(),
          depth: depth(),
          ...fix.read(),
        };
      if (pieces.length) next.woodworking = validateWoodworking(pieces);
      else delete next.woodworking;
      const piece = next.woodworking?.[index];
      const target =
        piece?.kind === 'frame'
          ? c.accessories?.find((p) => p.id === piece.opening)?.face
          : piece?.side;
      return { next, target: target && isFace(target) ? target : face };
    },
  };
}

export function summary(rows: StructuralMember[], unit: Unit) {
  const m = measurements(unit).length;
  const dimensions = rows.map(
    (r) =>
      r.code +
      ' · ' +
      [r.length, r.wood?.width ?? r.depth, r.wood?.depth ?? r.height].map(m).join(' × '),
  );
  return [...dimensions, ...new Set(rows.flatMap((r) => r.issues))];
}

export function editMember(
  c: Cabinet,
  kind: MemberKind,
  index: number,
  face: Face,
  unit: Unit,
  actions: StructuralActions,
  content: HTMLElement,
) {
  const key = prefix(kind),
    original = kind === 'rail' ? c.rails?.[index] : c.woodworking?.[index];
  const form = document.createElement('form'),
    hint = document.createElement('p'),
    result = document.createElement('p'),
    buttons = document.createElement('div'),
    name = document.createElement('input');
  hint.textContent =
    memberNames[kind] +
    ' · ' +
    unit +
    ' · ' +
    (kind === 'rail'
      ? 'Locate the lower rear corner from the shell back and bottom. Depth runs toward the player. Length follows the inside width.'
      : kind === 'frame'
        ? 'Measure the gap from the cut edge to the frame. Check the suggested gap against the actual cover and service travel. Width and inward projection apply to all four strips.'
        : 'Mark the center of each end from the shell back and bottom. Width runs across this line. Projection extends into the cabinet.');
  name.id = key + 'name';
  name.required = true;
  name.maxLength = 64;
  name.value = original?.label ?? memberNames[kind];
  const grid = fieldGrid(wideField('Name', name));
  const proposal = draft(c, index, kind, face, grid, unit, name);
  const focus = (existing: boolean) => {
    const button = document.getElementById(entryId(kind, existing ? index : -1));
    (button?.matches(':enabled') ? button : document.getElementById('cut-wood-suggest'))?.focus();
  };
  const cancel = () => {
    actions.finish(null, 'Edit cancelled.');
    focus(!!original);
  };
  function finish(remove = false) {
    try {
      if (!remove && !name.value.trim()) throw Error('Give this piece a name.');
      const { next, target } = proposal.read(remove);
      actions.finish(
        next,
        memberNames[kind] + (remove ? ' removed.' : ' saved.'),
        remove ? face : target,
      );
      focus(!remove);
    } catch (e) {
      result.textContent = errorMessage(e);
    }
  }
  const apply = action(
    key + 'apply',
    (original ? 'Update ' : 'Add ') + memberNames[kind].toLowerCase(),
  );
  apply.className = 'primary';
  buttons.className = 'actions';
  buttons.append(apply, action(key + 'cancel', 'Cancel', cancel));
  if (original) buttons.append(action(key + 'remove', 'Remove', () => finish(true)));
  result.id = key + 'result';
  result.role = 'status';
  form.append(hint, grid, proposal.fields, result, buttons);
  content.replaceChildren(form);
  function preview() {
    try {
      if (!name.value.trim()) throw Error('Give this piece a name.');
      const { next, target } = proposal.read();
      const rows = structuralMembers(next).filter((r) =>
        kind === 'rail' ? r.code === railCode(index) : r.wood === next.woodworking?.[index],
      );
      actions.preview(next, target);
      result.textContent =
        'Preview · Length × ' +
        (kind === 'rail' ? 'depth × height' : 'width × projection') +
        ' · ' +
        summary(rows, unit).join(' · ');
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
    result.textContent = 'Enter the measurements to preview this piece.';
  }
  name.focus();
  name.select();
  return cancel;
}

export function previewFraming(
  c: Cabinet,
  unit: Unit,
  actions: StructuralActions,
  content: HTMLElement,
) {
  const { next, notes } = suggestFraming(c);
  const heading = document.createElement('h3'),
    buttons = document.createElement('div');
  heading.tabIndex = -1;
  heading.textContent = next ? 'Review suggested framing' : 'No additions proposed';
  buttons.className = 'actions';
  const finish = (draft: Cabinet | null) => {
    actions.finish(
      draft,
      draft ? 'Framing applied. Use Undo to reverse this set.' : 'Kept existing framing.',
    );
    document.getElementById('cut-wood-suggest')?.focus();
  };
  const cancel = () => finish(null);
  content.replaceChildren(heading);
  const line = (text: string) => {
    const p = document.createElement('p');
    p.textContent = text;
    content.append(p);
  };
  for (const text of notes) line(text);
  if (next) {
    const existing = new Set(structuralMembers(c).map((r) => r.code));
    const panels = new Set<Face>(['left', 'right']);
    for (const piece of next.woodworking ?? [])
      if (piece.kind === 'frame') {
        const face = next.accessories?.find((p) => p.id === piece.opening)?.face;
        if (face && isFace(face)) panels.add(face);
      }
    const select = document.createElement('select');
    select.id = 'cut-wood-panel';
    for (const face of panels) select.add(new Option(names[face], face));
    select.onchange = () => {
      if (isFace(select.value)) actions.preview(next, select.value);
    };
    content.append(fieldGrid(labeledField('Preview panel', select)));
    actions.preview(next, 'left');
    for (const row of structuralMembers(next)) {
      if (existing.has(row.code)) continue;
      line([row.code, row.label, memberDetail(row, unit), ...row.issues].join(' · '));
    }
    const apply = action('cut-wood-adopt', 'Apply framing', () => finish(next));
    apply.className = 'primary';
    buttons.append(apply);
  } else actions.preview(c);
  buttons.append(action('cut-wood-cancel', next ? 'Cancel' : 'Back', cancel));
  content.append(buttons);
  heading.focus();
  return cancel;
}
