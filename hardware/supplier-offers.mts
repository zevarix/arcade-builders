import type {
  EvidenceRecord,
  ManufacturerPart,
  PartVariant,
  SupplierOffer,
} from './supplier-schema.mts';

export interface SupplierCatalogReviewStep {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly checks: readonly string[];
}

export interface SupplierCatalogReviewGuide {
  readonly version: 1;
  readonly lastReviewedOn: string;
  readonly cadence: string;
  readonly policy: {
    readonly offlineOnly: true;
    readonly automaticPriceRefresh: false;
    readonly automaticCartCreation: false;
    readonly trackingParametersAllowed: false;
    readonly thirdPartyAssetsCopied: false;
  };
  readonly sellerHosts: readonly string[];
  readonly steps: readonly SupplierCatalogReviewStep[];
}

// Public seller evidence records for harnesses, lever adapters, USB feed-throughs,
// DIY kits, and finished controllers curated independently of manufacturer part modules.
export const bundleEvidence: readonly EvidenceRecord[] = [
  {
    id: 'ev-fa-usa-wire-bundle',
    kind: 'seller-listing',
    title: 'Focus Attack — American Wiring Bundle for AFS/Happ/IL Enclosure (FA-USA-WIRE-BUNDLE)',
    url: 'https://focusattack.com/bundle-american-wiring-for-afs-happ-il-enclosure/',
    reviewedOn: '2027-01-01',
    notes:
      'Public listing summarizing a mixed .187" (4.8 mm) and .110" (2.8 mm) 22 AWG lead bundle with ground daisy chains and a 4-pin L3/R3/Touchpad harness; discrete leads require stripping 2–3 mm bare wire ends for Brook screw terminal blocks. Lead lengths are unstated in the public summary.',
  },
  {
    id: 'ev-fa-ufb20pin-harness',
    kind: 'seller-listing',
    title: 'Focus Attack — 20-Pin Joystick/Button Harness (FA-UFB20PIN-HARNESS)',
    url: 'https://focusattack.com/20-pin-joystick-button-harness/',
    reviewedOn: '2027-01-01',
    notes:
      'Public listing summarizing a 20-pin .100" female header harness (pins 19–20 VCC unused) with a 5-pin JST PH lever connector (Sanwa JLF native; Seimitsu LS by flipping), 8 action and 3 option .110" female quick-disconnect leads, and two ground daisy chains. Does not include the 4-pin L3/R3/Touchpad harness.',
  },
  {
    id: 'ev-fa-187-to-5pin-adapter',
    kind: 'seller-listing',
    title: 'Focus Attack — .187" to 5-Pin Conversion Harness',
    url: 'https://focusattack.com/187-to-5-pin-conversion-harness/',
    reviewedOn: '2027-01-01',
    notes:
      'Public listing summarizing a lever-only conversion harness adapting a 5-pin JST PH joystick connector to four .187" quick-disconnect lever microswitches (such as Crown 303/309 or Suzo-Happ/IL levers). Not a pushbutton adapter.',
  },
  {
    id: 'ev-fa-usb-cabling-neutrik',
    kind: 'seller-listing',
    title: 'Focus Attack — USB Cabling Category (Neutrik NAUSB-W Feed-Through)',
    url: 'https://focusattack.com/electrical/cabling/by-type/usb/',
    reviewedOn: '2027-01-01',
    notes:
      'Public seller category listing referencing the reversible Neutrik NAUSB-W USB A/B D-series panel feed-through; exact finish, sealing cover, and mating cables are option-dependent or sold separately.',
  },
  {
    id: 'ev-rac-sanwa-diy-kit',
    kind: 'seller-listing',
    title: 'Retro Arcade Crafts — Original Sanwa JLF-TP-8YT + OBSF-30/24 + USB Board DIY Kit',
    url: 'https://retroarcadecrafts.com/products/original-sanwa-jlf-tp-8yt-joystick-obsf-30-24-buttons-usb-board-arcade-diy-kits',
    reviewedOn: '2027-01-01',
    notes:
      'Public seller listing for a multi-part DIY kit pairing a Sanwa JLF-TP-8YT lever and OBSF-30/24 pushbuttons with a bundled USB encoder board; exact encoder model, button counts, colors, and harness lengths require live verification.',
  },
  {
    id: 'ev-rac-fightbox-m8',
    kind: 'seller-listing',
    title: 'Retro Arcade Crafts — FightBox M8 Arcade Game Controller',
    url: 'https://retroarcadecrafts.com/products/fightbox-m8-arcade-game-controller-for-pc-ps-xbox-switch',
    reviewedOn: '2027-01-01',
    notes:
      'Public seller listing for a finished Baolian-equipped FightBox M8 controller offered in multiple platform editions (PC, PS, Xbox, Switch); internal PCB and exact button variant depend on the selected edition.',
  },
  {
    id: 'ev-rac-fightbox-r8-mk',
    kind: 'seller-listing',
    title: 'Retro Arcade Crafts — FightBox R8 Mortal Kombat Arcade Fight Stick (Unverified)',
    url: 'https://retroarcadecrafts.com/products/fightbox-r8-mortal-kombat-arcade-fight-stick',
    reviewedOn: '2027-01-01',
    notes:
      'Automated review could not verify live options, included components, price, or stock status on this storefront page; manual verification is required.',
  },
];

export const bundleParts: readonly ManufacturerPart[] = [
  {
    id: 'part-fa-usa-wire-bundle',
    manufacturer: 'Focus Attack',
    family: 'American Wiring',
    model: 'FA-USA-WIRE-BUNDLE',
    category: 'harness',
    evidenceIds: ['ev-fa-usa-wire-bundle'],
    unresolved: [
      'Individual wire lead lengths are unstated in the public Focus Attack summary; verify routing slack inside the target enclosure.',
    ],
    branded: true,
    notes:
      'Mixed .187" and .110" 22 AWG discrete lead and ground daisy-chain bundle for AFS/Happ/IL enclosures; strip 2–3 mm bare wire ends to terminate into Brook screw terminal blocks.',
  },
  {
    id: 'part-fa-ufb20pin-harness',
    manufacturer: 'Focus Attack',
    family: '20-Pin Wiring',
    model: 'FA-UFB20PIN-HARNESS',
    category: 'harness',
    evidenceIds: ['ev-fa-ufb20pin-harness'],
    unresolved: [
      'Exact branch lengths are not published as a qualified wiring drawing; verify reach before layout freeze.',
      'Does not include the 4-pin L3/R3/Touchpad harness (sold separately).',
    ],
    branded: true,
    notes:
      '20-pin .100" female header harness for Brook boards with a 5-pin JST PH lever connector and .110" female quick-disconnect pushbutton leads. Does not include the 4-pin L3/R3/Touchpad harness.',
  },
  {
    id: 'part-fa-187-to-5pin-adapter',
    manufacturer: 'Focus Attack',
    family: 'Lever Conversion',
    model: '.187" to 5-Pin Conversion Harness',
    category: 'adapter',
    evidenceIds: ['ev-fa-187-to-5pin-adapter'],
    unresolved: [
      'Wire length and conductor gauge are unstated in the public summary; confirm continuity and common-ground pin order before energizing.',
    ],
    branded: true,
    notes:
      'Lever-only conversion harness adapting a 5-pin JST PH joystick harness connector to four .187" quick-disconnect lever microswitches (Crown 303/309, Suzo-Happ, IL). Not a pushbutton adapter.',
  },
  {
    id: 'part-neutrik-nausb-w',
    manufacturer: 'Neutrik',
    family: 'D-Series Feed-Through',
    model: 'NAUSB-W',
    category: 'usb',
    evidenceIds: ['ev-fa-usb-cabling-neutrik'],
    unresolved: [
      'D-series panel opening, mounting fastener pattern, and rear USB-B plug bend clearance require checking Neutrik official specifications and a physical sample.',
    ],
    branded: true,
    notes:
      'Reversible USB Type-A / Type-B D-series panel feed-through adapter referenced via the Focus Attack USB cabling category.',
  },
  {
    id: 'part-rac-sanwa-diy-kit',
    manufacturer: 'Retro Arcade Crafts',
    family: 'Sanwa DIY Kit',
    model: 'Sanwa JLF-TP-8YT + OBSF-30/24 + USB Board DIY Kit',
    category: 'kit',
    evidenceIds: ['ev-rac-sanwa-diy-kit'],
    unresolved: [
      'Bundled USB encoder board model, console compatibility, exact button count options, and wire lengths are not qualified from the public listing summary.',
    ],
    branded: false,
    notes:
      'Retailer-assembled DIY bundle pairing genuine Sanwa JLF-TP-8YT and OBSF-30/24 controls with an unspecified USB encoder board.',
  },
  {
    id: 'part-rac-fightbox-m8',
    manufacturer: 'Retro Arcade Crafts',
    family: 'FightBox',
    model: 'FightBox M8 Arcade Game Controller',
    category: 'controller',
    evidenceIds: ['ev-rac-fightbox-m8'],
    unresolved: [
      'Internal encoder board, host compatibility, and exact Baolian pushbutton variant depend on the selected platform edition and require live verification.',
    ],
    branded: true,
    notes:
      'Finished Baolian-equipped arcade controller offered in PC, PlayStation, Xbox, and Switch editions.',
  },
  {
    id: 'part-rac-fightbox-r8-mk',
    manufacturer: 'Retro Arcade Crafts',
    family: 'FightBox',
    model: 'FightBox R8 Mortal Kombat Arcade Fight Stick',
    category: 'controller',
    evidenceIds: ['ev-rac-fightbox-r8-mk'],
    unresolved: [
      'Automated public review could not verify live options, included controls, internal PCB, price, or availability; manual storefront check required.',
    ],
    branded: true,
    notes:
      'Unverified storefront controller listing retained explicitly as unresolved rather than inventing options or pricing.',
  },
];

export const bundleVariants: readonly PartVariant[] = [
  {
    id: 'fa-usa-wire-bundle',
    partId: 'part-fa-usa-wire-bundle',
    label: 'American Wiring Bundle (.187" action/lever + .110" aux + 4-pin L3/R3/TP)',
    mpn: 'FA-USA-WIRE-BUNDLE',
    switchIncluded: 'not-applicable',
    terminals: ['.187-quick-disconnect', '.110-quick-disconnect', '4-pin-jst-ph', 'screw-terminal'],
    mountingNote:
      'Strip 2–3 mm bare wire ends to terminate discrete 22 AWG leads into Brook screw terminal blocks; 4-pin L3/R3/Touchpad harness plugs into the board 4-pin header.',
    leadBreakdown: [
      {
        label: '22 AWG discrete leads (.187" QD, strip 2–3 mm for Brook screw terminals)',
        terminal: '.187-quick-disconnect',
        count: 16,
        role: 'signal',
      },
      {
        label: '30-connection 22 AWG ground daisy chain (.187" QD)',
        terminal: '.187-quick-disconnect',
        count: 1,
        role: 'ground',
      },
      {
        label: '22 AWG discrete 24 mm option button leads (.110" QD)',
        terminal: '.110-quick-disconnect',
        count: 3,
        role: 'aux',
      },
      {
        label: '3-connection 22 AWG option ground daisy chain (.110" QD)',
        terminal: '.110-quick-disconnect',
        count: 1,
        role: 'ground',
      },
      {
        label: '4-pin JST PH 2.0 mm L3/R3/Touchpad board-side connector',
        terminal: '4-pin-jst-ph',
        count: 1,
        role: 'aux',
      },
      {
        label: '4-pin L3/R3/Touchpad switch ends (3 signal + 1 ground, .110" QD)',
        terminal: '.110-quick-disconnect',
        count: 4,
        role: 'aux',
      },
    ],
    evidenceIds: ['ev-fa-usa-wire-bundle'],
    unresolved: [
      'Lead lengths are unstated in the public seller summary; confirm routing slack across wide or two-player enclosures.',
      'Confirm fitted microswitch tab width (.187" vs .250" vs .110") before seating quick disconnects.',
    ],
  },
  {
    id: 'fa-ufb20pin-harness',
    partId: 'part-fa-ufb20pin-harness',
    label: '20-Pin Joystick/Button Harness (.100" header + 5-pin JST PH + .110" QD)',
    mpn: 'FA-UFB20PIN-HARNESS',
    switchIncluded: 'not-applicable',
    terminals: ['20-pin-header', '5-pin-jst-ph', '.110-quick-disconnect'],
    mountingNote:
      '20-pin .100" female header (pins 19–20 VCC unused); 5-pin JST PH joystick plug fits Sanwa JLF natively or Seimitsu LS by flipping orientation. Does not include 4-pin L3/R3/Touchpad harness (sold separately).',
    leadBreakdown: [
      {
        label: '20-pin .100" female board header (pins 19–20 VCC unused)',
        terminal: '20-pin-header',
        count: 1,
        role: 'adapter',
      },
      {
        label: '5-pin JST PH joystick plug (Sanwa JLF native; Seimitsu LS flipped)',
        terminal: '5-pin-jst-ph',
        count: 1,
        role: 'lever',
      },
      {
        label: 'Action pushbutton signal leads (.110" female QD)',
        terminal: '.110-quick-disconnect',
        count: 8,
        role: 'signal',
      },
      {
        label: 'Option pushbutton leads (.110" female QD)',
        terminal: '.110-quick-disconnect',
        count: 3,
        role: 'aux',
      },
      {
        label: 'Action and option ground daisy chains (.110" female QD)',
        terminal: '.110-quick-disconnect',
        count: 2,
        role: 'ground',
      },
    ],
    evidenceIds: ['ev-fa-ufb20pin-harness'],
    unresolved: [
      'Does not include the 4-pin L3/R3/Touchpad harness (sold separately).',
      'Individual branch lengths are unverified as a dimensional drawing; check routing reach inside the target enclosure.',
    ],
  },
  {
    id: 'fa-187-to-5pin-lever-adapter',
    partId: 'part-fa-187-to-5pin-adapter',
    label: '.187" to 5-Pin Conversion Harness (Lever Adapter Only)',
    switchIncluded: 'not-applicable',
    terminals: ['5-pin-jst-ph', '.187-quick-disconnect'],
    mountingNote:
      'LEVER adapter ONLY — adapts a 5-pin JST PH joystick harness connector to 4x .187" lever microswitches (Crown 303/309, Suzo-Happ/IL levers). Not a pushbutton adapter.',
    leadBreakdown: [
      {
        label: '5-pin JST PH joystick harness mating connector (lever only)',
        terminal: '5-pin-jst-ph',
        count: 1,
        role: 'adapter',
      },
      {
        label: 'Directional lever microswitch signal leads (.187" QD, lever only)',
        terminal: '.187-quick-disconnect',
        count: 4,
        role: 'lever',
      },
      {
        label: 'Lever microswitch ground daisy chain (.187" QD, lever only)',
        terminal: '.187-quick-disconnect',
        count: 1,
        role: 'ground',
      },
    ],
    evidenceIds: ['ev-fa-187-to-5pin-adapter'],
    unresolved: [
      'Wire length and conductor gauge are unstated in the public seller summary; continuity-check pin orientation before assembly.',
      'Lever-only conversion harness; do not use for pushbuttons or .250" microswitch terminals.',
    ],
  },
  {
    id: 'neutrik-nausb-w-ab',
    partId: 'part-neutrik-nausb-w',
    label: 'Neutrik NAUSB-W Reversible USB A/B Feed-Through',
    mpn: 'NAUSB-W',
    switchIncluded: 'not-applicable',
    terminals: ['usb-a-passthrough', 'usb-b'],
    mountingNote:
      'Reversible USB A/B D-series panel feed-through; confirm cutout geometry, screw holes, and internal USB-B plug bend clearance against Neutrik documentation before cutting.',
    evidenceIds: ['ev-fa-usb-cabling-neutrik'],
    unresolved: [
      'Finish (nickel NAUSB-W vs black NAUSB-W-B), SCDP sealing cover, and internal/external USB cables are option-dependent or sold separately.',
      'Verify internal USB-B strain relief clearance inside the enclosure wall.',
    ],
    machiningHold:
      'Seller category listing is not a qualified drilling template; confirm D-series opening and mounting holes from Neutrik specifications and a physical sample.',
  },
  {
    id: 'rac-sanwa-diy-kit',
    partId: 'part-rac-sanwa-diy-kit',
    label: 'Sanwa JLF-TP-8YT + OBSF-30/24 + USB Encoder DIY Kit',
    switchIncluded: 'included',
    terminals: ['5-pin-jst-ph', '.110-quick-disconnect', 'unknown'],
    mountingNote:
      'Combines Sanwa JLF-TP-8YT lever, OBSF-30/24 snap-in pushbuttons, and a bundled USB encoder board; verify individual part clearances and panel thickness limits before machining.',
    evidenceIds: ['ev-rac-sanwa-diy-kit'],
    unresolved: [
      'Exact bundled USB encoder board model, USB port type, console compatibility, and included button counts/colors require verification on the live listing.',
      'Verify OBSF-30/24 panel thickness and JLF mounting plate dimensions against official Sanwa drawings and physical parts.',
    ],
    machiningHold:
      'DIY kit listing is not a qualified drilling template; check each control against manufacturer specifications and physical samples.',
  },
  {
    id: 'rac-fightbox-m8-controller',
    partId: 'part-rac-fightbox-m8',
    label: 'FightBox M8 Arcade Game Controller (Baolian-equipped finished stick)',
    switchIncluded: 'included',
    terminals: ['unknown'],
    evidenceIds: ['ev-rac-fightbox-m8'],
    unresolved: [
      'Selected platform edition determines internal PCB, console support, and host USB interface; confirm edition details on the storefront before purchase.',
      'Exact pre-installed Baolian pushbutton model and internal retrofit clearance are unverified.',
    ],
  },
  {
    id: 'rac-fightbox-r8-mk-unverified',
    partId: 'part-rac-fightbox-r8-mk',
    label: 'FightBox R8 Mortal Kombat variants (unverified storefront listing)',
    switchIncluded: 'unknown',
    terminals: ['unknown'],
    evidenceIds: ['ev-rac-fightbox-r8-mk'],
    unresolved: [
      'Automated review could not verify live options, included controls, internal encoder board, price, or stock availability on the storefront; manual verification is required.',
    ],
  },
];

export const curatedOffers: readonly SupplierOffer[] = [
  // Multi-offer exact variant (brook-gen5-full): Focus Attack vs Retro Arcade Crafts.
  {
    id: 'fa-brook-gen5-full',
    sellerId: 'focus-attack',
    sellerName: 'Focus Attack',
    title: 'Brook Gen-5 Native PS4/PS5/Switch/Switch 2/PC Fighting Board',
    variantId: 'brook-gen5-full',
    packUnit: 'board',
    packQty: 1,
    url: 'https://focusattack.com/brook-gen-5-native-ps4-ps5-switch-switch-2-pc-fighting-board/',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'exact-match',
    availability: 'in-stock',
    inclusions: [
      {
        label: 'Brook Gen-5 Fighting Board (bare PCB)',
        variantId: 'brook-gen5-full',
        qty: 1,
        unit: 'board',
        status: 'default-included',
      },
      {
        label: 'American Wiring Bundle (FA-USA-WIRE-BUNDLE, +$18.95 add-on)',
        variantId: 'fa-usa-wire-bundle',
        qty: 1,
        unit: 'harness',
        status: 'paid-addon',
      },
      {
        label: 'Japan Wire Bundle (+$15.95 add-on)',
        qty: 1,
        unit: 'kit',
        status: 'paid-addon',
      },
      {
        label: 'USB A/B Cabling Bundle (+$9.95 add-on)',
        qty: 1,
        unit: 'kit',
        status: 'paid-addon',
      },
      {
        label: 'OLED Display Kit (+$12.95 add-on)',
        qty: 1,
        unit: 'kit',
        status: 'paid-addon',
      },
      {
        label: '.187" to 5-Pin Lever Conversion Harness (optional add-on)',
        variantId: 'fa-187-to-5pin-lever-adapter',
        qty: 1,
        unit: 'harness',
        status: 'paid-addon',
      },
      {
        label: 'PCB Mounting Feet (optional add-on)',
        qty: 1,
        unit: 'set',
        status: 'paid-addon',
      },
      {
        label: 'Wiring harnesses and USB cabling unless paid add-ons are selected',
        qty: 1,
        unit: 'set',
        status: 'sold-separately',
      },
    ],
    referencePrice: {
      currency: 'USD',
      packPrice: 74.95,
      observedOn: '2027-01-01',
      basis: 'catalog-public',
      note: 'Observed bare-board reference price prior to optional paid add-ons; verify live price on Focus Attack.',
    },
    notes:
      'Default inclusion is the bare Brook Gen-5 PCB only; wiring bundles, USB A/B bundle, OLED kit, lever conversion harness, and PCB feet are separate paid add-ons.',
    conflicts: [
      'Listing body copy erroneously prints "Gen 5X" twice inside the Gen-5 product description; verify received PCB silkscreen and PS4 vs Xbox Series X|S compatibility against official Brook Gen-5 documentation.',
    ],
  },
  {
    id: 'rac-brook-gen5-full',
    sellerId: 'retro-arcade-crafts',
    sellerName: 'Retro Arcade Crafts',
    title: 'Brook Gaming Gen-5 Series Fighting Board (PS5/PS4/Switch/PC)',
    variantId: 'brook-gen5-full',
    packUnit: 'board',
    packQty: 1,
    url: 'https://retroarcadecrafts.com/products/brook-gaming-gen-5-series-fighting-board-ps5-ps4-switch-pc',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'exact-match',
    availability: 'sold-out',
    inclusions: [
      {
        label: 'Brook Gen-5 Fighting Board (bare PCB)',
        variantId: 'brook-gen5-full',
        qty: 1,
        unit: 'board',
        status: 'default-included',
      },
      {
        label: 'Wiring harness and USB cable',
        qty: 1,
        unit: 'set',
        status: 'sold-separately',
      },
    ],
    referencePrice: {
      currency: 'USD',
      packPrice: 80,
      observedOn: '2027-01-01',
      basis: 'catalog-public',
      note: 'Observed reference price while sold out at review; verify live stock and price on Retro Arcade Crafts.',
    },
    notes: 'Bare Gen-5 PCB listing; observed sold out at review.',
    conflicts: [
      'Listing title lists PS5/PS4/Switch/PC and omits Switch 2 even though official Brook Gen-5 specifications list Switch 2 support; verify firmware revision on receipt.',
    ],
  },
  // Brook Official Store accessory checked separately from PCB.
  {
    id: 'brook-store-fighting-board-cable',
    sellerId: 'brook-store',
    sellerName: 'Brook Official Store',
    title: 'Brook Fighting Board Cable (20-Pin + 4-Pin L3/R3/TP Harness)',
    variantId: 'brook-fighting-board-cable',
    packUnit: 'each',
    packQty: 1,
    url: 'https://store.brookgaming.com/products/fighting-board-cable',
    reviewedOn: '2027-01-01',
    sourceKind: 'manufacturer-store',
    matchStatus: 'exact-match',
    availability: 'sold-out',
    inclusions: [
      {
        label: '20-pin .100" fighting board harness (.110" QD buttons + 5-pin JST PH lever)',
        variantId: 'brook-fighting-board-cable',
        qty: 1,
        unit: 'each',
        status: 'default-included',
      },
      {
        label: '4-pin L3/R3/Touchpad harness (.110" QD)',
        qty: 1,
        unit: 'harness',
        status: 'default-included',
      },
      {
        label: 'Brook fighting board PCB',
        qty: 1,
        unit: 'board',
        status: 'sold-separately',
      },
    ],
    referencePrice: {
      currency: 'USD',
      packPrice: 17.99,
      observedOn: '2027-01-01',
      basis: 'catalog-public',
      note: 'Observed sale reference price ($26.99 regular) while out of stock at review; verify live availability and pricing.',
    },
    notes:
      'Official Brook wiring cable checked separately from the fighting board PCB; includes both the 20-pin .110" harness and 4-pin L3/R3/Touchpad harness.',
  },
  // Focus Attack wiring bundles, lever adapter, USB feed-through, and controls.
  {
    id: 'fa-usa-wire-bundle-offer',
    sellerId: 'focus-attack',
    sellerName: 'Focus Attack',
    title: 'Bundle: American Wiring for AFS / Happ / IL Enclosure',
    sku: 'FA-USA-WIRE-BUNDLE',
    variantId: 'fa-usa-wire-bundle',
    packUnit: 'kit',
    packQty: 1,
    url: 'https://focusattack.com/bundle-american-wiring-for-afs-happ-il-enclosure/',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'kit-bundle',
    availability: 'sold-out',
    inclusions: [
      {
        label: '22 AWG discrete .187" QD signal leads (strip 2–3 mm into Brook screw terminals)',
        qty: 16,
        unit: 'lead',
        status: 'default-included',
      },
      {
        label: '30-connection 22 AWG .187" QD ground daisy chain',
        qty: 1,
        unit: 'chain',
        status: 'default-included',
      },
      {
        label: '22 AWG discrete .110" QD option button leads (24 mm aux)',
        qty: 3,
        unit: 'lead',
        status: 'default-included',
      },
      {
        label: '3-connection 22 AWG .110" QD option ground daisy chain',
        qty: 1,
        unit: 'chain',
        status: 'default-included',
      },
      {
        label: '4-pin L3/R3/Touchpad harness (3 signal + 1 ground, .110" QD)',
        qty: 1,
        unit: 'harness',
        status: 'default-included',
      },
      {
        label: 'Screw-terminal encoder PCB (e.g., Brook Gen-5 full-size)',
        qty: 1,
        unit: 'board',
        status: 'sold-separately',
      },
    ],
    referencePrice: {
      currency: 'USD',
      packPrice: 18.95,
      observedOn: '2027-01-01',
      basis: 'catalog-public',
      note: 'Observed bundle reference price while sold out at review; verify live stock and price.',
    },
    notes:
      'Mixed-terminal bundle with individually counted .187" and .110" lead groups; strip 2–3 mm bare wire ends to clamp into Brook screw terminal blocks.',
    unresolved: [
      'Individual wire lead lengths are unstated in the public Focus Attack listing summary.',
    ],
  },
  {
    id: 'fa-ufb20pin-harness-offer',
    sellerId: 'focus-attack',
    sellerName: 'Focus Attack',
    title: '20-Pin Joystick/Button Harness',
    sku: 'FA-UFB20PIN-HARNESS',
    variantId: 'fa-ufb20pin-harness',
    packUnit: 'harness',
    packQty: 1,
    url: 'https://focusattack.com/20-pin-joystick-button-harness/',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'exact-match',
    availability: 'in-stock',
    inclusions: [
      {
        label:
          '20-pin .100" female header harness (5-pin JST PH lever + 8 action / 3 option .110" QD + 2 ground chains)',
        variantId: 'fa-ufb20pin-harness',
        qty: 1,
        unit: 'harness',
        status: 'default-included',
      },
      {
        label: '4-pin L3/R3/Touchpad harness',
        qty: 1,
        unit: 'harness',
        status: 'sold-separately',
      },
      {
        label: '.187" to 5-pin lever conversion harness (needed for .187" levers)',
        qty: 1,
        unit: 'harness',
        status: 'sold-separately',
      },
    ],
    referencePrice: {
      currency: 'USD',
      packPrice: 12.95,
      observedOn: '2027-01-01',
      basis: 'catalog-public',
      note: 'Observed standalone harness price; verify live price on Focus Attack.',
    },
    notes:
      'Pins 19–20 (VCC) on the 20-pin header are unused; 5-pin JST PH plug fits Sanwa JLF natively (flip orientation for Seimitsu LS). Does NOT include the 4-pin L3/R3/Touchpad harness (sold separately).',
  },
  {
    id: 'fa-187-to-5pin-lever-adapter-offer',
    sellerId: 'focus-attack',
    sellerName: 'Focus Attack',
    title: '.187" to 5-Pin Conversion Harness (Lever Only)',
    variantId: 'fa-187-to-5pin-lever-adapter',
    packUnit: 'harness',
    packQty: 1,
    url: 'https://focusattack.com/187-to-5-pin-conversion-harness/',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'exact-match',
    availability: 'unverified',
    inclusions: [
      {
        label: '5-pin JST PH to 4x .187" lever microswitch conversion harness',
        variantId: 'fa-187-to-5pin-lever-adapter',
        qty: 1,
        unit: 'harness',
        status: 'default-included',
      },
      {
        label: '20-pin joystick/button harness supplying the 5-pin lever plug',
        qty: 1,
        unit: 'harness',
        status: 'sold-separately',
      },
    ],
    notes:
      'LEVER adapter ONLY — adapts a 5-pin JST PH joystick connector to four .187" lever microswitches (Crown 303/309, Suzo-Happ/IL levers). Not a pushbutton adapter.',
    unresolved: [
      'Price and live stock availability were not recorded in the offline review snapshot; verify on Focus Attack.',
    ],
  },
  {
    id: 'fa-neutrik-nausb-w-ab',
    sellerId: 'focus-attack',
    sellerName: 'Focus Attack',
    title: 'Neutrik NAUSB-W Reversible USB A/B Feed-Through (USB Cabling Category)',
    variantId: 'neutrik-nausb-w-ab',
    packUnit: 'each',
    packQty: 1,
    url: 'https://focusattack.com/electrical/cabling/by-type/usb/',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'option-dependent',
    availability: 'unverified',
    inclusions: [
      {
        label: 'Neutrik NAUSB-W reversible USB A/B panel feed-through',
        variantId: 'neutrik-nausb-w-ab',
        qty: 1,
        unit: 'each',
        status: 'default-included',
      },
      {
        label: 'Neutrik SCDP rubber cover / sealing gasket',
        qty: 1,
        unit: 'each',
        status: 'sold-separately',
      },
      {
        label: 'Internal and external USB A/B cables',
        qty: 1,
        unit: 'set',
        status: 'sold-separately',
      },
    ],
    notes:
      'Category-level reference for Neutrik NAUSB-W USB A/B feed-through options; confirm exact housing finish (nickel vs black), mounting hardware, and mating cables on the specific product page.',
    unresolved: [
      'Exact finish SKU, live price, and stock availability depend on the selected product inside the USB cabling category.',
    ],
  },
  {
    id: 'fa-sanwa-obsf-30-black',
    sellerId: 'focus-attack',
    sellerName: 'Focus Attack',
    title: 'Sanwa OBSF-30 30mm Snap-In Pushbutton — Black',
    variantId: 'sanwa-obsf-30-110',
    selectedOptions: [{ name: 'Color', value: 'Black' }],
    packUnit: 'each',
    packQty: 1,
    url: 'https://focusattack.com/sanwa-obsf-30mm-pushbuttons-black/',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'exact-match',
    availability: 'unverified',
    inclusions: [
      {
        label: 'Sanwa OBSF-30 snap-in pushbutton with SW-68 .110" microswitch',
        variantId: 'sanwa-obsf-30-110',
        qty: 1,
        unit: 'each',
        status: 'default-included',
      },
    ],
    notes:
      'Variant-specific color listing for Sanwa OBSF-30 with the standard SW-68 .110" quick-disconnect microswitch included.',
    unresolved: [
      'Per-button price and live stock availability were not recorded in the offline review snapshot; verify on Focus Attack.',
    ],
  },
  // One Focus Attack IL PSL-L listing represented as two distinct option-selected offers:
  // bare button body (no default switch) vs fitted with Cherry D44X .187" microswitch.
  {
    id: 'fa-il-psl-l-blue-bare',
    sellerId: 'focus-attack',
    sellerName: 'Focus Attack',
    title: 'IL PSL-L Translucent Concave Long-Stem Pushbutton — Blue (Bare Body)',
    variantId: 'il-psl-l-bare',
    selectedOptions: [
      { name: 'Color', value: 'Translucent Blue' },
      { name: 'Microswitch', value: 'None (Bare Body)' },
    ],
    packUnit: 'each',
    packQty: 1,
    url: 'https://focusattack.com/il-psl-l-translucent-concave-long-stem-pushbutton-blue/',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'exact-match',
    availability: 'unverified',
    inclusions: [
      {
        label: 'IL PSL-L translucent blue long-stem concave button body + nut (no microswitch)',
        variantId: 'il-psl-l-bare',
        qty: 1,
        unit: 'each',
        status: 'default-included',
      },
      {
        label: 'Cherry D44X .187" microswitch (optional paid switch selection on listing)',
        variantId: 'cherry-d44x-187',
        qty: 1,
        unit: 'switch',
        status: 'paid-addon',
      },
      {
        label: 'Quick-disconnect wire leads',
        qty: 1,
        unit: 'set',
        status: 'sold-separately',
      },
    ],
    notes:
      'Focus Attack clearance IL PSL-L listing omits a default microswitch; selecting no switch yields a bare body matching il-psl-l-bare.',
    unresolved: [
      'Current clearance price and live stock availability were not recorded in the offline review snapshot; verify on Focus Attack.',
    ],
  },
  {
    id: 'fa-il-psl-l-blue-d44x-187',
    sellerId: 'focus-attack',
    sellerName: 'Focus Attack',
    title: 'IL PSL-L Translucent Concave Long-Stem Pushbutton — Blue (with Cherry D44X .187")',
    variantId: 'il-psl-l-d44x-187',
    selectedOptions: [
      { name: 'Color', value: 'Translucent Blue' },
      { name: 'Microswitch', value: 'Cherry D44X .187"' },
    ],
    packUnit: 'each',
    packQty: 1,
    url: 'https://focusattack.com/il-psl-l-translucent-concave-long-stem-pushbutton-blue/',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'exact-match',
    availability: 'unverified',
    inclusions: [
      {
        label: 'IL PSL-L translucent blue long-stem concave button body + nut',
        variantId: 'il-psl-l-d44x-187',
        qty: 1,
        unit: 'each',
        status: 'default-included',
      },
      {
        label: 'Cherry D44X .187" microswitch (selected paid switch add-on on listing)',
        variantId: 'cherry-d44x-187',
        qty: 1,
        unit: 'switch',
        status: 'paid-addon',
      },
      {
        label: '.187" quick-disconnect wire leads',
        qty: 1,
        unit: 'set',
        status: 'sold-separately',
      },
    ],
    notes:
      'Same Focus Attack IL PSL-L listing with the Cherry D44X .187" microswitch option selected, matching il-psl-l-d44x-187.',
    unresolved: [
      'Combined button-plus-switch price and live stock availability were not recorded in the offline review snapshot; verify on Focus Attack.',
    ],
  },
  {
    id: 'fa-suzohapp-concave-p1-white',
    sellerId: 'focus-attack',
    sellerName: 'Focus Attack',
    title: 'Suzo-Happ Player 1 Imprint Concave Long-Stem Pushbutton — White (Clearance)',
    variantId: 'suzohapp-ultimate-concave-h-187',
    selectedOptions: [
      { name: 'Imprint', value: 'Player 1' },
      { name: 'Color', value: 'White' },
      { name: 'Microswitch', value: 'None (Bare Body Clearance)' },
    ],
    packUnit: 'each',
    packQty: 1,
    url: 'https://focusattack.com/suzo-happ-player-1-imprint-concave-long-stem-pushbutton-white/',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'option-dependent',
    availability: 'unverified',
    inclusions: [
      {
        label:
          'Suzo-Happ concave long-stem Player 1 white button body + nut (bare body, no microswitch)',
        qty: 1,
        unit: 'each',
        status: 'default-included',
      },
      {
        label: 'Microswitch (.187" or .250", e.g., Cherry D44X)',
        qty: 1,
        unit: 'switch',
        status: 'sold-separately',
      },
    ],
    notes:
      'Clearance listing ships as a bare long-stem concave button body with microswitch sold separately; confirm switch holder orientation (horizontal vs vertical) and required switch tab width before ordering.',
    conflicts: [
      'Clearance listing ships without a microswitch and does not publish the exact Suzo-Happ suffix (horizontal vs vertical holder); do not treat as an exact drop-in match for suzohapp-ultimate-concave-h-187 until paired with a verified microswitch.',
    ],
    unresolved: [
      'Clearance price, live stock, switch-holder orientation (H vs V), and exact Suzo-Happ part suffix were not recorded in the offline review snapshot.',
    ],
  },
  // Retro Arcade Crafts DIY kit, Baolian collection, and FightBox controllers.
  {
    id: 'rac-sanwa-diy-kit-offer',
    sellerId: 'retro-arcade-crafts',
    sellerName: 'Retro Arcade Crafts',
    title: 'Original Sanwa JLF-TP-8YT Joystick + OBSF-30/24 Buttons + USB Board Arcade DIY Kit',
    variantId: 'rac-sanwa-diy-kit',
    packUnit: 'kit',
    packQty: 1,
    url: 'https://retroarcadecrafts.com/products/original-sanwa-jlf-tp-8yt-joystick-obsf-30-24-buttons-usb-board-arcade-diy-kits',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'kit-bundle',
    availability: 'unverified',
    inclusions: [
      {
        label: 'Sanwa JLF-TP-8YT joystick assembly',
        variantId: 'sanwa-jlf-tp-8yt-5pin',
        qty: 1,
        unit: 'lever',
        status: 'default-included',
      },
      {
        label: 'Sanwa OBSF-30 snap-in action pushbutton set (verify exact count/color on listing)',
        variantId: 'sanwa-obsf-30-110',
        qty: 1,
        unit: 'set',
        status: 'default-included',
      },
      {
        label: 'Sanwa OBSF-24 snap-in option pushbutton set (verify exact count/color on listing)',
        variantId: 'sanwa-obsf-24-110',
        qty: 1,
        unit: 'set',
        status: 'default-included',
      },
      {
        label: 'Bundled USB encoder board and wiring harness set (encoder model unverified)',
        qty: 1,
        unit: 'set',
        status: 'default-included',
      },
      {
        label: 'Controller enclosure / panel deck',
        qty: 1,
        unit: 'each',
        status: 'sold-separately',
      },
    ],
    notes:
      'Complete control-and-encoder DIY kit pairing Sanwa JLF-TP-8YT and OBSF-30/24 controls with a bundled USB encoder board; confirm button quantities, colors, and encoder model on the listing.',
    unresolved: [
      'Exact OBSF-30/OBSF-24 counts, color choices, bundled encoder chipset, live price, and stock availability require verification on Retro Arcade Crafts.',
    ],
  },
  {
    id: 'rac-baolian-buttons-collection',
    sellerId: 'retro-arcade-crafts',
    sellerName: 'Retro Arcade Crafts',
    title: 'Baolian Pushbuttons Collection (Exact Model Verification Required)',
    variantId: 'baolian-locking-iii-30-110',
    packUnit: 'each',
    packQty: 1,
    url: 'https://retroarcadecrafts.com/collections/baolian-buttons',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'option-dependent',
    availability: 'unverified',
    inclusions: [
      {
        label:
          'Baolian pushbutton (exact series, click/no-click switch, diameter, and terminal width depend on selected product)',
        qty: 1,
        unit: 'each',
        status: 'unknown',
      },
    ],
    notes:
      'Collection page spanning multiple Baolian pushbutton models; open an individual product listing and verify exact series, diameter, switch type, and terminal width before matching to baolian-locking-iii-30-110.',
    unresolved: [
      'Collection URL does not isolate a single SKU or variant; verify exact Baolian series, price, and stock manually.',
    ],
  },
  {
    id: 'rac-fightbox-m8-offer',
    sellerId: 'retro-arcade-crafts',
    sellerName: 'Retro Arcade Crafts',
    title: 'FightBox M8 Arcade Game Controller for PC/PS/Xbox/Switch',
    variantId: 'rac-fightbox-m8-controller',
    packUnit: 'each',
    packQty: 1,
    url: 'https://retroarcadecrafts.com/products/fightbox-m8-arcade-game-controller-for-pc-ps-xbox-switch',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'kit-bundle',
    availability: 'unverified',
    inclusions: [
      {
        label: 'FightBox M8 finished arcade controller chassis and assembly',
        variantId: 'rac-fightbox-m8-controller',
        qty: 1,
        unit: 'each',
        status: 'default-included',
      },
      {
        label: 'Baolian arcade pushbuttons (pre-installed; exact Baolian model unverified)',
        qty: 1,
        unit: 'set',
        status: 'default-included',
      },
      {
        label: 'Platform-specific encoder PCB (PC, PS, Xbox, or Switch edition chosen at purchase)',
        qty: 1,
        unit: 'board',
        status: 'unknown',
      },
      {
        label: 'Optional console edition PCB upgrades',
        qty: 1,
        unit: 'set',
        status: 'paid-addon',
      },
    ],
    notes:
      'Finished Baolian-equipped FightBox M8 stick sold across multiple platform editions; verify selected console PCB edition, USB cabling, price, and stock on Retro Arcade Crafts.',
    unresolved: [
      'Exact platform edition PCB, bundled USB cable, live price, and stock status were not recorded in the offline review snapshot.',
    ],
  },
  {
    id: 'rac-fightbox-r8-mk-offer',
    sellerId: 'retro-arcade-crafts',
    sellerName: 'Retro Arcade Crafts',
    title: 'FightBox R8 Mortal Kombat Arcade Fight Stick (Unverified Listing)',
    variantId: 'rac-fightbox-r8-mk-unverified',
    packUnit: 'each',
    packQty: 1,
    url: 'https://retroarcadecrafts.com/products/fightbox-r8-mortal-kombat-arcade-fight-stick',
    reviewedOn: '2027-01-01',
    sourceKind: 'seller-listing',
    matchStatus: 'unavailable',
    availability: 'unverified',
    inclusions: [],
    notes:
      'Automated public review could not verify live options, included controls, price, or stock status on this storefront listing; manual check is required and no options or prices are invented.',
    unresolved: [
      'Storefront listing was unavailable or blocked during automated review on 2027-01-01; verify live options, button layout, encoder board, price, and stock manually.',
    ],
  },
];

export const supplierCatalogReviewGuide: SupplierCatalogReviewGuide = {
  version: 1,
  lastReviewedOn: '2027-01-01',
  cadence: 'Manual quarterly review or whenever a referenced part, board, or listing changes.',
  policy: {
    offlineOnly: true,
    automaticPriceRefresh: false,
    automaticCartCreation: false,
    trackingParametersAllowed: false,
    thirdPartyAssetsCopied: false,
  },
  sellerHosts: ['focusattack.com', 'retroarcadecrafts.com', 'store.brookgaming.com'],
  steps: [
    {
      id: 'reconcile-identities',
      title: 'Reconcile canonical part and variant IDs first',
      summary:
        'Link every curated offer only to verified canonical variant IDs from manufacturer part, board, or bundle modules.',
      checks: [
        'Never merge variants by name, finish, or visual similarity; keep bare bodies, fitted switches, and terminal widths (.110", .187", .250") distinct.',
        'Keep mixed wiring bundles, DIY kits, and finished controllers separate from bare-component variants.',
      ],
    },
    {
      id: 'verify-clean-links',
      title: 'Validate public HTTPS links and host approvals',
      summary:
        'Keep all curated seller links clean, public, tracking-free, and aligned with offline source checks.',
      checks: [
        'Confirm every URL uses https:// with no credentials, custom ports, or tracking parameters (utm_*, ref, aff, fbclid, gclid, etc.).',
        'Register any newly introduced host or reviewed page in scripts/site-health.mts during integration.',
        'Never copy third-party product prose, diagrams, or imagery; write concise original factual summaries.',
      ],
    },
    {
      id: 'audit-inclusions-and-conflicts',
      title: 'Separate inclusions, paid add-ons, sold-separately items, and copy conflicts',
      summary:
        'Record what ships by default independently of optional paid add-ons and required accessories.',
      checks: [
        'Tag each inclusion as default-included, paid-addon, sold-separately, or unknown.',
        'Use distinct selectedOptions offers when one storefront URL yields multiple variants (such as bare body vs Cherry D44X .187"), or mark unselected/collection listings option-dependent.',
        'Preserve seller copy typos or console omissions in conflicts and unstated measurements (such as wire lengths) in unresolved.',
      ],
    },
    {
      id: 'record-dated-reference-prices',
      title: 'Keep observed public reference prices dated and optional',
      summary:
        'Record reference prices strictly as historical catalog-public snapshots without live pricing promises.',
      checks: [
        'Set basis to catalog-public and observedOn to the exact YYYY-MM-DD review date only when a public price was directly verified.',
        'Omit referencePrice (or set packPrice: null) whenever pricing was not observed or a listing could not be fetched; never invent prices or options.',
        'Keep user-custom offers and private-quote prices strictly local to user builds.',
      ],
    },
    {
      id: 'handle-availability-and-retirement',
      title: 'Track sold-out, unavailable, and discontinued listings without breaking saved links',
      summary:
        'Transition availability and match status explicitly instead of deleting historical offer IDs.',
      checks: [
        'Use availability: sold-out when a verified listing is temporarily out of stock.',
        'Use matchStatus: unavailable and availability: unverified when automated or manual inspection cannot confirm live options.',
        'Use matchStatus: discontinued and availability: discontinued for retired listings so existing saved designs remain readable.',
      ],
    },
    {
      id: 'run-offline-validation',
      title: 'Run strict TypeScript, lint, formatting, and offline unit checks',
      summary:
        'Confirm zero broken references, zero duplicate IDs, and zero runtime network requests before committing.',
      checks: [
        'Run npm run format:check, npm run typecheck, npm run lint, and the supplier offer unit test suite.',
        'Confirm offline index lookups and comparisons complete with fetch disabled.',
      ],
    },
  ],
};
