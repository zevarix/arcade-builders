# Control-deck components: evidence and proposed geometry model

Design proposal for [issue #68](https://github.com/zevarix/arcade-builders/issues/68); manufacturer evidence tracked by #16. This is an original implementation proposal, not a shipping component format or an approved machining template. The existing button/lever catalog and editable design v1 remain compatible. The separately versioned typed evidence catalog remains independent. The generic placement phase uses design v2 for distinct trackball/spinner controls and independent nullable circular openings. Explicit reference application preserves the chosen mounting variant or visible accessory. User-entered axis-aligned rectangular underside envelopes are supported, with signed center offsets, optional height and conservative projected warnings. Explicit circular through and underside blind holes are represented in design v3 with signed center offsets and depth for blind operations. Older design versions remain supported. Round-ended slots use the same signed offsets and blind/through operation semantics, with measured width, overall length and angle. Measured rectangular mounting plates have independent signed offsets, orientation and nullable thickness in design v6. They are projected hardware outlines, not panel cuts; no manufacturer pattern is inferred. Other footprint shapes and full three-dimensional clearance remain follow-up work.

## Manufacturer evidence

Reviewed December 13, 2026. Record the particular product and mounting configuration; independently measured parts and installation qualification are still required. Retain unknowns as null or an explicitly absent value, never zero. Do not scale manufacturer pictures or substitute shipping dimensions for hardware dimensions.

### Ultimarc U-Trak FlushMount Arcade Trackball

Sources: [official product and installation instructions](https://www.ultimarc.com/trackballs-and-spinners/trackballs/u-trak/), [side-view drawing](https://www.ultimarc.com/images/1/tb_diag.jpg) and [top-view drawing](https://www.ultimarc.com/images/1/tb_diagram_top.jpg). Both drawings were visually reviewed. No production revision is established by the pages.

| Fact | Documented callout / limitation |
| --- | --- |
| Ball | 3 in nominal diameter (76.2 mm converted). This is not the panel opening. |
| Installation without optional trim | 3-1/4 in / 82 mm opening per instructions; housing taper can require underside fitting. |
| Installation with optional trim | Approximately 3-3/8 in / 86 mm opening per instructions; a different mounting configuration. |
| Panel thickness | Up to 3/4 in (listed as 19 mm). |
| Preferred thickness with trim | Manufacturer lists 5/8 in (17 mm). These values are not exact conversions; verify the actual trim/stack rather than choose one as a machining tolerance. |
| Fasteners | Four underside fasteners with expanding inserts in blind holes, not a through-panel bolt pattern. Verify screw length and blind depth. |
| Mounting spacing | 81.32 mm in each of the two dimensioned directions on the top-view drawing (3.2 in listed). Do not infer signed coordinates or alignment to the enclosure axes. |
| Housing height below panel | 53 mm in the pictured side section. Not a complete installed depth or cable/illumination clearance. |
| Orientation | Manufacturer specifies the housing arrow toward the rear of the panel. |
| Interfaces | Optional USB interface or supported optical-control interface; not a tested platform-compatibility claim. |

The manufacturer uses rounded or inconsistent inch/metric pairs. Preserve the supplied labels (including the trim thickness recommendation), not a silently reconciled numeric tolerance. Record the selected actual unit, trim, panel stack, mounting pattern and screw engagement before cutting. The full plan-view housing footprint, installed cable/LED clearance and usable rotation/hand access still require model-specific verification. Do not publish copies of the drawings.

### Ultimarc SpinTrak Rotary Control

Sources: [official product specification](https://www.ultimarc.com/trackballs-and-spinners/spinners/spintrak/) and [manufacturer accessory catalog](https://www.ultimarc.com/trackballs-and-spinners/spinner-accessories/). The listing states 1,200 pulses per revolution and separate knob and flyweight purchases. It offers USB and supported optical interface variants. The accessory catalog lists 38 mm and 42 mm knob choices and a 160 mm mini steering wheel. Treat those diameters as the selected attachment's visible size, not the bore or body footprint.

The linked [dimensional illustration](https://www.ultimarc.com/images/1/spintrakdiag.gif) could not be retrieved for visual inspection in this pass. Mounting-hole diameter, shaft/body dimensions, panel thickness range, flyweight envelope and connector clearance remain unverified. Do not assume a generic pushbutton-sized bore is correct. Preserve the exact selected knob/flyweight configuration, and distinguish free rotation from physical mounting.

### SUZOHAPP trackball family

The [official trackball catalog](https://na.suzohapp.com/products/trackballs/) identifies several ball sizes and assemblies. The [55-1101-00 three-inch plate kit](https://na.suzohapp.com/products/trackballs/55-1101-00) and [55-0203-00 2-1/4-inch kit](https://na.suzohapp.com/products/trackballs/55-0203-00) describe separate mounting plates for their respective configurations. The [55-0321-00 heavy-duty support kit](https://na.suzohapp.com/products/trackballs/55-0321-00) is a different support assembly. The manufacturer FAQ distinguishes fasteners for trackball-to-plate and plate-to-panel installation.

Treat the assembly SKU, ball height, plate/adapter SKU and mounting configuration as separate identities. Shipping dimensions on the product pages are not usable plate outlines. Complete model-specific mounting drawings and actual installation stack remain research tasks. Do not transfer U-Trak geometry to SUZOHAPP assemblies.

## Proposed component representation

Current v1 controls are circles with a visible diameter and a hole diameter. That is insufficient for a noncircular device with multiple mounting features. Do not disguise a trackball as a button or choose a bore from its ball diameter.

Keep the existing measured coordinate system, inches as canonical editable geometry, and millimeters as original manufacturer evidence. A proposed explicit component model separates:

| Layer | Meaning |
| --- | --- |
| Identity and pose | Stable part ID, kind, label, center/datum, orientation, group membership. Orientation is a documented local axis reference, not the viewport rotation. |
| Appearance | Visible ball/knob, trim, body outline when visible, colors and legends. A legend is not a mounting dimension or electrical mapping (#69). |
| Panel interface | Independently measured through-openings and blind/through fastener features with explicit shapes and depth where relevant. |
| Under-panel keep-out | Optional measured housing polygon/rectangle/circle, depth and mounting plane; separate optional moving/connector/service clearance. Unknown means incomplete verification, not no conflict. |
| Hardware provenance | Stable profile ID, model/variant, source/revision and verified dimensions as reference evidence; exact saved geometry is a snapshot and is not rewritten by a catalog refresh. |

For an initial generic component workflow, use a circle/rectangle shape vocabulary with bounded finite values and explicit local centers. Only add a supported flattened/slot/polygon feature after validating its drawing, transformation and rendering rules. Keep nominal mounting callouts in evidence when signed positions or complete shape are unknown. Never manufacture a complete drilling pattern from unsigned spacing alone.

Represent the U-Trak's two trim choices as explicit alternatives for the same model. Blind fasteners must be distinguished from through-cuts. Spinner knob and flyweight selection are separate accessories; do not use the visible knob circle for below-panel clearance.

### Compatibility and exports

Design v1 remains readable and writable for existing designs. Before introducing new shapes or kinds, review a versioned design extension/migration rather than make older apps silently drop unknown geometry. An older application must reject an unsupported version, not produce an incomplete machining plan. Preserve original files, IDs, exact positions, groups and physical appearance; no migration on catalog lookup. Keep storage keys and portable JSON behavior unless a deliberate tested migration requires a change.

- Layout preview: visible appearance, independently toggled underside and service overlays, units and meaningful accessible names.
- Hole-center view: only explicit panel features; mark unknown dimensions and provisional patterns, distinguish blind from through. Do not present a visible ball/knob or clearance envelope as a cut.
- SVG/PNG: preserve intended view and scale; no unsupported or external markup injection.
- PDF: identify component/variant, feature types, dimensions, evidence limitations and warnings. Never label unknown/mixed callouts a verified machining file. Preserve existing valid v1 export behavior.

### Validation and interaction

Use typed bounded geometry, finite positive dimensions, safe IDs, validated enum/shape values, and explicit nulls. A profile preview lists the measurements that would change, source and unresolved fields. Applying one reference is an explicit undoable edit, not a silent resize. Support pointer and keyboard positioning, mobile inspector, group movement, duplicate/remove, undo/redo, portable JSON round-trip, and safe imports. Geometry transforms and export must use the same measured core, not screen pixels. Test overlap separately for top-view and known under-panel features; missing keep-outs prevent a positive clearance claim.

## Implementation sequence

1. Review the schema/compatibility decision and add typed, source-attributed research profiles for trackball and spinner, with explicit unknowns and configuration alternatives. Keep existing 31 catalog records unchanged; extend/version catalog consumers deliberately.
2. Implement generic trackball and spinner placement, visible shape and measured panel features without qualified automatic patterns. Test legacy JSON, transforms, groups, bounds, warnings and actual browser rendering.
3. Add explicit profile preview/apply, variant selection, measured underside/service overlays and provisional exports. Implement only features whose geometry is supported.
4. Extend to rotary controls, wheels, flight sticks, indicators, jacks and other control-deck hardware using the same layer boundaries. Add cabinet/docking interfaces separately under #66.
5. Physically qualify exact assemblies and selected panel stacks under #16 before publishing any qualified templates. Preserve separate work items for legends (#69) and unrelated appearance features.

Review the proposal before broad model changes; create focused implementation issues and verify exact candidate heads through the existing Chromium/Firefox/WebKit, strict TypeScript and both Pages build gates. This document records evidence, not actual physical testing or compatibility of a specific build.
