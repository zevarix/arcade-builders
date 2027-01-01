---
title: 'Bartops and player stations'
description: 'Measure a counter, compare one and two players, test seated reach and keep the center stations from a four-player deck.'
sidebar:
  order: 5
---

In the [studio](../../../), choose **File → New cabinet**. Set **Cabinet form** to **Bartop**, leave **Include current controller** off and choose **Use worked example**. Start in inches to follow the measurements below. Each example is editable. Leave an unmeasured dimension blank.

## Fit the counter

The shell is 30 inches wide, 19 deep and 26 high. Its underside sits on the counter. Open **Shell → Size → Support and clearance** and compare the site with the example.

- **Surface height** is 32 inches above the floor. Changing it moves the cabinet relative to the players. The shell stays 26 inches tall.
- **Bearing width** and **Bearing depth** describe the area supporting the base. The example centers the base on a 34 by 21 inch support. With **Front overhang** at zero, the front edges align. That leaves 2 inches on each side and 2 behind. Enter 1 to see the base project an inch past the front. Enter −1 to set it back an inch.
- **Available width** and **Available depth** describe the usable tabletop, 36 by 24 inches here. Compare the full operating footprint, including projecting hardware, in **2D → Plan**. Measure the legs, underside and wall distance separately.
- **Behind shell** is 5 inches. The example needs 2 inches for a cable bend, 3 for ventilation and 6 for a service pull. The largest allowance is 6 inches, so service is **1 inch short**. Check that the plug, vent and removal path can actually share that space.

![A 19 inch bartop rests on a counter, with the playing edge measured from the floor.](../../../assets/diagrams/bartop-datum.svg)

In **2D → Side**, follow the ledge from 6 inches above the counter at the rear down to 5 at the front. Its 10 inch horizontal run gives about 10.05 inches of sloped depth. An integrated top sits flush, putting the playing edge 32 + 5 = **37 inches** above the floor. The removable panel adds 0.75 inch measured perpendicular to the slope. Its vertical contribution is about 0.746 inch, giving **37.75 inches** at the front, rounded. Check the playing edge under **Shell → Players**.

## Compare panels on one shell

1. Subtract the two 0.625 inch sides from 30 inches. The shared deck starts at **28.75 inches** wide. Each player gets a joystick and six buttons. Select each **Player** and read **Panel and selected player** for shoulder spacing, reach and control overlaps.
2. Save the cabinet. Choose **One player** in **Station layout**, then **Use layout**. Review the changes and choose **Replace layout**. This resets the entire shared deck, including badges and assignments. The shell and display stay in place. The new station has one joystick and eight buttons.
3. Under **Shared deck**, change **Panel mounting** from **Integrated** to **Removable** to compare the panels at the same playing height. Verify alignment stops, fasteners, unplug space and the path out. For a separate controller with a lid or dock, use [Mount](../modular-controls/) and check the lid and removal paths. Keep the arrangements in separate revisions to avoid counting two decks on one ledge.
4. In [Equipment](../display-and-ventilation/), compare the 22 by 13 by 2 inch display housing with the 21 by 12 inch bezel opening. Inspect both speaker backs, cable bends, ventilation and access to the fasteners. Replace the sample dimensions with measurements of the parts in hand.

## Fit two different players

Start a new **Seated and standing** worked example. Open **Shell → Players**. Player 1 starts in a wheelchair position and Player 2 standing. Each has separate measurements for **Wheelchair**, **Seated** and **Standing** under **Approach and reach**.

![Two independent player stations with shoulder positions, approach zones and control reach.](../../../assets/diagrams/station-approach.svg)

1. Measure the player's position with their chair or mobility device in place. **Right offset** moves the eye and shoulder center sideways from the station anchor. **Ahead of edge** measures from the front of the deck toward the player. Measure eye and shoulder heights from the floor.
2. Reserve **Clear width** around that center and **Approach depth** out from the deck. **Knee depth** and **Toe depth** run the other way, back under the deck from its front edge. Measure the height needed for each from the floor. Check the dashed spaces against the shell, supports, pedals, [coin door](../accessories/) and moving panels.
3. Select a player. In **Plan**, compare the shoulder spans and approach zones. In **Side**, follow the line from eye to active screen center. Check the corners of the image in person. The reach check compares **Arm reach** with the longest straight line from shoulder center to the top of any control at that station, including height. Switch **Playing position** to check that position's clearances.
4. The shared edge starts at 29 inches on this 48 inch wide shell. Change **Current lift** from 0 to 8 inches for a 37 inch edge. The deck rises for both players. Their eye and shoulder heights stay the same. **Lift travel** sets the available adjustment. For a fixed deck, set lift and travel to zero and use **Fixed rise** to raise the deck.

The checks use simplified boxes around parts and opening paths. Try both players together at a full-size mockup. Test approach, turns, hand movement, screen visibility and exit. Record who tried each position, the deck height, what interfered and what changed. Keep those observations with the plan. The drawing alone cannot establish accessibility or the strength of a lift.

## Keep two stations from a four-player deck

Start a **Four-player widescreen** example. The 58 inch shell has two 0.75 inch sides, leaving **56.5 inches** across the integrated deck. The outer stations turn inward by 12 degrees each. Changing the display size in **Equipment** leaves the player count alone.

1. Select Player 2. Under **Station placement**, give it a **Player label**, an **Artwork badge** and a badge color. Note **From panel left** and **From rear edge**. These locate the anchor on the sloped panel. Moving or turning the anchor carries the badge and controls with it.
2. In **Controls**, choose a button. Edit its label, **Assignment** and color. **Right of anchor** and **Forward** move that control within the station. Changing **Type** keeps these offsets and the assignment while resetting its label, color and dimensions. Check the diameter, height above and depth below the panel.
3. Select Player 4, choose **Remove** and confirm **Remove player**. Repeat for Player 1. The two retained anchors stay about 21.19 and 35.31 inches from the panel's left edge. Check the custom badge and assignment. Try **Undo**, then **Redo**. To copy a station, use **Duplicate** and move the copy clear of the original.
4. Inspect the retained stations in **2D** and **3D**. Compare transport width with the deck attached and with a removable deck carried separately. Measure projections and the narrowest turn on the route. **Save cabinet**, reopen it and verify the labels, assignments and remaining conflicts before choosing [Export plan](../plans/).

## Change controls on an existing cabinet

In **Shell → Players**, choose a **Station layout** and **Use layout**. Review the replacement count first. Undo brings back the old stations, measurements, artwork badges and assignments. The shell, fitted equipment and separate controller stay in place. Save a copy before changing layouts if you want to keep both.

- **Twin sticks** places a Move and a Fire stick 8 inches apart at each of one or two stations. Start sits toward the screen. In Wiring choose **Cabinet · Player deck** and check four directions for each stick separately.
- **Steering** centers one, two or three wheels across the current deck. Each reserves a 10 inch rim with Start on the left and Gas and Brake on the right. Check the rim, buttons and adjacent players at full travel. A small shell can still show conflicts. Never use the rim diameter as a shaft cutout.

Adjust the player positions and controls, then check the deck in Plan. When positions and rotations are settled, open **Shell → Machining → Edit player deck machining** to [assign measured openings, recesses, mounts and shared pockets](../../build/panel-and-mounting/#machine-an-existing-player-deck) directly on those station controls without creating a second controller. Rotating or moving a station updates its deck coordinates while keeping each control ID and its machining attached. Confirm the steering interface, mounting depth and cable space separately. Revisit Wiring and Budget after changing layouts. Newly created controls have fresh identities.
