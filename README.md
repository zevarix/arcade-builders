# Arcade Builders

![Arcade Builders — design your own arcade hardware](brand/banner-original.png)

**Design first. Drill second.**

A free, open-source arcade controller planner and practical building handbook. Lay out a fight stick in real dimensions, try different button arrangements, and export a measured plan before cutting the wood.

[![Validate](https://github.com/zevarix/arcade-builders/actions/workflows/validate.yml/badge.svg?branch=main)](https://github.com/zevarix/arcade-builders/actions/workflows/validate.yml)
[![Cross-browser quality](https://github.com/zevarix/arcade-builders/actions/workflows/quality-matrix.yml/badge.svg?branch=main)](https://github.com/zevarix/arcade-builders/actions/workflows/quality-matrix.yml)
[![OpenSSF Scorecard analysis](https://github.com/zevarix/arcade-builders/actions/workflows/scorecard.yml/badge.svg?branch=main)](https://github.com/zevarix/arcade-builders/actions/workflows/scorecard.yml)
[![License: MIT](https://img.shields.io/github/license/zevarix/arcade-builders)](LICENSE)
[![Language: TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](docs/TYPESCRIPT.md)
[![Discussions](https://img.shields.io/badge/community-discussions-0e8a16?logo=github)](https://github.com/zevarix/arcade-builders/discussions)

**[Website](https://arcade.builders/)** · **[Handbook](handbook/src/content/docs/index.md)** · **[Quick start](#quick-start)** · **[Roadmap](#roadmap)** · **[Contribute](CONTRIBUTING.md)**

No accounts. No cloud design storage. No ads in the editor or exported plans.

> **Early development:** The site is deployed to GitHub Pages. Custom-domain HTTPS is still being provisioned ([#3](https://github.com/zevarix/arcade-builders/issues/3)); use the local quick start for editing until the certificate is verified.

## Controller studio

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/studio-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/studio-light.webp">
  <img alt="Arcade Builders editor with a measured 18 by 12 inch wood panel, joystick, grouped six action buttons and two auxiliary controls" src="docs/screenshots/studio-dark.webp">
</picture>

*Actual controller studio in the NES palette. [Dark](docs/screenshots/studio-dark.webp) and [light](docs/screenshots/studio-light.webp) views.*

### From idea to build plan

1. **Size your panel.** Set width, depth, thickness and corner radius in inches or millimeters.
2. **Arrange your controls.** Place joysticks and buttons, change physical colors, group controls and try layout presets.
3. **Save and export.** Keep an editable JSON design, inspect hole centers, and export a drawing or PDF measurement schedule.

### What you can do today

| Feature | What it gives you |
| --- | --- |
| Measured workspace | Editable real-world geometry, grid, snapping, keyboard nudging and precise position fields. |
| Groups and arcade layouts | Move controls together; preview straight, curved, staggered, Street Fighter, Sega P1/P2, Hori, Vewlix and Mortal Kombat arrangements. |
| Custom appearance | Choose panel, button and rim colors independently of the interface's 123 light/dark palettes. |
| Documented button references | Preview and apply manufacturer-specified nominal holes and known flanges; keep editable dimensions and review thickness/fit limitations. |
| Geometry checks | Find visible component overlaps and panel-edge conflicts before committing to a layout. |
| Local editing | Automatic local saves, undo/redo, independent JSON backups and no account required. |

The layout presets are planning starting points, not input mappings or manufacturer-qualified templates. See the [layout references](docs/LAYOUT-REFERENCES.md) for sources, measurements and limitations.

### Export formats

| Format | Best for |
| --- | --- |
| JSON | Editable, portable project backups and sharing. |
| SVG | Vector layout at physical dimensions, or a hole-center drawing. |
| PNG | Sharing a raster preview, 3,000 pixels on the longest edge. |
| PDF | A US Letter overview with numbered hole positions, dimensions, quantities and warnings. |

> **Before cutting:** Check your actual hardware, flange and mounting-hole sizes, plate bolt patterns, underside clearances, enclosure strength and print scale. The current editor checks visible circular envelopes, not hidden hardware. The PDF overview is scaled, not a full-size drilling template. See [saving and exporting](handbook/src/content/docs/studio/saving-and-exporting.md) for details.

<!-- showcases:start -->

## Example designs

### Two-player Xbox Series X|S style — Diagonal Bands

[![Two-player Xbox-style arcade controller with green Diagonal Bands](examples/xbox-series-two-player.svg)](https://arcade.builders/#design=v1.H4sIAAAAAAAAA92ZW2-jOBSA_wo680q8-HAx8DajkVYrdaWqHa06WvXBgJN4SyACZ5qo2_--MsGBZCYQdbJSmacmCDfnO75-Pi_wTVS1LAuImQ1KqlxADA9JubXuRSVFbT38e2_VapcLa2ap59Ja53wnKrBhzQuRQ_wCzzJTS4hd34ZMrPVHSm1QS5k-FaKuIXYI822oeCY3zTf0bUjLvKwghg-MBo6fgA2qkiv9gDIa0RRe9S9Uqob47xeQGcSwprNayfQJbHiShX5ivuY80aHALY2tz7ISqZJlwXPrn3JnXtlC7BLm-mjDDuKARIEX2JBJvhJKVBAjQRuWpcanhB5F2AZkw2mAXVzbLqZko1RZnAT1sI8gIhELvDYCFvhhPwJKXBqGEQtcxiIfmc_6AaHjMfQ8J_K8MMRedBiyNA2-i86GJa-yZ16J26qcy1z8oYOT-Yw7SKkOTyyEDvjFBK7EVulu0H9i0BHL4gli4BtVwmufdjdC-3VPSylB5gctLtLjhL8Rdx6kzPOujvt1ALdKRnjvPrXASIIIo-sCnxl9PwvcxHyOOB8jvjHEHqHUwUkQ3wwR8xHgj2YCM8cJG9yQYECvMYHdkAdBcnXcjwO0Y91repc2pKxZvn-aM8nQx-tzDvVqpcZm7pfDzPUoc6-JyzzGWHb9eftlaN6O8d4YXpeErscmwHszyFt3vHyzlbnk1e4UWcyV1ZwCrDQ_nAW85hCy00zBCb3jUxrqVc0NNG1k6B3SMHe5Cd66ZtVCrqSqN7N1PaPeLCsuSMP90DC_IA13crH8QR58Ek4qD3dDefgmxfN4Jv7av7XVI9975_AybaZwA9jSnYNfbGQmxul_b19rNjNnQviG7xx_veTVBfz37Wt6EXQa7qkkwACeS8BKFJtx_j9FsbF-s-4VbzbH_d53di182xEd546IrrAT9On32jkri_MpwFE9xCE9RErw__FDHPZDPPghMuJNXxBxWBDxIIgYEjZ9QcQRQcROEF2H0F9AEHFEELETRJeS4BcQRBwWRDwIIjKC0zdEHDZEPBgihsSftCPiiCNi54gYkWjyjogjjoidI7qUuJN3RBx3RDzniEgb6vd8PrxYEnFcEvGsJKJL3EklYsAS8RJLxL4lokeid05_sSbiRZqIR5qIAfEnxD_siXiRJ-KRJ2JI6IQSMOyJeIkn4o88EaPzy-G780T1XJ6m4NGGRVVu1kcVxT5109LSj1ZilYhKv9gvOrZ1vrYAZgpDplzSFhHa23Vz-WwuZc1lpbmt626relc3vVsM4_OPvZ77PlY8ibUz4NY5WxczjmJO7u15tj3nmUOQORyYTdNsGt2a2Vs_ejPJjKlHneKmKnzLlRJV0euihBeZ_l8JT590LzQPP2CacG8ONvBioYeLR20o5_NaKF2t9e22me6v7gyRJl6ow27LzpSENiz4uhmGNpRrnkq1a4rOOnfdpEOMaK-dS2jbziHRQDvhzpMs7f-eaaeLBkcN0X19fH39D3aX0qdTHwAA)

**[Open this design in Arcade Builders](https://arcade.builders/#design=v1.H4sIAAAAAAAAA92ZW2-jOBSA_wo680q8-HAx8DajkVYrdaWqHa06WvXBgJN4SyACZ5qo2_--MsGBZCYQdbJSmacmCDfnO75-Pi_wTVS1LAuImQ1KqlxADA9JubXuRSVFbT38e2_VapcLa2ap59Ja53wnKrBhzQuRQ_wCzzJTS4hd34ZMrPVHSm1QS5k-FaKuIXYI822oeCY3zTf0bUjLvKwghg-MBo6fgA2qkiv9gDIa0RRe9S9Uqob47xeQGcSwprNayfQJbHiShX5ivuY80aHALY2tz7ISqZJlwXPrn3JnXtlC7BLm-mjDDuKARIEX2JBJvhJKVBAjQRuWpcanhB5F2AZkw2mAXVzbLqZko1RZnAT1sI8gIhELvDYCFvhhPwJKXBqGEQtcxiIfmc_6AaHjMfQ8J_K8MMRedBiyNA2-i86GJa-yZ16J26qcy1z8oYOT-Yw7SKkOTyyEDvjFBK7EVulu0H9i0BHL4gli4BtVwmufdjdC-3VPSylB5gctLtLjhL8Rdx6kzPOujvt1ALdKRnjvPrXASIIIo-sCnxl9PwvcxHyOOB8jvjHEHqHUwUkQ3wwR8xHgj2YCM8cJG9yQYECvMYHdkAdBcnXcjwO0Y91repc2pKxZvn-aM8nQx-tzDvVqpcZm7pfDzPUoc6-JyzzGWHb9eftlaN6O8d4YXpeErscmwHszyFt3vHyzlbnk1e4UWcyV1ZwCrDQ_nAW85hCy00zBCb3jUxrqVc0NNG1k6B3SMHe5Cd66ZtVCrqSqN7N1PaPeLCsuSMP90DC_IA13crH8QR58Ek4qD3dDefgmxfN4Jv7av7XVI9975_AybaZwA9jSnYNfbGQmxul_b19rNjNnQviG7xx_veTVBfz37Wt6EXQa7qkkwACeS8BKFJtx_j9FsbF-s-4VbzbH_d53di182xEd546IrrAT9On32jkri_MpwFE9xCE9RErw__FDHPZDPPghMuJNXxBxWBDxIIgYEjZ9QcQRQcROEF2H0F9AEHFEELETRJeS4BcQRBwWRDwIIjKC0zdEHDZEPBgihsSftCPiiCNi54gYkWjyjogjjoidI7qUuJN3RBx3RDzniEgb6vd8PrxYEnFcEvGsJKJL3EklYsAS8RJLxL4lokeid05_sSbiRZqIR5qIAfEnxD_siXiRJ-KRJ2JI6IQSMOyJeIkn4o88EaPzy-G780T1XJ6m4NGGRVVu1kcVxT5109LSj1ZilYhKv9gvOrZ1vrYAZgpDplzSFhHa23Vz-WwuZc1lpbmt626relc3vVsM4_OPvZ77PlY8ibUz4NY5WxczjmJO7u15tj3nmUOQORyYTdNsGt2a2Vs_ejPJjKlHneKmKnzLlRJV0euihBeZ_l8JT590LzQPP2CacG8ONvBioYeLR20o5_NaKF2t9e22me6v7gyRJl6ow27LzpSENiz4uhmGNpRrnkq1a4rOOnfdpEOMaK-dS2jbziHRQDvhzpMs7f-eaaeLBkcN0X19fH39D3aX0qdTHwAA)** · [Editable JSON](examples/xbox-series-two-player.json) · [Layout SVG](examples/xbox-series-two-player.svg) · [All examples](https://arcade.builders/examples/)

35 × 11-inch panel with two matching stations: each has a directional arcade joystick, X/Y/RB/LB above A/B/RT/LT, and View, Menu/Start, Guide, Share, LS and RS auxiliary controls. The green artwork is an editable procedural pattern, not a raster image. Layout convention informed by the [HORI Fighting Stick Alpha manual](https://hori.jp/manual/xsx/ab11/).

This is an independent digital arcade layout concept, not an Xbox-certified product, a dual-analog gamepad, wiring instructions, or a qualified drilling template. Actual switch/retainer and enclosure clearance, input mapping, electronics and console compatibility must be checked separately.

<!-- showcases:end -->

## Arcade-building handbook

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/handbook-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/handbook.webp">
  <img alt="The Arcade Builders Handbook with searchable navigation, construction guides and measurement-safety notes" src="docs/screenshots/handbook.webp">
</picture>

*Arcade Midnight by Zevarix Themes. The midnight header stays dark in both reading modes.*

The searchable Astro Starlight handbook connects the software to the workshop. Learn to plan a controller, choose components, work with panel materials, assemble an enclosure, wire low-voltage controls and check your finished build.

| Start here | Learn |
| --- | --- |
| [Your first project](handbook/src/content/docs/start/first-project.md) | Create a measured controller design. |
| [Groups and presets](handbook/src/content/docs/studio/groups-and-layouts.md) | Organize controls and choose arrangements. |
| [Hardware selection](handbook/src/content/docs/build/hardware.md) | Understand real joystick and button dimensions. |
| [Manufacturer hardware profiles](handbook/src/content/docs/reference/hardware-profiles.md) | Thirty-one button/lever records plus two Ultimarc control-deck research records; physical fit remains untested. |
| [Panel and mounting](handbook/src/content/docs/build/panel-and-mounting.md) | Check fit and mounting requirements. |
| [Cabinet planning](handbook/src/content/docs/cabinet/planning.md) | Prepare for a future complete cabinet. |
| [Design format for agents](handbook/src/content/docs/reference/design-format.md) | Exchange version-one editable JSON. |

All guides are original writing. Historical and current research is tracked in the [source register](handbook/src/content/docs/reference/sources.md); reference artwork is linked rather than copied.

## Quick start

Requires Git and Node.js **26 LTS (26.15.0 or newer within major 26)**. The exact tested version is in `.nvmrc`.

```sh
git clone https://github.com/zevarix/arcade-builders.git
cd arcade-builders
npm ci
npm --prefix handbook ci
npm start
```

Open the localhost address printed by the server. The editor runs in your browser with no backend or external runtime dependency.

For the handbook development server:

```sh
npm --prefix handbook run dev
```

For a production-equivalent build, testing instructions and both deployment paths, see [handbook development](handbook/README.md) and [contributor setup](CONTRIBUTING.md).

**Keep your work portable.** Save JSON before clearing browser data or changing devices, browsers or site origins. The editor retains one active local design per origin; tabs share the save and the last committed edit wins. It is not a backup service.

## Engineering

Arcade Builders uses strict TypeScript and measured SVG geometry without a frontend framework. The browser interaction layer and build tooling use TypeScript, while Astro Starlight supplies the static handbook.

| Source | Responsibility |
| --- | --- |
| [model.mts](model.mts) | Version-one design model, validation, geometry, groups and layout presets. |
| [editor/](editor/) and [app.mts](app.mts) | Typed DOM, canvas, history, storage and interaction modules. |
| [exports.mts](exports.mts) | Local SVG, PNG and PDF export adapters. |
| [hardware/](hardware/) | Typed, source-attributed hardware dimensional records in millimeters. |
| [handbook/](handbook/) | Searchable documentation and hardware research. |
| [scripts/](scripts/) | Static build, discovery, test and asset tooling. |

The compiler produces browser ES modules in an ignored build directory. The static site is assembled from an explicit asset allowlist.

```sh
npx playwright install chromium
npm run typecheck
npm run lint
npm run format:check
npm run test:all
npm run test:fuzz
npm run test:coverage
```

CI checks Chromium, Firefox and WebKit, accessibility, model/export coverage and asset budgets. Dependabot, CodeQL, dependency review, OpenSSF Scorecard and protected integration support maintenance. Read the [quality policy](docs/QUALITY.md), [TypeScript architecture](docs/TYPESCRIPT.md), [maintenance policy](docs/MAINTENANCE.md) and [release preparation](docs/RELEASES.md) for actual verification and limitations. A green workflow is not a safety certification.

## Roadmap

| Stage | Direction |
| --- | --- |
| **Current — Controller studio** | Measured top-panel design, groups, presets, local storage and exports. |
| **Next — Hardware library** | Initial manufacturer-documented catalog; expand model coverage, establish full mounting footprints and qualify physical fit. |
| Printable plans | Calibrated full-size tiling and multiple controllers. |
| Docking | Portable sticks that fit a repeatable modular shelf. |
| Cabinet studio | Side profiles, display and marquee modules, ventilation and cut planning. |

Future stages are planned, not implemented. Track accepted work through [issues](https://github.com/zevarix/arcade-builders/issues) and [milestones](https://github.com/zevarix/arcade-builders/milestones).

## Community

You don't need to write code to help. Share your original controller designs, verified hardware measurements, build lessons, documentation corrections or accessibility feedback.

[Contributing guide](CONTRIBUTING.md) · [Good first issues](https://github.com/zevarix/arcade-builders/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) · [Build showcases](https://github.com/zevarix/arcade-builders/discussions/41) · [Discussions](https://github.com/zevarix/arcade-builders/discussions)

For bugs, use the [issue forms](https://github.com/zevarix/arcade-builders/issues/new/choose). See [support](SUPPORT.md), [accessibility](ACCESSIBILITY.md), [security reporting](SECURITY.md) and the [code of conduct](CODE_OF_CONDUCT.md).

## Credits and license

- [Zevarix Themes](https://github.com/zevarix/themes) supplies the interface palette snapshot. The exact pinned revision and credits are in [vendor/THEMES-CREDITS.md](vendor/THEMES-CREDITS.md); regeneration uses `scripts/import-themes.mts`.
- [Slagcoin](https://www.slagcoin.com/joystick.html) and the contributors credited in the [research register](handbook/src/content/docs/reference/sources.md) informed the original layout and construction guides.
- [PDF-Lib](https://github.com/Hopding/pdf-lib) provides the pinned local PDF library; see its [license](vendor/PDF-LIB-LICENSE.md) and [dependency notices](vendor/PDF-LIB-DEPENDENCY-LICENSES.md).

Arcade Builders is [MIT licensed](LICENSE).

The project is local-first and ad-free in the editor. See the [privacy and funding policy](docs/MONETIZATION.md) for our transparent domain-cost recovery approach, public discovery files and agent-readable design format.
