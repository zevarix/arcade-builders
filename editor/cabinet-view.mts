import { aboveBody, installationDetails, inspectionKey } from './cabinet-detail.mjs';
import { shellSpans } from './shell-spans.mjs';
import { outlineSolids, type OutlineSolids } from './outline-solids.mjs';
import { drawOutlineSolid, fromAbove } from './outline-solid-view.mjs';
import { equipmentView, type EquipmentView } from './equipment-view.mjs';
import { accessoryPicker, accessoryView, type AccessoryView } from './accessory-view.mjs';
import { formView, type WorkspaceView } from './form-view.mjs';
import { drawTrim } from './trim-view.mjs';
import { reviewGeometry, assembledLabels } from './review-geometry.mjs';
import { reviewView, type ReviewView } from './review-view.mjs';
import { sideEdges, paintSurfaces, facePicker, visualController } from './surface-view.mjs';
import type { Face } from './surface-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { el, readout, factor, units } from './dom.mjs';
import { viewSwitcher } from './desktop-dom.mjs';
import { modelCamera } from './model-camera.mjs';
import { inspectShell, spansAt, stationNames } from './cabinet-model.mjs';
import type { Shell, Station } from './cabinet-model.mjs';

import { structuralMembers } from './structure-geometry.mjs';
import { spansStock, mountView, prism, type Preview } from './mount-view.mjs';
interface Point {
  x: number;
  y: number;
}
type View = 'Side' | 'Front' | 'Plan' | '3d';
const path = (ps: Point[]) => ps.map((p) => p.x + ',' + p.y).join(' ');
const value = (n: number) => readout(n * factor()) + ' ' + units();
const slope = (n: number) => Number(n.toFixed(2)) + '°';
function line(a: Point, b: Point, cls: string) {
  return el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: cls });
}
function label(p: Point, text: string, cls = 'dimension') {
  return el(
    'text',
    { ...p, class: cls, 'text-anchor': 'middle', 'dominant-baseline': 'central' },
    text,
  );
}

export function cabinetView(
  container: HTMLElement,
  bar: HTMLElement,
  cameraBar: HTMLElement,
  onStation: (i: number) => void,
  onMove: (i: number, p: Station, commit: boolean) => void,
  onFace: (key: Face) => void,
  settings: EquipmentView,
  inspect: (owner: string, role: string, name: string) => void,
  toggleInside: () => void,
  review: ReviewView,
  parts: AccessoryView,
  workspace: WorkspaceView,
) {
  const drawing = el('svg', { role: 'img', id: 'cab-drawing' });
  const orbit = el('svg', { role: 'img', id: 'cab-stage', tabindex: 0 });
  container.append(drawing, orbit);
  facePicker(orbit, onFace, inspect);
  accessoryPicker(orbit, parts);
  accessoryPicker(drawing, parts);
  let doc: Cabinet | undefined, controller: ReturnType<typeof visualController>;
  let outline: OutlineSolids | undefined;
  let geometry: ReturnType<typeof reviewGeometry> | undefined;
  let supports: ReturnType<typeof structuralMembers> | undefined;
  let view: View = '3d',
    shell: Shell | undefined,
    selected = 2,
    probe: number | null = null;
  let drag: { index: number; id: number; from: Point; scale: number; station: Station } | undefined;
  let preview: Preview | null = null,
    installed: ReturnType<typeof mountView> | undefined;
  let displayScale = 1;
  const syncViews = viewSwitcher(
    bar,
    'Cabinet view',
    [
      ['Side', 'Side'],
      ['Front', 'Front'],
      ['Plan', 'Plan'],
    ],
    (target) => {
      view = target;
      redraw();
    },
  );
  let frame = 0;
  const camera = modelCamera(orbit, cameraBar, redraw, 'cab-camera-');
  const cutaway = document.createElement('button');
  cutaway.id = 'cab-cutaway';
  cutaway.type = 'button';
  cutaway.textContent = 'Cutaway';
  cutaway.title = 'Temporarily open the shell to inspect supports and equipment';
  cutaway.setAttribute('aria-controls', orbit.id);
  cutaway.onclick = toggleInside;
  cameraBar.append(cutaway);
  const key = document.createElement('div');
  key.id = 'cab-overlay-key';
  key.hidden = true;
  container.after(key);
  // The camera toolbar and inspection key can resize the viewport during a redraw.
  const resize = new ResizeObserver(() => {
    if (!frame) frame = requestAnimationFrame(redraw);
  });
  resize.observe(container);
  function redraw() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!shell) return;
    const three = view === '3d';
    const cut = three && settings.inside;
    const inspect = cut || parts.active();
    const detail = doc?.installation?.kind;
    key.hidden = !inspect;
    syncViews(view);
    // The camera toolbar takes space from the viewport only in 3D.
    cameraBar.hidden = !three;
    cutaway.setAttribute('aria-pressed', String(settings.inside));
    orbit.toggleAttribute('data-cutaway', settings.inside);
    const w = container.clientWidth,
      h = container.clientHeight,
      small = w < 500 || h < 360;
    if (!w || !h) return;
    const { profile, anchors, depth, width, height, pitch } = inspectShell(shell);
    drawing.style.display = three ? 'none' : 'block';
    orbit.style.display = three ? 'block' : 'none';
    const svg = three ? orbit : drawing;
    (three ? drawing : orbit).replaceChildren();
    svg.setAttribute('viewBox', [three ? -camera.x : 0, three ? -camera.y : 0, w, h].join(' '));
    const f = document.createDocumentFragment();
    if (!depth || !height || pitch === null || (!width && view !== 'Side')) {
      const note = !profile.length ? 'Complete the side profile' : 'Enter the outside width';
      svg.setAttribute('aria-label', note);
      f.append(
        label({ x: w / 2, y: h / 2 - 12 }, note),
        label({ x: w / 2, y: h / 2 + 14 }, 'Unknown dimensions stay blank.', 'caption'),
      );
      svg.replaceChildren(f);
      return;
    }
    if (three)
      orbit.setAttribute(
        'aria-label',
        `3D cabinet · rotation ${Math.round(camera.yaw)}°, tilt ${Math.round(camera.pitch)}°, zoom ${Math.round(camera.zoom * 100)}%`,
      );
    const physicalWidth = width ?? 0;
    const a = three ? (camera.yaw * Math.PI) / 180 : view === 'Side' ? -Math.PI / 2 : 0;
    const b = three ? (camera.pitch * Math.PI) / 180 : view === 'Plan' ? Math.PI / 2 : 0;
    function project(x: number, p: Station) {
      const horizontal = x * Math.cos(a) - p.y * Math.sin(a);
      const d = x * Math.sin(a) + p.y * Math.cos(a);
      return {
        x: horizontal,
        y: d * Math.sin(b) - p.z * Math.cos(b),
        z: d * Math.cos(b) + p.z * Math.sin(b),
      };
    }
    const body = [0, physicalWidth].flatMap((x) => profile.map((p) => project(x, p)));
    const sheetProfile = outline?.side ?? profile;
    if (outline?.side)
      for (const p of outline.side) body.push(project(0, p), project(physicalWidth, p));
    const lid = outline?.top,
      skirt = outline?.box;
    for (const solid of [lid, skirt])
      if (solid)
        for (const points of [solid.top, solid.bottom])
          for (const p of points) body.push(project(p.x, p));
    const bare = controller?.(shell, pitch);
    const controllers = (installed ?? bare)?.box.map((p) => project(p.x, p)) ?? [];
    const focus = preview?.focus && controllers.length;
    const rear = Math.cos(a) < -1e-7;
    // A rear wall, side sheet or underside can hide the controls. Paint the
    // station with its ledge before these faces, leaving projecting wings visible.
    const sheltered =
      three &&
      !inspect &&
      (Math.cos(a) < 1e-7 || b < -1e-7) &&
      !(b > 1e-7 && aboveBody(doc, height));
    const layout =
      doc && (doc.form || doc.players || doc.motion)
        ? formView(doc, workspace, settings.hidden.has('display'), rear, inspect)
        : null;
    const equipment = equipmentView(
      doc,
      layout?.moving ? { ...settings, hidden: new Set([...settings.hidden, 'display']) } : settings,
    );
    const rev = reviewView(doc, geometry, review);
    const bounds = geometry?.extents;
    const measured =
      bounds && !three
        ? [project(bounds.min.x, bounds.min), project(bounds.max.x, bounds.max)]
        : body;
    const accessories = accessoryView(doc, parts, !three, cut);
    // Camera moves only change the projection. Reuse the panel conflict checks.
    const sideArt = view === 'Side' && doc?.surfaces?.faces.left.art;
    const showSupports = !focus && (settings.inside || (!three && !sideArt));
    if (doc && showSupports && !supports)
      supports = structuralMembers(doc).filter((member) => member.points.length);
    const members = showSupports && supports ? supports : [];
    const world = focus
      ? controllers
      : [
          ...body,
          ...(!three ? measured : []),
          ...controllers,
          ...members.flatMap((member) => member.points.map((p) => project(p.x, p))),
          ...(layout?.box.map((p) => project(p.x, p)) ?? []),
          ...(equipment?.box.map((p) => project(p.x, p)) ?? []),
          ...(rev?.box.map((p) => project(p.x, p)) ?? []),
          ...(accessories?.box.map((p) => project(p.x, p)) ?? []),
        ];
    const xs = world.map((p) => p.x),
      ys = world.map((p) => p.y);
    const minX = Math.min(...xs),
      minY = Math.min(...ys),
      dx = Math.max(...xs) - minX,
      dy = Math.max(...ys) - minY;
    const padX = three ? 16 : small ? 39 : 94,
      padY = three ? 14 : small ? 23 : 58;
    const scale =
      Math.min(
        Math.max(w - 2 * padX, 24) / Math.max(dx, 0.001),
        Math.max(h - 2 * padY, 24) / Math.max(dy, 0.001),
      ) * (three ? camera.zoom : 1);
    displayScale = scale;
    const x0 = (w - scale * dx) / 2,
      y0 = (h - scale * dy) / 2;
    function pos(x: number, p: Station) {
      const r = project(x, p);
      return { x: x0 + scale * (r.x - minX), y: y0 + scale * (r.y - minY) };
    }
    const screenPoint = (p: Point3) => ({ ...pos(p.x, p), z: project(p.x, p).z * scale });
    function drawSupports() {
      const rows = members.map(({ code, label, kind, points, issues }) => {
        const row = prism(points.map(screenPoint), code + ' · ' + label, kind, code);
        row.group.setAttribute('data-structural-member', code);
        row.group.setAttribute('pointer-events', 'none');
        if (issues.length) row.group.setAttribute('data-check-support', 'true');
        return row;
      });
      for (const row of rows.sort((a, b) => a.depth - b.depth)) f.append(row.group);
    }
    if (layout) f.append(layout.behind(screenPoint));
    // A shared player panel can span well beyond its support ledge. Map
    // finishes to its own plane so they match the full-size artwork mask.
    const finish = doc?.surfaces?.faces.deck;
    const decorated = !!(
      doc?.players &&
      !doc.mount &&
      !lid &&
      finish &&
      (finish.art !== null || finish.texture !== 'plain')
    );
    const surfaces = paintSurfaces(
      shell,
      profile,
      doc?.surfaces,
      screenPoint,
      layout?.moving && equipment ? { ...equipment, display: true } : equipment,
      settings.inside,
      sheetProfile,
      !!lid || decorated,
      !!doc?.mount || doc?.players?.mode === 'removable',
    );
    // A spanning slab sits above both ledge edges. Test the view direction
    // against the pitched support plane before drawing the nearer sheet.
    const slopeAngle = (pitch * Math.PI) / 180;
    const custom = !!(lid ?? skirt) || decorated;
    const over =
      !sheltered &&
      (custom
        ? view !== 'Side'
        : (bare?.crosses ??
            (preview && spansStock(preview.fit, physicalWidth, shell.left, shell.right))) &&
          view !== 'Side' &&
          Math.cos(a) >= 0 &&
          Math.sin(b) * Math.cos(slopeAngle) + Math.cos(a) * Math.cos(b) * Math.sin(slopeAngle) >=
            -1e-8);
    function mounted(afterSides = false) {
      if (!!over !== afterSides) return;
      // The surround is a separate solid. A case, receiver, or station
      // remains at its measured position irrespective of perimeter changes.
      const solid = lid ?? skirt;
      const above = solid && fromAbove(solid, screenPoint);
      function controls() {
        if (bare) f.append(bare.draw(screenPoint, scale));
        if (preview && installed) f.append(installed.draw(preview, screenPoint, scale));
        if ((custom || sheltered) && layout?.stations)
          f.append(
            layout.stations.draw(
              screenPoint,
              scale,
              !!lid && !doc?.mount,
              decorated ? surfaces.stationFace : undefined,
            ),
          );
      }
      function drawLid() {
        if (!lid) return;
        const face = drawOutlineSolid(
          'top',
          lid,
          screenPoint,
          doc?.surfaces?.faces.deck.color,
          surfaces.deckFace(lid),
        );
        if (doc?.players && !doc.mount) face.setAttribute('data-station-deck', doc.players.mode);
        f.append(face);
      }
      if (solid && !above) {
        controls();
        drawLid();
      }
      if (skirt)
        f.append(drawOutlineSolid('box', skirt, screenPoint, doc?.surfaces?.faces.front.color));
      if (!solid || above) {
        drawLid();
        controls();
      }
    }
    const screen = measured.map((r) => ({
      x: x0 + scale * (r.x - minX),
      y: y0 + scale * (r.y - minY),
    }));
    const startX = Math.min(...screen.map((p) => p.x)),
      startY = Math.min(...screen.map((p) => p.y)),
      endX = Math.max(...screen.map((p) => p.x)),
      endY = Math.max(...screen.map((p) => p.y));
    const left = profile.map((p) => pos(0, p)),
      right = profile.map((p) => pos(physicalWidth, p));
    const ledgeIndex = 2 + (shell.returns?.length ?? 0);
    const [p, q] = left.slice(ledgeIndex),
      [u, v] = right.slice(ledgeIndex);
    if (!p || !q || !u || !v) return;
    const spans = shellSpans(profile, sheetProfile);
    const ledgeSpan = spans?.[ledgeIndex];
    const [deckRear, deckFront] = ledgeSpan
      ? [ledgeSpan.end, ledgeSpan.start]
      : [profile[ledgeIndex + 1], profile[ledgeIndex]];
    const leftDeck = deckFront && deckRear ? [pos(0, deckFront), pos(0, deckRear)] : [p, q];
    const rightDeck =
      deckFront && deckRear
        ? [pos(physicalWidth, deckFront), pos(physicalWidth, deckRear)]
        : [u, v];
    const [lp, lq] = leftDeck;
    const [ru, rv] = rightDeck;
    const grips = document.createDocumentFragment();
    if (view === 'Side') {
      const side = surfaces.sheet(0, true, 'sheet');
      side.querySelector('polygon')?.setAttribute('id', 'cab-profile');
      f.append(side);
      if (outline?.side)
        f.append(el('polygon', { points: path(left), class: 'guide', 'pointer-events': 'none' }));
      drawSupports();
      if (equipment) f.append(equipment.draw(screenPoint));
      if (probe !== null)
        for (const [rear, front] of spansAt(sheetProfile, probe)) {
          f.append(line(pos(0, { y: rear, z: probe }), pos(0, { y: front, z: probe }), 'section'));
        }
      const ledge = line(q, p, 'ledge');
      ledge.setAttribute('data-ledge', 'side');
      f.append(ledge);
      mounted();
      if (!small && !preview) {
        const cp = { x: (p.x + q.x) / 2, y: Math.min(p.y, q.y) - 30 };
        // The shell datum stops at the base. Keep directions below all floor hardware.
        const captionY = y0 + dy * scale + 24;
        f.append(
          label(cp, slope(pitch), 'callout'),
          label({ x: x0 + 26, y: captionY }, 'Rear', 'caption'),
          label({ x: endX - 24, y: captionY }, 'Player', 'caption'),
        );
      }
      const handles = [...anchors, ...(shell.returns ?? [])];
      for (const [i, gripPoint] of handles.entries()) {
        const point = pos(0, gripPoint);
        if (!i) continue;
        const grip = el('g', { 'data-station': i });
        grip.append(
          el('title', {}, stationNames[i] ?? 'Front point ' + (i - 7)),
          el('circle', { cx: point.x, cy: point.y, r: 13, fill: 'transparent' }),
          el('circle', {
            cx: point.x,
            cy: point.y,
            r: i === selected ? 6 : 4,
            class: i === selected ? 'knob selected' : 'knob',
          }),
        );
        grips.append(grip);
      }
    } else {
      // Extrude each measured sheet inwards. Unknown thickness leaves an outline.
      const sheets = [
        { outer: 0, stock: shell.left, sign: 1 },
        { outer: physicalWidth, stock: shell.right, sign: -1 },
      ];
      const facing = Math.sin(a) * Math.cos(b);
      const ordered = facing >= 0 ? sheets : sheets.reverse();
      for (const [i, side] of ordered.entries()) {
        if (i === 1) {
          if (!outline?.side)
            for (const [j, l] of left.entries()) {
              const r = right[j];
              if (r && j !== ledgeIndex && j !== ledgeIndex + 1) f.append(line(l, r, 'guide'));
            }
          // Keep supports behind the deck and visible exterior faces.
          drawSupports();
          surfaces.panels(
            f,
            () => {
              if (
                !lid &&
                (!doc?.surfaces?.faces.deck.visible ||
                  shell?.left === null ||
                  shell?.right === null)
              ) {
                if (lp && lq && ru && rv)
                  f.append(
                    el('polygon', {
                      points: path([lp, ru, rv, lq]),
                      class: 'datum',
                      'data-ledge': view,
                      'data-cab-face': 'deck',
                    }),
                  );
                if (lp && lq && ru && rv) f.append(line(lp, ru, 'ledge'), line(lq, rv, 'ledge'));
              }
              mounted();
            },
            sheltered,
          );
        }
        const outer = sheetProfile.map((s) => pos(side.outer, s));
        if (three && settings.inside && i === 1) {
          f.append(
            el('polygon', { points: path(outer), class: 'guide', 'pointer-events': 'none' }),
          );
          continue;
        }
        if (side.stock === null) {
          f.append(el('polygon', { points: path(outer), class: 'guide' }));
          continue;
        }
        const innerX = side.outer + side.sign * side.stock;
        const inner = sheetProfile.map((s) => pos(innerX, s));
        const visible = facing * side.sign > 0 ? inner : outer;
        f.append(
          surfaces.sheet(
            visible === inner ? innerX : side.outer,
            side.sign === 1,
            i === 0 ? 'sheet far' : 'sheet',
          ),
        );
        sideEdges(f, sheetProfile, project, outer, inner, a, b, !!outline?.side);
        if (three && !outline?.side)
          f.append(line(visible[ledgeIndex] ?? p, visible[ledgeIndex + 1] ?? q, 'ledge'));
      }
    }
    mounted(true);
    if (doc?.trim) f.append(drawTrim(doc, screenPoint, scale));
    const hardware = accessories?.draw(
      screenPoint,
      three && b > 0 && doc?.surfaces?.faces.base.visible ? f : undefined,
      !rear && (doc?.players || detail === 'driver') ? f : undefined,
      three && !inspect ? f : undefined,
    );
    if (layout) f.append(layout.draw(screenPoint, scale, !custom && !sheltered));
    if (hardware) f.append(hardware);
    if (doc) installationDetails(doc, f, screenPoint, cut, rear, view === 'Front', settings.hidden);
    if (inspect) key.textContent = inspectionKey(doc, f, parts.active());
    if (rev) f.append(rev.draw(screenPoint));
    f.append(grips);
    if (!three && focus) drawing.setAttribute('aria-label', view + ' of mounted controllers');
    if (!three && !focus) {
      const labels =
        geometry && bounds
          ? assembledLabels(geometry.assembled, value)
          : { width: value(physicalWidth), depth: value(depth), height: value(height) };
      const across = view === 'Side' ? labels.depth : labels.width,
        tall = view === 'Plan' ? labels.depth : labels.height;
      // Ticks mark the assembly. Keep the dimension rails beyond every
      // visible clearance, support, loose display and inspection overlay.
      const yy = y0 - (small ? 13 : 28),
        xx = x0 - (small ? 23 : 46);
      // An unplaced support can set a larger minimum than the positioned
      // assembly spans. Keep its ≥ label without inventing endpoints.
      const widthFits =
        !bounds || (geometry?.assembled.minWidth ?? 0) <= bounds.max.x - bounds.min.x;
      const depthFits =
        !bounds || (geometry?.assembled.minDepth ?? 0) <= bounds.max.y - bounds.min.y;
      if (view === 'Side' ? depthFits : widthFits) {
        f.append(line({ x: startX, y: yy }, { x: endX, y: yy }, 'measure'));
        for (const x of [startX, endX])
          f.append(line({ x, y: yy - 4 }, { x, y: yy + 4 }, 'measure'));
      }
      if (view !== 'Plan' || depthFits) {
        f.append(line({ x: xx, y: startY }, { x: xx, y: endY }, 'measure'));
        for (const y of [startY, endY])
          f.append(line({ x: xx - 4, y }, { x: xx + 4, y }, 'measure'));
      }
      const high = label({ x: xx, y: (startY + endY) / 2 }, tall);
      high.setAttribute('transform', 'rotate(-90 ' + xx + ' ' + (startY + endY) / 2 + ')');
      f.append(high, label({ x: (startX + endX) / 2, y: yy }, across));
      drawing.setAttribute(
        'aria-label',
        `${view} of ${bounds ? 'assembled cabinet' : 'shell'}, ${across} by ${tall}, deck pitch ${slope(pitch)}`,
      );
    }
    if (members.length)
      svg.setAttribute(
        'aria-label',
        svg.getAttribute('aria-label') +
          ' · Structural members ' +
          members.map((m) => m.code).join(', '),
      );
    svg.replaceChildren(f);
  }
  drawing.onpointerdown = (e) => {
    if (!shell || drag || e.button !== 0 || !(e.target instanceof Element)) return;
    const index = Number(e.target.closest('[data-station]')?.getAttribute('data-station') ?? -1);
    const station = index >= 8 ? shell.returns?.[index - 8] : inspectShell(shell).anchors[index];
    if (!station) return;
    drawing.setPointerCapture(e.pointerId);
    drag = {
      index,
      id: e.pointerId,
      from: { x: e.clientX, y: e.clientY },
      scale: displayScale,
      station,
    };
    onStation(index);
  };
  function move(e: PointerEvent, commit: boolean) {
    if (drag?.id !== e.pointerId) return;
    const { index, from, station, scale } = drag;
    if (commit) drag = undefined;
    const dx = e.clientX - from.x,
      dy = e.clientY - from.y;
    if (Math.hypot(dx, dy) < 3) {
      if (commit && shell) onStation(index);
      return;
    }
    onMove(index, { y: station.y + dx / scale, z: station.z - dy / scale }, commit);
  }
  drawing.onpointermove = (e) => move(e, false);
  drawing.onpointerup = (e) => move(e, true);
  drawing.onpointercancel = drawing.onlostpointercapture = () => {
    if (!drag) return;
    const { index } = drag;
    drag = undefined;
    onStation(index);
  };
  return (
    next: Shell,
    index: number,
    section: number | null,
    state: Preview | null,
    nextDoc: Cabinet | undefined,
  ) => {
    if (nextDoc !== doc) {
      outline = nextDoc ? outlineSolids(nextDoc) : undefined;
      geometry = nextDoc ? reviewGeometry(nextDoc, state?.fit ?? null) : undefined;
      controller = visualController(nextDoc);
      supports = undefined;
    }
    doc = nextDoc;
    preview = state;
    if (installed?.fit !== state?.fit) installed = state ? mountView(state.fit) : undefined;
    shell = next;
    selected = index;
    probe = section;
    redraw();
    return geometry?.assembled;
  };
}
