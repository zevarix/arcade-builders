---
title: 'Lay out joinery and panel cuts'
description: 'Position a dado, groove, rabbet, pilot row, bracket or cleat. Compare trim and hardware, inspect panel stock and save a dimensioned schedule or a panel DXF.'
sidebar:
  order: 10
---

Open a cabinet in the [studio](../../../) and choose **Shell → Joinery & cuts**. Pick one panel. Compare the outline with the real piece, including the side profile and the location of any hardware. The mark at the bottom left is the origin. Dimensions use your current studio units.

- The two sides share the same axes. Measure X from the rear toward the player and Y up from the bottom. Mark the inside face of the actual piece before transferring any coordinates.
- On the top, base and control deck, measure from the rear left, across and toward the player along the panel. On upright faces, start at the lower left and measure along the slope. The overhang starts at the display end.
- The sides use **Shell → Size** for thickness. For other faces enter measured **Stock** and choose **Set stock**. This measurement also follows that panel into [Sheet layout](../plans/#arrange-blanks-on-sheets). An empty field clears the measurement. Front refers to the first segment above the base. Draw additional return strips separately.

## Work a stopped dado

On the upright example, select **Left side**. Choose **Add operation**, then **Dado**. In inches, use corner X **1**, corner Y **6**, length **8**, width **0.75** and depth **0.25**. Select **Horizontal**. The slot starts 1 inch forward of the back and ends at 9 inches. It leaves **0.50 inches** of the 0.75 inch side. A vertical operation runs upward and uses its width across the panel.

![A horizontal dado starts one inch from the rear. A quarter inch recess leaves half an inch of stock.](../../../assets/diagrams/cabinet-dado.svg)

Check the preview, then choose **Add to panel**. Select the named operation to change or remove it. **Cancel** drops the open edit. Each applied change is a separate cabinet undo step. Save the cabinet to keep the edits as a revision. Construction data uses cabinet JSON version 8. Older documents keep their version until you add new data.

## Compare attachments

- **Rabbet** starts at the low end of the selected bounding edge. A right or top rabbet follows the panel size. Check shaped edges carefully. A square bounding edge can cross empty space on a side.
- **Groove** uses the same entered corner and direction as a dado. Choose your label to identify the mating piece. Enter the real joint width, including any fit allowance.
- **Screw row** locates the first pilot by its center. Four holes at 2 inch spacing span 6 inches between the first and last centers. Enter the pilot diameter and depth separately from the screw length.
- **Bracket** centers a row of pilots along the footprint. Compare the hole pattern with your actual bracket. **Cleat** records a length, width and projection. Use the schedule to count material. Dashed footprints stay out of the cutting layers.
- **Parts → Edge trim** records the T-molding slot from the outside face. A slot centered at 0.375 inches with a 0.125 inch kerf leaves 0.3125 inches on each side of 0.75 inch stock. A 0.375 inch inside cut can reach it if their paths meet. Review the **Edge treatment** totals and unresolved runs before ordering.

## Save the schedule and DXF

**Save schedule** downloads an offline HTML reference with the revision, nominal shell panels, local coordinates, cutting depths, hardware quantities and trim. **Positions and depths** lists the current panel. Round holes use centers. Rectangles use the lower left corner.

**Panel DXF ZIP** exports one selected panel, its schedule and a layer key. Resolve any reported conflict or missing measurement on that face first. Holes need clear material up to the edge. Checks use bounding rectangles and can flag close parts that require individual review.

- `PANEL_OUTLINE` is the measured side profile or nominal rectangular panel.
- `PRIMARY_OPENINGS` contains through cuts from Parts, including fastener holes.
- `BLIND_0_25` represents 0.25 inches from the inside face when exporting in inches. The same operation in millimeters uses `BLIND_6_35`. Verify the units and depth key in `layers.json`.

Edge slots, bracket bodies, cleats, separate controller holes and screen-specific cutouts require their own setup. Confirm the face orientation, opening sizes, actual material, cutter radius and tool compensation in your [machining workflow](../../build/cnc-and-laser-preparation/). No toolpaths are generated. Compare the [assembly guide](../assembly/) and test the fit on scrap before cutting finished stock.
