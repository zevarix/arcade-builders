---
title: "Workspace and canvas"
description: "Use the measured top-down editor, inspector and themes."
sidebar:
  order: 1
---

The studio is the working surface where you design the controller's top panel. It is not a photo editor: each control has an identity, physical dimensions and measured coordinates.

## The interface

- The left navigation contains the product identity and appearance settings.
- The layout area displays the panel and its controls. **Appearance** shows colors; **Hole centers** shows the planned circular openings; **Underside clearance** shows measured rectangular projections, thickness/recess advisories and possible conflicts.
- The toolbar switches inches and millimeters, sets grid snapping and toggles the one-inch reference grid.
- The right inspector (below the drawing on narrow screens) has independently collapsible Enclosure, Components, Arrangement and Selected component sections. Select their headers to expand or collapse them; the browser remembers your choices. Enclosure and Arrangement start collapsed, while Components and Selected component start open. Face and rim colors are at the top of the selected component section. Selecting a different control or adding one opens that section.
- The project actions open or save JSON and export drawings and plans.

## Name the layout

Enter a Layout title at the top of the studio. The name is saved with the design, can be undone, and is used in download filenames and the PDF plan. Leave it blank for an untitled design.

## Set the panel

Enter width and depth from the intended outside top-panel dimensions. Thickness and corner radius describe the top piece, not the entire controller box. Resizing the panel leaves controls at their existing coordinates; they may now extend outside it. Inspect the warnings instead of assuming a resize fixes the layout.

## Coordinates

X is measured from the left edge, and Y from the rear edge toward the player. Both refer to the center of the component. Units are for display and entry; the model stores inches internally. Converting the display to millimeters does not resize your parts.

## Appearance

Choose a Zevarix Themes palette, then use the same sliding Light/Dark control as the handbook. On the first visit the studio follows the device color preference. Choosing a mode saves it for later visits. Changing the palette does not change your chosen mode or the design. Studio and handbook appearance preferences are saved separately; wood, trim and control colors belong to your design.

The visual warnings identify configured circular overlap or edge problems. The separate underside projection checks only entered rectangular footprints for overlapping or touching projections and panel-outline conflicts. Missing footprints or heights remain unknown; this does not establish three-dimensional fit or enclosure clearance. Read [panel and mounting](../../build/panel-and-mounting/) before building.
