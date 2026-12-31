import { cabinetVersion, type Cabinet } from './cabinet-model.mjs';
import {
  fieldGrid as grid,
  choiceField,
  labeledField,
  decimalInput,
  readDecimal,
} from './desktop-dom.mjs';
import { errorMessage, units, factor, shown } from './dom.mjs';
import {
  controlKinds,
  postures,
  validatePlayers,
  newStation,
  newControl,
  playerLimit,
  controlLimit,
  type PlayerLayout,
  type PlayerStation,
  type PlayerMeasures,
  type ControlKind,
} from './station-model.mjs';
import { stationChecks } from './station-geometry.mjs';

interface Hooks {
  commit: (c: Cabinet) => void;
  say: (text: string, problem?: boolean) => void;
  draw: () => void;
  question: (title: string, details: string, accept: string, apply: () => void) => void;
}
function node<K extends keyof HTMLElementTagNameMap>(name: K, title = '', id = '') {
  const element = document.createElement(name);
  if (id) element.id = 'st-' + id;
  if (title) element.textContent = title;
  return element;
}
function action(id: string, name: string, fn: () => void) {
  const b = node('button', name, id);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
function choice<T extends string>(
  id: string,
  title: string,
  items: readonly (readonly [T, string])[],
  key: T,
  change: (v: T) => void,
) {
  return choiceField('st-' + id, title, items, key, change);
}
const presets = [
  ['solo', 'One player'],
  ['duo', 'Two players'],
  ['trio', 'Three players'],
  ['four', 'Four players'],
  ['access', 'Seated and standing'],
  ['twin1', 'Twin sticks · 1 player'],
  ['twin2', 'Twin sticks · 2 players'],
  ['race1', 'Steering · 1 player'],
  ['race2', 'Steering · 2 players'],
  ['race3', 'Steering · 3 players'],
] as const;
const marker = (v: number | null) => (v === null ? 'Unknown' : shown(v) + ' ' + units());
type Preset = (typeof presets)[number][0];
type Datum = number | null;
export function stationEditor(host: HTMLElement, h: Hooks) {
  let latest: Cabinet;
  let editing: Cabinet | undefined;
  let playerId = '',
    controlId = '';
  let preset: Preset = 'duo';
  const closed = new Set<string>();
  const shell = node('div', '', 'layout');
  const checks = node('div', '', 'checks');
  const select = choice<Preset>('preset', 'Station layout', presets, preset, (k) => {
    preset = k;
  });
  const apply = action('apply', 'Use layout', () => {
    const source = latest,
      selected = preset;
    apply.disabled = true;
    void import('./legend-specialty.mjs')
      .then(({ stationPreset }) => {
        if (source === latest && selected === preset && apply.isConnected)
          replace(stationPreset(source, selected));
      })
      .catch((err: unknown) => h.say(errorMessage(err), true))
      .finally(() => {
        apply.disabled = false;
      });
  });
  function replace(next: PlayerLayout) {
    const previous = latest.players;
    const accept = () => {
      save(next);
    };
    if (!previous) return accept();
    h.question(
      'Replace player layout?',
      `${previous.stations.length} stations and ${previous.stations.flatMap((p) => p.controls).length} controls → ${next.stations.length} stations and ${next.stations.flatMap((p) => p.controls).length} controls.\nPanel ${marker(previous.width)} × ${marker(previous.depth)} → ${marker(next.width)} × ${marker(next.depth)}. This resets player dimensions, badges, assignments and mounting settings. The shell, controller snapshot and display stay unchanged. Undo restores the entire previous layout.`,
      'Replace layout',
      accept,
    );
  }
  const intro = node('div');
  intro.className = 'st-row';
  intro.append(select, apply);
  host.append(
    node('h2', 'Player stations'),
    intro,
    node(
      'p',
      'Editable examples. Confirm dimensions and reach with each player. Adding a layout leaves your shell, display and separate controller unchanged.',
    ),
    checks,
    shell,
  );
  function save(next: PlayerLayout, retain = false) {
    try {
      const doc: Cabinet = { ...latest, players: validatePlayers(next) };
      doc.schemaVersion = cabinetVersion(doc);
      editing = retain ? doc : undefined;
      h.commit(doc);
      return latest === doc;
    } catch (err) {
      h.say(errorMessage(err), true);
      return false;
    } finally {
      editing = undefined;
    }
  }
  function removeLayout() {
    h.question(
      'Clear the entire layout?',
      'Remove the shared panel, player measurements, artwork badges and assigned controls. The cabinet and separate controller stay in place.',
      'Clear layout',
      () => {
        const doc = { ...latest };
        delete doc.players;
        // Removing the last optional field can return to an older document.
        doc.schemaVersion = cabinetVersion(doc);
        h.commit(doc);
        apply.focus();
      },
    );
  }
  function focus(id: string) {
    const next = document.getElementById('st-' + id);
    if (next instanceof HTMLElement) next.focus({ preventScroll: true });
  }
  function details(title: string, ...children: HTMLElement[]) {
    const d = node('details');
    d.open = !closed.has(title);
    d.append(node('summary', title), ...children);
    d.ontoggle = () => {
      if (!d.isConnected) return;
      if (d.open) closed.delete(title);
      else closed.add(title);
    };
    return d;
  }
  function checksFor(c: Cabinet) {
    const all = stationChecks(c);
    if (!c.players) {
      checks.replaceChildren();
      return;
    }
    const own = all.filter((i) => !i.id || i.id === playerId);
    const conflicts = all.filter((i) => i.level === 'conflict').length;
    const unknown = all.filter((i) => i.level === 'unknown').length;
    const title = node('p', `${conflicts} conflicts · ${unknown} unknown · all players`, 'status');
    title.role = 'status';
    const body = node('div');
    body.tabIndex = 0;
    body.role = 'region';
    body.setAttribute('aria-label', 'Panel and selected player checks');
    for (const item of own) {
      const row = node(
        'p',
        (item.level === 'note' ? '' : item.level === 'unknown' ? 'Unknown · ' : 'Check · ') +
          item.message,
      );
      row.className = 'st-' + item.level;
      body.append(row);
    }
    checks.replaceChildren(
      title,
      details('Panel and selected player', body),
      node(
        'p',
        'Check values use inches. Body clearances and sightlines use conservative envelopes. Verify motion, supports, reach and access on a physical mockup.',
      ),
    );
  }
  function build(doc: Cabinet) {
    shell.replaceChildren();
    if (!doc.players) return;
    const layout = structuredClone(doc.players);
    const station = layout.stations.find((p) => p.id === playerId) ?? layout.stations[0];
    const control = station?.controls.find((q) => q.id === controlId) ?? station?.controls[0];
    playerId = station?.id ?? '';
    controlId = control?.id ?? '';
    const update = (rebuild = false, id = '') => {
      const ok = save(layout, !rebuild);
      if (!ok) build(latest);
      if (id) focus(id);
    };
    function number(
      id: string,
      title: string,
      value: Datum,
      set: (v: Datum) => void,
      degrees = false,
    ) {
      const input = decimalInput(node('input', '', id));
      input.placeholder = 'Unknown';
      input.value = value === null ? '' : degrees ? String(value) : shown(value);
      let last = input.value;
      input.onchange = () => {
        const v = readDecimal(input, value, last, degrees ? 1 : factor());
        if (v === undefined) {
          input.value = last;
          h.say('Check ' + title + '.', true);
          return;
        }
        if (v === value) return;
        set(v);
        value = v;
        last = input.value;
        update();
      };
      return labeledField(title, input);
    }
    function note(
      id: string,
      label: string,
      value: string,
      set: (v: string) => void,
      optional = false,
    ) {
      const input = node('input', '', id);
      input.type = 'text';
      input.maxLength = 80;
      input.value = value;
      if (optional) input.placeholder = 'Optional';
      input.onchange = () => {
        const v = input.value.trim();
        if (!v && !optional) {
          input.value = value;
          h.say('Enter ' + label.toLowerCase() + '.', true);
          return;
        }
        input.value = v;
        if (v === value) return;
        set(v);
        value = v;
        update();
      };
      return labeledField(label, input);
    }
    function color(id: string, title: string, value: string, set: (v: string) => void) {
      const input = node('input', '', id);
      input.type = 'color';
      input.value = value;
      input.onchange = () => {
        set(input.value);
        update();
      };
      return labeledField(title, input);
    }
    const amount = (
      k: 'width' | 'depth' | 'thickness' | 'rise' | 'lift' | 'travel',
      title: string,
    ) =>
      number(k, title, layout[k], (v) => {
        layout[k] = v;
      });
    const mode = choice<PlayerLayout['mode']>(
      'mode',
      'Panel mounting',
      [
        ['integrated', 'Integrated'],
        ['removable', 'Removable'],
      ],
      layout.mode,
      (v) => {
        layout.mode = v;
        update();
      },
    );
    const explanation = node(
      'p',
      'Dimensions in ' +
        units() +
        '. The integrated top is flush with the ledge. Removable panels add stock thickness. Fixed rise and lift raise both vertically. For fixed heights set lift and travel to zero.',
    );
    shell.append(
      details(
        'Shared deck',
        mode,
        grid(
          amount('width', 'Width'),
          amount('depth', 'Sloped depth'),
          amount('thickness', 'Thickness'),
          amount('rise', 'Fixed rise'),
          amount('lift', 'Current lift'),
          amount('travel', 'Lift travel'),
        ),
        explanation,
      ),
    );
    function add(copy?: PlayerStation) {
      if (layout.stations.length >= playerLimit) return h.say('Use up to eight players.', true);
      let i = 1;
      while (layout.stations.some((p) => p.label === 'Player ' + i)) i++;
      const fresh = newStation(
        i,
        layout.width === null ? null : layout.width / 2,
        layout.depth === null ? null : layout.depth / 2,
      );
      const target = copy
        ? {
            ...structuredClone(copy),
            id: fresh.id,
            label: fresh.label,
            x: copy.x === null ? null : Math.min(500, copy.x + 2),
            controls: copy.controls.map((q) => ({ ...q, id: crypto.randomUUID() })),
          }
        : fresh;
      layout.stations.push(target);
      playerId = target.id;
      update(true, 'player');
    }
    const addButton = action('add', 'Add player', () => add());
    const unload = action('unload', 'Clear layout', removeLayout);
    if (!station) {
      shell.append(grid(addButton, unload));
      return;
    }
    const p = station;
    const choose = choice(
      'player',
      'Player',
      layout.stations.map((v) => [v.id, v.label] as const),
      p.id,
      (v) => {
        playerId = v;
        controlId = '';
        build(latest);
        checksFor(latest);
        h.draw();
        focus('player');
      },
    );
    const remove = action('remove', 'Remove', () =>
      h.question(
        'Remove ' + p.label + '?',
        `Remove this station and its ${p.controls.length} controls. All other positions, measurements, badges and assignments stay unchanged.`,
        'Remove player',
        () => {
          layout.stations = layout.stations.filter((v) => v.id !== p.id);
          update(true, layout.stations.length ? 'player' : 'add');
        },
      ),
    );
    const duplicate = action('duplicate', 'Duplicate', () => add(p));
    const pos = (k: 'x' | 'up' | 'angle', title: string) =>
      number(
        k,
        title,
        p[k],
        (v) => {
          p[k] = v;
        },
        k === 'angle',
      );
    const posture = choice<PlayerStation['posture']>(
      'posture',
      'Playing position',
      [
        ['standing', postures.standing],
        ['seated', postures.seated],
        ['wheelchair', postures.wheelchair],
      ],
      p.posture,
      (v) => {
        p.posture = v;
        update(true, 'posture');
      },
    );
    shell.append(
      choose,
      grid(addButton, duplicate, remove),
      details(
        'Station placement',
        grid(
          note('label', 'Player label', p.label, (v) => {
            p.label = v;
            const sel = choose.querySelector('select');
            if (sel?.selectedOptions[0]) sel.selectedOptions[0].text = v;
          }),
          note(
            'artwork',
            'Artwork badge',
            p.artwork,
            (v) => {
              p.artwork = v;
            },
            true,
          ),
          color('color', 'Badge color', p.color, (v) => {
            p.color = v;
          }),
          pos('angle', 'Clockwise (°)'),
          pos('x', 'From panel left'),
          pos('up', 'From rear edge'),
        ),
        node(
          'p',
          'Move the anchor to position the whole station. The badge and controls rotate together.',
        ),
      ),
    );
    const profile = p[p.posture];
    const field = (k: keyof PlayerMeasures, title: string) =>
      number(k === 'width' ? 'clearWidth' : k, title, profile[k], (v) => {
        profile[k] = v;
      });
    shell.append(
      details(
        'Approach and reach',
        posture,
        node(
          'p',
          'Set the angle for the closest playing edge. Use 0° for front, +90° for left, −90° for right or 180° for rear. Measure outward from that edge and up from the floor. Offset runs from the anchor to the player’s right.',
        ),
        grid(
          field('offset', 'Right offset'),
          field('distance', 'Ahead of edge'),
          field('eye', 'Eye height'),
          field('shoulder', 'Shoulder height'),
          field('span', 'Shoulder span'),
          field('reach', 'Arm reach'),
          field('width', 'Clear width'),
          field('approach', 'Approach depth'),
          field('kneeHeight', 'Knee height'),
          field('kneeDepth', 'Knee depth'),
          field('toeHeight', 'Toe height'),
          field('toeDepth', 'Toe depth'),
        ),
      ),
    );
    const addControl = action('control-add', 'Add control', () => {
      if (p.controls.length >= controlLimit)
        return h.say('Use up to 20 controls per player.', true);
      const q = newControl('button');
      q.label = 'Control ' + (p.controls.length + 1);
      p.controls.push(q);
      controlId = q.id;
      update(true, 'control');
    });
    const controls: HTMLElement[] = [addControl];
    if (control) {
      const q = control;
      const sel = choice(
        'control',
        'Selected control',
        p.controls.map((v) => [v.id, v.label] as const),
        q.id,
        (v) => {
          controlId = v;
          build(latest);
          focus('control');
        },
      );
      const removeControl = action('control-remove', 'Remove control', () =>
        h.question(
          'Remove ' + q.label + '?',
          'Keep the remaining controls in place.',
          'Remove control',
          () => {
            p.controls = p.controls.filter((v) => v.id !== q.id);
            update(true, p.controls.length ? 'control' : 'control-add');
          },
        ),
      );
      const kind = choice<ControlKind>(
        'control-kind',
        'Type',
        [
          ['stick', controlKinds.stick],
          ['button', controlKinds.button],
          ['aux', controlKinds.aux],
          ['trackball', controlKinds.trackball],
          ['spinner', controlKinds.spinner],
          ['wheel', controlKinds.wheel],
        ],
        q.kind,
        (v) => {
          const next = newControl(v);
          delete q.machining;
          Object.assign(q, next, { x: q.x, up: q.up, assignment: q.assignment });
          controlId = q.id;
          update(true, 'control-kind');
        },
      );
      const measure = (key: 'x' | 'up' | 'diameter' | 'height' | 'depth', label: string) =>
        number('control-' + key, label, q[key], (n) => {
          q[key] = n;
        });
      controls.splice(
        0,
        1,
        sel,
        grid(addControl, removeControl),
        grid(
          kind,
          color('control-color', 'Control color', q.color, (v) => {
            q.color = v;
          }),
          note('control-label', 'Control label', q.label, (v) => {
            q.label = v;
            const field = sel.querySelector('select');
            if (field?.selectedOptions[0]) field.selectedOptions[0].text = v;
          }),
          note(
            'control-assignment',
            'Assignment',
            q.assignment,
            (v) => {
              q.assignment = v;
            },
            true,
          ),
          measure('x', 'Right of anchor'),
          measure('up', 'Forward'),
          measure('diameter', q.kind === 'wheel' ? 'Rim diameter' : 'Diameter'),
          measure('height', 'Height above'),
          measure('depth', 'Depth below'),
        ),
        node(
          'p',
          q.kind === 'wheel'
            ? 'Measure across the outside rim. Check the shaft opening, hand clearance and interface separately.'
            : 'Changing type keeps offsets and assignment. It resets the label, color and dimensions. Enter measured heights above and depths below the panel.',
        ),
      );
    }
    shell.append(details('Controls', ...controls), unload);
  }
  function render(c: Cabinet) {
    if (latest?.id !== c.id) {
      playerId = '';
      controlId = '';
      closed.clear();
      preset =
        c.form?.kind === 'accessible'
          ? 'access'
          : c.players?.stations.length === 4
            ? 'four'
            : c.players?.stations.length === 3
              ? 'trio'
              : c.players?.stations.length === 1
                ? 'solo'
                : 'duo';
      const choiceInput = select.querySelector('select');
      if (choiceInput) choiceInput.value = preset;
    }
    latest = c;
    if (editing !== c) build(c);
    checksFor(c);
  }
  return { render, selected: () => playerId };
}
