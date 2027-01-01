import { $, componentTarget, drawingMode, shown, units } from './dom.mjs';
import { initializeDock, type WorkspaceState } from './desktop-inspector.mjs';
import { desktopLayout } from './desktop-layout.mjs';
import { initializeMenus } from './desktop-menu.mjs';
import { createMeasure } from './desktop-measure.mjs';
import {
  setSubject,
  studioIcons,
  glyph,
  announce,
  button,
  element,
  icon,
  iconAction,
  move,
  viewSwitcher,
} from './desktop-dom.mjs';
import { shortcut, type Shortcut } from './keycaps.mjs';
import type { initializeViewport } from './viewport.mjs';
import type { Design, PanelPattern } from '../model.mjs';

type Viewport = ReturnType<typeof initializeViewport>;

function shortcutTooltips() {
  const tip = document.createElement('div');
  tip.id = 'tool-shortcut';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  element('desk').append(tip);
  let owner: HTMLButtonElement | undefined;
  function hide() {
    owner?.removeAttribute('aria-describedby');
    owner = undefined;
    tip.hidden = true;
  }
  function bind(control: HTMLButtonElement, label: string, combo: Shortcut) {
    control.removeAttribute('title');
    function show() {
      hide();
      owner = control;
      const rect = control.getBoundingClientRect();
      tip.replaceChildren(label, shortcut(combo));
      tip.hidden = false;
      const rail = control.closest('#rail, #cab-rail');
      const left = rail ? rect.right + 10 : rect.left;
      const top = rail ? rect.top + (rect.height - tip.offsetHeight) / 2 : rect.bottom + 7;
      tip.style.left = Math.max(6, Math.min(left, innerWidth - tip.offsetWidth - 6)) + 'px';
      tip.style.top = Math.min(top, innerHeight - tip.offsetHeight - 6) + 'px';
      control.setAttribute('aria-describedby', tip.id);
    }
    control.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') show();
    });
    control.addEventListener('focus', () => {
      if (control.matches(':focus-visible')) show();
    });
    for (const event of ['pointerleave', 'pointerdown', 'blur'])
      control.addEventListener(event, hide);
  }
  bind(button('d-select'), 'Select and move', 'select');
  bind(button('d-multi'), 'Temporary selection', 'shiftClick');
  bind(button('d-measure'), 'Measure between points', 'measure');
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
  });
  window.addEventListener('resize', hide);
  document.addEventListener('scroll', hide, true);
  return (
    group: HTMLElement,
    undo: HTMLButtonElement,
    redo: HTMLButtonElement,
    workspace: string,
  ) => {
    group.classList.add('cluster');
    group.role = 'group';
    group.ariaLabel = workspace + ' history';
    for (const [control, key, name] of [
      [undo, 'undo', 'Undo'],
      [redo, 'redo', 'Redo'],
    ] as const) {
      const label =
        workspace === 'Controller' ? name : name + ' ' + workspace.toLowerCase() + ' edit';
      iconAction(control, key, label);
      bind(control, label, key);
    }
    group.append(undo, redo);
  };
}
export type HistoryToolbar = ReturnType<typeof shortcutTooltips>;

function mount(view: Viewport) {
  const template = desktopLayout();
  const canvas = $('layout').parentElement;
  const snap = $('snap').parentElement;
  if (!canvas || !snap) throw Error('Missing canvas or snap control');
  const main = $('workspace');
  main.prepend(template);
  const footer = main.querySelector('footer');
  if (footer) element('studio-credits').append(footer);
  move('statusbar', element('build-id'));
  move('namewrap', $('design-title'));
  $('design-title').setAttribute('aria-label', 'Design title');
  const compact = matchMedia('(max-width:1150px)');
  const placeSave = () => move(compact.matches ? 'compact-save' : 'saved', $('save-state'));
  placeSave();
  compact.addEventListener('change', placeSave);
  move('unitbox', $('units'));
  $('units').title = 'Units';
  move('snapbox', snap);
  element('stage').prepend(canvas);
  move('feedback', $('status'), $('export-state'), $('image-state'));
  move('details', $('warnings'));
  move('stage', $('empty-workspace'));
  for (const [control, glyph, label] of [
    [view.plus, 'zoom', 'Zoom in'],
    [view.minus, 'minus', 'Zoom out'],
    [view.reset, 'fit', 'Fit panel'],
  ] as const)
    iconAction(control, glyph, label);
  move('zooms', view.minus, view.level, view.plus, view.reset);
  const historyToolbar = shortcutTooltips();
  historyToolbar(element('historyBtns'), $('undo'), $('redo'), 'Controller');
  return { canvas, historyToolbar };
}

function messages() {
  const feedback = element('feedback');
  let timer: number | undefined;
  new MutationObserver((records) => {
    const target = records
      .reverse()
      .find(
        ({ target: item }) =>
          item instanceof HTMLElement &&
          item.parentElement === feedback &&
          !item.hidden &&
          item.textContent,
      )?.target;
    if (!(target instanceof HTMLElement)) return;
    for (const child of feedback.children) child.classList.toggle('older', child !== target);
    window.clearTimeout(timer);
    feedback.classList.add('visible');
    timer = window.setTimeout(
      () => feedback.classList.remove('visible'),
      target.classList.contains('problem') ? 10000 : 3500,
    );
  }).observe(feedback, { childList: true, subtree: true });
  const notes = element('notices'),
    trigger = button('d-notices');
  function toggle(open: boolean) {
    notes.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) button('d-closeNotes').focus();
  }
  function close() {
    toggle(false);
    trigger.focus();
  }
  trigger.onclick = () => toggle(!!notes.hidden);
  button('d-closeNotes').onclick = close;
  document.addEventListener('pointerdown', (e) => {
    if (e.target instanceof Element && !e.target.closest('#notices,#d-notices')) toggle(false);
  });
  notes.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };
  return () => {
    const warnings = $('warnings');
    const layout = Number(warnings.dataset['layout']),
      hardware = Number(warnings.dataset['hardware']);
    const alert = warnings.classList.contains('problem');
    trigger.classList.toggle('attention', alert);
    const text = layout
      ? layout + ' layout warning' + (layout === 1 ? '' : 's')
      : hardware
        ? hardware + ' hardware note' + (hardware === 1 ? '' : 's')
        : alert
          ? 'Review notices'
          : 'Planning notes';
    trigger.replaceChildren(icon(alert ? 'alert' : 'info'), text);
    trigger.title = layout + ' layout warnings · ' + hardware + ' hardware notices';
  };
}

export function initializeDesktop(
  view: Viewport,
  state: () => WorkspaceState,
  updateArt: (pattern: PanelPattern) => void,
  busy: () => boolean,
  redraw: () => void,
  load: (design: Design) => void,
) {
  const { canvas, historyToolbar } = mount(view);
  const dock = initializeDock(updateArt);
  const notices = messages();
  const measure = createMeasure(() => state().design);
  const small = matchMedia('(max-width:780px)');
  let multi = false;
  const hint = element('hint');
  function updateHint() {
    const mode = measure.active
      ? 'measure'
      : view.panMode
        ? 'pan'
        : state().temporary
          ? multi
            ? 'multi'
            : 'temporary'
          : small.matches
            ? 'touch'
            : 'select';
    if (hint.dataset['mode'] === mode) return;
    hint.dataset['mode'] = mode;
    if (mode === 'touch') hint.textContent = 'Tap to select · Drag to move';
    else if (mode === 'select') {
      hint.replaceChildren(
        'Drag to move   ·   ',
        shortcut('shiftClick'),
        ' to select several   ·   ',
        shortcut('nudge'),
        ' to nudge',
      );
    } else {
      if (mode === 'temporary')
        hint.replaceChildren(shortcut('shiftClick'), ' to adjust the selection');
      else
        hint.textContent =
          mode === 'measure'
            ? 'Click again to start a new measurement'
            : mode === 'pan'
              ? 'Drag to pan or use View → Pan'
              : 'Click controls to add or remove them';
      hint.append('   ·   ', shortcut('escape'), ' to finish');
    }
  }
  const pressed = (id: string, on: boolean) =>
    button('d-' + id).setAttribute('aria-pressed', String(on));
  const syncViews = viewSwitcher(
    element('views'),
    'Panel view',
    [
      ['layout', 'Appearance'],
      ['drill', 'Hole centers'],
      ['clearance', 'Underside'],
    ],
    (target) => {
      if (busy() || target === $('view').value) return;
      if (target === '3d') {
        measure.set(false);
        if (view.panMode) view.panButton.click();
      }
      $('view').value = target;
      $('view').dispatchEvent(new Event('change', { bubbles: true }));
      viewChanged();
    },
  );
  function viewChanged() {
    syncViews($('view').value === '3d' ? '3d' : drawingMode());
    const temp = state().temporary !== null;
    if (!temp) multi = false;
    const tool = measure.active ? 'measure' : view.panMode ? 'pan' : temp ? 'multi' : 'select';
    document.body.dataset['tool'] = tool;
    for (const id of ['select', 'multi', 'measure', 'pan']) pressed(id, id === tool);
    pressed('grid', $('grid').checked);
    pressed('guides', view.guidesVisible);
    button('d-pan').disabled = view.panButton.disabled;
    element('toolnote').textContent = $('view').selectedOptions[0]?.textContent ?? '';
    element('magnify').textContent = view.level.textContent;
    updateHint();
    measure.render();
  }
  function refresh() {
    const data = state();
    const { design, part, temporary } = data;
    viewChanged();
    dock.refresh(data, multi);
    element('dimensions').textContent =
      shown(design.panel.width) + ' × ' + shown(design.panel.depth) + ' ' + units();
    element('totals').textContent =
      design.parts.length +
      (design.parts.length === 1 ? ' control  ·  ' : ' controls  ·  ') +
      design.groups.length +
      (design.groups.length === 1 ? ' group' : ' groups');
    element('picked').textContent = temporary
      ? temporary.length + ' selected'
      : (part?.label ?? 'No selection');
    button('d-multi').disabled = !design.parts.length;
    button('d-transform').disabled = $('transform-selection').disabled;
    notices();
  }
  function leave() {
    measure.set(false);
    multi = false;
    if (view.panMode) view.panButton.click();
    if (state().temporary) $('multi-select').click();
  }
  function activate(tool: string) {
    if (busy()) return;
    if ((tool === 'measure' || tool === 'pan') && $('view').value === '3d')
      element('views').querySelector<HTMLButtonElement>('[data-view="layout"]')?.click();
    const wasPan = view.panMode,
      wasMulti = !!state().temporary,
      wasMeasuring = measure.active;
    leave();
    if (tool === 'pan' && !wasPan) view.panButton.click();
    if (tool === 'measure' && !wasMeasuring) measure.set(true);
    if (tool === 'multi' && !wasMulti) {
      multi = true;
      $('multi-select').click();
      dock.selected();
    }
    refresh();
  }
  for (const key of ['select', 'multi', 'measure', 'pan', 'clear'])
    button('d-' + key).onclick = () => activate(key);
  button('d-guides').onclick = () => view.toggleGuides();
  for (const [key, control] of [
    ['help', $('keyboard-shortcuts')],
    ['grid', $('grid')],
    ['clearance', $('planning-clearances')],
    ['transform', $('transform-selection')],
    ['motion', $('transform-selection')],
    ['group', $('group-selection')],
    ['decals', $('panel-decals')],
  ] as const)
    button('d-' + key).onclick = () => {
      control.click();
      viewChanged();
    };
  for (const [key, section] of [
    ['add', 'controls'],
    ['controls', 'controls'],
    ['art', 'artwork'],
    ['artwork', 'artwork'],
  ] as const) {
    button('d-' + key).onclick = () => {
      if (measure.active || view.panMode) activate('select');
      dock.show(section);
    };
  }
  button('d-guide').onclick = () => {
    window.open('./docs/', '_blank', 'noopener,noreferrer');
  };
  button('d-mode').onclick = () => {
    const target = document.documentElement.dataset['theme'] === 'dark' ? 'light' : 'dark';
    $('theme-mode')
      .querySelector<HTMLButtonElement>('button[data-mode="' + target + '"]')
      ?.click();
  };
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || !$('layout').contains(e.target instanceof Node ? e.target : null))
        return;
      if (measure.active) {
        e.preventDefault();
        e.stopPropagation();
        measure.add(e);
        return;
      }
      if (componentTarget(e) && !view.panMode) dock.selected(false);
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (
        element('desk').matches('.cabinet,.artwork') ||
        document.querySelector('dialog[open]') ||
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        busy() ||
        e.altKey
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        $('save').click();
        return;
      }
      if (
        e.ctrlKey ||
        e.metaKey ||
        (e.target instanceof Element &&
          e.target.closest(
            'textarea,input,select,[contenteditable],#flyout,#palette-picker,#studio-options',
          ))
      )
        return;
      if (measure.active && componentTarget(e) && ['Enter', ' '].includes(e.key)) {
        e.preventDefault();
        measure.add(e);
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'm' || k === 'v' || (k === 'escape' && (measure.active || view.panMode))) {
        e.preventDefault();
        activate(k === 'm' ? 'measure' : 'select');
      }
    },
    true,
  );
  element('surface').textContent = 'Top panel';
  const subject = document.createElement('button');
  subject.id = 'studio-subject';
  subject.type = 'button';
  subject.title = 'Workspace subject';
  setSubject(subject, 'Controller');
  element('quick').prepend(subject);
  let cabinet:
    Awaited<ReturnType<typeof import('./cabinet-studio.mjs').installCabinet>> | undefined;
  let art: Awaited<ReturnType<typeof import('./art-studio.mjs').installArtwork>> | undefined;
  let pendingCabinet: import('./cabinet-model.mjs').Cabinet | undefined;
  async function cabinetEditor() {
    return (cabinet ??= await (
      await import('./cabinet-studio.mjs')
    ).installCabinet(
      () => state().design,
      subject,
      historyToolbar,
      (a, b) => art?.disappearing(a, b) ?? [],
      () => art?.wiring,
      (trace) => void enter('Wiring', false, trace),
      () => art?.assemblyProject,
      (target) => void enter(target, false, undefined, false, true),
      (next) => art?.applyProjectSwitch(next),
    ));
  }
  async function enter(
    name: string,
    fresh = false,
    trace?: import('./electronics-project.mjs').Trace,
    browse = false,
    fromWorkshop = false,
  ) {
    if (busy() || subject.disabled) return;
    const projectStudio = name === 'Project Studio';
    if (projectStudio && art?.active) return art.studio();
    if (projectStudio) name = 'Artwork';
    subject.disabled = true;
    try {
      if (art?.active) art.leave();
      if (cabinet?.active) cabinet.leave();
      if (name === 'Cabinet') {
        const editor = await cabinetEditor();
        if (pendingCabinet) {
          editor.replace(pendingCabinet);
          pendingCabinet = undefined;
        }
        await editor.open(fresh, browse);
      }
      if (name === 'Artwork' || name === 'Budget' || name === 'Wiring') {
        art ??= await (
          await import('./art-studio.mjs')
        ).installArtwork(
          subject,
          historyToolbar,
          (project, restored) => {
            load(project.design);
            // A portable archive can be opened offline before Cabinet is loaded.
            if (!cabinet) pendingCabinet = restored;
            else if (!restored) cabinet.clear();
            else if (restored !== cabinet.current) cabinet.replace(restored, true);
          },
          (target) => void enter(target),
        );
        await art.open(
          state().design,
          pendingCabinet ?? cabinet?.current,
          name,
          trace,
          fromWorkshop,
        );
        if (projectStudio) art.studio();
      }
    } catch {
      announce(
        $('status'),
        'Could not open ' + name + '. Check your connection and try again.',
        true,
      );
    } finally {
      subject.disabled = false;
      if (name === 'Controller') subject.focus();
    }
  }
  const browseButton = button('browse-cabinets');
  browseButton.prepend(glyph(studioIcons.cabinet));
  browseButton.onclick = () => void enter('Cabinet', true, undefined, true);
  const resume = button('resume-cabinet');
  resume.onclick = () => void enter('Cabinet');
  function offerCabinet(label: string, revision?: number) {
    resume.hidden = false;
    resume.replaceChildren(
      glyph(studioIcons.project),
      'Resume ' + label + (revision ? ' · Local revision ' + revision : ''),
    );
  }
  // Avoid loading any cabinet geometry on a first visit. A resume offer is
  // informational only. Opening still validates the complete stored document.
  async function localCabinet() {
    if (!globalThis.indexedDB || (indexedDB.databases && !(await indexedDB.databases()).length))
      return;
    const { savedCabinetLabel } = await import('./enclosure-storage.mjs');
    const saved = await savedCabinetLabel();
    if (cabinet?.current || pendingCabinet) return;
    if (saved) offerCabinet(saved.label, saved.generation);
    else resume.hidden = true;
  }
  void localCabinet().catch(() => {
    /* Optional when browser storage is unavailable. */
  });
  new MutationObserver(() => {
    const active = pendingCabinet ?? cabinet?.current;
    if (subject.textContent === 'Controller') {
      if (active) offerCabinet(active.label);
      else {
        // Keep the last valid offer available while the on-device lookup
        // refreshes. Opening it still validates the full cabinet.
        void localCabinet().catch(() => {
          /* Optional offline storage. */
        });
      }
    }
  }).observe(subject, { childList: true });
  initializeMenus(
    dock.show,
    view.arrows,
    () => {
      void enter('Cabinet', true);
    },
    (name) => {
      void enter(name);
    },
    () => (art?.active ? art.menus : cabinet?.active ? cabinet.menus : undefined),
  );
  small.addEventListener('change', () => {
    // The model resizes itself. Rebuilding it would reset lid travel and conflict inspection.
    if (!busy() && $('view').value !== '3d') redraw();
    viewChanged();
  });
  refresh();
  return {
    refresh,
    notices,
    viewChanged,
    selected: dock.selected,
    get multi() {
      return multi;
    },
  };
}
