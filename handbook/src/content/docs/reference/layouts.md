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

### Six plus outer and thumb

![Two rows of three action buttons at 1.5 inch spacing. The outer center is at 4.5, 0.75 inches and the thumb center at minus 0.5, 3 inches relative to button 1.](../../../assets/diagrams/six-plus-two.svg)

In this example the top row starts at (0, 0) inches. Button 7 sits halfway down the right side. Button 8 sits left of the first column and below the lower row. These example positions illustrate a generic pattern. Choose diameters from your own hardware measurements. The numbers describe placement order only.

### Four-button row

![Four centers with the first 1 inch below the others. The first horizontal gap is 1.125 inches and the next two are 1.5 inches each.](../../../assets/diagrams/four-button-row.svg)

For this example, measure right from the first button and down from the level trio. The centers in inches are (0, 1), (1.125, 0), (2.625, 0) and (4.125, 0). The first gap measures horizontally, even when the first button sits lower. Numbers show order only. The preset leaves legends and wiring assignments alone.

These are example settings for a generic arrangement. Confirm the size and clearance of your own buttons before drilling.

### Rectangular X

![A 3 by 2.5 inch rectangle with Block centered and Run 1.5 inches left and 3.75 inches down from the upper-left button.](../../../assets/diagrams/rectangular-x.svg)

The five-button version omits Run. With six buttons the initial Run offset is half the width to the left and one and a half heights down from the upper-left button. Both offsets can then be edited independently. These are planning proportions. Confirm all dimensions on your hardware before cutting.

## OpenStickCommunity PCB controller layouts

Four OpenStickCommunity PCB-mounted Choc controller families are verified from EasyEDA PCB JSON, Gerber/Excellon drill files, DXF, STL, and STEP exports pinned to `OpenStickCommunity/Hardware` commit `99a8e6f` (reviewed December 21, 2026). All coordinates use a top-view millimetre datum with origin `(0, 0)` at the top-left corner of the PCB outline bounding box, `+X` right and `+Y` down.

| Board layout | PCB size (mm) | Main switches | Aux / system switches | Action-cluster comparison vs `GROUP_LAYOUTS` |
| --- | --- | --- | --- | --- |
| Flatbox Rev 5 RGB v2.0 / Passthrough | 210.00 × 120.00 | 12 (11× Ø24, 1× Ø30) | 6 tact (6×6 mm) | 24 mm-scaled Vewlix (`0.805×`, max Δ `0.356 mm`; RGB and Passthrough match to `0.0000 mm`) |
| Open_Core0 v2.0 | 250.00 × 131.00 | 12 (11× Ø24, 1× Ø30) | 8 tact + 3 slide + 2 SMD | 24 mm-scaled Sega P2 (`0.788×`, max Δ `0.251 mm`) |
| Open_Core0 WASD v2.0 | 250.00 × 131.00 | 13 (4 WASD + 8 action 1U + 1× 2U thumb) | 7 tact + 3 slide + 2 SMD | Bespoke angled 1U cluster (`-20°` WASD, `+20°` action, `0°` 2U thumb; no preset match, min scaled Δ `6.777 mm`) |
| Open_Core0 MIXUP | 250.00 × 131.00 | 13 (4 WASD 1U + 8× Ø24 + 1× Ø30) | 7 tact + 3 slide + 2 SMD | 24 mm-scaled Sega P2 (`0.788×`, max Δ `0.251 mm`; matches Open_Core0 to `0.0000 mm`) |

![Four controller boards at one scale. The lower pair puts Up in the directional cluster.](../../../assets/diagrams/osc-centers.svg)

Compare the switch centers from above. Flatbox Rev 5 and Open_Core0 place Jump below the main rows. WASD and MIXUP move Up into the left cluster and put Option under the thumb. MIXUP keeps the same eight action centers as Open_Core0, while WASD angles the action keys. The symbols show positions only. Check the case drawing for window shapes and hole sizes.

None of these compact Choc boards matches an unscaled 30 mm arcade preset (all raw deltas exceed `20.6 mm`). Because switch footprints are soldered or hot-swapped onto a fixed PCB, the studio records both board ID and revision (`boardReference`) and warns when moving or deleting a referenced control, resizing the panel, or loading an unverified board revision breaks alignment with the published CAD. Non-circular rectangular cluster windows (`Open_Core0 WASD` main controls and `Open_Core0 MIXUP` WASD keys) and case-varying `Flatbox Rev 5` auxiliary bores keep their exact switch centers while omitting circular openings (`hole: null`) from drilling SVG, PDF, and DXF exports.

**Flatbox Rev 5 licensing notice:** Jfedor's upstream Rev 5 PCB (`jfedor2/flatbox@c940638`) is licensed **CC BY-SA 4.0**, whereas the OpenStickCommunity READMEs declare **CC BY 4.0** and bundle third-party case/button assets under MIT (`sgfdevices/Bridget`) or without a license (`pett-j/Flatbox-Remix`). See the [OpenStickCommunity hardware register](../openstick-community/) for full provenance, CAD discrepancies, and physical verification gaps.

## FightBox pattern register

Which preset is a useful starting point? For R8-SF2, try Capcom USA. For R8 or R8-J, start with Rectangular X and check the offsets against your own measurements. For R9 and R10, try the six-button Vewlix group before adding the other devices.

This survey covers 54 [FightBox listings](https://fightboxarcade.com/blogs/panel-templates) through [page six](https://fightboxarcade.com/blogs/panel-templates?page=6), reviewed December 21, 2026. Each model links to its manufacturer's sheet. Use its name plus the terms in its entry to find related drawings. Suffixes identify listings. Hardware revisions and original designers remain unknown unless documented below.

- **Match** means an existing preset reproduces the main pattern at preview resolution. Other devices and panel edges are separate.
- **Variant** means a related arrangement differs in spacing, controls or orientation.
- **New** identifies an arrangement missing from the group presets. It can still be built manually.
- **Lead** means role, origin or correspondence remains unresolved.

### Reading the comparisons

We compared the centers of openings in the published front previews against the [layout model](https://github.com/zevarix/arcade-builders/blob/f3a27e36a96d4a40ca07308406cbf131d55fc014/layout-model.mts). For the numeric checks, preserve aspect ratio, scale the preview to 900 pixels wide, take the midpoint of each opening's bounding box and subtract the upper-left action center unless specified. Right and down are positive. Ignore fasteners and auxiliary rows. Ratios are approximate and describe the image only.

**Before drilling**, confirm independent horizontal and vertical dimensions on a drawing or measured part of the same revision. We could not verify both axes for any sheet. A 1:1 download label, nominal button size or matching ratio cannot establish print scale, bore diameter, clearance or tolerance. No redistribution permission was established. We link to the originals and supply no vendor files.

### Cabinet and console comparisons

- **Variant · [R8](https://fightboxarcade.com/blogs/panel-templates/fightbox-r8-arcade-game-controller-panel-template) and [R8-J](https://fightboxarcade.com/blogs/panel-templates/fightbox-r8-j-mortal-kombat-arcade-fight-stick-game-controller-panel-template)** — Mortal Kombat. The four outer centers span about 159 × 132 and 154 × 129 pixels respectively. In units of each span, the middle sits near (0.5, 0.5) and the sixth near (−0.5, 1.5). Classic X requires a square and puts Run at (−0.8, 1.5). Six-button rows lack the central Block. The hybrid has seven actions. [Midway's MK3 manual](https://www.manualslib.com/manual/4079482/Midway-Mortalkombat-3.html) documents Run, while the Collectorcade reference above assigns the lower middle by game. Neither establishes the wiring or drilling positions of these unlabelled openings. Compare the [Sanwa version](https://fightboxarcade.com/products/fightbox-r8-j-mortal-kombat-arcade-fight-stick-game-controller-japanese-sanwa-joystick-version-for-pc-ps-xbox-switch) separately for mounting.
- **Match · [R8-SF2](https://fightboxarcade.com/blogs/panel-templates/fightbox-r8-sf2-arcade-game-controller-panel-template)** — Street Fighter II. Two level rows of three. A 201-pixel span across two gaps and a 92.5-pixel row step give 1.086 per gap versus 38.1 / 34.925 ≈ 1.091 for Capcom USA. Compare the [World Warrior panel positions](https://manuals.plus/m/3b81104dc6de7f9fa50d4ac24316b87b619f3efba16aabe113a8004e6aa096d4.pdf#page=6) and [Champion Edition kit](https://www.gamesdatabase.org/Media/SYSTEM/Arcade/Manual/formated/Street_Fighter_II--_Champion_Edition_-_1992_-_Capcom.pdf#page=6). Player starts can move. The [Japanese P1 and P2 references](https://www.slagcoin.com/joystick/layout.html) have offset columns. A game title alone cannot identify the regional cabinet.
- **Variant · [R2](https://fightboxarcade.com/blogs/panel-templates/fightbox-r2-arcade-fight-stick-game-controller-panel-template)** — [Neo Geo compatibility](https://fightboxarcade.com/products/fightbox-r2-arcade-fight-stick-game-controller-for-snk-neo-geo-aes-mvs-cd). With the second center as origin and the average trailing pitch as one unit, the row is approximately (−0.71, 0.72), (0, 0), (1, 0), (2, 0). Use Four-button row to adjust the first gap and drop. Straight with four makes two pairs. Compare [Electrocoin MVS upright, panel layout](https://retronik.silicium.org/DOCUMENTS/Arcade/SNK/SNK%20Neo%20Geo%20MVS%20Upright%20Service%20Manual%20%28Electrocoin%29.pdf#page=27) separately from the [AES/CD stick comparison](https://www.digitpress.com/reviews/neogeosticks.htm), a secondary source. Keep cabinet game selection distinct from home Select. Neither verifies the R2 pitch.
- **Variant · [R3](https://fightboxarcade.com/blogs/panel-templates/fightbox-r3-arcade-fight-stick-game-controller-for-sega-mega-drive-1-2-panel-template)** — [Mega Drive 1/2](https://fightboxarcade.com/products/fightbox-r3-arcade-fight-stick-game-controller-for-sega-mega-drive-1-2). Six actions. The left column drops about 0.38 of the trailing gap with vertically aligned pairs. Vewlix offsets the lower row sideways.
- **Lead · [R4](https://fightboxarcade.com/blogs/panel-templates/fightbox-r4-arcade-fight-stick-game-controller-panel-template)** — [PS2/PS3/PC](https://fightboxarcade.com/products/fightbox-r4-arcade-fight-stick-game-controller-for-ps3-ps2-pc). Eight in rising pairs plus two above. Verify the ten button assignments before applying a console legend.

### Designer names and additional directions

- **Variant · [F1-6GAWD](https://fightboxarcade.com/blogs/panel-templates/fightbox-f1-6gawd-all-button-leverless-arcade-game-controller-panel-template) and [M9-6GAWD](https://fightboxarcade.com/blogs/panel-templates/fightbox-m9-6gawd-arcade-game-controller-panel-template)** — [JonyFraze's 4TW roster](https://www.jonyfraze.com/team-4tw) documents all-button, joystick and custom 6GAWD builds. The [F1 version](https://fightboxarcade.com/products/fightbox-f1-6gawd-arcade-game-controller-for-pc-ps-xbox-switch) has four directions and eight actions. The [M9 version](https://fightboxarcade.com/collections/pc-game-controller/products/fightbox-m9-6gawd-arcade-joystick-fightstick-game-controller-for-pc-ps-xbox-switch) uses a lever and eight actions. Use Six + outer and thumb as a starting point for three pairs plus the outer and thumb controls. We could not trace either sheet to a particular 4TW revision or confirm who drew it.
- **Variant · [M8](https://fightboxarcade.com/blogs/panel-templates/fightbox-m8-all-button-leverless-arcade-game-controller-panel-template)** — both CrossUp J and K sheets show a lever, three high positions, eight in two rows and one low. [FightBox M8](https://fightboxarcade.com/collections/m-game-controller/products/fightbox-m8-crossup-arcade-joystick-game-controller-for-pc-ps-switch) specifies four extra directions. [Hit Box's Cross|Up guide](https://www.hitboxarcade.com/blogs/cross-up/ggst-xu-charges) puts Left, Down and Right above and Up below. This supports a functional comparison. Confirm individual assignments on the controller.
- **Variant · [F-CrossUP](https://fightboxarcade.com/blogs/panel-templates/fightbox-f-crossup-all-button-leverless-arcade-game-controller-panel-template)** — [leverless CrossUp](https://fightboxarcade.com/products/fightbox-f-crossup-all-button-leverless-arcade-game-controller-for-pc-ps-xbox-switch) retains eight main positions and adds three configurable upper buttons. The left cluster and lower thumb replace the lever. Do not preassign the extra three as directions.

### Mixed devices and twin sticks

Use the [FightBox specialty catalog](https://fightboxarcade.com/collections/trackball-controllers) to identify devices. These are manufacturer arrangements. Confirm device depth, mounting and hand clearance independently.

- **Variant · [R5](https://fightboxarcade.com/blogs/panel-templates/fightbox-r5-usb-arcade-game-spinner-controller-panel-template) and [R6](https://fightboxarcade.com/blogs/panel-templates/fightbox-r6-usb-arcade-game-trackball-controller-panel-template)** — spinner with two adjacent buttons or trackball with three on an arc. Each includes a reversed sheet. Mirror the grouping only after checking the mount.
- **Match · [R9](https://fightboxarcade.com/blogs/panel-templates/fightbox-r9-all-button-leverless-arcade-game-controller-panel-template) and [R10](https://fightboxarcade.com/blogs/panel-templates/fightbox-r10-arcade-game-controller-panel-template)** — spinner versus trackball. The same six-action cluster has an upper-left drop of 36 pixels and a lower row shifted left 18 and down 101 for a trailing gap of 93. Dividing by 93 gives 0.39, −0.19 and 1.09, close to Vewlix's 14/36, −7/36 and 39/36.
- **Match · [R10-PRO(6)](https://fightboxarcade.com/blogs/panel-templates/fightbox-r10-pro6-buttons-arcade-game-controller-panel-template) and [R10-PRO](https://fightboxarcade.com/blogs/panel-templates/fightbox-r10-pro-arcade-game-controller-panel-template)** — six versus eight with spinner and ball. The first lower center shifts roughly (−15, 86) for an 81-pixel trailing pitch on both. Use the corresponding Vewlix subset and locate the whole group independently.
- **Lead · [R10-Remix](https://fightboxarcade.com/blogs/panel-templates/fightbox-r10-remix-arcade-trackball-spinner-controller-panel-template)** — Remix places the spinner and ball between two three-button arcs. A pair of mirrored arcs does not establish a specific game.
- **Variant · [R10-Twin](https://fightboxarcade.com/blogs/panel-templates/fightbox-r10-twin-arcade-twin-stick-dual-joystick-controller-panel-template) and [R10-Twin-A](https://fightboxarcade.com/blogs/panel-templates/fightbox-r10-twin-arcade-twin-stick-dual-joystick-controller-panel-template-1)** — compare [Robotron 2084](https://www.arcade-museum.com/Videogame/robotron-2084) for twin-stick function. Both have a central square of four, with four versus six upper positions. The American version changes the panel too.
- **Lead · [R10-Dual-FlightStick](https://fightboxarcade.com/blogs/panel-templates/fightbox-r10-dual-flightstick-arcade-fight-stick-retro-game-controller-panel-template)** — dual flight sticks flank two central positions with a separate lower opening. Verify grip travel and functions from the particular build.

### Other families and aliases

For these comparisons, search the linked model with the cluster description. Similar main groups can share a starting point even when the top row, case or direction controls differ.

- **Lead · [AJ8](https://fightboxarcade.com/blogs/panel-templates/fightbox-a-series-all-acrylic-diy-art-panel-arcade-joystick-aj8-panel-template) and [AJ9](https://fightboxarcade.com/blogs/panel-templates/fightbox-a-series-all-acrylic-diy-art-panel-arcade-joystick-aj9-panel-template)** — A-series joystick. The sheets are portrait. Compare the extra cluster on AJ8 against the simpler paired rows on AJ9 after rotating the panel to playing orientation. Side and bottom sheets describe the case.
- **Lead · [A8](https://fightboxarcade.com/blogs/panel-templates/fightbox-a8-all-button-leverless-arcade-game-controller-panel-template) and [A10](https://fightboxarcade.com/blogs/panel-templates/fightbox-a10-all-button-leverless-arcade-game-controller-panel-template)** — A-series all-button. Compare the direction cluster and extra positions on the portrait face sheet separately from the shared case pieces.
- **Lead · [R1-F](https://fightboxarcade.com/blogs/panel-templates/fightbox-r1-f-all-button-leverless-arcade-game-controller-panel-template) and [R1-B](https://fightboxarcade.com/blogs/panel-templates/fightbox-r1-all-button-leverless-arcade-game-controller-panel-template)** — [mixed analog and digital](https://fightboxarcade.com/products/fightbox-r1-f-arcade-game-controller-for-super-smash-bro-game). Compare split arcs and thumb groups around the center. The B article uses R1 in its URL. Confirm the analog axis and modifier assignments.
- **Variant · [K2](https://fightboxarcade.com/blogs/panel-templates/fightbox-2-all-button-leverless-arcade-game-controller-panel-template) and [M9](https://fightboxarcade.com/blogs/panel-templates/fightbox-m9-all-button-leverless-arcade-game-controller-panel-template)** — lever opening with eight actions. K2 has a level trailing trio and a leftward shift below, like Vewlix. M9 lifts the center pairs. Separate from M9-6GAWD.
- **Variant · [M1](https://fightboxarcade.com/blogs/panel-templates/fightbox-m1-all-button-leverless-arcade-game-controller-panel-template), [M3](https://fightboxarcade.com/blogs/panel-templates/fightbox-m3-all-button-leverless-arcade-game-controller-panel-template) and [M7](https://fightboxarcade.com/blogs/panel-templates/fightbox-m7-all-button-leverless-arcade-game-controller-panel-template)** — hybrid lever with a second direction cluster. Compare three across, four in a T and tilted key switches respectively. The thumb position is separate.
- **Variant · [F1](https://fightboxarcade.com/blogs/panel-templates/fightbox-f1-all-button-leverless-arcade-game-controller-panel-template), [B1](https://fightboxarcade.com/blogs/panel-templates/fightbox-b1-all-button-leverless-arcade-game-controller-panel-template) and [B1-MINI](https://fightboxarcade.com/blogs/panel-templates/fightbox-b1-mini-all-button-leverless-arcade-game-controller-panel-template)** — three direction positions, low thumb and eight actions. Compare the separate auxiliary openings and the more tightly packed Mini face before choosing a case.
- **Variant · [F2](https://fightboxarcade.com/blogs/panel-templates/fightbox-f2all-button-leverless-arcade-game-controller-panel-template) and [B2](https://fightboxarcade.com/blogs/panel-templates/fightbox-b2-all-button-leverless-arcade-game-controller-panel-template)** — four round direction positions in a T with curved action rows. [F3](https://fightboxarcade.com/blogs/panel-templates/fightbox-f3-all-button-leverless-arcade-game-controller-panel-template) and [B3](https://fightboxarcade.com/blogs/panel-templates/fightbox-b3-all-button-leverless-arcade-game-controller-panel-template) add a lower thumb opening.
- **Variant · [F4](https://fightboxarcade.com/blogs/panel-templates/fightbox-f4-all-button-leverless-arcade-game-controller-panel-template) and [F4-S](https://fightboxarcade.com/blogs/panel-templates/fightbox-f4-s-all-button-leverless-arcade-game-controller-panel-template)** — compare the fourth high direction on F4 with the wider gap and two lower positions on F4-S.
- **Lead · [F5](https://fightboxarcade.com/blogs/panel-templates/fightbox-f5-all-button-leverless-arcade-game-controller-panel-template) and [B5](https://fightboxarcade.com/blogs/panel-templates/fightbox-b5-all-button-leverless-arcade-game-controller-panel-template)** — rectangular key banks, four on the left and eight on the right. F5's NEW sheet adds a lower key. Switch cutouts require separate drawings.
- **Variant · [F6](https://fightboxarcade.com/blogs/panel-templates/fightbox-f6-all-button-leverless-arcade-game-controller-panel-template) and [B6](https://fightboxarcade.com/blogs/panel-templates/fightbox-b6-all-button-leverless-arcade-game-controller-panel-template)** — tilted four-key bank facing two curved rows. [F7](https://fightboxarcade.com/blogs/panel-templates/fightbox-f7-all-button-leverless-arcade-game-controller-panel-template) and [B7](https://fightboxarcade.com/blogs/panel-templates/fightbox-b7-all-button-leverless-arcade-game-controller-panel-template) add a thumb opening.
- **Variant · [F8](https://fightboxarcade.com/blogs/panel-templates/fightbox-f8-all-button-leverless-arcade-game-controller-panel-template) and [F9](https://fightboxarcade.com/blogs/panel-templates/fightbox-f9-all-button-leverless-arcade-game-controller-panel-template)** — compare the extra high center on F8 against F9's paired arcs and three left positions.
- **Variant · [F10](https://fightboxarcade.com/blogs/panel-templates/fightbox-f10-all-button-leverless-arcade-game-controller-panel-template) and [B10](https://fightboxarcade.com/blogs/panel-templates/fightbox-b10-all-button-leverless-arcade-game-controller-panel-template)** — compare upper and lower additions around the main eight. [F10-EX](https://fightboxarcade.com/blogs/panel-templates/fightbox-f10-ex-all-button-leverless-arcade-game-controller-panel-template) and [B10-EX](https://fightboxarcade.com/blogs/panel-templates/fightbox-b10-ex-all-button-leverless-arcade-game-controller-panel-template) change the lower cluster. Keep EX and base sheets distinct.
- **Lead · [F-PRO](https://fightboxarcade.com/blogs/panel-templates/fightbox-f-pro-all-button-leverless-arcade-game-controller-panel-template) and [B-PRO](https://fightboxarcade.com/blogs/panel-templates/fightbox-b-pro-all-button-leverless-arcade-game-controller-panel-template)** — PRO adds high and low positions around the split groups. B-PRO has an additional auxiliary bank. Verify which controls are configurable before assigning roles.
