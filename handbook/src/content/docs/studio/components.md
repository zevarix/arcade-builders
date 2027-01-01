---
title: 'Components and positioning'
description: 'Add, duplicate, edit, move and remove controls.'
sidebar:
  order: 2
---

Use **Insert** or the **Controls** tab to add a joystick, action button, auxiliary button, trackball or spinner. Most choices start with generic dimensions. **+ Aux 24 mm** uses a documented reference. Select a control on the drawing to open **Selected** and edit its dimensions.

When adding or duplicating a control, the editor suggests an available position near the panel center or original control. New default names are distinct. Existing controls, groups, hardware dimensions and artwork are not moved or changed. If no position is found, the design stays unchanged; move controls or enlarge the panel and try again. This bounded suggestion checks circular visible/opening envelopes and the rounded panel outline, not retainer, underside or three-dimensional fit. It is not an exhaustive packing solver.

When a saved opening or outer diameter differs from a documented reference, **Custom dimensions** appears beside the reference name. Your measurements stay with the control. The catalog remains available for comparison. Clear the reference to keep the measurements alone. An undocumented measurement still needs physical verification.

## Add and edit

Use the appropriate add button to insert a component. **+ Generic button** and **+ Generic aux** start with illustrative 1.125-inch (28.575 mm) openings and 1.32-inch (33.528 mm) outer diameters, not a manufacturer-specified 30 mm hole. Select the control in the list or on the canvas. The inspector exposes its name, X/Y center, outer diameter, hole diameter, face color and rim color, and identifies unreferenced dimensions separately from documented models. Use **Choose hardware reference** for a documented button or deck configuration, or keep the generic geometry and enter your own measured dimensions.

Set the outer diameter to the actual visible envelope rather than assuming it equals the mounting hole. A 30 mm designation may describe a hole even when the flange is wider. Set the hole from the component's drawing or a test fit.

Duplicate creates a separate component that can be changed independently. It does not automatically join the original's group.

### Compact auxiliary buttons

Choose **+ Aux 24 mm** to add a compact auxiliary using the existing documented Seimitsu PS-14-DN reference (24 mm nominal mounting hole, 26.7 mm outer flange). The drawing does not establish allowable panel thickness or minimum thread engagement. Verify the actual part, nut and effective mounting stack; adding a compact control is not a fit approval. **+ Generic aux** retains its existing illustrative size. For another model, choose a documented reference or enter actual measured dimensions. For smaller controls, select **Choose hardware reference** and compare the E-Switch configurations. **Compare a sample** opens a [private worksheet for disputed hardware](../../reference/sources/#compare-a-sample).

| Model                                                                                  | Panel opening | Outside flange | Cap   | Thread     |
| -------------------------------------------------------------------------------------- | ------------- | -------------- | ----- | ---------- |
| [PV0H240SS](https://configured-product-images.s3.amazonaws.com/2D/specs/PV0H240SS.pdf) | 12–12.2 mm    | 14 mm          | 9 mm  | M12 × 0.75 |
| [PV2F240SS](https://configured-product-images.s3.amazonaws.com/Datasheets/PV2.pdf)     | 16–16.2 mm    | 18 mm          | 12 mm | M16 × 1.0  |

Both specify **1–6 mm** mounting thickness. A 19.05 mm panel exceeds that range. Measure the local stack, usable thread, seal, nut and soldered wire clearance. The terminal depth alone leaves wiring unaccounted for.

For comparison, the [Sanwa OBSF-24 listing](https://www.sanwa-d.shop/shopdetail/000000000110/) gives a 24 ± 0.1 mm opening and a 3.9 mm panel maximum. The [EX GEAR 16 mm listing](https://arcadeshock.com/products/ex-gear-16mm-110-aluminum-push-button) identifies nut retention and .110 terminals but leaves the exact opening, flange diameter, panel limits and installed clearance unresolved. Keep those measurements manual. The E-Switch dimensions apply only to the named models.

### Trackballs and spinners

Choose **+ Trackball** or **+ Spinner**. The initial visible size is illustrative, not a manufacturer fit specification. Set the visible ball/knob diameter independently of the actual circular panel opening. Leave the hole field blank if the opening is unknown; known openings may be larger than the visible control. The Hole centers view marks unknown openings and the drilling exports omit them. The inspector links to the manufacturer research. No complete mounting pattern or underside clearance is generated.

Use **Choose hardware reference** to preview a model and configuration. For U-Trak, choose trim configuration and the specific published inch or millimeter opening, including the separate 3.5 in and 90 mm alternatives. A 3.5 in opening measures 88.9 mm. The source uses rounded or inconsistent mixed-unit labels, so the editor does not silently convert one label into the other. For SpinTrak, select a visible knob or mini-wheel diameter (the latter is a circular envelope only). The chooser uses the current accessory list. The undated drawing labels other knob sizes without units. Check the actual attachment. Applying keeps your existing opening because the bore is undocumented. Blank remains unknown. Flyweight choice and installed clearances are not modeled. Review the source and thickness warnings before applying. **Clear reference** keeps the saved geometry; manual changes are flagged, not reverted.

Adding either control requires design version 2 or later. A version 1 file advances to version 2. The starter fight stick stays at version 7. Move, group, duplicate, recolor and undo it as with other controls. Use **File → Save JSON** for a portable backup.

## Apply a documented button reference

Select an action or auxiliary button and choose **Choose hardware reference** in **Selected**. Select the manufacturer and model to preview the nominal opening or permitted opening range and, where documented, flange diameter. For a range, **Measured opening (mm, optional)** accepts your measurement in millimeters even when the workspace uses inches. For example, enter 12.1 for a measured PV0H240SS opening. Leave the field blank to retain the current opening. If it is wider than the documented flange, Apply stays disabled until you enter a measurement in range. Changing references clears the field. An undocumented opening always keeps the existing value. Review the source, panel thickness comparison and unresolved measurements. For a model with no documented flange, the editor retains your outer diameter; a hole larger than that diameter cannot be applied.

**Apply reference** updates the selected button’s documented or entered opening, any documented flange and the reference ID in one undoable edit. It never changes centers, groups or colors. A panel outside the documented mounting range is a planning warning, not a fit check: a routed or layered panel may require a different mounting arrangement. Confirm the actual mounting stack, retained hardware and connector clearance before cutting.

You can edit the dimensions afterward. If they differ from the known reference, the inspector flags the difference. **Clear reference** removes the reference ID while keeping your dimensions. Saved dimensions are never silently recalculated, even if a catalog record changes. A reference with an unknown ID remains visible but inert. See the [hardware profile library](../../reference/hardware-profiles/) for sources and limits.

### Hardware catalog browser and comparable parts

When choosing or comparing parts offline, search by model or SKU and filter by control/part category, connector/terminal type (`.110"`, `.187"`, `.250"`, `5-pin-jst-ph`, `20-pin-header`), mounting opening (`24 mm`, `28.5 mm`, `30 mm` or unstated) or curated seller (with branded vs unbranded/style badges shown in results and details) to inspect exact canonical variants before changing your design:

- **Compare before applying:** Side-by-side variant comparison lists exact differences in switch inclusion (`included`, `optional`, `excluded`, `unknown`), terminal blades, nominal opening or range, panel thickness limits, unresolved dimensions and machining holds. Variants never merge by display name or finish.
- **Preview, Cancel, Apply and Undo:** Previewing a comparable part inspects opening and thickness changes without modifying the open controller. **Cancel** leaves every control unchanged; **Apply** commits one undoable edit to the targeted control only, leaving sibling controls and other players' stations untouched; **Undo** restores the previous dimensions and reference ID cleanly.
- **Shared canonical IDs with manual preservation:** Canonical part and variant IDs reconcile consistently across Controller Hardware, Mounting / Enclosure checks and [Build budget](../budget/) rows. Manual controls, custom measured openings (**Custom dimensions**) and unlinked parts remain untouched — catalog lookups never overwrite user measurements.

### Printable OSB button profiles

The hardware chooser includes CAD-derived profiles for OpenStickCommunity printable screw-in buttons: **OSBMX v2**, **OSBLP v2**, **OSBHE v2**, and **OSBLP v2 - SiTong Edition** (24 mm and 30 mm).

- **CAD-derived vs unknown dimensions:** Flange/ring outer diameters (`28.00` / `34.00 mm`), rim heights (`3.00` / `2.30 mm`), cap heights (`6.50 mm`, unknown on SiTong), and body depths below the flange seat (`12.20 mm` for OSBMX/OSBLP, `16.20 mm` for OSBHE) come directly from pinned STEP/STL geometry. Recommended cutout tolerance, usable panel thickness range, FDM shrinkage, and wired connector depth remain **unknown** and are never guessed.
- **Standard Nut vs Thin Nut clearance:** On compact 24 mm layouts (`28.0–29.0 mm` center pitch), the Standard Nut (`Ø29.56 mm`, or `Ø29.36 mm` on OSBHE) overlaps adjacent nuts. Use the Thin Nut (`Ø28.00 mm` for 24 mm; `Ø33.50 mm` for 30 mm) and verify physical print tolerance before committing to a tight pitch.
- **Parts summary in PDF plans:** Designs using OSB button references include a printed-piece and purchased-hardware breakdown (Main Body, Ring, Nut, Plunger where applicable, switch, button PCB, hotswap socket, M2×5 mm screws, and connectors) in the exported PDF schedule. See the [OpenStickCommunity hardware register](../../reference/openstick-community/) for provenance and licensing.

## Button-face symbols and legends

Select an action or auxiliary button. In **Button face**, choose a built-in symbol, such as Start, Coin, Player 1–4, Home, Guide, Share, View, Select, Pause, Menu, Exit, an arrow, volume or power. Console-style layouts can use Square, Triangle, Circle, Cross, Capture, Create, Touchpad click and Mute as original vector icons; alphabetic shoulder and system labels use Custom text. Player 1 through Player 4 show one to four equal-size full-person silhouettes in a single centered horizontal row; use **Custom text** for numeric labels or enter one to eight printable ASCII characters. The preview shows the selected button's actual face and rim colors. Auto contrast picks black or white against the face; you can override it with either color. Choose **None** to remove the legend.

Each choice is an undoable edit. Legends are decorative only: the component name, positions, dimensions, hardware reference and electrical mapping do not change. The layout canvas and SVG/PNG layout exports show the artwork; Hole centers and drilling exports do not. The PDF schedule identifies the legend separately from the component name. Save JSON to retain legends.

## Recess thickness advisories

In the **Underside** view, referenced controls with documented thickness limits show a marker at the control center when the full panel (or planned local material at a measured recess) exceeds that limit. `R` reports the minimum arithmetic reduction in millimeters; `?` means verify an unknown or conflicting limit, and `!` identifies a panel below a documented minimum. The notes retain the manufacturer limit and measured center. A suitable Forstner bit may create a measured round recess; a router may suit a larger or shaped pocket. Tool diameter, pocket geometry, local layered stack, fastener seating and remaining material strength must be verified separately. These are advisory markers, not cuts; no panel thickness or saved geometry changes. Conflicting published U-Trak unit limits are reported separately rather than choosing a target. Unknown limits never produce a numeric depth. Unreferenced controls have no thickness advisory; absence of a marker does not mean fit is verified.

## Measure a mounting plate

Choose **Edit mounting plate** under Underside clearance. Enter the actual rectangular width/depth, center offsets from the control, clockwise orientation, and material thickness if known. The plate follows the control and duplicates with it. The preview and underside drawing show the rotated outline separately from the recesses and panel openings. Projected interference against the panel boundary, other plates, other primary openings and measured housing footprints produces warnings. An overlap with the plate's own housing or opening is intentional and not assessed. No positive installed clearance or plate-to-fastener association is inferred; verify mounting plane, retainer seating, tool access and service clearance. Plates never appear as drilling contours.

## Measured mounting holes and slots

Select **Edit mounting holes / slots** under Underside clearance. Add a through or blind circle or round-ended slot; enter the measured diameter (slot width) and signed X/Y offsets relative to the control center. A slot also needs overall end-to-end length (greater than width) and clockwise angle from the positive X axis, from 0° up to but not including 180°. The preview uses these exact measurements. Blind holes additionally require depth measured upward from the original panel underside (not a recess floor). Add or remove rows and review the warnings before applying. No dimensions are inferred from unsigned manufacturer spacing. Version-three designs preserve these features through moves, duplication, undo and share.

Only explicit through features appear in Hole centers; blind features appear in **Underside** with B depth labels. The PDF records both operations separately. Projected contact, panel-edge interference and overlapping recesses prevent a positive local thickness assessment. Unknown openings, fastener seating, installed depth, strength, tool access and actual hardware still require verification. This is not a qualified pattern.

## Plan a shared or manual panel pocket

Choose **Underside** on the toolbar, then open **Panel → Panel pockets**. Choose a new pocket, enter its center, width, height, corner radius and depth; a circle has equal sides and radius half its width. Choose Manual — independent to keep it separate from groups, or attach it to a group. **Group pocket** in **Groups** opens the same editor. Position suggestions are not measured pocket dimensions. Blue openings are fully contained, red indicates a projected conflict. Partial or unknown openings, unrelated controls in group pockets, touching pockets, individual recesses or mounting features can withhold local thickness assessments. The remaining material applies to fully contained known primary openings only, not every member of a group. No minimum safe material, tool size, actual seating or physical fit is inferred.

Individual component recesses remain available. A shared pocket never automatically connects or removes them. Group movement translates an attached pocket and group duplication copies it once; detached/manual pockets remain fixed. Clear or detach a group pocket before ungrouping.

Expand **Check a cutter** to compare [corner radius, usable reach and tip projection](../../build/panel-and-mounting/#compare-a-cutter-with-the-pocket). [Keep a pocket check](../../build/panel-and-mounting/#keep-a-pocket-check) before closing or switching pockets to use the measurements again.

## Connect measured pockets

After creating at least two individual recesses or panel pockets, choose **Underside** on the toolbar and open **Panel → Connect pockets**. Select exactly the original pockets to replace. They must be separate, have identical depths and share the same group or independent ownership. The proposed rounded envelope preserves every original contour; change its corner radius if needed. The preview identifies the original and proposed shapes, gross added footprint area and nominal additional volume (not adjusted for existing openings). Conflicts or newly covered unselected openings block replacement. Fastener holes and slots are not connected or removed. Apply replaces only the selected recesses in one undoable edit. An independent replacement no longer follows an individual component; a group-owned replacement moves with that group. Verify hardware, material and tool access before machining.

## Plan a measured recess

Select a control with a known through-opening, then **Edit recess** under Underside clearance. Enter the measured diameter and depth of a circular pocket from the bottom of the panel. X/Y offsets move the pocket relative to the control center without moving the opening; both zero retains a centered pocket. The entire known opening must remain inside the pocket with positive margin. The cross-section follows the offset direction and shows remaining material. No values are guessed from the manufacturer's maximum thickness. A pocket must be wider than the through-opening and shallower than the panel; changing the panel thickness or opening cannot silently invalidate these constraints. Cancel or **Clear recess** without changing the through-opening.

Open **Check a retainer and cutter** to compare the measured outside diameter of a centered retainer with the nearest wall, and your cutter diameter with the pocket diameter. Include the widest points of the nut. The [offset example](../../build/panel-and-mounting/#check-the-nearest-pocket-wall) shows why a shift can remove clearance. Use **Save on device** or **Download check JSON** to [keep the comparison](../../build/panel-and-mounting/#keep-a-pocket-check) separately from the cut. A known reference retainer can also trigger a warning at the edge of a shared rounded pocket.

For a centered [flat contact ring](../../build/panel-and-mounting/#compare-a-flat-contact-ring), enter the inner and outer diameters of the bearing face. The editor separates the projected area on the pocket floor from any overhang into the opening. You can also [check the cutter](../../build/panel-and-mounting/#compare-a-cutter-with-the-pocket) against the radius, depth and opposite face.

The underside view identifies the pocket with a dashed circle and P depth label, and reports conflicts with the panel outline and other planned recesses/openings. Reference checks compare planned local material thickness when there is no detected conflict. This is only geometric arithmetic: the actual retainer contact area, layered construction, unknown hardware clearance, tool clearance and strength must still be verified. Do not use the plan as a machining approval. Recesses travel with the component. Centered recesses use version two or later; offset recesses require version 5 or later.

## Measure underside clearance

Select any control and choose **Edit measured footprint**. Enter a rectangle enclosing the actual housing and required mounting, cable and moving-part space. Width and depth are independent of the visible control. X/Y offsets describe the rectangle's center relative to the control center, positive right and toward the player. Height is measured down from the panel underside; leave it blank when unknown. The rectangle stays aligned with the panel axes.

The dialog previews projection warnings before **Apply footprint**. Select **Underside** on the toolbar to see the rectangles. Red indicates overlapping/touching projections or a footprint beyond the rounded panel outline. Even non-overlapping rectangles do not establish physical fit. Measure all relevant hardware and verify the finished enclosure and cable paths. **Clear footprint** restores the unknown state. A measured footprint requires version 2 or later. Movement, grouping and duplication retain the entered dimensions. No mounting holes or catalog-derived housing sizes are inferred.

## Move accurately

Drag a component with a pointer, or focus it and use the arrow keys <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd>. Hold <kbd>Shift</kbd> while nudging to move in larger increments. Grid snap applies to pointer movement. For precise measurements, enter X and Y in the inspector; numeric entries are independent of the snap increment. Exact entered dimensions are retained internally in inches, while displayed values are rounded for readability. Switching units or submitting an unchanged displayed value does not change the saved measurement. A grouped component moves its group when you change its center. If the requested move reaches a panel limit, the status above the drawing reports the constrained position; invalid values are rejected without changing the design.

## Keyboard shortcuts

Choose **Help → Keyboard shortcuts**. Undo and redo work outside form fields and dialogs.

| Action                               | Shortcut                                                                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Save design JSON (desktop)           | <kbd>Ctrl</kbd> / <kbd><span aria-hidden="true">⌘</span> Command</kbd> + <kbd>S</kbd>                                                                   |
| Select tool (desktop)                | <kbd>V</kbd>                                                                                                                                            |
| Measure tool (desktop)               | <kbd>M</kbd>                                                                                                                                            |
| Undo the last design edit            | <kbd>Ctrl</kbd> / <kbd><span aria-hidden="true">⌘</span> Command</kbd> + <kbd>Z</kbd>                                                                   |
| Redo                                 | <kbd>Ctrl</kbd> / <kbd><span aria-hidden="true">⌘</span> Command</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> <span>or <kbd>Ctrl</kbd> + <kbd>Y</kbd></span> |
| Move the control or group            | <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd>                                                                                                     |
| Move four times the normal step      | <kbd>Shift</kbd> + <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd>                                                                                  |
| Select the focused control           | <kbd>Enter</kbd> / <kbd>Space</kbd>                                                                                                                     |
| Change the temporary selection       | <kbd>Shift</kbd> + click <span>or <kbd>Shift</kbd> + <kbd>Space</kbd></span>                                                                            |
| Exit temporary multi-selection       | <kbd>Esc</kbd>                                                                                                                                          |
| Open the focused control's inspector | <kbd>F2</kbd>                                                                                                                                           |
| Duplicate the focused control        | <kbd>D</kbd>                                                                                                                                            |
| Remove the focused control           | <kbd>Delete</kbd> / <kbd>Backspace</kbd>                                                                                                                |

Single-key editing shortcuts apply only to a focused drawing component, not to an arbitrary selected inspector row. The editor leaves text input, number fields, selects, composition input and dialogs to their native behavior, and does not edit during pointer dragging. <kbd>Ctrl</kbd> / <kbd><span aria-hidden="true">⌘</span> Command</kbd> + <kbd>D</kbd> and <kbd><span aria-hidden="true">⌘</span> Command</kbd> + <kbd>Y</kbd> remain available to the browser. Duplicating and removing use the normal undoable component operations, preserve existing group-pocket ownership and restore drawing focus (or the empty-workspace actions). Repeated duplicate/remove key events do not trigger additional changes. Copy/paste is not included. Duplicate and Remove shortcuts act on a single focused control only, outside temporary multi-selection.

## Keyboard-only editing

For this walkthrough, choose **2D** in Controller. For 3D, follow [Move a button with Orca](../workspace/#move-a-button-with-orca).

1. Press <kbd>Tab</kbd> to reach the active inspector tab. Press <kbd>Home</kbd>, then <kbd>→</kbd> to open **Controls**. Tab to **Find a control**, type a name such as **Button 1** and press <kbd>Enter</kbd>. The **Selected** tab opens with focus in **Name**.
2. Press <kbd>Tab</kbd> until you reach **Focus on canvas**, then press <kbd>Enter</kbd> or <kbd>Space</kbd>. The selected drawing object receives focus. You can also press <kbd>Tab</kbd> to move between drawing objects.
3. With the canvas component focused, use the arrow keys <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd> to move it. The step follows Snap (0.05 in when Snap is Off). Hold <kbd>Shift</kbd> while nudging to move four times that step.
4. Press <kbd>F2</kbd> on a focused canvas component to open the **Selected** tab and focus **Name**. Use <kbd>Tab</kbd> to reach X or Y, enter the new center in the current display units and move focus away to commit it. Tab to **Focus on canvas** to return to the drawing.
5. Focus the drawing component and press <kbd>Delete</kbd> or <kbd>Backspace</kbd>, or press <kbd>Tab</kbd> to reach **Remove** in the inspector and press <kbd>Enter</kbd> or <kbd>Space</kbd>. The control is removed, while the rest of the design remains in place.
6. Use the **Undo** or **Redo** buttons or the history shortcuts above to reverse or restore a design change, or save JSON to keep a permanent backup.

To create a group, first choose an ungrouped component in the control list. Use the arrow keys on the inspector tabs to open **Groups**, then tab to **+ Group** and press <kbd>Enter</kbd> or <kbd>Space</kbd>. That component becomes the initial member, and focus moves to the group name field. To work with an existing group, focus the group selector and use <kbd>↑</kbd> or <kbd>↓</kbd> to choose it; selecting a group does not move it. Press <kbd>Tab</kbd> to reach the membership checkboxes and press <kbd>Space</kbd> to add or remove components. Then focus a grouped component on the canvas and move it with the arrow keys <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd>, or change that member's X or Y field in the inspector. Moving a member translates all group members together.

This workflow is exercised by browser keyboard tests. See [studio help](../troubleshooting/#keyboard-and-touch) for the supported touch alternatives. Use the focus handoff controls described above to avoid long tab sequences. <kbd>F2</kbd> applies only to focused drawing components. You can also use **Edit → Edit selected**. Layout previews, pointer gestures and screen-reader operation are outside this verification. Full screen-reader support and accessibility conformance have not been established.

## Remove safely

Click the small × beside the selected control, or use **Remove** in the inspector. This deletes only the selected control, not the group. To keep a control but detach it from a group, uncheck its group membership instead.

Undo and redo operate on design changes. They are available for accidental removal, group edits, and movements in the current editor session. Save a JSON backup before major changes; history is not a permanent revision archive.

## A practical check

Add a button, change its color, duplicate it, move the duplicate, then undo. Switch to Hole centers and confirm the diameter you entered. Next read [groups and presets](../groups-and-layouts/).
