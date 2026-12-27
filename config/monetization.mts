import config from './monetization.json' with { type: 'json' };

export interface Sponsor {
  name: string;
  description: string;
  url: string;
}
export interface Monetization {
  adsensePublisherId: string | null;
  sponsor: Sponsor | null;
}
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const hasControlCharacters = (value: string): boolean =>
  Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);

function sponsorText(value: unknown, key: string, maxLength: number): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > maxLength ||
    hasControlCharacters(value)
  )
    throw Error('Invalid sponsor ' + key);
  return value;
}
export function validateMonetization(value: unknown): Monetization {
  if (!isRecord(value)) throw Error('Invalid monetization config');
  if (Object.keys(value).some((k) => !['adsensePublisherId', 'sponsor'].includes(k)))
    throw Error('Unknown monetization setting');
  const publisherId = value['adsensePublisherId'];
  if (
    publisherId !== null &&
    (typeof publisherId !== 'string' ||
      !/^ca-pub-[0-9]{16}$/.test(publisherId) ||
      /^ca-pub-0{16}$/.test(publisherId))
  )
    throw Error('Use the actual 16-digit AdSense publisher ID, or null');
  const raw = value['sponsor'];
  let sponsor: Sponsor | null = null;
  if (raw !== null) {
    if (!isRecord(raw) || Object.keys(raw).some((k) => !['name', 'description', 'url'].includes(k)))
      throw Error('Invalid sponsor');
    const name = sponsorText(raw['name'], 'name', 80),
      description = sponsorText(raw['description'], 'description', 200);
    // The URL parser silently strips tabs and newlines from the original link.
    if (typeof raw['url'] !== 'string' || hasControlCharacters(raw['url']))
      throw Error('Invalid sponsor URL');
    const url = new URL(raw['url']);
    if (url.protocol !== 'https:' || url.username || url.password)
      throw Error('Sponsor URL must be HTTPS');
    sponsor = { name, description, url: raw['url'] };
  }
  return { adsensePublisherId: publisherId, sponsor };
}
export const monetization = validateMonetization(config);
