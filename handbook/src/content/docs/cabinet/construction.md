---
title: 'Lay out joinery and panel cuts'
description: 'Plan cabinet bracing, place cross rails and cleats, lay out panel cuts and hardware, and save a dimensioned schedule or a panel DXF.'
sidebar:
  order: 10
---

Open a cabinet in the [studio](../../../) and choose **Shell → Joinery & cuts**. Pick one panel. Compare the outline with the real piece, including the side profile and the location of any hardware. The mark at the bottom left is the origin. Dimensions use your current studio units.

- The two sides share the same axes. Measure X from the rear toward the player and Y up from the bottom. Mark the inside face of the actual piece before transferring any coordinates.
- On the top, base and control deck, measure from the rear left, across and toward the player along the panel. On upright faces, start at the lower left and measure along the slope. The overhang starts at the display end.
- The sides use **Shell → Size** for thickness. For other faces enter measured **Stock** and choose **Set stock**. This measurement also follows that panel into [Sheet layout](../plans/#arrange-blanks-on-sheets). An empty field clears the measurement. Front refers to the first segment above the base. Draw additional return strips separately.

## Decide what holds the shell together

Trace the weight of the display, controls and side panels down to the feet or casters. Then consider what keeps the shell square when a player pushes sideways. Use these examples to check your plan.

- Mike Trello’s [first ArcadeCab build](https://www.arcadecab.com/Base.htm) uses a **framed base** and separate supports for the monitor shelf. His [second build](https://www.arcadecab.com/CabinetPlans2/CabinetPlans2_Ledgers.html) seats the base in slots called dados and secures it with strips of wood called ledgers. Sketch the joint and the backing under each caster plate before sizing the base.
- Trello’s [rear beams](https://www.arcadecab.com/BackBeams.htm) hold the sides parallel and give the removable back a place to fasten. Check separately for **racking**, where a rectangular opening skews into a parallelogram. [Woodsmith](https://www.woodsmith.com/article/the-secrets-of-a-face-frame/) shows how a joined frame around an opening can help resist it. A [fixed plywood back](https://www.woodworkersjournal.com/folding-work-station-plan/) can also brace the case. With the service door open, identify what still keeps the cabinet square.
- The [Fast & Furious Arcade manual, pages 10–11](https://www.betson.com/wp-content/uploads/2022/10/Fast-and-Furious-Arcade-Manual.pdf#page=10) shows a ledge supporting the **lower screen** during installation, VESA brackets securing it and a cross bracket fitted afterward. Check the mounting instructions for your display and leave room to install and remove it.
- In [Doc’s modular panel](https://beersmith.com/mame/panel_mounting.htm), rails support the modules, dowels locate them and catches hold the joystick panels down. For **two removable sticks**, identify the support, guide and latch at each [dock](../modular-controls/). Check that you can reach the plug, release the latch and lift one stick out while its neighbor stays seated.

## Add a cross rail

Use **Add operation → Cleat** for a strip along a single side. A **cross rail** spans the gap between the two side panels. On the upright example, try **Shell → Joinery & cuts → Structural members → Add cross rail**. Use inches for this exercise.

1. Set **Name** to **Lower rear rail**. Locate its lower rear corner with **From rear** set to **6** and **From bottom** set to **8**. Measure forward from the back and up from the bottom of the side panel. Exclude caster lift.
2. Enter **Depth** of **1.5** toward the player and **Height** of **3.5** upward. The end of the rail covers 6 to 7.5 inches from the rear and 8 to 11.5 inches from the bottom. Check the preview and choose **Add rail**.
3. Subtract both side thicknesses from the outside width. Here, 38.5 − 0.75 − 0.75 = **37 inches** between the sides. That span changes with the shell. Allow separately for any joint that extends into a side.

![The 37-inch rail spans the inside faces. Its lower rear corner sits 6 inches forward and 8 inches up.](../../../assets/diagrams/cabinet-cross-rail.svg)

Select **Left side** and **Right side** in turn to compare the two footprints. Inspect the rail and any side cleats in **Cutaway** and the [exploded assembly guide](../assembly/). Look for **Dry-fit the supports** in the guide. Check access to the fasteners, cables and equipment. Choose **Edit** beside the rail, then **Update rail** or **Remove** to revise the layout.

Check both end marks against the side profiles and nearby panel operations. The review also compares the member with measured base, back and top stock and the available equipment geometry. If either side thickness or the outside width is missing, the span remains unknown. Adding or moving a support changes the cabinet and equipment review references. Recheck **Review** for blocked air paths and access. Check unmeasured parts, sloping faces, wiring, controller travel and door clearance separately.

Choose **Save schedule** and count one rail for both footprints. Adding a rail creates no hardware or machining operations. Plan the attachments separately. A cabinet with cross rails uses JSON version 10.

The studio shows placement and dimensions only. Ask a qualified builder to check joint strength and stability for your materials, hardware and loads.

## Work a stopped dado

On the upright example, select **Left side**. Choose **Add operation**, then **Dado**. In inches, use corner X **1**, corner Y **6**, length **8**, width **0.75** and depth **0.25**. Select **Horizontal**. The slot starts 1 inch forward of the back and ends at 9 inches. It leaves **0.50 inches** of the 0.75 inch side. A vertical operation runs upward and uses its width across the panel.

![A horizontal dado starts one inch from the rear. A quarter inch recess leaves half an inch of stock.](../../../assets/diagrams/cabinet-dado.svg)

Check the preview, then choose **Add to panel**. Select the named operation to change or remove it. **Cancel** drops the open edit. Each applied change is a separate cabinet undo step. Save the cabinet to keep the edits as a revision. Panel operations require cabinet JSON version 8 or later.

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

Edge slots, bracket bodies, cleats, cross rails, separate controller holes and screen-specific cutouts require their own setup. Confirm the face orientation, opening sizes, actual material, cutter radius and tool compensation in your [machining workflow](../../build/cnc-and-laser-preparation/). No toolpaths are generated. Compare the [assembly guide](../assembly/) and test the fit on scrap before cutting finished stock.
