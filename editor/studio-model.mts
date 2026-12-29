import { controlPicking, modelOption, type Selection } from './control-picking.mjs';
import type { Design } from '../model.mjs';
import { $, el, loadStyles, shown, units } from './dom.mjs';
import { element } from './desktop-dom.mjs';
import { bindChoice } from './desktop-menu.mjs';
import { drawControlFace } from './canvas.mjs';
import { raisedControls } from './raised-controls.mjs';
import { measuredDraftStore } from './enclosure-measurement-storage.mjs';
import { enclosureDraftStore } from './enclosure-storage.mjs';
import { current, reference } from './enclosure-measurements.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import { deriveEnclosureGeometry } from './enclosure-geometry.mjs';
import { analyzeInstalledGeometry } from './enclosure-installed.mjs';
import type { PairCheck } from './enclosure-installed.mjs';
import { measuredAssembly, scene } from './assembly-scene.mjs';
import type { Assembly } from './assembly-scene.mjs';
import { modelCamera } from './model-camera.mjs';

await loadStyles('./studio-model.css');

async function matchPanel(design: Design): Promise<{ assembly: Assembly | null; note: string }> {
  const saved =
    (await measuredDraftStore.read()).active ?? (await enclosureDraftStore.read()).active;
  if (!saved)
    return { assembly: null, note: 'Panel only · Save an enclosure to include its measurements.' };
  // Compare the complete normalized snapshot, including labels and control identities.
  if (canonicalJson(saved.source.design) !== canonicalJson(design))
    return {
      assembly: null,
      note: 'Panel only · The saved enclosure uses a different controller revision. Review it in Plan enclosure before rebinding.',
    };
  const doc = await current(saved),
    base = reference(doc);
  const assembly = measuredAssembly(base, deriveEnclosureGeometry(base), doc.measurements);
  return { assembly, note: 'Matching enclosure · ' + doc.label };
}

function surfaces(design: Design, assembly: Assembly | null, raised: HTMLInputElement) {
  const top = el('g', { 'data-surface': 'top' });
  // The live appearance layer also contains local artwork when it resolves.
  top.append(el('use', { href: '#panel-finish' }));
  const bottom = el('g', { 'data-surface': 'bottom' });
  const { width, depth } = design.panel;
  const finish = Math.max(0, ...(assembly?.layers.map((l) => -l.topBelow) ?? []));
  const details = raisedControls(design.parts, finish);
  bottom.append(
    el('rect', {
      width,
      height: depth,
      rx: design.panel.radius,
      fill: design.panel.color,
      stroke: design.panel.trim,
      'stroke-width': 0.07,
    }),
  );
  for (const part of design.parts) {
    const transform = 'translate(' + part.x + ' ' + part.y + ')';
    const g = el('g', { 'data-control': part.id, transform });
    g.append(el('title', {}, part.label));
    g.append(el('circle', { class: 'contact', r: part.diameter * 0.53, fill: '#0004' }));
    drawControlFace(g, part);
    top.append(g);
    const under = el('g', { 'data-under': part.id, transform });
    if (part.hole !== null)
      under.append(
        el('circle', {
          r: part.hole / 2,
          stroke: '#96abc1',
          'stroke-width': 0.025,
          fill: '#10131c',
        }),
      );
    under.append(
      el('circle', { r: 0.048, fill: '#f7fbff', stroke: '#202631', 'stroke-width': 0.018 }),
    );
    bottom.append(under);
  }
  const decorate = (project: Parameters<typeof details.draw>[0], scale: number) => {
    function place(face: SVGGElement, h: number) {
      const o = project(0, 0, h),
        x = project(1, 0, h),
        y = project(0, 1, h);
      face.setAttribute(
        'transform',
        'matrix(' + [x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y].join(' ') + ')',
      );
    }
    place(top, 0);
    place(bottom, -design.panel.thickness);
    top.classList.toggle('raised', raised.checked);
    return raised.checked ? details.draw(project, scale) : null;
  };
  return { top, bottom, decorate, bounds: details.bounds };
}

interface Finding {
  label: string;
  ids: string[];
  at: number;
}
function findings(a: Assembly | null, model: ReturnType<typeof scene>) {
  const list: Finding[] = [];
  const add = (label: string, ids: string[] = [], at = 0) => list.push({ label, ids, at });
  const { underside } = model;
  for (const u of underside.rectangles)
    if (u.conflict) add(u.label + ' · check underside projection', ['@under-' + u.partId]);
  if (!a) return list;
  const { installation, report, geometry } = a;
  for (const check of [geometry.checks.footprint, geometry.checks.mountingPlane])
    if (check.status === 'conflict') add(check.message, ['@panel', '@case']);
  if (!installation) return list;
  const names = new Map(installation.volumes.map((v) => [v.id, v.label]));
  names.set('@panel', 'Panel');
  for (const u of underside.rectangles)
    names.set('@under-' + u.partId, u.label + ' underside reference');
  function pair(stage: string, p: PairCheck, at: number) {
    if (p.status === 'conflict')
      add(
        stage +
          ' · ' +
          (names.get(p.firstId) ?? p.firstId) +
          ' / ' +
          (names.get(p.secondId) ?? p.secondId),
        [p.firstId, p.secondId],
        at,
      );
  }
  if (report) {
    for (const p of report.sweep)
      pair('In motion', p, p.interval ? (p.interval[0] + p.interval[1]) / 2 : 0);
    for (const p of report.closed) pair('Closed', p, 0);
    for (const p of report.opened) pair('Open', p, 1);
    for (const p of report.release) pair('Release', p, 0);
    for (const p of report.service) pair('Tool access', p, 1);
    for (const [key, value] of Object.entries(report.checks))
      if (value === 'conflict') add('Check ' + (key === 'holdOpen' ? 'hold-open support' : key));
  }
  const installed = analyzeInstalledGeometry(a.doc, installation);
  const pairKey = (p: PairCheck) => JSON.stringify([p.firstId, p.secondId].sort());
  const closed = new Set(report?.closed.map(pairKey));
  for (const p of installed.pairs)
    if (p.status === 'conflict' && !closed.has(pairKey(p))) pair('Installed', p, 0);
  for (const v of installed.volumes)
    if (v.interior.status === 'conflict') add('Interior · ' + v.label, [v.id]);
  return list;
}

// Reject projections with more than roughly 8:1 foreshortening.
export function panelDelta({ a, b, c, d }: Pick<DOMMatrix, 'a' | 'b' | 'c' | 'd'>) {
  const det = a * d - b * c;
  const norm = a * a + b * b + c * c + d * d;
  if (!Number.isFinite(norm) || !norm || Math.abs(det) * 8 < norm) return;
  return (x: number, y: number) => ({ dx: (d * x - c * y) / det, dy: (a * y - b * x) / det });
}

export type StudioModel = ReturnType<typeof createStudioModel>;
interface StudioSelection extends Selection {
  move: (before: Design, id: string, dx: number, dy: number, constrained: boolean) => Design;
  nudge: (id: string, dx: number, dy: number, coarse: boolean, constrained: boolean) => void;
  inspect: (candidate?: Design) => void;
  apply: (before: Design, next: Design) => void;
}

export function createStudioModel(selection: StudioSelection) {
  function mk<K extends keyof HTMLElementTagNameMap>(
    t: K,
    p?: Partial<HTMLElementTagNameMap[K]>,
  ): HTMLElementTagNameMap[K] {
    const n = document.createElement(t);
    if (p) Object.assign(n, p);
    return n;
  }
  const attr = (n: Element, k: string, v: string) => n.setAttribute(k, v);
  const root = mk('section', { id: 'studio-model' });
  attr(root, 'aria-label', '3D inspection');
  const bar = mk('div', { className: 'model-bar' });
  const source = mk('strong', { id: 'model-source' });
  const cameraBar = mk('div', { className: 'model-camera' });
  const tools = mk('div', { className: 'model-tools' });
  attr(tools, 'role', 'group');
  attr(tools, 'aria-label', '3D drag action');
  function tool(id: string, textContent: string) {
    const button = mk('button', { id, type: 'button', textContent });
    tools.append(button);
    return button;
  }
  const navigate = tool('model-navigate', 'Navigate'),
    move = tool('model-move', 'Move');
  bar.append(source, tools);
  const raised = modelOption(bar, 'model-raised', 'Raised controls', true);
  const inside = modelOption(bar, 'model-internals', 'Show internals');
  let axis = 'Free';
  const constraint = mk('button', {
    id: 'model-axis',
    type: 'button',
    textContent: 'Axis · ' + axis,
  });
  bindChoice(constraint, () =>
    ['Free', 'X only', 'Y only'].map((label) => ({
      label,
      checked: label === axis,
      run: () => {
        sync.cancel();
        axis = label;
        constraint.textContent = 'Axis · ' + axis;
        positionFeedback();
        help();
      },
    })),
  );
  bar.append(cameraBar, constraint);
  const snapBox = element('snapbox');
  const snapLabel = $('snap').closest('label');
  const svg = el('svg', {
    id: 'model-stage',
    role: 'img',
    tabindex: 0,
    'aria-describedby': 'model-help model-keys',
  });

  const notes = mk('div', { className: 'model-notes' });
  const hint = mk('span', { id: 'model-help' });
  attr(hint, 'role', 'status');
  const coordinates = mk('span', { id: 'model-position' });
  attr(coordinates, 'role', 'status');
  let anchor = '';
  function positionFeedback() {
    const ids = selection.ids();
    const id = candidate ? anchor : ids[0];
    const part = moving && (candidate ?? snapshot)?.parts.find((p) => p.id === id);
    const instructions = moving
      ? 'Move · ' +
        axis +
        ' · ' +
        (part
          ? (ids.length > 1 ? ids.length + ' selected, anchor ' : '') +
            part.label +
            '. Arrow keys nudge. Shift moves four steps.'
          : 'Select a control to move with arrow keys.')
      : 'Navigate. Arrow keys rotate, Shift pans, +/− zoom, Home resets.';
    if (keys.textContent !== instructions) keys.textContent = instructions;
    coordinates.hidden = !part;
    if (!part) return;
    const from = candidate && snapshot.parts.find((p) => p.id === id);
    const value =
      (ids.length > 1 ? part.label + ' · ' : '') +
      'X ' +
      shown(part.x) +
      ' · Y ' +
      shown(part.y) +
      ' ' +
      units() +
      (from ? ' · ΔX ' + shown(part.x - from.x) + ' · ΔY ' + shown(part.y - from.y) : '');
    if (coordinates.textContent !== value) coordinates.textContent = value;
  }
  let moving = false;
  let needPick = false;
  function mapping() {
    // Some engines return an identity screen transform for a singular SVG group.
    // Compose the actual panel basis with the viewport instead.
    const screen = svg.getScreenCTM();
    const plane = faces.top.transform.baseVal.getItem(0).matrix;
    return screen && panelDelta(screen.multiply(plane));
  }
  function help() {
    needPick = false;
    const message = !moving
      ? 'Tap to select · Move to reposition · Drag to rotate · Shift-drag to pan'
      : view && !mapping()
        ? 'Panel nearly edge-on. Choose Top or turn the view before moving.'
        : (axis === 'Free' ? 'Select' : axis) +
          ' · Drag/arrows move · Esc cancels · Navigate rotates';
    if (hint.textContent !== message) hint.textContent = message;
  }
  function setMode(value: boolean) {
    sync.cancel();
    moving = value;
    constraint.hidden = !moving;
    positionFeedback();
    if (snapLabel) (moving ? bar : snapBox).append(snapLabel);
    attr(move, 'aria-pressed', String(value));
    attr(navigate, 'aria-pressed', String(!value));
    svg.classList.toggle('moving', value);
    help();
  }
  move.onclick = () => setMode(true);
  navigate.onclick = () => setMode(false);
  const inspect = mk('button', {
    type: 'button',
    textContent: 'Plan enclosure',
    onclick: () => $('plan-enclosure').click(),
  });
  const notice = mk('span', { id: 'model-notice', tabIndex: 0 });
  // Render progress immediately. Speak only changes to the settled match so
  // repeated enclosure reads do not drown out position and undo feedback.
  const progress = mk('span', { id: 'model-progress' });
  attr(progress, 'aria-hidden', 'true');
  const settled = mk('span', { id: 'model-details' });
  attr(settled, 'role', 'status');
  notice.append(progress, settled);
  const travel = mk('div', { className: 'model-travel' });
  const position = mk('input', {
    type: 'range',
    min: '0',
    max: '100',
    step: '0.1',
    value: '0',
    id: 'model-travel',
  });
  attr(position, 'aria-label', 'Lid travel');
  const readout = mk('span');
  function endpoint(textContent: string, value: string) {
    return mk('button', {
      type: 'button',
      textContent,
      onclick: () => {
        position.value = value;
        position.dispatchEvent(new Event('input'));
      },
    });
  }
  const close = endpoint('Close lid', '0'),
    open = endpoint('Open lid', '100');
  travel.append(close, position, open, readout);
  const issues = mk('div', { className: 'model-conflicts' });
  const next = mk('button', { type: 'button', textContent: 'Inspect' });
  const label = mk('span');
  attr(label, 'role', 'status');
  issues.append(label, next);
  const keys = mk('span', {
    id: 'model-keys',
    className: 'sr-only',
  });
  notes.append(hint, inspect, notice, keys);
  // Isolate the SVG's intrinsic aspect ratio from the grid as the lid controls change.
  const viewport = mk('div', { className: 'model-viewport' });
  viewport.append(svg, coordinates);
  root.append(bar, viewport, issues, travel, notes);
  element('stage').append(root);
  const canvas = element('layout').parentElement;
  if (canvas) canvas.inert = true;
  let view: ReturnType<typeof scene> | undefined;
  let faces: ReturnType<typeof surfaces>;
  let generation = 0;
  const highlight = new Set<string>();
  function draw() {
    if (!view) return;
    const width = Math.max(svg.clientWidth, 60),
      height = Math.max(svg.clientHeight, 60);
    attr(svg, 'viewBox', [-camera.x, -camera.y, width, height].join(' '));
    const t = position.valueAsNumber / 100,
      m = view.motion;
    if (m) {
      readout.textContent =
        m.kind === 'hinge'
          ? Number((t * m.openDegrees).toFixed(2)) + '°'
          : (100 * t).toFixed(0) + '%';
      attr(position, 'aria-valuetext', readout.textContent);
    }
    view.draw(svg, camera.yaw, camera.pitch, t, highlight, {
      ...faces,
      preview: candidate,
      width,
      height,
      zoom: camera.zoom,
    });
    sync();
    positionFeedback();
  }
  let snapshot: Design;
  let enclosure: Assembly | null;
  let candidate: Design | undefined;
  let original: typeof faces;
  let deferred: (() => void) | undefined;
  function cancelPreview() {
    if (candidate) sync.cancel();
  }
  function run(fn: () => void, fail?: () => void) {
    try {
      fn();
      help();
    } catch (err) {
      fail?.();
      needPick = false;
      hint.textContent = err instanceof Error ? err.message : 'Move failed.';
    }
  }
  const sync = controlPicking(svg, selection, {
    enabled: () => moving,
    settled() {
      const apply = deferred;
      deferred = undefined;
      apply?.();
    },
    start(id) {
      // The painted plane already includes lid travel, fit, camera and CSS scale.
      // Invert only its linear part. Height and the grab offset cancel in a delta.
      const delta = mapping();
      if (!delta) return;
      if (!selection.ids().includes(id)) selection.pick(id, false);
      original = faces;
      anchor = id;
      return (x, y) => {
        const { dx, dy } = delta(x, y);
        run(() => {
          // Lock panel coordinates after undoing the camera projection, before snapping.
          candidate = selection.move(
            snapshot,
            id,
            axis === 'Y only' ? 0 : dx,
            axis === 'X only' ? 0 : dy,
            axis !== 'Free',
          );
          selection.inspect(candidate);
          // Keep the fitted scene and enclosure frozen until the edit commits.
          faces = surfaces(candidate, enclosure, raised);
          draw();
        }, sync.cancel);
      };
    },
    finish(commit) {
      const next = candidate;
      candidate = undefined;
      if (commit && next) {
        selection.apply(snapshot, next);
        positionFeedback();
      } else {
        faces = original;
        selection.inspect();
        draw();
      }
    },
  });
  setMode(false);
  const interrupt = () => {
    sync.cancel();
    draw();
    help();
  };
  raised.onchange = inside.onchange = interrupt;
  // Register before modelCamera so Move-mode arrows never turn the camera (even with no selection).
  svg.addEventListener('keydown', (e) => {
    const esc = e.key === 'Escape' && sync.pending();
    const i =
      !esc && moving && !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey
        ? ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key)
        : -1;
    if (!esc && i < 0) return;
    e.preventDefault();
    if (esc) {
      e.stopPropagation();
      sync.cancel();
      return;
    }
    e.stopImmediatePropagation();
    if (sync.pending()) return;
    const id = selection.ids()[0];
    if (!id) {
      needPick = true;
      hint.textContent = 'Select a control to move with arrow keys.';
      return;
    }
    if (axis !== 'Free' && axis !== (i < 2 ? 'X only' : 'Y only')) {
      hint.textContent = axis + ' · Choose Axis · Free to move in both directions.';
      return;
    }
    run(() =>
      selection.nudge(
        id,
        i < 2 ? i * 2 - 1 : 0,
        i > 1 ? i * 2 - 5 : 0,
        e.shiftKey,
        axis !== 'Free',
      ),
    );
  });
  const camera = modelCamera(svg, cameraBar, interrupt, 'model-', () => !moving);
  // Observe the grid cell, and update the SVG and its wrapping hints after layout.
  let frame = 0;
  const resize = new ResizeObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      element('stage').style.setProperty('--model-feedback-top', viewport.offsetTop + 6 + 'px');
      interrupt();
    });
  });
  resize.observe(viewport);
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  window.addEventListener('blur', sync.cancel, options);
  document.addEventListener('visibilitychange', sync.cancel, options);
  svg.addEventListener('blur', sync.cancel);
  function show(design: Design, assembly: Assembly | null, note: string, reset = true) {
    snapshot = design;
    enclosure = assembly;
    if (inside.parentElement) inside.parentElement.hidden = !assembly?.geometry.bodyBounds;
    faces = surfaces(design, assembly, raised);
    view = scene(design, assembly, faces.bounds);
    svg.style.setProperty('--edge', design.panel.trim);
    const { panel } = design;
    const size = [panel.width, panel.depth, panel.thickness].map(shown).join(' × ') + ' ' + units();
    source.textContent = 'Panel · ' + size;
    const details = [
      note,
      'Raised dimensions use available references; other dimensions are illustrative. Heights excluded from checks.',
    ];
    if (assembly) {
      if (!assembly.geometry.frame) details.push('Panel placement unknown.');
      else if (!assembly.geometry.bodyBounds) details.push('Case outline unknown.');
      if (!assembly.layers.length) details.push('Layer stack unknown.');
      if (!view.motion)
        details.push(
          assembly.report?.plan.motion
            ? 'Check placement and stop limits.'
            : 'No measured lid travel.',
        );
      if (view.missing) details.push(view.missing + ' unplaced items.');
    }
    if (view.underside.missing)
      details.push('Missing footprints · ' + view.underside.missing + '.');
    if (view.underside.unknownHeight)
      details.push(view.underside.unknownHeight + ' underside heights unknown.');
    details.push('Verify fit on a prototype.');
    progress.textContent = reset ? note : '';
    settled.classList.toggle('sr-only', reset);
    const description = details.join(' ');
    if (!reset && settled.textContent !== description) settled.textContent = description;
    position.value = '0';
    travel.hidden = !view.motion;
    const lift = view.motion?.kind === 'translation';
    open.textContent = lift ? 'Remove top' : 'Open lid';
    close.textContent = lift ? 'Seat top' : 'Close lid';
    highlight.clear();
    const warnings = findings(assembly, view);
    issues.hidden = !warnings.length;
    let index = 0;
    let inspected = false;
    function select(advance: boolean) {
      if (advance && inspected) index = (index + 1) % warnings.length;
      const item = warnings[index];
      if (!item) return;
      highlight.clear();
      for (const id of item.ids) highlight.add(id);
      label.textContent =
        'Potential conflict ' + (index + 1) + ' of ' + warnings.length + ' · ' + item.label;
      next.textContent = advance && warnings.length > 1 ? 'Next' : 'Inspect';
      next.hidden = warnings.length === 1 && !item.ids.length;
      if (advance) {
        position.value = String(item.at * 100);
        interrupt();
        inspected = true;
      }
    }
    select(false);
    next.onclick = () => select(true);
    position.oninput = () => {
      highlight.clear();
      if (warnings.length) {
        inspected = false;
        next.textContent = 'Inspect';
      }
      interrupt();
    };
    draw();
    if (reset || (moving && !mapping())) help();
  }
  return {
    sync() {
      sync();
      positionFeedback();
      if (needPick && selection.ids().length) help();
    },
    cancelPreview,
    async render(design: Design) {
      const id = ++generation;
      deferred = undefined;
      cancelPreview();
      show(design, null, 'Checking saved enclosure…');
      const result = await matchPanel(design).catch(() => ({
        assembly: null,
        note: 'Panel only · Saved enclosure unavailable.',
      }));
      if (id !== generation) return;
      const apply = () => show(design, result.assembly, result.note, false);
      if (sync.pending()) deferred = apply;
      else apply();
    },
    dispose() {
      deferred = undefined;
      sync.cancel();
      if (snapLabel) snapBox.append(snapLabel);
      lifetime.abort();
      generation++;
      resize.disconnect();
      if (frame) cancelAnimationFrame(frame);
      element('stage').style.removeProperty('--model-feedback-top');
      if (canvas) canvas.inert = false;
      root.remove();
    },
  };
}
