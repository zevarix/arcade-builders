---
title: 'Export and restore cabinet plans'
description: 'Read cabinet dimensions, compare installed controller angles and recover the matching editable design from a printable plan.'
sidebar:
  order: 9
---

In the [studio](../../../), open **Cabinet → Shell** and choose **Export plan**. The downloaded `cabinet-plan.html` opens locally in a browser. It contains the current measurements and a copy of the editable cabinet, including unsaved edits. Choose **Save cabinet** separately to keep a revision on this device.

Choose [Workshop Ready](../workshop/) to resolve occupied faces, add engagement at each panel end and follow the cut sequence. The exported cabinet plan keeps the nominal cabinet schedule. The [sheet layout](#arrange-blanks-on-sheets) can use a matching saved workshop.

For individual panel thicknesses, joint depths and cabinet DXF files see [Joinery & cuts](../construction/). Use the [illustrated assembly guide](../assembly/) to inspect the numbered parts and their installation order.

For a custom side, box footprint or playing surface, open the corresponding layer in [Geometry Studio](../geometry/) and choose **Export SVG**. Check that perimeter against the panel ends, stock and joints before using the plan.

## Read the reference views

**Shell and datums** lists the shell size, support lift and assembled size separately. For example, the sides of **Lift-off duo** stand 28 inches high. The attached 28.5-inch pedestal brings the assembled height to 56.5 inches. A wall mounting height or separate tabletop affects height above the floor and stays outside the transport dimensions. The reference views on the printed sheet describe the shell alone.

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

### Work out blank quantities

Find **Shop sequence → Blank groups**. On the worked upright, each side starts as a 28 × 72 inch rectangle. The two 0.75 inch sides share one row. Their total run is 72 + 72 = **144 inches**, and their gross area is 28 × 144 = **4,032 square inches**. If you change one side to 0.5 inch stock, the plan separates the two sides and updates the cross-panel width to **37.25 inches**.

The strip row combines spans at the same inside width. Each step under a projecting ledge adds a separate span. Match each span to its face before deciding material, grain direction and thickness. Unknown spans leave the total unresolved. The area includes openings and side offcuts. Lay out the actual blanks on your stock and allow for joints, edge treatments, saw kerf and waste before buying sheets.

Look for **Held faces** when fitting a controller, player deck, display or marquee. These faces still appear in the reference schedule. The group totals leave them out until you decide what the insert replaces. Add any backing, supports, cut panels and inserts to your own purchase list.

### Rehearse assembly

Use **Assembly checks** with the actual hardware and the revision printed on the plan.

1. **Layout** — Mark the inside faces and rear datums. Compare any opening or bore with the part template and test on scrap. For a coin door, check the return under the ledge and the space needed to withdraw the mechanism.
2. **Dry fit** — Compare diagonals and ledge angles with the shell clamped. Match the supports listed in Parts and Review by location. For each caster, check loaded lift, swivel clearance, brake type and reach. A wheel brake alone can still allow swivel.
3. **Fit out** — With both players at a two-station deck, try the outer controls together and inspect the space below them. Check any removable mount, display and cable movement before fixing the panels.
4. **Service** — Clear the player positions before opening a coin door. Check the listed swing, lock access, tool space and component removal paths. Enter missing doors and removal plans in Review. Record actual observations under **Physical inspection** and export a new plan after any design change.

## Keep a cabinet trial

In **Cabinet → Shell**, choose **Export plan** and then **Record trial**. Check the full revision and units against the plan. Inspect the stock, deck, supports, controls, screen, doors, cables and transport path on the finished build. For locking casters, record the actual brake action under the supports check. Note which wheels can still turn or swivel.

Check each listed player position and record reach with the neighboring player present. For each dock slot, try seating and removal with the other position occupied. Mark anything you have yet to observe **Untested**. Explain exclusions. A **Pass** requires a target, an observation and evidence, even in a draft. For a failure, include the correction or retest. The printed record flags incomplete entries.

**Save trial JSON** keeps the record separate from the editable cabinet. Use **Print record** for a paper copy and **Open trial JSON** to resume on the same revision and units. A changed cabinet needs its own trial. Follow the [retest instructions](../../build/assembly-plans/) to compare two records without copying earlier private notes.

### Check the framing on the actual build

Use **Find a check** to search the printed part code, a door label or a dock position. **Needs review** shows untested, failed, excluded, incomplete or changed rows. Choose an entry under **Review checks** to jump to that row. Each plan starts with empty observations. The dimensions in the prompt come from the design.

- Record actual thickness and fastener choices. A dado is a flat-bottomed channel across the grain that seats another part. Record the joint engagement, remaining material and screw placement observed on matching scrap.
- Dry-fit each numbered rail, cleat, brace and frame piece. Note access to the attachment, any gaps and interference. Record both diagonals across the same four corners with the back fitted and check again with the service opening accessible.
- At each opening, record frame offsets, hinge travel and removal clearance. Check the path to the display, electronics, vents and cables with bracing in place.
- For a dock, keep the other stick seated. Record repeat alignment, release and connector access, then the full withdrawal path. Repeat for the other position. Compare the narrowest observed clearance with the plan.
- Record the assessment of actual loads, support, restraints and stability separately. Identify unresolved limits. Software does not establish a safe load.

Choose **Private ZIP** to keep the record, printable page and attached photos together. [Resuming a private record](../../build/assembly-plans/#keep-trial-photos-together) includes how to open an earlier checklist without transferring approval to new checks.

## Restore a design from the plan

1. Open the original HTML file in a browser and choose **Save editable cabinet JSON**. Keep both files. A printout or PDF loses the embedded download.
2. Open the studio on the destination device. Choose **Cabinet → File → Open cabinet JSON** and review the proposed replacement. **Cancel** keeps the current cabinet. Choose **Open cabinet** to inspect the imported copy.
3. Before changing measurements, export a second plan. Compare the full **SHA-256** value under **Revision** with the original. The identifier covers the normalized cabinet in inches. Changing display units leaves the identifier intact. Compare the mounted source identifiers and check previously recorded observations against the current design.
4. Choose **Save cabinet** on the destination device to keep the imported revision. Retain the original source files and project archives for [controller and Artwork images](../../studio/artwork/). Cabinet JSON includes cabinet face images and pinned measurements. Local history and separate source collections stay on the original device.

The HTML contains the editable copy, including any embedded face artwork and notes. Check those contents before sharing the plan.

## Arrange blanks on sheets

Open **Shell → Sheet layout**. Check the source above the layout. A matching workshop saved on this device supplies the current panel decisions and joint settings. Otherwise, you may see preset examples or a shell study. Changes made in Sheet layout are temporary, even after **Save printable layout**. To keep changes, use **Workshop Ready → Stock** and choose **Save on device**.

Enter sheet width, length, the margin you need on each edge and the **Saw kerf** measured from a test cut. The starting values are examples. Use the active inch or millimetre setting.

![Two blanks share a sheet with a margin around the edges and one saw kerf between them.](../../../assets/diagrams/sheet-layout.svg)

Try two 10 inch blanks across a sheet. With a quarter inch margin on each edge and a ⅛ inch kerf between the blanks, you need 20⅝ inches. A wider blade can move the second blank to another sheet. Leave rotation off to keep the specified grain direction. A rotated blank carries a 90° mark in the list.

Use the actual thickness for each side and confirm cross-panel stock under **Joinery & cuts**. Check any per-part thickness and grain overrides in the workshop. **Cross-panel thickness** can fill missing values for the preview. Leave it blank if those spans need different stock. Check excluded blanks and any separately supplied parts. The layout groups by material and thickness. Check finish before combining pieces. Treat the face spans as estimates, especially around doors and removable panels.

The first layout places the largest blanks by area. It then compares orders by long side, width and length, with different ways to split the remaining sheet. The count includes the same eligible blanks in every trial. The planner favors cuts that leave room for the full kerf, even if they require another sheet. Compare the offcuts as well as the counts. This search can save a sheet without guaranteeing the minimum possible count.

### Read the offcuts and yield

**Blank yield** divides the area of the rectangular blanks by the full sheet area. It includes material that may later become an opening or profile offcut. The margin and modeled saw loss are listed separately. Expand **Possible offcuts** for the size and position of each rectangle marked R1, R2 and so on. Numbers restart on each sheet. Check the actual grain, condition and size of a remnant before reusing it.

For example, take a 12.5 × 10.5 inch sheet with a quarter inch margin on every edge. The usable rectangle measures 12 × 10 inches. A 10 × 10 inch blank uses **76.2%** of the full sheet. With a ⅛ inch kerf, the remaining strip is **1⅞ × 10 inches**. Its upper left corner is 10⅜ inches from the left and ¼ inch from the top of the full sheet.

**Save printable layout** keeps the numbered diagrams, positions measured from the full sheet’s upper left, possible offcuts, yield, exclusions and the cabinet revision together in an offline HTML file. Match its blank numbers to the [assembly guide](../assembly/) for that revision. Print that file at a readable size. Save it before closing the layout. The placement order is one possible arrangement. Review offcuts, grain, joints, rebates, trim allowances and actual fit before cutting.
