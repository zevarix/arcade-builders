import { normalizeDesign, designFileStem } from '../model.mjs';
import type { Design } from '../model.mjs';
import { PRINT_PAPERS, planPrint, artworkRasterSize } from './print-model.mjs';
import type { PrintOptions, PrintPlan } from './print-model.mjs';
import { checkPrintGeometry, buildActualSizePdf } from './print-pdf.mjs';
import { hasPanelArtwork } from '../decal-model.mjs';
import { showDialog, setDialogBusy, $, units, factor, errorMessage, el } from './dom.mjs';

async function renderedArtwork(design: Design): Promise<Uint8Array> {
  const { artworkSvg } = await import('../exports.mjs');
  const data = design.panelImage
    ? await (await import('./image-assets.mjs')).requireImage(design.panelImage)
    : undefined;
  const url = URL.createObjectURL(new Blob([artworkSvg(design, data)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const size = artworkRasterSize(design.panel),
      canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Artwork rendering is unavailable.');
    ctx.drawImage(img, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error('Artwork encoding failed.'))),
        'image/png',
      ),
    );
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function openPrintDialog(
  getDesign: () => Design,
  download: (content: Blob | BlobPart, type: string, name: string) => void,
): void {
  if (document.querySelector('dialog[open]')) return;
  const source = getDesign(),
    design = normalizeDesign(source),
    unit = units(),
    conversion = factor();
  const dialog = document.createElement('dialog');
  dialog.id = 'actual-print-dialog';
  dialog.setAttribute('aria-labelledby', 'print-title');
  const title = document.createElement('h1');
  title.id = 'print-title';
  title.textContent = 'Actual-size PDF';
  const intro = document.createElement('p');
  intro.className = 'group-hint';
  intro.textContent =
    'Tiled sheets overlap. Single-sheet mode requires the panel to fit at 100%. The separate PDF build plan is a scaled overview.';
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
  const paper = select(
    'Paper',
    'print-paper',
    PRINT_PAPERS.map((p) => [p.id, p.label]),
  );
  const orientation = select('Orientation', 'print-orientation', [
    ['portrait', 'Portrait'],
    ['landscape', 'Landscape'],
  ]);
  const mode = select('Output', 'print-mode', [
    ['tiled', 'Tiled sheets'],
    ['single', 'Single sheet (must fit)'],
  ]);
  const kind = select('Content', 'print-kind', [
    ['drill', 'Drilling template (vector)'],
    ['artwork', 'Artwork only (raster PDF)'],
  ]);
  const artwork = Array.from(kind.options).find((o) => o.value === 'artwork');
  if (artwork) artwork.disabled = !hasPanelArtwork(design);
  function amount(label: string, id: string, value: number, min: number, max: number) {
    const wrap = document.createElement('label'),
      control = document.createElement('input');
    control.id = id;
    control.type = 'number';
    control.step = 'any';
    control.min = String(min * conversion);
    control.max = String(max * conversion);
    control.value = String(value * conversion);
    wrap.append(label + ' (' + unit + ')', control);
    fields.append(wrap);
    return control;
  }
  const margin = amount('Paper margin', 'print-margin', 0.25, 0.25, 1);
  const overlap = amount('Overlap', 'print-overlap', 0.5, 0.25, 1.5);
  const preview = document.createElement('div');
  preview.className = 'layout-preview';
  const svg = el('svg', { role: 'img', 'aria-label': 'Sheet coverage preview' });
  preview.append(svg);
  const summary = document.createElement('p');
  summary.id = 'print-summary';
  summary.className = 'layout-feedback';
  summary.setAttribute('role', 'status');
  const note = document.createElement('p');
  note.className = 'group-hint';
  note.textContent =
    'Print one test sheet at 100%, not Fit. Check both sides of the 1 in (25.4 mm) square and a longer known span. Match numbered seam marks. Confirm scale with the print shop; physical fit is not qualified.';
  const status = document.createElement('p');
  status.className = 'layout-feedback';
  status.setAttribute('role', 'status');
  const actions = document.createElement('div');
  actions.className = 'actions layout-dialog-actions';
  const close = document.createElement('button'),
    submit = document.createElement('button');
  close.type = submit.type = 'button';
  close.textContent = 'Close';
  submit.textContent = 'Download actual-size PDF';
  submit.id = 'print-download';
  submit.className = 'primary';
  let candidate: PrintOptions | undefined,
    busy = false;
  const measure = (n: number) => String(Math.round(n * conversion * 1000) / 1000);
  function coverage(plan: PrintPlan): void {
    const first = plan.tiles[0],
      last = plan.tiles.at(-1);
    if (!first || !last) return;
    const w = last.x - first.x + plan.contentWidth,
      h = last.y - first.y + plan.contentHeight;
    svg.setAttribute('viewBox', [first.x, first.y, w, h].join(' '));
    svg.replaceChildren(
      el('rect', {
        x: 0,
        y: 0,
        width: design.panel.width,
        height: design.panel.depth,
        rx: design.panel.radius,
        fill: 'var(--line-2)',
        stroke: 'var(--ink)',
        'vector-effect': 'non-scaling-stroke',
      }),
    );
    const fs = Math.min(plan.contentWidth, plan.contentHeight) * 0.13;
    for (const tile of plan.tiles) {
      svg.append(
        el('rect', {
          x: tile.x,
          y: tile.y,
          width: plan.contentWidth,
          height: plan.contentHeight,
          fill: 'none',
          stroke: 'var(--ink)',
          'stroke-dasharray': '4 3',
          'vector-effect': 'non-scaling-stroke',
        }),
      );
      svg.append(
        el(
          'text',
          {
            x: tile.x + plan.contentWidth / 2,
            y: tile.y + plan.contentHeight / 2,
            fill: 'var(--ink)',
            'font-size': fs,
            'text-anchor': 'middle',
            'dominant-baseline': 'middle',
          },
          'R' + (tile.row + 1) + ' C' + (tile.col + 1),
        ),
      );
    }
  }
  function refresh(): void {
    candidate = undefined;
    submit.disabled = true;
    summary.classList.remove('problem');
    status.textContent = '';
    svg.replaceChildren();
    try {
      const selected = PRINT_PAPERS.find((p) => p.id === paper.value);
      if (!selected || !margin.validity.valid || !overlap.validity.valid)
        throw Error('Choose valid margins and overlap.');
      const options: PrintOptions = {
        paper: selected.id,
        orientation: orientation.value === 'landscape' ? 'landscape' : 'portrait',
        mode: mode.value === 'single' ? 'single' : 'tiled',
        kind: kind.value === 'artwork' ? 'artwork' : 'drill',
        margin: margin.valueAsNumber / conversion,
        overlap: overlap.valueAsNumber / conversion,
        units: unit,
      };
      const plan = planPrint(design.panel, options);
      coverage(plan);
      checkPrintGeometry(design, options.kind);
      const count = plan.tiles.length;
      summary.textContent =
        count +
        ' sheet' +
        (count === 1 ? '' : 's') +
        ' (' +
        plan.columns +
        ' across x ' +
        plan.rows +
        ' down). Paper ' +
        measure(plan.paperWidth) +
        ' x ' +
        measure(plan.paperHeight) +
        ' ' +
        unit +
        '; usable drawing area ' +
        measure(plan.contentWidth) +
        ' x ' +
        measure(plan.contentHeight) +
        ' ' +
        unit +
        '. Actual size: 100%.' +
        (options.kind === 'artwork'
          ? ' Rasterized artwork: ' +
            artworkRasterSize(design.panel).ppi +
            ' ppi output; source detail may be lower.'
          : ' Known through-openings only; blind cuts, unknown openings and artwork are omitted.');
      candidate = options;
      submit.disabled = busy;
    } catch (error) {
      summary.textContent = errorMessage(error);
      summary.classList.add('problem');
    }
  }
  function setBusy(value: boolean): void {
    busy = value;
    setDialogBusy(dialog, value);
    close.disabled = value;
    for (const input of [paper, orientation, mode, kind, margin, overlap]) input.disabled = value;
    submit.disabled = value || !candidate;
  }
  fields.addEventListener('input', refresh);
  fields.addEventListener('change', refresh);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (e) => {
    if (busy) e.preventDefault();
  });
  submit.addEventListener('click', () => {
    const options = candidate;
    if (busy || !options) return;
    if (getDesign() !== source) {
      status.textContent = 'Design changed. Close and reopen.';
      submit.disabled = true;
      return;
    }
    setBusy(true);
    status.textContent = 'Preparing actual-size PDF...';
    void (async () => {
      try {
        const { loadPdfLib } = await import('./export-workflow.mjs');
        const bytes = await buildActualSizePdf(
          design,
          await loadPdfLib(),
          options,
          options.kind === 'artwork' ? await renderedArtwork(design) : undefined,
        );
        download(
          new Uint8Array(bytes),
          'application/pdf',
          designFileStem(design) + '-actual-size-' + options.kind + '.pdf',
        );
        status.textContent = 'Download ready. Print at 100% and verify both calibration axes.';
      } catch (error) {
        status.textContent = 'Export failed: ' + errorMessage(error);
      } finally {
        setBusy(false);
      }
    })();
  });
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      $('print-actual').focus();
    },
    { once: true },
  );
  actions.append(close, submit);
  dialog.append(title, intro, fields, preview, summary, note, status, actions);
  $('workspace').append(dialog);
  refresh();
  showDialog(dialog);
}
