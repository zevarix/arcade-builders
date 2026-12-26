# DXF interchange — digital qualification

Owning issue: [#126](https://github.com/zevarix/arcade-builders/issues/126).

## Scope and activation gate

The CAD DXF workflow uses the qualified internal geometry/export implementation and a separate lazy preview and download interface. It derives contours directly from validated design versions 1–11. It does not introduce a CAD kernel, runtime dependency, new design schema, generated machine program, cutter compensation or cabinet modeling. The site assembler includes the lazy modules only with the qualified preview/download integration. The CAD ZIP is deliberately separate from the existing project archive and includes exact immutable design and operation schedule JSON. Existing SVG, PDF, ZIP and editable JSON contracts remain unchanged.

The activation gate requires qualification of exact generated files in at least two practical CAD/CAM consumers (FreeCAD and LibreCAD are the chosen independent applications). Verify native dimensions, units, Y-axis conversion, closed contours, arc preservation, operation separation and independent import. Review a user-visible preview, export warnings and the exact file/operation schedule. An ezdxf parse or a CadQuery geometry-kernel check alone is not completion of that gate. LibreCAD provides a separate 2D consumer and independent reader. Its command-line print adapter checks imported contour sizes and positions but does not replace interactive CAD/CAM review. CadQuery uses ezdxf for parsing and OpenCascade for constructing faces; those checks are complementary, not two independent DXF parsers.

## Geometry contract

- ASCII DXF R2000 (AC1015); header INSUNITS = 1 (inch) or 4 (mm), explicit insertion origin and measurement system.
- Canonical inches are authoritative. Millimeter output multiplies by 25.4. DXF front-left origin, X right, Y toward rear; top-view XY with positive Z normal. Studio Y is converted as panel depth minus studio Y. No underside flip, inferred machining reference plane or depth encoded as entity Z.
- True CIRCLE entities for circular openings and round panels/pockets; closed LWPOLYLINE with zero width and analytic bulges for rectangular/rounded profiles and round-ended slots. Quarter-circle bulge tan(pi/8), semicircle bulge 1. No chord tessellation, SVG stroke interpretation or duplicate closing point.
- The through file has only finished outer panel boundary, known primary openings and measured through mounting features. All blind operations are excluded from it. Each distinct blind depth gets a separate file, not merely a different layer. No hardware, artwork, legends, text, registration marks or center crosses appear in these contours.
- The JSON operation schedule maps each filename and entity handle to the exact source operation, converted geometry, units, blind depth measured from the original underside, remaining thickness arithmetic and omitted unknown primary openings. Labels remain JSON metadata, not DXF text. Never import all files into one cutting operation.
- Actual through geometry is checked for containment in the rounded panel and touching/overlapping contours using canonical circles and swept-disc slots. Existing measured recess, mounting and pocket conflicts block generation conservatively. Visible and measured hardware projection conflicts and optional planning clearance warnings are separate advisories. Missing hardware dimensions are not inferred.
- Decimal serialization uses up to 12 decimal places in output units; degeneracies near 1e-7 inch and ambiguous depth serialization fail closed. These are numerical guards, not fabrication tolerances. Confirm actual bores, material, workholding, cutter radius, structural strength and installed hardware independently.

## Reproducible digital qualification

Run from a clean checkout on the repository's pinned Node version:

```sh
npm ci
npm run build:editor
node --test dxf.test.mts
node scripts/dxf-qualification-fixtures.mts /path/to/new/dxf-fixtures
```

The generator refuses an existing output directory. It uses five public synthetic design cases: asymmetric measured mounting/recess/pocket geometry with an unknown bore, a circular panel, two stadium orientations and a rectangular panel. Both units are generated. There are 14 DXF files, each matched to its original canonical JSON and schedule.

For independent validation, use an isolated Python environment (not browser/runtime dependencies):

```sh
python3 -m venv /path/to/dxf-venv
/path/to/dxf-venv/bin/python -m pip install ezdxf==1.4.4 cadquery==2.8.0 pymupdf==1.26.7
/path/to/dxf-venv/bin/python scripts/qualify-dxf.py /path/to/dxf-fixtures --cadquery
```

Without `--cadquery`, the script runs the independent parser/analytic geometry checks only. With it, the script also imports actual files into the CAD kernel and checks face validity, area, and closed wires. CadQuery 2.8 imports faces per layer, so the test checks each imported contour independently (bounds, area, exact curved edges and closed wire) and then explicitly subtracts the imported through-opening faces from the panel in the CAD kernel. Layer separation never implies automatic machining or a particular consumer Boolean operation. It derives expected bounds, radii and areas from the original design, not the writer's operation schedule. Install LibreCAD 2.2.0.2 from the Ubuntu 24.04 distribution or an isolated equivalent. Add `--librecad /path/to/librecad` to the qualification command to import each generated DXF into the actual application and check its vector print output at a known quarter scale, including contour counts, relative bounds and nonblank cropped renders. Its print adapter has a source-unit-dependent paper-size issue: inch files yielded a larger PDF page than equivalent millimeter files, and the requested large sheet was not honored in the initial experiment. The geometry passed; the paper behavior is not qualified. The 0.12-point vector comparison tolerance is a renderer quantization allowance, not a fabrication tolerance. The focused CAD qualification workflow runs on a standard public Ubuntu 24.04 CI runner with read-only repository permissions. Top-level test-library versions are pinned; the optional Python environment is not part of the application's npm lockfile.

The separate FreeCAD job downloads the pinned upstream FreeCAD 26.3 Linux AppImage on a disposable runner, verifies its published SHA-256, extracts it, and runs the native importer under an isolated virtual display. The macro `scripts/qualify-freecad.FCMacro` uses FreeCAD's C++ DXF importer rather than ezdxf or the legacy Python importer. It verifies automatic INSUNITS scaling to millimeters, source layers, analytic line/circle geometry, closed wires, face area and explicit through-panel subtraction. Both inch and millimeter files must import to the same physical dimensions. The job requires an explicit 14-file success record; a GUI exit alone is not a pass. This test does not perform machining or qualify the physical panel.

Record exact commit, importer versions and actual observed results on #126. The hosted CAD qualification at writer commit 18940f1fdf1e5daa5647b014387c0662317050ec (run 49334867325) passed all 14 fixtures in ezdxf, LibreCAD, CadQuery and FreeCAD. FreeCAD uses analytic optimalBoundingBox without display triangulation and retains layer preservation. Public integration still requires the browser and deployment gates on its exact candidate. Additional consumer-specific and physical fabrication qualification remain separate.

## Measurement review

The fixture generator writes inspection.json alongside each test schedule. The independent ezdxf check compares every expected file, handle, layer, metric label and target against reader geometry. It uses analytic bounds and arc centers, including oblique slot ends, in both units. The depth check uses the separately verified schedule. No inspection file is added to the production CAD ZIP.

The studio records user-entered readings against the exact serialized DXF files and schedule. The digest includes the unit. Results are dimension comparisons only. They cannot verify an unseen import, structural fit, a machining setup or an actual cut. Solid interchange and physical qualification remain separate.

## Reference material

- [Autodesk DXF lightweight polyline group codes](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-748FC305-F3F2-4F74-825A-61F04D757A50.htm): closed flag, vertices and bulges.
- [Autodesk DXF header variables](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-A85E8E67-27CD-4C59-BE61-4DC9FADBE74A.htm): explicit insertion units and origin.
- [CadQuery DXF importer](https://cadquery.readthedocs.io/en/latest/importexport.html#importing-dxf): independent CAD face construction after DXF parsing.
- [Workshop preparation](../handbook/src/content/docs/build/cnc-and-laser-preparation.md): intended geometry versus CAM process, actual stock and sample inspection.
