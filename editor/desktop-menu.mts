import { initializeSelectMenus } from './select-menu.mjs';
import { showDialog, $ } from './dom.mjs';
import { button, element, destinations, glyph } from './desktop-dom.mjs';
import type { Panel } from './desktop-inspector.mjs';
import { shortcut } from './keycaps.mjs';

export interface Command {
  label: string;
  run: () => void;
  enabled?: () => boolean;
  hint?: string | HTMLElement;
  symbol?: string;
  planar?: boolean;
  checked?: boolean;
}

export const command = (
  label: string,
  control: HTMLButtonElement,
  hint: string | HTMLElement = '',
): Command => ({
  label,
  run: () => control.click(),
  enabled: () => !control.disabled,
  hint,
});
export function historyCommands(undo: HTMLButtonElement, redo: HTMLButtonElement) {
  return [command('Undo', undo, shortcut('undo')), command('Redo', redo, shortcut('redo'))];
}
const tool = (label: string, id: string, hint: string | HTMLElement = '') =>
  command(label, button('d-' + id), hint);
const external = (url: string) => () => {
  window.open(url, '_blank', 'noopener,noreferrer');
};

export function initializeMenus(
  show: (panel: Panel) => void,
  panButtons: HTMLButtonElement[],
  cabinet: () => void,
  switchWorkspace: (workspace: string) => void,
  activeMenus: () => Record<string, Command[]> | undefined,
) {
  initializeSelectMenus();
  const flyout = element('flyout');
  flyout.tabIndex = -1;
  const zoom = (label: string, id: string, modelId: string): Command => {
    const target = () => document.getElementById('model-' + modelId) ?? button(id);
    return { label, run: () => target().click(), enabled: () => !target().matches(':disabled') };
  };
  const groups: Record<string, (Command | null)[]> = {
    File: [
      command('Projects…', $('project-library'), 'Controller revisions'),
      command('Open design…', $('import'), 'Controller JSON'),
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
      ...historyCommands($('undo'), $('redo')),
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
      {
        label: 'Hardware catalog…',
        hint: 'Parts & suppliers',
        run: () => {
          void import('./catalog-browser.mjs')
            .then(({ openCatalogBrowser }) => openCatalogBrowser({ trigger: element('menu-View') }))
            .catch(() => undefined);
        },
      },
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
  for (const [label, commands] of Object.entries(groups)) {
    const anchor = document.createElement('button');
    anchor.id = 'menu-' + label;
    anchor.textContent = label;
    anchors.push(anchor);
    element('menus').append(anchor);
    bind(anchor, () => {
      const items = activeMenus()?.[label] ?? commands;
      if (label === 'File') {
        return [
          ...items,
          {
            label: 'Project Studio…',
            hint: 'Full build ZIP',
            run: () => switchWorkspace('Project Studio'),
          },
        ];
      }
      if (label === 'View' && !items.some((item) => item?.label === 'Hardware catalog…')) {
        return [
          ...items,
          null,
          {
            label: 'Hardware catalog…',
            hint: 'Parts & suppliers',
            run: () => {
              void import('./catalog-browser.mjs')
                .then(({ openCatalogBrowser }) => openCatalogBrowser({ trigger: anchor }))
                .catch(() => undefined);
            },
          },
        ];
      }
      return items;
    });
  }
  // Forward through the live toolbar so shortcut availability follows the editor,
  // including undo history and read-only storage.
  const more = document.createElement('button');
  more.id = 'studio-tools';
  more.type = 'button';
  more.textContent = 'Tools';
  element('menu-Edit').after(more);
  anchors.splice(2, 0, more);
  bind(more, () => {
    const commands = activeMenus();
    const items: Command[] = [...(commands?.['File'] ?? []), ...(commands?.['Edit'] ?? [])].filter(
      ({ label }) => /^(Save |Undo$|Redo$)/.test(label),
    );
    function choices(label: string, scope: HTMLElement | null) {
      if (scope instanceof HTMLSelectElement) {
        for (const choice of scope.options)
          items.push({
            label: label + ' · ' + choice.text,
            hint: choice.selected ? 'Current' : '',
            enabled: () => !choice.disabled && !scope.disabled,
            run: () => {
              if (choice.selected) return;
              scope.value = choice.value;
              scope.dispatchEvent(new Event('change', { bubbles: true }));
            },
          });
      }
    }
    if (element('desk').classList.contains('budget')) {
      choices('Scope', element('cost-scope'));
    } else if (element('desk').classList.contains('wiring')) {
      for (const control of element('wire-tools').querySelectorAll('button'))
        items.push(command(control.textContent, control, control.title));
      choices('Panel', document.getElementById('wire-panel'));
      choices('Zoom', document.getElementById('wire-zoom'));
    } else if (subject.textContent === 'Artwork') {
      for (const control of element('art-tools').querySelectorAll('button'))
        items.push(
          command(control.textContent, control, control.ariaPressed === 'true' ? 'Current' : ''),
        );
    }
    return items;
  });
  const subject = button('studio-subject'),
    unit = $('units');
  bind(
    subject,
    () =>
      Object.entries(destinations).map(([label, symbol]) => ({
        symbol,
        label,
        checked: subject.textContent === label,
        run: () => {
          if (subject.textContent !== label) switchWorkspace(label);
        },
      })),
    true,
  );
  bind(
    unit,
    () =>
      Object.entries({ in: 'Inches', mm: 'Millimeters' }).map(([value, label]) => ({
        label,
        checked: unit.value === value,
        run: () => {
          if (unit.value === value) return;
          unit.value = value;
          unit.textContent = label;
          unit.dispatchEvent(new Event('change', { bubbles: true }));
        },
      })),
    true,
  );
  flyout.onkeydown = (e) => {
    if (!active) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (!anchors.includes(active)) return;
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
    if (
      active &&
      e.target instanceof Element &&
      !active.contains(e.target) &&
      !e.target.closest('#menus,#flyout')
    )
      close();
  };
  document.addEventListener('pointerdown', outside);
  document.addEventListener('focusin', outside);
  window.addEventListener('resize', () => close());
  const quick = element('quick');
  const next = document.createElement('button');
  next.type = 'button';
  next.id = 'quick-next';
  next.hidden = true;
  next.setAttribute('aria-controls', quick.id);
  next.append(glyph('M9 5l7 7-7 7'));
  quick.after(next);
  const atEnd = () => quick.scrollLeft + quick.clientWidth >= quick.scrollWidth - 1;
  const direction = () => {
    const back = atEnd();
    next.classList.toggle('return', back);
    const label = back ? 'Back to toolbar start' : 'Show more tools';
    if (next.title !== label) next.ariaLabel = next.title = label;
  };
  next.onclick = () => {
    quick.scrollLeft = atEnd() ? 0 : quick.scrollLeft + quick.clientWidth * 0.75;
  };
  // Showing the arrow reserves space in the observed toolbar. Change its width after delivery.
  let frame = 0;
  const resize = new ResizeObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const fits = quick.scrollWidth <= element('desk').clientWidth + 1;
      if (next.hidden !== fits) next.hidden = fits;
      direction();
    });
  });
  const observe = () => {
    resize.disconnect();
    resize.observe(quick);
    for (const child of quick.children) resize.observe(child);
  };
  new MutationObserver(observe).observe(quick, { childList: true });
  observe();
  quick.addEventListener('scroll', () => {
    direction();
    // Revealing the workspace switch can queue a scroll before it opens.
    if (active === subject && subject.getBoundingClientRect().left !== anchorLeft) close();
  });
}

let active: HTMLButtonElement | undefined;
let anchorLeft = 0;
function close(focus = false) {
  const flyout = element('flyout');
  const previous = active;
  active = undefined;
  flyout.hidden = true;
  previous?.setAttribute('aria-expanded', 'false');
  if (focus) previous?.focus();
}
function bind(anchor: HTMLButtonElement, items: () => (Command | null)[], choice = false) {
  const flyout = element('flyout');
  if (choice) anchor.setAttribute('aria-haspopup', 'menu');
  anchor.setAttribute('aria-expanded', 'false');
  anchor.setAttribute('aria-controls', 'flyout');

  function open() {
    if (active === anchor) {
      close(true);
      return;
    }
    close();
    active = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    flyout.replaceChildren();
    if (choice) {
      flyout.setAttribute('role', 'menu');
      flyout.setAttribute('aria-labelledby', anchor.id);
    } else {
      flyout.removeAttribute('role');
      flyout.removeAttribute('aria-labelledby');
    }
    for (const item of items()) {
      if (!item) {
        flyout.append(document.createElement('hr'));
        continue;
      }
      if (item.planar && $('view').value === '3d') continue;
      const b = document.createElement('button');
      b.textContent = item.label;
      if (item.symbol) b.prepend(glyph(item.symbol));
      b.disabled = item.enabled?.() === false;
      if (item.checked !== undefined) {
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', String(item.checked));
        b.tabIndex = -1;
      }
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
    anchorLeft = r.left;
    flyout.hidden = false;
    const above = anchor === $('units');
    flyout.style.maxHeight = Math.max(0, (above ? r.top : innerHeight - r.bottom) - 11) + 'px';
    flyout.style.top = (above ? r.top - flyout.offsetHeight - 3 : r.bottom + 3) + 'px';
    const left = above ? r.right - flyout.offsetWidth : r.left;
    flyout.style.left = Math.max(6, Math.min(left, innerWidth - flyout.offsetWidth - 8)) + 'px';
    const first = flyout.querySelector<HTMLButtonElement>(
      choice ? '[aria-checked=true]' : 'button:enabled',
    );
    (first ?? flyout).focus();
  }
  anchor.onclick = open;
  anchor.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || (choice && e.key === 'ArrowUp')) {
      e.preventDefault();
      open();
    }
  };
}

export function bindChoice(anchor: HTMLButtonElement, items: () => Command[]) {
  bind(anchor, items, true);
}
