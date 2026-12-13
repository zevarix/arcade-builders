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

## Keyboard-only editing

To edit a controller without a pointer:

1. Tab through the page until focus reaches the control list or canvas.
2. Tab to a component in the control list and activate it.
3. Use an arrow key to move the focused component. Hold Shift while pressing an arrow key for a larger movement.
4. Open the inspector with the keyboard and enter the X and Y center measurements for precise placement.
5. To remove the component, focus **Remove** in the inspector. The control is removed, while the rest of the design and any other group members remain in place.
6. Use undo or redo to reverse or restore a design change, or save JSON to keep a permanent backup.

For group changes, select the group in the Groups inspector and use the same arrow-key and measurement controls. The group translates together; layout presets can realign only the action buttons in that group.

Keyboard support is limited to the controls documented above. Layout previews, dragging, pointer-only gestures and screen-reader operation are not covered by this workflow. The app does not announce a screen-reader-compatible model of every canvas position.

## Remove safely

Click the small × beside the selected control, or use **Remove** in the inspector. This deletes only the selected control, not the group. To keep a control but detach it from a group, uncheck its group membership instead.

Undo and redo operate on design changes. They are available for accidental removal, group edits, and movements in the current editor session. Save a JSON backup before major changes; history is not a permanent revision archive.

## A practical check

Add a button, change its color, duplicate it, move the duplicate, then undo. Switch to Hole centers and confirm the diameter you entered. Next read [groups and presets](../groups-and-layouts/).
