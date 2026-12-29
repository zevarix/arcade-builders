import { escapeText } from './plan-document.mjs';
import {
  traceWire,
  type WirePanel,
  type Link,
  type Wiring,
  type WireTarget,
  type WireKind,
} from './wire-model.mjs';

interface P {
  x: number;
  y: number;
}
interface View {
  bottom: boolean;
  selected: string;
  board: string;
  pin: string;
}
interface Socket extends P {
  target: WireTarget;
  symbol: string;
  size: number;
}
interface Pin extends P {
  entry: number;
  lane: number;
}
const ink = 'var(--ink,#162634)',
  card = 'var(--card,#fff)',
  soft = 'var(--panel,#f3f5f9)',
  line = 'var(--line-2,#90a0a9)',
  accent = 'var(--detail,#4e3894)';
const dashed = { signal: 'none', ground: '8 5', power: '11 3 2 3', lighting: '2 5' };
const glyph = { external: '?', signal: 'S', ground: 'G', power: '+', lighting: 'L' };
const maxWidth = 900;
const num = (v: number) => Math.round(v * 100) / 100;
const pt = (p: P) => num(p.x) + ' ' + num(p.y);
const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const caption = (
  x: number,
  y: number,
  s: string,
  size = 13,
  align = 'middle',
  paint = ink,
  weight = 650,
) =>
  '<text x="' +
  num(x) +
  '" y="' +
  num(y) +
  '" font-size="' +
  size +
  '" text-anchor="' +
  align +
  '" font-weight="' +
  weight +
  '" fill="' +
  paint +
  '">' +
  escapeText(s) +
  '</text>';
const rect = (
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  bg: string,
  stroke = 'none',
  border = 1,
) =>
  '<rect x="' +
  num(x) +
  '" y="' +
  num(y) +
  '" width="' +
  num(w) +
  '" height="' +
  num(h) +
  '" rx="' +
  r +
  '" fill="' +
  bg +
  '" stroke="' +
  stroke +
  '" stroke-width="' +
  border +
  '"/>';
const dot = (p: P, r: number, bg: string, stroke = 'none', weight = 1) =>
  '<circle cx="' +
  num(p.x) +
  '" cy="' +
  num(p.y) +
  '" r="' +
  num(r) +
  '" fill="' +
  bg +
  '" stroke="' +
  stroke +
  '" stroke-width="' +
  weight +
  '"/>';
function key(board: string, pin: string) {
  return JSON.stringify([board, pin]);
}
const direct = (l: Link) => key(l.board, l.pin);
function interactive(print: boolean, label: string, on: boolean) {
  return print
    ? ''
    : ' role="button" tabindex="0" aria-label="' +
        escapeText(label) +
        '" aria-pressed="' +
        on +
        '"';
}
function frame(panel: WirePanel, bottom: boolean) {
  const w = panel.width ?? 0,
    h = panel.depth ?? 0;
  const scale = w > 0 && h > 0 ? Math.min(818 / w, 365 / h) : 0;
  const width = w * scale,
    height = h * scale;
  const left = (maxWidth - width) / 2,
    top = 55;
  const place = (x: number, y: number) => ({
    x: left + (bottom ? w - x : x) * scale,
    y: top + y * scale,
  });
  return { w, h, width, height, left, top, scale, place, edge: top + Math.max(90, height) };
}
type Frame = ReturnType<typeof frame>;
function contacts(panel: WirePanel, box: Frame, bottom: boolean, relevant: Set<string>) {
  const parts = new Map<string, WireTarget[]>();
  for (const t of panel.targets) {
    if (t.optional && !relevant.has(t.id)) continue;
    const group = parts.get(t.part) ?? [];
    group.push(t);
    parts.set(t.part, group);
  }
  const sockets = new Map<string, Socket>();
  const captions: (P & { half: number })[] = [];
  function componentName(x: number, y: number, label: string, size: number) {
    captions.push({ x, y: y - size * 0.35, half: label.length * size * 0.4 });
    return caption(x, y, label, size);
  }
  let artwork = '',
    names = '',
    missing = 0;
  for (const [part, targets] of parts) {
    const t = targets[0];
    if (!t) continue;
    if (
      !box.scale ||
      t.x === null ||
      t.y === null ||
      t.x < 0 ||
      t.y < 0 ||
      t.x > box.w ||
      t.y > box.h
    ) {
      missing++;
      continue;
    }
    const at = box.place(t.x, t.y);
    const radius = ((t.diameter ?? 0) * box.scale) / 2;
    const signals = targets.filter((q) => q.kind === 'signal');
    const grounds = targets.filter((q) => q.kind === 'ground');
    const paired = signals.length === 2 && grounds.length === 2;
    const directions =
      signals.length === 4 && signals.every((q) => /^(up|down|left|right)$/i.test(q.label));
    const small = radius < 19;
    const spacing = Math.max(paired ? 36 : small ? 13 : 21, Math.min(38, radius * 0.7));
    const size = Math.max(6, Math.min(10.5, radius * 0.32));
    artwork +=
      '<g data-component="' +
      escapeText(part) +
      '" data-x="' +
      num(at.x) +
      '" data-y="' +
      num(at.y) +
      '" data-wire-target="' +
      escapeText(t.id) +
      '"><title>' +
      escapeText(t.name) +
      '</title>';
    if (radius) artwork += dot(at, radius, soft, line, 1.7);
    else
      artwork +=
        '<path d="M' +
        pt({ x: at.x - 7, y: at.y }) +
        'h14m-7 -7v14" stroke="' +
        line +
        '" stroke-width="2"/>';
    for (const target of targets) {
      let dx = 0,
        dy = 0,
        symbol: string = glyph[target.kind];
      if (target.kind === 'power' || target.kind === 'lighting') {
        const sign = target.kind === 'power' ? -1 : 1;
        dx = sign * spacing * (directions ? 0.79 : 1);
        dy = directions ? spacing * 0.8 : 0;
      } else if (directions) {
        if (target.kind === 'signal') {
          const name = target.label.toLowerCase();
          dx = name === 'left' ? -spacing : name === 'right' ? spacing : 0;
          dy = name === 'up' ? -spacing : name === 'down' ? spacing : 0;
          symbol = name[0]?.toUpperCase() ?? 'S';
        }
      } else if (paired) {
        // Symbol separation only. The door has one measured center, not
        // individually measured switch or terminal locations.
        const signal = target.kind === 'signal';
        const index = (signal ? signals : grounds).indexOf(target);
        dx = index === 0 ? -16 : 16;
        dy = signal ? -spacing * 0.84 : spacing * 0.84;
        symbol = (signal ? 'S' : 'G') + (index + 1);
      } else if (target.kind === 'external') dy = -spacing * 0.84;
      else if (target.kind === 'ground') dy = spacing * 0.84;
      else if (signals.length) {
        const index = signals.indexOf(target);
        dy = -spacing * 0.84;
        dx = (index - (signals.length - 1) / 2) * size * 2;
        if (signals.length > 1) symbol = String(index + 1);
      }
      const socket = { x: at.x + (bottom ? -dx : dx), y: at.y + dy, symbol, size, target };
      sockets.set(target.id, socket);
    }
    artwork += '</g>';
    // Name the player and the action on wide decks. The full control title
    // remains on each terminal, the worksheet and the exported wire list.
    const label = t.name.replace(/^Button (\d+)$/i, 'B$1');
    const station = panel.id.startsWith('players:') && /^Player (\d+) · (.+)$/u.exec(label);
    if (station) {
      const player = 'P' + station[1];
      const action = (station[2] ?? '')
        .replace(/^(Move|Fire) stick$/, '$1')
        .replace(/^Steering wheel$/, 'Wheel')
        .replace(/^Action (\d+)$/, 'A$1');
      const distance = Math.max(radius, spacing + size);
      const y =
        t.kind === 'external'
          ? at.y + 4
          : at.y < box.top + box.height / 2
            ? at.y - distance - 5
            : at.y + distance + 12;
      // Leave room between neighbors. On dense button rows fall back to
      // the action itself instead of repeating a truncated player prefix.
      let room = Math.min(at.x, maxWidth - at.x) * 2;
      for (const group of parts.values()) {
        const neighbor = group[0];
        if (!neighbor || neighbor === t || neighbor.x === null || neighbor.y === null) continue;
        const center = box.place(neighbor.x, neighbor.y);
        if (
          Math.abs(center.y - y) < ((neighbor.diameter ?? 0) * box.scale) / 2 + 18 ||
          Math.abs(center.y - at.y) < 16
        )
          room = Math.min(room, Math.abs(center.x - at.x));
      }
      const count = Math.max(3, Math.floor((room - 4) / 6));
      const name = player + ' ' + action;
      names += componentName(at.x, y, short(name.length <= count ? name : action, count), 10);
      continue;
    }
    const space = directions || small ? radius + 14 : 4;
    names += componentName(
      at.x,
      at.y + space,
      short(label, Math.max(3, Math.floor(radius / 3.8))),
      small ? 10 : 11,
    );
  }
  return { artwork, sockets, missing, names, captions };
}

function banks(
  w: Wiring,
  view: View,
  active: Set<string>,
  printed: Link[] | undefined,
  top: number,
) {
  const pins = new Map<string, Pin>();
  const used = new Set((printed ?? w.links).map(direct));
  let y = top,
    headers = '',
    cells = '';
  for (const [idx, b] of w.boards.entries()) {
    const shown = printed ? b.terminals.filter((t) => used.has(key(b.id, t.id))) : b.terminals;
    if (printed && !shown.length) continue;
    const title = 'E' + (idx + 1) + ' · ' + b.name;
    headers += rect(16, y, 868, 27, 6, soft);
    cells +=
      '<g stroke="' +
      soft +
      '" stroke-width="4" paint-order="stroke" pointer-events="none">' +
      caption(28, y + 18, short(title, 39), 14, 'start') +
      caption(872, y + 18, short(b.order || 'Confirm pin numbering', 64), 13, 'end', ink, 500) +
      '</g>';
    for (const [i, p] of shown.entries()) {
      const k = key(b.id, p.id);
      const row = Math.floor(i / 10),
        col = i % 10;
      const x = 20 + col * 86 + 43,
        ty = y + 43 + row * 53;
      const here = view.board === b.id && view.pin === p.id;
      const on = here || active.has(k);
      const terminal = { x, y: ty, entry: y + 35, lane: x - 43 + ((row % 4) - 1.5) * 1.8 };
      pins.set(k, terminal);
      const status = p.status === 'available' ? '' : p.status === 'unknown' ? '?' : '!';
      const name = [title, p.label, p.kind, p.gpio ? 'GPIO ' + p.gpio : '', p.status]
        .filter(Boolean)
        .join(' · ');
      // Split the physical position from the function. A custom terminal
      // without a numbered label keeps its original row even on a printout
      // containing only wired terminals.
      const match = /^(\d{1,3}) · (.+)$/u.exec(p.label);
      const position = match?.[1] ?? '#' + (b.terminals.indexOf(p) + 1);
      const gpio = /^GP/i.test(p.gpio) ? p.gpio : 'GP' + p.gpio;
      const first = status + position + (p.gpio && gpio.length <= 4 ? ' ' + gpio : '');
      const role = match?.[2] ?? (p.label || p.kind);
      cells +=
        '<g data-board="' +
        escapeText(b.id) +
        '" data-pin="' +
        escapeText(p.id) +
        '" data-x="' +
        x +
        '"' +
        interactive(!!printed, first + ' ' + short(role, 10) + ' · ' + name, here) +
        '><title>' +
        escapeText(name) +
        '</title>' +
        rect(
          x - 37,
          ty,
          74,
          37,
          6,
          on ? 'var(--tint,#efebfa)' : card,
          on ? accent : line,
          on ? 2.5 : 1,
        ) +
        caption(x, ty + 16, first + ' ', 12) +
        caption(x, ty + 30, short(role, 10), 11, 'middle', ink, 500) +
        dot(terminal, 3.7, used.has(k) ? ink : card, ink, 1.4) +
        '</g>';
    }
    if (!shown.length) cells += caption(450, y + 61, 'No terminals · add one in Encoders', 14);
    y += 48 + Math.max(1, Math.ceil(shown.length / 10)) * 53;
  }
  if (!w.boards.length && !printed) {
    cells += caption(450, y + 22, 'Add an encoder to start assigning terminals.', 15);
    y += 48;
  }
  return { pins, headers, cells, height: y };
}

function swatch(kind: WireKind) {
  return (
    '<path d="M0 0h35" fill="none" stroke="' +
    ink +
    '" stroke-width="2.5" stroke-dasharray="' +
    dashed[kind] +
    '"/>'
  );
}
function legend() {
  const kinds: WireKind[] = ['signal', 'ground', 'power', 'lighting'];
  return (
    kinds
      .map(
        (k, i) =>
          '<g transform="translate(' +
          (23 + 121 * i) +
          ' 24)">' +
          swatch(k) +
          caption(43, 4, k, 14, 'start') +
          '</g>',
      )
      .join('') +
    dot({ x: 528, y: 24 }, 4.5, ink) +
    caption(540, 28, 'joined', 14, 'start') +
    '<path d="M631 16v16M615 24h12m8 0h12" stroke="' +
    ink +
    '" stroke-width="2"/>' +
    caption(654, 28, 'crossing', 14, 'start') +
    caption(880, 28, '? unknown  ·  ! restricted', 12, 'end', ink, 500)
  );
}
function paint(link: Link, kind: WireKind, path: P[], active: boolean, number: number) {
  const d = 'M' + path.map(pt).join('L');
  const color = /^#[0-9a-f]{6}$/i.test(link.color) ? link.color : ink;
  const style = ' stroke-linecap="round" stroke-linejoin="round" fill="none"';
  const dash = ' stroke-dasharray="' + dashed[kind] + '"';
  return (
    '<g data-link="' +
    escapeText(link.id) +
    '" data-wire-target="' +
    escapeText(link.target) +
    '" data-trace="' +
    active +
    '"><title>' +
    escapeText('#' + number + ' · ' + link.tag + (link.plug ? ' · ' + link.plug : '')) +
    '</title>' +
    '<path d="' +
    d +
    '" stroke="' +
    card +
    '" stroke-width="' +
    (active ? 9 : 6) +
    '"' +
    style +
    '/>' +
    '<path d="' +
    d +
    '" stroke="' +
    ink +
    '" stroke-width="' +
    (active ? 6 : 3.6) +
    '"' +
    style +
    dash +
    '/>' +
    '<path d="' +
    d +
    '" class="wire-color" stroke="' +
    color +
    '" stroke-width="' +
    (active ? 4 : 2.4) +
    '"' +
    style +
    dash +
    '/>' +
    '<path d="' +
    d +
    '" stroke="transparent" stroke-width="12"' +
    style +
    '/></g>'
  );
}

function drawing(panel: WirePanel, w: Wiring, view: View, printed?: Link[]) {
  const box = frame(panel, view.bottom);
  const byTarget = new Map(w.links.map((l) => [l.target, l]));
  const byId = new Map(w.links.map((l) => [l.id, l]));
  const numbers = new Map(w.links.map((l, i) => [l.id, i + 1]));
  const selected = new Set<string>();
  if (!printed)
    for (const l of w.links) {
      if (
        l.target === view.selected ||
        (view.pin && view.pin === l.pin && view.board === l.board)
      ) {
        selected.add(l.id);
        for (const id of traceWire(w, l)) selected.add(id);
      }
    }
  const wires = printed ?? w.links;
  const usedTargets = new Set(wires.map((l) => l.target));
  if (!printed) usedTargets.add(view.selected);
  const { sockets, artwork, missing, names, captions } = contacts(
    panel,
    box,
    view.bottom,
    usedTargets,
  );
  const activePins = new Set(w.links.filter((l) => selected.has(l.id)).map(direct));
  // A return may join a lead on a different panel. Give it a numbered
  // continuation below this panel so printed and on-screen paths agree.
  const local = new Set(panel.targets.map((t) => t.id));
  const exits = new Map<string, P>();
  const offPanel = wires
    .filter((l) => {
      const via = byId.get(l.via);
      return via && sockets.has(l.target) && !local.has(via.target);
    })
    .sort((a, b) => (sockets.get(a.target)?.x ?? 0) - (sockets.get(b.target)?.x ?? 0));
  for (const [i, l] of offPanel.entries()) {
    const row = Math.floor(i / 6);
    const columns = Math.min(6, offPanel.length - row * 6);
    exits.set(l.id, { x: (maxWidth * ((i % 6) + 0.5)) / columns, y: box.edge + 44 + row * 27 });
  }
  const extra = Math.max(0, Math.ceil(offPanel.length / 6) - 1) * 27;
  const bankTop = box.edge + 67 + extra;
  const { pins, headers, cells, height } = banks(w, view, activePins, printed, bankTop);
  const background = box.scale
    ? rect(box.left, box.top, box.width, box.height, 11, card, line, 2)
    : caption(450, 102, 'Complete panel width and depth to place controls.', 15);
  const orientation = view.bottom
    ? 'Underside · left and right reversed'
    : 'Front · viewed from above';
  const selectedWires = wires.filter((l) => selected.has(l.id));
  const order = selectedWires.length
    ? [...wires.filter((l) => !selected.has(l.id)), ...selectedWires]
    : wires;
  let cables = '',
    markers = '',
    targets = '';
  const junctions = new Set(wires.map((l) => l.via).filter(Boolean));
  const labels = [...captions, { x: 450, y: box.edge + 16, half: 52 }];
  for (const l of order) {
    const first = sockets.get(l.target);
    if (!first || first.target.kind === 'external') continue;
    const via = byId.get(l.via);
    const exit = exits.get(l.id);
    const chain = via && (sockets.get(via.target) ?? exit);
    const dest = pins.get(direct(l));
    const last = l.via ? chain : dest;
    const n = numbers.get(l.id) ?? 0;
    const active = selected.has(l.id);
    const path: P[] = [first];
    for (const [i, p] of l.route.entries()) {
      if (p.x < 0 || p.x > box.w || p.y < 0 || p.y > box.h) continue;
      const bend = box.place(p.x, p.y);
      path.push(bend);
      markers +=
        '<g data-bend="' +
        i +
        '" data-x="' +
        num(bend.x) +
        '" data-y="' +
        num(bend.y) +
        '">' +
        rect(bend.x - 3, bend.y - 3, 6, 6, 1, card, ink, 1.3) +
        '</g>';
    }
    const tail = path.at(-1) ?? first;
    if (!last) {
      markers += caption(first.x + 13, first.y - 6, '?', 14);
      continue;
    }
    let end = last;
    if (!l.via && dest) {
      // Run beside the bank headers, then between columns. Keep the wire
      // number on the diagonal, clear of the board name and pin order.
      const edge = dest.x < maxWidth / 2 ? 9 : maxWidth - 9;
      end = { x: edge, y: bankTop - 10 };
      path.push(
        end,
        { x: edge, y: dest.entry },
        { x: dest.lane, y: dest.entry },
        { x: dest.lane, y: dest.y - 8 },
        { x: dest.x, y: dest.y - 8 },
      );
    }
    path.push(last);
    cables += paint(l, first.target.kind, path, active, n);
    if (exit && via) {
      const ref = '#' + n + ' via #' + numbers.get(via.id);
      markers +=
        '<g data-continuation="' +
        escapeText(via.id) +
        '" data-wire-target="' +
        escapeText(l.target) +
        '"><title>' +
        escapeText(l.tag + ' via ' + via.tag) +
        '</title>' +
        rect(exit.x - 62, exit.y - 10, 124, 20, 5, card, active ? accent : line, active ? 2 : 1) +
        caption(exit.x, exit.y + 4, ref, 12) +
        '</g>';
      continue;
    }
    const tag = active && l.plug ? '#' + n + ' · ' + short(l.plug, 9) : '#' + n;
    const half = tag.length * 3.8 + 4;
    const positions = l.via ? [0.45, 0.62, 0.32, 0.78] : [0.68, 0.57, 0.76, 0.45, 0.88];
    const candidates = positions.map((f) => ({
      x: tail.x + f * (end.x - tail.x),
      y: tail.y + f * (end.y - tail.y),
    }));
    const pos =
      candidates.find(
        (p) =>
          !labels.some(
            (q) => Math.abs(q.x - p.x) < half + q.half + 3 && Math.abs(q.y - p.y) < 18,
          ) &&
          ![...sockets.values()].some(
            (q) => Math.abs(q.x - p.x) < half + q.size && Math.abs(q.y - p.y) < q.size + 10,
          ),
      ) ?? candidates[0];
    if (pos) {
      labels.push({ ...pos, half });
      markers +=
        '<g data-wire-target="' +
        escapeText(l.target) +
        '">' +
        rect(
          pos.x - half,
          pos.y - 9,
          half * 2,
          18,
          5,
          card,
          active ? accent : line,
          active ? 2 : 1,
        ) +
        caption(pos.x, pos.y + 4, tag, 12) +
        '</g>';
    }
  }
  for (const [id, s] of sockets) {
    const l = byTarget.get(id);
    const connected = !!l && usedTargets.has(id);
    const current = view.selected === id;
    const on = current || !!(l && selected.has(l.id));
    const name = [
      s.target.name,
      s.target.label,
      s.target.kind === 'external' ? 'Verify separately' : connected ? l.tag : 'Unconnected',
    ].join(' · ');
    const hit = Math.max(12, s.size);
    const size = s.size;
    const junction = l && junctions.has(l.id);
    targets +=
      '<g data-target="' +
      escapeText(id) +
      '"' +
      interactive(!!printed, s.symbol.length > 1 ? s.symbol + ' · ' + name : name, current) +
      '><title>' +
      escapeText(name) +
      '</title>' +
      dot(s, hit, 'transparent') +
      (on ? dot(s, size + 3, card, accent, 2.5) : '') +
      dot(s, size, on || connected ? ink : card, on ? accent : ink, 1.4) +
      caption(
        s.x,
        s.y + size * 0.39,
        s.symbol,
        Math.min(13, size * (s.symbol.length > 1 ? 0.95 : 1.23)),
        'middle',
        on || connected ? card : ink,
        750,
      ) +
      (junction
        ? '<g data-junction="' +
          escapeText(l.id) +
          '">' +
          dot({ x: s.x + size * 0.8, y: s.y - size * 0.8 }, 4.2, ink, card, 1.2) +
          '</g>'
        : '') +
      '</g>';
  }
  const unknown = missing ? ' · ' + missing + ' not positioned' : '';
  const name = orientation + ' · ' + panel.name;
  const attrs =
    'data-side="' +
    (view.bottom ? 'bottom' : 'front') +
    '" data-left="' +
    box.left +
    '" data-top="' +
    box.top +
    '" data-scale="' +
    box.scale +
    '" data-width="' +
    box.w +
    '" data-depth="' +
    box.h +
    '"';
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" class="wire-map" role="' +
    (printed ? 'img' : 'group') +
    '" aria-label="' +
    escapeText(name) +
    '" viewBox="0 0 900 ' +
    Math.ceil(height + 50) +
    '" width="100%" font-family="system-ui, sans-serif" ' +
    attrs +
    '><title>' +
    escapeText(name) +
    '</title>' +
    '<desc>Player edge below. Terminal rows follow the listed order. Dots join returns. Gaps mark crossings. Numbered returns below the panel continue on another panel. The worksheet gives the complete connections.</desc>' +
    caption(22, 30, orientation, 17, 'start') +
    caption(879, 30, short(panel.name, 34) + unknown, 15, 'end', ink, 550) +
    background +
    artwork +
    headers +
    cables +
    cells +
    '<g stroke="' +
    card +
    '" stroke-width="3" paint-order="stroke" pointer-events="none">' +
    names +
    '</g>' +
    markers +
    targets +
    '<g transform="translate(0 ' +
    num(height + 1) +
    ')">' +
    legend() +
    '</g>' +
    '<g pointer-events="none" stroke="' +
    card +
    '" stroke-width="4" paint-order="stroke">' +
    caption(450, box.edge + 20, 'PLAYER EDGE', 12, 'middle', ink, 700) +
    '</g>' +
    '</svg>'
  );
}
export function wireDiagram(panel: WirePanel, w: Wiring, view: View) {
  return drawing(panel, w, view);
}
export function printDiagram(panel: WirePanel, w: Wiring, links: Link[]) {
  return drawing(panel, w, { bottom: true, selected: '', board: '', pin: '' }, links);
}
export function wireView(panel: WirePanel, w: Wiring, view: View): SVGSVGElement {
  const root = new DOMParser().parseFromString(
    wireDiagram(panel, w, view),
    'image/svg+xml',
  ).documentElement;
  if (!(root instanceof SVGSVGElement)) throw Error('Unable to draw the wiring diagram.');
  return root;
}
export function wirePoint(svg: SVGSVGElement, clientX: number, clientY: number): P | null {
  const matrix = svg.getScreenCTM(),
    factor = Number(svg.dataset['scale']);
  if (!matrix || !(factor > 0)) return null;
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  const width = Number(svg.dataset['width']),
    depth = Number(svg.dataset['depth']);
  const across = (point.x - Number(svg.dataset['left'])) / factor;
  const x = svg.dataset['side'] === 'bottom' ? width - across : across;
  const y = (point.y - Number(svg.dataset['top'])) / factor;
  return x >= 0 && x <= width && y >= 0 && y <= depth ? { x, y } : null;
}
