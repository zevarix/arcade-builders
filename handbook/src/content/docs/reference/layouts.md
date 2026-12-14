---
title: "Reference layout geometry"
description: "Source dimensions and limits of preset arrangements."
sidebar:
  order: 1
---

The studio's reference layouts are independent numeric interpretations of dimensioned diagrams from [Slagcoin](https://www.slagcoin.com/joystick/layout.html), not republished images. Defaults are source-derived, and the pitches can be adjusted. The current model stores geometry in inches to a planning precision of approximately 0.0001 inch when applying presets; this is not manufacturing accuracy.

| Layout | Buttons | Horizontal / vertical reference pitch |
| --- | --- | --- |
| [Capcom USA](https://www.slagcoin.com/joystick/layout/american_m.png) | 6 | 38.1 / 34.925 mm |
| [Sega P1](https://www.slagcoin.com/joystick/layout/sega1_m.png) | 6, 8 | 36 / 38.5 mm |
| [Sega P2](https://www.slagcoin.com/joystick/layout/sega2_m.png) | 6, 8 | 36 / 39 mm |
| [Hori transition](https://www.slagcoin.com/joystick/layout/hori36_m.png) | 6, 8 | 36 / 36 mm |
| [Noir-style (direct slant)](https://www.slagcoin.com/joystick/layout/slant36_m.png) | 6, 8 | 36 / 36 mm |
| [Taito Vewlix](https://www.slagcoin.com/joystick/layout/vewlix_m.png) | 6, 7, 8 | 36 / 39 mm |

Pitches for unequal layouts are scaling parameters; not every adjacent button center is separated by that exact value. Six-button subsets use the first three columns of both rows. Vewlix seven uses four upper and three lower positions.

![Illustrative classic five, classic six, two-row six and hybrid seven button Mortal Kombat arrangements](../../../assets/diagrams/mortal-kombat.svg)

## Noir-style and leverless layouts

The [direct-slant diagram](https://www.slagcoin.com/joystick/layout/slant36_m.png) gives four upper centers at (0, 18), (31.25, 0), (66.25, 9), and (101.25, 18) mm after translating the first column and top edge to the local origin. The lower row adds 36 mm to each Y coordinate. The 36 mm reference pitch on each axis is an editable scale parameter. The six-button version uses the first three columns. [Focus Attack's RAP N panel notes](https://focusattack.com/artwork-print-and-cut-for-hori-rap-n/) document six- and eight-button Noir variants; our direct-slant preset is a Noir-style starting point, not a claim of exact Namco/HORI mechanical geometry.

The [Hit Box layout guide](https://www.hitboxarcade.com/blogs/hit-box/hit-box-info-page) describes three adjacent Left/Down/Right buttons and a larger lower Up (Jump) thumb button. [Manufacturer product details](https://www.hitboxarcade.com/pages/ps4-hit-box) document 24 mm and 30 mm controls. Our leverless starting station uses original 16 × 9-inch panel proportions and editable measured centers, not the manufacturer's case or panel dimensions. Small controls use the documented Seimitsu PS-14-DN 24 mm reference and the thumb control uses PS-14-GN 30 mm. Actual fit, mounting thickness, and clearance remain unqualified. Directional roles and the six/eight numbered action buttons occupy independent groups, with two auxiliary controls per station. The compact arrangement uses original curved slots; other supported two-row arrangements use the existing adjustable layout engine. This is a mechanical planning aid, not input wiring or firmware/SOCD implementation.

### Mortal Kombat alternatives

- **Classic X (five or six):** four square corners around a central Block; the six-button version adds Run below-left. The square side is adjustable.
- **Six-button rows:** HP / Block / HK above LP / Run or Block / LK. The [Arcade1Up Collectorcade owner's manual, printed page 3](https://www.mkt-jcpenney.com/prod/mkt/images/user-manual-afdbf372-0ea9-4552-8d07-812779d5ce8d.pdf#page=4) shows lower-middle Block for MK2 and Run for MK3/UMK3.
- **Seven-button hybrid:** two rows of three with both middle positions available for Block, plus an offset Run. See [XL Arcade's six-button panel](https://xlarcade.com/products/mortal-kombat-style-6-button-metal-control-panel), [seven-button panel](https://xlarcade.com/products/mortal-kombat-style-7-button-metal-control-panel) and [seven-button overlay](https://xlarcade.com/products/mortal-kombat-1-cpo-7-button). The separate Start position is auxiliary, not part of this action-button count.

The new row presets use independent adjustable pitches. The hybrid's Run center is placed one horizontal pitch left of the first column and 0.75 vertical pitch below the lower row. These are original editable planning proportions, not measurements inferred from a photograph. None of these Mortal Kombat presets is a qualified OEM cutting template. Roles in the preview do not change the component's name, face legend or input mapping. Straight, curved and staggered are also generic arrangements.

[Use layout presets](../../studio/groups-and-layouts/) to compare these in your own panel. Always verify actual visible and hidden component dimensions before choosing a final layout. For the historical control descriptions, see [Mortal Kombat gameplay](https://strategywiki.org/wiki/Mortal_Kombat/Gameplay).
