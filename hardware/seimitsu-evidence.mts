import type { ManufacturerEvidence } from './catalog.mts';

export const drawing = (model: string, title = model): ManufacturerEvidence => ({
  url:
    'https://seimitsu.co.jp/wp-content/uploads/2023/11/' +
    encodeURIComponent('寸法図用_' + model) +
    '.pdf',
  title,
  page: 1,
  reviewedOn: '2026-12-12',
  // The inspected drawings do not print a revision identifier. The URL's
  // upload directory is not a manufacturing revision or issue date.
  revision: null,
});

export const identity = (id: string, model: string, source: ManufacturerEvidence) => ({
  id,
  manufacturer: 'Seimitsu',
  model,
  source,
  evidence: 'manufacturer-drawing' as const,
  physicalFit: 'not-tested' as const,
});
