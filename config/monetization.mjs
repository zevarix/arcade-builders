import config from './monetization.json' with { type: 'json' };

const hasControlCharacters = (value) =>
  Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);

export function validateMonetization(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid monetization config');
  if (Object.keys(value).some((k) => !['adsensePublisherId', 'sponsor'].includes(k)))
    throw Error('Unknown monetization setting');
  const publisherId = value.adsensePublisherId;
  if (
    publisherId !== null &&
    (typeof publisherId !== 'string' ||
      !/^ca-pub-[0-9]{16}$/.test(publisherId) ||
      /^ca-pub-0{16}$/.test(publisherId))
  )
    throw Error('Use the actual 16-digit AdSense publisher ID, or null');
  const sponsor = value.sponsor;
  if (sponsor !== null) {
    if (
      !sponsor ||
      typeof sponsor !== 'object' ||
      Array.isArray(sponsor) ||
      Object.keys(sponsor).some((k) => !['name', 'description', 'url'].includes(k))
    )
      throw Error('Invalid sponsor');
    for (const key of ['name', 'description']) {
      if (
        typeof sponsor[key] !== 'string' ||
        !sponsor[key].trim() ||
        sponsor[key].length > (key === 'name' ? 80 : 200) ||
        hasControlCharacters(sponsor[key])
      )
        throw Error('Invalid sponsor ' + key);
    }
    const url = new URL(sponsor.url);
    if (url.protocol !== 'https:' || url.username || url.password)
      throw Error('Sponsor URL must be HTTPS');
  }
  return { adsensePublisherId: publisherId, sponsor };
}
export const monetization = validateMonetization(config);
