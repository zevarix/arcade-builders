import { seedGeometry } from './cabinet-geometry.mjs';
import { node, para, heading, aria, action, form, outlineTools } from './outline-tools.mjs';
import { outlineSolids } from './outline-solids.mjs';
import { CabinetHistory } from './cabinet-history.mjs';
import { accessoryEditor } from './accessory-editor.mjs';
import { trimEditor } from './trim-editor.mjs';

import { formEditor, starter } from './form-editor.mjs';
import { cabinetReadout } from './review-geometry.mjs';
import { formName } from './series-model.mjs';
import { startCabinet } from './form-presets.mjs';
import { showConfirmation } from './confirmation.mjs';
import { emptyEquipment } from './equipment-model.mjs';
import { followFront } from './form-points.mjs';
import { frontEditor } from './form-outline.mjs';
import { followSupports } from './support-follow.mjs';
import { emptyReview } from './review-model.mjs';
import { equipmentEditor } from './equipment-editor.mjs';
import { reviewEditor } from './review-editor.mjs';
import type { Design } from '../model.mjs';
import {
  $,
  shown,
  round,
  units,
  factor,
  readout,
  errorMessage,
  loadStyles,
  showDialog,
} from './dom.mjs';
import {
  button,
  element,
  announce,
  glyph,
  setSubject,
  studioIcons,
  inspectorTabs,
  decimalInput,
  fieldGrid,
  labeledField,
  readDecimal,
} from './desktop-dom.mjs';
import { command, historyCommands, type Command } from './desktop-menu.mjs';
import type { HistoryToolbar } from './desktop.mjs';
import { shortcut } from './keycaps.mjs';
import { canonicalJson, snapshot } from './enclosure-model.mjs';
import { createDraftStore, indexedDraftBackend } from './enclosure-storage.mjs';
import type { EnclosureDraftState } from './enclosure-storage.mjs';
import {
  cabinetCodec,
  cabinetVersion,
  cabinetStructure,
  sameCabinet,
  CABINET_FILE_LIMIT,
  fields,
  inspectShell,
  setPitch,
  spansAt,
  stationNames,
} from './cabinet-model.mjs';
import type { Cabinet, Shell, Station, Field } from './cabinet-model.mjs';
import { mountEditor, resetMountChecks } from './mount-editor.mjs';
import { surfaceEditor, seated, placement } from './surface-editor.mjs';
import type { Face } from './surface-model.mjs';
import { cabinetView } from './cabinet-view.mjs';

const setPressed = (e: Element, on: boolean) => e.setAttribute('aria-pressed', String(on));
function size(n: number | null) {
  return n === null ? 'Unknown' : shown(n) + ' ' + units();
}
const display = (n: number | null) => (n === null ? '' : shown(n));
const formatPitch = (n: number | null) => (n === null ? '' : String(Number(n.toFixed(4))));
const explain = (err: unknown) =>
  errorMessage(err).replaceAll('Enclosure', 'Cabinet').replaceAll('enclosure', 'cabinet');
export async function installCabinet(
  controller: () => Design,
  subject: HTMLButtonElement,
  historyToolbar: HistoryToolbar,
  disappearing: (before: Cabinet, next: Cabinet) => string[],
  wiring: () => import('./wire-model.mjs').Wiring | undefined,
  showInWiring: (trace: import('./electronics-project.mjs').Trace) => void,
  project: () => import('./art-model.mjs').ArtProject | undefined,
  leaveWorkshop: (target: 'Budget' | 'Wiring') => void,
  onProjectSwitch?: (next: import('./art-model.mjs').ArtProject) => void,
) {
  await Promise.all(
    [
      'cabinet',
      'outline-workspace',
      'mount',
      'surfaces',
      'equipment',
      'review',
      'accessories',
      'accessory-view',
      'trim',
      'forms',
      'stations',
      'motion',
    ].map((n) => loadStyles('./' + n + '.css')),
  );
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
  const timeline = new CabinetHistory();
  const active = () => desk.classList.contains('cabinet');
  const div = (id: string, parent: Element) => {
    const e = node('div', id);
    parent.append(e);
    return e;
  };
  const toolbar = div('toolbar', element('quick')),
    views = div('views', toolbar);
  const undoButton = action('undo', '', () => jump(timeline.index - 1)),
    redoButton = action('redo', '', () => jump(timeline.index + 1));
  const controls = node('div', 'actions');
  historyToolbar(controls, undoButton, redoButton, 'Cabinet');
  const saveButton = action('save', 'Save cabinet', () => task(save));
  saveButton.title = 'Save cabinet on this device';
  const { compact, playerTool, outlineCommands } = outlineTools(
    toolbar,
    saveButton,
    controls,
    timeline,
    () => (active() ? doc : undefined),
    jump,
    task,
    commit,
    () => editControls.click(),
    say,
  );
  const scene = div('scene', stage),
    summary = div('summary', scene),
    camera = div('camera', scene),
    viewport = div('viewport', scene),
    guide = div('guide', scene),
    message = div('message', scene);
  message.setAttribute('role', 'status');
  camera.hidden = true;
  const inspector = div('inspector', dock),
    sections = div('sections', inspector),
    pane = div('pane', inspector);
  const shapeTab = div('shape', pane),
    surfaceTab = div('surfaces', pane),
    mountTab = div('mount', pane),
    equipmentTab = div('equipment', pane),
    partsTab = div('parts', pane),
    reviewTab = div('review', pane),
    sourceTab = div('source', pane),
    storageTab = div('revisions', pane);
  const title = node('input', 'name');
  aria(title, 'Cabinet name');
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
  status.role = 'status';
  element('statusbar').append(status);

  // WebKit does not focus a button on tap. Give a confirmation opened
  // by a panel button the same return target as a keyboard activation.
  pane.addEventListener(
    'click',
    (event) => {
      if (event.target instanceof Element)
        event.target.closest('button')?.focus({ preventScroll: true });
    },
    true,
  );
  let taskTrigger: Element | null = null;
  function focusTarget() {
    const tab = sections.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    return tab?.getClientRects().length ? tab : subject;
  }
  function question(title: string, details: string, accept: string, apply: () => void) {
    showConfirmation(form(title, details), {
      confirmId: 'cab-confirm',
      cancelId: 'cab-cancel',
      label: accept,
      apply,
      returnTo: taskTrigger,
      fallback: focusTarget,
    });
  }

  const panels = [
    shapeTab,
    surfaceTab,
    mountTab,
    equipmentTab,
    partsTab,
    reviewTab,
    sourceTab,
    storageTab,
  ];
  sections.className = 'studio-tabs';
  sections.role = 'tablist';
  aria(sections, 'Cabinet inspector');
  function addTab(panel: HTMLElement, name: string, path: string) {
    const tab = node('button', 'tab-' + panel.id);
    tab.type = 'button';
    const label = node('span', '', name);
    tab.append(glyph(path), label);
    sections.append(tab);
    return label;
  }
  addTab(shapeTab, 'Shell', 'M5 21V3h12l2 4h-3v6l4 1v2h-3v5z');
  addTab(surfaceTab, 'Surfaces', 'm3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4');
  addTab(mountTab, 'Mount', 'M4 4v16h16M4 8h12L4 18M8 5h8');
  addTab(equipmentTab, 'Equipment', 'M3 4h18v12H3zM12 16v4m-5 0h10');
  addTab(partsTab, 'Parts', 'M3 8h18v12H3zM8 8V4h8v4M3 13h18M10 12h4v3h-4z');
  addTab(reviewTab, 'Review', 'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 13l3 3 5-5');
  const sourceLabel = addTab(
    sourceTab,
    'Controller',
    'M3 13h18v6H3zM8 13V8m0-5a2.5 2.5 0 1 0 .01 0M14 10h1m3 0h1',
  );
  addTab(storageTab, 'Revisions', 'M3 5v5h5M3 10a9 9 0 1 1 2 8M12 7v6l4 2');
  const select = inspectorTabs(
    panels,
    (p) => button('cab-tab-' + p.id),
    (p) => p,
    (tab) => {
      if (tab === mountTab) void mounted.compare();
      if (doc) drawScene();
      inspector.scrollTop = 0;
      pane.scrollTop = 0;
    },
  );
  function say(text: string, problem = false) {
    announce(message, text, problem);
  }
  const fail = (err: unknown) => say(explain(err), true);
  function task(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    taskTrigger = document.activeElement;
    const fromPanel = pane.contains(taskTrigger);
    subject.disabled = true;
    inspector.inert = compact.inert = toolbar.inert = scene.inert = true;
    void fn()
      .catch(fail)
      .finally(() => {
        busy = false;
        subject.disabled = false;
        inspector.inert = compact.inert = toolbar.inert = scene.inert = false;
        const trigger = taskTrigger;
        taskTrigger = null;
        if (fromPanel && document.activeElement === document.body) {
          if (trigger instanceof HTMLElement) trigger.focus();
          if (document.activeElement === document.body) focusTarget().focus();
        }
      });
  }
  const inputs = new Map<Field | 'pitch', HTMLInputElement>();
  const markers = new Map<number, HTMLButtonElement>();
  function group(title: string, keys: (Field | 'pitch')[]) {
    const body = fieldGrid();
    shapeTab.append(heading(title), body);
    for (const k of keys) {
      const input = decimalInput(node('input', k));
      input.placeholder = 'Unknown';
      inputs.set(k, input);
      input.onchange = () => {
        if (!doc || busy) return;
        try {
          const before = k === 'pitch' ? inspectShell(doc.shell).pitch : doc.shell[k];
          const n =
            k === 'pitch'
              ? readDecimal(input, before, formatPitch(before), 1)
              : readDecimal(input, before);
          if (n === undefined) throw Error('Enter a number or clear the field.');
          if (n === before) return;
          const next = k === 'pitch' ? setPitch(doc.shell, n) : { ...doc.shell, [k]: n };
          const adjusted = followFront(doc.shell, next);
          inspectShell(adjusted);
          commit(followSupports(doc, adjusted));
        } catch (err) {
          refresh();
          fail(err);
        }
      };
      body.append(labeledField(k === 'pitch' ? 'Pitch (°)' : fields[k], input));
    }
  }
  function example(area: 'review' | 'equipment', data: unknown, apply: () => void) {
    const review = area === 'review';
    if (canonicalJson(data) === canonicalJson(review ? emptyReview() : emptyEquipment())) {
      apply();
      return;
    }
    question(
      'Load worked example?',
      (review
        ? 'Replace the review settings, measurements and source with the upright example. Recorded observations stay for comparison. '
        : 'Add the example display, bezel and sign and replace the measurement source. Your gap, tolerance and recorded dimensions stay for comparison. ') +
        'Check earlier records against the new measurements. Undo restores the previous setup.',
      'Load example',
      apply,
    );
  }
  const electronics = action('electronics', 'Electronics Studio', () =>
    task(async () => {
      const c = doc;
      if (c)
        await (
          await import('./electronics-editor.mjs')
        ).openElectronics(c, units(), electronics, commit, wiring(), undefined, showInWiring);
    }),
  );
  electronics.setAttribute('aria-haspopup', 'dialog');
  const gear = equipmentEditor(equipmentTab, {
    electronics,
    example: (data, apply) => example('equipment', data, apply),
    commit,
    task,
    say,
    draw: drawScene,
    inspect: (i, a, t) => {
      select(mountTab);
      mounted.inspect(i, a, t);
    },
  });
  const partSwitch = div('parts-switch', partsTab);
  const framingLink = action('framing', 'Framing · Joinery & cuts', () => openJoinery(framingLink));
  partsTab.append(framingLink);
  function openJoinery(trigger: HTMLButtonElement) {
    task(async () => {
      const c = doc;
      if (c)
        (await import('./construction-editor.mjs')).openConstruction(
          c,
          units(),
          trigger,
          commit,
          timeline,
          jump,
        );
    });
  }
  const hardware = div('hardware', partsTab),
    edging = div('edging', partsTab);
  const hardwareBtn = action('show-hardware', 'Hardware', () => showEdge(false));
  const edgeBtn = action('show-edge', 'Edge trim', () => showEdge(true));
  partSwitch.append(hardwareBtn, edgeBtn);
  function showEdge(edge: boolean) {
    hardware.hidden = edge;
    edging.hidden = !edge;
    setPressed(hardwareBtn, !edge);
    setPressed(edgeBtn, edge);
    if (doc) drawScene();
  }
  showEdge(false);
  const report = () =>
    task(async () => {
      const c = doc;
      if (c) await (await import('./accessory-plan.mjs')).downloadParts(c, units());
    });
  const parts = accessoryEditor(hardware, {
    commit,
    say,
    draw: drawScene,
    question: (...args) => task(() => Promise.resolve(question(...args))),
    report,
  });
  const trim = trimEditor(edging, commit, say, report);
  const rev = reviewEditor(reviewTab, {
    workshop: workshopButton('precut'),
    commit,
    task,
    say,
    draw: drawScene,
    example: (data, apply) => example('review', data, apply),
  });
  function drawScene() {
    if (doc) redraw(doc.shell, selected, section, mounted.view(doc.shell), doc);
  }
  const unitNote = para('', 'unit-note');
  shapeTab.append(
    unitNote,
    action('references', 'Cabinet references…', () =>
      task(async () => {
        const c = doc;
        if (c)
          await (
            await import('./heritage-editor.mjs')
          ).cabinetReferences(c, replacement(c, 'This custom shell replaces'), show);
      }),
    ),
  );
  group('Body and side sheets', ['width', 'base', 'left', 'right', 'height']);
  const outline = frontEditor({
    current: () => doc,
    choose: (i) => {
      views.querySelector('button')?.click();
      choosePoint(i);
    },
    commit: (c, i) => {
      selected = i;
      commit(c);
      views.querySelector('button')?.click();
    },
    error: (message) => say(message, true),
    ask: (...args) => task(() => Promise.resolve(question(...args))),
  });
  shapeTab.append(outline.host, gear.stock);
  group('Control ledge', ['rearY', 'run', 'rear', 'front', 'pitch']);
  const ledge = para('', 'ledge-size');
  shapeTab.append(ledge);
  group('Display and marquee', ['rakeY', 'rakeZ', 'crownY', 'crownZ']);
  const markerList = node('div', 'stations');
  shapeTab.append(heading('Profile stations'), markerList);
  for (const [index, name] of stationNames.entries()) {
    if (!index) continue;
    const b = action('point-' + index, name, () => {
      views.querySelector('button')?.click();
      choosePoint(index);
      inputs.get(stationField(index))?.focus();
    });
    markerList.append(b);
    markers.set(index, b);
  }
  function stationField(i: number): Field {
    return (
      (['base', 'base', 'front', 'rear', 'rakeZ', 'crownZ', 'crownY', 'height'] as const)[i] ??
      'height'
    );
  }
  function choosePoint(i: number) {
    selected = i;
    if (shapeTab.hidden) select(shapeTab);
    layout.reset();
    for (const [n, b] of markers) setPressed(b, n === selected);
    for (const [k, input] of inputs)
      input.classList.toggle('highlight', selected < 8 && k === stationField(selected));
    if (doc) updateDrawing(doc.shell);
  }
  const probe = decimalInput(node('input', 'probe'));
  probe.min = '0';
  probe.placeholder = 'Height';
  const spans = para('', 'spans');
  shapeTab.append(
    heading('Depth at a height'),
    labeledField('Section height from base', probe),
    spans,
    para('The outline excludes rails, hardware and clearance. Check fit and support.'),
  );
  probe.onchange = () => {
    const next = readDecimal(probe, section);
    if (next === undefined || !probe.validity.valid || (next !== null && next > 1000)) {
      probe.value = display(section);
      say('Check the section height.', true);
      return;
    }
    section = next;
    refresh();
  };
  const layout = formEditor(shapeTab, {
    commit,
    say,
    draw: drawScene,
    question: (...args) => task(() => Promise.resolve(question(...args))),
    assembly: (trigger) =>
      task(async () => {
        const c = doc;
        if (c)
          await (
            await import('./exploded-editor.mjs')
          ).openExploded(c, units(), trigger, controller(), project());
      }),
    construction: openJoinery,
    blanks: (trigger) =>
      task(async () => {
        const c = doc;
        if (c) await (await import('./blank-editor.mjs')).openBlanks(c, units(), trigger);
      }),
    plan: (trigger) =>
      task(async () => {
        const c = doc;
        if (!c) return;
        const unit = units();
        if (trigger) {
          const [{ cabinetTrial }, { recordTrial }, { download }] = await Promise.all([
            import('./trial-cabinet.mjs'),
            import('./trial-editor.mjs'),
            import('./downloads.mjs'),
          ]);
          recordTrial(await cabinetTrial(c, unit), trigger, download);
          return;
        }
        await (await import('./form-plan.mjs')).exportPlan(c, unit);
        say('Cabinet plan exported. Open the HTML to print or save its matching cabinet JSON.');
      }),
  });
  function workshopButton(id: string) {
    const trigger = action(id, 'Workshop Ready', () =>
      task(async () => {
        const c = doc;
        if (c)
          await (
            await import('./ready-editor.mjs')
          ).openWorkshop(c, units(), trigger, controller(), project(), leaveWorkshop);
      }),
    );
    trigger.classList.add('primary');
    trigger.prepend(glyph(studioIcons.workshop));
    return trigger;
  }
  const ready = workshopButton('ready');
  const machining = (id: string) =>
    action(id, 'Machining', () =>
      task(async () => {
        await (await import('./machining-launch.mjs')).cabinetPanels(() => doc, commit);
      }),
    );
  shapeTab.querySelector('#cab-plan-bar')?.append(ready, machining('machining'));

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
    (owner, role, name) => {
      if (desk.classList.contains('closed')) button('d-inspector').click();
      select(equipmentTab);
      gear.inspect(owner, role, name);
    },
    gear.toggleInside,
    rev.settings,
    {
      selected: parts.selected,
      spaces: parts.spaces,
      pick: (id) => {
        select(partsTab);
        showEdge(false);
        parts.choose(id);
      },
      active: () => !partsTab.hidden && !hardware.hidden,
    },
    layout.view,
  );
  function movePoint(i: number, p: Station, end: boolean) {
    if (!doc || busy) return;
    const shell = { ...doc.shell };
    const { rearY, run } = shell;
    const y = round(p.y),
      z = round(p.z);
    if (i >= 8 && shell.returns?.[i - 8]) {
      const points = [...shell.returns];
      points[i - 8] = { y, z };
      shell.returns = points;
    } else if (i === 1) shell.base = y;
    else if (i === 2) {
      if (rearY !== null) shell.run = round(y - rearY);
      shell.front = z;
    } else if (i === 3) {
      if (rearY !== null && run !== null) shell.run = round(rearY + run - y);
      Object.assign(shell, { rearY: y, rear: z });
    } else if (i === 4) Object.assign(shell, { rakeY: y, rakeZ: z });
    else if (i === 5) Object.assign(shell, { crownY: y, crownZ: z });
    else if (i === 6) Object.assign(shell, { crownY: y, height: z });
    else if (i === 7) shell.height = z;
    try {
      const adjusted = followFront(doc.shell, shell);
      inspectShell(adjusted);
      if (end) commit(followSupports(doc, adjusted));
      else updateDrawing(adjusted);
    } catch (err) {
      if (end) refresh();
      fail(err);
    }
  }
  const mounted = mountEditor(mountTab, guide, {
    controller,
    project,
    switchProject: onProjectSwitch,
    commit,
    task,
    say,
    question,
    draw: drawScene,
  });
  function updateDrawing(s: Shell) {
    const m = inspectShell(s);
    if (selected >= 8 && !s.returns?.[selected - 8]) selected = 1;
    outline.render(s, selected);
    for (const [k, input] of inputs)
      input.value = k === 'pitch' ? formatPitch(m.pitch) : display(s[k]);
    const angle = m.pitch === null ? 'Pitch unknown' : readout(m.pitch, 2) + '°';
    const pitch = node('span', '', 'Deck ' + angle);
    if (m.pitch !== null && readout(m.pitch, 2) !== String(m.pitch)) {
      pitch.title = 'Exact pitch · ' + m.pitch + '°';
      pitch.setAttribute('aria-description', pitch.title);
    }
    const heading = node('strong', '', doc ? formName(doc) : 'Upright');
    summary.replaceChildren(
      heading,
      editSurfaces,
      node('span', '', 'Inside ' + size(m.inside)),
      pitch,
    );
    ledge.textContent = 'Along slope ' + size(m.length) + ' · Fall ' + size(m.drop);
    if (section !== null && m.profile.length) {
      const ranges = spansAt((doc && outlineSolids(doc).side) ?? m.profile, section);
      spans.textContent = ranges.length
        ? ranges.map(([lo, hi]) => `${size(lo)} – ${size(hi)} (${size(hi - lo)} deep)`).join(' · ')
        : 'Outside the outline';
    } else spans.textContent = 'Enter a height to measure from the rear.';
    const next = doc && s !== doc.shell ? followSupports(doc, s) : doc;
    const assembled = redraw(s, selected, section, mounted.view(s), next);
    const dimensions =
      m.profile.length && next && assembled
        ? cabinetReadout(next, assembled, units(), factor(), readout)
        : null;
    guide.textContent = dimensions?.short ?? 'Complete the shell or choose File → New cabinet.';
    guide.title = dimensions?.detail ?? '';
    guide.setAttribute('aria-description', guide.title);
    if (next?.surfaces?.preview) guide.textContent += ' · ' + placement(next);
  }
  function confirmRemoval(next: Cabinet, apply: () => void) {
    if (!doc || !active()) return false;
    const removed = disappearing(doc, next);
    if (!removed.length) return false;
    refresh();
    question(
      'Take decorated surfaces off the sheet?',
      removed.join(', ') +
        '. Artwork retains their layers. Restore these measurements or reassign their layers in Artwork.',
      'Update cabinet',
      apply,
    );
    return true;
  }
  function commit(next: Cabinet, confirmed = false, description?: string) {
    if (next.schemaVersion !== cabinetVersion(next))
      next = { ...next, schemaVersion: cabinetVersion(next) };
    try {
      if (next.geometry) next = seedGeometry(next);
      cabinetStructure(next);
    } catch (err) {
      say(
        (err instanceof Error && /^Cabinet (artwork|outline)/.test(err.message)
          ? err.message
          : 'Check the cabinet data and its 2 MiB design limit.') +
          ' The previous revision is unchanged.',
        true,
      );
      return refresh();
    }
    if (
      doc?.mount &&
      next.mount === doc.mount &&
      canonicalJson(next.shell) !== canonicalJson(doc.shell)
    )
      next = { ...next, mount: resetMountChecks(doc.mount) };
    if (!confirmed && confirmRemoval(next, () => commit(next, true, description))) return;
    if (!timeline.entries.length && doc) timeline.record(doc);
    if (!doc || !sameCabinet(doc, next)) timeline.record(next, description);
    doc = next;
    say('');
    refresh();
  }
  function jump(index: number, confirmed = false) {
    if (!doc || busy || index === timeline.index) return;
    const next = timeline.entries[index]?.doc;
    if (!next || (!confirmed && confirmRemoval(next, () => jump(index, true)))) return;
    timeline.index = index;
    doc = next;
    refresh();
    say('');
  }
  const sourceTitle = heading('Controller snapshot');
  const sourceStatus = para('', 'source-status');
  const sourceInfo = para('', 'source-info');
  function describe(d: Design) {
    return size(d.panel.width) + ' × ' + size(d.panel.depth) + ' · ' + d.parts.length + ' controls';
  }
  function useCurrent() {
    if (!doc || doc.mount) return;
    const current = doc;
    task(async () => {
      const source = await snapshot(controller());
      if (doc !== current) return;
      const next = seated({ ...current, source });
      if (!current.source || current.source.sha256 === source.sha256) return commit(next);
      const old = current.source.design;
      const updated = source.design;
      const prior = new Map(old.parts.map((part) => [part.id, part]));
      let added = 0,
        changed = 0;
      for (const part of updated.parts) {
        const original = prior.get(part.id);
        if (!original) added++;
        else if (canonicalJson(original) !== canonicalJson(part)) changed++;
        prior.delete(part.id);
      }
      const fields: [keyof Design, string][] = [
        ['title', 'title'],
        ['panel', 'panel'],
        ['groups', 'groups'],
        ['panelImage', 'image'],
        ['panelPattern', 'pattern'],
        ['decals', 'decals'],
        ['pockets', 'pockets'],
        ['clearances', 'clearances'],
        ['boardReference', 'board reference'],
        ['version', 'format version'],
      ];
      const differences = fields
        .filter(([key]) => canonicalJson(old[key] ?? null) !== canonicalJson(updated[key] ?? null))
        .map(([, label]) => label);
      question(
        'Replace controller snapshot?',
        'From ' +
          describe(old) +
          ' to ' +
          describe(updated) +
          '. ' +
          changed +
          ' changed, ' +
          added +
          ' added, ' +
          prior.size +
          ' removed. ' +
          (differences.length ? 'Changed settings include ' + differences.join(', ') + '. ' : '') +
          'This replaces the whole controller copy. ' +
          placement(next) +
          ' Undo restores the previous snapshot.',
        'Replace snapshot',
        () => commit(next),
      );
    });
  }
  const bind = action('replace', 'Use current controller', useCurrent);
  const placementInfo = para();
  const editControls = action('back', 'Edit cabinet controls', () =>
    task(async () => {
      const c = doc;
      if (!c) return;
      const preferred =
        c.mount && (!mountTab.hidden || !c.players)
          ? 'mounted:' + mounted.selected()
          : layout.view.player();
      const { openCabinetControls } = await import('./cabinet-controls-dialog.mjs');
      openCabinetControls(
        c,
        preferred,
        taskTrigger,
        (next) => {
          if (doc !== c) throw Error('The cabinet changed. Reopen its controls.');
          commit(next);
        },
        (index) => mounted.selectCase(index),
      );
    }),
  );
  editControls.setAttribute('aria-haspopup', 'dialog');
  sourceTab.append(
    heading('Cabinet controls'),
    editControls,
    machining('source-machining'),
    para('Add player stations under Shell → Players.'),
    sourceTitle,
    sourceStatus,
    sourceInfo,
    placementInfo,
    bind,
    gear.center,
    para(
      'A snapshot stays in this cabinet when you edit the separate controller. Detach the mount before replacing the copy. Fit excludes unmeasured raised controls. Archive local artwork.',
    ),
    action('standalone', 'Open separate controller', leave),
  );
  const file = Object.assign(node('input', 'file'), {
    type: 'file',
    accept: '.json,application/json',
    hidden: true,
  });
  file.onchange = () => {
    const input = file.files?.[0];
    file.value = '';
    if (!input) return;
    task(async () => {
      if (input.size > CABINET_FILE_LIMIT) throw Error('Cabinet JSON exceeds 18 MiB.');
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
    heading('Local cabinet'),
    para(
      'Save cabinet keeps a local revision. Reopen the cabinet JSON with its matching workshop JSON. File → Project Studio backs up the build as a ZIP.',
    ),
    file,
    action('export', 'Export cabinet JSON', backup),
    action('import', 'Open cabinet JSON…', () => file.click()),
    heading('Previous local revisions'),
    revisions,
  );
  function history() {
    revisions.replaceChildren();
    if (!saved) {
      revisions.textContent = reading;
      return;
    }
    if (!saved.recovery.length)
      revisions.textContent = saved.active
        ? 'No earlier revisions. Save a change to keep the current version here.'
        : 'No local revisions. Save this cabinet to start its history.';
    for (const item of [...saved.recovery].reverse()) {
      const r = node('div'),
        id = item.id;
      r.append(
        para('Revision ' + id + ' · ' + item.document.label),
        action('', 'Restore', () =>
          question(
            'Restore revision ' + id + '?',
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
            'Discard revision ' + id + '?',
            'This permanently removes this local backup. Export a copy first if you need it.',
            'Discard',
            () =>
              task(async () => {
                if (saved) saved = await store.discard(saved.generation, id);
                refresh();
                say('Revision discarded.');
              }),
          ),
        ),
      );
      revisions.append(r);
    }
  }
  function refresh() {
    if (!doc || !active()) return;
    title.value = doc.label;
    const clean = saved?.active && sameCabinet(saved.active, doc);
    const revision = clean && saved ? 'Local revision ' + saved.generation : 'Unsaved cabinet';
    if (status.textContent !== revision) announce(status, revision);
    saveButton.disabled = !saved;
    undoButton.disabled = !timeline.canUndo;
    redoButton.disabled = !timeline.canRedo;
    unitNote.textContent =
      'Dimensions in ' + units() + ' · Depths from rear, heights from shell base';
    probe.value = display(section);
    const current = controller(),
      source = doc.source;
    const changed = source && canonicalJson(current) !== canonicalJson(source.design);
    sourceStatus.textContent = source
      ? changed
        ? 'Source changed · cabinet keeps its earlier copy'
        : 'Current controller matches'
      : 'No separate controller snapshot';
    sourceInfo.textContent =
      (source
        ? 'Snapshot ' + source.sha256.slice(0, 8) + ' · ' + describe(source.design) + '\n'
        : '') +
      'Separate controller · ' +
      describe(current);
    bind.disabled = !!doc.mount;
    editControls.disabled = !source && !doc.mount && !doc.players?.stations.length;
    playerTool.disabled = editControls.disabled;
    placementInfo.textContent = placement(doc);
    surfaces.render(doc);
    sourceLabel.textContent = changed ? 'Source changed' : 'Controller';
    history();
    mounted.render(doc);
    const fit = mounted.view(doc.shell)?.fit ?? null;
    gear.render(doc, fit);
    rev.render(doc, fit);
    parts.render(doc);
    trim.render(doc);
    layout.render(doc);
    updateDrawing(doc.shell);
  }
  function show(next: Cabinet) {
    if (!active()) {
      previouslyClosed = desk.classList.contains('closed');
      if (previouslyClosed) button('d-inspector').click();
      desk.classList.add('cabinet');
      setSubject(subject, 'Cabinet');
      aria(stage, 'Cabinet workspace');
      aria(dock, 'Cabinet inspector');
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
    setSubject(subject, 'Controller');
    aria(stage, 'Panel workspace');
    aria(dock, 'Design inspector');
    if (previouslyClosed && !desk.classList.contains('closed')) button('d-inspector').click();
    subject.focus();
  }
  function replacement(active: Cabinet, action: string) {
    const count = active.surfaces
      ? Object.values(active.surfaces.faces).filter((f) => f.art).length
      : 0;
    const replaced = [
      'shell measurements',
      active.form ? 'support dimensions' : '',
      active.motion ? 'display motion' : '',
      active.players ? active.players.stations.length + ' player stations' : '',
      active.surfaces ? 'finishes' : '',
      count ? count + ' artwork ' + (count === 1 ? 'image' : 'images') : '',
      active.mount ? 'mount' : '',
      active.equipment ? 'equipment' : '',
      active.accessories?.length ? active.accessories.length + ' parts' : '',
      active.trim?.length ? active.trim.length + ' edges' : '',
      active.review ? 'review records' : '',
      active.source ? 'controller snapshot' : '',
    ].filter(Boolean);
    const dirty = !saved?.active || !sameCabinet(saved.active, active);
    return (
      (dirty ? 'Unsaved changes in ' : 'Replacing ') +
      active.label +
      ' · ' +
      size(active.shell.width) +
      ' wide × ' +
      size(active.shell.height) +
      ' high. ' +
      action +
      ' ' +
      replaced.join(', ') +
      '. Undo restores this cabinet. Local saves stay unchanged until you save.'
    );
  }
  function start() {
    const panel = controller();
    const d = form(
      'New cabinet',
      'Choose a shell and start blank or use editable example dimensions. Your controller stays open separately.',
    );
    d.onclose = () => d.remove();
    const model = starter();
    const check = node('input', 'bind');
    check.type = 'checkbox';
    const linked = node('label', '', 'Include current controller');
    linked.prepend(check);
    const intro = para(
      describe(panel) +
        ' · Select to use this snapshot instead of example players. Centered on the measured ledge.',
    );
    const result = para();
    result.setAttribute('role', 'status');
    if (doc) result.textContent = replacement(doc, 'Both starters replace');
    const create = (worked: boolean) => {
      if (busy) return;
      const link = check.checked;
      task(async () => {
        try {
          const next = await startCabinet(model.kind(), worked, link ? panel : undefined);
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
    if (doc) actions.append(action('cancel', 'Cancel', () => d.close()));
    const gallery = action('legends', 'Cabinet Legends', () => {
      if (busy) return;
      task(async () => {
        try {
          const { openLegends } = await import('./legend-gallery.mjs');
          await openLegends(
            d,
            panel,
            check.checked,
            describe(panel),
            doc ? replacement(doc, 'This replaces') : '',
            (next) => {
              button('cab-camera-reset').click();
              show(next);
            },
          );
        } catch (e) {
          result.textContent = explain(e);
        }
      });
    });
    gallery.setAttribute('aria-haspopup', 'dialog');
    gallery.prepend(glyph('M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'));
    gallery.append(node('span', '', 'Browse editable presets →'));
    d.append(gallery, model.label, model.note, linked, intro, result, actions);
    showDialog(d);
  }
  async function open(fresh: boolean, browse = false) {
    if (!saved) {
      try {
        saved = await store.read();
        reading = '';
        doc ??= saved.active ?? undefined;
      } catch (err) {
        reading = explain(err);
      }
    }
    if (fresh || !doc) {
      start();
      if (browse) button('cab-legends').click();
    } else show(doc);
  }
  const menus: Record<string, Command[]> = {
    File: [
      { label: 'New cabinet…', run: start },
      { label: 'Open cabinet JSON…', run: () => file.click() },
      command('Save cabinet', saveButton, shortcut('save')),
      { label: 'Export cabinet JSON', run: backup },
      { label: 'Local revisions', run: () => select(storageTab) },
      { label: 'Return to controller', run: leave },
    ],
    Edit: [
      ...historyCommands(undoButton, redoButton),
      ...outlineCommands,
      command('Edit cabinet controls', editControls),
      command('Electronics Studio', electronics),
    ],
    Help: [
      {
        label: 'Cabinet guide',
        run: () => window.open('./docs/cabinet/planning/', '_blank', 'noopener,noreferrer'),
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
    get current() {
      return doc;
    },
    clear() {
      doc = undefined;
      timeline.clear();
    },
    replace: commit,
    open,
    leave,
    menus,
  };
}
