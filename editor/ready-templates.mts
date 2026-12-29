import type { Cabinet } from './cabinet-model.mjs';
import { el, errorMessage, readout } from './dom.mjs';
import { showMeasures } from './ready-panels.mjs';
import { download } from './downloads.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { PRINT_PAPERS, planTiles, type PrintPlan, type PrintOptions } from './print-model.mjs';
import {
  dockNotes,
  strokes,
  template,
  templateChoices,
  templateTitle,
  type Template,
} from './ready-templates-model.mjs';

function preview(view: Template, plan: PrintPlan, overlap: number) {
  const pad = Math.max(view.width, view.depth) * 0.03;
  const svg = el('svg', {
    role: 'img',
    'aria-label': view.title + ' · sheet seams and drawing',
    viewBox: [view.x - pad, view.y - pad, view.width + 2 * pad, view.depth + 2 * pad].join(' '),
  });
  svg.style.cssText =
    'display:block;width:100%;height:16rem;background:#f8fafc;border-radius:.4rem';
  for (const [i, a] of view.traces.entries()) {
    const xs = a.points.map(([x]) => x),
      ys = a.points.map(([, y]) => y);
    const min = Math.min(...xs),
      max = Math.max(...xs),
      style = strokes[a.role];
    const shape = a.round
      ? el('circle', {
          cx: (min + max) / 2,
          cy: (Math.min(...ys) + Math.max(...ys)) / 2,
          r: (max - min) / 2,
        })
      : el('polygon', { points: a.points.map((p) => p.join(',')).join(' ') });
    shape.setAttribute('stroke', style.color);
    shape.setAttribute('stroke-width', a.role === 'border' ? '2' : '1.3');
    shape.setAttribute('vector-effect', 'non-scaling-stroke');
    if (style.dash.length) shape.setAttribute('stroke-dasharray', style.dash.join(' '));
    shape.setAttribute('fill', 'none');
    shape.append(el('title', {}, i + 1 + ' · ' + a.label));
    svg.append(shape);
  }
  function seam(x1: number, y1: number, x2: number, y2: number) {
    svg.append(
      el('line', {
        x1,
        y1,
        x2,
        y2,
        stroke: '#667380',
        'stroke-dasharray': '2 4',
        'vector-effect': 'non-scaling-stroke',
      }),
    );
  }
  for (const page of plan.tiles) {
    if (page.row === 0 && page.col > 0) {
      const x = view.x + page.x + overlap / 2;
      seam(x, view.y, x, view.y + view.depth);
    }
    if (page.col === 0 && page.row > 0) {
      const y = view.y + page.y + overlap / 2;
      seam(view.x, y, view.x + view.width, y);
    }
  }
  return svg;
}

export function readyTemplates(c: Cabinet, unit: Unit, digest: string): HTMLElement {
  const root = document.createElement('div'),
    fields = document.createElement('div'),
    stage = document.createElement('div'),
    actions = document.createElement('div'),
    summary = document.createElement('p'),
    status = document.createElement('p'),
    hint = document.createElement('p');
  root.style.overflowWrap = 'anywhere';
  fields.className = 'wr-fields';
  actions.className = 'wr-actions';
  hint.className = 'wr-callout';
  hint.textContent =
    'For paper and cardboard checks. Outlines use nominal spans. Allow separately for joinery and inserts. Print at 100% with scaling off. Measure both axes of the 1 in (25.4 mm) square, then check a long span after matching crosses.';
  status.setAttribute('role', 'status');
  summary.id = 'ready-paper-summary';
  summary.setAttribute('aria-live', 'polite');
  const conversion = unit === 'mm' ? 25.4 : 1,
    m = measurements(unit).length;
  function field(title: string, id: string, input: HTMLSelectElement | HTMLInputElement) {
    const label = document.createElement('label');
    label.className = 'wr-field';
    input.id = 'ready-paper-' + id;
    input.style.cssText = 'width:100%;min-width:0';
    label.append(title, input);
    fields.append(label);
  }
  function choose(title: string, id: string, items: readonly string[]) {
    const s = document.createElement('select');
    for (const item of items) s.add(new Option(item));
    field(title, id, s);
    return s;
  }
  function number(title: string, id: string, value: number, min: number, max: number) {
    const input = document.createElement('input');
    input.type = 'number';
    input.required = true;
    input.setAttribute('aria-describedby', 'ready-paper-summary');
    input.step = 'any';
    input.min = readout(min * conversion);
    input.max = readout(max * conversion);
    input.value = readout(value * conversion);
    field(title + ' (' + unit + ')', id, input);
    return input;
  }
  const ids = templateChoices(c);
  const face = choose('Drawing', 'view', ids.map(templateTitle));
  const paper = choose(
    'Paper',
    'size',
    PRINT_PAPERS.map((p) => p.label),
  );
  const orientation = choose('Orientation', 'orientation', ['Portrait', 'Landscape']);
  const sense = choose('Horizontal axis', 'reverse', ['As drawn', 'Reverse for transfer']);
  const margin = number('Paper margin', 'margin', 0.375, 0.25, 1);
  const overlap = number('Overlap', 'overlap', 0.5, 0.25, 1.5);
  // Express the ratio as integers so the 38.1 mm limit stays exactly 1.5 in.
  const inches = (input: HTMLInputElement) =>
    unit === 'mm' ? (input.valueAsNumber * 10) / 254 : input.valueAsNumber;
  const button = (caption: string, id: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'ready-paper-' + id;
    b.textContent = caption;
    actions.append(b);
    return b;
  };
  const proof = button('Test one tile', 'proof'),
    full = button('Download 1:1 PDF', 'pdf');
  full.className = 'primary';
  root.append(fields, summary, stage, hint, actions, status);
  let busy = false;
  function refresh() {
    stage.replaceChildren();
    status.textContent = '';
    proof.disabled = full.disabled = true;
    for (const input of [margin, overlap]) {
      input.setCustomValidity('');
      if (!input.validity.valid)
        input.setCustomValidity(
          (input === overlap ? 'Overlap' : 'Paper margin') +
            ' must be between ' +
            input.min +
            ' and ' +
            input.max +
            ' ' +
            unit +
            '.',
        );
      input.setAttribute('aria-invalid', String(!input.validity.valid));
    }
    const invalid = [margin, overlap].find((input) => !input.validity.valid);
    summary.classList.toggle('wr-alert', !!invalid);
    for (const field of [margin, overlap]) {
      if (field === invalid) field.setAttribute('aria-describedby', summary.id);
      else field.removeAttribute('aria-describedby');
    }
    if (invalid) {
      summary.textContent = invalid.validationMessage;
      return undefined;
    }
    try {
      const id = ids[face.selectedIndex],
        size = PRINT_PAPERS[paper.selectedIndex];
      if (!id || !size) throw Error('Choose a drawing and paper.');
      const v = template(c, id, sense.selectedIndex === 1);
      const options: PrintOptions = {
        kind: 'drill',
        mode: 'tiled',
        paper: size.id,
        orientation: orientation.selectedIndex ? 'landscape' : 'portrait',
        units: unit,
        margin: inches(margin),
        overlap: inches(overlap),
      };
      const plan = planTiles(v.width, v.depth, options);
      showMeasures(
        summary,
        m(v.width) +
          ' × ' +
          m(v.depth) +
          ' · ' +
          plan.rows +
          ' rows × ' +
          plan.columns +
          ' columns · ' +
          plan.tiles.length +
          ' tiles plus key · ' +
          v.issues.length +
          ' review notes',
      );
      const origin = document.createElement('p');
      origin.textContent =
        v.origin +
        (id.startsWith('dock-')
          ? ' Dock coordinates only. Compare known case envelopes and straight travel with the neighboring stick seated. Check cabinet supports separately.'
          : ' Cross-check marks against Joinery & cuts. Returns and trim grooves need separate checks.');
      const details = document.createElement('details'),
        title = document.createElement('summary'),
        items = document.createElement('ol');
      title.textContent = 'Drawing key and review notes';
      details.append(title);
      for (const issue of [...dockNotes(v, unit), ...v.issues]) {
        const p = document.createElement('p');
        showMeasures(p, issue);
        details.append(p);
      }
      for (const line of v.traces) {
        const li = document.createElement('li');
        showMeasures(
          li,
          strokes[line.role].name +
            ' · ' +
            line.label +
            (line.depth ? ' · depth ' + m(line.depth) : ''),
        );
        items.append(li);
      }
      details.append(items);
      const frame = document.createElement('figure');
      frame.className = 'drawing-preview';
      const caption = document.createElement('figcaption');
      caption.textContent = 'Print preview';
      frame.append(caption, preview(v, plan, options.overlap));
      stage.append(frame, origin, details);
      proof.disabled = full.disabled = busy;
      return { v, options, id };
    } catch (e) {
      summary.classList.add('wr-alert');
      summary.textContent = errorMessage(e);
      return undefined;
    }
  }
  fields.addEventListener('input', refresh);
  fields.addEventListener('change', refresh);
  async function save(test: boolean) {
    if (busy) return;
    const candidate = refresh();
    if (!candidate) return;
    busy = fields.inert = proof.disabled = full.disabled = true;
    status.textContent = 'Preparing tiles…';
    try {
      const { v, options, id } = candidate;
      const { templatePdf } = await import('./ready-templates-pdf.mjs');
      const { loadPdfLib } = await import('./export-workflow.mjs');
      const bytes = await templatePdf(v, digest, options, await loadPdfLib(), test);
      if (!root.isConnected) return;
      download(
        new Uint8Array(bytes),
        'application/pdf',
        'mockup-' + id + '-' + digest.slice(0, 12) + (test ? '-proof' : '') + '.pdf',
      );
      status.textContent = 'PDF ready. Verify both sides of the calibration square on paper.';
    } catch (e) {
      status.textContent = errorMessage(e);
    } finally {
      busy = fields.inert = proof.disabled = full.disabled = false;
    }
  }
  proof.onclick = () => void save(true);
  full.onclick = () => void save(false);
  refresh();
  return root;
}
