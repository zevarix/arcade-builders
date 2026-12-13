import { setRecessPocket, machiningProjection, mountingThickness } from '../model.mjs';
import type { Component, Design } from '../model.mjs';
import { recessAdvisories } from '../hardware/recess-advice.mjs';
import { $, shown, units, factor, errorMessage, el } from './dom.mjs';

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
      const read = (field: 'recess-diameter' | 'recess-depth', old: number | undefined): number => {
        const input = $(field);
        if (old !== undefined && input.value === shown(old)) return old;
        if (!Number.isFinite(input.valueAsNumber))
          throw Error('Enter measured pocket diameter and depth.');
        return input.valueAsNumber / conversion;
      };
      const diameter = read('recess-diameter', original?.diameter),
        depth = read('recess-depth', original?.depth);
      const next = setRecessPocket(source, part.id, { diameter, depth });
      const result = machiningProjection(next);
      const chosen = next.parts.find((p) => p.id === part.id);
      if (!chosen) throw Error('Selected control unavailable.');
      const local = mountingThickness(next, chosen, result.affected);
      const advice = recessAdvisories(next).find((a) => a.partId === part.id);
      const remaining = source.panel.thickness - depth;
      const knownHole = part.hole ?? 0,
        half = diameter / 2,
        span = diameter * 1.4;
      drawing.setAttribute(
        'viewBox',
        [-span / 2, -source.panel.thickness * 0.12, span, source.panel.thickness * 1.24].join(' '),
      );
      // Cross-section through the control: the center opening is separate
      // from the material removed from below. No toolpath is produced.
      for (const side of [-1, 1]) {
        const x = side === -1 ? -span / 2 : knownHole / 2;
        drawing.append(
          el('rect', {
            x,
            y: 0,
            width: (span - knownHole) / 2,
            height: remaining,
            fill: '#b98b5c',
          }),
        );
        drawing.append(
          el('rect', {
            x: side === -1 ? -span / 2 : half,
            y: remaining,
            width: (span - diameter) / 2,
            height: depth,
            fill: '#b98b5c',
          }),
        );
      }
      drawing.append(
        el('path', {
          d:
            'M' +
            -half +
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
            half +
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
        '. ' +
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
  dialog.showModal();
}
