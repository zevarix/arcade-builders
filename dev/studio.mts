import { desktopLayout } from '../editor/desktop-layout.mjs';
import { initializeSelectMenus } from '../editor/select-menu.mjs';

// dom.mts validates the real editor markup on import. Mount just its inert
// markup for registration, then keep only the controls used by this page.
const response = await fetch('../index.html');
if (!response.ok) throw Error('Could not load the studio controls.');
const source = new DOMParser().parseFromString(await response.text(), 'text/html');
const shell = source.querySelector('.shell');
if (!(shell instanceof HTMLElement) || shell.querySelector('script'))
  throw Error('Unexpected studio markup.');
shell.hidden = shell.inert = true;
document.body.append(shell);
const { $ } = await import('../editor/dom.mjs');
const {
  announce,
  button,
  choiceField,
  decimalInput,
  element,
  fieldGrid,
  iconAction,
  inspectorFields,
  inspectorTabs,
  labeledField,
  readDecimal,
  viewSwitcher,
} = await import('../editor/desktop-dom.mjs');
const { showConfirmation } = await import('../editor/confirmation.mjs');
const workspace = $('workspace');
workspace.replaceChildren(element('desk'));
document.body.replaceChildren(workspace);
initializeSelectMenus();

const mode = $('theme-mode');
element('mode-slot').append(mode);
const modes = mode.querySelectorAll<HTMLButtonElement>('button[data-mode]');
function theme(active: string) {
  document.documentElement.dataset['theme'] = active;
  for (const b of modes) b.ariaPressed = String(b.dataset['mode'] === active);
}
for (const b of modes) b.onclick = () => theme(b.dataset['mode'] ?? 'light');
theme('light');
mode.dataset['ready'] = 'true';

function status(message: string) {
  announce(element('sample-status'), message);
}
const views = [
  ['layout', 'Appearance'],
  ['drill', 'Hole centers'],
  ['clearance', 'Underside'],
] as const;
const changeView = viewSwitcher(element('views'), 'Controller view', views, (view) => {
  changeView(view);
  status(views.find(([value]) => value === view)?.[1] ?? '3D');
});
changeView('layout');

const zoomIn = button('sample-in'),
  zoomOut = button('sample-out'),
  fit = button('sample-fit');
iconAction(zoomIn, 'zoom', 'Zoom in');
iconAction(zoomOut, 'minus', 'Zoom out');
iconAction(fit, 'fit', 'Fit to view');
let zoom = 100;
function scale(value: number) {
  zoom = value;
  element('zoom-level').textContent = zoom + '%';
  zoomOut.disabled = zoom === 50;
  zoomIn.disabled = zoom === 200;
  fit.disabled = zoom === 100;
}
scale(100);
zoomIn.onclick = () => scale(zoom + 25);
zoomOut.onclick = () => scale(zoom - 25);
fit.onclick = () => scale(100);

const layout = desktopLayout();
const keys = ['panel', 'controls'] as const;
for (const key of keys) {
  const tab = layout.getElementById('tab-' + key);
  if (!tab) throw Error('Missing inspector tab.');
  element('tabs').append(tab);
}
const activate = inspectorTabs(
  keys,
  (key) => button('tab-' + key),
  (key) => element('pane-' + key),
  () => status('Use the arrow keys to switch inspector tabs.'),
);

const width = decimalInput($('width'));
width.required = true;
width.setAttribute('aria-describedby', 'cab-message');
const warning = $('warnings');
element('warning-slot').append(warning);
function validateWidth() {
  const valid = width.validity.valid;
  width.ariaInvalid = String(!valid);
  announce(
    element('cab-message'),
    valid ? 'Width is in range.' : 'Enter a width from 4 to 60 inches.',
    !valid,
  );
}
width.oninput = validateWidth;
button('focus-width').onclick = () => {
  activate('panel');
  width.focus();
};

const depth = decimalInput();
depth.placeholder = 'Unknown';
depth.setAttribute('aria-describedby', warning.id);
function validateDepth() {
  const value = readDecimal(depth, null);
  const invalid = value === undefined || (value !== null && value <= 0);
  depth.ariaInvalid = String(invalid);
  announce(
    warning,
    value === null
      ? 'Depth is unknown. Measure the panel before cutting.'
      : invalid
        ? 'Enter a positive depth.'
        : 'Depth entered.',
    value === null || invalid,
  );
}
depth.oninput = validateDepth;
function examples() {
  const { note } = inspectorFields(
    () => status('Sample updated.'),
    (title) => status('Check ' + title + '.'),
  );
  width.value = '64';
  validateWidth();
  depth.value = '';
  validateDepth();
  const layoutChoice = choiceField(
    'sample-layout',
    'Control layout for the second player station',
    [
      ['six', 'Six buttons with separate Start and Select controls'],
      ['eight', 'Eight buttons'],
    ],
    'six',
    () => status('Layout changed.'),
  );
  layoutChoice.className = 'wide';
  element('sample-panel').replaceChildren(
    fieldGrid(labeledField('Width', width), labeledField('Depth', depth), layoutChoice),
  );
  element('sample-name').textContent = 'Start';
  const diameter = decimalInput($('part-diameter'));
  diameter.disabled = true;
  diameter.value = '1.25';
  element('sample-controls').replaceChildren(
    fieldGrid(
      note('Button label', 'Start', (text) => {
        element('sample-name').textContent = text || 'Control details';
      }),
      labeledField('Diameter (in)', diameter),
    ),
  );
  activate('panel');
}
examples();

const reset = button('reset-sample');
reset.onclick = () => {
  const dialog = document.createElement('dialog');
  const title = document.createElement('h1');
  title.id = 'sample-title';
  title.textContent = 'Reset sample fields?';
  dialog.setAttribute('aria-labelledby', title.id);
  dialog.append(title, 'This restores the starting measurements, layout and button label.');
  workspace.append(dialog);
  showConfirmation(dialog, {
    label: 'Reset fields',
    confirmId: 'sample-confirm',
    fallback: () => reset,
    apply() {
      examples();
      status('Sample fields reset.');
    },
  });
};
