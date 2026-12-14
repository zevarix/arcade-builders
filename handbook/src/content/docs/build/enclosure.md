---
title: "Build an accessible enclosure"
description: "Plan a box that supports the controls and can be serviced."
sidebar:
  order: 5
---

Design the box around the mounted components, not only the visible layout. A portable controller should remain stable during play and allow repairs without tearing apart finished surfaces.

## Record dimensions

Use the outside panel width and depth, the chosen joinery and actual wall thickness. For an illustrative rectangular box with full-width front and rear walls and sides between them, a width W, depth D and equal wall thickness t give two front/rear pieces of length W and two side pieces of length D − 2t. That relationship changes with rabbets, miters, overhangs or a different joint.

Set the interior height by the deepest installed part plus space for connectors, wire bend, base thickness and safe separation. The top-panel thickness in the studio is not the box height.

## Separate installed parts from clearance

![Side reference separating occupied equipment, required-empty clearance, and hard support versus a compressible pad](../../../assets/diagrams/enclosure-installed-space.svg)

Record the actual installed height and location of each rigid part, not just its mounting plate or visible opening. Mark the space that must stay empty for control travel, connector access, wire bend and service separately. A half-inch measured gap between occupied and required-empty bounds meets a chosen quarter-inch allowance **on that axis only**. It does not establish that the real parts fit or can be removed. Overlapping conservative bounding boxes indicate potential interference, not proof of a collision. Unknown height or placement is not zero clearance.

Record rigid contact faces and their shared footprint. A compressible or removable pad has separate thickness and removal/compression evidence; do not use it as a rigid placement datum. A USB connector, latch or trim is not automatically a structural support. Measured matching faces do not establish load capacity or retention strength.

The current enclosure planner shows measured reference outlines. Installed-volume and hard-contact calculations are being developed internally; these new measurement fields, persistence, and hinge motion checks are not yet available in the editor. Verify the actual components and access paths before fabrication.

## Construction sequence

1. Establish a reference edge and mark the inside and outside faces.
2. Cut matching pairs using a safe, repeatable setup. Dry-fit the pieces, verify squareness and check the planned top and bottom fit.
3. Install or test any supports, threaded inserts, cable opening and PCB mounting before applying the final finish.
4. Dry-fit the actual controls, then check full travel and access to nuts, screws and terminals.
5. Complete the chosen joints and finish, allowing full cure. Attach rubber feet or another suitable stable base.

A removable bottom or hinged access panel simplifies maintenance. Route the USB cable or panel connector so moving the box does not pull on the PCB.

## Docking concept

For two portable controllers, decide a common external envelope and define actual measured tolerances. The shelf should support the cases, allow safe insertion/removal and include a mechanical retention solution separate from the USB connection. Prototype the latch and clearance before building the cabinet. Arcade Builders does not yet model this docking structure.

See [Slagcoin's box guide](https://www.slagcoin.com/joystick/box.html) and [BYOAC's construction portal](https://wiki.arcadecontrols.com/index.php/Building).
