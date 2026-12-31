# Cabinet planning in the studio

The upright and pitched mount design approved in [#227](https://github.com/zevarix/arcade-builders/issues/227) supplies the common shell, controller and equipment coordinates. Other forms reuse those measurements and the [assembly model](ENCLOSURE-DOCKING-DESIGN.md).

Start with the controls, display and space the builder actually has. Changing a counter height should move the controls relative to the room floor without stretching the sides. Swapping a controller can change the installed pitch. Replacing a display can change what a lid hits halfway through closing. Preserve the measurements behind each comparison in the [cabinet document](../handbook/src/content/docs/cabinet/planning.md).

## One studio

1. Choose **File → New cabinet**, pick a form, then choose **Start blank** or **Use worked example**. All examples are editable. **Include current controller** takes a snapshot in place of the example players. A snapshot provides a visual reference. Use **Mount** for a measured fixed deck or saved dock.
2. Keep one workspace for **Side**, **Front**, **Plan** and [**3D**](../handbook/src/content/docs/studio/workspace.md#inspect-in-3d). The drawing and inspector share measurements. Keep the numeric controls available for touch and keyboard use. Commit each edit as one undo step.
3. Open **Shell → Size** for the side profile, stock and ledge. **Support and clearance** records the installation. Changing the form label here preserves the existing measurements. Use **New cabinet** to load another example.
4. **Shell → Players** locates stations on a shared deck. **Equipment** places the display, bezel, marquee and other modules. **Shell → Motion** compares screen positions and travel. **Review** covers ventilation, access, support and transport. The [parts guide](../handbook/src/content/docs/cabinet/accessories.md) covers separate hardware, explicit openings and edge treatments.
5. Keep the pinned revision until the builder explicitly replaces it. A controller open elsewhere in the studio must never silently change a mounted slot. Recheck changed components and compare recorded observations against the new revision. Keep the previous revision recoverable.

## Forms and worked examples

### Cabinet Legends

**File → New cabinet → [Cabinet Legends](../handbook/src/content/docs/cabinet/planning.md#cabinet-legends)** uses the existing cabinet workflow. The [catalog](../editor/legend-catalog.mts) describes the inspiration, original dimensions and finishes. The [builder](../editor/legend-builder.mts) makes an independent editable cabinet. Keep the project values on save, import, undo and redo. The gallery camera affects only the preview.

The screen size refers to the active diagonal. The gallery supplies illustrative housing and position values. **Open pedestal** has an external display, **Wall bar** uses a separate support height and **Parlor table** seats two players along one edge. The support and sightline questions for other arrangements below remain open.

For [twin sticks and steering wheels](../handbook/src/content/docs/cabinet/planning.md#twin-sticks-and-steering-wheels), preserve each control's identity within its station. Two sticks on one station have independent directional inputs. A steering wheel's diameter describes its rim. Keep the hub opening, mounting pattern and external electrical interface unverified until the builder has matching evidence. The gallery's throttle and brake buttons model switches. Floor pedals would need their own geometry.

The [historical credits](../handbook/src/content/docs/reference/sources.md#cabinet-legends-sources) support attribution. Keep the illustrative review note separate from measured evidence. A title match never extends the five outside-size comparisons in [#332](https://github.com/zevarix/arcade-builders/issues/332) into a qualified design. Physical inspections remain under [#224](https://github.com/zevarix/arcade-builders/issues/224).

### Support and player positions

The [bartop and player guide](../handbook/src/content/docs/cabinet/players.md) covers three related examples.

- **Bartop** ([#275](https://github.com/zevarix/arcade-builders/issues/275)). Compare one and two players on the same 30 × 19 × 26 inch shell. A 32 inch counter plus a 5 inch front ledge gives 37 inches at the ledge before feet or a removable panel. Center the bearing area across the shell. Positive front overhang places the base past the front edge of the support. Compare the operating footprint with usable tabletop space and check rear clearance for hardware, cords, airflow and service.
- **Seated and standing** ([#280](https://github.com/zevarix/arcade-builders/issues/280)). Record each person's position, approach, shoulder and eye heights, reach, knee room and toe room. Compare deck lift against available travel. Include doors and projecting hardware. Check both postures on a mockup with the intended players before drawing conclusions about access.
- **Four-player widescreen** ([#283](https://github.com/zevarix/arcade-builders/issues/283)). Each station has an anchor, angle, artwork reference and assigned controls on one shared deck. Removing the outside players preserves the center positions. Recheck shoulder spacing, control reach, deck support and transport width after edits.

An integrated deck follows the playing plane. A removable deck adds its stock thickness along the normal. Measure the actual retention, release and plug space for an interchangeable panel. A measured enclosure or receiver adds its own seat, travel and service checks.

### Moving screens

The [motion guide](../handbook/src/content/docs/cabinet/motion.md) uses the display's playing position in **Equipment** as the common reference. A fixed bezel remains on the shell. The moving rim and backing travel with the display.

- **Hideaway** ([#281](https://github.com/zevarix/arcade-builders/issues/281)). Compare a vertical lift with a folding display. Include the mechanism, top opening, shelf, wall and access behind the screen.
- **Portable case** ([#282](https://github.com/zevarix/arcade-builders/issues/282)). Measure the lid hinge relative to the screen. Compare packed and playing envelopes including controls, protruding hardware and the stored cable bundle.
- **Rotating screen** ([#333](https://github.com/zevarix/arcade-builders/issues/333)). Locate the pivot relative to the tilted housing. Check both orientations and the intermediate sweep against the bezel, speakers, sides and connectors.

A clear endpoint leaves intermediate collisions possible. Check the full sweep, cable slack, bends, stops and room for a drive. Confirm actual cable routing, hinge support, display orientation limits and restraint separately with real hardware.

## What the cabinet measures

![Side and front sections of an upright with a sloping deck and mount, tilted display and 37 inches between the sides](upright-layout.svg)

Original planning example in inches. The two views share a floor and scale. The rear is at left in the side section. Both the controller mount and the playing surface slope **down toward the player**. The receiver sits below the controls to accommodate the portable cases. The silhouettes do not establish installed control height or imply any particular hardware.

### Controller mount and playing angle

![Side view of an angled receiver and a parallel playing surface, both falling 1.5 inches over a 12-inch run toward the player](controller-pitch.svg)

Use the top of the finished playing surface for hand height. Use the actual contact face for the mount. Show those two lines and their angles together. The example uses a parallel-sided case on a pitched receiver. A built-in panel can follow the same upper line on angled cabinet supports without a portable box.

| Reference              | Rear at Y = 16 | Player edge at Y = 28 |   Fall | Pitch |
| ---------------------- | -------------: | --------------------: | -----: | ----: |
| Playing surface        |          36 in |               34.5 in | 1.5 in | 7.13° |
| Receiver contact plane |          32 in |               30.5 in | 1.5 in | 7.13° |

- **Set the mount.** Enter a rear datum, horizontal run and either front height or signed pitch. Solve the remaining field. Positive pitch drops toward the player. For run R and fall F = rear height − front height, use atan2(F, R) and length √(R² + F²). The example is 12.0934 inches along the slope. The 4-inch vertical separation is 3.9691 inches along the common normal. The example supplies no default angle. Blank stays unknown and level requires an explicit zero.
- **Respect the source.** A measured panel or dock has a fixed length D along its plane. When editing pitch with D locked, derive run D cos α and fall D sin α. When editing fall, require |F| < D and derive run √(D² − F²). Reject a nonpositive run or a vertical or overturned mount. Report a mismatch if the panel and opening disagree. Never stretch the panel, change the hole spacing or overwrite the frozen source to fit the cabinet.
- **Compose the angles once.** Keep cabinet pitch α separate from the playing surface pitch β relative to the controller's seated datum. Display the installed angle α + β for each stick. If the target is 7.13° and the case already contributes 3°, offer a 4.13° mount for confirmation. A 7.13° mount under that case produces 10.13°. Show the discrepancy before applying. For a shared shelf with differently sloped cases, report each result and any incompatible targets. Unknown seated orientation leaves the installed pitch unresolved.
- **Move everything together.** For local coordinates (x, v, w) along right, forward and up from the seated datum, use X = X₀ + x, Y = Y₀ + v cos α + w sin α, Z = Z₀ − v sin α + w cos α. Apply this cabinet placement after local assembly and dock transforms. Rotate offsets, normals, hinge axes and removal vectors with the mount. Translate only points. Keep the display, cabinet and floor fixed. Transform the entire swept volume into cabinet coordinates before comparison, including intermediate extrema. Explicitly distinguish removal along the mount normal from vertical lift in cabinet space.
- **Inspect the result.** Show rear and front hand heights, true lengths, slope and installed angles in the inspector and reference sheets. Check side-profile interference, contact, cable and extraction space again after any pitch edit. Review restraint against sliding, latch release and supported service at the actual incline. Require a physical mockup to assess stance and comfort.

### Shell and reference planes

Use the rear-left underside of the **shell** as origin. Room-floor height equals shell Z plus the supporting surface height and tallest loaded support lift. With an unknown supporting height or incomplete loaded measurements, leave the floor result unresolved. X increases right as seen by the player, Y toward the player and Z up. Keep the existing left-handed assembly frame. A projecting panel, foot, trim or cable can put the finished envelope outside the body. Show body and assembled extremes separately.

- Use parallel side sheets with one shared ordered perimeter of straight segments in Y,Z. Start at the rear base and walk toward the player, up the front and back down the rear. In the example the points are `(0,0) (28,0) (28,34.5) (16,36) (12,62) (18,64) (18,72) (0,72)`. Close once. Name the base, control ledge, display rake and marquee edges. Allow a concave return. Reject a reversed, self-touching, crossing or zero-area outline, a repeated edge, a point below the base, and any nonfinite input. A draft may have missing stations but cannot produce a closed shell until valid.
- Extrude left and right stock inward from X = 0 and X = outside width. Subtract **finished** side thicknesses once. Model the back, cap, base, cleats, shelves and trim as separate located parts with measured section, thickness and attachment face. Show finished lengths along their own planes. Clip local usable spans to the actual profile, allowing separate intervals at a return. An opening between two sides need not remain clear behind the bezel or below a rail.
- Check volumes against actual section boundaries and occupied stock. A bounding box may reject distant pairs quickly. A box overlap alone is only a possible conflict. At a concavity test all crossing edges and relevant stations as well as corners. Distinguish intentional, named contact patches from unrelated overlap. Never subtract joinery, kerf or tool allowance automatically.
- The example body is 38.5 wide, 28 deep and 72 high. With two 0.75 sides, the nominal clear span is 37. A rail taking 0.5 on one side leaves 36.5 at that section only. The display rake runs 4 horizontally and 26 vertically, so its finished edge length is √692, about 26.306. At 25.4 mm per inch the same nominal clear span reads 939.8 mm. Round only for display.

### Controller interfaces

| Choice           | Bind and place                                                                                                                                                                       | Inspect                                                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Built-in deck    | Place a fixed-mode enclosure by its declared datum on the pitched supports, including cabinet-provided support. Keep panel depth along the slope and layer thickness normal to it.   | Check declared rigid supports, reference slab, underside equipment, latch release, hinge or removable travel, cable access and open support against the surrounding cabinet.                          |
| Removable sticks | Place the measured dock by its rear-left shelf datum and cabinet mount pitch. Keep receiver losses, slot origins, individual case revisions and removal vectors in dock coordinates. | Compare receiver to the real shelf and opening. Test each seated case, each release and the full path with every neighbor stationary. Test a lid in place only if that service strategy is specified. |

A deck may extend past a side when explicitly placed there. Report the overhang, contacts and unresolved support separately. A dock is optional. Dock retention, lid closure and support are different requirements. Use existing validated rigid transforms all the way from panel to assembly to receiver to cabinet. Transform points once per level. Draw illustrated joystick shafts and button caps with their parent. Only supplied measured volumes participate in fit checks. Missing grip or lever travel space stays unknown.

**Width check.** Allow 0.0625 loss at each side of the 37-inch opening. This leaves 36.875. From that reduced opening's left face, place two cases with maximum widths of 18.0625 at X = 0.125 and 18.4375. Their right edges are 18.1875 and 36.5. With a 0.25 center gap and 0.125 required at each end, they need 36.625 and have 0.25 to spare. Adding the 0.5 rail across their occupied region leaves only 36.375, short by 0.25 even after repositioning. Report the actual failing face at the given positions too. Apply each inward loss exactly once. If either case width allowance is blank, the worst-case result is unknown.

**Service check.** In a mount-local side section let a moving corner start 12 forward of its hinge at the same height. Relative to that pivot, the point at 45° is 8.485 forward and 8.485 up in that frame. For a 7.125° downward mount, the same corner is about 9.47 forward and 7.37 up from the pivot in cabinet axes. A bracket spanning 8.4 to 8.6 on both axes and the same X intersects this path even though the closed and vertical positions miss it. Include continuous coordinate extrema over each angular interval, or endpoint bounds for a straight translation, as in the existing service model. Inspect the pair in the same view with the shell fixed. A moving slider samples the preview only. Check removal beyond the cabinet boundary, including plugs and release space.

### Display, marquee and equipment

Record the actual case width, height and depth, visible image offsets, mount reference, body-to-mount offset, connector space, control access and required exclusions separately. A screen diagonal cannot populate those fields. Start with pitch about X only. For a front-face center (X₀,Y₀,Z₀), local right offset x, up offset h and depth d behind the face, positive tilt θ tips the top toward the rear.

- X = X₀ + x
- Y = Y₀ − h sin θ − d cos θ
- Z = Z₀ + h cos θ − d sin θ

At (19.25,10,49), a 34 × 20 × 3 body at 10° spans X = 2.25 to 36.25. Its Y,Z corners are approximately (11.736,39.152), (8.782,38.631), (8.264,58.848) and (5.309,58.327). Check all eight vertices and connecting edges against the profile. A front projection alone conceals depth. Locate the bezel aperture against the active image, record cover thickness and retention, and test removal, mount access, hardware projections, cable bends and power-button reach. Keep actual bracket compatibility, display mass, rated orientation and structural attachment evidence independent.

The marquee has one measured bay with interchangeable printed/backlit and display options. Swapping the insert keeps the bay and rechecks depth, retention, access, power and air space. Keep the old revision. Record speakers or soundbar, computing equipment, power supplies, fans and filters as individually named envelopes with service volumes. A missing plug clearance can leave service unknown even when the display housing clears.

#### Rear TV stands for external displays

An external display (`external: true`) without `stand` remains an unmounted room target outside the shell, keeping existing open-pedestal presets and cabinet digests unchanged. When an explicit rear stand is modeled (`display.stand`), it distinguishes two physical support arrangements without overlapping the separate split-pedestal installation (`installation.kind === 'pedestal'`):

- **Separate floor stand (`arrangement: 'floor'`).** The base rests on the room floor plane `Z_floor = -floorLevel(c).lift - (c.form ? c.form.supportHeight : 0)` (unresolved if floor lift or supporting surface height is unknown). The base spans `[Z_floor, Z_floor + baseHeight]` and posts rise `[Z_floor + baseHeight, Z_floor + postHeight]` at `Y ∈ [-setback - postDepth, -setback]`. The stand and display travel separately from the cabinet (`cabinetTransportBox` is `null`).
- **Pedestal-attached upright (`arrangement: 'attached'`).** The rear backing attaches to the shell back at `Y ∈ [-attachDepth, 0]`, `Z ∈ [attachBottom, attachBottom + attachHeight]` in shell coordinates (`attachBottom >= 0`), and posts rise `[attachBottom, attachBottom + postHeight]` in shell coordinates without subtracting cabinet lift. Cabinet lift moves the shell and attached upright together once. Attached structural hardware (posts, crossbar, tilted display bracket and shell attachment) travels with the cabinet while an unmounted TV travels separately; optional cable covers stay marked non-structural and do not count as structural support or attachment.

**No double-lift invariant.** Rear TV stands never feed into `floorLevel(c)`, `review.contacts` or `supportLift(c)`. All stand geometry is canonical in inches, with single or paired posts centered at `display.body.x + offsetX`, a horizontal crossbar at display mount height, a tilted mounting bracket in the display's local frame behind `display.body.depth`, an optional non-structural cable cover from `Y = 0` to `Y = -coverDepth`, a rear service zone extending `-rearService` behind the rearmost stand or display plane, and a 3D cable route polyline from the display rear connector or datum down the post channel to pedestal rear entry `Y = 0`. Worked stand examples (`kind: 'example'`) leave VESA pattern, VESA fasteners, attachment fasteners, stand load rating, stand mass and physical stability verification strictly blank; digital clearances never certify tipping resistance or structural attachment.

## Review and evidence

Each result names the two items or planes, measurement source, applicable revision, units, nominal and worst-case extent, required gap, limiting location or travel interval, and next measurement. Show **within entered limits**, **conflict**, **possible conflict**, **unknown** or explicit **not applicable** for each check. Keep known conflicts visible even when other evidence is missing. Zero is an entered value. Unknown dimensions and tolerances stay unknown. Never aggregate these into a safety verdict.

| Review                | Digital checks                                                                                                                                                                                              | Evidence still needed                                                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Support and stability | Show the contact footprint, attachment points, projecting loads, measured masses and restraint location in play, removal and open-service states. Flag missing contacts and unrecorded restraint decisions. | Record evidence for joints, supports, restraint and loaded stability on the actual revision. A footprint cannot establish resistance to tipping.            |
| Display and service   | Compare mount, cover, control, vent and connector volumes and removal travel against installed parts.                                                                                                       | Record model-specific mounting and operating requirements and verification of the installed structure.                                                      |
| Ventilation           | Trace declared intake and exhaust spaces, filters, grilles and fans against occupied volumes. Report blocked or missing segments and manual clearance limits.                                               | Record closed-case temperature observations under sustained use against the actual equipment limits. Fan counts and nominal flows cannot establish cooling. |
| Access and transport  | Compare closed and stripped envelopes in each declared orientation with measured passages. Check door swing, service tools and extraction against neighboring objects.                                      | Record physical access, service support and route checks. A straight opening test leaves turns, stairs and handling unresolved.                             |

Use the [cabinet planning](../handbook/src/content/docs/cabinet/planning.md) and [equipment](../handbook/src/content/docs/cabinet/display-and-ventilation.md) guides for the existing measurement checklist. Physical controller and dock trials stay in [#224](https://github.com/zevarix/arcade-builders/issues/224). Any cabinet prototype needs its own evidence. Publish only authorized, nonprivate material.

### Plan, recovery and cost

Choose **Shell → Export plan** for the [cabinet reference sheets](../handbook/src/content/docs/cabinet/plans.md) ([#233](https://github.com/zevarix/arcade-builders/issues/233)). Read the front, side and plan dimensions and the scale bar in each view. Inspect controller sections against both the mount contact and the playing surface. The schedule gives finished side bounds and face spans. Allow separately for replaced faces, actual openings, joinery, stock loss and tooling. Printers can resize the drawings.

Keep the HTML file. **Save editable cabinet JSON** retrieves the design embedded in it. Open that file with **File → Open cabinet JSON** and compare the full SHA-256 under **Revision** before editing. The identifier covers normalized cabinet JSON in inches without the final newline. The file includes cabinet face images and pinned measurements. Preserve the original controller and Artwork archives separately for local image assets. Paper and PDF copies retain only the inspection information.

Use the blank physical record for a specific prototype, inspector, date, revision, measured results and corrections. Digital checks leave fit, strength, thermal behavior, accessible use and safe operation for separate verification. Keep machining instructions and structural approval outside the reference sheets.

In [Budget](../handbook/src/content/docs/studio/budget.md), **Cabinet** includes shared panel stock and each station control, plus a moving display mechanism and a motor if powered. An integrated deck replaces the generic deck stock line. **Combined** also counts a mounted deck, occupied dock slots or the cabinet's controller snapshot. With a shared player layout alone, the separate open controller stays out of the estimate. The current controller supplies the fallback for a cabinet without any of those sources. Check bundled parts, support hardware, prices and allowances before purchase.

## Implementation contract

- **Document.** The shell uses `arcade-builders-cabinet` v1. Version 2 adds the mount and embeds the entire validated source with a digest. Version 3 adds face visibility, finishes, optional normalized PNG artwork and visual controller placement. Version 4 adds explicit preview centering and optional measured equipment, including the display, bezel, marquee and up to 16 modules. Its optional `equipment.boards` array accepts up to eight independent RP2040 placements in shell coordinates. Older equipment readers reject this key. Omit it when the last board is removed. Version 5 adds review and comparison records. Version 6 adds up to 96 independently positioned parts and 52 explicit edge runs, including controller and dock edges. Version 7 adds the form and installation measurements, shared player stations, display motion and up to 12 intermediate front points. Each point can carry an additional trim run on each side, for up to 24 more runs. A front part mounts on the segment from the base to the first point. The ledge stays on its original anchors. Any one of these groups requires v7. Keep the lowest version that represents the fields present. Files without a form retain the upright reference and a zero supporting surface height. The [parts guide](../handbook/src/content/docs/cabinet/accessories.md) explains face datums, measurement limits, cost overrides and the inspection plan. A recorded comparison digest tracks changes without certifying hardware. A preview uses the pinned controller snapshot and is mutually exclusive with a measured mount. Retain canonical inches, local identity and label, stock and stations, interface choice and placement including signed mount pitch and optional target playing angle, embedded versioned sources with digests, typed equipment and evidence records. Bound file size, counts and nesting before expensive work. Validate unknown input, reject unsupported versions, duplicate IDs, invalid references, extra fields and malformed geometry. Revalidate nested sources with their own readers and recompute canonical digests. Unsupported measurements stay explicitly unresolved. No implicit conversion of earlier panel, enclosure or dock files.
- **Persistence.** Use the existing file and recovery workflow for the active document. Isolate cabinet revisions from controller autosaves. Stage import, check readback and retain the last good revision on failure, including quota exhaustion and digest mismatch. Offer a portable cabinet JSON backup. Label missing local artwork and retain its reference. Keep the existing project archive for image bytes. Leave other documents untouched on reset or cancel.
- **Computation.** Keep the typed geometry and check functions independent of the DOM. Reuse validated enclosure and dock models and service bounds. Give the inspector, projected SVG, 3D renderer and printable sheets the same derived geometry and pair IDs. Keep camera, section visibility, slider and transient selection out of the file. Lazy-load the cabinet path and budget it separately.
- **Outputs.** Dimension front, side, plan and relevant sections from finished faces. List finished stock, quantities, opening dimensions, unsupported details, source revisions and unresolved checks with a scale reference. Pair the printable plan and inspection sheet with editable JSON. Restore offline from that JSON in a fresh local session and compare the derived geometry. Defer fabrication paths, automatic joinery, arbitrary curved sides and structural or thermal simulation.

## Upright review sequence

1. [#229](https://github.com/zevarix/arcade-builders/issues/229) — Model upright sides and stock in the existing studio.
2. [#230](https://github.com/zevarix/arcade-builders/issues/230) — Fit fixed decks and removable controllers to the upright.
3. [#231](https://github.com/zevarix/arcade-builders/issues/231) — Plan the display, bezel, marquee and equipment in the upright.
4. [#232](https://github.com/zevarix/arcade-builders/issues/232) — Review ventilation, support, stability and transport constraints.
5. [#233](https://github.com/zevarix/arcade-builders/issues/233) — Qualify inspectable upright plans, recovery and handoff.

Exercise the shared changes with keyboard, touch, narrow layouts and Chromium, Firefox and WebKit. Check portable recovery and both handbook paths before integration.

## Other forms to investigate

These are separate design questions for [#275](https://github.com/zevarix/arcade-builders/issues/275). Each needs measurements beyond the current examples.

| Option | Support | Screen and player position | Access |
| --- | --- | --- | --- |
| Detachable pedestal | Locate the joint and loaded footprint in both configurations. | Keep the display with the bartop and compare eye height on the stand and counter. | Reach the locks and disconnect the harness before lifting. |
| Cocktail table | Check the tabletop frame and perimeter loads. | A horizontal display serves opposing seated players. Compare viewing direction and knee room on both sides. | Open the top without trapping controls or wiring. |
| Slim wall cabinet | Locate measured wall attachments and the projecting load. | Place a shallow display at the intended standing or seated sightline. | Allow front service, rear plug depth and a route to lift the unit free. |
| Candy cabinet | Measure the low base, leveling feet and seat clearance. | Compare a low, inclined screen with the seated player's reach and viewing angle. | Check front panel travel and display removal with the seat in place. |
