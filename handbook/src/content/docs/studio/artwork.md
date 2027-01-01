---
title: "Artwork Studio"
description: "Link artwork across cabinet faces, check the assembled design, move original images between devices and prepare full-size prints."
sidebar:
  order: 4
---

In the [studio](../../../), open the workspace selector above the drawing and choose **Artwork**. Start with your controller alone, or open a [cabinet](../../cabinet/planning/) first to include its measured faces. You can try images and lettering locally before saving.

**Overview** lays out the graphics together. Choose **Face** to work on one panel, then **3D** to see how the edges meet on the assembled build. The **Faces** list gives each surface's orientation and finished size. On a phone, use the list below the drawing to select a small face.

Use the surface names in **Layers** to check which panel will change. For a dock with two controllers, look for **Controller · Player 1** or **Controller · Player 2**. Removing a layer lists every affected surface before you confirm.

After a [Geometry Studio](../../cabinet/geometry/) edit, check the new trim on both sides and **Control deck**. **Top** here is the roof. Your layers stay assigned to their original faces. Inspect lettering around curved edges and check coverage again on a wider deck.

## Crop a controller image

For a single controller, choose Image artwork and a local still image. Drag the preview and release to crop, or enter the physical center coordinates. The image keeps its proportions. Try the editable Pinstripe and Brushed band patterns underneath. Cancel discards the preview.

Enter print bleed per side to extend the artwork SVG around the panel. **Cover with bleed** also recenters the image, resets rotation and scales it to fill that area. Check the resulting print size and resolution. Uncovered edges show the underlying pattern or panel color. Download before closing. The bleed setting resets on reopen. Applying the image saves its placement, and the drill drawing keeps the original perimeter.

## Try a wraparound graphic

1. In **Cabinet**, choose **Use worked example** if you need a starting point. Switch to **Artwork** and select **Left side** under **Faces**.
2. Under **Layers**, choose **Image…** or drop a local PNG, JPEG or WebP onto the sheet. You can also start with **Pattern** and edit **Ink**, **Stripe** and **Stripe repeat**.
3. Under **Span surfaces**, include the front and right side. Choose **Reset fit** to cover the combined area. Position a recognizable detail across a seam, such as the setting sun below. The linked faces share one origin. Moving the layer moves the whole scene.
4. Choose **Marquee**, add a **Color** layer, then add **Text**. Edit **Lettering** and **Ink**. Adjust the title independently and leave room for the trim.
5. In **3D**, drag or use the arrow keys to orbit. Check the seam from both sides. Press <kbd>Home</kbd> to reset the view.

![One sunset spans the cabinet sides and front. The marquee detail shows bleed, trim and safe inset.](../../../assets/diagrams/artwork-sheet.svg)

The example joins the left side, front and right side along two vertical edges. The sign sits above the screen. The solid green outline marks the measured opening and the dashed line marks the visible picture. On the enlarged sign, the color extends past the finished edge. The lettering stays inside the safe inset. This illustration exaggerates the allowances.

For matching side graphics, use **Mirror sides · keep text readable**. To change just one side, select it, choose the linked layer and use **Unlink** for that face. The other side keeps its placement. For a wrap spanning three or more faces, choose **Separate all faces** and confirm **Separate all**. Each face gets its own layer at the same position and angle. **Undo** immediately after the split restores the wrap in one step.

Select the right side and turn off **Flip horizontally** to reverse the reflection without resetting the crop or position. This control works on single-face images and patterns. **Replace image…** changes only the selected copy. The other copies still share the original file. Download a project ZIP to take both images to another device.

## Position and revise layers

Select the layer in the list to work behind another graphic. **Raise** and **Lower** change the stacking order. **Hide** leaves a layer in the project and excludes it from print. **Lock** protects it from edits. Unlock it to duplicate, replace or remove it.

| Tool | How to use it |
| --- | --- |
| Pan | Zoom in and drag the sheet, or use the arrow keys. Press <kbd>Home</kbd> to fit the view. |
| Move | Drag the layer. **Center X** and **Center Y** are offsets from the center of the selected face or linked group. Set both to zero to center it. |
| Scale | Drag horizontally or enter **Width** or **Height**. Leave **Keep proportions** selected to preserve the aspect ratio. |
| Rotate | Drag horizontally or enter the angle in degrees. |
| Crop | Drag horizontally or enter the percentage to hide along each edge. The source pixels stay intact. |
| Align | Tap a point for the layer center or choose an alignment button in the inspector. |

With a tool selected, use the arrow keys on the canvas. **Move** steps by 1/16 inch. Hold <kbd>Shift</kbd> for ten times the step. Press <kbd>Esc</kbd> during a drag to cancel. With focus on an inspector tab, use the left and right arrows to change tabs. **Edit → Undo** and **Redo** use the history of the active workspace. Switch back to Artwork to undo an artwork edit.

## Fit an image and check print coverage

In **Layers**, choose a visible, unlocked image. Under **Image bounds**, each sizing action centers the image, restores its original proportions and keeps the angle, crop and horizontal reflection. **Undo** restores the previous placement in one step. The panel and cabinet dimensions stay fixed.

- **Fit** keeps the rotated, cropped image inside the rectangle around the linked surfaces. Empty strips can remain. Shaped edges, gaps between faces and openings can still hide details.
- **Fill** enlarges or reduces the image to span each linked trim rectangle. Check both ends for clipped artwork.
- **Fill bleed** also spans the bleed and wrap set for each face under **Print**. Repeat this step after changing those margins.

For an **1800 × 600 px** image on an **18 × 12 in** controller at zero crop and rotation, **Fit** places **18 × 6 in** at **100 ppi**. **Fill** places **36 × 12 in** at **50 ppi**. The sides extend beyond trim. At **150 ppi**, that file supplies at most **12 × 4 in** of full image. Use a larger original to cover more at the same resolution.

The inspector checks the selected image as you edit or drag. Resolution uses the lower pixel density across both axes before crop. Compare it with **Minimum ppi** under **Print**. Review each linked surface for possible trim gaps or missing bleed. Mirrored sides share one placement. **Reset fit** also clears the angle, crop and single-face flip.

The bounds check uses rectangles. Inspect transparency, opacity, lower layers and cutouts in the proof. Hidden and zero-opacity layers are excluded from print. Relink missing originals and restore unavailable surfaces before sizing.

## Check the measurements

Change dimensions in **Controller** or **Cabinet**. Return to Artwork to review the new crop and the position of each seam. A sloping deck uses its length along the surface. For example, a 12-inch run with a 1.5-inch drop gives about 12.0934 inches of printable depth. Artwork placement leaves the physical dimensions unchanged.

- **Missing face.** Finish its measurements. Check [Equipment](../../cabinet/display-and-ventilation/) for a printed marquee insert or a measured bezel opening. A digital marquee has no printed insert.
- **Openings.** Toggle **Show verified drawing cutouts** and **Show placement guides** under **Faces**. Verified openings have a light and dark border so you can see them against the design in either theme. The border only appears in the preview. The cut file includes the outer trim and confirmed through openings from the drawing or [measured player deck machining](../../build/panel-and-mounting/#machine-an-existing-player-deck). Unmeasured visual diameters, incomplete controls, machining conflicts and speaker envelopes stay placement guides only and never produce cut contours. Check actual parts before trimming.
- **Changed controller.** A cabinet can retain an earlier controller snapshot. Review the [controller placement](../../cabinet/planning/#snap-on-the-current-controller) before updating it. Check the new openings in Artwork.
- **Unavailable surfaces.** With a cabinet open, **Project → Build** lets you switch to **Standalone controller**. Layers for unavailable faces stay in the project. Restore the build or measurements to see them again. To reassign a layer, select the destination surface, choose the retained layer and use **Move to**.

## Save and move the project

Use **Project → Save on device** to save the controller, optional cabinet, layers, print settings and source images in this browser. Each new save keeps one **Previous revision**. Choose **Open saved** to resume. Save a portable copy before switching projects. Opening one replaces the current artwork and its undo history, the controller design and any included cabinet.

For a private backup that also carries service history, purchase records and review evidence, use [Project Studio](../project/) and enable all three privacy options. To move the design with its original artwork and leave those records out, use the following steps.

1. Choose **Project → Download shareable ZIP**. Keep the ZIP intact and retain your source files. Image metadata travels with the originals.
2. On the other device, load the studio and open Artwork while connected. After the workspace loads, you can disconnect and work locally.
3. Choose **Project → Open ZIP or JSON…** and open the project ZIP. Confirm the replacement, check **Sources** and inspect the faces. Save on the destination device.

**Artwork JSON** keeps image references and any older embedded cabinet previews. If an image is missing, choose **Relink original…** in **Project** and select the exact file. For different artwork, use **Replace image…** on an unlocked layer. A legacy embedded preview can only provide its stored resolution. Supply the full-size original before printing.

The working set holds up to 24 distinct originals, 96 MiB combined, with a maximum of 32 MiB and 48 million pixels per image. Keep each side within 32,768 pixels. Project ZIPs have a 128 MiB limit. The project data excluding images can use up to 4 MiB.

The editor uses smaller previews while you work. Removed images can stay in memory for undo. To release unused images, download a complete project ZIP and reopen it. If browser storage fills up, download the ZIP before closing the page.

## Prepare the print package

In **Print**, choose **Roll**, **Sheets** or **Tiles**. Enter stock dimensions and the printer's required margin. Set spacing between pieces, or overlap for tiles. You can allow quarter turns globally and prevent them on individual faces when grain or print direction matters. The stock diagram and estimated waste use rectangular packing. The creative overview stays in place.

Choose [Budget](../budget/) above the drawing to price the roll length or sheet count from this layout. Include any separate setup or delivery fees just once.

Choose each face and set its allowances. **Bleed** extends the background beyond the final cut. **Wrap** adds material to fold over the edge. **Safe inset** reserves space inside the finished outline for lettering and other details.

For the worked upright, the marquee measures 37 × 8 inches. Try ⅛ inch of bleed and ¼ inch of wrap on each edge. Adding ⅜ inch twice to each dimension gives a print file of **37.75 × 8.75 inches**. A ¼-inch safe inset leaves **36.5 × 7.5 inches** for the title. Use the print shop's requirements for your build.

Review the warnings for clipped lettering, missing originals, uncovered edges and low resolution. A 6,040 × 1,400 pixel image at 37.75 × 8.75 inches gives 160 pixels per inch on both axes. Enlarging the image lowers its effective resolution. Ask the shop for its minimum ppi. Check transparent areas and confirm the typeface on the destination computer.

Choose **Download print ZIP** and extract it to inspect the files.

| File | Use |
| --- | --- |
| `proof.svg` | Scaled overview for visual review, listing canonical part IDs and any withheld corner closures. |
| `scale-check.svg` | Print at 100% with automatic fitting off. Measure the 1-inch and 100 mm marks before committing to a run. |
| Each `-print.svg` | Full-size artwork with the requested edge allowances. |
| Matching `-guides.svg` and optional `-cuts.svg` | Overlay the guides to check trim and safe areas. Use the cut paths for graphic trimming only. |
| Numbered roll, sheet or tile SVGs | Print the arranged files once instead of printing each panel separately. Tiled files (`tile-001.svg`, …) include corner crop ticks, overlap ticks, row/column order (`R1C1`), part ID and an inline 1-inch reference bar. |
| `print-plan.json` and `readme.txt` | Check canonical part IDs, finished sizes, orientations, tile grid positions, quantities, withheld closures and omitted cuts. The plan records inches. |

If a face cannot fit, increase the stock size, allow rotation or choose tiles. For a package above 256 MiB, try **Panel files only** to omit the extra copies on stock. For more than 256 tiles, use larger paper or reduce overlap. Keep the editable project ZIP for future changes.

## Stepped front returns, corner closures and proof tracking

Cabinets with a recessed front profile—such as **Twin dock**, **Dock compact 32** and **Dock wide 43**—develop each planar front return (`return-1`, `return-2`, …) as its own selectable surface alongside the preserved lower **Front · kick panel** (`front`). Contiguous planar returns stack flush along the center spine so a linked graphic spans **Return 2 · front face**, **Return 1 · underside**, **Front · kick panel** and both sides with one continuous physical origin.

![Stepped front return artwork development, corner closure hold rules, selective proof invalidation and tiled registration marks](../../../assets/diagrams/artwork-seams-proofs.svg)

1. **Identical part identities.** Every developed return (`return-1`, `return-2`), segmented corner stave (`corner-<vertex>-seg-1`, …), confirmed bent wrap (`corner-<vertex>-wrap`) and docked stick (`controller-<slot>`) uses the same canonical part ID across **Assembly Studio**, **Workshop Ready**, **Budget**, on-screen masks and the print package (`proof.svg`, `print-plan.json` and `readme.txt`).
2. **Confirmed vs. withheld curved closures.** When a side corner is rounded or chamfered in [Geometry Studio](../../cabinet/geometry/), flat masks are emitted **only** when corner construction resolves to measured segmented staves or a bent skin with builder-supplied `developedLength`, `bendAllowance` and confirmed data basis (`measured` or `manufacturer`). Reference-only, missing-data, stale, ambiguous or purchased molding profiles appear under **Faces → Withheld corner closures** with an explicit reason, leave a clear seam break on the overview instead of silently stretching across a gap, and stay excluded from `-print.svg`, `-cuts.svg` and Budget media totals.
3. **500% zoom seam proof and selective invalidation.** Turn on **Show bleed, trim, safe & seam proof** under **Faces** and zoom to **500%** (`+` in the toolbar) to inspect crisp non-scaling bleed, wrap, safe-inset and contiguous seam ticks alongside readable mirrored lettering (`Mirror sides · keep text readable`). Choose **Mark proofs reviewed** to record a per-surface proof digest. If you later change one return thickness or round one corner in **Cabinet**, only the affected surfaces flag **Needs realignment** while unrelated surfaces, kick-panel crops and both detachable controller masks remain current and untouched.
4. **Worked Twin dock example.** On the 42-inch **Twin dock** (40.5-inch interior width between two 0.75-inch sides), **Return 2 · front face** measures **40.5 × 4 inches**, **Return 1 · underside** measures **40.5 × 7 inches**, and **Front · kick panel** measures **40.5 × 26.5 inches**. Linking a single calibration stripe across `left`, `front`, `return-1`, `return-2` and `right` keeps zero vertical gap across the front spine while leaving both docked stick panels (**Controller · Player 1** and **Controller · Player 2**, keyed by their own `controller-<slot-id>`) on their own independent masks. Switching **Print → Layout** to **Tiles** on US Letter (`8.5 × 11 in`, `0.25 in` margin, `0.25 in` overlap) reserves a printable registration band inside your page margin (`0.12 in` on sides/top and `0.24 in` at the bottom), numbers every `tile-NNN.svg` in row-major order (`R1C1`, `R1C2`, …) with corner alignment ticks and an inline 1-inch bar, and matches the **Budget → Artwork sheets** quantity exactly.
5. **Missing-image recovery.** In **Project → Sources**, you can test or clear a cached original with **Remove local copy** (or reopen a JSON reference copy on a fresh browser) without losing any layer, transform or controller mask. Choose **Relink original…** with the exact original file, save a revision and reopen to confirm the full artwork and both controller masks are restored.

Digital proofs, cut outlines and tile registration marks verify software layout only. Confirm physical panel fit, bend stretch, ink adhesion and hardware clearances on actual test stock before cutting or printing full graphics.

