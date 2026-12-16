---
title: "Plan an arcade cabinet"
description: "Define the enclosure, controls and service strategy before cutting."
sidebar:
  order: 1
---

In the [studio](../../../), choose **File → New cabinet**. **Use worked example** opens an upright you can rotate. **Start blank** leaves the measurements unknown. Choose **Include current controller** to keep a snapshot of the panel alongside the shell. Switch between **Controller** and **Cabinet** in the toolbar to work on either one. Each has its own undo history.

## Shape an upright

The example is 38.5 inches wide, 28 deep and 72 high. Try these edits to see which dimensions depend on each other.

1. Under **Shell**, change **Left stock** or **Right stock**. The example starts with ¾ inch on each side, leaving 37 inches inside. Leave a thickness blank to keep the inside width unknown.
2. Choose **2D → Side**. Drag a point or choose its name under **Profile stations** and edit the highlighted field. Depths run forward from the rear and heights start at the floor. If the profile crosses itself, the studio keeps the previous outline.
3. Enter **Section height from floor** to see where a horizontal line falls inside the side outline. The readout lists each span separately. Leave space for rails and hardware.
4. Use **Front** to check width and height, **Plan** to check footprint, and **3D** to orbit the two sides. The highlighted surface marks the control ledge. The shell leaves mounting hardware, display, controller placement and cut lists for separate planning.

### Set the playing angle

![A 12 inch horizontal run drops 1.5 inches toward the player, giving a pitched mount of 7.13 degrees](../../../assets/diagrams/controller-pitch.svg)

The example drops from 36 inches at the rear to 34.5 at the player edge. A 12-inch **Horizontal run** with that drop measures **12.0934 inches along the slope**. Change **Front height** to calculate the angle, or edit **Pitch (°)** to calculate the front height from the rear height and run. Positive pitch slopes down toward the player. Enter zero for a level ledge or clear the pitch to leave the front height unresolved. The example illustrates a choice you can try on a mockup.

The diagram shows how a case with parallel faces follows the ledge. If the case has its own wedge, measure the playing surface separately. Check the slope and wrist position with the actual controller in place.

## Keep your work

Choose **Save cabinet** or **File → Save cabinet** to save on this device. Use **Revisions** to restore an earlier local save, then save again to make it current. **File → Export cabinet JSON** gives you a portable copy. To reopen it, switch to Cabinet and choose **File → Open cabinet JSON**. Keep a separate controller project archive for local image files.

Editing the controller keeps the original cabinet snapshot intact. **Source changed** lets you compare it with the current panel. Choose **Use current controller** and confirm only when you want to replace the snapshot.

## Set requirements

Decide on upright, bartop or pedestal. Record the available floor space, doorway width, transport path, player count, playing height and intended display. Start with the measured display and controls, then lay out the surrounding structure. A monitor's diagonal is not its outside width.

Mock up control height, viewing angle and stance. For separate portable sticks, create a temporary shelf sized to the actual cases. Avoid designing a narrow cabinet before knowing how much control space two people need.

## Plan the control deck

Switch back to **Controller**. For a built-in panel, open **File → Plan enclosure** and choose **Fixed cabinet deck**. If the cabinet itself supports the panel, choose **Cabinet-provided support** under **Case geometry**. You can plan a fixed deck without designing a portable box or dock.

Choose **Service access** separately. For a hinged top, record the pivot, latch locations and cable path on your workshop drawing. Check the entire opening motion against the bezel and surrounding structure on a mockup. The planner records the access method without certifying hinge clearance or latch strength. See [opening and service space](../../build/enclosure/) and [the enclosure workflow](../../studio/saving-and-exporting/#enclosure-planner).

For independent controller boxes, use the [modular and dockable controls guide](../modular-controls/) to plan the shelf around the measured cases.

## Structural decisions

A stable cabinet needs a suitable base, secure joints, support for the display, safe edges and resistance to tipping. Plan for appropriate anchoring or anti-tip restraint, particularly around children. The display bracket and its structural support must be rated for the actual load and mounting arrangement.

Plan access to the computer, connections, fans, display mount and control wiring. Use removable panels or service doors that cannot accidentally fall or expose hazards. Leave room to extract the largest serviceable component.

## Next steps

Produce a separate measured side profile and joinery plan before ordering sheet goods. Establish a reference dimension and cross-check it against every shelf and opening. Never scale a photo and assume it is a reliable construction drawing.

The [BYOAC basics](https://wiki.arcadecontrols.com/index.php/Basics) and [building portal](https://wiki.arcadecontrols.com/index.php/Building) are excellent starting points for cabinet types and construction decisions.
