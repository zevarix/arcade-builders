import { el } from './dom.mjs';
import { button, node } from './legend-elements.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { leadName, pinName, type TraceGroup, type TraceLead } from './assembly-trace-model.mjs';

const trace = 'var(--tr-accent)',
  ink = 'var(--ink)',
  soft = 'var(--ink-2)',
  fine = 'var(--line-2)';
const directions = new Map([
  ['Up', { x: 0, y: -1, arrow: '↑' }],
  ['Down', { x: 0, y: 1, arrow: '↓' }],
  ['Right', { x: 1, y: 0, arrow: '→' }],
  ['Left', { x: -1, y: 0, arrow: '←' }],
]);
const text = (x: number, y: number, value: string, size = 14, fill = ink, anchor = 'middle') =>
  el('text', { x, y, 'text-anchor': anchor, 'font-size': size, fill, 'font-weight': 600 }, value);
const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  rx: number,
  fill: string,
  stroke = 'none',
) => el('rect', { x, y, width, height, rx, fill, stroke });
const dot = (cx: number, cy: number, r: number, fill: string, stroke = 'none', width = 1.5) =>
  el('circle', { cx, cy, r, fill, stroke, 'stroke-width': width });

function gradients(key: string) {
  const defs = el('defs');
  const plate = el('linearGradient', { id: 'tr-plate-' + key, x2: '.8', y2: '1' });
  const ball = el('radialGradient', { id: 'tr-ball-' + key, cx: '.32', cy: '.22', r: '.78' });
  const cap = el('linearGradient', { id: 'tr-cap-' + key, x2: 0, y2: 1 });
  const stop = (color: string, offset: number) => el('stop', { 'stop-color': color, offset });
  plate.append(stop('var(--panel)', 0), stop('var(--card)', 1));
  ball.append(stop('#ffeba2', 0), stop('#edac37', 0.34), stop('#8a4916', 1));
  cap.append(stop('#46637a', 0), stop('#233647', 1));
  defs.append(plate, ball, cap);
  return defs;
}

interface Point {
  x: number;
  y: number;
}
type Interactive = (lead: TraceLead, kind: string) => SVGGElement;
const pinAt = (n: number) => ({ x: n <= 20 ? 704 : 824, y: 58 + (n <= 20 ? n - 1 : 40 - n) * 17 });
function pinOwner(group: TraceGroup, lead: TraceLead, n: number) {
  return n === lead.pico
    ? lead
    : group.leads.find((l) => l.board === lead.board && l.pico === n && !l.link?.via);
}

// Five rows around the selected pin, in the same orientation as the overview.
function pinDetail(
  group: TraceGroup,
  lead: TraceLead,
  index: number,
  select: (l: TraceLead) => void,
) {
  const detail = node('details', 'tr-pins');
  const bank = node('div', 'tr-bank');
  detail.dataset['group'] = group.id;
  detail.append(
    node('summary', '', 'Pico pin detail · ' + group.name.replace('Dock · ', '')),
    node('p', '', 'Component side · USB at top'),
    bank,
  );
  if (!lead.board || !lead.pico) return detail;
  const first = Math.min(16, Math.max(1, Math.min(lead.pico, 41 - lead.pico) - 2));
  for (let row = first; row < first + 5; row++) {
    for (const n of [row, 41 - row]) {
      const pin = lead.board.terminals[n - 1];
      if (!pin) continue;
      const label = pin.gpio ? n + ' · ' + pin.gpio : pin.label;
      const owner = pinOwner(group, lead, n);
      if (!owner) {
        bank.append(node('span', '', label));
        continue;
      }
      const pick = button('', () => select(owner));
      pick.dataset['traceKey'] = 'detail-' + index + '-' + owner.target.id;
      pick.setAttribute('aria-pressed', String(owner === lead));
      pick.append(node('strong', '', label), node('span', '', leadName(owner)));
      bank.append(pick);
    }
  }
  return detail;
}

function drawPico(
  svg: SVGSVGElement,
  group: TraceGroup,
  lead: TraceLead,
  interactive: Interactive,
) {
  if (!lead.board || !lead.pico) return;
  svg.append(
    rect(687, 32, 154, 373, 10, '#155148', '#639c86'),
    el('path', {
      d: 'M726 72V328H800V290M727 290H740V310M800 86H790V138M797 340V360H744V346',
      fill: 'none',
      stroke: '#2b6858',
      'stroke-width': 2,
    }),
    rect(742, 18, 44, 36, 4, '#b9cbc7', '#738e89'),
    rect(748, 21, 32, 6, 2, '#172629'),
    text(764, 45, 'USB', 12, '#192936'),
    rect(737, 182, 54, 54, 5, '#18282b', '#a4bfb8'),
    text(764, 207, 'RP', 13, '#dde6de'),
    text(764, 223, '2040', 13, '#dde6de'),
    rect(747, 104, 34, 24, 3, '#153d38', '#6b9b8e'),
    dot(764, 116, 7, '#99b4ae'),
    text(764, 307, 'PICO', 17, '#c6ebdc'),
    text(764, 426, 'Component side', 13, soft),
  );
  for (const [i, pin] of lead.board.terminals.entries()) {
    const n = i + 1,
      { x, y } = pinAt(n),
      left = n <= 20,
      active = n === lead.pico;
    const owner = pinOwner(group, lead, n);
    const g = owner ? interactive(owner, 'pin') : el('g');
    g.dataset['pin'] = String(n);
    if (!owner) g.append(el('title', {}, pin.label + ' ' + pin.gpio));
    if (owner) g.append(rect(left ? 636 : 788, y - 8.4, 92, 16.8, 0, 'transparent'));
    if (active && !lead.issues.length)
      g.append(
        el('path', {
          d: 'M' + (left ? 687 : 841) + ' ' + y + ' H' + x,
          stroke: trace,
          'stroke-width': 3.6,
        }),
      );
    const rim = dot(
      x,
      y,
      active ? 7.5 : 5.3,
      active ? trace : '#11322f',
      active ? '#fff' : owner ? '#9ae5d6' : '#65958d',
      1.8,
    );
    rim.classList.add('tr-rim');
    g.append(
      rim,
      text(
        x + (left ? 12 : -12),
        y + 4.3,
        String(n),
        12,
        owner ? '#fff' : '#b9d9cd',
        left ? 'start' : 'end',
      ),
    );
    if (owner) {
      const label = pin.gpio || 'GND',
        labelX = left ? 655 : 865;
      if (active) g.append(rect(labelX - 25, y - 8, 50, 16, 4, trace));
      g.append(text(labelX, y + 4.4, ' ' + label, 12, active ? 'var(--on-ink)' : soft));
    }
    svg.append(g);
  }
}

// Route across the gap between button rows, or around the outside
// when joining a higher pair. These lanes never measure a cable.
function returnJog(a: Point, b: Point, points: Point[], pitch: number) {
  const span = Math.abs(a.y - b.y);
  if (Math.abs(a.x - b.x) < 2 * pitch || span < pitch) return '';
  if (span > 3 * pitch) {
    const outer = Math.min(552, Math.max(...points.map((p) => p.x)) + 2.35 * pitch);
    const high = Math.max(16, Math.min(a.y, b.y) - 1.2 * pitch);
    return a.y < b.y
      ? ' V' + high + ' H' + outer + ' V' + b.y
      : ' H' + outer + ' V' + high + ' H' + b.x;
  }
  const sign = Math.sign(b.x - a.x);
  const cols = points.filter(
    (p) =>
      sign * (p.x - a.x) >= 0 &&
      sign * (b.x - p.x) >= 0 &&
      p.y >= Math.min(a.y, b.y) - pitch * 0.55 &&
      p.y <= Math.max(a.y, b.y) + pitch * 0.55,
  );
  const xs = [...new Set(cols.map((p) => p.x))].sort((u, v) => sign * (u - v));
  const gaps = xs.map((x) => {
    const ys = cols.filter((p) => p.x === x).map((p) => p.y);
    return ys.length === 2 ? (Math.max(...ys) + Math.min(...ys)) / 2 : (a.y + b.y) / 2;
  });
  const across = xs.map((x, i) => ' L' + x + ' ' + gaps[i]).join('');
  return (
    ' H' +
    (a.x - sign * pitch * 1.3) +
    ' V' +
    gaps[0] +
    across +
    ' H' +
    (b.x + sign * pitch * 1.3) +
    ' V' +
    b.y
  );
}

function drawTrace(
  svg: SVGSVGElement,
  lead: TraceLead,
  hops: Point[],
  pitch: number,
  controls: Point[],
) {
  const end = hops.at(-1);
  if (!end) return;
  const ground = lead.target.kind === 'ground';
  function path(d: string) {
    svg.append(
      el('path', { d, fill: 'none', stroke: 'var(--ground)', 'stroke-width': 7 }),
      el('path', {
        d,
        fill: 'none',
        stroke: trace,
        'stroke-width': 3.6,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
        'stroke-dasharray': ground ? '7 6' : 'none',
        'data-trace-path': true,
      }),
    );
  }
  if (ground) {
    for (let i = 1; i < hops.length; i++) {
      const a = hops[i - 1],
        b = hops[i];
      if (!a || !b) continue;
      // Jog between rows to avoid implying contact with intermediate switches.
      const middle = returnJog(a, b, hops, pitch);
      path('M' + a.x + ' ' + a.y + middle + ' L' + b.x + ' ' + b.y);
    }
  }
  if (!lead.pico) return;
  const pin = pinAt(lead.pico);
  const dir = directions.get(lead.target.label);
  const x = end.x + (dir?.x ?? 0) * pitch * 1.85;
  const y = end.y + (dir?.y ?? 0) * pitch * 1.85;
  const high = dir ? dir.y < 0 || dir.x > 0 : !ground && y < 222;
  let lane = high ? Math.max(18, y - 2 * pitch) : Math.min(407, y + 3 * pitch);
  // Keep the horizontal run clear of switches farther along the deck.
  // For example the Up lead should pass above both Coin and Start.
  for (const p of controls
    .filter((p) => p.x > x + pitch)
    .sort((a, b) => (high ? b.y - a.y : a.y - b.y))) {
    const gap = Math.min(26, pitch);
    if (Math.abs(p.y - lane) < gap)
      lane = high ? Math.max(16, p.y - gap) : Math.min(410, p.y + gap);
  }
  const bend = lead.pico <= 20 ? 'H616 V' + pin.y : 'H566 V8 H895 V' + pin.y;
  path('M' + x + ' ' + y + ' V' + lane + ' ' + bend + ' H' + pin.x);
}

function drawControls(
  svg: SVGSVGElement,
  group: TraceGroup,
  lead: TraceLead,
  interactive: Interactive,
  key: string,
  unit: Unit,
) {
  const { width, depth } = group.panel;
  if (!width || !depth) {
    svg.append(text(280, 220, 'Panel dimensions unknown', 18, soft));
    return;
  }
  const pitch = Math.min(504 / width, 336 / depth),
    w = width * pitch,
    h = depth * pitch;
  const top = 223 - h / 2,
    left = 280 - w / 2;
  const m = measurements(unit);
  const at = (l: TraceLead) => {
    const { x, y } = l.target;
    if (x === null || y === null || x < 0 || x > width || y < 0 || y > depth) return;
    return { x: left + x * pitch, y: top + y * pitch };
  };
  const panel = rect(left, top, w, h, 15, 'url(#tr-plate-' + key + ')', fine);
  panel.setAttribute('stroke-width', '2');
  svg.append(
    rect(left, top + 6, w, h, 15, fine),
    panel,
    text(
      28,
      top - 12,
      group.panel.id.startsWith('parts:') ? 'Panel face' : 'Top view',
      14,
      soft,
      'start',
    ),
    text(532, top + h + 26, m.length(width) + ' × ' + m.length(depth), 14, soft, 'end'),
  );
  const chain = lead.chain.map((row) => group.leads.find((l) => l.link === row));
  const points = chain.flatMap((l) => (l ? (at(l) ?? []) : []));
  const candidates = group.leads.filter((l) => l.target.kind === lead.target.kind);
  const controls = new Map(candidates.map((l) => [l.target.part, l]));
  controls.set(lead.target.part, lead);
  if (points.length === chain.length && !lead.issues.length)
    drawTrace(
      svg,
      lead,
      points,
      Math.min(28, pitch),
      [...controls.values()].flatMap((l) => at(l) ?? []),
    );
  for (const l of controls.values()) {
    const point = at(l);
    if (!point) continue;
    const { x, y } = point;
    const stick = group.leads.some(
      (k) => k.target.part === l.target.part && directions.has(k.target.label),
    );
    const lit = chain.includes(l) || lead === l;
    const radius = Math.min(
      stick ? 33 : lead.target.kind === 'ground' ? 17 : 20.5,
      pitch * (stick ? 1.18 : 0.72),
    );
    const g = interactive(l, 'control');
    g.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
    if (lead === l) g.append(dot(0, 0, radius + 4, 'none', trace, 1.8));
    const rim = dot(0, 0, radius + 1, '#0e1821', lit ? trace : fine, lit ? 2.5 : 1.5);
    rim.classList.add('tr-rim');
    g.append(rim);
    if (stick) {
      g.append(
        dot(0, 0, radius * 0.76, '#233442'),
        dot(0, 3, radius * 0.52, '#111e24'),
        dot(0, -1, radius * 0.52, 'url(#tr-ball-' + key + ')'),
      );
      for (const k of candidates.filter((v) => v.target.part === l.target.part)) {
        const dir = directions.get(k.target.label);
        if (!dir) continue;
        const arrow = interactive(k, 'dir');
        const step = Math.min(28, pitch);
        arrow.setAttribute(
          'transform',
          'translate(' + (x + dir.x * step * 1.85) + ' ' + (y + dir.y * step * 1.85) + ')',
        );
        const a = dot(0, 0, step * 0.5, k === lead ? trace : 'var(--card)', fine);
        a.classList.add('tr-rim');
        arrow.append(
          a,
          text(0, step * 0.2, dir.arrow, step * 0.67, k === lead ? 'var(--on-ink)' : ink),
        );
        svg.append(arrow);
      }
    } else {
      const label = leadName(l);
      const short = label.length > 5 ? label.slice(0, 3) + '…' : label;
      g.append(
        dot(0, -0.6, Math.max(0, radius - 1.5), lead === l ? trace : 'url(#tr-cap-' + key + ')'),
        text(
          0,
          radius * 0.22,
          short,
          radius * (short.length > 2 ? 0.56 : 0.72),
          lead === l ? 'var(--on-ink)' : '#fff',
        ),
      );
    }
    svg.append(g);
  }
}

export function traceFigure(
  group: TraceGroup,
  lead: TraceLead,
  index: number,
  unit: Unit,
  select: (l: TraceLead) => void,
) {
  const fig = node('figure'),
    caption = node('figcaption');
  caption.append(
    node(
      'strong',
      '',
      group.name.replace('Dock · ', '') +
        ' · ' +
        leadName(lead) +
        (lead.target.kind === 'ground' ? ' return' : ''),
    ),
    node('span', '', [lead.board?.name, pinName(lead)].filter(Boolean).join(' · ')),
  );
  const svg = el('svg', {
    viewBox: lead.pico ? '0 0 900 434' : '0 0 560 434',
    role: 'group',
    'aria-label': group.name + ' · controls and connections',
  });
  const interactive: Interactive = (l, kind) => {
    const label = [group.name, leadName(l), l.target.kind, pinName(l).replace(' / ', ' ')].join(
      ' · ',
    );
    const g = el('g', {
      role: 'button',
      tabindex: 0,
      'aria-label': label,
      'aria-pressed': lead === l,
      'data-trace-key': kind + '-' + index + '-' + l.target.id,
      'data-contact': kind,
    });
    g.append(el('title', {}, label));
    g.onclick = () => select(l);
    g.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        select(l);
      }
    };
    return g;
  };
  const key = String(index);
  svg.append(gradients(key));
  drawControls(svg, group, lead, interactive, key, unit);
  drawPico(svg, group, lead, interactive);
  fig.append(caption, svg);
  if (lead.pico) fig.append(pinDetail(group, lead, index, select));
  if (!lead.pico && lead.board) {
    const details = node('details');
    details.append(node('summary', '', 'Logical terminal list · physical layout unverified'));
    for (const t of lead.board.terminals) {
      const row = node(
        'div',
        'tr-terminal',
        [t.label || 'Unnamed terminal', t.gpio, t.kind, t.status].filter(Boolean).join(' · '),
      );
      for (const l of group.leads.filter((l) => l.board === lead.board && l.pin === t)) {
        const b = node('button', '', leadName(l));
        b.type = 'button';
        b.dataset['traceKey'] = 'terminal-' + index + '-' + l.target.id;
        b.onclick = () => select(l);
        row.append(b);
      }
      details.append(row);
    }
    fig.append(details);
  }
  return fig;
}
