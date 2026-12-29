import { $, units, showDialog, loadStyles } from './dom.mjs';
import { element, glyph, studioIcons } from './desktop-dom.mjs';
import { command } from './desktop-menu.mjs';
import type { CabinetHistory } from './cabinet-history.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { cabinetGeometry, geometryChange, type GeometryLayer } from './cabinet-geometry.mjs';
export { node, para, heading, aria, action, form };
function node<K extends keyof HTMLElementTagNameMap>(tag: K, id = '', text = '') {
  const e = document.createElement(tag);
  if (id) e.id = 'cab-' + id;
  if (text) e.textContent = text;
  return e;
}
const para = (text = '', id = '') => node('p', id, text);
const heading = (text: string) => node('h2', '', text);
const aria = (e: Element, label: string) => e.setAttribute('aria-label', label);
function action(id: string, text: string, fn: () => void) {
  const b = node('button', id, text);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
function form(title: string, details: string) {
  const dialog = node('dialog');
  dialog.className = 'cab-dialog';
  const heading = node('h1', 'heading', title);
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.append(heading, para(details));
  $('workspace').append(dialog);
  return dialog;
}

export function outlineTools(
  toolbar: HTMLElement,
  saveButton: HTMLButtonElement,
  controls: HTMLElement,
  timeline: CabinetHistory,
  read: () => Cabinet | undefined,
  jump: (index: number) => void,
  task: (fn: () => Promise<void>) => void,
  commit: (c: Cabinet, confirmed: boolean, label: string) => void,
  editControls: () => void,
  say: (s: string, problem: boolean) => void,
) {
  const compact = node('div', 'compact');
  element('menus').append(compact);
  const small = matchMedia('(max-width: 520px)');
  function placeActions() {
    saveButton.textContent = small.matches ? 'Save' : 'Save cabinet';
    aria(saveButton, 'Save cabinet');
    (small.matches ? compact : toolbar).prepend(controls, saveButton);
    compact.hidden = !small.matches;
  }
  small.addEventListener('change', placeActions);
  placeActions();
  const rail = node('nav', 'rail');
  aria(rail, 'Cabinet tools');
  element('stage').before(rail);
  function tool(id: string, label: string, title: string, icon: string, run: () => void) {
    const b = action(id, label, run);
    b.prepend(glyph(icon));
    aria(b, title);
    b.title = title;
    b.setAttribute('aria-haspopup', 'dialog');
    rail.append(b);
    return b;
  }
  let styled = false;
  function editPath(layer: GeometryLayer) {
    const current = read();
    if (!current) return;
    const g = cabinetGeometry(current);
    if (!g) return say('Complete the shell width, side stock and ledge to edit outlines.', true);
    task(async () => {
      const [{ openOutlineEditor }] = await Promise.all([
        import('./outline-editor.mjs'),
        styled ? undefined : loadStyles('./outline-editor.css'),
      ]);
      styled = true;
      if (read() === current)
        openOutlineEditor(current, g, layer, units(), (next, label) => {
          if (read() !== current)
            throw Error('Cabinet changed. Reopen Geometry Studio to continue.');
          commit(geometryChange(current, next), false, label);
        });
    });
  }
  const sideTool = tool(
      'outline-side',
      'Side',
      'Edit cabinet side outline',
      studioIcons.cabinet,
      () => editPath('side'),
    ),
    boxTool = tool(
      'outline-box',
      'Box',
      'Edit controller box outline',
      'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10',
      () => editPath('box'),
    ),
    topTool = tool(
      'outline-top',
      'Top',
      'Edit controller top outline',
      'M5 5h14l3 10-5 4H7l-5-4zM8 10h.2m3 0h.2m3 0h.2',
      () => editPath('top'),
    );
  const divider = node('span');
  divider.className = 'divider';
  rail.append(divider);
  const playerTool = tool(
      'edit-players',
      'Controls',
      'Edit cabinet controls',
      studioIcons.controller,
      editControls,
    ),
    historyTool = tool(
      'edit-history',
      'History',
      'Cabinet edit history',
      'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l3 2',
      showHistory,
    );
  function showHistory() {
    if (!read()) return;
    const d = form(
      'Cabinet edit history',
      'Jump to a step in this session. A new edit replaces the steps ahead. Saved revisions stay in Revisions.',
    );
    d.id = 'cab-timeline';
    const list = node('ol');
    for (const [i, entry] of timeline.entries.entries()) {
      const li = node('li');
      const current = i === timeline.index;
      const b = action('step-' + i, entry.label, () => {
        d.close();
        jump(i);
      });
      if (current) {
        b.setAttribute('aria-current', 'step');
        b.autofocus = true;
      }
      b.append(node('small', '', current ? 'Current' : i > timeline.index ? 'Redo' : 'Undo'));
      li.append(b);
      list.append(li);
    }
    d.append(list);
    d.onclose = () => d.remove();
    showDialog(d);
    d.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  const outlineCommands = [historyTool, sideTool, boxTool, topTool].map((b) => command(b.title, b));
  return { compact, playerTool, outlineCommands };
}
