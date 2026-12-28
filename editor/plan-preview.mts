import { $, showDialog } from './dom.mjs';
import { preparePlan } from './assembly-plan.mjs';
import type { Unit } from './plan-document.mjs';
import type { Dock } from './dock-model.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';

type Download = (content: Blob | BlobPart, type: string, name: string) => void;
export async function previewPlan(
  source: MeasuredEnclosure | Dock,
  unit: Unit,
  download: Download,
  trigger: HTMLButtonElement,
) {
  const plan = await preparePlan(source, unit);
  const dialog = document.createElement('dialog');
  dialog.id = 'assembly-plan';
  dialog.setAttribute('aria-labelledby', 'plan-heading');
  const heading = document.createElement('h1');
  heading.id = 'plan-heading';
  heading.textContent = plan.kind === 'dock' ? 'Dock plan' : 'Enclosure plan';
  const frame = document.createElement('iframe');
  frame.className = 'dialog-body';
  frame.title = 'Printable inspection plan';
  frame.setAttribute('sandbox', '');
  frame.srcdoc = plan.html;
  const footer = document.createElement('div');
  footer.className = 'enclosure-footer';
  const note = document.createElement('p');
  note.className = 'group-hint';
  note.textContent =
    'Open the downloaded HTML to print offline. Keep the matching JSON to edit. Artwork files stay separate.';
  const row = document.createElement('div');
  row.className = 'actions layout-dialog-actions';
  const base = 'arcade-' + plan.digest.slice(0, 12) + '.' + plan.kind;
  function action(id: string, title: string, click: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'plan-' + id;
    b.textContent = title;
    b.addEventListener('click', click);
    row.append(b);
    return b;
  }
  action('html', 'Download plan', () =>
    download(plan.html, 'text/html;charset=utf-8', base + '.html'),
  ).className = 'primary';
  action('json', 'Matching JSON', () => download(plan.json, 'application/json', base + '.json'));
  const record = action(
    'trial',
    'Record trial',
    () =>
      void Promise.all([import('./trial-editor.mjs'), import('./trial-workshop.mjs')])
        .then(([{ recordTrial }, { slotChecks, enclosureChecks }]) =>
          recordTrial(
            {
              digest: plan.digest,
              kind: plan.kind,
              unit,
              steps:
                source.kind === 'arcade-builders-dock'
                  ? [...enclosureChecks(), ...slotChecks(source, unit)]
                  : enclosureChecks(),
              positions:
                source.kind === 'arcade-builders-dock'
                  ? source.slots.map((s) => s.label + ' (' + s.id + ')')
                  : [],
            },
            record,
            download,
          ),
        )
        .catch(() => {
          note.textContent = 'Could not load trial editor. Reconnect and reopen the plan.';
        }),
  );
  action('back', 'Back', () => dialog.close());
  footer.append(note, row);
  dialog.append(heading, frame, footer);
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      trigger.focus();
    },
    { once: true },
  );
  $('workspace').append(dialog);
  showDialog(dialog);
}
