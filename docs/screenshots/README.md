# README screenshots

All four images show the compiled editor and the assembled Starlight handbook from [source build 2b39c333](https://github.com/zevarix/arcade-builders/commit/2b39c3338cf5896cebe7b2d458e9d55297aba877). The build ID in the editor identifies the source used for the captures.

## Capture settings

- Use Playwright Chromium with a fresh browser context for each image, a 1440 × 1000 CSS pixel viewport, device scale factor 1 and the matching light or dark color scheme.
- For the editor, open the homepage with no query string or saved draft. Keep the default Studio Slate palette and the 18 × 12-inch neon fight stick. Enable rulers and center guides, then select Button 1 (LP). Leave the zoom at 100%.
- For the handbook, open the home page under `/docs/` and select Light or Dark in the header. Both reading modes use the same dark header.
- Wait for fonts and visible images to finish loading. Move the pointer away from controls and scroll to the top. Capture the viewport with animations disabled and the text caret hidden. Encode the unmodified pixels as lossless WebP with Sharp.

## Refresh

Build the editor and handbook for the custom domain, then assemble the site into a fresh directory with `GITHUB_SHA` set to the full source revision. Serve the assembled files on loopback. Use only the built-in example and check each image for clipping, missing assets or private data before replacing it. Update the source revision above.

The screenshots live in the repository for the README. The production site excludes them.
