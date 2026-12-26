# Project scope

Arcade Builders is an independent open-source, browser-based arcade hardware design tool.

## Current scope

The [controller studio](https://arcade.builders/) opens directly in the responsive editor. A new draft starts with an editable 18 × 12 inch fight stick. The measured SVG panel, controls, groups and artwork drive the JSON, SVG, PNG, PDF, project archive and CAD DXF exports. The interface uses Zevarix Themes independently of physical colors.

The enclosure planner captures a frozen controller snapshot with its own case and placement measurements. Panel layers are built into the planner. One save action keeps the measured case and its recovery history separate from the controller. Older enclosures open in the same editor. Portable enclosure JSON includes full, parallel material layers and control contact measurements. The planner reports local mounting thickness separately from the full panel total. The same planner compares measured hardware and required clearances, projects their conservative bounds alongside the reference slab and checks paired rigid faces separately from pads. The rotatable 3D view uses the same measured hinge or straight removal path as the clearance checks. Builders can inspect a potential mid-travel conflict and check release space, tool access and cable measurements. Enclosure JSON keeps the source measurements and assignments. The [approved enclosure and docking design](ENCLOSURE-DOCKING-DESIGN.md) defines the relationship between the controller, assembly and cabinet. See [#66](https://github.com/zevarix/arcade-builders/issues/66).

The dock planner places frozen enclosure revisions on a measured receiver. Each slot has its own position, uncertainty, rigid contacts, release and service space and straight removal path. Inspect seated spacing and removal with neighboring sticks in place. Fixed decks use cabinet support directly. The [dock guide](../handbook/src/content/docs/cabinet/modular-controls.md) covers measurement and prototype checks.

Both planners generate a [printable inspection plan](../handbook/src/content/docs/build/assembly-plans.md) and matching JSON from one normalized revision. Projections, bounded checks and a blank prototype record support inspection. Real fit and stability still need separate evidence.

The [3D studio view](../handbook/src/content/docs/studio/workspace.md#inspect-in-3d) opens by default. Click or tap a control to select it and use 2D to return to the previous drawing. It uses the same orthographic projection and service transforms as the planner. Only an exact controller snapshot match can add the saved assembly. The camera and temporary preview position stay outside the design history and file formats. See [#222](https://github.com/zevarix/arcade-builders/issues/222).

The [cabinet editor](../handbook/src/content/docs/cabinet/planning.md) shares the studio. Choose an upright, bartop, seated and standing layout, four-player widescreen, hideaway, portable case or rotating screen. Start blank or change the worked example. The shell records the side profile, stock and sloping control ledge in inches. Counter height, loaded supports and shell height stay separate. The [player guide](../handbook/src/content/docs/cabinet/players.md) explains shared decks, station positions and controls, approach, reach and sightlines.

**Surfaces** adds visual faces, finishes and embedded artwork. **Use current controller** seats a snapshot at the ledge. **Mount** places a measured fixed deck or dock, combining source slope and ledge pitch and checking service and removal paths. **Equipment** locates the display housing, bezel, marquee and device volumes. [Display motion](../handbook/src/content/docs/cabinet/motion.md) compares lifted, hinged, folding case and rotating screens through their travel. **Review** covers ventilation, access, support and transport. Missing measurements and potential conflicts remain visible.

[Wiring](../handbook/src/content/docs/studio/wiring.md) uses the same saved project, including standalone and removable controls. Manual encoders and the Pico R3 example keep terminal labels, actions and GPIOs separate. A board change leaves affected leads for manual repair. Review the [configurator study](CONFIGURATOR-STUDY.md) for measured keyboard and touch follow-ups.

[Parts and edge trim](../handbook/src/content/docs/cabinet/accessories.md) add hardware, lighting, openings, PC components and audio. [Budget](../handbook/src/content/docs/studio/budget.md) includes the shared deck, controls and display mechanism. **Combined** counts mounted or pinned controllers and avoids adding an unrelated open panel to a players-only cabinet.

[Cabinet plans](../handbook/src/content/docs/cabinet/plans.md) pair scaled reference views and finished spans with source revisions, checks, a blank physical inspection record and the matching editable JSON. Cabinet files use versions 1–7. The form, player stations and moving display use v7. Earlier documents retain their version until newer data requires a change. Cabinet revisions stay separate from the active controller. Keep project archives for original artwork.

## Remaining work

1. Extend manufacturer profiles and verify actual mounting and print results.
2. [Inspect real prototypes](https://github.com/zevarix/arcade-builders/issues/224) for standalone, fixed-deck and dock arrangements and retain dated measurements before making physical claims.
3. Record separate physical trials for the [cabinet designs](CABINET-DESIGN.md), including loaded support, control reach, display travel, cooling and transport. Evaluate pedestal, cocktail, wall and candy variants separately.

GitHub issues own implementation and acceptance. GitHub Pages is the public static deployment target. Browser-local autosave and JSON exports keep the workflow account-free. A published site is not a claim of hardware qualification.

## Public identity and funding

Arcade Builders is the product name. GitHub Pages serves [arcade.builders](https://arcade.builders/). Before changing origins, export controller JSON or a project archive with images, plus any separate enclosure JSON.

The core editor and exports remain free and account-free. The owner intends to recover about $40 per year for domain renewal through unobtrusive, transparent, project-relevant support or sponsorship. Ads must never obscure the canvas, gate editing or downloads, or appear inside exported plans. No advertising service or tracking is enabled by this decision; provider selection, hosting compatibility and privacy review belong to issue #4.

## Public handbook

The Starlight handbook is independently built under handbook/ and served under /docs/ beside the existing editor. Separate software usage from physical building guidance. Prefer current manufacturer documentation and verified measurements to historical or subjective advice. Attribute sources and retain a research register. Keep physical instructions provisional until qualified. The site is static and does not accept untrusted markup at runtime.

## Discoverability and funding boundary

The site assembler produces a canonical sitemap, robots.txt, llms.txt, controller schemas for versions 1–11 and an editable example gallery. Starlight supplies indexable HTML. Search and agent discovery are not claims of rankings. The controller editor and handbook currently share browser origin storage. Optional sponsorships use static text after eligible building guides only. AdSense ownership verification may use an actual owner-supplied publisher ID; remote advertising scripts remain prohibited on the shared origin until privacy isolation and provider requirements are reviewed. See docs/MONETIZATION.md and issue #4.

## Application language and architecture

See [Extending the studio](STUDIO-COMPONENTS.md) for shared controls, workspace responsibilities and inspector checks.

The owner selected TypeScript for all practical first-party code in Arcade Builders, including the editor, tests, build tools and handbook configuration. Use a modular, framework-independent typed geometry core shared by the browser editor, exports, design examples and future cabinet features. TypeScript compiles to ES modules; keep GitHub Pages, local saves and the existing HTML/SVG presentation. The handbook remains Astro Starlight. Prefer measured performance evidence before introducing WebAssembly or a native engine. See docs/TYPESCRIPT.md for the staged migration and compatibility contract.

## Hardware evidence boundary

The manufacturer-documented hardware catalog lives in hardware/catalog.mts, with a deterministic generated handbook reference and public hardware-catalog.json. Manufacturer measurements retain their original millimeter units and exact reference planes; unknown values remain null. Catalog version 2 accommodates official product specifications, nullable measurements and maximum-only panel limits; design version 1 is unaffected. The separately versioned control-deck-catalog.json publishes trackball and spinner evidence without changing the version-two button/lever catalog. Button and control-deck references can be applied explicitly; lever references remain documentation-only. No catalog is a qualified fit model. The editor and saved designs remain independent of catalog revisions. The generic trackball/spinner placement phase introduces a separate editable design v2 with independent nullable circular openings; existing v1 files and autosave keys remain compatible. Advanced autosaves are stored separately. Selected control-deck configurations retain their own reference IDs and measured geometry. Version-two designs optionally store user-measured rectangular underside envelopes, with signed offsets, nullable height, projected conflict checks and separate non-cut exports. User-entered concentric circular blind recesses are optional version-two geometry, distinct from through-openings. Local remaining material and projected recess conflicts are checked without qualifying retention or strength. Version-three designs support explicit circular through and underside blind fastener holes, independent of primary openings and recesses. Round-ended through and blind slots extend the strict v3 mount records with explicit length and orientation. Version four adds independently measured rounded panel pockets, optionally attached to one group; shared local material thickness is calculated only for fully contained known openings with no projected conflicts. Explicit connection previews can replace compatible measured recesses with one enclosing rounded pocket; version five adds component-relative circular recess offsets. Version six adds measured oriented rectangular mounting plates as non-cut hardware geometry. Rotated rectangular pockets, narrow bridges, plate-to-fastener association and three-dimensional clearance remain separate work. See issue #16 for physical qualification and future component integration.

## Procedural panel artwork

Version seven adds an optional bounded repeat pattern made of colored bands in canonical inches and an optional independent artwork background color. The saved parameters, not preset names or image files, are authoritative. Artwork is independent of measured panel/part geometry and omitted from drilling and clearance drawings. It is included in appearance exports and a separate PDF preview; the actual-size artwork-only SVG is a decorative print resource, not a cut file. Version eight adds bounded ordered text and shape decals, rendered from original vector glyphs independent of system fonts. The layer order is panel base, bands, decals, controls. Version nine adds bounded native Unicode emoji decals with an explicit device-appearance notice and a lazy Unicode 17.0 selection catalog. No emoji fonts or images are bundled; SVG is font-dependent, PNG/PDF record the exporting device. Version ten adds one local image layer with content-addressed normalized PNG bytes in IndexedDB, reference-only JSON/share, explicit missing/relink behavior and bounded complete project ZIP export/import. Layer order is panel, bands, image, decals, controls. Broader texture presets, free crop/bleed and multi-project asset lifecycle remain separate.

## Console starter presets

The shared console preset generator defines the original Xbox Series X|S, PlayStation 5 and Switch 2 arcade stations used by the published examples and the lazy studio preset dialog. One/two-player starters offer independent eight-action geometry, legends, colors and artwork. Existing eight-action groups can receive optional legends/colors and measured arrangements without replacing their identities, hardware or other artwork. These are editable digital planning conventions only. The same lazy preset dialog offers original one/two-player leverless stations with separate directional and six/eight-action groups and two auxiliary controls. The shared layout engine includes source-attributed Noir-style direct-slant geometry. No commercial panel reproduction, firmware mapping or physical fit qualification is implied.

## Planning clearance allowances

Version eleven adds optional design-local surface and measured underside gap/edge checks, with explicit null (disabled) and zero (contact/overlap check). The measured circle/rectangle/rotated-plate projections and rounded outline remain authoritative. These checks are advisory only and never alter geometry, infer missing hardware envelopes, or qualify physical fit.

## Workspace navigation

The editor initializes the viewport on every visit. It provides fit-relative zoom, bounded pan, measured rulers and panel center guides. It is transient presentation state, independent of canonical inches, history, group membership and portable designs. Alignment and distribution are separate measured edits.

## Measured transforms

The lazy transform workflow supports quarter-turn rotation, geometric mirrors, center alignment and equal center distribution. Complete named groups and their owned pockets are rigid units for translation. Relative measured features and orientations transform without scaling or schema changes. Partial groups, ambiguous pocket association, unsupported arbitrary angles and remaining modeled conflicts are not silently accepted. Logical mappings and artwork stay independent.

## Actual-size print plans

The lazy actual-size PDF workflow uses physical sheet presets, user margins, overlapping tiles and a calibration square. Through geometry is vector output at 72 points per inch; decorative artwork uses a separate bounded raster PDF. Larger print-shop sizes are source-attributed and never imply an affiliated service or qualified print/cut workflow. The existing scaled PDF and portable archive remain independent.

## Workshop preparation

The handbook now documents material/stack measurement, CNC and laser preparation, CAM compensation ownership, distinct through/blind/non-cut handoff, and test-cut coupon inspection. The actual-size print workflow is a paper reference. Existing SVGs remain review drawings, not qualified cut-only files; DXF and CAD interchange remain owned by issue #126. Machine-specific parameters, toolpath generation and physical qualification are outside this documentation scope.

## Local project library

An additive lazy IndexedDB snapshot store provides named projects, immutable named revisions, measured thumbnails, explicit copies, revision exports and bounded recovery of outgoing working drafts. Each project can also own one mutable controller draft in a separate IndexedDB row. The tab remembers its project ID. Writes compare the previous draft ID inside a read/write transaction and reject stale saves or deletion races. A missing project on reload restores the regular controller with a warning. The regular versioned localStorage draft and content-addressed image store retain their existing formats. Revision opening requires committed recovery and working-draft readback; generation checks refuse stale library writes. Counts and serialized sizes are bounded, with no automatic pruning or asset deletion. The snapshot limit covers revisions and recovery, with separately bounded working copies. Historical slot recovery requires explicit selection. Session undo and browser-local storage cannot replace portable backups.

## CAD interchange qualification

An internal DXF R2000 candidate derives closed finished contours directly from validated design geometry and explicit units, separates each blind depth from through cuts, and preserves an operation schedule. The lazy studio preview/download integration uses the qualified geometry to offer a dedicated CAD ZIP, without altering the existing project archive. See [DXF qualification](DXF-QUALIFICATION.md) and #126 for the independent CAD/CAM acceptance gate. No CAD kernel is added to the application.
