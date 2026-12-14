import type { Design } from '../model.mjs';

interface Actions {
  getDesign: () => Design;
  open: (next: Design) => void;
  download: (content: Blob | BlobPart, type: string, name: string) => void;
}

export async function openDownloadDialog(
  id: 'project-library' | 'print-actual' | 'export-dxf',
  actions: Actions,
): Promise<void> {
  const { getDesign, download } = actions;
  if (id === 'project-library') {
    const { openLibraryDialog } = await import('./library-dialog.mjs');
    await openLibraryDialog(actions);
  } else if (id === 'print-actual') {
    const { openPrintDialog } = await import('./print-dialog.mjs');
    openPrintDialog(getDesign, download);
  } else {
    const { openDxfDialog } = await import('./dxf-dialog.mjs');
    openDxfDialog(getDesign, download);
  }
}
