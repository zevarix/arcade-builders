import { setRecessPocket, machiningProjection, mountingThickness } from '../model.mjs';
import type { Component, Design } from '../model.mjs';
import { pocketSeatDiameter } from '../hardware/button-profiles.mjs';
import { recessAdvisories } from '../hardware/recess-advice.mjs';
import { showDialog, $, shown, units, factor, errorMessage, el } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  getPart: () => Component | undefined;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}

export function openRecessDialog({ getDesign, getPart, commit, safe }: Actions): void {
  const source = getDesign(),
    selected = getPart(),
    dialog = $('recess-dialog');
  if (!selected || dialog.open) return;
  const part = selected;
  const conversion = factor();
  const original = part.recess;
  const measure = (v: number) => shown(v) + ' ' + units();
  $('recess-context').textContent =
    part.label +
    ' · full panel ' +
    measure(source.panel.thickness) +
    ' · opening ' +
    (part.hole === null ? 'unknown' : measure(part.hole));
  $('recess-diameter').value = original ? shown(original.diameter) : '';
  $('recess-depth').value = original ? shown(original.depth) : '';
  $('recess-x').value = shown(original?.offset?.x ?? 0);
  $('recess-y').value = shown(original?.offset?.y ?? 0);
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const bench = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Check a retainer and cutter (optional, not saved)';
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  const measurement = (title: string) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'number';
    input.step = 'any';
    input.inputMode = 'decimal';
    input.addEventListener('input', preview, options);
    label.append(title + ' (' + units() + ')', input);
    fields.append(label);
    return input;
  };
  const retainer = measurement('Retainer diameter');
  const cutter = measurement('Cutter diameter');
  bench.append(summary, fields);
  $('recess-feedback').before(bench);
  let candidate: Design | null = null;
  function preview(): void {
    candidate = null;
    $('recess-apply').disabled = true;
    const feedback = $('recess-feedback'),
      drawing = $('recess-preview');
    drawing.replaceChildren();
    feedback.classList.remove('problem');
    try {
      const read = (
        field: 'recess-diameter' | 'recess-depth' | 'recess-x' | 'recess-y',
        old: number | undefined,
      ): number => {
        const input = $(field);
        if (old !== undefined && input.value === shown(old)) return old;
        if (!Number.isFinite(input.valueAsNumber))
          throw Error('Enter measured pocket diameter and depth.');
        return input.valueAsNumber / conversion;
      };
      const diameter = read('recess-diameter', original?.diameter),
        depth = read('recess-depth', original?.depth);
      const x = read('recess-x', original?.offset?.x ?? 0),
        y = read('recess-y', original?.offset?.y ?? 0);
      const next = setRecessPocket(source, part.id, {
        diameter,
        depth,
        ...(x || y ? { offset: { x, y } } : {}),
      });
      const result = machiningProjection(next);
      const chosen = next.parts.find((p) => p.id === part.id);
      if (!chosen) throw Error('Selected control unavailable.');
      const local = mountingThickness(next, chosen, result);
      const advice = recessAdvisories(next).find((a) => a.partId === part.id);
      const remaining = source.panel.thickness - depth;
      const knownHole = part.hole ?? 0,
        half = diameter / 2,
        shift = Math.hypot(x, y),
        left = shift - half,
        right = shift + half,
        pad = diameter * 0.2,
        min = left - pad,
        max = right + pad,
        span = max - min;
      drawing.setAttribute(
        'viewBox',
        [min, -source.panel.thickness * 0.12, span, source.panel.thickness * 1.24].join(' '),
      );
      // Cross-section through the control: the center opening is separate
      // from the material removed from below. No toolpath is produced.
      for (const side of [-1, 1]) {
        const x = side === -1 ? min : knownHole / 2;
        drawing.append(
          el('rect', {
            x,
            y: 0,
            width: side === -1 ? -knownHole / 2 - min : max - knownHole / 2,
            height: remaining,
            fill: '#b98b5c',
          }),
        );
        drawing.append(
          el('rect', {
            x: side === -1 ? min : right,
            y: remaining,
            width: side === -1 ? left - min : max - right,
            height: depth,
            fill: '#b98b5c',
          }),
        );
      }
      drawing.append(
        el('path', {
          d:
            'M' +
            left +
            ' ' +
            source.panel.thickness +
            'V' +
            remaining +
            'H' +
            -knownHole / 2 +
            ' M' +
            knownHole / 2 +
            ' ' +
            remaining +
            'H' +
            right +
            'V' +
            source.panel.thickness,
          fill: 'none',
          stroke: '#92400e',
          'stroke-width': source.panel.thickness * 0.025,
          'stroke-dasharray': '.04 .02',
        }),
      );
      const seat = pocketSeatDiameter(chosen, result);
      const readBench = (input: HTMLInputElement) => {
        if (!input.value && !input.validity.badInput) return null;
        const value = input.valueAsNumber / conversion;
        if (!Number.isFinite(value) || value <= 0)
          throw Error('Enter positive bench measurements or leave them blank.');
        return value;
      };
      const nut = readBench(retainer),
        tool = readBench(cutter);
      const checks: string[] = [];
      if (seat !== null && part.hole !== null) {
        checks.push('Centered diameter to nearest wall ' + measure(seat) + '.');
        if (nut !== null) {
          if (nut <= part.hole + 1e-7) checks.push('Retainer does not span the opening.');
          else if (nut >= seat - 1e-7) checks.push('Retainer touches or crosses the pocket wall.');
          else checks.push('Nearest radial gap ' + measure((seat - nut) / 2) + '.');
        }
      } else checks.push('Retainer comparison withheld.');
      if (tool !== null) {
        if (tool > diameter + 1e-7) checks.push('Cutter exceeds the pocket diameter.');
        else checks.push('Check pilot support, tool access and actual cutting depth.');
      }
      feedback.textContent =
        'Remaining material by arithmetic: ' +
        measure(remaining) +
        '. Section follows the center-offset direction (distance ' +
        measure(shift) +
        '). ' +
        (local === null ? 'Local thickness assessment withheld due to conflicts. ' : '') +
        result.warnings.slice(0, 5).join(' ') +
        (result.warnings.length > 5
          ? ' Additional conflicts: ' + (result.warnings.length - 5) + '. '
          : ' ') +
        checks.join(' ') +
        ' ' +
        (advice?.message ?? '') +
        ' Verify actual retainer seating, layers and material strength.';
      feedback.classList.toggle(
        'problem',
        result.affected.has(part.id) ||
          advice !== undefined ||
          (nut !== null && (seat === null || nut <= knownHole + 1e-7 || nut >= seat - 1e-7)) ||
          (tool !== null && tool > diameter + 1e-7),
      );
      candidate = next;
      $('recess-apply').disabled = false;
    } catch (e) {
      feedback.textContent = errorMessage(e);
      feedback.classList.add('problem');
    }
  }
  $('recess-diameter').addEventListener('input', preview, options);
  $('recess-depth').addEventListener('input', preview, options);
  $('recess-x').addEventListener('input', preview, options);
  $('recess-y').addEventListener('input', preview, options);
  $('recess-apply').addEventListener(
    'click',
    () =>
      safe(() => {
        if (!candidate) return;
        if (getDesign() !== source || getPart()?.id !== part.id)
          throw Error('Design or selection changed. Close and reopen.');
        const next = candidate;
        dialog.close('apply');
        commit(next, 'Measured recess saved. Undo is available.');
      }),
    options,
  );
  dialog.addEventListener(
    'close',
    () => {
      controller.abort();
      bench.remove();
    },
    { once: true },
  );
  preview();
  showDialog(dialog);
}
