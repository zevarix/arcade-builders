import { designFileStem } from '../model.mjs';
import type { Design } from '../model.mjs';
import { showDialog, setDialogBusy, $, el, errorMessage, units, shown } from './dom.mjs';
import { readLibrary, writeLibrary } from './library-storage.mjs';
import { findRevision } from './library-model.mjs';
import type { Library, LibraryChange } from './library-model.mjs';
import { DamagedDraft, workingCopy, bindDraft, releaseDraft } from './library-work.mjs';
import { readDesign, draftSession, legacySlots } from './storage.mjs';

interface Actions {
  getDesign: () => Design;
  open: (next: Design, switched?: boolean) => void;
  download: (content: Blob | BlobPart, type: string, name: string) => void;
}
export async function openLibraryDialog({ getDesign, open, download }: Actions): Promise<void> {
  if (document.querySelector('dialog[open]')) return;
  const source = getDesign(),
    active = draftSession.active;
  await active?.settle();
  let library: Library = await readLibrary();
  if (document.querySelector('dialog[open]') || getDesign() !== source) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'project-library-dialog';
  dialog.setAttribute('aria-labelledby', 'library-title');
  const title = document.createElement('h1');
  title.id = 'library-title';
  title.textContent = 'Local project library';
  const note = document.createElement('p');
  note.className = 'group-hint';
  note.textContent =
    (active
      ? 'Editing the project draft for ' + active.name + '. '
      : 'Editing the regular controller draft. ') +
    'Work on project resumes its autosave or starts from the selected revision. Named revisions stay unchanged. Switching drafts clears Undo. Use ZIP for a backup with artwork.';
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  function field<K extends 'input' | 'select'>(label: string, id: string, type: K) {
    const wrap = document.createElement('label'),
      input = document.createElement(type);
    input.id = id;
    input.style.cssText = 'width:100%;min-width:0';
    wrap.append(label, input);
    fields.append(wrap);
    return input;
  }
  const project = field('Project', 'library-project', 'select');
  const revision = field('Saved revision', 'library-revision', 'select');
  const projectName = field('New project / copy name', 'library-project-name', 'input');
  const revisionName = field('New revision name', 'library-revision-name', 'input');
  projectName.maxLength = revisionName.maxLength = 80;
  projectName.value = source.title ?? 'New project';
  revisionName.value = 'Baseline';
  const detail = document.createElement('p');
  detail.className = 'group-hint';
  detail.id = 'library-detail';
  const preview = document.createElement('div');
  preview.className = 'layout-preview';
  const drawing = el('svg', {
    role: 'img',
    'aria-label': 'Saved revision geometry thumbnail (artwork not shown)',
  });
  preview.append(drawing);
  const status = document.createElement('p');
  status.id = 'library-status';
  status.setAttribute('role', 'status');
  status.className = 'layout-feedback';
  const assets = document.createElement('p');
  assets.className = 'group-hint';
  assets.id = 'library-assets';
  const count = document.createElement('p');
  count.className = 'group-hint';
  const createActions = document.createElement('div'),
    revisionActions = document.createElement('div'),
    deleteActions = document.createElement('div'),
    closing = document.createElement('div');
  for (const group of [createActions, revisionActions, deleteActions, closing])
    group.className = 'actions layout-dialog-actions';
  const button = (parent: HTMLElement, id: string, label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.id = id;
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', fn);
    parent.append(b);
    return b;
  };
  let busy = false,
    stale = false,
    previewToken = 0;
  const currentProject = () => library.projects.find((p) => p.id === project.value);
  const currentRevision = () => findRevision(library, revision.value);
  const revisions = () =>
    project.value === 'recovery' ? library.recovery : (currentProject()?.revisions ?? []);
  function setStatus(value: string, problem = false): void {
    status.textContent = value;
    status.classList.toggle('problem', problem);
  }
  function renderProjects(selectedProject?: string, selectedRevision?: string): void {
    project.replaceChildren(...library.projects.map((p) => new Option(p.name, p.id)));
    if (library.recovery.length)
      project.add(
        new Option('Recovered working drafts (' + library.recovery.length + ')', 'recovery'),
      );
    if (!project.options.length) project.add(new Option('No saved projects', ''));
    if (selectedProject && Array.from(project.options).some((o) => o.value === selectedProject))
      project.value = selectedProject;
    renderRevisions(selectedRevision);
  }
  function renderRevisions(selected?: string): void {
    revision.replaceChildren(...[...revisions()].reverse().map((r) => new Option(r.name, r.id)));
    if (!revision.options.length) revision.add(new Option('No saved revisions', ''));
    if (selected && Array.from(revision.options).some((o) => o.value === selected))
      revision.value = selected;
    renderPreview();
  }
  function renderPreview(): void {
    const token = ++previewToken,
      r = currentRevision();
    drawing.replaceChildren();
    assets.textContent = '';
    if (r) {
      const d = r.design,
        p = d.panel;
      drawing.setAttribute('viewBox', '0 0 ' + p.width + ' ' + p.depth);
      drawing.append(
        el('rect', {
          width: p.width,
          height: p.depth,
          rx: p.radius,
          fill: p.color,
          stroke: p.trim,
          'stroke-width': 0.05,
        }),
      );
      for (const b of d.parts)
        drawing.append(
          el('circle', {
            cx: b.x,
            cy: b.y,
            r: b.diameter / 2,
            fill: b.color,
            stroke: b.rim,
            'stroke-width': 0.04,
          }),
        );
      detail.textContent =
        shown(p.width) +
        ' × ' +
        shown(p.depth) +
        ' ' +
        units() +
        ' · ' +
        d.parts.length +
        ' controls · v' +
        d.version +
        ' · ' +
        new Date(r.created).toLocaleString() +
        ' · geometry thumbnail only';
      if (d.panelImage) {
        assets.textContent = 'Checking referenced local artwork…';
        const ref = d.panelImage;
        void import('./image-assets.mjs')
          .then(({ readImage }) => readImage(ref))
          .then((asset) => {
            if (token === previewToken)
              assets.textContent = asset
                ? 'Referenced local artwork verified. Export ZIP for a portable copy.'
                : 'Local artwork missing; reference preserved. Relink after opening.';
          })
          .catch(() => {
            if (token === previewToken)
              assets.textContent = 'Local artwork unavailable or invalid; reference preserved.';
          });
      }
    } else detail.textContent = 'Save the current draft to start your library.';
    preview.hidden = !r;
    count.textContent =
      library.projects.length +
      ' / 24 projects · ' +
      revisions().length +
      ' saved revisions · ' +
      library.recovery.length +
      ' / 12 recovery snapshots. No automatic pruning.';
    controls();
  }
  function controls(): void {
    const hasRevision = !!currentRevision(),
      hasProject = !!currentProject();
    setDialogBusy(dialog, busy);
    for (const input of [project, revision, projectName, revisionName, close, refresh])
      input.disabled = busy;
    create.disabled = busy || stale;
    for (const action of [append, work, deleteRevision, deleteProject]) action.hidden = !hasProject;
    // Recovery snapshots have no parent project but can still be opened or exported.
    for (const action of [duplicate, load, json, zip]) action.hidden = !hasRevision;
    append.disabled = busy || stale || !hasProject;
    duplicate.disabled = busy || stale || !hasRevision;
    load.disabled = busy || stale || !hasRevision || !!active;
    work.disabled = busy || stale || !hasProject || !hasRevision;
    leave.disabled = busy;
    recoverSlot.disabled = busy || stale || !slots.length;
    slot.disabled = busy;
    json.disabled = zip.disabled = busy || !hasRevision;
    deleteRevision.disabled =
      busy || stale || !hasRevision || (hasProject && revisions().length <= 1);
    deleteProject.disabled = busy || stale || !hasProject || active?.id === project.value;
  }
  async function task(fn: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    controls();
    try {
      await fn();
    } catch (error) {
      const message = errorMessage(error);
      if (message.includes('another tab')) stale = true;
      setStatus(message, true);
    } finally {
      busy = false;
      controls();
    }
  }
  function change(cmd: LibraryChange, message: string, selectNew = false): void {
    if (stale || busy) return;
    const p = project.value,
      r = revision.value;
    void task(async () => {
      library = await writeLibrary(library.generation, cmd);
      if (selectNew) renderProjects(library.projects.at(-1)?.id);
      else renderProjects(p, cmd.kind === 'append' ? undefined : r);
      setStatus(message);
    });
  }
  const create = button(createActions, 'library-create', 'Save as new project', () =>
    change(
      {
        kind: 'create',
        name: projectName.value,
        revision: revisionName.value,
        design: getDesign(),
      },
      'Project saved.',
      true,
    ),
  );
  const append = button(createActions, 'library-save-revision', 'Save draft as revision', () =>
    change(
      {
        kind: 'append',
        projectId: project.value,
        revision: revisionName.value,
        design: getDesign(),
      },
      'Revision saved.',
    ),
  );
  const duplicate = button(revisionActions, 'library-duplicate', 'Duplicate to new project', () =>
    change(
      { kind: 'duplicate', revisionId: revision.value, name: projectName.value },
      'Revision duplicated.',
      true,
    ),
  );
  function checkDraft(): void {
    const persisted = readDesign();
    if (
      getDesign() !== source ||
      persisted.message.includes('unavailable') ||
      JSON.stringify(persisted.design) !== JSON.stringify(source)
    )
      throw Error(
        'Working draft changed or is not saved. Keep a backup, close the library and reload/reconcile the draft before opening.',
      );
  }
  const load = button(revisionActions, 'library-open', 'Open revision', () => {
    const r = currentRevision();
    if (!r || stale) return;
    void task(async () => {
      checkDraft();
      library = await writeLibrary(library.generation, {
        kind: 'recover',
        revisionId: r.id,
        draft: source,
      });
      checkDraft();
      open(r.design);
      dialog.close();
    });
  });
  load.className = 'primary';
  const json = button(revisionActions, 'library-json', 'Download JSON', () => {
    const r = currentRevision();
    if (!r || busy) return;
    if (
      r.design.panelImage &&
      !confirm(
        'Reference-only JSON does not include image bytes. Use ZIP for a complete revision backup.',
      )
    )
      return;
    download(
      JSON.stringify(r.design, null, 2) + '\n',
      'application/json',
      designFileStem(r.design) + '.json',
    );
    setStatus('Revision JSON downloaded.');
  });
  const zip = button(revisionActions, 'library-zip', 'Download ZIP', () => {
    const r = currentRevision();
    if (!r) return;
    void task(async () => {
      setStatus('Preparing complete revision backup...');
      const { prepareExport } = await import('./export-workflow.mjs');
      const result = await prepareExport(r.design, 'layout', units(), 'archive');
      download(result.content, result.type, result.name);
      setStatus('Revision ZIP downloaded.');
    });
  });
  const deleteRevision = button(deleteActions, 'library-delete-revision', 'Delete revision', () => {
    const r = currentRevision();
    if (
      r &&
      !busy &&
      !stale &&
      confirm(
        'Delete saved revision "' +
          r.name +
          '"? This is not undoable. Artwork assets and working draft are retained.',
      )
    )
      change({ kind: 'deleteRevision', revisionId: r.id }, 'Revision deleted.');
  });
  async function inspectCopy(id: string, name: string) {
    try {
      return await workingCopy(id);
    } catch (error) {
      if (!(error instanceof DamagedDraft)) throw error;
      if (
        !confirm(
          'The autosave for ' +
            name +
            ' cannot be read. Permanently discard only the damaged autosave? Named revisions stay intact. Cancel to leave all data untouched.',
        )
      )
        throw error;
      return workingCopy(id, undefined, error);
    }
  }
  const work = button(revisionActions, 'library-work', 'Work on project', () => {
    const p = currentProject(),
      r = currentRevision();
    if (!p || !r || busy || stale) return;
    void task(async () => {
      const saved = await inspectCopy(p.id, p.name);
      if (active?.id === p.id && saved && active.isCurrent(saved.id) && active.matches(source)) {
        dialog.close();
        return;
      }
      if (!active) {
        const persisted = readDesign();
        if (
          (persisted.problem || JSON.stringify(persisted.design) !== JSON.stringify(source)) &&
          !confirm(
            'The regular draft is unavailable or different from this canvas. Leave the canvas without saving it? Stored slots stay intact. Cancel to keep a ZIP or save a separate project.',
          )
        )
          return;
      }
      if (
        active &&
        !active.matches(source) &&
        !confirm(
          'This project has unsaved edits. Discard them and switch drafts? Cancel to download a ZIP or save a new project.',
        )
      )
        return;
      if (
        !confirm(
          (saved
            ? 'Resume the last autosave for ' + p.name + '?'
            : 'Start a project draft for ' + p.name + ' from ' + r.name + '?') +
            ' The regular draft and named revisions stay unchanged. This starts a new Undo history.',
        )
      )
        return;
      const target = saved ?? (await workingCopy(p.id, { expected: r.id, design: r.design }));
      if (!target || source !== getDesign()) throw Error('Draft changed. Reopen Projects.');
      bindDraft(p.id, p.name, target);
      open(target.design, true);
      dialog.close();
    });
  });
  const leave = button(revisionActions, 'library-leave', 'Return to regular draft', () => {
    if (!active || busy) return;
    const regular = readDesign();
    if (
      regular.problem &&
      !confirm(
        'The regular draft cannot be read. Return to a starter controller? The saved slots stay intact until you edit.',
      )
    )
      return;
    if (
      !confirm(
        (active.matches(source)
          ? 'Return to the regular draft?'
          : 'Discard unsaved project edits and return to the regular draft? Cancel to keep a ZIP or save a new project.') +
          ' This starts a new Undo history.',
      )
    )
      return;
    releaseDraft();
    open(regular.design, true);
    dialog.close();
  });
  leave.hidden = !active;
  load.hidden = !!active;
  const legacy = document.createElement('details'),
    summary = document.createElement('summary');
  summary.textContent = 'Recover saved controller slots';
  const slots = legacySlots(),
    slot = document.createElement('select');
  slot.id = 'library-slot';
  slot.setAttribute('aria-label', 'Saved controller slot');
  for (const s of slots)
    slot.add(
      new Option(
        'v' +
          s.version +
          ' · ' +
          (s.design.title ?? 'Untitled') +
          ' · ' +
          s.design.parts.length +
          ' controls',
        String(s.version),
      ),
    );
  const hint = document.createElement('p');
  hint.className = 'group-hint';
  hint.textContent = slots.length
    ? 'Copy a readable versioned slot into a new project. This leaves the original and the current draft untouched.'
    : 'No readable versioned slots found.';
  legacy.append(summary, hint, slot);
  const recoverSlot = button(legacy, 'library-recover-slot', 'Copy slot to Projects', () => {
    const s = slots[slot.selectedIndex];
    if (!s || busy || stale) return;
    const label = 'Recovered v' + s.version;
    if (!confirm('Save a separate copy of ' + label + '? Image bytes stay in this browser.'))
      return;
    change(
      {
        kind: 'create',
        name: (label + ' · ' + (s.design.title ?? 'Untitled')).slice(0, 80),
        revision: 'Saved slot',
        design: s.design,
      },
      'Saved slot copied. Download ZIP for a portable backup.',
      true,
    );
  });
  const deleteProject = button(deleteActions, 'library-delete-project', 'Delete project', () => {
    const p = currentProject();
    if (!p || busy || stale || active?.id === p.id) return;
    void task(async () => {
      const live = await inspectCopy(p.id, p.name);
      if (
        !confirm(
          'Delete project "' +
            p.name +
            '" and all ' +
            p.revisions.length +
            ' saved revisions' +
            (live ? ' including its project autosave' : '') +
            '? This is not undoable. Artwork assets and the regular draft are retained.',
        )
      )
        return;
      library = await writeLibrary(library.generation, {
        kind: 'deleteProject',
        projectId: p.id,
        ...(live ? { draftId: live.id } : {}),
      });
      renderProjects();
      setStatus('Project deleted.');
    });
  });
  const refresh = button(
    closing,
    'library-refresh',
    'Refresh',
    () =>
      void task(async () => {
        const p = project.value,
          r = revision.value;
        library = await readLibrary();
        stale = false;
        renderProjects(p, r);
        setStatus('Library refreshed.');
      }),
  );
  const close = button(closing, 'library-close', 'Close', () => dialog.close());
  project.addEventListener('change', () => renderRevisions());
  revision.addEventListener('change', renderPreview);
  dialog.addEventListener('cancel', (e) => {
    if (busy) e.preventDefault();
  });
  dialog.addEventListener(
    'close',
    () => {
      previewToken++;
      dialog.remove();
      $('project-library').focus();
    },
    { once: true },
  );
  dialog.append(
    title,
    note,
    fields,
    createActions,
    count,
    preview,
    detail,
    assets,
    revisionActions,
    deleteActions,
    legacy,
    status,
    closing,
  );
  $('workspace').append(dialog);
  renderProjects(active?.id);
  showDialog(dialog);
}
