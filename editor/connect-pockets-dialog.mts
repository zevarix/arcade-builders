import { connectionSources, planConnection } from './pocket-connection.mjs';
import type { Design, PanelPocket } from '../model.mjs';
import { showDialog, $, el, factor, shown, units, errorMessage } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}
export function openConnectPockets({ getDesign, commit, safe }: Actions): void {
  const source = getDesign(),
    dialog = $('connect-dialog');
  if (dialog.open) return;
  const available = connectionSources(source),
    id = crypto.randomUUID(),
    controller = new AbortController(),
    options = { signal: controller.signal };
  const list = $('connect-list'),
    input = $('connect-radius'),
    feedback = $('connect-feedback'),
    preview = $('connect-preview');
  let candidate: Design | null = null;
  const measure = (v: number) => shown(v) + ' ' + units();
  list.replaceChildren();
  input.value = '';
  $('connect-units').textContent =
    'Measurements in ' + units() + '. All selected pockets must have the same depth and ownership.';
  for (const entry of available) {
    const label = document.createElement('label'),
      check = document.createElement('input');
    label.className = 'group-member';
    check.type = 'checkbox';
    check.value = entry.key;
    label.append(
      check,
      document.createTextNode(
        entry.pocket.label +
          ' · ' +
          measure(entry.pocket.depth) +
          ' depth · ' +
          (source.groups.find((g) => g.id === entry.pocket.groupId)?.label ?? 'Independent'),
      ),
    );
    list.append(label);
    check.addEventListener('change', update, options);
  }
  const keys = () =>
    Array.from(list.querySelectorAll<HTMLInputElement>('input:checked'), (e) => e.value);
  function draw(selected: string[], proposed?: PanelPocket): void {
    const p = source.panel;
    preview.setAttribute('viewBox', [-0.2, -0.2, p.width + 0.4, p.depth + 0.4].join(' '));
    preview.replaceChildren(
      el('rect', {
        width: p.width,
        height: p.depth,
        rx: p.radius,
        fill: '#fff',
        stroke: '#64748b',
        'stroke-width': 0.035,
      }),
    );
    function rect(p: PanelPocket, stroke: string, fill: string, kind: string) {
      preview.append(
        el('rect', {
          'data-connection': kind,
          x: p.x - p.width / 2,
          y: p.y - p.height / 2,
          width: p.width,
          height: p.height,
          rx: p.radius,
          stroke,
          fill,
          'fill-opacity': 0.25,
          'stroke-width': 0.045,
          'stroke-dasharray': '.14 .06',
        }),
      );
    }
    if (proposed) rect(proposed, '#92400e', '#e8b86d', 'proposed');
    for (const entry of available)
      rect(
        entry.pocket,
        selected.includes(entry.key) ? '#2563eb' : '#64748b',
        'none',
        selected.includes(entry.key) ? 'selected' : 'other',
      );
    for (const b of source.parts)
      preview.append(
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
  function update(): void {
    candidate = null;
    $('connect-apply').disabled = true;
    feedback.classList.remove('problem');
    const selected = keys();
    draw(selected);
    try {
      const radius =
        input.value === '' && !input.validity.badInput ? undefined : input.valueAsNumber / factor();
      const plan = planConnection(source, selected, id, radius);
      draw(selected, plan.proposed);
      const area = plan.addedArea * factor() ** 2,
        volume = plan.grossVolume * factor() ** 3;
      const fmt = (v: number) => String(Math.round(v * 1000) / 1000);
      feedback.textContent =
        'Proposed ' +
        measure(plan.proposed.width) +
        ' × ' +
        measure(plan.proposed.height) +
        ', radius ' +
        measure(plan.proposed.radius) +
        ', depth ' +
        measure(plan.proposed.depth) +
        '. Gross additional pocket area ' +
        fmt(area) +
        ' ' +
        units() +
        '²; nominal volume ' +
        fmt(volume) +
        ' ' +
        units() +
        '³ (not adjusted for existing openings). ' +
        (plan.issues.length ? plan.issues.slice(0, 5).join(' ') + ' ' : '') +
        ' ' +
        (plan.proposed.groupId
          ? 'Replacement moves with the group.'
          : 'Replacement is independent of component movement.') +
        ' Verify actual tools, seating and strength.';
      feedback.classList.toggle('problem', plan.issues.length > 0);
      if (!plan.issues.length) {
        candidate = plan.next;
        $('connect-apply').disabled = false;
      }
    } catch (error) {
      feedback.textContent = errorMessage(error);
      feedback.classList.add('problem');
    }
  }
  input.addEventListener('input', update, options);
  $('connect-apply').addEventListener(
    'click',
    () =>
      safe(() => {
        if (!candidate) return;
        if (getDesign() !== source) throw Error('Design changed. Close and reopen.');
        const next = candidate;
        dialog.close('apply');
        commit(next, 'Selected pockets connected. Undo is available.');
      }),
    options,
  );
  dialog.addEventListener('close', () => controller.abort(), { once: true });
  update();
  showDialog(dialog);
}
