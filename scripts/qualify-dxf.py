#!/usr/bin/env python3
"""Independent DXF/CAD qualification of generated public synthetic fixtures.

This intentionally uses an external DXF reader and, optionally, an OpenCascade
geometry consumer. Neither is an Arcade Builders browser dependency.
"""
import argparse
import json
import math
import os
import shutil
import subprocess
import tempfile
from pathlib import Path



def near(actual, expected, label):
    assert math.isclose(actual, expected, rel_tol=1e-10, abs_tol=1e-7), (
        label, actual, expected
    )


def rounded_expected(x, y, w, h, r):
    return {
        "bounds": (x-w/2, y-h/2, x+w/2, y+h/2),
        "area": w*h-(4-math.pi)*r*r,
        "kind": "CIRCLE" if w == h == 2*r else "LWPOLYLINE",
        "radius": r,
        "arcs": 0 if r == 0 or w == h == 2*r else 4,
        "segments": 1 if w == h == 2*r else 4 if r == 0 else 6 if w == 2*r or h == 2*r else 8,
    }


def circle_expected(x, y, r):
    return rounded_expected(x, y, 2*r, 2*r, r)


def mount_expected(mount, part, height):
    x = part["x"]+mount["offsetX"]
    y = height-part["y"]-mount["offsetY"]
    r = mount["diameter"]/2
    if "slot" not in mount:
        return circle_expected(x, y, r)
    slot = mount["slot"]
    length = slot["length"]-2*r
    angle = math.radians(slot["angle"])
    dx = abs(length*math.cos(angle)/2)
    dy = abs(length*math.sin(angle)/2)
    return {
        "bounds": (x-dx-r,y-dy-r,x+dx+r,y+dy+r),
        "area": length*2*r+math.pi*r*r,
        "kind": "LWPOLYLINE",
        "radius": r,
        "arcs": 2,
        "segments": 4,
    }


def expected_files(design):
    """Derive physical expectations independently from canonical JSON, not DXF schedule."""
    panel = design["panel"]
    w,h,r = panel["width"],panel["depth"],panel["radius"]
    through = [({"kind":"panel"},"PANEL_OUTLINE",rounded_expected(w/2,h/2,w,h,r))]
    blind = {}

    def add(depth, source, layer, geometry):
        blind.setdefault(depth, []).append((source,layer,geometry))

    for part in design["parts"]:
        if part["hole"] is not None:
            through.append((
                {"kind":"opening","partId":part["id"]},"PRIMARY_OPENINGS",
                circle_expected(part["x"],h-part["y"],part["hole"]/2),
            ))
        if "recess" in part:
            recess = part["recess"]
            off = recess.get("offset",{"x":0,"y":0})
            add(recess["depth"],{"kind":"recess","partId":part["id"]},"BLIND_RECESSES",
                circle_expected(part["x"]+off["x"],h-part["y"]-off["y"],recess["diameter"]/2))
    for part in design["parts"]:
        for index,mount in enumerate(part.get("mounts",[])):
            source = {"kind":"mount","partId":part["id"],"index":index}
            g = mount_expected(mount,part,h)
            if mount["kind"] == "through":
                through.append((source,"THROUGH_MOUNTS",g))
            else:
                add(mount["depth"],source,"BLIND_MOUNTS",g)
    for pocket in design.get("pockets",[]):
        add(pocket["depth"],{"kind":"pocket","pocketId":pocket["id"]},"BLIND_POCKETS",
            rounded_expected(pocket["x"],h-pocket["y"],pocket["width"],pocket["height"],pocket["radius"]))
    return [(None,through),*sorted(blind.items())]


def polyline_geometry(entity):
    """Compute true contour area and bounds from reader-produced analytic arcs."""
    assert entity.closed, "Open contour"
    vertices = list(entity.get_points("xyb"))
    points = [(float(x),float(y)) for x,y,_ in vertices]
    assert len(points) == len(set(points)), "Duplicate vertices"
    area = 0.0
    for i,(x,y,b) in enumerate(vertices):
        x2,y2,_ = vertices[(i+1)%len(vertices)]
        area += (x*y2-x2*y)/2
        if b:
            theta = 4*math.atan(b)
            radius = math.hypot(x2-x,y2-y)*(1+b*b)/(4*abs(b))
            area += radius*radius*(theta-math.sin(theta))/2
    radii = []
    for edge in entity.virtual_entities():
        assert edge.dxftype() in ("LINE","ARC")
        if edge.dxftype() == "ARC":
            radii.append(edge.dxf.radius)
            cx,cy,_ = edge.dxf.center
            start,end = edge.dxf.start_angle,edge.dxf.end_angle
            for a in (start,end,0,90,180,270):
                if (a-start)%360 <= (end-start)%360+1e-8:
                    points.append((cx+edge.dxf.radius*math.cos(math.radians(a)),
                                   cy+edge.dxf.radius*math.sin(math.radians(a))))
    bounds = (min(p[0] for p in points),min(p[1] for p in points),
              max(p[0] for p in points),max(p[1] for p in points))
    assert area > 0, "Contour must be counterclockwise in CAD XY"
    return bounds,area,radii


def check_measurements(entity, bounds, radii, depth, metrics):
    """Verify the studio's prompts against ezdxf entities in the exported unit."""
    left, bottom, right, top = bounds
    if len(radii) == 2:
        caps = [e.dxf.center for e in entity.virtual_entities() if e.dxftype() == "ARC"]
        readings = [("End A center X", caps[0].x), ("End A center Y", caps[0].y),
                    ("End B center X", caps[1].x), ("End B center Y", caps[1].y),
                    ("Slot width", 2 * radii[0])]
    else:
        readings = [("Center X", (left + right) / 2), ("Center Y", (bottom + top) / 2)]
        if entity.dxftype() == "CIRCLE":
            readings.append(("Diameter", 2 * entity.dxf.radius))
        else:
            readings.extend([("Width", right - left), ("Depth in plane", top - bottom)])
            if radii:
                readings.append(("Corner radius", radii[0]))
    if depth is not None:
        readings.append(("Scheduled blind depth", depth))
    assert len(metrics) == len(readings)
    for (label, observed), prompt in zip(readings, metrics):
        assert prompt["label"] == label
        near(observed, prompt["target"], label)


def check_entity(entity, expected, factor):
    assert entity.dxftype() == expected["kind"]
    if entity.dxftype() == "CIRCLE":
        x,y,z = entity.dxf.center
        near(z,0,"Circle plane")
        r = entity.dxf.radius
        bounds,area,radii = (x-r,y-r,x+r,y+r),math.pi*r*r,[r]
    else:
        near(entity.dxf.elevation,0,"Polyline plane")
        near(entity.dxf.const_width,0,"Polyline width")
        bounds,area,radii = polyline_geometry(entity)
        assert len(radii) == expected["arcs"]
    for actual,target in zip(bounds,expected["bounds"]):
        near(actual,target*factor,"Analytic contour bound")
    near(area,expected["area"]*factor**2,"Analytic contour area")
    for r in radii:
        near(r,expected["radius"]*factor,"Analytic arc radius")
    return bounds, radii


def check_kernel(path, expected, factor, through):
    import cadquery as cq

    # CadQuery constructs faces independently per DXF layer. A panel
    # boundary and an opening on different layers are therefore separate
    # filled faces, not a single face with automatically subtracted holes.
    # Verify each native contour, then explicitly compose the through panel.
    def check_faces(faces, geometries):
        assert len(faces) == len(geometries), (path, len(faces), len(geometries))
        remaining = list(faces)
        matched = []
        for geometry in geometries:
            expected_bounds = tuple(v*factor for v in geometry["bounds"])
            matches = []
            for face in remaining:
                box = face.BoundingBox()
                bounds = (box.xmin, box.ymin, box.xmax, box.ymax)
                if all(math.isclose(v, target, rel_tol=1e-10, abs_tol=1e-6)
                       for v, target in zip(bounds, expected_bounds)):
                    matches.append(face)
            assert len(matches) == 1, (path, "CAD contour bounds", expected_bounds, len(matches))
            face = matches[0]
            remaining.remove(face)
            assert isinstance(face, cq.Face) and face.isValid(), path
            near(face.Area(), geometry["area"]*factor**2, "CAD contour area")
            wires = face.Wires()
            assert len(wires) == 1 and wires[0].IsClosed(), path
            edges = face.Edges()
            assert len(edges) == geometry["segments"], (path, "CAD contour edges")
            assert all(edge.geomType() in ("LINE", "CIRCLE") for edge in edges), path
            curved = [edge for edge in edges if edge.geomType() == "CIRCLE"]
            assert len(curved) == (1 if geometry["kind"] == "CIRCLE" else geometry["arcs"]), path
            for edge in curved:
                near(edge.radius(), geometry["radius"]*factor, "CAD curve radius")
            matched.append(face)
        assert not remaining, path
        return matched

    imported = cq.importers.importDXF(str(path), tol=1e-6)
    check_faces(imported.vals(), [geometry for _, _, geometry in expected])
    layers = list(dict.fromkeys(layer for _, layer, _ in expected))
    by_layer = {}
    for layer in layers:
        geometry = [g for _, name, g in expected if name == layer]
        faces = cq.importers.importDXF(str(path), tol=1e-6, include=[layer]).vals()
        by_layer[layer] = check_faces(faces, geometry)
    if through:
        panel, = by_layer.pop("PANEL_OUTLINE")
        holes = [face for faces in by_layer.values() for face in faces]
        composed = panel.cut(*holes) if holes else panel
        result_faces = composed.Faces()
        assert composed.isValid() and len(result_faces) == 1, path
        target = (expected[0][2]["area"]-sum(g["area"] for _,_,g in expected[1:]))*factor**2
        near(composed.Area(), target, "CAD composed through panel area")
        wires = result_faces[0].Wires()
        assert len(wires) == len(expected) and all(w.IsClosed() for w in wires), path


def check_librecad(executable, path, expected):
    # Exercise the real independent LibreCAD reader and vector print adapter.
    # Use a known quarter scale to fit the synthetic panels on the default
    # sheet. Paper dimensions differ by source units in LibreCAD 2.2.0.2;
    # these are contour measurements, not printer/page qualification.
    import pymupdf

    with tempfile.TemporaryDirectory(prefix="arcade-librecad-") as temp:
        drawing = Path(temp)/"fixture.dxf"
        shutil.copyfile(path, drawing)
        result = subprocess.run(
            [executable,"dxf2pdf","-c","-s","0.25","-m","-r","1200",str(drawing)],
            env={**os.environ,"QT_QPA_PLATFORM":"offscreen"},
            capture_output=True,text=True,timeout=40,
        )
        pdf=drawing.with_suffix(".pdf")
        assert result.returncode == 0 and pdf.is_file(), (path,result.returncode,result.stderr)
        with pymupdf.open(pdf) as doc:
            assert len(doc)==1, path
            page=doc[0]
            paths=page.get_drawings()
            assert len(paths)==sum(g["segments"] for _,_,g in expected), (path,len(paths))
            actual=[]
            cursor=0
            for _,_,geometry in expected:
                bounds=pymupdf.Rect(paths[cursor]["rect"])
                for row in paths[cursor+1:cursor+geometry["segments"]]:
                    # Rect union excludes zero-height/width segments in some
                    # APIs; use componentwise extrema for open line segments.
                    r=row["rect"]
                    bounds=pymupdf.Rect(min(bounds.x0,r.x0),min(bounds.y0,r.y0),
                                        max(bounds.x1,r.x1),max(bounds.y1,r.y1))
                actual.append(bounds)
                cursor+=geometry["segments"]
            min_x=min(r.x0 for r in actual)
            min_y=min(r.y0 for r in actual)
            max_x=max(r.x1 for r in actual)
            max_y=max(r.y1 for r in actual)
            expected_min_x=min(g["bounds"][0] for _,_,g in expected)
            expected_max_y=max(g["bounds"][3] for _,_,g in expected)
            # 72 PDF points per inch at one-quarter scale. LibreCAD's Qt
            # print adapter quantizes strokes at its selected DPI, so the
            # output check permits 0.12 pt, not a manufacturing tolerance.
            for r,(_,_,g) in zip(actual,expected):
                x0,y0,x1,y1=g["bounds"]
                expected_box=((x0-expected_min_x)*18,
                              (expected_max_y-y1)*18,
                              (x1-expected_min_x)*18,
                              (expected_max_y-y0)*18)
                actual_box=(r.x0-min_x,r.y0-min_y,r.x1-min_x,r.y1-min_y)
                assert all(abs(a-b)<=0.12 for a,b in zip(actual_box,expected_box)), (
                    path,actual_box,expected_box
                )
            crop=pymupdf.Rect(min_x-2,min_y-2,max_x+2,max_y+2)
            assert page.rect.contains(crop), (path,page.rect,crop)
            pixmap=page.get_pixmap(matrix=pymupdf.Matrix(4,4),clip=crop,colorspace=pymupdf.csGRAY)
            assert min(pixmap.samples)<230 and max(pixmap.samples)>200, "Blank CAD rendering"

def check_sections(folder, expected, schedule, design, factor, keep_step):
    """Rebuild the test panel in millimeters, read STEP back and slice the solid."""
    import cadquery as cq

    height = design["panel"]["thickness"] * 25.4
    scale = 25.4 / factor
    stock = None
    cutters = []
    for (depth, _), record in zip(expected, schedule["files"]):
        path = str(folder / record["name"])
        faces = cq.importers.importDXF(path, tol=1e-6).vals()
        for face in faces:
            wire = face.outerWire()
            if scale != 1:
                wire = wire.scale(scale)
            prism = cq.Solid.extrudeLinear(wire, [], (0, 0, height if depth is None else depth * 25.4))
            # Import order is not a contract. Only the panel spans the full stock.
            is_panel = depth is None and math.isclose(
                prism.BoundingBox().xlen, design["panel"]["width"] * 25.4, abs_tol=1e-6)
            if is_panel:
                assert stock is None
                stock = prism
            else:
                cutters.append(prism)
    assert stock is not None
    for cutter in cutters:
        stock = stock.cut(cutter)
    assert stock.isValid() and len(stock.Solids()) == 1, folder
    with tempfile.TemporaryDirectory() as tmp:
        path = str(Path(tmp) / "qualification.step")
        cq.exporters.export(stock, path)
        part = cq.importers.importStep(path).val()
        if keep_step:
            with (folder/"qualification.step").open("xb") as target:
                target.write(Path(path).read_bytes())
    assert part.isValid() and len(part.Solids()) == 1, folder
    assert math.isclose(stock.Volume(), part.Volume(), rel_tol=1e-8)
    for key, actual in zip(("width", "depth", "thickness"), (
            part.BoundingBox().xlen, part.BoundingBox().ylen, part.BoundingBox().zlen)):
        assert math.isclose(actual, design["panel"][key]*25.4, abs_tol=1e-5), (key, actual)
    sections = json.loads((folder/"sections.json").read_text())
    for axis in ("x", "y"):
        rows = [row for row in sections if row["axis"] == axis]
        assert len(rows) == (7 if folder.parent.name == "asymmetric" else 2)
        length = design["panel"]["width" if axis == "x" else "depth"] * 25.4
        for row in rows:
            offset = row["offset"] * scale

            def rectangle(start, end, bottom, top):
                corners = [(start, bottom), (end, bottom), (end, top), (start, top)]
                vertices = [(x, offset, z) if axis == "x" else (offset, x, z) for x, z in corners]
                return cq.Face.makeFromWires(cq.Wire.makePolygon(vertices, close=True))

            section = part.intersect(rectangle(-1, length+1, -1, height+1))
            assert section.Faces(), (folder, axis, offset)
            covered = 0
            for band in row["bands"]:
                if band["remaining"] == 0:
                    continue
                region = rectangle(band["start"]*scale, band["end"]*scale,
                                   height-band["remaining"]*scale, height)
                area = region.intersect(section).Area()
                assert math.isclose(area, region.Area(), abs_tol=1e-5), (folder, row, area, region.Area())
                covered += area
            assert math.isclose(covered, section.Area(), abs_tol=1e-5), (folder, row, covered, section.Area())
    print(f"STEP check {folder.parent.name}/{folder.name}: {len(sections)} panel sections matched.")
    return part.Volume()


def main():
    import ezdxf

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root",type=Path)
    parser.add_argument("--cadquery",action="store_true")
    parser.add_argument("--librecad",help="Path to the LibreCAD executable (optional independent reader/print smoke check)")
    parser.add_argument("--step-fixtures", action="store_true",
                        help="Keep one test solid per public fixture for FreeCAD verification")
    args = parser.parse_args()
    if args.step_fixtures and not args.cadquery:
        parser.error("--step-fixtures requires --cadquery")
    cases = sorted(p for p in args.root.iterdir() if p.is_dir())
    assert len(cases) == 5, "Missing fixture cases"
    checked = 0
    for case in cases:
        design = json.loads((case/"design.json").read_text())
        expected = expected_files(design)
        volumes = []
        for unit in ("in","mm"):
            folder = case/unit
            factor = 25.4 if unit=="mm" else 1
            schedule = json.loads((folder/"operations.json").read_text())
            rows = json.loads((folder/"inspection.json").read_text())
            assert len(rows) == sum(len(f["operations"]) for f in schedule["files"])
            prompts = iter(rows)
            assert schedule["units"] == unit
            assert len(schedule["files"]) == len(expected)
            assert schedule["omittedOpenings"] == [
                {"partId":p["id"],"label":p["label"]} for p in design["parts"] if p["hole"] is None
            ]
            assert set(p.name for p in folder.glob("*.dxf")) == set(f["name"] for f in schedule["files"])
            for index,((depth,expected_ops),record) in enumerate(zip(expected,schedule["files"])):
                path=folder/record["name"]
                if depth is None:
                    assert record["name"] == f"through-{unit}.dxf"
                    assert record["depthFromUnderside"] is None and record["remainingThickness"] is None
                else:
                    assert record["name"] == f"blind-{index:02d}-{unit}.dxf"
                    near(record["depthFromUnderside"],depth*factor,"Blind depth")
                    near(record["remainingThickness"],(design["panel"]["thickness"]-depth)*factor,"Remaining thickness")
                doc=ezdxf.readfile(path)
                audit=doc.audit()
                assert not audit.errors and not audit.fixes, (path,audit.errors,audit.fixes)
                assert doc.dxfversion == "AC1015"
                assert doc.units == (4 if unit=="mm" else 1)
                entities=list(doc.modelspace())
                assert len(entities)==len(expected_ops)==len(record["operations"])
                for entity,(source,layer,geometry),op in zip(entities,expected_ops,record["operations"]):
                    assert op["source"]==source and op["handle"]==entity.dxf.handle
                    assert op["layer"]==layer==entity.dxf.layer
                    bounds, radii = check_entity(entity,geometry,factor)
                    row = next(prompts)
                    assert row["file"] == path.name and row["handle"] == entity.dxf.handle
                    assert row["layer"] == layer and row["label"] == op["label"]
                    check_measurements(entity, bounds, radii, record["depthFromUnderside"], row["metrics"])
                if args.cadquery:
                    check_kernel(path,expected_ops,factor,depth is None)
                if args.librecad:
                    check_librecad(args.librecad,path,expected_ops)
                checked+=1
                print(f"PASS {path.relative_to(args.root)}: {len(entities)} contours; no audit repairs"
                      + ("; valid closed CAD faces" if args.cadquery else "")
                      + ("; LibreCAD import/contour bounds passed" if args.librecad else ""))
            if args.cadquery:
                volumes.append(check_sections(folder, expected, schedule, design, factor, args.step_fixtures))
        if args.cadquery:
            assert math.isclose(*volumes, rel_tol=1e-8), (case, volumes)
    assert checked==14
    print(f"Qualified {checked} DXF files with ezdxf {ezdxf.__version__}.")
    if args.cadquery:
        import cadquery as cq
        print(f"CadQuery {cq.__version__}: valid closed faces and expected areas in all files.")
    if args.librecad:
        print("LibreCAD independent imports, relative geometry and nonblank cropped renders passed.")
    print("Digital interchange evidence only; no physical fit or machine-operation qualification.")


if __name__=="__main__":
    main()
