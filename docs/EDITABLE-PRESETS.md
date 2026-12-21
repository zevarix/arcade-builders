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
| Panel artwork and starter finishes | Diagonal Bands, starter-specific bands, panel and trim colors | Change individual bands or remove the pattern. Check other decals and the panel image separately. Use a project archive for local image bytes. |

## Cabinets and related projects

| Entry point | Current behavior | Remaining acceptance |
| --- | --- | --- |
| Enclosure and dock | Portable or cabinet-mounted enclosure draft, blank receiver and editable slots. **Edit enclosure copy** branches one dock position from its pinned measurements. | The two-stick test covers cancellation, resizing, history, save, reload and JSON import. Under **Cabinet → Mount**, edit the fixed deck or one mounted stick. Check the saved original, its neighbor, placement, fit warnings and review records across undo, save and JSON import. |
| File → New cabinet | Blank shell or worked upright with optional controller snapshot | Preview the replaced items, cancel, then switch and undo. Verify independent artwork on two faces, equipment and Review data across replacement, history, reload and JSON import. |
| Controller or Surfaces → Use current controller | A snapshot on the angled ledge, independent of the controller workspace | Move one button without changing the panel size. Cancel replacement under Controller, then replace under Surfaces. Compare the exported cabinet before and after undo and redo. Verify that controller history stays independent. |
| Cabinet finishes and equipment | Surface colors and images, worked display and marquee | The equipment browser test removes the marquee at 320 px, checks the rest of the cabinet against the original, then exercises undo, redo, reload, replacement and both JSON imports. It also removes the display and bezel while retaining the sign. |
| Cabinet → Review or Equipment → Try worked example | Editable review measurements or example display, bezel and marquee | With no items placed, record evidence and a measurement source. Cancel the example and compare the whole cabinet. Apply it and confirm that earlier records remain available for comparison. Undo and redo must restore both states. |
| Future cabinet forms, accessories and costs | No four-player cabinet, accessory bundle or cost template in the audited release | Verify four-to-two player conversion (#283), individual accessory removal (#276, #334) and cost recalculation (#279) when those features ship. Removing an example marquee covers equipment only. |

## Adding a preset

Register each new option in its owning list and extend the tests that enumerate that list. For a new entry point, add a row here and test its replacement boundary. Compare the complete saved project before and after cancellation and undo. Redo must reproduce the applied state. Edit a single value and reload the exported project. Verify warnings, measurements and dependent output against the edited values.
