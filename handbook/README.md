# Arcade Builders Handbook

This is a separate Starlight build within the same repository. The app remains
a static, dependency-light editor; Astro, Starlight and image processors run
only when building the handbook. Nothing here introduces a hosted editor API.

## Local development

Use Node 22.23.4 or newer. From repository root:

    npm ci
    npm --prefix handbook ci
    npm --prefix handbook run dev

The dev server hosts the handbook at /arcade-builders/docs/. For a combined
production preview, build the handbook and assemble the app and handbook
with scripts/assemble-site.mjs into a new empty destination. The root app-only
dev server does not build the docs.

    npm run build:editor
    npm --prefix handbook run build
    npm run test:handbook

Set HANDBOOK_BASE=/docs, HANDBOOK_SITE to the intended custom origin and
TEST_SITE_BASE="" for custom-domain builds/tests. The Pages workflow derives
these values from the actual Pages configuration.

## Content and evidence

- Write original instructions and original diagrams. Link to third-party
  sources; do not redistribute proprietary charts, photos or artwork.
- For user-interface documentation, verify the exact implemented behavior.
- For physical guidance, distinguish current model-specific specifications,
  historical references, engineering examples and actual build verification.
- Update the research register as sources are reviewed. Avoid endorsing
  unverified vendors or implying a provisional plan is ready for machining.
- Document safety limits and prefer the relevant manufacturer manual.

The source register records remaining research under issue #16.
The current dependency audit's moderate build-chain findings are tracked in
issue #17. Only trusted repository Markdown and SVG assets are compiled;
the deployed site serves static files, without an Astro server or public
SVG processing endpoint. Keep build dependencies locked and review updates.
