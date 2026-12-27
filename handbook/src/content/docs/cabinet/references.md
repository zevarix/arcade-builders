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

Measure the actual shell and revise both targets. The remaining [shell measurements](../planning/#shape-an-upright), including the base depth, start blank. A projecting deck can make the overall cabinet much deeper than its base. Enter stock, stations, supports and [hardware](../accessories/) from your own measurements. A published width and height alone cannot define a side sheet or locate a door.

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
