# Control-deck components and evidence boundaries

The design work in [#68](https://github.com/zevarix/arcade-builders/issues/68) established a separate typed evidence catalog for trackballs and spinners. [#78](https://github.com/zevarix/arcade-builders/issues/78) followed with editable placement and explicit reference selection. This record distinguishes implemented features from future work. Physical qualification remains under [#16](https://github.com/zevarix/arcade-builders/issues/16).

## Implemented design boundaries

| First design version | What the user can save |
| --- | --- |
| v1 | Buttons, auxiliaries, sticks, groups and measured circular openings. Changing a reference or legend alone preserves this version. |
| v2 | Trackballs and spinners with an independent, nullable opening and explicit configuration. Rectangular underside envelopes carry signed offsets and an optional height. Centered round recesses are blind operations. |
| v3 | Circular mounting holes and round-ended slots, with independent blind or through operations. |
| v4–v5 | Shared rounded pockets, then signed center offsets for individual recesses. |
| v6 | Oriented rectangular mounting plates with independent offsets and optional thickness. |
| v12 | Buttons and auxiliaries may also retain an unknown opening. The hardware chooser can preserve it or preview a measured opening where the model documents a range. |

The design version and the two reference catalog versions evolve independently. Opening a source or preview keeps existing geometry and groups. A measured service-button opening changes only on Apply. Temporary retainer and cutter measurements help evaluate a planned recess and are excluded from the saved design.

## Manufacturer evidence

The initial review was December 13, 2026. Ultimarc listings and the SpinTrak illustration were checked again on December 26, 2026. Record the particular product and mounting configuration; independently measured parts and installation qualification are still required. Retain unknowns as null or an explicitly absent value, never zero. Do not scale manufacturer pictures or substitute shipping dimensions for hardware dimensions.

### Ultimarc U-Trak FlushMount Arcade Trackball

Sources: [official product and installation instructions](https://www.ultimarc.com/trackballs-and-spinners/trackballs/u-trak/), [side-view drawing](https://www.ultimarc.com/images/1/tb_diag.jpg) and [top-view drawing](https://www.ultimarc.com/images/1/tb_diagram_top.jpg). Both drawings were visually reviewed. No production revision is established by the pages.

| Fact | Documented callout / limitation |
| --- | --- |
| Ball | 3 in nominal diameter (76.2 mm converted). This is not the panel opening. |
| Installation without optional trim | 3-1/4 in / 82 mm opening per instructions; housing taper can require underside fitting. |
| Installation with optional trim | Approximately 3-3/8 in / 86 mm. The installation instructions also list 3-1/2 in and 90 mm as alternatives. The chooser keeps them separate because 3.5 in equals 88.9 mm. |
| Panel thickness | Up to 3/4 in (listed as 19 mm). |
| Preferred thickness with trim | Manufacturer lists 5/8 in (17 mm). These values are not exact conversions; verify the actual trim/stack rather than choose one as a machining tolerance. |
| Fasteners | The four 5 mm housing holes differ from the listed 1/4 in / 6 mm blind panel bores for expanding inserts. Verify actual insert diameter, length, signed positions and blind depth. |
| Mounting spacing | 81.32 mm in each of the two dimensioned directions on the top-view drawing (3.2 in listed). Do not infer signed coordinates or alignment to the enclosure axes. |
| Housing height below panel | 53 mm in the pictured side section. Not a complete installed depth or cable/illumination clearance. |
| Orientation | Manufacturer specifies the housing arrow toward the rear of the panel. |
| Interfaces | Optional USB interface or supported optical-control interface; not a tested platform-compatibility claim. |

The manufacturer uses rounded or inconsistent inch/metric pairs. Preserve the supplied labels (including the trim thickness recommendation), not a silently reconciled numeric tolerance. Record the selected actual unit, trim, panel stack, mounting pattern and screw engagement before cutting. The full plan-view housing footprint, installed cable/LED clearance and usable rotation/hand access still require model-specific verification. Do not publish copies of the drawings.

### Ultimarc SpinTrak Rotary Control

Sources: [official product specification](https://www.ultimarc.com/trackballs-and-spinners/spinners/spintrak/) and [manufacturer accessory catalog](https://www.ultimarc.com/trackballs-and-spinners/spinner-accessories/). The listing states 1,200 pulses per revolution and separate knob and flyweight purchases. It offers USB and supported optical interface variants. The accessory catalog lists 38 mm and 42 mm knob choices and a 160 mm mini steering wheel. Treat those diameters as the selected attachment's visible size, not the bore or body footprint.

The [dimensional illustration](https://www.ultimarc.com/images/1/spintrakdiag.gif) labels the small and large knobs 34 and 44 without explicit units, accessory IDs or a revision. The offset between the small and sculptured labels cannot be resolved by assuming they describe the same knob. The chooser uses the accessory listing and flags the ambiguity. The drawing also marks a minimum of 1 and a maximum of 25 without unambiguous units or a specified mounting stack. It does not identify a through-opening. Keep the panel limits, bore, flyweight and connector clearance unknown until confirmed for the assembly.

### SUZOHAPP trackball family

The [archived Suzo-Happ 2007–2008 amusement catalog](https://archive.org/details/suzo-happ-2007-2008-amusement-catalog) lists separate mounting plate kits for 3-inch (`55-1101-00`) and 2¼-inch (`55-0203-00`) trackballs. It also lists a distinct heavy-duty 3-inch mounting kit (`55-0321-00`). Search the catalog by kit number. These historical listings do not confirm current stock or interchangeability.

Treat the assembly SKU, ball height, plate/adapter SKU and mounting configuration as separate identities. Shipping dimensions on the product pages are not usable plate outlines. Complete model-specific mounting drawings and actual installation stack remain research tasks. Do not transfer U-Trak geometry to SUZOHAPP assemblies.

## Component model and future extensions

The v1 circular control model cannot represent a noncircular device with several mounting features. Trackballs and spinners now have their own kinds and independent opening measurements.

Keep the existing measured coordinate system, inches as canonical editable geometry, and millimeters as original manufacturer evidence. The following layers describe the model, including proposed extensions for noncircular footprints and service clearances.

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

## Delivery and remaining work

1. **Evidence and geometry shipped.** The [design](https://github.com/zevarix/arcade-builders/pull/75) and [catalog](https://github.com/zevarix/arcade-builders/pull/77) separated source measurements from personal layouts. The [placement](https://github.com/zevarix/arcade-builders/pull/79), [reference chooser](https://github.com/zevarix/arcade-builders/pull/82) and [footprint](https://github.com/zevarix/arcade-builders/pull/83) changes followed. Regression tests exercise every listed configuration with grouped movement and round trips. An unknown opening remains absent from drilling output.
2. **Measure the remaining hardware.** Verify particular signed fastener positions, engagement and installed cable, shaft and moving-part envelopes. Track catalog work in #16 and measured keep-outs in #149. A measured part remains editable without attaching a reference. Confirm each real panel stack and operation in a representative coupon before claiming physical fit.
3. **Extend supported shapes deliberately.** The current pocket comparisons cover circular retainers in round or rounded pockets. General rotated or irregular pocket contours and material strength remain outside the model. Keep transformations coordinated with #153 and the enclosure with #66.
4. **Review each additional control family separately.** Rotary encoders and paddles need travel and shaft data. Larger wheels and flight sticks need mounting, movement and hand-clearance data. Indicators, panel jacks and service controls need retention and connector access. Preserve the same preview, version, validation and export boundaries for each.
