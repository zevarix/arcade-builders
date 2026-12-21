---
title: "Groups and layout presets"
description: "Preserve spacing and preview classic arrangements."
sidebar:
  order: 3
---

Groups let you move several controls together without changing their relative positions. They are useful for a six-button cluster, a navigation cluster or an entire player's controls.

The **Layout** dialog opens on **Current / custom arrangement**, with the saved button positions and Apply disabled. Choose a preset explicitly to see its measured proposal. Return to Current to discard that proposal, or Cancel to leave your design unchanged. Reopening never assumes that your arrangement is Straight or any other named preset.


## Rotate, mirror, align and distribute

Choose an active group in **Groups** or make a temporary selection. Open **Arrange → Transform**. The dialog initially displays the unchanged design. Its selection list identifies which controls will move.

- Rotate clockwise or counterclockwise by 90 degrees, or rotate by 180 degrees. Mirror left/right or top/bottom. These geometric transforms use the midpoint of the selected control centers' bounding rectangle.
- Align centers on X (a vertical line) or Y (a horizontal line). A complete named group counts as one rigid object, centered on the midpoint of its member centers. Ungrouped controls count individually. Select at least two objects. For the positions of buttons inside a group, use its Layout editor instead.
- Distribute centers horizontally or vertically. Select at least three independent objects. The outermost center coordinates stay fixed; intermediate centers are evenly spaced along the chosen axis. This is equal center spacing, not equal clearance between different-size hardware.

Quarter turns and geometric mirrors carry the relative offsets, slots, mounting plates and measured footprints with the controls. Quarter turns swap the width/depth of axis-aligned housing rectangles and width/height of group-owned pockets. Pocket depths, IDs, legends, hardware references, other groups and artwork remain unchanged. There is no scaling or clipping. Arbitrary-angle rotation of axis-aligned geometry is not supported; a geometric mirror does not remap logical directions, joystick handedness or electrical connections. Duplicate group remains the separate station-copy command.

Select every member of a named group before transforming it. A group-owned pocket follows its complete group; an intersecting unowned or differently owned pocket blocks the proposal rather than silently detaching its openings. The preview checks all modeled surface, pocket, mount, plate and underside conflicts and preserves existing pocket coverage. Resolve those conflicts before applying, including any pre-existing conflicts still present in the proposed result. Optional planning clearance warnings remain advisory. Review Appearance, Hole centers or Underside clearance and the proposed X/Y positions in your current units. Apply makes one undoable edit; Cancel leaves the design and selection unchanged. The checks do not qualify actual installed hardware or material strength.

## Temporary multi-selection

Click one control, then <kbd>Shift</kbd> + click other controls to add or remove them from the temporary selection. With a keyboard, focus a control and press <kbd>Shift</kbd> + <kbd>Space</kbd>. On touch, choose **Multi** or **Arrange → Temporary selection** and tap controls to toggle them. Check the count and names in **Selected**. Selection is an editor-only state: it does not change your saved design, group membership or history.

Drag an already selected control with the mouse to move the selection together, or focus a selected control and use the arrow keys <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd>. If the selection includes controls from a named group, select every member of that group before moving. Complete selected groups carry their owned pockets with them; partial groups cannot move together. The same measured translation is applied to all selected controls. Existing geometry warnings remain independent. A plain click without a drag returns to single selection. Tap mode is for selecting, not touch dragging. <kbd>Esc</kbd> or the selection count button exits multi-selection. Single-control edits, reset, import and Undo/Redo clear temporary selection.

Choose **Arrange → Group selection** to create a named group or add selected controls to an existing group. Review the selected names and existing memberships. Moving controls from another group requires explicit confirmation; the original groups and their owned pockets remain, even if empty. Group assignment never moves controls or alters artwork, and is one undoable operation. Cancel preserves the temporary selection.


## Make and move a group

1. Select an ungrouped component.
2. Open **Groups → + Group** and give it a meaningful name.
3. Check the other components that belong to it. Unchecking removes membership without moving or deleting that component. A control can belong to one group at a time.
4. Drag any member to move the whole arrangement. Arrow keys <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd> and the selected member's X/Y fields also move the group. The group translates together when it hits a panel edge; it is never squeezed to fit.
5. **Ungroup all** removes the group relationship, not the controls.

You can change the color or diameter of one member independently. Group outlines are editor aids and are omitted from exported drawings. If a group is too large for a resized panel, it cannot move on an axis where it cannot fit.

## Duplicate a complete player arrangement

Select the source group and choose **Duplicate group**. Give the copy its own group name (for example Player 2), and enter X/Y offsets in the displayed measurement units. The preview suggests a placement beside the original and uses blue dashed outlines for the copied controls. Enlarge the panel first if there is not enough room; duplication never changes its dimensions or independently moves members to fit. Review overlap and known underside projection warnings before applying.

The copy receives new component and group identities, retaining relative spacing, colors, legends, hardware references and measured footprints. If the source and destination have explicit player numbers (Player 1, P1, Player 2, P2), **Rename player prefixes** is enabled by default. The preview lists matching copied label changes, such as `p1: A` to `p2: A`. Unrelated labels, mismatched prefixes, and labels that would exceed 60 characters are kept. Uncheck to retain all labels. The original group and face legends remain unchanged. Move or edit either group independently. The whole copy is one undoable edit.

A group may own one measured panel pocket via **Group pocket**. Moving or duplicating the group carries its pocket once; manual pockets are independent. Layout presets do not resize a pocket. Clear or detach it before ungrouping.

## Layout presets

In **Groups**, select a group with two or more action buttons, then choose **Layout**. Preview a preset and adjust spacing. Check the number of buttons that move or review any new geometry warnings before applying. To move just one button later, remove it from the group or choose **Ungroup all**. Detach a linked pocket first to keep the cut in place. Cancel leaves the design unchanged.

| Preset | Action buttons |
| --- | --- |
| Straight, Curved | 2–12 |
| Four-button row | 4 |
| Six + outer and thumb | 8 |
| Staggered, Capcom USA Street Fighter | 6 |
| Sega P1, Sega P2, Hori transition, Noir-style (direct slant) | 6 or 8 |
| Taito Vewlix | 6, 7 or 8 |
| Rectangular X | 5 or 6 |
| Mortal Kombat classic X | 5 or 6 |
| Mortal Kombat six-button rows | 6 |
| Mortal Kombat seven-button hybrid | 7 |

Only action buttons in the selected group are realigned. Joysticks and auxiliary buttons remain in place. Slot assignment follows the existing document component order, not an input-binding table. Unsupported counts are disabled. The preview flags new conflicts; an arrangement that overlaps its own visible buttons or cannot fit the panel cannot be applied.

Leverless starters use separate directional and action groups; choose the action group to adjust its layout. Slagcoin-derived presets expose reference pitches; altering either value scales that axis. See [layout geometry](../../reference/layouts/) for source links and limits. The classic Mortal Kombat X has a central Block and optionally Run below-left. The separate six-button rows preset places Block in the upper middle and Run (or a second Block in MK2) in the lower middle. The seven-button hybrid has two middle Block positions and adds offset Run. The row and hybrid presets have independent adjustable horizontal and vertical spacing; their positions are conceptual, not OEM dimensions. Preview labels suggest game roles but do not change component names, artwork or electrical mappings.

Use **File → Save JSON** to preserve positions and group membership.

## Six + outer and thumb

Choose an eight-action group, then **Layout → Six + outer and thumb**. The first six buttons form two rows of three. Set their horizontal and vertical spacing. Button 7 sits on the outside and button 8 sits under your thumb.

Measure **Outer X/Y** and **Thumb X/Y** from the upper-left action center. Positive X moves right and positive Y moves down. You can adjust either position without changing the other offset. The whole group may shift to keep the pattern centered or inside the panel.

To use different sizes, select each button individually and edit its outer diameter or choose the matching hardware profile. Check the hole size and underside clearance separately. For a leverless build, leave the four directions in their own group. [See the example positions](../../reference/layouts/#six-plus-outer-and-thumb).

## Four-button row

Select a group with four action buttons and choose **Layout → Four-button row**. **Pitch** sets the horizontal distance from button 2 to 3 and from 3 to 4. **First gap** sets the horizontal distance from 1 to 2. **First drop** moves the first button down from the other three.

Set the drop to zero for a level row. If the first two buttons overlap, increase the first gap or the drop. For two pairs instead, choose **Straight**. The preview leaves auxiliary controls such as Start and Select in place. Apply the layout to edit the individual buttons as usual, or undo it in one step. See the [dimensioned example](../../reference/layouts/#four-button-row).

## Rectangular X

Select a group with five or six action buttons and choose **Layout → Rectangular X**. Width and height measure center to center between the outer buttons. Block stays halfway across and halfway down.

With six actions, **Run X** and **Run Y** measure from the upper-left action center. Negative X moves left. Positive Y moves down. For example, try 3 inches wide and 2.5 inches high, with Run X at −1.5 and Run Y at 3.75 inches. Changing the spans keeps those offsets fixed. Check the preview for conflicts, then apply or cancel. Undo restores the whole group.

The preset places ordinary editable controls. Reopening Layout starts on the current arrangement. Choosing the preset again starts a fresh proposal. See the [illustrated example](../../reference/layouts/#rectangular-x).

## OpenStickCommunity board layouts

To plan a top panel, artwork, or clearance check around a fixed PCB controller, open **Arrange → Console presets** and choose **OpenStickCommunity board** (`Flatbox Rev 5 RGB / Passthrough`, `Open_Core0 v2.0`, `Open_Core0 WASD v2.0`, or `Open_Core0 MIXUP`).

- Directions, Actions, and Auxiliary switches are created as **independent groups** so you can inspect or customize each cluster without disturbing the others.
- Controls remain ordinary editable objects owned by your project, and the design records its `boardReference` for comparison.
- Because the physical switches are fixed to the PCB, moving or deleting a referenced control — or resizing the panel — triggers a **fixed-PCB alignment warning** rather than silently pretending the layout still fits the stock board. Editing an individual control's outer diameter or opening leaves the switch center intact, so verify cap and cutout clearances separately.
- Non-circular rectangular cluster windows (`Open_Core0 WASD` main controls, `Open_Core0 MIXUP` WASD cluster) and case-dependent auxiliary openings (`Flatbox Rev 5` tact switches) keep their exact switch centers while leaving their circular opening unknown (`hole: null`) so drilling SVG, PDF, and DXF exports never emit schematic circles as verified cutouts.
- Review [OpenStickCommunity PCB controller layouts](../../reference/layouts/#openstickcommunity-pcb-controller-layouts) and the [hardware register](../../reference/openstick-community/) for exact datum coordinates, CAD notes, and Flatbox CC BY-SA 4.0 / CC BY 4.0 attribution terms.
