---
title: "CNC and laser preparation"
description: "Prepare measured arcade panel geometry, material samples and a safe fabrication handoff."
sidebar:
  order: 8
---

A CNC router or laser cutter can help reproduce a controller panel, but a drawing is only the start of the job. Decide which process, material and workshop will make the part before finalizing the mounting dimensions. If you are not trained on the particular machine, arrange the cut through a qualified workshop or fabrication service.

:::caution[Planning, not machine operation]
Arcade Builders does not generate machine-ready toolpaths, cutter compensation, feeds, speeds or G-code. A successful digital preview or paper fit test does not qualify a cutting process, material strength or installed hardware. The operator must approve the material, setup and machine program.
:::

## Measure the stock and mounting stack

A board's advertised thickness is a purchase description, not a measured depth setting. For example, APA distinguishes plywood performance categories from decimal thickness designations in its [plywood reference](https://www.apawood.org/engineered-wood-products/plywood-osb/plywood/). Measure the actual sheet you intend to use, even when its label is precise.

Record the supplier, product/grade, sheet lot if known, actual thickness at several locations, flatness, and which face will be visible. Include the artwork, clear cover, finish and other layers that the hardware must clamp. A sample with the same layer stack is more useful than a test hole in unrelated scrap. See [panel and mounting clearances](../panel-and-mounting/) for the effective thickness and retained material calculations.

**Illustrative arithmetic:** a sheet sold as 3/4 in (19.05 mm) measures 18 mm at a proposed recess location. If a proposed blind recess is 5 mm deep from its underside, the nominal remaining material calculated from that measurement is 13 mm, not 14.05 mm. This is a dimensional example, not a recommended recess or a strength calculation. Verify the local minimum actual thickness, material and loads with the workshop.

## Choose the process for the material

There is no single material or bit that works for every arcade build. Use the exact product's technical documentation and safety data sheet (SDS), the machine's instructions and the shop's approved-material list.

| Stock | What to evaluate before fabrication |
| --- | --- |
| Plywood | Veneer breakout, internal voids, grain and glue layers; inspect both faces and a representative cut edge. |
| MDF | Uniform routed profiles can be useful, but fine dust, edge finish, fastener retention and moisture exposure need attention. |
| Solid wood | Grain direction, movement, tear-out, warping and joint design. |
| Acrylic (PMMA) | Chipping, heat buildup, cracking and stress around fasteners; use tooling approved for the particular plastic. |
| Polycarbonate | Different material from acrylic; do not substitute a clear sheet based on appearance or assume it is laser-compatible. |

For plywood or MDF, choose a process compatible with the particular panel construction and adhesives. HSE's [MDF guidance](https://www.hse.gov.uk/woodworking/faqs.htm) describes how board binders and constituents differ; [OSHA's wood dust guidance](https://www.osha.gov/etools/woodworking/production/wood-dust) explains the importance of capturing dust close to its source. ACRYLITE's [routing](https://www.acrylite.co/resources/fabrication-manuals/routing-premium-acrylite-acrylic-sheet) and [drilling](https://www.acrylite.co/resources/fabrication-manuals/drilling-acrylite-acrylic-sheet) manuals distinguish acrylic-specific cutter geometry and chip removal from ordinary metal drilling. Use the instructions for the actual sheet and cutter rather than copying example parameters from another machine.

## Keep finished geometry separate from cutter compensation

The studio records intended physical dimensions in inches, not the centerline of a spinning cutter or laser beam. Preserve those measurements in the editable JSON. Kerf is the width of material removed by a cut; a router's effective cut width also depends on the cutter and setup.

The CAM (computer-aided manufacturing) operator determines which side of the intended boundary is waste, and accounts for the cutter radius or measured kerf. An external panel profile and an internal button opening require opposite sides of their respective boundaries. Do not enlarge the design by a global scale factor, subtract a guessed kerf from every hole, or compensate in both the drawing and CAM.

As a geometry-only illustration, a 30 mm circular finished opening and an ideal 6 mm diameter cutter correspond to a 12 mm radius for a compensated finishing centerline inside that opening: 15 minus 3. That is not an instruction to machine the hole in one pass. The actual tool, approach, stock removal, fit allowance and safe cutting sequence still belong to the shop.

See Autodesk Fusion's [cutter radius compensation reference](https://help.autodesk.com/cloudhelp/ENU/Fusion-CAM/files/GUID89C78618-20FD-4A82-BFB4-BC66AFE417DD.htm) for the distinction between software and controller compensation. LightBurn's [kerf compensation guide](https://docs.lightburnsoftware.com/latest/Guides/Test-KerfOffset/) explains why an edge offset is not the same as scaling a drawing. Compensation conventions vary by software. Confirm who owns each allowance, inspect the CAM preview and validate the finished dimension on a sample.

## Prepare a fabrication handoff

Use [Saving and exporting](../../studio/saving-and-exporting/) to retain an editable revision and share reference drawings with the workshop.

| Resource | Intended role |
| --- | --- |
| JSON | Canonical measured panel, openings, mounts, depths and group geometry. |
| Hole-center SVG | Provisional review drawing with through-opening contours, center marks and a drawn panel border. |
| Underside clearance SVG | Measured hardware projections, planned blind operations and advisories; not a cut file. |
| PDF build plan | Scaled overview and numeric schedule; use the depth and reference notes. |
| Actual-size PDF | Paper fit and positioning test, with calibration and registration marks. |
| Artwork-only SVG/PDF | Decorative surface, not machining geometry. |

Even the drilling SVG includes non-cut center marks and a border represented by a stroked inset rectangle. A CAM importer may interpret stroke paths, fills or duplicate curves differently. Do not select every SVG path and machine it. Reconstruct and review the finished contours from the authoritative JSON dimensions. Use the separate [CAD DXF package](../../studio/saving-and-exporting/#cad-dxf-export) when a CAD consumer needs explicit finished contours without review annotations. Verify its units, through/blind file separation and operation schedule; it is not a qualified CAD-to-CAM pipeline.

Before the shop accepts the job:

- Identify the datum and units. Studio X increases right from the rear-left corner and Y increases toward the player. Confirm orientation, scale and any axis conversion with an asymmetric reference measurement.
- Identify which face is the top and which is the underside. Separate through cuts from blind holes, slots and recesses; specify blind depth from its actual reference face.
- Keep hardware plate outlines, clearance envelopes, labels, center marks, registration marks and artwork out of the cutting operations. Do not infer a bore for a control with an unknown opening.
- Agree on measured stock, intended finished dimensions, fit allowances, cutter/kerf compensation responsibility, tolerance, fixture clearance and acceptance checks. Retain a copy of the approved revision and the shop's reviewed drawing.

## See the material left around a hole

Open **Export → CAD DXF → View cross section**. Pick a contour to pass through its center or type a line position. Read left to right at a Y distance from the **front**, or front to rear at an X distance from the **left**. On a panel 12 inches deep, an opening 4 inches from the rear is at Y = 8 inches. Select another contour to center the line again.

![Through opening and underside recess in plan and section. The recess leaves 0.50 inches of material beside the hole.](../../../assets/diagrams/panel-cut-section.svg)

For example, a recess 0.25 inches deep in 0.75 inch stock leaves **0.50 inches** beside the opening. The hole itself passes through. If two underside cuts overlap, the deeper cut sets the remaining thickness. Each starts at the same underside. A tangent that only touches a contour leaves the section unchanged.

Read the intervals below the diagram for exact positions in the chosen units. The view exaggerates thickness. It shows only this line through the scheduled contours. An unknown bore is omitted, and a thin spot may lie elsewhere. Measure the actual stack and check the full schedule.

**Save section HTML** keeps a private printable copy of that view. Once the view has loaded the copy works offline. The section is separate from the editable design and CAD ZIP.

## Compare your CAD import

Open **Export → CAD DXF → Check measurements** and match the units you used to export. In the CAD program, measure a contour from the imported file. Choose the same filename and handle in the studio. Handles can repeat across different files. If the importer renumbers entities, use the layer and position to identify the right contour.

![A hole three inches from the left and four from the rear is eight inches from the front datum.](../../../assets/diagrams/inspection-datum.svg)

Use an asymmetric opening to catch an upside-down import. On a panel **18 in wide** and **12 in deep**, the studio point **(3, 4)** is 3 in from the left and 4 in from the rear. In the DXF, X increases to the right and Y increases toward the rear from the front-left origin. Expect **(3, 8)** in inches or **(76.2, 203.2)** in millimeters. A Y measurement of **101.6 mm** instead of 203.2 mm suggests a reversed axis or a different datum.

Enter your own absolute tolerance. Use up to 12 decimal places for readings and tolerance, matching the precision of the DXF writer. A blank observation is unchecked. The signed difference is the observed value minus the target. For a slot, measure the centers of its two end arcs and the full width. For blind contours, compare the intended depth in the operation schedule with your CAM settings. A flat DXF alone cannot specify how far to cut.

**Save inspection JSON** preserves editable readings for the same export. **Printable report** downloads a separate HTML document for offline use. The inspection compares numbers you enter and does not read a CAD file or control a machine. It leaves the DXF ZIP unchanged. Load the tools before going offline. Check the downloaded file before leaving the dialog.

## CNC router preparation

A router removes material with a rotating cutter. Its reachable inside radius and cutting depth depend on the selected tool. A sharp inside corner in a drawing may be impossible with that cutter. Review the needed corner relief or other design change with the operator rather than silently rounding a mounting shape.

Select tooling by the intended operation, exact material, machine, shank/collet compatibility and rated limits. Consider appropriate drills or hole cutters for openings, suitable profile cutters for panel edges, and tooling appropriate for flat-bottomed recesses or plastic chip evacuation. Upcut, downcut and compression geometries have different effects on chips, face quality and stock lift. Let a trained operator select the actual bit and process.

Review the stock support, clamps, vacuum holding or fixture plan, spoilboard, and retention of small offcuts and the finished panel throughout cutting. As the panel separates, its holding conditions may change. No fixture, tab arrangement or vacuum setting is universally safe. ShopBot's [workholding overview](https://shopbottools.com/products/holddown/) illustrates why part size and holding method matter.

Require a trained operator to verify origin, tool and work offsets, approved toolpaths and simulated clearances before cutting. The operator must resolve conflicts between tooling, the workpiece, machine travel and fixtures. Keep guards and dust extraction functional; follow the shop's emergency procedures and never leave the running machine unattended. Harvard GSD FabLab's [CNC router safety procedure](https://fablab.gsd.harvard.edu/health-and-safety/standard-operating-procedure-sop/cnc-router/) and [ShopBot's machine documentation](https://shopbottools.com/support-resources/documentation/desktop/) are examples of setup-specific requirements, not general machine instructions.

## Laser material approval

Laser cutting is not a universal replacement for routing. The laser type, power, material composition, sheet thickness, ventilation and fire controls determine whether a material can be processed. Thin, approved acrylic artwork covers may be a candidate; do not assume a laser can safely cut the wood panel, mill a measured blind recess, or process every clear plastic.

:::danger[Do not laser unknown stock or prohibited materials]
Do not cut PVC or vinyl, PTFE, unidentified plastics, or other prohibited materials. Coatings, adhesive films, laminates, fire-retardants and composite binders can make a familiar-looking sheet unsuitable. Obtain the exact material identity and shop approval; an SDS by itself does not establish safe laser processing. Do not use a trial burn to identify an unknown material.
:::

See Trotec's [unsuitable materials guidance](https://www.troteclaser.com/en-nz/resources/faqs/unsuitable-materials-laser-processing) and [MIT EHS laser cutter safety](https://ehs.mit.edu/workplace-safety-program/laser-cutter-safety/). Use trained operators, intact enclosures and interlocks, approved extraction and filtration, and the shop's fire-response plan. Never defeat safety interlocks or leave a laser operating unattended. Approved acrylic can still ignite. No power/speed table in this handbook qualifies a laser setup.

## Make a test-cut coupon

A coupon is a small representative sample for measuring the result before committing the final panel. Use the same identified material, thickness, tooling/process and intended finish stack. Ask the operator for a safely held sample that represents the actual job: a button opening, mounting hole or slot, an applicable recess, and a known straight reference span. Include the features that are hardest to fit, not just the largest easy opening.

| Check | Record |
| --- | --- |
| Geometry | Intended and measured opening diameter, slot size, center spacing and outer dimensions on both axes. |
| Material | Measured stock thickness, recess depth, remaining thickness and cut-edge quality. |
| Hardware fit | Actual button/clip/nut or mounting plate fits, retains correctly and can be serviced. |
| Clearances | Actual full control motion, connectors and wire access; no assumed three-dimensional fit. |
| Process evidence | Material/lot, reviewed drawing revision, shop-approved process and measurement results. |

Reject cracking, severe breakout, unstable retention, incorrect depth or scale, and any unresolved interference. Adjust the design or the shop's compensated process deliberately and test another coupon. A paper mockup checks layout and scale, not the strength of the finished part. If a change affects the stack, stock, tools or mounting process, do not assume the previous sample still qualifies it.

After a successful representative sample and operator review, retain the accepted design and inspection record. Dry-fit all the actual hardware before finishing or assembling. Continue with [materials, finish and artwork](../materials-and-finishing/) and [testing and maintenance](../testing/).

See the [workshop research register](../../reference/sources/#workshop-preparation-references) for the evidence boundary and source links.
