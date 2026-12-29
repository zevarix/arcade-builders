import { shortcut } from './editor/keycaps.mjs';
import {
  normalizeDesign,
  resizePanel,
  movePart,
  moveSelection,
  createPart,
  COLORS,
  createGroup,
  groupForPart,
  setGroupMember,
  removeGroup,
  deletePart,
  groupActionButtons,
  isDeckControl,
  isButtonControl,
  legendSymbols,
  legendArtwork,
  setButtonLegend,
  setDesignTitle,
} from './model.mjs';
import type { Design, Component, ComponentKind, Point, ButtonLegend, LegendInk } from './model.mjs';
import {
  $,
  factor,
  shown,
  snap,
  errorMessage,
  componentTarget,
  el,
  legendElement,
} from './editor/dom.mjs';
import type { InputId } from './editor/dom.mjs';
import { readDesign, saveDesign, draftSession, resumeKey } from './editor/storage.mjs';
import { DesignHistory } from './editor/history.mjs';
import { initializeAppearance } from './editor/appearance.mjs';
import {
  drawCanvas,
  renderWarnings,
  updateGroupOutlines as renderGroupOutlines,
  updateRemoveButton as positionRemoveButton,
} from './editor/canvas.mjs';
import {
  initializeHardwareControls,
  renderHardwareReference,
} from './editor/hardware-controls.mjs';
import { createCompactAuxiliary } from './hardware/button-profiles.mjs';
import { initializeDownloads } from './editor/downloads.mjs';
import { suggestPlacement, uniqueLabel } from './editor/component-placement.mjs';
import { announce, decimalInput, readDecimal } from './editor/desktop-dom.mjs';
import { initializeDesktop } from './editor/desktop.mjs';
import { initializeViewport } from './editor/viewport.mjs';
import { initializeUndersideDialog, renderUndersideControls } from './editor/underside-dialog.mjs';

interface DragState {
  id: string;
  pointer: number;
  dx: number;
  dy: number;
  before: Design;
  startX: number;
  startY: number;
  moved: boolean;
  together?: string[];
  blocked?: string;
}
const svg = $('layout'),
  canvasRemove = $('canvas-remove');
const canvas = svg.parentElement;
if (!canvas) throw Error('Missing editor canvas');
const resume = resumeKey();
const loaded = resume
  ? await import('./editor/library-work.mjs')
      .then(async (m) => {
        try {
          return await m.restoreDraft(resume);
        } catch (error) {
          m.releaseDraft();
          throw error;
        }
      })
      .catch(() => ({
        ...readDesign(),
        problem: true,
        message:
          'Project draft unavailable. Showing regular draft. Check Projects or restore a ZIP.',
      }))
  : readDesign();
let design = loaded.design;
let selected: string | null = design.parts.some((p) => p.id === 'b1')
  ? 'b1'
  : (design.parts[0]?.id ?? null);
let activeGroup: string | null = groupForPart(design, selected)?.id ?? design.groups[0]?.id ?? null;
let drag: DragState | null = null;
let temporary: string[] | null = null;
let history = new DesignHistory();
announce($('save-state'), loaded.message, loaded.problem);
const status = (s: string | DocumentFragment, problem = false) => announce($('status'), s, problem);
const part = () => design.parts.find((p) => p.id === selected);
const selectedGroup = () => groupForPart(design, selected);
const currentGroup = () => design.groups.find((g) => g.id === activeGroup);
let saveSequence = 0;
const beforeLeaving = (e: BeforeUnloadEvent) => {
  e.preventDefault();
};
function save() {
  const work = draftSession.active;
  if (work) {
    const snapshot = design,
      sequence = ++saveSequence;
    window.addEventListener('beforeunload', beforeLeaving);
    announce($('save-state'), 'Saving project · ' + work.name);
    const report = (message: string, problem = false) => {
      if (draftSession.active === work && sequence === saveSequence) {
        if (!problem) window.removeEventListener('beforeunload', beforeLeaving);
        announce($('save-state'), message, problem);
      }
    };
    void work.save(snapshot).then(
      () => report('Project draft · ' + work.name),
      () => report('Project not saved · Download a ZIP or save a new project.', true),
    );
    return;
  }
  const saved = saveDesign(design);
  announce(
    $('save-state'),
    saved
      ? 'Saved locally on this device'
      : 'Not saved - browser storage unavailable. Save JSON to keep your work.',
    !saved,
  );
}
function commit(next: unknown, message?: string, retainSelection = false): void {
  const validated = normalizeDesign(next);
  if (JSON.stringify(validated) !== JSON.stringify(design)) {
    history.remember(design);
    design = validated;
    if (!retainSelection) temporary = null;
    save();
  }
  render();
  status(message ?? '');
}
function safe(fn: () => void): void {
  try {
    fn();
  } catch (e) {
    render();
    status(errorMessage(e), true);
  }
}
const dialogError = (error: unknown) =>
  safe(() => {
    throw error;
  });
const editActions = { getDesign: () => design, commit, safe };
initializeAppearance();
function updateRemoveButton(): void {
  positionRemoveButton(
    design,
    temporary === null && !viewport.panMode ? selected : null,
    drag !== null,
  );
}
function updateGroupOutlines(): void {
  renderGroupOutlines(design, activeGroup);
}
function drawPanel(): void {
  $('panel-pockets').hidden = $('view').value !== 'clearance';
  $('connect-pockets').hidden = $('view').value !== 'clearance';
  $('connect-pockets').disabled =
    design.parts.filter((p) => p.recess !== undefined).length + (design.pockets?.length ?? 0) < 2;
  drawCanvas(design, selected, activeGroup);
}
// Keep the fitted 2D viewport and selection alive underneath the inspection view.
let model: import('./editor/studio-model.mjs').StudioModel | undefined;
let modelRequest = 0;
function updateModel() {
  const request = ++modelRequest;
  if ($('view').value !== '3d') {
    model?.dispose();
    model = undefined;
    return;
  }
  const snapshot = design;
  const failed = () => {
    if (request !== modelRequest) return;
    $('view').value = 'layout';
    draw();
    status('3D unavailable. Returned to Appearance with your edits intact.', true);
  };
  if (model) {
    // Update the studio snapshot synchronously so rapid drags/nudges never race import().
    void model.render(snapshot).catch(failed);
    return;
  }
  void import('./editor/studio-model.mjs')
    .then(async ({ createStudioModel }) => {
      if (request !== modelRequest) return;
      model ??= createStudioModel({
        move(before, id, dx, dy, constrained) {
          const anchor = before.parts.find((p) => p.id === id);
          if (!anchor || before !== design)
            throw Error('Selection changed. Select the control again.');
          const x = anchor.x + dx,
            y = anchor.y + dy;
          return temporary && temporary.length > 1 && temporary.includes(id)
            ? moveSelection(before, temporary, id, x, y, snap())
            : movePart(before, id, x, y, snap(), constrained);
        },
        nudge: (id, dx, dy, coarse, constrained) => nudge(id, dx, dy, coarse, false, constrained),
        inspect(candidate = design) {
          renderWarnings(candidate);
          desktop.notices();
          const b = candidate.parts.find((p) => p.id === selected);
          if (b) {
            $('part-x').value = shown(b.x);
            $('part-y').value = shown(b.y);
          }
        },
        apply(before, next) {
          if (before === design && JSON.stringify(before) !== JSON.stringify(next))
            safe(() =>
              commit(
                next,
                temporary
                  ? 'Selection moved.'
                  : selectedGroup()
                    ? 'Group moved.'
                    : 'Component moved.',
                true,
              ),
            );
        },
        ids: () => temporary ?? (selected ? [selected] : []),
        pick(id, add) {
          if (!design.parts.some((p) => p.id === id)) return;
          if (add || (temporary !== null && desktop.multi)) toggleSelection(id);
          else select(id);
          desktop.selected();
        },
      });
      await model.render(snapshot);
    })
    .catch(failed);
}
document.addEventListener(
  'close',
  (e) => {
    if (
      e.target instanceof Element &&
      e.target.id === 'enclosure-planner' &&
      $('view').value === '3d'
    )
      updateModel();
  },
  true,
);
function draw(): void {
  model?.cancelPreview();
  drawPanel();
  updateModel();
  viewport.refresh();
  syncSelection();
}
function groupFields() {
  const group = currentGroup(),
    memberGroup = selectedGroup();
  const options = design.groups.map(
    (g) => new Option(g.label + ' (' + g.members.length + ')', g.id),
  );
  $('group-list').replaceChildren(
    ...(options.length ? options : [new Option('No groups yet', '')]),
  );
  $('group-list').disabled = !options.length;
  $('group-list').value = activeGroup ?? '';
  $('new-group').disabled = temporary !== null || design.groups.length >= 100;
  $('group-empty').hidden = !!group;
  $('group-editor').hidden = !group || temporary !== null;
  const partGroup = $('part-group');
  partGroup.hidden = !memberGroup;
  partGroup.textContent = memberGroup
    ? memberGroup.label +
      ' · moving X/Y moves the whole group. Color and size apply to this component only.'
    : '';
  if (!group || temporary !== null) return;
  const buttonCount = groupActionButtons(design, group.id).length;
  $('group-layout').disabled = buttonCount < 2 || buttonCount > 12;
  const ownedPocket = design.pockets?.some((p) => p.groupId === group.id);
  $('group-pocket').textContent = ownedPocket ? 'Edit group pocket' : 'Group pocket';
  $('group-pocket').disabled = !group.members.length && !ownedPocket;
  $('duplicate-group').disabled =
    !group.members.length ||
    design.parts.length + group.members.length > 100 ||
    design.groups.length >= 100;
  $('group-layout-hint').textContent =
    !group.members.length && ownedPocket
      ? 'Group pocket retained. Edit the pocket or add controls.'
      : buttonCount < 2
        ? 'Add at least two action buttons to use layouts.'
        : buttonCount > 12
          ? 'Layouts support up to twelve action buttons.'
          : 'Preview and arrange ' + buttonCount + ' action buttons.';
  $('group-name').value = group.label;
  $('member-count').textContent = group.members.length + ' / ' + design.parts.length;
  const list = $('group-members'),
    scroll = list.scrollTop;
  list.replaceChildren();
  for (const p of design.parts) {
    const membership = groupForPart(design, p.id);
    const label = document.createElement('label');
    label.className = 'group-member';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset['partId'] = p.id;
    input.checked = group.members.includes(p.id);
    const caption = document.createElement('span');
    caption.textContent = p.label;
    if (membership && membership.id !== group.id) {
      const other = document.createElement('small');
      other.textContent = ' · in ' + membership.label;
      caption.append(other);
    }
    input.addEventListener('change', () => {
      const include = input.checked;
      safe(() =>
        commit(
          setGroupMember(design, group.id, p.id, include),
          p.label + (include ? ' added to ' : ' removed from ') + group.label + '.',
        ),
      );
      const replacement = Array.from(list.querySelectorAll('input')).find(
        (el) => el.dataset['partId'] === p.id,
      );
      replacement?.focus({ preventScroll: true });
    });
    label.append(input, caption);
    list.append(label);
  }
  list.scrollTop = scroll;
}
function renderLegendControls(b: Component | undefined): void {
  const available = b !== undefined && isButtonControl(b.kind);
  $('legend-controls').hidden = !available;
  if (!available) return;
  const select = $('legend-choice');
  const symbols = legendSymbols();
  const options = [
    new Option('None', 'none'),
    ...symbols.map((s) => new Option(s.label, 'icon:' + s.id)),
    new Option('Custom text', 'text'),
  ];
  const legend = b.legend;
  if (legend?.kind === 'icon' && !symbols.some((s) => s.id === legend.id))
    options.push(new Option('Unknown symbol: ' + legend.id, 'icon:' + legend.id));
  select.replaceChildren(...options);
  select.value = !legend ? 'none' : legend.kind === 'text' ? 'text' : 'icon:' + legend.id;
  $('legend-text-field').hidden = legend?.kind !== 'text';
  $('legend-text').value = legend?.kind === 'text' ? legend.text : '';
  $('legend-ink').value = legend?.ink ?? 'auto';
  $('legend-ink').disabled = !legend;
  const preview = $('legend-preview');
  preview.replaceChildren(
    el('circle', { r: 15, fill: b.rim }),
    el('circle', { r: 12, fill: b.color }),
  );
  const art = legendElement(b, 1);
  if (art) preview.append(art);
  $('legend-caption').textContent =
    legend && !legendArtwork(b)
      ? 'Unknown symbol preserved, not rendered. Choose another symbol or None.'
      : 'Appearance only. No input mapping or drilling changes.';
}

function updateLegend(legend: ButtonLegend | undefined): void {
  const b = part();
  if (!b) return;
  commit(setButtonLegend(design, b.id, legend), 'Button face updated.');
}

function legendInk(): LegendInk {
  const value = $('legend-ink').value;
  return value === 'black' || value === 'white' ? value : 'auto';
}

function fields() {
  $('design-title').value = design.title ?? '';
  const p = design.panel,
    b = temporary === null ? part() : undefined,
    f = factor();
  for (const k of ['width', 'depth', 'thickness', 'radius'] as const) {
    $(k).value = shown(p[k]);
  }
  for (const k of ['width', 'depth'] as const) {
    $(k).min = String(4 * f);
    $(k).max = String(60 * f);
  }
  $('thickness').min = String(0.125 * f);
  $('thickness').max = String(2 * f);
  $('radius').min = '0';
  $('radius').max = shown(Math.min(p.width, p.depth) / 2);
  $('wood').value = p.color;
  $('trim').value = p.trim;
  const list = $('part-list');
  list.replaceChildren();
  for (const component of design.parts) {
    const o = document.createElement('option');
    o.value = component.id;
    o.textContent = component.label;
    list.append(o);
  }
  const empty = !design.parts.length;
  if (empty) list.add(new Option('No controls', ''));
  list.disabled = empty;
  $('empty-workspace').hidden = !empty;
  list.value = selected ?? '';
  $('part-inspector').hidden = !b;
  for (const id of ['list-focus-canvas', 'inspector-focus-canvas', 'edit-selected'] as const)
    $(id).disabled = !b;
  if (b) {
    $('part-name').value = b.label;
    for (const k of ['x', 'y', 'diameter', 'hole'] as const) {
      const value = b[k];
      $(`part-${k}`).value = value === null ? '' : shown(value);
    }
    for (const k of ['x', 'y'] as const) {
      $(k === 'x' ? 'part-x' : 'part-y').min = String(-100 * f);
      $(k === 'x' ? 'part-x' : 'part-y').max = String(100 * f);
    }
    $('part-diameter').min = String(0.25 * f);
    $('part-diameter').max = String(8 * f);
    $('part-hole').min = String(0.125 * f);
    $('part-hole').max = shown(isDeckControl(b.kind) ? 8 : b.diameter);
    $('deck-notice').hidden = !isDeckControl(b.kind);
    const nullableHole = isDeckControl(b.kind) || (design.version >= 12 && isButtonControl(b.kind));
    $('part-hole').placeholder = nullableHole ? 'Unknown' : '';
    $('part-hole').required = !nullableHole;
    $('part-color').value = b.color;
    $('part-rim').value = b.rim;
    for (const c of $('swatches').querySelectorAll('button'))
      c.setAttribute('aria-pressed', String(c.dataset['color'] === b.color));
  }
  renderHardwareReference(b, design);
  renderLegendControls(b);
  renderUndersideControls(b, design);
  groupFields();
  $('undo').disabled = !history.canUndo;
  $('redo').disabled = !history.canRedo;
  desktop.refresh();
}
function render() {
  if (!part() && temporary === null) selected = design.parts[0]?.id ?? null;
  if (!currentGroup()) activeGroup = selectedGroup()?.id ?? design.groups[0]?.id ?? null;
  draw();
  fields();
}
function syncSelection(focus?: string): void {
  model?.sync();
  const active = temporary !== null;
  const toggle = $('multi-select');
  toggle.setAttribute('aria-pressed', String(active));
  toggle.disabled = !design.parts.length;
  toggle.textContent = active ? temporary?.length + ' selected · Clear' : 'Multi-select';
  $('group-selection').hidden = !active;
  $('group-selection').disabled = !temporary?.length;
  for (const g of svg.querySelectorAll<SVGGElement>('.component')) {
    const id = g.dataset['id'] ?? '';
    const on = String(active ? temporary?.includes(id) : id === selected);
    g.dataset['selected'] = on;
    g.setAttribute('aria-pressed', on);
    if (id === focus) g.focus();
  }
  updateRemoveButton();
}
function select(id: string | null, focus = false, retain = false): void {
  model?.cancelPreview();
  if (!retain) temporary = null;
  selected = id;
  activeGroup = selectedGroup()?.id ?? activeGroup;
  fields();
  syncSelection(focus ? (id ?? undefined) : undefined);
  updateGroupOutlines();
}
function toggleSelection(id: string): void {
  const ids = temporary ?? (selected ? [selected] : []);
  temporary = ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
  select(temporary.includes(id) ? id : (temporary.at(-1) ?? null), false, true);
  if (!model) svg.querySelector<SVGGElement>('[data-id="' + CSS.escape(id) + '"]')?.focus();
  status(temporary.length + ' controls selected. Group selection to save membership.');
}
$('multi-select').addEventListener('click', () => {
  if (drag) return;
  if (temporary !== null) select(selected);
  else {
    temporary = selected ? [selected] : [];
    select(selected, false, true);
  }
  if (temporary === null) status('Temporary selection cleared.');
  else {
    const message = document.createDocumentFragment();
    message.append(
      temporary.length + ' controls selected. ',
      shortcut('shiftClick'),
      ' or tap to toggle.',
    );
    status(message);
  }
});
$('group-selection').addEventListener('click', () => {
  if (!temporary?.length || drag) return;
  const ids = [...temporary],
    source = design;
  void import('./editor/selection-group-dialog.mjs')
    .then(({ openSelectionGroupDialog }) => {
      if (design !== source || JSON.stringify(temporary) !== JSON.stringify(ids)) return;
      openSelectionGroupDialog({
        getDesign: () => design,
        ids,
        apply: (next, target) =>
          safe(() => {
            activeGroup = target;
            commit(next, 'Selection grouped. Undo is available.');
          }),
      });
    })
    .catch(dialogError);
});
$('transform-selection').addEventListener('click', () => {
  if (drag || viewport.panning) return;
  const source = design,
    picks = () => temporary ?? currentGroup()?.members ?? [];
  const ids = [...picks()];
  const isCurrent = () => source === design && JSON.stringify(ids) === JSON.stringify(picks());
  if (!ids.length) {
    status('Select controls or choose a named group first.', true);
    return;
  }
  void import('./editor/transform-dialog.mjs')
    .then(async ({ openTransformDialog }) => {
      if (isCurrent()) await openTransformDialog({ source, ids, isCurrent, commit });
    })
    .catch(dialogError);
});
function focusInspector(id: string | null): void {
  if (!design.parts.some((p) => p.id === id)) return;
  select(id);
  desktop.selected();
  $('part-name').focus();
}
function changePart(changes: Partial<Component>, message?: string): void {
  if (!part()) return;
  commit(
    { ...design, parts: design.parts.map((p) => (p.id === selected ? { ...p, ...changes } : p)) },
    message,
  );
}
function measuredInput(id: InputId, current: number | null): number {
  const input = $(id);
  const value = readDecimal(input, current);
  if (value === undefined || value === null)
    throw Error('Enter a valid measurement for ' + id.replace('part-', '') + '.');
  if (value === current) return value;
  if (input.validity.rangeOverflow || input.validity.rangeUnderflow)
    throw Error(
      'Invalid ' +
        id.replace('part-', '') +
        ' measurement: enter ' +
        input.min +
        ' to ' +
        input.max +
        ' ' +
        $('units').value +
        '.',
    );
  return value;
}
function setNumber(id: InputId, current: () => number | null, fn: (value: number) => void): void {
  decimalInput($(id)).addEventListener('change', () =>
    safe(() => {
      const before = current(),
        value = measuredInput(id, before);
      if (value === before) {
        $(id).value = shown(value);
        return;
      }
      fn(value);
    }),
  );
}
for (const k of ['width', 'depth'] as const)
  setNumber(
    k,
    () => design.panel[k],
    (v) =>
      commit(
        resizePanel(
          design,
          k === 'width' ? v : design.panel.width,
          k === 'depth' ? v : design.panel.depth,
        ),
        'Panel resized.',
      ),
  );
for (const k of ['thickness', 'radius'] as const)
  setNumber(
    k,
    () => design.panel[k],
    (v) => commit({ ...design, panel: { ...design.panel, [k]: v } }),
  );
for (const [id, k] of [
  ['wood', 'color'],
  ['trim', 'trim'],
] as const)
  $(id).addEventListener('change', () =>
    safe(() => commit({ ...design, panel: { ...design.panel, [k]: $(id).value } })),
  );
$('design-title').addEventListener('change', () =>
  safe(() => commit(setDesignTitle(design, $('design-title').value), 'Layout title updated.')),
);
$('design-title').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    $('design-title').blur();
  }
});
$('part-list').addEventListener('change', () => select($('part-list').value));
for (const id of ['list-focus-canvas', 'inspector-focus-canvas'] as const)
  $(id).addEventListener('click', () => {
    if (model) document.getElementById('model-stage')?.focus();
    else select(selected, true);
  });
$('edit-selected').addEventListener('click', () => focusInspector(selected));
$('panel-artwork').addEventListener('click', () => {
  void import('./editor/panel-pattern-dialog.mjs')
    .then(({ openPanelPatternDialog }) => openPanelPatternDialog(editActions))
    .catch(dialogError);
});
$('panel-decals').addEventListener('click', () => {
  void import('./editor/panel-decal-dialog.mjs')
    .then(({ openPanelDecalDialog }) => openPanelDecalDialog(editActions))
    .catch(dialogError);
});
$('panel-image').addEventListener('click', () => {
  void import('./editor/panel-image-dialog.mjs')
    .then(({ openPanelImageDialog }) => openPanelImageDialog({ getDesign: () => design, commit }))
    .catch(dialogError);
});
$('console-presets').addEventListener('click', () => {
  void import('./editor/console-preset-dialog.mjs')
    .then(({ openConsolePresetDialog }) =>
      openConsolePresetDialog({
        getDesign: () => design,
        commit: (next, replace) => {
          if (replace) {
            temporary = null;
            selected = next.parts[0]?.id ?? null;
            activeGroup = next.groups[0]?.id ?? null;
          }
          commit(
            next,
            replace
              ? 'Controller starter applied. Undo is available.'
              : 'Console group preset applied. Undo is available.',
          );
        },
        safe,
      }),
    )
    .catch(dialogError);
});
$('planning-clearances').addEventListener('click', () => {
  void import('./editor/clearance-dialog.mjs')
    .then(({ openClearanceDialog }) => openClearanceDialog(editActions))
    .catch(dialogError);
});
$('group-list').addEventListener('change', () => {
  activeGroup = $('group-list').value || null;
  groupFields();
  updateGroupOutlines();
});
$('new-group').addEventListener('click', () =>
  safe(() => {
    const groupId = crypto.randomUUID();
    let n = 1;
    while (design.groups.some((g) => g.label === 'Group ' + n)) n++;
    const members = selected && part() && !selectedGroup() ? [selected] : [];
    activeGroup = groupId;
    commit(createGroup(design, groupId, 'Group ' + n, members), 'Group created.');
    $('group-name').focus();
    $('group-name').select();
  }),
);
$('group-name').addEventListener('change', () =>
  safe(() => {
    const group = currentGroup();
    if (!group) return;
    commit(
      {
        ...design,
        groups: design.groups.map((g) =>
          g.id === group.id ? { ...g, label: $('group-name').value } : g,
        ),
      },
      'Group renamed.',
    );
  }),
);
$('ungroup').addEventListener('click', () =>
  safe(() => {
    const group = currentGroup();
    if (!group) return;
    commit(removeGroup(design, group.id), group.label + ' ungrouped. Components kept in place.');
    $('group-list').focus();
  }),
);
for (const id of ['panel-machining', 'part-machining'] as const) {
  $(id).onclick = () => {
    void import('./editor/machining-launch.mjs')
      .then(({ controllerPanel }) => controllerPanel(editActions.getDesign, commit, part()?.id))
      .catch(dialogError);
  };
}
function openPockets(groupId?: string): void {
  void import('./editor/panel-pocket-dialog.mjs')
    .then(({ openPanelPocketDialog }) =>
      openPanelPocketDialog({
        ...editActions,
        ...(groupId === undefined ? {} : { groupId }),
      }),
    )
    .catch(dialogError);
}
$('panel-pockets').addEventListener('click', () => openPockets());
$('connect-pockets').addEventListener('click', () => {
  void import('./editor/connect-pockets-dialog.mjs')
    .then(({ openConnectPockets }) => openConnectPockets(editActions))
    .catch(dialogError);
});
$('group-pocket').addEventListener('click', () => {
  const group = currentGroup();
  if (group) openPockets(group.id);
});
$('duplicate-group').addEventListener('click', () => {
  void import('./editor/group-duplicate.mjs')
    .then(({ openGroupDuplicate }) =>
      openGroupDuplicate({
        getDesign: () => design,
        currentGroup,
        commitCopy: (next, groupId, firstId) => {
          selected = firstId;
          activeGroup = groupId;
          commit(next, 'Group duplicated. Undo is available.');
        },
      }),
    )
    .catch(dialogError);
});
let layoutOpener: Promise<() => void> | undefined;
$('group-layout').addEventListener('click', () => {
  layoutOpener ??= import('./editor/layout-dialog.mjs').then(({ initializeLayoutDialog }) =>
    initializeLayoutDialog({ ...editActions, currentGroup }),
  );
  void layoutOpener
    .then((open) => open())
    .catch((error: unknown) => {
      layoutOpener = undefined;
      safe(() => {
        throw error;
      });
    });
});
initializeHardwareControls({ ...editActions, getPart: part });
initializeUndersideDialog({ ...editActions, getPart: part });
$('part-name').addEventListener('change', () =>
  safe(() => changePart({ label: $('part-name').value })),
);
for (const k of ['x', 'y'] as const)
  setNumber(
    `part-${k}`,
    () => part()?.[k] ?? null,
    (v) => {
      const b = part();
      if (!b) return;
      const next = movePart(design, b.id, k === 'x' ? v : b.x, k === 'y' ? v : b.y, 0, true);
      const moved = next.parts.find((p) => p.id === b.id);
      if (!moved) throw Error('Component missing.');
      const subject = selectedGroup() ? 'Group' : 'Component';
      const constrained = Math.abs(moved[k] - v) > 1e-8;
      commit(
        next,
        constrained
          ? subject +
              ' movement constrained by panel limits. ' +
              k.toUpperCase() +
              ' is ' +
              shown(moved[k]) +
              ' ' +
              $('units').value +
              '.'
          : subject + ' moved.',
      );
    },
  );
setNumber(
  'part-diameter',
  () => part()?.diameter ?? null,
  (v) => changePart({ diameter: v }, 'Outer diameter updated.'),
);
decimalInput($('part-hole')).addEventListener('change', () =>
  safe(() => {
    const b = part();
    if (!b) return;
    const input = $('part-hole');
    const nullableHole = isDeckControl(b.kind) || (design.version >= 12 && isButtonControl(b.kind));
    if (nullableHole && input.value === '' && !input.validity.badInput) {
      if (b.hole !== null) changePart({ hole: null }, 'Opening left unknown.');
      return;
    }
    const hole = measuredInput('part-hole', b.hole);
    if (hole !== b.hole) changePart({ hole }, 'Hole diameter updated.');
    else input.value = shown(hole);
  }),
);
for (const k of ['color', 'rim'] as const)
  $(`part-${k}`).addEventListener('change', () =>
    safe(() => changePart({ [k]: $(`part-${k}`).value })),
  );
$('legend-choice').addEventListener('change', () =>
  safe(() => {
    const value = $('legend-choice').value;
    const ink = legendInk();
    if (value === 'none') updateLegend(undefined);
    else if (value === 'text') {
      updateLegend({ kind: 'text', text: 'TEXT', ink });
      $('legend-text').focus();
      $('legend-text').select();
    } else if (value.startsWith('icon:')) updateLegend({ kind: 'icon', id: value.slice(5), ink });
  }),
);
$('legend-text').addEventListener('change', () =>
  safe(() => {
    const b = part();
    if (b?.legend?.kind !== 'text') return;
    updateLegend({ ...b.legend, text: $('legend-text').value });
  }),
);
$('legend-ink').addEventListener('change', () =>
  safe(() => {
    const b = part();
    if (!b?.legend) return;
    updateLegend({ ...b.legend, ink: legendInk() });
  }),
);
const colorNames = [
  'Black',
  'Red',
  'Orange',
  'Yellow',
  'Green',
  'Blue',
  'Purple',
  'Pink',
  'White',
  'Gray',
];
for (const [i, c] of COLORS.entries()) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset['color'] = c;
  button.style.setProperty('--swatch', c);
  button.setAttribute('aria-label', 'Set face color ' + colorNames[i]);
  button.addEventListener('click', () =>
    safe(() => changePart({ color: c }, 'Component color changed.')),
  );
  $('swatches').append(button);
}
function add(kind: ComponentKind, compact = false): void {
  safe(() => {
    const id = crypto.randomUUID(),
      x = design.panel.width / 2,
      y = design.panel.depth / 2;
    const b = compact ? createCompactAuxiliary(id, x, y) : createPart(kind, id, x, y);
    const [px, py] = suggestPlacement(design, b, [x, y], snap());
    b.x = px;
    b.y = py;
    b.label = uniqueLabel(design, b.label, true);
    const next = normalizeDesign({
      ...design,
      version: isDeckControl(kind) && design.version === 1 ? 2 : design.version,
      parts: [...design.parts, b],
    });
    selected = id;
    if (document.getElementById('tab-controls')?.getAttribute('aria-selected') !== 'true')
      desktop.selected();
    commit(
      next,
      b.label +
        ' added in available space. ' +
        (b.hole === null ? 'Opening unknown. ' : '') +
        'Review hardware clearance.',
    );
  });
}
for (const [id, kind] of [
  ['empty-add-stick', 'stick'],
  ['empty-add-button', 'button'],
] as const)
  $(id).addEventListener('click', () => {
    add(kind);
    if (selected) select(selected, true);
  });
$('empty-open').addEventListener('click', () => $('file').click());
$('add-compact-aux').addEventListener('click', () => add('auxiliary', true));
for (const [id, kind] of [
  ['add-stick', 'stick'],
  ['add-button', 'button'],
  ['add-aux', 'auxiliary'],
  ['add-trackball', 'trackball'],
  ['add-spinner', 'spinner'],
] as const)
  $(id).addEventListener('click', () => add(kind));
$('duplicate').addEventListener('click', () =>
  safe(() => {
    const b = part();
    if (!b) return;
    const id = crypto.randomUUID();
    const copy = { ...b, id, label: uniqueLabel(design, b.label.slice(0, 55) + ' copy') };
    const [x, y] = suggestPlacement(design, copy, [b.x + 0.5, b.y + 0.5]);
    const next = normalizeDesign({ ...design, parts: [...design.parts, { ...copy, x, y }] });
    selected = id;
    desktop.selected();
    commit(next, copy.label + ' placed in available space. Review hardware clearance.');
  }),
);
function removeSelected(fromCanvas = false) {
  const b = part();
  if (!b || drag) return;
  commit(deletePart(design, b.id), b.label + ' removed. Undo is available.');
  if (fromCanvas && selected) select(selected, true);
  else if (!selected) $('empty-add-button').focus();
}
$('remove').addEventListener('click', () => safe(() => removeSelected()));
canvasRemove.addEventListener('click', () => safe(() => removeSelected(true)));
let removeFrame = 0;
new ResizeObserver(() => {
  if (removeFrame) return;
  removeFrame = requestAnimationFrame(() => {
    removeFrame = 0;
    if (!canvas.inert) updateRemoveButton();
  });
}).observe(canvas);
for (const id of ['view', 'grid'] as const) $(id).addEventListener('change', draw);
$('units').addEventListener('change', render);
$('reset').addEventListener('click', () => {
  void import('./editor/reset-dialog.mjs')
    .then(({ openResetDialog }) =>
      openResetDialog({
        getDesign: () => design,
        apply: (next, blank) =>
          safe(() => {
            temporary = null;
            selected = blank ? null : 'b1';
            activeGroup = null;
            $('export-state').hidden = true;
            $('export-state').textContent = '';
            commit(
              next,
              blank ? 'Blank panel ready. Undo is available.' : 'Design reset. Undo is available.',
            );
          }),
      }),
    )
    .catch(dialogError);
});
$('undo').addEventListener('click', () => {
  const next = history.undo(design);
  if (next) {
    design = next;
    temporary = null;
    save();
    render();
    status('Undone.');
  }
});
$('redo').addEventListener('click', () => {
  const next = history.redo(design);
  if (next) {
    design = next;
    temporary = null;
    save();
    render();
    status('Redone.');
  }
});
function pointerPoint(e: PointerEvent): DOMPoint | null {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
}
svg.addEventListener('pointerdown', (e) => {
  const g = componentTarget(e);
  if (!g || !e.isPrimary || e.button !== 0 || drag || e.ctrlKey || e.metaKey || e.altKey) return;
  const id = g.dataset['id'];
  if (!id) return;
  if (e.shiftKey || (temporary !== null && (e.pointerType === 'touch' || desktop.multi))) {
    e.preventDefault();
    toggleSelection(id);
    return;
  }
  const together = temporary?.includes(id) && temporary.length > 1 ? [...temporary] : undefined;
  const point = pointerPoint(e);
  if (!point) return;
  const b = design.parts.find((p) => p.id === id);
  if (!b) return;
  e.preventDefault();
  svg.setPointerCapture(e.pointerId);
  drag = {
    id: b.id,
    pointer: e.pointerId,
    dx: point.x - b.x,
    dy: point.y - b.y,
    before: design,
    startX: e.clientX,
    startY: e.clientY,
    moved: false,
    ...(together ? { together } : {}),
  };
  canvasRemove.hidden = true;
  select(id, true, Boolean(together));
});
svg.addEventListener('pointermove', (e) => {
  if (e.pointerId !== drag?.pointer) return;
  // A lost release can leave capture active after the pointer leaves the window.
  if (e.pointerType !== 'touch' && !(e.buttons & 1)) {
    finishDrag(e.pointerId);
    return;
  }
  const point = pointerPoint(e);
  if (!point) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 3) return;
  drag.moved = true;
  if (drag.blocked) return;
  try {
    const x = point.x - drag.dx,
      y = point.y - drag.dy;
    design = drag.together
      ? moveSelection(drag.before, drag.together, drag.id, x, y, snap())
      : movePart(drag.before, drag.id, x, y, snap());
  } catch (error) {
    drag.blocked = errorMessage(error);
    status(drag.blocked, true);
    return;
  }
  draw();
  const b = part();
  if (!b) return;
  $('part-x').value = shown(b.x);
  $('part-y').value = shown(b.y);
});
function finishDrag(pointer: number, cancel = false): void {
  if (pointer !== drag?.pointer) return;
  const { before, id, together, moved, blocked } = drag;
  drag = null;
  if (svg.hasPointerCapture(pointer)) svg.releasePointerCapture(pointer);
  if (cancel) design = before;
  else if (JSON.stringify(before) !== JSON.stringify(design)) {
    history.remember(before);
    save();
    status(
      together
        ? 'Selection moved.'
        : groupForPart(design, id)
          ? 'Group moved.'
          : 'Component moved.',
    );
  }
  if (blocked) status(blocked, true);
  render();
  select(id, true, Boolean(together && moved));
}
svg.addEventListener('pointerup', (e) => finishDrag(e.pointerId));
svg.addEventListener('pointercancel', (e) => finishDrag(e.pointerId, true));
svg.addEventListener('lostpointercapture', (e) => finishDrag(e.pointerId));
window.addEventListener('blur', () => {
  if (drag) finishDrag(drag.pointer, true);
});
document.addEventListener('visibilitychange', () => {
  if (drag) finishDrag(drag.pointer, true);
});
function nudge(
  id: string,
  dx: number,
  dy: number,
  coarse: boolean,
  focus = false,
  constrained = false,
): void {
  const b = design.parts.find((p) => p.id === id);
  if (!b) return;
  const ids = temporary;
  if (ids && !ids.includes(b.id)) {
    status('Focus a selected control before moving the selection.', true);
    return;
  }
  selected = b.id;
  activeGroup = selectedGroup()?.id ?? activeGroup;
  const step = (snap() || 0.05) * (coarse ? 4 : 1);
  const x = b.x + dx * step,
    y = b.y + dy * step;
  if (ids) {
    commit(moveSelection(design, ids, b.id, x, y), 'Selection moved.', true);
    temporary = ids;
  } else
    commit(
      movePart(design, b.id, x, y, 0, constrained),
      selectedGroup() ? 'Group moved.' : 'Component moved.',
      !focus,
    );
  if (focus) select(b.id, true, ids !== null);
}
svg.addEventListener('keydown', (e) => {
  const g = componentTarget(e);
  if (
    !g ||
    document.querySelector('#desk:is(.cabinet,.artwork)') ||
    drag ||
    viewport.panning ||
    e.defaultPrevented ||
    e.isComposing ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    document.querySelector('dialog[open]')
  )
    return;
  if (e.shiftKey && e.key === ' ') {
    e.preventDefault();
    const id = g.dataset['id'];
    if (id && !e.repeat) toggleSelection(id);
    return;
  }
  if (e.key === 'F2' && !e.shiftKey) {
    e.preventDefault();
    focusInspector(g.dataset['id'] ?? null);
    return;
  }
  if (!e.shiftKey && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    select(g.dataset['id'] ?? null, true);
    return;
  }
  const directions: Record<string, Point> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };
  const delta = Object.hasOwn(directions, e.key) ? directions[e.key] : undefined;
  if (!delta) return;
  e.preventDefault();
  const b = design.parts.find((p) => p.id === g.dataset['id']);
  if (!b) return;
  safe(() => nudge(b.id, delta[0], delta[1], e.shiftKey, true));
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && drag) {
    e.preventDefault();
    e.stopPropagation();
    finishDrag(drag.pointer, true);
    status('Move cancelled.');
    return;
  }
  const target = e.target;
  if (
    document.querySelector('#desk:is(.cabinet,.artwork)') ||
    drag ||
    viewport.panning ||
    e.defaultPrevented ||
    e.isComposing ||
    e.repeat ||
    e.altKey ||
    !(target instanceof Element) ||
    (target !== document.body && !$('workspace').contains(target)) ||
    target.closest('input,textarea,select,[contenteditable],[role="textbox"],[role="combobox"]') ||
    document.querySelector('dialog[open]')
  )
    return;
  if (e.key === 'Escape' && temporary !== null && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    select(selected, true);
    status('Temporary selection cleared.');
    return;
  }
  const key = e.key.toLowerCase(),
    g = componentTarget(e);
  const focused = g && g === document.activeElement ? g : undefined;
  const command =
    e.ctrlKey !== e.metaKey
      ? key === 'z'
        ? e.shiftKey
          ? 'redo'
          : 'undo'
        : e.ctrlKey && !e.shiftKey && key === 'y'
          ? 'redo'
          : undefined
      : temporary === null && !e.ctrlKey && !e.shiftKey && focused
        ? key === 'd'
          ? 'duplicate'
          : key === 'delete' || key === 'backspace'
            ? 'remove'
            : undefined
        : undefined;
  if (!command || $(command).disabled) return;
  e.preventDefault();
  if (focused && (command === 'duplicate' || command === 'remove'))
    select(focused.dataset['id'] ?? null);
  $(command).click();
  if (focused) {
    if (selected) select(selected, true);
    else $('empty-add-button').focus();
  }
});
$('keyboard-shortcuts').addEventListener('click', () => {
  void import('./editor/shortcut-help.mjs')
    .then(({ openShortcutHelp }) => openShortcutHelp())
    .catch(dialogError);
});
function selectLoadedDesign(next: Design): void {
  temporary = null;
  selected = next.parts[0]?.id ?? null;
  activeGroup = groupForPart(next, selected)?.id ?? next.groups[0]?.id ?? null;
}
initializeDownloads(
  () => design,
  (next, switched) => {
    if (switched) {
      window.removeEventListener('beforeunload', beforeLeaving);
      history = new DesignHistory();
      design = next;
      selectLoadedDesign(next);
      render();
      const work = draftSession.active;
      announce($('save-state'), work ? 'Project draft · ' + work.name : readDesign().message);
      status('Switched controller drafts. Undo starts here.');
      return;
    }
    if (!saveDesign(next) || JSON.stringify(readDesign().design) !== JSON.stringify(next))
      throw Error(
        'Could not save the opened revision. Current draft and library recovery remain available.',
      );
    history.remember(design);
    design = next;
    selectLoadedDesign(next);
    render();
    $('save-state').textContent = 'Saved locally on this device';
    $('save-state').classList.remove('problem');
    status('Saved revision opened. Undo is available.');
  },
);
$('import').addEventListener('click', () => $('file').click());
async function importDesign(): Promise<void> {
  const f = $('file').files?.[0];
  if (!f) return;
  try {
    const before = design;
    const head = new Uint8Array(await f.slice(0, 4).arrayBuffer());
    const zip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4;
    if (!zip && f.size > 1024 * 1024) throw Error('Design file exceeds 1 MB.');
    const next = zip
      ? await (await import('./editor/archive-import.mjs')).openProjectArchive(f)
      : normalizeDesign(JSON.parse(await f.text()) as unknown);
    if (design !== before) throw Error('Design changed while opening; choose the file again.');
    selectLoadedDesign(next);
    commit(next, 'Design imported.');
    save();
  } catch (e) {
    status('Could not open design: ' + errorMessage(e));
    $('warnings').classList.add('problem');
    $('warnings').textContent = 'Could not open design: ' + errorMessage(e);
  } finally {
    $('file').value = '';
  }
}
$('file').addEventListener('change', () => {
  void importDesign();
});
// Measure the panel once before the viewport reads its fitted viewBox.
drawPanel();
const viewport = initializeViewport(
  () => design,
  () => drag !== null,
  () => {
    updateRemoveButton();
    desktop.viewChanged();
  },
);
const desktop = initializeDesktop(
  viewport,
  () => ({ design, part: part(), group: selectedGroup()?.label, temporary }),
  (panelPattern) => safe(() => commit({ ...design, panelPattern }, 'Artwork updated.')),
  () => drag !== null || viewport.panning,
  draw,
  (next) => {
    selectLoadedDesign(next);
    commit(next);
  },
);
$('view').value = '3d';
updateModel();
viewport.refresh();
syncSelection();
fields();
let shareOpener: Promise<() => Promise<void>> | undefined;
function loadShare() {
  shareOpener ??= import('./editor/share-dialog.mjs').then(({ initializeShareDialog }) =>
    initializeShareDialog(
      () => design,
      (next) => {
        selectLoadedDesign(next);
        commit(next, 'Shared design opened.');
        save();
      },
    ),
  );
  return shareOpener;
}
function shareError(error: unknown): void {
  shareOpener = undefined;
  safe(() => {
    throw error;
  });
}
$('share-design').addEventListener('click', () => {
  void loadShare()
    .then((open) => open())
    .catch(shareError);
});
function checkIncomingShare(): void {
  if (location.hash.startsWith('#design=') && !shareOpener) void loadShare().catch(shareError);
}
window.addEventListener('hashchange', checkIncomingShare);
checkIncomingShare();
