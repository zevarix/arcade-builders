---
title: 'Follow the exploded assembly guide'
description: 'Identify cabinet parts, compare the separated and seated views, and keep an illustrated checklist with the matching cabinet revision.'
sidebar:
  order: 8
---

In [Cabinet](../../../), open **Shell → Assembly Studio**. The guide uses the current cabinet, including unsaved changes. It starts with the parts separated so you can see how the sides, base and fitted components relate. Opening or rotating the guide leaves the cabinet and its undo history unchanged.

![The left and right sides flank the base. Dashes indicate where the separated parts meet.](../../../assets/diagrams/assembly-guide.svg)

## Find a part

In **Exploded**, search by name or part ID. Turn **Callouts** on to see labels, hide layers to expose parts behind them, or choose a camera angle. Compare **Assembled** at 0% with **Explode** at 100% using the **Separation** slider. The offsets are illustrative.

Choose **Assembly step** or use **Previous** and **Next**. Select a part in the drawing or choose it under **Inspect part**. The numbered callout identifies your selection, even through another panel. **Show selected part only** hides the rest of the drawing. Drag sideways or change **Orbit** to turn the model.

1. Choose **1 · Left side**, then **2 · Right side**. Compare the front returns with your intended profile.
2. Choose **3 · Base**. Its width is measured between the side sheets. On the upright example, 38.5 inches outside minus 0.75 inch on each side leaves **37 inches**. Use the same numbers to find those blanks in [Sheet layout](../plans/#arrange-blanks-on-sheets).
3. Turn off isolation and set **Separation** to zero to see the parts at their original positions. **Reset view** restores the starting separation and camera angle.

Lettered IDs identify fitted parts or review items in this revision. A dashed outline marks a reference, such as a face that a controller or display might replace. Check the panel schedule before counting material. Missing positions appear as **Not drawn**. Unknown thickness can leave a face flat. Controls and accessories use approximate envelopes or face marks.

In **Dry-fit the supports**, match R codes to cross rails and K codes to panel cleats. W codes identify [woodworking pieces](../construction/#start-with-the-framing). An opening frame has four entries with the same W number. H and S mark the header and sill. L and R identify the two stiles. Use the stock length on a diagonal brace and check its two end centers before marking a cut.

## Check the assembly order

Select a component and choose **Go to assembly step**. In **Guided assembly**, drag **Step position** or use the arrow keys. Earlier groups stay seated. The current group follows the separation slider. Later groups stay hidden until you reach them. Read the checks for each step, including those with no drawing.

Lay out the sides and base first. Compare side stock, joint locations, hardware and edge treatment. Dry-fit the cross-panels and check both diagonals. Confirm the clear opening for each insert. A measured span alone cannot specify joint engagement or cut length.

On [Dock wide 43](../planning/#rolling-home-cabinets), compare the four caster locations with the mounting plates. Under **Seat the controls**, inspect each case and its panel separately. Check both cable releases and the space to lift each case with the other still seated. The exploded offsets illustrate relationships. Use [Mount](../modular-controls/) to check actual removal travel.

The guide includes equipment and service checks where you have entered them. Confirm the sequence against your joinery and any captive hardware. A door record under Review can describe the same opening as an access cover in Parts. Check the record against the physical assembly before ordering a second part.

## Trace one stick at a time

Open **Wiring harness** or select a controller and choose **Trace stick wiring**. Check the source above the drawing. **Auto-wire preview** shows an unsaved proposal when the cabinet has no assigned wires. Once cabinet assignments exist, gaps stay open for you to resolve in [Wiring](../../studio/wiring/). A missing contact or missing board needs investigation.

![Each LP switch has a signal and return to its own Pico. Each board has a separate USB data cable.](../../../assets/diagrams/assembly-harness.svg)

Try **Dock compact 32** with the default preview.

1. Choose **Player 1** and **Signals**. Select **LP** on the top view or find **GP10**. The [Pico example](../../build/wiring/#read-the-pico-example) uses physical pin **14** for **GP10**. Check the board orientation before comparing the printed numbers.
2. Use **Trace wire** to move through the 12 signals, including all four joystick directions. Choose **Ground chain** and go to the last contact, **Start**. Follow the nine return contacts back to pin **3** on the same board. Check that your actual board supports a common return.
3. Choose **Both** and inspect Player 2. Its matching pin numbers belong to a second board. Each stick has 12 signals and 9 return contacts, giving 21 contacts per stick and **42** across both. The lines illustrate connections. Measure each cable along the actual route.
4. Choose **Case in 3D** or **Panel in 3D** to locate the selected stick. In **USB & devices**, check its detachable plug, encoder and every hop to the host. Record cable ends and data capability separately from internal switch leads in [Electronics Studio](../electronics/). Verify pin order, connector fit, strain relief and operation on both sticks.

## Match stock and purchases

Choose **Show stock row** on a selected part, or **Stock & BOM** to search the full list. **Inspect part** takes you back to the corresponding solid. Check the cabinet revision at the top. An example layout appears until a matching [Workshop Ready](../workshop/) record is available. A placement alone cannot clear a hold.

For Dock compact 32, the default layout places 10 of 12 cabinet blanks. Review P07 and P08 separately. Each stick adds a top, four walls and a floor outside the cabinet layout. The shared receiver and its two support lines appear separately. Check the supply method before counting the ledge again.

Choose **Show bill of materials** to review the current [Budget](../../studio/budget/) scope, pack counts and purchasing status. Stock and purchases describe the same job. Adding the two lists together can double-count material. Review missing quantities and any changed records before ordering.

## Print and reopen for service

**Save printable guide** downloads `assembly-guide.html`. Open it offline and print from your browser. It includes the entire sequence and the cabinet revision, even if you isolated one item. Save the [editable cabinet JSON](../plans/) separately. Match the full revision before using a printed ID after changes.

Expand **Service and reassembly** for the current removal notes. Check each connector label, extraction direction, support and tool gap. Unknown paths still need measurements. After refitting, verify cable slack, retention, access and ventilation. Record the physical results with the matching cabinet trial.
