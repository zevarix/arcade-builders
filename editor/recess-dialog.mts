import { setRecessPocket, machiningProjection, mountingThickness } from '../model.mjs';
import type { Component, Design } from '../model.mjs';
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
        (advice?.message ?? '') +
        ' Verify actual retainer seating and material strength.';
      feedback.classList.toggle('problem', result.affected.has(part.id) || advice !== undefined);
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
  dialog.addEventListener('close', () => controller.abort(), { once: true });
  preview();
  showDialog(dialog);
}
