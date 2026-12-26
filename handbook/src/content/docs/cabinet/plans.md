---
title: 'Export and restore cabinet plans'
description: 'Read cabinet dimensions, compare installed controller angles and recover the matching editable design from a printable plan.'
sidebar:
  order: 9
---

In the [studio](../../../), open **Cabinet → Shell** and choose **Export plan**. The downloaded `cabinet-plan.html` opens locally in a browser. It contains the current measurements and a copy of the editable cabinet, including unsaved edits. Choose **Save cabinet** separately to keep a revision on this device.

## Read the reference views

Open the [worked upright](../planning/#shape-an-upright) for a quick cross-check. Set the studio to inches before exporting.

1. **Front** shows the outside width and height. The example measures **38.5 inches** across. Subtract 0.75 inch of side stock twice to get **37 inches** between the sides.
2. **Side** places the rear at the left. Follow the station table around the perimeter, starting at the rear underside. The worked example measures **72 inches** high. Compare each ledge endpoint with its station.
3. **Plan** looks down from above with the player at the bottom. The shell measures **28 inches** deep. A projecting controller or handle can make the assembled cabinet deeper. Check [transport clearances](../planning/#check-a-doorway-before-moving-the-cabinet) separately.

Each view has its own scale bar. The horizontal and vertical axes use the same scale within a view. A printer can resize the page. Use the written dimensions for inspection. Prepare a separate measured drawing for cuts and holes.

### Compare the base and the floor

A counter changes the playing height without changing the shell. Try this separate example with a supported cabinet.

![A 22 inch support and 2 inch feet raise the shell base to 24 inches. The ledge drops from 36 to 34.5 inches above the floor.](../../../assets/diagrams/cabinet-plan-heights.svg)

- A 22 inch counter plus 2 inch loaded feet puts the shell base **24 inches** above the floor. Measure support height and loaded lift separately to avoid counting either twice.
- The rear ledge sits 12 inches above the shell base. Its floor height is 24 + 12 = **36 inches**. At the player edge the ledge sits 10.5 inches above the base, or **34.5 inches** above the floor.
- A 12 inch horizontal run and a 1.5 inch drop give **12.0934 inches** along the slope and a pitch of about **7.125°**. Positive pitch drops toward the player. Measure the sloped panel along its face.

The plan uses the tallest known loaded support. If the supporting surface height or a loaded height is missing, leave the floor measurement unresolved. Verify contact at each foot with the cabinet assembled.

### Compare the mount and the playing surface

Under **Controller placement**, read each installed station separately. The mount row follows its bearing surface. The second row follows the playing surface or the panel top when the finish is unknown. Compare the rear and player-edge heights, horizontal run, true length and pitch.

A case with a 3° wedge on a 4.125° ledge gives a 7.125° playing surface. A flat case on that same ledge stays at 4.125°. Check both cases if you use a [removable dock](../modular-controls/). A visual controller snapshot alone cannot establish the seat, restraint or thickness of a finished assembly.

## Inspect stock and unresolved measurements

The stock schedule gives the bounding dimensions of each shaped side and the spans between the sides. Check which panels the bezel, marquee, controller or inserts replace before totaling quantities. Confirm each opening independently of the visible graphic. Use the [parts plan](../accessories/#save-print-and-price-the-design) for the individual mounting requests.

Read **Digital checks** before printing. Follow up on missing measurements and possible conflicts, including the space needed for access, vents and removal. In **Physical inspection**, record the project revision, prototype, actual measurements and corrections. A blank record means the physical check is still outstanding.

## Restore a design from the plan

1. Open the original HTML file in a browser and choose **Save editable cabinet JSON**. Keep both files. A printout or PDF loses the embedded download.
2. Open the studio on the destination device. Choose **Cabinet → File → Open cabinet JSON** and review the proposed replacement. **Cancel** keeps the current cabinet. Choose **Open cabinet** to inspect the imported copy.
3. Before changing measurements, export a second plan. Compare the full **SHA-256** value under **Revision** with the original. The identifier covers the normalized cabinet in inches. Changing display units leaves the identifier intact. Compare the mounted source identifiers and check previously recorded observations against the current design.
4. Choose **Save cabinet** on the destination device to keep the imported revision. Retain the original source files and project archives for [controller and Artwork images](../../studio/artwork/). Cabinet JSON includes cabinet face images and pinned measurements. Local history and separate source collections stay on the original device.

The HTML contains the editable copy, including any embedded face artwork and notes. Check those contents before sharing the plan.