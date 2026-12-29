---
title: "Saving and exporting"
description: "Resume sessions and create useful workshop documents."
sidebar:
  order: 5
---

For a quick file-format choice or recovery problem, see [Studio help and troubleshooting](../troubleshooting/). Controller saves the current design automatically in browser storage. It reports whether the most recent committed edit was saved. That is convenient for daily work but is not a cloud backup.

For linked graphics and original images across a controller and cabinet, use [Artwork Studio’s project ZIP](../artwork/#save-and-move-the-project). Choose **Project → Save on device** in Artwork to save local revisions. The controller archive below covers the controller design.

[Budget](../budget/#review-changes-and-share), [Wiring](../wiring/) and Artwork share the same project. For a private backup that includes workshop records, first save [Workshop Ready](../../cabinet/workshop/) on this device. Open [Project Studio](../project/), turn on all three privacy options, check the summary for the matching record and download the editable ZIP. The **Include budget prices and notes** switch under Project covers budget details only.

## Keep a portable project

Give your layout a title to identify it when reopening or sharing files. The title is saved in JSON, SVG document metadata and the PDF plan. Download filenames use a bounded, portable version of the title; PNG uses the filename rather than adding text inside the physical drawing. Untitled designs keep their existing filenames.

Choose **File → Save JSON** and store the file with your project. Open it later using **File → Open design**. The file contains panel geometry, controls, any optional button reference IDs, decorative face legends and groups. Older editors may discard legend metadata if they resave a newer file; keep the original JSON. Exact saved dimensions remain authoritative. Older version-one files without group metadata can still be opened.

The regular controller draft belongs to this browser profile and site. Two tabs using the regular draft share it. The last save wins, so keep one tab open for editing. Private browsing, clearing site data or changing sites can leave your saves unavailable.

The editor keeps separate storage slots for different design versions. Opening an older file can replace the active newer draft. Back up both designs before switching versions. Keep a project archive for any design that uses a local image.

## Local project library

Open **File → Projects**, select a named project and revision, then choose **Work on project**. The first visit copies that revision. Later visits resume the last autosave for that project, even if another revision is selected. Save a named revision for a durable checkpoint in the library. Reloading the same tab normally resumes the active project. Use **Return to regular draft** to open a revision over the regular controller or go back to that controller. Switching starts a new Undo history.

Only the controller changes with the draft. Cabinet, enclosure, wiring and other workspace files have their own save paths. Export a ZIP before switching devices. If another tab saves first, **Project not saved** means the edits are still on screen. Download a ZIP or save a separate project before reloading. Leaving a working copy does not erase it. Deleting its project removes its draft too.

Expand the saved slots in Projects to copy a readable earlier controller into a new project. Check its image assets before deleting anything. The original storage slot stays in place.

Open **File → Projects** to keep several controller designs on the same browser. The active canvas is a working draft with its existing autosave and session undo history. Saving a project creates a named snapshot; it does not bind future autosaves to that project.

- Enter a project and revision name and choose **Save as new project**. Existing working drafts, including older design versions, are supported without migrating or deleting their save slots.
- Select a project, enter a revision name and choose **Save draft as revision** to preserve a new immutable snapshot. Earlier revisions remain unchanged.
- Select a revision to inspect its measured geometry thumbnail, dimensions, component count, date and local artwork availability. The thumbnail deliberately excludes decorative artwork.
- **Open revision** replaces the working draft. Before switching, the library preserves an outgoing draft that is not already saved as a recovery snapshot. If recovery storage or the working-draft write fails, the in-memory draft is retained. The successful switch is undoable during the session. Select Recovered working drafts to reopen one of those snapshots.
- **Duplicate to new project** copies the selected revision under a new project identity without editing its source. **Download JSON** or **Download ZIP** exports the selected revision, not the current canvas. ZIP includes verified local artwork bytes when present; missing assets block complete ZIP export rather than silently omit artwork.
- Deleting a revision or project requires confirmation and is not undoable. It does not delete the active working draft or any artwork assets.

The library uses local IndexedDB storage and atomic snapshot writes. A stale library mutation from another tab is refused; choose Refresh to load the newer library. Opening a revision also checks that the active draft still matches the saved canvas. Ordinary working-draft autosaves are not a multi-tab collaboration system. The separate library leaves historical slots in place. Session undo ends when you reload. Wait for the **Project draft** status before closing the tab. A browser crash or forced shutdown can interrupt pending writes. If an autosave is damaged, Projects asks before discarding it. Select a healthy revision to start again.

There are at most 24 projects, 16 revisions per project and 12 recovery snapshots, with an 8 MiB serialized library limit and 1 MiB per design. No old revisions are automatically pruned. If a limit or browser quota is reached, export snapshots and explicitly remove entries you no longer need before retrying. Recovery can block a switch when full. Browser-local storage is not a durable off-device backup; clearing site data, eviction or changing browser profiles can lose the library and artwork. Keep complete ZIP backups outside the browser.

## Share a design link

Select **File → Share design** to create a self-contained compressed link. The complete normalized JSON is gzip-compressed and encoded in a URL fragment after `#design=v1.`. The transport version is independent of the design version. Nothing is uploaded, and the fragment is not sent in ordinary HTTP requests. Anyone with the link can decode the design; it is not encrypted and may remain in browser history or messaging services.

The recipient sees the title, panel size and component count before explicitly opening the shared design. **Keep current** leaves their workspace untouched. Opening replaces the active workspace and can be undone during the session. Save JSON backups first. Invalid, oversized or unsupported links do not modify the workspace. If compression is unavailable or a link is too large, share JSON instead.

## Choose an export

| Format | What it contains | Use |
| --- | --- | --- |
| JSON | Editable design data | Back up, share and reopen |
| SVG | Vector panel geometry at physical dimensions | Drawing and further editing |
| PNG | Raster preview, 3,000 px longest edge | Share a design |
| PDF build plan | US Letter plan, scaled overview, parts count, hole coordinates and warnings | Review and transfer measurements |
| Actual-size PDF | Vector through-opening template or separate raster artwork; chosen paper, calibrated 1:1 scale and overlapping tiles | Full-size paper mockup or print-shop file |
| CAD DXF | Separate analytic through and blind-depth contours, operation schedule and reference-only JSON in a CAD ZIP | CAD geometry review and handoff |
| Project archive (ZIP) | Controller JSON, verified local image when used, appearance and hole drawings, PDF plan, applicable underside and artwork views, and a manifest | Back up one controller or move it to another device |

### Restore a controller with its artwork

1. Choose **Export → Project archive**. The ZIP includes the available views for this snapshot, regardless of which view you have open. No files are uploaded.
2. On the destination device, choose **File → Open design** and select the **intact ZIP**. Extracting just the JSON leaves any local image behind. A CAD ZIP serves a different purpose and cannot reopen the project.
3. Check **Appearance** for the artwork and **Groups** for your layout. If you also saved an enclosure, [restore it separately](#save-or-exchange-an-enclosure).

If an image is missing, relink it before creating a complete archive. You can still export hole or underside drawings as SVG or PNG while the image is missing.

Designs can store band patterns from version 7, text and shape decals from version 8, emoji from version 9 and local image references from version 10. Standalone JSON and share links contain the reference only. A complete archive includes the image itself. Emoji in SVG and editable designs can vary between devices. PNG and PDF capture the exporting device's glyphs.

Decorated archives include an artwork-only SVG. The build plan shows a scaled appearance preview and leaves machining pages undecorated. Check the final artwork before printing.

### Read the hardware checks

Before and after preparing a drilling or clearance SVG/PNG, PDF plan or ZIP archive, the studio reports how many controls lack a hardware reference, how many saved references are unavailable, how many dimensions differ from their reference, how many otherwise matching references lack a documented bore or flange, and how many unknown openings are omitted from drilling. Unreferenced controls may have user-measured dimensions; the editor does not infer their provenance. A modified reference is counted separately from an incomplete reference. The same evidence summary is included in machining SVG descriptions, PDF build checks and the ZIP manifest. The PDF also retains individual reference and thickness notices. These notices do not block conceptual exports or change their measured geometry. Even zero unresolved counts do not qualify physical fit: verify the actual bore, mounting stack, retainer and underside clearance before cutting. Appearance exports remain independent of fabrication review. When optional version-eleven planning clearances are enabled, machining SVG metadata, the PDF and the ZIP manifest also retain their chosen allowances, warning counts and bounded advisory details. The download status reports the configured checks and unknown measurements. Neither the allowances nor their notices add cutting contours.

The selected 2D view determines the SVG and PNG drawing style. In 3D these exports use Appearance. Button-face legends are included only in the appearance view and its exports. The PDF component schedule names the legend but does not use it as a drilling mark. For design version 2 and later, drilling SVG and PNG captions count the unknown openings and blind cuts left out. On crowded panels with no clear caption space, the counts stay in the SVG description and the PNG carries only the drawing. Check the SVG before relying on a printed copy. For example, a spinner with no measured bore adds one unknown opening. A trackball with four measured blind insert holes adds four blind cuts. Its selected panel opening still appears at the diameter you applied. PDF schedules retain those component centers and mark the opening Unknown. The separate Underside clearance SVG/PNG view shows measured projections, planned blind recess outlines and advisory markers, distinct from through-cut geometry. PDF plans include advisory locations, thickness calculations and conditional tool guidance; no pocket or depth is automatically generated. Explicitly entered pockets have a separate diameter, depth and remaining material schedule; these do not enter the hole-center drilling view. PDF plans record footprint sizes, offsets, entered heights and projected conflicts; unknowns are reported. No complete manufacturer mounting pattern or three-dimensional clearance is inferred. Round-ended mounting slots are explicitly measured features, not a general arbitrary-shape CAD or machining facility. The PDF is a separate top-panel plan, not a complete enclosure cut list. Some labels outside its built-in font's supported character set may show replacement characters; original labels remain in JSON. SVG and PNG retain valid Unicode labels, but replace code points that cannot be represented in valid XML.

## Actual-size PDF: home printers and print shops

For a full-size print, choose **Export → Actual-size PDF**. **Export → PDF build plan** gives you a scaled overview and measurements. Select **Drilling template** for vector panel outlines, known circular primary openings and explicitly entered through mounting holes and slots. Unknown openings, blind operations, non-cut hardware projections and artwork are excluded. A known through-opening outside the panel blocks the export instead of being silently clipped. Review the geometry, warning counts and full build plan before using the result. This is a provisional paper template, not a qualified manufacturing file.

**Artwork only** produces a separate decorative PDF, with no drilling marks. It renders the current artwork locally, including native emoji and any verified local image, at up to 150 pixels per inch (PPI). The raster is capped at 6,000 pixels per side and 12 million pixels total; larger panels may have lower output PPI. Source image detail may be lower still. The dialog reports the output resolution; inspect the proof. Use the existing actual-size artwork SVG for vector artwork where the print service accepts it. A missing local image blocks artwork PDF export, not drilling export.

The paper choices include US Letter, Legal, Tabloid (11 × 17 in), A4, A3, 12 × 18, 16 × 20, 18 × 24, 24 × 36, 30 × 42 and 36 × 48 inches. These large-format choices are based on commonly available sizes such as [Staples engineering prints](https://www.staples.com/services/printing/engineering-blueprints/) and [poster prints](https://www.staples.com/services/printing/posters/). Engineering paper is intended for line drawings, not photographic artwork. Ask your provider which sizes, paper and true-scale print settings they support. There is no affiliation or ordering integration.

1. Choose portrait or landscape, and a paper margin from 0.25 to 1 inch (6.35 to 25.4 mm). Match the margin to the printer's actual printable area. The template reserves extra room for labels, registration and calibration.
2. For home printing, choose Tiled sheets and an overlap from 0.25 to 1.5 inches. The preview shows the rows, columns and sheet count. For a print shop, choose Single sheet and a paper size that fits the panel plus marks. If the panel will not fit, the app refuses to shrink it.
3. Download the PDF. Use its exact paper size and orientation, choose Actual size / 100%, disable fit, shrink, borderless expansion and additional poster tiling in the printer driver.
4. Print one test sheet. Measure both center-to-center sides of the square: 1 inch (25.4 mm). Check a longer known span against the design. If either axis is wrong or marks are clipped, correct the printer settings or margins and print another proof. Do not use a scaled or distorted template.
5. Print the remaining pages. Arrange them in row/column order; align matching X and Y registration ticks in adjacent overlaps. Trim one overlapping edge as needed, then tape the sheets together. Recheck a long span on both axes. Dashed frames and registration ticks are not machining contours.

All pages use 72 PDF points per physical inch. The on-screen preview is scaled for viewing, and the PDF asks compatible viewers not to resize it. Neither can guarantee the physical printer's output. No print settings change the editable design or its undo history.

## CAD DXF export

Choose **Export → CAD DXF** for explicit measured contours that can be imported into CAD software. The preview is a scaled view of the actual generated contours, not a screenshot or a cut program. Choose inch or millimeter output. Each preview corresponds to one DXF file, with the original operation labels, layer names and entity handles. DXF uses the front-left datum, X increasing right and Y toward the rear; it converts the studio's downward Y coordinate. FreeCAD converts both output units into its millimeter model using the file's declared units. Other consumers may require confirming the import unit or datum explicitly.

The dedicated CAD ZIP contains:

- **through-in.dxf** or **through-mm.dxf**: finished outer outline, known primary circular openings and explicitly measured through mounting circles or round-ended slots.
- Separate **blind-01**, **blind-02**, etc. DXF files, one for each distinct blind depth. All are expressed in the original top-view XY; the depth is measured from the original underside. They are not flipped machining setups.
- **operations.json**: units, panel dimensions, file and entity-to-source mapping, exact contour coordinates, blind depths, nominal remaining material, omitted unknown openings and fabrication advisories.
- **design.json**: the exact editable design snapshot with reference-only artwork metadata. This is not a complete image backup; keep the regular project ZIP for artwork bytes.

Review the selected files, depths, omissions and warning details before acknowledging the download. The exporter rejects conflicting through contours, out-of-panel or ambiguous measured operations, and numerically degenerate curves. It excludes visible hardware reference outlines, unknown openings, center marks, artwork and annotations. Separate files, not merely separate layers, distinguish through operations from blind depths. Do not combine the files into one machining operation. There is a maximum of 30 DXF files in a CAD package plus its two JSON documents; no depths are silently omitted.

The initial digital qualification uses independent ezdxf, LibreCAD, CadQuery and FreeCAD checks on asymmetric public fixtures in both units. This validates the tested geometric interchange, not every possible CAD/CAM consumer, toolpath, printer, material or actual hardware. Review native import dimensions, contour closure, intended operation and setup with your fabrication provider. Do not apply global scaling or automatic cutter compensation in the studio. Existing JSON, project ZIP, SVG, PNG and PDF downloads remain separate. See [CNC and laser preparation](../../build/cnc-and-laser-preparation/) for the workshop handoff.

### Check the imported drawing

Use **Check measurements** in the DXF preview to compare CAD coordinates, radii and blind depths. Choose a contour by file and handle. Save the separate inspection JSON to resume with the same export and units. See [the asymmetric opening example](../../build/cnc-and-laser-preparation/#compare-your-cad-import).

## Before printing or cutting

Open the SVG in software that honors its physical dimensions. Disable fit-to-page scaling if printing at actual size, measure a known span with a ruler, and check both axes. For larger panels use Actual-size PDF with tiled sheets or a suitable large-format sheet. The separate PDF build plan overview is scaled to fit its page; use its numeric schedule.

For CNC or laser preparation, read the [fabrication handoff guide](../../build/cnc-and-laser-preparation/). The drilling SVG contains review annotations and an inset stroked border; do not treat every path as a cut. Keep the authoritative JSON dimensions separate from cutter compensation in CAM.

Export before cutting, after the final dry fit, and after changes made during assembly. Never let a printed drawing outrank a measured physical component.

## Enclosure planner

Open **File → Plan enclosure** or **Panel → Plan enclosure**. The planner opens your saved case first. Check the controller name and panel size under **Box**. If the snapshot differs, choose **New from controller** for a fresh case. **Rebind to current controller** keeps the existing case and placement while replacing the panel after confirmation.

### Put a box under the panel

1. Enter **Box height below panel** in the units shown. Measure from the outside bottom of the case to the underside of the panel. The preview uses the panel's width and depth. The total includes the panel thickness once.
2. Rotate the model to inspect the edges. **Show internals** switches to control centers and recorded hardware bounds. **View controls** includes keyboard-accessible sliders. Raised controls use [documented button dimensions](../../reference/hardware-profiles/) where available; missing dimensions remain illustrative. Preview heights are excluded from fit checks.
3. Select **Mounting mode**. A new box starts as **Portable** in Controller and **Fixed cabinet deck** in Cabinet. The cabinet supplies the slope for a flat box. For a separate removable stick see [modular controls](../../cabinet/modular-controls/).
4. Choose **Save enclosure**. Only the enclosure draft changes. Closing an unsaved preview leaves the previous save intact.

### Refine the measurements

- **Custom measurements** handles unequal front and rear elevations, offsets, wall and base thickness, measured interior space and cabinet-provided support. Use it for existing assemblies with a custom shape, layer stack, installed hardware or service plan. The height shortcut stays hidden to protect those measurements.
- **Lid & access** lets you choose how to open the case. Set the access strategy, mounting mode and placement before adding layers or hardware. Changing the reference later asks you to confirm which measurements to reset.
- **Preview measurements** validates edited fields. Choose **Revert fields** to discard pending edits. Open **Review & drawings** for the top, front, side and underside projections and the checks they support. **Expand all** opens every section.

The footprint describes the exterior. Wall stock, usable space, clearance and support remain unknown until recorded. Check the actual parts before cutting.

### Add panel layers

1. Open **Plan enclosure** and open **Panel layers & mounting**. Older drafts open here automatically with their original panel, case and placement. Unrecorded layers start unknown.
2. Check that the frozen panel thickness is the **bare slab**. If it already includes the artwork or cover, adding those again would count them twice.
3. For a panel with no added layers, select **Bare slab only**. Otherwise choose **Add above** or **Add below** for each full, parallel layer. Work from the slab outward on each side, with no gaps. Choose a material and enter its thickness. Leave a thickness blank to keep the total unknown.
4. Choose **Preview measurements**. For example, a 0.75 in slab plus a 0.0625 in clear cover totals **0.8125 in**. The reference views still show the original slab. [Measure the complete stack](../../build/panel-and-mounting/#measure-the-complete-stack) separately at each mounting point.
5. Choose **Save enclosure** to keep your measurements. You can still undo a preview before saving.

**Remove** drops a layer from the pending edits. If a control uses that surface, change its contact or set its retention to **Unknown** and preview first. The planner preserves recorded slab material and other contacts. Layers with partial coverage or unsupported construction stay read-only. Recording an installation locks layers and mounting contacts.

Renaming a case keeps its measurements. Changing the panel, mounting mode, access, datum, body or placement can invalidate them. Review the groups listed before accepting a reset to unknown. Cancel and choose **Revert fields** to keep the previous preview.

### Check mounting thickness

1. Preview the panel layers or confirm a bare slab. Under **Mounting thickness**, choose a control from the frozen panel. The opening and center coordinates are shown for reference.
2. Choose **Measured contact** for a control that grips the panel. Choose **No clamp** if you know there is none, or leave **Unknown** when you lack measurements.
3. Select the actual **Upper contact** and **Lower contact**. For a retainer seated inside a measured recess, select **Recess or pocket floor**. Layer numbers count outward from each side of the slab.
4. Enter the [contact rectangle](../../build/panel-and-mounting/#check-the-contact-area) including the opening. Measure **Left X** from the panel’s left edge and **Rear Y** from its rear edge. Choose **Center on opening** only if the measured rectangle is centered. This fills the two coordinates from the width and depth you entered.
5. Choose **Preview measurements**. Check **Local thickness** and **Remaining slab**. Preview or revert your changes before choosing another control. Choose **Save enclosure** to keep the measurements with the case.

A hidden contact surface, incomplete coverage or a missing opening can leave the result unknown. Check a reported conflict against the original panel geometry. The calculation leaves the frozen panel and its cutting exports unchanged. Verify actual retention and material strength separately.

### Check installed hardware and supports

Finish the case, layers and mounting measurements first. Under **Hardware & clearances**, choose **Add part or clearance**. Give each item a distinct name so you can find it again. Choose **Occupied** for the body of an encoder, for example, and **Keep empty** for the space needed to plug in its cable. Enter each separately.

1. Leave **Evidence** at **Unknown** when a measurement is missing. Choose **Explicitly absent** only when you know the item is absent.
2. For **Measured** items, enter the minimum corner and dimensions relative to the assembly datum. For a part attached to a sloped panel, choose **Panel axes**. Measure X and Y from the rear left of the panel. Measure the offset below the original slab top and the height perpendicular to that surface. Panel placement is required to project the result.
3. Choose whether to check the item against your **measured usable interior**. A blank **Minimum gap and interior inset** leaves the requested allowance unknown. Zero allows touching bounds. This one allowance applies to every pair and requested interior check.
4. Choose **Preview measurements** after each item. Shading marks occupied bounds and dots outline space to keep empty. Select an item to see its bounds and comparisons. The largest signed gap along X, Y or Z is shown. A negative gap means the bounds overlap. Two empty regions may share space. Review [potential interference](../../build/enclosure/#separate-installed-parts-from-clearance) on the actual assembly.

Choose **Add support or pad** for each contact. For a rigid support or locator, choose the direction perpendicular to the faces. Enter the plane coordinate, starting coordinates and spans for each rectangle. Check the signed plane difference and overlapping area. Matching planes need positive overlap. A pad records presence, free thickness and any measured compression separately. Mark a connector or trim as **Nonstructural item**. Contact checks cannot establish strength or retention.

Use **Revert fields** to cancel an edit or **Remove item** to drop a previewed record. **Undo** restores a removal. To revise layers or mounting contacts, export the enclosure first, remove installation items and clear the allowance, then preview. To revise an installation linked to lid travel, clear the lid measurements first. **Save enclosure** and enclosure JSON keep the installation with the case.

### Preview lid travel in 3D

For a quick look at the current layout, choose [**3D** on the studio toolbar](../workspace/#inspect-in-3d). It includes your saved case when the controller revisions match. Use the enclosure planner to enter or preview measurements before saving.

Drag the **3D enclosure** or use **Rotate** and **Tilt** with the arrow keys. **Show internals** reveals control centers and opening references. Choose **Set up lid** to reach the next measurement. On a phone, open **View controls** first. The projections under **Review & drawings** stay in the closed position.

1. Choose **Hinged top** or **Removable top** under **Lid & access → Service access**, confirm **Panel placement** and preview the case. Complete the layers, mounting contacts and installed hardware. Add obstructions, extra material and clearance volumes explicitly. The case outline alone supplies no collision surfaces.
2. In **Lid travel and service**, choose the measured motion. For a hinge running along X, enter its Y and Z coordinates in the assembly frame, a signed opening angle and the measured stop limit. Positive rotation raises the player edge of a level rear-hinged panel. An unknown stop or an angle beyond it leaves the lid closed. For straight removal, enter signed X, Y and Z distances. Enter zero on unchanged axes.
3. Assign every item to its moving or fixed role. Assign **Service space** to release access while closed or tool access while open. Choose which rigid contacts support the closed lid. Record latch engagement, hold-open method and pinch review. For a connected cable, compare available and required slack, minimum and routed bend radii, and strain relief.
4. Choose **Preview measurements**, then **View in 3D**. Use **Open lid**, **Close lid** or the **Lid travel** slider. Camera position and slider movement do not edit your design. **Reset view** restores the viewing angle.
5. Read **Lid checks** for closed, moving and open comparisons. A lid may [catch an obstruction between clear endpoints](../../build/enclosure/#check-the-whole-opening-path). **Inspect motion** highlights a pair near the middle of its tightest reported interval. The interval bounds the movement conservatively. It cannot identify the exact instant of contact. Missing measurements and comparisons remain unknown.

**Save enclosure** and **Export enclosure JSON** preserve the measurements and assignments. To change hardware after recording travel, **Clear lid measurements** removes the motion, service evidence and assignments together. It keeps the hardware. **Undo** restores the previous preview. Verify movement, support and cable routing on the actual assembly before use.

### Read the enclosure projections

![Side reference showing a 12-inch sloped panel, 1-inch drop, 0.75-inch normal thickness and independent 14-inch case depth](../../../assets/diagrams/enclosure-slope.svg)

In this illustrative side reference, the panel measures 12 inches **along its plane**. A 1-inch difference between its rear and front elevations gives a horizontal run of approximately 11.9583 inches and a slope of 4.78 degrees. Thickness is measured normal to that plane; do not subtract it vertically. The 14-inch case depth is independent, and its rear and front body-top elevations are measured from the rigid bottom datum. A gap in this reference does not establish actual support.

![Top, front, side and underside reference projections of the same measured rectangular enclosure](../../../assets/diagrams/enclosure-views.svg)

All four references use the same 20-by-14-inch body and 18-by-12-inch panel in this example. X points right, Y toward the player and Z up. Top and underside retain the same plan orientation; the underside is not a mirrored machining setup. The separate dashed slab outline shows conservative projected bounds. These schematic figures omit installed controls and internal obstructions. For material stacks and measured recesses, see [panel and mounting clearances](../../build/panel-and-mounting/#measure-the-complete-stack).

### Save or exchange an enclosure

Open **Files & recovery** and choose **Preview plan** to inspect the case before downloading a [printable inspection plan and matching JSON](../../build/assembly-plans/). The plan includes a blank sheet for physical checks.

**Save enclosure** updates the current browser-local draft and retains up to 12 distinct recovery snapshots and 8 MiB total. You can also preview original drafts and earlier snapshots from the same list. The planner keeps those originals read-only. Preview a record and save to restore it. Discard a recovery record only when you no longer need it. A stale tab, unavailable storage or a full recovery store blocks writes. Export unsaved work before reloading a newer draft from another tab. Undo and Redo apply to the current dialog session. Closing with unsaved changes requires confirmation.

Choose **Export enclosure JSON** to keep a portable copy. To restore it, open **File → Plan enclosure** and select the file under **Import enclosure JSON (preview only)**. Check the frozen panel and case measurements. Files can be up to 2 MiB. Choose **Save enclosure** to keep the preview after reload. The enclosure file references local artwork. Keep the controller ZIP for the image itself.

The footprint and mounting-plane checks describe only nominal modeled conditions. Support contacts, installed controls, hinge/latch travel, wiring, tolerances and service clearance remain unqualified. The planner does not approve a cut, fit, strength or physical assembly.

## Dock planner

Open **File → Plan dock** or **Panel → Plan dock**. Use a saved enclosure or load its JSON. Each position keeps a copy of the measured case and panel. **Duplicate stick** shares that revision with an independently positioned copy. To [customize one stick](../../cabinet/modular-controls/#customize-one-stick), select **Edit enclosure copy** and choose **Apply to stick** after previewing the changes. To replace it from another source, select its slot, choose **Replace selected enclosure**, then load the new file or saved case. Review the two revisions before confirming. The origin stays in place. Recheck its tolerances, contacts, access and removal path.

**Preview measurements** updates the [dock comparisons](../../cabinet/modular-controls/). **Revert fields** cancels unpreviewed edits. **Undo** and **Redo** step through previews. **Save dock** stores the arrangement separately in this browser. Under **Dock files and recovery**, choose a previous save and **Preview save**, then save to restore. **Reload dock** returns to the current saved arrangement.

Use **Export dock JSON** for a portable copy. It includes the referenced enclosure snapshots and their controller data, with references to artwork. Keep image files separately. **Open dock JSON as a preview** lets you inspect a file before saving. **Preview plan** opens the [printable dock plan](../../build/assembly-plans/) with **Download plan** and **Matching JSON**. **Report JSON** exports the comparisons in inches for inspection. Reopen the dock JSON to continue editing.
