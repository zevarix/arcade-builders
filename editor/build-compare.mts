import type { ArtProject } from './art-model.mjs';
import { previewRevision } from './build-impact.mjs';
import { componentRevisions, revisionTargets, type RevisionInput } from './build-revisions.mjs';
import { CABINET_FILE_LIMIT, cabinetCodec } from './cabinet-model.mjs';
import { dockStore } from './dock-model.mjs';
import { errorMessage } from './dom.mjs';
import { MAX_FILE } from './enclosure-model.mjs';
import { measuredDraftStore } from './enclosure-measurement-storage.mjs';
import {
  createDraftStore,
  enclosureDraftStore,
  indexedDraftBackend,
} from './enclosure-storage.mjs';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', id = '') {
  const el = document.createElement(tag);
  if (id) el.id = 'build-' + id;
  el.textContent = text;
  if (el instanceof HTMLButtonElement) el.type = 'button';
  return el;
}
async function savedSource(kind: RevisionInput) {
  const source =
    kind === 'cabinet'
      ? (await createDraftStore(indexedDraftBackend('cabinet-v1'), cabinetCodec).read()).active
      : kind === 'dock'
        ? (await dockStore.read()).active
        : ((await measuredDraftStore.read()).active ?? (await enclosureDraftStore.read()).active);
  if (!source) throw Error('No saved ' + kind + ' found on this device. Choose its JSON file.');
  return JSON.stringify(source);
}

export function componentReview(
  host: HTMLElement,
  p: ArtProject,
  apply: (p: ArtProject) => void,
  say: (message: string, problem?: boolean) => void,
): void {
  const view = node('div');
  host.append(view);
  const targets = revisionTargets(p);
  const target = node('select', '', 'revision-target');
  for (const t of targets) target.add(new Option(t.label, t.id));
  target.value =
    targets.find((t) => t.id !== 'controller' && t.input === 'controller')?.id ??
    (p.cabinet ? 'cabinet' : 'controller');
  const title = node('label', 'Component to update');
  title.append(target);
  const summary = node('p', 'Reading installed revision…', 'revision-summary');
  const action = node('button', 'Compare current controller', 'use-controller');
  const saved = node('button', 'Compare local save', 'use-saved');
  const choices = node('div');
  choices.className = 'build-row';
  choices.append(action, saved);
  const file = node('input', '', 'revision-file');
  file.type = 'file';
  file.accept = '.json,application/json';
  const prompt = node('span');
  const field = node('label');
  field.append(prompt, file);
  const result = node('div', '', 'compare-result');
  result.setAttribute('aria-live', 'polite');
  const details = node('details');
  const list = node('ul');
  list.className = 'build-list';
  details.append(node('summary', 'All component revisions'), list);
  view.append(
    node('h3', 'Review a revision'),
    node(
      'p',
      'Compare before replacing a component. An installed panel may intentionally differ from the current controller. Local source files stay unchanged.',
    ),
    title,
    summary,
    choices,
    field,
    result,
    details,
  );
  let token = 0;
  const revisions = componentRevisions(p);
  function live(ticket: number) {
    return ticket === token && view.isConnected;
  }
  const report = (e: unknown) => say(errorMessage(e), true);
  const selection = () => {
    const selected = targets.find((t) => t.id === target.value);
    if (!selected) throw Error('Select a component.');
    return selected;
  };
  function refresh() {
    ++token;
    result.replaceChildren();
    file.value = '';
    const t = selection();
    prompt.textContent = 'Compare ' + t.input + ' JSON';
    action.hidden = t.input !== 'controller' || t.id === 'controller';
    saved.hidden = t.input === 'controller';
    saved.textContent = 'Compare saved ' + t.input;
    summary.textContent = 'Reading installed revision…';
    void revisions
      .then((rows) => {
        if (!view.isConnected || t.id !== target.value) return;
        const installed = rows.find((r) => r.id === t.id);
        const current = rows.find((r) => r.id === 'controller');
        if (!installed || !current) return;
        summary.textContent =
          'Installed · ' +
          installed.digest.slice(0, 12) +
          (action.hidden
            ? ''
            : current.digest === installed.digest
              ? ' · Matches current controller'
              : ' · Differs from current controller');
        list.replaceChildren(
          ...rows.map((r) => {
            const item = node('li', r.label + ' · ');
            const hash = node('code', r.digest);
            hash.style.overflowWrap = 'anywhere';
            item.append(hash);
            return item;
          }),
        );
      })
      .catch(report);
  }

  async function preview(load: () => Promise<string>) {
    const ticket = ++token,
      id = target.value;
    result.replaceChildren(node('p', 'Comparing revisions…'));
    try {
      const comparison = await previewRevision(p, id, await load());
      if (!live(ticket)) return;
      const { changed, installed, replacement, notes } = comparison;
      if (!changed) {
        result.replaceChildren(node('p', 'This revision is already installed.'));
        return;
      }
      const change = node(
        'p',
        installed.label +
          ' · ' +
          installed.digest.slice(0, 12) +
          ' → ' +
          replacement.digest.slice(0, 12),
      );
      const impacts = node('ul');
      impacts.append(...notes.map((message) => node('li', message)));
      const confirm = node('button', 'Apply revision', 'apply-revision');
      confirm.className = 'primary';
      confirm.onclick = () => {
        if (!live(ticket) || confirm.disabled) return;
        confirm.disabled = true;
        void comparison
          .apply(p)
          .then((next) => {
            if (live(ticket)) apply(next);
          })
          .catch((e) => {
            if (live(ticket)) {
              report(e);
              refresh();
            }
          });
      };
      const cancel = node('button', 'Cancel comparison', 'cancel-revision');
      cancel.onclick = () => {
        refresh();
        target.focus();
      };
      const buttons = node('div');
      buttons.className = 'build-row';
      buttons.append(confirm, cancel);
      result.replaceChildren(
        node('h4', 'Proposed revision'),
        change,
        impacts,
        node('p', 'Apply updates the open build. Use Undo to restore the previous revision.'),
        buttons,
      );
    } catch (e) {
      if (live(ticket)) {
        result.replaceChildren(node('p', 'Comparison stopped. No change was applied.'));
        report(e);
      }
    }
  }
  target.onchange = refresh;
  action.onclick = () => void preview(() => Promise.resolve(JSON.stringify(p.design)));
  saved.onclick = () => void preview(() => savedSource(selection().input));
  file.onchange = () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) {
      refresh();
      return;
    }
    void preview(async () => {
      if (selected.size > (selection().input === 'cabinet' ? CABINET_FILE_LIMIT : MAX_FILE))
        throw Error('This file exceeds the component size limit.');
      const raw = await selected.arrayBuffer();
      return new TextDecoder('utf-8', { fatal: true }).decode(raw);
    });
  };
  refresh();
}
