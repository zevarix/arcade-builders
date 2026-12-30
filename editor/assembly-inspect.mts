import type { ArtProject } from './art-model.mjs';
import { gestures } from './assembly-motion.mjs';
import { inspectionRoutes, type InspectionRoute } from './assembly-inspect-model.mjs';
import { el } from './dom.mjs';
import type { Point2, Point3 } from './enclosure-geometry.mjs';
import { diagram } from './exploded-view.mjs';
import { button, node } from './legend-elements.mjs';
import { measurements, type Unit } from './plan-document.mjs';

function field(title: string, input: HTMLSelectElement | HTMLInputElement) {
  const label = node('label', 'am-control', title);
  label.append(input);
  return label;
}

function range(title: string, min: number, max: number, initial: number, suffix: string) {
  const input = node('input'),
    display = node('span');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.defaultValue = String(initial);
  display.setAttribute('aria-hidden', 'true');
  const label = field(title, input);
  label.append(display);
  return {
    label,
    input,
    sync() {
      display.textContent = input.value + suffix;
      input.setAttribute('aria-valuetext', display.textContent);
    },
  };
}

// The highlighted route is an X-ray overlay, never a projection of a
// schematic board position. A missing waypoint breaks both adjacent runs.
function overlay(route: InspectionRoute, project: (p: Point3) => Point2) {
  const group = el('g', { 'data-route': route.id, 'pointer-events': 'none' });
  const stops = route.stops.map((s) => (s.at ? project(s.at) : null));
  for (const [i, p] of stops.entries()) {
    const prev = stops[i - 1];
    if (!prev || !p) continue;
    const line = el('line', { x1: prev.x, y1: prev.y, x2: p.x, y2: p.y, 'data-run': i });
    if (route.suggested) line.setAttribute('stroke-dasharray', '7 4');
    group.append(line);
  }
  for (const [i, p] of stops.entries()) {
    if (!p) continue;
    const mark =
      i === stops.length - 1
        ? el('rect', { x: p.x - 6, y: p.y - 6, width: 12, height: 12, rx: 1 })
        : el('circle', { cx: p.x, cy: p.y, r: i === 0 ? 7 : 4.5 });
    mark.setAttribute('data-stop', String(i));
    mark.append(el('title', {}, route.stops[i]?.label));
    group.append(mark);
  }
  return group;
}

function routeDetail(route: InspectionRoute, unit: Unit) {
  const m = measurements(unit);
  const pane = node('div', 'ai-detail');
  pane.append(node('h3', 'am-name', route.section), node('p', '', route.title));
  if (route.lengths.length) {
    const metrics = node('dl');
    for (const [name, value] of route.lengths) {
      const pair = node('div');
      pair.append(node('dt', 'am-meta', name), node('dd', '', m.length(value)));
      metrics.append(pair);
    }
    pane.append(metrics);
  }
  const panel = route.space === 'panel';
  const note = panel
    ? 'Dashed lines project the panel drawing onto its underside. Connector depth and physical length need separate measurements.'
    : 'Check port positions, bend radius and slack on the build. A centerline is an estimate. Missing coordinates leave gaps.';
  pane.append(node('p', 'am-info', note));
  if (route.checks.length) {
    const ul = node('ul', 'am-notice');
    for (const check of route.checks) ul.append(node('li', '', check));
    pane.append(ul);
  }
  const list = node('ol', 'ai-stops');
  for (const s of route.stops) {
    const stop = node('li', '', s.label);
    stop.append(node('span', 'am-meta', s.at ? m.point(s.at) : 'Position unknown'));
    list.append(stop);
  }
  pane.append(
    node('h3', 'am-group', panel ? 'Projected steps' : 'Route steps'),
    node('p', 'am-info', 'X from left · Y from rear · Z from base'),
    list,
  );
  return pane;
}

export function assemblyInspect(
  project: ArtProject,
  unit: Unit,
  root: HTMLElement,
  locate: (code: string) => void,
  onRoute: (code: string, contact: string | undefined, wholePart: boolean) => void,
) {
  if (!project.cabinet) throw Error('Choose a cabinet to inspect its routes.');
  const { drawing, routes, holds } = inspectionRoutes(project.cabinet, unit, project.wiring);
  const panel = node('section', 'ai-display'),
    aside = node('section', 'ai-side');
  const canvas = node('div'),
    part = node('select'),
    route = node('select');
  const sceneInfo = node('p', 'am-info'),
    partStatus = node('p', 'am-info'),
    detail = node('div');
  canvas.id = 'inspect-stage';
  route.id = 'inspect-route';
  part.id = 'inspect-part';
  partStatus.setAttribute('role', 'status');
  sceneInfo.setAttribute('role', 'status');
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const r of routes) {
    let group = groups.get(r.section);
    if (!group) {
      group = node('optgroup');
      group.label = r.section;
      groups.set(r.section, group);
      route.append(group);
    }
    const option = new Option(r.title, r.id);
    option.dataset['panel'] = r.panel;
    option.dataset['code'] = r.codes[0] ?? '';
    group.append(option);
  }
  const options = drawing.parts.map((p) => {
    const option = new Option('', p.code);
    part.add(option);
    return { p, option };
  });
  const styles = new Map<string, 'clear' | 'cut'>();
  const orbit = range('Orbit', -180, 180, 24, '°'),
    tilt = range('Tilt', -90, 90, 32, '°'),
    zoom = range('Zoom', 50, 900, 100, '%');
  const ranges = node('div', 'am-ranges');
  const camera = [orbit, tilt, zoom];
  for (const r of camera) {
    r.input.oninput = draw;
    ranges.append(r.label);
  }
  const current = () => routes.find((r) => r.id === route.value);
  const clear = button('Transparent', () => toggle('clear'));
  clear.id = 'inspect-clear';
  const cut = button('Cut away', () => toggle('cut'));
  cut.id = 'inspect-cut';
  let fitPercent = 100;
  const fit = button('Fit route', () => {
    if (current()?.space === 'panel') {
      orbit.input.valueAsNumber = 0;
      tilt.input.valueAsNumber = 68;
      draw();
    }
    zoom.input.valueAsNumber = fitPercent;
    draw();
  });
  const reset = button('Restore view', () => {
    styles.clear();
    for (const r of camera) r.input.value = r.input.defaultValue;
    refresh();
  });
  reset.id = 'inspect-reset';
  const back = button('Show in assembly', () => locate(part.value));
  back.id = 'inspect-locate';
  const reveal = button('Open shell', () => {
    for (const { p } of options)
      if (p.faces.length && /^\d+$/.test(p.code)) styles.set(p.code, 'clear');
    refresh();
  });
  function toggle(mode: 'clear' | 'cut') {
    if (styles.get(part.value) === mode) styles.delete(part.value);
    else styles.set(part.value, mode);
    refresh();
  }
  function draw() {
    for (const r of camera) r.sync();
    const active = current();
    const points = active?.stops.flatMap((s) => (s.at ? [s.at] : [])) ?? [];
    fit.disabled = !points.length;
    let highlight: SVGGElement | undefined;
    const markup = diagram(drawing, 0, orbit.input.valueAsNumber, [part.value], false, {
      callouts: false,
      tilt: tilt.input.valueAsNumber,
      zoom: zoom.input.valueAsNumber / 100,
      overlay: {
        points,
        project: (screen) => {
          if (active) highlight = overlay(active, screen);
          if (!points.length) return;
          const marks = points.map(screen);
          const span = (key: keyof Point2) => {
            const values = marks.map((p) => p[key]);
            return Math.max(1, Math.max(...values) - Math.min(...values));
          };
          fitPercent = Math.max(
            100,
            Math.floor(Math.min(450 / span('x'), 360 / span('y')) * zoom.input.valueAsNumber),
          );
        },
      },
    });
    const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
    for (const face of svg.querySelectorAll('[data-piece]')) {
      const code = face.getAttribute('data-piece') ?? '';
      const style = styles.get(code);
      if (style === 'cut') face.remove();
      if (style === 'clear') face.setAttribute('data-clear', 'true');
    }
    if (highlight) svg.append(highlight);
    svg.setAttribute(
      'aria-label',
      'Seated view · ' + partStatus.textContent + ' · ' + sceneInfo.textContent,
    );
    canvas.replaceChildren(svg);
  }
  function refresh() {
    for (const { p, option } of options) {
      const state = styles.get(p.code);
      const suffix = !p.faces.length
        ? ' · No pose'
        : state === 'clear'
          ? ' · Transparent'
          : state === 'cut'
            ? ' · Removed'
            : '';
      option.textContent = p.code + ' · ' + p.name + suffix;
    }
    const p = drawing.parts.find((p) => p.code === part.value);
    clear.disabled = cut.disabled = !p?.faces.length;
    back.disabled = !p;
    clear.setAttribute('aria-pressed', String(styles.get(part.value) === 'clear'));
    cut.setAttribute('aria-pressed', String(styles.get(part.value) === 'cut'));
    partStatus.textContent =
      (part.selectedOptions[0]?.textContent ?? 'No part selected') +
      (styles.size ? ' · Changed parts ' + styles.size : '');
    const active = current();
    if (active) {
      const known = active.stops.filter((s) => s.at).length;
      sceneInfo.textContent =
        (active.space === 'panel' ? active.section + ' · ' : '') +
        active.source +
        ' · ' +
        known +
        ' of ' +
        active.stops.length +
        (active.space === 'panel' ? ' projected' : ' positions shown');
      detail.replaceChildren(routeDetail(active, unit));
    } else {
      sceneInfo.textContent = 'No route selected';
      detail.replaceChildren(
        node(
          'p',
          'am-info',
          'Add devices and waypoints in Electronics Studio or choose a panel in Wiring.',
        ),
      );
    }
    draw();
  }
  function focusPart(code: string, contact?: string, wholePart = false) {
    if (!drawing.parts.some((p) => p.code === code)) return;
    part.value = code;
    // A case jump follows its whole return. A direct wire jump follows one segment.
    const chain =
      wholePart && contact
        ? routes.find((r) => r.chainContacts?.includes(contact) && r.codes.includes(code))
        : undefined;
    const wire =
      chain ?? (contact && routes.find((r) => r.contact === contact && r.codes.includes(code)));
    if (wire) route.value = wire.id;
    else if (!current()?.codes.includes(code)) {
      const match = routes.find((r) => r.codes.includes(code));
      if (match) route.value = match.id;
    }
    refresh();
  }
  function shareSelection() {
    const active = current();
    const match = active?.codes.includes(part.value) ? active : undefined;
    // The first contact traces the complete chain back to its board.
    onRoute(part.value, match?.contact ?? match?.chainContacts?.[0], !!match?.chainContacts);
  }
  function choosePart(code: string) {
    focusPart(code);
    shareSelection();
  }
  part.onchange = () => choosePart(part.value);
  function chooseRoute() {
    const active = current();
    const code = active?.codes[0];
    if (code && active && !active.codes.includes(part.value)) part.value = code;
    refresh();
  }
  route.onchange = () => {
    chooseRoute();
    shareSelection();
  };
  gestures(canvas, orbit.input, tilt.input, zoom.input, draw, choosePart);
  const header = node('div', 'am-header');
  const actions = node('div', 'am-tools');
  actions.append(fit, reset);
  header.append(node('h2', 'am-name', 'Routes & cutaway'), actions);
  const tools = node('div', 'am-tools');
  tools.append(clear, cut, reveal, back);
  if (!routes.length) route.disabled = true;
  panel.append(
    header,
    field('Cable or contact', route),
    sceneInfo,
    canvas,
    node(
      'p',
      'am-info',
      'Drag to orbit or tap a part. Routes stay visible through panels. The white circle marks the start and the square marks the end.',
    ),
    field('Part to inspect', part),
    tools,
    partStatus,
    ranges,
  );
  aside.append(node('h2', 'am-name', 'Route details'), detail);
  if (holds.length) {
    const other = node('details');
    other.append(
      node('summary', '', 'Wiring review · ' + holds.length),
      ...holds.map((h) => node('p', '', h)),
    );
    aside.append(other);
  }
  const grid = node('div', 'ai-grid');
  grid.append(panel, aside);
  root.replaceChildren(grid);
  chooseRoute();
  return { focusPart };
}
