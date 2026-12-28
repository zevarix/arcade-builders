import { legendDescription } from '../model.mjs';
import {
  accessoryExamples,
  accessoryGroups,
  examplePart,
  exampleParts,
  type AccessoryExample,
} from './accessory-catalog.mjs';
import { accessoryChecks, type AccessoryCheck } from './accessory-checks.mjs';
import { copyCaster, exampleInset, lockingCasters, matchingCasters } from './caster-set.mjs';
import { accessoryAnchor, floorLevel } from './accessory-geometry.mjs';
import {
  accessoryCuts,
  accessoryFaces,
  accessoryLabels,
  casterBrakes,
  isPC,
  mounting,
  validateAccessories,
  virtualPart,
  panelMounted,
  type Accessory,
  type AccessoryField,
  type DetailField,
  type AccessoryKind,
} from './accessory-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { anchor, baseSupport, partFollow, supportCorners } from './support-follow.mjs';
import {
  choiceField,
  decimalInput,
  fieldGrid as fields,
  glyph,
  labeledField,
  readDecimal,
} from './desktop-dom.mjs';
import { errorMessage, factor, shown, units } from './dom.mjs';

interface Actions {
  commit: (c: Cabinet) => void;
  say: (message: string, problem?: boolean) => void;
  draw: () => void;
  question: (title: string, detail: string, label: string, apply: () => void) => void;
  report: () => void;
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', id = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  if (id) el.id = 'acc-' + id;
  return el;
}

function action(id: string, text: string, click: () => void, path?: string) {
  const b = node('button', text, id);
  b.type = 'button';
  b.onclick = click;
  if (path) {
    b.replaceChildren(glyph(path));
    b.title = text;
    b.ariaLabel = text;
  }
  return b;
}

function toggle(id: string, title: string, checked: boolean, change: (on: boolean) => void) {
  const label = node('label');
  const box = node('input', '', id);
  box.type = 'checkbox';
  box.checked = checked;
  box.onchange = () => change(box.checked);
  label.className = 'acc-toggle';
  label.append(box, title);
  return label;
}

function row(...items: HTMLElement[]) {
  const bar = node('div');
  bar.className = 'acc-row';
  bar.append(...items);
  return bar;
}

function choice<T extends string>(
  id: string,
  title: string,
  table: Record<T, string>,
  value: T,
  change: (key: T) => void,
) {
  const choices: [T, string][] = [];
  for (const key in table) choices.push([key, table[key]]);
  return choiceField('acc-' + id, title, choices, value, change);
}

function cutSummary(p: Accessory): string {
  if (!panelMounted(p)) return 'No panel cuts';
  const cuts = accessoryCuts(p);
  const holes = cuts.filter((c) => c.kind === 'fastener');
  const center = cuts.find((c) => c.kind !== 'fastener');
  const phrases: string[] = [];
  if (center) {
    phrases.push(
      center.kind === 'bore'
        ? 'Bore Ø' + shown(center.width) + ' ' + units()
        : 'Opening ' + shown(center.width) + ' × ' + shown(center.height) + ' ' + units(),
    );
  } else if (p.mount === 'opening' || p.mount === 'bore') {
    phrases.push('Cut size unknown');
  }
  if (holes[0])
    phrases.push(holes.length + ' fastener holes Ø' + shown(holes[0].width) + ' ' + units());
  else if (p.fastener || p.pitchX || p.pitchY) phrases.push('Fastener pattern incomplete');
  return phrases.join(' · ') || 'No panel cuts';
}

function overview(checks: AccessoryCheck[]) {
  const conflicts = checks.filter((check) => check.level === 'conflict').length;
  const unknowns = checks.filter((check) => check.level === 'unknown').length;
  return conflicts + (conflicts === 1 ? ' conflict' : ' conflicts') + ' · ' + unknowns + ' unknown';
}

function describe(p: Accessory) {
  return p.label + ' · ' + accessoryFaces[p.face] + ' · ' + cutSummary(p);
}

function describeSwap(p: Accessory) {
  const distances: [AccessoryField, string][] = [
    ['depth', 'Inside'],
    ['projection', 'Outside'],
    ['boxDepth', 'Cash box'],
    ['pull', 'Pull'],
    ['lockSpace', 'Lock'],
    ['cable', 'Cable'],
    ['clearance', 'Gap'],
  ];
  const dimensions: string[] = [];
  for (const [key, name] of distances) {
    const value = p[key];
    if (value !== null) dimensions.push(name + ' ' + shown(value) + ' ' + units());
  }
  if (p.swing !== null) dimensions.push('Swing ' + p.swing + '°');
  if (accessoryCuts(p).some((cut) => cut.kind === 'fastener')) {
    dimensions.push(
      'Spacing ' + shown(p.pitchX ?? 0) + ' × ' + shown(p.pitchY ?? 0) + ' ' + units(),
    );
  }
  return [describe(p), dimensions.join(' · ')].filter(Boolean).join('\n');
}

function removalLabels(p: Accessory): Record<Accessory['removal'], string> {
  const floor = p.face === 'floor';
  const horizontal = floor || p.face === 'deck' || p.face === 'top' || p.face === 'base';
  const side = p.face === 'right' || p.face === 'left';
  return {
    out: p.face === 'inside' ? 'Toward rear' : floor ? 'Lift up' : 'Outward',
    in: p.face === 'inside' ? 'Toward front' : floor ? 'Down' : 'Inward',
    left: side ? 'Toward rear' : 'Left',
    right: side ? 'Toward front' : 'Right',
    up: horizontal ? 'Toward player' : 'Up',
    down: horizontal ? 'Toward rear' : 'Down',
  };
}

function axes(face: Accessory['face']) {
  switch (face) {
    case 'deck':
      return 'From ledge rear';
    case 'top':
    case 'base':
      return 'From rear';
    case 'floor':
      return 'Ahead of base';
    case 'marquee':
      return 'From sign base';
    case 'display':
      return 'From ledge';
    case 'front':
      return 'Up front face';
    default:
      return 'From shell base';
  }
}

type Edit = (change: Partial<Accessory>, rebuild?: boolean) => boolean;
const rawUnits: Partial<Record<AccessoryField | DetailField, string>> = {
  mechanisms: '',
  swing: '°',
  channel: '',
  channels: '',
  amps: 'A',
  capacity: 'A',
  load: 'lb',
  rating: 'lb',
};

function measurement(
  key: AccessoryField | DetailField,
  title: string,
  value: number | null,
  change: Edit,
  say: Actions['say'],
) {
  const input = decimalInput(node('input', '', key));
  const unit = rawUnits[key];
  const scale = unit === undefined ? factor() : 1;
  const integer = unit === '';
  const max =
    key === 'mechanisms'
      ? 2
      : key === 'swing'
        ? 360
        : ['channel', 'channels', 'load', 'rating'].includes(key)
          ? 10000
          : 1000;
  input.min = String(
    (key === 'x' || key === 'up' || key === 'pivotX' || key === 'pivotY'
      ? -1000
      : key === 'channel'
        ? 1
        : 0) * scale,
  );
  input.max = String(max * scale);
  if (integer) {
    input.inputMode = 'numeric';
    input.step = '1';
  }
  input.placeholder = 'Unknown';
  input.value = value === null ? '' : unit === undefined ? shown(value) : String(value);
  let displayed = input.value;
  function invalid() {
    input.value = displayed;
    const format = integer ? 'a whole number' : 'a number';
    say(
      'Enter ' +
        format +
        ' from ' +
        input.min +
        ' to ' +
        input.max +
        ' for ' +
        title +
        ', or clear it if unknown.',
      true,
    );
  }
  input.onchange = () => {
    const next = readDecimal(input, value, displayed, scale);
    if (next === undefined || !input.validity.valid) return invalid();
    if (next === 0 && ['wheelDiameter', 'wheelWidth', 'pedalTip', 'pedalWidth'].includes(key)) {
      input.value = displayed;
      say('Enter a positive measurement or leave it blank.', true);
      return;
    }
    if (next !== value && !change({ [key]: next })) {
      input.value = displayed;
      return;
    }
    displayed = input.value;
    value = next;
  };
  // A partial number typed in an empty field can blur without a change event.
  input.onblur = () => {
    if (input.validity.badInput) invalid();
  };
  return labeledField(unit ? title + ' (' + unit + ')' : title, input);
}

type TextKey =
  'loadNote' | 'label' | 'connector' | 'group' | 'profile' | 'route' | 'software' | 'retention';

function partFields(
  c: Cabinet,
  p: Accessory,
  change: Edit,
  say: Actions['say'],
  disclosure: Map<string, boolean>,
) {
  const root = node('div', '', 'fields');
  const { kind, face } = p;
  const floor = face === 'floor';
  const inside = face === 'inside';
  const reserved = virtualPart(kind);
  const horizontal = floor || face === 'deck' || face === 'base' || face === 'top';
  const controlBound = kind === 'led' && face === 'deck' && !!p.control && !c.mount;
  const showLighting =
    p.lighting !== 'off' ||
    [
      'led',
      'strip',
      'driver',
      'supply',
      'coin',
      'replica',
      'hatch',
      'lightbox',
      'aux',
      'nudge',
      'flipper',
      'launch',
    ].includes(kind);

  function section(title: string, ...items: HTMLElement[]) {
    const details = node('details');
    const optional = title === 'Lighting' && !showLighting;
    const key = optional ? 'Optional lighting' : title;
    details.open = disclosure.get(key) ?? !optional;
    details.append(node('summary', title), ...items);
    details.ontoggle = () => {
      if (!details.isConnected) return;
      disclosure.set(key, details.open);
    };
    root.append(details);
  }
  function amount(key: AccessoryField | DetailField, title: string) {
    return measurement(key, title, p[key] ?? null, change, say);
  }
  function note(key: TextKey, title: string, placeholder = 'Unknown') {
    const input = node('input', '', key);
    input.type = 'text';
    input.maxLength = key === 'label' ? 80 : 160;
    input.placeholder = placeholder;
    let value = p[key] ?? '';
    input.value = value;
    input.onchange = () => {
      const next = input.value.trim();
      if (key === 'label' && !next) say('Give this part a label.', true);
      else if (next !== value && change({ [key]: next })) value = next;
      input.value = value;
    };
    return labeledField(title, input);
  }

  const color = node('input', '', 'color');
  color.type = 'color';
  color.value = p.color;
  color.onchange = () => change({ color: color.value });
  const label = note('label', 'Label');
  label.className = 'wide';
  const placement = fields(
    label,
    choice('face', 'Location', accessoryFaces, face, (next) => change({ face: next }, true)),
    labeledField('Color', color),
  );
  if (baseSupport(p))
    placement.append(
      choice(
        'corner',
        'Position on resize',
        supportCorners,
        partFollow(c, p)?.corner ?? 'fixed',
        (v) => change({ follow: anchor(v) }),
      ),
    );
  if (kind === 'led') {
    const controls: [string, string][] = [['', 'Manual placement']];
    for (const part of c.source?.design.parts ?? []) {
      const legend = legendDescription(part);
      controls.push([part.id, part.label + (legend ? ' · ' + legend : '')]);
    }
    if (p.control && !controls.some(([id]) => id === p.control))
      controls.push([p.control, 'Missing control · ' + p.control]);
    const select = choiceField(
      'acc-control',
      'Controller snapshot',
      controls,
      p.control,
      (control) => change({ control }, true),
    );
    select.className = 'wide';
    placement.append(select);
    const hint = node(
      'p',
      controlBound
        ? 'Center follows the snapshot. Choose manual placement to edit its position.'
        : 'On a deck without a mount, select a linked control to follow its center. Other locations use manual placement.',
    );
    hint.className = 'wide';
    placement.append(hint);
  }

  const xLabel = face === 'left' || face === 'right' ? 'From rear' : 'From left';
  if (controlBound) {
    const anchor = accessoryAnchor(c, p);
    for (const key of ['x', 'up'] as const) {
      const input = decimalInput(node('input', '', key));
      input.disabled = true;
      input.value = anchor ? shown(anchor[key]) : '';
      input.placeholder = 'Unknown';
      placement.append(labeledField(key === 'x' ? xLabel : axes(face), input));
    }
  } else placement.append(amount('x', xLabel), amount('up', axes(face)));
  const projection = floor ? 'Reserved height' : face === 'base' ? 'Loaded height' : 'Projection';
  placement.append(
    amount('width', 'Width'),
    amount('height', horizontal ? 'Along face' : 'Height'),
    amount('depth', inside ? 'Toward front' : floor ? 'Below floor' : 'Inside depth'),
    amount('projection', projection),
    amount('inset', inside ? 'From rear' : 'Inset'),
    amount('clearance', kind === 'caster' ? 'Swivel clearance' : 'Clearance'),
  );
  if (!reserved) {
    const ownership = toggle('owned', 'Already owned or donated', p.owned, (owned) =>
      change({ owned }),
    );
    ownership.classList.add('wide');
    placement.append(ownership);
  }
  section(
    'Placement · ' + units(),
    node(
      'p',
      baseSupport(p)
        ? 'Measure centers from the rear left. Follow a corner to keep distances from its edges when resizing the base.'
        : 'Locate the center on the face. Leave unknown measurements blank.',
    ),
    placement,
  );

  if (reserved) {
    if (kind === 'player')
      section(
        'Sightline',
        fields(amount('playerDistance', 'Min. screen distance'), amount('eyeHeight', 'Eye height')),
      );
    root.append(node('p', 'Reserved floor space is excluded from cuts and Budget.'));
    return root;
  }

  const mount = choice('mount', 'Mounting method', mounting, p.mount, (next) =>
    change({ mount: next }, true),
  );
  const bore = fields();
  const mountingNotes: HTMLElement[] = [];
  if (floor || inside || p.mount === 'free') {
    mountingNotes.push(
      node('p', 'Panel cuts and fasteners are disabled here. Entered dimensions are retained.'),
    );
  } else {
    if (p.mount === 'opening')
      bore.append(
        amount('openingWidth', 'Opening width'),
        amount('openingHeight', 'Opening height'),
      );
    if (p.mount === 'bore') bore.append(amount('diameter', 'Bore diameter'));
    bore.append(
      amount('fastener', 'Fastener Ø'),
      amount('pitchX', 'Across spacing'),
      amount('pitchY', horizontal ? 'Length spacing' : 'Up spacing'),
    );
    mountingNotes.push(
      bore,
      node(
        'p',
        'Fastener centers are symmetric. Enter a diameter and positive spacing on one or both axes to add holes.',
      ),
    );
  }
  section('Mounting', mount, ...mountingNotes, note('retention', 'Retention'));

  const specialty = fields();
  if (kind === 'coin')
    specialty.append(amount('mechanisms', 'Mechanisms'), amount('boxDepth', 'Extra box depth'));
  if (kind === 'sensor' || kind === 'bar') specialty.append(amount('border', 'Screen border'));
  if (kind === 'kick' || kind === 'lightbox' || kind === 'graphic') {
    specialty.append(
      amount('activeWidth', 'Visible width'),
      amount('activeHeight', 'Visible height'),
      amount('bezel', 'Bezel width'),
    );
  }
  if (kind === 'caster' || kind === 'foot' || kind === 'handle') {
    specialty.append(amount('load', 'Applied load'), amount('rating', 'Load rating'));
    if (kind !== 'handle') specialty.append(amount('adjust', 'Adjustment'));
  }
  if (kind === 'caster') {
    const brake = choice('brake', 'Brake type', casterBrakes, p.brake ?? 'unknown', (brake) =>
      change({ brake }),
    );
    const evidence = note('loadNote', 'Load evidence', 'Drawing, test or source');
    evidence.className = 'wide';
    specialty.prepend(brake, amount('lockSpace', 'Brake access'));
    specialty.append(evidence);
    section(
      'Caster',
      specialty,
      node(
        'p',
        'Enter extra space on each side for swivel, then for reaching the brake. Check the full sweep, mounting, loads and access on the actual assembly.',
      ),
    );
  } else if (specialty.childElementCount) section(accessoryLabels[kind], specialty);

  if (
    (kind === 'caster' && face === 'base') ||
    (kind === 'panel' && panelMounted(p) && p.mount === 'opening')
  ) {
    const caster = kind === 'caster';
    section(
      caster ? 'Wheel and pedal' : 'Cover fit',
      node(
        'p',
        caster
          ? 'Pivot offsets start at the mounting center. Positive is right or toward the player. Measure trail from pivot to axle, pedal tip from pivot to outer edge.'
          : 'Opening and cover share a center. Enter the overlap required per edge and the intact web needed around each hole.',
      ),
      caster
        ? fields(
            amount('pivotX', 'Pivot across'),
            amount('pivotY', 'Pivot forward'),
            amount('trail', 'Axle trail'),
            amount('wheelDiameter', 'Wheel Ø'),
            amount('wheelWidth', 'Tread width'),
            amount('pedalTip', 'Pedal tip'),
            amount('pedalWidth', 'Pedal width'),
          )
        : fields(amount('seatMin', 'Min. overlap'), amount('webMin', 'Min. web')),
      node('div', '', 'detail'),
    );
  }

  const travel = fields(
    choice('removal', 'Removal', removalLabels(p), p.removal, (removal) => change({ removal })),
    amount('pull', kind === 'coin' ? 'Box removal' : 'Pull distance'),
    amount('reach', 'Max. reach'),
    amount('cable', 'Cable space'),
    amount('vent', 'Vent space'),
  );
  if (
    kind !== 'caster' &&
    (p.lockSpace !== null || ['coin', 'hatch', 'lock', 'panel', 'latch'].includes(kind))
  )
    travel.append(amount('lockSpace', 'Lock access'));
  if (p.swing !== null || ['coin', 'hatch', 'hinge', 'panel', 'latch'].includes(kind))
    travel.append(amount('swing', 'Left hinge swing'));
  section(
    'Access and wiring',
    travel,
    note('connector', 'Connector'),
    note('route', 'Cable route'),
  );

  const driver = kind === 'driver',
    supply = kind === 'supply';
  const lighting = fields(note('group', 'Lighting group', 'Group name'));
  if (driver || supply) {
    lighting.append(amount('capacity', 'Capacity'));
    if (driver) lighting.append(amount('channels', 'Channel count'));
  } else {
    lighting.prepend(
      choice(
        'lighting',
        'Preview',
        { off: 'Unlit', solid: 'Single color', addressed: 'Addressed' },
        p.lighting,
        (lighting) => change({ lighting }),
      ),
    );
    lighting.append(
      amount('channel', 'First channel'),
      amount('channels', 'Channels used'),
      amount('amps', 'Load'),
    );
    if (kind === 'strip') lighting.append(amount('stripLength', 'Strip length'));
  }
  const lightItems = [
    lighting,
    note('profile', 'Lighting profile', 'Optional'),
    note('software', 'Software mapping', 'Optional'),
  ];
  if (!driver && !supply)
    lightItems.push(
      toggle('reducedMotion', 'Reduce motion', p.reducedMotion, (reducedMotion) =>
        change({ reducedMotion }),
      ),
    );
  lightItems.push(
    node(
      'p',
      'Match the group on lights, controller and supply. Addresses start at 1. Preview is static.',
    ),
  );
  section('Lighting', ...lightItems);

  if (isPC(kind))
    root.append(
      node(
        'p',
        'Individual PC components replace the complete computer in Budget. A tray alone keeps the computer estimate.',
      ),
    );
  if (kind === 'replica' || kind === 'hatch')
    root.append(node('p', 'Add a separate auxiliary button for a working credit switch.'));
  return root;
}

function legend() {
  const key = node('div', '', 'key');
  for (const title of ['Opening', 'Fastener', 'Inside', 'Space']) {
    const item = node('span', title);
    item.className = 'acc-' + title.toLowerCase();
    key.append(item);
  }
  return key;
}

function kindPicker(change: (kind: AccessoryKind) => void) {
  const select = node('select', '', 'kind');
  const kinds: AccessoryKind[] = [];
  for (const [title, kindsInGroup] of Object.entries(accessoryGroups)) {
    const group = node('optgroup');
    group.label = title;
    for (const kind of kindsInGroup) {
      kinds.push(kind);
      group.append(new Option(accessoryLabels[kind], kind));
    }
    select.append(group);
  }
  select.onchange = () => {
    const kind = kinds[select.selectedIndex];
    if (kind && select.value === kind) change(kind);
  };
  return labeledField('Single part', select);
}

function checkChanges(
  before: AccessoryCheck[],
  after: AccessoryCheck[],
  oldId: string,
  newId: string,
) {
  const messages = (checks: AccessoryCheck[], id: string) =>
    checks.filter((check) => check.id === id).map((check) => check.level + ' · ' + check.message);
  const from = messages(before, oldId),
    to = messages(after, newId);
  return [
    ...from.filter((line) => !to.includes(line)).map((line) => 'Removed ' + line),
    ...to.filter((line) => !from.includes(line)).map((line) => 'New ' + line),
  ].join('\n');
}

function replacement(c: Cabinet, current: Accessory, kind: AccessoryKind) {
  const next = examplePart(c, kind);
  const onPanel = (part: Accessory) => part.face !== 'inside' && part.face !== 'floor';
  const keep = next.face === current.face || (onPanel(next) && onPanel(current));
  // A replacement keeps compatible coordinates but gets its own Budget identity.
  const { face, x, up, inset } = current;
  const part = { ...next, ...(keep ? { face, x, up, inset } : {}) };
  const follow = partFollow(c, current);
  if (keep && follow && baseSupport(part)) part.follow = follow;
  return { part, keep };
}

export function accessoryEditor(host: HTMLElement, h: Actions) {
  let latest: Cabinet;
  let active = '',
    spaces = true;
  let kind: AccessoryKind = 'coin',
    example: AccessoryExample = 'stereo';
  let editing: Cabinet | undefined;
  const disclosure = new Map<string, boolean>();
  const preview = node('p', '', 'preview');
  const status = node('p', '', 'status');
  status.role = 'status';
  const list = node('div', '', 'list');
  list.role = 'toolbar';
  list.ariaOrientation = 'vertical';
  list.ariaLabel = 'Cabinet parts';
  // Keep even a full cabinet one Tab stop away from the inspector.
  list.onkeydown = (event) => {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) return;
    const buttons = Array.from(list.querySelectorAll('button'));
    const index = buttons.indexOf(target);
    const destination = {
      ArrowDown: (index + 1) % buttons.length,
      ArrowUp: index - 1,
      Home: 0,
      End: -1,
    }[event.key];
    if (destination === undefined) return;
    event.preventDefault();
    const button = buttons.at(destination);
    if (!button) return;
    target.tabIndex = -1;
    button.tabIndex = 0;
    button.focus();
  };
  const inspector = node('div', '', 'inspector');
  const title = node('strong', '', 'title');
  const cuts = node('p', '', 'cuts');
  const results = node('details', '', 'checks');
  const summary = node('summary');
  const issues = node('ul');
  results.append(summary, issues);
  const body = node('div');
  const add = action('add', 'Add', () => append([examplePart(latest, kind)]));
  const swap = action('replace', 'Swap', replace);
  const duplicate = action('duplicate', 'Duplicate part', copy, 'M8 8h12v12H8zM4 16V4h12');
  const remove = action(
    'remove',
    'Remove part',
    discard,
    'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  );
  const report = action('report', 'Export parts & trim', h.report);
  const apply = action('apply', 'Add set', applyExample);
  const roll = action('casters', 'Locking casters', previewCasters);
  const match = action('match', 'Copy to other casters', copyDimensions);
  const lift = node('p', '', 'lift');
  const picker = kindPicker((value) => {
    kind = value;
    updatePreview();
  });
  const sets = choice('example', 'Editable example', accessoryExamples, example, (value) => {
    example = value;
  });
  const showSpaces = toggle('spaces', 'Show spaces', spaces, (on) => {
    spaces = on;
    h.draw();
  });
  const selectedRow = row(title, duplicate, remove);
  title.tabIndex = -1;
  inspector.append(selectedRow, cuts, lift, match, results, body);
  host.append(
    row(picker, add, swap),
    preview,
    row(sets, apply),
    node('p', 'Example sizes are unverified. Check the drawing and sample before cutting.'),
    row(roll),
    row(showSpaces, report),
    node(
      'p',
      'Inspection overlay · Hidden hardware stays in front for selection. Show spaces adds clearance guides. Return to Shell for the solid view.',
    ),
    legend(),
    status,
    list,
    inspector,
    node(
      'p',
      'Placement checks cover entered geometry only. Verify fit, wiring, loads and access separately.',
    ),
  );

  const parts = () => latest.accessories ?? [];
  const selectedPart = () => parts().find((item) => item.id === active);

  function updatePreview() {
    const sample = examplePart(latest, kind);
    preview.textContent = accessoryFaces[sample.face] + ' · ' + cutSummary(sample);
  }

  function save(items: Accessory[], select: string, retain = false, base = latest) {
    try {
      const next: Cabinet = {
        ...base,
        schemaVersion: base.schemaVersion >= 7 ? base.schemaVersion : 6,
        accessories: validateAccessories(items),
      };
      active = select;
      editing = retain ? next : undefined;
      h.commit(next);
      return latest === next;
    } catch (error) {
      h.say(errorMessage(error), true);
      return false;
    } finally {
      editing = undefined;
    }
  }

  function update(change: Partial<Accessory>, rebuild = false) {
    const focus = document.activeElement;
    const accepted = save(
      parts().map((p) => {
        if (p.id !== active) return p;
        const updated = { ...p, ...change };
        if (!baseSupport(updated)) delete updated.follow;
        else {
          const mode = change.follow ?? partFollow(latest, p);
          if (mode) {
            updated.follow = { ...mode };
            if (change.x !== undefined) updated.follow.pendingX = null;
            if (change.up !== undefined) updated.follow.pendingY = null;
          }
        }
        return updated;
      }),
      active,
      !rebuild,
    );
    if (accepted && rebuild && focus instanceof HTMLElement && focus.id) {
      document.getElementById(focus.id)?.focus({ preventScroll: true });
    }
    return accepted;
  }

  function reveal() {
    title.focus({ preventScroll: true });
    selectedRow.scrollIntoView({ block: 'nearest' });
  }

  function choose(id: string) {
    if (!parts().some((item) => item.id === id)) return;
    active = id;
    render(latest);
    h.draw();
    reveal();
  }

  function room(count: number) {
    if (parts().length + count <= 96) return true;
    h.say('A cabinet holds up to 96 parts. Remove a part or choose a smaller set.', true);
    return false;
  }

  function append(items: Accessory[]) {
    const first = items[0];
    if (first && room(items.length) && save([...parts(), ...items], first.id)) reveal();
  }

  function previewCasters() {
    const { added, next, replaced } = lockingCasters(latest);
    const items = next.accessories ?? [];
    if (!room(items.length - parts().length)) return;
    const first = added[0];
    if (!first) return;
    h.question(
      'Fit four locking casters?',
      'Wheel and swivel lock at each corner. Example centers sit ' +
        shown(exampleInset) +
        ' ' +
        units() +
        ' from both edges and follow the base. Enter actual dimensions and load evidence after adding.' +
        (replaced.length
          ? '\n\nReplace these feet and casters\n' +
            replaced.join('\n') +
            '\n\nExisting Budget edits stay with the old parts.'
          : '\n\nNo feet or casters to replace.') +
        '\nOther hardware stays. Undo restores the previous supports.',
      'Fit four casters',
      () => {
        if (save(items, first.id, false, next)) reveal();
      },
    );
  }

  function copyDimensions() {
    const current = selectedPart();
    if (!current) return;
    const others = matchingCasters(latest, current);
    if (!others.length) return;
    h.question(
      'Match three other casters?',
      'Replace the brake type, pivot offsets, wheel and pedal measurements, mounting dimensions, height, inset, adjustment and clearances with those from ' +
        current.label +
        '. Blank measurements will clear old values.\n\n' +
        others.map((p) => p.label).join('\n') +
        '\n\nKeep each center, load, rating, evidence and Budget row. Undo restores all three.',
      'Copy measurements',
      () => {
        if (
          save(
            parts().map((p) => (others.includes(p) ? copyCaster(current, p) : p)),
            current.id,
          )
        )
          reveal();
      },
    );
  }

  function applyExample() {
    const items = exampleParts(latest, example);
    if (!room(items.length)) return;
    const checks = accessoryChecks({ ...latest, accessories: [...parts(), ...items] });
    h.question(
      'Add ' + accessoryExamples[example] + '?',
      items.map(describe).join('\n') +
        '\n\nAfter adding · ' +
        overview(checks) +
        '\nExisting parts stay in place. Edit each new part independently. Undo removes this set together.',
      'Add set',
      () => append(items),
    );
  }

  function replace() {
    const before = selectedPart();
    if (!before) return;
    const { part, keep } = replacement(latest, before, kind);
    const next = parts().map((p) => (p.id === active ? part : p));
    const from = accessoryChecks(latest);
    const to = accessoryChecks({ ...latest, accessories: next });
    const changed = checkChanges(from, to, before.id, part.id);
    h.question(
      'Replace ' + before.label + '?',
      'Current · ' +
        describeSwap(before) +
        '\nNew · ' +
        describeSwap(part) +
        '\n\n' +
        (keep
          ? 'Keep the face, manual center and inset. Reset all other fields to example values.'
          : 'Use the example location and reset all fields to example values.') +
        (virtualPart(before.kind)
          ? ''
          : '\nBudget detaches any edits to the old row. Prices and stock stay with the original part.') +
        '\nCabinet checks · ' +
        overview(from) +
        ' → ' +
        overview(to) +
        (changed ? '\n\n' + changed : '') +
        '\nUndo restores the original part.',
      'Replace part',
      () => {
        if (save(next, part.id)) reveal();
      },
    );
  }

  function copy() {
    const current = selectedPart();
    if (!current) return;
    const label = current.label.slice(0, 73) + ' (copy)';
    append([{ ...current, id: crypto.randomUUID(), label }]);
  }

  function discard() {
    const current = selectedPart();
    if (!current) return;
    const next = parts().filter((p) => p.id !== active);
    const index = parts().indexOf(current);
    const neighbor = next[index] ?? next.at(-1);
    h.question(
      'Remove ' + current.label + '?',
      describe(current) + '\nThis removes its geometry and checks. Undo restores the part.',
      'Remove part',
      () => {
        if (!save(next, neighbor?.id ?? '')) return;
        if (neighbor) reveal();
        else add.focus();
      },
    );
  }

  function populate(items: Accessory[]) {
    list.replaceChildren();
    for (const part of items) {
      const b = action('', '', () => choose(part.id));
      b.dataset['part'] = part.id;
      b.ariaPressed = String(part.id === active);
      b.tabIndex = part.id === active ? 0 : -1;
      const dot = node('span');
      dot.ariaHidden = 'true';
      const name = node('span');
      const info = node('small');
      b.append(dot, name, info);
      list.append(b);
    }
  }

  function refreshList(items: Accessory[], checks: AccessoryCheck[]) {
    const conflicts = new Set(
      checks.filter((check) => check.level === 'conflict').map((check) => check.id),
    );
    const unknowns = new Set(
      checks.filter((check) => check.level === 'unknown').map((check) => check.id),
    );
    for (const [index, item] of items.entries()) {
      const button = list.children[index];
      if (!(button instanceof HTMLButtonElement)) continue;
      const [dot, name, info] = button.children;
      if (!(dot instanceof HTMLElement) || !name || !info) continue;
      dot.style.backgroundColor = item.color;
      name.textContent = item.label;
      const state = conflicts.has(item.id) ? 'Conflict' : unknowns.has(item.id) ? 'Unknown' : '';
      info.textContent = accessoryFaces[item.face] + (state ? ' · ' + state : '');
      button.classList.toggle('acc-conflict', conflicts.has(item.id));
    }
  }

  function refreshChecks(checks: AccessoryCheck[]) {
    const own = checks.filter((check) => check.id === active);
    const notes = own.filter((check) => check.level === 'note').length;
    summary.textContent =
      'Checks · ' +
      overview(own) +
      (notes ? ' · ' + notes + (notes === 1 ? ' note' : ' notes') : '');
    issues.replaceChildren();
    for (const [level, label] of [
      ['conflict', 'Conflict'],
      ['unknown', 'Unknown'],
      ['note', 'Note'],
    ] as const) {
      for (const check of own) {
        if (check.level !== level) continue;
        const line = node('li', label + ' · ' + check.message);
        line.className = 'acc-' + level;
        issues.append(line);
      }
    }
    results.hidden = own.length === 0;
  }

  function render(c: Cabinet) {
    if (latest?.id !== c.id) {
      active = '';
      disclosure.clear();
      results.open = false;
    }
    // Undo and redo of a swap restore the part at the same position in the list.
    const index = active ? parts().findIndex((p) => p.id === active) : -1;
    latest = c;
    const items = parts();
    const current = selectedPart() ?? items[index] ?? items[0];
    active = current?.id ?? '';
    const checks = items.length ? accessoryChecks(c) : [];
    const panel = host.closest('#cab-pane');
    const top = panel?.scrollTop ?? 0;
    // A blur can commit just before the next click. Keep those targets alive.
    if (editing !== c) {
      updatePreview();
      populate(items);
      body.replaceChildren();
      if (current) body.append(partFields(c, current, update, h.say, disclosure));
    }
    status.textContent = items.length
      ? items.length + (items.length === 1 ? ' part' : ' parts') + ' · ' + overview(checks)
      : 'Add a part or choose an example to start.';
    swap.hidden = list.hidden = inspector.hidden = !current;
    if (current) {
      title.textContent = accessoryLabels[current.kind];
      match.hidden = !matchingCasters(c, current).length;
      lift.hidden = !(baseSupport(current) && current.kind === 'caster');
      if (!lift.hidden) {
        const floor = floorLevel(c);
        const stand = c.form ? c.form.supportHeight : 0;
        const front = c.shell.front;
        const height =
          floor.incomplete || stand === null || front === null ? null : floor.lift + stand + front;
        lift.textContent =
          casterBrakes[current.brake ?? 'unknown'] +
          ' · ' +
          (height === null
            ? 'Measure all support heights to check the front ledge.'
            : 'Front ledge above floor ' + shown(height) + ' ' + units()) +
          ' · Verify restraint and stability in person.';
      }
      const detail = body.querySelector('#acc-detail');
      if (detail instanceof HTMLElement)
        void import('./accessory-detail.mjs')
          .then(({ previewHardware }) => {
            if (selectedPart() === current && detail.isConnected)
              previewHardware(detail, current, units());
          })
          .catch((e) => h.say(errorMessage(e), true));
      cuts.textContent = cutSummary(current);
      swap.title = 'Replace ' + current.label;
      refreshList(items, checks);
      refreshChecks(checks);
      if (editing !== c) {
        const selected = list.querySelector('button[aria-pressed="true"]');
        if (selected instanceof HTMLButtonElement) {
          const y = selected.offsetTop;
          if (y < list.scrollTop || y + selected.offsetHeight > list.scrollTop + list.clientHeight)
            list.scrollTop = y;
        }
      }
    }
    if (panel) panel.scrollTop = top;
  }

  return { render, choose, selected: () => active, spaces: () => spaces };
}
