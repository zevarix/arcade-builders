---
title: "Components and positioning"
description: "Add, duplicate, edit, move and remove controls."
sidebar:
  order: 2
---

The **Controls** section offers joystick, action button and auxiliary button components. These are generic planning objects rather than a manufacturer parts catalog.

## Add and edit

Use the appropriate add button to insert a component. Select it in the list or on the canvas. The inspector exposes its name, X/Y center, outer diameter, hole diameter, face color and rim color.

Set the outer diameter to the actual visible envelope rather than assuming it equals the mounting hole. A 30 mm designation may describe a hole even when the flange is wider. Set the hole from the component's drawing or a test fit.

Duplicate creates a separate component that can be changed independently. It does not automatically join the original's group.

## Move accurately

Drag a component with a pointer, or focus it and use the arrow keys. Shift + arrow moves in larger increments. Grid snap applies to pointer movement. For precise measurements, enter X and Y in the inspector. A grouped component moves its group when you change its center.

## Remove safely

Click the small × beside the selected control, or use **Remove** in the inspector. This deletes only the selected control, not the group. To keep a control but detach it from a group, uncheck its group membership instead.

Undo and redo operate on design changes. They are available for accidental removal, group edits, and movements in the current editor session. Save a JSON backup before major changes; history is not a permanent revision archive.

## A practical check

Add a button, change its color, duplicate it, move the duplicate, then undo. Switch to Hole centers and confirm the diameter you entered. Next read [groups and presets](../groups-and-layouts/).
