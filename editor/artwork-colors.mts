// Resolve the current UI palette into literal RGB values. Never store a CSS
// variable or theme identity in a user's physical artwork.
export function artworkPopColors() {
  const palette = getComputedStyle(document.documentElement);
  return Array.from({ length: 4 }, (_, index) => ({
    name: 'Pop ' + (index + 1),
    color: palette
      .getPropertyValue('--pop-' + (index + 1))
      .trim()
      .toLowerCase(),
  })).filter(({ color }) => /^#[0-9a-f]{6}$/.test(color));
}
export function artworkColorField(
  parent: HTMLElement,
  text: string,
  id: string,
  initial: string,
  popColors: ReturnType<typeof artworkPopColors>,
) {
  const field = document.createElement('div');
  field.className = 'wide';
  field.style.cssText = 'display:flex;flex-wrap:wrap;align-items:end;gap:10px';
  const label = document.createElement('label'),
    input = document.createElement('input');
  label.textContent = text;
  label.style.flex = '1 1 100px';
  input.type = 'color';
  input.id = id;
  input.value = initial;
  label.append(input);
  field.append(label);
  const paletteField = document.createElement('div'),
    swatches = document.createElement('div');
  const caption = document.createElement('div');
  caption.textContent = 'Theme pop colors';
  caption.style.cssText = 'font-size:11px;font-weight:600;color:var(--ink-2);margin-bottom:5px';
  swatches.className = 'swatches';
  swatches.dataset['artworkSwatches'] = id;
  swatches.setAttribute('role', 'group');
  swatches.setAttribute('aria-label', text + ' theme pop colors');
  swatches.style.marginBottom = '0';
  const buttons = popColors.map(({ name, color }) => {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.addEventListener('click', () => {
      if (input.disabled) return;
      input.value = color;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    choice.title = name + ' · ' + color;
    choice.setAttribute('aria-label', name + ' (' + color + ')');
    choice.style.setProperty('--swatch', color);
    choice.style.cssText += ';width:44px;height:44px;min-height:44px';
    choice.textContent = '';
    swatches.append(choice);
    return { choice, color };
  });
  function sync(): void {
    for (const { choice, color } of buttons) {
      choice.disabled = input.disabled;
      choice.setAttribute('aria-pressed', String(input.value === color));
    }
  }
  input.addEventListener('input', sync);
  if (buttons.length) {
    paletteField.append(caption, swatches);
    field.append(paletteField);
  }
  parent.append(field);
  sync();
  return { input, sync };
}
