import {
  defaultDesign,
  normalizeDesign,
  resizePanel,
  movePart,
  inspectDesign,
  svgDocument,
  createPart,
  COLORS,
  createGroup,
  groupForPart,
  setGroupMember,
  removeGroup,
  deletePart,
  GROUP_LAYOUTS,
  groupActionButtons,
  applyGroupLayout,
  supportsGroupLayout,
  layoutDefaultSpacing,
} from './model.mjs';
import { palettes } from './vendor/themes.mjs';
import { buildPlan, pngImage } from './exports.mjs';
const $ = (id) => document.getElementById(id),
  svg = $('layout'),
  root = document.documentElement;
const canvas = svg.parentElement,
  canvasRemove = $('canvas-remove');
// Preserve the legacy storage namespace across the product rename.
const DESIGN_KEY = 'arcade-planner/design-v1',
  THEME_KEY = 'arcade-planner/appearance-v1';
const storage = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
};
let design = defaultDesign(),
  selected = 'b1',
  activeGroup = null,
  past = [],
  future = [],
  drag = null;
try {
  const saved = localStorage.getItem(DESIGN_KEY);
  if (saved !== null) {
    design = normalizeDesign(JSON.parse(saved));
    $('save-state').textContent = 'Saved locally on this device';
  } else $('save-state').textContent = 'New design - edits auto-save on this device';
} catch {
  $('save-state').textContent = 'Saved design unavailable - use Save JSON to keep a backup';
}
if (!design.parts.some((p) => p.id === selected)) selected = design.parts[0]?.id ?? null;
activeGroup = groupForPart(design, selected)?.id ?? design.groups[0]?.id ?? null;
const ns = 'http://www.w3.org/2000/svg',
  round = (v) => Math.round(v * 10000) / 10000;
const factor = () => ($('units').value === 'mm' ? 25.4 : 1);
const shown = (v) => String(round(v * factor()));
const snap = () => Number($('snap').value);
const status = (s) => {
  $('status').textContent = s;
};
const part = () => design.parts.find((p) => p.id === selected);
const selectedGroup = () => groupForPart(design, selected);
const currentGroup = () => design.groups.find((g) => g.id === activeGroup);
function save() {
  const saved = storage.set(DESIGN_KEY, design);
  $('save-state').textContent = saved
    ? 'Saved locally on this device'
    : 'Not saved - browser storage unavailable. Save JSON to keep your work.';
  $('save-state').classList.toggle('problem', !saved);
}
function remember(before) {
  past.push(before);
  if (past.length > 100) past.shift();
  future = [];
}
function commit(next, message) {
  const validated = normalizeDesign(next);
  if (JSON.stringify(validated) !== JSON.stringify(design)) {
    remember(design);
    design = validated;
    save();
  }
  render();
  if (message) status(message);
}
function safe(fn) {
  try {
    fn();
  } catch (e) {
    status(e.message);
    render();
    $('warnings').textContent = e.message;
    $('warnings').classList.add('problem');
  }
}
function el(tag, attrs = {}, text) {
  const n = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}
function applyAppearance() {
  root.dataset.palette = $('theme-palette').value;
  root.dataset.theme = $('theme-mode').value;
  storage.set(THEME_KEY, { palette: root.dataset.palette, mode: root.dataset.theme });
}
const groups = new Map();
for (const p of palettes) {
  if (!groups.has(p.collection)) {
    const g = document.createElement('optgroup');
    g.label = p.group;
    groups.set(p.collection, g);
  }
  const option = document.createElement('option');
  option.value = p.key;
  option.textContent = p.name;
  groups.get(p.collection).append(option);
}
$('theme-palette').replaceChildren(...groups.values());
const appearance = storage.get(THEME_KEY);
$('theme-palette').value = palettes.some((p) => p.key === appearance?.palette)
  ? appearance.palette
  : 'gaming/consoles/nintendo/nessy';
$('theme-mode').value = appearance?.mode === 'light' ? 'light' : 'dark';
applyAppearance();
$('theme-palette').addEventListener('change', applyAppearance);
$('theme-mode').addEventListener('change', applyAppearance);
// Position an editor-only native button in CSS pixels, outside the measured SVG.
function updateRemoveButton() {
  const b = part(),
    matrix = svg.getScreenCTM();
  if (!b || drag || !matrix) {
    canvasRemove.hidden = true;
    return;
  }
  const bounds = canvas.getBoundingClientRect();
  const scale = Math.hypot(matrix.a, matrix.b);
  const toCanvas = (x, y) => {
    const point = new DOMPoint(x, y).matrixTransform(matrix);
    return { x: point.x - bounds.left, y: point.y - bounds.top };
  };
  const center = toCanvas(b.x, b.y);
  if (
    !scale ||
    center.x < 0 ||
    center.y < 0 ||
    center.x > bounds.width ||
    center.y > bounds.height
  ) {
    canvasRemove.hidden = true;
    return;
  }
  canvasRemove.setAttribute('aria-label', 'Remove ' + b.label);
  canvasRemove.title = 'Remove ' + b.label;
  canvasRemove.hidden = false;
  const half = canvasRemove.offsetWidth / 2,
    margin = 3,
    r = (b.diameter * scale) / 2;
  const diagonal = r * Math.SQRT1_2 + half + margin,
    straight = r + half + margin;
  const clamp = (v, size) => Math.max(half + margin, Math.min(size - half - margin, v));
  const circles = design.parts.map((p) => ({ ...toCanvas(p.x, p.y), r: (p.diameter * scale) / 2 }));
  // Prefer the upper right; use another free position near an edge or crowded controls.
  const offsets = [
    [diagonal, -diagonal],
    [-diagonal, -diagonal],
    [diagonal, diagonal],
    [-diagonal, diagonal],
    [0, -straight],
    [straight, 0],
    [0, straight],
    [-straight, 0],
  ];
  let best = null;
  for (const [dx, dy] of offsets) {
    const x = clamp(center.x + dx, bounds.width),
      y = clamp(center.y + dy, bounds.height);
    const overlap = circles.reduce(
      (sum, c) =>
        sum +
        Math.max(
          0,
          c.r +
            margin -
            Math.hypot(
              Math.max(0, Math.abs(c.x - x) - half),
              Math.max(0, Math.abs(c.y - y) - half),
            ),
        ),
      0,
    );
    const score = overlap * 100 + Math.hypot(x - center.x - dx, y - center.y - dy);
    if (!best || score < best.score) best = { x, y, score };
  }
  canvasRemove.style.left = best.x - half + 'px';
  canvasRemove.style.top = best.y - half + 'px';
}
function updateGroupOutlines() {
  svg.querySelector('.group-outlines')?.remove();
  const layer = el('g', {
    class: 'group-outlines',
    'pointer-events': 'none',
    'aria-hidden': 'true',
  });
  for (const group of design.groups) {
    const members = design.parts.filter((p) => group.members.includes(p.id));
    if (!members.length) continue;
    const left = Math.min(...members.map((p) => p.x - p.diameter / 2)) - 0.16;
    const top = Math.min(...members.map((p) => p.y - p.diameter / 2)) - 0.16;
    const right = Math.max(...members.map((p) => p.x + p.diameter / 2)) + 0.16;
    const bottom = Math.max(...members.map((p) => p.y + p.diameter / 2)) + 0.16;
    const outline = el('g', {
      class: 'group-outline',
      'data-group-id': group.id,
      'data-active': group.id === activeGroup,
    });
    const geometry = {
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
      rx: 0.25,
      fill: 'none',
      'vector-effect': 'non-scaling-stroke',
    };
    outline.append(
      el('rect', { ...geometry, class: 'group-outline-shadow' }),
      el('rect', { ...geometry, class: 'group-outline-line' }),
    );
    layer.append(outline);
  }
  svg.insertBefore(layer, svg.querySelector('.component'));
}
function draw() {
  const { width: w, depth: h, radius, color, trim } = design.panel,
    drill = $('view').value === 'drill',
    pad = Math.max(w, h) * 0.065 + 0.32;
  svg.setAttribute('viewBox', [-pad, -pad, w + pad * 2, h + pad * 2].join(' '));
  svg.setAttribute('role', 'group');
  svg.replaceChildren();
  const defs = el('defs'),
    clip = el('clipPath', { id: 'panel-clip' });
  clip.append(el('rect', { width: w, height: h, rx: radius }));
  defs.append(clip);
  const pattern = el('pattern', {
    id: 'inch-grid',
    width: 1,
    height: 1,
    patternUnits: 'userSpaceOnUse',
  });
  pattern.append(
    el('path', {
      d: 'M1 0H0V1',
      fill: 'none',
      stroke: drill ? '#999' : '#fff',
      'stroke-opacity': drill ? 0.5 : 0.19,
      'stroke-width': 0.018,
    }),
  );
  defs.append(pattern);
  svg.append(
    defs,
    el('rect', {
      width: w,
      height: h,
      rx: radius,
      fill: drill ? '#fff' : color,
      stroke: drill ? '#151515' : trim,
      'stroke-width': 0.09,
    }),
  );
  if ($('grid').checked)
    svg.append(
      el('rect', {
        width: w,
        height: h,
        fill: 'url(#inch-grid)',
        'clip-path': 'url(#panel-clip)',
        'pointer-events': 'none',
      }),
    );
  const dim = el('g', {
    fill: 'var(--ink)',
    stroke: 'var(--ink-2)',
    'stroke-width': 0.025,
    'pointer-events': 'none',
  });
  const offset = pad * 0.44,
    fs = Math.max(w, h) * 0.026;
  dim.append(
    el('path', {
      d:
        'M0 ' +
        -offset +
        'H' +
        w +
        'M0 ' +
        (-offset - 0.13) +
        'v.26M' +
        w +
        ' ' +
        (-offset - 0.13) +
        'v.26M' +
        -offset +
        ' 0V' +
        h +
        'M' +
        (-offset - 0.13) +
        ' 0h.26M' +
        (-offset - 0.13) +
        ' ' +
        h +
        'h.26',
      fill: 'none',
    }),
  );
  dim.append(
    el(
      'text',
      { x: w / 2, y: -offset - 0.14, 'text-anchor': 'middle', 'font-size': fs, stroke: 'none' },
      shown(w) + ' ' + $('units').value,
    ),
  );
  dim.append(
    el(
      'text',
      {
        transform: 'translate(' + (-offset - 0.15) + ' ' + h / 2 + ') rotate(-90)',
        'text-anchor': 'middle',
        'font-size': fs,
        stroke: 'none',
      },
      shown(h) + ' ' + $('units').value,
    ),
  );
  dim.append(
    el(
      'text',
      {
        x: w / 2,
        y: h + pad * 0.55,
        'text-anchor': 'middle',
        'font-size': fs * 0.8,
        stroke: 'none',
      },
      'FRONT / PLAYER',
    ),
  );
  svg.append(dim);
  const issues = inspectDesign(design);
  for (const b of design.parts) {
    const r = b.diameter / 2,
      hole = b.hole / 2;
    const g = el('g', {
      class: 'component',
      'data-id': b.id,
      'data-selected': b.id === selected,
      transform: 'translate(' + b.x + ' ' + b.y + ')',
      role: 'button',
      tabindex: 0,
      'aria-label': b.label + '. Arrow keys move.',
      'aria-pressed': b.id === selected,
    });
    g.append(
      el('title', {}, b.label + ' — ' + shown(b.x) + ', ' + shown(b.y) + ' ' + $('units').value),
    );
    if (drill) {
      g.append(
        el('circle', {
          r,
          fill: 'transparent',
          stroke: '#b6b6b6',
          'stroke-dasharray': '.09 .08',
          'stroke-width': 0.018,
        }),
        el('circle', { r: hole, fill: 'none', stroke: '#111', 'stroke-width': 0.025 }),
        el('path', {
          d: 'M-.17 0h.34M0 -.17v.34',
          fill: 'none',
          stroke: '#111',
          'stroke-width': 0.023,
        }),
      );
    } else {
      g.append(
        el('circle', { r, fill: b.rim, stroke: '#101010', 'stroke-width': 0.035 }),
        el('circle', {
          r: r * (b.kind === 'stick' ? 0.59 : 0.79),
          fill: b.color,
          stroke: '#ffffff',
          'stroke-opacity': 0.18,
          'stroke-width': 0.022,
        }),
      );
      if (b.kind === 'stick')
        g.append(
          el('ellipse', {
            cx: -r * 0.15,
            cy: -r * 0.17,
            rx: r * 0.22,
            ry: r * 0.13,
            fill: '#fff',
            'fill-opacity': 0.13,
          }),
        );
    }
    g.append(el('circle', { class: 'selection', r: r + 0.09 }));
    svg.append(g);
  }
  updateGroupOutlines();
  $('size-summary').textContent =
    shown(w) +
    ' × ' +
    shown(h) +
    ' ' +
    $('units').value +
    ' · ' +
    design.parts.length +
    ' components' +
    (design.groups.length ? ' · ' + design.groups.length + ' groups' : '');
  const warnings = $('warnings');
  warnings.replaceChildren();
  warnings.classList.toggle('problem', issues.length > 0);
  if (issues.length) {
    warnings.append(
      document.createTextNode(
        issues.length + ' visible-layout warning' + (issues.length === 1 ? '' : 's'),
      ),
    );
    const list = document.createElement('ul');
    for (const issue of issues) {
      const li = document.createElement('li');
      li.textContent = issue;
      list.append(li);
    }
    warnings.append(list);
  } else
    warnings.textContent =
      'No visible overlaps or edge conflicts. Underside mounting clearance is not checked.';
  updateRemoveButton();
}
function groupFields() {
  const group = currentGroup(),
    memberGroup = selectedGroup();
  $('group-count').textContent = design.groups.length ? String(design.groups.length) : '';
  const options = design.groups.map(
    (g) => new Option(g.label + ' (' + g.members.length + ')', g.id),
  );
  $('group-list').replaceChildren(
    ...(options.length ? options : [new Option('No groups yet', '')]),
  );
  $('group-list').disabled = !options.length;
  $('group-list').value = activeGroup ?? '';
  $('new-group').disabled = design.groups.length >= 100;
  $('group-empty').hidden = !!group;
  $('group-editor').hidden = !group;
  const partGroup = $('part-group');
  partGroup.hidden = !memberGroup;
  partGroup.textContent = memberGroup
    ? memberGroup.label +
      ' · moving X/Y moves the whole group. Color and size apply to this component only.'
    : '';
  if (!group) return;
  const buttonCount = groupActionButtons(design, group.id).length;
  $('group-layout').disabled = buttonCount < 2 || buttonCount > 12;
  $('group-layout-hint').textContent =
    buttonCount < 2
      ? 'Add at least two action buttons to use layouts.'
      : buttonCount > 12
        ? 'Layouts support up to twelve action buttons.'
        : 'Preview and arrange ' + buttonCount + ' action buttons.';
  $('group-name').value = group.label;
  $('member-count').textContent = group.members.length + ' / ' + design.parts.length;
  const list = $('group-members'),
    scroll = list.scrollTop;
  list.replaceChildren();
  for (const p of design.parts) {
    const membership = groupForPart(design, p.id);
    const label = document.createElement('label');
    label.className = 'group-member';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.partId = p.id;
    input.checked = group.members.includes(p.id);
    const caption = document.createElement('span');
    caption.textContent = p.label;
    if (membership && membership.id !== group.id) {
      const other = document.createElement('small');
      other.textContent = ' · in ' + membership.label;
      caption.append(other);
    }
    input.addEventListener('change', () => {
      const include = input.checked;
      safe(() =>
        commit(
          setGroupMember(design, group.id, p.id, include),
          p.label + (include ? ' added to ' : ' removed from ') + group.label + '.',
        ),
      );
      const replacement = Array.from(list.querySelectorAll('input')).find(
        (el) => el.dataset.partId === p.id,
      );
      replacement?.focus({ preventScroll: true });
    });
    label.append(input, caption);
    list.append(label);
  }
  list.scrollTop = scroll;
}
function fields() {
  const p = design.panel,
    b = part(),
    f = factor();
  for (const k of ['width', 'depth', 'thickness', 'radius']) {
    $(k).value = shown(p[k]);
    $(k).step = String(0.125 * f);
  }
  for (const k of ['width', 'depth']) {
    $(k).min = String(4 * f);
    $(k).max = String(60 * f);
  }
  $('thickness').min = String(0.125 * f);
  $('thickness').max = String(2 * f);
  $('radius').max = shown(Math.min(p.width, p.depth) / 2);
  $('wood').value = p.color;
  $('trim').value = p.trim;
  $('count').textContent = design.parts.length;
  const list = $('part-list');
  list.replaceChildren();
  for (const component of design.parts) {
    const o = document.createElement('option');
    o.value = component.id;
    o.textContent = component.label;
    list.append(o);
  }
  list.value = selected ?? '';
  $('part-inspector').hidden = !b;
  if (b) {
    $('part-heading').textContent = b.label;
    $('part-name').value = b.label;
    for (const k of ['x', 'y', 'diameter', 'hole']) {
      $('part-' + k).value = shown(b[k]);
      $('part-' + k).step = String(0.05 * f);
    }
    $('part-color').value = b.color;
    $('part-rim').value = b.rim;
    for (const c of $('swatches').children)
      c.setAttribute('aria-pressed', String(c.dataset.color === b.color));
  }
  groupFields();
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
}
function render() {
  if (!part()) selected = design.parts[0]?.id ?? null;
  if (!currentGroup()) activeGroup = selectedGroup()?.id ?? design.groups[0]?.id ?? null;
  draw();
  fields();
}
function select(id, focus = false) {
  selected = id;
  activeGroup = selectedGroup()?.id ?? activeGroup;
  fields();
  for (const g of svg.querySelectorAll('.component')) {
    g.dataset.selected = String(g.dataset.id === id);
    g.setAttribute('aria-pressed', g.dataset.selected);
    if (focus && g.dataset.id === id) g.focus();
  }
  updateGroupOutlines();
  updateRemoveButton();
}
function changePart(changes, message) {
  if (!part()) return;
  commit(
    { ...design, parts: design.parts.map((p) => (p.id === selected ? { ...p, ...changes } : p)) },
    message,
  );
}
function setNumber(id, fn) {
  $(id).addEventListener('change', () =>
    safe(() => {
      const v = $(id).valueAsNumber;
      if (!Number.isFinite(v)) throw Error('Enter a valid measurement.');
      fn(round(v / factor()));
    }),
  );
}
for (const k of ['width', 'depth'])
  setNumber(k, (v) =>
    commit(
      resizePanel(
        design,
        k === 'width' ? v : design.panel.width,
        k === 'depth' ? v : design.panel.depth,
      ),
      'Panel resized.',
    ),
  );
for (const k of ['thickness', 'radius'])
  setNumber(k, (v) => commit({ ...design, panel: { ...design.panel, [k]: v } }));
for (const [id, k] of [
  ['wood', 'color'],
  ['trim', 'trim'],
])
  $(id).addEventListener('change', () =>
    safe(() => commit({ ...design, panel: { ...design.panel, [k]: $(id).value } })),
  );
$('part-list').addEventListener('change', () => select($('part-list').value));
$('group-list').addEventListener('change', () => {
  activeGroup = $('group-list').value || null;
  groupFields();
  updateGroupOutlines();
});
$('new-group').addEventListener('click', () =>
  safe(() => {
    const groupId = crypto.randomUUID();
    let n = 1;
    while (design.groups.some((g) => g.label === 'Group ' + n)) n++;
    const members = part() && !selectedGroup() ? [selected] : [];
    activeGroup = groupId;
    commit(createGroup(design, groupId, 'Group ' + n, members), 'Group created.');
    $('group-name').focus();
    $('group-name').select();
  }),
);
$('group-name').addEventListener('change', () =>
  safe(() => {
    const group = currentGroup();
    if (!group) return;
    commit(
      {
        ...design,
        groups: design.groups.map((g) =>
          g.id === group.id ? { ...g, label: $('group-name').value } : g,
        ),
      },
      'Group renamed.',
    );
  }),
);
$('ungroup').addEventListener('click', () =>
  safe(() => {
    const group = currentGroup();
    if (!group) return;
    commit(removeGroup(design, group.id), group.label + ' ungrouped. Components kept in place.');
    $('group-list').focus();
  }),
);
// Native modal keeps the draft isolated until Apply, and returns focus on close.
const layoutDialog = $('layout-dialog'),
  layoutPreview = $('layout-preview');
let layoutDraft = null,
  layoutCandidate = null;
function previewLayout(candidate, groupId, preset) {
  const { width, depth, radius, color, trim } = candidate.panel;
  const members = groupActionButtons(candidate, groupId);
  const selectedIds = new Set(members.map((p) => p.id));
  const pad = Math.max(width, depth) * 0.035;
  layoutPreview.setAttribute('viewBox', [-pad, -pad, width + 2 * pad, depth + 2 * pad].join(' '));
  layoutPreview.replaceChildren(
    el('rect', {
      width,
      height: depth,
      rx: radius,
      fill: color,
      stroke: trim,
      'stroke-width': 0.06,
    }),
  );
  const roles = preset === 'mortal-kombat' ? ['HP', 'HK', 'BL', 'LP', 'LK', 'RUN'] : null;
  for (const b of candidate.parts) {
    const included = selectedIds.has(b.id),
      r = b.diameter / 2;
    const g = el('g', {
      transform: 'translate(' + b.x + ' ' + b.y + ')',
      opacity: included ? 1 : 0.45,
    });
    const label = roles && included ? roles[members.indexOf(b)] : '';
    g.append(el('title', {}, b.label + (label ? ' / ' + label : '')));
    g.append(
      el('circle', { r, fill: b.rim, stroke: '#111', 'stroke-width': 0.025 }),
      el('circle', { r: r * (b.kind === 'stick' ? 0.59 : 0.79), fill: b.color }),
    );
    if (included) {
      g.append(
        el('circle', {
          r: r + 0.06,
          fill: 'none',
          stroke: '#fff',
          'stroke-width': 1.3,
          'vector-effect': 'non-scaling-stroke',
        }),
      );
      if (label)
        g.append(
          el(
            'text',
            {
              'text-anchor': 'middle',
              y: r * 0.16,
              'font-size': r * 0.46,
              'font-weight': 650,
              fill: '#fff',
              stroke: '#111',
              'stroke-width': 0.025,
              'paint-order': 'stroke',
            },
            label,
          ),
        );
    }
    layoutPreview.append(g);
  }
}
function previewGroupLayout() {
  if (!layoutDraft) return;
  const preset = $('layout-preset').value,
    square = preset === 'mortal-kombat';
  const horizontal = $('layout-horizontal'),
    vertical = $('layout-vertical');
  const entry = GROUP_LAYOUTS[preset],
    ref = entry.reference;
  $('layout-description').textContent = entry.description;
  $('layout-horizontal-caption').textContent =
    (square
      ? 'Square side'
      : ref && preset !== 'street-fighter'
        ? 'Horizontal reference pitch'
        : 'Horizontal spacing') +
    ' (' +
    $('units').value +
    ')';
  $('layout-vertical-caption').textContent =
    (ref && preset !== 'street-fighter' ? 'Vertical reference pitch' : 'Vertical spacing') +
    ' (' +
    $('units').value +
    ')';
  $('layout-reference').hidden = !ref;
  if (ref) {
    $('layout-reference-link').href = ref.url;
    $('layout-reference-note').textContent =
      preset === 'street-fighter'
        ? 'Defaults match the diagram dimensions.'
        : 'Defaults match the reference; changing either pitch scales that axis, including its unequal offsets.';
  }
  vertical.disabled = square;
  if (square) vertical.value = horizontal.value;
  const feedback = $('layout-feedback'),
    apply = $('layout-apply');
  layoutCandidate = null;
  apply.disabled = true;
  try {
    const parse = (input, nominal) =>
      ref && input.value === shown(nominal / 25.4)
        ? nominal / 25.4
        : round(input.valueAsNumber / factor());
    const h = parse(horizontal, ref?.pitchX),
      v = square ? h : parse(vertical, ref?.pitchY);
    const candidate = applyGroupLayout(layoutDraft.source, layoutDraft.groupId, preset, h, v);
    previewLayout(candidate, layoutDraft.groupId, preset);
    const before = new Set(inspectDesign(layoutDraft.source)),
      newWarnings = inspectDesign(candidate).filter((w) => !before.has(w));
    layoutCandidate = candidate;
    apply.disabled = false;
    feedback.classList.toggle('problem', newWarnings.length > 0);
    feedback.textContent = newWarnings.length
      ? 'Preview: ' +
        newWarnings.length +
        ' new visible warning(s), including ' +
        newWarnings[0] +
        ' Review the layout after applying.'
      : 'Preview ready. Apply to update the group, or Cancel to keep your design.';
  } catch (e) {
    previewLayout(layoutDraft.source, layoutDraft.groupId, '');
    feedback.classList.add('problem');
    feedback.textContent = e.message + ' The preview shows your unchanged design.';
  }
}
function setLayoutSpacing(preset) {
  const members = groupActionButtons(layoutDraft.source, layoutDraft.groupId);
  const diameter = Math.max(...members.map((p) => p.diameter));
  const [horizontal, vertical] = layoutDefaultSpacing(preset, diameter);
  $('layout-horizontal').value = shown(horizontal);
  $('layout-vertical').value = shown(vertical);
}
$('group-layout').addEventListener('click', () =>
  safe(() => {
    const group = currentGroup();
    if (!group) return;
    const count = groupActionButtons(design, group.id).length;
    if (count < 2 || count > 12) return;
    layoutDraft = { source: design, groupId: group.id };
    $('layout-context').textContent = group.label + ' · ' + count + ' action buttons';
    const select = $('layout-preset');
    select.replaceChildren();
    for (const [id, entry] of Object.entries(GROUP_LAYOUTS)) {
      const allowed = supportsGroupLayout(id, count);
      const requirement = entry.counts ? ' (' + entry.counts.join('/') + ' buttons)' : '';
      const option = new Option(entry.label + (!allowed ? requirement : ''), id);
      option.disabled = !allowed;
      select.append(option);
    }
    select.value = 'straight';
    for (const id of ['layout-horizontal', 'layout-vertical']) {
      const input = $(id);
      input.min = shown(0.125);
      input.max = shown(12);
      input.step = 'any';
    }
    setLayoutSpacing(select.value);
    layoutDialog.returnValue = '';
    previewGroupLayout();
    layoutDialog.showModal();
  }),
);
$('layout-preset').addEventListener('change', () => {
  if (layoutDraft) {
    setLayoutSpacing($('layout-preset').value);
    previewGroupLayout();
  }
});
for (const id of ['layout-horizontal', 'layout-vertical'])
  $(id).addEventListener('input', previewGroupLayout);
$('layout-apply').addEventListener('click', () =>
  safe(() => {
    if (!layoutDraft || !layoutCandidate) return;
    if (design !== layoutDraft.source) {
      $('layout-feedback').textContent = 'The design changed. Close and reopen the layout preview.';
      $('layout-apply').disabled = true;
      return;
    }
    const next = layoutCandidate,
      label = GROUP_LAYOUTS[$('layout-preset').value].label;
    layoutDialog.close('apply');
    commit(next, label + ' applied. Undo is available.');
  }),
);
layoutDialog.addEventListener('close', () => {
  layoutDraft = null;
  layoutCandidate = null;
  layoutDialog.returnValue = '';
});
$('part-name').addEventListener('change', () =>
  safe(() => changePart({ label: $('part-name').value })),
);
for (const k of ['x', 'y'])
  setNumber('part-' + k, (v) =>
    commit(
      movePart(design, selected, k === 'x' ? v : part().x, k === 'y' ? v : part().y),
      selectedGroup() ? 'Group moved.' : 'Component moved.',
    ),
  );
for (const k of ['diameter', 'hole']) setNumber('part-' + k, (v) => changePart({ [k]: v }));
for (const k of ['color', 'rim'])
  $('part-' + k).addEventListener('change', () =>
    safe(() => changePart({ [k]: $('part-' + k).value })),
  );
const colorNames = [
  'Black',
  'Red',
  'Orange',
  'Yellow',
  'Green',
  'Blue',
  'Purple',
  'Pink',
  'White',
  'Gray',
];
for (let i = 0; i < COLORS.length; i++) {
  const c = COLORS[i],
    button = document.createElement('button');
  button.type = 'button';
  button.dataset.color = c;
  button.style.setProperty('--swatch', c);
  button.setAttribute('aria-label', 'Set face color ' + colorNames[i]);
  button.addEventListener('click', () =>
    safe(() => changePart({ color: c }, 'Component color changed.')),
  );
  $('swatches').append(button);
}
function add(kind) {
  const id = crypto.randomUUID(),
    b = createPart(kind, id, design.panel.width / 2, design.panel.depth / 2);
  selected = id;
  commit({ ...design, parts: [...design.parts, b] }, 'Component added.');
}
for (const [id, kind] of [
  ['add-stick', 'stick'],
  ['add-button', 'button'],
  ['add-aux', 'auxiliary'],
])
  $(id).addEventListener('click', () => safe(() => add(kind)));
$('duplicate').addEventListener('click', () =>
  safe(() => {
    const b = part(),
      id = crypto.randomUUID();
    selected = id;
    let next = {
      ...design,
      parts: [
        ...design.parts,
        { ...b, id, label: b.label.slice(0, 55) + ' copy', x: b.x + 0.5, y: b.y + 0.5 },
      ],
    };
    commit(movePart(next, id, b.x + 0.5, b.y + 0.5), 'Component duplicated.');
  }),
);
function removeSelected(fromCanvas = false) {
  const b = part();
  if (!b || drag) return;
  commit(deletePart(design, b.id), b.label + ' removed. Undo is available.');
  if (fromCanvas && selected) select(selected, true);
  else if (!selected) $('add-button').focus();
}
$('remove').addEventListener('click', () => safe(() => removeSelected()));
canvasRemove.addEventListener('click', () => safe(() => removeSelected(true)));
new ResizeObserver(updateRemoveButton).observe(canvas);
for (const id of ['view', 'grid']) $(id).addEventListener('change', draw);
$('units').addEventListener('change', render);
$('reset').addEventListener('click', () => {
  if (confirm('Reset this design to the default layout? You can undo this.')) {
    selected = 'b1';
    activeGroup = null;
    commit(defaultDesign(), 'Design reset.');
  }
});
$('undo').addEventListener('click', () => {
  if (past.length) {
    future.push(design);
    design = past.pop();
    save();
    render();
    status('Undone.');
  }
});
$('redo').addEventListener('click', () => {
  if (future.length) {
    past.push(design);
    design = future.pop();
    save();
    render();
    status('Redone.');
  }
});
function pointerPoint(e) {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  return new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
}
svg.addEventListener('pointerdown', (e) => {
  const g = e.target.closest('.component');
  if (!g || e.button !== 0 || drag) return;
  const point = pointerPoint(e);
  if (!point) return;
  e.preventDefault();
  select(g.dataset.id, true);
  const b = part();
  drag = {
    id: b.id,
    pointer: e.pointerId,
    dx: point.x - b.x,
    dy: point.y - b.y,
    before: design,
    startX: e.clientX,
    startY: e.clientY,
    moved: false,
  };
  canvasRemove.hidden = true;
  svg.setPointerCapture(e.pointerId);
});
svg.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  const point = pointerPoint(e);
  if (!point) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 3) return;
  drag.moved = true;
  design = movePart(drag.before, drag.id, point.x - drag.dx, point.y - drag.dy, snap());
  draw();
  const b = part();
  $('part-x').value = shown(b.x);
  $('part-y').value = shown(b.y);
});
function finishDrag(e, cancel = false) {
  if (!drag || e.pointerId !== drag.pointer) return;
  const before = drag.before,
    id = drag.id;
  drag = null;
  if (cancel) design = before;
  else if (JSON.stringify(before) !== JSON.stringify(design)) {
    remember(before);
    save();
    status(groupForPart(design, id) ? 'Group moved.' : 'Component moved.');
  }
  render();
  select(id, true);
}
svg.addEventListener('pointerup', (e) => finishDrag(e));
svg.addEventListener('pointercancel', (e) => finishDrag(e, true));
svg.addEventListener('lostpointercapture', (e) => finishDrag(e));
svg.addEventListener('keydown', (e) => {
  const g = e.target.closest('.component');
  if (!g) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    select(g.dataset.id, true);
    return;
  }
  const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
    e.key
  ];
  if (!delta) return;
  e.preventDefault();
  selected = g.dataset.id;
  activeGroup = selectedGroup()?.id ?? activeGroup;
  const b = part(),
    step = (snap() || 0.05) * (e.shiftKey ? 4 : 1);
  commit(
    movePart(design, b.id, b.x + delta[0] * step, b.y + delta[1] * step),
    selectedGroup() ? 'Group moved.' : 'Component moved.',
  );
  select(b.id, true);
});
function download(content, type, name) {
  const url = URL.createObjectURL(
      content instanceof Blob ? content : new Blob([content], { type }),
    ),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
let exporting = false;
async function exportFile(button, create) {
  if (exporting) return;
  exporting = true;
  button.disabled = true;
  const message = $('export-state');
  message.hidden = false;
  message.textContent = 'Preparing download...';
  message.classList.remove('problem');
  try {
    await create();
    message.textContent = 'Download ready.';
  } catch (error) {
    message.textContent = 'Export failed: ' + error.message;
    message.classList.add('problem');
  } finally {
    exporting = false;
    button.disabled = false;
  }
}
async function loadPdfLib() {
  if (!globalThis.PDFLib) await import('./vendor/pdf-lib.min.js');
  if (!globalThis.PDFLib) throw Error('PDF library could not be loaded.');
  return globalThis.PDFLib;
}
$('save').addEventListener('click', () =>
  download(JSON.stringify(design, null, 2) + '\n', 'application/json', 'arcade-controller.json'),
);
$('export').addEventListener('click', () =>
  download(
    svgDocument(design, $('view').value),
    'image/svg+xml',
    'arcade-controller-' + $('view').value + '.svg',
  ),
);
$('export-png').addEventListener('click', () =>
  exportFile($('export-png'), async () => {
    const snapshot = normalizeDesign(design),
      mode = $('view').value;
    download(await pngImage(snapshot, mode), 'image/png', 'arcade-controller-' + mode + '.png');
  }),
);
$('export-pdf').addEventListener('click', () =>
  exportFile($('export-pdf'), async () => {
    const snapshot = normalizeDesign(design),
      units = $('units').value;
    download(
      await buildPlan(snapshot, await loadPdfLib(), units),
      'application/pdf',
      'arcade-controller-build-plan.pdf',
    );
  }),
);

$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async () => {
  const f = $('file').files[0];
  if (!f) return;
  try {
    if (f.size > 1024 * 1024) throw Error('Design file exceeds 1 MB.');
    const next = normalizeDesign(JSON.parse(await f.text()));
    selected = next.parts[0]?.id ?? null;
    activeGroup = groupForPart(next, selected)?.id ?? next.groups[0]?.id ?? null;
    commit(next, 'Design imported.');
    save();
  } catch (e) {
    status('Could not open design: ' + e.message);
    $('warnings').classList.add('problem');
    $('warnings').textContent = 'Could not open design: ' + e.message;
  } finally {
    $('file').value = '';
  }
});
render();
