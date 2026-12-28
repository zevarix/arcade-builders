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
| Installation with [optional trim CTUB01](https://www.ultimarc.com/trackballs-and-spinners/trackball-accessories/optional-trim-bezel-for-u-trak/) | Approximately 3-3/8 in / 86 mm. The instructions also list 3-1/2 in and 90 mm as alternatives. At the same center, a 90 mm opening removes 0.55 mm more material on each side than a 3.5 in (88.9 mm) opening. Check the bezel overlap and housing fit on a sample of the actual stack. The listing identifies the trim but supplies no fit tolerance. |
| Panel thickness | Up to 3/4 in (listed as 19 mm). |
| Preferred thickness with trim | The instructions pair 5/8 in (15.875 mm) with 17 mm, a difference of 1.125 mm. For a 3/4 in panel they describe the flange sitting 1/8 in (3.175 mm) above the ball surround. Recess depth remains unspecified. |
| Fasteners | The four 5 mm housing holes differ from the blind panel bores for expanding inserts. The instructions pair 1/4 in (6.35 mm) with 6 mm for those bores. Verify actual insert diameter, length, signed positions and blind depth. |
| Mounting spacing | 81.32 mm in each of the two dimensioned directions on the top-view drawing (3.2 in listed). Do not infer signed coordinates or alignment to the enclosure axes. |
| Housing height below panel | 53 mm in the pictured side section. Not a complete installed depth or cable/illumination clearance. |
| Orientation | Manufacturer specifies the housing arrow toward the rear of the panel. |
| Interfaces | Optional USB interface or supported optical-control interface; not a tested platform-compatibility claim. |

**Decision for CTUB01.** Retain 3½ in and 90 mm as separate alternatives. Defer the choice until the trim and housing revision are matched. Check a printed template against independent X and Y references, then measure the test opening on both axes. On that same stack record the smallest bezel overlap around the rim, flange height relative to the ball surround, housing contact, insert engagement and clearance for the ball, hand, cable and lighting. A centered calculation cannot establish coverage at the narrowest edge of an offset opening.

### Ultimarc SpinTrak Rotary Control

Sources: [official product specification](https://www.ultimarc.com/trackballs-and-spinners/spinners/spintrak/) and [manufacturer accessory catalog](https://www.ultimarc.com/trackballs-and-spinners/spinner-accessories/). The listing states 1,200 pulses per revolution and separate knob and flyweight purchases. It offers USB and supported optical interface variants. The accessory catalog lists 38 mm and 42 mm knob choices and a 160 mm mini steering wheel. Treat those diameters as the selected attachment's visible size, not the bore or body footprint.

The [dimensional illustration](https://www.ultimarc.com/images/1/spintrakdiag.gif) labels the small and large knobs 34 and 44 without explicit units, accessory IDs or a revision. The chooser uses the accessory listing and flags the ambiguity. The drawing also marks a minimum of 1 and a maximum of 25 without unambiguous units or a specified mounting stack. It does not identify a through-opening. Keep the panel limits, bore, flyweight and connector clearance unknown until confirmed for the assembly.

The [catalog links](../handbook/src/content/docs/reference/hardware-profiles.md#ultimarc-spintrak) identify one reviewed selection per size. CSKSMSIL is the medium sculptured knob (38 mm). CSKLGBLK is the large knob (42 mm). CSWHL1 is the wheel (160 mm). The medium listing cannot identify the small knob in the illustration. Even the large label lacks a revision match. Defer both comparisons until a dimensioned, unit-labeled drawing identifies the exact attachment. Measure its widest rotating diameter, the shaft and the panel bore separately. A saved size does not specify a finish or order code.

**Changing the attachment.** At the same shaft center the [CSWHL1 wheel](https://www.ultimarc.com/trackballs-and-spinners/spinner-accessories/mini-steering-wheel-for-spintrak/) reaches 59 mm farther than the [CSKLGBLK knob](https://www.ultimarc.com/trackballs-and-spinners/spinner-accessories/knobs-for-spintrak-large/?variation_id=68) in every radial direction, before allowing for a hand. Ultimarc limits the wheel to home hobby use. The [flyweight](https://www.ultimarc.com/trackballs-and-spinners/spinner-accessories/flyweight-for-spintrak/) has its own size choices. Record which weight is fitted, if any, and check its full rotation against fasteners and the connected cable below the panel.

### SUZOHAPP trackball family

The [archived Suzo-Happ 2007–2008 amusement catalog](https://archive.org/details/suzo-happ-2007-2008-amusement-catalog) lists separate mounting plate kits for 3-inch (`55-1101-00`) and 2¼-inch (`55-0203-00`) trackballs. It also lists a distinct heavy-duty 3-inch mounting kit (`55-0321-00`). Search the catalog by kit number. These historical listings do not confirm current stock or interchangeability.

Treat the assembly SKU, ball height, plate/adapter SKU and mounting configuration as separate identities. Shipping dimensions on the product pages are not usable plate outlines. Complete model-specific mounting drawings and actual installation stack remain research tasks. Do not transfer U-Trak geometry to SUZOHAPP assemblies.

## Builder measurements

The optional controls in the hardware chooser accept sample dimensions in millimeters. Rechecked the U-Trak instructions, top view and SpinTrak accessory list on December 26, 2026. The U-Trak gives adjacent spacing but no complete signed pattern or blind depth. The four independently entered centers use a top-down panel view. The preview compares adjacent distances in entry order and checks mounting conflicts. A checked insert section replaces the full selected mount set. Blank coordinates, missing depths and through-depth values are rejected. Version two promotes to three for the explicit blind operations. A later reference-only change retains existing mounts.

The spinner bore and either control’s underside rectangle are separate measurements. The bore and height remain unknown until supplied. A custom footprint includes measured offsets and projected height. Independent installation checks still need the revision, instrument, actual fastener engagement, connector sweep and load observations. Changing a reference alone never fills a missing measurement. The [hardware guide](https://arcade.builders/docs/build/hardware/) shows the coordinate convention and disclosure of custom geometry.

### Discrepancy decisions for related deck parts

Rechecked December 26, 2026 for [#250](https://github.com/zevarix/arcade-builders/issues/250). The [hardware source register](../handbook/src/content/docs/reference/sources.md) identifies the conflicting claims. These decisions keep the three comparisons out of automatic cut and clearance defaults until a matching drawing or sample is available.

| Evidence pair | Decision | Verification needed |
| --- | --- | --- |
| Baolian short travel, [English](https://www.bao-lian.com/en/products/button-series/strengthened-locking-short-push-button/) and [Chinese](https://www.bao-lian.com/zh-cn/products/button-series/strengthened-locking-short-push-button/) listings and [January 19, 2019 specification, revision 1.1, PDF p. 2](https://www.bao-lian.com/wp-content/uploads/2016/05/30%E5%8A%A0%E5%BC%BA%E5%9E%8B%E5%8D%A1%E5%BC%8F%E6%8C%89%E9%92%AE-%E7%9F%AD%E8%A1%8C%E7%A8%8B-%E8%A7%84%E6%A0%BC%E4%B9%A6.pdf#page=2) | Defer 10123036. Both languages offer black and gold/black and audible and silent options. Both link the same six-color table ending at white 10123035. The assembly component 2012305X on PDF p. 5 supplies no ordering cross-reference. | Match the printed code, finish, switch option and revision to the delivered unit and a revised ordering table. Measure the opening, clip engagement on the local stack and clearance to the wired terminals. |
| [SparkFun COM-09182](https://www.sparkfun.com/arcade-joystick-short-handle.html) and [Zippyy short actuator, ID 6048, page 1](https://cdn.sparkfun.com/datasheets/Components/Switches/ZippyyStick.pdf) | Defer the revision match and installed depth. The listed 97 × 65 mm base is close to the drawing’s 97.01 × 64.89 mm. Overall heights differ by 2.14 mm. SparkFun describes four-way input while the manual covers two, four and eight ways. Four-way operation alone cannot identify this assembly. | Identify the ball, shaft, plate and direction setting. Measure crown to plate top and crown to lowest point at rest on the same unit. Then measure below the installed plate seat through full travel, including connections. |
| [Paradise black-rim green 12 V LED button](https://paradisearcadeshop.com/products/paradise-led-button-black-and-green), description, features and dimensions | Defer both opening and switch contents for PA-LED-K/G-12V. A 1⅛ inch opening equals 28.575 mm, within 24–30 mm but 0.575 mm above 24–28 mm. The description says switches are sold separately while the included parts list names a microswitch. | Confirm the packing list and switch code. Check the body, flange, nut and washer on a matching coupon. The 32 mm plunger span cannot establish bearing area. Measure from the flange seat to both connected terminal sets. |

### Workshop follow-up · December 27, 2026

The [sample worksheet](../handbook/src/content/docs/reference/sources.md#compare-a-sample) keeps observations separate from the catalog. Retain exact identifiers and endpoints with each reading.

- The [Japanese Baolian listing](https://www.bao-lian.com/ja/products/button-series/strengthened-locking-short-push-button/) also names 10123036. It is another page from the same maker. Do not assign the white 10123035 drawing to the listing or infer a connected depth from its 24.2 mm callout.
- [Elmwood’s COM-09182 listing](https://elmwoodelectronics.ca/products/9182) repeats 101 and 60 mm. This supplies no independent drawing of both endpoints. Even though the upper figures differ by only 0.08 mm, the total heights differ by 2.14 mm. No inferred underside allowance is justified.
- The [yellow sibling listing](https://paradisearcadeshop.com/products/paradise-led-button-with-black-plunger-translucent-yellow) repeats both opening ranges. Shared supplier copy cannot resolve PA-LED-K/G-12V. Verify the fitted hole and supplied switch independently.
- The [archived Sanwa 2020–21 catalog, PDF page 12](https://rs2006.co.jp/e/sanwaseimitsu/Sanwa2020OCR.pdf#page=12) identifies OBSC-24 with SW-68, a 24 mm round hole option and 3.9 mm maximum panel. The [current shop specification](https://www.sanwa-d.shop/shopdetail/000000000176/) agrees on the switch and thickness but states 30 ± 0.1 mm. Keep the historic evidence separate pending a matched revision.
- [PV4F2B0SS revision D](https://configured-product-images.s3.amazonaws.com/2D/specs/PV4F2B0SS.pdf) changes the seat-to-body and seat-to-terminal dimensions to 27.5 and 35 mm respectively, each ±1 mm. Prefer the part drawing for revision D. Preserve the [PV4 family drawing](https://configured-product-images.s3.amazonaws.com/Datasheets/PV4.pdf#page=2) value of 36.9 ±1 mm for comparison. An overlapping tolerance band cannot identify a specimen.

### Which depth does the drawing support?

- **Baolian 10123030–35.** On PDF p. 4 (printed p. 3), the 3.7 mm cap rise, 3.5 mm rim and 17 mm body add to the 24.2 mm dimension. The terminals extend beyond that endpoint. Even on the six listed parts, the installed depth remains unknown.
- **Zippyy ID 6048.** The side view shares the ball crown between two dimensions. Subtracting 60.08 from 103.14 leaves 43.06 mm from the plate top to the illustrated low point. Subtracting the two SparkFun figures gives 101 − 60 = 41 mm. The listing does not define the lower endpoint of its 60 mm height. The 2.06 mm difference cannot establish a plate thickness or clearance allowance.
- **Paradise PA-LED-K/G-12V.** The 65 mm dimension starts at the plunger top and ends at the microswitch bottom. The listing omits the plunger height above the seat needed to locate the switch relative to the panel. The switch and LED socket also take different connectors. Check both paths with wires attached.

### Check the same part on the same planes

Rechecked the three supplier records above on December 28, 2026. The [private sample worksheet](../handbook/src/content/docs/reference/sources.md#compare-a-sample) uses separate entries for different endpoints. Keep the same sample ID across readings. Record the date, revision, planes, instrument resolution, fitted hardware, local stack, cable exit, bend and movement on the installation record. A fit outcome applies only to the trial assembly.

| Selection | What the worksheet can compare | What still needs evidence |
| --- | --- | --- |
| Baolian short travel | Choose 10123030–10123035 only with a code from PDF p. 2. The p. 4 comparison uses 17 mm from the flange seat. Entering the 24.2 mm cap-to-body value would overstate this by 7.2 mm. | The [10123036 page](https://www.bao-lian.com/en/products/button-series/strengthened-locking-short-push-button/) offers two finishes and both audible and silent switches. PDF p. 5 lists switch 20100055 and housing 2012305X. Neither identifies a 10123036 assembly. Its separate worksheet leaves the depth unassigned pending a matching parts list and drawing. |
| Zippyy short handle | Use two readings with the same grip at rest. Compare only with the endpoints in the [ID 6048 side view](https://cdn.sparkfun.com/datasheets/Components/Switches/ZippyyStick.pdf#page=1). A 60 mm crown-to-plate reading differs by 0.08 mm. | Match the ball and plate to COM-09182 independently. Photograph the plate face and lowest protrusion with a scale, then record travel and connections. Neither listed height supplies an installed keep-out. |
| Paradise PA-LED-K/G-12V | The opening check retains both ranges. A separate plunger-to-switch comparison uses the [65 mm maximum](https://paradisearcadeshop.com/products/paradise-led-button-black-and-green) as a one-sided limit. A 64 mm observation would be below that maximum, with no published minimum. | Identify the supplied switch. Record the 0.187 inch switch connections and 0.250 inch LED socket connections separately, including their mated projections and bends. Test retention with the actual washer and nut. A short assembly cannot resolve the conflicting hole limits. |

### Other open installation decisions

The [part-by-part checks](../handbook/src/content/docs/reference/sources.md#check-a-part-against-its-drawing) defer the Crown CWB203C hole until the suffix and drawing agree, Qanba KT ranges until the package revision is confirmed, Happ Competition length until the delivered revision is measured and GoldLeaf connected depth until the terminals and cable are fitted. Keep the [four IST Alpha switch configurations](../handbook/src/content/docs/reference/hardware-profiles.md#ist-alpha-multi-mount-levers) separate when comparing replacements.

**Hori case versions.** The historical [SDTEKKEN PS2 Real Arcade Pro record](https://sdtekken.com/tech-area/arcade-sticks/hori-real-arcade-pro-ps2/) reports LS-32-01 compatibility for version A and a different mount on B. [Mark Julio’s HRAP3 review](https://sdtekken.com/tech-area/arcade-sticks/ps3-hrap3/hori-real-arcade-pro-3-review/) identifies a Sanwa lever and compares the buttons to Sanwa snap-ins. This review concerns a PS3 case. Defer any replacement recommendation until the case revision, bracket, slot centers, shaft height and connector access have been checked together.

- **[OSM Slim](../handbook/src/content/docs/build/modular.md#osm-slim)** — the nominal 21 mm body less its 5 mm base leaves 16 mm. This does not determine the distance between post seats. Defer the 12 versus 16 mm post order and bolt count until both face stacks, occupied positions and thread engagement are checked on one revision.
- **[Controller boards](../handbook/src/content/docs/build/board-mounting.md)** — the non-passthrough Mini 7.0E PCB, drill data and placement file agree on the bare geometry. Defer the 7.3E index label. Check the Mini passthrough 7.5E file against its 7.0E PT board text, and Basic 5.4E against 5.3E labels. For boards without a matching assembly model, measure each populated variant above and below the board, including leads and connector overhang.
- **[Mini passthrough H1](../handbook/src/content/docs/build/board-mounting.md#check-the-header-height)** — the STEP tip is 9.10 mm above the PCB underside. The specified XFCN header seated flush on 1.60 mm stock gives 10.20 mm nominal. Defer any change to the STEP reference. Verify the installed header, seating, trimmed leads and harness clearance.
- **[Cabinet references](../handbook/src/content/docs/cabinet/references.md)** — defer the Asteroids opening until the door variant and cutout are independently checked. Verify Lunar Lander separately. For Centipede cabaret, confirm the identity of the Tempest-named files against the panels and supports.

File private measurements and exclusions with the [matching trial plan](https://arcade.builders/docs/build/assembly-plans/). Only publish authorized evidence. None of these source checks establishes physical fit.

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
