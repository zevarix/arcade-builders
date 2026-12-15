import { setMountingPlate, plateProjection } from '../model.mjs';
import type { Design, Component, MountingPlate } from '../model.mjs';
import { showDialog, $, shown, units, factor, errorMessage, el } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  getPart: () => Component | undefined;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}
const fields = ['width', 'depth', 'offsetX', 'offsetY', 'angle', 'thickness'] as const;
export function openPlateDialog({ getDesign, getPart, commit, safe }: Actions): void {
  const source = getDesign(),
    selected = getPart(),
    dialog = $('plate-dialog');
  if (!selected || dialog.open) return;
  const part = selected,
    original = part.plate,
    conversion = factor();
  const controller = new AbortController(),
    options = { signal: controller.signal };
  let candidate: Design | null = null;
  $('plate-context').textContent = part.label + ' · measurements in ' + units();
  for (const k of fields) {
    const value = original?.[k] ?? (k === 'offsetX' || k === 'offsetY' || k === 'angle' ? 0 : null);
    $(`plate-${k}`).value = value === null ? '' : k === 'angle' ? String(value) : shown(value);
  }
  function preview(): void {
    candidate = null;
    $('plate-apply').disabled = true;
    const feedback = $('plate-feedback'),
      drawing = $('plate-preview');
    feedback.classList.remove('problem');
    drawing.replaceChildren();
    try {
      const values = fields.map((k) => {
        const input = $(`plate-${k}`),
          old = original?.[k];
        if (
          old !== undefined &&
          input.value === (old === null ? '' : k === 'angle' ? String(old) : shown(old))
        )
          return old;
        if (k === 'thickness' && input.value === '' && !input.validity.badInput) return null;
        if (!Number.isFinite(input.valueAsNumber))
          throw Error('Enter measured plate dimensions, offsets and orientation.');
        return input.valueAsNumber / (k === 'angle' ? 1 : conversion);
      });
      const [width, depth, offsetX, offsetY, angle, thickness] = values;
      if (
        width == null ||
        depth == null ||
        offsetX == null ||
        offsetY == null ||
        angle == null ||
        thickness === undefined
      )
        throw Error('Missing plate dimensions.');
      const plate: MountingPlate = { width, depth, offsetX, offsetY, angle, thickness };
      const next = setMountingPlate(source, part.id, plate),
        report = plateProjection(next);
      const projected = report.plates.find((p) => p.partId === part.id);
      if (!projected) throw Error('Missing projected plate.');
      const panel = source.panel;
      drawing.setAttribute('viewBox', [-0.2, -0.2, panel.width + 0.4, panel.depth + 0.4].join(' '));
      drawing.append(
        el('rect', {
          width: panel.width,
          height: panel.depth,
          rx: panel.radius,
          fill: '#fff',
          stroke: '#64748b',
          'stroke-width': 0.035,
        }),
      );
      for (const b of source.parts) {
        if (b.underside)
          drawing.append(
            el('rect', {
              x: b.x + b.underside.offsetX - b.underside.width / 2,
              y: b.y + b.underside.offsetY - b.underside.depth / 2,
              width: b.underside.width,
              height: b.underside.depth,
              fill: '#bfdbfe',
              'fill-opacity': 0.45,
              stroke: '#64748b',
              'stroke-width': 0.025,
            }),
          );
        drawing.append(
          el('circle', {
            cx: b.x,
            cy: b.y,
            r: (b.hole ?? b.diameter) / 2,
            fill: '#fff',
            stroke: '#64748b',
            'stroke-width': 0.025,
          }),
        );
      }
      for (const p of report.plates)
        drawing.append(
          el('polygon', {
            'data-preview-plate': p.partId,
            points: p.points.map((point) => point.join(',')).join(' '),
            fill: '#94a3b8',
            'fill-opacity': 0.2,
            stroke: p.conflict ? '#b91c1c' : p.partId === part.id ? '#2563eb' : '#475569',
            'stroke-width': 0.045,
            'stroke-dasharray': '.22 .08',
          }),
        );
      feedback.textContent =
        'Hardware outline only, not a cut. ' +
        report.warnings.slice(0, 5).join(' ') +
        (report.warnings.length > 5 ? ' More conflicts in the main view. ' : ' ') +
        (thickness === null ? 'Plate thickness unknown. ' : '') +
        'Installed plane, actual seating, fastener association and service clearance remain unverified.';
      feedback.classList.toggle('problem', projected.conflict || thickness === null);
      candidate = next;
      $('plate-apply').disabled = false;
    } catch (error) {
      feedback.textContent = errorMessage(error);
      feedback.classList.add('problem');
    }
  }
  for (const k of fields) $(`plate-${k}`).addEventListener('input', preview, options);
  $('plate-apply').addEventListener(
    'click',
    () =>
      safe(() => {
        if (!candidate) return;
        if (getDesign() !== source || getPart()?.id !== part.id)
          throw Error('Design or selection changed. Close and reopen.');
        const next = candidate;
        dialog.close('apply');
        commit(next, 'Measured mounting plate saved. Undo is available.');
      }),
    options,
  );
  dialog.addEventListener('close', () => controller.abort(), { once: true });
  preview();
  showDialog(dialog);
}
