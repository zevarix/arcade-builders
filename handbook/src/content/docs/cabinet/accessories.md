---
title: 'Cabinet accessories and edge trim'
description: 'Compare coin doors, reserve space for players and hardware, and estimate edge trim before ordering parts.'
sidebar:
  order: 4
---

Open a [cabinet in the studio](../planning/), then choose **Parts → Hardware**. Try **Single part → Working coin door → Add** on the worked upright. The faceplate covers more panel than the opening, and the cash box needs room behind it. Each of those measurements answers a different question.

## Compare coin doors

1. Choose **2D → Front**. The example has a **12 × 15 inch faceplate** around a **10 × 13 inch opening**. That leaves 1 inch on each edge. The four fastener centers are 11 inches apart across and 14 inches apart vertically. Each sits half an inch from the nearest two outside edges. The example hole diameter is 0.1875 inch.
2. Choose **Side** and turn on **Show spaces**. The mechanism extends 5 inches inward. **Extra box depth** adds 7 more, giving **12 inches inside**. Leave another 2 inches for the cable in this example. The 0.75 inch projection is on the player side. Check the 12 inch box removal path, lock access and left hinge swing separately.
3. Pick **Decorative coin face** in **Single part** and choose **Swap**. Review the proposed changes. The replica keeps the location and has no opening, fasteners or internal mechanism. To use a working credit switch, add an **Auxiliary button** with its own mounting measurements.
4. Swap to **Decorative service door**. The example restores the opening and fasteners for access, with a hinge and lock but no coin mechanism. **Undo** steps back through each swap.

![Front and side views distinguish the coin door frame, opening, four hole centers, mechanism, cash box and cable space.](../../../assets/diagrams/coin-door-depth.svg)

These example dimensions illustrate how the fields work. Check the supplier drawing, the actual sample and the panel before cutting. A working door needs one or two mechanisms. Set **Mounting method** independently for each design.

- **Surface** leaves the center intact. A **Rectangular opening** needs both dimensions. A **Round bore** needs a diameter.
- On a panel, enter **Fastener Ø** and a positive center spacing on one axis for a pair of holes. Enter both spacings for four. Clear the diameter and both spacings when there are no fasteners.
- **Freestanding**, **Interior** and **Floor** suppress panel operations. Recheck retained dimensions when switching back to a panel.

## Locate a part and inspect its space

Select a part in the list or tap it in the drawing while **Hardware** is open. Drag in 3D to orbit. Change **Location** and the center coordinates under **Placement** to move the part. **Duplicate part** makes an independent copy. Check its position before adding another.

- Across the front, back, deck, top or bottom, measure from the cabinet's outside left. On either side measure from the rear. Heights start at the underside of the shell base for the sides and back. Follow the front face upward from the base, the display slope from the ledge and the marquee from its lower edge.
- On the deck measure along the slope from the rear ledge. On top and bottom measure forward from the rear edge. **Inset** moves a part inward. **Projection** extends out from that position, and **Inside depth** extends in.
- For an interior part, locate the center from the left and the underside of the shell base. Set **From rear** to its back surface and **Toward front** to its depth. For a floor item, measure from the left and forward from the front of the base.

Red dashes trace the requested opening or bore. Crosses mark fastener centers. A dotted outline shows internal space. **Show spaces** adds amber outlines for measured allowances such as service travel and cabling. Switch between **Front**, **Side** and **Plan** to separate overlapping outlines. Try the 3D camera's **Left**, **Right** and **Back** views for hardware on the far side.

Leave missing measurements blank. Zero means you measured or intentionally allowed none. If a part is missing from the view, check its center, inset and reference face. A center alone cannot establish its footprint.

Open **Checks** on the selected item. **Conflict** identifies a potential overlap or incompatible measurements. **Unknown** identifies a missing input or a check the studio cannot resolve. **Note** gives context for your review. The checks use conservative boxes, including a left-hinge swing envelope up to 180°. Test actual motion, cable bends and tool access on a mockup.

## Try an editable set

Choose **Editable example**, then **Add set**. Confirm the list and review each new part. Existing parts stay in place. **Undo** removes the set together immediately after adding it. **Swap** resets the other fields to the new example, so check the location and measurements in the preview.

### Controls, tracking and player space

- Try **Two players and tracking bar**. Move each holster and pedal independently. Reserve space for the player, walkway and wheelchair approach. Use **One player without tracking** for a station that needs no bar or sensor.
- Place the [main display](../display-and-ventilation/) and its active image first. Enter eye height, minimum horizontal distance to the image center and any required screen border. The view shows the center sightline with spaces enabled. The checks also consider the image corners. Verify the tracking field and seated and standing sightlines in person.
- Try **Side pinball controls** or **Four-way control station**. Check reach, switch depth and wire clearance for each button, stick, spinner or trackball. Reach uses the horizontal distance to the nearest player station. A floor stand reserves storage and removal space separately from controls.

### Lighting and displays

- Compare **Unlit control and strip**, **Single-color lighting** and **Addressed lighting**. Set a color, strip length and group. All previews are static. **Reduce motion** records your preference. Profile and software mapping are optional.
- On a deck without a measured mount, a **Control light** can follow a control in **Controller snapshot**. Use manual placement on a mounted deck. Removing a light preserves the control and legend.
- Give each group one supply and, for addressed lights, one controller. Enter total current per light and the hardware capacities in amperes. Start channels at 1. For example, an item starting at 2 and using 12 channels occupies 2 through 13. The next free channel above it is 14. Check the actual equipment and wiring independently.
- Swap a **Kick graphic** for a **Kick display** or an **Illuminated panel**. Check the visible dimensions plus twice the bezel width against each outside dimension. Record retention, connectors, ventilation and removal direction. The primary display and marquee keep their settings.

### Audio, PC and utility hardware

- Start with **Stereo pair**. Adjust speaker centers and bores separately. A decorative grille can use surface mounting. Add an amplifier, volume control or subwoofer and check access behind each. The checks cover physical space and leave sound quality to listening tests.
- Use the whole computer under **Equipment**, or try **PC tray and components** for individual measurements. Enlarge the graphics card and check the cooler, cables, airflow and full path through the rear opening. Remove redundant equipment blocks if they occupy the same space.
- Try **USB and audio ports**. Measure flange, opening, plug access and internal cable space separately. Record the connector and cable route. Review power inlets against the hardware documentation and inspect any cup holder near electronics. A proximity check cannot establish electrical safety.

### Access and transport

Use **Handles and casters** to compare inside fastener clearance with the outside transport width. Add hinges, locks, latches and access covers individually. For a bottom support, subtract inset from loaded height to find how far it extends below the base. Compare that with the other supports and the adjustment range. Enter the load and rating **per item** in pounds.

The modeled floor sits below the shell base by the tallest known loaded support height in Parts or Review. Confirm missing heights before using sightlines or floor clearances.

Check the assembled size against passages entered in [Review](../planning/#check-a-doorway-before-moving-the-cabinet). Floor items and player spaces stay behind. Measure stripped configurations and tilted moves separately. Confirm load distribution, restraint and stability physically.

### Fit four locking casters

In **Parts → Hardware**, choose **Locking casters**. The preview lists every bottom foot or caster from Parts and each foot or caster contact from Review that would be replaced. **Cancel** keeps the current supports. **Fit four casters** replaces them together, leaving handles, pads, anchors and other hardware in place. Use **Undo** to restore the old supports or **Redo** to fit the set again.

The new centers start 3 inches from both adjacent edges. Choose **Plan** to see the four locations. Each starts as a center mark until you supply a footprint. In **Placement**, adjust **From left** and **From rear**. **Position on resize** keeps the distances to the selected corner. For example, if the base depth changes from 28 to 18.8157 inches, the front centers move from 25 to **15.8157 inches** from the rear. The rear centers stay 3 inches from the rear.

![Two front caster centers follow the moving base edge. The side view labels loaded height, inset and lift.](../../../assets/diagrams/caster-height.svg)

1. Select one caster. The proposed **Brake type** is **Wheel and swivel lock**. Match the actual hardware using **Wheel brake**, **No lock** or **Unknown** as appropriate. Older casters without a recorded type show **Unknown**.
2. Measure **Width**, **Along face**, **Inside depth**, **Loaded height** and **Inset**. Record the mounting method, hole spacing and retention separately. For example, a measured loaded height of 4 inches with a 0.25 inch inset adds **3.75 inches** of lift. With four matching supports on the worked upright, the front ledge rises from 34.5 to 38.25 inches and the 72 inch shell stands 75.75 inches tall before other projections.
3. Enter **Swivel clearance** as extra room on each side of the footprint. Add **Brake access** for the space beyond that needed to reach the lock. Inspect the outlines with **Show spaces**. Check the full sweep, access with the cabinet in place and actual transport projections separately.
4. If the four corners use matching hardware, choose **Copy to other casters**. Confirm which dimensions you want to replace. Blank values clear the corresponding measurements. Each caster keeps its own position, load, rating, evidence and ownership. Enter the applied load and rating per caster in pounds. Record the source and conditions in **Load evidence**.
5. Check **Budget** for the four hardware entries and **Export parts & trim** for brake types and measurements. Recheck playing height and transport clearance after changing supports. Review the restraint plan and actual floor contacts with the loaded cabinet. The drawing cannot establish load capacity, braking performance or stability.

## Estimate an edge run

Choose **Parts → Edge trim → Panel and edge**. Follow the arrow on a cabinet side. Ledge and controller edges run clockwise from rear left. A controller edge includes the next corner arc. Attach a controller to see its edges.

1. Choose **Edge band** or **T-molding**, a color, **Trim width** and **Stock thickness**. Compare the stock with the actual panel. Select **Bare** to leave an edge uncovered. **Clear edge** removes its saved entry.
2. On an 18 inch wide controller with 1 inch corner radii, the rear edge has **16 inches straight** plus a quarter circle of radius 1. The arc adds about **1.5708 inches**. Check **Minimum bend radius** against the corner.
3. Enter **Gap start** of 4 and **Gap length** of 2 inches. The two runs measure 4 and 11.5708 inches. Leave both gap fields blank for a continuous edge.
4. With 10 inch stock and 0.5 inch extra per join, the longer run needs one join. The total is 15.5708 inches of trim plus 0.5 inch. Add 10% waste to get about 17.6779 inches. Round up to **two 10 inch pieces**. Check the cut lengths and usable offcuts before buying. Leave stock length blank to see a continuous length estimate.

![A rear edge follows a rounded corner after a two-inch gap. A separate section shows slot width, depth and center from the outside face.](../../../assets/diagrams/trim-path-slot.svg)

Changing a finish alone creates no slot. For **T-molding**, enable **Request measured slot** only when you have the slot width, depth and center from the outside face. For example, a 0.0625 inch wide slot centered 0.375 inch into 0.75 inch stock leaves 0.34375 inch of material on either side. Slot depth runs in from the edge and needs a separate measurement. Check the actual molding, stock and tooling on scrap. Treat unresolved requests as unfinished.

## Save, print and price the design

Choose **Save cabinet** for a local revision. Use **File → Export cabinet JSON** for a portable copy and **File → Open cabinet JSON** to reopen it. After changing a mount or controller, check linked lights and detached edges again.

Choose **Export parts & trim** in Hardware or **Parts plan** in Edge trim. Open `cabinet-parts.html` and print it from your browser. Compare **Appearance and placement** with **Panel operations**, then check service space, lighting, edge runs, requested slots and unresolved items. The plan records measurements for review. Use a verified drawing for fabrication.

In [Budget](../../studio/budget/) choose **Cabinet** or **Combined**. Check the rows for each part and measured fastener. Mark reused items **Already owned or donated**. A detailed PC component replaces the whole-computer estimate. A tray alone leaves it in place. Player stations, walkways and approach space have no purchase rows.

An explicit edge entry replaces the full perimeter estimate for that controller or for **both cabinet sides**. Enter every edge you intend to cover. Trim rows use feet and already include the entered join and waste allowances. Review packs, supplied fasteners and shared offcuts before adding extra allowances.
