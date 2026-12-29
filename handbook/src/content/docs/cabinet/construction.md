---
title: 'Lay out joinery and panel cuts'
description: 'Plan cabinet bracing, place cross rails and cleats, lay out panel cuts and hardware, and save a dimensioned schedule or a panel DXF.'
sidebar:
  order: 10
---

Open a cabinet in the [studio](../../../) and choose **Shell → Joinery & cuts**. Pick one panel. Compare the outline with the real piece, including the side profile and the location of any hardware. The mark at the bottom left is the origin. Dimensions use your current studio units.

**Parts → Framing · Joinery & cuts** opens the same editor. Finish or cancel a pending operation before choosing **Undo joinery edit**. You can step back through changes made since you opened the dialog. For older changes or redo, close the dialog and use Cabinet history.

The framed **Print preview** shows the panel on a light sheet in either theme. Use the dimensioned schedule to check your measurements.

Continue in [Workshop Ready](../workshop/) to match each side recess to a blank and check pilot depth against your hardware.

- The two sides share the same axes. Measure X from the rear toward the player and Y up from the bottom. Mark the inside face of the actual piece before transferring any coordinates.
- On the top, base and control deck, measure from the rear left, across and toward the player along the panel. On upright faces, start at the lower left and measure along the slope. The overhang starts at the display end.
- The sides use **Shell → Size** for thickness. For other faces enter measured **Stock** and choose **Set stock**. This measurement also follows that panel into [Sheet layout](../plans/#arrange-blanks-on-sheets). An empty field clears the measurement. Front refers to the first segment above the base. Draw additional return strips separately.

## Decide what holds the shell together

Trace the weight of the display, controls and side panels down to the feet or casters. Then consider what keeps the shell square when a player pushes sideways. Use these examples to check your plan.

- Mike Trello’s [first ArcadeCab build](https://www.arcadecab.com/Base.htm) uses a **framed base** and separate supports for the monitor shelf. His [second build](https://www.arcadecab.com/CabinetPlans2/CabinetPlans2_Ledgers.html) seats the base in slots called dados and secures it with strips of wood called ledgers. Sketch the joint and the backing under each caster plate before sizing the base.
- Trello’s [rear beams](https://www.arcadecab.com/BackBeams.htm) hold the sides parallel and give the removable back a place to fasten. Check separately for **racking**, where a rectangular opening skews into a parallelogram. [Woodsmith](https://www.woodsmith.com/article/the-secrets-of-a-face-frame/) shows how a joined frame around an opening can help resist it. A [fixed plywood back](https://www.woodworkersjournal.com/folding-work-station-plan/) can also brace the case. With the service door open, identify what still keeps the cabinet square.
- The [Fast & Furious Arcade manual, pages 10–11](https://www.betson.com/wp-content/uploads/2022/10/Fast-and-Furious-Arcade-Manual.pdf#page=10) shows a ledge supporting the **lower screen** during installation, VESA brackets securing it and a cross bracket fitted afterward. Check the mounting instructions for your display and leave room to install and remove it.
- In [Doc’s modular panel](https://beersmith.com/mame/panel_mounting.htm), rails support the modules, dowels locate them and catches hold the joystick panels down. For **two removable sticks**, identify the support, guide and latch at each [dock](../modular-controls/). Check that you can reach the plug, release the latch and lift one stick out while its neighbor stays seated.

## Start with the framing

Open a worked example or a Cabinet Legend and turn on **Cutaway**. In **Shell → Joinery & cuts → Woodworking**, match each part to its code in the [assembly guide](../assembly/). These are editable starting dimensions. Replace the example stock, fasteners and allowances with your own measurements.

- Start at the bottom. Two cross rails tie the sides together. The two base ledgers are cleats along the sides. Short blocks sit above the rear rail. On rolling cabinets, compare the deeper rails with the caster plates and make sure you can reach every nut.
- Follow the side diagonals up toward the deck on taller examples. Look for an extra stretcher on wide cabinets. Compact counter and wall cabinets leave out the long diagonals. A carrying case keeps the frame low. Check mounting and wall anchorage separately.
- On a twin dock, find the receiver tie. Rehearse taking each stick out separately. On a moving display, check the full travel, service access and cable bends. Keep the parts that must come off free of permanent glue.

Opening an existing project preserves its layout. To try a layout on that cabinet, choose **Suggest framing**. Complete the shell first. Compare the proposed parts and skipped items with the drawing. **Cancel** leaves the project alone. **Apply framing** adds the proposal in one undo step. The tool keeps existing rails, respects side cleats, blocks and braces already present on each side and skips openings already framed. It does not replace existing work or supply missing panel stock. Edit individual members to change the layout.

## Lay out a diagonal and a corner block

Choose **Add brace**, then **Inside face**. The two points are the centers of the square-cut ends. Both use distances from the rear and bottom of the shell. **Width** runs across the line between the points. **Projection** measures how far the wood sticks into the cabinet.

For a practice calculation in inches, start at **3** from the rear and **5** from the bottom. End at **9** and **13**. The horizontal change is 6 and the rise is 8, so the length is √(6² + 8²) = **10 inches**. Try a width of 1.5 and a projection of 0.75. The long side of the surrounding rectangle is a poor measurement for a diagonal. Use the length in the schedule.

![A brace rises 8 inches over a 6-inch run. The 10-inch length joins the centers of the two ends. A block rests on a base rail.](../../../assets/diagrams/cabinet-side-brace.svg)

Choose **Add corner block** to lay out short stock with the same measurements. For a vertical block, give both ends the same distance from the rear. Position the lower end on the rail and check the bearing faces. Verify how the block attaches to each neighboring part. A diagonal fastened to one side alone cannot tell you whether the whole cabinet will resist racking.

## Frame a door opening

In **Parts**, locate a rectangular through opening on the front, back or either side. Enter the position, inset and opening dimensions. Confirm the panel thickness. Choose **Frame an opening** and select the part. **Gap** is the distance from each edge of the cut to the wood. Measure the cover, hinges, handle, coin box and removal path before setting it.

For an opening **10 inches wide × 12 inches high**, try **0.5 inch** of gap on each edge and **1.25 inches** of stock width. The clear space is 11 × 13 inches. In this layout the horizontal header and sill cap the two upright pieces, called stiles. Cut-list lengths are **13.5 inches** for each horizontal piece (11 + 2 × 1.25) and **13 inches** for each stile. Check actual joint allowances separately.

![A header and sill cap two shorter stiles. A half-inch gap surrounds the 10 by 12 inch opening.](../../../assets/diagrams/cabinet-opening-frame.svg)

Move the opening to move its frame. If you remove the opening or change it to a surface fitting, edit the frame to choose another opening or remove the frame. A missing position or thickness can leave a piece out of the drawing. Check the warning in the schedule.

## Record how the pieces attach

Choose **Attachment** on a member or cleat. Use **Decide later** for unresolved work. Record glue or a fitted joint and add a shop note for the mating surfaces. For screws, glue and screws, bolts or brackets, enter **Quantity per piece**. Two screws per piece on a four-piece frame means eight screws. On a single rail, count both ends together. **Cabinet supplies** groups member hardware separately from pilot rows. Check whether your pilots serve the same fasteners before shopping. Use the note to identify details such as removable connections and access for a driver.

Confirm fastener size, edge distances and joint fit on scrap of the measured thickness. An attachment choice adds no machining. Lay out pilots and recesses separately. Keep the shell square while you dry-fit it, compare the diagonals and check the doors again with equipment in place. A clear preview cannot establish load capacity, stability or screw holding strength.

New woodworking pieces or attachment records require cabinet JSON version 11. Earlier saved cabinets remain readable. A blank shell stays unframed until you add parts.

## Add a cross rail

Use **Add operation → Cleat** for a strip along a single side. A **cross rail** spans the gap between the two side panels. On the upright example, try **Shell → Joinery & cuts → Woodworking → Add cross rail**. Use inches for this exercise.

1. Set **Name** to **Lower rear rail**. Locate its lower rear corner with **From rear** set to **6** and **From bottom** set to **8**. Measure forward from the back and up from the bottom of the side panel. Exclude caster lift.
2. Enter **Depth** of **1.5** toward the player and **Height** of **3.5** upward. The end of the rail covers 6 to 7.5 inches from the rear and 8 to 11.5 inches from the bottom. Check the preview and choose **Add rail**.
3. Subtract both side thicknesses from the outside width. Here, 38.5 − 0.75 − 0.75 = **37 inches** between the sides. That span changes with the shell. Allow separately for any joint that extends into a side.

![The 37-inch rail spans the inside faces. Its lower rear corner sits 6 inches forward and 8 inches up.](../../../assets/diagrams/cabinet-cross-rail.svg)

Select **Left side** and **Right side** in turn to compare the two footprints. Inspect the rail and any side cleats in **Cutaway** and the [exploded assembly guide](../assembly/). Look for **Dry-fit the supports** in the guide. Check access to the fasteners, cables and equipment. Choose **Edit** beside the rail, then **Update rail** or **Remove** to revise the layout.

Check both end marks against the side profiles and nearby panel operations. The review also compares the member with measured base, back and top stock and the available equipment geometry. If either side thickness or the outside width is missing, the span remains unknown. Adding or moving a support changes the cabinet and equipment review references. Recheck **Review** for blocked air paths and access. Compare the reported overlaps with the actual parts. Clearance envelopes can overstate contact. Check unmeasured parts, sloping faces, installation order, wiring, controller travel and door clearance separately.

Choose **Save schedule** and count one rail for both footprints. A plain cross rail needs cabinet JSON version 10 or later. Add attachments separately.

The studio shows placement and dimensions only. Ask a qualified builder to check joint strength and stability for your materials, hardware and loads.

## Work a stopped dado

A **dado** (say “DAY-doh”) is a flat-bottomed slot cut across the grain. Picture the ends of a monitor shelf sliding into matching slots in the cabinet sides. A **stopped dado** ends before it reaches an edge. A **groove** runs with the grain. A **rabbet** opens onto an edge, like a step for a back panel. See [WOOD Magazine’s joint guide](https://www.woodmagazine.com/woodworking-how-to/tool-reviews/tablesaws/cut-cleaner-dadoes-and-rabbets).

On the upright example, select **Left side**. Choose **Add operation**, then **Dado**. In inches, use corner X **1**, corner Y **6**, length **8**, width **0.75** and depth **0.25**. Select **Horizontal**. The slot starts 1 inch forward of the back and ends at 9 inches. It leaves **0.50 inches** of the 0.75 inch side. A vertical operation runs upward and uses its width across the panel.

![A horizontal dado starts one inch from the rear. A quarter inch recess leaves half an inch of stock.](../../../assets/diagrams/cabinet-dado.svg)

Check the preview, then choose **Add to panel**. Select the named operation to change or remove it. **Cancel** drops the open edit. Each applied change is a separate cabinet undo step. Save the cabinet to keep the edits as a revision. Panel operations require cabinet JSON version 8 or later.

## Compare attachments

- **Rabbet** starts at the low end of the selected bounding edge. A right or top rabbet follows the panel size. Check shaped edges carefully. A square bounding edge can cross empty space on a side.
- **Groove** uses the same entered corner and direction as a dado. Choose your label to identify the mating piece. Enter the real joint width, including any fit allowance.
- **Screw row** locates the first pilot by its center. Four holes at 2 inch spacing span 6 inches between the first and last centers. Enter the pilot diameter and depth separately from the screw length.
- **Bracket** centers a row of pilots along the footprint. Compare the hole pattern with your actual bracket. **Cleat** records a length, width and projection. Inspect the fitted cleat in Cutaway after entering panel thickness. Use the schedule to count material. Dashed footprints stay out of the cutting layers.
- **Parts → Edge trim** records the T-molding slot from the outside face. A slot centered at 0.375 inches with a 0.125 inch kerf leaves 0.3125 inches on each side of 0.75 inch stock. A 0.375 inch inside cut can reach it if their paths meet. Review the **Edge treatment** totals and unresolved runs before ordering.

## Save the schedule and DXF

**Save schedule** downloads an offline HTML reference with the revision, nominal shell panels, local coordinates, cutting depths, hardware quantities and trim. **Positions and depths** lists the current panel. Round holes use centers. Rectangles use the lower left corner.

**Panel DXF ZIP** exports one selected panel, its schedule and a layer key. Resolve any reported conflict or missing measurement on that face first. Holes need clear material up to the edge. Checks use bounding rectangles and can flag close parts that require individual review.

- `PANEL_OUTLINE` is the measured side profile or nominal rectangular panel.
- `PRIMARY_OPENINGS` contains through cuts from Parts, including fastener holes.
- `BLIND_0_25` represents 0.25 inches from the inside face when exporting in inches. The same operation in millimeters uses `BLIND_6_35`. Verify the units and depth key in `layers.json`.

Edge slots, bracket bodies, cleats, cross rails, braces, blocks, opening frames, separate controller holes and screen-specific cutouts require their own setup. Confirm the face orientation, opening sizes, actual material, cutter radius and tool compensation in your [machining workflow](../../build/cnc-and-laser-preparation/). No toolpaths are generated. Compare the [assembly guide](../assembly/) and test the fit on scrap before cutting finished stock.
