import {
  normalizeDecals,
  DECAL_SHAPES,
  decalLabel,
  hasPanelArtwork,
  MAX_DECALS,
  MAX_DECAL_TEXT,
} from '../decal-model.mjs';
import type { PanelDecal } from '../decal-model.mjs';
import type { Design } from '../model.mjs';
import { setPanelDecals, svgDocument, designFileStem } from '../model.mjs';
import { artworkSvg } from '../exports.mjs';
import { $, errorMessage, factor, round, units } from './dom.mjs';
import { artworkPopColors, artworkColorField } from './artwork-colors.mjs';

interface Actions {
  getDesign: () => Design;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}

export function openPanelDecalDialog({ getDesign, commit, safe }: Actions): void {
  if (document.getElementById('panel-decal-dialog')) return;
  const source = getDesign(),
    conversion = factor(),
    unit = units(),
    palette = artworkPopColors();
  let draft = source.decals?.map((d) => ({ ...d })) ?? [];
  let selected = 0,
    candidate: Design | undefined,
    reader: (() => unknown) | undefined;
  let previewUrl: string | undefined, artworkUrl: string | undefined;
  const dialog = document.createElement('dialog');
  dialog.id = 'panel-decal-dialog';
  dialog.setAttribute('aria-labelledby', 'decal-title');
  const heading = document.createElement('div');
  heading.className = 'layout-dialog-heading';
  const title = document.createElement('h1');
  title.id = 'decal-title';
  title.textContent = 'Text & shapes';
  const hint = document.createElement('p');
  hint.className = 'group-hint';
  hint.textContent =
    'Decorate the panel beneath the controls. Text uses original retro vector lettering (letters, numbers and common punctuation); choose a heart, star or smile as a shape. Dimensions in ' +
    unit +
    '.';
  heading.append(title, hint);
  const previewBox = document.createElement('div'),
    image = document.createElement('img');
  previewBox.className = 'layout-preview';
  image.alt = 'Preview of controller artwork and decals';
  previewBox.append(image);
  const selector = document.createElement('select'),
    selectorLabel = document.createElement('label');
  selector.id = 'decal-select';
  selectorLabel.className = 'layout-field';
  selectorLabel.append('Decal layer (back to front)', selector);
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  const feedback = document.createElement('p');
  feedback.className = 'layout-feedback';
  feedback.setAttribute('role', 'status');
  const artworkLink = document.createElement('a');
  artworkLink.textContent = 'Download actual-size artwork SVG';
  artworkLink.download = designFileStem(source) + '-artwork.svg';
  const button = (label: string, action: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', action);
    return b;
  };
  function releaseUrls(): void {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (artworkUrl) URL.revokeObjectURL(artworkUrl);
    previewUrl = artworkUrl = undefined;
  }
  function labeled<T extends HTMLElement>(labelText: string, field: T): T {
    const label = document.createElement('label');
    label.append(labelText, field);
    fields.append(label);
    return field;
  }
  function numberField(
    label: string,
    id: string,
    value: number,
    multiplier: number,
    min: number,
    max: number,
  ): () => number {
    const input = document.createElement('input');
    input.id = id;
    input.type = 'number';
    input.step = 'any';
    input.min = String(min * multiplier);
    input.max = String(max * multiplier);
    input.value = String(round(value * multiplier));
    const initial = input.value;
    labeled(label, input);
    return () => (input.value === initial ? value : input.valueAsNumber / multiplier);
  }
  function selectField(
    label: string,
    id: string,
    values: string[],
    value: string,
  ): HTMLSelectElement {
    const select = document.createElement('select');
    select.id = id;
    for (const choice of values)
      select.add(new Option(choice.charAt(0).toUpperCase() + choice.slice(1), choice));
    select.value = value;
    return labeled(label, select);
  }
  function refresh(): void {
    releaseUrls();
    candidate = undefined;
    let valid = false;
    try {
      const next = normalizeDecals(draft.map((d, i) => (i === selected && reader ? reader() : d)));
      candidate = setPanelDecals(source, next);
      draft = next;
      const option = selector.options[selected],
        current = draft[selected];
      if (option && current) option.textContent = selected + 1 + '. ' + decalLabel(current);
      previewUrl = URL.createObjectURL(
        new Blob([svgDocument(candidate)], { type: 'image/svg+xml' }),
      );
      image.src = previewUrl;
      image.hidden = false;
      artworkLink.hidden = !hasPanelArtwork(candidate);
      if (!artworkLink.hidden) {
        artworkUrl = URL.createObjectURL(
          new Blob([artworkSvg(candidate)], { type: 'image/svg+xml' }),
        );
        artworkLink.href = artworkUrl;
      } else artworkLink.removeAttribute('href');
      feedback.classList.remove('problem');
      feedback.textContent = !draft.length
        ? 'No text or shape decals. Add a decal to begin.'
        : draft.length +
          ' of ' +
          MAX_DECALS +
          ' decals. Artwork only; no cuts or control dimensions change. Review the preview before applying.';
      valid = true;
    } catch (error) {
      releaseUrls();
      candidate = undefined;
      image.hidden = true;
      image.removeAttribute('src');
      artworkLink.hidden = true;
      artworkLink.removeAttribute('href');
      feedback.textContent = errorMessage(error);
      feedback.classList.add('problem');
    }
    selector.disabled = !valid || !draft.length;
    apply.disabled = !candidate || JSON.stringify(candidate) === JSON.stringify(source);
    addText.disabled = addShape.disabled = !valid || draft.length >= MAX_DECALS;
    backward.disabled = !valid || selected < 1 || !draft.length;
    forward.disabled = !valid || selected >= draft.length - 1 || !draft.length;
    remove.disabled = !draft.length;
  }
  function render(): void {
    fields.replaceChildren();
    selector.replaceChildren();
    reader = undefined;
    draft.forEach((d, i) => selector.add(new Option(i + 1 + '. ' + decalLabel(d), String(i))));
    if (!draft.length) selector.add(new Option('No decals', ''));
    selected = Math.max(0, Math.min(selected, draft.length - 1));
    selector.value = draft.length ? String(selected) : '';
    const d = draft[selected];
    if (d) {
      let content: () =>
        { kind: 'text'; text: string; align: string } | { kind: 'shape'; shape: string };
      if (d.kind === 'text') {
        const text = document.createElement('input');
        text.id = 'decal-text';
        text.type = 'text';
        text.maxLength = MAX_DECAL_TEXT;
        text.value = d.text;
        labeled('Retro lettering', text);
        const align = selectField(
          'Text alignment',
          'decal-align',
          ['left', 'center', 'right'],
          d.align,
        );
        content = () => ({ kind: 'text', text: text.value, align: align.value });
      } else {
        const shape = selectField('Shape', 'decal-shape', DECAL_SHAPES, d.shape);
        content = () => ({ kind: 'shape', shape: shape.value });
      }
      const x = numberField('X (' + unit + ')', 'decal-x', d.x, conversion, -100, 100);
      const y = numberField('Y (' + unit + ')', 'decal-y', d.y, conversion, -100, 100);
      const size = numberField(
        'Height (' + unit + ')',
        'decal-size',
        d.size,
        conversion,
        0.125,
        12,
      );
      const angle = numberField('Clockwise angle (°)', 'decal-angle', d.angle, 1, -180, 180);
      const opacity = numberField('Opacity (%)', 'decal-opacity', d.opacity, 100, 0, 1);
      const { input: color } = artworkColorField(
        fields,
        'Decal color',
        'decal-color',
        d.color,
        palette,
      );
      reader = () => ({
        ...content(),
        id: d.id,
        x: x(),
        y: y(),
        size: size(),
        angle: angle(),
        opacity: opacity(),
        color: color.value,
      });
    }
    refresh();
  }
  function add(kind: 'text' | 'shape'): void {
    if (draft.length >= MAX_DECALS) return;
    const placement = {
      id: crypto.randomUUID(),
      x: source.panel.width / 2,
      y: kind === 'text' ? source.panel.depth - 1 : source.panel.depth / 2,
      size: 0.7,
      angle: 0,
      color: '#f2f0e9',
      opacity: 1,
    };
    const decal: PanelDecal =
      kind === 'text'
        ? { ...placement, kind, text: 'Your text', align: 'center' }
        : { ...placement, kind, shape: 'circle' };
    draft.push(decal);
    selected = draft.length - 1;
    render();
    document.getElementById(kind === 'text' ? 'decal-text' : 'decal-shape')?.focus();
  }
  function move(step: number): void {
    const d = draft[selected],
      other = draft[selected + step];
    if (!d || !other) return;
    draft[selected] = other;
    selected += step;
    draft[selected] = d;
    render();
  }
  const addText = button('Add text', () => add('text'));
  const addShape = button('Add shape', () => add('shape'));
  const backward = button('Send backward', () => move(-1));
  const forward = button('Bring forward', () => move(1));
  const remove = button('Remove selected decal', () => {
    draft.splice(selected, 1);
    render();
    if (draft.length) selector.focus();
    else addText.focus();
  });
  const apply = button('Apply decals', () =>
    safe(() => {
      if (!candidate) return;
      if (getDesign() !== source) {
        feedback.textContent = 'Design changed. Close and reopen.';
        feedback.classList.add('problem');
        apply.disabled = true;
        return;
      }
      dialog.close();
      commit(candidate, 'Panel decals updated. Undo is available.');
    }),
  );
  apply.id = 'decal-apply';
  apply.className = 'primary';
  const cancel = button('Cancel', () => dialog.close());
  const tools = document.createElement('div'),
    actions = document.createElement('div');
  tools.className = 'actions';
  actions.className = 'actions layout-dialog-actions';
  tools.append(addText, addShape, backward, forward, remove);
  actions.append(cancel, apply);
  selector.addEventListener('change', () => {
    selected = Number(selector.value);
    render();
    selector.focus();
  });
  fields.addEventListener('input', refresh);
  fields.addEventListener('change', refresh);
  dialog.addEventListener(
    'close',
    () => {
      releaseUrls();
      dialog.remove();
      $('panel-decals').focus();
    },
    { once: true },
  );
  dialog.append(heading, previewBox, selectorLabel, tools, fields, feedback, artworkLink, actions);
  $('workspace').append(dialog);
  render();
  dialog.showModal();
}
