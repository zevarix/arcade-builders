---
title: "Panel and mounting clearances"
description: "Check hole, flange, nut, plate and depth separately."
sidebar:
  order: 3
---

A top panel has at least three distinct geometric problems: the holes through the material, the envelopes above the surface, and the components below it. The editor models visible circular envelopes and known circular primary openings, plus explicitly measured mounting holes and slots, blind recesses, pockets, underside footprints and oriented plates. Actual installations still require independent physical inspection. Missing measurements remain unknown.

![Original conceptual section through a button and lever](../../../assets/diagrams/panel-section.svg)

## Plan a recessed mount

Open **Controller → Panel → Hardware machining** for the current panel. For a cabinet, choose **Cabinet → Shell → Machining** and select the workpiece. A controller snapshot and each mounted case have separate measurements. With two detachable sticks, match the dock position and panel revision to the piece on your bench. Check each stick separately even if both started from the same design.

If the cabinet has player stations and no mounted dock, choose **Edit player deck machining** directly in **Cabinet → Shell → Machining** to measure those controls without building a second controller. For a separate controller snapshot, use **Cabinet → Controller → Use current controller**, or attach a measured case under **Mount**.

### Locate the cut

Look down at the top face. Mark the rear and left edges before turning the work over. From the **rear left**, X increases to the right and Y toward the player. Choose the control, operation and units.

- **Through opening** uses the measured panel bore. A missing diameter leaves the bore out of the schedule.
- **Round recess** follows one control. Enter its diameter, depth and signed offsets from the control center. Use zero offsets for a concentric seat.
- **New panel pocket** can serve several controls. Enter its width, front-to-back size, corner radius and depth. Measure the center from the panel or the selected control. Changing the measuring origin leaves the pocket in place. A new panel pocket stays in place when you move a control.
- **Mounting plate** shows the projected plate at its measured offset and angle. Check the rotated corners against rounded walls. Add holes separately under **Fasteners & slots**. Measure each center from the control center and slot length end to end. Angles run clockwise from X in the top view.

### Read a blind depth

![Both depths start at the original underside. A 0.375 in blind hole reaches 0.125 in past a 0.25 in pocket floor.](../../../assets/diagrams/machining-depth.svg)

Measure every blind depth from the **original underside**. For example, a **0.25 in** pocket in a **0.75 in** panel leaves **0.50 in** of material at its floor. A blind hole with a depth of **0.375 in** reaches only **0.125 in beyond the floor** (0.375 − 0.25). Enter **0.375 in**. Restarting that measurement from the pocket floor would put the end of the hole 0.625 in from the underside.

The editor flags the overlap for review. A hole that ends at the floor leaves no distinct pilot. If a slot crosses a pocket wall, its ends may start on different surfaces. Partial coverage, overlapping cuts or a bore crossing a wall can withhold the local thickness. Inspect the full sweep in the top view alongside the section at the displayed Y position. Check the cutter tip, usable reach, bearing surface, fastener engagement and remaining material on matching scrap.

### Compare and keep the work

Use **Compare hardware** to check a specific [hardware reference](../../reference/hardware-profiles/) and variant. Match the button opening and thickness range, the lever plate and shaft clearance, or the selected trackball trim and unit basis. A plate bore can differ from the panel opening. A spinner knob diameter tells you nothing about its mounting bore. Leave missing measurements unknown. The reported local material excludes extra layers. Measure the actual grip distance before comparing a layered assembly.

Select the check count beside the preview status to open **Hardware checks** for the current control. The count changes with the comparison and can include reminders to verify a measurement. Check each stick separately.

For example, the [Seimitsu PS-14-G and PS-14-GN](../../reference/hardware-profiles/#buttons) both list a 30 mm nominal opening. The snap-in PS-14-G lists a 1.2–3 mm panel range. The threaded PS-14-GN has no panel range in the reference. A 2 mm grip lies inside the first range and leaves the second question open. Neither comparison establishes a safe wood thickness.

Temporary comparisons appear on this panel’s **Print report** or **Print preview** only. They leave the saved hardware reference, openings, fastener locations and pocket depths unchanged. Open the downloaded HTML to print. The preview includes the unapplied draft. Use the drawings for inspection only.

**Reset draft** clears the pending change. **Apply** commits one operation. Save a copy before updating a mounted panel. In Cabinet, **Update panel** clears the selected case’s layer, installation and lid measurements, its slot and removal checks and the shared mount’s support and restraint checks. Recheck these on the updated revision. Use **Undo** in the workspace where you applied the edit. A cabinet change leaves the separate Controller and the other dock position untouched. Save the new revision and [review the shop packet](../../cabinet/workshop/#prepare-the-shop-packet) before using earlier measurements.

## Machine an existing player deck

On cabinets with an integrated or removable player deck, open **Cabinet → Shell → Machining** and choose **Edit player deck machining**. This edits the existing station controls in place without creating a separate controller snapshot or altering mounted dock workpieces. Detachable dock sticks stay separate under their own panel buttons so each portable controller keeps its own revision.

![Three-step flow from a rotated player station layout through section and clearance checks to reconciled DXF and HTML schedules](../../../assets/diagrams/station-machining-flow.svg)

Every control on the deck carries one explicit status:

- **Unmeasured** — only the station's visual outside diameter is known. Visual diameters (including steering wheel rims, spinner knobs and trackball balls) never become cutting instructions and stay withheld from DXF exports and verified artwork cutouts.
- **Incomplete** — a hardware variant or partial entry is attached, but a required bore, depth or coordinate is still missing.
- **Measured** — the bore and entered operations pass software geometry checks and propagate to DXF, printed schedules, [Artwork](../../studio/artwork/#check-the-measurements), Assembly Studio, [Workshop Ready](../../cabinet/workshop/#prepare-the-shop-packet) and Budget.
- **Conflict** — an opening, recess, mounting plate, fastener, shared pocket or underside envelope collides with a neighbor, deck outline, T-molding slot, display window, cabinet framing or documented mounting-thickness range. Conflicting features are automatically withheld from DXF exports and verified cuts until resolved.

### Worked example on a rotated four-player deck

Start with a four-player deck that uses a **0.75 in (19.05 mm)** integrated slab with Player 1 rotated **12°** inward:

1. Select Player 1's first button from the control list or click its dashed visual circle in the top view. Previewing a snap-in **Seimitsu PS-14-G** (30 mm / **1.1811 in** bore, documented 1.2–3 mm mounting range) immediately flags a **thickness conflict** against the bare 0.75 in slab without modifying your draft.
2. Switch the preview to a screw-in **Seimitsu PS-14-DN** (**24 mm / 0.9449 in** bore) and choose **Use hardware values**. Toggling **Units** to **mm** displays **24** without drifting the stored canonical inches. While in **mm**, enter a **35.56 mm** diameter, **6.35 mm** deep underside recess (or switch back to **in** first and enter **1.4** and **0.25**) to leave **0.50 in (12.7 mm)** of local remaining web.
3. Select Player 1's joystick and assign **Seimitsu LS-32 SE**. Because lever references leave the panel shaft opening to the builder, the control starts **Incomplete** until you enter the measured shaft bore (for example **24 mm / 0.9449 in**), after which you can also add any through or blind mounting holes/slots and an underside body envelope.
4. Choose **Apply** to update only the edited deck controls while Players 2–4 stay untouched. Rotating Player 1 later under **Shell → Players** updates the deck coordinates while keeping the same control IDs and machining data attached. Cabinet **Undo** restores the previous revision byte-for-byte.

### Reconcile DXF and printed schedules

Use **Export DXF** or **Print schedule** directly from the player-deck editor (or **Download deck DXF ZIP** and **Download machining schedule** from the machining launcher):

- The DXF ZIP contains `through-<unit>.dxf` for the deck outline and through cuts, separate depth-grouped DXFs for blind recesses, mounts and shared pockets, and `operations.json`. CAD coordinates use the **front-left nominal deck datum** with +X to the right and +Y toward the rear. On a custom shifted outline, the physical front-left corner can be offset from `(0, 0)` (for example starting at `1.5 / 0.75 in`); always check the disclosed outline offsets in `operations.json` and the schedule before setting your machine origin. Exporting from an unsaved draft marks both the ZIP filename (`-preview`) and `operations.json` (`preview: true`) as an unapplied preview.
- The printable HTML schedule (`05-machining.html` in the shop packet) lists the exact same control IDs with **rear-left** layout coordinates (+Y toward player) in both inches and millimetres alongside front-left CAD coordinates in the selected schedule unit, separating **Exported** cuts from **Withheld** controls and conflict reasons. Exporting a schedule before applying changes labels it as an unapplied preview.

Software checks cover 2D/3D deck geometry, framing members, T-molding grooves, display windows and documented button thickness ranges. They cannot verify material strength, screw thread engagement, cutter reach or physical part tolerances; confirm measurements on the parts in hand and test on matching scrap before cutting final panels.

## Measure the complete stack

Include the wood, metal, artwork, acrylic and any adhesive layers. The sum of a known, contiguous, full-coverage parallel stack is its **nominal total thickness**, not necessarily the local thickness between the hardware's actual retaining surfaces. Confirm which layer the existing panel thickness represents, obtain the actual fastener and retaining nut or clip, and measure their engagement.

![Measured layer section distinguishing nominal total thickness and a recessed local clamp path](../../../assets/diagrams/enclosure-layer-section.svg)

For example, a 0.75-inch structural slab, 0.0625-inch metal layer and 0.125-inch clear cover give a nominal 0.9375-inch stack. A 0.25-inch underside recess leaves 0.50 inch of that slab. The local clamp thickness is 0.6875 inch **only if** both additional layers cover that measured region and the retaining surfaces engage the complete local stack. This example omits adhesive and does not establish a safe remaining web, sufficient thread engagement or a fit.

Do not assume that a blind recess in the original slab removes material from other layers. Partial coverage, unknown thickness, conflicting cuts or unconfirmed retaining surfaces can make the local measurement unknown. Preserve the original slab and its machining datum.

If the panel thickness represents the bare slab, [add full panel layers](../../studio/saving-and-exporting/#add-panel-layers) in the enclosure planner. The planner totals parallel, continuous layers above and below the slab. Check the actual material at each clamp, especially around a recess or pocket.

A button nominally sized for a 30 mm opening may have a 36 mm retaining nut. Two 33 mm flanges spaced 34 mm apart appear to clear from above, but two 36 mm nuts will interfere by 2 mm if they occupy the same plane. This is an illustrative calculation, not a universal specification.

Use the [button depth example](../../reference/arcade-button-hole-sizes/#how-much-room-goes-under-a-button) to work out how far the bare tabs project below a flat panel.

## Check the contact area

In [Mounting thickness](../../studio/saving-and-exporting/#check-mounting-thickness), the rectangle describes the area over which the control grips the panel. Include the opening and the full contact area. Measure the width and depth along the panel. The left and rear coordinates locate the rectangle’s rear-left corner.

![A square contact area lies inside a round recess while a wider rectangle crosses its edge](../../../assets/diagrams/enclosure-clamp-area.svg)

Both examples use the same 3 in circular recess and centered 1.125 in opening. All four corners of a 1.5 in square lie on the floor. With the layers and contact surfaces in the example above, the local thickness is **0.6875 in**. A 2.8 × 1.5 in rectangle crosses the edge even though its width is smaller than the recess diameter. The planner reports **Unknown** because the contact area spans different depths.

Check the shape and location on the actual part. A rectangular outline can extend beyond a round retainer. Keep the result unknown if you cannot confirm a uniform contact surface. The rectangle does not create a cut.

### Compare a local stack in Edit recess

When your panel measurement is the bare slab, open **Edit recess → Check a retainer and cutter**. Measure the retainer outline. Enter the combined thickness of any extra layers above the slab, including adhesive, in **Extra top layers combined**. Confirm the coverage and clamp path only after measuring them. For the example above, entering **0.1875 in** adds the metal and clear cover to the remaining half inch.

The editor withholds this comparison if the outline crosses a wall or the opening, the coverage is uncertain or the cuts conflict. A button with a documented range gets a separate thickness check. The full panel, pocket depth and exported cuts stay unchanged. To repeat the comparison later, [keep a pocket check](#keep-a-pocket-check) before closing. For partial coverage, interrupted faces or other contact paths, withhold the stack comparison and verify with an actual sample.

### Check an underside spacer

![A spacer between the pocket floor and the retainer adds to the clamped stack while the web stays unchanged.](../../../assets/diagrams/pocket-spacer.svg)

Use **Check an underside spacer** in the same recess dialog for a single flat, concentric washer fully inside the pocket. Measure its **bore**, **outside diameter** and **thickness**. For the retainer, choose **Flat contact ring** or a continuous flat face with a known inner diameter. A round outline alone cannot show the contact path. Enter the full top stack, including adhesive. With a spacer, a blank top stack means there are no extra top layers. Leave all three spacer entries blank to omit the spacer.

- The washer bore must clear the panel opening and stay within the retainer's inner edge. Its outside must cover the entire bearing face, including any corners, and clear the nearest pocket wall. The washer thickness must be less than the pocket depth. Resolve any overhang, partial support or depth conflict before comparing the stack.
- For example, take a **2 in** circular recess and a **1.125 in** centered opening. A washer with **1.15 in** bore and **1.55 in** outside diameter covers a centered bearing ring from **1.20 to 1.40 in** diameter. Its nearest radial gap to the pocket wall is **0.225 in**. An offset pocket can reduce that gap.
- With a **0.75 in** slab, **0.25 in** recess, **0.1875 in** of top layers and a **0.0625 in** washer, the local stack is **0.75 in** after confirming coverage. The wood left next to the opening is still **0.50 in**. The washer changes the grip distance only. It adds no material to the remaining web.

Measure the real clamp path, contact pattern, thread engagement, cutter access and material condition on a sample. The projected washer area assumes a continuous flat ring. It cannot establish bearing strength. The section drawing and exported cuts still describe the slab.

## Check the nearest pocket wall

![A centered retainer has room in a round pocket until the pocket shifts toward one side](../../../assets/diagrams/recess-retainer-gap.svg)

Consider a 1 in round recess, a 0.50 in through-opening and a 0.75 in retainer. The retainer stays centered on the opening. With all three centers aligned, the nearest radial gap is (1 − 0.75) ÷ 2 = **0.125 in**.

Move the pocket center 0.15 in to the right. The opening remains inside but the retainer crosses the left wall by **0.025 in**. The largest centered circle that reaches the wall is now 1 − 2 × 0.15 = **0.70 in** across. With offsets on both axes, use the straight-line distance between centers. In a shared pocket, the nearest wall may be a rounded corner.

In [Edit recess](../../studio/components/#plan-a-measured-recess), compare a measured retainer and cutter before applying. A retainer that only touches the wall has no radial clearance. A cutter wider than the pocket cannot reproduce that diameter. Check inside corner radius, tool access, pilot support, actual contact surfaces and remaining material on a test piece. Neither calculation establishes a safe web thickness or creates a toolpath.

### Try a retainer at another angle

In **Edit recess**, expand **Check a retainer and cutter**. Use a rectangle, a regular hexagon measured across its flats, or a custom outline. A dashed circle in the top view marks the pocket wall. The inner circle marks the panel opening. The cross-section still shows the pocket depth along the offset direction.

![A square crosses the offset pocket at zero degrees. Turning it 45 degrees leaves a narrow gap.](../../../assets/diagrams/retainer-outline.svg)

For a worked example, enter a **2 in pocket**, a **1.125 in opening** and offsets of **0.125 in** to the right and toward the player. A **1.22 in square** reaches past the wall at zero degrees. Rotate the square **45 degrees** about the opening center. The closest corner now clears the wall by about **0.004 in**. The shortest overlap beyond the opening is **0.0475 in**. Those are geometric distances. Neither establishes a usable tolerance.

For measured corners, enter one X and Y pair per line in the displayed unit, separated by a space. Use signed distances from the opening center, with X to the right and Y toward the player. Follow the perimeter without crossing or duplicating the first corner. The editor closes the last edge. Use 3 to 32 straight sides. Rotating the outline leaves the opening and pocket in place.

Leave **Flat face inner diameter** blank to check just the outer outline. Applying a recess saves only the pocket geometry. Save the comparison separately before closing.

### Measure a flat face around a round opening

Use **Flat face inner diameter** when the measured rectangle, hexagon or custom outline is the outer edge of a continuous flat bearing face. Measure the diameter of its inner circle, centered on the panel opening. The top view marks that edge with dots and the opening with a solid line. If the two coincide, you see one line. Skip this comparison for tabs, interrupted faces, off-center holes or a beveled outer edge.

![A square face surrounds a round relief. The larger panel opening reduces the supported area.](../../../assets/diagrams/pocket-face.svg)

Keep the **1.22 in square** at **45 degrees** in the offset pocket above. Set the inner diameter to **1 in**. The figure shows the face aligned with the page so you can compare two panel openings. The green corners and strips show the area projected onto the pocket floor.

- With a **1 in opening**, the minimum bearing width at each flat is (1.22 − 1) ÷ 2 = **0.11 in**. The projected area is 1.22² − π × 0.5² ≈ **0.703 in²**.
- With the original **1.125 in opening**, the inner **0.0625 in** of the face overhangs the opening on each side. The minimum width falls to (1.22 − 1.125) ÷ 2 = **0.0475 in**. The projected area is 1.22² − π × 0.5625² ≈ **0.4944 in²**.

The larger circle determines how much area to subtract. An overhang blocks the layer comparison. If either circle reaches an outer edge, even inside a notch, or the retainer conflicts with the pocket, the editor withholds the area. Check the actual contact pattern and load on a sample.

### Compare a flat contact ring

If the bearing face is a continuous, flat ring centered on the opening, choose **Flat contact ring** in **Retainer outline**. Measure the widest part of the retainer, then the inner and outer diameters of the flat ring itself. Leave this comparison unused for tabs, interrupted faces, tapers or a ring with a different center.

![The bearing ring sits on the pocket floor. A larger opening removes the inner part of that contact area.](../../../assets/diagrams/pocket-bearing.svg)

For the **2 in pocket** above, try a **1.5 in retainer** with a ring measuring **1.2 in inside** and **1.4 in outside**. The **1.125 in opening** is smaller than the inside of the ring. Each side has (1.4 − 1.2) ÷ 2 = **0.1 in** of radial bearing width. The area projected onto the floor is π × (1.4² − 1.2²) ÷ 4 ≈ **0.4084 in²**.

For comparison, a **1.3 in opening** leaves the inner **0.05 in** of each side hanging over the opening. Only **0.05 in** of radial width remains above the floor. The editor reports the reduced projected area and withholds the layer comparison. A retainer at the pocket wall or a conflicting operation prevents the ring comparison entirely. Check the contact pattern and fastening on the actual assembly. Geometry alone cannot establish how much of the ring takes load.

## Compare a cutter with the pocket

Open **Check a retainer and cutter** in **Edit recess**, or **Check a cutter** in [Panel pockets](../../studio/components/#plan-a-shared-or-manual-panel-pocket). Both editors show the shortest **Panel edge gap**, allowing for rounded corners. A pocket touching the edge or conflicting with another operation blocks the cutter comparison.

![A cutter clears the pocket width but misses the inside corner. A section shows depth and extra tip projection from the underside.](../../../assets/diagrams/pocket-cutter.svg)

Use measurements for a straight, round cutter with a flat cutting face. Leave unknowns blank.

- **Cutter diameter** is the full cutting width. In a **3 × 2 in pocket** a **0.75 in cutter** clears the short side, but its **0.375 in radius** exceeds a **0.25 in corner** by **0.125 in**. Even a narrower round cutter leaves a radius in a square corner.
- **Usable reach** is the depth available to the flat cutting face, limited by the cutting length and the actual holder clearance. A measured reach of **0.375 in** exceeds a **0.25 in depth** by **0.125 in**.
- **Tip projection** is the distance any point extends beyond that face. Enter **0** for a flat end with no projection. A **0.125 in** point at the planned depth leaves **0.75 − 0.25 − 0.125 = 0.375 in** to the opposite face of the slab. This distance does not include extra top layers or establish the amount of intact material where other holes exist.

Applying a pocket stores its geometry only. No toolpath or cut approval results. Check the actual setup, access, pilot support, workholding and strength independently.

## Keep a pocket check

In **Edit recess** or **Panel pockets**, expand the optional check. Enter the measurements you know. Leave unknowns blank, including tip projection if you have not measured it. A zero tip means a measured flat end. A recess check keeps the selected retainer shape, its visible dimensions or corner pairs, the added layers and the coverage checkbox. Both types of check keep the cutter measurements. A recess check containing spacer readings uses pocket check version 2. Version 1 checks still open with no spacer. Keep the private check separately from your design or build ZIP.

- **Save on device** keeps one check in this browser per pocket or control ID and display unit. Replacing it requires confirmation. Copies of a design can share IDs.
- **Download check JSON** keeps a portable copy. Keep the matching design file too. For a new panel pocket, download the check before applying the pocket. Apply it, save the design and reopen that pocket to enable device storage. Open the check JSON to restore your measurements.
- **Restore check** reads the device copy. **Open check JSON** reads a file up to 16 KiB. Use the original studio units and the same control or pocket. The editor checks the panel, openings, hardware, offsets and other cuts before replacing any measurements. If a cut has changed, reopen the original plan or enter fresh measurements.
- **Clear inputs** resets the comparison and leaves the saved copy and cut alone. **Forget check** deletes the browser copy after confirmation. Closing the dialog or switching pockets clears the working inputs.

Restoring a check recalculates the comparison. Review the measurements and verify the actual contact path, layer coverage and tool setup again. The check never changes a cut or certifies a fit.

## Joystick installation

A bottom-mounted lever may need a recess to achieve the desired height. Locate the plate holes from the actual drawing or physical plate; the circular shaft opening is not the bolt pattern. A top-mounted plate generally needs a flush recess or cover so its hardware does not interfere with the hand.

Work out the remaining thickness after routing. A shallow recess that is structurally sound for one material may not be appropriate for another. Test in scrap of the same material and never rely on screws that can penetrate the playing surface.

Before routing or cutting the final panel, use the [CNC and laser preparation guide](../cnc-and-laser-preparation/) to identify the operation, actual stock, reference face and representative test-cut coupon. A hardware outline is not a cut contour.

For an example with a 2 mm mounting plate, see [how the starting surface changes joystick depth](../../reference/joystick-mounting-plates/#baolian-hall-joystick-depth).

## Service clearance

Account for the joystick at maximum movement, switch bodies, wire terminals, cable bends, wall cleats, PCB standoffs and removable bottom. Test with the actual parts installed before finishing the enclosure.

Further reading: Slagcoin's [mounting and layering guide](https://www.slagcoin.com/joystick/mounting_layering.html) includes useful historic panel-thickness and height examples. Verify them against current manufacturer specifications rather than importing them as guaranteed tolerances.
