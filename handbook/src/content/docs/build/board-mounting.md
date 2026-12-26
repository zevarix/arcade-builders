---
title: "Place an RP2040 controller board"
description: "Measure a controller board, its mounting posts, the plug and cable route and the space needed to remove it."
sidebar:
  order: 6
---

A board can clear the wall while the USB plug hits it. Start with the board in hand, a plug you actually use and the matching screws and standoffs.

## Place the board

1. In **Panel → Plan enclosure**, open **Custom measurements**. Record the assembly datum, the usable interior and the panel position. Preview measurements. Complete layer and clamp measurements before adding hardware.
2. In **Hardware, clearance and supports**, choose **Installation item → Add RP2040 board**. Match the revision, USB socket and passthrough option. Give each board a distinct label.
3. Choose the clockwise turn as seen from above. Enter **Left X** and **Rear Y** for the rear left corner of the rotated bare outline. X increases rightward and Y toward the player. Enter **Underside Z** above the assembly datum. Check the four displayed hole centers against your sample.
4. Measure from the underside up to the highest part and down to the lowest lead. Rise includes the PCB. Record any overhang beyond each **unrotated** edge. Enter zero only where you have verified a flush edge. Measure one standoff's diameter and height if all four match. For unequal posts, leave those fields blank and add individual measured parts.
5. Enter the space needed to connect and unplug the cable, then the extra space the bend occupies beyond it. Repeat for a passthrough socket. Measure how far the board must lift for removal. Blank values stay unknown.
6. Choose **Preview measurements**. A heavy outline marks a potential conflict. The item list and detail text identify the affected parts. Save the enclosure, then switch to **3D** and choose **Inspect**. Use a matching controller revision.

![A board turns clockwise. Its right socket now faces the player. The plug and cable need two separate spaces.](../../../assets/diagrams/board-port-path.svg)

## Line up the sockets

Open **Locate USB sockets** below the mounting centers. In this top view the rear is up and the letters show USB types. Each short line crosses the bare edge on the socket axis. The red dot in the illustration marks one such crossing. Enter **Left X** and **Rear Y** to get the crossing coordinates from the assembly datum. They update as you move or turn the board. A socket can project past that point. Measure its actual face, height and the plug body before making an opening.

For example, place an Advanced 5.6E passthrough at **X 40 mm, Y 50 mm**. With no rotation, USB-B and USB-C both face right at X 136.30 mm. Their Y values are 66.256 and 80.256 mm. Turn the board 90° clockwise at the same anchor and both face the front at Y 146.30 mm. USB-C now comes first from the left at X 55.054 mm, followed by USB-B at X 69.054 mm. The axes remain **14 mm apart**. Check which sockets are actually fitted and whether adjacent plugs can seat together.

## Try a tight corner

Suppose your rotated board has **30 mm** between the populated edge and the front wall. Your plug needs 22 mm to insert and withdraw. You measure another 14 mm for the cable bend. With zero extra inset, the path needs 36 mm, so it crosses the wall by **6 mm**. Preview a move toward the rear, then recheck the other socket and every post. These are example measurements.

The planner uses a box around the populated assembly, four square bounds around the posts, separate bands across each USB face for plug and bend, and a vertical removal box. Each band spans the full edge and populated height. If a plug is taller, a lead turns sideways or a tool approaches at an angle, add the extra clearance separately. For two fitted sockets on one edge, reserve enough room for both. Add other connectors and cable routes as measured parts or clearance items.

The [enclosure checks](../enclosure/) compare these bounds with measured interior limits, installed objects and projected control undersides. Two empty spaces may overlap. Unknown positions or component heights limit what can be checked. In **Lid travel and service**, assign the hardware to its actual mounting side and check the opening path. Try the real assembly before drilling. These checks cannot establish screw engagement, strength, electrical isolation, cable durability or a guaranteed fit.

## Change revisions

Select the saved board and change **Controller board**. The label, anchor, Z and rotation stay in place. Check the new hole centers. The populated dimensions reset to the new source defaults where available. Standoff, plug, bend and removal measurements clear. **Revert fields** cancels an unpreviewed change. After preview, use **Undo** or **Redo**. **Remove item** removes the board and all its generated spaces together.

If lid measurements lock the installation, review the prompt before clearing them. That action also removes motion and assignments. Save the enclosure or export its JSON to preserve the revised plan separately from the controller.

## Check the source

These are dimensional references from the [OpenStickCommunity register](../../reference/openstick-community/), Family 5, at [commit 99a8e6f](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d). The project READMEs credit TheTrain (2023, 2024) and, for Advanced 5.3E, n-i-x (2023) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the register for earlier PicoFightingBoard lineage and unresolved attribution. Arcade Builders converted coordinates, rotated them into assembly axes and simplified the geometry to boxes. The illustration is original.

| Source PCB | Socket edges at 0° | Populated model |
| --- | --- | --- |
| [Advanced 5.6E PT](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board%20-%20Passthrough/Source%20files/PCB%20-%20RP2040%20Advanced%20Breakout%20Board%20-%20Version%205.6%20-%20PT.json) | USB-A left, USB-B / C right | [5.6 PT STEP](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board%20-%20Passthrough/3D%20files/RP2040%20Advanced%20Breakout%20Board%20-%20Version%205.6%20-%20PT.step) |
| [Advanced 5.3E B](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board/Source%20files/RP2040%20Advanced%20Breakout%20Board%20-%20USB-B/PCB%20-%20RP2040%20Advanced%20Breakout%20Board%20v5.3E%20-%20USB-B.json) | USB-B right | Measure |
| [Advanced 5.3E C](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board/Source%20files/RP2040%20Advanced%20Breakout%20Board%20-%20USB-C/PCB%20-%20RP2040%20Advanced%20Breakout%20Board%20v5.3E.json) | USB-C right | Measure |
| [Basic 5.4E PT](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Basic%20Breakout%20Board/RP2040%20Basic%20Breakout%20Board%20-%20Passthrough/Source%20files/PCB%20-%20RP2040%20Basic%20Breakout%20Board%20-%20Passthrough%20v5.4E.json) | USB-A left, USB-C right | Measure |
| [Basic 5.4E](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Basic%20Breakout%20Board/RP2040%20Basic%20Breakout%20Board/Source%20files/PCB%20-%20RP2040%20Baisc%20Breakout%20Board%20v5.3E.json) | USB-C right | Measure |
| [Mini 7.5E PT file](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board%20-%20Passthrough/Source%20files/PCB%20-%20RP2040%20Mini%20Breakout%20Board%20v7.5E%20-%20PT.json) | USB-A left, USB-C rear | [Mini PT STEP](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board%20-%20Passthrough/3D%20print%20files/RP2040%20Mini%20Breakout%20Board%20v7.5E%20-%20PT.step) |

PT means passthrough. Basic 5.4E has a file named 5.3E and the PT ordering notes also mention 5.3E. The Mini PT board text says 7.0E. Match the actual outline and socket population before relying on the file. The non-PT Mini has conflicting revisions and is excluded.

**Top view in millimeters.** In each EasyEDA PCB file, measure from the minimum X and Y of the board outline on layer 10. Convert canvas units at 0.254 mm per unit. Use the four corner mounting pads for centers, twice their hole radius for bore and the USB footprint orientation for the edge.

- Advanced and Basic have a nominal **96.30 × 45.31 mm** outline. X centers are 4.176 and 92.138 mm, Y centers are 4.182 and 41.130 mm. Nominal bore is 3.602 mm.
- Mini PT has a nominal **55 × 24 mm** outline. X centers are 2 and 53 mm, Y centers are 2 and 22 mm. Nominal bore is 2.05 mm.

**Socket evidence.** In each linked source PCB, use the midpoints of the paired shell pads, 5 and 6 for USB-A and USB-B or 13 and 14 for USB-C. Project that axis onto the corresponding edge. The table uses the rear edge as zero for both sides, or the left edge as zero for a rear socket. Values are rounded to 0.001 mm for comparing files. A dash means no such footprint in that file.

| Unrotated PCB | USB-A left (mm) | USB-B right (mm) | USB-C right (mm) | USB-C rear (mm) |
| --- | ---: | ---: | ---: | ---: |
| Advanced 5.6E PT | 16.356 | 16.256 | 30.256 | — |
| Advanced 5.3E B | — | 22.956 | — | — |
| Advanced 5.3E C | — | — | 22.857 | — |
| Basic 5.4E PT | 29.056 | — | 22.857 | — |
| Basic 5.4E | — | — | 22.857 | — |
| Mini 7.5E PT file | 12.000 | — | — | 15.700 |

The PCB files establish footprint axes. They leave socket mating heights, actual wall openings and fitted plug sizes to the builder. The planner still reserves full edge bands for clearance.

**STEP defaults.** Compare the solid assembly extrema with the bare slab in the same file. Round outward to 0.01 mm. Advanced PT rises 12.50 mm, drops 2.40 mm and extends 0.59 mm left and 2.77 mm right. Mini PT rises 9.10 mm, drops 2.40 mm and extends 1.09 mm left and 4.82 mm rearward. Other edges are flush in those models. Check the populated sample and replace these values as needed. No manufacturing tolerances, physical trials, standoff dimensions or cable lengths are assumed.
