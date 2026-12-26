import type { MeasurementUnits } from '../model.mjs';
import { inspectDesign } from '../model.mjs';
import { $, errorMessage, setDialogBusy, showDialog } from './dom.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { modularProfiles, modularRevision } from './modular-model.mjs';
import type { ModularKey } from './modular-model.mjs';
import { modularCopy, modularPanel, panelCopy } from './modular-copy.mjs';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
}

// All changes stay in this dialog until one complete, validated history entry
// can replace the working enclosure. A source switch never writes a controller.
export function chooseModular(e: MeasuredEnclosure, unit: MeasurementUnits) {
  const dialog = node('dialog');
  dialog.id = 'modular-dialog';
  const heading = node('h1', 'Start a modular case');
  heading.id = 'modular-heading';
  dialog.setAttribute('aria-labelledby', heading.id);
  const fields = node('div', '', 'fields');
  const models = node('label', 'Case and nominal size in mm', 'wide');
  const variant = node('select');
  variant.id = 'modular-variant';
  const keys: ModularKey[] = ['osm', 'mini', 'slim'];
  for (const key of keys) {
    const p = modularProfiles[key];
    variant.add(
      new Option(p.name + ' · ' + p.width + ' × ' + p.depth + ' × ' + (p.bodyTop + 5), key),
    );
  }
  const key = () => keys[variant.selectedIndex] ?? 'osm';
  models.append(variant);
  const details = node('p', '', 'wide group-hint');
  fields.append(models, details);
  const scale = unit === 'mm' ? 25.4 : 1;
  const display = (n: number) => String(Number((n * scale).toPrecision(12)));
  const distance = (id: string, name: string) => {
    const label = node('label', name + ' (' + unit + ')');
    const input = node('input');
    input.id = 'modular-' + id;
    input.type = 'number';
    input.step = 'any';
    label.append(input);
    fields.append(label);
    let original = 0;
    return {
      set(n: number) {
        original = n;
        input.value = display(n);
      },
      read() {
        return input.value === display(original) ? original : input.valueAsNumber / scale;
      },
    };
  };
  const width = distance('width', 'Panel width'),
    depth = distance('depth', 'Panel depth'),
    thickness = distance('thickness', 'Panel stock');
  function read() {
    return { width: width.read(), depth: depth.read(), thickness: thickness.read() };
  }
  const choose = node('label', 'Fill panel fields');
  const reuse = node('button', 'Use current panel');
  reuse.type = 'button';
  choose.append(reuse);
  const installLabel = node('label', 'Hardware & clearances', 'wide');
  const install = node('select');
  install.id = 'modular-hardware';
  install.add(new Option('Post axes and rear opening', 'gauges'));
  install.add(new Option('Empty for layer measurements', 'empty'));
  installLabel.append(install);
  fields.append(choose, installLabel);
  const impact = node('p', '', 'group-hint');
  const feedback = node('p', '', 'layout-feedback');
  feedback.id = 'modular-feedback';
  feedback.setAttribute('role', 'status');
  const credit = node(
    'a',
    'Open Stick Modular by TheTrain · CC BY 4.0 · ' + modularRevision + ' · Source notes',
  );
  credit.href = './docs/build/modular/';
  credit.target = '_blank';
  credit.rel = 'noopener noreferrer';
  const actions = node('div', '', 'actions layout-dialog-actions');
  const cancel = node('button', 'Cancel');
  const apply = node('button', 'Use custom copy', 'primary');
  apply.id = 'modular-apply';
  cancel.type = apply.type = 'button';
  actions.append(cancel, apply);
  dialog.append(heading, fields, impact, feedback, credit, actions);
  const previous = e.source.design.panel;
  const old = e.measurements.installation;
  const count = (old?.volumes.length ?? 0) + (old?.supports.length ?? 0);
  impact.textContent =
    'Replaces “' +
    e.label +
    '”, its case, layers, hardware (' +
    count +
    ' items) and lid checks. Centers the panel and keeps control coordinates. Your controller stays unchanged. Verify fit and create new CAD before printing.';
  function error(reason: unknown) {
    feedback.textContent = errorMessage(reason);
    feedback.classList.add('problem');
    apply.disabled = true;
  }
  function preview() {
    const p = modularProfiles[key()];
    const gauges = install.value === 'gauges';
    details.textContent =
      p.structure +
      '. ' +
      (gauges
        ? p.x.length * p.y.length +
          ' axis gauges bound the bores. Measure the real posts, plug and cavity.'
        : 'Add hardware after measuring layers and clamps.');
    try {
      const next = panelCopy(e, read());
      const warnings = inspectDesign(next);
      const issues = [];
      if (next.panel.radius !== previous.radius) issues.push('Corner radius will shrink.');
      if (warnings.length) issues.push(warnings.length + ' control warnings. ' + warnings[0]);
      if (p === modularProfiles.slim && next.parts.some((part) => part.kind === 'stick'))
        issues.push('The Slim source has no joystick mount.');
      if (next.panel.width * 25.4 > p.width + 1e-6 || next.panel.depth * 25.4 > p.depth + 1e-6)
        issues.push('Panel overhangs the case.');
      feedback.classList.toggle('problem', !!issues.length);
      feedback.textContent =
        issues.join(' ') || 'Check mounts and service access in the enclosure preview.';
      apply.disabled = false;
    } catch (reason) {
      error(reason);
    }
  }
  function fill(panel: ReturnType<typeof read>) {
    width.set(panel.width);
    depth.set(panel.depth);
    thickness.set(panel.thickness);
    preview();
  }
  variant.onchange = () => fill(modularPanel(key()));
  fields.oninput = preview;
  reuse.onclick = () => fill(previous);
  fill(modularPanel(key()));
  return new Promise<MeasuredEnclosure | undefined>((resolve) => {
    let result: MeasuredEnclosure | undefined;
    let busy = false;
    dialog.oncancel = (event) => {
      if (busy) event.preventDefault();
    };
    cancel.onclick = () => dialog.close();
    apply.onclick = () => {
      busy = true;
      fields.inert = cancel.disabled = apply.disabled = true;
      setDialogBusy(dialog, true);
      void modularCopy(e, key(), read(), install.value === 'gauges').then(
        (copy) => {
          result = copy;
          dialog.close();
        },
        (reason: unknown) => {
          busy = fields.inert = cancel.disabled = false;
          setDialogBusy(dialog, false);
          error(reason);
        },
      );
    };
    dialog.onclose = () => {
      dialog.remove();
      resolve(result);
    };
    $('workspace').append(dialog);
    showDialog(dialog);
    variant.focus();
  });
}
