---
title: "Build an accessible enclosure"
description: "Plan a box that supports the controls and can be serviced."
sidebar:
  order: 5
---

Design the box around the mounted components, not only the visible layout. A portable controller should remain stable during play and allow repairs without tearing apart finished surfaces.

Use the [printable inspection plan](../assembly-plans/) to compare projected centers, support and access with the finished assembly.

## Start with the controller

In **Panel → Plan enclosure**, enter **Box height below panel** to see a flush box under the controls. Its outside dimensions follow the panel. Rotate it in 3D, then choose **Save enclosure** to keep the draft. Use [custom measurements](../../studio/saving-and-exporting/#refine-the-measurements) for slopes, wall stock, interior measurements or an offset panel.

## Record dimensions

Use the outside panel width and depth, the chosen joinery and actual wall thickness. For an illustrative rectangular box with full-width front and rear walls and sides between them, a width W, depth D and equal wall thickness t give two front/rear pieces of length W and two side pieces of length D − 2t. That relationship changes with rabbets, miters, overhangs or a different joint.

Set the interior height by the deepest installed part plus space for connectors, wire bend, base thickness and safe separation. The top-panel thickness in the studio is not the box height.

## Separate installed parts from clearance

![Side reference separating occupied equipment, required-empty clearance, and hard support versus a compressible pad](../../../assets/diagrams/enclosure-installed-space.svg)

Record the actual installed height and location of each rigid part, not just its mounting plate or visible opening. Mark the space that must stay empty for control travel, connector access, wire bend and service separately. A half-inch measured gap between occupied and required-empty bounds meets a chosen quarter-inch allowance **on that axis only**. It does not establish that the real parts fit or can be removed. Overlapping conservative bounding boxes indicate potential interference, not proof of a collision. Unknown height or placement is not zero clearance.

Record rigid contact faces and their shared footprint. A compressible or removable pad has separate thickness and removal/compression evidence; do not use it as a rigid placement datum. A USB connector, latch or trim is not automatically a structural support. Measured matching faces do not establish load capacity or retention strength.

In **Panel → Plan enclosure**, choose service access and preview the case and panel placement. Record [full panel layers](../../studio/saving-and-exporting/#add-panel-layers) and mounting contacts first. Then [enter the hardware, clearances and supports](../../studio/saving-and-exporting/#check-installed-hardware-and-supports). Compare the shaded and dotted outlines with the measurements on your own assembly. Hinge motion and removal paths still need a separate check before fabrication.

## Check the whole opening path

![An eight-inch hinged lid clears a cabinet lip at 0 and 90 degrees but strikes it near 45 degrees](../../../assets/diagrams/enclosure-service-sweep.svg)

Imagine an 8-inch lid, 0.5 inch thick, with the pivot at its rear top edge. A small cabinet lip begins 5.4 inches toward the player and 5.4 inches above that pivot. The lid clears the lip both closed and upright. At 45 degrees the lip sits in the lid’s path. Include any joystick bodies, buttons, fasteners and latch hardware that travel with the panel. On a built-in deck, include the cabinet overhangs that stay in place.

- **Closed.** Identify the rigid faces that support the lid. Record which side carries the latch and which carries its keeper. Check that the latch engages and you can reach the release with the lid down.
- **Opening.** Measure the pivot, opening stop and space for the moving hardware. Check cable slack, bend radius and strain relief through the whole motion. Record which connections must be disconnected first.
- **Open.** Check how the top stays open, where fingers could get pinched and whether tools can reach the parts you need to service. For a removable top, check the entire lift and removal path.

[Preview lid travel in 3D](../../studio/saving-and-exporting/#preview-lid-travel-in-3d) to inspect the measured path. Confirm the motion on the actual assembly, including the mechanism that holds the lid open.

### Check a removable top

![A diagonal lift carries an attached part through a fixed stop halfway between its starting and ending positions](../../../assets/diagrams/enclosure-removal.svg)

For the example above, enter **0 in** for X, **3 in** for Y and **2 in** for Z. Halfway through the movement the attached part has moved 1.5 inches toward the player and 1 inch up. It crosses the fixed stop even though both ends of the path are clear. A lift followed by a separate slide needs a separate review of each movement. The planner checks one straight path.

## Construction sequence

1. Establish a reference edge and mark the inside and outside faces.
2. Cut matching pairs using a safe, repeatable setup. Dry-fit the pieces, verify squareness and check the planned top and bottom fit.
3. Install or test any supports, threaded inserts, cable opening and PCB mounting before applying the final finish.
4. Dry-fit the actual controls, then check full travel and access to nuts, screws and terminals.
5. Complete the chosen joints and finish, allowing full cure. Attach rubber feet or another suitable stable base.

A removable bottom or hinged access panel simplifies maintenance. Route the USB cable or panel connector so moving the box does not pull on the PCB.

## Docking concept

For two portable controllers, decide a common external envelope and define actual measured tolerances. The shelf should support the cases, allow safe insertion/removal and include a mechanical retention solution separate from the USB connection. Prototype the latch and clearance before building the cabinet. Use **File → Plan dock** to [check the seated cases and each removal path](../../cabinet/modular-controls/) with the other controller still in place.

See [Slagcoin's box guide](https://www.slagcoin.com/joystick/box.html) and [BYOAC's construction portal](https://wiki.arcadecontrols.com/index.php/Building).
