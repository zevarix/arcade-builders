import { showDialog, $ } from './dom.mjs';
import { button, element } from './desktop-dom.mjs';
import type { Panel } from './desktop-inspector.mjs';
import { shortcut } from './keycaps.mjs';

export interface Command {
  label: string;
  run: () => void;
  enabled?: () => boolean;
  hint?: string | HTMLElement;
  planar?: boolean;
}

const command = (
  label: string,
  control: HTMLButtonElement,
  hint: string | HTMLElement = '',
): Command => ({
  label,
  run: () => control.click(),
  enabled: () => !control.disabled,
  hint,
});
const tool = (label: string, id: string, hint: string | HTMLElement = '') =>
  command(label, button('d-' + id), hint);
const external = (url: string) => () => {
  window.open(url, '_blank', 'noopener,noreferrer');
};

export function initializeMenus(
  show: (panel: Panel) => void,
  panButtons: HTMLButtonElement[],
  cabinet: () => void,
  activeMenus: () => Record<string, Command[]> | undefined,
) {
  const flyout = element('flyout');
  const zoom = (label: string, id: string, modelId: string): Command => {
    const target = () => document.getElementById('model-' + modelId) ?? button(id);
    return { label, run: () => target().click(), enabled: () => !target().matches(':disabled') };
  };
  const groups: Record<string, (Command | null)[]> = {
    File: [
      command('Projects…', $('project-library')),
      command('Open design…', $('import')),
      command('Save JSON', $('save'), shortcut('save')),
      command('Share design…', $('share-design')),
      null,
      { label: 'New cabinet…', run: cabinet },
      command('Plan enclosure…', $('plan-enclosure')),
      command('Plan dock…', $('plan-dock')),
      { label: 'Browse examples', run: external('./examples/index.html') },
      command('Reset design…', $('reset')),
    ],
    Edit: [
      command('Undo', $('undo'), shortcut('undo')),
      command('Redo', $('redo'), shortcut('redo')),
      null,
      command('Edit selected', $('edit-selected'), shortcut('edit')),
      command('Duplicate', $('duplicate'), shortcut('duplicate')),
      command('Remove', $('remove'), shortcut('remove')),
    ],
    Insert: [
      tool('Add control', 'controls'),
      command('Joystick', $('add-stick')),
      command('Generic button', $('add-button')),
      command('Generic auxiliary', $('add-aux')),
      command('Auxiliary · 24 mm', $('add-compact-aux')),
      command('Trackball', $('add-trackball')),
      command('Spinner', $('add-spinner')),
      null,
      tool('Panel artwork', 'artwork'),
      command('Text, shapes & emoji…', $('panel-decals')),
      command('Image artwork…', $('panel-image')),
    ],
    Arrange: [
      tool('Temporary selection', 'multi', shortcut('shiftClick')),
      command('Group selection…', $('group-selection')),
      command('Transform…', $('transform-selection')),
      { label: 'Groups', run: () => show('groups') },
      command('Console presets…', $('console-presets')),
    ],
    View: [
      { label: 'Panel settings', run: () => show('panel') },
      tool('Toggle inspector', 'inspector'),
      tool('Switch light / dark', 'mode'),
      { ...tool('Grid', 'grid'), planar: true },
      { ...tool('Rulers & center guides', 'guides'), planar: true },
      tool('Planning clearances…', 'clearance'),
      tool('Planning notices', 'notices'),
      null,
      zoom('Zoom in', 'zoom-in', 'in'),
      zoom('Zoom out', 'zoom-out', 'out'),
      zoom('Fit panel', 'fit-view', 'reset'),
      ...panButtons.map((b) => ({ ...command(b.textContent, b), planar: true })),
    ],
    Export: [
      command('SVG', $('export'), 'Vector artwork'),
      command('PNG', $('export-png'), 'Preview image'),
      command('PDF build plan', $('export-pdf'), 'Drill table & parts'),
      command('Actual-size PDF…', $('print-actual'), 'Print at 100%'),
      command('CAD DXF…', $('export-dxf'), 'Layered drawing'),
      command('Project archive', $('export-archive'), 'ZIP with assets'),
      command('Save JSON', $('save'), shortcut('save')),
    ],
    Help: [
      tool('Keyboard shortcuts', 'help'),
      tool('Handbook', 'guide'),
      { label: 'Troubleshooting', run: external('./docs/studio/troubleshooting/') },
      {
        label: 'About Arcade Builders',
        run: () => {
          const dialog = element('aboutdesk');
          if (dialog instanceof HTMLDialogElement) showDialog(dialog);
        },
      },
    ],
  };
  const anchors: HTMLButtonElement[] = [];
  let active: HTMLButtonElement | undefined;
  function close(focus = false) {
    const previous = active;
    active = undefined;
    flyout.hidden = true;
    previous?.setAttribute('aria-expanded', 'false');
    if (focus) previous?.focus();
  }
  for (const [label, commands] of Object.entries(groups)) {
    const anchor = document.createElement('button');
    anchor.id = 'menu-' + label;
    anchor.textContent = label;
    anchor.setAttribute('aria-expanded', 'false');
    anchor.setAttribute('aria-controls', 'flyout');
    anchors.push(anchor);
    element('menus').append(anchor);
    function open() {
      if (active === anchor) {
        close(true);
        return;
      }
      close();
      active = anchor;
      anchor.setAttribute('aria-expanded', 'true');
      flyout.replaceChildren();
      for (const item of activeMenus()?.[label] ?? commands) {
        if (!item) {
          flyout.append(document.createElement('hr'));
          continue;
        }
        if (item.planar && $('view').value === '3d') continue;
        const b = document.createElement('button');
        b.textContent = item.label;
        b.disabled = item.enabled?.() === false;
        if (item.hint) {
          const hint = document.createElement('small');
          hint.append(item.hint);
          b.append(hint);
        }
        b.onclick = () => {
          close(true);
          item.run();
        };
        flyout.append(b);
      }
      const r = anchor.getBoundingClientRect();
      flyout.hidden = false;
      flyout.style.top = r.bottom + 3 + 'px';
      flyout.style.maxHeight = innerHeight - r.bottom - 11 + 'px';
      flyout.style.left = Math.max(6, Math.min(r.left, innerWidth - flyout.offsetWidth - 8)) + 'px';
      flyout.querySelector<HTMLButtonElement>('button:enabled')?.focus();
    }
    anchor.onclick = open;
    anchor.onkeydown = (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        open();
      }
    };
  }
  flyout.onkeydown = (e) => {
    if (!active) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const available = anchors.filter((b) => b.getClientRects().length > 0);
      available
        .at((available.indexOf(active) + (e.key === 'ArrowLeft' ? -1 : 1)) % available.length)
        ?.click();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      close(true);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const items = Array.from(flyout.querySelectorAll<HTMLButtonElement>('button:enabled'));
      const index = items.findIndex((b) => b === document.activeElement);
      const next =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? -1
            : (index + (e.key === 'ArrowDown' ? 1 : -1)) % items.length;
      items.at(next)?.focus();
    }
  };
  const outside = (e: Event) => {
    if (active && e.target instanceof Element && !e.target.closest('#menus,#flyout')) close();
  };
  document.addEventListener('pointerdown', outside);
  document.addEventListener('focusin', outside);
  window.addEventListener('resize', () => close());
}
