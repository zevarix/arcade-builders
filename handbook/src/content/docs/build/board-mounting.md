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

## Fit a Pico or Pico H inside each stick

Choose **Raspberry Pi Pico R3** or **Raspberry Pi Pico H** for a first-generation, non-wireless RP2040 board. The Pico has two unpopulated pin rows and three debug pads. The Pico H has factory headers and a keyed three-pin debug connector. For each detachable stick, record the board and its cable space inside that enclosure. Check the [Wiring assignment](../../studio/wiring/) for that same player. A mounting position alone cannot establish the firmware or terminal assignments.

![The rear Micro-B socket sits between two mounting holes. A 9 mm pin and harness projection extends 2 mm past a 7 mm post.](../../../assets/diagrams/pico-placement.svg)

**Start with the component side up, USB at the rear.** Both profiles use a nominal **21 × 51 mm** outline. From the bare rear left corner, the four mounting centers use X **4.8 and 16.2 mm**, Y **2 and 49 mm**. The spacing is **11.4 × 47 mm**. Raspberry Pi specifies a **2.1 ± 0.05 mm** mounting drill. Measure each finished hole and check the fastener head, post seat and nearby leads before drilling the case.

**Locate USB sockets** shows the Micro-B axis at the middle of the bare rear edge, **10.5 mm** from the left. For example, place the board at **X 40, Y 50 mm** and turn it **90° clockwise**. The port faces right at **X 91, Y 60.5 mm**. Measure the socket projection in **Rear overhang** using its original edge. Reserve separate distances for the plug and cable bend on the right. Leave room to reach BOOTSEL and unplug the cable during removal.

**Check fitted components** locates the two 20-pin rows, spaced **17.78 mm** apart with **2.54 mm** pin pitch. On the unturned board, pins 1–20 run down the left at X **1.61 mm**, and pins 40–21 down the right at X **19.39 mm**. At the example turn they run across at **Y 51.61 and 69.39 mm**. The SWD debug edge faces left. If using a debug cable, add a separate measured clearance item for it.

Measure from the PCB underside to the lowest point with headers and harness fitted. A **9 mm** projection on a **7 mm** post extends **2 mm** beyond the mounting plane. Check clearance under every pin and support. Transfer the full projection to **Drop below PCB** and the total upper height including the **1 mm** board to **Rise from underside**. Worksheet readings are temporary. Leave missing dimensions blank. Both the Micro-B socket overhang and Pico H pin drop need positive measurements.

The geometry follows the [Raspberry Pi Pico datasheet, RP-008307-DS-3, chapter 2, figures 3 and 4](https://pip-assets.raspberrypi.com/categories/610-raspberry-pi-pico/documents/RP-008307-DS-3-pico-datasheet.pdf#page=7) and Raspberry Pi’s [non-wireless board and debug connector comparison](https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html#debug-connector-swd). The USB axis is a planning reference derived from the centered drawing. Verify the actual socket, solder, fitted connectors, standoffs and removal path on each assembly before cutting.

## Mount a board directly in a cabinet

Choose **Cabinet → Equipment → Devices → Add RP2040 board** for hardware fixed to the shell. Use the enclosure planner above for a board that travels with the removable controller. Enter each physical board once. Cabinet and enclosure placements stay independent. Check for duplicate purchases. For a board inside a mounted controller, **Wiring → Controller Studio → Hardware** lets you compare the installed PCB, encoder and USB path. Choose **Confirm same board** only after checking the hardware. A current link counts the board once in **Combined** budget. Boards fixed to the cabinet stay separate.

1. Match the revision and label each board. Enter **Left X** from the outside left of the shell, **Rear Y** from its rear and **Underside Z** from its floor. Use the lower face of the bare board for Z, even when a lead projects below it. The anchor stays at the rear left of the rotated outline.
2. Measure the assembled board, posts and cable spaces as above. **Locate USB sockets** shows each axis in shell coordinates. Check the nominal hole centers on the actual board. Choose **Place board**.
3. Check **Plan**, **Side** and **3D** with **Look inside**. Dashed bounds show minimum occupied space when dimensions are missing. A heavy red outline flags a board with a conflict or possible conflict. **Show spaces** reveals measured plug, bend and removal zones. Use **Equipment → Review** for conflicts, missing measurements, the required gap and tolerance. Hidden parts still count. An incomplete cable path can rule out a position without proving any other position fits.
4. Choose **Edit board** to move or replace it. Selecting another revision keeps its anchor and turn, resets the fitted measurements and loads that revision's available reference defaults. **Cancel** discards the draft. Use **Apply board changes**, then **Save cabinet**. The printable plan lists the positions, holes, socket axes and service measurements.

For example, with **¾ inch left stock**, a board anchored at **X 1 inch** leaves at most **¼ inch** on its left. A left-facing passthrough plug needing **½ inch** reaches into that stock even before you add any overhang or cable bend. Move the board to the right, then check the other edge. These are example measurements. Verify actual standoff support, connector seating, fasteners and removal on the build.

## Line up the sockets

Open **Locate USB sockets** below the mounting centers. In this top view the rear is up and the letters show USB types. Each short line crosses the bare edge on the socket axis. The red dot in the illustration marks one such crossing. Enter **Left X** and **Rear Y** to get the crossing coordinates from the assembly datum. They update as you move or turn the board. A socket can project past that point. Measure its actual face, height and the plug body before making an opening.

For example, place an Advanced 5.6E passthrough at **X 40 mm, Y 50 mm**. With no rotation, USB-B and USB-C both face right at X 136.30 mm. Their Y values are 66.256 and 80.256 mm. Turn the board 90° clockwise at the same anchor and both face the front at Y 146.30 mm. USB-C now comes first from the left at X 55.054 mm, followed by USB-B at X 69.054 mm. The axes remain **14 mm apart**. Check which sockets are actually fitted and whether adjacent plugs can seat together.

### Tell the two Minis apart

Look for a USB-A socket on the left. **Mini 7.5E file · passthrough** has this footprint and a rear USB-C axis 15.7 mm from the left. **Mini 7.0E · USB-C** has only the rear USB-C footprint, 12.6 mm from the left. Check the footprint even if a socket is missing. The four mounting holes match, but swapping boards shifts the rear axis **3.1 mm**.

**Check the H1 header height on the passthrough Mini.** The [component drawing and the assembly model](#check-the-header-height) give different pin positions. Replace the default rise and drop with measurements from the fitted board.

For example, anchor either board at **X 40 mm, Y 50 mm** and turn it 90° clockwise. USB-C now faces right at X 64 mm. Its Y coordinate is 65.7 mm for the passthrough board or 62.6 mm for the other Mini. Check **Locate USB sockets** after the swap. Remeasure component heights and cable space before relying on the new fit.

## Check fitted components

Open **Check fitted components** in either board editor. Measurements here describe the board in your hand. They clear when you change the board or close the editor. The comparison leaves the board placement, saved project and exports unchanged. Transfer the measured limits of the complete assembly to the main board fields yourself.

### Find the H1 header

For the Advanced, Basic and Mini breakouts, the H1 center follows the selected board and rotation. With no placement entered, it uses the rotated outline's rear left corner as zero. With both X and Y entered, it uses the assembly datum.

The [seven PCB files](#check-the-source) place a block of 20 pads at H1. Average those pad centers, subtract the minimum outline X and Y on layer 10, then multiply by 0.254 mm per canvas unit. All five Advanced and Basic files give **X 22.337, Y 41.677 mm** from the left and rear. The two Mini files give **X 37.000, Y 21.400 mm**. These rounded coordinates locate a footprint. Confirm the actual pins and harness before planning their access.

The corresponding placement files use a different origin. Check the H1 row in the [Advanced PT placement](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board%20-%20Passthrough/Hardware%20files/CPL%20-%20RP2040%20Advanced%20Breakout%20Board%20-%20Version%205.6%20-%20PT.csv) or the [Mini placement](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board/Hardware%20files/CPL%20-%20RP2040%20Mini%20Breakout%20Board%20v7.0E.csv). The Advanced and Basic rows give Mid X 22.34 and Mid Y 3.58 mm. The Mini rows give 37 and 2.6 mm. Use the PCB coordinates above for the editor's rear datum.

For example, an Advanced 5.6E PT at **X 40, Y 50 mm** turned clockwise 90° has its H1 center at **X 43.633, Y 72.337 mm**. The rotated X offset is 45.31 − 41.677 mm.

### Measure the seat and plug

![Pin rise starts at the PCB underside. Raising the header increases rise and shortens the projecting tail.](../../../assets/diagrams/board-header-stack.svg)

1. If the XFCN header is fitted, enter the measured bare PCB thickness and gap under its seating feet. Enter zero only for measured flush seating. The [A1 drawing](#check-the-header-height) gives **8.60 mm** nominal above the seat and **3.00 mm** below. On a 1.60 mm board with a 0.50 mm seating gap, the seat is 2.10 mm above the underside. The nominal tip rises **10.70 mm**, and the untrimmed tail projects **0.90 mm** below the board. A tail that ends inside the PCB needs separate review. Check the actual solder, leads and connector tolerances.
2. Compare the projection with **Rise**, **Drop** and **Standoff height**. For a connected harness, also measure from the underside to its highest point. If a reading exceeds the modeled rise, reserve the extra space. The worksheet does not infer any missing overall dimensions or modify the STEP defaults.
3. For a centered, flat post, compare the finished hole with the outside diameter of the bearing seat. A 5 mm seat over a 3.6 mm opening can cover at most **0.7 mm radially** beyond the opening. Check the inner bore, pads, edge, nearby parts, insulation and actual support separately.
4. On the Advanced 5.6E PT, check whether both USB-B and USB-C are fitted. For plug bodies that share a depth and height, measure each plug's projection from its socket axis **toward the other plug**. With the 14 mm nominal pitch, 8 mm and 7 mm projections overlap by **1 mm**. Measure at the widest shared section. Check the actual socket centers, insertion path and cable motion even if the projections leave a gap.

## Try a tight corner

Suppose your rotated board has **30 mm** between the populated edge and the front wall. Your plug needs 22 mm to insert and withdraw. You measure another 14 mm for the cable bend. With zero extra inset, the path needs 36 mm, so it crosses the wall by **6 mm**. Preview a move toward the rear, then recheck the other socket and every post. These are example measurements.

**You can spot this conflict before measuring the full assembly.** If the same 30 mm starts at the bare board edge, the cable still needs at least 36 mm. Any front overhang uses more of that space. Preview the installation and read the affected face in the board details, even if the drawing has no cable outline yet.

The planner checks the rotated outline and any known overhang, rise, drop, standoff size, plug, bend and removal distances against the measured interior and requested inset. The details list which measurements are still missing. Incomplete boxes stay unknown and have no outline. A conflict can rule out that position, but an empty conflict list cannot establish clearance. Complete the measurements to check for other obstructions.

The planner uses a box around the populated assembly, four square bounds around the posts, separate bands across each USB face for plug and bend, and a vertical removal box. Each band spans the full edge and populated height. If a plug is taller, a lead turns sideways or a tool approaches at an angle, add the extra clearance separately. For two fitted sockets on one edge, reserve enough room for both. Add other connectors and cable routes as measured parts or clearance items.

The [enclosure checks](../enclosure/) compare these bounds with measured interior limits, installed objects and projected control undersides. Two empty spaces may overlap. Unknown positions or component heights limit what can be checked. In **Lid travel and service**, assign the hardware to its actual mounting side and check the opening path. Try the real assembly before drilling. These checks cannot establish screw engagement, strength, electrical isolation, cable durability or a guaranteed fit.

## Change revisions

Select the saved board and change **Controller board**. The label, anchor, Z and rotation stay in place. Check the new hole centers. The populated dimensions reset to the new source defaults where available. Standoff, plug, bend and removal measurements clear. **Revert fields** cancels an unpreviewed change. After preview, use **Undo** or **Redo**. **Remove item** removes the board and all its generated spaces together.

If lid measurements lock the installation, review the prompt before clearing them. That action also removes motion and assignments. Save the enclosure or export its JSON to preserve the revised plan separately from the controller.

## Check the source

The seven breakout profiles use dimensional references from the [OpenStickCommunity register](../../reference/openstick-community/), Family 5, at [commit 99a8e6f](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d). The project READMEs credit TheTrain (2023, 2024) and, for Advanced 5.3E, n-i-x (2023) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the register for earlier PicoFightingBoard lineage and unresolved attribution. Arcade Builders converted coordinates, rotated them into assembly axes and simplified the geometry to boxes. The illustration is original.

| Source PCB | Socket edges at 0° | Populated model |
| --- | --- | --- |
| [Advanced 5.6E PT](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board%20-%20Passthrough/Source%20files/PCB%20-%20RP2040%20Advanced%20Breakout%20Board%20-%20Version%205.6%20-%20PT.json) | USB-A left, USB-B / C right | [5.6 PT STEP](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board%20-%20Passthrough/3D%20files/RP2040%20Advanced%20Breakout%20Board%20-%20Version%205.6%20-%20PT.step) |
| [Advanced 5.3E B](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board/Source%20files/RP2040%20Advanced%20Breakout%20Board%20-%20USB-B/PCB%20-%20RP2040%20Advanced%20Breakout%20Board%20v5.3E%20-%20USB-B.json) | USB-B right | Measure |
| [Advanced 5.3E C](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board/Source%20files/RP2040%20Advanced%20Breakout%20Board%20-%20USB-C/PCB%20-%20RP2040%20Advanced%20Breakout%20Board%20v5.3E.json) | USB-C right | Measure |
| [Basic 5.4E PT](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Basic%20Breakout%20Board/RP2040%20Basic%20Breakout%20Board%20-%20Passthrough/Source%20files/PCB%20-%20RP2040%20Basic%20Breakout%20Board%20-%20Passthrough%20v5.4E.json) | USB-A left, USB-C right | Measure |
| [Basic 5.4E](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Basic%20Breakout%20Board/RP2040%20Basic%20Breakout%20Board/Source%20files/PCB%20-%20RP2040%20Baisc%20Breakout%20Board%20v5.3E.json) | USB-C right | Measure |
| [Mini 7.5E PT file](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board%20-%20Passthrough/Source%20files/PCB%20-%20RP2040%20Mini%20Breakout%20Board%20v7.5E%20-%20PT.json) | USB-A left, USB-C rear | [Mini PT STEP](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board%20-%20Passthrough/3D%20print%20files/RP2040%20Mini%20Breakout%20Board%20v7.5E%20-%20PT.step) |
| [Mini 7.0E without PT](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board/Source%20files/PCB%20-%20RP2040%20Mini%20Breakout%20Board%20v7.0E.json) | USB-C rear | Measure |

PT means passthrough. Basic 5.4E has a file named 5.3E and the PT ordering notes also mention 5.3E. The Mini PT board text says **7.0E - PT** inside the 7.5E file. Match the actual outline and socket population before relying on the file.

**Top view in millimeters.** In each EasyEDA PCB file, measure from the minimum X and Y of the board outline on layer 10. Convert canvas units at 0.254 mm per unit. Use the four corner mounting pads for centers, twice their hole radius for bore and the USB footprint orientation for the edge.

- Advanced and Basic have a nominal **96.30 × 45.31 mm** outline. X centers are 4.176 and 92.138 mm, Y centers are 4.182 and 41.130 mm. Nominal bore is 3.602 mm.
- Both Mini files have a nominal **55 × 24 mm** outline. X centers are 2 and 53 mm, Y centers are 2 and 22 mm. Nominal bore is 2.05 mm.

**Socket evidence.** In each linked source PCB, use the midpoints of the paired shell pads, 5 and 6 for USB-A and USB-B or 13 and 14 for USB-C. Project that axis onto the corresponding edge. The table uses the rear edge as zero for both sides, or the left edge as zero for a rear socket. Values are rounded to 0.001 mm for comparing files. A dash means no such footprint in that file.

On narrow screens, scroll sideways to compare all five columns. Keyboard users can focus the socket table and press the left or right arrow key.

<div class="hardware-dimension-table" role="region" aria-label="USB socket positions in millimeters" tabindex="0">

| Unrotated PCB | USB-A left (mm) | USB-B right (mm) | USB-C right (mm) | USB-C rear (mm) |
| --- | ---: | ---: | ---: | ---: |
| Advanced 5.6E PT | 16.356 | 16.256 | 30.256 | — |
| Advanced 5.3E B | — | 22.956 | — | — |
| Advanced 5.3E C | — | — | 22.857 | — |
| Basic 5.4E PT | 29.056 | — | 22.857 | — |
| Basic 5.4E | — | — | 22.857 | — |
| Mini 7.5E PT file | 12.000 | — | — | 15.700 |
| Mini 7.0E without PT | — | — | — | 12.600 |

</div>

The PCB files establish footprint axes. They leave socket mating heights, actual wall openings and fitted plug sizes to the builder. The planner still reserves full edge bands for clearance.

### Check the 7.0E file without passthrough

The [repository index](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/README.md) labels this Mini 7.3E. The [board history](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board/README.md#revision-history), PCB text and manufacturing files agree on **7.0E**. The planner supports that specific file. It leaves 7.3E unverified. Keep the enclosure JSON with the matching editor version if sharing with someone using an older build.

- In the [Gerber archive](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board/Hardware%20files/Gerber%20-%20RP2040%20Mini%20Breakout%20Board%20v7.0E.zip), tool T06 in `Drill_PTH_Through.DRL` lists the four 2.050 mm corner drills. T05 lists two smaller holes. Keep these separate when counting standoffs. A drill size alone cannot establish the finished plated opening, post diameter or post height.
- In the same file, the two pairs of USB-C slots lie at X 8.275 and 16.925 mm. Their midpoint is 12.600 mm. The [assembly placement file](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board/Hardware%20files/CPL%20-%20RP2040%20Mini%20Breakout%20Board%20v7.0E.csv) gives the same **Mid X** for USB1. The [passthrough placement file](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board%20-%20Passthrough/Hardware%20files/CPL%20-%20RP2040%20Mini%20Breakout%20Board%20v7.5E%20-%20PT.csv) gives 15.700 mm instead.
- The [7.0E parts list](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board/Hardware%20files/BOM%20-%20RP2040%20Mini%20Breakout%20Board%20v7.0E.csv) shows USB1 (C2765186) and a 20-pin header H1. The [PT parts list](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board%20-%20Passthrough/Hardware%20files/BOM%20-%20RP2040%20Mini%20Breakout%20Board%20v7.5E%20-%20PT.csv) also includes USB-A at U1 (C42425). A common socket part number cannot establish the same position or populated envelope.

The Mini 7.0E design is based on the RP2040 Advanced Breakout board from the GP2040-CE project. Copyright 2023 [TheTrain](https://github.com/TheTrainGoes) and based on the original work by [n-i-x](https://github.com/n-i-x). [Licensed under CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Arcade Builders uses the converted outline bounds, mounting centers and projected socket axis. The [original attribution](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board/README.md#attribution) accompanies the board design.

### Measure the populated board

Use the matching bill of materials to identify what is actually installed. Check the highest part above the underside and the lowest solder tail below it, then measure overhangs on all four edges. Include any substituted components. Keep loose cables out of these readings.

- **Advanced 5.3E** — check USB1 against [USB-B C397338](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board/Hardware%20files/RP2040%20Advanced%20Breakout%20Board%20-%20USB-B/BOM%20-%20RP2040%20Advanced%20Breakout%20Board%20v5.3E%20-%20USB-B.csv) or [USB-C C2765186](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board/Hardware%20files/RP2040%20Advanced%20Breakout%20Board%20-%20USB-C/BOM%20-%20RP2040%20Advanced%20Breakout%20Board%20v5.3E.csv). Inspect the four terminal blocks CN1–CN4 and headers H1 and H2 on either assembly.
- **Basic 5.4E** — compare [without PT](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Basic%20Breakout%20Board/RP2040%20Basic%20Breakout%20Board/Hardware%20files/BOM%20-%20RP2040%20Baisc%20Breakout%20Board%20v5.4E.csv) and [with PT](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Basic%20Breakout%20Board/RP2040%20Basic%20Breakout%20Board%20-%20Passthrough/Hardware%20files/BOM%20-%20RP2040%20Basic%20Breakout%20Board%20-%20Passthrough%20v5.4E.csv). Check H1, CN12 and USB1 on both. The PT list adds USB-A at U9. Verify its left overhang separately.

On passthrough boards, check the C42425 USB-A socket at U5 on Advanced 5.6E, U9 on Basic 5.4E or U1 on Mini 7.5E. In the linked PCB files, contacts 1–4 sit on the top surface and shell tabs 5–6 go through the board. Check the tab ends and solder below the board as well as the socket overhang.

**STEP defaults.** Compare the solid assembly extrema with the bare slab in the same file. Round outward to 0.01 mm. Advanced PT rises 12.50 mm, drops 2.40 mm and extends 0.59 mm left and 2.77 mm right. Mini PT rises 9.10 mm, drops 2.40 mm and extends 1.09 mm left and 4.82 mm rearward. Other edges are flush in those models. Check the populated sample and replace these values as needed. No manufacturing tolerances, physical trials, standoff dimensions or cable lengths are assumed.

### Check the header height

All seven parts lists, including [Advanced 5.6E PT](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board%20-%20Passthrough/Hardware%20files/BOM%20-%20RP2040%20Advanced%20Breakout%20Board%20-%20Version%205.6%20-%20PT.csv), identify H1 as XFCN PZ254V-12-20P (C492427). Check what was fitted. Some builds omit this 20-pin header.

1. In [XFCN drawing A1, June 4, 2024](https://www.xfconn.com/uploads/soft/20240711/4-240G115431Ea.pdf#page=1), the 2 × 10 header has a 2.50 mm insulator and a 6.1 ± 0.20 mm mating pin. That gives **8.60 mm nominal above the seat**. Both the [manufacturer product listing](https://www.xfconn.com/Product/1761.html) and the [supplier listing](https://www.lcsc.com/product-detail/C492427.html) give 6 mm for the pin. This falls within the drawing tolerance. The worksheet uses the drawing nominal. Keep the drawing and listing separate.
2. In the Mini PT STEP above, the H1 placement uses point `#76` at Z 1.60 mm. A pin tip at `#63016` is 7.50 mm higher, placing it **9.10 mm above the PCB underside**. The model places the lower end at `#63248`, 4.00 mm below the placement plane. XFCN shows a 3.0 ± 0.20 mm tail below the seat.
3. For a flush header on a 1.60 mm board, the nominal drawing gives **1.60 + 2.50 + 6.10 = 10.20 mm** from the underside to the pin tip. That is 1.10 mm above the model. This example covers one component. Measure both sides of the whole assembly and check the connected harness separately before accepting the clearances.
