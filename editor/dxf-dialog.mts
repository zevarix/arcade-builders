import { normalizeDesign, designFileStem, at } from '../model.mjs';
import type { Design } from '../model.mjs';
import { buildDxfPackage } from './dxf-model.mjs';
import type { DxfPackage } from './dxf-model.mjs';
import { showDialog, setDialogBusy, $, el, units, errorMessage } from './dom.mjs';

type FileRecord = DxfPackage['schedule']['files'][number];
type Geometry = FileRecord['operations'][number]['geometry'];

function contour(g: Geometry): SVGElement {
  if (g.kind === 'CIRCLE') return el('circle', { cx: g.center[0], cy: g.center[1], r: g.radius });
  const [x, y] = at(g.vertices, 0);
  let path = 'M ' + x + ' ' + y;
  for (const [i, [x, y, b]] of g.vertices.entries()) {
    const [nx, ny] = at(g.vertices, (i + 1) % g.vertices.length);
    if (b === 0) path += ' L ' + nx + ' ' + ny;
    else {
      const r = (Math.hypot(nx - x, ny - y) * (1 + b * b)) / (4 * Math.abs(b));
      path +=
        ' A ' +
        r +
        ' ' +
        r +
        ' 0 ' +
        (Math.abs(b) > 1 ? 1 : 0) +
        ' ' +
        (b > 0 ? 1 : 0) +
        ' ' +
        nx +
        ' ' +
        ny;
    }
  }
  return el('path', { d: path + ' Z' });
}
function labelFile(f: FileRecord, u: string): string {
  return f.depthFromUnderside === null
    ? 'Through contours · ' + f.name
    : 'Blind ' + f.depthFromUnderside + ' ' + u + ' · ' + f.name;
}
export function openDxfDialog(
  getDesign: () => Design,
  download: (content: Blob | BlobPart, type: string, name: string) => void,
): void {
  if (document.querySelector('dialog[open]')) return;
  const source = getDesign(),
    snapshot = normalizeDesign(source);
  const dialog = document.createElement('dialog');
  dialog.id = 'dxf-dialog';
  dialog.setAttribute('aria-labelledby', 'dxf-title');
  const title = document.createElement('h1');
  title.id = 'dxf-title';
  title.textContent = 'CAD DXF export';
  const intro = document.createElement('p');
  intro.className = 'group-hint';
  intro.textContent =
    'Finished measured contours for CAD review, not machine instructions. Through operations and each blind depth are separate files. Review the files and schedule before downloading. No automatic compensation or physical fit qualification.';
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  function select(label: string, id: string, choices: readonly (readonly [string, string])[]) {
    const wrap = document.createElement('label'),
      control = document.createElement('select');
    control.id = id;
    control.style.cssText = 'width:100%;min-width:0';
    for (const [value, caption] of choices) control.add(new Option(caption, value));
    wrap.append(label, control);
    fields.append(wrap);
    return control;
  }
  const unit = select('DXF units', 'dxf-units', [
    ['in', 'Inches'],
    ['mm', 'Millimeters'],
  ]);
  unit.value = units();
  const file = select('Preview file', 'dxf-file', []);
  const summary = document.createElement('p');
  summary.id = 'dxf-summary';
  summary.className = 'layout-feedback';
  summary.setAttribute('role', 'status');
  const preview = document.createElement('div');
  preview.className = 'layout-preview';
  const svg = el('svg', {
    id: 'dxf-preview',
    role: 'img',
    'aria-label': 'Selected CAD contours, top view with front edge at bottom',
  });
  preview.append(svg);
  const detail = document.createElement('p');
  detail.id = 'dxf-detail';
  detail.className = 'group-hint';
  const operationList = document.createElement('ul');
  const evidence = document.createElement('div');
  evidence.id = 'dxf-evidence';
  const warning = document.createElement('p');
  warning.className = 'group-hint';
  warning.textContent =
    'Blind depth is measured from the original underside, but all files share the top-view coordinate system. No flipped setup is implied. Do not combine files into a single cutting operation. Unknown openings and artwork are excluded.';
  const checkLabel = document.createElement('label'),
    review = document.createElement('input');
  review.id = 'dxf-reviewed';
  review.type = 'checkbox';
  checkLabel.style.cssText = 'display:flex;align-items:flex-start;gap:8px';
  review.style.flexShrink = '0';
  checkLabel.append(
    review,
    ' I reviewed the contour files, depth schedule, omissions and warnings. I understand these are not qualified toolpaths.',
  );
  const actions = document.createElement('div');
  actions.className = 'actions layout-dialog-actions';
  const close = document.createElement('button'),
    submit = document.createElement('button');
  close.type = submit.type = 'button';
  close.textContent = 'Close';
  submit.textContent = 'Download CAD ZIP';
  submit.id = 'dxf-download';
  submit.className = 'primary';
  const feedback = document.createElement('p');
  feedback.className = 'layout-feedback';
  feedback.setAttribute('role', 'status');
  let candidate: DxfPackage | undefined,
    busy = false;
  function paragraph(parent: HTMLElement, text: string): void {
    const p = document.createElement('p');
    p.textContent = text;
    parent.append(p);
  }
  function renderFile(): void {
    svg.replaceChildren();
    operationList.replaceChildren();
    detail.textContent = '';
    const schedule = candidate?.schedule,
      f = schedule?.files.find((f) => f.name === file.value);
    if (!schedule || !f) return;
    const p = schedule.panel,
      u = schedule.units,
      pad = Math.max(p.width, p.depth) * 0.04;
    svg.setAttribute('viewBox', [-pad, -pad, p.width + 2 * pad, p.depth + 2 * pad].join(' '));
    const group = el('g', {
      transform: 'translate(0 ' + p.depth + ') scale(1 -1)',
      fill: 'none',
      stroke: 'var(--ink)',
      'stroke-width': 1.5,
    });
    for (const operation of f.operations) {
      const path = contour(operation.geometry);
      path.setAttribute('data-layer', operation.layer);
      path.setAttribute('vector-effect', 'non-scaling-stroke');
      group.append(path);
      const li = document.createElement('li');
      li.textContent = operation.label + ' · ' + operation.layer + ' · handle ' + operation.handle;
      operationList.append(li);
    }
    svg.append(group);
    detail.textContent =
      f.name +
      ' · ' +
      f.operations.length +
      ' closed contours. ' +
      (f.depthFromUnderside === null
        ? 'Through operations and finished panel outline.'
        : 'Blind depth ' +
          f.depthFromUnderside +
          ' ' +
          u +
          ' from underside; ' +
          f.remainingThickness +
          ' ' +
          u +
          ' nominal remaining material.');
  }
  const section = document.createElement('button');
  section.type = 'button';
  section.id = 'dxf-section';
  section.textContent = 'View cross section';
  section.addEventListener('click', () => {
    const pkg = candidate;
    if (!pkg || busy) return;
    if (getDesign() !== source) {
      feedback.textContent = 'Design changed. Close and reopen before viewing a section.';
      return;
    }
    busy = true;
    controls();
    void import('./panel-section-editor.mjs')
      .then(({ openSection }) => openSection(pkg, section, contour, download))
      .catch((e: unknown) => {
        feedback.textContent = errorMessage(e);
      })
      .finally(() => {
        busy = false;
        controls();
      });
  });
  const inspect = document.createElement('button');
  inspect.id = 'dxf-inspect';
  inspect.type = 'button';
  inspect.textContent = 'Check measurements';
  inspect.addEventListener('click', () => {
    const pkg = candidate;
    if (!pkg || busy) return;
    if (getDesign() !== source) {
      feedback.textContent = 'Design changed. Close and reopen before checking measurements.';
      return;
    }
    busy = true;
    controls();
    void import('./inspection-editor.mjs')
      .then(({ openInspection }) => openInspection(pkg, inspect, download))
      .catch((e: unknown) => {
        feedback.textContent = errorMessage(e);
      })
      .finally(() => {
        busy = false;
        controls();
      });
  });
  function controls(): void {
    setDialogBusy(dialog, busy);
    close.disabled = unit.disabled = busy;
    section.disabled = inspect.disabled = file.disabled = busy || !candidate;
    review.disabled = busy || !candidate;
    submit.disabled = busy || !candidate || !review.checked;
  }
  function refresh(): void {
    candidate = undefined;
    review.checked = false;
    file.replaceChildren();
    svg.replaceChildren();
    detail.textContent = '';
    operationList.replaceChildren();
    evidence.replaceChildren();
    feedback.textContent = '';
    summary.classList.remove('problem');
    try {
      const next = buildDxfPackage(snapshot, unit.value === 'mm' ? 'mm' : 'in');
      if (next.files.length > 30)
        throw Error(
          'CAD ZIP permits up to 30 DXF files plus design and schedule. Too many distinct blind depths; no files omitted.',
        );
      const s = next.schedule,
        p = s.panel,
        u = s.units;
      summary.textContent =
        next.files.length +
        ' DXF files · ' +
        p.width +
        ' × ' +
        p.depth +
        ' ' +
        u +
        ' panel · ' +
        p.thickness +
        ' ' +
        u +
        ' thick. CAD origin front-left; X right, Y toward rear.';
      for (const f of s.files) file.add(new Option(labelFile(f, u), f.name));
      paragraph(evidence, s.fabricationReview);
      if (s.omittedOpenings.length)
        paragraph(
          evidence,
          'Unknown openings omitted: ' + s.omittedOpenings.map((p) => p.label).join(', ') + '.',
        );
      for (const a of s.advisories.slice(0, 30)) paragraph(evidence, a);
      if (s.advisories.length > 30)
        paragraph(
          evidence,
          s.advisories.length - 30 + ' more advisory warnings in operations.json.',
        );
      paragraph(
        evidence,
        'Includes reference-only design.json and operations.json. This CAD package is not a complete project backup; image bytes are not included.',
      );
      candidate = next;
      renderFile();
    } catch (error) {
      summary.textContent = errorMessage(error);
      summary.classList.add('problem');
    }
    controls();
  }
  unit.addEventListener('change', refresh);
  file.addEventListener('change', renderFile);
  review.addEventListener('change', controls);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (e) => {
    if (busy) e.preventDefault();
  });
  submit.addEventListener('click', () => {
    const pkg = candidate;
    if (busy || !pkg || !review.checked) return;
    if (getDesign() !== source) {
      candidate = undefined;
      controls();
      feedback.textContent = 'Design changed. Close and reopen before exporting.';
      return;
    }
    busy = true;
    controls();
    feedback.textContent = 'Preparing CAD package...';
    void import('./archive.mjs')
      .then(({ storeZip }) => {
        if (getDesign() !== source) throw Error('Design changed. Close and reopen.');
        const enc = new TextEncoder();
        const entries = [
          ...pkg.files.map((f) => ({ name: f.name, data: enc.encode(f.content) })),
          {
            name: 'operations.json',
            data: enc.encode(JSON.stringify(pkg.schedule, null, 2) + '\n'),
          },
          { name: 'design.json', data: enc.encode(JSON.stringify(snapshot, null, 2) + '\n') },
        ];
        download(
          storeZip(entries),
          'application/zip',
          designFileStem(snapshot) + '-cad-' + pkg.schedule.units + '.zip',
        );
        feedback.textContent =
          'CAD ZIP ready. Retain the operation schedule with the contour files.';
      })
      .catch((error) => {
        feedback.textContent = 'Export failed: ' + errorMessage(error);
      })
      .finally(() => {
        busy = false;
        controls();
      });
  });
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      $('export-dxf').focus();
    },
    { once: true },
  );
  actions.append(close, inspect, submit);
  dialog.append(
    title,
    intro,
    fields,
    summary,
    section,
    preview,
    detail,
    operationList,
    evidence,
    warning,
    checkLabel,
    feedback,
    actions,
  );
  $('workspace').append(dialog);
  refresh();
  showDialog(dialog);
}
