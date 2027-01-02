import { node } from './art-layers.mjs';
import type { ArtProject } from './art-model.mjs';
import { $, showDialog, errorMessage, setDialogBusy } from './dom.mjs';
import { componentRevisions } from './build-revisions.mjs';
import { componentReview } from './build-compare.mjs';
import { publicCopy, privateFields, type Privacy } from './build-privacy.mjs';
import { projectSummary } from './build-transfer.mjs';
import { ledger } from './build-ledger.mjs';
import type { BuildRecords } from './build-records.mjs';
import { documentation } from './build-docs.mjs';

interface Actions {
  purchase: string | undefined;
  current: () => ArtProject;
  save: (() => void) | undefined;
  currentSave: boolean;
  previousSave: boolean;
  open: (file?: File, previous?: boolean) => void;
  exportZip: (options: Privacy) => Promise<void>;
  apply: (p: ArtProject) => Promise<void>;
  records: (records: BuildRecords) => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  travel: (direction: 'undo' | 'redo') => void;
}
const pages = {
  backup: 'Backup',
  revisions: 'Revisions',
  parts: 'Parts',
  purchases: 'Purchases',
  service: 'Service',
  documents: 'Documents',
};
type Page = keyof typeof pages;
function button(id: string, label: string, run: () => void) {
  const b = node('button', label);
  b.type = 'button';
  b.id = 'build-' + id;
  b.onclick = run;
  return b;
}

export function buildStudio(actions: Actions) {
  const dialog = node('dialog');
  dialog.id = 'build-studio';
  const title = node('h1', 'Project Studio');
  title.id = 'build-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const bar = node('div', '', 'build-row build-navigation');
  const body = node('div', '', 'dialog-body');
  const outlet = node('div', '', 'build-content');
  const footer = node('div', '', 'build-row build-footer');
  const status = node('span');
  status.id = 'build-status';
  status.setAttribute('role', 'status');
  const say = (text: string, problem = false) => {
    status.textContent = text;
    status.classList.toggle('problem', problem);
  };
  const options = publicCopy();
  const privacy = () => ({ ...options });
  const choices = node('fieldset', '', 'build-fields build-privacy');
  choices.append(node('legend', 'Include private details in this export'));
  const exportScope = node('p', '', 'build-note');
  exportScope.id = 'build-export-scope';
  exportScope.role = 'status';
  const fields = ['notes', 'costs', 'measurements'] as const;
  function exportLabel() {
    if (fields.every((key) => options[key])) return 'Download full backup ZIP';
    return fields.some((key) => options[key]) ? 'Download custom ZIP' : 'Download shareable ZIP';
  }
  function describeScope() {
    const excluded = fields.filter((key) => !options[key]).map((key) => privateFields[key]);
    const download = outlet.querySelector('#build-export');
    if (download) download.textContent = exportLabel();
    exportScope.textContent = excluded.length
      ? 'Shareable copy · Excludes ' + excluded.join(' · ') + '.'
      : 'Full project backup · Includes all three private groups.';
    if (actions.current().workshop || Object.keys(actions.current().inactiveWorkshops ?? {}).length)
      exportScope.textContent += excluded.length
        ? ' Workshop omitted. Select all three groups to keep the private workshop.'
        : ' Includes the matching Workshop Ready record.';
  }
  for (const key of fields) {
    const label = node('label');
    const check = node('input');
    check.type = 'checkbox';
    check.id = 'build-' + key;
    check.onchange = () => {
      options[key] = check.checked;
      describeScope();
    };
    label.append(check, ' ' + privateFields[key]);
    choices.append(label);
  }
  let page: Page = actions.purchase ? 'purchases' : 'backup';
  const omitted = new Set<string>();
  let busy = false;
  async function run(fn: () => Promise<void> | void, message: string) {
    if (busy) return;
    busy = true;
    bar.inert = body.inert = footer.inert = true;
    setDialogBusy(dialog, true);
    say('Working…');
    try {
      await fn();
      render();
      say(message);
    } catch (e) {
      say(errorMessage(e), true);
    } finally {
      bar.inert = body.inert = footer.inert = busy = false;
      setDialogBusy(dialog, false);
    }
  }
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  const undo = button(
    'undo',
    'Undo',
    () => void run(() => actions.travel('undo'), 'Previous build restored.'),
  );
  const redo = button(
    'redo',
    'Redo',
    () => void run(() => actions.travel('redo'), 'Change reapplied.'),
  );
  const tabs = (Object.keys(pages) as Page[]).map((key) => {
    const b = button('tab-' + key, pages[key], () => {
      if (page === key) return;
      Object.assign(options, publicCopy());
      for (const input of choices.querySelectorAll('input')) input.checked = false;
      page = key;
      render();
    });
    bar.append(b);
    return { key, b };
  });
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Project tools');
  footer.append(status, undo, redo);
  body.append(outlet);
  dialog.append(title, bar, body, footer);
  $('workspace').append(dialog);
  dialog.onclose = () => dialog.remove();
  function backup(p: ArtProject, host: HTMLElement) {
    const summary = node('section', '', 'build-summary');
    summary.append(node('h2', 'Portable build'), node('p', projectSummary(p)));
    const file = node('input');
    file.type = 'file';
    file.accept = '.zip,.json';
    file.hidden = true;
    file.id = 'build-file';
    file.onchange = () => {
      const chosen = file.files?.[0];
      if (chosen) {
        dialog.close();
        actions.open(chosen);
      }
    };
    const download = button(
      'export',
      exportLabel(),
      () =>
        void run(
          () => actions.exportZip(privacy()),
          'Build ZIP prepared. Keep a copy before editing on another device.',
        ),
    );
    download.className = 'primary';
    describeScope();
    download.setAttribute('aria-describedby', exportScope.id);
    const files = node('div', '', 'build-row');
    files.append(
      download,
      button('open', 'Preview ZIP or JSON…', () => file.click()),
      file,
    );
    const local = node('div', '', 'build-row');
    const save = button('save', 'Save on device', () => {
      dialog.close();
      actions.save?.();
    });
    const load = button('load', 'Open saved', () => {
      dialog.close();
      actions.open();
    });
    const previous = button('previous', 'Previous revision', () => {
      dialog.close();
      actions.open(undefined, true);
    });
    save.disabled = !actions.save;
    load.disabled = !actions.currentSave;
    previous.disabled = !actions.previousSave;
    local.append(save, load, previous);
    const table = node('dl', '', 'build-index');
    const heading = node('h3', 'Installed revisions');
    void componentRevisions(p)
      .then((rows) => {
        heading.textContent = 'Installed revisions · ' + rows.length;
        for (const r of rows) {
          const hash = node('dd', r.digest.slice(0, 12));
          hash.title = r.digest;
          table.append(node('dt', r.label), hash);
        }
      })
      .catch((e) => {
        if (table.isConnected) say(errorMessage(e), true);
      });
    host.append(
      summary,
      choices,
      exportScope,
      node(
        'p',
        'For a full backup, check all three. Design dimensions, board clearances, cable routes, labels, instructions, original images and their metadata travel with the ZIP. Review them before sharing.',
        'build-note',
      ),
      files,
      node('h3', 'This browser'),
      node(
        'p',
        'Device saves include private fields. The latest two saves stay here. Undo covers up to 12 Project Studio changes until you edit elsewhere or reload.',
        'build-note',
      ),
      local,
      node(
        'p',
        actions.previousSave
          ? 'Previous revision opens the save immediately before your latest save.'
          : actions.currentSave
            ? 'One local save. Save again to keep this version as the previous revision.'
            : 'No local saves yet. Save twice to make a previous revision available.',
        'build-note',
      ),
      heading,
      table,
    );
  }
  function openProcurement(focusRequirementId?: string, trigger?: HTMLElement) {
    void import('./procurement-view.mjs')
      .then(({ openProcurementStudio }) =>
        openProcurementStudio({
          current: actions.current,
          apply: (next) =>
            run(() => {
              if (next.records) actions.records(next.records);
              else return actions.apply(next);
              return undefined;
            }, 'Shopping plan applied. Save on device or download a full backup to keep it.'),
          focusRequirementId,
          trigger,
        }),
      )
      .catch((e: unknown) => say(errorMessage(e), true));
  }
  function render() {
    const p = actions.current();
    const host = node('div', '', 'build-pane');
    outlet.replaceChildren(host);
    for (const { key, b } of tabs) b.setAttribute('aria-pressed', String(key === page));
    undo.disabled = !actions.canUndo();
    redo.disabled = !actions.canRedo();
    say('');
    if (page === 'backup') backup(p, host);
    else if (page === 'revisions')
      componentReview(
        host,
        p,
        (next) =>
          void run(
            () => actions.apply(next),
            'Revision applied. Review affected parts before building.',
          ),
        say,
      );
    else if (page === 'documents') {
      host.append(node('h2', 'Offline workshop documents'), choices);
      documentation(host, p, privacy, say, omitted);
    } else
      ledger(
        host,
        p,
        page,
        (r) => {
          actions.records(r);
          render();
          say('Record updated in this build. Save on device or download a full backup to keep it.');
        },
        actions.purchase,
        openProcurement,
      );
    body.scrollTop = 0;
  }
  render();
  showDialog(dialog);
  const close = dialog.querySelector('.dialog-close');
  if (close) close.id = 'build-close';
  tabs[0]?.b.focus();
  if (actions.purchase === '__procurement__') openProcurement();
}
