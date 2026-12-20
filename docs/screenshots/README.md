# README screenshots

All four images show [build e9ad64d0](https://github.com/zevarix/arcade-builders/commit/e9ad64d0b087fe29116ead3429ad5d798bb9fa9c), including documented raised button dimensions and the 3D movement controls. The editor status bar identifies that build.

## Capture settings

- Use Playwright Chromium with a fresh browser context for each image, a 1440 × 1000 CSS pixel viewport, device scale factor 1 and the matching light or dark color scheme.
- For the editor, open the homepage with no query string or saved draft. Keep the default Studio Slate palette and the 18 × 12-inch neon fight stick. Set panel thickness to 0.125 in and set the six action button openings to 30.25 mm. Apply Qanba Gravity KS 30 to the three punch buttons and Qanba Gravity LX Clear 30 to the three kick buttons through the hardware reference chooser. Reload the saved example, keep the default 3D view with raised controls, select Button 1 (LP) and enable Move so both interaction modes and the Snap control are visible. Leave the zoom at 100%.
- For the handbook, open the home page under `/docs/` and use the matching Light or Dark reading mode. Both reading modes use the same dark header.
- Wait for fonts and visible images to finish loading. Move the pointer away from controls and scroll to the top. Capture the viewport with animations disabled and the text caret hidden. Encode the unmodified pixels as lossless WebP with Sharp.

## Refresh

Build the editor and handbook for the custom domain, then assemble the site into a fresh directory with `GITHUB_SHA` set to the full source revision. Serve the assembled files on loopback. Use only the built-in example with the planned dimensions and references above and check each image for clipping, missing assets or private data before replacing it. Update the source revision above.

The screenshots live in the repository for the README. The production site excludes them.
