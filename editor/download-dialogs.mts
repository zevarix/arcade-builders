import type { Design } from '../model.mjs';

interface Actions {
  getDesign: () => Design;
  open: (next: Design, switched?: boolean) => void;
  download: (content: Blob | BlobPart, type: string, name: string) => void;
}

export async function openDownloadDialog(
  id: 'project-library' | 'plan-enclosure' | 'plan-dock' | 'print-actual' | 'export-dxf',
  actions: Actions,
): Promise<void> {
  const { getDesign, download } = actions;
  if (id === 'project-library') {
    const { openLibraryDialog } = await import('./library-dialog.mjs');
    await openLibraryDialog(actions);
  } else if (id === 'plan-enclosure') {
    const { openEnclosureDialog } = await import('./enclosure-dialog.mjs');
    await openEnclosureDialog(getDesign, download);
  } else if (id === 'plan-dock') {
    const { openDockDialog } = await import('./dock-dialog.mjs');
    await openDockDialog(download, getDesign);
  } else if (id === 'print-actual') {
    const { openPrintDialog } = await import('./print-dialog.mjs');
    openPrintDialog(getDesign, download);
  } else {
    const { openDxfDialog } = await import('./dxf-dialog.mjs');
    openDxfDialog(getDesign, download);
  }
}
