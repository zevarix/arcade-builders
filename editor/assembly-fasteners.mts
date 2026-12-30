import type { Cabinet } from './cabinet-model.mjs';
import type { Guide, Piece } from './exploded-model.mjs';
import { button, node } from './legend-elements.mjs';
import { measurements } from './plan-document.mjs';
import type { Fastener } from './ready-fasteners.mjs';
import { fastenerGroups, fastenerFrame, type FastenerGroup } from './assembly-fasteners-model.mjs';

const ns = 'http://www.w3.org/2000/svg';

// A symbolic section keeps the unmeasured length and head style separate
// from the pattern at left, which uses the actual recorded center offsets.
function section(bracket: boolean, removing: boolean) {
  const shape = bracket
    ? '<path d="M156 28h10v56h-42V74h32z" />'
    : '<path d="M146 34h13l7 6v24l-7 6h-13z M166 46h50l9 6-9 6h-50z"/>' +
      '<path d="M146 44v16 M178 46l5 12 M187 46l5 12 M196 46l5 12 M205 46l5 12" stroke-width="2"/>';
  const svg = new DOMParser().parseFromString(
    `<svg xmlns="${ns}" viewBox="0 0 260 104" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
      <path fill="currentColor" fill-opacity=".1" d="M166 12h82v80h-82z"/>
      <path stroke-opacity=".45" d="M170 24l8-8m-8 21 21-21m-8 21 21-21m-8 21 21-21m-6 71 32-32m-17 32 17-17m-4 17 4-4"/>
      <path stroke-dasharray="5 5" d="M12 52h236"/>
      <path transform="${removing ? 'translate(148 0) scale(-1 1)' : ''}" d="M25 16h99m-10-8 10 8-10 8" stroke-width="3"/>
      <g class="af-moving" fill="var(--card)" stroke="var(--ink)">${shape}</g>
    </svg>`,
    'image/svg+xml',
  ).documentElement;
  return svg;
}

function pattern(group: FastenerGroup) {
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 146 104');
  svg.setAttribute('aria-hidden', 'true');
  const xs = group.centers.map((q) => q.x),
    ys = group.centers.map((q) => q.y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  const w = Math.max(...xs) - left,
    h = Math.max(...ys) - top;
  const scale = w || h ? Math.min(118 / w, 76 / h) : 1;
  const dots = group.centers.map(({ x, y }) => {
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', String(73 + (x - left - w / 2) * scale));
    dot.setAttribute('cy', String(52 + (y - top - h / 2) * scale * (group.fromAbove ? 1 : -1)));
    svg.append(dot);
    return dot;
  });
  return { svg, dots };
}

export function assemblyFasteners(
  c: Cabinet,
  g: Guide,
  screws: Fastener[] | undefined,
  choose: (code: string) => void,
) {
  const groups = fastenerGroups(c, g, screws);
  const root = node('div'),
    select = node('select'),
    label = node('label', 'am-control', 'Fastener group');
  root.id = 'assembly-fasteners';
  select.id = 'fastener-group';
  const none = new Option('Select a group', '');
  none.disabled = true;
  select.add(none);
  for (const item of groups)
    select.add(
      new Option(
        [item.code, item.code === item.id ? '' : item.id, item.label + ' × ' + item.count]
          .filter(Boolean)
          .join(' · '),
        item.id,
      ),
    );
  label.append(select);
  label.hidden = !groups.length;
  const title = node('h3', 'am-name', 'Fastener rehearsal');
  const empty = node('p', 'am-info'),
    body = node('div', 'af-body');
  const tabs = node('div', 'am-tools'),
    action = node('p', 'af-action'),
    location = node('p', 'am-info');
  const legend = node('p', 'am-info'),
    diagram = node('div', 'af-diagram'),
    progress = node('span', 'am-meta');
  const slider = node('input'),
    track = node('label', 'am-control', 'Sequence');
  slider.type = 'range';
  slider.min = '0';
  slider.setAttribute('aria-label', 'Fastener sequence');
  track.append(slider, progress);
  const tools = node('div', 'am-tools'),
    warning = node('p', 'af-caution'),
    note = node('p', 'am-info');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const manual = node(
    'p',
    'am-info',
    'Reduced motion is on. Use the slider or step one at a time.',
  );
  const m = measurements(g.unit).length;
  let group: FastenerGroup | undefined;
  let moving: Element | null = null,
    dots: SVGCircleElement[] = [];
  let position = 0,
    removing = false;
  let request: number | undefined;
  let lastFrame = '';
  const install = button('Install', () => setMode(false)),
    remove = button('Remove', () => setMode(true));
  const back = button('Back one', () => move(Math.ceil(position) - 1));
  const advance = button('Advance one', () => move(Math.floor(position) + 1));
  const play = button('Play', toggle, 'primary');
  action.setAttribute('aria-live', 'polite');
  tabs.append(install, remove);
  tools.append(back, play, advance);
  body.append(
    tabs,
    diagram,
    legend,
    action,
    location,
    track,
    tools,
    manual,
    warning,
    note,
    node(
      'p',
      'am-info',
      'Illustrative order and section. Verify hardware, sequence, tool access and torque on the real assembly. Do not drill from this view.',
    ),
  );
  root.append(title, label, empty, body);
  function paint() {
    if (!group) return;
    const { number, seated, completed } = fastenerFrame(group.count, position, removing);
    moving?.setAttribute('transform', 'translate(' + (seated - 1) * 117 + ' 0)');
    const key = position === 0 ? 'ready' : number + '-' + completed;
    if (lastFrame === key) return;
    lastFrame = key;
    const item = group.bracket ? 'Bracket' : 'Fastener';
    const center = group.centers[number - 1];
    const finish = completed === group.count;
    back.disabled = position === 0;
    advance.disabled = finish;
    slider.valueAsNumber = completed;
    progress.textContent = completed + ' / ' + group.count;
    const verb = removing ? 'Remove' : 'Install';
    const state =
      position === 0
        ? 'ready'
        : position === completed
          ? removing
            ? 'out'
            : 'seated'
          : removing
            ? 'withdrawing'
            : 'inserting';
    action.textContent = verb + ' · ' + item + ' ' + number + ' of ' + group.count + ' · ' + state;
    slider.setAttribute(
      'aria-valuetext',
      progress.textContent + ' completed · ' + action.textContent,
    );
    location.textContent =
      (center ? 'X ' + m(center.x) + ' · Y ' + m(center.y) + ' · ' + center.note + ' ' : '') +
      group.datum;
    for (const [i, dot] of dots.entries()) {
      const done = removing ? i < group.count - completed : i < completed;
      dot.setAttribute('r', i === number - 1 ? '8' : dots.length > 10 ? '2' : '4');
      dot.setAttribute('fill', done ? 'currentColor' : 'var(--card)');
      dot.setAttribute('stroke-width', i === number - 1 ? '4' : '1.5');
    }
  }
  function pause() {
    if (request !== undefined) cancelAnimationFrame(request);
    request = undefined;
    play.textContent = position === group?.count ? 'Replay' : 'Play';
  }
  function move(next: number) {
    if (!group) return;
    position = Math.min(group.count, Math.max(0, next));
    pause();
    paint();
  }
  function toggle() {
    if (!group || reduced.matches || request !== undefined) return pause();
    if (position === group.count) move(0);
    let previous = performance.now();
    function tick(time: number) {
      if (
        !group ||
        reduced.matches ||
        !root.isConnected ||
        root.closest('[hidden]') ||
        document.hidden
      )
        return pause();
      position = Math.min(
        group.count,
        position + Math.max(0, Math.min(time - previous, 100)) / 1250,
      );
      previous = time;
      paint();
      if (position === group.count) pause();
      else request = requestAnimationFrame(tick);
    }
    play.textContent = 'Pause';
    request = requestAnimationFrame(tick);
  }
  function setMode(reverse: boolean) {
    if (!group) return;
    removing = reverse;
    install.setAttribute('aria-pressed', String(!reverse));
    remove.setAttribute('aria-pressed', String(reverse));
    warning.textContent = reverse
      ? 'Disconnect power, unplug cables and support the load before releasing hardware.'
      : 'Support the parts and check alignment before seating hardware.';
    const drawing = section(group.bracket, reverse);
    diagram.replaceChildren();
    dots = [];
    legend.hidden = !group.centers.length;
    if (group.centers.length) {
      legend.textContent =
        'Large dot · current center. Solid · seated. ' +
        (group.fromAbove
          ? 'Top view · X right, Y down toward player.'
          : 'Elevation · X right, Y up.');
      const map = pattern(group);
      dots = map.dots;
      diagram.append(map.svg);
    }
    diagram.append(drawing);
    moving = drawing.querySelector('.af-moving');
    lastFrame = '';
    move(0);
  }
  function sync(p: Piece | undefined) {
    const current =
      groups.find((q) => q.id === select.value && q.code === p?.code) ??
      groups.find((q) => q.code === p?.code);
    select.value = current?.id ?? '';
    empty.hidden = !!current;
    body.hidden = !current;
    empty.textContent =
      (p ? p.code + ' · ' + p.name + ' · ' : '') +
      'Fastener positions and access unknown. Check the actual hardware.';
    if (current === group) return;
    pause();
    group = current;
    if (!current) return;
    slider.max = String(current.count);
    note.textContent = [current.label, ...current.review].join(' · ');
    setMode(false);
  }
  function motion() {
    if (reduced.matches) pause();
    play.hidden = reduced.matches;
    manual.hidden = !reduced.matches;
  }
  select.onchange = () => {
    const item = groups.find((q) => q.id === select.value);
    if (item) choose(item.code);
  };
  slider.oninput = () => move(slider.valueAsNumber);
  motion();
  reduced.addEventListener('change', motion);
  document.addEventListener('visibilitychange', pause);
  function dispose() {
    pause();
    reduced.removeEventListener('change', motion);
    document.removeEventListener('visibilitychange', pause);
  }
  return { root, select: sync, pause, dispose };
}
