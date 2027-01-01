import { sharedProject, publicCopy } from './build-privacy.mjs';
import { previewSummary } from './build-transfer.mjs';
import { storeImages, type ImageAsset } from './image-assets.mjs';
import type { Design } from '../model.mjs';
import { sameCabinet, type Cabinet } from './cabinet-model.mjs';
import {
  setSubject,
  studioIcons,
  button,
  element,
  announce,
  inspectorTabs,
  glyph,
  choiceField,
} from './desktop-dom.mjs';
import { command, historyCommands, type Command } from './desktop-menu.mjs';
import { $, loadStyles, errorMessage, shown } from './dom.mjs';
import { showConfirmation } from './confirmation.mjs';
import type { HistoryToolbar } from './desktop.mjs';
import { download } from './downloads.mjs';
import { artCanvas, sizeLabel } from './art-canvas.mjs';
import { artWarnings, artFaces } from './art-masks.mjs';
import { renderArtwork } from './art-render.mjs';
import {
  action,
  node,
  facesPanel,
  layersPanel,
  group,
  imageStatus,
  type LayerActions,
} from './art-layers.mjs';
import {
  newLayer,
  references,
  validateProject,
  type ArtProject,
  type ArtLayer,
} from './art-model.mjs';
import { ArtState, fromController } from './art-state.mjs';
import {
  ArtSources,
  distinctSources,
  panelImages,
  panelSource,
  type ArtSource,
} from './art-sources.mjs';
import {
  artDraftInfo,
  saveArtDraft,
  loadArtDraft,
  buildArtArchive,
  stageArtArchive,
  removeArtOriginal,
} from './art-archive.mjs';
import { markProofsReviewed } from './artwork-proof.mjs';
import { printInspector } from './art-print-ui.mjs';
import { canonicalJson, readEnclosureJson } from './enclosure-model.mjs';

const tabs = ['Faces', 'Layers', 'Print', 'Project'] as const;
type Tab = (typeof tabs)[number];
type Operation = 'add' | 'replace' | 'relink' | 'open';
// The design and the mounted controller can retain an image even after its
// editable Artwork layer is removed. Both still need recoverable originals.
function projectSources(project: ArtProject) {
  const refs = new Map(references(project).map((ref) => [ref.id, ref]));
  for (const { panel } of panelImages(project.design, project.cabinet)) {
    if (!refs.has(panel.id)) refs.set(panel.id, panelSource(panel));
  }
  return [...refs.values()];
}

function slot(parent: HTMLElement, id: string, className = '') {
  const e = node('div', '', className);
  e.id = 'art-' + id;
  parent.append(e);
  return e;
}
function shell() {
  const toolbar = slot(element('quick'), 'toolbar');
  const history = slot(toolbar, 'history');
  const tools = slot(toolbar, 'tools', 'cluster');
  const zoom = slot(toolbar, 'zooms', 'cluster');
  zoom.append(action('zoom-out', ''), node('span'), action('zoom-in', ''), action('fit', ''));
  const level = zoom.querySelector('span');
  if (level) level.id = 'art-zoom';
  slot(toolbar, 'views');
  const scene = slot(element('stage'), 'scene');
  const caption = slot(scene, 'caption');
  const canvas = slot(scene, 'canvas');
  canvas.tabIndex = 0;
  canvas.role = 'region';
  canvas.ariaLabel = 'Artwork canvas';
  canvas.setAttribute('aria-describedby', 'art-hint');
  slot(canvas, 'page');
  slot(scene, 'hint');
  const feedback = slot(scene, 'message');
  feedback.role = 'status';
  const inspector = slot(element('dock'), 'inspector');
  const nav = slot(inspector, 'tabs', 'studio-tabs');
  nav.ariaLabel = 'Artwork inspector';
  nav.role = 'tablist';
  const panels = slot(inspector, 'panels');
  const paths = [
    'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15M15 6v15',
    'm2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
    'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6z',
    studioIcons.project,
  ];
  for (const [index, key] of tabs.entries()) {
    const b = action('tab-' + key.toLowerCase(), '');
    b.append(glyph(paths[index] ?? ''), node('span', key));
    nav.append(b);
    slot(panels, 'pane-' + key.toLowerCase(), 'pane inspector-body');
  }
  const status = slot(element('statusbar'), 'status');
  status.role = 'status';
  const title = slot(element('namewrap'), 'title');
  const file = node('input');
  file.type = 'file';
  file.hidden = true;
  file.id = 'art-file';
  scene.append(file);
  return {
    toolbar,
    history,
    tools,
    scene,
    inspector,
    caption,
    canvas,
    feedback,
    status,
    title,
    file,
  };
}

export async function installArtwork(
  subject: HTMLButtonElement,
  history: HistoryToolbar,
  replace: (project: ArtProject, cabinet: Cabinet | undefined) => void,
  resumeBuild: (target: 'Cabinet' | 'Controller') => void,
) {
  await loadStyles('./artwork.css');
  const ui = shell(),
    desk = element('desk');
  const active = () => desk.classList.contains('artwork');
  const budgeting = () => desk.classList.contains('budget');
  let cost: Awaited<ReturnType<typeof import('./cost-studio.mjs').installBudget>> | undefined;
  const wiring = () => desk.classList.contains('wiring');
  let wire: Awaited<ReturnType<typeof import('./wire-studio.mjs').installWiring>> | undefined;
  const projectTool = () => budgeting() || wiring();
  const activeTool = () => (wiring() ? wire : budgeting() ? cost : undefined);
  let includePrivate = false;
  let state: ArtState;
  let revision: { generation: number; previous: boolean } | undefined;
  let tab: Tab = 'Layers',
    busy = false,
    closed = false,
    operation: Operation = 'add';
  let standalone = false;
  let relinkTarget: ArtSource | undefined;
  let available: Cabinet | undefined;
  const pane = (key: Tab) => element('art-pane-' + key.toLowerCase());
  const tabButton = (key: Tab) => button('art-tab-' + key.toLowerCase());
  const message = (text: string, problem = false) => announce(ui.feedback, text, problem);
  function guard(fn: () => void) {
    if (busy) return;
    try {
      fn();
    } catch (error) {
      message(errorMessage(error), true);
      refresh();
    }
  }
  function working(value: boolean) {
    busy = value;
    subject.disabled = value;
    for (const area of [ui.toolbar, ui.inspector, ui.canvas]) area.inert = value;
    if (cost) cost.stage.inert = value;
    if (wire) wire.stage.inert = value;
    ui.scene.ariaBusy = String(value);
  }
  async function task(fn: () => Promise<void>) {
    if (busy) return;
    const trigger = document.activeElement;
    working(true);
    try {
      await fn();
    } catch (error) {
      message(errorMessage(error), true);
    } finally {
      working(false);
      if (document.activeElement === document.body) {
        if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
        else focusTab();
      }
    }
  }
  function question(
    title: string,
    detail: string,
    label: string,
    apply: () => void,
    cancel?: () => void,
  ) {
    if (busy && !cancel) return;
    let accepted = false;
    const dialog = node('dialog');
    const heading = node('h1', title);
    heading.id = 'art-question';
    dialog.setAttribute('aria-labelledby', heading.id);
    const description = node('p', detail);
    dialog.append(heading, description);
    if (cancel) {
      dialog.classList.add('build-preview');
      // Keep Cancel focused without scrolling past the first loss warning.
      const body = node('div', '', 'dialog-body');
      body.append(description);
      dialog.append(body);
      description.id = 'build-preview-description';
      dialog.setAttribute('aria-describedby', description.id);
      dialog.addEventListener('close', () => {
        if (!accepted) cancel();
      });
    }
    $('workspace').append(dialog);
    showConfirmation(dialog, {
      label,
      confirmId: 'art-confirm',
      cancelId: 'art-cancel',
      fallback: () => activeTool()?.tab() ?? tabButton(tab),
      apply: () => {
        accepted = true;
        apply();
      },
    });
  }
  const show = inspectorTabs(tabs, tabButton, pane, (key, expand) => {
    tab = key;
    if (expand && desk.classList.contains('closed')) button('d-inspector').click();
    ui.inspector.scrollTop = 0;
    pane(key).scrollTop = 0;
    renderTab();
  });
  const canvas = artCanvas(
    () => state.frame(),
    select,
    (layer) =>
      guard(() => {
        state.edit(layer);
        refresh();
      }),
    message,
    (layer) => {
      if (tab !== 'Layers' || projectTool()) return;
      const target = document.getElementById('art-coverage');
      if (target) imageStatus(target, state, layer);
    },
  );
  function travel(back: boolean) {
    if (busy) return;
    if (projectTool()) {
      activeTool()?.travel(back);
      return;
    }
    canvas.cancel();
    state.travel(back);
    // Recreate previews for originals that only existed in a restored undo frame.
    for (const ref of references(state.project)) state.preview(ref);
    refresh();
    message(back ? 'Undid artwork edit.' : 'Redid artwork edit.');
  }
  const undo = action('undo', '', () => travel(true)),
    redo = action('redo', '', () => travel(false));
  history(ui.history, undo, redo, 'Artwork');
  const saveButton = action('save', 'Save artwork', save);
  ui.toolbar.insertBefore(saveButton, ui.tools);

  function select(face: string, id?: string) {
    state.choose(face, id);
    refresh();
  }
  function chooseFile(which: Operation, ref?: ArtSource) {
    operation = which;
    relinkTarget = which === 'relink' ? (ref ?? state.layer?.source) : undefined;
    ui.file.value = '';
    ui.file.accept = which === 'open' ? '.zip,.json' : 'image/png,image/jpeg,image/webp';
    ui.file.multiple = which === 'add';
    ui.file.click();
  }
  function addFiles(files: File[], which: Operation) {
    const face = state.face,
      layer = state.layer,
      first = files[0],
      target = relinkTarget;
    if (!first) return;
    void task(async () => {
      // Keep partially decoded batches out of the working set if a later
      // source fails validation or there is no room for the requested layers.
      const staged = new ArtSources();
      staged.adopt(state.sources);
      if (which === 'relink') {
        if (!target) throw Error('Choose a missing source in Project to relink it.');
        await staged.relink(target, first);
        state.sources.adopt(staged);
        state.preview(target);
        state.saved = undefined;
        message('Original image restored. Save or download a new project ZIP.');
      } else {
        if (!face) throw Error('Select a measured surface before adding an image.');
        const rows: ArtLayer[] = [];
        for (const f of files) {
          const source = await staged.add(f, f.name);
          rows.push(newLayer('image', [face], source));
        }
        const added = rows[0];
        if (which === 'replace' && layer && added?.source) {
          state.edit({
            ...layer,
            source: added.source,
            height: state.proportional
              ? (layer.width * added.source.pixelHeight) / added.source.pixelWidth
              : layer.height,
          });
        } else state.insert(rows);
        state.sources.adopt(staged);
        for (const { source } of rows) if (source) state.preview(source);
        message('Original image data stays on this device. Save or download a project ZIP.');
        show('Layers');
      }
      refresh();
    });
  }
  ui.file.onchange = () => {
    const files = Array.from(ui.file.files ?? []);
    ui.file.value = '';
    const first = files[0];
    if (!first) return;
    if (operation === 'open') openProject(first);
    else addFiles(files, operation);
  };
  ui.canvas.ondragover = (e) => {
    e.preventDefault();
    ui.canvas.classList.add('drop');
  };
  ui.canvas.ondragleave = () => ui.canvas.classList.remove('drop');
  ui.canvas.ondrop = (e) => {
    e.preventDefault();
    ui.canvas.classList.remove('drop');
    if (e.dataTransfer) addFiles(Array.from(e.dataTransfer.files), 'add');
  };

  function save() {
    if (!revision) {
      message('Local storage unavailable. Download a project ZIP to keep your work.', true);
      return;
    }
    const write = () => {
      void task(async () => {
        revision ??= await artDraftInfo();
        if (revision.generation && !confirmed)
          throw Error(
            'Another Artwork project was saved. Reopen it or export this project as a ZIP.',
          );
        try {
          revision = await saveArtDraft(
            state.project,
            references(state.project),
            state.sources,
            revision.generation,
          );
        } catch (error) {
          // If another tab created the first revision, make Open saved
          // reachable without reloading and losing the unsaved workspace.
          if (!revision.generation) revision = await artDraftInfo().catch(() => undefined);
          refresh();
          throw error;
        }
        state.saved = state.project;
        refresh();
        message(
          (projectTool() ? 'Saved project revision ' : 'Saved artwork revision ') +
            revision.generation +
            ' on this device.',
        );
      });
    };
    const confirmed = !!revision?.generation;
    if (confirmed)
      question(
        'Save a new revision?',
        'This saves the whole build, including any private budget details. The current save becomes the previous revision. Download a ZIP first if you need an older revision.',
        'Save revision',
        write,
      );
    else write();
  }
  async function portable(full: boolean) {
    const p = await sharedProject(state.project, publicCopy());
    if (full && state.project.budget) p.budget = state.project.budget;
    return p;
  }
  const quickZip = (): Command => ({
    label: 'Download shareable ZIP',
    hint: 'Omits prices and notes',
    run: () => projectZip(),
  });
  function projectZip(full = false) {
    void task(async () => {
      const p = await portable(full);
      const blob = await buildArtArchive(p, references(p), state.sources);
      download(
        blob,
        'application/zip',
        state.project.budget || state.project.wiring ? 'arcade-project.zip' : 'arcade-artwork.zip',
      );
      message('ZIP includes original images and their metadata.' + privacy(full));
    });
  }
  function privacy(full: boolean) {
    const pricing = state.project.budget
      ? full
        ? ' Includes private pricing and notes.'
        : ' Prices and notes omitted.'
      : '';
    return (
      pricing +
      (state.project.workshop || Object.keys(state.project.inactiveWorkshops ?? {}).length
        ? ' Workshop omitted. Select all three private groups in Project Studio to include it.'
        : '')
    );
  }
  function projectJson(full = false) {
    void task(async () => {
      download(
        JSON.stringify(await portable(full)),
        'application/json',
        state.project.budget || state.project.wiring
          ? 'arcade-project.json'
          : 'arcade-artwork.json',
      );
      message(
        'JSON keeps references. Use a project ZIP to include original files.' + privacy(full),
      );
    });
  }
  // Snapshot project data and source references only. Keep ordinary artwork
  // history independent. An edit outside the studio invalidates this timeline.
  const snapshot = () => ({
    project: state.project,
    sources: state.sources,
    available,
    undo: state.undo.slice(),
    redo: state.redo.slice(),
    selected: state.selected,
    selection: state.selection,
  });
  type Snapshot = ReturnType<typeof snapshot>;
  const past: Snapshot[] = [],
    future: Snapshot[] = [];
  let cursor: ArtProject | undefined;
  let workshopStore: typeof import('./ready-storage.mjs') | undefined;
  async function syncWorkshop() {
    const project = state.project;
    if (!project.cabinet) return;
    workshopStore ??= await import('./ready-storage.mjs');
    const workshop = await workshopStore.linkWorkshop(project.cabinet);
    if (
      project !== state.project ||
      JSON.stringify(workshop?.record) === JSON.stringify(project.workshop?.record)
    )
      return;
    const updated = { ...project };
    if (workshop) updated.workshop = workshop;
    else delete updated.workshop;
    state.project = updated;
  }
  function syncHistory() {
    if (cursor !== state.project) {
      past.length = future.length = 0;
      cursor = state.project;
    }
  }
  function install(next: ArtState, travel?: 'undo' | 'redo') {
    syncHistory();
    const leaving = snapshot();
    const previous = (travel === 'undo' ? past : future).at(-1);
    const companion = next.project.cabinet ?? (travel ? previous?.available : available);
    if (next.project.design !== state.project.design || companion !== available)
      replace(next.project, companion);
    available = companion;
    if (travel === 'undo') {
      past.pop();
      future.push(leaving);
    } else {
      if (travel === 'redo') future.pop();
      else future.length = 0;
      past.push(leaving);
      if (past.length > 12) past.shift();
    }
    if (state !== next) state.release();
    state = next;
    if (state.project.workshop || leaving.project.workshop)
      workshopStore?.useWorkshop(state.project.workshop?.record);
    cursor = state.project;
    standalone = !state.project.cabinet;
    includePrivate = false;
    refresh();
    report();
  }
  function projectTravel(direction: 'undo' | 'redo') {
    syncHistory();
    const prior = (direction === 'undo' ? past : future).at(-1);
    if (!prior) return;
    const next = new ArtState(prior.project, prior.sources);
    // Saving after a Studio change advances the device revision independently of Undo.
    next.saved = state.saved;
    next.undo = prior.undo;
    next.redo = prior.redo;
    next.choose(prior.selected, prior.selection);
    for (const ref of references(next.project)) next.preview(ref);
    install(next, direction);
  }
  let styled = false;
  function studio(purchase?: string) {
    void task(async () => {
      const [{ buildStudio }] = await Promise.all([
        import('./build-studio.mjs'),
        styled ? undefined : loadStyles('./build.css'),
      ]);
      styled = true;
      syncHistory();
      buildStudio({
        current: () => state.project,
        save: revision ? save : undefined,
        open: openProject,
        currentSave: !!revision?.generation,
        previousSave: !!revision?.previous,
        exportZip: async (options) => {
          const p = await sharedProject(state.project, options);
          const blob = await buildArtArchive(p, references(p), state.sources);
          download(blob, 'application/zip', 'arcade-build.zip');
        },
        apply: async (p) => {
          const next = new ArtState(await validateProject(p), state.sources);
          next.saved = state.saved;
          await next.migrate();
          distinctSources(projectSources(next.project));
          install(next);
        },
        records: (records) => {
          syncHistory();
          past.push(snapshot());
          if (past.length > 12) past.shift();
          future.length = 0;
          state.project = { ...state.project, records };
          cursor = state.project;
          refresh();
        },
        canUndo: () => past.length > 0,
        canRedo: () => future.length > 0,
        travel: projectTravel,
        purchase,
      });
    });
  }
  function openProject(file?: File, previous = false) {
    void task(async () => {
      let sources = new ArtSources();
      let project: ArtProject,
        assets: ImageAsset[] = [];
      let opened = revision,
        complete = true;
      let title = previous ? 'Previous revision' : 'Saved build';
      if (file) {
        if (/\.json$/i.test(file.name)) {
          if (file.size > 24 * 1024 * 1024) throw Error('Artwork JSON exceeds 24 MiB.');
          project = await validateProject(readEnclosureJson(await file.text(), 24 * 1024 * 1024));
          const refs = projectSources(project);
          sources.adopt(state.sources, refs);
          await sources.load(refs);
          title = 'Project JSON · references only';
        } else {
          const archive = await stageArtArchive(file, validateProject, references, fromController);
          ({ project, sources, assets } = archive);
          title = 'Project ZIP v' + String(archive.version);
        }
      } else {
        const loaded = await loadArtDraft(validateProject, references, sources, previous, true);
        opened = { generation: loaded.generation, previous: loaded.previous };
        ({ project, assets } = loaded);
        complete = loaded.missing.length === 0;
      }
      const staged = new ArtState(project, sources);
      try {
        await staged.migrate();
        const refs = projectSources(staged.project);
        distinctSources(refs);
        const missing = refs.filter((ref) => !sources.has(ref)).length;
        if (project.workshop) workshopStore ??= await import('./ready-storage.mjs');
        const before = state.project;
        const preview = await previewSummary(staged.project, before, available);
        const details = [
          title +
            ' · ' +
            refs.length +
            (refs.length === 1 ? ' original' : ' originals') +
            (missing ? ' · ' + missing + ' missing, relink after opening' : ''),
          preview,
          file
            ? 'Shared copies can omit service history and notes, prices and orders, or measurements and review evidence. Missing fields are not merged.'
            : '',
          'This replaces the open controller, artwork, budget, wiring and workshop records.' +
            (project.cabinet
              ? ' It also replaces the cabinet.'
              : ' The current cabinet stays separate.') +
            ' Use File → Project Studio → Undo before editing or reloading to recover this build.',
        ]
          .filter(Boolean)
          .join('\n\n');
        question(
          'Open project?',
          details,
          'Open project',
          () => {
            void task(async () => {
              try {
                if (before !== state.project) throw Error('The build changed. Preview again.');
                await storeImages(assets);
                if (!file && !previous && complete) staged.saved = staged.project;
                else if (revision?.generation === opened?.generation) staged.saved = state.saved;
                revision = opened;
                install(staged);
                if (!projectTool()) {
                  show('Layers');
                  canvas.fit();
                }
              } finally {
                if (state !== staged) staged.release();
              }
            }).then(() => {
              // Wait until task() unlocks the workspace selector. Keep an
              // active Budget or Wiring inspector open on its imported data.
              if (
                file &&
                !/\.json$/i.test(file.name) &&
                state === staged &&
                active() &&
                !projectTool() &&
                !state.art.layers.length
              )
                resumeBuild(project.cabinet ? 'Cabinet' : 'Controller');
            });
          },
          () => staged.release(),
        );
      } catch (e) {
        staged.release();
        throw e;
      }
    });
  }
  function report() {
    const missing = projectSources(state.project).filter((ref) => !state.sources.has(ref));
    if (missing.length)
      message(
        'Missing ' +
          missing[0]?.name +
          (missing.length > 1 ? ' and ' + (missing.length - 1) + ' more' : '') +
          '. Open Project to relink the original files.',
        true,
      );
    else if (state.dormant.length)
      message('Layers kept for unavailable faces. Restore geometry or reassign in Layers.', true);
    else if (
      state.project.cabinet?.source &&
      canonicalJson(state.project.cabinet.source.design) !== canonicalJson(state.project.design)
    )
      message(
        'Controller has changed. Cabinet keeps the earlier snapshot. Review its source before updating.',
        true,
      );
    else if (!revision)
      message('Local storage unavailable. Download a project ZIP to keep your work.', true);
    else if (revision.generation && !state.saved && !state.art.layers.length)
      message('A saved build is available in Project → Open saved.');
    else message('');
  }
  function projectPanel(host: HTMLElement) {
    host.replaceChildren(
      node('h2', projectTool() ? 'Build project' : 'Artwork project'),
      node(
        'p',
        'Save the build, artwork, originals, wiring and budget together. On-device saves keep private details and one previous revision.',
        'lead',
      ),
    );
    if (cursor === state.project && past.length) {
      host.append(
        group(action('undo-project', 'Undo project change', () => projectTravel('undo'))),
      );
    }
    if (available && !budgeting()) {
      host.append(
        choiceField(
          'art-build',
          'Build',
          [
            ['cabinet', 'Controller and cabinet'],
            ['controller', 'Standalone controller'],
          ] as const,
          state.project.cabinet ? 'cabinet' : 'controller',
          (v) => {
            const update = () => {
              void task(async () => {
                // Changing the build can introduce embedded images. Roll back
                // the choice if a source cannot fit in the working set.
                const { project, faces, selected, selection, sources } = state;
                state.sources = new ArtSources();
                state.sources.adopt(sources);
                try {
                  state.geometry(project.design, v === 'controller' ? undefined : available);
                  await syncWorkshop();
                  await state.migrate();
                  standalone = v === 'controller';
                } catch (error) {
                  Object.assign(state, { project, faces, selected, selection, sources });
                  refresh();
                  throw error;
                }
                refresh();
                canvas.fit();
                report();
              });
            };
            if (state.art.layers.length) {
              renderTab();
              question(
                'Change printable surfaces?',
                'Unavailable faces will be taken off the sheet. Their layers stay in the project for recovery.',
                'Change build',
                update,
              );
            } else update();
          },
        ),
      );
    }
    host.append(
      group(
        action('studio', 'Project Studio…', () => studio()),
        action('local', 'Save on device', save, !revision),
        action('load', 'Open saved', () => openProject(), !revision?.generation),
        action(
          'previous',
          'Previous revision',
          () => openProject(undefined, true),
          !revision?.previous,
        ),
      ),
      node(
        'p',
        revision?.previous
          ? 'Previous revision opens your earlier device save.'
          : revision?.generation
            ? 'Save again to keep this version as the previous revision.'
            : 'No previous revision yet. Save twice on this device to keep one.',
      ),
      node('h3', 'Portable files', 'sub'),
    );
    const zipText = () =>
      includePrivate ? 'Download ZIP with budget details' : 'Download shareable ZIP';
    const zip = action('zip', zipText(), () => projectZip(includePrivate));
    if (state.project.budget || budgeting()) {
      const label = node('label', '', 'art-check');
      const check = node('input');
      check.type = 'checkbox';
      check.id = 'project-private';
      check.checked = includePrivate;
      check.onchange = () => {
        includePrivate = check.checked;
        zip.textContent = zipText();
      };
      label.append(check, 'Include budget prices and notes');
      host.append(
        label,
        node(
          'p',
          'Applies to exports below. Item names and counts stay visible. File menu copies always omit private budget details.',
        ),
      );
    }
    activeTool()?.outputs(host, () => includePrivate);
    host.append(
      group(
        zip,
        action('open', 'Open ZIP or JSON…', () => chooseFile('open')),
        action('json', projectTool() ? 'Project JSON' : 'Artwork JSON', () =>
          projectJson(includePrivate),
        ),
      ),
      node(
        'p',
        'Shareable ZIP omits prices and notes. These exports always omit the workshop, service history, orders and private measurements. ZIP includes original files and their metadata. JSON keeps image references. For a full backup, enable all three private groups in Project Studio.',
      ),
    );
    const refs = projectSources(state.project);
    host.append(node('h3', 'Sources · ' + refs.length, 'sub'));
    for (const ref of refs) {
      const present = state.sources.has(ref);
      host.append(
        node(
          'p',
          ref.name +
            ' · ' +
            ref.pixelWidth +
            ' × ' +
            ref.pixelHeight +
            ' px' +
            (present ? '' : ' · Missing'),
          present ? '' : 'art-warning',
        ),
      );
      if (present) {
        const remove = action('remove-source-' + ref.id, 'Remove local copy', () =>
          question(
            'Remove local copy?',
            ref.name +
              ' will be removed from the active session while keeping every layer, transform and controller mask. Saved browser revisions keep their own copy until overwritten; use Relink original… with the exact file to restore it.',
            'Remove local copy',
            () => {
              void task(async () => {
                state.sources.forget(ref);
                const cachedUrl = state.urls.get(ref.id);
                if (cachedUrl) {
                  URL.revokeObjectURL(cachedUrl);
                  state.urls.delete(ref.id);
                }
                const deletedFromStore = await removeArtOriginal(ref.id).catch(() => false);
                state.saved = undefined;
                refresh();
                message(
                  deletedFromStore
                    ? 'Removed local copy of ' +
                        ref.name +
                        '. Layers and transforms remain intact; choose Relink original… to restore.'
                    : 'Removed ' +
                        ref.name +
                        ' from the active session (saved browser revisions remain intact). Choose Relink original… to restore.',
                );
              });
            },
          ),
        );
        remove.ariaLabel = 'Remove local copy of ' + ref.name;
        host.append(remove);
      } else {
        const relink = action('relink-source-' + ref.id, 'Relink original…', () =>
          chooseFile('relink', ref),
        );
        relink.ariaLabel = 'Relink original for ' + ref.name;
        host.append(relink);
      }
    }
    host.append(
      node(
        'p',
        'Up to 24 distinct PNG, JPEG or WebP images, 32 MiB and 48 megapixels each, 96 MiB combined. Retain a separate backup of your sources.',
      ),
    );
  }
  const actions: LayerActions = {
    run: guard,
    refresh,
    select,
    chooseFile,
    confirm: question,
    warning: message,
    markProofs: () =>
      guard(() => {
        const proofs = markProofsReviewed(state.faces, state.art.print, state.project.cabinet);
        state.change({ ...state.art, proofs });
        refresh();
        message('Recorded proof alignment digests for ' + state.faces.length + ' surfaces.');
      }),
  };
  function renderTab() {
    const host = pane(tab);
    const scroll = host.scrollTop;
    const current = document.activeElement;
    const id = current && host.contains(current) ? current.id : '';
    if (tab === 'Faces') facesPanel(host, state, actions);
    if (tab === 'Layers') layersPanel(host, state, actions);
    if (tab === 'Project') projectPanel(host);
    if (tab === 'Print') {
      const { artwork, design, cabinet } = state.project;
      const staleNotes = state.proofReport.stale.map(
        (row) =>
          row.name + ' (' + row.partId + ') · proof needs realignment after geometry/stock edit.',
      );
      printInspector(host, {
        selected: state.selected,
        faces: state.faces,
        held: state.held,
        artwork,
        sources: state.sources,
        warnings: [...staleNotes, ...artWarnings(cabinet)],
        revision:
          state.saved === state.project
            ? 'Local ' + (revision?.generation ?? 0)
            : 'Working ' + new Date().toISOString(),
        render: renderArtwork(artwork, state.faces, design, cabinet),
        change: (print) => {
          state.change({ ...artwork, print });
          refresh();
        },
        busy: working,
        message,
      });
    }
    if (id) (document.getElementById(id) ?? tabButton(tab)).focus({ preventScroll: true });
    host.scrollTop = scroll;
  }
  function refresh(rebuild = true) {
    saveButton.disabled = !revision;
    if (
      state.saved?.artwork === state.art &&
      state.saved.design === state.project.design &&
      state.saved.wiring === state.project.wiring &&
      state.saved.budget === state.project.budget &&
      state.saved.records === state.project.records &&
      state.saved.workshop === state.project.workshop &&
      state.saved.inactiveWorkshops === state.project.inactiveWorkshops &&
      state.saved.cabinet === state.project.cabinet
    )
      state.saved = state.project;
    undo.disabled = !state.undo.length;
    redo.disabled = !state.redo.length;
    ui.title.textContent =
      state.project.cabinet?.label ??
      state.project.design.title ??
      (wiring() ? 'Controller wiring' : budgeting() ? 'Controller budget' : 'Controller artwork');
    const f = state.face;
    ui.caption.replaceChildren(
      node('strong', f?.name ?? 'No measured faces'),
      node('span', f ? sizeLabel(f) + ' · ' + f.orientation : 'Complete the build in Cabinet'),
    );
    const saved =
      state.saved === state.project ? 'Saved · ' + (revision?.generation ?? 0) : 'Not saved';
    announce(
      ui.status,
      saved +
        ' · ' +
        state.art.layers.length +
        (state.art.layers.length === 1 ? ' layer' : ' layers'),
    );
    if (projectTool()) {
      activeTool()?.refresh(state, saved);
      return;
    }
    if (rebuild) renderTab();
    else if (state.layer) {
      for (const key of ['width', 'height'] as const) {
        const input = document.getElementById('art-' + key);
        if (input instanceof HTMLInputElement) input.value = shown(state.layer[key]);
      }
    }
    canvas.draw();
  }

  function focusTab() {
    (activeTool()?.tab() ?? tabButton(tab)).focus({ preventScroll: true });
  }
  async function open(
    design: Design,
    cabinet: Cabinet | undefined,
    name: 'Artwork' | 'Budget' | 'Wiring',
    trace?: import('./electronics-project.mjs').Trace,
    fromWorkshop = false,
  ) {
    const budget = name === 'Budget';
    const host = {
      history,
      projectPanel,
      purchases: studio,
      refresh,
      save,
      question,
      message,
      open: () => chooseFile('open'),
      zip: quickZip(),
    };
    if (budget && !cost) cost = await (await import('./cost-studio.mjs')).installBudget(host);
    if (name === 'Wiring' && !wire)
      wire = await (await import('./wire-studio.mjs')).installWiring(host);
    includePrivate = false;
    if (cabinet && (fromWorkshop || (!trace && cabinet.id !== available?.id))) standalone = false;
    // A standalone controller still carries its separate cabinet in restore
    // snapshots. Never replay one over a newer edit in Cabinet.
    if (available && cabinet && sameCabinet(available, cabinet)) cabinet = available;
    if (available !== cabinet) past.length = future.length = 0;
    available = cabinet;
    const activeCabinet = standalone ? undefined : cabinet;
    if (!state)
      state = new ArtState({
        ...fromController(design),
        ...(activeCabinet ? { cabinet: activeCabinet } : {}),
      });
    // A workspace switch can hand us a freshly normalized copy. Keep the
    // original reference so it doesn't invalidate Studio history or save state.
    const sameDesign =
      design === state.project.design ||
      JSON.stringify(design) === JSON.stringify(state.project.design);
    state.geometry(sameDesign ? state.project.design : design, activeCabinet);
    let failure = '';
    await syncWorkshop().catch(() => {
      failure =
        'Could not read the matching workshop. Check Workshop Ready before using stock estimates.';
    });
    revision ??= await artDraftInfo().catch(() => undefined);
    try {
      await state.migrate();
    } catch (e) {
      failure = errorMessage(e);
    }
    // WebKit can finish the async reads while delivering the previous studio's
    // resize notifications. Switch the toolbar and move focus together next frame.
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    closed = desk.classList.contains('closed');
    if (closed) button('d-inspector').click();
    desk.classList.add('artwork');
    desk.classList.toggle('budget', budget);
    desk.classList.toggle('wiring', name === 'Wiring');
    setSubject(subject, name);
    saveButton.textContent = projectTool() ? 'Save project' : 'Save artwork';
    element('stage').ariaLabel = name + ' workspace';
    element('dock').ariaLabel = name + ' inspector';
    element('quick').scrollLeft = 0;
    if (!projectTool()) show(tab, false);
    refresh();
    if (!projectTool()) canvas.fit();
    if (failure) message(failure, true);
    else report();
    focusTab();
    if (fromWorkshop && budget && cabinet && !failure) cost?.shopping.click();
    if (trace && name === 'Wiring' && !failure) wire?.showInWiring(trace);
  }
  function leave() {
    // Only the active project pane may expose the shared storage actions.
    pane('Project').replaceChildren();
    if (cost) element('cost-pane-project').replaceChildren();
    if (wire) element('wire-pane-project').replaceChildren();
    includePrivate = false;
    canvas.cancel();
    desk.classList.remove('artwork', 'budget', 'wiring');
    setSubject(subject, 'Controller');
    element('stage').ariaLabel = 'Panel workspace';
    element('dock').ariaLabel = 'Design inspector';
    if (closed && !desk.classList.contains('closed')) button('d-inspector').click();
  }
  $('units').addEventListener('change', () => {
    if (active()) refresh();
  });
  window.addEventListener(
    'keydown',
    (e) => {
      if (!active() || document.querySelector('dialog[open]') || e.isComposing) return;
      const key = e.key.toLowerCase();
      if (e.ctrlKey === e.metaKey || !['s', 'y', 'z'].includes(key)) return;
      if (key !== 's' && e.target instanceof HTMLInputElement && e.target.type !== 'checkbox')
        return;
      e.preventDefault();
      e.stopPropagation();
      if (busy || e.repeat) return;
      if (key === 's' && e.target instanceof HTMLInputElement) e.target.blur();
      if (key === 's') save();
      else travel(key === 'z' && !e.shiftKey);
    },
    true,
  );
  const menus: Record<string, Command[]> = {
    File: [
      command('Save artwork', saveButton),
      { label: 'Open artwork project…', run: () => chooseFile('open') },
      quickZip(),
      { label: 'Artwork JSON', run: () => projectJson() },
      { label: 'Prepare print files', run: () => show('Print') },
    ],
    Edit: historyCommands(undo, redo),
    Help: [
      {
        label: 'Artwork guide',
        run: () => window.open('./docs/studio/artwork/', '_blank', 'noopener,noreferrer'),
      },
    ],
  };
  for (const items of Object.values(menus))
    for (const item of items) {
      const enabled = item.enabled;
      item.enabled = () => !busy && (enabled?.() ?? true);
    }
  return {
    get active() {
      return active();
    },
    get assemblyProject() {
      return standalone ? undefined : state?.project;
    },
    get wiring() {
      return standalone ? undefined : state?.project.wiring;
    },
    studio,
    applyProjectSwitch(next: ArtProject) {
      if (!state || standalone) return;
      const updated: ArtProject = {
        ...state.project,
        ...(next.cabinet ? { cabinet: next.cabinet } : {}),
        ...(next.workshop ? { workshop: next.workshop } : {}),
        ...(next.inactiveWorkshops && Object.keys(next.inactiveWorkshops).length
          ? { inactiveWorkshops: next.inactiveWorkshops }
          : {}),
      };
      if (!next.workshop) delete updated.workshop;
      if (!next.inactiveWorkshops || !Object.keys(next.inactiveWorkshops).length)
        delete updated.inactiveWorkshops;
      state.project = updated;
      available = next.cabinet;
      state.faces = artFaces(state.project.design, state.project.cabinet);
    },
    disappearing(before: Cabinet, next: Cabinet) {
      if (!state || standalone || !state.art.layers.length || before === next) return [];
      const decorated = new Set(state.art.layers.flatMap((l) => l.faces));
      const remaining = new Set(artFaces(state.project.design, next).map((f) => f.id));
      const dormantDockFaces = new Set(
        next.mount?.source.kind === 'arcade-builders-dock' && next.mount.source.configurations
          ? next.mount.source.configurations.flatMap((c) =>
              c.slots.map((s) => 'controller-' + s.id),
            )
          : [],
      );
      return artFaces(state.project.design, before)
        .filter((f) => decorated.has(f.id) && !remaining.has(f.id) && !dormantDockFaces.has(f.id))
        .map((f) => f.name);
    },
    open,
    leave,
    get menus() {
      return activeTool()?.menus ?? menus;
    },
  };
}
