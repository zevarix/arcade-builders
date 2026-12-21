import { decalPrimitive, EMOJI_FONT } from '../decal-model.mjs';
import {
  inspectDesign,
  deckPlanningWarnings,
  faceScale,
  legendDescription,
  planningDiameter,
  isDeckControl,
  undersideProjection,
  undersideCoverage,
  machiningProjection,
  projectedMounts,
  mountingPath,
  panelPocketProjection,
  recessCenter,
  plateProjection,
  panelPatternTile,
  panelImageGeometry,
} from '../model.mjs';
import { hardwareReferenceWarnings } from '../hardware/button-profiles.mjs';
import { deckReferenceWarnings } from '../hardware/deck-profiles.mjs';
import { recessAdvisories } from '../hardware/recess-advice.mjs';
import type { Design, Point, Component } from '../model.mjs';
import { $, el, shown, units, legendElement } from './dom.mjs';
const svg = $('layout'),
  canvasRemove = $('canvas-remove');
const parent = svg.parentElement;
if (!parent) throw Error('Missing editor canvas');
const canvas = parent;
// Position an editor-only native button in CSS pixels, outside the measured SVG.
export function updateRemoveButton(
  design: Design,
  selected: string | null,
  dragging: boolean,
): void {
  const b = design.parts.find((p) => p.id === selected),
    matrix = svg.getScreenCTM();
  if (!b || dragging || !matrix) {
    canvasRemove.hidden = true;
    return;
  }
  const bounds = canvas.getBoundingClientRect();
  const scale = Math.hypot(matrix.a, matrix.b);
  const toCanvas = (x: number, y: number) => {
    const point = new DOMPoint(x, y).matrixTransform(matrix);
    return { x: point.x - bounds.left, y: point.y - bounds.top };
  };
  const center = toCanvas(b.x, b.y),
    clip = svg.getBoundingClientRect();
  if (
    !scale ||
    !bounds.width ||
    !bounds.height ||
    center.x < clip.left - bounds.left ||
    center.y < clip.top - bounds.top ||
    center.x > clip.right - bounds.left ||
    center.y > clip.bottom - bounds.top
  ) {
    canvasRemove.hidden = true;
    return;
  }
  canvasRemove.setAttribute('aria-label', 'Remove ' + b.label);
  canvasRemove.title = 'Remove ' + b.label;
  canvasRemove.hidden = false;
  const half = canvasRemove.offsetWidth / 2,
    margin = 3,
    r = (b.diameter * scale) / 2;
  const diagonal = r * Math.SQRT1_2 + half + margin,
    straight = r + half + margin;
  const clamp = (v: number, size: number) =>
    Math.max(half + margin, Math.min(size - half - margin, v));
  const circles = design.parts.map((p) => ({ ...toCanvas(p.x, p.y), r: (p.diameter * scale) / 2 }));
  // Prefer the upper right; use another free position near an edge or crowded controls.
  const offsets: Point[] = [
    [diagonal, -diagonal],
    [-diagonal, -diagonal],
    [diagonal, diagonal],
    [-diagonal, diagonal],
    [0, -straight],
    [straight, 0],
    [0, straight],
    [-straight, 0],
  ];
  let best: { x: number; y: number; score: number } | null = null;
  for (const [dx, dy] of offsets) {
    const x = clamp(center.x + dx, bounds.width),
      y = clamp(center.y + dy, bounds.height);
    const overlap = circles.reduce(
      (sum, c) =>
        sum +
        Math.max(
          0,
          c.r +
            margin -
            Math.hypot(
              Math.max(0, Math.abs(c.x - x) - half),
              Math.max(0, Math.abs(c.y - y) - half),
            ),
        ),
      0,
    );
    const score = overlap * 100 + Math.hypot(x - center.x - dx, y - center.y - dy);
    if (!best || score < best.score) best = { x, y, score };
  }
  if (!best) return;
  canvasRemove.style.left = best.x - half + 'px';
  canvasRemove.style.top = best.y - half + 'px';
}
export function updateGroupOutlines(design: Design, activeGroup: string | null): void {
  svg.querySelector('.group-outlines')?.remove();
  const layer = el('g', {
    class: 'group-outlines',
    'pointer-events': 'none',
    'aria-hidden': 'true',
  });
  for (const group of design.groups) {
    const members = design.parts.filter((p) => group.members.includes(p.id));
    if (!members.length) continue;
    const left = Math.min(...members.map((p) => p.x - p.diameter / 2)) - 0.16;
    const top = Math.min(...members.map((p) => p.y - p.diameter / 2)) - 0.16;
    const right = Math.max(...members.map((p) => p.x + p.diameter / 2)) + 0.16;
    const bottom = Math.max(...members.map((p) => p.y + p.diameter / 2)) + 0.16;
    const outline = el('g', {
      class: 'group-outline',
      'data-group-id': group.id,
      'data-active': group.id === activeGroup,
    });
    const geometry = {
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
      rx: 0.25,
      fill: 'none',
      'vector-effect': 'non-scaling-stroke',
    };
    outline.append(
      el('rect', { ...geometry, class: 'group-outline-shadow' }),
      el('rect', { ...geometry, class: 'group-outline-line' }),
    );
    layer.append(outline);
  }
  svg.insertBefore(layer, svg.querySelector('.component'));
}
export function drawControlFace(g: SVGGElement, b: Component) {
  const r = b.diameter / 2;
  g.append(
    el('circle', { r, fill: b.rim, stroke: '#101010', 'stroke-width': 0.035 }),
    el('circle', {
      r: r * faceScale(b.kind),
      fill: b.color,
      stroke: '#ffffff',
      'stroke-opacity': 0.18,
      'stroke-width': 0.022,
    }),
  );
  if (b.kind === 'stick' || b.kind === 'trackball')
    g.append(
      el('ellipse', {
        cx: -r * 0.15,
        cy: -r * 0.17,
        rx: r * 0.22,
        ry: r * 0.13,
        fill: '#fff',
        'fill-opacity': 0.13,
      }),
    );
  if (isDeckControl(b.kind)) {
    g.append(
      el('circle', {
        r,
        fill: 'none',
        stroke: b.rim,
        'stroke-width': 0.035,
        'pointer-events': 'none',
      }),
    );
    if (b.kind === 'spinner')
      g.append(
        el('path', {
          d: 'M0 ' + -r * 0.7 + 'V' + -r * 0.25,
          stroke: b.rim,
          'stroke-width': 0.055,
          'stroke-linecap': 'round',
          'pointer-events': 'none',
        }),
      );
  }

  const legend = legendElement(b, (r * faceScale(b.kind)) / 12);
  if (legend) g.append(legend);
}

// Cabinet stations use the same artwork with separate SVG resource IDs.
export function panelFinish(design: Design, neutral: boolean, prefix = '') {
  const { width: w, depth: h, radius, color, trim } = design.panel;
  const defs = el('defs'),
    clip = el('clipPath', { id: prefix + 'panel-clip' });
  clip.append(el('rect', { width: w, height: h, rx: radius }));
  defs.append(clip);

  const tile = neutral ? undefined : panelPatternTile(design);
  if (tile) {
    const art = el('pattern', {
      id: prefix + 'panel-art-pattern',
      'data-panel-artwork': 'bands',
      patternUnits: 'userSpaceOnUse',
      width: tile.width,
      height: 1,
      patternTransform: tile.transform,
    });
    for (const r of tile.rects)
      art.append(
        el('rect', { x: r.x, width: r.width, height: 1, fill: r.color, 'fill-opacity': r.opacity }),
      );
    defs.append(art);
  }

  const finish = el('g', { id: prefix + 'panel-finish' });

  finish.append(
    el('rect', {
      width: w,
      height: h,
      rx: radius,
      'data-panel-edge': 'true',
      fill: neutral ? '#fff' : tile ? 'url(#' + prefix + 'panel-art-pattern)' : color,
      stroke: neutral ? '#151515' : trim,
      'stroke-width': 0.09,
    }),
  );

  function addDecals() {
    if (!neutral && design.decals?.length) {
      const layer = el('g', {
        'data-panel-decals': 'true',
        'clip-path': 'url(#' + prefix + 'panel-clip)',
        'pointer-events': 'none',
        'aria-hidden': 'true',
      });
      for (const decal of design.decals) {
        const p = decalPrimitive(decal);
        const group = el('g', { 'data-decal': p.id, transform: p.transform });
        group.append(
          el('title', {}, p.label),
          'emoji' in p
            ? el(
                'text',
                {
                  'font-family': EMOJI_FONT,
                  'font-size': p.size,
                  'text-anchor': 'middle',
                  'dominant-baseline': 'central',
                  opacity: p.opacity,
                },
                p.emoji,
              )
            : el('path', { d: p.path, fill: p.color, opacity: p.opacity, 'fill-rule': 'evenodd' }),
        );
        layer.append(group);
      }
      finish.append(layer);
    }
  }
  return { defs, finish, addDecals };
}

export function drawCanvas(
  design: Design,
  selected: string | null,
  activeGroup: string | null,
): void {
  const { width: w, depth: h } = design.panel,
    drill = $('view').value === 'drill',
    clearance = $('view').value === 'clearance',
    neutral = drill || clearance,
    compact = matchMedia('(max-width:780px)').matches,
    pad = Math.max(w, h) * (compact ? 0.13 : 0.065) + 0.32;
  svg.setAttribute('viewBox', [-pad, -pad, w + pad * 2, h + pad * 2].join(' '));
  svg.setAttribute('role', 'group');
  svg.replaceChildren();
  const { defs, finish, addDecals } = panelFinish(design, neutral);
  const pattern = el('pattern', {
    id: 'inch-grid',
    width: 1,
    height: 1,
    patternUnits: 'userSpaceOnUse',
  });
  pattern.append(
    el('path', {
      d: 'M1 0H0V1',
      fill: 'none',
      stroke: neutral ? '#999' : '#fff',
      'stroke-opacity': neutral ? 0.5 : 0.19,
      'stroke-width': 0.018,
    }),
  );
  defs.append(pattern);
  svg.append(defs, finish);
  const imageState = $('image-state');
  const ref = design.panelImage;
  imageState.hidden = !ref;
  imageState.classList.remove('problem');
  if (ref) {
    imageState.textContent = neutral
      ? 'Local image hidden in machining view.'
      : 'Loading local artwork…';
    if (!neutral) {
      const layer = el('g', {
        'data-panel-image': ref.id,
        'clip-path': 'url(#panel-clip)',
        'pointer-events': 'none',
      });
      finish.append(layer);
      void import('./image-assets.mjs')
        .then(({ resolveImage }) => resolveImage(ref))
        .then((data) => {
          if (!layer.isConnected) return;
          if (!data) {
            imageState.textContent =
              'Local artwork missing. Open Image artwork to relink or replace it.';
            imageState.classList.add('problem');
            return;
          }
          layer.append(el('image', { ...panelImageGeometry(ref), href: data }));
          imageState.textContent =
            'Local artwork stored on this device. Use ZIP for a complete backup.';
        })
        .catch((error: unknown) => {
          if (!layer.isConnected) return;
          imageState.textContent =
            'Local artwork unavailable: ' +
            (error instanceof Error ? error.message : String(error));
          imageState.classList.add('problem');
        });
    }
  }
  addDecals();
  if ($('grid').checked)
    svg.append(
      el('rect', {
        width: w,
        height: h,
        fill: 'url(#inch-grid)',
        'clip-path': 'url(#panel-clip)',
        'pointer-events': 'none',
      }),
    );
  const dim = el('g', {
    'data-dimensions': 'true',
    fill: 'var(--ink)',
    stroke: 'var(--ink-2)',
    'stroke-width': 0.025,
    'pointer-events': 'none',
  });
  const offset = pad * 0.5,
    fs = Math.max(w, h) * (compact ? 0.038 : 0.019),
    // Leave room for font descenders outside the dimension line at every scale.
    labelOffset = offset + fs * 0.5;
  dim.append(
    el('path', {
      d:
        'M0 ' +
        -offset +
        'H' +
        w +
        'M0 ' +
        (-offset - 0.13) +
        'v.26M' +
        w +
        ' ' +
        (-offset - 0.13) +
        'v.26M' +
        -offset +
        ' 0V' +
        h +
        'M' +
        (-offset - 0.13) +
        ' 0h.26M' +
        (-offset - 0.13) +
        ' ' +
        h +
        'h.26',
      fill: 'none',
    }),
  );
  dim.append(
    el(
      'text',
      { x: w / 2, y: -labelOffset, 'text-anchor': 'middle', 'font-size': fs, stroke: 'none' },
      shown(w) + ' ' + $('units').value,
    ),
  );
  dim.append(
    el(
      'text',
      {
        transform: 'translate(' + -labelOffset + ' ' + h / 2 + ') rotate(-90)',
        'text-anchor': 'middle',
        'font-size': fs,
        stroke: 'none',
      },
      shown(h) + ' ' + $('units').value,
    ),
  );
  dim.append(
    el(
      'text',
      {
        x: w / 2,
        y: h + pad * 0.55,
        'text-anchor': 'middle',
        'font-size': fs * 0.8,
        stroke: 'none',
      },
      'FRONT / PLAYER',
    ),
  );
  svg.append(dim);
  const checks = planningChecks(design, clearance);
  const { underside, recess, advice, plateReport } = checks;
  for (const b of design.parts) {
    const r = b.diameter / 2,
      hole = b.hole === null ? null : b.hole / 2;
    const face = neutral ? undefined : legendDescription(b);
    const label = face && b.label !== face ? b.label + ', ' + face : b.label;
    const g = el('g', {
      class: 'component',
      'data-id': b.id,
      'data-kind': b.kind,
      'data-selected': b.id === selected,
      transform: 'translate(' + b.x + ' ' + b.y + ')',
      role: 'button',
      tabindex: 0,
      'aria-label':
        label + '. Arrow keys move; F2 edits; D duplicates; Delete or Backspace removes.',
      'aria-keyshortcuts': 'F2 D Delete Backspace Shift+Space',
      'aria-pressed': b.id === selected,
    });
    g.append(
      el('title', {}, b.label + ' — ' + shown(b.x) + ', ' + shown(b.y) + ' ' + $('units').value),
    );
    if (clearance) {
      g.append(
        el('circle', {
          r,
          fill: 'transparent',
          stroke: '#64748b',
          'stroke-dasharray': '.08 .08',
          'stroke-width': 0.025,
        }),
        el('circle', { r: 0.06, fill: '#334155' }),
      );
      const a = advice.find((item) => item.partId === b.id);
      if (a)
        g.append(
          el(
            'text',
            {
              'data-recess-advice': b.id,
              y: -0.12,
              'text-anchor': 'middle',
              'font-size': Math.min(0.35, b.diameter * 0.25),
              'font-weight': 'bold',
              fill: '#92400e',
              stroke: '#fff',
              'stroke-width': 0.03,
              'paint-order': 'stroke',
              'pointer-events': 'none',
            },
            a.marker,
          ),
        );
    } else if (drill) {
      g.append(
        el('circle', {
          r,
          fill: 'transparent',
          stroke: '#b6b6b6',
          'stroke-dasharray': '.09 .08',
          'stroke-width': 0.018,
        }),
      );
      if (hole !== null) {
        g.append(
          el('circle', {
            r: hole,
            fill: 'none',
            stroke: '#111',
            'stroke-width': 0.025,
            'data-opening': 'known',
          }),
          el('path', {
            d: 'M-.17 0h.34M0 -.17v.34',
            fill: 'none',
            stroke: '#111',
            'stroke-width': 0.023,
          }),
        );
      } else {
        g.append(
          el(
            'text',
            {
              'text-anchor': 'middle',
              y: 0.06,
              'font-size': Math.min(0.18, r / 3),
              fill: '#111',
              stroke: 'none',
            },
            'Unknown',
          ),
        );
      }
    } else {
      drawControlFace(g, b);
    }
    const ring = (drill ? planningDiameter(b) / 2 : r) + 0.09;
    g.append(
      el('circle', { class: 'selection', r: ring }),
      el('path', {
        class: 'focus-corners',
        transform: 'scale(' + ring + ')',
        d: 'M-.65 -1H-1V-.65 M.65 -1H1V-.65 M1 .65V1H.65 M-.65 1H-1V.65',
        'pointer-events': 'none',
      }),
    );
    svg.append(g);
  }
  if (clearance) {
    const layer = el('g', {
      'data-clearance-layer': 'true',
      'pointer-events': 'none',
      'aria-hidden': 'true',
    });
    for (const r of underside.rectangles) {
      const g = el('g', { 'data-underside': r.partId, 'data-conflict': r.conflict });
      g.append(
        el('title', {}, r.label + ' — projected clearance, not a cut'),
        el('rect', {
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.depth,
          fill: r.conflict ? '#fecaca' : '#bfdbfe',
          'fill-opacity': 0.55,
          stroke: r.conflict ? '#b91c1c' : '#1d4ed8',
          'stroke-width': 0.035,
          'stroke-dasharray': '.12 .07',
        }),
      );
      layer.append(g);
    }
    for (const p of design.parts)
      if (p.recess) {
        const pocket = el('g', {
          'data-recess-pocket': p.id,
          'data-conflict': recess.affected.has(p.id),
        });
        pocket.append(
          el('title', {}, p.label + ' · planned blind recess, not through-hole'),
          el('circle', {
            cx: recessCenter(p).x,
            cy: recessCenter(p).y,
            r: p.recess.diameter / 2,
            fill: 'none',
            stroke: recess.affected.has(p.id) ? '#b91c1c' : '#92400e',
            'stroke-width': 0.04,
            'stroke-dasharray': '.14 .06',
          }),
          el(
            'text',
            {
              x: recessCenter(p).x,
              y: recessCenter(p).y + 0.23,
              'text-anchor': 'middle',
              'font-size': 0.15,
              fill: '#92400e',
            },
            'P ' + shown(p.recess.depth) + ' ' + $('units').value,
          ),
        );
        layer.append(pocket);
      }
    const panelPockets = panelPocketProjection(design);
    for (const p of design.pockets ?? []) {
      const stroke = panelPockets.conflicts.has(p.id) ? '#b91c1c' : '#92400e';
      const g = el('g', {
        'data-panel-pocket': p.id,
        'data-conflict': panelPockets.conflicts.has(p.id),
      });
      g.append(
        el('title', {}, p.label + ' planned blind pocket'),
        el('rect', {
          x: p.x - p.width / 2,
          y: p.y - p.height / 2,
          width: p.width,
          height: p.height,
          rx: p.radius,
          fill: 'none',
          stroke,
          'stroke-width': 0.04,
          'stroke-dasharray': '.14 .06',
        }),
        el(
          'text',
          {
            x: p.x,
            y: p.y + p.height / 2 - 0.12,
            'text-anchor': 'middle',
            'font-size': 0.15,
            fill: stroke,
          },
          'P ' + shown(p.depth) + ' ' + $('units').value,
        ),
      );
      layer.append(g);
    }
    for (const p of plateReport.plates) {
      const stroke = p.conflict ? '#b91c1c' : '#475569',
        g = el('g', { 'data-plate': p.partId, 'data-conflict': p.conflict });
      g.append(
        el('title', {}, p.label + ' mounting plate, hardware only; not a cut'),
        el('polygon', {
          points: p.points.map((point) => point.join(',')).join(' '),
          fill: 'none',
          stroke,
          'stroke-width': 0.045,
          'stroke-dasharray': '.22 .08',
        }),
        el(
          'text',
          { x: p.x, y: p.y, 'font-size': 0.16, 'text-anchor': 'middle', fill: stroke },
          'PLATE',
        ),
      );
      layer.append(g);
    }
    svg.insertBefore(layer, svg.querySelector('.component'));
  }
  if (drill || clearance) {
    const mountLayer = el('g', { 'pointer-events': 'none', 'aria-hidden': 'true' });
    for (const m of projectedMounts(design)) {
      if ((m.hole.kind === 'blind') !== clearance) continue;
      const stroke = recess.affected.has(m.partId) ? '#b91c1c' : clearance ? '#92400e' : '#111';
      const g = el('g', { 'data-mount': m.partId + ':' + m.index });
      g.append(
        el('title', {}, m.label + ' ' + m.hole.kind),
        (() => {
          const style = {
            fill: 'none',
            stroke,
            'stroke-width': 0.025,
            ...(clearance ? { 'stroke-dasharray': '.08 .04' } : {}),
          };
          const path = mountingPath(m);
          return path === undefined
            ? el('circle', { cx: m.x, cy: m.y, r: m.hole.diameter / 2, ...style })
            : el('path', { d: path, ...style });
        })(),
      );
      if (m.hole.kind === 'blind')
        g.append(
          el(
            'text',
            { x: m.x, y: m.y - 0.12, 'text-anchor': 'middle', 'font-size': 0.12, fill: stroke },
            'B ' + shown(m.hole.depth) + ' ' + $('units').value,
          ),
        );
      mountLayer.append(g);
    }
    svg.append(mountLayer);
  }
  updateGroupOutlines(design, activeGroup);
  renderWarnings(design, clearance, drill, checks);
}

function planningChecks(design: Design, clearance: boolean) {
  const issues = inspectDesign(design);
  const underside = undersideProjection(design);
  const recess = machiningProjection(design);
  const advice = clearance ? recessAdvisories(design) : [];
  const plateReport = plateProjection(design);
  const showUndersideChecks =
    clearance || underside.rectangles.length > 0 || plateReport.plates.length > 0;
  const references = [
    ...hardwareReferenceWarnings(design),
    ...deckPlanningWarnings(design),
    ...deckReferenceWarnings(design),
  ];
  return { issues, underside, recess, advice, plateReport, showUndersideChecks, references };
}
export function renderWarnings(
  design: Design,
  clearance = false,
  drill = false,
  checks = planningChecks(design, clearance),
) {
  const { issues, underside, recess, advice, plateReport, showUndersideChecks, references } =
    checks;
  const warnings = $('warnings');
  warnings.dataset['layout'] = String(issues.length);
  warnings.dataset['hardware'] = String(references.length);
  warnings.replaceChildren();
  warnings.classList.toggle(
    'problem',
    issues.length > 0 ||
      references.length > 0 ||
      advice.length > 0 ||
      recess.warnings.length > 0 ||
      plateReport.warnings.length > 0 ||
      (showUndersideChecks &&
        (underside.warnings.length > 0 || underside.missing > 0 || underside.unknownHeight > 0)),
  );
  if (issues.length || references.length) {
    warnings.append(
      document.createTextNode(
        issues.length +
          (design.version !== 1 ? ' layout geometry warning' : ' visible-layout warning') +
          (issues.length === 1 ? '' : 's') +
          (references.length ? ' · ' + references.length + ' hardware reference notice(s)' : ''),
      ),
    );
    const list = document.createElement('ul');
    for (const issue of [...issues, ...references]) {
      const li = document.createElement('li');
      li.textContent = issue;
      list.append(li);
    }
    warnings.append(list);
  } else
    warnings.textContent = design.parts.length
      ? 'No visible overlaps or edge conflicts. Full installed hardware clearance is not verified.'
      : 'No controls placed. Review any remaining pocket geometry separately.';
  const unreferenced = design.parts.filter((p) => !p.hardwareProfileId && !p.deckReference).length;
  if (unreferenced) {
    const note = document.createElement('p');
    note.textContent =
      'Unreferenced controls: ' + unreferenced + '. Verify actual hardware before cutting.';
    warnings.append(note);
  }
  if (design.clearances) {
    const target = document.createElement('div'),
      unit = units();
    target.dataset['clearanceReview'] = 'true';
    target.textContent = 'Checking planning clearances…';
    warnings.append(target);
    void import('./clearance-dialog.mjs')
      .then(({ renderClearanceReport }) => renderClearanceReport(target, design, unit))
      .catch(() => {
        target.textContent = 'Planning clearance checks unavailable.';
      });
  }
  if (
    recess.warnings.length ||
    (clearance && (design.pockets?.length ?? 0) > 0) ||
    (clearance &&
      design.parts.some(
        (p) => p.recess !== undefined || p.mounts?.some((m) => m.kind === 'blind') === true,
      )) ||
    (drill && design.parts.some((p) => p.mounts?.some((m) => m.kind === 'through')))
  ) {
    const note = document.createElement('p');
    note.textContent =
      'Mounting and recess checks. P = pocket depth; B = blind hole depth. Neither is a through-cut. Verify hardware seating and material.';
    const list = document.createElement('ul');
    const messages = [
      ...recess.warnings,
      ...(clearance
        ? (design.pockets ?? []).map(
            (p) =>
              p.label +
              ': ' +
              shown(p.width) +
              ' × ' +
              shown(p.height) +
              ' ' +
              $('units').value +
              ', radius ' +
              shown(p.radius) +
              ', depth ' +
              shown(p.depth) +
              ', remaining ' +
              shown(design.panel.thickness - p.depth) +
              ' ' +
              $('units').value +
              ' (arithmetic only).',
          )
        : []),
      ...projectedMounts(design)
        .filter((m) => (clearance ? m.hole.kind === 'blind' : drill && m.hole.kind === 'through'))
        .map(
          (m) =>
            m.label +
            ': ' +
            m.hole.kind +
            (m.hole.slot ? ', width ' : ', diameter ') +
            shown(m.hole.diameter) +
            ' ' +
            $('units').value +
            (m.hole.slot
              ? ', overall length ' +
                shown(m.hole.slot.length) +
                ' ' +
                $('units').value +
                ', angle ' +
                m.hole.slot.angle +
                '°'
              : '') +
            (m.hole.kind === 'blind'
              ? ', depth ' + shown(m.hole.depth) + ' ' + $('units').value
              : '') +
            '.',
        ),
      ...(clearance
        ? design.parts.flatMap((p) =>
            p.recess
              ? [
                  p.label +
                    ': diameter ' +
                    shown(p.recess.diameter) +
                    ' ' +
                    $('units').value +
                    (p.recess.offset
                      ? ', center X ' +
                        shown(recessCenter(p).x) +
                        ', Y ' +
                        shown(recessCenter(p).y) +
                        ' ' +
                        $('units').value
                      : '') +
                    ', depth ' +
                    shown(p.recess.depth) +
                    ' ' +
                    $('units').value +
                    ', remaining material ' +
                    shown(design.panel.thickness - p.recess.depth) +
                    ' ' +
                    $('units').value +
                    '.',
                ]
              : [],
          )
        : []),
    ];
    for (const message of messages) {
      const li = document.createElement('li');
      li.textContent = message;
      list.append(li);
    }
    warnings.append(note, list);
  }
  if (showUndersideChecks) {
    const summary = document.createElement('p');
    summary.textContent = undersideCoverage(design);
    warnings.append(summary);
    if (clearance) {
      const note = document.createElement('p');
      note.textContent =
        'Only referenced hardware has thickness advisories. No marker does not establish fit.';
      warnings.append(note);
    }
    if (advice.length) {
      const title = document.createElement('p');
      title.textContent =
        'Recess advisories (R = minimum reduction, ? = verify, ! = too thin; millimeters). Not cuts.';
      const list = document.createElement('ul');
      for (const a of advice) {
        const item = document.createElement('li');
        item.textContent = a.message;
        list.append(item);
      }
      warnings.append(title, list);
    }
    if (plateReport.plates.length) {
      const note = document.createElement('p');
      note.textContent =
        'Mounting plates are projected hardware outlines, not cuts. Installed plane, fastener seating and service clearance remain unverified.';
      warnings.append(note);
    }
    if (underside.warnings.length || plateReport.warnings.length) {
      const list = document.createElement('ul');
      for (const warning of [...underside.warnings, ...plateReport.warnings]) {
        const item = document.createElement('li');
        item.textContent = warning;
        list.append(item);
      }
      warnings.append(list);
    }
  }
}
