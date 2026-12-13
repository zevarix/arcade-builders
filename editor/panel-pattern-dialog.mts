import { artworkSvg } from '../exports.mjs';
import { diagonalBands } from './panel-pattern-presets.mjs';
import { designFileStem, setPanelPattern, svgDocument } from '../model.mjs';
import type { Design, PanelBand, PanelPattern } from '../model.mjs';
import { $, errorMessage, factor, round, units } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}
export function openPanelPatternDialog({ getDesign, commit, safe }: Actions): void {
  if (document.getElementById('panel-pattern-dialog')) return;
  const source = getDesign(),
    conversion = factor(),
    unit = units();
  const dialog = document.createElement('dialog');
  dialog.id = 'panel-pattern-dialog';
  dialog.setAttribute('aria-labelledby', 'panel-pattern-title');
  const heading = document.createElement('div');
  heading.className = 'layout-dialog-heading';
  const title = document.createElement('h1');
  title.id = 'panel-pattern-title';
  title.textContent = 'Panel artwork';
  const hint = document.createElement('p');
  hint.className = 'group-hint';
  hint.textContent =
    'Diagonal Bands · original editable pattern. Angles rotate clockwise from vertical; choose an artwork background or use the panel color. Measurements in ' +
    unit +
    '.';
  heading.append(title, hint);
  const previewBox = document.createElement('div'),
    image = document.createElement('img');
  previewBox.className = 'layout-preview';
  image.alt = 'Preview of controller with decorative panel pattern';
  previewBox.append(image);
  const controls = document.createElement('div'),
    rows = document.createElement('div');
  controls.className = 'fields layout-spacing';
  const feedback = document.createElement('p');
  feedback.className = 'layout-feedback';
  feedback.setAttribute('role', 'status');
  const actions = document.createElement('div');
  actions.className = 'actions layout-dialog-actions';
  const button = (label: string, action: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', action);
    return b;
  };
  const artworkLink = document.createElement('a');
  artworkLink.textContent = 'Download actual-size artwork SVG';
  artworkLink.download = designFileStem(source) + '-artwork.svg';
  let candidate: Design | undefined, previewUrl: string | undefined, artworkUrl: string | undefined;
  let readAngle: () => number, readOffset: () => number;
  let readBackground: () => string | undefined;
  let readers: (() => PanelBand)[] = [];
  const removeButtons: HTMLButtonElement[] = [];
  function numberField(
    parent: HTMLElement,
    text: string,
    id: string,
    original: number,
    multiplier: number,
    min: number,
    max: number,
  ): () => number {
    const label = document.createElement('label'),
      input = document.createElement('input');
    label.textContent = text;
    input.id = id;
    input.type = 'number';
    input.step = 'any';
    input.min = String(min * multiplier);
    input.max = String(max * multiplier);
    input.value = String(round(original * multiplier));
    const initial = input.value;
    label.append(input);
    parent.append(label);
    return () => (input.value === initial ? original : input.valueAsNumber / multiplier);
  }
  function readPattern(): PanelPattern {
    const background = readBackground();
    return {
      kind: 'bands',
      ...(background === undefined ? {} : { background }),
      angle: readAngle(),
      offset: readOffset(),
      bands: readers.map((read) => read()),
    };
  }
  function releaseUrls(): void {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (artworkUrl) URL.revokeObjectURL(artworkUrl);
    previewUrl = artworkUrl = undefined;
  }
  function preview(): void {
    candidate = undefined;
    releaseUrls();
    try {
      candidate = setPanelPattern(source, readPattern());
      previewUrl = URL.createObjectURL(
        new Blob([svgDocument(candidate)], { type: 'image/svg+xml' }),
      );
      artworkUrl = URL.createObjectURL(
        new Blob([artworkSvg(candidate)], { type: 'image/svg+xml' }),
      );
      image.src = previewUrl;
      image.hidden = false;
      artworkLink.href = artworkUrl;
      artworkLink.hidden = false;
      feedback.textContent =
        'Artwork only; control positions, dimensions and drilling geometry are unchanged. SVG artwork: ' +
        source.panel.width +
        ' × ' +
        source.panel.depth +
        ' in. Verify scale before printing.';
      feedback.classList.remove('problem');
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
    apply.disabled = !candidate;
    add.disabled = !candidate || readers.length >= 6;
    for (const b of removeButtons) b.disabled = !candidate || readers.length <= 1;
  }
  function renderFields(pattern: PanelPattern): void {
    controls.replaceChildren();
    rows.replaceChildren();
    removeButtons.length = 0;
    const backgroundLabel = document.createElement('label'),
      useBackground = document.createElement('input'),
      colorLabel = document.createElement('label'),
      background = document.createElement('input');
    useBackground.type = 'checkbox';
    useBackground.id = 'artwork-use-background';
    useBackground.checked = pattern.background !== undefined;
    backgroundLabel.append(useBackground, ' Use artwork background');
    background.type = 'color';
    background.id = 'artwork-background';
    background.value = pattern.background ?? source.panel.color;
    background.disabled = !useBackground.checked;
    colorLabel.append('Background color', background);
    useBackground.addEventListener('input', () => {
      background.disabled = !useBackground.checked;
    });
    controls.append(backgroundLabel, colorLabel);
    readBackground = () => (useBackground.checked ? background.value : undefined);
    readAngle = numberField(controls, 'Angle (°)', 'artwork-angle', pattern.angle, 1, 0, 179.9999);
    readOffset = numberField(
      controls,
      'Offset (' + unit + ')',
      'artwork-offset',
      pattern.offset,
      conversion,
      -60,
      60,
    );
    readers = pattern.bands.map((band, index) => {
      const row = document.createElement('fieldset'),
        legend = document.createElement('legend');
      row.className = 'mount-row';
      legend.textContent = 'Band ' + (index + 1);
      const fields = document.createElement('div');
      fields.className = 'fields';
      const colorLabel = document.createElement('label'),
        colorInput = document.createElement('input');
      colorLabel.textContent = 'Color';
      colorInput.type = 'color';
      colorInput.id = 'artwork-color-' + index;
      colorInput.value = band.color;
      colorLabel.append(colorInput);
      fields.append(colorLabel);
      const width = numberField(
        fields,
        'Width (' + unit + ')',
        'artwork-width-' + index,
        band.width,
        conversion,
        0.125,
        24,
      );
      const gap = numberField(
        fields,
        'Gap after (' + unit + ')',
        'artwork-gap-' + index,
        band.gap,
        conversion,
        0,
        24,
      );
      const opacity = numberField(
        fields,
        'Opacity (%)',
        'artwork-opacity-' + index,
        band.opacity,
        100,
        0,
        1,
      );
      const remove = button('Remove band ' + (index + 1), () => {
        if (!candidate?.panelPattern || readers.length <= 1) return;
        const next = candidate.panelPattern;
        renderFields({ ...next, bands: next.bands.filter((_, i) => i !== index) });
        rows.querySelector('input')?.focus();
      });
      removeButtons.push(remove);
      row.append(legend, fields, remove);
      rows.append(row);
      return () => ({ color: colorInput.value, width: width(), gap: gap(), opacity: opacity() });
    });
    preview();
  }
  function save(next: Design, message: string): void {
    safe(() => {
      if (getDesign() !== source) {
        feedback.textContent = 'Design changed. Close and reopen.';
        feedback.classList.add('problem');
        apply.disabled = true;
        return;
      }
      dialog.close();
      commit(next, message);
    });
  }
  const reset = button('Reset to Diagonal Bands', () => renderFields(diagonalBands()));
  const add = button('Add band', () => {
    if (!candidate?.panelPattern || readers.length >= 6) return;
    const next = candidate.panelPattern;
    renderFields({
      ...next,
      bands: [...next.bands, { color: '#ffffff', width: 0.5, gap: 0.5, opacity: 1 }],
    });
    document.getElementById('artwork-color-' + (readers.length - 1))?.focus();
  });
  const apply = button('Apply pattern', () => {
    if (candidate) save(candidate, 'Panel artwork updated. Undo is available.');
  });
  apply.id = 'artwork-apply';
  apply.className = 'primary';
  const clear = button('Remove artwork', () =>
    save(setPanelPattern(source, undefined), 'Panel artwork removed.'),
  );
  clear.hidden = !source.panelPattern;
  const cancel = button('Cancel', () => dialog.close());
  const tools = document.createElement('div');
  tools.className = 'actions';
  tools.append(reset, add);
  actions.append(clear, cancel, apply);
  dialog.append(heading, previewBox, controls, rows, tools, feedback, artworkLink, actions);
  dialog.addEventListener('input', preview);
  dialog.addEventListener(
    'close',
    () => {
      releaseUrls();
      dialog.remove();
      $('panel-artwork').focus();
    },
    { once: true },
  );
  $('workspace').append(dialog);
  renderFields(source.panelPattern ?? diagonalBands());
  dialog.showModal();
}
