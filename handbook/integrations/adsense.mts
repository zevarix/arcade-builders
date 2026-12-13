import type { AstroIntegration } from 'astro';
import { monetization } from '../../config/monetization.mts';

// Ownership verification is deliberately separate from serving ads. On the
// shared origin, an advertising script could access local controller designs.
// No remote ad script is injected by this integration.
export default function adsense(): AstroIntegration {
  return {
    name: 'arcade-builders-adsense-verification',
    hooks: {
      'astro:config:setup': ({ logger }) => {
        if (monetization.adsensePublisherId)
          logger.info(
            'Publisher verification will be emitted by the site assembly step. Ad serving is disabled.',
          );
      },
    },
  };
}
