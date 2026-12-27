// Curated control-deck evidence; deliberately separate from editable geometry
// and the button/lever catalog.
import type { ManufacturerEvidence } from './catalog.mts';

export interface PublishedPair {
  readonly mm: number;
  readonly inches: number;
  readonly approximate: boolean;
}

interface Identity {
  readonly id: string;
  readonly manufacturer: 'Ultimarc';
  readonly model: string;
  readonly source: ManufacturerEvidence;
  readonly supportingSources: readonly string[];
  readonly physicalFit: 'not-tested';
  readonly completeMountPattern: null;
  readonly fullUnderPanelEnvelopeMm: null;
  readonly installedDepthMm: null;
  readonly connectorEnvelopeMm: null;
  readonly unresolved: readonly string[];
}

// One reviewed seller selection. The design stores a size option, never a color or SKU.
interface AccessoryListing {
  readonly sku: string;
  readonly url: string;
}

export interface TrackballProfile extends Identity {
  readonly kind: 'trackball';
  readonly trimListing: AccessoryListing;
  readonly nominalBallDiameterIn: number;
  readonly maxPanelThickness: PublishedPair;
  readonly variants: readonly {
    readonly id: string;
    readonly trim: boolean;
    readonly opening: PublishedPair;
    readonly alternateOpeningMm: number | null;
    readonly alternateOpeningInches: number | null;
    readonly preferredThickness: PublishedPair | null;
  }[];
  readonly mounting: {
    readonly method: 'blind-inserts';
    readonly fastenerCount: number;
    readonly housingHoleDiameterMm: number;
    readonly insertBore: PublishedPair;
    readonly spacingMm: { readonly x: number; readonly y: number };
    readonly listedSpacingIn: number;
    readonly signedPositions: null;
    readonly blindDepthMm: null;
  };
  readonly illustratedHousingHeight: PublishedPair;
  readonly orientation: 'housing-arrow-toward-rear';
}

export interface SpinnerProfile extends Identity {
  readonly kind: 'spinner';
  readonly pulsesPerRevolution: number;
  readonly openingDiameterMm: null;
  readonly panelThicknessMm: null;
  readonly attachments: readonly {
    readonly id: string;
    readonly kind: 'knob' | 'wheel';
    readonly diameterMm: number;
    readonly listing: AccessoryListing;
  }[];
  readonly flyweights: readonly { readonly size: 'small' | 'large'; readonly diameterMm: null }[];
  readonly dimensionalIllustration: { readonly url: string; readonly reviewed: boolean };
}

export type DeckProfile = TrackballProfile | SpinnerProfile;
export interface ControlDeckCatalog {
  readonly version: 1;
  readonly profiles: readonly DeckProfile[];
}

const root = 'https://www.ultimarc.com/';
const trackball = root + 'trackballs-and-spinners/trackballs/u-trak/';
const spinner = root + 'trackballs-and-spinners/spinners/spintrak/';
const accessories = root + 'trackballs-and-spinners/spinner-accessories/';
const top = root + 'images/1/tb_diagram_top.jpg';
const side = root + 'images/1/tb_diag.jpg';
const spinnerDrawing = root + 'images/1/spintrakdiag.gif';
const trimListing = {
  sku: 'CTUB01',
  url: root + 'trackballs-and-spinners/trackball-accessories/optional-trim-bezel-for-u-trak/',
};
const attachments = [
  {
    id: 'medium-sculptured',
    kind: 'knob',
    diameterMm: 38,
    listing: {
      sku: 'CSKSMSIL',
      url: accessories + 'knobs-for-spintrak-medium-sculptured-top/?variation_id=69',
    },
  },
  {
    id: 'large',
    kind: 'knob',
    diameterMm: 42,
    listing: { sku: 'CSKLGBLK', url: accessories + 'knobs-for-spintrak-large/?variation_id=68' },
  },
  {
    id: 'mini-wheel',
    kind: 'wheel',
    diameterMm: 160,
    listing: { sku: 'CSWHL1', url: accessories + 'mini-steering-wheel-for-spintrak/' },
  },
] as const;

const evidence = (url: string, title: string): ManufacturerEvidence => ({
  url,
  title,
  page: null,
  reviewedOn: '2026-12-26',
  revision: null,
});
const unqualified = {
  manufacturer: 'Ultimarc',
  physicalFit: 'not-tested',
  completeMountPattern: null,
  fullUnderPanelEnvelopeMm: null,
  installedDepthMm: null,
  connectorEnvelopeMm: null,
} as const;

// Millimeters and inches are independent published labels, not tolerances
// and not assumed to be exact conversions.
export const controlDeckCatalog = {
  version: 1,
  profiles: [
    {
      ...unqualified,
      id: 'ultimarc-u-trak',
      kind: 'trackball',
      model: 'U-Trak FlushMount Arcade Trackball',
      source: evidence(trackball, 'U-Trak product and installation instructions'),
      supportingSources: [top, side],
      trimListing,
      nominalBallDiameterIn: 3,
      maxPanelThickness: { mm: 19, inches: 0.75, approximate: false },
      variants: [
        {
          id: 'without-trim',
          trim: false,
          opening: { mm: 82, inches: 3.25, approximate: false },
          alternateOpeningMm: null,
          alternateOpeningInches: null,
          preferredThickness: null,
        },
        {
          id: 'with-trim',
          trim: true,
          opening: { mm: 86, inches: 3.375, approximate: true },
          alternateOpeningMm: 90,
          alternateOpeningInches: 3.5,
          preferredThickness: { mm: 17, inches: 0.625, approximate: false },
        },
      ],
      mounting: {
        method: 'blind-inserts',
        fastenerCount: 4,
        housingHoleDiameterMm: 5,
        insertBore: { mm: 6, inches: 0.25, approximate: false },
        spacingMm: { x: 81.32, y: 81.32 },
        listedSpacingIn: 3.2,
        signedPositions: null,
        blindDepthMm: null,
      },
      illustratedHousingHeight: { mm: 53, inches: 2, approximate: false },
      orientation: 'housing-arrow-toward-rear',
      unresolved: [
        'Verify mixed-unit callouts against the actual trim and panel stack.',
        'Housing holes differ from blind insert bores; verify actual depth and screw engagement.',
        'Unsigned spacing and illustrated height are not complete installed geometry.',
        'Actual housing footprint and connector and illumination clearances are unverified.',
      ],
    },
    {
      ...unqualified,
      id: 'ultimarc-spintrak',
      kind: 'spinner',
      model: 'SpinTrak Rotary Control',
      source: evidence(spinner, 'SpinTrak official product specification'),
      supportingSources: [accessories],
      pulsesPerRevolution: 1200,
      openingDiameterMm: null,
      panelThicknessMm: null,
      attachments,
      flyweights: [
        { size: 'small', diameterMm: null },
        { size: 'large', diameterMm: null },
      ],
      dimensionalIllustration: { url: spinnerDrawing, reviewed: true },
      unresolved: [
        'The undated drawing labels small and large knobs 34 and 44 without units. The accessory list specifies 38 mm sculptured and 42 mm large. Check the actual knob.',
        'The drawing does not label a panel bore. The MIN. 1 and MAX. 25 callouts lack explicit units and a confirmed mounting stack.',
        'Knob and flyweight are separately selected accessories.',
        'Panel thickness, shaft, body, moving and connector envelopes remain unknown.',
      ],
    },
  ],
} as const satisfies ControlDeckCatalog;

function positive(n: number): void {
  if (!Number.isFinite(n) || n <= 0) throw Error('Invalid control-deck dimension');
}

function pair(p: PublishedPair): void {
  positive(p.mm);
  positive(p.inches);
}

function uniqueIds(values: readonly { readonly id: string }[]): void {
  const ids = new Set<string>();
  for (const v of values) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v.id) || ids.has(v.id))
      throw Error('Invalid or duplicate control-deck ID');
    ids.add(v.id);
  }
}

// Validation of trusted typed research data, never an external JSON parser.
export function validateControlDeckCatalog(catalog: ControlDeckCatalog): void {
  if (catalog.version !== 1 || !catalog.profiles.length) throw Error('Invalid catalog');
  uniqueIds(catalog.profiles);
  for (const p of catalog.profiles) {
    const sources = p.kind === 'trackball' ? [top, side] : [accessories];
    if (
      p.manufacturer !== 'Ultimarc' ||
      p.source.url !== (p.kind === 'trackball' ? trackball : spinner) ||
      p.supportingSources.length !== sources.length ||
      !sources.every((s) => p.supportingSources.includes(s)) ||
      p.source.page !== null ||
      p.source.revision !== null ||
      !p.source.title ||
      !p.model ||
      !p.unresolved.length ||
      !/^\d{4}-\d{2}-\d{2}$/.test(p.source.reviewedOn)
    )
      throw Error('Invalid control-deck provenance');
    if (
      p.physicalFit !== 'not-tested' ||
      p.completeMountPattern !== null ||
      p.fullUnderPanelEnvelopeMm !== null ||
      p.installedDepthMm !== null ||
      p.connectorEnvelopeMm !== null
    )
      throw Error('Unqualified control-deck geometry');
    if (p.kind === 'trackball') {
      positive(p.nominalBallDiameterIn);
      pair(p.maxPanelThickness);
      pair(p.illustratedHousingHeight);
      uniqueIds(p.variants);
      if (p.trimListing.sku !== trimListing.sku || p.trimListing.url !== trimListing.url)
        throw Error('Invalid trim evidence');
      if (p.variants.length !== 2 || p.variants.filter((v) => v.trim).length !== 1)
        throw Error('Missing trackball mounting alternative');
      for (const v of p.variants) {
        if (v.id !== (v.trim ? 'with-trim' : 'without-trim'))
          throw Error('Mismatched trackball trim option');
        pair(v.opening);
        if (
          v.opening.mm <= p.nominalBallDiameterIn * 25.4 ||
          v.opening.inches <= p.nominalBallDiameterIn
        )
          throw Error('Ball diameter is not panel opening');
        if (v.alternateOpeningMm !== null) {
          positive(v.alternateOpeningMm);
          if (!v.trim || v.alternateOpeningMm < v.opening.mm)
            throw Error('Invalid alternate opening');
        }
        if (v.alternateOpeningInches !== null) {
          positive(v.alternateOpeningInches);
          if (!v.trim || v.alternateOpeningInches < v.opening.inches)
            throw Error('Invalid alternate inch opening');
        }
        if (v.trim && (v.alternateOpeningMm !== 90 || v.alternateOpeningInches !== 3.5))
          throw Error('Preserve both published trim alternatives');
        if (v.preferredThickness !== null) {
          pair(v.preferredThickness);
          if (
            !v.trim ||
            v.preferredThickness.mm > p.maxPanelThickness.mm ||
            v.preferredThickness.inches > p.maxPanelThickness.inches
          )
            throw Error('Invalid preferred thickness');
        }
      }
      const m = p.mounting;
      if (
        m.fastenerCount !== 4 ||
        m.method !== 'blind-inserts' ||
        m.signedPositions !== null ||
        m.blindDepthMm !== null
      )
        throw Error('Unqualified blind mounting geometry');
      positive(m.housingHoleDiameterMm);
      pair(m.insertBore);
      positive(m.spacingMm.x);
      positive(m.spacingMm.y);
      positive(m.listedSpacingIn);
    } else {
      positive(p.pulsesPerRevolution);
      if (
        !Number.isInteger(p.pulsesPerRevolution) ||
        p.openingDiameterMm !== null ||
        p.panelThicknessMm !== null ||
        p.dimensionalIllustration.url !== spinnerDrawing ||
        !p.dimensionalIllustration.reviewed
      )
        throw Error('Spinner illustration review does not establish mounting dimensions');
      uniqueIds(p.attachments);
      if (
        p.attachments.length !== attachments.length ||
        p.flyweights.length !== 2 ||
        !p.flyweights.some((f) => f.size === 'small') ||
        !p.flyweights.some((f) => f.size === 'large') ||
        p.flyweights.some((f) => f.diameterMm !== null)
      )
        throw Error('Invalid spinner accessory evidence');
      for (const a of p.attachments) {
        const expected = attachments.find((v) => v.id === a.id);
        if (
          a.kind !== expected?.kind ||
          a.diameterMm !== expected.diameterMm ||
          a.listing.sku !== expected.listing.sku ||
          a.listing.url !== expected.listing.url
        )
          throw Error('Mismatched spinner accessory listing');
      }
    }
  }
}
