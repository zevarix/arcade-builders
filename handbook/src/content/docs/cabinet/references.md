---
title: 'Compare cabinet references'
description: 'Compare a published size with your shell, start an editable custom copy and check uncertain drawing details before building.'
sidebar:
  order: 10
---

In the [studio](../../../), open a cabinet and choose **Shell → Cabinet references…**. The table compares a published outside size with the current shell in your chosen units. A control box, feet or other hardware can extend past the shell. Depth uses the furthest point on a complete side profile. A blank profile has unknown depth.

For a **complete editable example**, start in [Cabinet Legends](../planning/#cabinet-legends). For a **published size comparison**, stay in **Cabinet references**. For example, the Legends trackball layout and the Centipede cabaret study serve different purposes. The [gallery credits](../../reference/sources/#cabinet-legends-sources) identify the inspiration. The cabaret study below keeps the published measurements separate from your own.

## Try a custom shell

1. Choose **Centipede**. Read the cabaret warning and expand **Sources and evidence**. This listing is **20.44 inches wide, 30.75 inches deep and 60 inches high**.
2. Choose **Preview custom shell**. With units set to inches, change width to **21**. Check what the new shell would replace. **Cancel** keeps your current cabinet intact.
3. Choose **Use custom shell** to start with the width and height targets. This replaces the open cabinet in one undoable change. **Undo** restores the previous cabinet. Save a revision or export its JSON first if you want a separate backup.
4. Find the original size under **Review → Ventilation → Measurement source**. Reopen **Cabinet references…** to compare your **21 inch** shell against the published **20.44 inches**. The note selects the matching entry automatically. Review keeps the source warning visible even after you enter a tolerance. Clearance checks show **Unspecified** until you replace the note with your actual measurement source. You can still choose the original reference by name.

## Measured side profile

In **Preview custom shell**, adjust width and height to exclude projecting controls and feet. Measure **Base depth** along the bottom edge. Fill **Left stock** and **Right stock** with the finished sheet thicknesses to see the inside width. These three fields start blank. You can apply a partial shell and add more measurements later.

Expand **Measured side profile** to enter the ledge, display rake and marquee. Measure depths from the rear and heights from the bottom of the shell. The outline faces right. **Profile depth** stays unknown until the base and all eight profile values are present. The preview checks the same geometry as [Shell](../planning/#shape-an-upright). **Back** discards preview edits and returns to the comparison. A private drawing check remains separate.

Try this example in inches with **NBA Jam** selected. These are practice measurements for your own design.

1. Set width to **36**, height to **72** and base depth to **24**. With **0.75** on the left and **1** on the right, the inside width is **34.25**.
2. Set rear offset to **16**, horizontal run to **12**, rear height to **36** and front height to **34.5**. Enter a rake depth of **12**, rake height of **62**, marquee depth of **18** and marquee base of **64**.
3. The ledge reaches **16 + 12 = 28 inches** from the rear. It projects **4 inches** beyond the base. The profile depth is therefore **28 inches**, while the published outside depth remains **42 inches**. Choose **Use custom shell** and reopen the comparison to see both values.

Add any [front points](../planning/#shape-an-upright), supports and [hardware](../accessories/) separately. Verify actual stock, scale and openings before transferring dimensions to parts. A complete outline alone cannot qualify a drawing for fabrication.

## Historical uprights and cabaret

Sizes below are width × depth × height, in inches. Arcade History provides secondary listings. Classic Arcade Cabinets documents separate reconstructions, with DXF, CRV and printable PDF files. Check [units and the publisher’s accuracy scale](https://www.classicarcadecabinets.com/faq.html). Percentages rate the reconstruction and give no tolerance for a particular opening. The production region of each traced cabinet is unknown.

- **Atari Asteroids upright, 1979**. [Arcade History](https://www.arcade-history.com/?id=126&n=asteroids-upright-model&page=detail) lists **25.25 × 32 × 71.87** and describes two coin door versions. The [Asteroids drawing notes](https://www.classicarcadecabinets.com/asteroids.html) credit jbrew’s measurements and a cut by Dave in the UK. The printable update dated April 14, 2017 carries a **94%** publisher estimate. The publisher flags the front door panel. Its opening remains unresolved.
- **Atari Lunar Lander upright, 1979**. [Arcade History](https://www.arcade-history.com/?id=1417&page=detail) lists **25.25 × 32 × 71.87**. The [Lunar Lander drawing notes](https://www.classicarcadecabinets.com/lunar-lander.html) credit jbrew and share a plan with Asteroids. The printable update is dated April 9, 2017. The publisher gives **94%** and reports spot checks only. Verify this door separately even if the two cabinets measure the same outside.
- **Atari Centipede cabaret, 1981**. [Arcade History](https://www.arcade-history.com/game/36488/centipede-cabaret-model) gives the size used above. The [Centipede drawing notes](https://www.classicarcadecabinets.com/centipede-cabaret.html) describe a tracing from April 8, 2015 and a drawing update on July 20, 2017. The publisher gives **92%** and reports a cut. Check the reconstructed supports and upper rear assembly. The CAD filenames refer to Tempest. Verify the variant and each panel before using those files.

### Check the outline against the PDF

Expand **Sources and evidence** to compare the depth and height of the side panel in the two digital files. These spans are independent of the listed outside dimensions. For example, the vector upright’s DXF side is **72.125 inches** tall while the listing gives **71.87 inches**. The studio keeps the published height for the custom shell preview. Resolve that difference on your own cabinet before cutting.

- **Asteroids and Lunar Lander** share a printable file. Their separately named DXF downloads are byte-identical. The side spans **32.0028 × 72.125 inches** in the DXF and **32.0017 × 72.1217 inches** in the PDF.
- **Centipede cabaret** links to the same DXF and CRV files as the [Tempest cabaret](https://www.classicarcadecabinets.com/tempest-cabaret.html). Even the separately named side PDFs are byte-identical. The side spans **30.8958 × 60.0108 inches** in the DXF and **30.885 × 59.9883 inches** in the PDF. The PDF is already about **0.0225 inch shorter** in height before printing. The shared files cannot settle differences in the fronts, doors or supports.

To repeat the comparison, use the outer closed side contour in each file. Exclude the page border, stroke thickness, slots and holes. Measure the depth and height along the same cabinet axes, rotating the DXF view as needed. The DXFs omit a unit declaration, so the comparison assumes inches following the publisher’s convention. In these PDFs the path transform gives **0.12 point per coordinate unit**. Divide the height of the cabaret path, **35,993 units**, by **600 units per inch** to get **59.9883 inches**. The decimal places describe file coordinates. Measure your own print in both directions and check the actual stock and door.

### Identify the drawing and front door

In **Sources and evidence**, choose **Compare local DXF or PDF** and select one of the publisher’s drawings above, up to 4 MiB. The studio compares its SHA-256 fingerprint with the files studied here. It reads the bytes locally without uploading or saving the drawing. Renaming the file leaves the result unchanged. Saving a new copy from CAD can change the bytes, even if the drawing looks identical. A match identifies a file only. The shared plans cannot identify your cabinet or establish scale.

![Corner relief extends past the straight walls. Measure the width between those walls across the middle.](../../../assets/diagrams/reference-opening.svg)

In **Check print scale, stock and door**, compare the **required** cutout for your hardware with a possible opening in the DXF. The two center spans below come from the files themselves. The drawing leaves the outlines unlabeled. Identify the actual front panel before using any dimension.

| DXF study | Candidate panel, inches | Opening across the middle, inches | Panel and opening indices |
| --- | --- | --- | --- |
| Asteroids and Lunar Lander | 23.8125 × 31.9375 | About 12.25 × 10.437 | 33 and 28 |
| Centipede cabaret | 19 × 35.25 | About 7.25 × 19.85 | 176 and 181 |

To repeat the study, count `POLYLINE` entities in file order starting at zero. For each opening, take the midpoint of the smallest and largest vertex positions on each axis. Intersect horizontal and vertical lines through that point with the straight edges. Subtract the opposite coordinates for width and height. The shared upright’s corner reliefs reach about **12.751 inches** across. A door requiring **12.5 inches** would still be about **0.25 inch wider** than the straight span.

- **Upright**. Identify the hardware first. [Atari TM-143, sixth printing, figure 21](https://arcarc.xmission.com/PDF_Arcade_Atari_Kee/Asteroids/Asteroids_TM-143_6th_Printing.pdf#page=46) lists Asteroids doors **99-10009** and **99-10010** and frame **99-10051**. Record the actual frame and variant under **Your variant and drawing revision**. Check Lunar Lander independently. The shared drawing gives no confirmed sheet thickness.
- **Cabaret**. The [Centipede reconstruction](https://www.classicarcadecabinets.com/centipede-cabaret.html) suggests 3/4 inch melamine or vinyl-faced particleboard and 3/4 inch plywood for the base, supports and blocking. Measure the finished sheets separately. The [Tempest notes](https://www.classicarcadecabinets.com/tempest-cabaret.html) also describe shallow pockets. Confirm which contours pass through the panel.

Leave **Opening width** and **Opening height** blank until you measure the actual opening. The studio keeps these readings separate from the drawing comparison. **Print check** includes the studied files’ fingerprints for later comparison. It makes no claim about the file you chose. Verify both print axes, finished stock, corner shapes, fasteners and swing on the specific build before transferring any geometry to a cut or artwork mask.

## Manufacturer manuals and sales sheets

These archived publications give outside sizes in inches, listed here as width × depth × height. They provide no verified full-size side outline for **Use PDF side spans**. The production region and sheet thickness of an individual cabinet remain unknown.

- **Midway Pac-Man upright and Mini**. [Form 00238-8012, cover and PDF page 2](https://arcarc.xmission.com/PDF_Arcade_Bally_Midway/Pacman_Troubleshooting_Logic_Board_Part_1.pdf#page=2) identifies the standard upright as model **932** and the Mini as **934**. The sales sheet lists height first. The standard upright is **26.5 × 34 × 73**, the Mini-Mite **19.5 × 24 × 58.5**. The studio converts the printed inch values. For example, **34 inches** converts to **863.6 mm**, while the sheet’s **86.25 cm** is **862.5 mm**. Check the resulting **1.1 mm** difference against the actual cabinet. The guide does not establish the date of an individual model.
- **Atari Space Duel upright, 1982**. [Atari TM-181, second printing, page 1-4](https://arcarc.xmission.com/PDF_Arcade_Atari_Kee/Space_Duel/Space_Duel_TM-181_2nd_Printing.pdf#page=12) lists installation space and height of **25.25 × 31.5 × 71.75**. The [Atari Museum entry for model 28500](https://www.atarimuseum.info/285.htm) identifies width and depth in that order at approximately **64 × 80 cm**. The cocktail table has a different footprint. Check the base and space for rear access separately.
- **Midway NBA Jam four-player upright, 1993**. [Operations manual 16-40023-101-B, January 1993, page 1-3](https://arcarc.xmission.com/PDF_Arcade_Manuals_and_Schematics/NBA_Jam_Operations_Manual_%2816-40023-101-b%29_Jan_1993.pdf#page=7) gives **37 × 42 × 73** for locating the game. Measure the body, control box and levelers separately to find your shell dimensions.

## Modern comparisons

Monster Arcades lists a [four-player upright](https://www.monsterarcades.com/4-player-monster-upright-arcade) at **48 × 41 × 71 inches** and a [two-player bartop](https://www.monsterarcades.com/2-player-bartop-arcade-system) at **22 × 22 × 24.25 inches**. These are undated vendor specifications. Check which display, projecting controls and feet the seller included. For the bartop, measure its counter separately. Both listings describe **3/4 inch** laminated birch. Measure your finished material before laying out joints.

Plans, images and product designs remain with their respective rights holders. Check reuse terms with the publisher. The studio links to sources and includes no third-party plan files.

## Check a drawing before transferring measurements

![Two independent scale marks flank the sheet. The door opening is measured inside its frame.](../../../assets/diagrams/references-check.svg)

Open **Check print scale, stock and door**. The check uses the studio unit shown beside each length. Enter the dimensions from your own drawing and parts. Leave a field blank if you lack a measurement. The examples below illustrate the arithmetic. They do not describe a particular cabinet.

On a full-size print of one of the three historical side PDFs, choose **Use PDF side spans** to fill the known X and Y fields. Orient the outline with depth along X and height along Y. Check the drawing revision first. Values use the PDF path in the selected unit, rounded to six decimal places. Those digits describe the drawing, independent of your tool precision. Replacing the spans clears both printed measurements after confirmation. Other checks stay in place.

1. **Print scale.** Print at actual size and measure a labeled distance along each axis. If **100 mm** on X prints at **98 mm**, then 98 ÷ 100 × 100 = **98%**. On Y, **100 mm** might still print at **100 mm**. Stop and check the print settings. One correction factor cannot fix the two axes. Reprint and measure both again before tracing anything.
2. **Sheet thickness.** Compare planned stock with your finished sheet, including laminates. A sheet measuring **18.2 mm** against an **18 mm** plan is **0.2 mm thicker**. Check the joints and support positions against that difference.
3. **Front door.** Use the required cutout for your particular door. Measure the clear opening inside the frame. Exclude the outside flange. For a required **250 × 300 mm** cutout and a **251 × 299.5 mm** opening, the width has **1 mm total clearance**, but the height is **0.5 mm short**. The width difference spans both sides, so centering would leave **0.5 mm per side**. Zero clearance means the dimensions are equal. Verify corner radii, fastener centers, body depth, swing and service access on an actual sample. The check cannot establish physical fit.

### Keep a private check

Record the variant and drawing revision you used, your measuring tool and its resolution. **Download check JSON** saves the cabinet reference ID and revision, units, notes and readings. The check stays separate from the cabinet and never changes the source drawing or the shell.

**Print check** downloads a private HTML sheet to print or read offline. It includes the source revision, your notes, readings and differences. A nonzero difference smaller than one tool increment is flagged for remeasurement. Resolution alone cannot establish a tolerance. Keep the JSON to resume editing.

Switching between entries in the open dialog keeps each set of readings separate, even for a shared plan. Closing the dialog discards them. If any reference has unsaved readings, closing or applying a shell asks for confirmation. Cancel to return and download each check you need. To resume, select the same studio units, cabinet reference and revision, then choose **Open check JSON**. Review the recalculated differences. Keep the file private if your notes identify a build.
