---
title: 'Plan a modular fight stick'
description: 'Compare three Open Stick Modular cases, adjust a lid and check the rear connector against post positions.'
sidebar:
  order: 5.5
---

Open **Panel → Plan enclosure → Box → Modular case…** to try your controller on an Open Stick Modular (OSM) case. Start with the Mini for a single lid, the wider OSM for split plates, or the Slim for a shallow stickless layout.

## Make a private copy

1. Choose a case. The selector lists nominal outside dimensions in millimetres. Panel fields use your studio units. Adjust width, depth or stock, or choose **Use current panel** to keep the panel in this enclosure. Check the warnings. The panel centers over the box, controls keep their coordinates and an oversized corner radius shrinks to fit.
2. For an early fit check, include the post axes and rear opening. If you need to measure panel layers and clamps first, choose **Empty for layer measurements**. Add the hardware later under **Hardware & clearances**, using the dimensions below.
3. Choose **Use custom copy**. This replaces the working case, its layers, installed items and lid checks. **Cancel** or Escape leaves them intact. Undo and redo move the whole change together. The source controller and other dock positions keep their designs.
4. Inspect **Review & drawings** and rotate the 3D assembly. In **Hardware & clearances**, select the rear connector, enter its new left X, rear Y and bottom Z, then choose **Preview measurements**. Check conflicts with the nearest post. Change or remove individual items here.
5. Replace the bore gauges with measured hardware bounds. Check the plug and cable path. In **Lid & access**, enter the actual removal movement and assign every item before relying on the service review. Clear lid measurements before revising hardware. Changes to the case datum or panel can reset dependent measurements after review.
6. Save the enclosure or apply the edited copy and save its parent. Export enclosure JSON to move a standalone design to another browser. Reopen it and check the edited dimensions before making parts.

## Read the case datum

![Rear-left datum, split lid and connector on a modular case](../../../assets/diagrams/modular-datum.svg)

Use the **rear-left corner of the rigid base** as zero, excluding foam. X increases to the right, Y toward the player and Z up. These are millimetres. The plan uses a 5 mm flat base and a nominal 5 mm flat lid. Body height stops at the underside of the lid. For OSM and Mini the body is 40 mm high, leaving 35 mm above the base. For Slim it is 21 mm high, leaving 16 mm. Add your actual lid stock to calculate total height.

The three designs have no numbered revision. The links below pin OpenStickCommunity/Hardware at `99a8e6f`. Dates identify STEP files in that snapshot. Plate extents and bore centers come from the individual parts, with the rigid assembly as a cross-check. The numbers describe a simplified planning model.

### [OSM](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/Open%20Stick%20Modular%20%28OSM%29)

- **400 × 185 × 45 mm.** Compare `Full Case.step` and the separate plates. Dates range from 2024-06-15 to 2025-04-04. Check the newer right top plate against its mate.
- The lid and base each split at X 200 into two 200 × 185 sections. Check the corner posts, side skins, front and rear middle brackets, center brace and lever supports. The front middle bracket needs print supports per the README.
- At both Y 13 and 172, use X 13, 172.5, 227.5 and 387. The rear middle bracket has a 23.7 diameter opening centered at X 200, Z 22.5 through Y 5 to 10.
- The parts list calls for eight 35 mm M4 standoffs, 44 M4 × 14 countersunk bolts and 28 flange or 20 acorn nuts. Count both plate halves when checking the face bolts.

### [OSM Mini](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/Open%20Stick%20Modular%20-%20Mini%20%28OSM-Mini%29)

- **250 × 185 × 45 mm.** Compare `Complete Unit.step`, the top, bottom and back plates dated 2024-06-09. Single-piece lid and base, four corners, side panels and lever supports.
- At Y 13 and 172, use X 13 and 237. The back plate opening has diameter 24.05, centered at X 125.012, Z 22.5 through Y 0.5 to 9.5. Its left bound is 125.012 − 24.05 ÷ 2 = 112.987. The extra decimals identify the source axis, without specifying a manufacturing tolerance.
- The parts list calls for four 35 mm M4 standoffs, 28 M4 × 14 countersunk bolts and 20 flange or acorn nuts.

Both lever sets specify Sanwa JLF. JLX fit is unverified. Both list four M3 × 8 button-head bolts, two M3 × 18 countersunk bolts and two M3 nuts. Check the rear connector's two 3.5 diameter mounting holes on diagonally opposite corners of a 19 × 24 rectangle against your part.

### [OSM Slim](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/Open%20Stick%20Modular%20-%20Slim%20%28OSM-Slim%29)

- **340 × 160 × 26 mm.** Compare the 2025-03-07 assembly, stickless plates, base halves and rear mid-frame. The lid and base each split at X 170 into two 170 × 160 sections. Allow for the four mid-frame parts, center post and hand-soldered SuperMini. The README specifies a 256 × 256 print bed for the long frame parts.
- At Y 10 and 150, use X 10, 160, 180 and 330, rounded to 0.01. The rear window is 9.5 wide by 4 high with 1.5 corner radii. Its center is X 134, Z 16.25 through Y 0.5 to 2.
- **Verify the posts before ordering.** The parts list specifies eight 16 mm M4 posts and 16 M4 × 12 countersunk bolts. The assembly notes mention 12 mm posts and four bolts per face. The plan uses the eight aligned plate positions and leaves the purchase length open.

## Check before printing

Each 4.5 mm square gauge bounds one bore axis between the plates. Choose **Add M4 post** under **Hardware & clearances** to plan an extra position. Set **Evidence** to **Measured** and enter the actual limits. Clearance stays unknown until you supply its geometry. **Box** lists the planned post, bolt and installed PCB counts as you preview the standalone enclosure. Each active gauge adds one M4 post and two face bolts. Removing a gauge or marking it absent removes that allowance.

To price those parts, mount the enclosure on a cabinet or put it in a dock and mount the dock. Choose **Combined** in the budget. Each installed PCB has its own row with the profile revision and placement label. Wiring assignments and panel references can describe the same board. Compare the rows and remove any duplicate before ordering.

Other brackets, side fasteners, generic added volumes and filament need separate counts. Slice the exact parts to estimate material.

The rear box bounds the opening. The plug body, cable bend, screw heads, usable cavity, local reliefs, actual wall thickness and lifting path still need measurements. Split seams and control holes from the upstream prints are omitted. Use **Custom measurements** to refine the [enclosure](../enclosure/). Confirm the actual stack, controls and clearances with a dry fit. Upstream print files describe the source design. A changed panel, connector or mounting pattern needs new CAD and physical checks.

## Source credit

OSM and OSM Mini © 2024 [TheTrain](https://github.com/TheTrainGoes). [Licensed under CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Based on the Open Stick Modular - Slim (OSM-Slim) by TheTrain.

Copyright © 2025 [TheTrain](https://x.com/thetrain24). [Licensed under CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). For a commercial Slim listing, the author asks sellers to identify the open source design and include the [original repository](https://github.com/OpenStickCommunity/Hardware), copyright and X link.

We converted the source dimensions to editable rectangular envelopes, changed the coordinate origin and drew the schematic here. See the [OpenStickCommunity source register](../../reference/openstick-community/) for revision and reuse notes.
