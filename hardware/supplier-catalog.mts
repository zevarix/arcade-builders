import { hardwareCatalog } from './catalog.mts';
import { controlEvidence, controlParts, controlVariants } from './american-parts.mts';
import { brookEvidence, brookParts, brookVariants } from './brook-encoders.mts';
import { bundleEvidence, bundleParts, bundleVariants, curatedOffers } from './supplier-offers.mts';
import {
  createSupplierCatalogIndex,
  validateSupplierDataset,
  type EvidenceRecord,
  type ManufacturerPart,
  type PartVariant,
  type SupplierCatalogDataset,
  type SupplierCatalogIndex,
  type SupplierOffer,
} from './supplier-schema.mts';

// Anchor evidence records derived from already-reviewed manufacturer specifications
// in hardware/catalog.mts. Catalog modules (#780, #781, #782) extend these
// collections through this aggregator.
export const baseEvidence: readonly EvidenceRecord[] = [
  {
    id: 'ev-sanwa-obsf-30-official',
    kind: 'manufacturer-spec',
    title: 'OBSF-30 — Sanwa Denshi official product listing',
    url: 'https://www.sanwa-d.shop/shopdetail/000000000109/',
    reviewedOn: '2026-12-12',
    notes:
      'Specifies SW-68 microswitch, 30 ± 0.1 mm snap-in panel opening, and 3.9 mm maximum panel thickness; flange, clip seating minimum thickness, and terminal tab width remain unstated on this page.',
  },
  {
    id: 'ev-il-a0211-drawing',
    kind: 'manufacturer-drawing',
    title: 'A0211 PSL-L technical data (English)',
    url: 'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=988',
    reviewedOn: '2026-12-12',
    revision: '2.0.0',
    page: '2',
    notes:
      'Specifies M28 threaded body, 28.5 mm nominal opening, 1–25 mm panel thickness, and multiple switch options (6.35 mm / .250" Crouzet/Honeywell or Cherry, 4.75 mm / .187" Cherry, and mini-switch).',
  },
];

export const baseParts: readonly ManufacturerPart[] = [
  {
    id: 'sanwa-obsf-30',
    manufacturer: 'Sanwa Denshi',
    family: 'OBSF',
    model: 'OBSF-30',
    category: 'button',
    catalogProfileId: 'sanwa-obsf-30',
    evidenceIds: ['ev-sanwa-obsf-30-official'],
    unresolved: [
      'Minimum panel thickness and actual clip seating.',
      'Flange, cap, body, retainer and installed switch/connector dimensions.',
      'Production revision and physical fit.',
    ],
    branded: true,
  },
  {
    id: 'il-psl-l',
    manufacturer: 'Industrias Lorenzo',
    family: 'PSL-L',
    model: 'PSL-L (A0211)',
    category: 'button',
    catalogProfileId: 'il-a0211',
    evidenceIds: ['ev-il-a0211-drawing'],
    unresolved: [
      'Exact retaining nut outside dimensions, installation and removal clearance.',
      'Installed under-panel depth and full lateral envelope with chosen switch and mating connector.',
      'Confirm thread engagement, actual panel stack and physical fit.',
    ],
    branded: true,
  },
];

export const baseVariants: readonly PartVariant[] = [
  {
    id: 'sanwa-obsf-30-sw68',
    partId: 'sanwa-obsf-30',
    label: 'OBSF-30 snap-in with SW-68 microswitch',
    mpn: 'OBSF-30',
    catalogProfileId: 'sanwa-obsf-30',
    switchIncluded: 'included',
    terminals: ['unknown'],
    mountingHoleMm: 30,
    mountingNote: '30 ± 0.1 mm nominal snap-in opening; max 3.9 mm panel thickness (min unstated).',
    panelThicknessMm: { min: null, max: 3.9 },
    evidenceIds: ['ev-sanwa-obsf-30-official'],
    unresolved: [
      'Confirm terminal tab width (.110" / 2.8 mm) against the SW-68 specification or physical sample.',
      'Verify clip seating, flange clearance and wired depth on the actual panel.',
    ],
    machiningHold:
      'Official listing is not a qualified drilling template; confirm clip seating on a sample.',
  },
  {
    id: 'il-psl-l-a0211-body',
    partId: 'il-psl-l',
    label: 'PSL-L (A0211) long-stem concave body (switch option selected separately)',
    revision: '2.0.0',
    mpn: 'A0211',
    catalogProfileId: 'il-a0211',
    switchIncluded: 'optional',
    terminals: ['.187-quick-disconnect', '.250-quick-disconnect'],
    mountingHoleMm: 28.5,
    mountingNote:
      'M28 body thread with 28.5 mm nominal opening (distinct from 1-1/8 in / 28.575 mm); 1–25 mm panel thickness.',
    panelThicknessMm: { min: 1, max: 25 },
    evidenceIds: ['ev-il-a0211-drawing'],
    unresolved: [
      'Confirm whether the supplied assembly uses a .187" (4.75 mm), .250" (6.35 mm), or mini-switch before selecting quick-disconnect leads.',
      'Verify retaining nut wrench clearance and wired depth on the actual panel stack.',
    ],
    machiningHold:
      'Manufacturer drawing is not a qualified machining template; test the 28.5 mm opening and nut clearance on scrap.',
  },
];

export const baseOffers: readonly SupplierOffer[] = [
  {
    id: 'sanwa-shop-obsf-30',
    sellerId: 'sanwa-denshi-shop',
    sellerName: 'Sanwa Denshi Official Shop',
    title: 'OBSF-30 Snap-In Pushbutton (SW-68)',
    sku: 'OBSF-30',
    variantId: 'sanwa-obsf-30-sw68',
    packUnit: 'each',
    packQty: 1,
    url: 'https://www.sanwa-d.shop/shopdetail/000000000109/',
    reviewedOn: '2026-12-12',
    sourceKind: 'manufacturer-store',
    matchStatus: 'exact-match',
    availability: 'unverified',
    inclusions: [
      {
        label: 'OBSF-30 button assembly with SW-68 microswitch',
        variantId: 'sanwa-obsf-30-sw68',
        qty: 1,
        unit: 'each',
        status: 'default-included',
      },
    ],
    notes:
      'Official manufacturer store reference; confirm current color availability and pricing manually.',
  },
];

const knownCatalogProfileIds = new Set(hardwareCatalog.profiles.map((profile) => profile.id));

export const supplierCatalogDataset: SupplierCatalogDataset = validateSupplierDataset(
  {
    version: 1,
    evidence: [...baseEvidence, ...controlEvidence, ...brookEvidence, ...bundleEvidence],
    parts: [...baseParts, ...controlParts, ...brookParts, ...bundleParts],
    variants: [...baseVariants, ...controlVariants, ...brookVariants, ...bundleVariants],
    offers: [...baseOffers, ...curatedOffers],
  },
  knownCatalogProfileIds,
);

export const supplierCatalog: SupplierCatalogIndex =
  createSupplierCatalogIndex(supplierCatalogDataset);
