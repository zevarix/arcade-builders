import type { ControllerGroup } from './controller-project.mjs';
import { errorMessage } from './dom.mjs';
import { download } from './downloads.mjs';
import { button, node } from './legend-elements.mjs';
import {
  blankHost,
  hostBoundary,
  hostHtml,
  hostLimit,
  hostPlan,
  identified,
  outcomes,
  readHost,
  type HostPlan,
} from './controller-host-model.mjs';

export function hostChecklist(selection: () => ControllerGroup[]) {
  const box = node('details', 'cl-guide');
  box.id = 'cl-batocera';
  const summary = node('summary', '', 'Batocera commissioning');
  box.append(summary);
  let dirty = false;
  let generation = 0;
  let loaded = false;
  function replace() {
    return (
      !dirty ||
      confirm('Discard unsaved Batocera observations? Save or download them first to keep a copy.')
    );
  }
  function render() {
    const version = ++generation;
    loaded = box.open;
    dirty = false;
    box.replaceChildren(summary);
    if (!loaded) return;
    const body = node('div', 'cl-host');
    box.append(body);
    void hostPlan(selection())
      .then((plan) => {
        if (version === generation) edit(plan, body);
      })
      .catch((e: unknown) => {
        body.textContent = errorMessage(e);
      });
  }
  box.ontoggle = () => {
    if (box.open && !loaded) render();
  };

  function edit(plan: HostPlan, body: HTMLElement) {
    const slot = 'arcade-builders:batocera:1:' + plan.revision;
    const stem = 'batocera-' + plan.revision.slice(0, 12);
    const status = node('p');
    status.role = 'status';
    const context = node('div', 'cs-tools');
    function field(title: string) {
      const label = node('label', '', title);
      const input = node('input');
      input.type = 'text';
      input.autocomplete = 'off';
      input.maxLength = 120;
      label.append(input);
      context.append(label);
      return input;
    }
    const host = field('Batocera host, version and game');
    const devices = plan.players.map((p) => field(p.name + ' · device and port'));
    const expected = node('details');
    expected.append(node('summary', '', 'Planned inputs'));
    for (const p of plan.players) {
      const list = node('ul');
      for (const signal of p.signals) list.append(node('li', '', signal));
      expected.append(node('strong', '', p.name), list);
    }
    const totals = node('strong');
    totals.role = 'status';
    const form = node('div', 'cl-host-tests');
    const choices = plan.checks.map((title) => {
      const label = node('label', '', title);
      const select = node('select');
      for (const value of outcomes) select.append(new Option(value, value));
      label.append(select);
      form.append(label);
      return select;
    });
    const comments = node('div', 'cs-tools');
    const label = node('label', '', 'Date, observations, corrections and retest details');
    const notes = node('textarea');
    notes.maxLength = 600;
    notes.rows = 3;
    notes.autocomplete = 'off';
    label.append(notes);
    comments.append(label);
    const restore = node('div', 'cl-actions');
    const actions = node('div', 'cl-actions');
    const file = node('input');
    file.type = 'file';
    file.hidden = true;
    file.accept = '.json,application/json';
    body.append(
      node('p', '', hostBoundary),
      restore,
      node(
        'p',
        '',
        'Label each stick and USB port in panel order. Editing the host or a device resets results. Review your notes after a change.',
      ),
      context,
      expected,
      totals,
      form,
      comments,
      node(
        'p',
        '',
        'Private to this browser unless exported. Save before leaving Live tester. Restore with the same panels, order, wiring and USB route. Files can include identifying details.',
      ),
      actions,
      file,
      status,
    );
    const labels = () => devices.map((d) => d.value);
    function update() {
      const ready = identified(host.value, labels());
      for (const select of choices) select.disabled = !ready;
      totals.textContent = ready
        ? 'Reported · ' +
          outcomes
            .map((o) => choices.filter((s) => s.value === o).length + ' ' + o.toLowerCase())
            .join(' · ')
        : 'Enter a host and a distinct label for each player to record results.';
    }
    let changes = 0;
    body.oninput = (event) => {
      if (event.target === file) return;
      changes++;
      dirty = true;
      if (event.target instanceof HTMLInputElement)
        for (const select of choices) select.selectedIndex = 0;
      if (status.textContent !== 'Unsaved observations.') {
        actions.after(status);
        status.textContent = 'Unsaved observations.';
      }
      update();
    };
    function apply(text: string) {
      const data = readHost(text, plan);
      if (!replace()) return;
      host.value = data.host;
      devices.forEach((d, i) => {
        d.value = data.devices[i] ?? '';
      });
      choices.forEach((select, i) => {
        select.value = data.results[plan.checks[i] ?? ''] ?? 'Untested';
      });
      notes.value = data.notes;
      dirty = false;
      changes++;
      update();
      status.textContent =
        'Loaded manual observations. Confirm the device labels and actual setup before relying on them.';
    }
    function run(task: 'save' | 'restore' | 'forget' | 'json' | 'html' | File) {
      const version = changes;
      const loading = typeof task !== 'string' || task === 'restore';
      (loading ? restore : actions).after(status);
      status.textContent = '';
      void (async () => {
        if (typeof task !== 'string') {
          if (task.size > hostLimit) throw Error('Choose a Batocera JSON file up to 16 KiB.');
          const text = new TextDecoder('utf-8', { fatal: true }).decode(await task.arrayBuffer());
          if (!body.isConnected) return;
          if (version !== changes) throw Error('Inputs changed. Reopen the file to replace them.');
          apply(text);
          return;
        }
        if (task === 'restore' || task === 'forget') {
          const saved = localStorage.getItem(slot);
          if (saved === null)
            throw Error('No saved check for this panel order and wiring revision.');
          if (task === 'restore') apply(saved);
          else if (confirm('Delete the saved Batocera record for this setup?')) {
            localStorage.removeItem(slot);
            status.textContent = 'Saved record deleted. The open form is unchanged.';
          }
          return;
        }
        const data = blankHost(plan);
        data.host = host.value;
        data.devices = labels();
        data.notes = notes.value;
        plan.checks.forEach((c, i) => {
          data.results[c] = outcomes[choices[i]?.selectedIndex ?? 0] ?? 'Untested';
        });
        const json = JSON.stringify(data, null, 2);
        readHost(json, plan);
        if (task === 'save') {
          if (
            localStorage.getItem(slot) !== null &&
            !confirm('Replace the saved Batocera record for this setup?')
          )
            return;
          localStorage.setItem(slot, json);
          dirty = false;
          status.textContent = 'Saved on this device. Save the project separately.';
        } else {
          if (task === 'json') download(json, 'application/json', stem + '.json');
          else download(hostHtml(plan, data), 'text/html', stem + '.html');
          status.textContent = 'Private download requested. Device storage unchanged.';
        }
      })().catch((e: unknown) => {
        status.textContent =
          e instanceof DOMException
            ? 'Storage unavailable. Use a JSON file instead.'
            : e instanceof TypeError
              ? 'Choose a UTF-8 Batocera JSON file.'
              : errorMessage(e);
      });
    }
    file.onchange = () => {
      const picked = file.files?.[0];
      file.value = '';
      if (picked) run(picked);
    };
    restore.append(
      button('Restore check', () => run('restore')),
      button('Open JSON', () => file.click()),
    );
    actions.append(
      button('Save on device', () => run('save')),
      button('Forget check', () => run('forget')),
      button('Download JSON', () => run('json')),
      button('Printable HTML', () => run('html')),
    );
    update();
  }
  return { box, replace, render };
}
