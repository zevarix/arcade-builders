import { shown, units, loadStyles } from './dom.mjs';
import { createEnclosure } from './enclosure-model.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { current } from './enclosure-measurements.mjs';
import type { EnclosureGeometry } from './enclosure-geometry.mjs';
import type { createEnclosureFields } from './enclosure-fields.mjs';

await loadStyles('./enclosure.css');

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', name = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = name;
  return el;
}

// The shortcut describes only a flush, level exterior. Never flatten a measured
// assembly or silently discard its wall stock, installation or lid reference.
function editable(doc: MeasuredEnclosure) {
  const { body, pose, measurements, source } = doc;
  if (measurements.layers || measurements.installation || measurements.service) return false;
  if (body.kind === 'unknown') return !pose;
  const p = source.design.panel;
  return (
    body.kind === 'rectangular' &&
    body.width === p.width &&
    body.depth === p.depth &&
    body.rearTop === body.frontTop &&
    body.wallThickness === null &&
    body.baseThickness === null &&
    !body.usableInterior &&
    pose?.x === 0 &&
    pose.y === 0 &&
    pose.zRear === body.rearTop + p.thickness &&
    pose.zRear === pose.zFront
  );
}

export function createBox(fields: ReturnType<typeof createEnclosureFields>, changed: () => void) {
  const unit = units();
  const root = node('div', '', 'box-setup');
  const panel = node('strong');
  const height = node('input');
  height.id = 'enclosure-box-height';
  height.type = 'number';
  height.step = 'any';
  height.inputMode = 'decimal';
  height.placeholder = 'Enter height';
  height.oninput = changed;
  const label = node('label', 'Box height below panel (' + unit + ')');
  const total = node('p', '', 'box-total');
  total.id = 'enclosure-box-total';
  total.setAttribute('aria-live', 'polite');
  height.setAttribute('aria-describedby', total.id);
  label.append(height);
  const note = node('p', '', 'group-hint');
  root.append(panel, label, total, fields.basic, note);
  function explain() {
    note.textContent =
      (fields.mounting.value === 'cabinet-mounted'
        ? 'The cabinet adds the deck angle when mounted. '
        : '') +
      (label.hidden
        ? 'Use Custom measurements to edit this assembly.'
        : 'The box follows the panel edges. For slopes, offsets or wall thickness, use Custom measurements.');
  }
  fields.mounting.addEventListener('change', explain);
  let original: number | null = null;
  let display = '';
  function describe(doc: MeasuredEnclosure, h: number | null) {
    const { thickness } = doc.source.design.panel;
    total.textContent =
      h === null
        ? 'Height excludes the ' + shown(thickness) + ' ' + unit + ' panel.'
        : 'Box + panel · ' + shown(h + thickness) + ' ' + unit + ' tall';
  }
  return {
    root,
    height,
    hasHeight: () => !label.hidden && height.value !== '',
    render(doc: MeasuredEnclosure) {
      const { width, depth, thickness } = doc.source.design.panel;
      panel.textContent =
        'Panel · ' + [width, depth, thickness].map(shown).join(' × ') + ' ' + unit;
      label.hidden = total.hidden = !editable(doc);
      original = doc.body.kind === 'rectangular' ? doc.body.rearTop : null;
      display =
        original === null ? '' : String(Number((original * (unit === 'mm' ? 25.4 : 1)).toFixed(8)));
      height.value = display;
      describe(doc, original);
      explain();
    },
    preview(doc: MeasuredEnclosure) {
      const h =
        original !== null && height.value === display
          ? original
          : height.valueAsNumber / (unit === 'mm' ? 25.4 : 1);
      if (!editable(doc) || !Number.isFinite(h) || h <= 0)
        throw Error('Enter a box height greater than zero.');
      const { width, depth, thickness } = doc.source.design.panel;
      const next = createEnclosure(
        fields.read(doc.id, {
          body: {
            kind: 'rectangular',
            width,
            depth,
            frontTop: h,
            rearTop: h,
            wallThickness: null,
            baseThickness: null,
            usableInterior: null,
          },
          pose: { x: 0, y: 0, zRear: h + thickness, zFront: h + thickness },
        }),
        doc.source.design,
      );
      describe(doc, h);
      return next.then(current);
    },
    invalid() {
      total.textContent = 'Showing the previous measurements.';
    },
  };
}

export function inspector(
  stage: HTMLElement,
  heading: HTMLElement,
  intro: HTMLElement,
  sections: [string, ...HTMLElement[]][],
) {
  const body = node('div', '', 'dialog-body enclosure-scroll');
  const rail = node('div', '', 'enclosure-measurements');
  const head = node('div', '', 'box-heading');
  const expand = node('button', 'Expand all');
  expand.type = 'button';
  expand.id = 'enclosure-expand';
  head.append(intro, expand);
  rail.append(head);
  const groups = sections.map(([name, ...children], index) => {
    const group = node('details');
    group.open = index === 0;
    const summary = node('summary', name);
    group.append(summary, ...children);
    rail.append(group);
    return group;
  });
  function sync() {
    expand.textContent = groups.every((g) => g.open) ? 'Collapse all' : 'Expand all';
  }
  for (const group of groups) group.ontoggle = sync;
  expand.onclick = () => {
    const open = !groups.every((g) => g.open);
    for (const group of groups) group.open = open;
    if (camera) camera.open = open;
    sync();
  };
  const camera = stage.querySelector('details');
  if (camera) camera.open = !matchMedia('(max-width: 840px)').matches;
  body.append(heading, stage, rail);
  return body;
}

export function reviewGeometry(
  checks: HTMLElement,
  working: MeasuredEnclosure,
  g: EnclosureGeometry,
) {
  checks.replaceChildren();
  for (const [name, value] of [
    ['Footprint', g.checks.footprint],
    ['Mounting plane', g.checks.mountingPlane],
    ...(!working.measurements.installation?.supports.length
      ? [['Supports', g.checks.supports] as const]
      : []),
    ...(!working.measurements.service ? [['Service access', g.checks.serviceAccess] as const] : []),
  ] as const) {
    const li = document.createElement('li');
    li.textContent =
      name +
      ' — ' +
      (value.status === 'meets-modeled-condition'
        ? 'Modeled condition only'
        : value.status === 'conflict'
          ? 'Review conflict'
          : 'Unknown') +
      ': ' +
      value.message;
    checks.append(li);
  }
  const qualification = document.createElement('li');
  qualification.textContent =
    'Not qualified: no physical fit, hinge/latch, load or machining approval.';
  checks.append(qualification);
}

export function describeSource(
  working: MeasuredEnclosure,
  digest: string,
  cabinet: boolean,
  warning: HTMLElement,
  intro: HTMLElement,
  sourceText: HTMLElement,
) {
  const mismatch = working.source.sha256 !== digest;
  const portable = cabinet && working.mountingMode !== 'cabinet-mounted';
  warning.hidden = !mismatch && !portable;
  warning.textContent =
    (mismatch ? 'This enclosure uses a different controller. ' : '') +
    (portable ? 'For a fixed deck, choose Fixed cabinet deck or start a new box. ' : '') +
    'New from controller starts with the selected panel. Save only when ready to replace the saved draft.';
  intro.textContent = working.source.design.title ?? 'Untitled layout';
  const panel = working.source.design;
  sourceText.textContent =
    'Frozen controller: ' +
    (panel.title ?? 'Untitled layout') +
    ' · ' +
    panel.panel.width +
    ' × ' +
    panel.panel.depth +
    ' in · v' +
    working.source.version +
    ' · SHA-256 ' +
    working.source.sha256 +
    (working.source.sha256 !== digest
      ? ' · Current studio controller differs. Rebind is explicit.'
      : '') +
    (panel.panelImage ? ' · Local artwork reference only; image bytes are not included.' : '');
}
export function drawingKey() {
  const legend = document.createElement('p');
  legend.className = 'group-hint';
  legend.textContent =
    'Solid: body and panel face; long dash: slab bounds; short dash: measured usable interior; crosses: reference control centers. Top and underside keep X right and Y toward the player. Front and side keep Z up. Shaded boxes show occupied bounds and dotted boxes show space to keep clear. Rounded contours are omitted.';
  return legend;
}
