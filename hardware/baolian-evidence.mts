import type { ManufacturerEvidence } from './catalog.mts';

export function baolianSource(
  file: string,
  title: string,
  revision: string,
  documentDate: string,
  page: number,
): ManufacturerEvidence {
  return {
    url:
      'https://www.bao-lian.com/wp-content/uploads/' +
      file.split('/').map(encodeURIComponent).join('/'),
    title,
    page,
    printedPage: page - 1,
    reviewedOn: '2026-12-20',
    revision,
    documentDate,
  };
}

export function baolianIdentity(
  id: string,
  model: string,
  source: ManufacturerEvidence,
  variants: readonly (readonly [sku: string, color: string])[],
) {
  return {
    id: 'baolian-' + id,
    manufacturer: 'Baolian',
    model,
    source,
    ordering: {
      page: 2,
      printedPage: 1,
      variants: variants.map(([sku, color]) => ({ sku, color })),
    },
    evidence: 'manufacturer-drawing' as const,
    physicalFit: 'not-tested' as const,
  };
}
