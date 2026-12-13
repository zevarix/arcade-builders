# Arcade Builders

![Arcade Builders banner](brand/banner-original.png)

[![Validate](https://github.com/zevarix/arcade-builders/actions/workflows/validate.yml/badge.svg?branch=main)](https://github.com/zevarix/arcade-builders/actions/workflows/validate.yml)
[![Cross-browser quality](https://github.com/zevarix/arcade-builders/actions/workflows/quality-matrix.yml/badge.svg?branch=main)](https://github.com/zevarix/arcade-builders/actions/workflows/quality-matrix.yml)
[![OpenSSF Scorecard analysis](https://github.com/zevarix/arcade-builders/actions/workflows/scorecard.yml/badge.svg?branch=main)](https://github.com/zevarix/arcade-builders/actions/workflows/scorecard.yml)
[![License: MIT](https://img.shields.io/github/license/zevarix/arcade-builders)](LICENSE)
[![Language: TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](docs/TYPESCRIPT.md)
[![Discussions](https://img.shields.io/badge/community-discussions-0e8a16?logo=github)](https://github.com/zevarix/arcade-builders/discussions)

[Open the controller studio on GitHub Pages](https://zevarix.github.io/arcade-builders/).

Design your own arcade controller before cutting the wood.

Read the [Arcade Builders Handbook](https://zevarix.github.io/arcade-builders/docs/) for the studio interface, controller construction, wiring, finishes, cabinet planning and our source register.

The intended public home is `arcade.builders`. Use the GitHub Pages address above until DNS and HTTPS are verified.

Arcade Builders is a local-first, static web application for measured top-down controller layouts. It begins with a single-player, six-button fight stick designed to be portable or dockable. The enclosure and controls are independent editable geometry, not an image.

## Community

[Contribute](CONTRIBUTING.md) · [Discussions](https://github.com/zevarix/arcade-builders/discussions) · [Report an issue](https://github.com/zevarix/arcade-builders/issues/new/choose) · [Roadmap](https://github.com/zevarix/arcade-builders/milestones)

See [support](SUPPORT.md), [accessibility](ACCESSIBILITY.md), [security reporting](SECURITY.md), and our [code of conduct](CODE_OF_CONDUCT.md). Share original designs, useful build experiences, and verified measurements.

## Engineering direction

TypeScript is the primary language for first-party application code. The typed geometry and export modules are model.mts and exports.mts; .build/editor contains generated JavaScript and declarations and is not committed. The browser interaction layer, tests, build tools, and handbook configuration also use TypeScript. See [TypeScript architecture](docs/TYPESCRIPT.md).

## Controller studio

- Enter the actual wood-panel width, depth, thickness and corner radius, in inches or millimeters.
- Drag individual controls, use keyboard arrows or enter precise center coordinates. Optional snapping and a one-inch reference grid help with positioning.
- Customize each joystick and button face, rim, wood finish and edge trim.
- Add, duplicate, remove or relabel controls; adjust visible and hole diameters. Select a control and use the small canvas × to remove it, or use Remove in the inspector. Undo restores removed controls.
- Create named groups in the inspector, check or uncheck components to change membership, and drag any member to reposition the whole group without changing its layout. Ungroup keeps all components in place. Groups persist in local saves and JSON. Existing designs without groups still load. Groups too large to fit a resized panel keep their spacing and cannot move on the affected axis.
- Use **Layout** in a selected group to preview and apply straight, curved, generic staggered, Capcom USA Street Fighter, Sega Japanese P1/P2, Hori transition, Taito Vewlix, and Mortal Kombat arrangements. Adjust center spacing in inches or millimeters. The Mortal Kombat preset uses a square of four corner buttons with a central Block position; the optional sixth Run position is below-left. The preset only moves action buttons in that group, preserving their IDs, sizes, colors, and membership. Slots are assigned in the document's existing component order; game-inspired geometry is not a wiring or input-mapping template. Cancel leaves the design unchanged, and Undo restores the previous arrangement. References: [Mortal Kombat controls](https://strategywiki.org/wiki/Mortal_Kombat/Gameplay) and [Slagcoin panel layouts](https://www.slagcoin.com/joystick/layout.html). See [reference dimensions and limitations](docs/LAYOUT-REFERENCES.md).
- Inspect visible overlaps and edge conflicts.
- Undo and redo, save a design as JSON, reopen designs, and export vector SVG layouts with real-world dimensions or PNG previews (3000 pixels on the longest edge). Export a PDF top-panel build plan with a scaled drawing, measurements, numbered hole centers, component counts and layout warnings.
- Choose from all 122 light/dark palettes in the pinned Zevarix Themes snapshot. Workspace appearance never changes a design's physical colors.
- Edits and appearance preferences are automatically saved in the current browser and origin. The editor reports whether the latest edit was saved. Close and reopen the site to resume the latest design; use JSON for portable backups and multiple designs. Clearing site data, private browsing, changing browsers or changing site origins can remove or isolate saved work. Multiple open editor tabs share the same local save; the last committed edit wins. No accounts, telemetry or runtime service are required.

## Run

Use Node.js 22.23.4 or newer.

    npm ci
    npm --prefix handbook ci
    npm start

Open the localhost URL printed by the server. The app is static HTML, CSS and ES modules. The browser editor and core are authored in strict TypeScript and compiled to ordinary browser JavaScript before serving. Use the assembled static output on a static host; do not open the module-based page with file://.

    npm test
    npm run typecheck
    npx playwright install chromium
    npm run test:browser

## Handbook

The Starlight project is in handbook/. It builds separately from the editor and shares the same GitHub Pages deployment. Use Node 22.23.4 or newer and install its pinned lockfile:

    npm --prefix handbook ci
    npm --prefix handbook run dev
    npm --prefix handbook run build

The default handbook base is /arcade-builders/docs. For a custom-domain deployment set HANDBOOK_SITE and HANDBOOK_BASE to the intended origin and /docs. Use npm run test:handbook after building and ensure the studio's dependencies and Playwright Chromium are installed. The production workflow compiles the TypeScript core and assembles the editor and handbook/dist without relocating the editor or its browser storage. For manual assembly run npm run build:editor first. Run npm run typecheck once before linting a fresh checkout; it builds declarations and generates Astro content types.

All guides are original writing. Historical and current evidence is tracked in the handbook research register; reference diagrams are linked, not copied.

## PDF and PNG exports

PDF export uses a locally vendored, pinned PDF-Lib 1.17.1 build, MIT license, and bundled dependency notices. No external service or network fetch outside the site is used. The PDF uses US Letter pages and a scaled overview, not an actual-size template. Non-Latin labels unsupported by its built-in font are indicated with replacement characters; JSON and SVG retain the original labels. PNG is intended for sharing rather than printing at a guaranteed physical scale.

## Design scope

The current controller presets are starting geometry, not qualified hardware templates. Confirm manufacturer-specified hole sizes, joystick mounting-plate holes, underside switch bodies, wiring, structural cleats, panel thickness, clearances and actual print scale before making any cuts. The warnings check visible circular envelopes only, not internal hardware or structural integrity. SVG export is a measured planning drawing, not CNC-ready toolpaths or a certified drilling template. A second matching controller can be made from the same saved design. Cabinet and docking-shelf planning is intentionally future work.

## Themes

Interface design follows the Zevarix Themes web starter: system typography, sidebar navigation, semantic color roles and light/dark appearance. The generated local snapshot is pinned to [172b5412ed1ab8e362e85dbe1b5ce330d06aaef0](https://github.com/zevarix/themes/tree/172b5412ed1ab8e362e85dbe1b5ce330d06aaef0). Original license and palette credits are in vendor/. Refresh intentionally using an exact upstream checkout:

    node scripts/import-themes.mts /path/to/themes <40-character-commit-sha>

See [Zevarix Themes](https://github.com/zevarix/themes) for source palettes and integration guidance.

## Roadmap

Controller studio first. Future milestones can add reusable component profiles with manufacturer dimensions, alternative layouts, full-size print tiling, physical docking arrangements, cabinet side profiles and cut plans. Keep the geometry model independent of the presentation.

MIT licensed.

## Funding, SEO and agents

The combined Pages build publishes a root sitemap, robots.txt, llms.txt, a JSON schema and a validated example project. See [funding and discovery](docs/MONETIZATION.md) for the static sponsor placement, AdSense verification-only setup and the separate gates for serving ads. The editor and handbook have no ad-serving or tracking scripts.

## Quality and release readiness

See [automated quality checks](docs/QUALITY.md), [maintenance and security](docs/MAINTENANCE.md), and [release preparation](docs/RELEASES.md). The project uses GitHub-native security scanning, reviewed dependency updates, and strict TypeScript CI.
