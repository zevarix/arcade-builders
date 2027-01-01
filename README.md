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

**[Website](https://arcade.builders/)** · **[Handbook](https://arcade.builders/docs/)** · **[Studio help](https://arcade.builders/docs/studio/troubleshooting/)** · **[Release history](https://github.com/zevarix/arcade-builders/releases)** · **[Quick start](#quick-start)** · **[Roadmap](#roadmap)** · **[Contribute](CONTRIBUTING.md)**

No accounts. No cloud design storage. No ads in the editor or exported plans.

> **Early development:** The [live studio](https://arcade.builders/) is available over HTTPS. The local quick start remains available for development and offline testing.

## Controller studio

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/studio-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/studio-light.webp">
  <img alt="Arcade Builders 3D desktop studio in Move mode with an 18 by 12 inch fight stick, pink joystick, cyan punch buttons and pink kick buttons using documented Qanba profiles" src="docs/screenshots/studio-dark.webp">
</picture>

*[Open the editor](https://arcade.builders/) with the neon six-button fight stick (shown here with Qanba button references selected). [Dark](docs/screenshots/studio-dark.webp) and [light](docs/screenshots/studio-light.webp) views.*

### From idea to build plan

1. **Open [the studio](https://arcade.builders/).** A fresh browser starts with the neon six-button fight stick. Returning to the same browser restores your local draft. Set the units in the status bar and the dimensions in **Panel**.
2. **Arrange the controls.** Add parts with **Insert**. Click a control to edit its position and colors in **Selected**. Open **Groups** to move several controls together or try a layout preset.
3. **Keep a backup.** **File → Projects** saves local revisions. **File → Save JSON** downloads the design. Choose **Export → Project archive** to include local image artwork.

Follow the [first project walkthrough](https://arcade.builders/docs/start/first-project/) to group the six buttons and print a cardboard mockup. To try the starter while keeping your current draft, open the studio in a private window.

### What you can do today

| Feature | What it gives you |
| --- | --- |
| Measured workspace | Panel-edge rulers, center guides, two-point measurement, grid, snapping, zoom, pan and keyboard nudging. |
| 3D workspace | The editor opens in **3D**. Pick a control to edit it, drag to rotate, use **2D** to move controls on the drawing, or [open the lid on a matching enclosure](handbook/src/content/docs/studio/workspace.md#inspect-in-3d). |
| Enclosure planner | **File → Plan enclosure** previews a measured case or fixed deck around a controller snapshot. The assembly has a separate save and export. |
| Dock planner | **File → Plan dock** compares measured cases, shelf gaps, straight removal paths and service access with the other sticks seated. [Check a two-stick layout](handbook/src/content/docs/cabinet/modular-controls.md). |
| [Cabinet studio](handbook/src/content/docs/cabinet/planning.md) | Choose **File → New cabinet** for an editable upright, bartop, seated and standing layout, four-player widescreen, hideaway, portable case or rotating screen. Start blank or use a worked example. |
| [Player stations](handbook/src/content/docs/cabinet/players.md) | Compare counter height, shared deck layouts, reach and sightlines. Use **Mount** to inspect a measured fixed deck or dock on the pitched ledge. |
| [Moving displays](handbook/src/content/docs/cabinet/motion.md) | Place the screen in **Equipment**, then compare the full lift, hinge, lid or rotation path in **Shell → Motion**. Review clearance for connectors and service. |
| [Artwork Studio](handbook/src/content/docs/studio/artwork.md) | Choose **Artwork** above the drawing. Span one image across the sides and front, keep marquee lettering independent and inspect the result in 3D. Use **Project** to save the complete build. |
| [Controller wiring](handbook/src/content/docs/studio/wiring.md) | Map an encoder, trace returns on a mirrored underside, and bring a numbered printout or CSV to the bench. |
| [Build budget](handbook/src/content/docs/studio/budget.md) | Choose **Budget** for an itemized controller, cabinet or combined estimate. Track parts on hand, prices per pack, print material, shipping and taxes. A missing price or quantity stays visible. |
| Groups and arcade layouts | Temporary multi-selection, named groups, measured presets including Noir-style, console and leverless starters, rotation, mirroring, alignment and distribution. |
| Custom appearance | Panel, button and rim colors, decorative bands, text, shapes, emoji and local image artwork, independent of interface palettes. |
| Documented button references | Apply documented nominal holes and known flanges, compare opening ranges while retaining saved holes, and review thickness and fit limits. |
| Geometry checks | Modeled visible/underside conflicts, measured mounting features and optional planning clearance allowances; no physical qualification. |
| Local editing | A regular controller draft and independent project drafts, session undo/redo, separate named project revisions and recovery snapshots, no account required. |

The layout presets are planning starting points, not input mappings or manufacturer-qualified templates. See the [layout references](docs/LAYOUT-REFERENCES.md) for sources, measurements and limitations.

### Export formats

| Format | Best for |
| --- | --- |
| Controller JSON | Editable design, including local image references. Use a project archive for the image bytes. |
| SVG | Vector layout at physical dimensions, or a hole-center drawing. |
| PNG | Sharing a raster preview, 3,000 pixels on the longest edge. |
| PDF build plan | Scaled US Letter overview with measured positions, quantities and warnings. |
| Actual-size PDF | Calibrated tiled home-printer or large-format single-sheet output, with separate decorative artwork PDF. |
| Project archive (ZIP) | Controller snapshot with verified local artwork assets when present, drawings and a PDF plan. |
| Project ZIP from Artwork, Wiring or Budget | Controller, optional cabinet, editable layers, original images, wiring and budget. Use **Project → Include prices and notes** for a private backup. Project JSON keeps references to originals. |
| Budget CSV and printable HTML | A shopping list or full estimate. The default copy omits private quotes and notes. |
| Artwork print (ZIP) | Scaled proof, full-size panel SVGs, separate guides and verified cut paths, material layout and quantity report. Check scale and finish allowances with your printer. |
| CAD DXF (ZIP) | Through contours, separate blind depths, an operation schedule and a separate local CAD measurement check. |
| Inspection plan | Choose **Preview plan** in either planner. [Print the HTML and keep the matching JSON](handbook/src/content/docs/build/assembly-plans.md) for the same revision. |
| [Workshop Ready](handbook/src/content/docs/cabinet/workshop.md) | In **Shell**, resolve stock and joints, print full-size mockups, trace sheet cuts, label the work and save a separate private progress record. |
| [Cabinet plan and JSON](handbook/src/content/docs/cabinet/plans.md) | Choose **Shell → Export plan** for printable views, finished spans, revision checks and a blank inspection record. Open the HTML and choose **Save editable cabinet JSON** to recover the design. |
| Dock JSON | Receiver and slot measurements with frozen enclosure snapshots. Reopen through **File → Plan dock**. The separate report records the comparisons in inches. |
| Enclosure JSON | Assembly measurements and frozen controller snapshot. Reopen through **File → Plan enclosure**. |

> **Before cutting:** Check your actual hardware, flange and mounting-hole sizes, plate bolt patterns, underside clearances, enclosure strength and print scale. The editor checks modeled visible and explicitly entered underside geometry, not installed three-dimensional fit or strength. Use the separate actual-size PDF for a calibrated paper template; the build plan overview is scaled. SVG and PDF are not machine-ready toolpaths. See [saving and exporting](handbook/src/content/docs/studio/saving-and-exporting.md) for details.

<!-- showcases:start -->

## Example designs

### Two-player Xbox Series X|S style — Diagonal Bands

[![Xbox Series X|S style - two player measured arcade controller](examples/xbox-series-two-player.svg)](https://arcade.builders/#design=v1.H4sIAAAAAAAAA92ZW2-jOBSA_wo680q8-HAx8DajkVYrdaWqHa06WvXBgJN4SyACZ5qo2_--MsGBZCYQdbJSmacmCDfnO75-Pi_wTVS1LAuImQ1KqlxADA9JubXuRSVFbT38e2_VapcLa2ap59Ja53wnKrBhzQuRQ_wCzzJTS4hd34ZMrPVHSm1QS5k-FaKuIXYI822oeCY3zTf0bUjLvKwghg-MBo6fgA2qkiv9gDIa0RRe9S9Uqob47xeQGcSwprNayfQJbHiShX5ivuY80aHALY2tz7ISqZJlwXPrn3JnXtlC7BLm-mjDDuKARIEX2JBJvhJKVBAjQRuWpcanhB5F2AZkw2mAXVzbLqZko1RZnAT1sI8gIhELvDYCFvhhPwJKXBqGEQtcxiIfmc_6AaHjMfQ8J_K8MMRedBiyNA2-i86GJa-yZ16J26qcy1z8oYOT-Yw7SKkOTyyEDvjFBK7EVulu0H9i0BHL4gli4BtVwmufdjdC-3VPSylB5gctLtLjhL8Rdx6kzPOujvt1ALdKRnjvPrXASIIIo-sCnxl9PwvcxHyOOB8jvjHEHqHUwUkQ3wwR8xHgj2YCM8cJG9yQYECvMYHdkAdBcnXcjwO0Y91repc2pKxZvn-aM8nQx-tzDvVqpcZm7pfDzPUoc6-JyzzGWHb9eftlaN6O8d4YXpeErscmwHszyFt3vHyzlbnk1e4UWcyV1ZwCrDQ_nAW85hCy00zBCb3jUxrqVc0NNG1k6B3SMHe5Cd66ZtVCrqSqN7N1PaPeLCsuSMP90DC_IA13crH8QR58Ek4qD3dDefgmxfN4Jv7av7XVI9975_AybaZwA9jSnYNfbGQmxul_b19rNjNnQviG7xx_veTVBfz37Wt6EXQa7qkkwACeS8BKFJtx_j9FsbF-s-4VbzbH_d53di182xEd546IrrAT9On32jkri_MpwFE9xCE9RErw__FDHPZDPPghMuJNXxBxWBDxIIgYEjZ9QcQRQcROEF2H0F9AEHFEELETRJeS4BcQRBwWRDwIIjKC0zdEHDZEPBgihsSftCPiiCNi54gYkWjyjogjjoidI7qUuJN3RBx3RDzniEgb6vd8PrxYEnFcEvGsJKJL3EklYsAS8RJLxL4lokeid05_sSbiRZqIR5qIAfEnxD_siXiRJ-KRJ2JI6IQSMOyJeIkn4o88EaPzy-G780T1XJ6m4NGGRVVu1kcVxT5109LSj1ZilYhKv9gvOrZ1vrYAZgpDplzSFhHa23Vz-WwuZc1lpbmt626relc3vVsM4_OPvZ77PlY8ibUz4NY5WxczjmJO7u15tj3nmUOQORyYTdNsGt2a2Vs_ejPJjKlHneKmKnzLlRJV0euihBeZ_l8JT590LzQPP2CacG8ONvBioYeLR20o5_NaKF2t9e22me6v7gyRJl6ow27LzpSENiz4uhmGNpRrnkq1a4rOOnfdpEOMaK-dS2jbziHRQDvhzpMs7f-eaaeLBkcN0X19fH39D3aX0qdTHwAA)

**[Open in Arcade Builders](https://arcade.builders/#design=v1.H4sIAAAAAAAAA92ZW2-jOBSA_wo680q8-HAx8DajkVYrdaWqHa06WvXBgJN4SyACZ5qo2_--MsGBZCYQdbJSmacmCDfnO75-Pi_wTVS1LAuImQ1KqlxADA9JubXuRSVFbT38e2_VapcLa2ap59Ja53wnKrBhzQuRQ_wCzzJTS4hd34ZMrPVHSm1QS5k-FaKuIXYI822oeCY3zTf0bUjLvKwghg-MBo6fgA2qkiv9gDIa0RRe9S9Uqob47xeQGcSwprNayfQJbHiShX5ivuY80aHALY2tz7ISqZJlwXPrn3JnXtlC7BLm-mjDDuKARIEX2JBJvhJKVBAjQRuWpcanhB5F2AZkw2mAXVzbLqZko1RZnAT1sI8gIhELvDYCFvhhPwJKXBqGEQtcxiIfmc_6AaHjMfQ8J_K8MMRedBiyNA2-i86GJa-yZ16J26qcy1z8oYOT-Yw7SKkOTyyEDvjFBK7EVulu0H9i0BHL4gli4BtVwmufdjdC-3VPSylB5gctLtLjhL8Rdx6kzPOujvt1ALdKRnjvPrXASIIIo-sCnxl9PwvcxHyOOB8jvjHEHqHUwUkQ3wwR8xHgj2YCM8cJG9yQYECvMYHdkAdBcnXcjwO0Y91repc2pKxZvn-aM8nQx-tzDvVqpcZm7pfDzPUoc6-JyzzGWHb9eftlaN6O8d4YXpeErscmwHszyFt3vHyzlbnk1e4UWcyV1ZwCrDQ_nAW85hCy00zBCb3jUxrqVc0NNG1k6B3SMHe5Cd66ZtVCrqSqN7N1PaPeLCsuSMP90DC_IA13crH8QR58Ek4qD3dDefgmxfN4Jv7av7XVI9975_AybaZwA9jSnYNfbGQmxul_b19rNjNnQviG7xx_veTVBfz37Wt6EXQa7qkkwACeS8BKFJtx_j9FsbF-s-4VbzbH_d53di182xEd546IrrAT9On32jkri_MpwFE9xCE9RErw__FDHPZDPPghMuJNXxBxWBDxIIgYEjZ9QcQRQcROEF2H0F9AEHFEELETRJeS4BcQRBwWRDwIIjKC0zdEHDZEPBgihsSftCPiiCNi54gYkWjyjogjjoidI7qUuJN3RBx3RDzniEgb6vd8PrxYEnFcEvGsJKJL3EklYsAS8RJLxL4lokeid05_sSbiRZqIR5qIAfEnxD_siXiRJ-KRJ2JI6IQSMOyJeIkn4o88EaPzy-G780T1XJ6m4NGGRVVu1kcVxT5109LSj1ZilYhKv9gvOrZ1vrYAZgpDplzSFhHa23Vz-WwuZc1lpbmt626relc3vVsM4_OPvZ77PlY8ibUz4NY5WxczjmJO7u15tj3nmUOQORyYTdNsGt2a2Vs_ejPJjKlHneKmKnzLlRJV0euihBeZ_l8JT590LzQPP2CacG8ONvBioYeLR20o5_NaKF2t9e22me6v7gyRJl6ow27LzpSENiz4uhmGNpRrnkq1a4rOOnfdpEOMaK-dS2jbziHRQDvhzpMs7f-eaaeLBkcN0X19fH39D3aX0qdTHwAA)** · [Editable JSON](examples/xbox-series-two-player.json) · [Layout SVG](examples/xbox-series-two-player.svg)

35 × 11 in · 30 controls · two matched stations with green Diagonal Bands, eight action buttons and six auxiliary buttons per player.

X/Y/RB/LB above A/B/RT/LT, with View, Menu/Start, Guide, Share, LS and RS. References: [HORI Fighting Stick Alpha manual](https://hori.jp/manual/xsx/ab11/).

### Two-player PlayStation 5 style — Ice Blue

[![PlayStation 5 style - two player measured arcade controller](examples/ps5-two-player.svg)](https://arcade.builders/#design=v1.H4sIAAAAAAAAA92aXW-jOBSG_0p05pZY-PBh4LZ7s1JHW7Vzt-qFA07jLQEGnG2iqv99ZRoXkymBjroS6VVbZDfve-xjzuOTZ_hX1I0sC0iYA0qqXEACNzk_3CmuZFksgkWjDrlYLBfqqVxUOT-IGhyoeCFySJ7hSWZqA4kXOJCJSv9KqQNqI9PHQjQNJC5hgQM1z-Su_QsDB9IyL2tI4BujoRuswAFVy61-QBmNaQov-hNq1UDy9zPIDBKo6LJRMn0EBx5loZ-YP3O-0lLghiaLP2QtUq2b54t_yoMZsofEI8wL0IEDJCGJQz90IJN8K5SoIUGCDmxKbZ4S2lN4FOTAqUBL188dr0UnbLVTqixOlN2ZQXtIYhKz0D9qYWEQ2Voo8WgUxSz0GIsDZAGzpaHrM_R9N_b9KEJL5xrXroh_0enAhtfZE6_FTV2uZS7-1AplvuQuUqo1igehVT8b9TJttbfm3pzJ4hES4DtVwottXdWSFw_5mPkf3bC93iAEWRAe_SPtr8Wc_Fv2hiJQ0xHvt_ToGkkYY_y5rgd258ddK7FXOg31jwRazUOO8zHH18axTyh18SIcX59znNZl04yYvjqOadObuW7U2o4IhnS26W18DfqWdTqa21dm0P716D9Awtojf6aejdzBhMaxhMa3hPYp8z7Tsed6WUA_P53xXDqP-b02fj0SeT67AL_XZ_16nV--28tc8vpwalms1aItHhZpbpUQftC6pyQ8ce8GlEb6sPNC7TY27l3Seu5iE_7uUdYIuZWq2S2rZkn9ZVZMCIN3bptPCMOtfNi8E4eAuBcVh9tzcUhrwZUYj8WVGbfXL7Nw5gHon_JH5UMhqJpx-zd3r9ajtn6fs_X-2re6B6vXcpduKp6N2_9xHGmnQUyimYeiV8p2XofCsd1NSYTvO9XV8XM_EO0IHO0NuS8rzY0TUuGvt4GvL8XBw3A-Rc9WFLtB6zgK1ngOrJES_H_IGieQNfbJGhnxvwRa4yS0xlO0xoiwL4LWOILW2KG15xL6BdAaR9AaO7T2KAm_AFrjOFpjD62REfwKbI0T2Br7bI0RCS6drnGErrGja4xJfPF0jSN0jR1de5R4F0_XOE7XOETX6JJ45tXkZLzGcbzGQbxGJMFFBeIMX-M0vsY-X6NP6Mwj8AHAxnHAxg6wMWiTf87eJxM2TiVsfJ-wkRFv5rH4EGLjFMRGG7Exmv2hOBmxcSJi4wlie-7weTifyuc9xL534KEud1WvjW1bbbvpC_1oK7YrUeuBdqfbbi73u62m82j6cVaXym7cmH6Guec399_mAti-ADU3gf2Lse5eyLojubdW9Vc_eOKnu2Cwkb6PuAb3DARZaGAXy6aCNJWVqTjMG9d-4ZiDt38MdUlobch7vVTtVxpuuFKiLqxFXvEi0_9mxdNHvZrtw2_CF3wdgAOvBhKfOlCu141Quk8QOMdpet273Es9Guh9d_zOBCWRAw-8ajeyA2XFU6kOOoEj1AF-m4hZkPGom-gRepzokrg_MexNZPEqXXP7E81E3bzqzWQv9y8v_wFRz0OQDyIAAA)

**[Open in Arcade Builders](https://arcade.builders/#design=v1.H4sIAAAAAAAAA92aXW-jOBSG_0p05pZY-PBh4LZ7s1JHW7Vzt-qFA07jLQEGnG2iqv99ZRoXkymBjroS6VVbZDfve-xjzuOTZ_hX1I0sC0iYA0qqXEACNzk_3CmuZFksgkWjDrlYLBfqqVxUOT-IGhyoeCFySJ7hSWZqA4kXOJCJSv9KqQNqI9PHQjQNJC5hgQM1z-Su_QsDB9IyL2tI4BujoRuswAFVy61-QBmNaQov-hNq1UDy9zPIDBKo6LJRMn0EBx5loZ-YP3O-0lLghiaLP2QtUq2b54t_yoMZsofEI8wL0IEDJCGJQz90IJN8K5SoIUGCDmxKbZ4S2lN4FOTAqUBL188dr0UnbLVTqixOlN2ZQXtIYhKz0D9qYWEQ2Voo8WgUxSz0GIsDZAGzpaHrM_R9N_b9KEJL5xrXroh_0enAhtfZE6_FTV2uZS7-1AplvuQuUqo1igehVT8b9TJttbfm3pzJ4hES4DtVwottXdWSFw_5mPkf3bC93iAEWRAe_SPtr8Wc_Fv2hiJQ0xHvt_ToGkkYY_y5rgd258ddK7FXOg31jwRazUOO8zHH18axTyh18SIcX59znNZl04yYvjqOadObuW7U2o4IhnS26W18DfqWdTqa21dm0P716D9Awtojf6aejdzBhMaxhMa3hPYp8z7Tsed6WUA_P53xXDqP-b02fj0SeT67AL_XZ_16nV--28tc8vpwalms1aItHhZpbpUQftC6pyQ8ce8GlEb6sPNC7TY27l3Seu5iE_7uUdYIuZWq2S2rZkn9ZVZMCIN3bptPCMOtfNi8E4eAuBcVh9tzcUhrwZUYj8WVGbfXL7Nw5gHon_JH5UMhqJpx-zd3r9ajtn6fs_X-2re6B6vXcpduKp6N2_9xHGmnQUyimYeiV8p2XofCsd1NSYTvO9XV8XM_EO0IHO0NuS8rzY0TUuGvt4GvL8XBw3A-Rc9WFLtB6zgK1ngOrJES_H_IGieQNfbJGhnxvwRa4yS0xlO0xoiwL4LWOILW2KG15xL6BdAaR9AaO7T2KAm_AFrjOFpjD62REfwKbI0T2Br7bI0RCS6drnGErrGja4xJfPF0jSN0jR1de5R4F0_XOE7XOETX6JJ45tXkZLzGcbzGQbxGJMFFBeIMX-M0vsY-X6NP6Mwj8AHAxnHAxg6wMWiTf87eJxM2TiVsfJ-wkRFv5rH4EGLjFMRGG7Exmv2hOBmxcSJi4wlie-7weTifyuc9xL534KEud1WvjW1bbbvpC_1oK7YrUeuBdqfbbi73u62m82j6cVaXym7cmH6Guec399_mAti-ADU3gf2Lse5eyLojubdW9Vc_eOKnu2Cwkb6PuAb3DARZaGAXy6aCNJWVqTjMG9d-4ZiDt38MdUlobch7vVTtVxpuuFKiLqxFXvEi0_9mxdNHvZrtw2_CF3wdgAOvBhKfOlCu141Quk8QOMdpet273Es9Guh9d_zOBCWRAw-8ajeyA2XFU6kOOoEj1AF-m4hZkPGom-gRepzokrg_MexNZPEqXXP7E81E3bzqzWQv9y8v_wFRz0OQDyIAAA)** · [Editable JSON](examples/ps5-two-player.json) · [Layout SVG](examples/ps5-two-player.svg)

35 × 11 in · 32 controls · white face buttons with geometric symbols and original blue-and-white diagonal bands.

Square/Triangle/R1/L1 above Cross/Circle/R2/L2, with L3/R3, Create, PS, Options, mute and a digital touchpad-click button (not a touch surface). References: [HORI SPF-013 manual](https://hori.jp/manual/p5/spf-013/) · [PlayStation controller functions](https://www.playstation.com/en-au/support/hardware/ps5-button-functions/).

### Two-player Nintendo Switch 2 style — Neon Split

[![Nintendo Switch 2 style - two player measured arcade controller](examples/switch-2-two-player.svg)](https://arcade.builders/#design=v1.H4sIAAAAAAAAA9WazW7jNhSFX0XgbFpAZsWrf-1mUiAtkBZBZjNNkQUt0TYbWRIkurEnyLsPqJCW7IkoYZoC1iqxINr3HPJekh_5jP5ldcPLAiWhjQQXOUMJ-pMXghVZaX1-4iLdWGA14pAza2GJp9KqcnpgNbJRRQuWo-QZPfFMbFDi-jbKWCX_JcRGYsPTx4I1DUocHPo2qmnGd-0n8G2UlnlZowR9CEng-EtkI1HzrXxAQhKTFL3IX6hFg5K_nxHPUIIqsmgETx-RjR55IZ_ojzldylDQLUmsX3nNUsHLgubWP-VBv7JHiYtD1wcbHVAS4DjwAhtlnG6ZYDVKAIONNqU0gGByEqEKyEbnAXZxHbqYljshyuIsqL9eI4hxHAaeiiAM_KgfAcEuiaI4DNwwjH0I_bAfEDheCJ7nxJ4XRdCLznXcyHO-i85GG1pnT7Rmt3W54jn7XQbH8wV1gBAZHlszGfCzDlywvZDdIP8kSEbMi0eUILoTJXrpq92PqP3yqpYQDKEfKLlATg2_LLlfDHLrEbl3Si7gIIb4feUOjL3_KvfOIDcfkXuj5HqYEAdmIffGIHc5IveTTt3QcaJWbYQhIBecup8MaumI2o86dVulYVu4L1XnR4POr2NJe99lrUdC953lZj55d7n3pqT9Opa19zptXRy5XjgHvaaszZtOL93tec5pfTgvVGwlrHb-t9L8uAogOPJb9QQHZ-odn5BIFjU3kGpjrd7BrebOm-BHS1bD-JaLZreomgXxFlkxoXZ9Nk1NE2y44-vNGz642JuVD3cmH7a82E2w4g_12h4lPnYuXD5P2yRuJWp9Q_pTWoldzcYduDq-uJfTdjAjDzqNQy5syu0EC357fWvfTuQz0q_UDQ6BCZ1v_WJd0y272lChVzXzKoZXBgPW-bgD1zfWTzXb0qqiy5z9fNynzKsUXptmxnU9wYa7t2xwL74kntlgWhBV-ZQJ4TbX8wHxhovhD62KVrByWPwOq6J-DVCq3hYNo3gETHgECIb_h4-AmY_AkY9AiL35AxIwAxI4AhKIcDh_QAJmQAJHQOI6mMwfkIAZkMARkLgEB_MHJGAGJHAEJBBimD8hATMhgSMhgQj7s2YkMMJIoGMkEON49owERhgJdIzEJdidPSOBcUYCg4wkxu6sloIGSALjkAQGIQk4OJ6VEQZKApMoCZxQEgDsX7j-6ZgEJmISOMMk4GEyIxPGOAlM4STQ5yTgt0VwLgYYQQmMghJ4C5RAOLOKOExKYJyUwAApgWhm5dBASmCclMAAKXGdi6-Kk0kJTCEl0CclLgyXw8smJQ82Wtflrjq5U9LX2V5tseSjLdsuWS1f7F87UTc91BUIdTVAHZmro2R1xqqPIPXRnD6y0mc2vTOLE3zfUWyFdDXY1GRPo62HXhd-LwHOJHRoSMEYBSnU5l1tatVmT22C9A5Br5z1ilKvqHoLipOptZtgVLHVFUennB5zD7JD2ltEt1QIVhe9rlzSIpPfvKTpo-yz9uEHcCAA-c20WMth5REblatVw4Q8z_Jt1Uz27nF0Oc4yynxk62tKLcha06odlDYqK5pycZAJGkXS025YUt_1066hK19vGzo4PmkYn7RLo4xkcdfOwZH-QZAx9hoG_svDy8s3WYjCs4YlAAA)

**[Open in Arcade Builders](https://arcade.builders/#design=v1.H4sIAAAAAAAAA9WazW7jNhSFX0XgbFpAZsWrf-1mUiAtkBZBZjNNkQUt0TYbWRIkurEnyLsPqJCW7IkoYZoC1iqxINr3HPJekh_5jP5ldcPLAiWhjQQXOUMJ-pMXghVZaX1-4iLdWGA14pAza2GJp9KqcnpgNbJRRQuWo-QZPfFMbFDi-jbKWCX_JcRGYsPTx4I1DUocHPo2qmnGd-0n8G2UlnlZowR9CEng-EtkI1HzrXxAQhKTFL3IX6hFg5K_nxHPUIIqsmgETx-RjR55IZ_ojzldylDQLUmsX3nNUsHLgubWP-VBv7JHiYtD1wcbHVAS4DjwAhtlnG6ZYDVKAIONNqU0gGByEqEKyEbnAXZxHbqYljshyuIsqL9eI4hxHAaeiiAM_KgfAcEuiaI4DNwwjH0I_bAfEDheCJ7nxJ4XRdCLznXcyHO-i85GG1pnT7Rmt3W54jn7XQbH8wV1gBAZHlszGfCzDlywvZDdIP8kSEbMi0eUILoTJXrpq92PqP3yqpYQDKEfKLlATg2_LLlfDHLrEbl3Si7gIIb4feUOjL3_KvfOIDcfkXuj5HqYEAdmIffGIHc5IveTTt3QcaJWbYQhIBecup8MaumI2o86dVulYVu4L1XnR4POr2NJe99lrUdC953lZj55d7n3pqT9Opa19zptXRy5XjgHvaaszZtOL93tec5pfTgvVGwlrHb-t9L8uAogOPJb9QQHZ-odn5BIFjU3kGpjrd7BrebOm-BHS1bD-JaLZreomgXxFlkxoXZ9Nk1NE2y44-vNGz642JuVD3cmH7a82E2w4g_12h4lPnYuXD5P2yRuJWp9Q_pTWoldzcYduDq-uJfTdjAjDzqNQy5syu0EC357fWvfTuQz0q_UDQ6BCZ1v_WJd0y272lChVzXzKoZXBgPW-bgD1zfWTzXb0qqiy5z9fNynzKsUXptmxnU9wYa7t2xwL74kntlgWhBV-ZQJ4TbX8wHxhovhD62KVrByWPwOq6J-DVCq3hYNo3gETHgECIb_h4-AmY_AkY9AiL35AxIwAxI4AhKIcDh_QAJmQAJHQOI6mMwfkIAZkMARkLgEB_MHJGAGJHAEJBBimD8hATMhgSMhgQj7s2YkMMJIoGMkEON49owERhgJdIzEJdidPSOBcUYCg4wkxu6sloIGSALjkAQGIQk4OJ6VEQZKApMoCZxQEgDsX7j-6ZgEJmISOMMk4GEyIxPGOAlM4STQ5yTgt0VwLgYYQQmMghJ4C5RAOLOKOExKYJyUwAApgWhm5dBASmCclMAAKXGdi6-Kk0kJTCEl0CclLgyXw8smJQ82Wtflrjq5U9LX2V5tseSjLdsuWS1f7F87UTc91BUIdTVAHZmro2R1xqqPIPXRnD6y0mc2vTOLE3zfUWyFdDXY1GRPo62HXhd-LwHOJHRoSMEYBSnU5l1tatVmT22C9A5Br5z1ilKvqHoLipOptZtgVLHVFUennB5zD7JD2ltEt1QIVhe9rlzSIpPfvKTpo-yz9uEHcCAA-c20WMth5REblatVw4Q8z_Jt1Uz27nF0Oc4yynxk62tKLcha06odlDYqK5pycZAJGkXS025YUt_1066hK19vGzo4PmkYn7RLo4xkcdfOwZH-QZAx9hoG_svDy8s3WYjCs4YlAAA)** · [Editable JSON](examples/switch-2-two-player.json) · [Layout SVG](examples/switch-2-two-player.svg)

35 × 11 in · 36 controls · charcoal panel with cyan and coral bands, including C and GL/GR.

Y/X/R/L above B/A/ZR/ZL, with stick clicks, Plus, Minus, Home, Capture, C (GameChat) and optional remappable GL/GR buttons. References: [HORI NSW-149 arcade manual](https://hori.jp/image/2023/02/jpnsw-149_manual_230214.pdf) · [Nintendo Switch 2 Pro Controller diagram](https://en-americas-support.nintendo.com/app/answers/detail/a_id/68527).

[Browse all examples](https://arcade.builders/examples/) · The artwork is editable procedural geometry. These are independent digital arcade concepts, not certified console hardware, dual-analog controllers, wiring instructions or qualified drilling templates. Verify actual hardware and electronics separately.

<!-- showcases:end -->

## Arcade-building handbook

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/handbook-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/handbook.webp">
  <img alt="Arcade Builders Handbook with navigation for the studio, controllers and cabinets, and a table linking tasks to guides" src="docs/screenshots/handbook.webp">
</picture>

*[Browse the handbook](https://arcade.builders/docs/) in Arcade Midnight by Zevarix Themes. [Dark](docs/screenshots/handbook-dark.webp) and [light](docs/screenshots/handbook.webp) views.*

The searchable Astro Starlight handbook connects the software to the workshop. Learn to plan a controller, choose components, work with panel materials, assemble an enclosure, wire low-voltage controls and check your finished build.

| Start here | Learn |
| --- | --- |
| [Your first project](handbook/src/content/docs/start/first-project.md) | Create a measured controller design. |
| [Groups and presets](handbook/src/content/docs/studio/groups-and-layouts.md) | Organize controls and choose arrangements. |
| [Hardware selection](handbook/src/content/docs/build/hardware.md) | Understand real joystick and button dimensions. |
| [Manufacturer hardware profiles](handbook/src/content/docs/reference/hardware-profiles.md) | Thirty-one button/lever records plus two Ultimarc control-deck research records; physical fit remains untested. |
| [Panel and mounting](handbook/src/content/docs/build/panel-and-mounting.md) | Check fit and mounting requirements. |
| [Cabinet planning](handbook/src/content/docs/cabinet/planning.md) | Shape the sides and pitched ledge, mount a deck and review ventilation, support and transport. |
| [CNC and laser preparation](handbook/src/content/docs/build/cnc-and-laser-preparation.md) | Prepare a measured fabrication handoff, not a machine program. |
| [Design format for agents](handbook/src/content/docs/reference/design-format.md) | Exchange supported editable JSON versions 1–11. |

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

**Keep your work portable.** Save JSON or a complete artwork-inclusive ZIP before clearing browser data or changing devices, browsers or site origins. The editor retains a regular draft, separate controller working copies in Projects and a separate local library of named revisions. Tabs share the working draft, so avoid concurrent editing. Local storage is not an off-device backup.

## Engineering

Arcade Builders uses strict TypeScript and measured SVG geometry without a frontend framework. The browser interaction layer and build tooling use TypeScript, while Astro Starlight supplies the static handbook.

| Source | Responsibility |
| --- | --- |
| [model.mts](model.mts), [exports.mts](exports.mts) and sibling root core modules | Retained public core and entry-point `.mts` modules (8 files compiled 1-to-1 to `/<name>.mjs`): versioned design model, validation, layouts, decals, SVG, PNG and PDF exports. |
| [editor/](editor/) and [app.mts](app.mts) | Typed DOM, canvas, history, storage, dialogs and workspace modules. |
| [styles/](styles/) | Authored editor stylesheets served and assembled at public `/<name>.css` paths. |
| [hardware/](hardware/) | Typed, source-attributed hardware dimensional records, clearances and fabrication review modules. |
| [tests/](tests/) | Auto-discovered [unit/fuzz](tests/unit/) and [Playwright browser](tests/browser/) suites, shared helpers and compile-only [type contracts](tests/type-contract.test.mts). |
| [handbook/](handbook/) | Searchable documentation and hardware research. |
| [scripts/](scripts/) | Static build, discovery, test, audit and asset tooling. |
| [vendor/](vendor/) | Pinned local third-party runtime assets with upstream licenses and credits. |

The compiler produces browser ES modules in an ignored `.build/` directory. The static site is assembled from an explicit asset allowlist. See [repository layout](CONTRIBUTING.md#repository-layout) and [TypeScript architecture](docs/TYPESCRIPT.md#retained-root-files) for where new files belong.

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
| Hardware library | Expand the existing manufacturer catalog, measure mounting footprints and qualify physical fit. |
| Printable plans | Calibrated full-size tiling and larger sheets are implemented; physical print qualification remains. |
| CAD interchange | Precise 2D DXF packages with separate blind depths and tested CAD import; STEP and solid modeling remain planned. |
| Enclosures and docking | Inspect seated, removal and lid clearance in printable plans. Physical prototype checks remain. |
| Cabinet studio | Verify support, player access, display motion and service with measured prototypes. |

The [cabinet design](docs/CABINET-DESIGN.md) describes the editable forms, measurement limits and physical checks. Track accepted work through [issues](https://github.com/zevarix/arcade-builders/issues) and [milestones](https://github.com/zevarix/arcade-builders/milestones).

## Community

You don't need to write code to help. Share your original controller designs, verified hardware measurements, build lessons, documentation corrections or accessibility feedback.

Read the [sharing guide](https://arcade.builders/docs/start/share-your-build/) for preparing a public design copy, build photos and measured hardware evidence.

[Contributing guide](CONTRIBUTING.md) · [Good first issues](https://github.com/zevarix/arcade-builders/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) · [Build showcases](https://github.com/zevarix/arcade-builders/discussions/41) · [Discussions](https://github.com/zevarix/arcade-builders/discussions)

For bugs, use the [issue forms](https://github.com/zevarix/arcade-builders/issues/new/choose). See [support](SUPPORT.md), [accessibility](ACCESSIBILITY.md), [security reporting](SECURITY.md) and the [code of conduct](CODE_OF_CONDUCT.md).

## Credits and license

- [Zevarix Themes](https://github.com/zevarix/themes) supplies the interface palette snapshot. The exact pinned revision and credits are in [vendor/THEMES-CREDITS.md](vendor/THEMES-CREDITS.md); regeneration uses `scripts/import-themes.mts`.
- [Slagcoin](https://www.slagcoin.com/joystick.html) and the contributors credited in the [research register](handbook/src/content/docs/reference/sources.md) informed the original layout and construction guides.
- [PDF-Lib](https://github.com/Hopding/pdf-lib) provides the pinned local PDF library; see its [license](vendor/PDF-LIB-LICENSE.md) and [dependency notices](vendor/PDF-LIB-DEPENDENCY-LICENSES.md).

Arcade Builders is [MIT licensed](LICENSE).

The project is local-first and ad-free in the editor. See the [privacy and funding policy](docs/MONETIZATION.md) for our transparent domain-cost recovery approach, public discovery files and agent-readable design format.
