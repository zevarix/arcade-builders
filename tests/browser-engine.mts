import { chromium, firefox, webkit } from 'playwright';

const engines = { chromium, firefox, webkit } as const;
const requested = process.env['TEST_BROWSER'] ?? 'chromium';
if (requested !== 'chromium' && requested !== 'firefox' && requested !== 'webkit')
  throw Error('Unsupported TEST_BROWSER: ' + requested);

export const browserEngine = engines[requested];
// Firefox supports touch emulation, but not the isMobile context option.
export const touchContext = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: requested !== 'firefox',
};
