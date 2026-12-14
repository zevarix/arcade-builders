import { normalizeDesign, designFileStem } from '../model.mjs';
import type { Design } from '../model.mjs';
import { $, drawingMode, units, errorMessage } from './dom.mjs';

export function initializeDownloads(getDesign: () => Design): void {
  function download(content: Blob | BlobPart, type: string, name: string): void {
    const url = URL.createObjectURL(
        content instanceof Blob ? content : new Blob([content], { type }),
      ),
      a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  let exporting = false;
  async function exportFile(button: HTMLButtonElement, create: () => Promise<void>): Promise<void> {
    if (exporting) return;
    exporting = true;
    button.disabled = true;
    const message = $('export-state');
    message.hidden = false;
    message.textContent = 'Preparing download...';
    message.classList.remove('problem');
    try {
      await create();
      message.textContent = 'Download ready.';
    } catch (error) {
      message.textContent = 'Export failed: ' + errorMessage(error);
      message.classList.add('problem');
    } finally {
      exporting = false;
      button.disabled = false;
    }
  }
  async function loadPdfLib() {
    if (!globalThis.PDFLib) await import('../vendor/pdf-lib.min.js');
    if (!globalThis.PDFLib) throw Error('PDF library could not be loaded.');
    return globalThis.PDFLib;
  }
  $('save').addEventListener('click', () => {
    const design = getDesign();
    if (
      design.panelImage &&
      !confirm(
        'Save reference-only JSON? Image bytes are not included. Use ZIP archive for a complete artwork backup.',
      )
    )
      return;
    download(
      JSON.stringify(design, null, 2) + '\n',
      'application/json',
      designFileStem(design) + '.json',
    );
  });
  $('export').addEventListener(
    'click',
    () =>
      void exportFile($('export'), async () => {
        const snapshot = normalizeDesign(getDesign()),
          mode = drawingMode();
        const { exportSvg } = await import('../exports.mjs');
        const image =
          mode === 'layout' && snapshot.panelImage
            ? await (await import('./image-assets.mjs')).requireImage(snapshot.panelImage)
            : undefined;
        download(
          exportSvg(snapshot, mode, image),
          'image/svg+xml',
          designFileStem(snapshot) + '-' + mode + '.svg',
        );
      }),
  );
  $('export-png').addEventListener(
    'click',
    () =>
      void exportFile($('export-png'), async () => {
        const snapshot = normalizeDesign(getDesign()),
          mode = drawingMode();
        const { pngImage } = await import('../exports.mjs');
        download(
          await pngImage(snapshot, mode),
          'image/png',
          designFileStem(snapshot) + '-' + mode + '.png',
        );
      }),
  );
  $('export-archive').addEventListener(
    'click',
    () =>
      void exportFile($('export-archive'), async () => {
        const snapshot = normalizeDesign(getDesign());
        const measurementUnits = units();
        const { buildArchive } = await import('./archive.mjs');
        download(
          await buildArchive(snapshot, measurementUnits, await loadPdfLib()),
          'application/zip',
          designFileStem(snapshot) + '-archive.zip',
        );
      }),
  );
  $('export-pdf').addEventListener(
    'click',
    () =>
      void exportFile($('export-pdf'), async () => {
        const snapshot = normalizeDesign(getDesign()),
          measurementUnits = units();
        const { buildPlan } = await import('../exports.mjs');
        download(
          new Uint8Array(await buildPlan(snapshot, await loadPdfLib(), measurementUnits)),
          'application/pdf',
          designFileStem(snapshot) + '-build-plan.pdf',
        );
      }),
  );
}
