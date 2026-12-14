import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import adsense from './integrations/adsense.mts';

const site = new URL(process.env['HANDBOOK_SITE'] ?? 'https://zevarix.github.io');
// Canonical metadata names the intended secure origin even during certificate provisioning.
site.protocol = 'https:';
const base = process.env['HANDBOOK_BASE'] ?? '/arcade-builders/docs';
const editor = new URL(base.replace(/\/docs\/?$/, '/'), site).href;
export default defineConfig({
  site: site.origin,
  base,
  trailingSlash: 'always',
  integrations: [
    starlight({
      title: 'Arcade Builders Handbook',
      favicon: '/favicon.png',
      description: 'Design, build, wire and test your own arcade controllers and cabinets.',
      components: {
        MarkdownContent: './src/components/MarkdownContent.astro',
        Search: './src/components/Search.astro',
        SocialIcons: './src/components/SocialIcons.astro',
        ThemeProvider: './src/components/ThemeProvider.astro',
        ThemeSelect: './src/components/ThemeSelect.astro',
      },
      head: [
        {
          tag: 'meta',
          attrs: {
            property: 'og:image',
            content: new URL('brand/social-preview.jpg', editor).href,
          },
        },
        { tag: 'meta', attrs: { property: 'og:image:width', content: '1280' } },
        { tag: 'meta', attrs: { property: 'og:image:height', content: '640' } },
        {
          tag: 'meta',
          attrs: { property: 'og:image:alt', content: 'Arcade Builders brand artwork' },
        },
      ],
      logo: { src: './src/assets/logo.webp', replacesTitle: false },
      editLink: { baseUrl: 'https://github.com/zevarix/arcade-builders/edit/main/handbook/' },
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/zevarix/arcade-builders' },
      ],
      customCss: [
        '../vendor/handbook-theme.css',
        '../vendor/mode-control.css',
        './src/styles/theme.css',
      ],
      sidebar: [
        { label: 'Open controller studio', link: editor },
        {
          label: 'Start here',
          items: [
            { label: 'Handbook home', slug: 'index' },
            { label: 'Your first project', slug: 'start/first-project' },
            { label: 'Share a design or build', slug: 'start/share-your-build' },
          ],
        },
        { label: 'Using the studio', items: [{ autogenerate: { directory: 'studio' } }] },
        { label: 'Build a controller', items: [{ autogenerate: { directory: 'build' } }] },
        { label: 'Build a cabinet', items: [{ autogenerate: { directory: 'cabinet' } }] },
        { label: 'Reference library', items: [{ autogenerate: { directory: 'reference' } }] },
      ],
    }),
    adsense(),
  ],
});
