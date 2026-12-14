import { normalizeDesign, designFileStem } from '../model.mjs';
import type { Design } from '../model.mjs';
import type { ExportKind } from './export-workflow.mjs';
import { $, drawingMode, units, errorMessage } from './dom.mjs';

export function initializeDownloads(getDesign: () => Design, open: (next: Design) => void): void {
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
  async function exportFile(button: HTMLButtonElement, kind: ExportKind): Promise<void> {
    if (exporting) return;
    exporting = button.disabled = true;
    try {
      const snapshot = normalizeDesign(getDesign()),
        mode = drawingMode(),
        measurementUnits = units();
      const { executeExport } = await import('./export-workflow.mjs');
      await executeExport(snapshot, mode, measurementUnits, kind, download);
    } catch (error) {
      exportError(error);
    } finally {
      exporting = button.disabled = false;
    }
  }
  function exportError(error: unknown): void {
    const message = $('export-state');
    message.hidden = false;
    message.textContent = 'Export failed: ' + errorMessage(error);
    message.classList.add('problem');
  }
  $('project-library').addEventListener('click', () => {
    if (!exporting)
      void import('./library-dialog.mjs')
        .then(({ openLibraryDialog }) => openLibraryDialog({ getDesign, open, download }))
        .catch(exportError);
  });
  $('print-actual').addEventListener('click', () => {
    if (!exporting)
      void import('./print-dialog.mjs')
        .then(({ openPrintDialog }) => openPrintDialog(getDesign, download))
        .catch(exportError);
  });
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
  for (const [id, kind] of [
    ['export', 'svg'],
    ['export-png', 'png'],
    ['export-archive', 'archive'],
    ['export-pdf', 'pdf'],
  ] as const)
    $(id).addEventListener('click', () => void exportFile($(id), kind));
}
