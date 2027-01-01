---
title: 'Geometry Studio'
description: 'Make a controller box wider than its cabinet, shape a separate top, edit the sides and recover individual Pen strokes with History.'
sidebar:
  order: 1.7
---

In the [studio](../../../), choose **Cabinet**. Open a [Cabinet Legend](../planning/#cabinet-legends) or the worked upright. On a blank cabinet, complete the shell width, side stock and ledge first. Choose **Save cabinet** if you want a revision you can reopen later.

## Choose a tool

Use the tool strip beside the cabinet drawing. The same commands are in **Edit**. On a small screen, use the outline selector to change layers and **Inspector** to reach measurements. If the window narrows while you type, the inspector stays open. Press <kbd>Tab</kbd> to commit the measurement. On a small screen, press <kbd>Esc</kbd> to close the inspector and return to the drawing.

- **Side** opens **Cabinet side**. Change the perimeter shared by both side sheets. X increases from the back toward the player. Y increases upward from the shell base. The dashed profile marks the original shell stations that locate mounted parts. When each original straight edge survives a rounded or chamfered side edit, the adjoining panel spans stop at the new tangent or setback points on both sides.
- **Box** opens **Box footprint**. Shape the body beneath the controls. **Box height** includes the top. Treat the starting footprint as a proposal until you measure the walls, joints and hardware.
- **Top** opens **Top panel**. Shape the playing surface and enter **Top thickness**. In both plan views the rear is at the top and the player edge is at the bottom. **Guides** shows the shell sides and the other outline. Toggle **Controls** to compare the fitted parts.
- **Controls** on the Cabinet tool strip opens [Edit cabinet controls](../planning/#edit-cabinet-controls). Changing a perimeter leaves the control centers and saved cases in place.
- **History** on that strip opens **Cabinet edit history**. Geometry Studio also has its own [History](#undo-a-pen-stroke).

## Make a wider controller box

Start with the worked upright in inches, with **Include current controller** clear. Under **Shell → Size**, set **Shell width** to **36**. Keep the assembly centered for this example.

![A 44-inch top sits over a 40-inch box and 36-inch shell. Each front corner has a 2-inch chamfer.](../../../assets/diagrams/geometry-studio.svg)

1. Choose **Box**. In **Bounds**, enter **40** for **Width** and **12** for **Depth**. In **Controller assembly**, enter **4** for **Box height** and **0.75** for **Top thickness**. This leaves 3.25 inches below the top before allowing for a bottom, bracing or hardware.
2. Switch to **Top panel**. Set **Width** to **44** and **Depth** to **14**. With both rear edges aligned, the top projects 2 inches past the front of the box. The box extends (40 − 36) ÷ 2 = **2 inches per side** beyond the shell. The top extends (44 − 36) ÷ 2 = **4 inches per side**.
3. Under **Precision**, leave **Mirror edits** on. Use **Select** to pick the front left corner. Under **Shape corners**, enter **2** for **Radius or setback** and choose **Chamfer**. Each front corner becomes a straight diagonal joining two points set back **2 inches** along the adjacent edges. The straight front edge now measures **40 inches**. Use **Measure** to check the distance between its endpoints.
4. Choose **Apply to cabinet**. Inspect **Front**, **Plan** and **3D**. Check both overhangs against the side sheets and the space for each player's hands. Confirm the supporting structure and access under the panel before committing to a cut.

In this example the plan origin is the center of the rear ledge. The left and right edges of the top are at X = −22 and +22 inches. Y increases toward the player. For a [dock](../modular-controls/), use the rear center of the receiver. Width changes preserve the current outline's center, so an off-center outline can have different left and right overhangs.

## Edit points and curves

Choose inches or millimeters before opening Geometry Studio. Enter **X** and **Y** for the selected point or drag with **Grid snap**. A 2-inch setback is **50.8 mm**. Changing units leaves physical size intact. Use the locks in **Bounds** to reject edits that change a particular span.

- **Add** inserts an anchor on an edge. Double-clicking an edge also inserts a point. **Add after** splits the segment following the selected point. Splitting a curve preserves its shape. **Remove** joins the neighboring points.
- **Multi** selects several anchors. Drag the selection or use **Align X** or **Align Y** to match the last selected point. Arrow keys nudge the selection. Hold <kbd>Shift</kbd> to move four steps.
- **Curve** switches between corner and smooth points. Drag to set a tangent. Hold <kbd>Option</kbd> or <kbd>Alt</kbd> to move just one handle. **Round** uses a radius and approximates a circular arc. **Chamfer** uses a setback. Both need straight edges on either side.
- Under **Precision**, **Mirror edits** starts on for symmetric box footprints and top panels. Editing a point or handle also moves its partner across X = 0. Turn it off for a one-sided edit. It stays off until you turn it back on or reopen Geometry Studio. The cabinet side, unfinished Pen strokes and asymmetric outlines stay unpaired. Opening a saved outline preserves its shape.
- **Pan** moves the drawing. Press <kbd>F</kbd> to fit the outline again.

For a rounded or chamfered cabinet side, inspect the adjoining spans in **3D** and **Assembly**. A 0.5-inch round at a right-angle step shortens each adjoining straight span by 0.5 inches. By default, the strip between the tangent points stays **Reference only** and is withheld from cutting and purchasing outputs. Artwork masks cover the straight spans; the side masks and trim follow the shared outline. A free-form replacement that cannot be matched uniquely to the original faces keeps those faces unresolved until traceable spans are restored. Fitted controller cases and their machining files remain unchanged.

### Specify rounded and stepped corners

Open **Shell → Joinery & cuts** and scroll to **Corners & stepped returns**. Each rounded, chamfered or stepped transition keeps a winding-invariant ID (for example **GC4** through **GC7** on the four-round 42-inch Twin dock) even if the custom side path reverses direction.

![Conceptual three-row schematic showing tangent setbacks applied once from the side outline, four 11.25-degree segmented staves with a single-application rabbet end joint, and the four corner construction modes.](../../../assets/diagrams/corner-construction-setbacks.svg)

1. Measure independent thickness for any stepped front return under **Stepped front return stock** so returns carry their own stock into joinery, sheet layout and Budget.
2. Select a corner such as **GC4 · Front → Front return 1** and choose a construction method:
   - **Reference only** keeps the closure dashed in Assembly Studio and excluded from sheet cutting and purchasing.
   - **Purchased profile** records the profile description, measured length, source and end joints. It is counted once in purchasing and produces zero sheet blanks.
   - **Segmented assembly** records material, measured stave thickness, segment count (2–32), measured facet width, internal backing/splines, fastener access and both end joints. For a 90° corner built from 4 equal staves, each stave edge bevel is **90° ÷ (2 × 4) = 11.25°**.
   - **Bent skin** requires builder-supplied or manufacturer-documented **developed blank length**, **bend allowance** and **bend data basis** (measured test coupon or manufacturer datasheet), plus optional minimum bend radius. The studio never infers bend allowance, K-factor, strength or tool suitability from a geometric radius.
3. Enter **extra setbacks** (beyond the traced tangent end), **end joints** (butt, miter, rabbet, dado or open) and **fastener & tool access**. For a rabbet or dado at either end, engagement equals **recess depth − end gap** and is applied once alongside the tangent setback. For example, a 0.5-inch round already shortens the adjoining straight span by 0.5 inch; adding a 0.125-inch extra setback and a 0.25-inch rabbet with a 0.03125-inch gap changes the surviving straight span by **−0.125 + (0.25 − 0.03125) = +0.09375 inch** once, never twice.
4. Review the live preview for **Remaining** inputs or **Hold** messages, then choose **Apply corner** (or **Cancel** to leave the cabinet untouched). Editing a corner radius later invalidates only that corner's saved specification so incompatible stock or bend data stays held until reconfirmed; unaffected corners, unrelated panel decisions and both controller designs stay intact. Verify saw setup, forming springback, fastener access and fit on scrap before cutting cabinet stock.

## Undo a Pen stroke

Choose **Pen**. Click for corners or drag to form curves. While drawing, **Undo** or <kbd>Backspace</kbd> steps back one point. Use <kbd>Command</kbd> + <kbd>Z</kbd> on Mac or <kbd>Ctrl</kbd> + <kbd>Z</kbd> on Windows. Add <kbd>Shift</kbd> to redo. Use these shortcuts with the drawing focused.

- **Cancel stroke** drops just the draft. **Undo** can bring the draft back. Pressing <kbd>Escape</kbd> during a drag cancels the drag first.
- Select the first anchor again or choose **Close path**. Confirm **Replace** to use the new perimeter. **History** lets you jump back through individual points, including unfinished strokes, or return to **Opened cabinet**. Making a new edit replaces later steps.
- **Restore generated outline** resets the current layer to the cabinet's generated shape and restores its associated box height or top thickness. **Undo** reverses that reset.
- **Cancel** leaves the cabinet untouched. **Apply to cabinet** keeps all changes together as one step in **Cabinet edit history**. After applying, use Cabinet **Undo** or choose an earlier entry under **History**.

The outline dialog keeps the opening state and up to 200 recent edits. Cabinet history holds up to 61 states during this session. For a lasting checkpoint, use **Save cabinet** and return through **Revisions**. **File → Export cabinet JSON** keeps an editable copy. Use a [project archive](../../studio/project/) to take linked artwork and other project files with you.

## Combine paths

Under **Combine paths**, choose an operation and **Draw**. For a notch, choose **Subtract**, draw a small rectangle crossing the player edge and close the path. A rectangle entirely inside would leave a hole. **Unite** adds an overlapping shape and **Intersect** keeps just the overlap. **Replace** redraws the entire perimeter.

Each layer needs one closed perimeter with 3 to 256 anchors. Keep edges clear of crossings, folds and self-contact. Holes and separate pieces need a different operation in the workshop. The box height must be positive and at most 120 inches. The top thickness must be positive and fit within that height.

Use **Offset** with a positive distance to expand or a negative distance to inset. The tool approximates source curves with straight segments within 0.005 inch (0.127 mm). Review tight corners and short edges. Reduce the offset if it would collapse an edge or produce a long spike.

## Check the result

- **Export SVG** downloads the active perimeter at its measured size. Curves remain editable paths. Check both axes at actual size. The outline omits hardware bores, joint allowances and cutter compensation.
- In the [cabinet plan](../plans/), **Geometry Studio · edited outlines** shows each changed path with its overall dimensions, minimum coordinates and area before openings. The 44 × 14 inch example starts at 616 square inches. Each chamfer removes a triangle of 2 × 2 ÷ 2 = 2 square inches, leaving **612 square inches**. You still need the full rectangular blank.
- In [Budget](../../studio/budget/), check the rectangular stock quantity and shaped finish area separately. In this example the top contributes 616 square inches of stock and 612 square inches of finish. Allow separately for the box walls, support pieces and hardware.
- Check **Sheet layout** and [Workshop Ready](../workshop/). Edited sides change both side blanks. An integrated custom top replaces the deck blank. A removable or mounted top keeps the ledge and adds a separate blank. **Box bottom · verify construction** marks a proposed footprint. Confirm wall construction and bottom stock before cutting. Workshop panel templates approximate edited curves with segments within 0.002 inch. Use the outline SVG for the original curves.
- In [Artwork](../../studio/artwork/), check **Left side**, **Right side** and **Control deck**. The masks and print trim follow the edited contours. **Top** in Artwork is the cabinet roof. Review linked layers, lettering, bleed and openings after a size change.
- In **Review → Support**, inspect the new contacts. Changing an outline on a mounted assembly resets support and restraint to unknown. Check [framing and joinery](../construction/), ledge contact, latch access, cable clearance and the removal path for each detachable case. Test both sticks independently with the neighboring case seated.
- Check the widest assembled projection in **Review → Transport**. A complete perimeter alone cannot confirm adequate support, a matching joint or clearance through a doorway.
