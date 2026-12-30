import { groupForPart, inspectDesign } from '../model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import {
  applyControls,
  changedTargets,
  controlDelta,
  controlTargets,
  editControl,
  playerDeck,
  targetControls,
  type ControlTarget,
} from './cabinet-controls.mjs';
import { stationChecks, stationScene } from './station-geometry.mjs';
import { decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { $, el, errorMessage, setDialogBusy, showDialog, shown, units } from './dom.mjs';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, key: string, title = '') {
  const element = document.createElement(tag);
  element.id = 'cc-' + key;
  element.textContent = title;
  return element;
}

export function openCabinetControls(
  c: Cabinet,
  preferred: string,
  trigger: Element | null,
  update: (value: Cabinet) => void,
  onCase: (index: number) => void,
) {
  const targets = controlTargets(c);
  if (!targets.length) throw Error('Add stations under Shell → Players first.');
  const dialog = node('dialog', 'dialog');
  const heading = node('h1', 'title', 'Edit cabinet controls');
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.style.width = 'min(94vw, 40rem)';
  const body = node('div', 'body');
  body.className = 'dialog-body';
  body.style.overflowWrap = 'anywhere';
  const caption = node(
    'p',
    'caption',
    c.label + ' · ' + units() + ' · Changes stay in this cabinet.',
  );
  const target = node('select', 'player'),
    part = node('select', 'part');
  for (const [i, t] of targets.entries()) {
    const option = new Option(t.label, String(i));
    target.add(option);
    if (
      preferred &&
      (t.kind === 'player' ? t.station.id : t.kind === 'mounted' ? 'mounted:' + t.slot : '') ===
        preferred
    )
      target.selectedIndex = i;
  }
  target.style.minWidth = part.style.minWidth = '0';
  const pickers = fieldGrid(labeledField('Player or panel', target), labeledField('Control', part));
  pickers.style.gridTemplateColumns = 'repeat(auto-fit, minmax(min(100%, 12rem), 1fr))';
  const plan = el('svg', {
    role: 'img',
    'aria-label': 'Panel seen from above, rear edge at the top',
    id: 'cc-preview',
  });
  plan.style.cssText = 'display:block;width:100%;height:clamp(8rem,24vh,15rem);touch-action:none';
  const tip = node('p', 'tip');
  const name = node('input', 'name'),
    color = node('input', 'color'),
    assignment = node('input', 'assignment');
  color.type = 'color';
  assignment.maxLength = 80;
  const x = decimalInput(node('input', 'x')),
    y = decimalInput(node('input', 'y')),
    diameter = decimalInput(node('input', 'diameter')),
    hole = decimalInput(node('input', 'hole'));
  const fields = fieldGrid();
  const notice = node('p', 'notice');
  notice.role = 'status';
  const reset = node('input', 'reset');
  reset.type = 'checkbox';
  const acknowledgement = labeledField('', reset);
  const warning = document.createTextNode('');
  acknowledgement.append(warning);
  acknowledgement.style.cssText = 'gap:.5rem;align-items:start';
  const apply = node('button', 'apply', 'Apply to cabinet');
  apply.className = 'primary';
  const cancel = node('button', 'cancel', 'Cancel');
  cancel.type = apply.type = 'button';
  const actions = node('div', 'actions');
  actions.className = 'actions layout-dialog-actions';
  actions.append(cancel, apply);
  body.append(caption, pickers, plan, tip, fields, notice, acknowledgement, actions);
  dialog.append(heading, body);

  let selected: ControlTarget;
  let saving = false;
  let invalid = false;
  function fail(err: unknown) {
    notice.textContent = errorMessage(err);
    notice.classList.add('problem');
    invalid = apply.disabled = true;
  }
  function render() {
    const t = targets[target.selectedIndex];
    if (!t) return;
    invalid = false;
    notice.classList.remove('problem');
    const changes = changedTargets(c, targets);
    const resets = changes.filter((v) => v.kind === 'mounted').map((v) => v.label);
    const message = resets.length
      ? 'Reset layer, hardware and lid measurements for ' +
        resets.join(', ') +
        ', plus their slot checks and removal paths. Recheck support and restraint. Saved sources stay unchanged.'
      : '';
    if (message !== warning.data) reset.checked = false;
    warning.data = message;
    acknowledgement.style.display = message ? 'flex' : 'none';
    apply.disabled = !changes.length || (!!message && !reset.checked);
    const players = t.kind === 'player' ? playerDeck(c, targets) : undefined;
    const panel = t.kind === 'player' ? players : t.design.panel;
    const width = panel?.width,
      depth = panel?.depth;
    const warnings =
      t.kind === 'player' && players
        ? stationChecks({ ...c, players })
            .filter((q) => q.level === 'conflict')
            .map((q) => q.message)
        : t.kind !== 'player'
          ? inspectDesign(t.design)
          : [];
    notice.textContent = warnings[0] ? 'Check · ' + warnings[0] : '';
    plan.replaceChildren();
    plan.style.display = width && depth ? 'block' : 'none';
    if (!width || !depth) return;
    plan.setAttribute('viewBox', [-0.5, -0.5, width + 1, depth + 1].join(' '));
    plan.append(
      el('rect', {
        width,
        height: depth,
        fill: 'var(--ground)',
        stroke: 'var(--ink-2)',
        'stroke-width': 0.05,
      }),
    );
    function circle(
      index: number,
      id: string,
      title: string,
      cx: number,
      cy: number,
      size: number | null,
      fill: string,
      wheel: boolean,
    ) {
      const g = el('g', { 'data-panel': index, 'data-control': id, cursor: 'grab' });
      const r = (size ?? 0.5) / 2;
      if (index === target.selectedIndex && id === part.value)
        g.append(
          el('circle', {
            cx,
            cy,
            r: r + 0.18,
            fill: 'none',
            stroke: 'var(--ink)',
            'stroke-width': 0.09,
          }),
        );
      g.append(
        el('title', {}, title),
        el('circle', {
          cx,
          cy,
          r,
          fill: wheel || !size ? 'transparent' : fill,
          stroke: wheel ? fill : 'var(--ink)',
          'stroke-width': wheel ? r * 0.12 : 0.045,
          'stroke-dasharray': size ? 'none' : '0.13 0.09',
        }),
      );
      plan.append(g);
    }
    if (t.kind !== 'player') {
      for (const q of t.design.parts)
        circle(target.selectedIndex, q.id, q.label, q.x, q.y, q.diameter, q.color, false);
    } else if (players) {
      const scene = stationScene({ ...c, players });
      if (!scene) {
        plan.style.display = 'none';
        notice.textContent =
          'Complete the ledge, player position and panel measurements for a preview.';
        return;
      }
      for (const { p, control: q, x, u } of scene.controls) {
        const index = players.stations.indexOf(p);
        circle(
          index,
          q.id,
          p.label + ' · ' + q.label,
          x,
          u,
          q.diameter,
          q.color,
          q.kind === 'wheel',
        );
      }
    }
  }
  function choose(id?: string) {
    const t = targets[target.selectedIndex];
    if (!t) return;
    selected = t;
    part.replaceChildren();
    for (const q of targetControls(t)) part.add(new Option(q.label, q.id));
    if (id) part.value = id;
    const q = targetControls(t).find((p) => p.id === part.value);
    fields.replaceChildren();
    if (q) {
      const player = 'up' in q;
      const group = t.kind !== 'player' && groupForPart(t.design, q.id);
      tip.textContent =
        'Select or drag a control. Rear edge at top. ' +
        (player
          ? 'Offsets follow the station angle. Change type or add controls in Shell → Players.'
          : group
            ? 'The group “' + group.label + '” moves together.'
            : 'Positions use the panel edges.');
      name.maxLength = player ? 80 : 60;
      name.value = q.label;
      color.value = q.color;
      assignment.value = player ? q.assignment : '';
      const display = (v: number | null) => (v === null ? '' : shown(v));
      x.value = display(q.x);
      y.value = display(player ? q.up : q.y);
      diameter.value = display(q.diameter);
      hole.value = display(player ? null : q.hole);
      fields.append(
        labeledField('Label', name),
        labeledField('Color', color),
        labeledField(player ? 'Right of anchor' : 'From left', x),
        labeledField(player ? 'Forward' : 'From rear', y),
        labeledField(q.kind === 'wheel' ? 'Rim diameter' : 'Diameter', diameter),
        player ? labeledField('Assignment', assignment) : labeledField('Opening', hole),
      );
    } else tip.textContent = 'No controls on this panel. Select another player or panel.';
    render();
  }

  function preview() {
    const q = targetControls(selected).find((p) => p.id === part.value);
    if (!q) return;
    const number = (input: HTMLInputElement, previous: number | null) => {
      const value = readDecimal(input, previous);
      if (value === undefined) throw Error('Enter a valid number or leave the measurement blank.');
      return value;
    };
    try {
      const t = editControl(selected, q.id, {
        x: number(x, q.x),
        y: number(y, 'up' in q ? q.up : q.y),
        color: color.value,
        label: name.value,
        assignment: assignment.value,
        hole: 'hole' in q ? number(hole, q.hole) : null,
        diameter: number(diameter, q.diameter),
      });
      targets[target.selectedIndex] = t;
      render();
      if (part.selectedOptions[0]) part.selectedOptions[0].text = name.value;
    } catch (err) {
      fail(err);
    }
    part.disabled = target.disabled = invalid;
  }
  target.onchange = () => choose();
  part.onchange = () => choose(part.value);
  fields.oninput = preview;
  reset.onchange = () => {
    if (!invalid) render();
  };
  let drag:
    | {
        pointer: number;
        start: DOMPoint;
        inverse: DOMMatrix;
        x: number;
        y: number;
        left: string;
        up: string;
        moved: boolean;
      }
    | undefined;
  plan.onpointerdown = (e) => {
    if (drag || invalid || e.button !== 0 || !(e.target instanceof Element)) return;
    const hit = e.target.closest('[data-control]');
    const id = hit?.getAttribute('data-control');
    const matrix = plan.getScreenCTM();
    if (!hit || !id || !matrix) return;
    e.preventDefault();
    target.selectedIndex = Number(hit.getAttribute('data-panel'));
    choose(id);
    const q = targetControls(selected).find((p) => p.id === id);
    if (!q) return;
    const cy = 'up' in q ? q.up : q.y;
    if (q.x === null || cy === null) return;
    // Keep the original scale even if a new warning changes the dialog's size.
    drag = {
      pointer: e.pointerId,
      start: new DOMPoint(e.clientX, e.clientY),
      inverse: matrix.inverse(),
      x: q.x,
      y: cy,
      left: x.value,
      up: y.value,
      moved: false,
    };
    plan.setPointerCapture(e.pointerId);
  };
  plan.onpointermove = (e) => {
    if (drag?.pointer !== e.pointerId) return;
    const dx = e.clientX - drag.start.x;
    const dy = e.clientY - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    const point = new DOMPoint(dx, dy, 0, 0).matrixTransform(drag.inverse);
    const delta = controlDelta(selected, point.x, point.y);
    x.value = shown(drag.x + delta.x);
    y.value = shown(drag.y + delta.y);
    preview();
  };
  function finish(e: PointerEvent) {
    if (drag?.pointer !== e.pointerId) return;
    if (e.type !== 'pointerup' || invalid) {
      x.value = drag.left;
      y.value = drag.up;
      preview();
    }
    drag = undefined;
  }
  plan.onpointerup = plan.onpointercancel = plan.onlostpointercapture = finish;
  dialog.oncancel = (e) => {
    if (saving) e.preventDefault();
  };
  cancel.onclick = () => dialog.close();
  apply.onclick = () => {
    if (saving || invalid || drag) return;
    saving = body.inert = true;
    setDialogBusy(dialog, true);
    void applyControls(c, targets)
      .then((next) => {
        update(next);
        dialog.close();
      })
      .catch((err: unknown) => {
        saving = body.inert = false;
        setDialogBusy(dialog, false);
        fail(err);
      });
  };
  dialog.onclose = () => {
    const panel = targets[target.selectedIndex];
    dialog.remove();
    if (panel?.kind === 'mounted') onCase(panel.slot);
    if (trigger instanceof HTMLElement && document.activeElement === document.body) trigger.focus();
  };
  choose();
  $('workspace').append(dialog);
  showDialog(dialog);
  target.focus();
}
