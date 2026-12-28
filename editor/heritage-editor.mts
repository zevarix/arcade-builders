import { referenceFit } from './reference-fit.mjs';
import { fields, inspectShell, type Cabinet } from './cabinet-model.mjs';
import { choiceField, decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { $, errorMessage, loadStyles, showDialog, shown, units } from './dom.mjs';
import {
  identifyDrawing,
  references,
  referenceCopy,
  referenceName,
  referenceShell,
  sourceNote,
  type Measurements,
} from './heritage-model.mjs';

function node<K extends keyof HTMLElementTagNameMap>(key: K, text = '', id = '') {
  const item = document.createElement(key);
  if (id) item.id = 'heritage-' + id;
  item.textContent = text;
  return item;
}
function button(id: string, label: string, run: () => void) {
  const b = node('button', label, id);
  b.type = 'button';
  b.onclick = run;
  return b;
}
function link(title: string, url: string) {
  const a = node('a', title);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
function drawingCheck(source: (typeof references)[number]) {
  const file = node('input', '', 'drawing-file'),
    status = node('p', '', 'drawing-status');
  file.type = 'file';
  file.hidden = true;
  file.accept = '.dxf,.pdf';
  status.role = 'status';
  const match = button('match', 'Compare local DXF or PDF', () => file.click());
  async function compare(selected: File) {
    match.disabled = true;
    status.textContent = 'Comparing locally…';
    try {
      const kind = await identifyDrawing(source, selected);
      status.textContent = kind
        ? kind + ' bytes match this study. Check the cabinet variant and physical parts separately.'
        : 'Different file. Check the revision before using these spans.';
    } catch (err: unknown) {
      status.textContent = errorMessage(err);
    } finally {
      match.disabled = false;
    }
  }
  file.onchange = () => {
    const selected = file.files?.[0];
    file.value = '';
    if (selected && !match.disabled) void compare(selected);
  };
  return [
    node('p', 'Compare a drawing with the file measured here. Nothing is uploaded or saved.'),
    match,
    file,
    status,
  ];
}
function distance(key: string, n: number | null = null) {
  const el = decimalInput(node('input', '', key));
  if (n !== null) el.value = shown(n);
  else el.placeholder = 'Unknown';
  return el;
}
function outline(
  profile: ReturnType<typeof inspectShell>['profile'],
  depth: number,
  height: number,
) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const pad = Math.max(depth, height) * 0.04;
  svg.setAttribute('viewBox', [-pad, -pad, depth + 2 * pad, height + 2 * pad].join(' '));
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '150');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Your measured side profile, rear at left and player at right');
  const polygon = document.createElementNS(ns, 'polygon');
  polygon.setAttribute('points', profile.map(({ y, z }) => y + ',' + (height - z)).join(' '));
  polygon.setAttribute('fill', 'currentColor');
  polygon.setAttribute('fill-opacity', '0.12');
  polygon.setAttribute('stroke', 'currentColor');
  polygon.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(polygon);
  return svg;
}
function dimensions(r: (typeof references)[number]) {
  const section = node('div');
  const suffix = ' (' + units() + ')';
  const width = distance('width', r.width),
    height = distance('height', r.height);
  const inputs = new Map<keyof Measurements, HTMLInputElement>();
  function optional(key: keyof Measurements) {
    const el = distance(key);
    inputs.set(key, el);
    return labeledField(fields[key] + suffix, el);
  }
  const body = fieldGrid(
    labeledField('Width' + suffix, width),
    labeledField('Height' + suffix, height),
    optional('left'),
    optional('right'),
    optional('base'),
  );
  const side = node('details');
  side.append(
    node('summary', 'Measured side profile'),
    node(
      'p',
      'Measure depths from the rear and heights from the floor. Enter the control ledge, display rake and marquee to see your outline.',
    ),
    fieldGrid(
      optional('rearY'),
      optional('run'),
      optional('rear'),
      optional('front'),
      optional('rakeY'),
      optional('rakeZ'),
      optional('crownY'),
      optional('crownZ'),
    ),
  );
  const status = node('p', '', 'profile'),
    drawing = node('div', '', 'outline'),
    error = node('p', '', 'error');
  status.role = 'status';
  error.role = 'alert';
  section.append(body, side, status, drawing, error);
  function summary(value: number | null) {
    return value === null ? 'Unknown' : shown(value) + ' ' + units();
  }
  function read(applying = false) {
    drawing.replaceChildren();
    status.textContent = '';
    try {
      const w = readDecimal(width, r.width),
        h = readDecimal(height, r.height);
      if (!w || !h || w < 0 || h < 0 || w > 1000 || h > 1000) {
        if (applying) (!w || w < 0 || w > 1000 ? width : height).focus();
        throw Error('Use positive width and height up to 1,000 inches.');
      }
      const measured: Measurements = {};
      for (const [key, el] of inputs) {
        const n = readDecimal(el, null);
        if (n === undefined) throw Error('Complete or clear the value for ' + fields[key] + '.');
        measured[key] = n;
      }
      const { depth, inside, profile } = inspectShell(referenceShell(w, h, measured));
      status.textContent =
        'Inside width ' +
        summary(inside) +
        ' · Profile depth ' +
        summary(depth) +
        '\nPublished outside depth ' +
        summary(r.depth);
      if (depth !== null) drawing.append(outline(profile, depth, h));
      error.textContent = '';
      return { w, h, measured };
    } catch (err) {
      error.textContent = errorMessage(err);
      if (applying) error.scrollIntoView({ block: 'nearest' });
      return null;
    }
  }
  section.oninput = () => read();
  read();
  return { section, error, read };
}
let styled = false;
export async function cabinetReferences(
  c: Cabinet,
  impact: string,
  apply: (next: Cabinet) => void,
) {
  if (!styled) {
    await loadStyles('./heritage.css');
    styled = true;
  }
  const dialog = node('dialog', '', 'dialog');
  dialog.setAttribute('aria-labelledby', 'heritage-title');
  const title = node('h1', 'Cabinet references', 'title');
  const current = inspectShell(c.shell);
  const first = references.find((r) => sourceNote(r) === c.review?.source) ?? references[0];
  if (!first) throw Error('No cabinet references available.');
  const body = node('div'),
    summary = node('div'),
    preview = node('div');
  body.className = 'dialog-body';
  const checks = new Map<string, ReturnType<typeof referenceFit>>();
  function discardAllowed() {
    return (
      !Array.from(checks.values()).some((check) => check.isDirty()) ||
      confirm(
        'Discard unsaved measurements for all cabinet references? Download a check for each reference you want to keep.',
      )
    );
  }
  dialog.addEventListener('cancel', (event) => {
    if (!discardAllowed()) event.preventDefault();
  });
  function cancel() {
    if (!discardAllowed()) return false;
    dialog.close();
    return true;
  }
  function draw(id: string) {
    const r = references.find((item) => item.id === id);
    if (!r) return;
    const description = node('p', r.variant + ' · ' + r.family, 'summary');
    description.role = 'status';
    const table = node('table', '', 'sizes');
    table.append(node('caption', 'Outside dimensions (' + units() + ')'));
    table.className = 'heritage-sizes';
    const header = table.createTHead().insertRow();
    for (const name of ['Axis', 'Published', 'Your shell']) header.append(node('th', name));
    const rows = table.createTBody();
    for (const key of ['width', 'depth', 'height'] as const) {
      const row = rows.insertRow(),
        n = current[key];
      row.append(
        node('th', key.charAt(0).toUpperCase() + key.slice(1)),
        node('td', shown(r[key])),
        node('td', n === null ? 'Unknown' : shown(n)),
      );
    }
    const measurement = r.plan
      ? 'Arcade History lists the envelope. The reconstruction is a separate source.'
      : r.manual
        ? 'The manufacturer’s published size may include overhangs and hardware.'
        : 'Vendor dimensions may include protruding hardware.';
    const caution = node('p', r.caution, 'caution');
    const notes = node('details');
    notes.append(
      node('summary', 'Sources and evidence'),
      node(
        'p',
        r.contributor + ' · ' + r.revision + '\n' + r.region + ' · ' + r.format + ' · ' + r.unit,
      ),
      node('p', r.stock + ' ' + r.report),
    );
    if (r.side) {
      const { dxfDepth, dxfHeight, pdfDepth, pdfHeight } = r.side;
      const spans = node('table', '', 'side');
      spans.className = 'heritage-sizes';
      spans.append(node('caption', 'Side outline only (' + units() + ')'));
      spans
        .createTHead()
        .insertRow()
        .append(node('th', 'Span'), node('th', 'DXF'), node('th', 'PDF'));
      const values = spans.createTBody();
      function span(name: string, dxf: number, pdf: number) {
        values.insertRow().append(node('th', name), node('td', shown(dxf)), node('td', shown(pdf)));
      }
      span('Depth', dxfDepth, pdfDepth);
      span('Height', dxfHeight, pdfHeight);
      notes.append(
        spans,
        node(
          'p',
          'The PDF is shorter on both axes. DXF units are assumed to be inches. Check your print, stock and door separately. These file measurements do not change your shell.',
        ),
      );
    }
    if (r.drawing) notes.append(...drawingCheck(r));
    if (r.estimate !== null)
      notes.append(
        node(
          'p',
          'Publisher accuracy estimate · ' +
            r.estimate +
            '%. This score gives no dimensional tolerance.',
        ),
      );
    notes.append(node('p', r.terms));
    const links = node('div');
    links.append(
      link(
        r.plan
          ? 'Arcade History listing'
          : r.manual
            ? r.manual + ' (PDF)'
            : 'Vendor specifications',
        r.specification,
      ),
    );
    if (r.plan) links.append(link('Drawing notes', r.plan));
    links.append(link('How to check a reference', './docs/cabinet/references/'));
    notes.append(links);
    const row = node('div');
    row.className = 'actions';
    const start = button('preview', 'Preview custom shell', () => {
      comparison.hidden = true;
      preview.hidden = false;
      body.scrollTop = 0;
      const { section, error, read } = dimensions(r);
      const back = button('back', 'Back', () => {
        preview.hidden = true;
        comparison.hidden = false;
        start.focus();
      });
      const create = button('apply', 'Use custom shell', () => {
        const values = read(true);
        if (!values) return;
        create.disabled = true;
        void referenceCopy(r, values.w, values.h, values.measured)
          .then((next) => {
            if (!dialog.open || preview.hidden || !create.isConnected) return;
            if (cancel()) apply(next);
            else create.disabled = false;
          })
          .catch((err: unknown) => {
            create.disabled = false;
            error.textContent = errorMessage(err);
          });
      });
      create.className = 'primary';
      const actions = node('div');
      actions.className = 'actions';
      actions.append(button('cancel', 'Cancel', cancel), create);
      preview.replaceChildren(
        back,
        node('h2', r.title + ' · Custom'),
        node(
          'p',
          'Adjust width and height for overhangs, feet and hardware. Measure base depth separately. Leave other unknowns blank. Back discards this preview.',
        ),
        section,
        node('p', r.caution),
        node('p', impact, 'impact'),
        node(
          'p',
          'Review stores the published size as an unverified source. Replace it with your own measurements before checking tolerances. No cut or opening is verified.',
        ),
        actions,
      );
      back.focus();
    });
    start.className = 'primary';
    row.append(button('close', 'Close', cancel), start);
    const check = checks.get(id) ?? referenceFit(r);
    checks.set(id, check);
    summary.replaceChildren(
      description,
      table,
      node(
        'p',
        measurement +
          ' Your shell uses its outside width, maximum profile depth and height without hardware.',
      ),
      caution,
      notes,
      check.details,
      row,
    );
  }
  const select = choiceField(
    'heritage-choice',
    'Cabinet',
    references.map((r) => [r.id, referenceName(r)]),
    first.id,
    draw,
  );
  const comparison = node('div');
  comparison.append(select, summary);
  preview.hidden = true;
  body.append(comparison, preview);
  dialog.append(title, body);
  const trigger = document.getElementById('cab-references');
  dialog.onclose = () => {
    dialog.remove();
    if (document.activeElement === document.body) trigger?.focus({ preventScroll: true });
  };
  $('workspace').append(dialog);
  draw(first.id);
  showDialog(dialog);
}
