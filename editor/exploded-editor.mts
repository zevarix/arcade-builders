import type { Cabinet } from './cabinet-model.mjs';
import type { Unit } from './plan-document.mjs';
import { $, showDialog } from './dom.mjs';
import { labeledField } from './desktop-dom.mjs';
import { download } from './downloads.mjs';
import { node, button } from './legend-elements.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import { guide } from './exploded-model.mjs';
import { diagram, guideNote, guidePage } from './exploded-view.mjs';

function slider(min: number, max: number, value: number) {
  const input = node('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.value = String(value);
  input.style.cssText =
    'width:100%;display:block;padding:0;min-height:32px;accent-color:var(--ink)';
  return input;
}

export async function openExploded(c: Cabinet, unit: Unit, trigger: HTMLButtonElement) {
  const { doc, digest } = await cabinetSnapshot(c);
  if (document.getElementById('assembly-guide') || !trigger.isConnected) return;
  const g = guide(doc, unit);
  const dialog = node('dialog'),
    title = node('h1', '', 'Assembly guide'),
    body = node('div', 'dialog-body');
  dialog.id = 'assembly-guide';
  title.id = 'assembly-guide-title';
  dialog.setAttribute('aria-labelledby', title.id);
  dialog.style.width = 'min(96vw, 67rem)';
  body.style.overflowWrap = 'anywhere';
  const grid = node('div'),
    left = node('div'),
    right = node('div'),
    canvas = node('div');
  grid.style.cssText =
    'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,21rem),1fr));align-items:start;gap:1.2rem';
  left.style.minWidth = right.style.minWidth = '0';
  canvas.id = 'assembly-view';
  canvas.style.cssText = 'touch-action:pan-y;user-select:none;cursor:grab';
  const separation = slider(0, 100, 86),
    yaw = slider(-180, 180, 32);
  const pick = node('select'),
    stage = node('select');
  stage.id = 'assembly-step';
  pick.id = 'assembly-part';
  stage.style.cssText = pick.style.cssText =
    'display:block;width:100%;min-width:0;margin-block:0.25rem 0.6rem';
  const note = node('p'),
    status = node('p'),
    checks = node('ul');
  status.setAttribute('role', 'status');
  status.style.cssText =
    'background:var(--panel);border-left:3px solid var(--ink);padding:.6rem .85rem';
  const isolate = node('input'),
    isolateLabel = node('label', 'check');
  isolate.type = 'checkbox';
  isolateLabel.style.cssText = 'display:flex;align-items:center;gap:.5rem;min-height:44px';
  isolateLabel.append(isolate, 'Show selected part only');
  const prev = button('Previous', () => move(stage.selectedIndex - 1)),
    next = button('Next', () => move(stage.selectedIndex + 1));
  const save = button(
    'Save printable guide',
    () => download(guidePage(g, doc.label, digest), 'text/html', 'assembly-guide.html'),
    'primary',
  );
  const reset = button('Reset view', () => {
    separation.value = '86';
    yaw.value = '32';
    isolate.checked = false;
    draw();
  });
  for (const [i, s] of g.steps.entries()) {
    const text = i + 1 + ' · ' + s.title;
    stage.add(new Option(text, String(i)));
    const group = node('optgroup');
    group.label = text;
    for (const p of s.parts) group.append(new Option(p.code + ' · ' + p.name, p.code));
    if (s.parts.length) pick.append(group);
  }
  function draw() {
    separation.setAttribute('aria-valuetext', separation.value + ' percent');
    yaw.setAttribute('aria-valuetext', yaw.value + ' degrees');
    const markup = diagram(
      g,
      separation.valueAsNumber,
      yaw.valueAsNumber,
      [pick.value],
      isolate.checked,
    );
    const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
    svg.setAttribute('style', 'display:block;width:100%;max-height:44vh');
    canvas.replaceChildren(svg);
  }
  function move(i: number, code?: string) {
    const s = g.steps[i];
    if (!s) return;
    stage.selectedIndex = i;
    pick.value = code ?? s.parts[0]?.code ?? '';
    const p = s.parts.find((v) => v.code === pick.value);
    prev.disabled = i === 0;
    next.disabled = i === g.steps.length - 1;
    note.textContent = s.action;
    status.textContent = p
      ? p.code + ' · ' + p.name + ' · ' + p.detail
      : 'Check the missing measurements below.';
    isolate.disabled = !p?.faces.length;
    if (isolate.disabled) isolate.checked = false;
    checks.replaceChildren(...s.checks.map((text) => node('li', '', text)));
    checks.hidden = !s.checks.length;
    draw();
  }
  function select(code: string) {
    move(
      g.steps.findIndex((s) => s.parts.some((p) => p.code === code)),
      code,
    );
  }
  stage.onchange = () => move(stage.selectedIndex);
  pick.onchange = () => select(pick.value);
  isolate.onchange = draw;
  separation.oninput = yaw.oninput = draw;
  let drag:
    | {
        pointer: number;
        x: number;
        y: number;
        start: number;
        code: string | undefined;
        turned: boolean;
      }
    | undefined;
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    drag = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: yaw.valueAsNumber,
      code:
        e.target instanceof Element
          ? (e.target.closest('[data-piece]')?.getAttribute('data-piece') ?? undefined)
          : undefined,
      turned: false,
    };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (e.pointerId !== drag?.pointer) return;
    if (!drag.turned && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.turned = true;
    yaw.value = String(Math.round(drag.start + (e.clientX - drag.x) / 2));
    draw();
  };
  canvas.onpointerup = (e) => {
    if (e.pointerId !== drag?.pointer) return;
    if (!drag.turned && drag.code && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5)
      select(drag.code);
    drag = undefined;
  };
  canvas.onlostpointercapture = canvas.onpointercancel = () => {
    drag = undefined;
  };
  const actions = node('div', 'actions'),
    nav = node('div', 'actions');
  actions.append(reset, isolateLabel);
  nav.append(prev, next);
  left.append(
    canvas,
    node('p', '', 'Select a part or drag sideways to orbit.'),
    labeledField('Separation', separation),
    labeledField('Orbit', yaw),
    actions,
  );
  right.append(
    labeledField('Assembly step', stage),
    nav,
    note,
    labeledField('Inspect part', pick),
    status,
    checks,
    save,
  );
  const service = node('details');
  service.style.marginBlock = '1rem';
  service.append(
    node('summary', '', 'Service and reassembly'),
    ...g.service.map((line) => node('p', '', line)),
  );
  grid.append(left, right);
  body.append(
    node('p', '', doc.label + ' · ' + digest.slice(0, 12) + ' · Shell ' + g.outside),
    grid,
    service,
    node('p', '', guideNote),
  );
  dialog.append(title, body);
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      trigger.focus();
    },
    { once: true },
  );
  $('workspace').append(dialog);
  move(0);
  showDialog(dialog);
}
