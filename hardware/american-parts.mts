import type { EvidenceRecord, ManufacturerPart, PartVariant } from './supplier-schema.mts';

// Sourced American, Japanese, Korean, Baolian and microswitch catalog records (#780).
// Reuses existing measured geometry in hardware/catalog.mts via catalogProfileId and
// reuses baseParts ('sanwa-obsf-30', 'il-psl-l') and baseEvidence
// ('ev-sanwa-obsf-30-official', 'ev-il-a0211-drawing') from hardware/supplier-catalog.mts
// without duplicating profiles or colliding IDs.

export type ControlFamilyStatus = 'reused-and-extended' | 'added-new' | 'distinction-only';

export interface ControlFamilyAuditRow {
  readonly family: string;
  readonly manufacturer: string;
  readonly branded: boolean;
  readonly status: ControlFamilyStatus;
  readonly reusedCatalogProfileIds: readonly string[];
  readonly reusedSupplierPartIds: readonly string[];
  readonly addedPartIds: readonly string[];
  readonly addedVariantIds: readonly string[];
  readonly switchDistinctionNote: string;
  readonly unresolvedDiscrepancies: readonly string[];
  readonly coordinatedIssues: readonly string[];
  readonly machiningHoldIssues: readonly string[];
  readonly rationale: string;
}

const SUZOHAPP_CATALOG_URL = 'https://archive.org/details/suzo-happ-2007-2008-amusement-catalog';

export const controlEvidence: readonly EvidenceRecord[] = [
  {
    id: 'ev-suzohapp-2007-p142',
    kind: 'manufacturer-spec',
    title: 'Suzo-Happ 2007-2008 Amusement Catalog — Competition Pushbutton (58-96XX-L)',
    url: SUZOHAPP_CATALOG_URL,
    reviewedOn: '2026-12-26',
    page: '142',
    notes:
      'Illustrates Competition convex pushbutton (58-9610-L red, 58-9616-L black) with 1.30 in (33.02 mm) bezel, 1.10 in (27.94 mm) body, and 1.13 in rounded callout for a 1-1/8 in (28.575 mm) nominal hole. Identification only; does not establish current production length.',
  },
  {
    id: 'ev-suzohapp-2007-p143',
    kind: 'manufacturer-spec',
    title: 'Suzo-Happ 2007-2008 Amusement Catalog — Horizontal & Vertical Concave Pushbuttons',
    url: SUZOHAPP_CATALOG_URL,
    reviewedOn: '2026-12-26',
    page: '143',
    notes:
      'Compares horizontal-switch concave 58-91XX-LSH (0.87 in plunger, 1.30 in / 33.02 mm bezel) with vertical Ultimate concave 53-9200-XX (0.90 in plunger, 1.32 in / 33.53 mm bezel) on a nominal 1-1/8 in (28.575 mm) opening.',
  },
  {
    id: 'ev-suzohapp-2007-p154',
    kind: 'manufacturer-spec',
    title: 'Suzo-Happ 2007-2008 Amusement Catalog — Competition & Ultimate Joysticks',
    url: SUZOHAPP_CATALOG_URL,
    reviewedOn: '2026-12-26',
    page: '154',
    notes:
      'Lists Competition 8-way 50-6070-XXX (50-6070-160 black) with 3.60 x 3.15 in (91.44 x 80.01 mm) mounting plate, 3.00 x 2.60 in (76.20 x 66.04 mm) fastener spacing, and 5.75 in (146.05 mm) listed overall height. Fastener spacing is shared with Ultimate and Super families and is not a drilling template.',
    conflicts: [
      'Competition suffixes vary in switch inclusion (e.g. 50-6070-160 ships with .187" microswitches while 50-6070-101 ships without microswitches). Confirm suffix and switch brand on the exact order.',
    ],
  },
  {
    id: 'ev-suzohapp-2007-p155',
    kind: 'manufacturer-spec',
    title: 'Suzo-Happ 2007-2008 Amusement Catalog — Super 4/8-Way Joystick',
    url: SUZOHAPP_CATALOG_URL,
    reviewedOn: '2026-12-26',
    page: '155',
    notes:
      'Lists Super joystick 50-6084-100 (also stocked as 50-6084-00) at 6.05 in (153.67 mm) overall height with 3.60 x 3.15 in (91.44 x 80.01 mm) mounting plate, 3.00 x 2.60 in (76.20 x 66.04 mm) fastener spacing, flippable 4/8-way actuator, adjustable shaft, and .187" levered microswitches.',
  },
  {
    id: 'ev-suzohapp-58-9610-l',
    kind: 'manufacturer-spec',
    title: 'Suzo-Happ 58-9610-L Red Competition Pushbutton product specification',
    url: 'https://na.suzohapp.com/products/pushbuttons/58-9610-L',
    reviewedOn: '2026-12-26',
    notes:
      'Specifies 1-1/8 in (28.575 mm) mounting hole and describes a longer body design without publishing the added length or production change date.',
    conflicts: [
      'Describes a longer design compared to earlier catalog illustrations without stating the added length or production change date.',
    ],
  },
  {
    id: 'ev-suzohapp-58-9616-l',
    kind: 'manufacturer-spec',
    title: 'Suzo-Happ 58-9616-L Black Competition Pushbutton product specification',
    url: 'https://na.suzohapp.com/products/pushbuttons/58-9616-L',
    reviewedOn: '2026-12-26',
    notes:
      'Specifies 1-1/8 in (28.575 mm) mounting hole and describes a longer body design without publishing the added length or production change date.',
    conflicts: [
      'Describes a longer design compared to earlier catalog illustrations without stating the added length or production change date.',
    ],
  },
  {
    id: 'ev-il-a0213-drawing',
    kind: 'manufacturer-drawing',
    title: 'A0213 PSL-L/CV technical data (English)',
    url: 'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=992',
    reviewedOn: '2026-12-12',
    revision: '2.0.0',
    page: '2',
    notes:
      'Specifies M28 threaded convex long-stem body, 28.5 mm nominal opening, 33.5 mm flange, 6.5 mm cap above seat, 68 mm illustrated overall length, 1-25 mm panel thickness, and multiple switch options (6.35 mm / .250", 4.75 mm / .187" Cherry, mini-switch).',
  },
  {
    id: 'ev-il-a03442-drawing',
    kind: 'manufacturer-drawing',
    title: 'A03442 Eurojoystick/2 (P/E2) technical data (English)',
    url: 'https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=1022',
    reviewedOn: '2026-12-13',
    revision: '2.0.0',
    page: '1-2',
    notes:
      'Specifies 91 x 79 x 8.8 mm plate, 35 mm central shaft opening, 146.5 mm illustrated overall length, 86.95 mm handle-top height, and two partial mounting-hole groups (75.9 x 65.6 mm round 5.9 mm; 77.4 x 46.3 mm flattened round).',
    conflicts: [
      'PDF page 2 right half-span callout appears inconsistent with the overall hole-center spacing; verify hole coordinates on the actual plate.',
    ],
  },
  {
    id: 'ev-zf-d4-product-page',
    kind: 'manufacturer-spec',
    title: 'ZF Switches & Sensors (formerly Cherry) Miniature D4 Preferred Parts Table',
    url: 'https://switches-sensors.zf.com/products/miniature-d4/',
    reviewedOn: '2027-01-01',
    notes:
      'Official ZF table specifying D449-R1AA (10(3) A 125/250 VAC, 4.8 x 0.5 mm / .187" straight QC, button actuator, 75 cN max), D449-V3AA (10(3) A 125/250 VAC, 6.3 x 0.8 mm / .250" dog-leg QC, button actuator, 75 cN max), and D449-R1LD (10(3) A 125/250 VAC, 4.8 x 0.5 mm / .187" straight QC, 26.6 mm straight medium lever, 40 cN max).',
  },
  {
    id: 'ev-zf-d4-datasheet',
    kind: 'manufacturer-spec',
    title: 'ZF Miniature Snap Switch D4 Series Datasheet',
    url: 'https://switches-sensors.zf.com/wp-content/uploads/2026/04/240422-Miniature_D4_Microswitch_Datasheet-1.pdf',
    reviewedOn: '2027-01-01',
    revision: '2026-04-29',
    page: '1-3',
    notes:
      'Covers D44 10(3) A 125/250 VAC IEC/UL 61058-1 snap switches, IP40 housing, up to 10M mechanical cycles (POM actuator), and terminal codes R1 (4.8 x 0.5 mm / .187") vs V1/V3 (6.3 x 0.8 mm / .250"). States that individual drawing details have priority over summary tables.',
  },
  {
    id: 'ev-zf-d449-v3aa-drawing',
    kind: 'manufacturer-drawing',
    title: 'ZF Friedrichshafen AG Line Drawing D449-V3AA (Miniaturschalter D44X)',
    url: 'https://switches-sensors.zf.com/line-drawings/D449-V3AA.pdf',
    reviewedOn: '2027-01-01',
    page: '1',
    notes:
      'Official ZF line drawing titled Miniaturschalter D44X for D449-V3AA (.250" / 6.3 x 0.8 mm dog-leg quick-connect variant).',
  },
  {
    id: 'ev-pas-cherry-d44x-listing',
    kind: 'seller-listing',
    title: 'Paradise Arcade Shop — Cherry D44X Pushbutton Microswitch (D449-R1AA-CF)',
    url: 'https://paradisearcadeshop.com/products/cherry-pushbutton-microswitch',
    reviewedOn: '2027-01-01',
    notes:
      'Documents the North American arcade distributor part code D449-R1AA-CF (75 g operating force, .187" blade terminals, 10 A 125/250 VAC) and notes Suzo-Happ transitioned factory button switches away from Cherry.',
  },
  {
    id: 'ev-sanwa-obsf-24-official',
    kind: 'manufacturer-spec',
    title: 'OBSF-24 — Sanwa Denshi official product listing',
    url: 'https://www.sanwa-d.shop/shopdetail/000000000110/',
    reviewedOn: '2026-12-12',
    notes:
      'Specifies SW-68 microswitch, 24 +/- 0.1 mm snap-in panel opening, and 3.9 mm maximum panel thickness; minimum thickness, flange/cap envelope, and terminal blade width remain unstated on this page.',
  },
  {
    id: 'ev-sanwa-jlf-tp-8yt-official',
    kind: 'manufacturer-spec',
    title: 'JLF-TP-8YT — Sanwa Denshi official product specification',
    url: 'https://www.sanwa-d.shop/shopdetail/000000000100/',
    reviewedOn: '2026-12-13',
    notes:
      'Specifies flat plate installation span (85 x 40 mm), 8.5 deg tilt angle, 4/8-way restrictor, and ball top excluded; does not establish plate outline, bolt hole sizes, or shaft opening.',
  },
  {
    id: 'ev-sanwa-2020-catalog-p12',
    kind: 'manufacturer-spec',
    title: 'Sanwa Denshi 2020-2021 Archived Catalog — Pushbuttons (p. 12)',
    url: 'https://rs2006.co.jp/e/sanwaseimitsu/Sanwa2020OCR.pdf#page=12',
    reviewedOn: '2026-12-26',
    page: '12',
    notes:
      'Cross-reference for Sanwa 30 mm / 24 mm snap-in button series and preserved OBSC-24 opening conflict (catalog shows 24 mm round opening and 3.9 mm max stack while current OBSC-24 shop page prints 30 +/- 0.1 mm).',
    conflicts: [
      'Current Sanwa OBSC-24 official shop page prints 30 +/- 0.1 mm while archived 2020-21 catalog p. 12 lists 24 mm.',
    ],
  },
  {
    id: 'ev-seimitsu-ps-14-g-drawing',
    kind: 'manufacturer-drawing',
    title: 'Seimitsu PS-14-G Dimensional Drawing',
    url: 'https://seimitsu.co.jp/wp-content/uploads/2023/11/%E5%AF%B8%E6%B3%95%E5%9B%B3%E7%94%A8_PS-14-G.pdf',
    reviewedOn: '2026-12-12',
    page: '1',
    notes:
      'Specifies 30 mm nominal snap-in hole, 34.5 mm flange, 1.2-3.0 mm panel thickness, and 33.2 mm flange seat to bare terminal tip. No printed revision identifier.',
  },
  {
    id: 'ev-seimitsu-ls-32-01-drawing',
    kind: 'manufacturer-drawing',
    title: 'Seimitsu LS-32-01 (SS Base) Dimensional Drawing',
    url: 'https://seimitsu.co.jp/wp-content/uploads/2023/11/%E5%AF%B8%E6%B3%95%E5%9B%B3%E7%94%A8_LS-32-01.pdf',
    reviewedOn: '2026-12-12',
    page: '1',
    notes:
      'Specifies 91.6 x 59 x 1.6 mm SS stepped plate, 4.9 mm round mounting holes, 39.66 mm plate top to bottom, and 5-pin PCB connector extending 45.5 mm from shaft centerline. No printed revision identifier.',
    conflicts: [
      '2009 historical forum measurements reported a 91.6 x 65 mm SS plate vs 91.6 x 59 mm on the current manufacturer drawing (6 mm short-side difference).',
    ],
  },
  {
    id: 'ev-qanba-gravity-ks-30',
    kind: 'manufacturer-spec',
    title: 'Qanba Gravity KS 30/24 mm — BUTTON SIZE Product Specification',
    url: 'https://www.qanba.com/products/qanba-gravity-30ks-button-clear-blue',
    reviewedOn: '2026-12-19',
    notes:
      'Publishes 30.0-30.5 mm permitted round opening range, 33.6 mm flange, 1-5 mm panel thickness, 28.3 mm seat to bare terminal tip, and Omron mechanical switch.',
  },
  {
    id: 'ev-qanba-gravity-kt-30',
    kind: 'manufacturer-spec',
    title: 'Qanba Gravity KT 30 mm — Official Product Specification',
    url: 'https://www.qanba.com/products/gravity-kt',
    reviewedOn: '2026-12-19',
    notes:
      'Publishes 33.6 mm flange, 28.9 mm body diameter (not a cutout), and 28.25 mm seat to bare terminal tip; omits panel opening and thickness limits.',
  },
  {
    id: 'ev-qanba-kt-third-party-sheet',
    kind: 'seller-listing',
    title: 'Third-party copy of Qanba Gravity KT instruction sheet (p. 1)',
    url: 'https://ae01.alicdn.com/kf/S7a1187bb8f0c4c7f99cc3d85d13f86f3u.pdf#page=1',
    reviewedOn: '2026-12-26',
    page: '1',
    notes:
      'Third-party PDF copy stating 30.2-30.5 mm opening for KT-30, 2.5-5 mm panel thickness, and 2.8 mm (.110") spade terminals. Not a primary Qanba-hosted drawing; compare against package insert.',
    conflicts: [
      'Official Qanba KT product page omits panel opening and thickness limits, whereas this third-party instruction sheet copy lists 30.2-30.5 mm opening and 2.5-5 mm panels.',
    ],
  },
  {
    id: 'ev-crown-sdb-203-notes',
    kind: 'manufacturer-drawing',
    title: 'Samducksa SDB-203-30mm Cherry Source Notes (entry 421, PD_1_540.jpg)',
    url: 'https://arcade.builders/docs/reference/sources/#crown-203-drawings',
    reviewedOn: '2026-12-20',
    notes:
      'HTTPS source register for Samducksa entry 421 (PD_1_540.jpg): 30 mm nominal hole, 33 mm flange, 25 mm seat to body end, Cherry MX Speed Silver switch, threaded nut plus snap-in clips.',
    conflicts: [
      'Same Samducksa sheet specifies 10 mm maximum panel thickness in English and 16 mm maximum in Korean without assigning either limit to nut or snap-in clips.',
    ],
  },
  {
    id: 'ev-crown-309mj-notes',
    kind: 'manufacturer-drawing',
    title: 'Samducksa CWL-309MJ Source Notes (entry 397, PD_1_485.jpg)',
    url: 'https://arcade.builders/docs/reference/sources/#crown-309-lever-drawings',
    reviewedOn: '2026-12-20',
    notes:
      'HTTPS source register for Samducksa entry 397 (PD_1_485.jpg): 97 x 65 mm plate, 85 x 40 mm slotted spacing, 39.08 mm plate top to bottom, and 4.90 mm collar vertical callout above plate without specifying a panel opening diameter.',
    conflicts: [
      'Sibling Samducksa sheets (CWL309MJ-Plus entry 385 and CWL303MJ entries 398, 389, 373) carry mismatched model headings vs elevations and remain excluded pending confirmation.',
    ],
  },
  {
    id: 'ev-ist-alpha-49s',
    kind: 'manufacturer-spec',
    title: 'IST Solution Alpha 49S (ISL-49S-CAlpha) Specification and Multi-Bracket Drawing',
    url: 'https://www.us.istmall.co.kr/Mobile/Product/Detail/view/pid/234/cid/131',
    reviewedOn: '2026-12-20',
    notes:
      'Specifies 95 x 65 mm multi-bracket, 35 mm minimum panel opening and plate bore, 37 mm body height (excluding grip and neck, with 2-3 mm measurement variation noted by IST), Kailh MI2715 switches, and 8 individual switch pins.',
  },
  {
    id: 'ev-baolian-locking-iii-rev1-1',
    kind: 'manufacturer-drawing',
    title: 'Baolian 30 mm Round-Locking Push Button III Specification (rev. 1.1)',
    url: 'https://www.bao-lian.com/wp-content/uploads/2026/06/30%E5%8A%A0%E5%BC%BA%E5%9E%8B%E5%8D%A1%E5%BC%8F%E6%8C%89%E9%92%AE%E2%85%A2-%E8%A7%84%E6%A0%BC%E4%B9%A6.pdf',
    reviewedOn: '2026-12-20',
    revision: '1.1',
    page: '4 (printed p. 3); ordering p. 2',
    notes:
      'Dated 2021-10-13. Lists order codes 10113900-10113906 (click) and 10113907-10113913 (no click), 32.8 mm flange, 29.66 mm upper body, 38.3 mm free clip span, and 26.4 mm seat to bare terminal tip; does not specify panel cutout or thickness limits.',
  },
  {
    id: 'ev-baolian-short-travel-rev1-1',
    kind: 'manufacturer-drawing',
    title: 'Baolian 30 mm Round-Locking Short-Travel Specification (rev. 1.1)',
    url: 'https://www.bao-lian.com/wp-content/uploads/2016/05/30%E5%8A%A0%E5%BC%BA%E5%9E%8B%E5%8D%A1%E5%BC%8F%E6%8C%89%E9%92%AE-%E7%9F%AD%E8%A1%8C%E7%A8%8B-%E8%A7%84%E6%A0%BC%E4%B9%A6.pdf',
    reviewedOn: '2026-12-20',
    revision: '1.1',
    page: '2 and 4',
    notes:
      'Dated 2019-01-19. Preserves sibling Baolian ordering-table discrepancy tracked in #16/#250.',
    conflicts: [
      'Rev 1.1 short-travel ordering table lists 10123030-10123035 and omits web-listed code 10123036, while its 24.2 mm axial dimension stops at the body rather than bare terminal tips.',
    ],
  },
];

// Reused from hardware/supplier-catalog.mts baseParts (not duplicated here):
// - 'sanwa-obsf-30' (catalogProfileId: 'sanwa-obsf-30')
// - 'il-psl-l' (catalogProfileId: 'il-a0211')
export const controlParts: readonly ManufacturerPart[] = [
  {
    id: 'suzohapp-ultimate-concave',
    manufacturer: 'Suzo-Happ',
    family: 'Ultimate Concave',
    model: 'Ultimate Concave Pushbutton (58-91XX-LSH / 53-9200-XX)',
    category: 'button',
    evidenceIds: ['ev-suzohapp-2007-p143'],
    unresolved: [
      'Historical 2007-2008 catalog illustrations do not establish current production tolerances, retaining nut wrench clearance, or installed wired depth.',
      'Confirm actual supplied microswitch brand (modern OEM/e-Switch vs legacy Cherry D44X) and whether the seller listing includes a switch.',
    ],
    branded: true,
    notes:
      'Branded Suzo-Happ concave pushbutton series; keep horizontal (58-91XX-LSH) and vertical (53-9200-XX) switch assemblies distinct from unbranded "Happ-style" listings.',
  },
  {
    id: 'suzohapp-competition-convex',
    manufacturer: 'Suzo-Happ',
    family: 'Competition Convex',
    model: 'Competition Pushbutton (58-96XX-L)',
    category: 'button',
    evidenceIds: ['ev-suzohapp-2007-p142', 'ev-suzohapp-58-9610-l', 'ev-suzohapp-58-9616-l'],
    unresolved: [
      'Current Suzo-Happ 58-9610-L and 58-9616-L pages describe a longer design without stating the added length or production cutover date.',
      'Retaining nut outside envelope, allowed panel thickness range, and installed wired depth must be measured on the physical revision.',
    ],
    branded: true,
    notes:
      'Branded Suzo-Happ convex Competition pushbutton series; distinct from Mega Button on catalog p. 142 and from Industrias Lorenzo PSL-L/CV.',
  },
  {
    id: 'suzohapp-super-joystick',
    manufacturer: 'Suzo-Happ',
    family: 'Super Joystick',
    model: 'Super 4/8-Way Joystick (50-6084-XX)',
    category: 'lever',
    evidenceIds: ['ev-suzohapp-2007-p155'],
    unresolved: [
      'Catalog p. 155 does not qualify shaft panel opening diameter, fastener hole sizes, or below-panel moving/connector envelope.',
      'Shares the 91.44 x 80.01 mm plate and 76.20 x 66.04 mm fastener spacing with Competition; confirm part markings and shaft length setting.',
    ],
    branded: true,
  },
  {
    id: 'suzohapp-competition-joystick',
    manufacturer: 'Suzo-Happ',
    family: 'Competition Joystick',
    model: 'Competition 8-Way Joystick (50-6070-XXX)',
    category: 'lever',
    evidenceIds: ['ev-suzohapp-2007-p154'],
    unresolved: [
      'Catalog p. 154 does not qualify shaft panel opening diameter, bolt hole diameters, or installed wired clearance.',
      'Suffixes differ on microswitch inclusion (50-6070-160 includes switches; 50-6070-101 excludes switches).',
    ],
    branded: true,
    notes:
      'Distinct from Industrias Lorenzo Eurojoystick/2 (A03442); never merge by visual similarity or shared historical lineage.',
  },
  {
    id: 'il-psl-lcv',
    manufacturer: 'Industrias Lorenzo',
    family: 'PSL-L/CV',
    model: 'PSL-L/CV (A0213)',
    category: 'button',
    catalogProfileId: 'il-a0213',
    evidenceIds: ['ev-il-a0213-drawing'],
    unresolved: [
      'Exact retaining nut outside dimensions, installation/removal tool clearance, and installed under-panel wired depth remain unmeasured.',
      'Confirm actual selected switch option (.187" Cherry, .250", or mini-switch) on each seller order.',
    ],
    branded: true,
  },
  {
    id: 'il-eurojoystick-2',
    manufacturer: 'Industrias Lorenzo',
    family: 'Eurojoystick/2',
    model: 'Eurojoystick/2 (P/E2, A03442)',
    category: 'lever',
    catalogProfileId: 'il-a03442',
    evidenceIds: ['ev-il-a03442-drawing'],
    unresolved: [
      'Standard mechanical A03442 only, not the A03442X1C PCB variant on PDF page 3.',
      'Verify physical mounting-hole alignment (PDF p. 2 right half-span callout disagrees with overall span) and wired switch envelope.',
    ],
    branded: true,
    notes:
      'Branded Industrias Lorenzo Eurojoystick/2; strictly distinct from Suzo-Happ Competition 50-6070-XXX.',
  },
  {
    id: 'cherry-zf-d44-switch',
    manufacturer: 'ZF Electronics (Cherry)',
    family: 'D44 Miniature Snap Switch',
    model: 'Cherry / ZF D449 Series (D44X / D44Y)',
    category: 'switch',
    evidenceIds: ['ev-zf-d4-product-page', 'ev-zf-d4-datasheet'],
    unresolved: [
      'Verify terminal width code (R1 = 4.8 x 0.5 mm / .187" vs V1/V3 = 6.3 x 0.8 mm / .250") and actuator code (AA button vs LD lever) stamped on the physical switch housing.',
      'Verify mated quick-disconnect boot clearance in the target button or lever housing.',
    ],
    branded: true,
  },
  {
    id: 'sanwa-obsf-24',
    manufacturer: 'Sanwa Denshi',
    family: 'OBSF',
    model: 'OBSF-24',
    category: 'button',
    catalogProfileId: 'sanwa-obsf-24',
    evidenceIds: ['ev-sanwa-obsf-24-official', 'ev-sanwa-2020-catalog-p12'],
    unresolved: [
      'Minimum panel thickness, clip seating, flange/cap envelope, and wired depth remain unstated on the official listing.',
      'Do not merge with clear OBSC-24, whose current shop page contradicts the archived 2020-21 catalog on opening size.',
    ],
    branded: true,
  },
  {
    id: 'sanwa-jlf-tp-8yt',
    manufacturer: 'Sanwa Denshi',
    family: 'JLF',
    model: 'JLF-TP-8YT',
    category: 'lever',
    catalogProfileId: 'sanwa-jlf-tp-8yt',
    evidenceIds: ['ev-sanwa-jlf-tp-8yt-official'],
    unresolved: [
      'Official listing provides 85 x 40 mm installation span only, not a dimensioned plate outline or complete bolt/slot pattern.',
      'Ball top sold separately; confirm shaft opening, panel stack, and 5-pin connector bend clearance.',
    ],
    branded: true,
  },
  {
    id: 'seimitsu-ps-14-g',
    manufacturer: 'Seimitsu',
    family: 'PS-14',
    model: 'PS-14-G',
    category: 'button',
    catalogProfileId: 'seimitsu-ps-14-g',
    evidenceIds: ['ev-seimitsu-ps-14-g-drawing'],
    unresolved: [
      'Drawing carries no printed revision identifier; confirm clip envelope, opening tolerance, and wired depth on the sample.',
    ],
    branded: true,
  },
  {
    id: 'seimitsu-ls-32-01-ss',
    manufacturer: 'Seimitsu',
    family: 'LS-32',
    model: 'LS-32-01 (SS base)',
    category: 'lever',
    catalogProfileId: 'seimitsu-ls-32-01-ss',
    evidenceIds: ['ev-seimitsu-ls-32-01-drawing'],
    unresolved: [
      'Complete slot geometry, shaft opening, retaining-ring revision (2023 notice), and mated 5-pin plug clearance remain unqualified.',
      'Bare connector tips sit 45.5 mm from shaft center, exceeding a centered 65 mm cavity wall by 13 mm.',
    ],
    branded: true,
  },
  {
    id: 'qanba-gravity-ks-30',
    manufacturer: 'Qanba',
    family: 'Gravity KS',
    model: 'Gravity KS 30 snap-in',
    category: 'button',
    catalogProfileId: 'qanba-gravity-ks-30',
    evidenceIds: ['ev-qanba-gravity-ks-30'],
    unresolved: [
      'Opening is specified only as a 30.0-30.5 mm range; complete clip envelope, connector clearance, and production revision remain unstated.',
    ],
    branded: true,
  },
  {
    id: 'qanba-gravity-kt-30',
    manufacturer: 'Qanba',
    family: 'Gravity KT',
    model: 'Gravity KT 30 snap-in',
    category: 'button',
    catalogProfileId: 'qanba-gravity-kt-30',
    evidenceIds: ['ev-qanba-gravity-kt-30', 'ev-qanba-kt-third-party-sheet'],
    unresolved: [
      'Official Qanba KT page omits panel opening and thickness limits; third-party instruction sheet copy (30.2-30.5 mm, 2.5-5 mm panel) remains unverified against current package inserts.',
    ],
    branded: true,
  },
  {
    id: 'crown-sdb-203-30',
    manufacturer: 'Crown (Samducksa)',
    family: 'SDB-203',
    model: 'SDB-203-30mm Cherry',
    category: 'button',
    catalogProfileId: 'crown-sdb-203-30',
    evidenceIds: ['ev-crown-sdb-203-notes'],
    unresolved: [
      'Samducksa sheet states 10 mm maximum panel thickness in English and 16 mm maximum in Korean without assigning either to nut or snap-in clips.',
      'Bare terminal depth, nut wrench clearance, and wired bend radius remain unstated.',
    ],
    branded: true,
  },
  {
    id: 'crown-309mj',
    manufacturer: 'Crown (Samducksa)',
    family: 'CWL-309',
    model: 'CWL-309MJ',
    category: 'lever',
    catalogProfileId: 'crown-309mj',
    evidenceIds: ['ev-crown-309mj-notes'],
    unresolved: [
      'Elevation specifies a 4.90 mm collar vertical height above the plate without stating a panel opening diameter.',
      'Verify revision, plate thickness, slot travel, and .187" microswitch connector clearance on the physical lever.',
    ],
    branded: true,
  },
  {
    id: 'ist-alpha-49s',
    manufacturer: 'IST Solution',
    family: 'Alpha Lever',
    model: 'Alpha 49S (ISL-49S-CAlpha)',
    category: 'lever',
    catalogProfileId: 'ist-alpha-49s',
    evidenceIds: ['ev-ist-alpha-49s'],
    unresolved: [
      'IST notes 2-3 mm measurement variation in the 37 mm body height (excluding grip and neck); measure installed depth with full throw and wiring.',
      'Confirm Kailh MI2715 switches, bracket slot alignment, and .187"-to-5-pin adapter routing on the physical unit.',
    ],
    branded: true,
  },
  {
    id: 'baolian-round-locking-iii',
    manufacturer: 'Baolian',
    family: 'Round-Locking III',
    model: 'Round-Locking III 30 (with click)',
    category: 'button',
    catalogProfileId: 'baolian-round-locking-iii-click',
    evidenceIds: ['ev-baolian-locking-iii-rev1-1', 'ev-baolian-short-travel-rev1-1'],
    unresolved: [
      'Body drawing rev 1.1 omits panel opening and thickness limits; free clip span (38.3 mm) and body diameter (29.66 mm) do not establish a cutout.',
      'Keep Round-Locking III order codes (10113900-10113906) distinct from the rev 1.1 short-travel sheet where 10123036 is omitted.',
    ],
    branded: true,
  },
  {
    id: 'generic-happ-style',
    manufacturer: 'Unbranded / Generic',
    family: 'Happ-Style / American-Style',
    model: 'Unbranded Happ-Style / American-Style Button Listing',
    category: 'button',
    evidenceIds: [],
    unresolved: [
      'No manufacturer drawing, switch datasheet, or production revision exists for generic "Happ-style" or "American-style" listings.',
      'Cannot inherit Suzo-Happ (28.575 mm) or Industrias Lorenzo (28.5 mm, M28) cutouts, panel thickness limits, or Cherry D44X switch specs.',
    ],
    branded: false,
    notes:
      'Explicit unbranded comparison record to prevent "Happ-style" / "American-style" retail listings from inheriting branded Suzo-Happ or IL specifications.',
  },
];

export const controlVariants: readonly PartVariant[] = [
  // 1. Suzo-Happ
  {
    id: 'suzohapp-ultimate-concave-h-187',
    partId: 'suzohapp-ultimate-concave',
    label: 'Suzo-Happ Ultimate Concave (Horizontal .187" Microswitch, 58-91XX-LSH)',
    mpn: '58-91XX-LSH',
    switchIncluded: 'optional',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: 28.575,
    mountingNote:
      '1-1/8 in (28.575 mm) nominal opening; 1.30 in (33.02 mm) bezel; 0.87 in (22.10 mm) plunger; horizontal microswitch orientation (2007-2008 catalog p. 143).',
    panelThicknessMm: null,
    evidenceIds: ['ev-suzohapp-2007-p143'],
    unresolved: [
      'Confirm whether the specific seller SKU ships with a horizontal .187" microswitch installed or as a bare body, and verify switch brand (modern OEM/e-Switch vs legacy Cherry D44X).',
      'Supported panel thickness range, retaining nut outside dimensions, and horizontal switch/connector clearance remain unverified from catalog p. 143.',
    ],
    machiningHold:
      'Machining hold (#90, #730): historical Suzo-Happ catalog dimensions are for identification only, not a qualified drilling template. Test the 28.575 mm opening, nut clearance and horizontal wired envelope on scrap.',
  },
  {
    id: 'suzohapp-ultimate-concave-v-187',
    partId: 'suzohapp-ultimate-concave',
    label: 'Suzo-Happ Ultimate Concave (Vertical .187" Microswitch, 53-9200-XX)',
    mpn: '53-9200-XX',
    switchIncluded: 'optional',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: 28.575,
    mountingNote:
      '1-1/8 in (28.575 mm) nominal opening; 1.32 in (33.53 mm) bezel; 0.90 in (22.86 mm) plunger; vertical microswitch orientation (2007-2008 catalog p. 143).',
    panelThicknessMm: null,
    evidenceIds: ['ev-suzohapp-2007-p143'],
    unresolved: [
      'Confirm whether the vertical .187" microswitch is included on the specific order and measure vertical switch plus connector depth below the panel.',
      'Supported panel thickness range and retaining nut envelope are not established by catalog p. 143.',
    ],
    conflicts: [
      'Shares the nominal 28.575 mm opening with horizontal 58-91XX-LSH but differs in bezel (33.53 mm vs 33.02 mm), plunger (22.86 mm vs 22.10 mm), and vertical switch depth.',
    ],
    machiningHold:
      'Machining hold (#90, #730): historical Suzo-Happ catalog dimensions are for identification only, not a qualified drilling template. Verify vertical switch depth, connector bend and nut clearance on scrap.',
  },
  {
    id: 'suzohapp-competition-convex-58-9610-l',
    partId: 'suzohapp-competition-convex',
    label: 'Suzo-Happ Competition Convex Pushbutton (Red, Longer Design, 58-9610-L)',
    mpn: '58-9610-L',
    switchIncluded: 'included',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: 28.575,
    mountingNote:
      '1-1/8 in (28.575 mm) nominal opening (1.13 in rounded on p. 142); 1.30 in (33.02 mm) bezel; 1.10 in (27.94 mm) body; current listing describes an unquantified longer design.',
    panelThicknessMm: null,
    evidenceIds: ['ev-suzohapp-2007-p142', 'ev-suzohapp-58-9610-l'],
    unresolved: [
      'Added length of the current "longer design" and its production change date are unstated on the Suzo-Happ 58-9610-L product page.',
      'Verify actual supplied switch brand/force, supported panel thickness range, retaining nut envelope, and wired below-panel depth on the received revision.',
    ],
    conflicts: [
      'Current Suzo-Happ 58-9610-L listing describes a longer design without publishing the added length or cutover date relative to the 2007-2008 catalog p. 142 illustration.',
    ],
    machiningHold:
      'Machining hold (#90, #730): catalog and product-page figures are not a qualified drilling template. Measure the actual revision body length, nut clearance and wired depth on scrap.',
  },
  {
    id: 'suzohapp-competition-convex-58-9616-l',
    partId: 'suzohapp-competition-convex',
    label: 'Suzo-Happ Competition Convex Pushbutton (Black, Longer Design, 58-9616-L)',
    mpn: '58-9616-L',
    switchIncluded: 'included',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: 28.575,
    mountingNote:
      '1-1/8 in (28.575 mm) nominal opening (1.13 in rounded on p. 142); 1.30 in (33.02 mm) bezel; 1.10 in (27.94 mm) body; current listing describes an unquantified longer design.',
    panelThicknessMm: null,
    evidenceIds: ['ev-suzohapp-2007-p142', 'ev-suzohapp-58-9616-l'],
    unresolved: [
      'Added length of the current "longer design" and its production change date are unstated on the Suzo-Happ 58-9616-L product page.',
      'Verify actual supplied switch brand/force, supported panel thickness range, retaining nut envelope, and wired below-panel depth on the received revision.',
    ],
    conflicts: [
      'Current Suzo-Happ 58-9616-L listing describes a longer design without publishing the added length or cutover date relative to the 2007-2008 catalog p. 142 illustration.',
    ],
    machiningHold:
      'Machining hold (#90, #730): catalog and product-page figures are not a qualified drilling template. Measure the actual revision body length, nut clearance and wired depth on scrap.',
  },
  {
    id: 'suzohapp-super-50-6084-00',
    partId: 'suzohapp-super-joystick',
    label: 'Suzo-Happ Super 4/8-Way Flippable Joystick (50-6084-00 / 50-6084-100)',
    mpn: '50-6084-00',
    switchIncluded: 'included',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: null,
    mountingNote:
      '3.60 x 3.15 in (91.44 x 80.01 mm) mounting plate; 3.00 x 2.60 in (76.20 x 66.04 mm) listed fastener spacing (identification only); 6.05 in (153.67 mm) listed overall height; 4/8-way flippable actuator; .187" levered microswitches.',
    dimensionsMm: { width: 91.44, depth: 80.01, height: 153.67 },
    evidenceIds: ['ev-suzohapp-2007-p155', 'ev-zf-d4-product-page'],
    unresolved: [
      'Shaft panel opening diameter, dust-washer overlap, and fastener hole sizes are not established as a machining pattern by catalog p. 155.',
      'Listed 6.05 in (153.67 mm) height depends on shaft adjustment and grip; below-panel depth and moving connector envelope remain unmeasured.',
      'Confirm actual fitted levered microswitches (Cherry/ZF D44Y D449-R1LD vs current Suzo-Happ OEM .187" lever switches) on the physical joystick.',
    ],
    conflicts: [
      'Catalog p. 155 prints 50-6084-100 while current retail packs commonly list 50-6084-00; both share the 91.44 x 80.01 mm plate and 76.20 x 66.04 mm fastener spacing with Competition 50-6070-XXX.',
    ],
    machiningHold:
      'Machining hold (#90, #730): never use catalog plate outline or 76.20 x 66.04 mm fastener spacing as a drilling template. Measure the actual plate, bolt pattern, shaft opening and wired travel envelope on scrap.',
  },
  {
    id: 'suzohapp-competition-50-6070-160',
    partId: 'suzohapp-competition-joystick',
    label: 'Suzo-Happ Competition 8-Way Joystick (Black, With .187" Microswitches, 50-6070-160)',
    mpn: '50-6070-160',
    switchIncluded: 'included',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: null,
    mountingNote:
      '3.60 x 3.15 in (91.44 x 80.01 mm) mounting plate; 3.00 x 2.60 in (76.20 x 66.04 mm) listed fastener spacing (identification only); 5.75 in (146.05 mm) listed overall height; 8-way with .187" microswitches included.',
    dimensionsMm: { width: 91.44, depth: 80.01, height: 146.05 },
    evidenceIds: ['ev-suzohapp-2007-p154'],
    unresolved: [
      'Panel shaft opening diameter, bolt hole diameters, plate thickness, and wired below-panel clearance remain unqualified from catalog p. 154.',
      'Confirm actual fitted .187" microswitch brand and actuation force (Suzo-Happ production transitioned away from Cherry switches).',
    ],
    conflicts: [
      'Distinct from Industrias Lorenzo Eurojoystick/2 (A03442): never merge Suzo-Happ Competition 50-6070-160 with IL Eurojoystick/2 by appearance or similar plate size (91.44 x 80.01 mm vs 91 x 79 mm).',
      'Distinct from suffix 50-6070-101, which ships WITHOUT microswitches.',
    ],
    machiningHold:
      'Machining hold (#90, #730): never use catalog plate outline or 76.20 x 66.04 mm fastener spacing as a drilling template. Verify the physical plate, shaft opening and wired clearance on scrap.',
  },
  {
    id: 'suzohapp-competition-50-6070-101',
    partId: 'suzohapp-competition-joystick',
    label: 'Suzo-Happ Competition 8-Way Joystick (Without Microswitches, 50-6070-101)',
    mpn: '50-6070-101',
    switchIncluded: 'excluded',
    terminals: [],
    mountingHoleMm: null,
    mountingNote:
      '3.60 x 3.15 in (91.44 x 80.01 mm) mounting plate; 3.00 x 2.60 in (76.20 x 66.04 mm) listed fastener spacing (identification only); 5.75 in (146.05 mm) listed overall height; bare joystick assembly WITHOUT microswitches.',
    dimensionsMm: { width: 91.44, depth: 80.01, height: 146.05 },
    evidenceIds: ['ev-suzohapp-2007-p154'],
    unresolved: [
      'Four directional microswitches must be sourced and installed separately; terminal width (.187" vs .250") depends on the switches chosen.',
      'Panel shaft opening diameter, fastener hole sizes, plate thickness, and wired below-panel clearance remain unqualified from catalog p. 154.',
    ],
    conflicts: [
      'Suffix conflict warning: 50-6070-101 ships WITHOUT microswitches (bare mechanical assembly), unlike 50-6070-160 which includes four .187" microswitches. Never treat 50-6070-XXX suffixes as interchangeable.',
    ],
    machiningHold:
      'Machining hold (#90, #730): never use catalog plate outline or 76.20 x 66.04 mm fastener spacing as a drilling template. Verify the physical plate, separately sourced switches, shaft opening and wired clearance on scrap.',
  },

  // 2. Industrias Lorenzo (reusing catalogProfileId 'il-a0211', 'il-a0213', 'il-a03442')
  {
    id: 'il-psl-l-bare',
    partId: 'il-psl-l',
    label: 'IL PSL-L (A0211) Concave Long-Stem Body Only (No Switch Installed)',
    revision: '2.0.0',
    mpn: 'A0211',
    catalogProfileId: 'il-a0211',
    switchIncluded: 'excluded',
    terminals: [],
    mountingHoleMm: 28.5,
    mountingNote:
      'M28 body thread with 28.5 mm nominal opening (distinct from 1-1/8 in / 28.575 mm); 33.5 mm flange; 1-25 mm panel thickness; bare body with NO microswitch installed.',
    panelThicknessMm: { min: 1, max: 25 },
    evidenceIds: ['ev-il-a0211-drawing'],
    unresolved: [
      'Bare button body only (no microswitch installed); select a compatible switch such as Cherry/ZF D44X .187" or .250" before finalizing harness terminals.',
      'Exact retaining nut outside dimensions, wrench clearance, and installed wired depth remain unstated on drawing A0211 rev 2.0.0 p. 2.',
    ],
    machiningHold:
      'Machining hold (#90, #730): IL drawing A0211 rev 2.0.0 is not a qualified machining template. Test the 28.5 mm opening, nut wrench access and wired depth with your chosen switch on scrap.',
  },
  {
    id: 'il-psl-l-d44x-187',
    partId: 'il-psl-l',
    label: 'IL PSL-L (A0211) Concave Long-Stem with Cherry D44X .187" Microswitch',
    revision: '2.0.0',
    mpn: 'A0211',
    catalogProfileId: 'il-a0211',
    switchVariantId: 'cherry-d44x-187',
    switchIncluded: 'included',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: 28.5,
    mountingNote:
      'M28 body thread with 28.5 mm nominal opening (distinct from 28.575 mm); 33.5 mm flange; 70 mm illustrated overall length; 1-25 mm panel thickness; Cherry/ZF D44X .187" (4.8 mm) switch installed.',
    panelThicknessMm: { min: 1, max: 25 },
    evidenceIds: ['ev-il-a0211-drawing', 'ev-zf-d4-product-page', 'ev-zf-d4-datasheet'],
    unresolved: [
      'Exact retaining nut outside dimensions, wrench access, and mated .187" quick-disconnect wire-bend depth must be measured on the physical panel stack.',
      'Illustrated 70 mm overall length depends on the fitted switch housing and lug orientation; confirm on the physical Cherry/ZF D449-R1AA assembly.',
    ],
    machiningHold:
      'Machining hold (#90, #730): IL drawing A0211 rev 2.0.0 is not a qualified machining template. Verify the 28.5 mm opening, nut clearance and wired depth on scrap.',
  },
  {
    id: 'il-psl-lcv-d44x-187',
    partId: 'il-psl-lcv',
    label: 'IL PSL-L/CV (A0213) Convex Long-Stem with Cherry D44X .187" Microswitch',
    revision: '2.0.0',
    mpn: 'A0213',
    catalogProfileId: 'il-a0213',
    switchVariantId: 'cherry-d44x-187',
    switchIncluded: 'included',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: 28.5,
    mountingNote:
      'M28 body thread with 28.5 mm nominal opening (distinct from 28.575 mm); 33.5 mm flange; 6.5 mm convex cap above seat; 68 mm illustrated overall length; 1-25 mm panel thickness; Cherry/ZF D44X .187" switch installed.',
    panelThicknessMm: { min: 1, max: 25 },
    evidenceIds: ['ev-il-a0213-drawing', 'ev-zf-d4-product-page', 'ev-zf-d4-datasheet'],
    unresolved: [
      'Exact retaining nut outside dimensions, wrench clearance, and mated .187" quick-disconnect depth must be measured on the physical panel stack.',
      'Confirm actual switch selection on seller orders (drawing A0213 also lists .250" and mini-switch options).',
    ],
    machiningHold:
      'Machining hold (#90, #730): IL drawing A0213 rev 2.0.0 is not a qualified machining template. Verify the 28.5 mm opening, nut clearance and wired depth on scrap.',
  },
  {
    id: 'il-eurojoystick-2-d44x-187',
    partId: 'il-eurojoystick-2',
    label: 'IL Eurojoystick/2 (P/E2, A03442) with Cherry D44X .187" Microswitches',
    revision: '2.0.0',
    mpn: 'A03442',
    catalogProfileId: 'il-a03442',
    switchVariantId: 'cherry-d44x-187',
    switchIncluded: 'included',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: 35,
    mountingNote:
      '91 x 79 x 8.8 mm plate; 35 mm central shaft opening on drawing A03442 rev 2.0.0; partial hole spacings 75.9 x 65.6 mm (round) and 77.4 x 46.3 mm (flattened round); 146.5 mm illustrated length; 4x Cherry/ZF D44X .187" switches.',
    dimensionsMm: { width: 91, depth: 79, height: 146.5 },
    evidenceIds: ['ev-il-a03442-drawing', 'ev-zf-d4-product-page', 'ev-zf-d4-datasheet'],
    unresolved: [
      'Standard A03442 microswitch build only, not the A03442X1C PCB variant shown on PDF page 3.',
      'Drawing p. 2 right half-span callout conflicts with the overall hole-center spacing; no signed hole coordinates are inferred.',
      'Illustrated 146.5 mm overall length and 86.95 mm handle height do not establish installed clearance or mated .187" connector bend room.',
    ],
    conflicts: [
      'Distinct from Suzo-Happ Competition 50-6070-160 despite shared historical lineage: plate outline (91 x 79 mm vs 91.44 x 80.01 mm), hole spacings (75.9 x 65.6 mm vs 76.20 x 66.04 mm), and switch sourcing differ. Never merge by appearance alone.',
      'IL A03442 PDF p. 2 right half-span callout disagrees with the dimensioned overall hole-center span; measure the physical plate before drilling.',
    ],
    machiningHold:
      'Machining hold (#90, #730): IL drawing A03442 rev 2.0.0 is not a qualified drilling template. Verify physical plate holes, 35 mm shaft opening and wired travel clearance on scrap.',
  },

  // 3. Cherry / ZF Microswitches
  {
    id: 'cherry-d44x-187',
    partId: 'cherry-zf-d44-switch',
    label: 'Cherry / ZF D44X Pushbutton Microswitch (.187" / 4.8 mm QC, 75 cN, D449-R1AA-CF)',
    mpn: 'D449-R1AA-CF',
    switchIncluded: 'not-applicable',
    terminals: ['.187-quick-disconnect'],
    mountingNote:
      'SPDT snap-action button actuator; 75 cN (75 g) max operating force; 4.8 x 0.5 mm (.187") straight quick-connect tabs (ZF terminal code R1); 10(3) A 125/250 VAC; up to 10M cycles (POM).',
    dimensionsMm: null,
    evidenceIds: ['ev-zf-d4-product-page', 'ev-zf-d4-datasheet', 'ev-pas-cherry-d44x-listing'],
    unresolved: [
      'Confirm regional suffix (-CF US agency listing vs -G2 US+EU approvals) and terminal projection height from the specific ZF drawing before finalizing shallow enclosure depth.',
      'Verify genuine ZF/Cherry housing markings; unbranded "Cherry-style" clones are not equivalent.',
    ],
    machiningHold:
      'Machining hold (#90, #730): switch specification does not qualify button or lever panel cutouts; measure installed switch plus mated .187" connector clearance inside the enclosure.',
  },
  {
    id: 'cherry-d44x-250',
    partId: 'cherry-zf-d44-switch',
    label: 'Cherry / ZF D44X Pushbutton Microswitch (.250" / 6.3 mm Dog-Leg QC, 75 cN, D449-V3AA)',
    mpn: 'D449-V3AA',
    switchIncluded: 'not-applicable',
    terminals: ['.250-quick-disconnect'],
    mountingNote:
      'SPDT snap-action button actuator; 75 cN (75 g) max operating force; 6.3 x 0.8 mm (.250") dog-leg quick-connect tabs (ZF terminal code V3 on D449-V3AA); 10(3) A 125/250 VAC.',
    dimensionsMm: null,
    evidenceIds: ['ev-zf-d4-product-page', 'ev-zf-d4-datasheet', 'ev-zf-d449-v3aa-drawing'],
    unresolved: [
      'Straight .250" quick-connect switches (ZF V1 series) change connector clearance and require a separate verified variant/drawing; confirm mated V3 dog-leg .250" boot clearance inside the button or lever housing before crimping leads.',
      'Verify stamped 6.3 x 0.8 mm (.250") terminal code directly on the switch housing before ordering a harness.',
    ],
    conflicts: [
      'Part-number trap: some vendor notes cite D449-R1AA-G2 as a .250" switch, but ZF official D4 coding assigns R1 to 4.8 x 0.5 mm (.187") tabs (-CF vs -G2 marks US vs US+EU agency approvals) and V1/V3 (e.g. D449-V3AA) to 6.3 x 0.8 mm (.250") tabs. Verify the stamped code on the physical switch.',
    ],
    machiningHold:
      'Machining hold (#90, #730): ZF line drawing D449-V3AA does not qualify button or panel cutouts; verify .250" dog-leg connector depth and side clearance on the physical assembly.',
  },
  {
    id: 'cherry-d44y-187-lever',
    partId: 'cherry-zf-d44-switch',
    label:
      'Cherry / ZF D44Y Lever-Actuator Microswitch (.187" / 4.8 mm QC, 26.6 mm Lever, D449-R1LD)',
    mpn: 'D449-R1LD',
    switchIncluded: 'not-applicable',
    terminals: ['.187-quick-disconnect'],
    mountingNote:
      'SPDT snap-action microswitch with 26.6 mm medium straight lever actuator (40 cN max operating force) and 4.8 x 0.5 mm (.187") straight quick-connect tabs; used on Suzo-Happ Super and levered joystick housings.',
    dimensionsMm: null,
    evidenceIds: ['ev-zf-d4-product-page', 'ev-zf-d4-datasheet'],
    unresolved: [
      'Confirm lever length (26.6 mm medium straight lever) and hinge geometry against the specific joystick actuator before substituting microswitches.',
      'Measure installed lever sweep and .187" quick-disconnect boot clearance inside the joystick cavity.',
    ],
    machiningHold:
      'Machining hold (#90, #730): switch specification does not qualify joystick mounting holes or shaft clearance; verify lever engagement and wired travel on the physical joystick.',
  },

  // 4. Reused Japanese / Korean / Baolian exact variants (linked via catalogProfileId)
  {
    id: 'sanwa-obsf-30-110',
    partId: 'sanwa-obsf-30',
    label: 'Sanwa OBSF-30 30 mm Snap-In Pushbutton (SW-68, .110" / 2.8 mm)',
    mpn: 'OBSF-30',
    catalogProfileId: 'sanwa-obsf-30',
    switchIncluded: 'included',
    terminals: ['.110-quick-disconnect'],
    mountingHoleMm: 30,
    mountingNote:
      '30 +/- 0.1 mm snap-in opening; max 3.9 mm panel thickness (minimum unstated); SW-68 microswitch with .110" (2.8 mm) quick-disconnect blades.',
    panelThicknessMm: { min: null, max: 3.9 },
    evidenceIds: ['ev-sanwa-obsf-30-official', 'ev-sanwa-2020-catalog-p12'],
    unresolved: [
      'Official listing omits minimum panel thickness, flange/cap/retainer envelope, and explicit SW-68 blade width; verify .110" (2.8 mm) fit and clip seating on a sample.',
      'Do not transfer OBSF-30 3.9 mm max thickness to OBSF-30RG (3.7 mm) or decorative variants.',
    ],
    machiningHold:
      'Machining hold (#90, #730): official listing is not a qualified drilling template. Verify 30 mm clip seating, flange clearance and wired .110" depth on scrap.',
  },
  {
    id: 'sanwa-obsf-24-110',
    partId: 'sanwa-obsf-24',
    label: 'Sanwa OBSF-24 24 mm Snap-In Pushbutton (SW-68, .110" / 2.8 mm)',
    mpn: 'OBSF-24',
    catalogProfileId: 'sanwa-obsf-24',
    switchIncluded: 'included',
    terminals: ['.110-quick-disconnect'],
    mountingHoleMm: 24,
    mountingNote:
      '24 +/- 0.1 mm snap-in opening; max 3.9 mm panel thickness (minimum unstated); SW-68 microswitch with .110" (2.8 mm) quick-disconnect blades.',
    panelThicknessMm: { min: null, max: 3.9 },
    evidenceIds: ['ev-sanwa-obsf-24-official', 'ev-sanwa-2020-catalog-p12'],
    unresolved: [
      'Official listing omits minimum panel thickness, flange/cap/retainer dimensions, and wired depth.',
      'Keep separate from clear OBSC-24, whose shop listing conflicts with the archived 2020-21 catalog on opening size.',
    ],
    conflicts: [
      'Preserved #16/#250 family discrepancy: Sanwa official OBSC-24 shop listing quotes 30 +/- 0.1 mm while the archived 2020-21 catalog p. 12 lists 24 mm; keep OBSC-24 separate from OBSF-24.',
    ],
    machiningHold:
      'Machining hold (#90, #730): official listing is not a qualified drilling template. Verify 24 mm clip seating and wired .110" clearance on scrap.',
  },
  {
    id: 'sanwa-jlf-tp-8yt-5pin',
    partId: 'sanwa-jlf-tp-8yt',
    label: 'Sanwa JLF-TP-8YT Lever (Flat Plate, 5-Pin JST PH Interface)',
    mpn: 'JLF-TP-8YT',
    catalogProfileId: 'sanwa-jlf-tp-8yt',
    switchIncluded: 'included',
    terminals: ['5-pin-jst-ph'],
    mountingHoleMm: null,
    mountingNote:
      'Official listing specifies 85 x 40 mm flat-plate installation span, 8.5 deg tilt, 4/8-way gate, ball top excluded, and 5-pin TP-MA PCB switch interface (JST PH); plate outline and bolt pattern remain unstated.',
    dimensionsMm: null,
    evidenceIds: ['ev-sanwa-jlf-tp-8yt-official'],
    unresolved: [
      'Listing 85 x 40 mm installation span is not a plate outline or complete bolt/slot pattern; period 95 x 53 x 1.6 mm JLF-P-1 reports remain unverified against current production.',
      'Ball top sold separately; verify shaft opening, panel stack, underside travel, and 5-pin plug clearance on the sample.',
    ],
    machiningHold:
      'Machining hold (#90, #730): official listing installation span is not a qualified drilling template. Verify plate outline, slots, shaft opening and 5-pin plug clearance on scrap.',
  },
  {
    id: 'seimitsu-ps-14-g-110',
    partId: 'seimitsu-ps-14-g',
    label: 'Seimitsu PS-14-G 30 mm Snap-In Pushbutton (.110" / 2.8 mm)',
    mpn: 'PS-14-G',
    catalogProfileId: 'seimitsu-ps-14-g',
    switchIncluded: 'included',
    terminals: ['.110-quick-disconnect'],
    mountingHoleMm: 30,
    mountingNote:
      '30 mm nominal snap-in opening; 34.5 mm flange; 1.2-3.0 mm panel thickness; 33.2 mm flange seat to bare terminal tip on Seimitsu drawing p. 1 (excludes mated plug/wire bend); .110" (2.8 mm) blades.',
    panelThicknessMm: { min: 1.2, max: 3 },
    evidenceIds: ['ev-seimitsu-ps-14-g-drawing'],
    unresolved: [
      'Drawing has no printed revision identifier; verify hole tolerance, clip seating, and mated .110" connector bend clearance on the physical unit.',
    ],
    machiningHold:
      'Machining hold (#90, #730): Seimitsu PS-14-G drawing is not a qualified machining template. Test the 30 mm opening, panel stack (1.2-3.0 mm) and wired clearance on scrap.',
  },
  {
    id: 'seimitsu-ls-32-01-5pin',
    partId: 'seimitsu-ls-32-01-ss',
    label: 'Seimitsu LS-32-01 (SS Stepped Plate, 5-Pin JST PH Interface)',
    mpn: 'LS-32-01',
    catalogProfileId: 'seimitsu-ls-32-01-ss',
    switchIncluded: 'included',
    terminals: ['5-pin-jst-ph'],
    mountingHoleMm: null,
    mountingNote:
      '91.6 x 59 x 1.6 mm SS stepped plate; 4.9 mm round mounting holes (partial callouts only); 39.66 mm plate top to bottom; 5-pin PCB connector tips reach 45.5 mm from shaft center; verify pin-1 orientation on Sanwa 5-pin harnesses.',
    dimensionsMm: { width: 91.6, depth: 59, height: null },
    evidenceIds: ['ev-seimitsu-ls-32-01-drawing'],
    unresolved: [
      'Drawing omits a printed revision, complete slot geometry, shaft opening diameter, and mated 5-pin plug clearance (bare connector tips already sit 45.5 mm from shaft center, 13 mm past a centered 65 mm cavity wall).',
      'Confirm 2023 retaining-ring revision and 5-pin harness orientation on the physical lever.',
    ],
    conflicts: [
      'Preserved #16/#250 plate discrepancy: 2009 forum measurements report 91.6 x 65 mm for an SS plate whereas the current Seimitsu LS-32-01 SS drawing specifies 91.6 x 59 mm (6 mm difference).',
    ],
    machiningHold:
      'Machining hold (#90, #730): Seimitsu LS-32-01 drawing is not a qualified drilling template. Verify physical SS plate slots, shaft opening and 5-pin cavity clearance on scrap.',
  },
  {
    id: 'qanba-gravity-ks-30-110',
    partId: 'qanba-gravity-ks-30',
    label: 'Qanba Gravity KS 30 mm Snap-In Pushbutton (Omron Switch, .110" / 2.8 mm)',
    mpn: 'Gravity KS 30',
    catalogProfileId: 'qanba-gravity-ks-30',
    switchIncluded: 'included',
    terminals: ['.110-quick-disconnect'],
    mountingHoleMm: null,
    mountingNote:
      '30.0-30.5 mm permitted opening range (compatibility interval, not a single nominal drill size); 33.6 mm flange; 1-5 mm panel thickness; 28.3 mm seat to bare terminal tip; Omron mechanical switch with .110" (2.8 mm) blades.',
    panelThicknessMm: { min: 1, max: 5 },
    evidenceIds: ['ev-qanba-gravity-ks-30'],
    unresolved: [
      'Panel opening is published only as a 30.0-30.5 mm interval (no single nominal drill size); complete clip envelope, connector clearance, and production revision remain unknown.',
    ],
    machiningHold:
      'Machining hold (#90, #730): Qanba BUTTON SIZE figure is not a qualified drilling template. Choose and test a concrete opening inside 30.0-30.5 mm on scrap.',
  },
  {
    id: 'qanba-gravity-kt-30-110',
    partId: 'qanba-gravity-kt-30',
    label: 'Qanba Gravity KT 30 mm Snap-In Pushbutton (.110" / 2.8 mm, Third-Party Sheet Note)',
    mpn: 'Gravity KT 30',
    catalogProfileId: 'qanba-gravity-kt-30',
    switchIncluded: 'included',
    terminals: ['.110-quick-disconnect'],
    mountingHoleMm: null,
    mountingNote:
      'Official KT page publishes 33.6 mm flange, 28.9 mm body (not a cutout), and 28.25 mm seat to bare terminal tip without opening or thickness limits; third-party sheet copy lists 30.2-30.5 mm opening, 2.5-5 mm panel, and 2.8 mm (.110") spade terminals.',
    panelThicknessMm: null,
    evidenceIds: ['ev-qanba-gravity-kt-30', 'ev-qanba-kt-third-party-sheet'],
    unresolved: [
      'Official Qanba KT page leaves panel opening and panel thickness unspecified; body diameter (28.9 mm) does not establish a cutout.',
      'Third-party copy of the KT instruction sheet (30.2-30.5 mm opening, 2.5-5 mm panel, 2.8 mm / .110" spade terminals) must be verified against the physical package insert.',
    ],
    conflicts: [
      'Preserved #16/#250 source boundary: official Qanba KT product page omits opening and panel limits while a third-party instruction sheet copy lists 30.2-30.5 mm opening and 2.5-5 mm panels. Leave cutout and panel limits unconfirmed until checked against your package insert.',
    ],
    machiningHold:
      'Machining hold (#90, #730): neither the official KT figure nor the third-party instruction sheet copy is a qualified drilling template. Confirm package insert and test on scrap.',
  },
  {
    id: 'crown-sdb-203-30-110',
    partId: 'crown-sdb-203-30',
    label: 'Crown / Samducksa SDB-203-30mm Cherry (Cherry MX Speed Silver, .110" / 2.8 mm)',
    mpn: 'SDB-203-30mm',
    catalogProfileId: 'crown-sdb-203-30',
    switchIncluded: 'included',
    terminals: ['.110-quick-disconnect'],
    mountingHoleMm: 30,
    mountingNote:
      '30 mm nominal opening; 33 mm flange; threaded nut and snap-in clips both illustrated; 25 mm seat to body end (excludes terminals); Cherry MX Speed Silver switch with .110" (2.8 mm) blades; panel thickness left unknown due to 10 mm EN vs 16 mm KO conflict.',
    panelThicknessMm: null,
    evidenceIds: ['ev-crown-sdb-203-notes'],
    unresolved: [
      'Panel thickness limit remains unresolved because Samducksa entry 421 (PD_1_540.jpg) prints 10 mm maximum in English and 16 mm maximum in Korean without assigning either to nut vs snap-in clips.',
      'No production revision is stated; bare terminal tip depth, nut wrench access, and wired bend clearance remain unmeasured.',
      'Keep separate from Crown CWB 203 C (27.5 mm) and CWB 203 A (unknown cutout).',
    ],
    conflicts: [
      'Preserved #16/#250 sheet conflict: Samducksa SDB-203-30mm Cherry drawing (entry 421, PD_1_540.jpg) specifies 10 mm maximum panel thickness in English and 16 mm maximum in Korean without assigning either limit to the nut or snap-in clips.',
    ],
    machiningHold:
      'Machining hold (#90, #730): unpaginated Samducksa sheet is not a qualified drilling template. Test the 30 mm opening, nut/clip engagement and wired depth on your actual panel thickness.',
  },
  {
    id: 'crown-309mj-187',
    partId: 'crown-309mj',
    label: 'Crown / Samducksa CWL-309MJ Lever (4x .187" Individual Microswitches)',
    mpn: 'CWL-309MJ',
    catalogProfileId: 'crown-309mj',
    switchIncluded: 'included',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: null,
    mountingNote:
      '97 x 65 mm plate; 85 x 40 mm slotted spacing; 39.08 mm plate top to bottom; 4.90 mm low-collar vertical height above plate (no panel opening diameter stated); 4x individual .187" quick-disconnect microswitches (needs .187"-to-5-pin adapter for 5-pin JST PH cables).',
    dimensionsMm: { width: 97, depth: 65, height: null },
    evidenceIds: ['ev-crown-309mj-notes'],
    unresolved: [
      'Elevation (entry 397, PD_1_485.jpg) gives a 4.90 mm vertical collar height above the plate but specifies NO panel opening diameter.',
      'Production revision, plate thickness, slot travel, fastener hardware, and wired .187" connector clearance remain unverified.',
      'Sibling Samducksa entries (CWL309MJ-Plus entry 385 and CWL303MJ entries 398, 389, 373) have heading-vs-elevation mismatches and remain excluded.',
    ],
    conflicts: [
      'Preserved #16/#250 collar/opening gap and sibling mismatches: CWL-309MJ drawing gives 4.90 mm collar height without a panel opening diameter, and sibling Samducksa sheets carry mismatched model headings vs elevations.',
    ],
    machiningHold:
      'Machining hold (#90, #730): unpaginated Samducksa sheet is not a qualified drilling template. Measure actual collar diameter, panel opening, slot alignment and wired .187" clearance on scrap.',
  },
  {
    id: 'ist-alpha-49s-187',
    partId: 'ist-alpha-49s',
    label: 'IST Solution Alpha 49S (ISL-49S-CAlpha, Kailh MI2715, .187" / 8-Pin Interface)',
    mpn: 'ISL-49S-CAlpha',
    catalogProfileId: 'ist-alpha-49s',
    switchIncluded: 'included',
    terminals: ['.187-quick-disconnect'],
    mountingHoleMm: 35,
    mountingNote:
      '95 x 65 mm multi-bracket; 35 mm minimum panel opening and 35 mm plate bore; 37 mm body height excluding grip and neck (IST notes 2-3 mm measurement variation); Kailh MI2715 switches with 8 individual .187" pins (needs .187"-to-5-pin adapter for 5-pin JST PH cables).',
    dimensionsMm: { width: 95, depth: 65, height: null },
    evidenceIds: ['ev-ist-alpha-49s'],
    unresolved: [
      'IST notes 2-3 mm measurement variation in the 37 mm body height (which excludes grip and neck); measure installed depth with wiring and full lever throw.',
      'Verify production revision, Kailh MI2715 switch marking (distinct from Omron/Geoseong on Alpha 45R/47C), bracket slots, and .187"-to-5-pin adapter routing on the sample.',
    ],
    conflicts: [
      'Preserved #16/#250 wiring and height notes: Alpha 49S uses 8 individual switch pins (.187" quick disconnects, NOT a native 5-pin JST PH header), and IST Alpha tables exclude different upper parts from body height across models.',
    ],
    machiningHold:
      'Machining hold (#90, #730): IST product table and multi-bracket illustration are not a qualified drilling template. Verify the 35 mm opening, bracket slots and wired clearance on scrap.',
  },
  {
    id: 'baolian-locking-iii-30-110',
    partId: 'baolian-round-locking-iii',
    label: 'Baolian Round-Locking III 30 mm Snap-In (With Click, .110" / 2.8 mm, Rev 1.1)',
    revision: '1.1',
    mpn: '10113900-10113906',
    catalogProfileId: 'baolian-round-locking-iii-click',
    switchIncluded: 'included',
    terminals: ['.110-quick-disconnect'],
    mountingHoleMm: null,
    mountingNote:
      'Rev 1.1 body drawing (p. 4 / printed p. 3) shows 32.8 mm flange, 29.66 mm upper body, 38.3 mm free clip span, and 26.4 mm seat to bare terminal tip, but specifies NO panel opening or thickness limits; integral microswitch with .110" (2.8 mm) blades.',
    panelThicknessMm: null,
    evidenceIds: ['ev-baolian-locking-iii-rev1-1', 'ev-baolian-short-travel-rev1-1'],
    unresolved: [
      'Free clip span (38.3 mm) and body diameters (29.66 mm upper / 29.4 mm lower) do not establish a panel opening; allowed panel thickness, clip envelope, and mated .110" connector clearance remain unknown.',
      'Match exact 8-digit order codes (10113900-10113906 for click vs 10113907-10113913 for no-click) on the physical lot.',
    ],
    conflicts: [
      'Preserved #16/#250 family discrepancy: sibling Baolian rev 1.1 short-travel ordering table (2019-01-19) ends at 10123035 and omits web-listed 10123036, while its 24.2 mm dimension stops at the body rather than bare terminal tips.',
    ],
    machiningHold:
      'Machining hold (#90, #730): Baolian rev 1.1 body drawing omits panel cutout and thickness limits and is not a qualified drilling template. Test opening and clip seating on scrap.',
  },

  // 5. Unbranded "Style" Listing Distinction
  {
    id: 'generic-happ-style-unbranded',
    partId: 'generic-happ-style',
    label: 'Unbranded "Happ-Style" / "American-Style" Concave Button Listing (Unverified)',
    switchIncluded: 'unknown',
    terminals: ['unknown'],
    mountingHoleMm: null,
    mountingNote:
      'Unverified generic "Happ-style" / "American-style" listing; hole diameter, body thread, stem length, switch inclusion, and terminal tab width cannot be inherited from Suzo-Happ or Industrias Lorenzo specifications.',
    panelThicknessMm: null,
    dimensionsMm: null,
    evidenceIds: [],
    unresolved: [
      'Unbranded "Happ-style" / "American-style" listings cannot inherit Suzo-Happ (28.575 mm) or Industrias Lorenzo (28.5 mm, M28) cutouts, panel thickness limits, or Cherry D44X switch specs.',
      'Measure body diameter, thread pitch, retaining nut envelope, under-panel depth, switch inclusion, and terminal blade width directly on the received hardware.',
    ],
    conflicts: [
      'Generic "style" retail listings frequently mix incompatible metric/inch threads, shorter stems, and non-Cherry switches with unknown terminal widths; never merge with branded Suzo-Happ or IL variants.',
    ],
    machiningHold:
      'Machining hold (#90, #730): no manufacturer drawing or verified cutout exists for unbranded "style" listings. Measure every received part directly and test on scrap before cutting.',
  },
];

// Machine-readable audit matrix covering every named family in #780: reused hardwareCatalog
// profiles, reused/added supplier parts and variants, switch-option vs installed-switch
// distinctions, preserved #16/#250 discrepancies, and #90/#730 machining holds.
export const controlCoverageMatrix: readonly ControlFamilyAuditRow[] = [
  {
    family: 'Suzo-Happ',
    manufacturer: 'Suzo-Happ',
    branded: true,
    status: 'added-new',
    reusedCatalogProfileIds: [],
    reusedSupplierPartIds: [],
    addedPartIds: [
      'suzohapp-ultimate-concave',
      'suzohapp-competition-convex',
      'suzohapp-super-joystick',
      'suzohapp-competition-joystick',
    ],
    addedVariantIds: [
      'suzohapp-ultimate-concave-h-187',
      'suzohapp-ultimate-concave-v-187',
      'suzohapp-competition-convex-58-9610-l',
      'suzohapp-competition-convex-58-9616-l',
      'suzohapp-super-50-6084-00',
      'suzohapp-competition-50-6070-160',
      'suzohapp-competition-50-6070-101',
    ],
    switchDistinctionNote:
      'Separates Competition 50-6070-160 (microswitches included) from 50-6070-101 (switches excluded), horizontal 58-91XX-LSH from vertical 53-9200-XX switch orientation, and Super 50-6084-00 levered switches from pushbutton switches.',
    unresolvedDiscrepancies: [
      'Current 58-9610-L and 58-9616-L pages describe a longer design without stating added length or production cutover date.',
      'Shared 3.60 x 3.15 in plate and 3.00 x 2.60 in fastener spacing across Super and Competition cannot identify assemblies or substitute for a drilling template.',
      'Competition suffixes vary in switch inclusion (50-6070-160 included vs 50-6070-101 excluded) and modern factory switches shifted from Cherry to OEM/e-Switch.',
    ],
    coordinatedIssues: ['#16', '#250'],
    machiningHoldIssues: ['#90', '#730'],
    rationale:
      'Suzo-Happ had handbook identification guidance (suzo-happ.md) but no measured hardwareCatalog profiles; added sourced catalog and product-page variants with explicit machining holds.',
  },
  {
    family: 'Industrias Lorenzo',
    manufacturer: 'Industrias Lorenzo',
    branded: true,
    status: 'reused-and-extended',
    reusedCatalogProfileIds: ['il-a0211', 'il-a0213', 'il-a03442'],
    reusedSupplierPartIds: ['il-psl-l'],
    addedPartIds: ['il-psl-lcv', 'il-eurojoystick-2'],
    addedVariantIds: [
      'il-psl-l-bare',
      'il-psl-l-d44x-187',
      'il-psl-lcv-d44x-187',
      'il-eurojoystick-2-d44x-187',
    ],
    switchDistinctionNote:
      'Distinguishes bare PSL-L body (il-psl-l-bare, switchIncluded: excluded, no terminals) and base option-selectable drawing seed (il-psl-l-a0211-body) from Cherry D44X .187"-equipped assemblies (il-psl-l-d44x-187, il-psl-lcv-d44x-187, il-eurojoystick-2-d44x-187).',
    unresolvedDiscrepancies: [
      'IL A03442 Eurojoystick/2 PDF p. 2 right half-span callout disagrees with the overall hole-center span; never merge with Suzo-Happ Competition 50-6070-160.',
      'M28 body thread and 28.5 mm nominal opening remain distinct from Suzo-Happ 1-1/8 in (28.575 mm); retaining nut envelope and wired depth remain unmeasured.',
    ],
    coordinatedIssues: ['#16', '#250'],
    machiningHoldIssues: ['#90', '#730'],
    rationale:
      'Reuses existing hardwareCatalog drawings (il-a0211, il-a0213, il-a03442) and basePart il-psl-l without duplicating geometry, adding concrete bare vs Cherry D44X .187" variants.',
  },
  {
    family: 'Cherry / ZF',
    manufacturer: 'ZF Electronics (Cherry)',
    branded: true,
    status: 'added-new',
    reusedCatalogProfileIds: [],
    reusedSupplierPartIds: [],
    addedPartIds: ['cherry-zf-d44-switch'],
    addedVariantIds: ['cherry-d44x-187', 'cherry-d44x-250', 'cherry-d44y-187-lever'],
    switchDistinctionNote:
      'Standalone switch variants (switchIncluded: not-applicable) separating .187" straight pushbutton (D449-R1AA-CF), .250" pushbutton (D449-V3AA / V1AA), and .187" 26.6 mm straight-lever joystick switch (D449-R1LD).',
    unresolvedDiscrepancies: [
      'ZF official D4 coding assigns R1 (including D449-R1AA-G2) to 4.8 x 0.5 mm (.187") tabs and V1/V3 (D449-V1AA / D449-V3AA) to 6.3 x 0.8 mm (.250") tabs; verify stamped terminal code on the switch housing.',
      'Confirm terminal projection height and mated quick-disconnect boot clearance inside shallow enclosures.',
    ],
    coordinatedIssues: ['#16', '#250'],
    machiningHoldIssues: ['#90', '#730'],
    rationale:
      'Adds first-class Cherry/ZF D44 switch identity referenced via switchVariantId by IL and Suzo-Happ variants and by downstream wiring checks (#772).',
  },
  {
    family: 'Qanba',
    manufacturer: 'Qanba',
    branded: true,
    status: 'reused-and-extended',
    reusedCatalogProfileIds: ['qanba-gravity-ks-30', 'qanba-gravity-kt-30'],
    reusedSupplierPartIds: [],
    addedPartIds: ['qanba-gravity-ks-30', 'qanba-gravity-kt-30'],
    addedVariantIds: ['qanba-gravity-ks-30-110', 'qanba-gravity-kt-30-110'],
    switchDistinctionNote:
      'Both variants ship with integral Omron mechanical switches (.110" / 2.8 mm blades, switchIncluded: included).',
    unresolvedDiscrepancies: [
      'Gravity KS specifies a 30.0-30.5 mm compatibility range rather than a single nominal cutout.',
      'Gravity KT official product page omits opening and panel limits while a third-party instruction sheet copy lists 30.2-30.5 mm opening and 2.5-5 mm panels; keep unconfirmed until verified against the package insert.',
    ],
    coordinatedIssues: ['#16', '#250'],
    machiningHoldIssues: ['#90', '#730'],
    rationale:
      'Links existing hardwareCatalog Qanba Gravity KS/KT profiles to exact .110" terminal variants while preserving the KT third-party instruction sheet boundary.',
  },
  {
    family: 'Crown / Samducksa',
    manufacturer: 'Crown (Samducksa)',
    branded: true,
    status: 'reused-and-extended',
    reusedCatalogProfileIds: ['crown-sdb-203-30', 'crown-309mj'],
    reusedSupplierPartIds: [],
    addedPartIds: ['crown-sdb-203-30', 'crown-309mj'],
    addedVariantIds: ['crown-sdb-203-30-110', 'crown-309mj-187'],
    switchDistinctionNote:
      'SDB-203-30mm includes a Cherry MX Speed Silver switch (.110" blades); CWL-309MJ includes four individual .187" microswitches (not a native 5-pin JST PH header).',
    unresolvedDiscrepancies: [
      'SDB-203-30mm drawing (entry 421, PD_1_540.jpg) prints 10 mm maximum panel thickness in English and 16 mm maximum in Korean; panelThicknessMm remains null.',
      'CWL-309MJ elevation (entry 397, PD_1_485.jpg) prints a 4.90 mm collar height without a panel opening diameter, and sibling Samducksa sheets (entries 385, 398, 389, 373) carry heading-vs-elevation mismatches.',
    ],
    coordinatedIssues: ['#16', '#250'],
    machiningHoldIssues: ['#90', '#730'],
    rationale:
      'Reuses existing Crown button and lever profiles via catalogProfileId while explicitly preserving the 10 mm vs 16 mm thickness conflict and unknown 309MJ panel opening.',
  },
  {
    family: 'IST Solution',
    manufacturer: 'IST Solution',
    branded: true,
    status: 'reused-and-extended',
    reusedCatalogProfileIds: ['ist-alpha-49s'],
    reusedSupplierPartIds: [],
    addedPartIds: ['ist-alpha-49s'],
    addedVariantIds: ['ist-alpha-49s-187'],
    switchDistinctionNote:
      'Alpha 49S ships with Kailh MI2715 individual switches exposing 8 pins (.187" quick disconnects; requires .187"-to-5-pin conversion harness for 5-pin JST PH cables).',
    unresolvedDiscrepancies: [
      'IST product table notes 2-3 mm measurement variation on the 37 mm body height (which excludes grip and neck).',
      'Other IST Alpha models (45R, 47C, N) use different microswitches and exclude different upper parts from body height.',
    ],
    coordinatedIssues: ['#16', '#250'],
    machiningHoldIssues: ['#90', '#730'],
    rationale:
      'Links existing hardwareCatalog ist-alpha-49s specification to an exact .187" Korean lever variant with explicit 5-pin conversion guidance.',
  },
  {
    family: 'Sanwa Denshi',
    manufacturer: 'Sanwa Denshi',
    branded: true,
    status: 'reused-and-extended',
    reusedCatalogProfileIds: ['sanwa-obsf-30', 'sanwa-obsf-24', 'sanwa-jlf-tp-8yt'],
    reusedSupplierPartIds: ['sanwa-obsf-30'],
    addedPartIds: ['sanwa-obsf-24', 'sanwa-jlf-tp-8yt'],
    addedVariantIds: ['sanwa-obsf-30-110', 'sanwa-obsf-24-110', 'sanwa-jlf-tp-8yt-5pin'],
    switchDistinctionNote:
      'OBSF-30 and OBSF-24 include SW-68 microswitches (.110" blades); JLF-TP-8YT includes the 5-pin JST PH TP-MA switch PCB (ball top sold separately).',
    unresolvedDiscrepancies: [
      'Official OBSF shop listings omit minimum panel thickness, flange/cap dimensions, and explicit blade width; clear OBSC-24 shop page conflicts with the archived 2020-21 catalog (30 mm vs 24 mm).',
      'JLF-TP-8YT listing gives 85 x 40 mm installation span only, not a plate outline or complete bolt/slot pattern.',
    ],
    coordinatedIssues: ['#16', '#250'],
    machiningHoldIssues: ['#90', '#730'],
    rationale:
      'Reuses existing Sanwa hardwareCatalog profiles and basePart sanwa-obsf-30 without duplication, supplying canonical .110" and 5-pin JST PH variants.',
  },
  {
    family: 'Seimitsu',
    manufacturer: 'Seimitsu',
    branded: true,
    status: 'reused-and-extended',
    reusedCatalogProfileIds: ['seimitsu-ps-14-g', 'seimitsu-ls-32-01-ss'],
    reusedSupplierPartIds: [],
    addedPartIds: ['seimitsu-ps-14-g', 'seimitsu-ls-32-01-ss'],
    addedVariantIds: ['seimitsu-ps-14-g-110', 'seimitsu-ls-32-01-5pin'],
    switchDistinctionNote:
      'PS-14-G ships with an integral microswitch (.110" blades); LS-32-01 includes a 5-pin JST PH PCB (confirm pin-1 orientation when pairing with a Sanwa 5-pin cable).',
    unresolvedDiscrepancies: [
      'Inspected Seimitsu PDFs carry no printed revision identifier; confirm the 2023 LS-32 retaining-ring change on physical units.',
      '2009 historical measurements reported a 91.6 x 65 mm SS plate vs 91.6 x 59 mm on the current LS-32-01 drawing, and bare 5-pin connector tips sit 45.5 mm from shaft center.',
    ],
    coordinatedIssues: ['#16', '#250'],
    machiningHoldIssues: ['#90', '#730'],
    rationale:
      'Reuses Seimitsu hardwareCatalog drawings (seimitsu-ps-14-g, seimitsu-ls-32-01-ss) via catalogProfileId without duplicating geometry.',
  },
  {
    family: 'Baolian',
    manufacturer: 'Baolian',
    branded: true,
    status: 'reused-and-extended',
    reusedCatalogProfileIds: ['baolian-round-locking-iii-click'],
    reusedSupplierPartIds: [],
    addedPartIds: ['baolian-round-locking-iii'],
    addedVariantIds: ['baolian-locking-iii-30-110'],
    switchDistinctionNote:
      'Round-Locking III (click) integrates a click microswitch with .110" (2.8 mm) quick-disconnect blades; verify 8-digit code to separate click (10113900-10113906) from no-click (10113907-10113913).',
    unresolvedDiscrepancies: [
      'Rev 1.1 body drawings omit panel opening and panel thickness limits (38.3 mm free clip span and 29.66 mm body diameter are not cutouts).',
      'Sibling rev 1.1 short-travel ordering table ends at 10123035 and omits web-listed 10123036, while its 24.2 mm dimension stops at the body rather than terminal tips.',
    ],
    coordinatedIssues: ['#16', '#250'],
    machiningHoldIssues: ['#90', '#730'],
    rationale:
      'Preserves revision-matched Baolian hardwareCatalog evidence via catalogProfileId while surfacing body-only drawing limits and the rev 1.1 short-travel ordering discrepancy.',
  },
  {
    family: 'Unbranded "Happ-style" / "American-style"',
    manufacturer: 'Unbranded / Generic',
    branded: false,
    status: 'distinction-only',
    reusedCatalogProfileIds: [],
    reusedSupplierPartIds: [],
    addedPartIds: ['generic-happ-style'],
    addedVariantIds: ['generic-happ-style-unbranded'],
    switchDistinctionNote:
      'switchIncluded is explicitly "unknown" and terminals are ["unknown"]; generic listings cannot assume Cherry D44X switches or .187" terminals.',
    unresolvedDiscrepancies: [
      'Zero manufacturer evidence is linked; generic "Happ-style" and "American-style" listings cannot inherit Suzo-Happ (28.575 mm) or IL (28.5 mm, M28) cutouts, nut dimensions, or switch specs.',
    ],
    coordinatedIssues: ['#16', '#250'],
    machiningHoldIssues: ['#90', '#730'],
    rationale:
      'Provides an explicit non-branded comparison record so unverified "style" listings remain visually and programmatically separated from branded Suzo-Happ and IL controls.',
  },
];
