import type { Cabinet } from './cabinet-model.mjs';
import { el, errorMessage } from './dom.mjs';
import { download } from './downloads.mjs';
import { node, button } from './legend-elements.mjs';
import type { Unit } from './plan-document.mjs';
import { observationDay } from './qualification-record.mjs';
import type { Workshop } from './ready-record.mjs';
import {
  sampleMeasures,
  sampleOutcomes,
  samplePlans,
  recordSample,
  type SamplePlan,
} from './ready-sample-model.mjs';

function preview(p: SamplePlan) {
  const w = p.width,
    h = p.height,
    r = p.radius;
  const pad = Math.max(w, h) * 0.15;
  const svg = el('svg', {
    role: 'img',
    'aria-label': 'Screen preview of ' + p.label + ' at reduced or enlarged scale',
    viewBox: [-pad, -pad, w + 2 * pad, h + 2 * pad].join(' '),
  });
  svg.style.cssText = 'display:block;width:100%;height:8rem;background:#fafafa';
  svg.append(
    el('rect', {
      x: 0,
      y: 0,
      width: w,
      height: h,
      rx: r,
      fill: 'none',
      stroke: '#151515',
      'stroke-width': 1.5,
      'vector-effect': 'non-scaling-stroke',
    }),
  );
  for (const d of [
    'M ' + -pad / 2 + ' ' + h / 2 + ' h ' + (w + pad),
    'M ' + w / 2 + ' ' + -pad / 2 + ' v ' + (h + pad),
  ])
    svg.append(
      el('path', {
        d,
        stroke: '#555',
        'stroke-dasharray': '5 3 1 3',
        'stroke-width': 1,
        'vector-effect': 'non-scaling-stroke',
      }),
    );
  return svg;
}

export function readySamples(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  revision: string,
  edit: () => void,
) {
  const root = node('div');
  root.append(
    node('h2', '', 'Scrap samples'),
    node(
      'p',
      '',
      'Use matching offcuts. Each profile isolates one feature. Joint samples show up to 3 in (76.2 mm) of the run. Check hole positions, edge distances and the complete assembly separately.',
    ),
  );
  const plans = samplePlans(c, w, unit);
  if (c.players?.stations.length)
    root.append(
      node(
        'p',
        'wr-callout',
        'Station symbols show visible controls only. No bore is taken from a layout diameter.',
      ),
    );
  if (!plans.length) {
    root.append(
      node(
        'p',
        'wr-callout',
        'Add a joint in Joinery & cuts or a measured feature in Machining to prepare a sample.',
      ),
    );
    return root;
  }
  const sample = node('select'),
    detail = node('div'),
    history = node('div'),
    status = node('p');
  status.role = 'status';
  sample.id = 'ready-sample-choice';
  for (const plan of plans) sample.add(new Option(plan.id + ' · ' + plan.label, plan.id));
  const choice = node('label', 'wr-field', 'Feature');
  choice.append(sample);
  const print = button('Download sample PDF', () => void save());
  print.id = 'ready-sample-pdf';
  const guidance = node(
    'p',
    'group-hint',
    (unit === 'in' ? 'US Letter' : 'A4') +
      ' · Print at 100% with scaling off. Measure both axes of the 1 in (25.4 mm) square. Stop if either differs.',
  );
  const scale = node('input');
  scale.type = 'checkbox';
  scale.id = 'ready-sample-scale';
  const proof = node('label', 'wr-check');
  proof.append(scale, 'Both printed axes measure 1 in (25.4 mm).');
  const result = node('select');
  result.id = 'ready-sample-outcome';
  for (const outcome of sampleOutcomes) result.add(new Option(outcome));
  const note = node('input');
  note.maxLength = 240;
  note.id = 'ready-sample-note';
  const observation = node('label', 'wr-field', 'Observation on this scrap');
  observation.append(note);
  const outcome = node('label', 'wr-field', 'Result');
  outcome.append(result);
  const fields = node('div', 'wr-fields');
  fields.append(outcome, observation);
  const submit = button('Record sample', () => {
    const plan = plans[sample.selectedIndex],
      value = sampleOutcomes[result.selectedIndex];
    if (!plan?.printable || !value) return;
    try {
      recordSample(w, {
        id: plan.id,
        date: observationDay(),
        revision,
        outcome: value,
        scale: scale.checked,
        note: note.value.trim(),
      });
      edit();
      refresh();
      status.textContent = 'Sample recorded. Full-build checks are unchanged.';
    } catch (e) {
      status.textContent = errorMessage(e);
      if (value === 'Fits sample' && !scale.checked) scale.focus();
      else note.focus();
    }
  });
  submit.id = 'ready-sample-record';
  root.append(
    choice,
    detail,
    print,
    guidance,
    node('h3', '', 'Scrap results'),
    node(
      'p',
      '',
      'Recording a result leaves every full-build check and hold in place. Only recorded results are saved.',
    ),
    proof,
    fields,
    submit,
    status,
    history,
  );

  function refresh() {
    const p = plans[sample.selectedIndex];
    if (!p) return;
    detail.replaceChildren(
      node('h3', '', p.label),
      node('p', '', [p.stock, p.hardware, ...sampleMeasures(p, unit)].filter(Boolean).join(' · ')),
    );
    if (p.printable) {
      const frame = node('figure', 'drawing-preview');
      frame.append(node('figcaption', '', 'Preview · Screen size varies'), preview(p));
      detail.append(frame);
    }
    detail.append(node('p', '', p.instruction));
    if (p.holds.length)
      detail.append(node('p', 'wr-callout wr-alert', 'Hold · Paper only. ' + p.holds.join(' ')));
    note.value = '';
    scale.checked = false;
    scale.disabled = !p.printable;
    result.selectedIndex = 0;
    submit.disabled = note.disabled = result.disabled = print.disabled = !p.printable;
    status.textContent = '';
    history.replaceChildren();
    for (const s of (w.samples ?? []).filter((r) => r.id === p.id).reverse())
      history.append(
        node(
          'p',
          'wr-callout',
          [
            s.date,
            s.revision === revision
              ? s.outcome
              : 'Retest · Earlier revision ' + s.revision.slice(0, 12) + ' · ' + s.outcome,
            s.scale ? 'Scale checked' : 'Scale unconfirmed',
            s.note,
          ].join(' · '),
        ),
      );
  }
  async function save() {
    const id = sample.value;
    print.disabled = sample.disabled = true;
    status.textContent = 'Preparing a private sample…';
    try {
      const { loadPdfLib } = await import('./export-workflow.mjs');
      const { samplePdf } = await import('./ready-sample-pdf.mjs');
      const bytes = await samplePdf(c, w, unit, revision, await loadPdfLib(), id);
      if (!root.isConnected) return;
      download(bytes, 'application/pdf', 'sample-' + id + '-' + revision.slice(0, 12) + '.pdf');
      status.textContent = 'PDF ready. Check the square on paper.';
    } catch (e) {
      status.textContent = errorMessage(e);
    } finally {
      print.disabled = sample.disabled = false;
    }
  }
  sample.onchange = refresh;
  refresh();
  return root;
}
