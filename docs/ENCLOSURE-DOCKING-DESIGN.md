# Enclosure and modular docking architecture

The owner approved this design on 2026-12-14 in [#66](https://github.com/zevarix/arcade-builders/issues/66), based on controller studio revision `bf46bbaaad8cbf2f8642db8a9449e4866bd9bc02` (DXF integration #190).

The [first enclosure planner](https://github.com/zevarix/arcade-builders/issues/191) is available from **File → Plan enclosure**. It supports a frozen panel snapshot, body and pose measurements, orthographic previews, a separate draft and enclosure JSON. The [remaining phases](#8-phased-work-and-acceptance) cover measured assemblies, docking and qualification. The design leaves room for a cabinet editor and makes no claim of physical compatibility.

## 1. Product intent

A builder should be able to design an independent portable controller, describe the real case around it, reuse the same controller at a desk or on a dock, and eventually design a cabinet around measured modules. A built-in cabinet control deck is a first-class design path, not a portable controller with a mandatory dock. Docking is optional. Support independent portable boxes, removable/dockable controller modules, and a fixed cabinet-mounted control deck using the same measured panel and assembly geometry. A fixed deck may use cabinet-provided structure rather than a separate box; do not require feet, portable-case walls, docking clearance, or USB disconnection for that mode.

Three different objects need different editing and evidence boundaries:

- **Panel**: the existing measured control layout, including known openings, measured underside features and artwork. It is not the entire box.
- **Enclosure**: the measured case, panel placement, layer stack, physical projections, supports, service space and cable exits. It can be used without a dock.
- **Dock**: a shelf or opening and a collection of specifically positioned controller instances, with separate locating, load-bearing, retention/release and connector-access geometry. A cabinet may reference this dock later.

Expose the mounting mode explicitly (portable, dockable, or cabinet-mounted) and keep it distinct from the service-access method. The first enclosure slice is limited to its measured body/pose boundary; fixed deck geometry must be representable without pretending that the rest of the cabinet has been modeled. A later cabinet references the deck at measured support datums. Unsupported cabinet structure is marked unknown. Keep dimensions user-entered, original examples generic, and compatibility specific to the selected measured pair. Do not declare a universal physical docking standard, imply electrical/firmware compatibility, or make a particular owner's build the default. No private construction photos, inventories or test records belong in public fixtures.

## 2. Architecture choice

| Approach | Consequence |
| --- | --- |
| Add every enclosure and dock field to the next panel version | Convenient single document, but increases the startup validator and couples old panel imports, artwork assets, archives, library and placement to unrelated case geometry. Old readers would need a deliberate migration. |
| Separate, versioned assembly documents containing immutable panel snapshots | **Recommended.** Preserves v1–v11 panel geometry and exports; makes the new workflow opt-in and permits independently reusable case instances. Requires explicit assembly import/export and source-revision handling. |
| General-purpose 3D CAD kernel and parametric scene now | Disproportionate before measured envelope and fit semantics are stable; browser footprint, licensing and topology qualification become prerequisites. Defer. |

Use a small, strict TypeScript assembly model and pure projection/check functions in a lazily loaded module. Keep the existing panel model authoritative and in canonical inches. No native/Wasm kernel, server, account or tracking. Do not change the controller schema, its autosave keys, project archive format or existing library records in this milestone. A future assembly project store or envelope migration requires separate compatibility approval (#155/#127).

### Document boundaries

For the current file format, see [EnclosureDocument and its validator](../editor/enclosure-model.mts) and [draft recovery](../editor/enclosure-storage.mts). Enclosure schema version 1 includes the snapshot, mounting mode, access strategy, datum label, body and panel pose. The source panel retains its own design version. The table below describes the target architecture, including future fields. Keep an explicit document kind and independent schema version. Unknown kinds, versions, extra geometry fields, nonfinite numbers, duplicate IDs, invalid references and oversized inputs fail closed.

| Document | Proposed contents |
| --- | --- |
| Enclosure | `kind: arcade-builders-enclosure`, schemaVersion, stable local ID, label; normalized panel snapshot, its version and content digest; body geometry and stock; panel pose; layer stack when supported; protrusions and support/contact records; installed/connector/service envelopes; evidence and chosen allowances. |
| Dock | `kind: arcade-builders-dock`, schemaVersion, stable ID, label; usable shelf/receiver geometry, locating datums, uncertainty and service allowances; immutable measured enclosure snapshots or pinned digests of locally embedded enclosure records; bounded list of instances, positions and supported orientations; support and retention/access evidence. |
| Report | Derived, nonauthoritative fit results and exact inputs/revisions; each assertion identifies its scope, operands, units and outcome. No editable copy of derived dimensions; rederive on load. |

Digest deterministic UTF-8 serialization of the **validated normalized** panel snapshot using an explicitly defined canonical serialization. It identifies geometry and metadata, not the raw input file bytes or authenticity. Preserve values and version; unknown artwork bytes are not embedded by this proposal. Validate and recompute digests on import. A dock instance refers to a frozen enclosure snapshot, not the current working draft or just a mutable project title. Identical units may share one embedded snapshot but have distinct instance IDs and placement. A changed panel or case is an explicit new snapshot/rebind with a before/after report; never silently resize or overwrite geometry. If a source asset is unavailable, retain its reference and mark appearance incomplete; measured projections do not require image bytes.

Initially work in a separate planner with explicit Import/Export assembly JSON and a bounded in-session undo/draft. Opening a controller file or resetting the controller cannot erase an assembly. Do not make an assembly masquerade as a panel JSON/ZIP or change legacy Open design behavior. Establish recoverable assembly persistence independently before public editing, with explicit working-draft boundaries, quota/readback failure handling, and portable backup. No cloud storage. Complete artwork backup still uses the existing project ZIP; an assembly snapshot without those bytes is reference-only. Test exact versioned panel round trips and old reader rejection of assembly documents. No automatic historical-slot migration.

## 3. Coordinates, slope and case geometry

The panel uses inches in a planar local frame: X right, Y from rear to player, origin rear-left of its uncut reference rectangle. Width and depth are physical dimensions **along that plane**. The existing radius and thickness are unchanged, thickness measured normal to the plane. The DXF exporter has its documented front-left, Y-up convention; do not reinterpret it as the assembly frame.

Use the explicit assembly axes X right, Y toward player, Z up, viewed from the player side. This drawing convention is left-handed. A right-handed CAD frame with X right and Z up must reverse the Y axis and translate its origin explicitly; this is coordinate conversion, not a physical mirror of the controller. State every export conversion, including any reflection. Define Z=0 at a named rigid bottom/support reference plane, not the compressed height of a pad. The case-body exterior, feet, detachable pads, trim, fastener heads and other projections have distinct bounds and states. Outside height to the playing surface is not the same as interior height or total envelope height. The simplest supported body is a rectangular plan footprint with a flat base and level or linearly sloping top. Front and rear body-top elevations are measured at its declared front/rear stations. Unsupported curves, bevels, overhang shapes and joinery are conservative bounds or explicit unknowns, not auto-generated cut parts.

Panel placement is a rigid pose, not a stretch: rear-edge origin (x0,y0,zRear), front drop \(h=zRear-zFront\), panel depth D. For \(|h|<D\), horizontal run = sqrt(D²−h²), angle theta = asin(h/D), cos(theta)>0. With local (x,y) and a distance d below its top normal to the panel:

```text
X = x0 + x
Y = y0 + y*cos(theta) - d*sin(theta)
Z = zRear - y*sin(theta) - d*cos(theta)
```

Use finite values, reject degenerate slopes and unsupported pose axes. X/Y of holes, layer boundaries and offsets remain in the panel frame. Do not use the case depth as the sloped panel depth or subtract thickness vertically on a slope. At D=12 in and h=1 in (illustrative), run=sqrt(143)≈11.95826 in, not 12. A level panel is the identity transform with its translation. Measure front/rear at explicit stations, not from an unlabeled nominal case height. Check panel projections against the case envelope, declared supports and planned overhangs. A body with an incompatible mounting plane produces a conflict/unknown, not a corrected panel. First-phase previews include top, front, side section and underside; the planned 3D viewer will reuse the validated assembly geometry.

The enclosure planner uses an orthographic SVG projection of measured 3D vertices. Camera rotation and lid position are transient. The unplaced panel can rotate alone in panel coordinates. It has no assumed assembly placement. Drive the lid and its attached components from the same measured hinge axis and angle range used by the service checks. Keep the case stationary during lid motion. Where the axis, sweep or geometry is unknown, identify what is missing and keep unsupported motion unavailable. Keep the reference views available alongside 3D and when 3D rendering is unavailable. An animation cannot establish clearance or physical fit.

## 4. Physical layers and local mounting thickness

The existing `panel.thickness` denotes the slab used by current primary openings and blind depths. Do not silently reinterpret this as a whole layered assembly. A single contiguous structural slab is the first supported case. Before extending a saved panel into a multi-layer assembly, require the user to state whether its thickness describes one structural layer or an existing aggregate; aggregate/ambiguous mapping is unsupported until explicitly reconciled. Never recalculate existing hole or recess measurements from a supplier name.

Record the ordered stack, material/role (structural wood, metal, finish/adhesive, artwork, removable clear cover or other), measured thickness or unknown, measured coverage/edge relation and reference face. For a known full parallel stack its total normal thickness is the sum; unknown thickness does not become zero. Keep the structural slab's original top and underside as its machining datum; layer boundaries offset along the panel normal. Non-full-coverage layers, gaps and nonparallel surfaces need explicit regions or remain unsupported, not assumed to be full thickness. Preserve a declared local clamp path and actual engagement planes per control. Effective local mounting thickness is only computed when the relevant layer coverage, recess reference/depth and clamp surfaces are known. A blind recess in a structural layer does not automatically remove metal, overlay or cover. Record separate openings/fasteners and finish tolerances for different layers; no automatic copy of through geometry or DXF across layers. #90 owns local recess arithmetic and hardware warning semantics; #16 owns manufacturer evidence and physical fit tests.

Illustrative: a 0.75-inch measured structural slab with a 0.25-inch underside recess leaves 0.50 inch of that slab. A 0.0625-inch metal layer and 0.125-inch clear layer would make the total full stack 0.9375 inch before adhesive/artwork. The effective clamp stack would be 0.6875 inch **only** if that measured local region includes those layers and the retaining surfaces span them all. No universal material-strength conclusion follows.

Evidence: XL Arcade's [MK-WP-6B wood panel](https://xlarcade.com/products/mortal-kombat-style-6-button-wood-control-panel), [MK-MP-6B studded metal panel](https://xlarcade.com/products/mortal-kombat-style-6-button-metal-control-panel) and [XLA-002471 polycarbonate protector](https://xlarcade.com/products/mortal-kombat-style-6-button-lexan-polycarbonate-control-panel-protector) listings were reviewed on 2026-12-14. They demonstrate the distinct wood, studded metal, overlay and optional protector construction. They do not provide sufficient measured thickness, stud, clearance or machining dimensions to define a reproducible fit preset. Do not bundle their artwork or infer nominal stock dimensions. See the existing [panel and mounting guide](../handbook/src/content/docs/build/panel-and-mounting.md).

## 5. Installed equipment, supports and uncertainty

Keep three separate classes of shape:

- Actual occupied geometry: finished body, installed rigid parts, plates, fasteners, feet, etc.
- Required empty space: maximum control travel, connector body and bend/access volume, hand/tool/service removal, latch motion and insertion/removal swept bounds.
- Reference/evidence: nominal catalog information, labels, material notes and measured provenance. These never become a cut or a physical guarantee.

Records distinguish explicitly measured, explicitly absent/not applicable, and unknown. Optional dimensions in older panels remain unknown, not absent. Existing rectangular underside footprints have signed panel offsets and a height below the underside. Use the plane transform for all corners of a measured projected prism; if height/plane is unknown, report missing evidence. A measured 2D mounting plate is not a complete 3D solid. Do not infer joystick throw, wiring bend, connector shape or fastener clearance from diameter. Conservative AABB checks can detect separation or potential interference; overlapping boxes are not conclusive collision unless the exact supported shapes justify it. Use a three-state result per check: conflict (or potential conflict requiring review), unknown/incomplete, or meets the specified **modeled** allowance. Never say "safe" or "fits" without the scope and evidence. Unresolved critical data cannot yield a positive overall compatibility result. Zero user allowance is an explicit choice; do not invent safe tolerance defaults.

For the initial rectangular body, require measured wall/base thickness and usable interior bounds, record unknown reinforcements, cleats and internal objects. A supported inside volume calculation is only an estimate until the actual stock, overhang and joinery are supplied. Service doors, fastener access and wiring use explicit required volumes; include removal paths separately from static storage.

### E2 compatibility boundary (implementation decision)

The planner has one editor, one working model and one save action.
Every new case, edit, save and export uses `arcade-builders-enclosure`
schemaVersion 2. This retains the existing enclosure kind, source, body,
pose and panel contract. Opening the planner, importing JSON or previewing
a snapshot never triggers a write.

Reuse the existing schemaVersion 1 reader at the input boundary. When no
current draft exists, open the previous draft with the same panel, case
and placement. Expose original snapshots as read-only recovery choices.
The planner writes only to the current key on **Save enclosure**.
Conflicting drafts require a reload before retrying. Keep portable export
and draft recovery independent of the controller archive, panel schema
and save keys.

Both input formats use the same 2 MiB UTF-8 limit and normalized panel digest. Under `measurements`, each
of `layers`, `installation` and `service` starts as `null` (unknown).
Service bindings reference the single installation record. Calculated
bounds, warnings and reports are regenerated from measurements.

The context digest covers enclosure identity, mounting and access choices,
datum, body, pose and panel digest. A label-only edit retains measurements.
For any change to that context the preview lists every populated group that
would reset to unknown. The original remains available for comparison.
Changing enclosure identity requires a separate document. The digest detects
stale associations and makes no claim about authorship or physical accuracy.

Previewing or importing performs no writes. The v2 store uses key `state-v2`
alongside the existing `state` in the same IndexedDB object store. Each key
has its own generation and recovery list and accepts only its own document
version, including restored snapshots. The storage wrapper stays at version 1.
Quota, readback and cross-tab conflict checks still apply independently.
The editor supports an explicitly confirmed bare slab or full parallel
layers above and below it. A missing thickness keeps the total unknown.
Each control can have measured contact faces and a panel-local rectangle.
Use the existing layer report to distinguish the nominal total, remaining
structural slab and effective local thickness. Verify the full rectangle
against the measured opening, coverage and recess or pocket floor.
Referenced layers cannot be removed while a contact uses them.
Imported partial coverage stays intact during contact edits. Installation
or service records lock both layer and contact editing. Context changes require confirmation before resetting
populated groups. The reference outlines continue to describe the slab.

The installed calculation uses inches. Internal input is bound to the
enclosure ID, frozen panel digest and named assembly datum; applying it to a
changed body or pose requires caller review. Measured occupancy includes
installed parts, obstructions and protrusions; required-empty roles include
control travel, connector access, cable bend and service. A measured
assembly-axis box has a signed minimum corner and positive width/depth/height;
a panel-local rectangular prism has a signed normal offset below the original
slab top and a measured positive height. Transform all eight corners using the
E1 frame. Existing underside footprints use the original slab underside and
measured signed offsets strictly as references, not automatically occupied
solids or required empty space. Missing height or pose remains unknown. A
requested interior check uses the independently measured conservative usable
volume, not nominal outer case dimensions.

Compare occupied/occupied and occupied/required-empty bounds only; two required
empty regions can share space. Best axis separation and minimum interior inset
are conservative checks against an explicit selected allowance (including an
explicit zero). Overlap or insufficient separation reports potential conflict;
missing allowance or bounds reports unknown. Exact contact at zero allowance
establishes no positive clearance. Unknown and explicitly absent are distinct.
No whole-assembly positive fit result is produced. Required-empty regions do not
themselves prove that cable, connector or moving part geometry is complete.

Hard face alignment requires two measured rectangular contact faces in the
same axis of the assembly frame and positive overlapping footprint area.
For X-normal faces U=Y and V=Z; Y-normal U=X and V=Z; Z-normal U=X and V=Y.
A plane match only establishes the specified modeled contact, not support
capacity or safety. Soft/removable pads have separate presence and compression
evidence and never establish a hard datum; USB and other nonstructural parts
cannot be promoted to hard contacts by inference. The internal bound is 128
volume records, 64 contact/pad records, signed coordinates within ±120 inches,
positive dimensions 0.0001–120 inches, nullable explicit allowance. These are
digital limits. The planner edits one named volume or support at a time.
It projects measured assembly bounds in four views and summarizes conflicts
across the installation. Select an item to inspect its comparisons. Save,
recovery and enclosure JSON use the existing measurement record. Removing
the final record and clearing the allowance restores an unknown installation.
Service-bound installations stay read-only in the editor. No layer machining,
installed preset or dynamic hinge sweep is included in these static checks.

### Serviceable top and closure

Provide an explicit access strategy: hinged top, removable top, removable bottom or other measured access. A hinged and latched top is a first-class option for a standalone box and a built-in cabinet deck. The playing panel remains a reusable measured snapshot. Model the closed mounting plane, actual hinge pivot axis and offsets, measured leaves and fastener envelopes, opening-angle range and stops, and the envelope of all parts attached to the moving lid. The latch/keeper geometry, closed engagement, release and finger/tool access are distinct from docking retention. Support continuous/piano or discrete hinges and user-measured latches as hardware options; no default fastener pattern, load rating or automatic placement. The top closes against declared rigid supports, not against an assumed USB plug or latch alone.

Check closed interference and opening/service states separately. When hinge evidence is available, use rigid rotation about the measured axis and conservative swept-volume bounds; include installed joystick/button bodies, hinges, latches, neighboring modules, cabinet/bezel/marquee overhang, and connected wiring. For a fixed deck, verify the top can open and stay supported without needing to withdraw an entire controller. Cable slack, bend limits and strain relief are explicit measured requirements; do not assume opening the lid will not pull on connectors. Record a hold-open or controlled-access strategy and pinch/closing hazards; physical retention, hinge and latch strength, safe support and cable behavior require an actual prototype and suitable hardware. If hinge axis, travel, service volumes or cable evidence is missing, report unknown rather than clear. No simulated load or universal safety claim. A removable top must have a separately reviewed release/removal path. No service closure generates cut geometry automatically.

Use hard contact/support footprints and named locating faces (bottom, side/rear as chosen); record load-bearing versus non-load-bearing contacts. Compressible comfort pads, USB plugs and trim are **not** structural supports by assumption. Pads may have removal state and unknown compression; do not derive rigid alignment from compressed height. Mechanical retention is a separate documented interface and release path, not proof of latch strength. Require actual measured protrusions and strain relief, including cable disconnected/connected state; do not simulate a connector as an automatic locating pin or promise blind USB mating.

#### Service access and motion preview

The service plan reuses the validated installed plan. Each volume has one explicit assignment. The moving group contains the original uncut slab, attached parts, moving leaves, moving latch hardware and any clearance regions that move with them. The fixed group includes measured obstructions, fixed leaves, fixed latch hardware and stationary clearance regions. Both latch orientations are supported. Represent fasteners and any additional layers or trim with their own measured envelopes. Supply cabinet obstructions explicitly even when the cabinet provides the body. Source keep-outs, unmeasured controls and the exterior case box never become solids automatically.

For a continuous or discrete hinge parallel to X, the pivot is a line at measured assembly Y and Z. Relative to this line the transformation is `(y cos θ − z sin θ, y sin θ + z cos θ)`. Positive travel raises the player side of a level rear-hinged panel. Signed opening angles have magnitude 0.0001–180 degrees. The measured stop is the available angle in that direction. Missing stop or pivot evidence withholds opening results. A request beyond the stop is a conflict. A removable top uses a straight assembly-frame displacement with each component within ±120 inches and length at least 0.0001 inch. Other paths and axes remain unsupported.

Compare the closed, requested open and full travel states separately. Transform original measured corners, including the slope and normal offsets. For each angular interval of at most five degrees, include both endpoints and every intervening multiple of 90 degrees in each corner’s polar angle about the pivot. This bounds continuous motion between samples. Straight segments need only their endpoints. Dividing travel into smaller intervals reduces false positives from one large box around the whole path. Each pair reports the smallest modeled axis separation and the associated fraction of travel. Conservative overlap calls for review, including possible intended hardware contact. Moving and fixed empty regions may overlap each other.

Use assembly-frame release space against occupied bounds while closed and service space against occupied bounds while open. Only explicitly selected load-bearing hard contacts supply closed support evidence. Latch engagement, hold-open strategy and pinch review are recorded separately. Connected wiring compares measured available and required slack, routed and minimum bend radii and strain relief. These checks rely on supplied worst-case measurements throughout travel. They do not simulate a cable or prove an unobstructed route. Record cable clearance volumes separately. Disconnection removes the connected-wire check only.

All geometry examples are original analytic fixtures. The handbook side view uses the same 8 by 0.5 inch section and 0.2 inch square obstruction as the fixed-deck regression. The planner reuses the service calculation’s validated motion and moving IDs. The camera fits the measured sweep once per viewing angle. Opening the lid leaves the case and fixed obstacles in place. The view can highlight a potentially interfering pair within the least-separated interval. The four closed projections remain available. Extra layers, case obstructions and moving components require explicit volumes for the comparison. No physical hardware profile, complete assembly verdict, file migration or fastening pattern is implied.

### Dimensional uncertainty

For measured finished dimensions, let tolerance be explicit bounded minus/plus values; finish allowances must be either included in a finished measurement or recorded separately, never counted twice. Nominal value ± tolerance is not the same as a user-required assembly gap. Validate nominal/min/max ordering and units; include dimension uncertainty independently from clearance. Do not fabricate uncertainty from nominal CAD precision.

## 6. Dock arrangement and compatibility

Initial dock is a rectangular, measured usable receiver/shelf and explicit front/rear/side datums; support and locator volumes are not automatically cut or generated. Instances are front-oriented (no arbitrary yaw in the first slice). Add one or more complete enclosure snapshots to named slots, align via declared rigid datum, set position and requested side/rear/front, vertical and inter-controller allowances, and compare the required maximum occupied envelope to the available minimum receiver volume. Missing tolerance, support, latch path, connector or actual installation data is reported. Keep units canonical inches and convert only presentation/exports.

The simple interval calculation for two neighboring occupied boxes A and B on X, including projections and declared tolerance, is:

```text
minimum gap = B.left_min − A.right_max
left clearance = A.left_min − receiver.left_max
right clearance = receiver.right_min − B.right_max
```

Compare each against the user-chosen allowance independently. Analogous Y/Z checks include front/rear and vertical headroom. For multiple slots use exact positions plus all relevant pairwise projections; sum of widths is only a necessary bound, never a fit verdict. Two nominal 18-inch cases with a +1/16-inch width allowance each, a 1/4-inch center gap, and 1/8-inch clearance at each end need at least 36.625 inches of usable internal width, assuming those bounds include all side projections. That is original illustrative arithmetic, not an approved cabinet or docking specification.

Evaluate the insertion and removal path separately from the final seated placement. First slice supports straight translations along a declared axis and conservative swept envelopes; exclude complex mechanisms and rotations. Compare support footprints, retain/release access, cable disconnected/connected clearance, neighboring modules and cabinet projections at required positions. If the sweep intersects an obstruction or evidence is missing, show potential conflict/unknown, not a green seated-fit result. Do not create a retention design automatically. The builder still prototypes load-bearing support, retention and release with real parts, confirms stable use and safe service. No force, tip, electrical or thermal calculations inferred from geometry. A cabinet's final support, anti-tip restraint, display and ventilation remain separate.

### Implemented dock boundary (#193)

Each named slot uses the enclosure origin relative to the rear-left shelf datum. The document embeds normalized measured enclosures once per SHA-256 digest. Replacing one instance keeps its origin and resets that instance’s dependent measurements. Unused revisions leave the next document. Previous saves use a separate browser record.

Up to eight front-facing cases share a rectangular receiver. Each case can grow outward independently at all six faces. Each receiver face can move inward. Include placement error in the case bounds and use the most restrictive measured bounds for fixed obstructions. Compare clearance to the relevant minimum on each face and between neighbors. Only a measured path through the selected exit can clear that edge. The slider changes the drawing only. Rigid contact checks compare nominal opposing rectangles and plane offsets independently of strength. The report preserves missing measurements, conservative intersections and the limits of each comparison. A report is never a qualification.

## 7. Proposed interaction

Use the existing studio conventions: explicit action, local measured previews, keyboard/touch-accessible fields, visible warnings and undo/cancel. Avoid a permanent large startup dependency.

1. From a validated controller snapshot, explicitly open the enclosure planner. Review source title, physical size, version and digest. Select a generic empty case plan or enter measured body dimensions; defaults are illustrative or unknown, never manufacturer fit claims.
2. Edit level/slope, placement, stock, measured protrusions and supports in orthographic views with matching numeric fields. Show horizontal run and heights, unknown fields and observed conflicts immediately. Keep panel editing separate; changing the source requires explicit rebind preview.
3. Add layer records and measured installed/retention/connector/service inputs only in the appropriate supported slice. Choose hinged or removable access and inspect closed/open states, latch release and service clearance; the fixed-deck mode uses cabinet support datums rather than a docking shelf. Show effective local thickness when known, never fabricate a value.
4. Open a separate Dock plan, place named enclosure instances, enter receiver dimensions and user-defined clearance/uncertainty. Preview seated and insertion/removal views; expose per-instance and per-side report with linked source revisions.
5. Export an inspectable assembly JSON and measured report with source identities, assumptions and omissions. Preview before download. Subsequent independently qualified SVG/PDF orthographic plans may be added; no automatic material cut list, per-layer DXF or machine instructions until their exact geometry is specified and qualified. Existing panel CAD ZIP remains unchanged and references its own slab. If a report omits unsupported geometry, say so visibly and in its file. The new plan files are not general CAD solids.

Respect local storage/privacy. No automatic shared state, device inventory scan, user media collection or remote asset service. Keep accessible text equivalents for spatial views, measured values, keyboard-only editing and mobile alternatives; never rely on color alone.

## 8. Phased work and acceptance

The issue queue owns execution. The architectural review and first enclosure document are complete. Check the native issue dependencies for the remaining phases. A new implementation ticket needs exact owned surfaces, test-first implementation, current main reconciliation, and separate acceptance. Do not start cabinet code from a planning PR.

| Phase | Work and evidence |
| --- | --- |
| [#191](https://github.com/zevarix/arcade-builders/issues/191) — Independent enclosure document and pose | Strict bounded envelope format, nested panel snapshot/digest, level and slope transforms, measured body bounds and orthographic previews, explicit import/export and safe isolated draft recovery. Legacy panel formats, storage, exports and library byte/semantic equivalence. Explicit mounting mode and fixed-deck datum/placement boundary; no layers or docking mutation. |
| [#192](https://github.com/zevarix/arcade-builders/issues/192) — Layer stack and installed envelopes | Explicit source slab identity, measured stack/coverage, local clamp path/remaining material, transformed measured footprints, hard supports vs soft pads, connector and service envelopes, unknown/absence semantics; coordinate #16/#90. Hinged/removable access, measured closure/hinge/latch and sweep, cable slack and hold-open evidence; no automatic layer machining. |
| [#193](https://github.com/zevarix/arcade-builders/issues/193) — Repeated module dock and fit report | Immutable enclosure instances, explicit datums, dimensional uncertainty and allowances, receiver/spacing/support checks, seated vs straight insertion/removal sweep, retention and cable access. Unknowns and partial evidence fail closed for compatibility. |
| [#194](https://github.com/zevarix/arcade-builders/issues/194) — Inspectable assembly plans and acceptance | Complete local import/export and recovery exercise, measured preview/export agreement, independent geometry checks where appropriate, mobile/accessibility/budget gates. Representative real controller and dock prototype inspection checklist with evidence. No physical claim without actual measured results; future cabinet milestone requires separately accepted design and stability/display/ventilation requirements. |

Minimum digital regression cases (generic synthetic fixtures, both inch/mm display):

| Case | Expected |
| --- | --- |
| Existing panel v1–v11, image-backed reference, named revision and CAD export | Same normalized panel contents, cuts and old storage/archive semantics before and after enclosure operations. Missing image does not corrupt reference. Older readers reject new assembly kind. |
| Level and asymmetric front-drop/rear-drop panel, edge origins and normal thickness | Exact rigid transform and inverse within documented numeric precision, positive run; reject impossible slope and unrepresentable pose, no implicit scaling/reflection. |
| Equal total stack but different local clamp surfaces; unknown layer or recess coverage | Distinct local results; no assumed full-clamp thickness; no changes to existing slab or cut depths. |
| Actual occupied volume separated; overlap; missing height/offset; conservative overlap | Scoped pass, conflict or unknown/potential conflict; no invented bore/height or structural claim. |
| Pads/feet with explicit removal/unknown compression, separate hard contacts | Hard datum unchanged; no pad/connector support inferred. Incomplete support evidence prevents complete compatibility. |
| Two unequal or equal cases; exact contact; positive gap; asymmetric tolerances, protrusions, front/rear and Z | Check each side independently at worst-case bounds; correct interval arithmetic and labels; no universal minimum. |
| Portable, dockable and fixed deck; hinged top closed/open, blocked opening arc or missing cable slack | Mounting mode is not forced to dock; correct pivot/offset transform, closed versus open clearance and unknown evidence; no claim of safe hinge/latch strength or automatic mounting cuts. |
| Seated fit but blocked insertion/removal, rear cable or latch-access volume | Seated check may pass; sweep/access conflict still visible. Unknown path cannot pass. |
| Snapshot rebind, duplicate instances, invalid IDs/digest/version, corrupt/oversized inputs, canceled/failed save, competing tabs | Explicit choice, no mutation before apply, no silent recovery deletion or old draft overwrite. |
| Report and exported plan versus analytic geometry; accessibility and lazy loading | Exact measurements/identities, warnings and omissions, no unrelated cuts. Real browser downloads/readback, keyboard/touch, responsive viewport, both handbook bases and unchanged 600 KiB initial editor cap. |

Digital qualification cannot prove strength, retention, ergonomics, electrical compatibility, heat, cutting tolerances or fit in a real installation. Physical evidence must identify measured actual revisions, stock and support/contact, insertion/release and connector access, installed control motion, nonbinding removal, stable support during representative use, and the operator-approved process. Retain a separate dated record (public only for authorized nonprivate synthetic or appropriately licensed samples). No universal certification. Cabinet development remains a later gate.

## 9. Review decisions

The owner approved separate assembly documents, fixed cabinet-mounted decks and hinged or latched service access. [#191](https://github.com/zevarix/arcade-builders/issues/191) established the first snapshot format and independent storage. Preserve its import and recovery behavior when adding measurements.

Keep further decisions with the owning implementation tickets, including layer coverage, limits for new geometry, curved bodies, insertion orientations and export formats. Coordinate with #155, #127, #16, #90, #126 and #94. A design review alone does not authorize runtime changes.

No user-specific case dimensions, fixed hardware standard, cabinet construction, live schema, or production export capability is approved by this document.
