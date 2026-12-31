import { shellSpans, spanLength } from './shell-spans.mjs';
import type { OutlineSolid } from './outline-solids.mjs';
import type { EquipmentDrawing } from './equipment-view.mjs';
import { previewOffset } from './equipment-model.mjs';
import { el } from './dom.mjs';
import type { Cabinet, Shell, Station } from './cabinet-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { panelSurface } from './panel-surface.mjs';
import { prism } from './mount-view.mjs';
import { transform } from './mount-fit.mjs';
import { names, isFace, type Face, type Texture, type Surfaces } from './surface-model.mjs';

// Seamless grain in physical face coordinates. The same tile paints the picker and the SVG.
const tiles = new Map<Texture, string>();
export function tile(name: Texture) {
  const saved = tiles.get(name);
  if (saved) return saved;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const image = ctx.createImageData(256, 256);
  const base =
    name === 'walnut'
      ? [136, 77, 46]
      : name === 'birch'
        ? [226, 193, 141]
        : name === 'carbon'
          ? [51, 56, 64]
          : [170, 178, 188];
  let seed = 1701;
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let y = 0; y < 256; y++) {
    const v = (y * Math.PI) / 128,
      brush = noise() * 32;
    for (let x = 0; x < 256; x++) {
      const u = (x * Math.PI) / 128;
      let shade = noise() * 13;
      if (name === 'carbon') {
        const swap = (Math.floor(y / 16) + Math.floor(x / 16)) % 2;
        const d = swap ? x : y;
        shade +=
          Math.sin((d * Math.PI) / 16) * 30 - 22 + Math.sin((d * Math.PI) / 2) * 6 + (swap ? 7 : 0);
      } else if (name === 'steel') shade += brush + 26 * Math.cos(u) + 9 * Math.sin(3 * u);
      else {
        const g =
          v +
          0.09 * Math.sin(u + Math.sin(3 * v)) +
          0.028 * Math.cos(2 * u - 5 * v) +
          0.02 * Math.sin(9 * v + u);
        shade +=
          (name === 'birch' ? 0.6 : 1) *
          (14 * Math.sin(3 * g) +
            9 * Math.sin(14 * g) +
            6 * Math.sin(32 * g) -
            32 * Math.pow(0.5 + 0.5 * Math.sin(21 * g), 8));
      }
      const i = 4 * (y * 256 + x);
      for (const [j, channel] of base.entries()) image.data[i + j] = channel + shade;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const url = canvas.toDataURL();
  tiles.set(name, url);
  return url;
}
type Project = (p: Point3) => Point3;
export function visualController(c: Cabinet | undefined) {
  if (!c?.surfaces?.preview || !c.source || c.mount) return;
  const design = c.source.design;
  const { width, depth, thickness } = design.panel;
  const art = panelSurface(design, thickness, 'surface-');
  return (s: Shell, pitch: number | null) => {
    if (
      pitch === null ||
      s.width === null ||
      s.left === null ||
      s.right === null ||
      s.rearY === null ||
      s.rear === null
    )
      return;
    const origin = { x: previewOffset(c, s.width, s.left, s.right, width), y: s.rearY, z: s.rear };
    const point = (x: number, y: number, z: number) => transform(origin, pitch, { x, y, z });
    const corners = [thickness, 0].flatMap((z) => [
      point(0, 0, z),
      point(width, 0, z),
      point(width, depth, z),
      point(0, depth, z),
    ]);
    return {
      crosses: origin.x < s.left || origin.x + width > s.width - s.right,
      box: [...corners, ...art.bounds.map((p) => point(p.x, p.y, p.z))],
      draw(project: Project, scale: number) {
        const { group } = prism(
          corners.map(project),
          'Controller preview',
          'panel',
          'visual-controller',
          design.panel.color,
        );
        const root = el('g', { 'data-cab-face': 'deck', 'data-preview-pitch': pitch });
        root.append(group);
        art.paint(root, (x, y, h) => project(point(x, y, h)), scale);
        return root;
      },
    };
  };
}
// The orbit camera captures the pointer and may replace its descendants
// before release. Remember only the selected identity, never a stale SVG node.
export function facePicker(
  svg: SVGSVGElement,
  pick: (key: Face) => void,
  inspect: (owner: string, role: string, name: string) => void,
  faces = true,
) {
  let start: { run: () => void; id: number; x: number; y: number } | undefined;
  svg.addEventListener('pointerdown', (e) => {
    cancel();
    if (!e.isPrimary || e.button !== 0 || e.shiftKey || !(e.target instanceof Element)) return;
    if (e.target.closest('[data-station]')) return;
    const gear = e.target.closest('[data-gear]');
    const owner = gear?.getAttribute('data-gear');
    const key = faces ? e.target.closest('[data-cab-face]')?.getAttribute('data-cab-face') : null;
    const tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (owner && gear) {
      const role = gear.getAttribute('data-role') ?? '';
      const label = gear.getAttribute('aria-label') ?? '';
      start = { ...tap, run: () => inspect(owner, role, label) };
    } else if (key && isFace(key)) start = { ...tap, run: () => pick(key) };
  });
  function cancel() {
    start = undefined;
  }
  function moved(e: PointerEvent) {
    if (
      start &&
      (start.id !== e.pointerId || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4)
    )
      cancel();
  }
  svg.addEventListener('pointermove', moved);
  svg.addEventListener('pointercancel', cancel);
  svg.addEventListener('lostpointercapture', cancel);
  svg.addEventListener('pointerup', (e) => {
    moved(e);
    start?.run();
    cancel();
  });
}

interface Screen {
  x: number;
  y: number;
}
export function sideEdges(
  f: DocumentFragment,
  profile: Station[],
  project: (x: number, p: Station) => Point3,
  outer: Screen[],
  inner: Screen[],
  a: number,
  b: number,
  joins?: Set<Station>,
) {
  const path = (ps: Screen[]) => ps.map((p) => p.x + ',' + p.y).join(' ');
  // Side profile winds counterclockwise in Y,Z. Paint the edges facing the camera.
  const keys = joins ? [] : panelKeys(profile);
  const edges = profile.map((s, j) => {
    const t = profile.at(j - 1) ?? s;
    return {
      j,
      z: project(0, t).z + project(0, s).z,
      facing: (s.z - t.z) * Math.cos(a) * Math.cos(b) - (s.y - t.y) * Math.sin(b),
    };
  });
  const strips: { j: number; z: number; outside: Screen[]; inside: Screen[] }[] = [];
  const first = joins
    ? Math.max(
        0,
        profile.findIndex((p) => !joins.has(p)),
      )
    : 0;
  for (let i = 1; i <= edges.length; i++) {
    const j = (first + i) % edges.length;
    const edge = edges[j],
      prev = profile.at(j - 1);
    const start = outer.at(j - 1),
      end = outer[j],
      tail = inner.at(j - 1),
      face = inner[j];
    if (!edge || !start || !end || !tail || !face || edge.facing <= 1e-8) continue;
    const last = strips.at(-1);
    if (prev && joins?.has(prev) && last?.outside.at(-1) === start) {
      last.outside.push(end);
      last.inside.push(face);
      last.z = Math.max(last.z, edge.z);
    } else strips.push({ j, z: edge.z, outside: [start, end], inside: [tail, face] });
  }
  for (const { j, outside, inside } of strips.sort((l, r) => l.z - r.z))
    f.append(
      el('polygon', {
        points: path(outside.concat(inside.reverse())),
        class: keys[j] === 'deck' ? 'edge hot' : 'edge',
      }),
    );
}

// Edges follow the same counterclockwise Y,Z perimeter as the station grips.
function panelKeys(profile: Station[]): Face[] {
  const keys: Face[] = ['back', 'base', 'front', 'deck', 'display', 'underside', 'marquee', 'top'];
  const extra = profile.length - keys.length;
  for (let i = 0; i < extra; i++) keys.splice(3, 0, 'front');
  return keys;
}
export function paintSurfaces(
  s: Shell,
  profile: Station[],
  surfaces: Surfaces | undefined,
  project: Project,
  equipment: EquipmentDrawing,
  inside: boolean,
  sheetProfile: Station[] = profile,
  replaceDeck = false,
  ledge = false,
) {
  function face(
    key: Face,
    points: Point3[],
    cls: string,
    origin: Point3,
    right: Point3,
    down: Point3,
    width: number,
    height: number,
    returnNumber = 0,
  ) {
    const finish = surfaces?.faces[key];
    const g = el('g', { 'data-cab-face': key });
    if (inside && (key === 'left' || key === 'right')) g.setAttribute('opacity', '.16');
    const outline = el('polygon', {
      points: points.map((p) => [p.x, p.y].join(',')).join(' '),
      class: cls,
    });
    if (returnNumber) g.setAttribute('data-front-return', String(returnNumber));
    const label = returnNumber ? 'Front return ' + returnNumber : names[key];
    g.append(el('title', {}, label), outline);
    if (
      !finish ||
      (!finish.color && finish.texture === 'plain' && !finish.art) ||
      width <= 0 ||
      height <= 0
    )
      return g;
    const a = (right.x - origin.x) / width,
      b = (right.y - origin.y) / width,
      c = (down.x - origin.x) / height,
      d = (down.y - origin.y) / height;
    if (Math.abs(a * d - b * c) < 1e-8) return g;
    const matrix = 'matrix(' + [a, b, c, d, origin.x, origin.y].join(' ') + ')';
    const id = 'cab-finish-' + key + (returnNumber ? '-return-' + returnNumber : '');
    if (finish.texture !== 'plain') {
      const size = finish.texture === 'carbon' ? 3 : 14;
      const pattern = el('pattern', {
        id,
        width: size,
        height: size,
        patternUnits: 'userSpaceOnUse',
        patternTransform: matrix,
      });
      pattern.append(el('image', { href: tile(finish.texture), width: size, height: size }));
      g.prepend(pattern);
      outline.style.fill = 'url(#' + id + ')';
    }
    if (finish.color) {
      if (finish.texture === 'plain') outline.style.fill = finish.color;
      else
        g.append(
          el('polygon', {
            points: outline.getAttribute('points') ?? '',
            fill: finish.color,
            opacity: 0.48,
          }),
        );
    }
    // Lower front artwork occupies the panel from the floor to the first return only.
    if (finish.art && !returnNumber) {
      const clip = el('clipPath', { id: id + '-mask' });
      clip.append(el('polygon', { points: outline.getAttribute('points') ?? '' }));
      const layer = el('g', { 'clip-path': 'url(#' + clip.id + ')' });
      layer.append(
        el('image', {
          href: finish.art,
          width,
          height,
          transform: matrix,
          preserveAspectRatio: 'xMidYMid slice',
          'data-cab-art': key,
        }),
      );
      g.append(clip, layer);
    }
    return g;
  }
  function sheet(x: number, left: boolean, cls: string) {
    const y = sheetProfile.map((p) => p.y),
      z = sheetProfile.map((p) => p.z);
    const rear = Math.min(...y),
      front = Math.max(...y),
      high = Math.max(...z),
      low = Math.min(...z);
    const u = left ? rear : front;
    const painted = face(
      left ? 'left' : 'right',
      sheetProfile.map((p) => project({ x, ...p })),
      cls,
      project({ x, y: u, z: high }),
      project({ x, y: left ? front : rear, z: high }),
      project({ x, y: u, z: low }),
      front - rear,
      high - low,
    );
    if (profile !== sheetProfile) painted.setAttribute('data-cab-outline', 'side');
    return painted;
  }
  function deckFace(top: OutlineSolid) {
    const { origin, right, down, width, depth } = top.face;
    return face(
      'deck',
      top.top.map(project),
      'sheet surface-deck',
      project(origin),
      project(right),
      project(down),
      width,
      depth,
    );
  }
  function stationFace(points: Point3[], width: number, depth: number) {
    const [origin, right, , down] = points;
    if (!origin || !right || !down) return null;
    return face('deck', points, 'sheet surface-deck', origin, right, down, width, depth);
  }
  const spans = shellSpans(profile, sheetProfile);
  // A tessellation point inside a closure is not a seam in the side stock.
  const joins =
    sheetProfile === profile
      ? undefined
      : new Set(spans?.flatMap((span) => span.transition.slice(1, -1)));
  function ledgePoints(i: number, width: number) {
    const a = spans?.[i]?.start ?? profile[i],
      b = spans?.[i]?.end ?? profile[i + 1];
    return a && b
      ? [
          project({ x: 0, ...a }),
          project({ x: 0, ...b }),
          project({ x: width, ...a }),
          project({ x: width, ...b }),
        ]
      : [];
  }
  function panels(parent: DocumentFragment, deck: () => void, sheltered = false) {
    function devices() {
      const g = equipment?.draw(project);
      if (g) parent.append(g);
    }
    if (!surfaces || s.left === null || s.right === null || s.width === null) {
      devices();
      deck();
      return;
    }
    const l = s.left,
      r = s.width - s.right;
    const keys = panelKeys(profile);
    const rows = keys.flatMap((key, j) => {
      const span = spans?.[(j + profile.length - 1) % profile.length];
      const top = span?.end ?? profile[j],
        bottom = span?.start ?? profile.at(j - 1);
      if ((key === 'display' && equipment?.display) || (key === 'marquee' && equipment?.marquee))
        return [];
      if (!top || !bottom || (!surfaces.faces[key].visible && key !== 'deck')) return [];
      const a = project({ x: l, ...top }),
        b = project({ x: r, ...top }),
        c = project({ x: r, ...bottom }),
        d = project({ x: l, ...bottom });
      const facing = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
      const draw = () => {
        if (
          replaceDeck &&
          ledge &&
          key === 'deck' &&
          surfaces.faces.deck.visible &&
          Math.abs(facing) > 1e-8
        ) {
          const support = el('polygon', {
            points: [a, b, c, d].map((p) => p.x + ',' + p.y).join(' '),
            class: 'sheet surface-deck',
            'data-cab-ledge': 'support',
          });
          const color = surfaces.faces.deck.color;
          if (color) support.style.fill = color;
          parent.append(support);
        }
        if (
          !(replaceDeck && key === 'deck') &&
          (!inside || key === 'deck') &&
          surfaces.faces[key].visible &&
          Math.abs(facing) > 1e-8
        ) {
          const reverse = key === 'back';
          parent.append(
            face(
              key,
              [a, b, c, d],
              'sheet surface-' + key,
              reverse ? c : a,
              reverse ? d : b,
              reverse ? b : d,
              r - l,
              spanLength(top, bottom),
              key === 'front' ? j - 2 : 0,
            ),
          );
        }
        if (key === 'deck') deck();
      };
      // The controls rise above an edge-on deck. From the player side they
      // sit in front of the display even when the deck projects to a line.
      const front = facing > 0 || (key === 'deck' && facing === 0 && a.z < d.z);
      return [{ draw, depth: a.z + c.z, front: key === 'deck' && sheltered ? -1 : Number(front) }];
    });
    if (spans)
      for (const [i, span] of spans.entries()) {
        const key = keys[(i + 1) % profile.length];
        if (!key || !surfaces.faces[key].visible || inside) continue;
        for (const [j, start] of span.transition.entries()) {
          const end = span.transition[j + 1];
          if (!end) continue;
          const a = project({ x: l, ...end }),
            b = project({ x: r, ...end }),
            c = project({ x: r, ...start }),
            d = project({ x: l, ...start });
          const facing = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
          if (Math.abs(facing) <= 1e-8) continue;
          rows.push({
            depth: a.z + c.z,
            front: Number(facing > 0),
            draw: () => {
              const facet = el('polygon', {
                points: [a, b, c, d].map((p) => p.x + ',' + p.y).join(' '),
                class: 'sheet surface-' + key,
                'data-corner-closure': key,
                'data-cab-face': key,
              });
              facet.style.stroke = 'none';
              const color = surfaces.faces[key].color;
              if (color) facet.style.fill = color;
              facet.append(el('title', {}, 'Corner closure · confirm construction method'));
              parent.append(facet);
            },
          });
        }
      }
    let drawn = false;
    for (const row of rows.sort((a, b) => a.front - b.front || a.depth - b.depth)) {
      if (row.front > 0 && !drawn) {
        devices();
        drawn = true;
      }
      row.draw();
    }
    if (!drawn) devices();
  }
  return { sheet, panels, deckFace, stationFace, ledgePoints, joins };
}
