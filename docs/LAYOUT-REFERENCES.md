# Layout references

The reference presets are original parametric geometry transcribed from the
dimension labels in [Slagcoin's panel layout guide](https://www.slagcoin.com/joystick/layout.html)
(© 2008–2009 Slagcoin). We link to the original diagrams rather than embedding or
redistributing their artwork. These are reference-derived button layouts, not
independently measured or manufacturer-certified templates.

| Preset | Source diagram | Supported counts | Reference pitch X / Y |
| --- | --- | --- | --- |
| Capcom USA Street Fighter | [American](https://www.slagcoin.com/joystick/layout/american_m.png) | 6 | 38.1 / 34.925 mm (1.5 / 1.375 in) |
| Sega Japanese P1, slanted | [Sega P1](https://www.slagcoin.com/joystick/layout/sega1_m.png) | 6, 8 | 36 / 38.5 mm |
| Sega Japanese P2 | [Sega P2](https://www.slagcoin.com/joystick/layout/sega2_m.png) | 6, 8 | 36 / 39 mm |
| Hori transition | [Hori](https://www.slagcoin.com/joystick/layout/hori36_m.png) | 6, 8 | 36 / 36 mm |
| Noir-style (direct slant) | [Slagcoin direct slant](https://www.slagcoin.com/joystick/layout/slant36_m.png) | 6, 8 | 36 / 36 mm |
| Taito Vewlix | [Vewlix](https://www.slagcoin.com/joystick/layout/vewlix_m.png) | 6, 7, 8 | 36 / 39 mm |

Pitches are scale parameters, not a claim that all neighboring centers have the
same distance. Unequal offsets are kept. At default values, the stored numeric
geometry reproduces the labeled dimensions to the application's precision.
Six-button variants use the first three columns of both rows. The seven-button
Vewlix variant uses four top and three bottom buttons. The eighth Vewlix slot
is the optional lower-right center shown in the source.

Only the selected group's action buttons are realigned. Joystick and auxiliary
positions stay fixed; existing IDs, diameters, colors, and membership remain
unchanged. Generic staggered and curved layouts are adjustable interpretations,
not measured reference diagrams.

## Noir-style and leverless layouts

The [direct-slant diagram](https://www.slagcoin.com/joystick/layout/slant36_m.png) gives four upper centers at (0, 18), (31.25, 0), (66.25, 9), and (101.25, 18) mm after translating the first column and top edge to the local origin. The lower row adds 36 mm to each Y coordinate. The 36 mm reference pitch on each axis is an editable scale parameter. The six-button version uses the first three columns. [Focus Attack's RAP N panel notes](https://focusattack.com/artwork-print-and-cut-for-hori-rap-n/) document six- and eight-button Noir variants; our direct-slant preset is a Noir-style starting point, not a claim of exact Namco/HORI mechanical geometry.

The [Hit Box layout guide](https://www.hitboxarcade.com/blogs/hit-box/hit-box-info-page) describes three adjacent Left/Down/Right buttons and a larger lower Up (Jump) thumb button. [Manufacturer product details](https://www.hitboxarcade.com/pages/ps4-hit-box) document 24 mm and 30 mm controls. Our leverless starting station uses original 16 × 9-inch panel proportions and editable measured centers, not the manufacturer's case or panel dimensions. Small controls use the documented Seimitsu PS-14-DN 24 mm reference and the thumb control uses PS-14-GN 30 mm. Actual fit, mounting thickness, and clearance remain unqualified. Directional roles and the six/eight numbered action buttons occupy independent groups, with two auxiliary controls per station. The compact arrangement uses original curved slots; other supported two-row arrangements use the existing adjustable layout engine. This is a mechanical planning aid, not input wiring or firmware/SOCD implementation.

## Hardware limits

The source discusses installation clearance as well as hand ergonomics.
A 30 mm button's mounting hole does not describe its outer flange or retaining
nut. In particular, some Sanwa/Seimitsu screw-in hardware needs about 35–36 mm
between centers, and the Vewlix reference has tighter pairs. The editor checks
the visible diameters configured by the user; it does not yet model underside
hardware or qualify drilling clearance. Adjust the layout after checking the
actual components. Do not treat the reference dimensions as a universal fit.
