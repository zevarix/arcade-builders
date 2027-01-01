import type { ArtProject } from './art-model.mjs';
import type { MeasurementUnits } from '../model.mjs';
import { errorMessage, showDialog } from './dom.mjs';
import { changeoverGuideHtml, reconcileModularPurchases } from './dock-reconcile.mjs';
import type { SwapDiagnostic, SwapPreview } from './dock-swap-checks.mjs';

type Download = (content: Blob | BlobPart, type: string, name: string) => void;

export interface SwapDialogOptions {
  preview: SwapPreview;
  unit: MeasurementUnits;
  trigger?: HTMLElement | null;
  project?: ArtProject;
  download?: Download;
  onApply: () => Promise<void> | void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (className) n.className = className;
  return n;
}

function diagnosticList(title: string, items: SwapDiagnostic[], id: string, open = true) {
  const box = el('details', '', 'dock-swap-group');
  box.id = id;
  box.open = open && items.length > 0;
  box.hidden = !items.length;
  box.append(el('summary', title + ' · ' + items.length));
  const ul = el('ul');
  for (const d of items) {
    ul.append(el('li', '[' + d.category + ' · ' + d.slotLabel + ' · ' + d.side + '] ' + d.detail));
  }
  box.append(ul);
  return box;
}

export async function openSwapPreviewDialog(options: SwapDialogOptions): Promise<boolean> {
  if (document.getElementById('dock-swap-dialog')) return false;
  const { preview, unit, trigger, project, download, onApply } = options;
  const dialog = document.createElement('dialog');
  dialog.id = 'dock-swap-dialog';
  dialog.setAttribute('aria-labelledby', 'dock-swap-heading');
  const body = el('div', '', 'dialog-body enclosure-scroll');
  body.style.maxHeight = 'min(60dvh, 520px)';
  body.style.overflowY = 'auto';
  const heading = el('h1', 'Preview swap · ' + preview.fromLabel + ' → ' + preview.toLabel);
  heading.id = 'dock-swap-heading';
  heading.tabIndex = -1;

  const statusText =
    preview.verdict === 'blocked-conflict'
      ? 'Blocked · ' +
        preview.conflicts.length +
        (preview.conflicts.length === 1 ? ' conflict' : ' conflicts') +
        (preview.affectedSides.length
          ? ' (' + preview.affectedSides.slice(0, 4).join(', ') + ')'
          : '')
      : preview.verdict === 'incomplete-unknown'
        ? 'Incomplete · ' +
          preview.unknowns.length +
          ' unmeasured checks (unknowns are never treated as passing)'
        : 'Ready for physical trial · 0 modeled conflicts';
  const status = el('p', statusText, 'layout-feedback');
  status.id = 'dock-swap-status';
  status.setAttribute('role', 'status');

  const slotsInfo = el(
    'p',
    'Outgoing: ' +
      (preview.outgoingSlots.map((s) => s.label).join(', ') || 'None') +
      ' · Incoming: ' +
      (preview.incomingSlots.map((s) => s.label).join(', ') || 'None') +
      (preview.unchangedSlots.length
        ? ' · Unchanged: ' + preview.unchangedSlots.map((s) => s.label).join(', ')
        : ''),
  );
  slotsInfo.id = 'dock-swap-slots';

  body.append(
    heading,
    status,
    slotsInfo,
    diagnosticList('Blocking conflicts', preview.conflicts, 'dock-swap-conflicts', true),
    diagnosticList(
      'Unmeasured / unknown checks',
      preview.unknowns,
      'dock-swap-unknowns',
      preview.unknowns.length <= 6,
    ),
  );

  if (project?.cabinet?.mount?.source.kind === 'arcade-builders-dock') {
    try {
      const rec = await reconcileModularPurchases(project);
      const purchaseNote = el(
        'p',
        'Purchases · Shared once: ' +
          rec.sharedCount +
          ' · Reused across configs: ' +
          rec.reusedCount +
          ' · Config-specific total: ' +
          rec.uniqueTotalCount,
      );
      purchaseNote.id = 'dock-swap-purchases';
      body.append(purchaseNote);
    } catch {
      // Optional reconciliation readout when full project context is unavailable.
    }
  }

  const footer = el('div', '', 'enclosure-footer');
  const actions = el('div', '', 'actions layout-dialog-actions');
  let applied = false;

  if (project && download && preview.fromConfigId !== preview.toConfigId) {
    const guideBtn = el('button', 'Changeover guide (HTML)');
    guideBtn.type = 'button';
    guideBtn.id = 'dock-swap-guide';
    guideBtn.onclick = () => {
      void (async () => {
        try {
          const html = await changeoverGuideHtml(
            project,
            preview.fromConfigId,
            preview.toConfigId,
            unit,
          );
          download(html, 'text/html', 'modular-changeover-guide.html');
        } catch (err) {
          status.textContent = errorMessage(err);
        }
      })();
    };
    actions.append(guideBtn);
  }

  const cancel = el('button', 'Cancel');
  cancel.type = 'button';
  cancel.id = 'dock-swap-cancel';
  cancel.onclick = () => dialog.close();

  const apply = el('button', 'Apply swap', 'primary');
  apply.type = 'button';
  apply.id = 'dock-swap-apply';
  apply.disabled = !preview.canApply;
  apply.onclick = () => {
    void (async () => {
      if (!preview.canApply) return;
      apply.disabled = true;
      try {
        await onApply();
        applied = true;
        dialog.close();
      } catch (err) {
        status.textContent = errorMessage(err);
        apply.disabled = !preview.canApply;
      }
    })();
  };

  actions.append(cancel, apply);
  footer.append(actions);
  dialog.append(body, footer);
  document.body.append(dialog);
  showDialog(dialog);
  heading.focus();

  await new Promise<void>((resolve) => {
    dialog.addEventListener(
      'close',
      () => {
        dialog.remove();
        if (trigger?.isConnected) trigger.focus();
        resolve();
      },
      { once: true },
    );
  });
  return applied;
}
