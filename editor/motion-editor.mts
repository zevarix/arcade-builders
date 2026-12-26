import { type Cabinet, cabinetVersion } from './cabinet-model.mjs';
import { decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { factor, units, shown, errorMessage } from './dom.mjs';
import { motionLayout } from './motion-path.mjs';
import { motionChecks } from './motion-geometry.mjs';
import {
  motionKinds,
  exampleMotion,
  validateMotion,
  motionFields,
  degrees,
  type MotionKind,
  type MotionField,
} from './motion-model.mjs';

interface Hooks {
  commit: (c: Cabinet) => void;
  say: (m: string, problem?: boolean) => void;
  draw: () => void;
  question: (title: string, detail: string, label: string, apply: () => void) => void;
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, id = '', text = '') {
  const n = document.createElement(tag);
  if (id) n.id = 'motion-' + id;
  n.textContent = text;
  return n;
}
const keys = (k: string): k is MotionKind => Object.hasOwn(motionKinds, k);
const len = (n: number) => shown(n) + ' ' + units();
export function motionEditor(host: HTMLElement, h: Hooks) {
  let doc: Cabinet | undefined;
  let pos = 100;
  const choice = node('select', 'kind');
  choice.add(new Option('Fixed', 'fixed'));
  for (const [k, name] of Object.entries(motionKinds)) choice.add(new Option(name, k));
  choice.onchange = () => {
    const c = doc;
    if (!c) return;
    const old = c.motion;
    const next = choice.value;
    choice.value = old?.kind ?? 'fixed';
    if (next === choice.value) return;
    const apply = () => {
      if (doc !== c) return;
      const edited = { ...c };
      if (keys(next)) edited.motion = exampleMotion(c, next);
      else delete edited.motion;
      edited.schemaVersion = cabinetVersion(edited);
      pos = 100;
      h.commit(edited);
    };
    if (old)
      h.question(
        next === 'fixed' ? 'Remove display travel?' : 'Replace display travel?',
        'This replaces the current ' +
          motionKinds[old.kind].toLowerCase() +
          ' settings and stop measurements. The Equipment display, bezel and cabinet stay in place. Undo restores the prior travel.',
        next === 'fixed' ? 'Remove travel' : 'Replace travel',
        apply,
      );
    else apply();
  };
  const body = node('div', 'settings');
  const summary = node('p', 'summary');
  const readout = node('p', 'pose');
  const slider = node('input', 'fraction');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '100';
  slider.step = '1';
  const steps = node('div', 'stops');
  const positions = [
    ['stowed', 'Stowed', 0],
    ['middle', 'Halfway', 50],
    ['playing', 'Playing', 100],
  ] as const;
  const buttons = positions.map(([key, name, percent]) => {
    const b = node('button', key, name);
    b.type = 'button';
    b.onclick = () => adjust(percent);
    steps.append(b);
    return b;
  });
  const note = node('p', 'axes');
  const key = node(
    'p',
    'key',
    'Amber shows the pivot and corner paths. Dashes bound the full sweep. Blue marks service access in play.',
  );
  const powered = node('input', 'powered');
  powered.type = 'checkbox';
  const checks = node('div', 'checks');
  const checkSummary = node('summary');
  const issues = node('details', 'findings');
  issues.append(checkSummary, checks);
  const fields = new Map<
    MotionField,
    { input: HTMLInputElement; title: Text; label: HTMLLabelElement }
  >();
  function save(change: Partial<Record<MotionField, number | null>> | { powered: boolean }) {
    if (!doc?.motion) return;
    try {
      const motion = validateMotion({ ...doc.motion, ...change });
      h.commit({ ...doc, motion });
    } catch (e) {
      h.say(errorMessage(e), true);
      render(doc);
    }
  }
  powered.onchange = () => save({ powered: powered.checked });
  function group(name: string, open: boolean, list: MotionField[], text: string) {
    const container = node('details');
    container.open = open;
    const groupFields = fieldGrid();
    container.append(node('summary', '', name), groupFields, node('p', '', text));
    for (const k of list) {
      const input = decimalInput(node('input', k));
      input.placeholder = 'Unknown';
      const label = labeledField('', input),
        title = document.createTextNode('');
      label.prepend(title);
      fields.set(k, { input, title, label });
      groupFields.append(label);
      input.onchange = () => {
        const m = doc?.motion;
        if (!m) return;
        const deg = degrees(m.kind, k),
          v = m[k],
          n = readDecimal(
            input,
            v,
            v === null ? '' : deg ? String(v) : shown(v),
            deg ? 1 : factor(),
          );
        if (n === undefined) {
          h.say('Check ' + motionFields[k] + '.', true);
          return;
        }
        if (n !== v) save({ [k]: n });
      };
    }
    return container;
  }
  const limits = group(
    'Travel and frame',
    true,
    ['travel', 'stop', 'rim', 'backing', 'pivotX', 'pivotUp', 'pivotBehind'],
    'Frame border adds to all four edges. Back thickness adds behind the housing.',
  );
  const drive = group(
    'Mechanism',
    false,
    ['driveWidth', 'driveHeight', 'driveDepth', 'driveBehind'],
    'Enter the fixed manual or motor envelope. Its front is offset toward the rear from the pivot. A lift centers the guide at half travel.',
  );
  drive.querySelector('summary')?.after(labeledField('Powered mechanism', powered));
  const routing = group(
    'Space and cabling',
    false,
    ['shelf', 'wall', 'service', 'bundle', 'slack', 'bend', 'routed'],
    'Shelf height starts at the shell base. Measure the wall gap from its back. Service space extends behind the frame. The connector follows the display. Enter plug dimensions in Equipment.',
  );
  const fixed = node(
    'p',
    'fixed',
    'Add a display under Equipment and measure it in its playing position. A fixed display has no travel settings.',
  );
  host.append(labeledField('Display motion', choice), fixed, body);
  body.append(
    steps,
    labeledField('Travel toward play', slider),
    readout,
    summary,
    key,
    note,
    issues,
    limits,
    drive,
    routing,
  );
  function update() {
    const m = doc?.motion;
    if (!m) return;
    slider.value = String(pos);
    const rotate = m.kind === 'rotation';
    const off = rotate ? 'Rotated' : m.kind === 'case' ? 'Packed' : 'Stowed';
    for (const [i, b] of buttons.entries()) {
      if (!i) b.textContent = off;
      b.setAttribute('aria-pressed', String(pos === positions[i]?.[2]));
    }
    const progress =
      m.travel === null
        ? 'Unknown travel'
        : m.kind === 'lift'
          ? len((m.travel * (100 - pos)) / 100) + ' below play'
          : Number(((m.travel * (100 - pos)) / 100).toFixed(2)) + '° from play';
    readout.textContent =
      (pos === 0 ? off : pos === 100 ? 'Playing' : pos + '%') + ' · ' + progress;
    slider.setAttribute('aria-valuetext', readout.textContent);
  }
  function adjust(n: number) {
    pos = n;
    update();
    h.draw();
  }
  slider.oninput = () => adjust(slider.valueAsNumber);
  function render(c: Cabinet) {
    const m = c.motion;
    if (c.id !== doc?.id || m?.kind !== doc?.motion?.kind) pos = 100;
    doc = c;
    choice.value = m?.kind ?? 'fixed';
    body.hidden = !m;
    fixed.hidden = !!m;
    if (!m) return;
    powered.checked = m.powered;
    for (const [k, { input, title, label }] of fields) {
      const deg = degrees(m.kind, k);
      label.hidden = k === 'bundle' && m.kind !== 'case';
      title.data = motionFields[k] + ' (' + (deg ? '°' : units()) + ')';
      const v = m[k];
      input.value = v === null ? '' : deg ? String(v) : shown(v);
    }
    update();
    const scene = motionLayout(c),
      d = c.equipment?.display;
    if (scene) {
      const dims = (b: typeof scene.play) =>
        [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map(shown).join(' × ') +
        ' ' +
        units();
      summary.textContent =
        'Screen assembly · ' +
        (m.kind === 'case' ? 'Packed' : m.kind === 'rotation' ? 'Rotated' : 'Stowed') +
        ' ' +
        dims(scene.stowed) +
        ' · Playing ' +
        dims(scene.play) +
        ' · Full sweep ' +
        dims(scene.swept) +
        (d?.body.tilt != null ? ' · Playing tilt ' + d.body.tilt + '°' : '');
    } else summary.textContent = 'Travel unavailable. Complete the display and axis measurements.';
    note.textContent =
      'Edit the playing display in Equipment. The bezel stays fixed. Pivot offsets start at the housing face center, positive right, up and behind. ' +
      (m.kind === 'rotation'
        ? 'Use signed degrees. A quarter turn exchanges width and height.'
        : m.kind === 'lift'
          ? 'Travel lowers the screen from play.'
          : 'A 90° turn plus the playing tilt closes the screen face down.') +
      (m.kind === 'case' ? ' Stored cable height reserves space across the deck.' : '');
    const rows = motionChecks(c);
    const count = (level: string) => rows.filter((r) => r.level === level).length;
    checkSummary.textContent =
      'Checks · ' + count('conflict') + ' conflicts · ' + count('unknown') + ' unknown';
    checks.replaceChildren(
      ...rows.map((r) => {
        const p = node('p', '', '' + r.message);
        const status = node('strong', '', r.level[0]?.toUpperCase() + r.level.slice(1) + ' · ');
        p.prepend(status);
        p.dataset['check'] = r.level;
        return p;
      }),
    );
  }
  return { render, fraction: () => pos / 100 };
}
