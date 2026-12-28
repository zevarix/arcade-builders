# Arcade Builders Handbook

This is a separate Starlight build within the same repository. The app remains
a static, dependency-light editor; Astro, Starlight and image processors run
only when building the handbook. Nothing here introduces a hosted editor API.

## Local development

Use Node 26 LTS (26.15.0 or newer within major 26), with the exact tested version in the root `.nvmrc`. From repository root:

    npm ci
    npm --prefix handbook ci
    npm --prefix handbook run dev

The dev server hosts the handbook at /arcade-builders/docs/. For a combined
production preview, build the handbook and assemble the app and handbook
with scripts/assemble-site.mts into a new empty destination. The root app-only
dev server does not build the docs.

    npm run build:editor
    npm --prefix handbook run build
    npm run test:handbook

Set HANDBOOK_BASE=/docs, HANDBOOK_SITE to the intended custom origin and
TEST_SITE_BASE="" for custom-domain builds/tests. The Pages workflow derives
these values from the actual Pages configuration.

From the repository root, `npm run check:upstream` compares current registry metadata with the supported selector path. Follow the [maintenance procedure](../docs/MAINTENANCE.md#recheck-upstream-compatibility) before removing either scoped SVGO override.

## Appearance

The handbook uses the original Arcade Midnight palette from
[Zevarix Themes](https://github.com/zevarix/themes/tree/1c7fe4cf9776ffea99757fffeff287920d422e9c/technology/gaming/arcade).
The midnight navigation header remains dark in both reading modes. The reader
chooses Light or Dark using the existing upstream mode-control stylesheet, with
a sliding selection indicator. On the first visit, the device preference
determines the selected mode. Until an explicit choice, system changes are
reflected; a user's Light/Dark choice is saved in the existing Starlight
preference key and respected on navigation and reload. Legacy Auto preferences
are resolved to the current device preference without a third visible option.

The root theme importer generates vendor/handbook-theme.css from the pinned
upstream palette and copies vendor/mode-control.css byte-for-byte. The local
theme.css adapts these tokens to Starlight; do not hard-code another set of
palette colors there. ThemeProvider.astro contains the minimal early inline
bootstrap to avoid a flash of the wrong theme. The typed theme-mode module
synchronizes the native buttons and handles storage and media preferences.

## Content and evidence

- Write original instructions and original diagrams. Link to third-party
  sources; do not redistribute proprietary charts, photos or artwork.
- Keep physical geometry illustrations in `src/assets/diagrams/` as editable SVG
  sources. Add a descriptive title, description and Markdown alternative text,
  a self-contained high-contrast palette, and explanatory numeric text in the
  page. Validate desktop and narrow layouts in both reading modes and both
  deployment bases. A schematic is not a cut file or physical fit certificate.
- For user-interface documentation, verify the exact implemented behavior.
- For physical guidance, distinguish current model-specific specifications,
  historical references, engineering examples and actual build verification.
- Update the research register as sources are reviewed. Avoid endorsing
  unverified vendors or implying a provisional plan is ready for machining.
- Document safety limits and prefer the relevant manufacturer manual.

The [source register](src/content/docs/reference/sources.md) records remaining research under issue #16. For each new citation, verify the publisher and destination. Follow the [source check procedure](../docs/QUALITY.md) when adding a new host.

The handbook scopes temporary parser and selector overrides to SVGO 4.1.0. [Issue #117](https://github.com/zevarix/arcade-builders/issues/117) tracks upstream support and removal. See the [maintenance guide](../docs/MAINTENANCE.md#temporary-handbook-parser-compatibility-override) for its compatibility checks and removal criterion. Only trusted repository Markdown and SVG assets are compiled;
the deployed site serves static files, without an Astro server or public
SVG processing endpoint. Keep build dependencies locked and review updates.
