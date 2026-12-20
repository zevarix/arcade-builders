import { equipmentEditor } from './equipment-editor.mjs';
import type { Design } from '../model.mjs';
import { $, factor, shown, round, units, errorMessage, loadStyles, showDialog } from './dom.mjs';
import { button, element, icon } from './desktop-dom.mjs';
import type { Command } from './desktop-menu.mjs';
import { canonicalJson, snapshot, MAX_FILE } from './enclosure-model.mjs';
import { createDraftStore, indexedDraftBackend } from './enclosure-storage.mjs';
import type { EnclosureDraftState } from './enclosure-storage.mjs';
import {
  cabinetCodec,
  fields,
  inspectShell,
  newCabinet,
  setPitch,
  spansAt,
  stationNames,
} from './cabinet-model.mjs';
import type { Cabinet, Shell, Station, Field } from './cabinet-model.mjs';
import { mountEditor } from './mount-editor.mjs';
import { surfaceEditor, seated, placement } from './surface-editor.mjs';
import type { Face } from './surface-model.mjs';
import { cabinetView } from './cabinet-view.mjs';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, id = '', text = '') {
  const e = document.createElement(tag);
  if (id) e.id = 'cab-' + id;
  if (text) e.textContent = text;
  return e;
}
function action(id: string, text: string, fn: () => void) {
  const b = node('button', id, text);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
function size(n: number | null) {
  return n === null ? 'Unknown' : shown(n) + ' ' + units();
}
const display = (n: number | null) => (n === null ? '' : shown(n));
const formatPitch = (n: number | null) => (n === null ? '' : String(Number(n.toFixed(4))));
function explain(err: unknown) {
  return errorMessage(err).replaceAll('Enclosure', 'Cabinet').replaceAll('enclosure', 'cabinet');
}
function form(title: string, details: string) {
  const dialog = node('dialog');
  dialog.className = 'cab-dialog';
  const heading = node('h1', 'heading', title);
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.append(heading, node('p', '', details));
  $('workspace').append(dialog);
  dialog.onclose = () => dialog.remove();
  return dialog;
}
function question(title: string, details: string, accept: string, apply: () => void) {
  const d = form(title, details),
    cancel = action('cancel', 'Cancel', () => d.close());
  const ok = action('confirm', accept, () => {
    d.close();
    apply();
  });
  ok.className = 'primary';
  const buttons = node('div');
  buttons.className = 'actions';
  buttons.append(cancel, ok);
  d.append(buttons);
  showDialog(d);
  cancel.focus();
}

export async function installCabinet(controller: () => Design, subject: HTMLButtonElement) {
  await Promise.all([
    loadStyles('./cabinet.css'),
    loadStyles('./mount.css'),
    loadStyles('./surfaces.css'),
    loadStyles('./equipment.css'),
  ]);
  const desk = element('desk'),
    stage = element('stage'),
    dock = element('dock');
  const store = createDraftStore(indexedDraftBackend('cabinet-v1'), cabinetCodec);
  let saved: EnclosureDraftState<Cabinet> | undefined, doc: Cabinet | undefined;
  let reading = '',
    busy = false,
    previouslyClosed = false,
    selected = 2,
    section: number | null = null;
  const undo: Cabinet[] = [],
    redo: Cabinet[] = [];
  const active = () => desk.classList.contains('cabinet');
  const toolbar = node('div', 'toolbar'),
    views = node('div', 'views');
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', 'Cabinet view');
  const undoButton = action('undo', '', () => travel(undo, redo)),
    redoButton = action('redo', '', () => travel(redo, undo));
  for (const [control, name] of [
    [undoButton, 'undo'],
    [redoButton, 'redo'],
  ] as const) {
    control.title = name === 'undo' ? 'Undo cabinet edit' : 'Redo cabinet edit';
    control.setAttribute('aria-label', control.title);
    control.append(icon(name));
  }
  const saveButton = action('save', 'Save cabinet', () => task(save));
  toolbar.append(undoButton, redoButton, saveButton, views);
  element('quick').append(toolbar);
  const scene = node('div', 'scene'),
    viewport = node('div', 'viewport'),
    camera = node('div', 'camera');
  const guide = node('div', 'guide'),
    summary = node('div', 'summary'),
    message = node('div', 'message');
  message.setAttribute('role', 'status');
  camera.hidden = true;
  scene.append(summary, camera, viewport, guide, message);
  stage.append(scene);
  const inspector = node('div', 'inspector'),
    sections = node('div', 'sections'),
    pane = node('div', 'pane');
  const sourceTab = node('div', 'source'),
    shapeTab = node('div', 'shape'),
    storageTab = node('div', 'revisions');
  inspector.append(sections, pane);
  const mountTab = node('div', 'mount');
  const equipmentTab = node('div', 'equipment');
  const surfaceTab = node('div', 'surfaces');
  pane.append(shapeTab, surfaceTab, mountTab, equipmentTab, sourceTab, storageTab);
  dock.append(inspector);
  const title = node('input', 'name');
  title.setAttribute('aria-label', 'Cabinet name');
  title.maxLength = 80;
  element('namewrap').append(title);
  title.onchange = () => {
    if (!doc) return;
    const name = title.value.trim();
    if (!name || /[\p{Cc}]/u.test(name)) {
      title.value = doc.label;
      say('Enter a cabinet name.', true);
      return;
    }
    commit({ ...doc, label: name });
  };
  const status = node('span', 'status');
  element('statusbar').append(status);

  const panels = [shapeTab, surfaceTab, mountTab, equipmentTab, sourceTab, storageTab];
  const tabs = panels.map((panel, i) => {
    const name = ['Shell', 'Surfaces', 'Mount', 'Equipment', 'Controller', 'Revisions'][i] ?? '';
    const b = action('tab-' + panel.id, name, () => select(panel));
    sections.append(b);
    return b;
  });
  function select(tab: HTMLElement) {
    for (const [i, p] of panels.entries()) {
      p.hidden = p !== tab;
      tabs[i]?.setAttribute('aria-pressed', String(p === tab));
    }
    if (tab === mountTab) void mounted.compare();
    pane.scrollTop = 0;
  }
  function say(text: string, problem = false) {
    message.textContent = text;
    message.classList.toggle('error', problem);
  }
  function task(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    subject.disabled = true;
    inspector.inert = toolbar.inert = scene.inert = true;
    void fn()
      .catch((err: unknown) => say(explain(err), true))
      .finally(() => {
        busy = false;
        subject.disabled = false;
        inspector.inert = toolbar.inert = scene.inert = false;
      });
  }
  const inputs = new Map<Field | 'pitch', HTMLInputElement>();
  const markers = new Map<number, HTMLButtonElement>();
  function group(title: string, keys: (Field | 'pitch')[]) {
    const body = node('div');
    body.className = 'cab-fields';
    shapeTab.append(node('h2', '', title), body);
    for (const k of keys) {
      const wrap = node('label', '', k === 'pitch' ? 'Pitch (°)' : fields[k]);
      const input = node('input', k);
      input.type = 'number';
      input.step = 'any';
      input.inputMode = 'decimal';
      input.placeholder = 'Unknown';
      inputs.set(k, input);
      input.onchange = () => {
        if (!doc || busy) return;
        try {
          const n = number(input);
          const next =
            k === 'pitch'
              ? setPitch(doc.shell, n)
              : { ...doc.shell, [k]: n === null ? null : n / factor() };
          inspectShell(next);
          commit({ ...doc, shell: next });
        } catch (err) {
          refresh();
          say(explain(err), true);
        }
      };
      input.onkeydown = (e) => {
        if (e.key === 'Enter') input.blur();
      };
      wrap.append(input);
      body.append(wrap);
    }
  }
  function number(input: HTMLInputElement) {
    if (input.validity.badInput) throw Error('Enter a number or clear the field.');
    return input.value === '' ? null : input.valueAsNumber;
  }
  const gear = equipmentEditor(equipmentTab, {
    commit,
    task,
    say,
    draw: drawScene,
    inspect: (i, a, t) => {
      select(mountTab);
      mounted.inspect(i, a, t);
    },
  });
  function drawScene() {
    if (doc) redraw(doc.shell, selected, section, mounted.view(doc.shell), doc);
  }
  const unitNote = node('p', 'unit-note');
  shapeTab.append(unitNote);
  group('Body and side sheets', ['width', 'base', 'left', 'right', 'height']);
  shapeTab.append(gear.stock);
  group('Control ledge', ['rearY', 'run', 'rear', 'front', 'pitch']);
  const ledge = node('p', 'ledge-size');
  shapeTab.append(ledge);
  group('Display and marquee', ['rakeY', 'rakeZ', 'crownY', 'crownZ']);
  const markerList = node('div', 'stations');
  shapeTab.append(node('h2', '', 'Profile stations'), markerList);
  for (const [index, name] of stationNames.entries()) {
    if (!index) continue;
    const b = action('point-' + String(index), name, () => {
      views.querySelector('button')?.click();
      choosePoint(index);
      inputs.get(stationField(index))?.focus();
    });
    markerList.append(b);
    markers.set(index, b);
  }
  function stationField(i: number): Field {
    const key: Field | undefined = (
      ['base', 'base', 'front', 'rear', 'rakeZ', 'crownZ', 'crownY', 'height'] as const
    )[i];
    return key ?? 'height';
  }
  function choosePoint(i: number) {
    selected = i;
    if (shapeTab.hidden) select(shapeTab);
    for (const [n, b] of markers) b.setAttribute('aria-pressed', String(n === selected));
    for (const [k, input] of inputs)
      input.classList.toggle('highlight', k === stationField(selected));
    if (doc) updateDrawing(doc.shell);
  }
  const probe = node('input', 'probe');
  probe.type = 'number';
  probe.step = 'any';
  probe.min = '0';
  probe.placeholder = 'Height';
  const probeLabel = node('label', '', 'Section height from floor');
  probeLabel.append(probe);
  const spans = node('p', 'spans');
  shapeTab.append(
    node('h2', '', 'Depth at a height'),
    probeLabel,
    spans,
    node(
      'p',
      '',
      'The side outline excludes rails, hardware and clearances. Confirm support and fit separately.',
    ),
  );
  probe.onchange = () => {
    if (probe.value !== '' && (!probe.validity.valid || probe.valueAsNumber / factor() > 1000)) {
      probe.value = display(section);
      say('Check the section height.', true);
      return;
    }
    section = probe.value === '' ? null : probe.valueAsNumber / factor();
    refresh();
  };
  const surfaces = surfaceEditor(surfaceTab, commit, task, useCurrent, () => select(mountTab));
  function editFace(key?: Face) {
    if (desk.classList.contains('closed')) button('d-inspector').click();
    if (key) surfaces.choose(key);
    select(surfaceTab);
  }
  const editSurfaces = action('edit-surfaces', 'Surfaces', () => editFace());
  const redraw = cabinetView(
    viewport,
    views,
    camera,
    choosePoint,
    movePoint,
    editFace,
    gear.settings,
  );
  function movePoint(i: number, p: Station, end: boolean) {
    if (!doc || busy) return;
    const shell = { ...doc.shell };
    const { rearY, run } = shell;
    const y = round(p.y),
      z = round(p.z);
    switch (i) {
      case 1:
        shell.base = y;
        break;
      case 2:
        if (rearY !== null) shell.run = round(y - rearY);
        shell.front = z;
        break;
      case 3:
        if (rearY !== null && run !== null) shell.run = round(rearY + run - y);
        shell.rearY = y;
        shell.rear = z;
        break;
      case 4:
        shell.rakeY = y;
        shell.rakeZ = z;
        break;
      case 5:
        shell.crownY = y;
        shell.crownZ = z;
        break;
      case 6:
        shell.crownY = y;
        shell.height = z;
        break;
      case 7:
        shell.height = z;
        break;
    }
    try {
      inspectShell(shell);
      if (end) commit({ ...doc, shell });
      else updateDrawing(shell);
    } catch (err) {
      if (end) refresh();
      say(explain(err), true);
    }
  }
  const mounted = mountEditor(mountTab, guide, {
    controller,
    commit,
    task,
    say,
    question,
    draw: drawScene,
  });
  function updateDrawing(s: Shell) {
    const m = inspectShell(s);
    for (const [k, input] of inputs)
      input.value = k === 'pitch' ? formatPitch(m.pitch) : display(s[k]);
    const angle =
      m.pitch === null ? 'Pitch unknown' : Number(m.pitch.toFixed(doc?.mount ? 4 : 2)) + '°';
    const heading = node('strong', '', 'Upright');
    summary.replaceChildren(
      heading,
      editSurfaces,
      node('span', '', 'Inside ' + size(m.inside)),
      node('span', '', 'Deck ' + angle),
    );
    ledge.textContent = 'Along slope ' + size(m.length) + ' · Fall ' + size(m.drop);
    if (section !== null && m.profile.length) {
      const ranges = spansAt(m.profile, section);
      spans.textContent = ranges.length
        ? ranges
            .map(([lo, hi]) => size(lo) + ' – ' + size(hi) + ' (' + size(hi - lo) + ' deep)')
            .join(' · ')
        : 'Outside the outline';
    } else spans.textContent = 'Enter a height to measure from the rear.';
    guide.textContent = m.profile.length
      ? 'Outside ' +
        [size(m.width), size(m.depth), size(m.height)].join(' × ') +
        ' · ' +
        (s.left === null || s.right === null ? 'Stock unknown' : 'Finished stock')
      : 'Enter the remaining station dimensions or choose File → New cabinet for an example.';
    if (doc?.surfaces?.preview) guide.textContent += ' · ' + placement({ ...doc, shell: s });
    redraw(s, selected, section, mounted.view(s), doc);
  }
  function commit(next: Cabinet) {
    try {
      canonicalJson(next, MAX_FILE - 1);
    } catch {
      say('Cabinet exceeds the 2 MiB limit. The previous revision is unchanged.', true);
      refresh();
      return;
    }
    if (
      doc?.mount &&
      next.mount === doc.mount &&
      canonicalJson(next.shell) !== canonicalJson(doc.shell)
    )
      next = { ...next, mount: { ...doc.mount, support: 'unknown', restraint: 'unknown' } };
    if (doc && canonicalJson(doc) !== canonicalJson(next)) {
      undo.push(doc);
      if (undo.length > 60) undo.shift();
      redo.length = 0;
    }
    doc = next;
    say('');
    refresh();
  }
  function travel(from: Cabinet[], to: Cabinet[]) {
    if (!doc || busy) return;
    const next = from.pop();
    if (!next) return;
    to.push(doc);
    doc = next;
    refresh();
    say('');
  }
  const sourceTitle = node('h2', '', 'Controller snapshot');
  const sourceStatus = node('p', 'source-status');
  const sourceInfo = node('p', 'source-info');
  function describe(d: Design) {
    return size(d.panel.width) + ' × ' + size(d.panel.depth) + ' · ' + d.parts.length + ' controls';
  }
  function useCurrent() {
    if (!doc || doc.mount) return;
    const current = doc;
    task(async () => {
      const source = await snapshot(controller());
      const next = seated({ ...current, source });
      commit(next);
    });
  }
  const bind = action('replace', 'Use current controller', useCurrent);
  const placementInfo = node('p');
  sourceTab.append(
    sourceTitle,
    sourceStatus,
    sourceInfo,
    placementInfo,
    bind,
    gear.center,
    node(
      'p',
      '',
      'The preview keeps a snapshot. Use the button again after editing your controller. Raised dimensions use available references; others are illustrative and excluded from fit checks. Keep a project archive for local controller artwork.',
    ),
    action('back', 'Edit controller', leave),
  );
  const file = node('input', 'file');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  file.onchange = () => {
    const input = file.files?.[0];
    file.value = '';
    if (!input) return;
    task(async () => {
      if (input.size > MAX_FILE) throw Error('Cabinet JSON exceeds 2 MiB.');
      const next = await cabinetCodec.parse(await input.text());
      question(
        'Open cabinet?',
        next.label +
          ' · ' +
          size(next.shell.width) +
          ' wide. The current draft stays in Undo. Save to replace the local revision.',
        'Open cabinet',
        () => {
          select(shapeTab);
          commit(next);
        },
      );
    });
  };
  function download(c: Cabinet) {
    task(async () => {
      const text = await cabinetCodec.serialize(c);
      const link = node('a');
      link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      link.download = 'upright-cabinet.json';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  }
  async function save() {
    if (!doc) return;
    if (!saved) throw Error('Local storage unavailable. Export cabinet JSON to keep your edits.');
    saved = await store.save(saved.generation, doc);
    refresh();
    say('Saved cabinet on this device · Revision ' + saved.generation);
  }
  const backup = () => {
    if (doc) download(doc);
  };
  const revisions = node('div', 'history');
  storageTab.append(
    node('h2', '', 'Local cabinet'),
    node('p', '', 'Save stores this cabinet on this device. Export JSON to keep a portable copy.'),
    file,
    action('export', 'Export cabinet JSON', backup),
    action('import', 'Open cabinet JSON…', () => file.click()),
    node('h2', '', 'Previous local revisions'),
    revisions,
  );
  function history() {
    revisions.replaceChildren();
    if (!saved) {
      revisions.textContent = reading;
      return;
    }
    if (!saved.recovery.length)
      revisions.textContent = 'Saving a changed cabinet keeps the previous version here.';
    for (const item of [...saved.recovery].reverse()) {
      const row = node('div');
      row.append(
        node('p', '', 'Revision ' + item.id + ' · ' + item.document.label),
        action('', 'Restore', () =>
          question(
            'Restore revision ' + item.id + '?',
            'Load this revision into the workspace. Save to make it current on this device.',
            'Restore',
            () => {
              commit(item.document);
              select(shapeTab);
            },
          ),
        ),
        action('', 'JSON', () => download(item.document)),
        action('', 'Discard', () =>
          question(
            'Discard revision ' + item.id + '?',
            'This permanently removes this local backup. Export a copy first if you need it.',
            'Discard',
            () =>
              task(async () => {
                if (saved) saved = await store.discard(saved.generation, item.id);
                refresh();
                say('Revision discarded.');
              }),
          ),
        ),
      );
      revisions.append(row);
    }
  }
  function refresh() {
    if (!doc || !active()) return;
    title.value = doc.label;
    const clean = saved?.active && canonicalJson(saved.active) === canonicalJson(doc);
    status.textContent = clean && saved ? 'Local revision ' + saved.generation : 'Unsaved cabinet';
    saveButton.disabled = !saved;
    undoButton.disabled = !undo.length;
    redoButton.disabled = !redo.length;
    unitNote.textContent = 'Dimensions in ' + units() + ' · Depths from rear, heights from floor';
    probe.value = display(section);
    const current = controller(),
      source = doc.source;
    const changed = source && canonicalJson(current) !== canonicalJson(source.design);
    sourceStatus.textContent = source
      ? changed
        ? 'Source changed · saved snapshot retained'
        : 'Current controller matches'
      : 'No controller linked';
    sourceInfo.textContent =
      (source
        ? 'Snapshot ' + source.sha256.slice(0, 8) + ' · ' + describe(source.design) + '\n'
        : '') +
      'Current · ' +
      describe(current);
    bind.disabled = !!doc.mount;
    placementInfo.textContent = placement(doc);
    surfaces.render(doc);
    const tab = tabs[panels.indexOf(sourceTab)];
    if (tab) tab.textContent = changed ? 'Source changed' : 'Controller';
    history();
    mounted.render(doc);
    gear.render(doc, mounted.view(doc.shell)?.fit ?? null);
    updateDrawing(doc.shell);
  }
  function show(next: Cabinet) {
    if (!active()) {
      previouslyClosed = desk.classList.contains('closed');
      if (previouslyClosed) button('d-inspector').click();
      desk.classList.add('cabinet');
      subject.textContent = 'Cabinet';
      stage.setAttribute('aria-label', 'Cabinet workspace');
      dock.setAttribute('aria-label', 'Cabinet inspector');
      element('quick').scrollLeft = 0;
    }
    select(shapeTab);
    commit(next);
    choosePoint(selected);
    if (reading) say(reading + ' Export JSON to keep edits.', true);
    views.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
  }
  function leave() {
    if (busy) return;
    desk.classList.remove('cabinet');
    subject.textContent = 'Controller';
    stage.setAttribute('aria-label', 'Panel workspace');
    dock.setAttribute('aria-label', 'Design inspector');
    if (previouslyClosed && !desk.classList.contains('closed')) button('d-inspector').click();
    subject.focus();
  }
  function start() {
    const panel = controller();
    const d = form(
      'New cabinet',
      'Start an upright with blank measurements or explore the dimensioned example. Your controller stays open separately.',
    );
    const check = node('input', 'bind');
    check.type = 'checkbox';
    const linked = node('label', '', 'Include current controller');
    linked.prepend(check);
    const intro = node(
      'p',
      '',
      describe(panel) + ' · Preview centered on the ledge once dimensions are complete.',
    );
    const result = node('p');
    result.setAttribute('role', 'status');
    if (doc || saved?.active)
      result.textContent =
        'Creating a cabinet leaves the previous local save in place until you save again.';
    const create = (worked: boolean) => {
      if (busy) return;
      const link = check.checked;
      task(async () => {
        try {
          const next = await newCabinet(worked, link ? panel : undefined);
          if (!d.open) return;
          d.close();
          show(link ? seated(next) : next);
        } catch (err) {
          result.textContent = explain(err);
        }
      });
    };
    const blank = action('blank', 'Start blank', () => create(false));
    const example = action('example', 'Use worked example', () => create(true));
    example.className = 'primary';
    const actions = node('div');
    actions.className = 'actions';
    actions.append(blank, example);
    d.append(
      linked,
      intro,
      node(
        'p',
        '',
        'Example in inches · 38.5 wide × 28 deep × 72 high. The ledge drops 1.5 over a 12-inch run toward the player.',
      ),
      result,
      actions,
    );
    showDialog(d);
  }
  async function open(fresh: boolean) {
    if (!saved) {
      try {
        saved = await store.read();
        reading = '';
        doc ??= saved.active ?? undefined;
      } catch (err) {
        reading = explain(err);
      }
    }
    if (fresh || !doc) start();
    else show(doc);
  }
  const menus: Record<string, Command[]> = {
    File: [
      { label: 'New cabinet…', run: start },
      { label: 'Open cabinet JSON…', run: () => file.click() },
      { label: 'Save cabinet', run: () => saveButton.click() },
      { label: 'Export cabinet JSON', run: backup },
      { label: 'Local revisions', run: () => select(storageTab) },
      { label: 'Return to controller', run: leave },
    ],
    Edit: [
      { label: 'Undo', run: () => undoButton.click(), enabled: () => !undoButton.disabled },
      { label: 'Redo', run: () => redoButton.click(), enabled: () => !redoButton.disabled },
    ],
    Help: [
      {
        label: 'Cabinet guide',
        run: () => {
          window.open('./docs/cabinet/planning/', '_blank', 'noopener,noreferrer');
        },
      },
    ],
  };
  for (const commands of Object.values(menus))
    for (const command of commands) {
      const enabled = command.enabled;
      command.enabled = () => !busy && (enabled?.() ?? true);
    }
  $('units').addEventListener('change', refresh);
  window.addEventListener(
    'keydown',
    (event) => {
      if (!active() || document.querySelector('dialog[open]') || event.isComposing) return;
      const key = event.key.toLowerCase(),
        cmd = event.ctrlKey !== event.metaKey;
      if (cmd && ['s', 'z', 'y'].includes(key)) {
        const field = event.target instanceof HTMLInputElement;
        event.stopPropagation();
        if (key !== 's' && field) return;
        event.preventDefault();
        if (busy || event.repeat) return;
        if (field) event.target.blur();
        if (key === 's') saveButton.click();
        else if (key === 'y' || event.shiftKey) redoButton.click();
        else undoButton.click();
      }
    },
    true,
  );
  return {
    get active() {
      return active();
    },
    open,
    leave,
    menus,
  };
}
