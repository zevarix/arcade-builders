import { cabinetVersion, inspectShell, type Cabinet } from './cabinet-model.mjs';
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
  readonly plan: string | null;
  readonly estimate: number | null;
  readonly stock: string;
  readonly report: string;
  readonly caution: string;
  readonly side?: Readonly<{
    dxfDepth: number;
    dxfHeight: number;
    pdfDepth: number;
    pdfHeight: number;
  }>;
}
const plans = 'https://www.classicarcadecabinets.com/';
const index = 'https://www.arcade-history.com/';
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
    (r.plan ? 'Arcade History' : 'Monster Arcades') +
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

export async function referenceCopy(
  r: RecordSource,
  width: number,
  height: number,
): Promise<Cabinet> {
  const draft = await startCabinet(r.form, false);
  const shell = { ...draft.shell, width, height };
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
