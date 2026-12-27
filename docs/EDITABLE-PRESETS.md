# Editable preset inventory

A preset supplies starting values. After Apply the builder owns the project values. An edit must never change a catalog entry, another player's controls or a saved source snapshot. Reopening a project must read the saved values without running a starter again.

This inventory tracks project data. Camera views, display units, snap intervals and print paper sizes are workspace or output settings. Track remaining acceptance work in [#278](https://github.com/zevarix/arcade-builders/issues/278).

## Controller

| Entry point | What it produces | Editing and replacement checks |
| --- | --- | --- |
| First launch and File → Reset design | Neon six-button fight stick or blank panel | Blank keeps panel dimensions and finishes. Restore replaces the design. Check the scope, cancel, then apply and undo. A saved empty panel must stay empty. |
| File → Browse examples | Fight stick with action group, Xbox Series X\|S, PlayStation 5 and Switch 2 two-player JSON designs | See `scripts/showcase.mts`. The handbook browser test renames a button in each example, downloads and reimports JSON, and compares the entire design through undo and redo, including the untouched second station. |
| Arrange → Console presets | Xbox Series X\|S, PlayStation 5 or Switch 2, one or two players, showcase or compatible eight-button layout | Review the old design summary and proposed drawing. Change arrangement, legends, colors and artwork independently. A new starter replaces the controller. |
| New leverless controller | One or two stations, six or eight actions, compact or compatible layouts | Keep direction and action groups separate. Changing an action layout must leave directions and thumb jump in place. |
| OpenStickCommunity board layouts | `Flatbox Rev 5 RGB / Passthrough`, `Open_Core0 v2.0`, `Open_Core0 WASD v2.0`, `Open_Core0 MIXUP` via Arrange → Console presets | Create independent Directions, Actions and Auxiliary groups with preserved `boardReference` (matched by ID and revision). Surface a fixed-PCB alignment warning on control move/delete, panel resize, or unverified revision; omit non-circular windows and case-specific aux bores (`hole: null`) from circular fabrication cuts. Verify Cancel, Undo, Redo and JSON v12 round-trip. |
| Existing eight-button group | Positions, legends and face colors in saved button order | Count actual differences by ID. Keep positions by default. Check that reapplying identical choices adds no new console edit. |
| Groups → Layout | [All 15 layout families and supported counts](../handbook/src/content/docs/studio/groups-and-layouts.md#layout-presets) | `GROUP_LAYOUTS` in `layout-model.mts` drives the matrix in `model.test.mts`. Ungroup, move one button and reload JSON. Preserve the other centers. Detach a linked pocket before ungrouping. |
| Groups → Duplicate | A copy with independent component IDs | Move or remove members of the copy. Verify source membership, pocket ownership and assignments. |
| Hardware chooser and Aux 24 mm | Button and auxiliary profiles, trackball and spinner options | Keep source IDs for comparison. Flag dimensions outside known specifications as custom. Clearing the reference keeps the measurements. Missing evidence stays unknown. |
| OpenStickCommunity printable OSB buttons | `OSBMX v2`, `OSBLP v2`, `OSBHE v2` and `OSBLP v2 - SiTong Edition` (24/30 mm) via Hardware chooser | Apply CAD-derived flange/body dimensions while preserving unknown cutout tolerance, panel thickness and SiTong cap dimensions. Check Standard vs Thin Nut retainer interference and printed/purchased parts counts in PDF plans. |
| Panel artwork and starter finishes | Diagonal Bands, Pinstripe, Brushed, starter-specific bands, panel and trim colors | Change individual bands or remove the pattern. Check other decals and the panel image separately. Use a project archive for local image bytes. |

## Cabinets and related projects

| Entry point | Current behavior | Verification |
| --- | --- | --- |
| Enclosure and dock | Portable or cabinet-mounted enclosure draft, blank receiver and editable slots. **Edit enclosure copy** branches one dock position from its pinned measurements. | `dock.browser.test.mts` edits a mounted stick, comparing its neighbor, original, placement, warnings and review through history, save, reload and import. `enclosure-ui.browser.test.mts` checks the fixed-deck copy and undo. |
| File → New cabinet | Blank or worked shell with optional controller snapshot | Preview the replaced items, cancel, then switch and undo. Verify independent artwork on two faces, equipment and Review data across replacement, history, reload and JSON import. |
| Controller or Surfaces → Use current controller | A snapshot on the angled ledge, independent of the controller workspace | Move one button without changing the panel size. Cancel replacement under Controller, then replace under Surfaces. Compare the exported cabinet before and after undo and redo. Verify that controller history stays independent. |
| Cabinet finishes and equipment | Per-face colors, images and textures (plain, walnut, birch, carbon fiber, brushed steel), worked display and marquee | The equipment browser test removes the marquee at 320 px, checks the rest of the cabinet against the original, then exercises undo, redo, reload, replacement and both JSON imports. It also removes the display and bezel while retaining the sign. |
| Cabinet → Review or Equipment → Try worked example | Editable review measurements or example display, bezel and marquee | `cabinet.browser.test.mts` starts with recorded evidence, compares the cabinet after canceling the replacement and exercises apply, undo and redo for both examples. |
| Enclosure references | OSM, OSM Mini and OSM Slim in `editor/modular-model.mts`. Advanced 5.6E PT, 5.3E B or C, Basic 5.4E with or without PT, Mini 7.5E PT and Mini 7.0E USB-C in `editor/pcb-profile.mts`. | Check each revision, variant and orientation. Keep measured overrides on the installed copy. A matching name alone cannot resolve a file or connector discrepancy. |
| Cabinet forms | Upright, Bartop, Seated and standing, Four-player widescreen, Hideaway, Portable case and Rotating screen. `editor/form-presets.mts` combines shell, equipment, optional motion, stations and parts. | `form.test.mts` round-trips blank and worked copies of every form. `form.browser.test.mts` removes the outer two stations and compares the middle pair after undo and redo. Keep the four-to-two station test independent of Budget kit quantities. |
| Rolling two-player upright | An upright with a square front, a flat coin door under a 6 inch overhang, a sample display, two independent six-button stations and four total-lock casters. The example lift adds 4 inches to a 68 inch shell. | `rolling.test.mts` checks finished heights, linked supports, blank and controller substitution, cost and wiring. `rolling.browser.test.mts` edits one station, moves the base, exports a plan and compares the full saved project after an offline import. |
| Cabinet stations and moving displays | One, two or four example stations, posture measurements and removable decks. Lift, hinge, case and rotation examples. | `station.test.mts` and `motion.test.mts` check geometry. `motion.browser.test.mts` covers edits, undo, save and reload. Change one stop or player and check the neighbors, warnings and printed plan. |
| [Cabinet references](../handbook/src/content/docs/cabinet/references.md) | Asteroids, Lunar Lander, Centipede cabaret and two Monster Arcades sizes in `editor/heritage-model.mts`. Only width and height become editable targets. | `heritage.test.mts` round-trips custom studies of every entry. `heritage.browser.test.mts` checks a changed width, original dimensions, cancellation, undo, redo, reload, metric display and narrow touch. Physical qualification remains open. |
| Cabinet → Parts | `accessoryGroups` and `accessoryExamples` in `editor/accessory-catalog.mts` cover coin faces, lighting, tracking, specialty controls, kick panels, audio, PC, access, transport and utilities. | `accessory.test.mts` enumerates the catalog. `accessory.browser.test.mts` removes an item from addressed lighting and checks the controller, then undoes that removal. Verify the reduced package itself through save and import too. |
| Cabinet supports and edge trim | Individual feet, the handles and casters example, locking caster set and per-edge trim runs. | `caster-set.browser.test.mts` covers replacement preview, cancellation and reload. `caster-set.test.mts` checks four independent costs. `support.browser.test.mts` follows the front feet after a base edit. Test trim gaps and interrupted grooves in `accessory.browser.test.mts`. |
| Artwork | Blank document, imported controller and cabinet art, linked spans and mirrored sides. | `art-model.test.mts` checks unlinking. `art-studio.browser.test.mts` covers resizing, cancellation and ZIP. `editable-copies.browser.test.mts` separates all three faces, replaces one original, and compares the sibling placements and the restored ZIP. |
| Wiring | Empty map, manual board and Pico R3 with the pinned GP2040-CE pin map in `editor/wire-presets.mts`. | `wire.test.mts` checks orphaned wires, copied components and replacement boards. `wire.browser.test.mts` checks independent two-encoder assignments and routes through pin edits, replacement, undo, local reload, offline ZIP recovery and repair. A second test restores both switch pairs on a coin door. |
| Budget | Combined scope, USD, zero tax, shipping and contingency. Filament is the initial print costing method. Component needs derive from the design. | `cost-items.test.mts` checks substitutions and stale quotes. `cost-studio.browser.test.mts` covers row edits, removals, changes in geometry, currency and private export. Catalog and custom dimensions use separate quote rows. The tests check the split, undo and restoring the original group without losing either quote. |
| Budget → Arcade kits | Happ 60-in-1 Yellow/Red and Four-player parts plan in `editor/kit-catalog.mts`. Editable kit counts are independent of physical geometry. | `kit-model.test.mts` and `cost-studio.browser.test.mts` cover four to two players, optional items, door swaps, replacement impact, bundle credit and portable copies. Verify private quotes only with the corresponding export option enabled. |

## Cross-project checks

Track these cases separately under [#278](https://github.com/zevarix/arcade-builders/issues/278). A catalog round trip exercises serialization. It cannot establish the behavior of each editor when replacing an existing project.

### Verified in a fresh browser profile

`preset-proof.browser.test.mts` edits the wide example to a 58 × 14 inch removable deck, gives the middle pair distinct assignments and moves a side button. Removing the outer players reduces the station controls from 28 to 14. Removing the launch button leaves four of the five pinball controls. The test cancels a replacement layout and another set, reverses all three removals and redoes them, then checks the exact editable JSON after save, reload and import in a separate narrow browser context.

The imported cabinet keeps the surviving IDs, placements, badges and assignments. The Budget rows follow the changed counts and retain the deck area. Wiring signal targets drop from 45 to 24. The test compares each surviving terminal and checks that a lead to the removed button requires reassignment. Cabinet JSON carries geometry. A saved harness, private prices and bill edits have separate persistence paths.

### Measurements that belong to one reference

`reference-fit.browser.test.mts` checks separate scale, stock and opening readings for two titles that share a plan. Switching the reference keeps the readings with the correct entry. Import matches the source revision and unit, and the study does not change the editable cabinet. The board alignment tests in `service-board.test.mts` and `service-board.browser.test.mts` check rotation and replacement. Socket axes come from the selected revision. Switching profiles clears unsupported envelope measurements.

### Independent copies and their outputs

`editable-copies.browser.test.mts` changes a full-size OSM panel to 408 mm and installs two boards. Changing Basic 5.4E PT to Advanced 5.3E USB-B clears the old plug and envelope readings. Revert restores them. The edited placement creates a conflict with the adjacent Advanced 5.3E USB-C board. The test compares the source, untouched board and revised plug volume across undo, redo, local reload and enclosure JSON import in a fresh narrow browser. The measurements are test inputs. They do not qualify the hardware.

The artwork test cancels **Separate all faces**, applies it, then undoes and redoes the split. It changes only the reflected right image, checks the other two transforms and compares the editable project after opening its ZIP offline in a fresh profile. `editable-copies.test.mts` also checks lettering, patterns, missing surfaces, locked layers and the layer limit.

### Editing individual variants

The following browser workflows exercise editable copies alongside their model tests. Measurements in test projects establish application behavior only.

| Family | Model coverage | Browser coverage |
| --- | --- | --- |
| Cabinet references | `heritage.test.mts` checks all five studies. | The browser exercises the three Atari references. `editable-hardware.browser.test.mts` edits both Monster Arcades sizes, checks the original dimensions and separate readings, cancels changes and reopens the exported project offline. |
| Board layouts | `osc-layouts.test.mts` checks all four starters and export omissions. | `browser.test.mts` applies Flatbox, Open_Core0 and WASD. `editable-hardware.browser.test.mts` detaches K4 in MIXUP, moves a renamed group, checks omitted holes and alignment warnings, previews a replacement, reverses it and imports a fresh copy. |
| Printable buttons | `hardware.test.mts` checks the catalog and unknown dimensions. | `editable-hardware.browser.test.mts` applies the 24 and 30 mm variants across OSBMX, OSBLP, OSBHE and SiTong. It changes six retainers after import and checks custom dimensions, cancellation and history. |

For the seven enclosure PCB profiles, `pcb.browser.test.mts`, `service-board.browser.test.mts` and `editable-copies.browser.test.mts` exercise profile selection or placement. The fresh import above covers the two Advanced 5.3E variants. Four profiles share an eight-board enclosure. Each pair has separate measured overrides and rotations. The test checks the generated connector geometry and clearance warnings, restores changes through history and reopens the file at 390 pixels. It then swaps one Mini 7.5E PT for a 7.0E USB-C and checks the shifted socket and cleared measurements after another import.

The enclosure v2 profile list adds `mini-70`. Existing keys and saved placements keep their meaning. The new choice has no populated defaults. The reader rejects passthrough dimensions on this board, stale volumes and the unsupported `mini-73` name. Older editors reject files using the new key.

## Adding a preset

Register each new option in its owning list and extend the tests that enumerate that list. For a new entry point, add a row here and test its replacement boundary. Compare the complete saved project before and after cancellation and undo. Redo must reproduce the applied state. Edit a single value and reload the exported project. Verify warnings, measurements and dependent output against the edited values.
