import type { Design, DrawingMode, MeasurementUnits } from '../model.mjs';
import { designFileStem } from '../model.mjs';
import { fabricationReview } from '../hardware/fabrication-review.mjs';
import { clearanceReport } from '../hardware/planning-clearances.mjs';
import { exportSvg, pngImage, buildPlan } from '../exports.mjs';

export type ExportKind = 'svg' | 'png' | 'archive' | 'pdf';
interface PreparedDownload {
  content: BlobPart | Blob;
  type: string;
  name: string;
}
export function exportNotice(
  design: Design,
  mode: DrawingMode,
  kind: ExportKind,
  units: MeasurementUnits,
): string {
  return mode !== 'layout' || kind === 'archive' || kind === 'pdf'
    ? [fabricationReview(design), clearanceReport(design, units).summary].filter(Boolean).join(' ')
    : '';
}
export async function loadPdfLib() {
  if (!globalThis.PDFLib) await import('../vendor/pdf-lib.min.js');
  if (!globalThis.PDFLib) throw Error('PDF library could not be loaded.');
  return globalThis.PDFLib;
}
export async function prepareExport(
  snapshot: Design,
  mode: DrawingMode,
  units: MeasurementUnits,
  kind: ExportKind,
): Promise<PreparedDownload> {
  const stem = designFileStem(snapshot);
  if (kind === 'svg') {
    const image =
      mode === 'layout' && snapshot.panelImage
        ? await (await import('./image-assets.mjs')).requireImage(snapshot.panelImage)
        : undefined;
    return {
      content: exportSvg(snapshot, mode, image),
      type: 'image/svg+xml',
      name: stem + '-' + mode + '.svg',
    };
  }
  if (kind === 'png')
    return {
      content: await pngImage(snapshot, mode),
      type: 'image/png',
      name: stem + '-' + mode + '.png',
    };
  if (kind === 'archive') {
    const { buildArchive } = await import('./archive.mjs');
    return {
      content: await buildArchive(snapshot, units, await loadPdfLib()),
      type: 'application/zip',
      name: stem + '-archive.zip',
    };
  }
  return {
    content: new Uint8Array(await buildPlan(snapshot, await loadPdfLib(), units)),
    type: 'application/pdf',
    name: stem + '-build-plan.pdf',
  };
}
