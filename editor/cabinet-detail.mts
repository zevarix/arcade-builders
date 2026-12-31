import { activeScreen } from './accessory-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { el } from './dom.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { frame } from './equipment-geometry.mjs';
import { installationGeometry } from './series-geometry.mjs';
import { wallMounted } from './series-model.mjs';
import { playingWindow } from './series-window.mjs';
import type { Project } from './series-view.mjs';
import { stationScene, stationSolids } from './station-geometry.mjs';

const coords = (ps: Point3[]) => ps.map((p) => p.x + ',' + p.y).join(' ');
const dark = '#10141c';
const steel = '#a5b2bf';

// A flush or raised removable tabletop occludes its own side sheets when
// viewed from above, even at a rear angle. Keep upright shells in front.
export function aboveBody(c: Cabinet | undefined, height: number) {
  if (c?.players?.mode !== 'removable' || c.geometry?.custom.length || c.mount) return false;
  const top = stationScene(c)?.top;
  return !!top?.length && top.every((p) => p.z >= height);
}

// The deck opening stays in the player plane. Look through it to the actual
// recessed image, including lateral shifts and display tilt edited in Equipment.
export function drawGlass(parent: SVGGElement, c: Cabinet, project: Project) {
  const pane = playingWindow(c).map(project);
  const [a, b, d] = pane;
  if (!a || !b || !d || (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x) <= 1e-7) return;
  const points = coords(pane);
  const mask = el('clipPath', { id: 'cab-aperture' });
  mask.append(el('polygon', { points }));
  parent.append(
    mask,
    el('polygon', {
      points,
      'data-playing-window': '',
      fill: dark,
      stroke: steel,
      'stroke-width': 1.5,
    }),
  );
  const display = activeScreen(c);
  if (display)
    parent.append(
      el('polygon', {
        points: coords(display.corners(0).map(project)),
        'clip-path': 'url(#cab-aperture)',
        fill: 'url(#eq-glass)',
        stroke: '#4b819a',
        'data-glass': 'recessed',
      }),
    );
}

function mechanisms(c: Cabinet, project: Project, root: DocumentFragment) {
  // The same conservative prism as station and transport checks, truncated
  // at the deck surface. Missing depth leaves only a marked footprint.
  const scene = stationScene(c);
  if (!scene) return;
  const solids = new Map(stationSolids(c).map((s) => [s.id, s.points]));
  for (const { control: q, at } of scene.controls) {
    if (!['wheel', 'spinner', 'trackball'].includes(q.kind)) continue;
    const r = (q.diameter ?? 0) / 2;
    if (!r || q.depth === 0) continue;
    const plate = [at(-r, -r), at(r, -r), at(r, r), at(-r, r)];
    const points = [...plate, ...(solids.get(q.id)?.slice(4) ?? [])].map(project);
    const known = q.depth !== null;
    const group = el('g', {
      'data-mechanism': q.kind,
      'data-depth': q.depth ?? 'unknown',
      'pointer-events': 'none',
    });
    group.append(el('title', {}, q.label + (known ? ' · clearance envelope' : ' · measure depth')));
    const order = known ? [0, 1, 2, 3, 0, 4, 5, 1, 5, 6, 2, 6, 7, 3, 7, 4] : [0, 1, 2, 3, 0];
    group.append(
      el('polyline', {
        points: coords(order.flatMap((i) => points[i] ?? [])),
        fill: 'none',
        stroke: 'var(--amber)',
        'stroke-width': 1.35,
        'stroke-dasharray': '4 3',
      }),
    );
    const base = project(at(0, 0));
    if (q.depth !== null) {
      const end = project(at(0, 0, -q.depth));
      group.append(
        el('line', {
          x1: base.x,
          y1: base.y,
          x2: end.x,
          y2: end.y,
          stroke: steel,
          'stroke-width': 2.25,
        }),
      );
    } else {
      group.append(
        el('circle', { cx: base.x, cy: base.y, r: 8, fill: dark }),
        el(
          'text',
          { x: base.x, y: base.y + 4, 'font-size': 12, 'text-anchor': 'middle', fill: '#ffffff' },
          '?',
        ),
      );
    }
    root.append(group);
  }
}

// Reference paths communicate where additional support needs design.
// No reference gets a part code, cost, cut size or implied load rating.
export function installationDetails(
  c: Cabinet,
  root: DocumentFragment,
  project: Project,
  cut: boolean,
  rear: boolean,
  front: boolean,
  hidden: Set<string>,
) {
  const { width: w, height: h, base, front: lip, rearY, run } = c.shell;
  if (!w || !h) return;
  const i = c.installation;
  if ((front && i?.kind === 'driver') || (cut && i?.kind === 'pedestal'))
    for (const piece of root.querySelectorAll('[data-installation] [data-solid]'))
      piece.setAttribute('opacity', '0.22');

  const g = el('g', {
    'pointer-events': 'none',
    fill: 'none',
    stroke: 'var(--amber)',
    'stroke-width': 2,
    'stroke-dasharray': '6 3',
    'stroke-linejoin': 'round',
  });
  function guide(role: string, ...ps: Point3[]) {
    const path = el('polyline', { 'data-fit-guide': role, points: coords(ps.map(project)) });
    path.append(el('title', {}, role + ' · support reference only'));
    g.append(path);
  }
  if (wallMounted(c) && (cut || rear) && !i) {
    const y = 0,
      z = h * 0.8;
    guide(
      'Wall cleat',
      { x: 0, y, z },
      { x: w, y, z },
      { x: w, y, z: z - h * 0.05 },
      { x: 0, y, z: z - h * 0.05 },
      { x: 0, y, z },
    );
  }
  const d = c.equipment?.display;
  if (d?.external && !d.stand && !hidden.has('display') && !rear) {
    const at = frame(d.body);
    if (at && d.body.height) {
      const end = at(0, -d.body.height / 2, 0);
      if (end.z > h) guide('Independent display stand', end, { ...end, z: h });
    }
  }
  if (cut) {
    if (i?.kind === 'pedestal') {
      const corners = installationGeometry(c).parts[0]?.points ?? [];
      for (const [j, a] of corners.slice(0, 4).entries()) {
        const b = corners[j + 4],
          d = corners[(j + 1) % 4];
        if (b && d) guide('Pedestal frame', d, a, b, d);
      }
    }
    const box = c.equipment?.marquee;
    if (box?.mode === 'screen' && !hidden.has('marquee')) {
      const at = frame(box.body);
      if (at && box.body.width && box.body.height)
        for (const sign of [-1, 1]) {
          const v = (sign * box.body.width) / 2;
          const end = at(v, -box.body.height / 2, 0);
          guide(
            'Backbox mount',
            { x: sign > 0 ? w : 0, y: end.y, z: end.z },
            end,
            at(v, box.body.height / 2, 0),
          );
        }
    }
    if (lip && base && rearY && run) {
      const ledge = rearY + run;
      const apron = c.shell.returns?.[0];
      if (apron && ledge - base > run && ledge - base > 8)
        for (const x of [c.shell.left ?? 0, w - (c.shell.right ?? 0)])
          guide(
            'Ledge brace',
            { x, y: base, z: apron.z },
            { x, y: ledge, z: apron.z },
            { x, y: base, z: lip },
            { x, y: base, z: apron.z },
          );
      const wing = ((c.players?.width ?? 0) - w) / 2;
      if (wing > 0 && !c.geometry?.custom.includes('top') && c.players?.mode === 'removable') {
        const top = stationScene(c)?.bottom;
        if (top?.length === 4)
          for (const x of [0, w])
            for (const p of x ? [top[1], top[2]] : [top[0], top[3]])
              if (p)
                guide(
                  'Wing bracket',
                  { ...p, x },
                  p,
                  { ...p, x, z: Math.max(0, p.z - wing / 2) },
                  { ...p, x },
                );
      }
    }
    mechanisms(c, project, root);
  }
  if (!g.childElementCount) return;
  if (cut || rear) root.append(g);
  else root.prepend(g);
}

export function inspectionKey(doc: Cabinet | undefined, root: DocumentFragment, parts: boolean) {
  const kind = doc?.installation?.kind;
  const message = [parts ? 'Parts overlay' : 'Cutaway'];
  if (kind === 'wall') message.push('White circles mark rear mounts');
  else if (kind === 'pedestal') message.push('White pins and amber connector');
  else if (kind === 'driver') message.push('Rear cover and pedals exposed');
  else message.push(parts ? 'Occluded hardware is faded' : 'Hidden hardware visible');
  if (root.querySelector('[data-fit-guide],[data-stand-reference]'))
    message.push('Dashed supports are references');
  if (root.querySelector('[data-depth=unknown]')) message.push('? Measure control depth');
  return message.join(' · ');
}

// Unit radius includes the grip. Leave the gaps between the spokes open.
export function wheel(transform: string, color: string) {
  const rim = el('g', { transform, 'data-wheel-rim': true, fill: 'none' });
  rim.append(
    el('path', {
      'data-wheel-spokes': true,
      d: 'M-.86-.19L0 0 .86-.19M0 0V.88',
      stroke: steel,
      'stroke-width': 0.14,
    }),
    el('circle', { r: 0.88, stroke: dark, 'stroke-width': 0.24 }),
    el('circle', { r: 0.88, stroke: color, 'stroke-width': 0.17 }),
    el('path', { d: 'M-.72-.58A.92.92 0 0 1 .55-.74', stroke: '#fff8', 'stroke-width': 0.05 }),
    el('circle', { r: 0.22, fill: color, stroke: dark, 'stroke-width': 0.08 }),
  );
  return rim;
}

export function dial(transform: string, color: string) {
  const top = el('g', { transform, 'data-spinner-grip': true });
  top.append(
    el('circle', { r: 1, fill: dark }),
    el('circle', {
      r: 0.88,
      fill: color,
      stroke: steel,
      'stroke-width': 0.18,
      'stroke-dasharray': '.09 .11',
    }),
    el('path', { d: 'M0 -.15V-.77', stroke: dark, 'stroke-width': 0.19 }),
    el('path', {
      d: 'M-.58-.3Q-.68 .38 -.14 .57',
      fill: 'none',
      stroke: '#fff9',
      'stroke-width': 0.12,
    }),
  );
  return top;
}
