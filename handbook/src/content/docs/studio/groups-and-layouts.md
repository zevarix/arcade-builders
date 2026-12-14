---
title: "Groups and layout presets"
description: "Preserve spacing and preview classic arrangements."
sidebar:
  order: 3
---

Groups let you move several controls together without changing their relative positions. They are useful for a six-button cluster, a navigation cluster or an entire player's controls.

The **Layout** dialog opens on **Current / custom arrangement**, with the saved button positions and Apply disabled. Choose a preset explicitly to see its measured proposal. Return to Current to discard that proposal, or Cancel to leave your design unchanged. Reopening never assumes that your arrangement is Straight or any other named preset.


## Temporary multi-selection

Click one control, then Shift+left-click other controls to add or remove them from the temporary selection. With a keyboard, focus a control and press Shift+Space. On touch, activate **Multi-select** and tap controls to toggle them. The toolbar displays the selection count. Selection is an editor-only state: it does not change your saved design, group membership or history.

Drag an already selected control with the mouse to move the selection together, or focus a selected control and use the arrow keys. If the selection includes controls from a named group, select every member of that group before moving. Complete selected groups carry their owned pockets with them; partial groups cannot move together. The same measured translation is applied to all selected controls. Existing geometry warnings remain independent. A plain click without a drag returns to single selection. Tap mode is for selecting, not touch dragging. Escape or the selection count button exits multi-selection. Single-control edits, reset, import and Undo/Redo clear temporary selection.

Choose **Group selection** to create a named group or add selected controls to an existing group. Review the selected names and existing memberships. Moving controls from another group requires explicit confirmation; the original groups and their owned pockets remain, even if empty. Group assignment never moves controls or alters artwork, and is one undoable operation. Cancel preserves the temporary selection.


## Make and move a group

1. Select an ungrouped component.
2. Click **+ Group** in the Groups inspector and give it a meaningful name.
3. Check the other components that belong to it. Unchecking removes membership without moving or deleting that component. A control can belong to one group at a time.
4. Drag any member to move the whole arrangement. Arrow keys and the selected member's X/Y fields also move the group. The group translates together when it hits a panel edge; it is never squeezed to fit.
5. **Ungroup all** removes the group relationship, not the controls.

You can change the color or diameter of one member independently. Group outlines are editor aids and are omitted from exported drawings. If a group is too large for a resized panel, it cannot move on an axis where it cannot fit.

## Duplicate a complete player arrangement

Select the source group and choose **Duplicate group**. Give the copy its own group name (for example Player 2), and enter X/Y offsets in the displayed measurement units. The preview suggests a placement beside the original and uses blue dashed outlines for the copied controls. Enlarge the panel first if there is not enough room; duplication never changes its dimensions or independently moves members to fit. Review overlap and known underside projection warnings before applying.

The copy receives new component and group identities, retaining relative spacing, colors, legends, hardware references and measured footprints. If the source and destination have explicit player numbers (Player 1, P1, Player 2, P2), **Rename player prefixes** is enabled by default. The preview lists matching copied label changes, such as `p1: A` to `p2: A`. Unrelated labels, mismatched prefixes, and labels that would exceed 60 characters are kept. Uncheck to retain all labels. The original group and face legends remain unchanged. Move or edit either group independently. The whole copy is one undoable edit.

A group may own one measured panel pocket via **Group pocket**. Moving or duplicating the group carries its pocket once; manual pockets are independent. Layout presets do not resize a pocket. Clear or detach it before ungrouping.

## Layout presets

Select a group with two or more action buttons, then choose **Layout**. Preview a preset, adjust spacing if needed, and explicitly apply it. Cancel leaves the design unchanged.

| Preset | Action buttons |
| --- | --- |
| Straight, Curved | 2–12 |
| Staggered, Capcom USA Street Fighter | 6 |
| Sega P1, Sega P2, Hori transition | 6 or 8 |
| Taito Vewlix | 6, 7 or 8 |
| Mortal Kombat classic X | 5 or 6 |
| Mortal Kombat six-button rows | 6 |
| Mortal Kombat seven-button hybrid | 7 |

Only action buttons in the selected group are realigned. Joysticks and auxiliary buttons remain in place. Slot assignment follows the existing document component order, not an input-binding table. Unsupported counts are disabled. The preview flags new conflicts; an arrangement that overlaps its own visible buttons or cannot fit the panel cannot be applied.

Noir-style (direct slant) is available for six or eight action buttons. Leverless starters use separate directional and action groups; choose the action group to adjust its layout. Slagcoin-derived presets expose reference pitches; altering either value scales that axis. See [layout geometry](../../reference/layouts/) for source links and limits. The classic Mortal Kombat X has a central Block and optionally Run below-left. The separate six-button rows preset places Block in the upper middle and Run (or a second Block in MK2) in the lower middle. The seven-button hybrid has two middle Block positions and adds offset Run. The row and hybrid presets have independent adjustable horizontal and vertical spacing; their positions are conceptual, not OEM dimensions. Preview labels suggest game roles but do not change component names, artwork or electrical mappings.

Save JSON to preserve both positions and group membership.
