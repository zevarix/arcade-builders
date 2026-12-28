import {
  cabinetVersion,
  inspectShell,
  type Cabinet,
  type Field,
  type Shell,
} from './cabinet-model.mjs';
import type { FormKind } from './form-model.mjs';
import { startCabinet } from './form-presets.mjs';
import { studySourcePrefix } from './review-checks.mjs';
import { emptyReview } from './review-model.mjs';

interface RecordSource {
  readonly id: string;
  readonly title: string;
  readonly maker: string;
  readonly year: number | null;
  readonly region: string;
  readonly variant: string;
  readonly form: FormKind;
  readonly family: string;
  readonly revision: string;
  readonly contributor: string;
  readonly format: string;
  readonly terms: string;
  readonly unit: 'in';
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly specification: string;
  readonly manual?: string;
  readonly plan: string | null;
  readonly estimate: number | null;
  readonly stock: string;
  readonly report: string;
  readonly caution: string;
  // Inferred cutout spans through the middle of a candidate DXF contour,
  // in assumed inches. Identification of the panel still needs hardware.
  readonly drawing?: Readonly<{
    width: number;
    height: number;
    caution: string;
    dxf: string;
    pdf: string;
  }>;
  readonly side?: Readonly<{
    dxfDepth: number;
    dxfHeight: number;
    pdfDepth: number;
    pdfHeight: number;
  }>;
}
export async function identifyDrawing(source: RecordSource, file: Blob) {
  if (!source.drawing) throw Error('No drawing to compare.');
  if (!file.size || file.size > 4 * 1024 * 1024)
    throw Error('Choose a nonempty drawing up to 4 MiB.');
  if (!globalThis.crypto?.subtle) throw Error('Open the studio over HTTPS to compare files.');
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const hex = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
  if (hex === source.drawing.dxf) return 'DXF';
  if (hex === source.drawing.pdf) return 'PDF';
  return null;
}

const plans = 'https://www.classicarcadecabinets.com/';
const index = 'https://www.arcade-history.com/';
const archive = 'https://arcarc.xmission.com/PDF_Arcade_';
const historical = {
  maker: 'Atari',
  form: 'upright',
  unit: 'in',
  region: 'Traced cabinet region unknown',
  format: 'DXF, CRV and printable PDF',
  terms: 'Original rights retained. Follow the publisher’s terms for plans and images.',
} as const;
const vector = {
  ...historical,
  year: 1979,
  variant: 'Upright',
  family: 'Atari vector upright · shared plan',
  width: 25.25,
  depth: 32,
  height: 71.87,
  estimate: 94,
  stock: 'Sheet material and thickness unconfirmed.',
  contributor: 'Classic Arcade Cabinets · jbrew measurements',
  drawing: Object.freeze({
    width: 12.24998202,
    height: 10.436937307,
    caution: 'Corner reliefs widen the ends only. Check the door frame version.',
    dxf: '47c6c47faed839cb14cdc6ee3a83eded144813fa49f2514a613146379dd04f11',
    pdf: '514a4ce344512fedb625673c8a02994c4b11658e3b4572d4e8adc2ffc122847a',
  }),
  // Unitless DXF in the publisher's inch convention. The PDF path is scaled
  // by 0.12 points per coordinate, i.e. 600 coordinates per inch.
  side: Object.freeze({
    dxfDepth: 32.002763775,
    dxfHeight: 72.125,
    pdfDepth: 19201 / 600,
    pdfHeight: 43273 / 600,
  }),
  caution:
    'The shared drawing has a front door warning. Check the actual coin door, opening and fasteners on this variant.',
} as const;
const modern = {
  maker: 'Monster Arcades',
  year: null,
  region: 'Market unspecified',
  unit: 'in',
  revision: 'Undated product listing',
  contributor: 'Monster Arcades',
  format: 'Product specifications only',
  plan: null,
  estimate: null,
  terms: 'Vendor listing for reference. No plan or artwork included.',
  stock: 'Vendor lists 3/4 inch laminated birch. Check finished thickness.',
  report: 'No independent build or stock measurements recorded.',
} as const;
const manual = {
  form: 'upright',
  unit: 'in',
  region: 'Cabinet production region unknown',
  format: 'Manufacturer literature · archived PDF',
  plan: null,
  estimate: null,
  terms: 'Rights remain with the publisher. No drawing or artwork included.',
  stock: 'Sheet material and thickness unconfirmed.',
} as const;
const midway = {
  ...manual,
  maker: 'Midway',
  year: null,
  family: 'Midway upright series',
  manual: 'Midway 00238-8012',
  contributor: 'Midway · Pac-Man logic board guide, part I',
  revision: 'Form 00238-8012 · cover and PDF page 2',
  specification: archive + 'Bally_Midway/Pacman_Troubleshooting_Logic_Board_Part_1.pdf#page=2',
  report:
    'The cover identifies three models. The sales sheet lists height first. This comparison uses its inch values.',
} as const;

// Published envelopes and reconstruction notes have different provenance.
// Neither provides coordinates for an editable side profile or drilling.
export const references: readonly RecordSource[] = Object.freeze(
  [
    {
      ...vector,
      id: 'asteroids',
      title: 'Asteroids',
      specification: index + '?id=126&n=asteroids-upright-model&page=detail',
      plan: plans + 'asteroids.html',
      revision: 'Printable update · 2017-04-14',
      report:
        'Classic Arcade Cabinets credits Dave in the UK with a cut. Arcade History describes two coin door versions.',
    },
    {
      ...vector,
      id: 'lunar-lander',
      title: 'Lunar Lander',
      specification: index + '?id=1417&page=detail',
      plan: plans + 'lunar-lander.html',
      revision: 'Printable update · 2017-04-09',
      report:
        'The publisher reports spot checks, with no cut recorded for this entry. The Asteroids build does not verify this variant.',
    },
    {
      ...historical,
      id: 'centipede',
      title: 'Centipede',
      variant: 'Cabaret',
      year: 1981,
      family: 'Atari cabaret · similar to Tempest',
      width: 20.44,
      depth: 30.75,
      height: 60,
      specification: index + 'game/36488/centipede-cabaret-model',
      plan: plans + 'centipede-cabaret.html',
      revision: 'Drawing and key update · 2017-07-20',
      estimate: 92,
      contributor: 'Classic Arcade Cabinets · tracing dated 2015-04-08',
      drawing: Object.freeze({
        width: 7.25,
        height: 19.85,
        caution: 'Shared Tempest file. Distinguish pockets from through cuts.',
        dxf: 'c6ff75f15b7723aeac5edf47d269cbbf1ae3e4762a8999ea73ac98b499657476',
        pdf: '849a412b41b8d6f393a763145951304fd9d45356e7a4dc4e0c71f9b08cc54c18',
      }),
      side: Object.freeze({
        dxfDepth: 30.895813161,
        dxfHeight: 60.010814275,
        pdfDepth: 18531 / 600,
        pdfHeight: 35993 / 600,
      }),
      stock: 'Publisher proposes 3/4 inch stock including plywood for support.',
      report:
        'The publisher reports a cut and reconstructed panel supports. Check the upper rear assembly.',
      caution:
        'Centipede and Tempest link to the same DXF and CRV. Their side PDFs are identical. Verify the actual supports, front and door.',
    },
    {
      ...midway,
      id: 'pac-man-upright',
      title: 'Pac-Man upright',
      variant: 'Standard · model 932',
      width: 26.5,
      depth: 34,
      height: 73,
      caution:
        'The printed inch and metric depths differ. Check the base, projecting controls and door on the full-size cabinet.',
    },
    {
      ...midway,
      id: 'pac-man-mini',
      title: 'Pac-Man Mini',
      variant: 'Mini-Mite · model 934',
      width: 19.5,
      depth: 24,
      height: 58.5,
      caution:
        'Measure the compact cabinet separately. Scaling the standard upright would change the controls and door too.',
    },
    {
      ...manual,
      id: 'space-duel',
      title: 'Space Duel',
      maker: 'Atari',
      year: 1982,
      variant: 'Upright',
      family: 'Atari vector upright',
      width: 25.25,
      depth: 31.5,
      height: 71.75,
      manual: 'Atari TM-181',
      contributor: 'Atari · Space Duel service manual',
      revision: 'TM-181 · second printing · page 1-4',
      specification: archive + 'Atari_Kee/Space_Duel/Space_Duel_TM-181_2nd_Printing.pdf#page=12',
      report:
        'Installation space in inches, read as width by depth. The cocktail table has a separate listing.',
      caution:
        'The required floor space does not locate the front edge of the base. Measure the door and rear access separately.',
    },
    {
      ...manual,
      id: 'nba-jam',
      title: 'NBA Jam',
      maker: 'Midway',
      year: 1993,
      variant: 'Four-player upright',
      family: 'Midway sports cabinet',
      width: 37,
      depth: 42,
      height: 73,
      manual: 'Midway 16-40023-101-B',
      contributor: 'Midway · NBA Jam operations manual',
      revision: '16-40023-101-B · January 1993 · page 1-3',
      specification:
        archive +
        'Manuals_and_Schematics/NBA_Jam_Operations_Manual_%2816-40023-101-b%29_Jan_1993.pdf#page=7',
      report:
        'The setup page lists game dimensions and describes installing the control panel housing.',
      caution:
        'Measure the body separately from the four-player control box. Check the levelers before using the listed height.',
    },
    {
      ...modern,
      id: 'monster-four',
      title: 'Four-player upright',
      family: 'Wide upright',
      variant: '43 or 49 inch display',
      form: 'wide' as const,
      width: 48,
      depth: 41,
      height: 71,
      specification: 'https://www.monsterarcades.com/4-player-monster-upright-arcade',
      caution:
        'The deck can project beyond the body. Measure shell width separately and verify the door on your configuration.',
    },
    {
      ...modern,
      id: 'monster-bartop',
      title: 'Two-player bartop',
      family: 'Countertop',
      variant: '21.5 inch display',
      form: 'bartop' as const,
      width: 22,
      depth: 22,
      height: 24.25,
      specification: 'https://www.monsterarcades.com/2-player-bartop-arcade-system',
      caution:
        'Check the supporting counter, cable exit and rear access. Door dimensions are unknown.',
    },
  ].map((r) => Object.freeze(r)),
);
export function referenceName(r: RecordSource) {
  return [r.maker, r.title, r.year].filter(Boolean).join(' · ');
}
export function sourceNote(r: RecordSource) {
  return (
    studySourcePrefix +
    r.title +
    ' · ' +
    [r.width, r.depth, r.height].join(' × ') +
    ' in outside · ' +
    (r.plan ? 'Arcade History' : (r.manual ?? r.maker)) +
    ' · unverified'
  );
}

export function scaleReading(expected: number, measured: number) {
  if (!Number.isFinite(expected) || !Number.isFinite(measured) || expected <= 0 || measured <= 0)
    return null;
  const ratio = 100 * (measured / expected);
  if (!Number.isFinite(ratio)) return null;
  return { percent: Number(ratio.toFixed(3)), equal: measured === expected };
}

export type Measurements = Partial<Record<Exclude<Field, 'width' | 'height'>, number | null>>;

// Outside depth can include a projecting ledge. Only the builder's own
// measurements locate the bottom edge and the stations of the side profile.
export function referenceShell(width: number, height: number, measured: Measurements = {}): Shell {
  return {
    width,
    height,
    left: measured.left ?? null,
    right: measured.right ?? null,
    base: measured.base ?? null,
    rearY: measured.rearY ?? null,
    rear: measured.rear ?? null,
    run: measured.run ?? null,
    front: measured.front ?? null,
    rakeY: measured.rakeY ?? null,
    rakeZ: measured.rakeZ ?? null,
    crownY: measured.crownY ?? null,
    crownZ: measured.crownZ ?? null,
  };
}
export async function referenceCopy(
  r: RecordSource,
  width: number,
  height: number,
  measured?: Measurements,
): Promise<Cabinet> {
  const draft = await startCabinet(r.form, false);
  const shell = referenceShell(width, height, measured);
  inspectShell(shell);
  const review = { ...emptyReview(), source: sourceNote(r) };
  return {
    ...draft,
    label: r.title + ' · Custom',
    shell,
    review,
    schemaVersion: cabinetVersion({ ...draft, review }),
  };
}
