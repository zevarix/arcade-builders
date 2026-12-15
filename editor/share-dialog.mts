import type { Design } from '../model.mjs';
import { normalizeDesign } from '../model.mjs';
import { showDialog, $, errorMessage } from './dom.mjs';

const PREFIX = '#design=';
export function initializeShareDialog(
  getDesign: () => Design,
  accept: (design: Design) => void,
): () => Promise<void> {
  const dialog = $('share-dialog');
  let incoming: string | null = null;
  let candidate: Design | null = null;
  let generation = 0;
  function prepare(title: string, description: string, fragment: string | null): number {
    generation++;
    incoming = fragment;
    candidate = null;
    $('share-heading').textContent = title;
    $('share-info').textContent = description;
    $('share-message').textContent = '';
    $('share-message').classList.remove('problem');
    $('share-link-field').hidden = true;
    $('share-link').value = '';
    $('share-copy').hidden = true;
    $('share-accept').hidden = true;
    $('share-close').textContent = fragment === null ? 'Close' : 'Keep current';
    if (!dialog.open) showDialog(dialog);
    return generation;
  }
  function error(message: string): void {
    $('share-message').textContent = message;
    $('share-message').classList.add('problem');
  }
  async function createLink(): Promise<void> {
    const attempt = prepare(
      'Share design',
      getDesign().panelImage
        ? 'The link contains your editable design reference, not the local image bytes.'
        : 'The link contains your complete editable design. Anyone with the link can read it. It is not encrypted or uploaded to a service.',
      null,
    );
    try {
      const snapshot = normalizeDesign(getDesign());
      if (snapshot.panelImage)
        $('share-info').textContent =
          'Reference-only link: image bytes are not included. Recipients must relink the exact local image or open a complete ZIP. Anyone with the link can read the design metadata.';
      const { encodeShare } = await import('./share-codec.mjs');
      const token = await encodeShare(snapshot);
      if (attempt !== generation || !dialog.open) return;
      const url = new URL(location.href);
      url.search = '';
      url.hash = 'design=' + token;
      if (url.href.length > 8192)
        throw Error('Link exceeds the practical share limit. Use Save JSON instead.');
      $('share-link').value = url.href;
      $('share-link-field').hidden = false;
      $('share-copy').hidden = false;
      $('share-message').textContent = 'Link ready. Copy it or select the full address manually.';
      $('share-link').focus();
      $('share-link').select();
    } catch (e) {
      if (attempt === generation && dialog.open) error(errorMessage(e));
    }
  }
  async function openLink(): Promise<void> {
    const fragment = location.hash;
    if (!fragment.startsWith(PREFIX)) return;
    if (dialog.open && incoming === fragment) return;
    const attempt = prepare(
      'Open shared design',
      'Checking the design. Your current workspace has not changed.',
      fragment,
    );
    try {
      const { decodeShare } = await import('./share-codec.mjs');
      const next = await decodeShare(fragment.slice(PREFIX.length));
      if (attempt !== generation || !dialog.open) return;
      candidate = next;
      $('share-info').textContent =
        (next.title ?? 'Untitled layout') +
        ' · ' +
        next.panel.width +
        ' × ' +
        next.panel.depth +
        ' in · ' +
        next.parts.length +
        ' controls. Opening replaces the active workspace; keep a JSON backup of your current design. Undo is available in this session.';
      $('share-message').textContent = next.panelImage
        ? 'This link references local artwork but contains no image bytes. Relink the image or ask for a complete ZIP. Choose Open shared design or Keep current.'
        : 'Choose Open shared design to load this layout, or Keep current to leave your design unchanged.';
      $('share-accept').hidden = false;
    } catch {
      if (attempt === generation && dialog.open) {
        $('share-info').textContent = 'The current workspace is unchanged.';
        error(
          'Could not open this design link. It may be invalid, too large, unsupported, or truncated. Ask the sender for a JSON file.',
        );
      }
    }
  }
  $('share-link').addEventListener('click', () => $('share-link').select());
  $('share-copy').addEventListener('click', () => {
    const input = $('share-link');
    input.focus();
    input.select();
    if (!navigator.clipboard) {
      $('share-message').textContent = 'Clipboard unavailable. Copy the selected address manually.';
      return;
    }
    void navigator.clipboard.writeText(input.value).then(
      () => {
        if (dialog.open && incoming === null) $('share-message').textContent = 'Link copied.';
      },
      () => {
        if (dialog.open && incoming === null)
          $('share-message').textContent =
            'Clipboard unavailable. Copy the selected address manually.';
      },
    );
  });
  $('share-accept').addEventListener('click', () => {
    if (!candidate) return;
    try {
      accept(candidate);
      dialog.close();
    } catch (e) {
      error(errorMessage(e));
    }
  });
  dialog.addEventListener('close', () => {
    generation++;
    if (incoming !== null && location.hash === incoming) {
      const url = new URL(location.href);
      url.hash = '';
      history.replaceState(history.state, '', url);
    }
    incoming = null;
    candidate = null;
  });
  window.addEventListener('hashchange', () => {
    void openLink();
  });
  void openLink();
  return createLink;
}
