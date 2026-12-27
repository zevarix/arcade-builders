import { record } from './enclosure-input.mjs';

interface Claim {
  title: string;
  url: string;
  limits?: readonly [number, number];
}
interface Question {
  id: string;
  title: string;
  measure: string;
  claims: readonly Claim[];
}
const paradise = 'https://paradisearcadeshop.com/products/paradise-led-button-black-and-green';
const source = 'https://configured-product-images.s3.amazonaws.com/';
const spark = 'https://www.sparkfun.com/arcade-joystick-short-handle.html';
const manual = 'https://cdn.sparkfun.com/datasheets/Components/Switches/ZippyyStick.pdf#page=1';
const h1 = './docs/build/board-mounting/#check-the-header-height';
export const questions: readonly Question[] = [
  {
    id: 'paradise',
    title: 'Paradise · PA-LED-K/G-12V',
    measure:
      'Test-hole diameter. Record the switch supplied, washer, nut and actual retention separately.',
    claims: [
      { title: 'Features · 24–30 mm', url: paradise, limits: [24, 30] },
      { title: 'Dimensions · 24–28 mm', url: paradise, limits: [24, 28] },
    ],
  },
  {
    id: 'zippyy',
    title: 'Zippyy · short handle',
    measure: 'Ball top to lowest point at rest. Note the plate reference and travel extremes.',
    claims: [
      { title: 'COM-09182 · 101 mm overall, endpoints unspecified', url: spark },
      { title: 'ID 6048 · 103.14 mm overall', url: manual, limits: [103.14, 103.14] },
    ],
  },
  {
    id: 'baolian',
    title: 'Baolian · 10123036',
    measure:
      'Flange seat to body end. Record the finish, switch and connected projection independently.',
    claims: [
      {
        title: '10123036 listing · 30 mm series, depth unconfirmed',
        url: 'https://www.bao-lian.com/en/products/button-series/strengthened-locking-short-push-button/',
      },
      {
        title: 'Table through 10123035 · 24.2 mm callout excludes terminals, different codes',
        url: 'https://www.bao-lian.com/wp-content/uploads/2016/05/30加强型卡式按钮-短行程-规格书.pdf#page=2',
      },
    ],
  },
  {
    id: 'obsc',
    title: 'Sanwa · OBSC-24',
    measure: 'Test-hole diameter. Record flats, clip seating and panel thickness.',
    claims: [
      {
        title: 'Shop mounting field · 30 ± 0.1 mm',
        url: 'https://www.sanwa-d.shop/shopdetail/000000000176/',
        limits: [29.9, 30.1],
      },
      {
        title: '2020–21 catalog · 24 mm round option',
        url: 'https://rs2006.co.jp/e/sanwaseimitsu/Sanwa2020OCR.pdf#page=12',
        limits: [24, 24],
      },
    ],
  },
  {
    id: 'pv4',
    title: 'E-Switch · PV4F2B0SS',
    measure: 'Flange seat to the end of the longest bare solder tab. Check the part revision.',
    claims: [
      {
        title: 'Part drawing D · 35 ± 1 mm',
        url: source + '2D/specs/PV4F2B0SS.pdf',
        limits: [34, 36],
      },
      {
        title: 'PV4 series · 36.9 ± 1 mm',
        url: source + 'Datasheets/PV4.pdf#page=2',
        limits: [35.9, 37.9],
      },
    ],
  },
  {
    id: 'pv2',
    title: 'E-Switch · PV2F240SS',
    measure: 'Flange seat to bare solder tab tip. Check the part revision.',
    claims: [
      {
        title: 'Part drawing · 17 ± 0.5 mm',
        url: source + '2D/specs/PV2F240SS.pdf',
        limits: [16.5, 17.5],
      },
      {
        title: 'PV2 series · 17 ± 1 mm',
        url: source + 'Datasheets/PV2.pdf#page=2',
        limits: [16, 18],
      },
    ],
  },
  {
    id: 'mini',
    title: 'RP2040 Mini PT · H1',
    measure:
      'PCB underside to upper pin tip. Record board thickness, seating and installed connector.',
    claims: [
      { title: 'STEP reference · 9.10 mm', url: h1, limits: [9.1, 9.1] },
      { title: 'Flush header on 1.60 mm PCB · 10.20 mm nominal', url: h1, limits: [10.2, 10.2] },
    ],
  },
];
export function question(id: unknown) {
  const item = questions.find((q) => q.id === id);
  if (!item) throw Error('Choose a listed part.');
  return item;
}
function short(v: unknown, optional = false) {
  if (
    typeof v !== 'string' ||
    (!optional && !v.trim()) ||
    v.length > (optional ? 600 : 120) ||
    /\p{Cc}/u.test(v)
  )
    throw Error('Enter a sample ID and instrument. Use a single line per field.');
  return v.trim();
}
export const sampleLimit = 8192;
export function parseSample(json: string) {
  if (new TextEncoder().encode(json).length > sampleLimit)
    throw Error('Use a sample JSON under 8 KiB.');
  const data: unknown = JSON.parse(json);
  const row = record(data, [
    'kind',
    'version',
    'part',
    'sample',
    'instrument',
    'resolution',
    'measured',
    'notes',
  ]);
  if (row['kind'] !== 'arcade-builders-sample' || row['version'] !== 1)
    throw Error('Use a version 1 sample file.');
  const part = question(row['part']).id;
  const sample = short(row['sample']),
    instrument = short(row['instrument']),
    notes = short(row['notes'], true);
  function mm(n: unknown) {
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0.000001 || n > 10000)
      throw Error(
        'Enter a positive reading and instrument resolution in millimetres (up to 10,000).',
      );
    return n;
  }
  const measured = mm(row['measured']),
    resolution = mm(row['resolution']);
  return {
    kind: 'arcade-builders-sample',
    version: 1,
    part,
    sample,
    instrument,
    resolution,
    measured,
    notes,
  };
}
export function compareReading(claim: Claim, value: number) {
  if (!claim.limits) return 'No direct comparison. Confirm code and endpoints.';
  const [low, high] = claim.limits;
  if (value >= low && value <= high)
    return low === high ? 'At the nominal value' : 'Inside the published range';
  const delta = value < low ? low - value : value - high;
  return (
    Number(delta.toPrecision(9)) +
    ' mm ' +
    (value < low ? 'below' : 'above') +
    (low === high ? ' nominal' : ' the range')
  );
}
