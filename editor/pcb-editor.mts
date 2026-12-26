import { choice } from './enclosure-input.mjs';
import type { InstalledReport } from './enclosure-installed.mjs';
import {
  boardDraft,
  boardKeys,
  profiles,
  boardVolumes,
  mountingCenters,
  turns,
  portSide,
  type BoardPlacement,
} from './pcb-profile.mjs';

interface Measure {
  input: HTMLInputElement;
  set: (n?: number | null) => void;
  read: () => number;
  optional: () => number | null;
  label: (s: string) => void;
}
type Distance = (parent: HTMLElement, id: string, title: string) => Measure;
export function boardEditor(unit: 'mm' | 'in', distance: Distance, changed: () => void) {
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
    input.id = 'enclosure-install-pcb-' + id;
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
    'Place the rotated bare board by its left and rear edges. Z is the PCB underside above the assembly datum.',
  );
  const x = field('x', 'Left X'),
    y = field('y', 'Rear Y'),
    z = field('z', 'Underside Z');
  const holes = paragraph();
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
    plug,
    bend,
    passPlug,
    passBend,
    lift,
  };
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
  function refresh() {
    const key = selected(),
      p = profiles[key],
      angle = rotation();
    const edge = p.ports.rear ? 'rear' : 'right',
      main = p.ports[edge] ?? 'USB';
    const prefix = main + ' · ' + portSide({ turn: angle }, edge);
    plug.label(prefix + ' plug');
    bend.label(prefix + ' bend');
    const pass = portSide({ turn: angle }, 'left');
    passPlug.label('USB-A · ' + pass + ' plug');
    passBend.label('USB-A · ' + pass + ' bend');
    for (const f of [passPlug, passBend])
      if (f.input.parentElement) f.input.parentElement.hidden = !p.ports.left;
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
        ' keeps the anchor and rotation. Remeasure the posts, fitted assembly, cables and service path. Revert cancels the switch.';
    const sx = x.input.valueAsNumber,
      sy = y.input.valueAsNumber,
      scale = unit === 'mm' ? 25.4 : 1;
    holes.textContent =
      Number.isFinite(sx) && Number.isFinite(sy)
        ? 'Source holes · ' +
          format(p.bore) +
          ' nominal · centers (X, Y) ' +
          mountingCenters({ profile: key, turn: angle, x: sx / scale, y: sy / scale })
            .map((c) => '(' + format(c.x) + ', ' + format(c.y) + ')')
            .join(', ') +
          '. Verify before drilling.'
        : 'Enter X and Y to locate source mounting centers.';
  }
  function setEnvelope(values: ReturnType<typeof boardDraft>) {
    for (const key of [
      'rise',
      'drop',
      'left',
      'right',
      'rear',
      'front',
      'postHeight',
      'postWidth',
      'plug',
      'bend',
      'passPlug',
      'passBend',
      'lift',
    ] as const)
      fields[key].set(values[key]);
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
    };
  }
  return { root, show, read };
}

export function boardChecks(list: HTMLElement, report: InstalledReport, p: BoardPlacement) {
  const owned = new Set(boardVolumes(p).map((v) => v.id));
  const names = new Map(report.volumes.map((v) => [v.id, v.label]));
  const line = (s: string) => {
    const li = document.createElement('li');
    li.textContent = s;
    list.append(li);
  };
  const missing: string[] = [];
  if (report.sourceReferences.some((s) => !s.bounds))
    line(
      'Unknown · some control bounds are missing. Measure their positions and underside heights.',
    );
  if (report.volumes.some((v) => owned.has(v.id) && v.bounds && v.interior.status === 'unknown'))
    line('Unknown · check the measured interior and minimum gap.');
  for (const v of report.volumes)
    if (owned.has(v.id)) {
      if (!v.bounds) missing.push(v.label.slice(p.label.length + 3));
      else if (v.interior.status === 'conflict') line('Conflict · interior · ' + v.label);
    }
  if (missing.length) line('Unknown · ' + missing.join(', '));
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
