import { componentBench } from './pcb-bench.mjs';
import { choice } from './enclosure-input.mjs';
import type { InstalledReport } from './enclosure-installed.mjs';
import {
  boardDraft,
  boardKeys,
  boardRoutes,
  isBrookProfile,
  profileEvidenceBoundary,
  profiles,
  boardVolumes,
  boardSockets,
  socketLabel,
  picoRows,
  mountingCenters,
  turns,
  portSide,
  type BoardPlacement,
} from './pcb-profile.mjs';

// Keep this top view at the same orientation as the displayed assembly
// coordinates. The backing text identifies every socket without the drawing.
function locator(profile: BoardPlacement['profile'], turn: BoardPlacement['turn']) {
  const pose = { profile, turn, x: 0, y: 0 };
  const spec = profiles[profile];
  const across = turn === '0' || turn === '180';
  const width = across ? spec.width : spec.depth;
  const depth = across ? spec.depth : spec.width;
  const rows = picoRows(pose);
  const scale = Math.min((rows ? 108 : 180) / width, 100 / depth);
  const ox = 112 - (scale * width) / 2,
    oy = 78 - (scale * depth) / 2;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'wide');
  svg.setAttribute('viewBox', '0 0 224 156');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '156');
  svg.setAttribute('aria-hidden', 'true');
  function draw(name: string, attrs: Record<string, string | number>, text = '') {
    const el = document.createElementNS(svg.namespaceURI, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    el.textContent = text;
    svg.append(el);
  }
  draw('rect', {
    x: ox,
    y: oy,
    width: width * scale,
    height: depth * scale,
    rx: 5,
    stroke: 'currentColor',
    fill: 'none',
  });
  if (rows) {
    // Guide lines identify the two header rows, not individual pin holes.
    const vertical = rows.axis === 'x';
    for (const row of [rows.first, rows.last]) {
      const a = ox + (vertical ? row * scale : 4),
        b = oy + (vertical ? 4 : row * scale);
      draw('line', {
        x1: a,
        y1: b,
        x2: vertical ? a : ox + width * scale - 4,
        y2: vertical ? oy + depth * scale - 4 : b,
        stroke: 'currentColor',
        'stroke-dasharray': '2 2',
      });
    }
  }
  for (const hole of mountingCenters(pose)) {
    const cx = ox + hole.x * scale,
      cy = oy + hole.y * scale;
    draw('circle', {
      cx,
      cy,
      r: spec.bore === null ? 4 : (spec.bore * scale) / 2,
      stroke: 'currentColor',
      ...(spec.bore === null ? { 'stroke-dasharray': '2 2' } : {}),
      fill: 'none',
    });
    if (spec.bore === null)
      draw('path', {
        d: `M${cx - 5} ${cy}h10M${cx} ${cy - 5}v10`,
        stroke: 'currentColor',
      });
  }
  for (const { type, side, x, y } of boardSockets(pose)) {
    const cx = ox + x * scale,
      cy = oy + y * scale;
    const dx = side === 'left' ? -1 : side === 'right' ? 1 : 0;
    const dy = side === 'rear' ? -1 : side === 'front' ? 1 : 0;
    draw('line', {
      x1: cx - dx * 10,
      y1: cy - dy * 10,
      x2: cx + dx * 5,
      y2: cy + dy * 5,
      stroke: 'currentColor',
      'stroke-width': 2,
    });
    draw(
      'text',
      {
        x: cx + dx * (rows ? 30 : 14),
        y: cy + dy * 14 + 4,
        fill: 'currentColor',
        'font-size': rows ? 12 : 13,
        'text-anchor': 'middle',
        'font-weight': 700,
      },
      type,
    );
  }
  return svg;
}
// Preserve the exact stored measurement when the rounded text is unchanged.
export function placementDistance(
  unit: 'mm' | 'in',
  input: HTMLInputElement,
  caption: Text,
  text: string,
) {
  const scale = unit === 'mm' ? 25.4 : 1;
  input.type = 'number';
  input.step = 'any';
  let raw: number | null = null;
  const display = (n: number) => String(Number((n * scale).toPrecision(12)));
  function label(value: string) {
    caption.data = value + ' (' + unit + ')';
  }
  label(text);
  function read() {
    if (!Number.isFinite(input.valueAsNumber))
      throw Error('Enter a measurement for ' + caption.data + '.');
    return raw !== null && input.value === display(raw) ? raw : input.valueAsNumber / scale;
  }
  return {
    label,
    input,
    read,
    set(n?: number | null) {
      raw = n ?? null;
      input.value = raw === null ? '' : display(raw);
    },
    optional: () => (input.value === '' && !input.validity.badInput ? null : read()),
  };
}

type Distance = (
  parent: HTMLElement,
  id: string,
  title: string,
) => ReturnType<typeof placementDistance>;
export function boardEditor(
  unit: 'mm' | 'in',
  distance: Distance,
  changed: () => void,
  cabinet = false,
) {
  const prefix = cabinet ? 'cab-pcb-' : 'enclosure-install-pcb-';
  const root = document.createElement('div');
  root.className = 'fields wide';
  root.hidden = true;
  function paragraph(text = '') {
    const node = document.createElement('p');
    node.className = 'group-hint wide';
    node.textContent = text;
    root.append(node);
    return node;
  }
  function row(title: string, input: HTMLSelectElement | HTMLInputElement, id: string) {
    const label = document.createElement('label');
    label.className = 'wide';
    input.id = prefix + id;
    label.append(title, input);
    root.append(label);
  }
  function choiceOf(
    title: string,
    id: string,
    options: readonly string[],
    names: (s: string) => string,
  ) {
    const input = document.createElement('select');
    for (const key of options) input.add(new Option(names(key), key));
    row(title, input, id);
    return input;
  }
  const profile = choiceOf(
    'Controller board',
    'profile',
    boardKeys,
    (key) => profiles[choice(key, boardKeys)].title,
  );
  const info = paragraph();
  const warning = paragraph();
  const label = document.createElement('input');
  label.maxLength = 32;
  row('Board label', label, 'label');
  const turn = choiceOf('Clockwise from source', 'turn', turns, (key) => key + '°');
  const field = (key: string, title: string) => distance(root, 'pcb-' + key, title);
  paragraph(
    cabinet
      ? 'Measure the rotated bare board from the outside left and rear of the shell. Z is the underside above the shell floor. All three coordinates are required.'
      : 'Place the rotated bare board by its left and rear edges. Z is the PCB underside above the assembly datum.',
  );
  const x = field('x', 'Left X'),
    y = field('y', 'Rear Y'),
    z = field('z', 'Underside Z');
  const holes = paragraph();
  const sockets = document.createElement('details');
  sockets.className = 'wide';
  sockets.id = prefix + 'sockets';
  const summary = document.createElement('summary');
  summary.textContent = 'Locate USB sockets';
  sockets.append(summary);
  root.append(sockets);
  const note = paragraph(
    'Top view · rear up. Each mark shows where a socket axis meets the bare board edge. Measure the actual face, height and width before cutting.',
  );
  const diagram = document.createElement('div');
  const stations = document.createElement('div');
  stations.className = 'group-hint';
  let drawing = '';
  stations.setAttribute('aria-live', 'polite');
  sockets.append(note, diagram, stations);
  paragraph(
    'Measure the fitted assembly. Rise includes the PCB. Enter overhangs using the unrotated source edges. Blank means unknown.',
  );
  const rise = field('rise', 'Rise from underside'),
    drop = field('drop', 'Drop below PCB');
  const left = field('left', 'Left overhang'),
    right = field('right', 'Right overhang');
  const rear = field('rear', 'Rear overhang'),
    front = field('front', 'Front overhang');
  const postHeight = field('post-height', 'Standoff height'),
    postWidth = field('post-width', 'Standoff diameter');
  const headerRise = field('header-rise', 'Header + plug height'),
    breakoutRise = field('breakout-rise', 'Breakout + cable height'),
    accessoryClearance = field('accessory-clearance', 'Battery / antenna clearance');
  paragraph(
    'Reserve full edge bands beyond the populated board. Add space for the plug first, then the cable bend. Measure any extra vertical room needed for removal.',
  );
  const plug = field('plug', 'Plug'),
    bend = field('bend', 'Cable');
  const passPlug = field('pass-plug', 'Passthrough plug'),
    passBend = field('pass-bend', 'Passthrough cable');
  const lift = field('lift', 'Removal above board');
  const fields = {
    rise,
    drop,
    left,
    right,
    rear,
    front,
    postHeight,
    postWidth,
    headerRise,
    breakoutRise,
    accessoryClearance,
    plug,
    bend,
    passPlug,
    passBend,
    lift,
  };
  const bench = componentBench(root, prefix, unit, format);
  const guide = document.createElement('a');
  guide.textContent = 'Board sources and measuring guide';
  guide.href = './docs/build/board-mounting/';
  guide.target = '_blank';
  guide.rel = 'noopener noreferrer';
  paragraph().append(guide);
  let saved: BoardPlacement | undefined;
  function format(n: number) {
    return Number((n * (unit === 'mm' ? 25.4 : 1)).toFixed(4)) + ' ' + unit;
  }
  function selected() {
    return choice(profile.value, boardKeys);
  }
  function rotation() {
    return choice(turn.value, turns);
  }
  function hideField(f: ReturnType<typeof placementDistance>, hidden: boolean) {
    if (f.input.parentElement) f.input.parentElement.hidden = hidden;
  }
  function refresh() {
    const key = selected(),
      p = profiles[key],
      angle = rotation(),
      boundary = profileEvidenceBoundary(key);
    const hasMain = !!(p.ports.rear ?? p.ports.right);
    const edge = p.ports.rear ? 'rear' : 'right',
      main = p.ports[edge] ?? 'USB';
    const prefix = main + ' · ' + portSide({ turn: angle }, edge);
    plug.label(prefix + ' plug');
    bend.label(prefix + ' bend');
    hideField(plug, !hasMain);
    hideField(bend, !hasMain);
    const pass = portSide({ turn: angle }, 'left');
    passPlug.label('USB-A · ' + pass + ' plug');
    passBend.label('USB-A · ' + pass + ' bend');
    hideField(passPlug, !p.ports.left);
    hideField(passBend, !p.ports.left);
    hideField(breakoutRise, !boundary.requiresExternalBreakout && saved?.breakoutRise == null);
    hideField(
      accessoryClearance,
      !boundary.requiresBatteryAndAntennaClearance &&
        boundary.family !== 'brook' &&
        saved?.accessoryClearance == null,
    );
    info.textContent =
      'Bare outline ' +
      format(p.width) +
      ' × ' +
      format(p.depth) +
      ' · ' +
      p.note +
      (p.step
        ? ' Envelope defaults come from a reference STEP. Verify on your assembly.'
        : ' Enter measured heights and all four overhangs for a populated box.');
    warning.hidden = !saved || saved.profile === key;
    warning.textContent = warning.hidden
      ? ''
      : 'Replacing ' +
        (saved ? profiles[saved.profile].title : 'the board') +
        ' keeps the anchor and rotation. Remeasure the posts, fitted assembly, cables and service path. ' +
        (cabinet ? 'Cancel' : 'Revert') +
        ' cancels the switch.';
    const sx = x.input.valueAsNumber,
      sy = y.input.valueAsNumber,
      scale = unit === 'mm' ? 25.4 : 1;
    const known = Number.isFinite(sx) && Number.isFinite(sy);
    const pose = { profile: key, turn: angle, x: sx / scale, y: sy / scale };
    bench.refresh(
      pose,
      rise.input.valueAsNumber,
      drop.input.valueAsNumber,
      postHeight.input.valueAsNumber,
    );
    const brook = isBrookProfile(key);
    const showCoords = !brook || key === 'brook-gen5-full';
    const points = boardSockets(known ? pose : { ...pose, x: 0, y: 0 });
    stations.replaceChildren(
      ...points.map(({ type, side, x, y }) => {
        const line = document.createElement('div');
        line.textContent =
          socketLabel(type) +
          ' · ' +
          side +
          (known && showCoords ? ' · X ' + format(x) + ' · Y ' + format(y) : '') +
          (brook ? ' · approx. centerline (unverified — measure physical PCB)' : '');
        return line;
      }),
    );
    if (!points.length) stations.append('Solder pads / external USB breakout required. ');
    if (picoRows(pose)) stations.append('Dashed lines mark the two 20-pin rows. ');
    if (!known && points.length && showCoords) stations.append('Enter X and Y to locate the axes.');
    if (drawing !== key + angle) {
      diagram.replaceChildren(locator(key, angle));
      drawing = key + angle;
    }
    const centers = known ? mountingCenters(pose) : [];
    const listText = centers.map((c) => '(' + format(c.x) + ', ' + format(c.y) + ')').join(', ');
    holes.textContent = !known
      ? 'Enter X and Y to locate source mounting centers.'
      : !centers.length
        ? 'No verified mounting centers. Measure physical PCB before drilling.'
        : p.bore === null
          ? 'Reference centers (X, Y) ' +
            listText +
            ' (' +
            (boundary.layoutSource ?? 'drawing') +
            '; edge offsets approximate, never infer drill/screw size).'
          : 'Source holes · ' +
            format(p.bore) +
            ' nominal · centers (X, Y) ' +
            listText +
            '. Verify before drilling.';
  }
  function setEnvelope(
    values: ReturnType<typeof boardDraft> &
      Partial<Pick<BoardPlacement, 'headerRise' | 'breakoutRise' | 'accessoryClearance'>>,
  ) {
    bench.reset();
    for (const key of [
      'rise',
      'drop',
      'left',
      'right',
      'rear',
      'front',
      'postHeight',
      'postWidth',
      'headerRise',
      'breakoutRise',
      'accessoryClearance',
      'plug',
      'bend',
      'passPlug',
      'passBend',
      'lift',
    ] as const)
      fields[key].set(values[key] ?? null);
  }
  profile.oninput = () =>
    setEnvelope(saved?.profile === selected() ? saved : boardDraft(selected()));
  root.addEventListener('input', () => {
    refresh();
    changed();
  });
  function show(p: BoardPlacement | undefined, locked: boolean) {
    saved = p;
    root.hidden = false;
    profile.value = p?.profile ?? boardKeys[0];
    turn.value = p?.turn ?? '0';
    label.value = p?.label ?? 'Controller board';
    x.set(p?.x);
    y.set(p?.y);
    z.set(p?.z);
    setEnvelope(p ?? boardDraft(selected()));
    for (const field of root.querySelectorAll('input,select'))
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)
        field.disabled = locked;
    refresh();
  }
  function read(id: string): BoardPlacement {
    const hr = headerRise.optional(),
      br = breakoutRise.optional(),
      ac = accessoryClearance.optional();
    return {
      id,
      profile: selected(),
      label: label.value.trim(),
      turn: rotation(),
      x: x.read(),
      y: y.read(),
      z: z.read(),
      rise: rise.optional(),
      drop: drop.optional(),
      left: left.optional(),
      right: right.optional(),
      rear: rear.optional(),
      front: front.optional(),
      postHeight: postHeight.optional(),
      postWidth: postWidth.optional(),
      plug: plug.optional(),
      bend: bend.optional(),
      passPlug: passPlug.optional(),
      passBend: passBend.optional(),
      lift: lift.optional(),
      ...(hr !== null ? { headerRise: hr } : {}),
      ...(br !== null ? { breakoutRise: br } : {}),
      ...(ac !== null ? { accessoryClearance: ac } : {}),
    };
  }
  return { root, show, read, label };
}

export function boardChecks(list: HTMLElement, report: InstalledReport, p: BoardPlacement) {
  const owned = new Set(boardVolumes(p).map((v) => v.id));
  const names = new Map(report.volumes.map((v) => [v.id, v.label]));
  const boundary = profileEvidenceBoundary(p.profile);
  const line = (s: string) => {
    const li = document.createElement('li');
    li.textContent = s;
    list.append(li);
  };
  if (report.sourceReferences.some((s) => !s.bounds))
    line(
      'Unknown · some control bounds are missing. Measure their positions and underside heights.',
    );
  if (report.volumes.some((v) => owned.has(v.id) && v.bounds && v.interior.status === 'unknown'))
    line('Unknown · check the measured interior and minimum gap.');
  for (const v of report.volumes)
    if (owned.has(v.id) && v.interior.status === 'conflict')
      line('Conflict · interior · ' + v.label + (v.bounds ? '' : ' · ' + v.interior.message));
  const missing: string[] = [];
  if (p.rise === null) missing.push('rise');
  if (p.drop === null) missing.push('drop');
  for (const side of ['left', 'right', 'rear', 'front'] as const)
    if (p[side] === null) missing.push(side + ' overhang');
  if (missing.length)
    line('Unknown · measure ' + missing.join(', ') + ' to model the board, cables and removal.');
  const hardware: string[] = [];
  if (profiles[p.profile].holes.length > 0) {
    if (p.postWidth === null) hardware.push('standoff diameter');
    if (p.postHeight === null) hardware.push('standoff height');
  }
  if (boundary.requiresExternalBreakout && p.breakoutRise == null)
    hardware.push('breakout + cable height');
  if (boundary.requiresBatteryAndAntennaClearance && p.accessoryClearance == null)
    hardware.push('battery & antenna clearance');
  for (const { port, face, plug, bend } of boardRoutes(p)) {
    const at = port + ' ' + face;
    if (plug === null) hardware.push(at + ' plug');
    if (bend === null) hardware.push(at + ' cable bend');
  }
  if (p.lift === null) hardware.push('removal above board');
  if (hardware.length) line('Unknown · measure ' + hardware.join(', ') + '.');
  for (const pair of report.pairs)
    if (pair.status === 'conflict' && (owned.has(pair.firstId) || owned.has(pair.secondId))) {
      const label = (id: string) =>
        names.get(id) ?? 'control reference ' + id.replace(/^@under-/, '');
      line('Conflict · ' + label(pair.firstId) + ' / ' + label(pair.secondId));
    }
  if (p.postHeight !== null && p.drop !== null && p.drop > p.postHeight)
    line('Conflict · underside drop exceeds standoff height. Check the mounting surface.');
  line(
    'Review all fitted controls, fasteners, socket locations and cable paths on the real assembly. Unknown measurements cannot establish fit.',
  );
}
