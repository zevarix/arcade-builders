import type { ArtProject } from './art-model.mjs';
import type { Wiring } from './wire-model.mjs';
import type { Unit } from './plan-document.mjs';
import { $, loadStyles, showDialog } from './dom.mjs';
import { node, button } from './legend-elements.mjs';
import { controllerHardware } from './controller-hardware.mjs';
import { controllerLive } from './controller-live.mjs';
import { controllerGuide } from './controller-guide.mjs';

let styles: Promise<void[]> | undefined;
const views = {
  hardware: 'Hardware',
  install: 'Guided wiring',
  firmware: 'Firmware',
  live: 'Live tester',
};
type View = keyof typeof views;
export async function openController(
  current: () => ArtProject,
  save: (w: Wiring) => void,
  unit: Unit,
  contact: string,
) {
  const project = current();
  styles ??= Promise.all(
    ['controller', 'controller-live', 'controller-hardware', 'assembly-trace'].map((name) =>
      loadStyles('./' + name + '.css'),
    ),
  ).catch((err: unknown) => {
    styles = undefined;
    throw err;
  });
  await styles;
  const trigger = () => document.getElementById('wire-controller-studio');
  if (current() !== project || !trigger() || document.getElementById('controller-studio')) return;
  const dialog = node('dialog'),
    title = node('h1', '', 'Controller Studio'),
    nav = node('div', 'cs-nav'),
    body = node('div', 'dialog-body'),
    root = node('div');
  dialog.id = 'controller-studio';
  title.id = 'controller-title';
  dialog.setAttribute('aria-labelledby', title.id);
  nav.role = 'group';
  nav.ariaLabel = 'Controller views';
  let live: ReturnType<typeof controllerLive> | undefined;
  dialog.addEventListener('cancel', (event) => {
    if (live && !live.canLeave()) event.preventDefault();
  });
  let active: View = 'hardware';
  // The same physical contact identifies the lead across panels and player groups.
  const cursor = { contact };
  const buttons = new Map<View, HTMLButtonElement>();
  const keys = ['hardware', 'install', 'firmware', 'live'] as const;
  for (const key of keys) {
    const b = button(views[key], () => show(key));
    b.id = 'controller-tab-' + key;
    b.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const i =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? keys.length - 1
            : (keys.indexOf(key) + keys.length + (e.key === 'ArrowRight' ? 1 : -1)) % keys.length;
      buttons.get(keys[i] ?? 'hardware')?.click();
    };
    nav.append(b);
    buttons.set(key, b);
  }
  function commit(w: Wiring) {
    save(w);
    render();
  }
  function render() {
    const p = current();
    if (active === 'hardware') controllerHardware(p, unit, root, commit, cursor);
    else if (active === 'live') live = controllerLive(p, unit, root);
    else
      controllerGuide(p, unit, root, commit, cursor, active, () => {
        dialog.addEventListener('close', () => document.getElementById('wire-auto')?.click(), {
          once: true,
        });
        dialog.close();
      });
  }
  function show(view: View) {
    if (root.id && active === view) {
      buttons.get(view)?.focus();
      return;
    }
    if (live && !live.canLeave()) return;
    live?.cleanup();
    live = undefined;
    root.replaceChildren();
    active = view;
    root.id = 'controller-' + view;
    for (const [key, b] of buttons) b.setAttribute('aria-pressed', String(key === view));
    render();
    body.scrollTop = 0;
    buttons.get(view)?.focus();
  }
  body.append(root);
  dialog.append(title, nav, body);
  dialog.addEventListener(
    'close',
    () => {
      live?.cleanup();
      dialog.remove();
      trigger()?.focus();
    },
    { once: true },
  );
  show('hardware');
  $('workspace').append(dialog);
  showDialog(dialog);
}
