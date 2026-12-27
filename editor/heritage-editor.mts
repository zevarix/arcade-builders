import { referenceFit } from './reference-fit.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { choiceField, decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { $, errorMessage, loadStyles, showDialog, shown, units } from './dom.mjs';
import { references, referenceCopy, referenceName, sourceNote } from './heritage-model.mjs';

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
function distance(key: string, n: number | null = null) {
  const el = decimalInput(node('input', '', key));
  if (n !== null) el.value = shown(n);
  return el;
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
      link(r.plan ? 'Arcade History listing' : 'Vendor specifications', r.specification),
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
      const width = distance('width', r.width),
        height = distance('height', r.height);
      const fields = fieldGrid(
        labeledField('Width (' + units() + ')', width),
        labeledField('Height (' + units() + ')', height),
      );
      const back = button('back', 'Back', () => {
        preview.hidden = true;
        comparison.hidden = false;
        start.focus();
      });
      const error = node('p', '', 'error');
      error.role = 'alert';
      const create = button('apply', 'Use custom shell', () => {
        const w = readDecimal(width, r.width),
          h = readDecimal(height, r.height);
        if (!w || !h || w < 0 || h < 0 || w > 1000 || h > 1000) {
          error.textContent = 'Use positive dimensions up to 1,000 inches.';
          (!w || w < 0 || w > 1000 ? width : height).focus();
          return;
        }
        create.disabled = true;
        void referenceCopy(r, w, h)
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
          'Adjust width and height for overhangs, feet and hardware. Other dimensions stay blank. Measure the base depth separately.',
        ),
        fields,
        node('p', r.caution),
        node('p', impact, 'impact'),
        node(
          'p',
          'Review stores the published size as an unverified source. Replace it with your own measurements before checking tolerances. No cut or opening is verified.',
        ),
        error,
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
