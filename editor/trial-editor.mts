import { $, showDialog, errorMessage, setDialogBusy } from './dom.mjs';
import {
  readPhoto,
  photoFile,
  trialArchive,
  loadTrialFile,
  type TrialPhotos,
} from './trial-evidence.mjs';
import {
  newTrial,
  readTrial,
  trialPage,
  trialReview,
  type Trial,
  trialContext,
  trialFields,
  items,
  observations,
  results,
  trialNames,
  type TrialPlan,
} from './trial-model.mjs';

export function recordTrial(
  plan: TrialPlan,
  trigger: HTMLButtonElement,
  download: (content: string | Blob, type: string, name: string) => void,
) {
  if (
    document.getElementById('trial-editor') ||
    !trigger.isConnected ||
    trigger.closest('dialog')?.open === false
  )
    return;
  const dialog = document.createElement('dialog'),
    heading = document.createElement('h1'),
    body = document.createElement('div'),
    note = document.createElement('p'),
    fields = document.createElement('div'),
    status = document.createElement('p'),
    actions = document.createElement('div');
  dialog.id = 'trial-editor';
  heading.id = 'trial-heading';
  heading.textContent = 'Private trial record';
  dialog.setAttribute('aria-labelledby', heading.id);
  body.className = 'dialog-body';
  note.textContent =
    plan.kind +
    ' · ' +
    plan.unit +
    ' · SHA-256 ' +
    plan.digest +
    ' · Keep this record with the matching plan. Download JSON to resume. Nothing here is autosaved or uploaded. Approval acknowledges all recorded results, including failures and exclusions.';
  note.style.overflowWrap = 'anywhere';
  const file = document.createElement('input'),
    previous = document.createElement('input'),
    clear = document.createElement('button'),
    review = document.createElement('details'),
    summary = document.createElement('summary'),
    jumps = document.createElement('ol'),
    about = document.createElement('p');
  file.id = 'trial-file';
  previous.id = 'trial-previous';
  clear.id = 'trial-clear';
  clear.type = 'button';
  clear.textContent = 'Remove comparison';
  review.id = 'trial-review';
  summary.textContent = 'Review checks';
  summary.style.cursor = 'pointer';
  const context = document.createElement('p');
  review.append(summary, context, jumps);
  about.textContent =
    'Compare checks on the same plan. Choose a ZIP to compare attached photos too. The earlier record is read-only and stays out of downloads.';
  about.className = 'group-hint';
  const names = trialNames(plan);
  const first = items(plan.positions, plan.kind).length;
  const filters = document.createElement('div');
  filters.className = 'fields layout-spacing';
  const term = document.createElement('input');
  term.id = 'trial-search';
  term.type = 'search';
  term.placeholder = 'Part, station or inspection';
  const find = document.createElement('label');
  find.textContent = 'Find a check';
  find.append(term);
  const openLabel = document.createElement('label'),
    openOnly = document.createElement('input');
  openOnly.type = 'checkbox';
  openOnly.id = 'trial-open-only';
  openLabel.className = 'check';
  openLabel.append(openOnly, ' Needs review');
  const countLabel = document.createElement('p');
  countLabel.id = 'trial-count';
  countLabel.setAttribute('aria-live', 'polite');
  filters.append(find, openLabel);
  const groups: HTMLFieldSetElement[] = [];
  const privacy = document.createElement('p');
  privacy.className = 'group-hint';
  privacy.textContent =
    'One photo per check. Up to 24 photos, 12 MiB each and 48 MiB total. Save a private ZIP to keep the originals and their metadata. JSON and Print record keep references only. No uploads.';
  let photos: TrialPhotos = new Map();
  let earlierPhotos: Map<number, string> | undefined;
  function reportForTrial() {
    return trialReview(
      trial.checks,
      earlier?.checks,
      (i) => !!earlierPhotos && earlierPhotos.get(i) !== photos.get(i)?.digest,
    );
  }
  fields.addEventListener('focusout', () => setTimeout(filter, 0));
  fields.addEventListener('focusin', filter);
  function filter() {
    const q = term.value.trim().toLowerCase();
    const show = reportForTrial();
    let count = 0;
    for (const [i, group] of groups.entries()) {
      const hint = plan.steps?.[i - first]?.detail ?? '';
      group.hidden =
        (openOnly.checked && !show.rows[i]?.review && !group.contains(document.activeElement)) ||
        !(String(i + 1) + ' ' + names[i] + ' ' + hint).toLowerCase().includes(q);
      if (!group.hidden) count++;
    }
    countLabel.textContent =
      count + ' of ' + groups.length + ' checks · ' + photos.size + ' photos';
  }
  term.addEventListener('input', filter);
  openOnly.addEventListener('change', filter);
  let earlier: Trial | undefined;
  function updateReview() {
    filter();
    const report = reportForTrial();
    context.hidden = !earlier;
    context.textContent = earlier ? trialContext(trial.details, earlier.details) : '';
    const count = 'Review checks · ' + report.summary;
    if (summary.textContent !== count) summary.textContent = count;
    clear.hidden = !earlier;
    jumps.replaceChildren();
    for (const [i, row] of report.rows.entries()) {
      if (!row.review) continue;
      const item = document.createElement('li'),
        button = document.createElement('button');
      button.type = 'button';
      button.textContent = names[i] ?? 'Inspection';
      button.style.whiteSpace = 'normal';
      button.style.textAlign = 'left';
      button.addEventListener('click', () => {
        term.value = '';
        openOnly.checked = false;
        filter();
        document.getElementById('trial-' + i + '-result')?.focus();
      });
      item.append(button, document.createElement('br'), row.text);
      jumps.append(item);
    }
    if (!jumps.childElementCount) {
      const item = document.createElement('li');
      item.textContent = 'No open checks or changes to review.';
      jumps.append(item);
    }
  }
  status.setAttribute('role', 'status');
  status.className = 'layout-feedback';
  actions.className = 'actions';
  const footer = document.createElement('div');
  footer.className = 'enclosure-footer';
  let trial = newTrial(plan),
    dirty = false,
    reading = false;
  const base = 'trial-' + plan.digest.slice(0, 12) + '-' + plan.unit;
  function pending(value: boolean) {
    reading = value;
    body.inert = footer.inert = value;
    setDialogBusy(dialog, value);
    dialog.ariaBusy = String(value);
  }
  function invalidate() {
    dirty = true;
    if (trial.details.approval) {
      trial.details.approval = '';
      const field = document.getElementById('trial-approval');
      if (field instanceof HTMLInputElement) field.value = '';
      status.textContent = 'Record changed. Enter approval again after review.';
    }
  }
  function attachment(group: HTMLFieldSetElement, i: number) {
    const row = trial.checks[i];
    if (!row) return;
    const label = document.createElement('label'),
      input = document.createElement('input');
    label.textContent = 'Photo for check ' + (i + 1);
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp';
    input.id = 'trial-photo-' + i;
    input.style.display = 'block';
    input.style.maxWidth = '100%';
    label.append(input);
    const info = document.createElement('div');
    group.append(label, info);
    const update = () => {
      info.replaceChildren();
      const p = photos.get(i);
      if (!p) return;
      const name = photoFile(i, p);
      const view = document.createElement('button');
      view.type = 'button';
      view.textContent = 'View photo';
      view.onclick = () => {
        const preview = document.createElement('dialog');
        const title = document.createElement('h1');
        title.textContent = 'Photo · ' + (i + 1);
        const img = document.createElement('img');
        img.alt = 'Photo for ' + names[i];
        const url = URL.createObjectURL(new Blob([p.bytes], { type: p.type }));
        img.src = url;
        img.style.cssText = 'display:block;width:100%;height:auto';
        preview.append(title, img);
        $('workspace').append(preview);
        preview.onclose = () => {
          URL.revokeObjectURL(url);
          preview.remove();
          view.focus();
        };
        showDialog(preview);
      };
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove photo';
      remove.id = 'trial-remove-photo-' + i;
      remove.onclick = () => {
        photos.delete(i);
        if (row.evidence === name) assign('');
        invalidate();
        update();
        updateReview();
        input.focus();
      };
      info.append(name + ' ', view, remove);
    };
    function assign(value: string) {
      const ref = document.getElementById('trial-' + i + '-evidence');
      if (ref instanceof HTMLInputElement) ref.value = value;
      if (row) row.evidence = value;
    }
    input.onchange = () => {
      const selected = input.files?.[0];
      input.value = '';
      if (!selected || reading) return;
      pending(true);
      status.textContent = 'Checking photo…';
      void readPhoto(selected, photos, i)
        .then((photo) => {
          const old = photos.get(i);
          if (!row.evidence.trim() || (old && row.evidence === photoFile(i, old)))
            assign(photoFile(i, photo));
          photos.set(i, photo);
          status.textContent = 'Photo attached. Save a private ZIP to keep it.';
          invalidate();
          update();
          updateReview();
        })
        .catch((e: unknown) => {
          status.textContent = errorMessage(e);
        })
        .finally(() => {
          pending(false);
          input.focus();
        });
    };
    update();
  }
  function render() {
    groups.length = 0;
    fields.replaceChildren();
    function inputs(
      parent: HTMLElement,
      labels: Record<string, string>,
      data: Record<string, string>,
      prefix: string,
    ) {
      const grid = document.createElement('div');
      grid.className = 'fields layout-spacing';
      for (const [k, l] of Object.entries(labels)) {
        const control = document.createElement('label'),
          input = document.createElement('input');
        control.textContent = l;
        input.type = k === 'date' ? 'date' : 'text';
        input.id = 'trial-' + prefix + k;
        input.maxLength = 512;
        input.value = data[k] ?? '';
        input.addEventListener('input', () => {
          data[k] = input.value;
        });
        control.append(input);
        grid.append(control);
      }
      parent.append(grid);
    }
    inputs(fields, trialFields, trial.details, '');
    trial.checks.forEach((row, i) => {
      const group = document.createElement('fieldset'),
        legend = document.createElement('legend'),
        result = document.createElement('label'),
        select = document.createElement('select');
      legend.textContent = i + 1 + ' · ' + (names[i] ?? 'Inspection');
      result.textContent = 'Result';
      select.id = 'trial-' + i + '-result';
      for (const option of results) select.add(new Option(option, option));
      select.value = row.result;
      select.addEventListener('change', () => {
        row.result = results[select.selectedIndex] ?? 'Untested';
        dirty = true;
        updateReview();
      });
      result.append(select);
      group.append(legend);
      const step = plan.steps?.[i - first];
      if (step) {
        const hint = document.createElement('p');
        hint.className = 'group-hint';
        hint.textContent = step.detail;
        group.append(hint);
      }
      group.append(result);
      groups.push(group);
      inputs(group, observations, row, i + '-');
      attachment(group, i);
      fields.append(group);
    });
    updateReview();
  }
  fields.addEventListener('input', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.type === 'file') return;
    dirty = true;
    if (e.target instanceof HTMLInputElement) updateReview();
    status.textContent = '';
    if (e.target !== document.getElementById('trial-approval') && trial.details.approval) {
      trial.details.approval = '';
      (document.getElementById('trial-approval') as HTMLInputElement).value = '';
      status.textContent = 'Record changed. Enter approval again after review.';
    }
  });
  function replace() {
    return (
      !dirty ||
      confirm('Leave these edits? Save a private ZIP to keep photos or JSON for text only.')
    );
  }
  clear.addEventListener('click', () => {
    earlier = undefined;
    earlierPhotos = undefined;
    updateReview();
    previous.focus();
    status.textContent = 'Comparison removed. Current record unchanged.';
  });
  function picker(input: HTMLInputElement, title: string) {
    const label = document.createElement('label');
    label.textContent = title;
    input.type = 'file';
    input.accept = '.json,.zip,application/json,application/zip';
    input.style.display = 'block';
    input.style.maxWidth = '100%';
    label.append(input);
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      input.value = '';
      if (!f || reading) return;
      pending(true);
      void (async () => {
        const { trial: next, photos: staged, extended, zipped } = await loadTrialFile(f, plan);
        if (!dialog.open) return;
        const migration = extended
          ? ' Earlier format. Added checks are untested. Review again before approval.'
          : '';
        if (input === previous) {
          earlier = next;
          earlierPhotos = zipped
            ? new Map([...staged].map(([row, p]) => [row, p.digest]))
            : undefined;
          updateReview();
          review.open = true;
          status.textContent = 'Comparing checks. Current record unchanged.' + migration;
        } else if (replace()) {
          trial = next;
          photos = staged;
          term.value = '';
          openOnly.checked = false;
          dirty = false;
          render();
          status.textContent = 'Loaded matching trial record.' + migration;
        }
      })()
        .catch((error: unknown) => {
          status.textContent = errorMessage(error);
        })
        .finally(() => {
          pending(false);
          input.focus();
        });
    });
    return label;
  }
  function action(id: string, title: string, click: () => void) {
    const b = document.createElement('button');
    b.id = 'trial-' + id;
    b.type = 'button';
    b.textContent = title;
    b.addEventListener('click', click);
    actions.append(b);
    return b;
  }
  async function write(html: boolean, zip = false) {
    try {
      const checked = readTrial(JSON.stringify(trial), plan);
      if (zip) {
        pending(true);
        const blob = await trialArchive(checked, photos);
        download(blob, 'application/zip', base + '.zip');
        status.textContent =
          'Private trial ZIP prepared. Extract it and open index.html, or reload the intact ZIP here.';
        return;
      }
      if (html) download(trialPage(checked), 'text/html;charset=utf-8', base + '.html');
      else {
        download(JSON.stringify(checked), 'application/json', base + '.json');
      }
      status.textContent =
        'Check the downloaded ' +
        (html ? 'print record. Save JSON separately to resume.' : 'JSON before leaving.') +
        (photos.size ? ' Save a private ZIP to retain photos.' : '');
    } catch (error) {
      status.textContent = errorMessage(error);
    } finally {
      if (zip) pending(false);
    }
  }
  action('json', 'Save trial JSON', () => void write(false)).className = 'primary';
  action('zip', 'Private ZIP', () => void write(false, true));
  action('html', 'Print record', () => void write(true));
  action('close', plan.kind === 'cabinet' ? 'Back' : 'Back to plan', () => {
    if (replace()) dialog.close();
  });
  dialog.addEventListener('cancel', (e) => {
    if (reading || !replace()) e.preventDefault();
  });
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      trigger.focus();
    },
    { once: true },
  );
  body.style.overflowWrap = 'anywhere';
  body.append(
    note,
    picker(file, 'Open trial JSON or ZIP'),
    about,
    picker(previous, 'Compare with earlier trial JSON or ZIP'),
    clear,
    review,
    privacy,
    filters,
    countLabel,
    fields,
  );
  footer.append(status, actions);
  dialog.append(heading, body, footer);
  $('workspace').append(dialog);
  render();
  showDialog(dialog);
}
