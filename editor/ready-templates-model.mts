import type { Point } from '../model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { inspectPanel, corners } from './construction-geometry.mjs';
import { faces, names, side, type Face } from './surface-model.mjs';
import { inspectDock, extent, shift } from './dock-checks.mjs';
import { accessKeys, sourceOf, type Dock, type Slot } from './dock-model.mjs';
import { deriveEnclosureGeometry, type Bounds3 } from './enclosure-geometry.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { deckTemplate } from './machining-deck-plan.mjs';

export type Drawing = Face | 'dock-top' | 'dock-front' | 'dock-side';
export const strokes = {
  border: { color: '#172338', dash: [], name: 'Outline' },
  opening: { color: '#9a3316', dash: [], name: 'Opening' },
  pilot: { color: '#9a3316', dash: [2, 2], name: 'Pilot' },
  blind: { color: '#9a3316', dash: [4, 2], name: 'Recess' },
  support: { color: '#125693', dash: [10, 3], name: 'Support' },
  case: { color: '#125693', dash: [], name: 'Case' },
  room: { color: '#5d338a', dash: [2, 2], name: 'Access' },
  sweep: { color: '#9a3316', dash: [9, 2, 2, 2], name: 'Travel' },
};

interface Trace {
  role: keyof typeof strokes;
  label: string;
  points: Point[];
  round?: boolean;
  depth?: number | null;
}
export interface Template {
  title: string;
  origin: string;
  traces: Trace[];
  issues: string[];
  x: number;
  y: number;
  width: number;
  depth: number;
  handoff?: { name: string; path: Slot['path']; state: string; access: string }[];
}

// Include out-of-plane travel, which can disappear in an orthographic drawing.
export function dockNotes(view: Template, unit: Unit) {
  const m = measurements(unit).length;
  if (!view.handoff?.length) return [];
  return [
    'Try each release, grip and cable with all other positions occupied.',
    ...view.handoff.flatMap(({ name, path, state, access }) => [
      name + ' · ' + state,
      'Removal ' + (path ? path.face + ' ' + m(path.distance) : 'unknown') + ' · ' + access,
    ]),
  ];
}

const elevations = {
  'dock-top': 'Dock · shelf plan',
  'dock-front': 'Dock · front elevation',
  'dock-side': 'Dock · side elevation',
};
export function templateChoices(c: Cabinet): Drawing[] {
  return c.mount?.source.kind === 'arcade-builders-dock'
    ? [...faces, 'dock-top', 'dock-front', 'dock-side']
    : [...faces];
}
export const templateTitle = (id: Drawing) =>
  id === 'dock-top' || id === 'dock-front' || id === 'dock-side' ? elevations[id] : names[id];

function panelTraces(c: Cabinet, id: Face) {
  const { w, h, origin, features, outline, issues } = inspectPanel(c, id);
  if (!w || !h) throw Error('Complete the shell dimensions to draw this face.');
  const traces: Trace[] = [{ role: 'border', label: names[id], points: outline }];
  for (const f of features) {
    issues.push(...f.issues.map((note) => f.label + ' · ' + note));
    for (const m of f.marks) {
      traces.push({
        role:
          m.shape === 'hardware'
            ? 'support'
            : m.depth === null
              ? 'opening'
              : m.shape === 'round'
                ? 'pilot'
                : 'blind',
        label: f.label,
        points: corners(m),
        round: m.shape === 'round',
        depth: m.depth,
      });
    }
  }
  // Sheet Y is down. Upright panels are specified bottom-up.
  if (side(id) || id === 'front' || id === 'display' || id === 'back' || id === 'marquee')
    for (const mark of traces) mark.points = mark.points.map(([x, y]) => [x, h - y]);
  if (id === 'deck') deckTemplate(c, traces, issues);
  if (id === 'front' && c.shell.returns?.length)
    issues.push('Main front only. Check each front return separately.');
  return { traces, issues, origin };
}

function dockTraces(dock: Dock, id: keyof typeof elevations) {
  const { slots, receiver, obstacles } = inspectDock(dock);
  const plan = id === 'dock-top',
    sideView = id === 'dock-side';
  const width = sideView ? receiver.depth : receiver.width;
  const height = plan ? receiver.depth : receiver.height;
  if (!width || !height) throw Error('Measure both receiver dimensions for this projection.');
  const origin = plan
    ? 'Rear left of shelf. X right, Y toward player.'
    : sideView
      ? 'Rear of shelf. X toward player, Y up.'
      : 'Left of shelf. X right, Y up.';
  const traces: Trace[] = [],
    issues: string[] = [];
  const handoff: NonNullable<Template['handoff']> = [];
  const project = (b: Bounds3): Point[] => {
    const a = sideView ? 'y' : 'x';
    const x = b.min[a],
      right = b.max[a],
      y = plan ? b.min.y : height - b.max.z,
      bottom = plan ? b.max.y : height - b.min.z;
    return [
      [x, y],
      [right, y],
      [right, bottom],
      [x, bottom],
    ];
  };
  traces.push({
    role: 'border',
    label: 'Receiver',
    points: [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ],
  });
  const add = (box: Bounds3, role: Trace['role'], label: string) =>
    traces.push({ role, label, points: project(box) });
  for (const o of obstacles) add(extent(o.box), 'support', 'Obstacle · ' + o.label);
  if (!slots.length) issues.push('No controllers are seated.');
  for (const [i, s] of slots.entries()) {
    const item = dock.slots[i];
    if (!item) throw Error('Missing controller.');
    const name = 'P' + (i + 1) + ' · ' + s.label;
    handoff.push({
      name,
      path: item.path && { ...item.path },
      state: 'Retained ' + item.retained + ' · Cable ' + item.cable,
      access:
        'Grip/release ' +
        (item.release ? 'drawn' : 'unknown') +
        ' · Connector ' +
        (item.connector ? 'drawn' : item.cable === 'absent' ? 'absent' : 'unknown') +
        ' · Service ' +
        (item.service ? 'drawn' : 'unknown'),
    });
    const checks = [
      ...s.seated,
      ...s.path,
      ...s.access,
      ...s.service,
      ...Object.values(s.sides),
      s.exit,
    ];
    const conflicts = checks.filter((check) => check.status === 'conflict').length;
    if (conflicts || s.support.status === 'conflict' || s.locator.status === 'conflict')
      issues.push(name + ' · Resolve dock conflicts before transfer.');
    if (
      s.missing.length ||
      checks.some((check) => check.status === 'unknown') ||
      [s.support, s.locator].some((t) => t.status === 'unknown')
    )
      issues.push(name + ' · Incomplete dock evidence. Review position and service access.');

    const axes = plan
      ? (['x', 'y'] as const)
      : sideView
        ? (['y', 'z'] as const)
        : (['x', 'z'] as const);
    const differs = (b: Bounds3, t: Bounds3) =>
      axes.some((a) => b.min[a] !== t.min[a] || b.max[a] !== t.max[a]);
    const enclosure = sourceOf(dock, item);
    const bounds = deriveEnclosureGeometry({
      ...enclosure,
      schemaVersion: 1,
    }).bodyBounds;
    if (!bounds) throw Error('Measure the controller body before printing.');
    const body = shift(bounds, item.at);
    const shape = enclosure.body;
    const sloped = sideView && shape.kind === 'rectangular' && shape.rearTop !== shape.frontTop;
    const points = project(body);
    if (sloped) {
      const floor = height - item.at.z;
      points[0] = [body.min.y, floor - shape.rearTop];
      points[1] = [body.max.y, floor - shape.frontTop];
    }
    traces.push({ role: 'case', label: name + ' · case body', points });
    if (sloped || differs(body, s.nominal)) add(s.nominal, 'room', name + ' · installed envelope');
    if (differs(s.box, s.nominal)) add(s.box, 'room', name + ' · with growth');
    if (s.swept && item.path && differs(s.swept, s.box))
      add(s.swept, 'sweep', name + ' · ' + item.path.face + ' removal');
    for (const key of accessKeys) {
      const box = item[key];
      if (box) add(extent(box), 'room', name + ' · ' + key);
    }
  }
  return { origin, traces, issues, handoff };
}

export function template(c: Cabinet, id: Drawing, reverse = false): Template {
  const dock = c.mount?.source;
  let view;
  if (id === 'dock-front' || id === 'dock-side' || id === 'dock-top') {
    if (dock?.kind !== 'arcade-builders-dock') throw Error('Place a dock on the cabinet first.');
    view = dockTraces(dock, id);
  } else view = panelTraces(c, id);
  // Allow a projection to extend beyond the stock or receiver, including negative coordinates.
  let x = 0,
    y = 0,
    right = 0,
    bottom = 0;
  for (const trace of view.traces)
    for (const [u, v] of trace.points) {
      x = Math.min(x, u);
      y = Math.min(y, v);
      right = Math.max(right, u);
      bottom = Math.max(bottom, v);
    }
  // Reverse the drawing and keep its text readable.
  if (reverse) {
    for (const trace of view.traces)
      trace.points = trace.points.map(([u, v]) => [x + right - u, v]);
    view.origin =
      'Reversed. ' +
      view.origin.replace('X right', 'X left').replace('X toward player', 'X left toward player');
  }
  return {
    ...view,
    title: templateTitle(id) + (reverse ? ' · reversed' : ''),
    x,
    y,
    width: right - x,
    depth: bottom - y,
  };
}
