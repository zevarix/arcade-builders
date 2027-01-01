---
title: 'Workshop Ready'
description: 'Check panel decisions, grain and sheet size, rehearse service access and save a private shop packet for one cabinet revision.'
sidebar:
  order: 10.1
---

Open a cabinet in the [studio](../../../). Save **File → Export cabinet JSON** first. Choose **Workshop Ready** from **Shell** or **Review**. Cabinet Review covers the design. Workshop Ready tracks separate stock decisions, physical checks and progress. The heading shows the cabinet revision and part count. Every Cabinet Legend has its own mockup check. Read it again if you change the original design.

## Follow the first build

Open **First build** to work through Purchasing, Mockup, Pre-cut, Assembly, Wiring and Final inspection. Each step links to its tools and shows what remains unresolved. Check a step to remember where you stopped. Save the workshop to keep those marks. Physical checks and holds stay open until you address them separately.

In **Pre-cut review**, choose **Review hardware and measurements**. In **Hardware**, match each planned part to the purchased model at its actual position. Record the measured opening or size, recess depth where applicable, clearance, fastener or retention method and fit evidence. Choose **Substitute** for a replacement and reconcile the design before cutting. Confirm measurements on the part in hand. After assembly, check installation, retention, travel and access separately. For each stick, check the encoder, plug labels and cable slack against the [wiring plan](../../studio/wiring/).

### Check the order and the connections

Choose **Save on device** before leaving Workshop. **Shopping list** opens [Budget](../../studio/budget/#reconcile-the-shopping-list) with the saved copy of the cabinet stock plan. Choose **Combined** in Budget to include the cabinet and both mounted sticks. The loose controller stays separate when a dock is present. Identify the two dock positions separately and count the shared receiver once. Download the private shopping sheet for the store.

Expand **Hardware compatibility** in **First build**. Open a group and then a part to compare the plan with the measurements, installation record, switch connectors and project wiring. **Print review (HTML)** downloads the private comparison for that workshop revision. Bring it up to date after changing the wiring. A measured substitute or a recorded installation can still have a conflict.

For each mounted stick, check the assigned encoder, board position, detachable plug and USB path. An unassigned contact needs a wiring plan. **Open Wiring** takes you to the project. Check **Controller Studio → Hardware** and the cable route in **Electronics**. Use the [Batocera checklist](../../build/testing/#batocera-commissioning) first with one stick, then with the other and finally with both.

### Follow a discrepancy to its retest

If a part behaves differently from the plan, open **Build discrepancies**. Select the player, piece, receiver or hardware position and choose **Add discrepancy**. Record what you expected and what you observed, including units. For example, a prototype might seat correctly with the cable removed but lift when the connector is in place.

Describe the corrective work and enter fresh retest evidence. **Failed · keep open** keeps the attempt in the history. After another adjustment, repeat the test and record the result. Choose **Passed · close** only after observing a successful retest. Use **Reopen** if the problem returns. Changes to the workshop plan require a new check. Earlier attempts stay visible on the same cabinet record.

Incomplete entries count as open. **Pre-cut review** and the cut sequence flag outstanding discrepancies. Save the workshop JSON or shop packet to keep this history. The private **Bench report** includes the observations and results. Keep the original cabinet and workshop pair when moving to another cabinet revision.

## Prepare for a dry fit

Select **Build qualification** (**Qualify** on a phone). Match the workshop revision to the one on your paperwork. Start with the first unresolved item.

1. **Panels & sheets** previews a group of changes. Choose a panel, how to supply it and the source of its dimensions. Use **Next unplaced panel** to work through the job. For a sheet that is too small, try a suggested second size or enter one you can actually obtain. Check the updated counts. **Cancel** discards the preview. **Apply changes** commits the group and resets physical confirmations.
2. **Review stock** to distinguish examples from measured stock. **Joints & screws** and **Cut sequence** let you check how the parts will fit and what the saw can reach. A full layout alone does not tell you whether a cabinet will stand or a controller will clear its latch.
3. **Download fit sheet** and print the HTML. The same worksheet is in the private shop packet as **04-fit-sheet.html**. Write actual measurements in the blank spaces. Leave them empty if you cannot verify them. Use **1:1 patterns** when you need a scale drawing.
4. Choose **Record observation**, select the matching numbered check and enter the date, result and what happened. Include units and an optional reference to a photo or test record. For photos use **Cabinet → Record trial**. A reference stores the name only. Keep the evidence alongside your private backup.
5. A blocked or failed check stays open. Select it again after correction and **Record retest**. Previous attempts remain in **History for this check** and the private **Bench report**. A new workshop revision requires fresh observations. Even after a pass, confirm the result separately in **Pre-cut review**. Download the updated workshop JSON or save on device before closing.

### Dock compact 32 with two removable sticks

The original plan places 10 of 12 blanks on three sheets. The count omits two decisions. **P07** is the cabinet ledge beneath the receiver. It is separate from the two controller cases. **P08** is the face around the display. For a solid surround with a screen cutout, choose **Make** and retain the full blank. Choose **Opening** only if the entire face stays open and document how the display is supported.

On the worksheet, compare the display body, viewing opening and mounting space. Check the receiver from the specified datum. Test each stick with the other still seated, including the latch, plugs and full removal path. Record each result separately. Check that you can also remove the display. Use the dimensions on your own revision after editing the shell or controller.

For a recessed plate, open **Cabinet → Shell → Machining**. Choose one dock position and [plan its mounting cuts](../../build/panel-and-mounting/#plan-a-recessed-mount). Repeat for the other stick. **Update panel** changes only the selected panel. Cabinet **Undo** restores the previous revision. Workshop records stay with the revision they describe. After an edit, recheck the affected case, support, wiring and removal path.

### Try a portable case

In **Dock → Compare case prototypes**, open **Compare C1** or **Compare C2**. Each trial starts from that stick’s current plan. On Dock compact 32, try an 11-inch case depth with ½-inch walls, a ¼-inch floor, **Sides through** and **Inset**. The floor shrinks to **17 × 10 inches**. The original 12-inch top projects 1 inch past the body. Check support at that edge.

Switch **Mounting** between the receiver, a portable base and raised feet. With a 3-inch body, a ¾-inch top and ½-inch feet, the top sits 4¼ inches above the table.

![An 11-inch case under a 12-inch top leaves a 1-inch overhang. Half-inch feet lift the top to 4¼ inches.](../../../assets/diagrams/portable-prototype.svg)

The comparison assumes a level slab. Receiver room measures the space left at the front and top before hardware and allowances. Check the actual controls, hinge swing, plugs and release with the other stick in place. **Reset trial** reloads one plan. Leaving Dock discards both trials. Record your final choices on the actual case and repeat physical checks after any change.

### Compare the case floors

Open **Dock** and expand **C1** and **C2** separately. Record material, measured thickness and source for the top, walls and floor. Choose which walls run through and how the floor seats. Track each piece here. Sloping bodies need a separate bevel layout.

![C1 has a 17 by 11 inch inset floor. C2 has an 18 by 12 inch floor under shorter walls.](../../../assets/diagrams/workshop-sample.svg)

Both example bodies measure **18 × 12 × 3 inches** before the top. Try **Sides through** with hypothetical ½-inch walls and ¼-inch floors. The side walls run 12 inches. The front and rear fit between them at 18 − 2 × ½ = 17 inches.

- **C1 · Inset** keeps the walls 3 inches high. Subtract both walls in each direction for a **17 × 11 inch floor**.
- **C2 · Under walls** uses an **18 × 12 inch floor**. The walls stand 3 − ¼ = **2.75 inches** high.

The diagram shows front sections for comparison only. Its layout draws on [Enes Ozturk’s dimensional drawings](https://github.com/enesozturk/dimensional-drawing).

In **RX · Shared receiver and supports**, choose **Use cabinet ledge**, **Separate base** or **Buy receiver**. Count P07 once in **Stock**. Specify each stick’s supports and attachment hardware. A **Cut pair** needs two equal blanks. Measure the actual blanks separately from the usable receiver space. Check bearing, restraint and clearance with both cases installed.

**Save on device** to update [Budget](../../studio/budget/). Detailed dock items replace the corresponding allowances. Check unknown quantities and include kerf and waste. Case and receiver blanks stay separate from the cabinet sheet layout.

## Test on scrap

Choose **Scrap samples**, select one joint, pocket, opening or fastener and choose **Download sample PDF**. Joint samples show up to 3 inches of the run. A slot is aligned horizontally for testing. Check the full pattern and positions separately. Profiles over 5.5 inches wide or 4 inches high are withheld. Resolve any **Paper only** hold before cutting scrap.

Print at **100%** with scaling off. Measure both sides of the **1 inch (25.4 mm)** square. Stop if either differs. The plan is actual size and the hatched section is schematic. Check the stock, depth and remaining material. For example, a ¼-inch recess in ¾-inch stock leaves ½ inch. Verify the actual hardware on matching scrap.

Record the observation under **Scrap results**. Confirm both printed axes before choosing **Fits sample** and **Record sample**. This result applies only to that sample and revision. It cannot clear a full-build check.

## Decide what to make

Open **Pre-cut review**. Check material decisions, construction issues and outstanding physical checks separately. A complete sheet layout can still contain example stock or unresolved joints. For a partial layout, choose **Review exclusions** to open **Stock**. Under **Review excluded panels**, choose the part to reach its decision. The design conflict count is separate from machining holds and missing measurements. Select the **Missing measurements** count to narrow the design questions to one part. Choose **All parts** to return to the full list.

In **Stock → Panel decisions**, expand a material line. Identify each physical piece, including front returns under a projecting deck. Enter its material, measured thickness and **Source or specification**. Set **Evidence** to **Measured** only after checking the actual piece. Keep **Example** for a study and **Unknown** for missing data. Clearing a thickness restores the cabinet value where available. The cross-panel fallback can fill gaps in a layout preview. A joint still needs the actual thickness.

- **Make · Include** puts a blank in the sheet calculation when its dimensions and joints allow it.
- **Hold** keeps a question open. Use **Review excluded panels** to find the part and read the reason.
- **Buy** or **Separate insert** identifies a supplied part. Enter material, thickness and source. If the display replaces a face, account for any backing or frame separately.
- **Opening** needs an opening specification. Check what supports the adjacent parts before leaving out a panel.

An integrated player top can occupy the deck position. A detachable top needs its own support. Check **Fitted parts and assemblies** for the top, box, receiver, each occupied slot, screen and other inserts. A reference row points to an item already covered elsewhere. Check the [Combined budget](../../studio/budget/) before adding another copy.

For an external display with a modeled [rear TV stand](../display-and-ventilation/#plan-a-rear-tv-stand-for-an-open-pedestal), **Fitted parts and assemblies** separates **V1** (reference display), **V2** (floor stand or pedestal-attached upright), **V2-M** (VESA bracket and fasteners), **V2-A** (attached upright rear shell attachment hardware, on attached arrangements only) and **V2-C** (optional non-structural cable cover). Example references and unverified VESA or shell attachment hardware stay **Reference only** with explicit holds until measured, and **Hardware** lists matching positions to record actual models, VESA dimensions and fasteners. When an attached upright is modeled, Joinery & cuts withholds the shell **back panel DXF** so unqualified attachment holes stay out of cut files while both detachable controller panels keep their own machining schedules and DXFs untouched.

Under **Framing materials**, record the material and source for each rail, cleat or brace. **Linear stock estimate** groups members by section and material and includes a kerf per piece. Check available lengths, end losses and defects. Match **Framing cuts** to the actual member and use **Attachment and pilot plan** to review its fittings. A fastener count alone leaves hole locations open.

When a cabinet has rounded or chamfered side corners, **01-stock-and-assembly.html** includes a **Corner construction and closures** table summarizing every active transition. Resolved segmented staves and bent skins with builder-supplied bend data enter the sheet layout (**02-sheet-cuts.html**), cut labels (**03-labels.html**) and Budget once alongside the tangent-shortened shell panels; resolved purchased profiles are counted once in purchasing with zero sheet blanks. Corners left **Reference only**, **Held**, **Stale** or **Ambiguous** stay out of cutting and purchasing output even if a panel decision is set to **Include**. Revising one stepped return or corner invalidates only the affected panels when carrying forward an earlier workshop record, preserving unrelated panel decisions and both controller designs.

## Compare sheets before buying

1. Replace the example sheet dimensions, edge margin and kerf with measurements. Each margin must be less than half the shorter sheet dimension. Set the grain rule. **Keep grain direction** and **Allow turns** on an individual panel override the sheet setting.
2. Open **Compare sheet sizes and grain**. Compare placed and excluded blanks, sheet counts and narrow kerf warnings. A **Partial layout** counts sheets for placed blanks only. Different materials and thicknesses need separate sheets.
3. Try **Use sheet and grain settings** and recheck the exclusions. A grain restriction means the blank could fit after a quarter turn. Check local availability before adopting a wider sheet. The planner keeps an oversized blank whole. A seam would need its own joint and support design.
4. Under **Joints & screws**, [match the recesses and settle each corner](../joint-fit/). The [cabinet plan](../plans/) gives nominal spans. Return to **Stock** after changing any joint or material. Use the current adjusted sizes for the [cut sequence](../cut-sequence/).

Keep **Optional second sheet size** at **None · one size only** for a single size. To try two sizes, enter the primary dimensions and choose **48 × 120**, **60 × 60**, **60 × 96** or **72 × 96 inches** as the second size. Both use the same kerf, edge margin and grain rules. Check that your supplier carries the selected sizes in every required material and thickness.

The planner tries each size first and rechecks whether a smaller sheet can hold the same blanks. It favors fewer narrow cuts, then fewer sheets, then less total sheet area. The result is one candidate layout. Compare prices in Budget before ordering. Save the workshop on this device to carry your selection into Sheet layout and Budget. Changes inside Sheet layout are temporary.

For example, a **48 × 96 inch** sheet with **¼ inch** reserved at each edge leaves **47½ × 95½ inches**. Gravity lane’s **52 × 64 inch** side exceeds the usable width either way. A **60 × 96 inch** sheet at the same margin leaves **59½ × 95½ inches**, enough for this rectangle with the 52 inch edge across the sheet. Confirm grain, actual sheet dimensions and handling space before ordering.

## Rehearse play and service

![A coin door swings across the player area. A removable top blocks the display lift until taken off.](../../../assets/diagrams/workshop-states.svg)

Open **Pre-cut review → Checks by operating state**. Expand an action to see the affected parts. These sketches show the motion to check. Use measured positions in the cabinet editor.

- **Play** checks fixed projections against the player's approach, knee room and sightline. A closed coin door still takes up space.
- **Service** adds the moving door and the room to work. Clear the player area before opening. A swing through that area still matters even when play and servicing happen at different times. Check support and restraint with doors and drawers open.
- **Extraction** keeps the blocked lift with the top fitted. Where a removable player panel blocks the path, compare the result after taking it off. A box, fan or frame can still obstruct the lift. Rehearse release, cable disconnection, tool room and lifting support on a mockup.
- **Transport** checks the assembled cabinet. For a separate screen (**Freestanding display**), choose **Equipment → Display → Display support** (**Freestanding target**, **Separate floor stand**, or **Pedestal-attached upright**). Check its position against the cabinet during play. Measure the separate screen, stand, cables and route independently.

For a twin dock, mock up both cases together. Seat both, release one, disconnect its cable and lift it out. Reverse the roles. Verify the latch, knuckle space, plug bend and removal path at each position. Mark each physical check only after trying it. Record corrections against this revision. A clear list cannot establish strength or fit.

## Prepare the shop packet

Choose **1:1 patterns** and [print a proof](../templates/). These patterns follow the original face geometry, before corner and trim adjustments. Use **Bench report** for the private stock, assembly and progress record. Open the downloaded HTML to print at a readable size.

In a short or narrow window, expand **Save options** to find both file actions.

Add a **Private handoff note** in **First build** to identify the next check. Record or discard rework drafts, then choose **Shop packet ZIP**. Extract it and read `read-first.txt`. Check the cabinet and workshop revisions and any missing patterns. The packet includes private files. Review them before sharing.

1. Start with `01-stock-and-assembly.html` for the first-build steps, handoff, dock and hardware records. Resolve holds and verify the physical checks before using `02-sheet-cuts.html` and `03-labels.html`.
2. Match `04-fit-sheet.html` to the cabinet. Open `05-machining.html` for the panel schedules, reconciled DXF operation tables and blank bench records. Check each dock position against the actual stick. On player decks, each control ID reconciles between `05-machining.html` and the exported deck DXF files and `operations.json` in the chosen unit. Unmeasured visual diameters, incomplete entries and conflicting operations are withheld individually while the deck outline and unrelated valid cuts can still export; always review every omission in `operations.json` and `05-machining.html` before cutting, and resolve package-level blockers such as missing deck width or depth in [Machining](../../build/panel-and-mounting/#machine-an-existing-player-deck). Temporary hardware comparisons and uncommitted previews stay out of this packet. For the schedules alone, use **Machining → Download machining schedule**. These diagrams are for inspection only.
3. Use `06-scrap-samples.pdf` for up to 64 individual sample sheets. Export additional features from **Scrap samples**. Verify the scale on each print.
4. Print `proof.pdf` at **100%** on US Letter for inches or A4 for millimetres. Measure the **1 inch (25.4 mm)** square on both axes before using the tiled pattern PDFs. Export skipped drawings separately under **1:1 patterns**. The packet allows up to 600 pattern tiles.
5. Keep `cabinet.json` and `workshop.json` together to resume the job. The HTML and paper copies describe the revision at export.

## Follow one piece

Under **Cuts & labels**, [trace the numbered cuts](../cut-sequence/) from the reference edges and match each label to its sheet and workshop revision. Verify one representative joint on matching scrap. Keep the current labels, paper mockup and bench report together.

Under **Progress**, search for a part by code or name. Record **Done**, **Pending** or **Skipped** for each step from cutting through installation. Choose **Only unfinished parts** to find the next job. To correct a mistaken entry, change that step back to **Pending**.

If P01 splits, open **Damaged part or rework**, enter the date and cause, and choose **Record replacement**. The discarded part retains its recorded dimensions, earlier marks and workshop revision. Its replacement **P01-R1** starts with every step pending. Check how much extra material you need. The layout describes the current set of parts. It does not reconstruct used sheets. The bench report lists discarded pieces separately.

Until you record it, the date and cause stay with that part as a draft. You can switch sections and return to **Progress**. Downloading without the draft leaves history unchanged. Choose **Discard draft** to clear the entry. Closing the workshop, reloading the page or opening another record loses unrecorded drafts.

Changing the stock, panel decisions or joint settings clears physical confirmations and flags earlier progress for review. Compare each affected part with the new plan before acknowledging it. Replacing a piece also clears physical confirmations. Print fresh labels when the workshop revision changes.

## Pick up where you left off

Choose **Save on device** for the current cabinet revision. Keep the cabinet itself separately. On the same browser, reopening Workshop Ready for that exact revision restores the saved workshop. **Sheet layout** and **Budget** can use the saved record. Save again after edits, or choose **Autosave on device** to save now and after each recorded change. Autosave applies to this cabinet revision in this browser. It includes progress marks, physical confirmations and recorded replacements. Unrecorded drafts stay out of it. If storage is full or another tab changes the record, download a private JSON copy before closing.

Turn off **Autosave on device** to keep the last saved copy without updating it. **Clear device copy** asks before removing the saved workshop for this revision. It leaves the current record open. Other cabinet revisions and downloaded files stay intact. Clearing browser data can also erase local work.

Choose **Download workshop JSON** for a private backup. Verify the download and keep it alongside the exact cabinet JSON. To move the saved workshop with a [Project Studio backup](../../studio/project/), include all three private groups and check the export summary for the matching record.

Open the original with **File → Open cabinet JSON**, return to **Workshop Ready**, then choose **Open JSON**. Opening a workshop JSON or restoring a private project backup leaves the device copy untouched. Choose **Save on device** or turn on **Autosave on device** to keep the imported record here. If the cabinet IDs differ, restore the exact saved revision or cabinet file shown in the message. Starting from the same preset again can create a different ID. Record your measured display and equipment, stock, actual cost, photos and test results privately by revision. Share only material you have chosen and have permission to publish.

### Reuse measurements after a change

Open the edited cabinet and choose **First build → Compare an earlier revision**. Select the earlier **Shop packet ZIP** or select its cabinet and workshop JSON files together. Both revisions must belong to the same cabinet.

Review the old and current values. Expand **Excluded** for reasons. For example, changing Player 1’s recess can leave Player 2’s case stock available. Select only the records you want and confirm **Carry and recheck**. Current measurements are protected. Earlier observations provide history only. Recheck the physical fit, review the steps again and save the new revision separately.
