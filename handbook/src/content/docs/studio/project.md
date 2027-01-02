---
title: "Project Studio"
description: "Move an editable build, compare fitted parts, track orders and repairs, and print a workshop manual."
sidebar:
  order: 4.7
---

In the [studio](../../../), choose **File → Project Studio…**. This opens Artwork. You can also choose **Project Studio…** in the **Project** panel of Artwork, Wiring or Budget.

For a resumable [Workshop Ready](../../cabinet/workshop/) record, first choose **Save on device** inside that workshop. Check that the cabinet revision matches. The workshop can travel in a full private backup. Keep a separate workshop JSON with the original cabinet file for an independent copy.

Use **Backup** to keep editing on another computer. Use **Documents** to give a workshop the plans and labels for one revision. Keep the editable backup even if you print the entire manual. For built-in player stations, use the station schedules to review control positions. The separate controller drill files do not describe the station deck.

## Move a build to another device

1. Check that the open project includes the cabinet you want. The project can hold your current controller and an earlier controller fitted to the cabinet at the same time. A fitted dock includes its pinned enclosures. Export any separate planner drafts you also need using their [own save controls](../saving-and-exporting/).
2. In **Backup**, review the build summary. For a private backup, turn on all three options under **Include private details in this export** and check the summary for the matching Workshop Ready record. Choose **Download full backup ZIP**. With no private options selected, the button reads **Download shareable ZIP**. Selecting only some groups gives a **Download custom ZIP** button. Keep it intact. The ZIP includes the artwork originals and their metadata. Project JSON only keeps references to those originals.
3. On the other device, choose **Backup → Preview ZIP or JSON…** in Project Studio and select the ZIP. Review the preview before choosing **Open project**. Check the number of originals, dock slots, leads, orders and service records. Compare the current and incoming prices, build value and purchases. Look for removed or replaced records and changed or absent components. A shared copy can replace prices with **Unknown**. Choose **Cancel** to leave the open build unchanged.
4. Check the faces in [Artwork](../artwork/), the fitted panels in [Wiring](../wiring/) and the scope in [Budget](../budget/). Choose **Save on device** to keep a local copy. A new local save keeps one **Previous revision**. Clearing browser data can erase both.

When you open a ZIP from Artwork or the main File menu, a project without artwork layers returns to Cabinet if the build includes one, or Controller otherwise. An import from Budget or Wiring stays in that workspace. Open **File → Project Studio** for project-level Undo.

The new project ZIP uses archive version 4. The editor checks the project and component revisions and verifies the included images before opening. If an archive fails validation, keep your current build and try another intact copy. For missing image references in a JSON project, choose **Relink original…** in Artwork and supply the exact file. Older controller archives still open with **File → Open design**. For an earlier Artwork project use **Project → Open ZIP or JSON…**.

Project Studio keeps up to 12 changes in memory, including project restores. From Artwork, Budget or Wiring, choose **Project → Undo project change** to return to the previous build. You can also use **Undo** or **Redo** in Project Studio before making other edits. Editing outside Project Studio or reloading clears this history. Save a separate ZIP before trying several revisions.

## Choose what to share

All three options start off when you open Project Studio. Switching tabs resets the options. Choose what to include separately for **Backup** and **Documents**.

- **Service history and private notes** includes dated repairs, part replacement notes and budget notes.
- **Prices, suppliers and orders** includes private quotes, vendor details and purchase records.
- **Measurements and review evidence** includes fitted enclosure measurements, personal reach and seating measurements, installation checks, review observations and measured electronics ratings.

Leaving any one group off omits the entire Workshop Ready record from the exported project. Check the preview before restoring a copy. For a private bench folder with the matching cabinet and workshop files, use **Workshop Ready → Shop packet ZIP**.

Build dimensions, board clearances, cable routes and lengths, item names, stock counts, labels, instructions and artwork can still reveal personal information. Review the contents of a separate copy before [sharing a build](../../start/share-your-build/). Check original image metadata in particular. Removing private fields can change the exported revisions. Keep your full private ZIP so omissions in a shared copy do not become permanent.

## Update one detachable controller

Suppose the right fight stick has a revised panel and the left stick still fits. To compare just the right panel, keep the two positions distinct even if they began as identical enclosures.

1. In **Revisions**, set **Component to update** to the right player's panel. Check its installed revision under **All component revisions**.
2. Choose **Compare current controller** if you edited the right panel in Controller. Otherwise choose its controller JSON. To replace the enclosure as a unit, choose that slot's enclosure instead and compare a saved enclosure or its JSON. Enclosures, docks and cabinets must match the installed identity.
3. Review the proposed change. Look for removed controls, disconnected leads, affected artwork faces and budget rows to revisit. Choose **Cancel comparison** to leave the build as it was, or **Apply revision** to update the open project.
4. Check each player's assignments, including the unchanged stick. Repair disconnected leads in Wiring. Recheck the artwork crop, stock, support and removal path. Changing a fitted panel clears affected enclosure measurements and mounting checks. Measure again after the dry fit.

A matching revision means the saved data agrees. Physical fit, restraint and access still need a trial on the real assembly. See [modular controls](../../cabinet/modular-controls/).

## Find a replacement part

In **Parts**, search by name, code, revision or mounting detail. Select **Part number** or tap a numbered shape in the exploded drawing. Adjust **View angle** and choose **Isolate selected part** to see a hidden piece. Dashed shapes show reference geometry.

Match the code, revision and mounting location to the printed sheet. Enter the replacement detail and choose **Save replacement note**. A new note replaces the previous note for that part. Clear the field and save to remove it. Use **Service** for a dated history that survives later part changes.

## Order only the missing packs

Set scope, existing stock, kit contents, pack sizes, currency and dated quotes in [Budget](../budget/). In **Purchases**, choose **Item by supplier** to compare consolidated versus split supplier plans offline, apply a chosen plan reversibly with atomic **Undo** and **Redo**, or record manual orders against each requirement.

For example, a build needs **10 buttons**. You have **2 on hand** and the supplier sells packs of 4. Budget allows for two packs. Mark one pack **Ordered** and the shopping list shows **one pack left**. When a shipment arrives, record a **partial receipt** or mark the order **Received**. Recording a receipt shifts units from committed to received without changing **On hand** — counting those delivered buttons again as existing stock would double count them. **Installed** hardware status remains separate from received deliveries.

- **Frozen order terms:** Recording an order freezes its pack size and pack price at order time, so later supplier or pack-size changes never rewrite historical orders.
- **Partial receipts and cancellations:** Planned and cancelled orders give no credit for unreceived packs. Cancelling a partially received order releases only the unreceived remainder while preserving every pack already delivered.
- **Review holds:** Use **Review** to find changed estimates, stale selections, unknown quantities and unresolved quotes. Check changed rows in Budget and confirm earlier orders before relying on them.

Choose **Download missing items** for a complete CSV of the whole active scope, including unresolved quantities and rows hidden by any active search or status filter. Keep the privacy switch off for a **Shared design** list (no private quotes, suppliers, prices, orders or URLs), or opt in explicitly for a **Private order list** CSV or offline printable HTML sheet with selected SKUs, source kind, pack size, surplus, subtotals, per-supplier shared charges, quote dates and build revision.

To move or recover your quotes, supplier terms and order history, open **Backup**, enable **Prices, suppliers and orders** (or all three privacy options for a **Download full backup ZIP**) and verify the incoming counts and totals in **Preview ZIP or JSON…** before choosing **Open project**.


## Record a repair

In **Service**, choose the serviced part and confirm its revision and date. For example, record “Player 2 button sticks” under **Symptoms or work**, identify the replacement switch and enter the observed result under **Checks and results**. Choose **Add service entry**. The newest dates appear first. Earlier revisions and removed parts keep their original entries.

Save the project again after recording work. Include service history in your private backup. Keep the dated record with the actual tests you performed.

## Print the workshop documents

In **Documents**, choose **Download assembly manual** for a single printable HTML file. For a package, choose the sections you need under **Include in ZIP**. For private records, select **Evidence and workshop records** and enable the matching privacy options.

- **Assembly manual** brings together the component revisions, tools, numbered assembly steps, hardware, connections, open checks and a physical inspection sheet.
- **Plans and wiring** includes the available controller, cabinet, dock, enclosure and electronics plans.
- **Part and wire labels** helps pair numbered parts and leads with the same build revision.
- **Fabrication references** includes available stock schedules, panel drawings and operation depths. Review the [machining guide](../../build/cnc-and-laser-preparation/) before using any drawing.
- **Evidence and workshop records** includes the permitted review observations, service records and purchasing information.

Choose **Download documentation ZIP** and extract the files into one folder. Open `index.html` offline. Read **Omissions** before printing. Missing measurements, unknown openings and excluded sections can leave a set incomplete. The manifest lists the revision, selected sections and file checksums. Keep the files together and use the browser's print command for the HTML pages.

Check part codes against the actual hardware, verify drawing scale and record the physical trial on the inspection sheet. Keep separate trial files and original images with the editable backup. The documentation ZIP cannot restore the project.
