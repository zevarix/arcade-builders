---
title: "Studio help and troubleshooting"
description: "Recover saved designs, understand disabled controls, choose exports, and get help with keyboard and touch editing."
sidebar:
  order: 6
---

Use this page when the editor does not behave as you expected. For a complete walkthrough, start with [Workspace and canvas](../workspace/) or [Your first project](../../start/first-project/).

## My design did not return

Check **File → Projects** for a separate project draft. **Work on project** resumes it. If browser storage is unavailable or the project was removed, a warning appears and the regular controller opens. Confirm the project name before editing. If you see unsaved edits, export them to ZIP before closing the tab. Recover a readable earlier slot from Projects or open your downloaded archive.

If the save status says storage is unavailable, preserve your current work before reloading or clearing anything. Use **File → Save JSON** for geometry, or **Export → Project archive** for a complete snapshot with local artwork. If the original draft is unavailable, do not overwrite it with a new example until you have recovered the saved copy or deliberately decided to replace it.

Browser saves belong to a particular browser profile and site origin. The GitHub Pages project address and arcade.builders have separate local storage. Clearing site data or using a different profile can remove access to both saved revisions and image assets. There is no account recovery service.

Open **File → Projects** to look for a named revision or Recovered working drafts. Use **File → Open design** for an existing JSON or ZIP backup. Opening a library revision preserves a distinct outgoing draft before replacing it. The library does not automatically recover every historical versioned save slot. See [local project library](../saving-and-exporting/#local-project-library).

A project-library message about another tab means the library changed since it was opened. Refresh the library before another mutation. If the working draft changed in another tab, back up the draft you have before reconciling it; ordinary canvas editing is not collaborative. A full recovery library blocks a switch rather than silently pruning a snapshot. Download and deliberately remove a saved entry if you need room.

## Which file should I use?

| I want to… | Choose |
| --- | --- |
| Reopen editable geometry | JSON, or a saved library revision |
| Move a controller design and local panel image | **Export → Project archive** in Controller |
| Move linked layers and the original image files | [Artwork → Project → Download shareable ZIP](../artwork/#save-and-move-the-project) |
| Print graphics for a whole build | [Artwork → Print → Download print ZIP](../artwork/#prepare-the-print-package) |
| Send a compact design link | **File → Share design** omits local image bytes |
| Share a picture or drawing | Appearance SVG or PNG |
| Review known openings | Hole centers SVG or PNG |
| Check measured underside features | **Underside** view and PDF build plan |
| Print a full-size paper mockup | **Export → Actual-size PDF**, tiled or single sheet |
| Prepare a decorative surface | Artwork-only SVG or artwork PDF |
| Exchange measured contours with CAD | CAD DXF ZIP, with its operation schedule |

Keep the original file unchanged if it does not open. **File → Open design** accepts supported design JSON or Arcade Builders project ZIP files, not arbitrary images, PDFs, SVGs or general ZIP archives. Unsupported versions, invalid measurements or damaged archive data are rejected rather than guessed. See [design format](../../reference/design-format/) and [saving and exporting](../saving-and-exporting/).

## Why is a wiring connection missing?

Open [Wiring](../wiring/) and choose **Worksheet**. Select the panel and control terminal. On a narrow screen, scroll the toolbar sideways to reach these controls. Use **Encoders** to add a board. Choose a terminal in **Connect**, enter the action and press **Connect**. **Checks** lists missing references and conflicting pins. If you replaced a board, assign the new pin explicitly. Undo can restore the previous map.

A controller share link does not include the wiring. Use **Project → Download shareable ZIP** for the whole build. Check wire IDs, action and connector labels before distributing the ZIP, diagram or CSV.

## Why is a control or Apply disabled?

The editor requires a valid selection or explicit proposal before certain operations. Check the explanatory text in the inspector or dialog instead of repeatedly clicking a disabled control.

| Situation | What to check |
| --- | --- |
| No component selected | Choose or add a control. Single-control editing is hidden during temporary multi-selection. |
| Layout unavailable | Choose a group with a supported number of action buttons. Auxiliaries and joysticks do not count. |
| Layout or reset confirmation disabled | Choose a preset or starting point explicitly, then resolve reported conflicts. |
| Transform unavailable | Choose a named group or temporary selection; select all members of affected named groups. Align needs two independent objects, distribute needs three. |
| Recess editing unavailable | A known through-opening is required. |
| Connect pockets unavailable | Choose **Underside** on the toolbar, then **Panel → Connect pockets**. Create at least two measured recesses or pockets first. |
| Single-sheet print unavailable | Choose larger paper, orientation or tiled sheets. The design will not be shrunk. |
| Undo or Redo disabled | There is no edit in that direction in the current session. |

A layout supporting eight action buttons does not necessarily support five, six or seven. See [groups and layouts](../groups-and-layouts/) for counts and selection rules. Invalid numeric entries, unsupported geometry and conflicts may also prevent Apply. The status above the drawing describes constrained moves; the separate warning area identifies modeled geometry problems.

## A component does not fit, or the hole looks wrong

The visible diameter and the mounting hole are different measurements. A generic button starts with an illustrative 28.575 mm (1.125 in) hole, not a manufacturer-specified 30 mm bore. Choose a documented reference where available or enter the measured opening and visible envelope separately. Reference warnings identify missing evidence, modified dimensions and documented thickness limits; an unchanged reference still does not guarantee fit.

An unknown trackball or spinner opening is not a zero-size hole. Keep it unknown until measured; drilling exports omit it. Check retaining nuts, clips, the complete material stack, mounting plate, wiring and actual control movement. Optional clearance allowances add advisory checks, not guaranteed safe distances. See [components](../components/) and [panel and mounting](../../build/panel-and-mounting/).

## I cannot see or move the right control

Use the units selector in the status bar to switch between inches and millimeters. Use [Zoom & pan](../workspace/#zoom-and-pan-the-workspace) to reveal a small or clipped control; **Fit view** restores the whole panel. Exit Pan mode before dragging components. Exact X/Y fields are available in Selected component; the inspector follows the active selection.

A group moves as a unit. A temporary selection containing only part of a named group cannot move together until the complete group is selected. Use the component list or the canvas selection to identify the controls. Removing a component does not automatically remove its group or its owned pocket.

### Keyboard and touch

Open **Help → Keyboard shortcuts** for the verified key reference. In 2D, use **Focus on canvas** and <kbd>F2</kbd> (or **Edit selected**) to switch between the control and its inspector. The [keyboard-only walkthrough](../components/#keyboard-only-editing) explains movement and history shortcuts. If the arrow keys read the page or turn the camera, follow [Move a button with Orca](../workspace/#move-a-button-with-orca) to check reader focus, 3D mode and axis selection. Text fields and open dialogs retain their own native keyboard behavior.

On a narrow screen the inspector is below the drawing. Use the **Controls** list, inspector tabs and exact numeric fields for precise changes. Use **Multi** to select by tapping, then **Arrange → Group selection** to make a named group. Zoom in on the 2D drawing and choose **Pan** to swipe with one finger. If a swipe is difficult on your device, use the four pan commands under **View**. Choose **Fit panel** to reset the view and leave Pan. Use the group controls for touch edits. A pointer or keyboard can move a complete temporary selection.

Automated Chromium, Firefox and WebKit checks and mobile viewport tests exercise these workflows. These are not full screen-reader or physical-device qualification, nor a claim of WCAG conformance. Report barriers through the [accessibility issue form](https://github.com/zevarix/arcade-builders/issues/new?template=accessibility.yml).

## I want to start over

Use **File → Reset design**, then choose Restore default example or Start with blank panel. Both replace the working draft; the blank choice preserves its panel dimensions and finish while clearing title, controls, groups, pockets and artwork. Save a named revision or portable backup first. Cancel preserves the design, and session Undo can reverse an applied reset. Reset does not delete named revisions or stored image bytes. See [reset and blank workspace](../workspace/#reset-or-start-a-blank-workspace).

## The enclosure shows an earlier panel

The planner keeps a separate snapshot. In **File → Plan enclosure**, compare **Frozen controller** with your current design. Export the saved assembly first if you want to keep it. Use **Rebind to current controller** to retain the case and panel placement, review the new projections, then choose **Save enclosure**. [Read the enclosure workflow](../saving-and-exporting/#enclosure-planner).

## An export failed or the artwork is missing

Read the export status. Keep a JSON backup before troubleshooting. A local image referenced in JSON or a share link is not included in that file; missing or invalid artwork blocks complete appearance exports and ZIP backups. Relink the exact image, deliberately replace it, or open a complete ZIP. The measured drilling and clearance views remain available without the artwork.

PNG and PDF are produced locally, not by a remote export service. If a browser refuses a download, check its download settings and retry in a current supported browser after preserving your draft. A library download uses the selected revision, not the active workspace.

## My printed drawing is the wrong size

The ordinary PDF build plan is a scaled overview and numeric schedule. Use **Actual-size PDF** to select the intended paper size, margin and overlap. Print a test sheet at 100%, measure both axes of the calibration square and a longer known span, and correct the printer settings before assembling tiles or cutting. Read the [actual-size printing guide](../saving-and-exporting/#actual-size-pdf-home-printers-and-print-shops).

Neither the paper template nor the drilling SVG is a cut-only machine program. Before handing a design to a shop, use [CNC and laser preparation](../../build/cnc-and-laser-preparation/) to review actual hardware, through and blind operations, stock, and compensation responsibility.

## What's new?

The live studio and handbook receive validated updates from the main branch. A live Pages update is not necessarily a versioned release. Published release notes and downloadable versioned artifacts, when available, belong in the [GitHub release history](https://github.com/zevarix/arcade-builders/releases). The [merged changes](https://github.com/zevarix/arcade-builders/pulls?q=is%3Apr+is%3Amerged) show engineering integration history, not a guarantee of live deployment. We do not duplicate release notes here.

## Get help or report a problem

Use [discussions](https://github.com/zevarix/arcade-builders/discussions) for questions about using the studio. For a reproducible bug, use the [issue forms](https://github.com/zevarix/arcade-builders/issues/new/choose) with the **Build** number from the status bar, browser, steps, expected and observed result, and an optional nonprivate JSON example. See [sharing a design or build](../../start/share-your-build/) before posting. Do not upload private artwork, personal project data or credentials. Use the [private vulnerability reporting route](https://github.com/zevarix/arcade-builders/security/advisories/new) for suspected security vulnerabilities.
