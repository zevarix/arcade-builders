// The Markdown image and the surrounding instructions also work without JS.
export function initializeDiagramViewer(): void {
  const viewer = document.querySelector<HTMLDialogElement>('#diagram-viewer');
  const frame = viewer?.querySelector('div');
  if (!viewer || !frame || typeof viewer.showModal !== 'function') return;
  viewer.addEventListener('close', () => frame.replaceChildren());
  for (const image of document.querySelectorAll<HTMLImageElement>(
    '.sl-markdown-content p > img:only-child[src$=".svg"]',
  )) {
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'diagram-open';
    open.textContent = 'Enlarge diagram';
    open.setAttribute('aria-haspopup', 'dialog');
    open.setAttribute('aria-label', 'Enlarge diagram — ' + image.alt);
    open.addEventListener('click', () => {
      const detail = new Image();
      detail.alt = image.alt;
      detail.src = image.currentSrc || image.src;
      frame.replaceChildren(detail);
      viewer.showModal();
      frame.scrollTo(0, 0);
    });
    image.after(open);
    image.addEventListener('click', () => {
      open.focus({ preventScroll: true });
      open.click();
    });
  }
}
