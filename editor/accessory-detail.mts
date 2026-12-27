import { casterSweep, coverFit } from './accessory-geometry.mjs';
import { accessoryCuts, panelMounted, type Accessory } from './accessory-model.mjs';
import { escapeText, measurements, table, type Unit } from './plan-document.mjs';

// The same small measured drawings are used by the inspector and the offline plan.
// Only validated, numeric data and fixed labels are interpolated in SVG.
function plot(label: string, width: number, height: number, shapes: string) {
  const scale = 180 / Math.max(0.01, width, height * 1.25);
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label}" viewBox="-100 -80 200 160" width="100%"><g transform="scale(${scale})" stroke-width="${1.35 / scale}" fill="none" stroke="currentColor" stroke-linejoin="round">${shapes}</g></svg>`;
}

function rect(x: number, y: number, w: number, h: number, style = '') {
  return `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" ${style}/>`;
}
const wash = 'fill="currentColor" fill-opacity=".12"';
const accent = 'stroke="var(--detail,#006659)" fill="var(--detail,#006659)" fill-opacity=".25"';

function wheelDiagram(p: Accessory, angle: number) {
  const { wheel, pedal, pivot, access } = casterSweep(p);
  if (!pivot || (!wheel && !pedal)) return '';
  const r = Math.max(wheel ?? 0, pedal ?? 0, access ?? 0);
  const w = 2 * Math.max((p.width ?? 0) / 2, Math.abs(pivot.x) + r),
    h = 2 * Math.max((p.height ?? 0) / 2, Math.abs(pivot.y) + r);
  const dash = Math.max(w, h) / 45;
  const orbit = (radius: number | null, pattern: string) =>
    radius
      ? `<circle cx="0" cy="0" r="${radius}" style="fill:none" stroke-dasharray="${pattern}"/>`
      : '';
  const plate = p.width && p.height ? rect(0, 0, p.width, p.height, wash) : '';
  const tread =
    wheel && p.trail != null && p.wheelDiameter && p.wheelWidth
      ? rect(p.trail, 0, p.wheelDiameter, p.wheelWidth, accent) +
        `<path d="M${p.trail} ${-p.wheelWidth / 2}v${p.wheelWidth}" />`
      : '';
  const foot =
    pedal && p.pedalTip && p.pedalWidth
      ? `<path d="M${p.pedalTip} ${-p.pedalWidth / 2}v${p.pedalWidth}M0 0H${p.pedalTip}" stroke="var(--amber,#975400)"/>`
      : '';
  return plot(
    'Caster from above, player at bottom',
    w,
    h,
    plate +
      `<g transform="translate(${pivot.x} ${pivot.y})">${orbit(wheel, 'none')}${orbit(pedal, String(dash * 2))}${orbit(access, String(dash))}
    <g transform="rotate(${angle})">${tread}${foot}</g><circle r="${dash}" style="fill:currentColor"/></g>`,
  );
}

function coverDiagram(p: Accessory, step: number) {
  const {
    width: w,
    height: h,
    openingWidth: a,
    openingHeight: b,
    removal,
    pull,
    depth,
    inset,
    projection,
  } = p;
  if (!w || !h || !a || !b) return '';
  const move = pull ?? 0,
    dist = (move * step) / 100;
  const dx = removal === 'left' ? -1 : removal === 'right' ? 1 : 0;
  const dy = removal === 'up' ? -1 : removal === 'down' ? 1 : 0;
  const faceWidth = Math.max(w, a) + move * Math.abs(dx);
  const faceHeight = Math.max(h, b) + move * Math.abs(dy);
  const tick = Math.max(faceWidth, faceHeight) / 40;
  const holes = accessoryCuts(p)
    .filter((q) => q.kind === 'fastener')
    .map((q) => `<circle cx="${q.x}" cy="${-q.y}" r="${q.width / 2}" style="fill:currentColor"/>`)
    .join('');
  const side = !(dx || dy) && depth !== null && inset !== null && projection !== null;
  const direction = removal === 'out' ? 1 : -1;
  const extent = side ? depth + projection + move : 0;
  const gap = side ? tick * 6 : 0;
  const front = `<g transform="translate(${(-dx * move) / 2} ${(-dy * move) / 2 - (extent + gap) / 2})">${rect(0, 0, a, b, `stroke-dasharray="${tick}"`)}${rect(dx * dist, dy * dist, w, h, wash)}${holes}</g>`;
  if (!side) return plot('Cover, opening and fastener pattern', faceWidth, faceHeight, front);
  // Section below the face view. Outward travel is down on the page.
  const y =
    faceHeight + gap + depth + Math.max(0, -direction * move) - (extent + gap + faceHeight) / 2;
  const sides = Math.max(w, a) / 2 + tick * 4;
  const ref = y + inset;
  const section =
    `<path d="M${-sides} ${ref}H${-a / 2} M${a / 2} ${ref}H${sides}"/>` +
    rect(0, y + (projection - depth) / 2 + direction * dist, w, projection + depth, accent);
  return plot(
    'Cover, opening, fasteners and side section',
    sides * 2,
    faceHeight + gap + extent + 2 * inset,
    front + section,
  );
}

function display(p: Accessory, unit: Unit, step: number) {
  const m = measurements(unit).length;
  if (p.kind === 'caster') {
    const { wheel, pedal, access } = casterSweep(p);
    return {
      svg: wheelDiagram(p, step),
      summary:
        'Wheel sweep radius ' +
        m(wheel) +
        (p.brake === 'none'
          ? ' · No lock'
          : ' · Pedal ' + m(pedal) + ' · With brake access ' + m(access)),
      guide:
        'Top view, player below. Dot marks the pivot, solid ring the tread sweep. Dashes show pedal and access where measured. Check the fork and brake orientation in person.',
    };
  }
  const fit = coverFit(p);
  return {
    svg: coverDiagram(p, step),
    summary:
      'Overlap per edge, across / up ' +
      m(fit.horizontal) +
      ' / ' +
      m(fit.vertical) +
      ' · Fastener web ' +
      m(fit.web) +
      (p.removal === 'out' ? ' · Withdrawal to face ' + m(fit.travel) : ''),
    guide:
      'Dashes mark the centered opening. Dots locate fasteners. For out or in travel, the lower section shows the full depth envelope with outward below. Check actual retention separately.',
  };
}

export function previewHardware(host: HTMLElement, p: Accessory, unit: Unit) {
  const caster = p.kind === 'caster';
  if (!host.childElementCount) {
    const label = document.createElement('label'),
      input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = caster ? '360' : '100';
    input.value = caster ? '45' : '0';
    input.id = 'acc-motion';
    input.style.width = '100%';
    label.append(document.createElement('span'), input);
    host.append(
      document.createElement('p'),
      document.createElement('div'),
      label,
      document.createElement('p'),
    );
  }
  const [summary, graph, label, guide] = host.children;
  const input = host.querySelector('input');
  if (!summary || !graph || !label?.firstElementChild || !guide || !input) return;
  const title = label.firstElementChild;
  function draw() {
    const step = Number(input?.value);
    const { svg, summary: line, guide: note } = display(p, unit, step);
    if (!summary || !graph || !(label instanceof HTMLElement) || !guide || !input) return;
    summary.textContent = line;
    graph.replaceChildren();
    label.hidden =
      !svg ||
      (!caster &&
        (!p.pull ||
          (['in', 'out'].includes(p.removal) &&
            (p.projection === null || p.depth === null || p.inset === null))));
    if (svg) graph.append(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement);
    guide.textContent = svg
      ? note
      : caster
        ? 'Enter both pivot offsets and wheel or pedal measurements for a drawing.'
        : 'Enter cover and opening dimensions for a drawing.';
    title.textContent = caster
      ? 'Turn preview · ' + step + '°'
      : 'Withdrawal preview · ' + step + '%';
    input.setAttribute('aria-valuetext', step + (caster ? '°' : '%'));
  }
  input.oninput = draw;
  draw();
}

export function hardwareFigures(rows: Accessory[], unit: Unit) {
  const m = measurements(unit).length;
  const pair = (x?: number | null, y?: number | null) => m(x ?? null) + ' / ' + m(y ?? null);
  const casters = rows.filter((p) => p.kind === 'caster' && p.face === 'base');
  const covers = rows.filter((p) => p.kind === 'panel' && p.mount === 'opening' && panelMounted(p));
  const figures = [...casters, ...covers]
    .map((p) => {
      const { svg, summary, guide } = display(p, unit, p.kind === 'caster' ? 45 : 100);
      return svg
        ? '<figure>' +
            svg +
            '<figcaption>' +
            escapeText(name(p) + ' · ' + summary + '. ' + guide) +
            '</figcaption></figure>'
        : '';
    })
    .join('');
  function name(p: Accessory) {
    return rows.indexOf(p) + 1 + ' · ' + p.label;
  }
  return (
    table(
      'Wheel sweep · from mounting center, positive right and toward player',
      ['Part', 'Pivot across / forward', 'Wheel Ø / tread', 'Trail', 'Pedal tip / width', 'Radii'],
      casters.map((p) => [
        name(p),
        pair(p.pivotX, p.pivotY),
        pair(p.wheelDiameter, p.wheelWidth),
        m(p.trail ?? null),
        p.brake === 'none' ? 'No lock' : pair(p.pedalTip, p.pedalWidth),
        display(p, unit, 0).summary,
      ]),
    ) +
    table(
      'Access covers · centered openings',
      ['Part', 'Minimum overlap / web', 'Measured fit', 'Retention'],
      covers.map((p) => [
        name(p),
        pair(p.seatMin, p.webMin),
        display(p, unit, 0).summary,
        p.retention.trim() || 'Unknown',
      ]),
    ) +
    (figures ? '<div class="views">' + figures + '</div>' : '')
  );
}
