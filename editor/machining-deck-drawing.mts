import { customLayer } from './cabinet-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { el, readout } from './dom.mjs';
import type { DeckMachiningControlPlan, DeckMachiningPlan } from './machining-deck-model.mjs';
import { machiningMeasure } from './machining-model.mjs';
import { Geo } from './outline-math.mjs';
import type { Unit } from './plan-document.mjs';

export function renderTopSvg(
  cabinet: Cabinet,
  plan: DeckMachiningPlan,
  selectedKey: string,
  previewing: boolean,
  onSelect: (key: string) => void,
): SVGSVGElement {
  const l = cabinet.players;
  const custom = !cabinet.mount && customLayer(cabinet, 'top') ? cabinet.geometry : undefined;
  const w = l?.width ?? null;
  const d = l?.depth ?? null;
  let minX = 0,
    minY = 0,
    maxX = w ?? 0,
    maxY = d ?? 0,
    has = w !== null && d !== null && w > 0 && d > 0;

  const grow = (x0: number, y0: number, x1: number, y1: number) => {
    if (![x0, y0, x1, y1].every(Number.isFinite)) return;
    if (!has) {
      minX = x0;
      minY = y0;
      maxX = x1;
      maxY = y1;
      has = true;
    } else {
      minX = Math.min(minX, x0);
      minY = Math.min(minY, y0);
      maxX = Math.max(maxX, x1);
      maxY = Math.max(maxY, y1);
    }
  };
  if (custom && w !== null) {
    const b = Geo.bounds(custom.top);
    if (b.w > 0 && b.h > 0) grow(w / 2 + b.x, b.y, w / 2 + b.x + b.w, b.y + b.h);
  }
  for (const p of plan.pockets)
    grow(p.x - p.width / 2, p.y - p.height / 2, p.x + p.width / 2, p.y + p.height / 2);
  for (const r of plan.controls) {
    if (r.x !== null && r.u !== null) {
      const rad = Math.max(r.visibleDiameter ?? 0, r.hole ?? 0) / 2;
      grow(r.x - rad, r.u - rad, r.x + rad, r.u + rad);
    }
    if (r.recess) {
      const rr = r.recess.diameter / 2;
      grow(r.recess.x - rr, r.recess.u - rr, r.recess.x + rr, r.recess.u + rr);
    }
    for (const box of [r.plate, r.underside]) {
      if (!box) continue;
      const rad = Math.hypot(box.width, box.depth) / 2;
      grow(box.x - rad, box.u - rad, box.x + rad, box.u + rad);
    }
    for (const h of r.mounts?.holes ?? []) {
      const rad = (h.slot ? h.slot.length : h.diameter) / 2;
      grow(h.x - rad, h.u - rad, h.x + rad, h.u + rad);
    }
  }
  if (!has || maxX <= minX || maxY <= minY) {
    minX = minY = 0;
    maxX = 24;
    maxY = 12;
  }

  const s = Math.max((maxX - minX) / 560, (maxY - minY) / 320, 1 / 560);
  const pad = Math.max(0.5, 10 * s);
  const svg = el('svg', {
    id: 'dm-plan-svg',
    role: 'img',
    'aria-label':
      'Player deck machining top view. Rear edge at top, player edge at bottom. Click any control to inspect or edit it.',
    viewBox: [minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2 + 22 * s]
      .map((n) => Number(n.toFixed(4)))
      .join(' '),
    'stroke-width': Number((1.3 * s).toFixed(4)),
    'font-family': 'sans-serif',
  });
  const dash = (a: number, b: number) => a * s + ' ' + b * s;
  const rotBox = (
    cx: number,
    cy: number,
    bw: number,
    bh: number,
    ang: number,
    attrs: Record<string, string | number>,
  ) =>
    el('rect', {
      x: cx - bw / 2,
      y: cy - bh / 2,
      width: bw,
      height: bh,
      transform: 'rotate(' + ang + ' ' + cx + ' ' + cy + ')',
      ...attrs,
    });

  if (custom && w !== null) {
    const g = el('g', { transform: 'translate(' + w / 2 + ' 0)' });
    g.append(
      el('path', {
        d: Geo.path(custom.top),
        'data-deck-outline': 'custom',
        fill: '#e3e9ef',
        stroke: '#465970',
      }),
    );
    svg.append(g);
  } else if (w !== null && d !== null && w > 0 && d > 0) {
    svg.append(
      el('rect', {
        x: 0,
        y: 0,
        width: w,
        height: d,
        'data-deck-outline': 'rect',
        fill: '#e3e9ef',
        stroke: '#465970',
      }),
    );
  }

  for (const p of plan.pockets) {
    svg.append(
      el('rect', {
        x: p.x - p.width / 2,
        y: p.y - p.height / 2,
        width: p.width,
        height: p.height,
        rx: p.radius,
        fill: '#ffce7c',
        'fill-opacity': '0.82',
        stroke: '#99530a',
        'data-pocket': p.id,
      }),
    );
  }

  for (const r of plan.controls) {
    if (r.underside)
      svg.append(
        rotBox(
          r.underside.x,
          r.underside.u,
          r.underside.width,
          r.underside.depth,
          r.underside.angle,
          {
            fill: 'none',
            stroke: '#0f766e',
            'stroke-dasharray': dash(4, 3),
          },
        ),
      );
    if (r.recess)
      svg.append(
        el('circle', {
          cx: r.recess.x,
          cy: r.recess.u,
          r: r.recess.diameter / 2,
          fill: '#ffce7c',
          'fill-opacity': '0.85',
          stroke: '#99530a',
        }),
      );
    if (r.plate)
      svg.append(
        rotBox(r.plate.x, r.plate.u, r.plate.width, r.plate.depth, r.plate.angle, {
          fill: 'none',
          stroke: '#1c5cac',
          'stroke-dasharray': dash(3, 2),
        }),
      );
    for (const h of r.mounts?.holes ?? []) {
      const style =
        h.kind === 'through'
          ? { fill: '#ffffff', stroke: '#334155' }
          : { fill: '#c4b5fd', stroke: '#5b21b6' };
      svg.append(
        h.slot
          ? rotBox(h.x, h.u, h.slot.length, h.diameter, h.slot.angle, {
              rx: h.diameter / 2,
              ...style,
            })
          : el('circle', { cx: h.x, cy: h.u, r: h.diameter / 2, ...style }),
      );
    }
  }

  for (const [i, r] of plan.controls.entries()) {
    if (r.x === null || r.u === null) continue;
    const g = el('g', {
      'data-control-key': r.key,
      'data-control-state': r.state,
      style: 'cursor:pointer',
    });
    const visR = (r.visibleDiameter ?? 0) / 2;
    const holeR = (r.hole ?? 0) / 2;
    const outerR = Math.max(visR, holeR, 0.35);
    if (visR > 0)
      g.append(
        el('circle', {
          cx: r.x,
          cy: r.u,
          r: visR,
          fill: r.hole === null ? '#ffffff' : 'none',
          'fill-opacity': r.hole === null ? '0.28' : '0',
          stroke: '#64748b',
          'stroke-dasharray': dash(2.5, 2),
        }),
      );
    if (holeR > 0)
      g.append(
        el('circle', {
          cx: r.x,
          cy: r.u,
          r: holeR,
          fill: '#ffffff',
          stroke: r.state === 'conflict' ? '#b91c1c' : '#155c2a',
          'stroke-width': 1.6 * s,
        }),
      );
    if (r.state === 'conflict')
      g.append(
        el('circle', {
          cx: r.x,
          cy: r.u,
          r: outerR + 2.2 * s,
          fill: 'none',
          stroke: '#dc2626',
          'stroke-dasharray': dash(3, 2),
          'stroke-width': 1.8 * s,
        }),
      );
    if (r.key === selectedKey)
      g.append(
        el('circle', {
          cx: r.x,
          cy: r.u,
          r: outerR + 4 * s,
          fill: 'none',
          stroke: previewing ? '#b45309' : '#036953',
          'stroke-width': 2.8 * s,
          ...(previewing ? { 'stroke-dasharray': dash(4, 2) } : {}),
        }),
      );
    const fs = Math.min(18 * s, Math.max(9 * s, outerR * 0.85));
    g.append(
      el(
        'text',
        {
          x: r.x,
          y: r.u + fs * 0.35,
          'text-anchor': 'middle',
          'font-size': fs,
          'font-weight': 'bold',
          stroke: 'none',
          fill: '#153655',
          'pointer-events': 'none',
        },
        String(i + 1),
      ),
    );
    g.addEventListener('click', () => onSelect(r.key));
    svg.append(g);
  }

  for (const st of l?.stations ?? []) {
    if (st.x === null || st.up === null) continue;
    svg.append(
      el(
        'text',
        {
          x: st.x,
          y: Math.max(minY + 11 * s, st.up - 2.4),
          'text-anchor': 'middle',
          'font-size': 11 * s,
          'font-weight': '600',
          stroke: 'none',
          fill: '#1e3a5f',
          'pointer-events': 'none',
        },
        st.label + (st.angle !== null && st.angle !== 0 ? ' (' + readout(st.angle, 1) + '°)' : ''),
      ),
    );
  }
  svg.append(
    el(
      'text',
      {
        x: (minX + maxX) / 2,
        y: maxY + 16 * s,
        'text-anchor': 'middle',
        'font-size': 13 * s,
        'font-weight': 'bold',
        stroke: 'none',
        fill: '#223d59',
      },
      'PLAYER EDGE',
    ),
  );
  return svg;
}

export function renderSectionSvg(
  cabinet: Cabinet,
  row: DeckMachiningControlPlan | undefined,
  plan: DeckMachiningPlan,
  unit: Unit,
): SVGSVGElement {
  const fmt = machiningMeasure(unit);
  const stock = cabinet.players?.thickness ?? null;
  const svg = el('svg', {
    id: 'dm-section-svg',
    role: 'img',
    'aria-label':
      'Cross-section schematic showing deck thickness, underside cut depth, remaining web, and mounting plate.',
    viewBox: '0 0 540 108',
    'font-family': 'sans-serif',
  });
  const topY = 18,
    stockH = 48,
    botY = 66,
    left = 36,
    midX = 270;
  svg.append(
    el('rect', {
      x: left,
      y: topY,
      width: 468,
      height: stockH,
      fill: stock !== null ? '#a2b6ce' : '#cbd5e1',
      stroke: '#334155',
      'stroke-width': 1.2,
      ...(stock === null ? { 'stroke-dasharray': '5 4' } : {}),
    }),
  );

  const pocket = row?.coveringPocketId
    ? plan.pockets.find((p) => p.id === row.coveringPocketId)
    : undefined;
  const cutDepth = row?.recess?.depth ?? pocket?.depth ?? null;
  const cutLabel = row?.recess
    ? 'Recess ' + fmt(row.recess.depth)
    : pocket
      ? 'Pocket ' + fmt(pocket.depth)
      : null;

  if (cutDepth !== null) {
    const ratio = stock && stock > 0 ? Math.min(1, cutDepth / stock) : 0.45;
    const bad = stock !== null && cutDepth >= stock - 1e-9;
    const h = Math.max(8, stockH * ratio);
    svg.append(
      el('rect', {
        x: midX - 105,
        y: botY - h,
        width: 210,
        height: h,
        fill: bad ? '#fecaca' : '#ffce7c',
        stroke: bad ? '#b91c1c' : '#99530a',
        'stroke-width': 1.2,
      }),
    );
  }
  if (row?.hole != null) {
    svg.append(
      el('rect', {
        x: midX - 42,
        y: topY - 1,
        width: 84,
        height: stockH + 2,
        fill: '#ffffff',
        stroke: '#155c2a',
        'stroke-width': 1.4,
      }),
    );
  }
  const blind = row?.mounts?.holes.find((h) => h.kind === 'blind' && h.depth !== null);
  if (blind?.depth != null) {
    const ratio = stock && stock > 0 ? Math.min(1, blind.depth / stock) : 0.4;
    const bad = stock !== null && blind.depth >= stock - 1e-9;
    const mh = Math.max(8, stockH * ratio);
    svg.append(
      el('rect', {
        x: midX + 122,
        y: botY - mh,
        width: 14,
        height: mh,
        fill: bad ? '#fecaca' : '#c4b5fd',
        stroke: bad ? '#b91c1c' : '#5b21b6',
        'stroke-width': 1.2,
      }),
    );
  }
  if (row?.plate) {
    const ph =
      row.plate.thickness != null && stock && stock > 0
        ? Math.max(6, Math.min(18, (row.plate.thickness / stock) * stockH))
        : 8;
    const cutRatio =
      cutDepth !== null ? (stock && stock > 0 ? Math.min(1, cutDepth / stock) : 0.45) : 0;
    const py = cutDepth !== null ? botY - Math.max(8, stockH * cutRatio) : botY;
    svg.append(
      el('rect', {
        x: midX - 120,
        y: py,
        width: 240,
        height: ph,
        fill: '#dbeafe',
        stroke: '#1c5cac',
        'stroke-width': 1.2,
        ...(row.plate.thickness == null ? { 'stroke-dasharray': '4 3' } : {}),
      }),
    );
  }
  const bottomText = [
    cutLabel,
    row?.localThickness != null ? 'Remaining web: ' + fmt(row.localThickness) : null,
    row?.plate
      ? 'Plate: ' +
        (row.plate.thickness != null ? fmt(row.plate.thickness) + ' thick' : 'thickness unknown')
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  svg.append(
    el(
      'text',
      { x: left, y: 12, 'font-size': 11, 'font-weight': '600', fill: '#153655' },
      'Stock: ' +
        (stock !== null ? fmt(stock) : 'Unknown') +
        ' · Bore: ' +
        (row?.hole != null ? 'Ø ' + fmt(row.hole) : 'Unmeasured'),
    ),
    el(
      'text',
      { x: left, y: 98, 'font-size': 11, fill: '#1e3a5f' },
      bottomText || 'No underside recess, pocket, or plate entered for this control.',
    ),
  );
  return svg;
}
