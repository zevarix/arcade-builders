---
title: "Modular and dockable controls"
description: "Plan reusable controller boxes and a serviceable docking shelf."
sidebar:
  order: 3
---

Use a [fixed control deck](../planning/#plan-the-control-deck) when the cabinet supports the panel directly. For controllers you can carry to a desk, measure the finished cases and check whether each can come out while its neighbor stays seated.

## Measure the opening

A cabinet can have a wider control deck than its body. For example, Ourcades lists a [four-player Standard](https://ourcadecustomarcades.com/product/4-player-standard-diy/) with a 32-inch body and a 48-inch panel. Its [four-player Supreme](https://ourcadecustomarcades.com/product/4-player-supreme-diy/) lists both at 48 inches. Neither measurement establishes the clear width between the supports. A projecting deck needs its own support design.

Measure between the inside faces of the finished opening. Measure depth to the front edge and height above the shelf. Record rails, brackets, cabinet lips and other obstructions along the entire removal path, even beyond the shelf.

## Place two sticks

1. In **File → Plan enclosure**, measure the first portable or dockable case, panel and installed hardware. Include feet, trim and protruding fasteners. Save the enclosure or export its JSON.
2. Open **File → Plan dock**. Choose **Use saved enclosure** or **Load enclosure JSON**. Enter the usable receiver size and reference point. From the rear left of the shelf, X increases to the right, Y toward the player and Z upward.
3. Enter the position of the case origin. Under **Required gaps**, set the space you want at each face and between sticks. Under **Receiver tolerances**, enter the maximum inward change on each side. Under **Stick tolerances**, enter the maximum outward change, including placement error. A blank stays unknown. Enter zero only when you intend zero.
4. Choose a removal direction and travel distance. **Preview measurements** updates the drawing and checks. For a second identical case choose **Duplicate stick**. It starts at the same position, so move it and set its own path. For a different case load another enclosure instead.
5. Select each stick in turn. Compare **Seated** with **Insertion and removal**. Drag the removal slider or use its arrow keys. Insertion follows the same straight path in reverse. The drawing moves one case while the checks cover its whole path.

![Two sticks clear each other when seated, but a front rail blocks straight removal of the left stick](../../../assets/diagrams/dock-path.svg)

The dashed outline shows the space the moving case needs at every point along the way. The rail sits outside the shelf and still blocks the stick. An overlap between bounding boxes calls for a closer look at the actual shapes. A missing measurement stays unresolved even when the drawing looks clear.

## Customize one stick

Choose the **Selected stick**, then **Edit enclosure copy**. The editor opens the enclosure stored with that stick. Change its box or expand **Custom measurements** to adjust the case and panel placement. If your studio controller has changed, **Rebind to current controller** previews a new panel snapshot for this copy only.

Choose **Preview measurements** when prompted, then **Apply to stick**. Compare the old and new sizes and check for seated conflicts. Cancel the replacement to keep editing, or close the copy and discard the edits to leave the dock alone.

For example, place two 18-inch cases in a 38-inch opening with the right case starting 19.5 inches from the left. Widen just the right case to 20 inches. Its right edge moves to 39.5 inches, beyond the opening even before adding tolerances or handling gaps.

![Two 18 inch cases fit a 38 inch opening. Widening the right copy to 20 inches at the same origin puts it 1.5 inches past the edge.](../../../assets/diagrams/dock-copy.svg)

The slot keeps its name and origin. Recheck its tolerances, contacts, latch, cable, removal path and access space. Those measurements reset to unknown when you replace the enclosure. The other stick and the separately saved enclosure keep their original values. **Undo** restores the previous slot and its measurements. Choose **Save dock** to keep the new arrangement.

## Work through a width example

Suppose two 18-inch cases can each extend another 1/16 inch to the right. Allow 1/8 inch at each end and 1/4 inch between the sticks. Assume the other side measurements are exact and include all projections.

| Distance from the left inside face | Inches |
| --- | ---: |
| First case origin | 0.125 |
| First case maximum right edge | 18.1875 |
| Second case origin | 18.4375 |
| Second case maximum right edge | 36.5 |
| Minimum usable width including the right gap | **36.625** |

That width only addresses the horizontal spacing in this example. Add any inward loss from the shelf itself. Check depth, headroom and removal separately.

## Verify the physical interface

Measure the rigid contact patches on both the stick and shelf. Enter their planes and rectangular footprints under **Rigid shelf support** and **Locating faces**. Matching planes need positive overlap. A soft pad may compress. Prototype the support with both controllers in place.

Under **Retention, USB and service**, record whether the dock latch engages, what happens to the cable during removal and where you need clear space for fingers, plugs and tools. A dock latch holds the case to the shelf. A separate lid latch holds the panel closed. Check that the lid can open without striking the cabinet or the neighboring stick.

Test release, cable strain relief, input mapping and reconnection with both controllers active. Inspect the actual build for sliding, lifting and stability under play. The planner cannot establish load capacity, latch strength or electrical compatibility.

[Save a dock, recover a previous arrangement or export a report](../../studio/saving-and-exporting/#dock-planner). [BYOAC's control portal](https://wiki.arcadecontrols.com/wiki/Controls) covers other swappable and modular approaches.
