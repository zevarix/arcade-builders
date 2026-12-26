import { designFileStem } from '../model.mjs';
import { setPanelImage } from '../edit-model.mjs';
import type { Design, PanelImage } from '../model.mjs';
import { svgDocument } from '../svg-model.mjs';
import { artworkSvg } from '../exports.mjs';
import { normalizeImage, readImage, verifyImage, storeImage, imageData } from './image-assets.mjs';
import type { ImageAsset } from './image-assets.mjs';
import { showDialog, $, factor, round, units, errorMessage } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  commit: (design: Design, message?: string) => void;
}
export function openPanelImageDialog({ getDesign, commit }: Actions): void {
  if (document.getElementById('panel-image-dialog')) return;
  const source = getDesign(),
    conversion = factor(),
    unit = units();
  let draft = source.panelImage,
    data: string | undefined,
    asset: ImageAsset | undefined;
  let candidate: Design | undefined,
    busy = false,
    generation = 0;
  let read: (() => PanelImage) | undefined,
    previewUrl: string | undefined,
    printUrl: string | undefined;
  const dialog = document.createElement('dialog');
  dialog.id = 'panel-image-dialog';
  dialog.setAttribute('aria-labelledby', 'image-title');
  const heading = document.createElement('div'),
    title = document.createElement('h1'),
    hint = document.createElement('p');
  heading.className = 'layout-dialog-heading';
  title.id = 'image-title';
  title.textContent = 'Image artwork';
  hint.className = 'group-hint';
  hint.textContent =
    'Choose a local still PNG, JPEG or WebP. The normalized image is stored only in this browser, never uploaded. JSON and share links contain its reference, not its bytes. Use ZIP for a complete portable backup. Keep original files.';
  heading.append(title, hint);
  const preview = document.createElement('div'),
    img = document.createElement('img');
  preview.className = 'layout-preview';
  img.alt = 'Controller artwork preview';
  preview.append(img);
  img.draggable = false;
  const margin = document.createElement('label'),
    bleed = document.createElement('input');
  bleed.id = 'image-bleed';
  bleed.type = 'number';
  bleed.min = '0';
  bleed.max = String(2 * conversion);
  bleed.step = 'any';
  bleed.value = '0';
  margin.append('Print bleed per side (' + unit + ')', bleed);
  bleed.addEventListener('input', update);
  const extra = () => bleed.valueAsNumber / conversion;
  let drag: { id: number; x: number; y: number; scale: number; image: PanelImage } | undefined;
  function delta(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return;
    const { image, x, y, scale } = drag;
    const bound = (v: number) => Math.max(-100, Math.min(100, v));
    return {
      ...image,
      x: bound(image.x + (e.clientX - x) / scale),
      y: bound(image.y + (e.clientY - y) / scale),
    };
  }
  img.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0 || busy || !draft || !candidate || !data || drag) return;
    const rect = img.getBoundingClientRect(),
      scale = Math.min(rect.width / source.panel.width, rect.height / source.panel.depth);
    if (!scale) return;
    img.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, scale, image: draft };
  });
  img.addEventListener('pointermove', (e) => {
    const point = delta(e);
    if (point)
      message(
        'Center ' +
          round(point.x * conversion) +
          ', ' +
          round(point.y * conversion) +
          ' ' +
          unit +
          ' · Release to preview.',
      );
  });
  function cancelMove() {
    if (drag) {
      drag = undefined;
      update();
    }
  }
  img.addEventListener('lostpointercapture', cancelMove);
  img.addEventListener('pointercancel', cancelMove);
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drag) {
      e.preventDefault();
      cancelMove();
    }
  });
  img.addEventListener('pointerup', (e) => {
    const point = delta(e);
    if (!point || !drag) return;
    const prior = drag.image;
    drag = undefined;
    if (draft === prior && !busy && data) {
      draft = point;
      renderFields();
    }
  });
  const status = document.createElement('p');
  status.className = 'layout-feedback';
  status.setAttribute('role', 'status');
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  const chooser = document.createElement('label'),
    file = document.createElement('input');
  file.id = 'image-file';
  file.type = 'file';
  file.accept = '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp';
  chooser.textContent = 'Choose / replace image';
  chooser.append(file);
  const relinkFile = document.createElement('input');
  relinkFile.id = 'image-relink-file';
  relinkFile.type = 'file';
  relinkFile.accept = file.accept;
  relinkFile.hidden = true;
  const link = document.createElement('a');
  link.textContent = 'Download actual-size artwork SVG';
  link.download = designFileStem(source) + '-artwork.svg';
  const button = (label: string, action: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', action);
    return b;
  };
  function release(): void {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (printUrl) URL.revokeObjectURL(printUrl);
    previewUrl = printUrl = undefined;
  }
  function message(text: string, problem = false): void {
    status.textContent = text;
    status.classList.toggle('problem', problem);
  }
  function update(): void {
    release();
    candidate = undefined;
    link.hidden = true;
    try {
      if (draft && read) draft = read();
      candidate = setPanelImage(source, draft);
      previewUrl = URL.createObjectURL(
        new Blob([svgDocument(candidate, 'layout', [], data)], { type: 'image/svg+xml' }),
      );
      img.src = previewUrl;
      img.hidden = false;
      if (draft && data) {
        printUrl = URL.createObjectURL(
          new Blob([artworkSvg(candidate, data, extra())], { type: 'image/svg+xml' }),
        );
        link.href = printUrl;
        link.hidden = false;
        const ppi = Math.round(draft.pixelWidth / draft.width);
        message(
          draft.pixelWidth +
            ' × ' +
            draft.pixelHeight +
            ' pixels · effective ' +
            ppi +
            ' ppi. ' +
            (ppi < 150 ? 'Low effective resolution; review print quality. ' : '') +
            'Aspect ratio locked. Drag to crop or edit the center. Print only · ' +
            round((source.panel.width + 2 * extra()) * conversion) +
            ' × ' +
            round((source.panel.depth + 2 * extra()) * conversion) +
            ' ' +
            unit +
            '. Check edge coverage and print scale.',
        );
      } else if (draft)
        message(
          'Local artwork missing. Relink the exact asset or explicitly replace the image.',
          true,
        );
      else message('No image selected. Choose an image to begin.');
    } catch (error) {
      candidate = undefined;
      message(errorMessage(error), true);
    }
    apply.disabled =
      busy || !candidate || (!asset && JSON.stringify(candidate) === JSON.stringify(source));
    remove.disabled = busy || !draft;
    fit.disabled = cover.disabled = busy || !draft;
    relink.disabled = busy || !draft;
    file.disabled = busy;
    margin.hidden = !draft;
    bleed.disabled = busy || !draft;
    extend.disabled = busy || !draft || !bleed.checkValidity() || !(extra() > 0);
    img.style.touchAction = draft && data ? 'pinch-zoom' : 'auto';
    img.style.cursor = draft && data ? 'move' : 'auto';
  }
  function numberField(
    label: string,
    id: string,
    initial: number,
    multiplier: number,
    min: number,
    max: number,
  ): () => number {
    const field = document.createElement('input'),
      wrap = document.createElement('label');
    field.id = id;
    field.type = 'number';
    field.step = 'any';
    field.min = String(min * multiplier);
    field.max = String(max * multiplier);
    field.value = String(round(initial * multiplier));
    const shown = field.value;
    wrap.append(label, field);
    fields.append(wrap);
    return () => (field.value === shown ? initial : field.valueAsNumber / multiplier);
  }
  function renderFields(): void {
    fields.replaceChildren();
    read = undefined;
    if (draft) {
      const current = draft;
      const x = numberField('Center X (' + unit + ')', 'image-x', current.x, conversion, -100, 100);
      const y = numberField('Center Y (' + unit + ')', 'image-y', current.y, conversion, -100, 100);
      const width = numberField(
        'Width (' + unit + ')',
        'image-width',
        current.width,
        conversion,
        0.125,
        120,
      );
      const angle = numberField('Clockwise angle (°)', 'image-angle', current.angle, 1, -180, 180);
      const opacity = numberField('Opacity (%)', 'image-opacity', current.opacity, 100, 0, 1);
      read = () => ({
        ...current,
        x: x(),
        y: y(),
        width: width(),
        angle: angle(),
        opacity: opacity(),
      });
    }
    update();
  }
  function fitWidth(pixelWidth: number, pixelHeight: number, coverPanel: boolean, pad = 0): number {
    return (coverPanel ? Math.max : Math.min)(
      source.panel.width + 2 * pad,
      ((source.panel.depth + 2 * pad) * pixelWidth) / pixelHeight,
    );
  }
  function resize(coverPanel: boolean, pad = 0): void {
    if (!draft) return;
    draft = {
      ...draft,
      width: fitWidth(draft.pixelWidth, draft.pixelHeight, coverPanel, pad),
      x: source.panel.width / 2,
      y: source.panel.depth / 2,
      angle: 0,
    };
    renderFields();
  }
  async function choose(input: HTMLInputElement, exact: boolean): Promise<void> {
    const f = input.files?.[0];
    input.value = '';
    if (!f || busy) return;
    const attempt = ++generation;
    busy = true;
    update();
    message('Checking and normalizing image…');
    try {
      let next: ImageAsset;
      if (exact && draft) {
        try {
          next = await verifyImage(draft, new Blob([f], { type: 'image/png' }), true);
        } catch {
          next = await normalizeImage(f);
          if (next.id !== draft.id)
            throw Error(
              'Image does not match saved identity. Choose / replace explicitly to use a different image.',
            );
        }
      } else next = await normalizeImage(f);
      const uri = await imageData(next.blob);
      if (attempt !== generation || !dialog.open) return;
      asset = next;
      data = uri;
      if (!exact || !draft) {
        const width = fitWidth(next.pixelWidth, next.pixelHeight, false);
        draft = {
          id: next.id,
          pixelWidth: next.pixelWidth,
          pixelHeight: next.pixelHeight,
          x: source.panel.width / 2,
          y: source.panel.depth / 2,
          width,
          angle: 0,
          opacity: 1,
        };
      }
      busy = false;
      renderFields();
    } catch (error) {
      if (attempt !== generation || !dialog.open) return;
      busy = false;
      update();
      apply.disabled = true;
      message(errorMessage(error), true);
    }
  }
  const fit = button('Fit panel', () => resize(false)),
    cover = button('Cover panel', () => resize(true));
  const extend = button('Cover with bleed', () => resize(true, extra()));
  const relink = button('Relink exact image', () => relinkFile.click());
  const remove = button('Remove image', () => {
    draft = undefined;
    data = undefined;
    asset = undefined;
    renderFields();
  });
  const apply = button('Apply image', () => {
    if (!candidate || busy) return;
    const next = candidate,
      pending = asset;
    busy = true;
    update();
    message('Saving local image…');
    void (async () => {
      if (getDesign() !== source) throw Error('Design changed. Close and reopen.');
      if (pending) await storeImage(pending);
      if (!dialog.open) return;
      if (getDesign() !== source) throw Error('Design changed. Close and reopen.');
      commit(next, 'Image artwork updated. Undo is available.');
      dialog.close();
    })().catch((error: unknown) => {
      if (!dialog.open) return;
      busy = false;
      update();
      message(errorMessage(error), true);
    });
  });
  apply.id = 'image-apply';
  apply.className = 'primary';
  const cancel = button('Cancel', () => dialog.close());
  const tools = document.createElement('div'),
    actions = document.createElement('div');
  tools.className = 'actions';
  actions.className = 'actions layout-dialog-actions';
  tools.append(relink, fit, cover, extend, remove);
  actions.append(cancel, apply);
  file.addEventListener('change', () => void choose(file, false));
  relinkFile.addEventListener('change', () => void choose(relinkFile, true));
  fields.addEventListener('input', update);
  dialog.addEventListener(
    'close',
    () => {
      generation++;
      release();
      dialog.remove();
      $('panel-image').focus();
    },
    { once: true },
  );
  dialog.append(
    heading,
    preview,
    chooser,
    relinkFile,
    tools,
    fields,
    margin,
    status,
    link,
    actions,
  );
  $('workspace').append(dialog);
  renderFields();
  showDialog(dialog);
  if (draft) {
    const saved = draft,
      attempt = ++generation;
    busy = true;
    update();
    message('Checking stored image…');
    void readImage(saved)
      .then(async (found) => (found ? await imageData(found.blob) : undefined))
      .then((uri) => {
        if (!dialog.open || attempt !== generation) return;
        data = uri;
        busy = false;
        update();
      })
      .catch((error: unknown) => {
        if (!dialog.open || attempt !== generation) return;
        busy = false;
        update();
        message(errorMessage(error), true);
      });
  }
}
